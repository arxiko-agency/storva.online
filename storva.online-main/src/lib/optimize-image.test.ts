import { describe, expect, it } from "vitest";
import { optimizeImageForUpload, scaledImageSize } from "./optimize-image";

describe("Image upload optimization rules", () => {
  it("preserves images smaller than 1200px without upscaling", () => {
    expect(scaledImageSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(scaledImageSize(1200, 900)).toEqual({ width: 1200, height: 900 });
  });

  it("scales oversized images proportionally to max 1200px", () => {
    expect(scaledImageSize(2400, 1600)).toEqual({ width: 1200, height: 800 });
    expect(scaledImageSize(1500, 3000)).toEqual({ width: 600, height: 1200 });
  });

  it("falls back safely outside the browser without throwing", async () => {
    const file = new File(["abc"], "photo.jpg", { type: "image/jpeg" });
    await expect(optimizeImageForUpload(file)).resolves.toBe(file);
  });
});
