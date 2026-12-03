import { describe, expect, it } from "vitest";
import { CiteEngine } from "../engine";
import { nodeLoader } from "./nodeLoader";
import type { CslItem } from "../../types";

const chat: CslItem = {
  id: "ai", type: "software", genre: "Large language model", author: [{ literal: "OpenAI" }], title: "ChatGPT", version: "GPT-5",
  note: "Describe the causes of the French Revolution", issued: { "date-parts": [[2026, 3, 14]] }, URL: "https://chatgpt.com",
};

describe("AI chat citations", () => {
  it("APA 7: company, year, tool (version) [Large language model]", async () => {
    const e = await CiteEngine.create("apa", undefined, { loader: nodeLoader, format: "text" });
    e.setItems([chat]);
    expect(e.bibliography().entries[0].text).toBe("OpenAI. (2026). ChatGPT (Version GPT-5) [Large language model]. https://chatgpt.com");
    expect(e.citation([{ id: "ai" }]).text).toBe("(OpenAI, 2026)");
  });
  it("MLA 9: the prompt as the description, the tool as the container", async () => {
    const e = await CiteEngine.create("modern-language-association", undefined, { loader: nodeLoader, format: "text" });
    e.setItems([chat]);
    expect(e.bibliography().entries[0].text).toBe("“Describe the causes of the French Revolution” prompt. ChatGPT, GPT-5 version, OpenAI, 14 Mar. 2026, chatgpt.com.");
    const c = e.citation([{ id: "ai" }]).text;
    expect(c).toMatch(/Describe the causes/);
  });
});
