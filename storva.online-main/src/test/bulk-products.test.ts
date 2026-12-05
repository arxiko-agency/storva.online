import { describe, expect, it } from "vitest";
import { z } from "zod";

describe("Bulk product management validation", () => {
  const bulkUpdateSchema = z.object({
    ids: z.array(z.string().uuid()).min(1).max(500),
    category: z.string().trim().max(80).optional(),
    stockSet: z.number().int().min(0).optional(),
    gstRate: z.number().nullable().optional(),
  });

  const bulkDeleteSchema = z.object({
    ids: z.array(z.string().uuid()).min(1).max(500),
  });

  const validUuid1 = "11111111-1111-4111-8111-111111111111";
  const validUuid2 = "22222222-2222-4222-8222-222222222222";

  it("validates bulk update with category and stock", () => {
    const valid = bulkUpdateSchema.safeParse({
      ids: [validUuid1, validUuid2],
      category: "Handicrafts",
      stockSet: 50,
      gstRate: 18,
    });
    expect(valid.success).toBe(true);
  });

  it("rejects bulk update with empty IDs", () => {
    const invalid = bulkUpdateSchema.safeParse({
      ids: [],
      category: "Test",
    });
    expect(invalid.success).toBe(false);
  });

  it("validates bulk delete with multiple IDs", () => {
    const valid = bulkDeleteSchema.safeParse({
      ids: [validUuid1, validUuid2],
    });
    expect(valid.success).toBe(true);
  });
});
