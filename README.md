# garhyan-bib

Bib (bib.garhyan.com): a free citation generator with no ads, no required account and no paywall.

## What it does

- Paste a link, DOI, ISBN, PubMed or PMC ID, arXiv ID, or search by title. Paste several lines to cite them all at once.
- 50+ source types (everything CSL supports, plus presets like press releases, government publications, TV episodes, emails and pre-formatted citations).
- 10,000+ citation styles from the Citation Style Language repository, including APA 6 and 7, MLA 8 and 9, Chicago 17 and 18, Turabian, Harvard, IEEE, AMA, Vancouver, ACS, CSE and every journal style.
- In-text citations (parenthetical, narrative, footnotes) with page numbers and other locators.
- Projects saved in the browser with no time limit, plus a transfer link and a backup file to move them between devices.
- An optional account (username and password) that syncs projects across devices.
- Export to Word, Google Docs, RTF, HTML, plain text, BibTeX, BibLaTeX, RIS and CSL-JSON; import BibTeX, RIS, CSL-JSON, PubMed NBIB and lists of links or IDs.

## Layout

| Path | What |
| --- | --- |
| `src/components` | The interface |
| `src/lib/text` | Identifier detection, name and date parsing, title and sentence case, cleanup, duplicate detection |
| `src/lib/lookup`, `src/app/api/lookup` | Metadata lookup (Crossref, DataCite, Open Library, Google Books, NCBI, arXiv, OpenAlex, page metadata, Internet Archive fallback) |
| `src/lib/cite`, `src/app/api/style` | citeproc-js engine, style loading and search |
| `src/lib/formats` | Import and export |
| `src/lib/server`, `src/app/api/auth`, `src/app/api/library` | Accounts and library sync (Upstash Redis, scrypt passwords, hashed session tokens, rate limits) |
| `public/csl` | Bundled styles, all locales and the style index |

## Hosting

Vercel project `garhyan-bib` (team arnay1), repo ArnayG/garhyan-bib. DNS for `bib.garhyan.com` is a Cloudflare CNAME (DNS only) to `cname.vercel-dns.com`.


Accounts need the Upstash Redis integration (`KV_REST_API_URL` and `KV_REST_API_TOKEN`). Without them the site works with browser storage only.
