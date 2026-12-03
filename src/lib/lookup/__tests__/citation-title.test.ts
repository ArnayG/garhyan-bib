import { describe, expect, it } from "vitest";
import { citationTitle } from "../search";

describe("citationTitle", () => {
  it("reads APA titles after the year", () => {
    expect(citationTitle("Vaswani, A., Shazeer, N., & Polosukhin, I. (2017). Attention is all you need. Advances in Neural Information Processing Systems, 30.")).toBe("Attention is all you need");
    expect(citationTitle("Smith, J. (2020, May 4). Why cities flood? The Atlantic.")).toBe("Why cities flood");
  });
  it("reads quoted MLA, Chicago and IEEE titles", () => {
    expect(citationTitle('Vaswani, Ashish, et al. “Attention Is All You Need.” Advances in Neural Information Processing Systems, vol. 30, 2017.')).toBe("Attention Is All You Need");
    expect(citationTitle('A. Vaswani et al., "Attention is all you need," in Proc. NeurIPS, 2017, pp. 5998–6008.')).toBe("Attention is all you need");
  });
  it("reads Harvard titles", () => {
    expect(citationTitle("LeCun, Y., Bengio, Y. and Hinton, G. (2015) Deep learning. Nature, 521(7553), pp. 436-444.")).toBe("Deep learning");
  });
});
