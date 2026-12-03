# Known deviations: official CSL styles vs. the style manuals

Found by the golden tests in `__tests__/guidelines.test.ts` (examples taken from
the manuals, see the header of `__tests__/guidelineCases.ts`). Each one is
either fixed in `engine.ts` (data mapping in `prepareItem` or output fix in
`postProcess`) or documented as not fixed.

## Fixed: data mapping (`prepareItem`)

| Style | Manual says | What citeproc did | Fix |
|---|---|---|---|
| all | DOI printed once, as `https://doi.org/…` | Items with `DOI: "https://doi.org/…"` or `doi:` prefixes, or a `URL` that repeats the DOI, printed a doubled prefix or both | Strip DOI prefixes and drop a URL that equals the DOI link |
| all | — | Numeric `volume: 8` made citeproc throw (`num.match is not a function`) | Numbers become strings, and malformed fields are dropped |
| APA 7 (§9.25, webpage examples) | When the group author and the site name or publisher are the same, omit the site name or publisher | `Centers for Disease Control and Prevention. (2018…). *Title*. Centers for Disease Control and Prevention. https://…` | Drop `container-title` (webpage/post) or `publisher` when it equals the single author |
| APA 7 (§10.4) | `(Report No. NASA/CR-2018-220043)` | `(NASA/CR-2018-220043)`, because the style only adds the "No." label for numeric numbers | Default `genre` to "Report" and append "No." for non-numeric numbers |
| APA 7 (§9.25) | Periodical names are kept as the publisher styles them (*Revue canadienne des sciences du comportement*) | The CSL applies `text-case="title"` → "Revue Canadienne Des Sciences Du Comportement" | In sentence-case styles, a container title with deliberately lowercase content words is wrapped in `<span class="nocase">` |
| APA 7 (§6.17) | Sentence case for article, book, chapter and webpage titles | The style renders `title` as given | `titleCasing: "sentence"` converts a title to sentence case only when it looks Title Cased. Titles already in sentence case are left alone, so proper nouns survive. Container titles of chapters, encyclopedia entries and proceedings are book titles and get the same treatment |
| Chicago 18 (§13.32) | The short title is the main title without its subtitle, omitting an initial A/An/The (*Curious Mind*, “Prophet of Dystopia”) | The full title was used in subsequent notes | Derive `title-short` when it is missing. Manual choices like “Livy” for “Livy and the *Pax Deum*” still need `title-short` in the data |
| MLA 9 (§2.164) | URLs without `http://` or `https://` | Full URL | Strip the protocol for MLA styles (DOIs keep `https://doi.org/`) |
| Cite Them Right (Harvard) | British punctuation: ‘single quotes’ with the comma outside | The CSL has no `default-locale`, so it used en-US “double quotes,” | Default the locale to en-GB for `harvard-cite-them-right`, `harvard-anglia-ruskin-university` and `oscola` (the user's explicit language still wins) |

## Fixed: output post-processing (`postProcess`)

| Style | Manual says | CSL output | Fix |
|---|---|---|---|
| MLA 9 (§2.97) | `spring 2010` (seasons lowercase) | `Spring 2010` (from the locale term) | Lowercase a season that is followed by a year |
| IEEE Reference Guide | `…, pp. 612–617, doi: 10.1109/…` | `…, pp. 612–617. doi: 10.1109/…` for conference papers | Replace `. doi:` with `, doi:` |
| IEEE Reference Guide | `vol. 91, no. 6, Aug. 2007, Art. no. 061103.` | `vol. 91, no. 6, Art. no. 061103, Aug. 2007.` | Move `Art. no.` after the date |
| APA 7 (§8.17) | Narrative: “Pope and Wall (2025)”; parenthetical: “(Pope & Wall, 2025)” | composite mode kept `&` | In APA narrative citations, replace `&` with "and" before the parenthesis |

## Not fixed (documented)

- **Cite Them Right: chapter editors.** The UCD Library's CTR guide gives
  `in O’Riordan, T. (ed.)`. The CSL `harvard-cite-them-right` style, updated
  for the 12th edition, prints `in T. O’Riordan (ed.)`. Cite Them Right itself
  is paywalled, so the test asserts the CSL output and records the difference.
- **MLA page ranges.** The MLA Style Center prints `pp. 69-88` with a hyphen.
  citeproc prints an en dash, `pp. 69–88`. This is typographic only; the
  tests compare these cases dash-insensitively.
- **IEEE journal abbreviations** (`IEEE Trans. Biomed. Eng.`) and **AMA/NLM
  abbreviations** (`Med Care`) come from `container-title-short`. Without it
  the full journal name is printed.
- **German bibliography heading.** The "References" heading for APA etc. is
  English-only. Other languages use the locale term (de: “Referenzen”).
- **Turabian 9th** resolves, as in the CSL repository, to the Chicago 17th
  edition parents (`chicago-notes-bibliography-subsequent-author-title-17th-edition`
  and `chicago-author-date-17th-edition`). Both are bundled already resolved.
