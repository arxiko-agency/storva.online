import { describe, expect, it } from "vitest";

import {
  designIssues,
  designToTheme,
  newSection,
  photoTemplateToDesign,
  themeToDesign,
} from "@/lib/design-adapter";
import { PHOTO_TEMPLATES } from "@/lib/photo-templates";
import { applyPreset, defaultTheme, themeSchema } from "@/lib/theme-rules";

const roundTrip = (t = defaultTheme()) => designToTheme(themeToDesign(t));

describe("design adapter", () => {
  it("round-trips a stored theme without changing it", () => {
    const base = applyPreset(defaultTheme(), "minimal_premium");
    expect(roundTrip(base)).toEqual(base);
  });

  it("keeps fields the editor does not expose (logo, section images, footer columns)", () => {
    const base = defaultTheme();
    base.header.logoPath = "00000000-0000-0000-0000-000000000000/logo.png";
    base.header.showLogo = true;
    base.sections[0] = { ...base.sections[0]!, imagePath: "00000000-0000-0000-0000-000000000000/hero.jpg", productIds: ["11111111-1111-4111-8111-111111111111"] };
    const out = roundTrip(base);
    expect(out.header.logoPath).toBe(base.header.logoPath);
    expect(out.sections[0]?.imagePath).toBe(base.sections[0]?.imagePath);
    expect(out.sections[0]?.productIds).toEqual(base.sections[0]?.productIds);
  });

  it("always produces a theme the server schema accepts", () => {
    const d = themeToDesign(defaultTheme());
    d.brandColor = "#123456";
    d.density = "Airy";
    d.cardStyle = "Elevated";
    d.radius = 14;
    d.pages = [{ id: "pg-a", title: "About", slug: "/about", body: "Hello", showInFooter: true }];
    d.links = [
      { id: "l1", placement: "menu", label: "About", type: "Page", href: "/about" },
      { id: "l2", placement: "footer", label: "Insta", type: "External", href: "https://instagram.com/x" },
    ];
    d.sections = [...d.sections, newSection("faq")];
    expect(themeSchema.safeParse(designToTheme(d)).success).toBe(true);
  });

  it("stores no button or image-background override while they follow the theme colours", () => {
    const out = roundTrip();
    expect(out.grid.buttonColor).toBe("");
    expect(out.grid.imageBackground).toBe("");
    const d = themeToDesign(defaultTheme());
    d.buttonColor = "#aa0000";
    expect(designToTheme(d).grid.buttonColor).toBe("#aa0000");
  });

  it("only changes the grid and shape settings the merchant edited", () => {
    const base = defaultTheme();
    base.grid.columnsDesktop = 5;
    base.grid.hoverEffect = "glow";
    const unchanged = roundTrip(base);
    expect(unchanged.grid.columnsDesktop).toBe(5);
    expect(unchanged.grid.hoverEffect).toBe("glow");
    const d = themeToDesign(base);
    d.gridColumns = 3;
    expect(designToTheme(d).grid.columnsDesktop).toBe(3);
  });

  it("maps radius, logo size and animation switches", () => {
    const d = themeToDesign(defaultTheme());
    d.radius = 0;
    d.logoHeight = 46;
    d.animations = false;
    const t = designToTheme(d);
    expect(t.radius).toBe("none");
    expect(t.header.logoSize).toBe("lg");
    expect(t.layout.animation).toBe("none");
  });

  it("reports problems before a save is attempted", () => {
    const d = themeToDesign(defaultTheme());
    d.pages = [
      { id: "a", title: "A", slug: "/same", body: "", showInFooter: true },
      { id: "b", title: "B", slug: "/same", body: "", showInFooter: true },
    ];
    d.links = [{ id: "l", placement: "menu", label: "Gone", type: "Page", href: "/missing" }];
    d.instagramUrl = "http://not-secure.example";
    const messages = designIssues(d).map((i) => i.message).join(" | ");
    expect(messages).toContain("Two pages use the address");
    expect(messages).toContain("page that does not exist");
    expect(messages).toContain("Instagram link must start with https://");
    expect(designIssues(themeToDesign(defaultTheme()))).toHaveLength(0);
  });

  it("applies a photo template's look to the theme and still validates", () => {
    const tpl = PHOTO_TEMPLATES[0]!;
    const applied = photoTemplateToDesign(tpl, themeToDesign(defaultTheme()));
    expect(applied.bgColor.toLowerCase()).toBe(tpl.style.background.toLowerCase());
    expect(themeSchema.safeParse(designToTheme(applied)).success).toBe(true);
  });
});
