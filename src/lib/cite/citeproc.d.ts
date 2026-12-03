declare module "citeproc" {
  // citeproc-js ships no types; we only use a small surface (see engine.ts).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const CSL: any;
  export default CSL;
}
