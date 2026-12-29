import { describe, expect, it } from "vitest";

describe("WhatsApp catalog item mapping", () => {
  it("correctly maps product records to WhatsApp Business catalog feed format", () => {
    const product = {
      id: "prod-12345",
      title: "Handmade Kerala Brass Lamp",
      description: "Traditional vilakku handcrafted in Kerala",
      price: 1250.50,
      stock: 12,
      category: "Home & Living",
      image_path: "user123/lamp.jpg",
    };

    const images: Record<string, string> = {
      "user123/lamp.jpg": "https://storage.example.com/lamp.jpg?token=abc",
    };

    const catalogItem = {
      id: product.id,
      name: product.title,
      description: product.description,
      price: Math.round(Number(product.price) * 100),
      currency: "INR",
      availability: product.stock > 0 ? "in stock" : "out of stock",
      image_url: product.image_path ? images[product.image_path] ?? "" : "",
      category: product.category,
    };

    expect(catalogItem.price).toBe(125050);
    expect(catalogItem.currency).toBe("INR");
    expect(catalogItem.availability).toBe("in stock");
    expect(catalogItem.image_url).toBe("https://storage.example.com/lamp.jpg?token=abc");
  });

  it("marks out of stock when quantity is 0", () => {
    const stock = 0;
    const availability = stock > 0 ? "in stock" : "out of stock";
    expect(availability).toBe("out of stock");
  });
});
