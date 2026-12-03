@AGENTS.md

# garhyan-bib

Bib, a free citation generator at bib.garhyan.com. See README.md.

- Citations are stored as CSL-JSON in the browser (localStorage key `bib:v1`). Optional accounts (`/api/auth`, `/api/library`) sync the library to Upstash Redis; passwords are scrypt-hashed and sessions are stored only as sha256 hashes. Without the Redis env vars the account UI hides itself.
- Rendering uses citeproc-js with official CSL styles. Popular styles are bundled in `public/csl/styles`; any other style id loads through `/api/style/<id>`.
- Metadata lookups (DOI, ISBN, PubMed, arXiv, URLs, title search) run server-side in `/api/lookup`. Sites that block bots fall back to the newest HTTP-200 Internet Archive snapshot.
- Tests: `npx vitest run`. Deploy with `git push` and `vercel --prod --yes` (git auto-deploy has been unreliable).
