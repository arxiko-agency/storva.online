const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n] ?? "";
  const t = Math.floor(n / 10);
  const o = n % 10;
  return `${TENS[t] ?? ""}${o ? ` ${ONES[o] ?? ""}` : ""}`.trim();
}

function threeDigits(n: number): string {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  if (!h) return twoDigits(rem);
  return `${ONES[h] ?? ""} Hundred${rem ? ` ${twoDigits(rem)}` : ""}`.trim();
}

/** Converts an integer INR amount into Indian numbering words (Crore/Lakh/Thousand). */
export function numberToIndianWords(amount: number): string {
  const rounded = Math.max(0, Math.round(amount));
  if (rounded === 0) return "Rupees Zero Only";

  const crore = Math.floor(rounded / 10000000);
  const lakh = Math.floor((rounded % 10000000) / 100000);
  const thousand = Math.floor((rounded % 100000) / 1000);
  const rest = rounded % 1000;

  const parts: string[] = [];
  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest) parts.push(threeDigits(rest));

  return `Rupees ${parts.join(" ")} Only`;
}

/** Splits an inclusive line total into taxable value and CGST/SGST or IGST. */
export function splitInclusiveGst(inclusiveAmount: number, ratePercent: number, intrastate: boolean) {
  const divisor = 1 + ratePercent / 100;
  const taxable = Math.round((inclusiveAmount / divisor) * 100) / 100;
  const tax = Math.round((inclusiveAmount - taxable) * 100) / 100;
  return intrastate
    ? { taxable, cgst: Math.round((tax / 2) * 100) / 100, sgst: Math.round((tax / 2) * 100) / 100, igst: 0 }
    : { taxable, cgst: 0, sgst: 0, igst: tax };
}
