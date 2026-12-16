// Checks every species file in research/species/ against its sources:
//
//   pnpm research:verify                            all species files
//   pnpm research:verify <file.json>...             only these
//   pnpm research:verify --refresh [<file.json>...] ignore cached pages
//
// For each claim on a trusted source (lib.js, TRUSTED_SOURCES) it fetches the
// page and confirms that it exists, that it names the plant, that the quote is
// on it word for word, and that the numbers and months of the value are in
// the quote as the page reads it. A claim that fails is reported and the
// command exits non-zero. Claims that cannot be checked here (other sources,
// a site that keeps refusing automated requests, a PDF without `pdftotext`)
// are reported as MANUAL.
//
// Fetched pages are cached for a week in the user's cache directory, so runs
// are repeatable and sites are not asked again for every check.

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  commonNameNear,
  genusNear,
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
const CACHE_DIR = join(homedir(), ".cache", "orchard-log-research");
const CACHE_DAYS = 7;
// Bump when text extraction changes, so cached pages are read again.
const CACHE_VERSION = 2;
const MAX_BYTES = 25_000_000; // body after decompression
const MAX_TEXT = 5_000_000; // characters of page text that are searched
const TIMEOUT_MS = 30_000;
const MAX_REDIRECTS = 5;
const ATTEMPTS = 3;
const USER_AGENT = "orchard-log-research-verifier/1 (reference check)";

const run = promisify(execFile);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// A source this script cannot judge: reported as MANUAL, not as a failure.
class ManualCheck extends Error {}
// A refusal or a dropped connection that may pass on a later attempt.
class Transient extends Error {}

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
async function fetchOnce(startUrl) {
  let url = startUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!sourceTrusted(url))
      throw new ManualCheck(`redirected off the trusted sources to ${url}`);
    await assertPublicHost(url);
    let res;
    try {
      res = await fetch(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          "user-agent": USER_AGENT,
          accept: "text/html,application/pdf;q=0.9,*/*;q=0.5",
        },
      });
    } catch (error) {
      throw new Transient(`could not connect (${error.cause?.code ?? error.message})`);
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location"), url).href;
      continue;
    }
    if ([401, 403].includes(res.status)) {
      throw new ManualCheck(`the site refused an automated request (HTTP ${res.status})`);
    }
    if ([429, 503].includes(res.status)) {
      const wait = Number(res.headers.get("retry-after"));
      throw Object.assign(
        new Transient(`the site refused an automated request (HTTP ${res.status})`),
        { waitMs: Number.isFinite(wait) && wait > 0 ? Math.min(wait, 30) * 1000 : 0 }
      );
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

// Retries rate limits (429, 503, honouring Retry-After up to 30 s) and
// dropped connections, waiting longer each time. A site that still refuses
// needs a manual check; 401 and 403 are not retried.
async function fetchSource(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fetchOnce(url);
    } catch (error) {
      if (!(error instanceof Transient)) throw error;
      if (attempt === ATTEMPTS) {
        throw /refused/.test(error.message)
          ? new ManualCheck(error.message)
          : new Error(error.message);
      }
      await sleep(error.waitMs || 3000 * attempt);
    }
  }
}

const cacheFile = (url) =>
  join(CACHE_DIR, createHash("sha256").update(url).digest("hex") + ".json");

async function cached(url, refresh) {
  if (refresh) return null;
  try {
    const file = cacheFile(url);
    if (Date.now() - (await stat(file)).mtimeMs > CACHE_DAYS * 86_400_000) return null;
    const entry = JSON.parse(await readFile(file, "utf8"));
    return entry.url === url && entry.version === CACHE_VERSION ? entry : null;
  } catch {
    return null;
  }
}

async function remember(url, entry) {
  try {
    await mkdir(CACHE_DIR, { recursive: true, mode: 0o700 });
    await writeFile(
      cacheFile(url),
      JSON.stringify({ url, version: CACHE_VERSION, ...entry }),
      { mode: 0o600 }
    );
  } catch {
    // A cache that cannot be written only costs a fetch next time.
  }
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

// The page, ready to search: { text, tokens, finalUrl }. Only the extracted
// text is cached, never the raw response.
async function loadSource(url, refresh) {
  if (!sourceTrusted(url))
    throw new ManualCheck("not a trusted source, check it by hand");
  let entry = await cached(url, refresh);
  if (!entry) {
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
    entry = { finalUrl: fetched.url, text: raw.slice(0, MAX_TEXT) };
    await remember(url, entry);
  }
  // A cached entry is re-checked like a fresh one: its final address must
  // still be trusted under the current list.
  if (!sourceTrusted(entry.finalUrl)) {
    throw new ManualCheck(`redirected off the trusted sources to ${entry.finalUrl}`);
  }
  const page = preparePage(entry.text);
  if (page.text.length < 200 && /not found|404|page unavailable/.test(page.text)) {
    throw new Error("page looks like a 'not found' page");
  }
  return { ...page, finalUrl: entry.finalUrl };
}

async function verifyFile(path, cache, refresh) {
  const results = [];
  const data = JSON.parse(await readFile(path, "utf8"));
  const errors = validateSpecies(data);
  if (errors.length) return errors.map((e) => ({ status: "FAIL", what: "file", why: e }));

  const names = [data.acceptedName, ...data.synonyms];
  const commonNames = data.commonNames ?? [];
  for (const [i, claim] of data.claims.entries()) {
    const what = `claim ${i + 1} ${claim.field}`;
    const source = data.sources[claim.source];
    if (!cache.has(source.url)) {
      cache.set(
        source.url,
        loadSource(source.url, refresh).catch((error) =>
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
    let byCommonName = false;
    let byGenus = false;
    const genus = /^genus:(.*)$/.exec(claim.scope)?.[1];
    const located = locateQuote(claim.quote, page);
    if (!located) problems.push("the quote is not on the page");
    if (!nameFound(names, page)) {
      // A common name or the genus only identifies the page near the quote.
      if (located && commonNameNear(commonNames, located)) byCommonName = true;
      else if (located && genus && genusNear(genus, located)) byGenus = true;
      else problems.push("the page does not name the plant");
    }
    if (located) {
      const support = valueSupported(claim, page);
      if (!support.ok) problems.push(support.reason);
    }
    if (problems.length) {
      results.push({ status: "FAIL", what, why: problems.join("; ") + via });
    } else if (byCommonName || byGenus) {
      const how = byGenus ? "the genus" : "a common name";
      results.push({
        status: "PASS*",
        what,
        why: `page names the plant only by ${how}${via}`,
      });
    } else {
      results.push({ status: "PASS", what, why: via.trim() || undefined });
    }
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

async function main(argv) {
  const refresh = argv.includes("--refresh");
  const args = argv.filter((a) => a !== "--refresh");
  const files = args.length ? args : await speciesFiles();
  if (files.length === 0) {
    console.log("No species files to verify.");
    return 0;
  }

  const cache = new Map();
  const counts = { PASS: 0, "PASS*": 0, MANUAL: 0, FAIL: 0 };
  for (const file of files) {
    let results;
    try {
      results = await verifyFile(file, cache, refresh);
    } catch (error) {
      results = [{ status: "FAIL", what: "file", why: error.message }];
    }
    console.log(`\n${printable(file)}`);
    for (const r of results) {
      counts[r.status]++;
      const why = r.why ? `: ${r.why}` : "";
      console.log(printable(`  ${r.status.padEnd(6)} ${r.what}${why}`));
    }
  }
  console.log(
    `\n${counts.PASS} passed, ${counts["PASS*"]} passed by common name or genus (review them), ` +
      `${counts.MANUAL} need a manual check, ${counts.FAIL} failed.`
  );
  return counts.FAIL ? 1 : 0;
}

process.exitCode = await main(process.argv.slice(2));
