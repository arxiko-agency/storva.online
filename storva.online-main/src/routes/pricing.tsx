import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "@/components/storva/site-header";
import { PricingSection } from "@/components/storva/pricing";
import { SiteFooter } from "@/components/storva/site-footer";
import landingCss from "../landing.css?url";

export const Route = createFileRoute("/pricing")({
  head: () => ({
    meta: [
      { title: "Pricing · Free, ₹249 Growth & ₹899 Premium | STORVA" },
      {
        name: "description",
        content:
          "Compare STORVA plans: Start Free (₹0), Growth (₹249/mo with 500 AI credits), or Premium (₹899/mo with Unlimited AI Studio, Advanced Analytics, and Premium Customization).",
      },
    ],
    links: [{ rel: "stylesheet", href: landingCss }],
  }),
  component: PricingPage,
});

function PricingPage() {
  return (
    <div className="min-h-screen bg-white text-[#051F20]">
      <SiteHeader />
      <main className="pt-6">
        <PricingSection />
      </main>
      <SiteFooter />
    </div>
  );
}
