import { describe, expect, it } from "vitest";
import { numberToIndianWords, splitInclusiveGst } from "@/lib/invoice-utils";

describe("Invoice helpers", () => {
  it("converts rupee totals to Indian numbering words", () => {
    expect(numberToIndianWords(0)).toBe("Rupees Zero Only");
    expect(numberToIndianWords(3398)).toBe("Rupees Three Thousand Three Hundred Ninety Eight Only");
    expect(numberToIndianWords(128500)).toBe("Rupees One Lakh Twenty Eight Thousand Five Hundred Only");
  });

  it("splits inclusive GST into CGST/SGST for intrastate and IGST for interstate", () => {
    const intra = splitInclusiveGst(1120, 12, true);
    expect(intra.taxable).toBe(1000);
    expect(intra.cgst).toBe(60);
    expect(intra.sgst).toBe(60);
    expect(intra.igst).toBe(0);

    const inter = splitInclusiveGst(1120, 12, false);
    expect(inter.taxable).toBe(1000);
    expect(inter.cgst).toBe(0);
    expect(inter.sgst).toBe(0);
    expect(inter.igst).toBe(120);
  });
});
