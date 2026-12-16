// Strips emails and phone-like numbers from provider error text before it is logged or stored.
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const NUMBER = /\+?\d[\d\s().-]{7,}\d/g;

export function redactPII(text: string, max = 300): string {
  return String(text ?? "").replace(EMAIL, "[email]").replace(NUMBER, "[number]").slice(0, max);
}
