import { createFileRoute } from "@tanstack/react-router";

/**
 * Schema readiness health endpoint: GET /api/health/schema
 * Reports which STORVA tables, columns, or functions are missing so schema drift is detected cleanly.
 */
export const Route = createFileRoute("/api/health/schema")({
  server: {
    handlers: {
      GET: async () => {
        const { checkDatabaseSchemaHealth } = await import("@/lib/schema-health.server");
        const report = await checkDatabaseSchemaHealth();
        return Response.json(report, {
          status: report.ok ? 200 : 503,
          headers: { "cache-control": "no-store" },
        });
      },
    },
  },
});
