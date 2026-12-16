const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});
const plain = new Intl.NumberFormat("en-IN");

/** Rupee amount with Indian digit grouping, e.g. ₹1,28,000. */
export const inr = (amount: number) => rupees.format(amount);

/** Plain count with Indian digit grouping, e.g. 1,28,000. */
export const num = (value: number) => plain.format(value);
