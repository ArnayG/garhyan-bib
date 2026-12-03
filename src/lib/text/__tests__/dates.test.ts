import { describe, it, expect } from "vitest";
import { parseDate, dateToInput, inputToDate, today, dateYear } from "../dates";

const dp = (s: string | number) => parseDate(s as string)?.["date-parts"];

describe("parseDate", () => {
  const cases: [string, unknown][] = [
    ["2021", [[2021]]],
    ["2021-03", [[2021, 3]]],
    ["2021-03-04", [[2021, 3, 4]]],
    ["2021-3-4", [[2021, 3, 4]]],
    ["2021-03-04T23:30:00-05:00", [[2021, 3, 4]]],
    ["2021-03-04T00:30:00+09:00", [[2021, 3, 4]]],
    ["2021-03-04T23:59:59.999Z", [[2021, 3, 4]]],
    ["2021-03-04 10:00:00", [[2021, 3, 4]]],
    ["20210304", [[2021, 3, 4]]],
    ["March 3, 2021", [[2021, 3, 3]]],
    ["3 March 2021", [[2021, 3, 3]]],
    ["Mar. 3, 2021", [[2021, 3, 3]]],
    ["Sept. 12, 2019", [[2019, 9, 12]]],
    ["March 3rd, 2021", [[2021, 3, 3]]],
    ["3rd of March, 2021", [[2021, 3, 3]]],
    ["March 2021", [[2021, 3]]],
    ["2021 Mar 3", [[2021, 3, 3]]],
    ["2021 Mar", [[2021, 3]]],
    ["2020 Dec 17;383(25):2439", [[2020, 12, 17]]],
    ["03/04/2021", [[2021, 3, 4]]],
    ["13/04/2021", [[2021, 4, 13]]],
    ["04.03.2021", [[2021, 3, 4]]],
    ["3/4/21", [[2021, 3, 4]]],
    ["2021/03/04", [[2021, 3, 4]]],
    ["2021.03.04", [[2021, 3, 4]]],
    ["Thu, 04 Mar 2021 10:00:00 GMT", [[2021, 3, 4]]],
    ["Thu, 04 Mar 2021 23:00:00 -0800", [[2021, 3, 4]]],
    ["Thursday, March 4, 2021 10:30 AM EST", [[2021, 3, 4]]],
    ["Published March 4, 2021 at 3:45 p.m. ET", [[2021, 3, 4]]],
    ["Updated: 4:12 PM EDT, Thu March 4, 2021", [[2021, 3, 4]]],
    ["Last updated on 12 January 2022", [[2022, 1, 12]]],
    ["(2019)", [[2019]]],
    ["© 2018 Elsevier Ltd.", [[2018]]],
    ["2019–2020", [[2019], [2020]]],
    ["1999-2000", [[1999], [2000]]],
    ["2019-20", [[2019], [2020]]],
    ["1998 - 2004", [[1998], [2004]]],
    ["March 3–5, 2021", [[2021, 3, 3], [2021, 3, 5]]],
    ["March 3-5, 2021", [[2021, 3, 3], [2021, 3, 5]]],
    ["3–5 March 2021", [[2021, 3, 3], [2021, 3, 5]]],
    ["March–April 2021", [[2021, 3], [2021, 4]]],
    ["2019-03-03/2019-03-05", [[2019, 3, 3], [2019, 3, 5]]],
    ["June 1, 2019 – May 31, 2020", [[2019, 6, 1], [2020, 5, 31]]],
    ["1 février 2020", [[2020, 2, 1]]],
    ["3. März 2021", [[2021, 3, 3]]],
    ["15 de marzo de 2020", [[2020, 3, 15]]],
    ["2021-02-30", [[2021, 2]]],
    ["2021-13-01", [[2021]]],
    ["February 30, 2021", [[2021, 2]]],
    ["February 29, 2020", [[2020, 2, 29]]],
  ];
  for (const [input, want] of cases) it(JSON.stringify(input), () => expect(dp(input)).toEqual(want));

  it("unix timestamps in seconds and ms (UTC calendar day)", () => {
    expect(dp("1614816000")).toEqual([[2021, 3, 4]]);
    expect(dp("1614816000000")).toEqual([[2021, 3, 4]]);
    expect(dp(1614816000 as unknown as string)).toEqual([[2021, 3, 4]]);
  });
  it("seasons", () => {
    expect(parseDate("Spring 2020")).toEqual({ "date-parts": [[2020]], season: 1 });
    expect(parseDate("Fall 2019")).toEqual({ "date-parts": [[2019]], season: 3 });
    expect(parseDate("Winter, 2018")).toEqual({ "date-parts": [[2018]], season: 4 });
  });
  it("circa", () => {
    expect(parseDate("c. 1850")).toEqual({ "date-parts": [[1850]], circa: true });
    expect(parseDate("circa 1600")).toEqual({ "date-parts": [[1600]], circa: true });
    expect(parseDate("ca. 1500")).toEqual({ "date-parts": [[1500]], circa: true });
    expect(parseDate("1850?")).toEqual({ "date-parts": [[1850]], circa: true });
  });
  it("junk → undefined", () => {
    for (const s of ["n.d.", "N.D.", "nd", "no date", "undated", "2 hours ago", "Yesterday", "just now", "5 minutes ago", "today", "", "   ", "Invalid Date", "banana", "Volume 12", "32015507"]) {
      expect(parseDate(s), s).toBeUndefined();
    }
    expect(parseDate(null)).toBeUndefined();
    expect(parseDate(undefined)).toBeUndefined();
  });
  it("in press → literal", () => {
    expect(parseDate("in press")).toEqual({ literal: "in press" });
    expect(parseDate("Forthcoming")).toEqual({ literal: "Forthcoming" });
  });
  it("never yields far-future years", () => {
    expect(parseDate("9999")).toBeUndefined();
  });
});

describe("dateToInput / inputToDate", () => {
  it("round-trips", () => {
    for (const s of ["2021", "2021-03", "2021-03-04", "2019-03-03/2019-03-05", "Spring 2020", "c. 1850"]) {
      expect(dateToInput(inputToDate(s))).toBe(s);
    }
  });
  it("formats", () => {
    expect(dateToInput(undefined)).toBe("");
    expect(dateToInput({ literal: "in press" })).toBe("in press");
    expect(dateToInput({ "date-parts": [["2020", "3", "4"]] })).toBe("2020-03-04");
    expect(dateToInput({ "date-parts": [[2019], [2020]] })).toBe("2019/2020");
    expect(inputToDate("2019/2020")?.["date-parts"]).toEqual([[2019], [2020]]);
  });
  it("today and dateYear", () => {
    const t = today()["date-parts"]![0];
    expect(t).toHaveLength(3);
    expect(t[0]).toBe(new Date().getFullYear());
    expect(dateYear({ "date-parts": [["2004"]] })).toBe(2004);
    expect(dateYear({ literal: "ca. 1890s" })).toBe(1890);
    expect(dateYear(undefined)).toBeUndefined();
  });
});
