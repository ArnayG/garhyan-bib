import { describe, expect, it } from "vitest";
import { cleanByline, dedupeNames, fixNameCase, formatName, isOrganization, parseName, parseNames } from "../names";

const P = (given: string | undefined, family: string, extra: Record<string, string> = {}) => ({
  ...(given ? { given } : {}),
  family,
  ...extra,
});

describe("parseName: basic forms", () => {
  it.each([
    ["John Smith", P("John", "Smith")],
    ["Smith, John", P("John", "Smith")],
    ["Mary Ann Evans", P("Mary Ann", "Evans")],
    ["Evans, Mary Ann", P("Mary Ann", "Evans")],
    ["J. R. R. Tolkien", P("J. R. R.", "Tolkien")],
    ["J.R.R. Tolkien", P("J. R. R.", "Tolkien")],
    ["Tolkien, J.R.R.", P("J. R. R.", "Tolkien")],
    ["John F Kennedy", P("John F.", "Kennedy")],
    ["Jean-Paul Sartre", P("Jean-Paul", "Sartre")],
    ["Sartre, Jean-Paul", P("Jean-Paul", "Sartre")],
    ["Daniel Day-Lewis", P("Daniel", "Day-Lewis")],
    ["Gabriel García Márquez", P("Gabriel García", "Márquez")],
    ["García Márquez, Gabriel", P("Gabriel", "García Márquez")],
    ["  John    Smith  ", P("John", "Smith")],
  ])("%s", (raw, want) => expect(parseName(raw)).toEqual(want));
});

describe("parseName: particles", () => {
  it.each([
    ["Vincent van Gogh", P("Vincent", "Gogh", { "non-dropping-particle": "van" })],
    ["Gogh, Vincent van", P("Vincent", "Gogh", { "non-dropping-particle": "van" })],
    ["van Gogh, Vincent", P("Vincent", "Gogh", { "non-dropping-particle": "van" })],
    ["Ludwig van Beethoven", P("Ludwig", "Beethoven", { "non-dropping-particle": "van" })],
    ["Johannes Diderik van der Waals", P("Johannes Diderik", "Waals", { "non-dropping-particle": "van der" })],
    ["Charles de Gaulle", P("Charles", "Gaulle", { "non-dropping-particle": "de" })],
    ["Oscar de la Hoya", P("Oscar", "Hoya", { "non-dropping-particle": "de la" })],
    ["Leonardo da Vinci", P("Leonardo", "Vinci", { "non-dropping-particle": "da" })],
    ["Alexander von Humboldt", P("Alexander", "Humboldt", { "non-dropping-particle": "von" })],
    ["Jean de La Fontaine", P("Jean", "La Fontaine", { "non-dropping-particle": "de" })],
    ["Ahmed al-Rashid", P("Ahmed", "Rashid", { "non-dropping-particle": "al-" })],
    ["Valéry Giscard d'Estaing", P("Valéry Giscard", "Estaing", { "non-dropping-particle": "d'" })],
    ["Mohammed bin Salman", P("Mohammed", "Salman", { "non-dropping-particle": "bin" })],
    ["Gerard ter Borch", P("Gerard", "Borch", { "non-dropping-particle": "ter" })],
    ["Martin Van Buren", P("Martin", "Van Buren")],
    ["Robert De Niro", P("Robert", "De Niro")],
    ["Danny DeVito", P("Danny", "DeVito")],
  ])("%s", (raw, want) => expect(parseName(raw)).toEqual(want));
});

describe("parseName: suffixes, honorifics, degrees", () => {
  it.each([
    ["Martin Luther King Jr.", P("Martin Luther", "King", { suffix: "Jr." })],
    ["Martin Luther King, Jr.", P("Martin Luther", "King", { suffix: "Jr." })],
    ["King, Martin Luther, Jr.", P("Martin Luther", "King", { suffix: "Jr." })],
    ["King Jr., Martin Luther", P("Martin Luther", "King", { suffix: "Jr." })],
    ["John Smith Sr", P("John", "Smith", { suffix: "Sr." })],
    ["Henry Ford II", P("Henry", "Ford", { suffix: "II" })],
    ["Thurston Howell III", P("Thurston", "Howell", { suffix: "III" })],
    ["Dr. Jane Goodall", P("Jane", "Goodall")],
    ["Prof. Dr. Klaus Schwab", P("Klaus", "Schwab")],
    ["Mrs. Mary Smith", P("Mary", "Smith")],
    ["Anthony Fauci, MD", P("Anthony", "Fauci")],
    ["Jane Doe, PhD", P("Jane", "Doe")],
    ["Jane Doe PhD", P("Jane", "Doe")],
    ["John Smith, M.D., M.P.H.", P("John", "Smith")],
    ["Sarah Jones, RN", P("Sarah", "Jones")],
    ["Atticus Finch, Esq.", P("Atticus", "Finch")],
    ["Smith, John, PhD", P("John", "Smith")],
  ])("%s", (raw, want) => expect(parseName(raw)).toEqual(want));
});

describe("parseName: PubMed initials", () => {
  it.each([
    ["Smith J", P("J.", "Smith")],
    ["Doe AB", P("A. B.", "Doe")],
    ["van der Berg JH", P("J. H.", "Berg", { "non-dropping-particle": "van der" })],
    ["Garcia-Lopez M", P("M.", "Garcia-Lopez")],
    ["Smith, JA", P("J. A.", "Smith")],
  ])("%s", (raw, want) => expect(parseName(raw)).toEqual(want));
});

describe("parseName: case fixing", () => {
  it.each([
    ["JOHN SMITH", P("John", "Smith")],
    ["SMITH, JOHN", P("John", "Smith")],
    ["RONALD MCDONALD", P("Ronald", "McDonald")],
    ["CONAN O'BRIEN", P("Conan", "O'Brien")],
    ["DOUGLAS MACARTHUR", P("Douglas", "MacArthur")],
    ["WILLIAM MACY", P("William", "Macy")],
    ["NANCY MACE", P("Nancy", "Mace")],
    ["ANTONIO MACHADO", P("Antonio", "Machado")],
    ["MARY-KATE OLSEN-SMITH", P("Mary-Kate", "Olsen-Smith")],
    ["LUDWIG VAN BEETHOVEN", P("Ludwig", "Beethoven", { "non-dropping-particle": "van" })],
    ["john smith", P("John", "Smith")],
    ["D'ANGELO, JOHN", P("John", "D'Angelo")],
    ["J. R. R. TOLKIEN", P("J. R. R.", "Tolkien")],
    ["MARTIN LUTHER KING JR", P("Martin Luther", "King", { suffix: "Jr." })],
  ])("%s", (raw, want) => expect(parseName(raw)).toEqual(want));

  it("leaves mixed case alone", () => {
    expect(fixNameCase("danah boyd Smith")).toBe("danah boyd Smith");
    expect(fixNameCase("bell hooks")).toBe("Bell Hooks"); // all-lowercase input is fixed (known limitation for stylized names)
  });
});

describe("parseName: organizations and mononyms", () => {
  it.each([
    "World Health Organization",
    "American Psychological Association",
    "Centers for Disease Control and Prevention",
    "U.S. Department of Education",
    "NASA",
    "WHO",
    "CDC",
    "BBC News",
    "The New York Times",
    "Apple Inc.",
    "Google LLC",
    "Pew Research Center",
    "National Institutes of Health",
    "Harvard University",
    "Wikipedia contributors",
    "Johnson & Johnson",
    "Associated Press",
    "Reuters",
    "Bloomberg",
    "UNESCO",
    "3M",
    "Fox News",
    "IPCC Working Group I",
    "Royal Society of Chemistry",
    "European Commission",
    "Mayo Clinic",
    "nytimes.com",
  ])("%s → literal", (raw) => {
    expect(isOrganization(raw)).toBe(true);
    expect(parseName(raw)).toEqual({ literal: raw });
  });

  it.each(["Plato", "Aristotle", "Madonna", "Beyoncé"])("mononym %s → literal", (raw) => {
    expect(parseName(raw)).toEqual({ literal: raw });
  });

  it.each(["John Smith", "Emily Post", "Tyra Banks", "Jane Doe", "Charles de Gaulle", "Martin Luther King Jr.", "Smith J"])(
    "%s is not an organization",
    (raw) => expect(isOrganization(raw)).toBe(false),
  );

  it("CJK names without spaces stay literal", () => {
    expect(parseName("村上春樹")).toEqual({ literal: "村上春樹" });
  });
});

describe("cleanByline", () => {
  it.each([
    ["By Jane Doe", "Jane Doe"],
    ["BY JANE DOE", "JANE DOE"],
    ["by Jane Doe", "Jane Doe"],
    ["Written by Jane Doe", "Jane Doe"],
    ["Opinion by Jane Doe", "Jane Doe"],
    ["Story and photos by Jane Doe", "Jane Doe"],
    ["Jane Doe jane.doe@nytimes.com", "Jane Doe"],
    ["Jane Doe @janedoe", "Jane Doe"],
    ["Jane Doe for The Guardian", "Jane Doe"],
    ["Jane Doe — Staff Writer", "Jane Doe"],
    ["Author: Jane Doe", "Jane Doe"],
  ])("%s", (raw, want) => expect(cleanByline(raw)).toBe(want));
});

describe("parseNames: lists", () => {
  const names = (s: string | string[]) => parseNames(s).map((n) => formatName(n));

  it.each<[string, string[]]>([
    ["John Smith and Jane Doe", ["John Smith", "Jane Doe"]],
    ["John Smith & Jane Doe", ["John Smith", "Jane Doe"]],
    ["John Smith, Jane Doe, and Mary Roe", ["John Smith", "Jane Doe", "Mary Roe"]],
    ["John Smith, Jane Doe and Mary Roe", ["John Smith", "Jane Doe", "Mary Roe"]],
    ["Smith, John; Doe, Jane", ["John Smith", "Jane Doe"]],
    ["Smith, John and Doe, Jane", ["John Smith", "Jane Doe"]],
    ["Smith, John, Doe, Jane", ["John Smith", "Jane Doe"]],
    ["Smith, J., Doe, A.", ["J. Smith", "A. Doe"]],
    ["Smith, J. R., Doe, A.", ["J. R. Smith", "A. Doe"]],
    ["Smith, John, and Jane Doe", ["John Smith", "Jane Doe"]],
    ["Smith, John, Jr., and Jane Doe", ["John Smith Jr.", "Jane Doe"]],
    ["Smith J, Doe AB, Roe C", ["J. Smith", "A. B. Doe", "C. Roe"]],
    ["van Gogh, Vincent; de Gaulle, Charles", ["Vincent van Gogh", "Charles de Gaulle"]],
    ["John Smith with Jane Doe", ["John Smith", "Jane Doe"]],
    ["Tolkien, J.R.R.", ["J. R. R. Tolkien"]],
    ["García Márquez, Gabriel", ["Gabriel García Márquez"]],
    ["Smith, John Paul", ["John Paul Smith"]],
  ])("%s", (raw, want) => expect(names(raw)).toEqual(want));

  it.each<[string, string[]]>([
    ["By Jane Doe, John Smith and Mary Roe | Staff Writers", ["Jane Doe", "John Smith", "Mary Roe"]],
    ["Jane Doe, CNN", ["Jane Doe"]],
    ["By Jane Doe and John Smith, CNN", ["Jane Doe", "John Smith"]],
    ["Jane Doe @janedoe", ["Jane Doe"]],
    ["Updated by Jane Doe", ["Jane Doe"]],
    ["By JANE DOE and JOHN SMITH", ["Jane Doe", "John Smith"]],
    ["By The Associated Press", ["The Associated Press"]],
    ["By Jane Doe, Senior Reporter", ["Jane Doe"]],
    ["Jane Doe, Contributor", ["Jane Doe"]],
    ["Staff Writer", []],
    ["Times Staff", []],
    ["Reuters Staff", []],
    ["By Jane Doe | Reuters", ["Jane Doe"]],
    ["By Jane Doe • 5 min read", ["Jane Doe"]],
    ["Jane Doe and John Smith, Associated Press", ["Jane Doe", "John Smith"]],
    ["By Dr. Jane Doe, MD, and John Smith, PhD", ["Jane Doe", "John Smith"]],
    ["Jane Doe, Jane Doe", ["Jane Doe"]],
    ["Contributor", []],
    ["World Health Organization", ["World Health Organization"]],
    ["Johnson & Johnson", ["Johnson & Johnson"]],
    ["Centers for Disease Control and Prevention", ["Centers for Disease Control and Prevention"]],
    ["Jane Doe; World Health Organization", ["Jane Doe", "World Health Organization"]],
    ["", []],
    ["By Kate Conger, Ryan Mac and Mike Isaac", ["Kate Conger", "Ryan Mac", "Mike Isaac"]],
    ["Analysis by Stephen Collinson, CNN", ["Stephen Collinson"]],
    ["By Chris Isidore, CNN Business", ["Chris Isidore"]],
    ["By Jill Lawless | AP", ["Jill Lawless"]],
    ["Jane Doe, Staff Writer, The Washington Post", ["Jane Doe"]],
    ["Updated 3:45 PM EST, Thu March 4, 2021", []],
    ["By Ellen Nakashima and Shane Harris\nUpdated March 4, 2021", ["Ellen Nakashima", "Shane Harris"]],
    ["Smith, John, Doe, Jane, Roe, Mary", ["John Smith", "Jane Doe", "Mary Roe"]],
    ["Doe, Jane, Smith", ["Jane Doe", "Smith"]],
    ["Bill & Melinda Gates Foundation", ["Bill & Melinda Gates Foundation"]],
    ["Jane Doe and World Health Organization", ["Jane Doe", "World Health Organization"]],
    ["Wang Y, Li X, Zhang H", ["Y. Wang", "X. Li", "H. Zhang"]],
    ["Lee Jae-myung", ["Lee Jae-myung"]],
    ["Malcolm X", ["Malcolm X"]],
  ])("byline %s", (raw, want) => expect(names(raw)).toEqual(want));

  it("accepts arrays", () => {
    expect(names(["By Jane Doe", "John Smith", "jane.doe@x.com", "Jane Doe"])).toEqual(["Jane Doe", "John Smith"]);
  });
});

describe("dedupeNames", () => {
  it("removes exact and diacritic duplicates", () => {
    expect(dedupeNames([P("José", "García"), P("Jose", "Garcia")])).toHaveLength(1);
  });
  it("merges initials into the fuller given name, keeping position", () => {
    expect(dedupeNames([P("J.", "Smith"), P("Jane", "Doe"), P("John", "Smith")])).toEqual([P("John", "Smith"), P("Jane", "Doe")]);
  });
  it("keeps different people with the same family name", () => {
    expect(dedupeNames([P("John", "Smith"), P("Mary", "Smith")])).toHaveLength(2);
  });
  it("dedupes literals case-insensitively", () => {
    expect(dedupeNames([{ literal: "NASA" }, { literal: "nasa" }])).toEqual([{ literal: "NASA" }]);
  });
  it("drops empty names", () => {
    expect(dedupeNames([{}, P("A.", "B")])).toEqual([P("A.", "B")]);
  });
});

describe("formatName", () => {
  it("formats in both orders", () => {
    const n = parseName("Vincent van Gogh");
    expect(formatName(n)).toBe("Vincent van Gogh");
    expect(formatName(n, "family-first")).toBe("van Gogh, Vincent");
    expect(formatName(parseName("Ahmed al-Rashid"))).toBe("Ahmed al-Rashid");
    expect(formatName(parseName("King, Martin Luther, Jr."), "family-first")).toBe("King, Martin Luther, Jr.");
    expect(formatName({ literal: "NASA" })).toBe("NASA");
  });
});
