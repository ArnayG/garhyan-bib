import { describe, expect, it } from "vitest";
import { firstEmoji } from "@/components/EmojiDialog";
import { countWords } from "@/components/ExportPreview";

describe("countWords", () => {
  it("counts like a word processor", () => {
    expect(countWords("References Doe, J. (2020). A study of things. Journal of Tests, 3(2), 1–9.")).toBe(13);
    expect(countWords("  ")).toBe(0);
    expect(countWords("Smith &amp; Jones – 2020")).toBe(3);
  });
});

describe("firstEmoji", () => {
  it("keeps one emoji, including flags and joined ones", () => {
    expect(firstEmoji("📚")).toBe("📚");
    expect(firstEmoji(" 👩‍🔬 extra")).toBe("👩‍🔬");
    expect(firstEmoji("🇮🇳")).toBe("🇮🇳");
    expect(firstEmoji("abc")).toBe("");
    expect(firstEmoji("")).toBe("");
  });
});
