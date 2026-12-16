// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
  commonNameNear,
  genusNear,
  locateQuote,
  htmlToText,
  isPrivateAddress,
  monthsIn,
  nameFound,
  normalizeText,
  numbersIn,
  preparePage,
  printable,
  quoteFound,
  shiftHemisphere,
  sourceTrusted,
  urlAllowed,
  urlEchoes,
  validateSpecies,
  valueSupported,
} from "../research/lib.js";

const page = (html) => preparePage(htmlToText(html));
const text = (html) => normalizeText(htmlToText(html));

// A claim checked against a page whose text is `pageText`.
const supported = (pageText, claim) =>
  valueSupported(claim, page(`<p>${pageText}</p>`)).ok;

const validFile = () => ({
  acceptedName: "Citrus limon",
  synonyms: ["Citrus limonum"],
  updatedAt: "2026-12-15",
  sources: {
    "ext-lemon": {
      url: "https://edis.ifas.ufl.edu/publication/HS1153",
      title: "Lemon growing guide",
      publisher: "UF/IFAS Extension",
      tier: 1,
      accessedAt: "2026-12-15",
    },
  },
  claims: [
    {
      field: "minTempC",
      value: -2,
      scope: "species",
      quote: "Lemons are damaged below -2 °C.",
      source: "ext-lemon",
    },
  ],
});

const withClaim = (claim) => {
  const file = validFile();
  file.claims[0] = { ...file.claims[0], ...claim };
  return file;
};

describe("page text", () => {
  it("drops scripts, styles, tags and comments and decodes entities", () => {
    expect(
      text(
        "<p>Hardy&nbsp;to <b>28&deg;F</b></p><script>var x='28°F gone'</script>" +
          "<STYLE>p{}</STYLE><!-- hidden --><scripts-list>kept</scripts-list>&#8211;&#x2014;"
      )
    ).toBe("hardy to 28°f kept --");
  });

  it("joins inline markup and skips '>' inside attribute values", () => {
    expect(text("<i>C</i>. <i>limon</i> grows")).toBe("c. limon grows");
    expect(text('<a title="x>y" href="/a">link</a> text')).toBe("link text");
  });

  it("folds punctuation, the ordinal degree sign, soft hyphens and PDF line breaks", () => {
    expect(
      normalizeText("Frost‑sensitive “young” trees − cold-\nhardy wi­nter 29º F")
    ).toBe('frost-sensitive "young" trees - coldhardy winter 29° f');
  });

  it("stays fast on hostile markup", () => {
    const started = Date.now();
    htmlToText("<script".repeat(80_000));
    htmlToText("<!--".repeat(80_000));
    htmlToText("<".repeat(320_000));
    htmlToText('<a title="'.repeat(80_000));
    normalizeText("a-".repeat(160_000) + "\n");
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe("numbers", () => {
  it.each([
    ["hardy to -2 °C, or −3", [-2, -3]],
    ["28°F (-2°C)", [28, -2]],
    ["1,000 chill hours; 3,5 m", [1000, 3.5]],
    ["1.000-1.200 horas de frío", [1000, 1200]],
    ["1.500 horas; pH 5.5-6.5", [1500, 5.5, 6.5]],
    ["grows 3-6 m, or 3–6 m", [3, 6, 3, 6]],
    ["10°-15°C and 10°C-15°C", [10, 15, 10, 15]],
    ["(7 -12 cm)", [7, 12]],
    ["zones 9b-11", [9, 11]],
    ["frost-2", [2]],
    ["2 3/4 to 4 3/4 in", [2.75, 4.75]],
    ["10 m² and a1 cells", [10]],
  ])("reads %s", (input, expected) => {
    expect(numbersIn(input)).toEqual(expected);
  });
});

describe("months", () => {
  it.each([
    ["Flowers from March to June", [3, 4, 5, 6]],
    ["florece de marzo a junio", [3, 4, 5, 6]],
    ["November–February", [1, 2, 11, 12]],
    ["setiembre y octubre", [9, 10]],
    ["cosecha ene-mar", [1, 2, 3]],
    ["Harvest in May; Sept. to Nov.", [5, 9, 10, 11]],
    ["Flowers in May and June", [5, 6]],
    ["plants may flower near the sea, cerca del mar", []],
    ["Mar del Plata has mild winters", []],
    ["May be pruned after harvest", []],
  ])("reads %s", (input, expected) => {
    expect([...monthsIn(input)].sort((a, b) => a - b)).toEqual(expected);
  });

  it("shifts northern months by six for the southern hemisphere", () => {
    expect([3, 4, 9, 12].map(shiftHemisphere)).toEqual([9, 10, 3, 6]);
  });
});

describe("quote", () => {
  const p = page(
    "<p>The lemon tree is <em>very</em> sensitive to frost. Fruit set occurs in spring.</p>"
  );

  it("is found despite markup and whitespace", () => {
    expect(quoteFound("The lemon tree is very  sensitive to frost.", p)).toBe(true);
  });

  it("may skip text with an ellipsis, in order", () => {
    expect(quoteFound("The lemon tree is very ... Fruit set occurs in spring", p)).toBe(
      true
    );
    expect(quoteFound("Fruit set occurs in spring ... The lemon tree is very", p)).toBe(
      false
    );
  });

  it("refuses short parts and long gaps around an ellipsis", () => {
    expect(quoteFound("lemon tree ... spring", p)).toBe(false);
    const far = page(
      `<p>Citrus limon grows well. ${"filler ".repeat(300)} Damaged at -10 °C here.</p>`
    );
    expect(quoteFound("Citrus limon grows well ... Damaged at -10 °C here", far)).toBe(
      false
    );
  });

  it("is not found when a word was changed, or when it cuts a word or a number", () => {
    expect(quoteFound("The lemon tree is very tolerant of frost.", p)).toBe(false);
    expect(quoteFound("   ...   ", p)).toBe(false);
    expect(quoteFound("emon tree", p)).toBe(false);
    expect(quoteFound("2 °c", page("hardy to -12 °C"))).toBe(false);
    expect(quoteFound("200 chill hours", page("needs 1,200 chill hours"))).toBe(false);
    expect(quoteFound("5 m tall", page("grows 1.5 m tall"))).toBe(false);
    expect(quoteFound("hardy to -2", page("hardy to -2.5 °C"))).toBe(false);
  });
});

describe("plant name on the page", () => {
  it("accepts the full name, a synonym or the abbreviated genus", () => {
    expect(nameFound(["Citrus limon"], page("<i>Citrus limon</i> (L.)"))).toBe(true);
    expect(
      nameFound(["Citrus limon", "Citrus limonum"], page("old name Citrus limonum"))
    ).toBe(true);
    expect(nameFound(["Citrus limon"], page("<i>C</i>. <i>limon</i> grows"))).toBe(true);
    expect(nameFound(["Citrus × limon"], page("Citrus x limon"))).toBe(true);
  });

  it("rejects another plant, including a longer name that starts the same", () => {
    expect(nameFound(["Citrus limon"], page("Citrus sinensis care"))).toBe(false);
    expect(nameFound(["Citrus limon"], page("Rangpur lime, Citrus limonia"))).toBe(false);
    expect(nameFound(["Citrus limon"], page("C. limonia"))).toBe(false);
  });
});

describe("value supported by the quote, as the page reads it", () => {
  const sentence = "Damaged below -2 °C; grows 3 to 6 m tall.";
  const claim = (extra) => ({ quote: sentence, ...extra });

  it("needs every number of the value in the quote, with its sign", () => {
    expect(supported(sentence, claim({ value: -2 }))).toBe(true);
    expect(supported(sentence, claim({ value: [3, 6] }))).toBe(true);
    expect(supported(sentence, claim({ value: -4 }))).toBe(false);
    expect(supported(sentence, claim({ value: 2 }))).toBe(false);
  });

  it("reads the sign from the page, not from where the quote starts", () => {
    expect(
      supported("ranges 5-10 °C in winter", { quote: "-10 °C in winter", value: -10 })
    ).toBe(false);
    expect(
      supported("fruit (7 -12 cm) long", { quote: "-12 cm) long", value: -12 })
    ).toBe(false);
  });

  it("needs the numbers in one part of a quote with omissions", () => {
    const pageText =
      "Hardy to 2 °C in shelter, it grows well. In the open it loses leaves at 5 °C.";
    expect(
      supported(pageText, {
        quote: "Hardy to 2 °C in shelter ... loses leaves at 5 °C",
        value: [2, 5],
      })
    ).toBe(false);
  });

  it("checks numbers written inside text values", () => {
    expect(
      supported("Hardy to -2 °C.", { quote: "Hardy to -2 °C.", value: "Hardy to -40 °C" })
    ).toBe(false);
    expect(
      supported("Hardy to -2 °C.", { quote: "Hardy to -2 °C.", value: "Hardy to -2 °C" })
    ).toBe(true);
  });

  it("checks a Fahrenheit conversion and the source number", () => {
    const quote = "Mature trees tolerate 28°F briefly.";
    const ok = { quote, value: -2.2, conversion: { kind: "F_to_C", from: 28 } };
    expect(supported(quote, ok)).toBe(true);
    expect(supported(quote, { ...ok, value: 2 })).toBe(false);
    expect(supported(quote, { ...ok, conversion: { kind: "F_to_C", from: 26 } })).toBe(
      false
    );
  });

  it("checks inches with fractions to centimetres", () => {
    const quote = "Fruit 2 3/4 to 4 3/4 in long.";
    const conversion = { kind: "in_to_cm", from: [2.75, 4.75] };
    expect(supported(quote, { quote, value: [7, 12], conversion })).toBe(true);
  });

  it("needs months named in the quote", () => {
    const months = (quote, m) => supported(quote, { quote, value: { months: m } });
    expect(months("Flowers from September to October.", [9, 10])).toBe(true);
    expect(months("Florece en setiembre y octubre.", [9, 10])).toBe(true);
    expect(months("Flowers in September.", [9, 11])).toBe(false);
  });

  it("checks a hemisphere shift against the source months", () => {
    const quote = "Blooms in March and April.";
    const shift = (from) =>
      supported(quote, {
        quote,
        value: { months: [9, 10] },
        conversion: { kind: "hemisphere_shift", from: { months: from } },
      });
    expect(shift([3, 4])).toBe(true);
    expect(shift([3, 5])).toBe(false);
  });
});

describe("addresses", () => {
  it("allows public https pages", () => {
    expect(urlAllowed("https://edis.ifas.ufl.edu/publication/HS1234")).toBe(true);
  });

  it.each([
    "http://example.org/page",
    "file:///etc/passwd",
    "https://localhost/x",
    "https://localhost./x",
    "https://foo.localhost./x",
    "https://router.local./x",
    "https://127.0.0.1/x",
    "https://2130706433/x",
    "https://[::1]/x",
    "https://10.0.0.5/x",
    "https://nas.lan/x",
    "https://user:pass@example.org/x",
    "https://intranet/x",
    "not a url",
  ])("refuses %s", (url) => {
    expect(urlAllowed(url)).toBe(false);
  });

  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.20.0.1",
    "192.168.1.1",
    "169.254.1.1",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "::",
    "::ffff:127.0.0.1",
    "fd00::1",
    "fe80::1",
    "2002:7f00:1::",
    "2001:0:4136:e378::1",
    "64:ff9b::a00:1",
    "garbage",
  ])("treats %s as private", (ip) => {
    expect(isPrivateAddress(ip)).toBe(true);
  });

  it.each(["8.8.8.8", "128.227.1.1", "2606:4700::1111", "2002:0808:0808::1"])(
    "treats %s as public",
    (ip) => {
      expect(isPrivateAddress(ip)).toBe(false);
    }
  );
});

describe("trusted sources", () => {
  it("trusts listed hosts and path prefixes", () => {
    expect(sourceTrusted("https://edis.ifas.ufl.edu/publication/HS1153")).toBe(true);
    expect(sourceTrusted("https://hort.purdue.edu/newcrop/morton/lemon.html")).toBe(true);
    expect(sourceTrusted("https://www.rhs.org.uk/plants/123/citrus-limon/details")).toBe(
      true
    );
    expect(sourceTrusted("https://inta.gob.ar/documentos/x")).toBe(true);
  });

  it.each([
    "https://httpbin.org/base64/Q2l0cnVz",
    "https://en.wikipedia.org/wiki/Lemon",
    "https://blogs.ifas.ufl.edu/news/citrus",
    "https://sites.psu.edu/anything/",
    "https://hort.purdue.edu/other/page.html",
    "https://ufl.edu.attacker.example/x",
    "https://notedis.ifas.ufl.edu/x",
    "https://edis.ifas.ufl.edu/search?q=Citrus+limon+-40",
    "https://edis.ifas.ufl.edu/search/citrus%20limon/",
    "https://inta.gob.ar/buscar/citrus",
  ])("does not trust %s", (url) => {
    expect(sourceTrusted(url)).toBe(false);
  });

  it("notices an address that spells out the quote", () => {
    const quote = "Citrus limon mature trees are hardy to -15 C";
    expect(
      urlEchoes(
        "https://edis.ifas.ufl.edu/x/Citrus%20limon%20mature%20trees%20are%20hardy%20to%20-15%20C/",
        quote
      )
    ).toBe(true);
    expect(
      urlEchoes(
        "https://edis.ifas.ufl.edu/x/citrus-limon-mature-trees-are-hardy-to-15-c",
        quote
      )
    ).toBe(true);
    expect(urlEchoes("https://edis.ifas.ufl.edu/publication/HS1153", quote)).toBe(false);
  });
});

describe("species file", () => {
  it("accepts a valid file", () => {
    expect(validateSpecies(validFile())).toEqual([]);
  });

  it("accepts hybrid names", () => {
    expect(
      validateSpecies({ ...validFile(), acceptedName: "Rubus ursinus × idaeus" })
    ).toEqual([]);
    expect(validateSpecies({ ...validFile(), acceptedName: "Citrus × limon" })).toEqual(
      []
    );
  });

  it("refuses synonyms that are not botanical names", () => {
    expect(validateSpecies({ ...validFile(), synonyms: ["the"] }).join()).toMatch(
      /synonyms/
    );
  });

  it("refuses observed fields, unknown fields and inherited property names", () => {
    const fields = [
      "observedSun",
      "quirks",
      "observedWaterNotes",
      "label",
      "careSchedule",
      "constructor",
      "toString",
      "__proto__",
    ];
    for (const field of fields) {
      expect(validateSpecies(withClaim({ field, value: "x" })).join()).toMatch(
        /not a spec field/
      );
    }
  });

  it("accepts candidate fields with a known value shape", () => {
    for (const value of [3, [1, 2], { range: [1, 2] }, { months: [9] }, "text"]) {
      expect(
        validateSpecies(withClaim({ field: "candidate.floweringMonths", value }))
      ).toEqual([]);
    }
  });

  it("refuses empty or malformed values", () => {
    const values = [
      [],
      { months: [] },
      { months: [13] },
      { months: [1.5] },
      { range: [] },
      [2, 1],
      { min: -40 },
      null,
      "",
    ];
    for (const value of values) {
      expect(
        validateSpecies(withClaim({ field: "candidate.x1", value })).length
      ).toBeGreaterThan(0);
    }
  });

  it("checks enum and number values against the model", () => {
    const file = validFile();
    file.claims.push({ ...file.claims[0], field: "sunSpec", value: "unknown" });
    file.claims.push({ ...file.claims[0], field: "sunSpec", value: "lots" });
    file.claims.push({ ...file.claims[0], field: "maxTempC", value: "40" });
    file.claims.push({ ...file.claims[0], field: "sunSpec", value: "full-sun" });
    expect(validateSpecies(file)).toHaveLength(3);
  });

  it("needs a known source, a quote and a valid scope", () => {
    expect(
      validateSpecies(withClaim({ source: "missing", quote: "", scope: "everywhere" }))
    ).toHaveLength(3);
    expect(validateSpecies(withClaim({ source: "toString" })).join()).toMatch(
      /not in sources/
    );
  });

  it("refuses a source pointing at the local network", () => {
    const file = validFile();
    file.sources["ext-lemon"].url = "https://192.168.1.1/lemon";
    expect(validateSpecies(file).join()).toMatch(/public https/);
  });

  it("only accepts a conversion that fits the value", () => {
    const bad = [
      { value: -2, conversion: { kind: "guess", from: 1 } },
      { value: -40, conversion: { kind: "hemisphere_shift", from: {} } },
      { field: "candidate.x1", value: "-40 C", conversion: { kind: "F_to_C", from: [] } },
      { value: -2, conversion: { kind: "F_to_C", from: [28, 30] } },
      {
        field: "candidate.x1",
        value: { months: [9] },
        conversion: { kind: "hemisphere_shift", from: { months: [] } },
      },
    ];
    for (const claim of bad) {
      expect(validateSpecies(withClaim(claim)).length).toBeGreaterThan(0);
    }
    expect(
      validateSpecies(
        withClaim({ value: -2.2, conversion: { kind: "F_to_C", from: 28 } })
      )
    ).toEqual([]);
  });
});

describe("output", () => {
  it("drops terminal control sequences and bidirectional overrides", () => {
    expect(printable("field\u001b]52;c;aGk=\u0007 ok‮")).toBe("field?]52;c;aGk=? ok?");
  });
});

describe("pilot additions", () => {
  it.each([
    ["floresce de setembro a novembro", [9, 10, 11]],
    ["colheita de fevereiro até abril", [2, 3, 4]],
    ["began in March and lasted until May", [3, 4, 5]],
    ["plena floración 25/08 al 15/09", [8, 9]],
    ["fruit 2 3/4 in long", []],
    ["Out. a dez.", [10, 11, 12]],
    ["get out of the way", []],
  ])("reads months in %s", (input, expected) => {
    expect([...monthsIn(input)].sort((a, b) => a - b)).toEqual(expected);
  });

  it("does not let a span reach past another month", () => {
    expect(
      [...monthsIn("flowers in March, fruit in June until August")].sort((a, b) => a - b)
    ).toEqual([3, 6, 7, 8]);
  });

  it("reads Windows-1252 dashes written as entities", () => {
    expect(text("below freezing &#150; 30 °F")).toBe("below freezing - 30 °f");
  });

  it("finds a listed common name, singular or plural, near the quote", () => {
    const near = (names, html, quote) => {
      const p = page(html);
      return commonNameNear(names, locateQuote(quote, p));
    };
    const q = "florece a fines del invierno";
    expect(near(["duraznero"], `<p>El duraznero ${q}.</p>`, q)).toBe(true);
    expect(near(["duraznero"], `<p>Los durazneros: ${q}.</p>`, q)).toBe(true);
    expect(near(["naranjo"], `<p>el naranjado del cielo ${q}</p>`, q)).toBe(false);
    expect(near([], `<p>duraznero ${q}</p>`, q)).toBe(false);
    const far = `<p>Duraznero.</p><p>${"otro texto ".repeat(150)}</p><p>${q}</p>`;
    expect(near(["duraznero"], far, q)).toBe(false);
  });

  it("validates common names", () => {
    expect(
      validateSpecies({
        ...validFile(),
        commonNames: ["duraznero", "pessegueiro", "flat peach"],
      })
    ).toEqual([]);
    for (const bad of [["a"], ["ab c"], [""], ["peach <b>"], "peach", [1]]) {
      expect(validateSpecies({ ...validFile(), commonNames: bad }).join()).toMatch(
        /commonNames/
      );
    }
  });

  it("accepts variety and group scopes", () => {
    for (const scope of ["variety:nucipersica", "group:Blood oranges", "cultivar:Moro"]) {
      expect(validateSpecies(withClaim({ scope }))).toEqual([]);
    }
    expect(validateSpecies(withClaim({ scope: "region:Rosario" })).join()).toMatch(
      /scope/
    );
  });

  it("trusts the new UF/IFAS, UC Riverside and Embrapa addresses", () => {
    expect(sourceTrusted("https://ask.ifas.ufl.edu/publication/HS1424")).toBe(true);
    expect(sourceTrusted("https://citrusvariety.ucr.edu/citrus/moro.html")).toBe(true);
    expect(
      sourceTrusted(
        "https://www.infoteca.cnptia.embrapa.br/infoteca/bitstream/doc/1/x.pdf"
      )
    ).toBe(true);
    expect(sourceTrusted("https://ask.ifas.ufl.edu/questions/123")).toBe(false);
  });
});

describe("round 3", () => {
  it.each([
    ["colheita entre maio e outubro", [5, 6, 7, 8, 9, 10]],
    ["entre os meses de junho e outubro", [6, 7, 8, 9, 10]],
    ["cosecha entre marzo y mayo", [3, 4, 5]],
    ["from early March to late May", [3, 4, 5]],
    ["from the end of October through the first days of December", [10, 11, 12]],
    ["se inicia em maio e se estende até meados de outubro", [5, 6, 7, 8, 9, 10]],
    ["florece en marzo y fructifica en mayo", [3, 5]],
    ["flowers in March, which leads to fruit in June", [3, 6]],
  ])("reads months in %s", (input, expected) => {
    expect([...monthsIn(input)].sort((a, b) => a - b)).toEqual(expected);
  });

  it("matches words whether or not a PDF kept their hyphen", () => {
    expect(
      quoteFound("trees are self-compatible", page("<p>trees are selfcompatible</p>"))
    ).toBe(true);
    expect(
      quoteFound("trees are selfcompatible", page("<p>trees are self-compatible</p>"))
    ).toBe(true);
    expect(numbersIn("zones 9b-11 and 10°C-15°C")).toEqual([9, 11, 10, 15]);
  });

  it("accepts a genus scope and the new trusted hosts", () => {
    expect(validateSpecies(withClaim({ scope: "genus:Citrus" }))).toEqual([]);
    expect(sourceTrusted("https://citrusvariety.ucr.edu/crc3830")).toBe(true);
    expect(sourceTrusted("https://ask.ifas.ufl.edu/en/publication/MG374")).toBe(true);
    expect(
      sourceTrusted("https://agrocienciauruguay.uy/index.php/agrociencia/article/view/1")
    ).toBe(true);
  });
});

describe("genus scope", () => {
  it("finds the genus near the quote only as a botanical name", () => {
    const near = (html, quote) => {
      const p = page(html);
      return genusNear("Citrus", locateQuote(quote, p));
    };
    const q = "nitrogen in two or three applications";
    expect(near(`<p>O gênero Citrus inclui laranjas. Apply ${q}.</p>`, q)).toBe(true);
    expect(near(`<p>As espécies de Citrus: ${q}.</p>`, q)).toBe(true);
    expect(near(`<p>Citrus spp. need ${q}.</p>`, q)).toBe(true);
    expect(near(`<p>Unlike citrus, avocado takes ${q}.</p>`, q)).toBe(false);
    expect(near(`<p>Citrus trees take ${q}.</p>`, q)).toBe(false);
  });

  it("must be the genus of the accepted name", () => {
    expect(validateSpecies(withClaim({ scope: "genus:Prunus" })).join()).toMatch(
      /genus of acceptedName/
    );
    expect(validateSpecies(withClaim({ scope: "genus:Citrus" }))).toEqual([]);
  });
});

describe("round 4 review", () => {
  const monthsOnPage = (html, quote, months) =>
    valueSupported({ quote, value: { months } }, page(html)).ok;

  it("does not read ordinary words as months", () => {
    expect([...monthsIn("Trees may set fruit")]).toEqual([]);
    expect([...monthsIn("set out the plants")]).toEqual([]);
    expect([...monthsIn("Mar del Plata has mild winters")]).toEqual([]);
  });

  it("takes the case of a homograph from the page, not from the quote", () => {
    expect(monthsOnPage("<p>Flower drop may.</p>", "Flower drop May", [5])).toBe(false);
    expect(monthsOnPage("<p>Flower drop in May.</p>", "Flower drop in May", [5])).toBe(
      true
    );
  });

  it("keeps homographs that a span joins to a month", () => {
    expect([...monthsIn("cosecha ene-mar")]).toEqual([1, 2, 3]);
    expect([...monthsIn("Out. a dez.")].sort((a, b) => a - b)).toEqual([10, 11, 12]);
  });

  it("does not let a span cross a clause, a table column or a number", () => {
    expect(
      [...monthsIn("flowering in March, fruit to May")].sort((a, b) => a - b)
    ).toEqual([3, 5]);
    expect([...monthsIn("01 al 15/08 13 al 25/11")].sort((a, b) => a - b)).toEqual([
      8, 11,
    ]);
    expect([...monthsIn("25/08 al 15/09")]).toEqual([8, 9]);
  });

  it("does not read fractions or full dates as day/month", () => {
    expect([...monthsIn("1/10 inch of mulch")]).toEqual([]);
    expect([...monthsIn("1/100 of the dose")]).toEqual([]);
    expect([...monthsIn("planted on 3/10/2021")]).toEqual([]);
    expect([...monthsIn("1/12 to 1/10 of the area")]).toEqual([]);
  });

  it("refuses generic or short common names", () => {
    for (const bad of [
      ["with"],
      ["plant"],
      ["de la"],
      ["a b c d"],
      ["fruta de"],
      ["árbol frutal"],
    ]) {
      expect(validateSpecies({ ...validFile(), commonNames: bad }).join()).toMatch(
        /commonNames/
      );
    }
    expect(
      validateSpecies({ ...validFile(), commonNames: ["guayabo del país", "loquat"] })
    ).toEqual([]);
  });

  it("keeps the echo check on quotes with hyphenated words", () => {
    expect(
      urlEchoes(
        "https://edis.ifas.ufl.edu/x/cold-hardy-to-minus-10",
        "cold-hardy to minus 10"
      )
    ).toBe(true);
  });

  it("reads a Windows-1252 low quote as an apostrophe, not a comma", () => {
    expect(numbersIn(htmlToText("killed at 1&#130;5 °C"))).toEqual([1, 5]);
  });
});
