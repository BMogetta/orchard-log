// Pure helpers for the species reference library: the shape of a species
// file, and the checks that tie every claim to text that really exists at a
// trusted source. No network or file access here, so all of it is unit
// tested; research/verify.js does the fetching.

import {
  SUN_VALUES,
  WATER_VALUES,
  PRUNING_TIMING_VALUES,
  FERTILIZER_TYPE_VALUES,
  DECIDUOUS_VALUES,
  SOIL_PH_VALUES,
  GROWTH_RATE_VALUES,
  CHILL_REQ_VALUES,
  WIND_TOLERANCE_VALUES,
  POLLINATION_VALUES,
} from "../src/data/model.js";

// --- Fields a claim may fill ----------------------------------------------
// Only the spec side of a tree. Observed fields, notes about the owner's own
// plants and identity fields are not listed, so a species file can never
// carry a value for them.

const enumField = (values) => ({
  kind: "enum",
  values: values.filter((v) => v !== "unknown"),
});
const NUMBER = { kind: "number" };
const TEXT = { kind: "text" };

export const SPEC_FIELDS = {
  referenceNotes: TEXT,
  sunSpec: enumField(SUN_VALUES),
  waterSpec: enumField(WATER_VALUES),
  minTempC: NUMBER,
  maxTempC: NUMBER,
  chillHoursRequired: enumField(CHILL_REQ_VALUES),
  chillHoursMinSpec: NUMBER,
  chillHoursMaxSpec: NUMBER,
  deciduous: enumField(DECIDUOUS_VALUES),
  matureHeightM: NUMBER,
  matureSpreadM: NUMBER,
  soilPhSpec: enumField(SOIL_PH_VALUES),
  growthRate: enumField(GROWTH_RATE_VALUES),
  windTolerance: enumField(WIND_TOLERANCE_VALUES),
  fertilizerType: enumField(FERTILIZER_TYPE_VALUES),
  fertilizerNotes: TEXT,
  pruningTiming: enumField(PRUNING_TIMING_VALUES),
  pruningNotes: TEXT,
  pollination: enumField(POLLINATION_VALUES),
  fruitingSeason: TEXT,
};

const isSpecField = (field) =>
  typeof field === "string" && Object.hasOwn(SPEC_FIELDS, field);

// Data the model has no field for yet. Recorded under "candidate.<name>" so
// research can show which fields are worth adding before the model changes.
const CANDIDATE = /^candidate\.[a-z][A-Za-z0-9]{1,63}$/;

export const CONVERSIONS = ["F_to_C", "ft_to_m", "in_to_cm", "hemisphere_shift"];
const TIERS = [1, 2, 3];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const SOURCE_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const MAX_QUOTE = 600;
const MAX_TEXT_VALUE = 2000;
// A common name: one to four words of letters. Short words only as
// connectors ("guayabo del país"), at least one word of five letters or
// more, and no generic word that could stand for any plant.
const COMMON_NAME_SHAPE = /^\p{L}+(?:[ '-]\p{L}+){0,3}$/u;
const NAME_CONNECTORS = new Set([
  "de",
  "del",
  "da",
  "do",
  "das",
  "dos",
  "la",
  "el",
  "of",
  "the",
]);
const GENERIC_WORDS = new Set([
  "with",
  "plant",
  "plants",
  "tree",
  "trees",
  "fruit",
  "fruits",
  "bush",
  "shrub",
  "flower",
  "species",
  "planta",
  "plantas",
  "árbol",
  "arbol",
  "árboles",
  "fruta",
  "frutas",
  "frutal",
  "frutales",
  "flor",
  "especie",
  "árvore",
  "arvore",
  "fruteira",
  "pianta",
]);
function commonNameOk(name) {
  if (typeof name !== "string" || !COMMON_NAME_SHAPE.test(name)) return false;
  const words = name.toLowerCase().split(/[ '-]/);
  if (words.some((w) => GENERIC_WORDS.has(w))) return false;
  if (words.some((w) => w.length < 4 && !NAME_CONNECTORS.has(w))) return false;
  return words.some((w) => w.length >= 5);
}

// A binomial, optionally an infraspecific rank or a hybrid ("Rubus ursinus
// × idaeus", "Citrus × limon").
const BOTANICAL_NAME =
  /^[A-Z][a-z-]+ (?:× )?[a-z][a-z-]+(?: (?:subsp\.|var\.|f\.) [a-z][a-z-]+| × [a-z][a-z-]+)?$/;

// --- Trusted sources ----------------------------------------------------------
// A claim can only pass on one of these exact hosts ("www." ignored), or on a
// host plus path prefix. Whole domains are not trusted: many universities give
// blogs and personal sites to anyone, and their search pages repeat whatever
// is in the address. Anything else, nurseries included, is reported for a
// manual check and is not fetched. Adding a host is a reviewed change here.

export const TRUSTED_SOURCES = [
  // University extension and research, United States
  "edis.ifas.ufl.edu",
  "journals.flvc.org/edis/",
  "ucanr.edu",
  "ccfruitandnuts.ucanr.edu",
  "homeorchard.ucanr.edu",
  "escholarship.org/content/",
  "hort.purdue.edu/newcrop/",
  "plants.ces.ncsu.edu/plants/",
  "content.ces.ncsu.edu",
  "aggie-horticulture.tamu.edu",
  "extension.msstate.edu/publications/",
  "extension.msstate.edu/sites/default/files/publications/",
  "extension.arizona.edu/sites/",
  "extension.psu.edu",
  "extension.uga.edu/publications/",
  "hgic.clemson.edu",
  "www.ctahr.hawaii.edu/oc/freepubs/",
  "extension.umn.edu",
  "extension.oregonstate.edu",
  "ask.ifas.ufl.edu/publication/", // where EDIS publications now redirect
  "ask.ifas.ufl.edu/en/publication/",
  "citrusvariety.ucr.edu", // UC Riverside Citrus Variety Collection
  // Argentina and the region
  "inta.gob.ar",
  "repositorio.inta.gob.ar",
  "argentina.gob.ar/inta/",
  "embrapa.br",
  "ainfo.cnptia.embrapa.br",
  "alice.cnptia.embrapa.br",
  "infoteca.cnptia.embrapa.br",
  "apct.sede.embrapa.br", // Pesquisa Agropecuária Brasileira, Embrapa's journal
  "agrocienciauruguay.uy", // Agrociencia Uruguay, Udelar and INIA
  // Government and international
  "fao.org",
  "openknowledge.fao.org",
  "plants.usda.gov",
  // Botanic gardens and taxonomy
  "powo.science.kew.org",
  "kew.org",
  "rhs.org.uk",
  "gbif.org/species/",
  "worldfloraonline.org/taxon/",
  "missouribotanicalgarden.org",
  "tropicos.org",
];

// Path segments of search and listing pages, which echo their input.
const SEARCH_SEGMENT =
  /(^|\/)(search|buscar|busqueda|búsqueda|find|results|tag|tags)(\/|$)/i;

const safeDecode = (text) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

// Whether a claim on this page can pass automatically: a trusted host (and
// path), no query string and no search page, so the address cannot carry
// text of its own choosing.
export function sourceTrusted(raw) {
  if (!urlAllowed(raw)) return false;
  const url = new URL(raw);
  if (url.search) return false;
  const path = safeDecode(url.pathname);
  if (SEARCH_SEGMENT.test(path)) return false;
  const host = url.hostname
    .toLowerCase()
    .replace(/\.$/, "")
    .replace(/^www\./, "");
  const target = `${host}${path}`;
  return TRUSTED_SOURCES.some((entry) => {
    const plain = entry.replace(/^www\./, "");
    return plain.includes("/") ? target.startsWith(plain) : host === plain;
  });
}

// Whether the address itself spells out the quote: a sign of a page that
// echoes its address, on any host.
export function urlEchoes(raw, quote) {
  let path;
  try {
    const url = new URL(raw);
    path = safeDecode(url.pathname + url.search);
  } catch {
    return false;
  }
  // Separators become spaces before normalising, which drops hyphens
  // between letters.
  const flat = (text) =>
    normalizeText(text.replace(/[-_/+=.,;:'"()]+/g, " "))
      .replace(/\s+/g, " ")
      .trim();
  const address = flat(path);
  return quote
    .split(/\s*(?:\.\.\.|\u2026|\[\.\.\.\])\s*/)
    .map(flat)
    .some((part) => part.length >= 8 && address.includes(part));
}

// --- Addresses the verifier may fetch -------------------------------------------
// It runs on the owner's machine, so a species file must not be able to point
// it at the machine itself or the local network. Names are checked here;
// verify.js also refuses any name that resolves to a private address.

export function urlAllowed(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password) return false;
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  const local = ["localhost", "local", "internal", "lan", "home.arpa", "localdomain"];
  if (local.some((s) => host === s || host.endsWith(`.${s}`))) return false;
  if (/^[\d.]+$/.test(host) || host.startsWith("[")) return false; // IP literals
  return host.includes(".");
}

const ipv4Private = (ip) => {
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = p;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && p[2] === 0) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
};

// Eight 16-bit groups of an IPv6 address, or null.
function ipv6Groups(addr) {
  let text = addr;
  const v4 = text.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) {
    const p = v4[1].split(".").map(Number);
    text =
      text.slice(0, -v4[1].length) +
      `${((p[0] << 8) | p[1]).toString(16)}:${((p[2] << 8) | p[3]).toString(16)}`;
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  const groups = [...head, ...Array(Math.max(fill, 0)).fill("0"), ...tail].map((g) =>
    parseInt(g, 16)
  );
  return groups.length === 8 &&
    groups.every((g) => Number.isInteger(g) && g >= 0 && g <= 0xffff)
    ? groups
    : null;
}

const groupsToIpv4 = (hi, lo) => `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`;

// Whether a resolved address is loopback, private, link-local, shared or
// otherwise not a public internet host. Unparseable input counts as private.
export function isPrivateAddress(ip) {
  const addr = String(ip).toLowerCase();
  if (/^\d+\.\d+\.\d+\.\d+$/.test(addr)) return ipv4Private(addr);
  const g = ipv6Groups(addr);
  if (!g) return true;
  if (g.every((x) => x === 0)) return true; // ::
  if (g.slice(0, 7).every((x) => x === 0) && g[7] === 1) return true; // ::1
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff)
    return ipv4Private(groupsToIpv4(g[6], g[7]));
  if (g[0] === 0x2002) return ipv4Private(groupsToIpv4(g[1], g[2])); // 6to4
  if (g[0] === 0x2001 && g[1] === 0) return true; // Teredo
  if (g[0] === 0x64 && g[1] === 0xff9b) return true; // NAT64
  return (
    (g[0] & 0xfe00) === 0xfc00 || // unique local
    (g[0] & 0xffc0) === 0xfe80 || // link-local
    (g[0] & 0xff00) === 0xff00 || // multicast
    g[0] === 0
  );
}

// --- Text normalisation ---------------------------------------------------

const ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  deg: "°",
  ordm: "°",
  ndash: "-",
  mdash: "-",
  minus: "-",
  rsquo: "'",
  lsquo: "'",
  rdquo: '"',
  ldquo: '"',
  hellip: "...",
  times: "×",
  frac12: "1/2",
  frac14: "1/4",
  frac34: "3/4",
};

const decodeEntities = (text) =>
  text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z][a-z0-9]{1,10});/gi, (whole, name) => {
    if (name[0] === "#") {
      const code =
        name[1] === "x" || name[1] === "X"
          ? parseInt(name.slice(2), 16)
          : parseInt(name.slice(1), 10);
      if (Object.hasOwn(WINDOWS_1252, code)) return WINDOWS_1252[code];
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : " ";
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });

// Old pages write Windows-1252 punctuation as numeric entities ("&#150;" for
// a dash), which are control characters in Unicode.
const WINDOWS_1252 = {
  130: "'",
  132: '"',
  133: "...",
  139: "'",
  145: "'",
  146: "'",
  147: '"',
  148: '"',
  150: "-",
  151: "-",
  155: "'",
};

const HIDDEN_ELEMENTS = ["script", "style", "noscript", "template"];
// Inline elements join their text to the neighbours ("<i>C</i>. <i>limon</i>"
// reads "C. limon"); every other tag separates words.
const INLINE_ELEMENTS = new Set([
  "a",
  "abbr",
  "b",
  "cite",
  "del",
  "em",
  "font",
  "i",
  "ins",
  "mark",
  "q",
  "s",
  "small",
  "span",
  "strong",
  "sub",
  "sup",
  "u",
]);

// End of the tag that starts at `lt` (the index of its ">"), skipping quoted
// attribute values, or -1.
function tagEnd(html, lt) {
  let quote = null;
  for (let j = lt + 1; j < html.length; j++) {
    const c = html[j];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") {
      if (/[=\s]/.test(html[j - 1])) quote = c;
    } else if (c === ">") {
      return j;
    }
  }
  return -1;
}

// Visible text of an HTML page: comments, scripts, styles and tags removed,
// entities decoded. A single forward scan, so a hostile page (thousands of
// unclosed "<script" or "<!--") costs linear time: an unclosed construct
// ends the text.
export function htmlToText(html) {
  // ASCII-only lowercasing keeps every index aligned with the original.
  const lower = html.replace(/[A-Z]/g, (c) => c.toLowerCase());
  let out = "";
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt === -1) {
      out += html.slice(i);
      break;
    }
    out += html.slice(i, lt);
    if (lower.startsWith("<!--", lt)) {
      const end = lower.indexOf("-->", lt + 4);
      if (end === -1) break;
      out += " ";
      i = end + 3;
      continue;
    }
    const name = lower.slice(lt).match(/^<\/?([a-z][a-z0-9-]*)/)?.[1];
    if (name && HIDDEN_ELEMENTS.includes(name) && lower[lt + 1] !== "/") {
      const end = lower.indexOf(`</${name}`, lt);
      if (end === -1) break;
      const close = lower.indexOf(">", end);
      if (close === -1) break;
      out += " ";
      i = close + 1;
      continue;
    }
    const gt = tagEnd(html, lt);
    if (gt === -1) break;
    if (!(name && INLINE_ELEMENTS.has(name))) out += " ";
    i = gt + 1;
  }
  return decodeEntities(out);
}

// Folds the differences that do not change what a text says: case, Unicode
// forms, typographic dashes and quotes, the ordinal sign used for degrees,
// soft hyphens, words split across a PDF line break, and runs of whitespace.
// The same folding with the case kept. `dropHyphens` also removes a hyphen
// between two letters: PDFs lose it at line breaks ("self-\ncompatible"
// becomes "selfcompatible"), so a quote that kept it is searched again in a
// copy of the page without them. Hyphens next to digits (signs, ranges) stay.
export function normalizeCased(text, { dropHyphens = false } = {}) {
  let out = text
    .replace(/º/g, "°") // "29º F": the ordinal sign, which NFKC turns into "o"
    .normalize("NFKC")
    .replace(/­/g, "")
    .replace(/⁄/g, "/")
    .replace(/([a-z])-[ \t]*\r?\n[ \t]*([a-z])/gi, "$1$2");
  if (dropHyphens) out = out.replace(/(\p{L})[‐‑-](?=\p{L})/gu, "$1");
  return out
    .replace(/[‐-―−]/g, "-")
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/…/g, "...")
    .replace(/×/g, "x")
    .replace(/\s+/g, " ")
    .trim();
}

export const normalizeText = (text, options) =>
  normalizeCased(text, options).toLowerCase();

// --- Numbers ------------------------------------------------------------------

const NUMBER_PATTERN =
  /\d+ \d\/\d+|\d\/\d+|\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d{1,3}(?:\.\d{3})+(?![\d,]|\.\d)|\d+(?:[.,]\d+)?/g;

const parseNumber = (raw) => {
  const fraction = raw.match(/^(?:(\d+) )?(\d)\/(\d+)$/);
  if (fraction)
    return Number(fraction[1] ?? 0) + Number(fraction[2]) / Number(fraction[3]);
  if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(raw)) return Number(raw.replace(/,/g, ""));
  if (/^\d{1,3}(?:\.\d{3})+$/.test(raw)) return Number(raw.replace(/\./g, "")); // "1.500" horas
  return Number(raw.replace(",", "."));
};

// Whether the "-" before a number at `dash` joins two values of a range
// ("10°-15°C", "7 -12 cm", "3-6 m", "28°F-32°F") rather than being a sign.
const rangeDash = (text, dash) =>
  /(?:\d|°|%)\s*$/.test(text.slice(Math.max(0, dash - 12), dash)) ||
  /\d\s?(?:°\s?[cf]?|[a-z]{1,3})\s*$/.test(text.slice(Math.max(0, dash - 12), dash));

// Signed numbers in normalised text, with where each one sits. A minus sign
// counts only after a word, a bracket or the start, not between two values;
// a dash glued to a word ("frost-2") gives a plain number. "1,000" and
// "1.000" are a thousand, "3,5" is 3.5, "2 3/4" is 2.75. Digits glued to a
// letter ("m2", "a1") are not numbers.
export function numberTokens(text) {
  const tokens = [];
  for (const m of text.matchAll(NUMBER_PATTERN)) {
    const at = m.index;
    const prev = text[at - 1] ?? " ";
    if (/[\p{L}\d]/u.test(prev)) continue;
    let start = at;
    let value = parseNumber(m[0]);
    if (prev === "-") {
      const beforeDash = text[at - 2] ?? " ";
      if (!rangeDash(text, at - 1) && !/\p{L}/u.test(beforeDash)) {
        value = -value;
        start = at - 1;
      }
    }
    tokens.push({ start, end: at + m[0].length, value });
  }
  return tokens;
}

export const numbersIn = (text) => numberTokens(normalizeText(text)).map((t) => t.value);

// --- Matching on the page -----------------------------------------------------

const WORD_CHAR = /[\p{L}\p{N}]/u;
const MIN_PART = 15;
const MAX_GAP = 1000;

// One searchable copy of the page: lowercase text, the same text with its
// case (for month names and genus capitals; null in the rare case where
// lowercasing changes the length, so indexes would not line up), and its
// numbers located once.
function pageVariant(rawText, dropHyphens) {
  const cased = normalizeCased(rawText, { dropHyphens });
  const text = cased.toLowerCase();
  return {
    dropHyphens,
    text,
    cased: cased.length === text.length ? cased : null,
    tokens: numberTokens(text),
  };
}

// The page as the checks read it: as written, and without hyphens between
// letters for quotes that only match that way. `text` and `tokens` are the
// first copy's.
export function preparePage(rawText) {
  const variants = [pageVariant(rawText, false), pageVariant(rawText, true)];
  return { ...variants[0], variants };
}

// The parts of a quote, split on "..." (an omission). Normalised.
export const quoteParts = (quote, options) =>
  normalizeText(quote, options)
    .split(/\s*(?:\.\.\.|\[\.\.\.\])\s*/)
    .filter(Boolean);

// A match must not start or end inside a word or a number: "2 °c" is not
// found in "-12 °c", "200 chill" not in "1,200 chill", "-2" not in "-2.5".
function cleanEdges(page, at, end) {
  const { text, tokens } = page;
  const before = text[at - 1] ?? " ";
  const after = text[end] ?? " ";
  if (WORD_CHAR.test(text[at]) && (WORD_CHAR.test(before) || before === "-"))
    return false;
  if (WORD_CHAR.test(text[end - 1]) && WORD_CHAR.test(after)) return false;
  if (/\d/.test(text[end - 1]) && /[.,]/.test(after) && /\d/.test(text[end + 1] ?? ""))
    return false;
  return !tokens.some(
    (t) => (t.start < at && at < t.end) || (t.start < end && end < t.end)
  );
}

function indexOfClean(page, needle, from) {
  const { text } = page;
  for (
    let at = text.indexOf(needle, from);
    at !== -1;
    at = text.indexOf(needle, at + 1)
  ) {
    if (cleanEdges(page, at, at + needle.length)) return at;
  }
  return -1;
}

// Where each part of the quote sits on one copy of the page, or null.
function locateIn(variant, quote) {
  const parts = quoteParts(quote, { dropHyphens: variant.dropHyphens });
  if (parts.length === 0) return null;
  if (parts.length > 1 && parts.some((p) => p.length < MIN_PART)) return null;
  const spans = [];
  let from = 0;
  for (const [n, part] of parts.entries()) {
    const at = indexOfClean(variant, part, from);
    if (at === -1) return null;
    if (n > 0 && at - from > MAX_GAP) return null;
    spans.push([at, at + part.length]);
    from = at + part.length;
  }
  return spans;
}

// Where the quote sits on the page: { variant, spans }, or null when it is
// not there. The page as written is tried first, then the copy without
// hyphens between letters. With omissions every part must be at least 15
// characters and follow the previous one within 1000 characters, so "Citrus
// limon ... -10" cannot stitch a number from anywhere on the page onto the
// plant's name.
export function locateQuote(quote, page) {
  for (const variant of page.variants) {
    const spans = locateIn(variant, quote);
    if (spans) return { variant, spans };
  }
  return null;
}

export const quoteFound = (quote, page) => locateQuote(quote, page) !== null;

// The page has to be about this plant: its accepted name, a synonym, or the
// abbreviated form ("C. limon"), as whole words anywhere on the page, so
// "Citrus limon" does not match "Citrus limonia".
export function nameFound(names, page) {
  return names.some((name) => {
    const full = normalizeText(name);
    if (indexOfClean(page, full, 0) !== -1) return true;
    const [genus, ...rest] = full.split(" ");
    return (
      rest.length > 0 && indexOfClean(page, `${genus[0]}. ${rest.join(" ")}`, 0) !== -1
    );
  });
}

// Every whole-word occurrence of `needle` within MAX_GAP characters of the
// located quote.
function occurrencesNear(variant, needle, spans) {
  const first = spans[0][0];
  const last = spans[spans.length - 1][1];
  const found = [];
  for (
    let at = indexOfClean(variant, needle, Math.max(0, first - MAX_GAP - needle.length));
    at !== -1 && at <= last + MAX_GAP;
    at = indexOfClean(variant, needle, at + 1)
  ) {
    found.push(at);
  }
  return found;
}

// Many local guides (INTA, Embrapa) only use the common name ("duraznero",
// "pessegueiro"). A species file lists the common names that mean this plant
// and nothing else; one of them, singular or plural, identifies the page when
// it is near the quote. verify.js reports such a claim apart.
export function commonNameNear(commonNames, located) {
  const { variant, spans } = located;
  return commonNames.some((name) => {
    const word = normalizeText(name, { dropHyphens: variant.dropHyphens });
    return [word, `${word}s`, `${word}es`].some(
      (form) => occurrencesNear(variant, form, spans).length > 0
    );
  });
}

// A claim scoped "genus:Citrus" speaks of the whole genus. The page must
// name the genus near the quote as a botanical name: capitalised and
// introduced as one ("the genus Citrus", "as espécies de Citrus") or
// followed by "spp." or "sp.". "Citrus" as an ordinary word does not count.
const GENUS_INTRO =
  /(?:genus|g[eêé]nero|species of|especies de|esp[eé]cies de|species in the)\s*$/i;
export function genusNear(genus, located) {
  const { variant, spans } = located;
  if (!variant.cased) return false;
  const needle = normalizeText(genus);
  return occurrencesNear(variant, needle, spans).some((at) => {
    const written = variant.cased.slice(at, at + needle.length);
    if (
      written[0] !== written[0].toUpperCase() ||
      written[0] === written[0].toLowerCase()
    ) {
      return false;
    }
    const before = variant.cased.slice(Math.max(0, at - 24), at);
    const after = variant.cased.slice(at + needle.length, at + needle.length + 6);
    return GENUS_INTRO.test(before) || /^\s+spp?\./.test(after);
  });
}

// --- Values ---------------------------------------------------------------------

const isNumber = (v) => typeof v === "number" && Number.isFinite(v);
const isPair = (v) =>
  Array.isArray(v) && v.length === 2 && v.every(isNumber) && v[0] <= v[1];
const isMonths = (v) =>
  v !== null &&
  typeof v === "object" &&
  !Array.isArray(v) &&
  Array.isArray(v.months) &&
  v.months.length > 0 &&
  v.months.every((m) => Number.isInteger(m) && m >= 1 && m <= 12) &&
  new Set(v.months).size === v.months.length;
const isRange = (v) =>
  v !== null && typeof v === "object" && !Array.isArray(v) && isPair(v.range);
const isText = (v) =>
  typeof v === "string" && v.trim() !== "" && v.length <= MAX_TEXT_VALUE;

const valueNumbers = (value) => {
  if (isNumber(value)) return [value];
  if (isPair(value)) return value;
  if (isRange(value)) return value.range;
  if (typeof value === "string") return numbersIn(value);
  return [];
};

const sameNumber = (a, b) => Math.abs(a - b) < 1e-9;

// --- Months ---------------------------------------------------------------------

// Month names in English, Spanish and Portuguese.
const MONTH_WORDS = [
  ["january", "enero", "janeiro"],
  ["february", "febrero", "fevereiro"],
  ["march", "marzo", "março"],
  ["april", "abril"],
  ["mayo", "maio"],
  ["june", "junio", "junho"],
  ["july", "julio", "julho"],
  ["august", "agosto"],
  ["september", "septiembre", "setiembre", "setembro"],
  ["october", "octubre", "outubro"],
  ["november", "noviembre", "novembro"],
  ["december", "diciembre", "dezembro"],
];
// Short forms. Those that are also ordinary words ("may", "mar", "set",
// "out", "ago", "dez", "mai") are homographs and count only when the page
// writes them like a month; the others always count.
const MONTH_SHORT = [
  ["jan", "ene"],
  ["feb", "fev"],
  ["mar"],
  ["apr", "abr"],
  ["may", "mai"],
  ["jun"],
  ["jul"],
  ["aug", "ago"],
  ["sep", "sept", "set"],
  ["oct", "out"],
  ["nov"],
  ["dec", "dic", "dez"],
];
const HOMOGRAPHS = new Set(["may", "mar", "set", "out", "ago", "dez", "mai"]);
const SPAN_WORDS = new Set([
  "to",
  "through",
  "thru",
  "until",
  "till",
  "-",
  "a",
  "al",
  "hasta",
  "até",
]);
// Words that may stand between the first month and the span word: "March
// and lasted until May", "maio e se estende até". Anything else ends the
// search, and so do punctuation and numbers, so a span never reaches into
// the next clause or the next column of a table.
const SPAN_CONNECTORS = new Set([
  "and",
  "lasted",
  "lasts",
  "continues",
  "continuing",
  "extends",
  "extending",
  "y",
  "se",
  "extiende",
  "prolonga",
  "e",
  "estende",
  "prolonga-se",
]);
const SPAN_REACH = 4;
// "between June and October", "entre maio e outubro": "and" joins a span only
// after one of these, within a few words before the first month.
const BETWEEN_WORDS = new Set(["between", "entre"]);
const AND_WORDS = new Set(["and", "y", "e"]);
// Words that may stand between the span word and the second month without
// changing which month it is: "to late May", "until the first days of
// December", "até meados de outubro", "a fines de mayo".
const SPAN_FILLERS = new Set([
  "early",
  "late",
  "mid",
  "middle",
  "end",
  "beginning",
  "the",
  "first",
  "last",
  "few",
  "days",
  "weeks",
  "of",
  "de",
  "del",
  "do",
  "da",
  "el",
  "los",
  "las",
  "os",
  "as",
  "fines",
  "finales",
  "fin",
  "principios",
  "comienzos",
  "inicios",
  "mediados",
  "meados",
  "início",
  "inicio",
  "fim",
  "final",
  "meses",
  "months",
]);
const FILLER_REACH = 4;
// A day and month written in numbers, as INTA's phenology tables do:
// "25/08 al 15/09". Both need two digits and nothing may follow, so "1/10
// inch", "1/100" and "3/10/2021" are not dates.
const TOKEN =
  /\p{L}+\.?|(?<![\d/.,])\d{2}\/\d{2}(?![\d/])|\d+(?:[.,/]\d+)*|[-,;:()]|\./gu;
const NUMERIC_DATE = /^(\d{2})\/(\d{2})$/;
const PUNCTUATION = new Set([",", ";", ":", "(", ")", "."]);

const fullMonth = (word) =>
  MONTH_WORDS.findIndex((names) => names.includes(word.toLowerCase())) + 1;
const shortMonth = (word) =>
  MONTH_SHORT.findIndex((names) => names.includes(word.toLowerCase())) + 1;
const capitalised = (word) =>
  word[0] !== word[0].toLowerCase() && word[0] === word[0].toUpperCase();

// Months a text names, with spans filled in: "from March to June" and
// "marzo-junio" give 3, 4, 5, 6; "November to February" wraps the year end.
// Pass the page's own text (case kept) at the quote, not the quote: the
// case of a homograph ("May" against "may") must be the page's.
export function monthsIn(text) {
  const tokens = text.normalize("NFKC").replace(/[‐-―]/g, "-").match(TOKEN) ?? [];
  const words = tokens.map((t) => (t === "." ? t : t.replace(/\.$/, "")));
  const lower = words.map((w) => w.toLowerCase());
  const isNumber = (i) => /^\d/.test(words[i] ?? "") && !NUMERIC_DATE.test(words[i]);
  const isStop = (i) => PUNCTUATION.has(words[i]) || isNumber(i);

  // First pass: what is a month on its own.
  const month = words.map((word) => {
    const date = word.match(NUMERIC_DATE);
    if (date) {
      const [day, m] = [Number(date[1]), Number(date[2])];
      return day >= 1 && day <= 31 && m >= 1 && m <= 12 ? m : 0;
    }
    const full = fullMonth(word);
    if (full) return full;
    const short = shortMonth(word);
    return short && !HOMOGRAPHS.has(word.toLowerCase()) ? short : 0;
  });
  // Second pass: a homograph counts when capitalised and ending a clause
  // ("Sept.", "in May;"), or when a span word, or "and" after a capital,
  // joins it to a month.
  words.forEach((word, i) => {
    const short = shortMonth(word);
    if (!short || !HOMOGRAPHS.has(word.toLowerCase())) return;
    const endsClause =
      tokens[i].endsWith(".") || i === words.length - 1 || PUNCTUATION.has(words[i + 1]);
    const joined = [
      [i - 2, i - 1],
      [i + 2, i + 1],
    ].some(
      ([m, s]) =>
        month[m] &&
        (SPAN_WORDS.has(lower[s]) || (capitalised(word) && AND_WORDS.has(lower[s])))
    );
    if ((capitalised(word) && endsClause) || joined) month[i] = short;
  });

  // The month that ends a span after the span word at `j`, skipping fillers.
  const spanEnd = (j) => {
    for (let k = j + 1; k <= j + 1 + FILLER_REACH && k < words.length; k++) {
      if (month[k]) return month[k];
      if (isStop(k) || !SPAN_FILLERS.has(lower[k])) return 0;
    }
    return 0;
  };
  const months = new Set();
  month.forEach((a, i) => {
    if (!a) return;
    months.add(a);
    const between = [i - 1, i - 2, i - 3, i - 4].some(
      (j) => j >= 0 && BETWEEN_WORDS.has(lower[j])
    );
    for (let j = i + 1; j <= i + SPAN_REACH && j < words.length; j++) {
      if (month[j] || isStop(j)) break;
      const spanWord = SPAN_WORDS.has(lower[j]) || (between && AND_WORDS.has(lower[j]));
      if (spanWord) {
        const b = spanEnd(j);
        if (b) {
          for (let m = a; m !== b; m = (m % 12) + 1) months.add(m);
          months.add(b);
        }
        break;
      }
      if (!SPAN_CONNECTORS.has(lower[j])) break;
    }
  });
  return months;
}

export const shiftHemisphere = (month) => ((month + 5) % 12) + 1;

// What a unit conversion turns `from` into.
export function convert(kind, from) {
  const numbers = valueNumbers(from);
  switch (kind) {
    case "F_to_C":
      return numbers.map((f) => ((f - 32) * 5) / 9);
    case "ft_to_m":
      return numbers.map((ft) => ft * 0.3048);
    case "in_to_cm":
      return numbers.map((inches) => inches * 2.54);
    default:
      return null;
  }
}

// Whether the quote, where it sits on the page, supports the claim's value:
// every number it states (or the number it was converted from) is in one part
// of the quote as the page reads it, sign included, and every month is
// named. Words-only claims (an enum, a sentence without numbers) are left to
// the human review. Assumes a claim that passed validateSpecies.
export function valueSupported(claim, page) {
  const { value, quote, conversion } = claim;
  const located = locateQuote(quote, page);
  if (!located) return { ok: false, reason: "the quote is not on the page" };
  const { variant, spans } = located;
  const spanNumbers = spans.map(([at, end]) =>
    variant.tokens.filter((t) => t.start >= at && t.end <= end).map((t) => t.value)
  );
  // Months are read from the page where the quote sits, with its case.
  const named = new Set(
    spans.flatMap(([at, end]) => [
      ...monthsIn((variant.cased ?? variant.text).slice(at, end)),
    ])
  );
  const inOnePart = (numbers) =>
    numbers.length === 0 ||
    spanNumbers.some((found) =>
      numbers.every((n) => found.some((f) => sameNumber(f, n)))
    );

  if (conversion?.kind === "hemisphere_shift") {
    const want = [...value.months].sort((a, b) => a - b).join(",");
    const got = conversion.from.months
      .map(shiftHemisphere)
      .sort((a, b) => a - b)
      .join(",");
    if (want !== got)
      return { ok: false, reason: "months do not match the shifted source months" };
    const missing = conversion.from.months.filter((m) => !named.has(m));
    return missing.length
      ? { ok: false, reason: `source months not in quote: ${missing.join(", ")}` }
      : { ok: true };
  }

  if (conversion) {
    const converted = convert(conversion.kind, conversion.from);
    const target = valueNumbers(value);
    const off = target.findIndex(
      (v, i) => Math.abs(v - converted[i]) > Math.max(0.5, Math.abs(converted[i]) * 0.05)
    );
    if (off !== -1) {
      return {
        ok: false,
        reason: `converted value ${target[off]} does not match ${converted[off].toFixed(2)}`,
      };
    }
    return inOnePart(valueNumbers(conversion.from))
      ? { ok: true }
      : { ok: false, reason: "source numbers not in one part of the quote" };
  }

  const numbers = valueNumbers(value);
  if (!inOnePart(numbers)) {
    return {
      ok: false,
      reason: `numbers not in one part of the quote: ${numbers.join(", ")}`,
    };
  }
  if (isMonths(value)) {
    const missing = value.months.filter((m) => !named.has(m));
    if (missing.length)
      return { ok: false, reason: `months not in quote: ${missing.join(", ")}` };
  }
  return { ok: true };
}

// --- Species file shape -----------------------------------------------------

function valueProblem(field, value) {
  if (isSpecField(field)) {
    const spec = SPEC_FIELDS[field];
    if (spec.kind === "enum") {
      return spec.values.includes(value)
        ? null
        : `value must be one of ${spec.values.join(", ")}`;
    }
    if (spec.kind === "number") return isNumber(value) ? null : "value must be a number";
    return isText(value) ? null : "value must be text";
  }
  const ok = [isNumber, isPair, isRange, isMonths, isText].some((test) => test(value));
  return ok
    ? null
    : "value must be a number, [min, max], { range: [min, max] }, { months: [1-12...] } or text";
}

function conversionProblem(claim) {
  const { kind, from } = claim.conversion;
  if (!CONVERSIONS.includes(kind))
    return `conversion.kind must be one of ${CONVERSIONS.join(", ")}`;
  if (kind === "hemisphere_shift") {
    return isMonths(claim.value) && isMonths(from)
      ? null
      : "hemisphere_shift needs { months } in both value and from";
  }
  const numeric = (v) => isNumber(v) || isPair(v) || isRange(v);
  if (!numeric(claim.value) || !numeric(from)) {
    return `${kind} needs a number, [min, max] or { range } in both value and from`;
  }
  return valueNumbers(claim.value).length === valueNumbers(from).length
    ? null
    : `${kind}: value and from have a different shape`;
}

// Every problem in a species file, as strings. Empty when the file is valid.
export function validateSpecies(data) {
  const errors = [];
  if (!data || typeof data !== "object" || Array.isArray(data))
    return ["file must hold an object"];

  if (!BOTANICAL_NAME.test(data.acceptedName ?? "")) {
    errors.push("acceptedName must be a botanical name, e.g. 'Citrus limon'");
  }
  if (
    !Array.isArray(data.synonyms) ||
    !data.synonyms.every((s) => BOTANICAL_NAME.test(s ?? ""))
  ) {
    errors.push("synonyms must be a list of botanical names");
  }
  if (
    data.commonNames != null &&
    !(Array.isArray(data.commonNames) && data.commonNames.every(commonNameOk))
  ) {
    errors.push("commonNames must be a list of names (letters, spaces, hyphens)");
  }
  if (!ISO_DATE.test(data.updatedAt ?? "")) errors.push("updatedAt must be YYYY-MM-DD");

  const sources = data.sources;
  const sourcesOk = sources && typeof sources === "object" && !Array.isArray(sources);
  if (!sourcesOk) {
    errors.push("sources must be an object keyed by source id");
  } else {
    for (const [id, source] of Object.entries(sources)) {
      if (!SOURCE_ID.test(id)) {
        errors.push("source ids must be lowercase letters, digits and dashes");
        continue;
      }
      if (!source || typeof source !== "object") {
        errors.push(`source '${id}' must be an object`);
        continue;
      }
      if (!urlAllowed(source.url))
        errors.push(`source '${id}': url must be a public https address`);
      if (source.archiveUrl != null && !urlAllowed(source.archiveUrl)) {
        errors.push(`source '${id}': archiveUrl must be a public https address`);
      }
      if (!isText(source.title)) errors.push(`source '${id}': title is required`);
      if (!isText(source.publisher)) errors.push(`source '${id}': publisher is required`);
      if (!TIERS.includes(source.tier))
        errors.push(`source '${id}': tier must be 1, 2 or 3`);
      if (!ISO_DATE.test(source.accessedAt ?? "")) {
        errors.push(`source '${id}': accessedAt must be YYYY-MM-DD`);
      }
    }
  }

  if (!Array.isArray(data.claims) || data.claims.length === 0) {
    errors.push("claims must be a non-empty list");
    return errors;
  }
  data.claims.forEach((claim, i) => {
    const at = `claim ${i + 1}`;
    if (!claim || typeof claim !== "object") {
      errors.push(`${at} must be an object`);
      return;
    }
    const fieldOk = isSpecField(claim.field) || CANDIDATE.test(claim.field ?? "");
    if (!fieldOk) {
      errors.push(`${at}: field is not a spec field or candidate.<name>`);
    } else {
      const problem = valueProblem(claim.field, claim.value);
      if (problem) errors.push(`${at} (${claim.field}): ${problem}`);
    }
    if (
      !/^(species|(cultivar|variety|group|genus):[^\n]{1,80})$/.test(claim.scope ?? "")
    ) {
      errors.push(
        `${at}: scope must be 'species' or cultivar:, variety:, group:, genus:<name>`
      );
    }
    if (!(
      typeof claim.quote === "string" &&
      claim.quote.trim() &&
      claim.quote.length <= MAX_QUOTE
    )) {
      errors.push(`${at}: quote is required, at most ${MAX_QUOTE} characters`);
    }
    if (
      !sourcesOk ||
      typeof claim.source !== "string" ||
      !Object.hasOwn(sources, claim.source)
    ) {
      errors.push(`${at}: source is not in sources`);
    }
    const genusScope = /^genus:(.*)$/.exec(claim.scope ?? "")?.[1];
    if (genusScope && genusScope !== String(data.acceptedName ?? "").split(" ")[0]) {
      errors.push(`${at}: scope genus: must name the genus of acceptedName`);
    }
    if (claim.conversion != null) {
      if (typeof claim.conversion !== "object")
        errors.push(`${at}: conversion must be an object`);
      else {
        const problem = conversionProblem(claim);
        if (problem) errors.push(`${at}: ${problem}`);
      }
    }
  });
  return errors;
}

// Untrusted text (from a species file or a web page) made safe to print:
// control and format characters, including terminal escape sequences and
// bidirectional overrides, are replaced.
export const printable = (text) =>
  // Matching control characters is the point of this pattern.
  // eslint-disable-next-line no-control-regex
  String(text).replace(/[\u0000-\u001f\u007f-\u009f\p{Cf}]/gu, "?");
