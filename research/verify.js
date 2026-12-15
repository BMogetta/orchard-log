// Checks every species file in research/species/ against its sources:
//
//   pnpm research:verify                 all species files
//   pnpm research:verify <file.json>...  only these
//
// For each claim on a trusted source (lib.js, TRUSTED_SOURCES) it fetches the
// page and confirms that it exists, that it names the plant, that the quote is
// on it word for word, and that the numbers and months of the value are in
// the quote as the page reads it. A claim that fails is reported and the
// command exits non-zero. Claims that cannot be checked here (other sources,
// a site that refuses automated requests, a PDF without `pdftotext`) are
// reported as MANUAL.

import { execFile } from "node:child_process";
import { lookup } from "node:dns/promises";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  htmlToText,
  isPrivateAddress,
  locateQuote,
  nameFound,
  preparePage,
  printable,
  sourceTrusted,
  urlEchoes,
  validateSpecies,
  valueSupported,
} from "./lib.js";

const SPECIES_DIR = fileURLToPath(new URL("./species/", import.meta.url));
const MAX_BYTES = 25_000_000; // body after decompression
const MAX_TEXT = 5_000_000; // characters of page text that are searched
const TIMEOUT_MS = 30_000;
const MAX_REDIRECTS = 5;
const USER_AGENT = "orchard-log-research-verifier/1 (reference check)";

const run = promisify(execFile);

// A source this script cannot judge: reported as MANUAL, not as a failure.
class ManualCheck extends Error {}

// Refuses a host that resolves to a private address. A later lookup by the
// HTTP client could still differ (DNS rebinding); acceptable for a tool the
// owner runs by hand on reviewed files, on hosts from a fixed list.
async function assertPublicHost(url) {
  const addresses = await lookup(new URL(url).hostname, { all: true });
  if (addresses.some((a) => isPrivateAddress(a.address))) {
    throw new Error(`refused: ${new URL(url).hostname} resolves to a private address`);
  }
}

// The body, read in chunks so the size cap holds even for a compressed or
// endless response.
async function readCapped(res) {
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new Error("response too large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }
  return bytes;
}

// Follows redirects by hand: every hop must still be a trusted source on a
// public address, so an open redirect cannot lead elsewhere.
async function fetchSource(startUrl) {
  let url = startUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!sourceTrusted(url))
      throw new ManualCheck(`redirected off the trusted sources to ${url}`);
    await assertPublicHost(url);
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        "user-agent": USER_AGENT,
        accept: "text/html,application/pdf;q=0.9,*/*;q=0.5",
      },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location"), url).href;
      continue;
    }
    if ([401, 403, 429].includes(res.status)) {
      throw new ManualCheck(`the site refused an automated request (HTTP ${res.status})`);
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return {
      url,
      bytes: await readCapped(res),
      type: res.headers.get("content-type") ?? "",
    };
  }
  throw new Error("too many redirects");
}

const isPdf = (bytes) =>
  bytes.length > 4 &&
  bytes[0] === 0x25 &&
  bytes[1] === 0x50 &&
  bytes[2] === 0x44 &&
  bytes[3] === 0x46;

async function pdfText(bytes) {
  const dir = await mkdtemp(join(tmpdir(), "orchard-research-"));
  try {
    const file = join(dir, "source.pdf");
    await writeFile(file, bytes);
    // execFile, not a shell: the path is never parsed as a command.
    const { stdout } = await run("pdftotext", ["-enc", "UTF-8", file, "-"], {
      maxBuffer: 50_000_000,
      timeout: TIMEOUT_MS,
    });
    return stdout;
  } catch (error) {
    if (error.code === "ENOENT")
      throw new ManualCheck("PDF and pdftotext is not installed");
    throw error;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// The page, ready to search: { text, tokens, finalUrl }.
async function loadSource(url) {
  if (!sourceTrusted(url))
    throw new ManualCheck("not a trusted source, check it by hand");
  const fetched = await fetchSource(url);
  let raw;
  if (isPdf(fetched.bytes)) {
    raw = await pdfText(fetched.bytes);
  } else if (/html|text\/plain|xml/i.test(fetched.type)) {
    const decoded = new TextDecoder("utf-8").decode(fetched.bytes);
    raw = /html|xml/i.test(fetched.type) ? htmlToText(decoded) : decoded;
  } else {
    throw new ManualCheck(`unsupported content type '${fetched.type}'`);
  }
  const page = preparePage(raw.slice(0, MAX_TEXT));
  if (page.text.length < 200 && /not found|404|page unavailable/.test(page.text)) {
    throw new Error("page looks like a 'not found' page");
  }
  return { ...page, finalUrl: fetched.url };
}

async function verifyFile(path, cache) {
  const results = [];
  const data = JSON.parse(await readFile(path, "utf8"));
  const errors = validateSpecies(data);
  if (errors.length) return errors.map((e) => ({ status: "FAIL", what: "file", why: e }));

  const names = [data.acceptedName, ...data.synonyms];
  for (const [i, claim] of data.claims.entries()) {
    const what = `claim ${i + 1} ${claim.field}`;
    const source = data.sources[claim.source];
    if (!cache.has(source.url)) {
      cache.set(
        source.url,
        loadSource(source.url).catch((error) =>
          error instanceof ManualCheck
            ? { manual: error.message }
            : { error: error.message }
        )
      );
    }
    const page = await cache.get(source.url);
    if (page.error) {
      results.push({
        status: "FAIL",
        what,
        why: `source ${claim.source}: ${page.error}`,
      });
      continue;
    }
    if (page.manual) {
      results.push({
        status: "MANUAL",
        what,
        why: `source ${claim.source}: ${page.manual}`,
      });
      continue;
    }
    if (urlEchoes(source.url, claim.quote) || urlEchoes(page.finalUrl, claim.quote)) {
      results.push({
        status: "MANUAL",
        what,
        why: "the address itself contains the quote",
      });
      continue;
    }
    const via = page.finalUrl !== source.url ? ` (served from ${page.finalUrl})` : "";
    const problems = [];
    if (!nameFound(names, page)) problems.push("the page does not name the plant");
    if (!locateQuote(claim.quote, page)) problems.push("the quote is not on the page");
    else {
      const support = valueSupported(claim, page);
      if (!support.ok) problems.push(support.reason);
    }
    results.push(
      problems.length
        ? { status: "FAIL", what, why: problems.join("; ") + via }
        : { status: "PASS", what, why: via.trim() || undefined }
    );
  }
  return results;
}

async function speciesFiles() {
  try {
    const names = await readdir(SPECIES_DIR);
    return names.filter((f) => f.endsWith(".json")).map((f) => join(SPECIES_DIR, f));
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

async function main(args) {
  const files = args.length ? args : await speciesFiles();
  if (files.length === 0) {
    console.log("No species files to verify.");
    return 0;
  }

  const cache = new Map();
  let failed = 0;
  for (const file of files) {
    let results;
    try {
      results = await verifyFile(file, cache);
    } catch (error) {
      results = [{ status: "FAIL", what: "file", why: error.message }];
    }
    console.log(`\n${printable(file)}`);
    for (const r of results) {
      if (r.status === "FAIL") failed++;
      const why = r.why ? `: ${r.why}` : "";
      console.log(printable(`  ${r.status.padEnd(6)} ${r.what}${why}`));
    }
  }
  console.log(failed ? `\n${failed} check(s) failed.` : "\nAll checks passed.");
  return failed ? 1 : 0;
}

process.exitCode = await main(process.argv.slice(2));
