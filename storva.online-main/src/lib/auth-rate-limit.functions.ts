import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const loginCheckSchema = z.object({
  email: z.string().trim().max(254),
});

/** Enforces server-side rate limiting on password login/signup attempts by IP and email. */
export const checkLoginAttempt = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => loginCheckSchema.parse(input))
  .handler(async ({ data }) => {
    const { clientInfo, withinRateLimit } = await import("./request.server");
    const { ip } = await clientInfo();
    const subject = `${ip}:${data.email.trim().toLowerCase()}`;
    const allowed = await withinRateLimit("login", subject);
    if (!allowed) {
      return {
        allowed: false as const,
        message: "Too many login attempts. Please wait a few minutes before trying again.",
      };
    }
    return { allowed: true as const };
  });
