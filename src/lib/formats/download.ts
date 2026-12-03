/** Browser download helper. */
export function downloadBlob(data: Blob | string, filename: string, mime = "application/octet-stream"): void {
  if (typeof document === "undefined") throw new Error("downloadBlob only works in the browser");
  const type = typeof data === "string" && /^(text\/|application\/(json|x-bibtex|x-research-info-systems|rtf))/.test(mime) && !/charset=/.test(mime) ? `${mime};charset=utf-8` : mime;
  const blob = typeof data === "string" ? new Blob([data], { type }) : data;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 1000);
}
