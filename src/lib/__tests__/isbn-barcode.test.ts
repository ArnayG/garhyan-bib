import { describe, expect, it } from "vitest";
import { isbnFromBarcode } from "@/components/ScanDialog";

describe("isbnFromBarcode", () => {
  it("accepts a valid book EAN-13", () => {
    expect(isbnFromBarcode("9780262033848")).toBe("9780262033848");
    expect(isbnFromBarcode("979-10-90636-07-1")).toBe("9791090636071");
  });
  it("rejects bad check digits and non-book barcodes", () => {
    expect(isbnFromBarcode("9780262033847")).toBeNull();
    expect(isbnFromBarcode("5012345678900")).toBeNull();
    expect(isbnFromBarcode("12345")).toBeNull();
  });
});
