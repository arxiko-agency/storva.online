import { redactPII } from "./redact";

/**
 * Forwards critical server/payment errors to ERROR_ALERT_WEBHOOK_URL (Slack/Discord/PagerDuty/custom webhook)
 * when configured, without ever sending secrets or raw tokens.
 */
export async function reportServerError(
  context: string,
  error: unknown,
  meta: Record<string, unknown> = {},
): Promise<void> {
  const message = redactPII(
    error instanceof Error ? error.message : String(error ?? "Unknown error"),
    500,
  );
  const stack =
    error instanceof Error && error.stack ? redactPII(error.stack, 1200) : undefined;

  console.error(`[STORVA ERROR] ${context}: ${message}`, meta);

  const webhookUrl = process.env["ERROR_ALERT_WEBHOOK_URL"]?.trim();
  if (!webhookUrl) return;

  try {
    await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        service: "storva",
        environment: process.env["VERCEL_ENV"] || process.env["NODE_ENV"] || "development",
        context,
        message,
        stack,
        meta,
        timestamp: new Date().toISOString(),
      }),
    });
  } catch (hookErr) {
    console.warn(
      "[STORVA] ERROR_ALERT_WEBHOOK_URL delivery failed",
      hookErr instanceof Error ? hookErr.message : String(hookErr),
    );
  }
}
