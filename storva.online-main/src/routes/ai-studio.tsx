import { createFileRoute } from "@tanstack/react-router";
import { StoreShell } from "@/components/store-shell";
import { AiStudio } from "@/components/ai-studio";

export const Route = createFileRoute("/ai-studio")({
  head: () => ({
    meta: [
      { title: "STORVA — AI Studio" },
      { name: "description", content: "Generate product titles, descriptions, SEO copy and image extractions with Gemini." },
      { property: "og:title", content: "STORVA — AI Studio" },
      { property: "og:description", content: "Creative AI workspace for your STORVA store." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <StoreShell>
      <AiStudio />
    </StoreShell>
  ),
});
