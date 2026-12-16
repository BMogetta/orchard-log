# Species reference library

What published sources say about each species on the terrace, one file per
species, every value tied to a quote that can be checked. This is the
**reference** layer: it never holds anything about the owner's own plants
(observed fields, notes, care history), and the app's spec fields are only
filled from it when the owner adopts a value.

A file is written once per species and reused for every plant of that
species bought later.

## Process

1. **Identify.** Resolve the name with a taxonomic backbone (GBIF species
   match, POWO) to the accepted name, authority and synonyms. Synonyms can be
   ambiguous: some sources use _Citrus limonia_ for lemon, others for Rangpur
   lime. A synonym shared with another species is not listed, and a source
   that only uses an ambiguous name is not used.
2. **Research.** Collect claims from the sources below. Record everything
   generalisable that is found, not only what the app has a field for: data
   without a field goes under `candidate.<name>` and feeds the decision on
   which fields to add.
3. **Verify.** `pnpm research:verify` (see below). A claim that fails is
   fixed or removed, never kept.
4. **Review.** A reviewer with no prior context reads each quote against its
   value and the page around it (does "tolerates light frost" support
   `minTempC: -2`? is the quote about this species, or about a cultivar or
   the whole genus?), and every flagged claim is fixed, dropped, or kept
   with a note saying why the page supports it. Claims that passed only by a
   common name or the genus get the same reading.

The owner does not proofread the files claim by claim. A reference value
changes nothing until the owner adopts it into a tree's spec, and that is
where it is read with its quote and source.

## Sources

| Tier | What                                                                          | Examples                                                                                        |
| ---- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| 1    | University extension, government and FAO publications                         | UF/IFAS EDIS, UC ANR, INTA, FAO Ecocrop, USDA GRIN, Morton's _Fruits of Warm Climates_ (Purdue) |
| 2    | Botanic gardens and horticultural societies                                   | RHS, Kew                                                                                        |
| 3    | Nurseries, only when tiers 1 and 2 have nothing, and mostly for cultivar data |                                                                                                 |

Blogs and content sites are not sources. Wikipedia is not cited; the sources
it cites may be. Southern-hemisphere and Argentine sources come first for
anything that depends on season or climate.

Cultivar-level data is kept only for cultivars the owner grows. When the
owner's cultivar is unknown (a seedling, an unlabelled plant), a group of
cultivars from the region (for example INTA San Pedro's suggested peaches,
or Uruguayan feijoa cultivars from Canelones) may stand in for it; groups
from far climates are left out. Botanical varieties the owner grows
(nectarine, flat peach) use `variety:` scope.

When sources disagree, every value is kept with its source. Nothing is picked
silently.

## File format

`species/<genus>-<epithet>.json`, for example `species/citrus-limon.json`:

```json
{
  "acceptedName": "Citrus limon",
  "authority": "(L.) Osbeck",
  "taxonIds": { "gbif": 0, "powo": "" },
  "synonyms": [],
  "updatedAt": "YYYY-MM-DD",
  "sources": {
    "morton-lemon": {
      "url": "https://hort.purdue.edu/newcrop/morton/lemon.html",
      "title": "Lemon",
      "publisher": "Purdue University (Morton, Fruits of Warm Climates, 1987)",
      "tier": 1,
      "accessedAt": "YYYY-MM-DD",
      "archiveUrl": "https://web.archive.org/..."
    }
  },
  "claims": [
    {
      "field": "candidate.flowerKillTempC",
      "value": -1.7,
      "scope": "species",
      "region": "Florida, USA",
      "quote": "Flowers and young fruits are killed by 29º F",
      "conversion": { "kind": "F_to_C", "from": 29 },
      "note": "Flowers are more sensitive than the tree.",
      "source": "morton-lemon"
    }
  ]
}
```

- `field`: a spec field of the app (`minTempC`, `sunSpec`, `pruningTiming`...)
  or `candidate.<name>`. Observed fields are refused.
- `value`: for spec fields, the same type the app stores (an enum slug, a
  number, text). Months are written `{ "months": [9, 10] }`, ranges as
  `[min, max]`.
- `scope`: `species`; `cultivar:<name>` when the source speaks of one
  cultivar; `variety:<name>` for a botanical variety (`variety:nucipersica`,
  nectarine); `group:<name>` for a set of cultivars (`group:Blood oranges`);
  `genus:<Genus>` for a statement about the whole genus, which must be the
  genus of `acceptedName`.

Top-level keys besides `acceptedName`, `synonyms`, `updatedAt`, `sources` and
`claims`:

- `commonNames`: names that mean this plant and nothing else ("duraznero",
  "pessegueiro", "guayabo del país"; never "guayabo", which is also guava).
  One to four words, one of them five letters or more, no generic words.
- `backboneAcceptedName`, `taxonIds`, `authority`: taxonomy for readers. A
  backbone name that horticulture uses for another plant (GBIF's _Citrus
  aurantium_ for sweet orange) goes here and never in `synonyms`.
- `quote`: verbatim from the source, at most 600 characters. Parts may be
  joined with `...` when they appear in that order.
- `conversion`: when the value is not written as-is in the quote. `F_to_C`,
  `ft_to_m`, `in_to_cm`, or `hemisphere_shift` (northern-hemisphere months
  moved six months for Rosario). `from` is what the quote says.

## Verification

```bash
pnpm research:verify                         # every species file
pnpm research:verify research/species/x.json # one file
```

Only sources on a trusted host are checked automatically (`TRUSTED_SOURCES`
in `lib.js`: exact hosts such as `edis.ifas.ufl.edu`, or a host plus path
prefix such as `hort.purdue.edu/newcrop/`). Whole university domains are not
trusted, because their blog and personal-site subdomains are open to many
people. Addresses with a query string, search pages, and addresses that
spell out the quote are not checked either. Everything else, nurseries
included, is reported as `MANUAL` and is not fetched: a page that echoes its
own address back would otherwise contain any quote. Sites that refuse
automated requests (HTTP 401 or 403, or 429 and 503 after three attempts
that honour `Retry-After`) are `MANUAL` too, and so are GRIN and
FAO Ecocrop, whose pages live behind query strings. Adding a host is a
reviewed change to that list.

For every claim on a trusted source it fetches the page and checks that:

- the page exists (HTTP errors and "not found" pages fail), and every
  redirect stays on a trusted domain;
- the page names the plant as whole words (accepted name, a synonym, or the
  `C. limon` form), so `Citrus limon` does not match `Citrus limonia`. A
  page that only uses a listed common name passes as `PASS*` when that name
  is within 1000 characters of the quote; so does a `genus:` claim on a page
  that names the genus there as a botanical name ("the genus Citrus", "as
  espécies de Citrus", "Citrus spp."). `PASS*` claims get the same review
  as the rest, read with the extra doubt that the page may be about a
  relative;
- the quote is on the page, word for word after folding case, whitespace
  and typographic punctuation. With `...`, every part is at least 15
  characters and follows the previous one within 1000 characters;
- every number of the value is in one part of the quote, read where the
  quote sits on the page: the page decides whether a dash is a minus sign or
  a range ("5-10 °C" is 10, not -10), and a quote that cuts a number ("200"
  out of "1,200") is not found. "1,000" and "1.000" are a thousand, "3,5" is
  3.5, "2 3/4" is 2.75. Every month must be named on the page at the quote
  (spans such as "March to June", "ene-mar" or "25/08 al 15/09" count; a span
  stops at punctuation and numbers). Words that are also months ("may",
  "mar", "set", "out") count only where the page writes them as one. With a conversion, the source value must be in
  the quote and convert to the value. Numbers inside text values are checked
  the same way.

It refuses addresses on the local network, by name and by what the name
resolves to, at every redirect. PDFs are read with `pdftotext` (Homebrew
`poppler`, keep it updated since it parses files from the internet); without
it, their claims are reported as `MANUAL`. `archiveUrl` is recorded for
readers and is not fetched.

Whether an enum or a sentence is a fair reading of its quote is for step 4:
the script proves that the quote exists at a trusted source, not that the
value is the right reading of it.

Fetched pages are cached for a week in `~/.cache/orchard-log-research`
(only the extracted text, files readable by the owner only); `--refresh`
fetches them again. The last line counts `PASS`, `PASS*`, `MANUAL` and
`FAIL`; the command fails only on `FAIL`.
