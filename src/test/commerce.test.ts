import { describe, expect, it } from "vitest";
import { productSchema, orderSchema } from "@/lib/commerce";

describe("Stored commerce inputs", () => {
  const product = { name: "Mug", price: 449, stock: 17, category: "Pottery", gst: "12" };
  it("accepts a catalogue product with its exact price and stock", () => {
    expect(productSchema.parse(product)).toEqual(product);
  });
  it("rejects negative prices", () => {
    expect(productSchema.safeParse({ ...product, price: -1 }).success).toBe(false);
  });
  it("rejects fractional stock", () => {
    expect(productSchema.safeParse({ ...product, stock: 1.5 }).success).toBe(false);
  });
  it("rejects empty product names", () => {
    expect(productSchema.safeParse({ ...product, name: " " }).success).toBe(false);
  });
  it("rejects orders without a positive amount", () => {
    expect(orderSchema.safeParse({ customer: "Neha", amount: 0, payment: "UPI" }).success).toBe(false);
  });
});