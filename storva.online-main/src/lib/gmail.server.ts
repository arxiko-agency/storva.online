import { redactPII } from "./redact";
/**
 * Order / notification email sender (file name kept so existing imports keep working).
 *
 * Providers, tried in this order. The first one that is configured is used:
 *   1. Brevo   - BREVO_API_KEY + MAIL_FROM   (free tier; needs only a verified single sender address, no domain)
 *   2. Resend  - RESEND_API_KEY + MAIL_FROM  (MAIL_FROM must belong to a domain verified in Resend)
 *   3. Lovable Gmail connector - GOOGLE_MAIL_API_KEY + LOVABLE_API_KEY (only exists on Lovable-hosted projects)
 *
 * None of these needs WhatsApp. Plain HTTPS fetch only, so it runs on Node, Render, Vercel and edge hosts alike.
 */
const GATEWAY_URL = "https://connector-gateway.lovable.dev/google_mail/gmail/v1";

type Provider = "brevo" | "resend" | "gmail";

function provider(): Provider | null {
  const env = process.env;
  if (env["BREVO_API_KEY"] && env["MAIL_FROM"]) return "brevo";
  if (env["RESEND_API_KEY"] && env["MAIL_FROM"]) return "resend";
  if (env["GOOGLE_MAIL_API_KEY"] && env["LOVABLE_API_KEY"]) return "gmail";
  return null;
}

/** True when at least one email provider is configured. */
export function gmailConfigured() {
  return provider() !== null;
}
export const emailConfigured = gmailConfigured;

const b64 = (s: string) => btoa(Array.from(new TextEncoder().encode(s), b => String.fromCharCode(b)).join(""));
const header = (v: string) => (/^[\x00-\x7F]*$/.test(v) ? v : `=?UTF-8?B?${b64(v)}?=`);

/** Splits `Name <a@b.com>` or `a@b.com` into its parts. */
function parseFrom(from: string): { name: string; email: string } {
  const m = /^\s*(?:"?([^"<]*?)"?\s*)?<([^<>\s]+)>\s*$/.exec(from);
  if (m) return { name: (m[1] ?? "").trim() || "STORVA", email: m[2]! };
  return { name: "STORVA", email: from.trim() };
}

async function failIfBad(response: Response, label: string) {
  if (response.ok) return;
  const body = await response.text();
  const safeBody = redactPII(body, 300);
  console.error(`${label} send failed [${response.status}]: ${safeBody}`);
  throw new Error(`${label} send failed [${response.status}]: ${safeBody}`);
}

/** Sends one email. Throws with the provider's status/body on failure. */
export async function sendGmail({ to, subject, html, text }: { to: string; subject: string; html: string; text: string }) {
  if (/[\r\n]/.test(to) || /[\r\n]/.test(subject)) throw new Error("Invalid email header.");
  const p = provider();
  if (!p) throw new Error("Email sending is not set up.");

  if (p === "brevo") {
    const from = parseFrom(process.env["MAIL_FROM"]!);
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": process.env["BREVO_API_KEY"]!, "Content-Type": "application/json", accept: "application/json" },
      body: JSON.stringify({ sender: from, to: [{ email: to }], subject, htmlContent: html, textContent: text }),
      signal: AbortSignal.timeout(12000),
    });
    await failIfBad(response, "Brevo");
    return (await response.json()) as { id?: string };
  }

  if (p === "resend") {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env["RESEND_API_KEY"]!}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env["MAIL_FROM"], to: [to], subject, html, text }),
      signal: AbortSignal.timeout(12000),
    });
    await failIfBad(response, "Resend");
    return (await response.json()) as { id?: string };
  }

  const key = process.env["GOOGLE_MAIL_API_KEY"]!;
  const gatewayKey = process.env["LOVABLE_API_KEY"]!;
  const boundary = `storva_${crypto.randomUUID()}`;
  const raw = [
    `To: ${to}`,
    `Subject: ${header(subject)}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    b64(text),
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    b64(html),
    `--${boundary}--`,
  ].join("\r\n");
  const response = await fetch(`${GATEWAY_URL}/users/me/messages/send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${gatewayKey}`, "X-Connection-Api-Key": key, "Content-Type": "application/json" },
    body: JSON.stringify({ raw: b64(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") }),
    signal: AbortSignal.timeout(12000),
  });
  await failIfBad(response, "Gmail");
  return (await response.json()) as { id: string };
}
