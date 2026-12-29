export function validateProductForm(input: Record<string, unknown>) {
  const errors: Record<string, string> = {};
  const title = String(input['title'] ?? "").trim();

  if (!title) {
    errors['title'] = "Product title is required";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export const PRODUCT_FORM_RULES = {
  maxImages: 10,
  minPrice: 0,
} as const;
