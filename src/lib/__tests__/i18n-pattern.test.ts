import { describe, expect, it } from "vitest";
import { __dict, translate } from "@/lib/i18n";

describe("translating messages with values already filled in", () => {
  it("matches keys with placeholders and keeps the values", () => {
    __dict.es["zz Couldn't load that page ({message})."] = "zz No se pudo cargar la página ({message}).";
    __dict.es["zz RIS record at line {line}: {message}"] = "zz Registro RIS en la línea {line}: {message}";
    expect(translate("es", "zz Couldn't load that page (timeout after 8s).")).toBe("zz No se pudo cargar la página (timeout after 8s).");
    expect(translate("es", "zz RIS record at line 12: bad (tag)")).toBe("zz Registro RIS en la línea 12: bad (tag)");
    expect(translate("es", "zz Something else.")).toBe("zz Something else.");
  });
});
