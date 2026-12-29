import type { Theme, ThemeSection } from "./theme-rules";

import bodrinEspressoImg from "@/assets/templates/bodrin-espresso.jpg";
import vivaEmeraldImg from "@/assets/templates/viva-emerald.jpg";
import velvetiqueRoseImg from "@/assets/templates/velvetique-rose.jpg";
import solexMonoImg from "@/assets/templates/solex-mono.jpg";
import theActEditorialImg from "@/assets/templates/the-act-editorial.jpg";
import nordStoneImg from "@/assets/templates/nord-stone.jpg";
import simplyLivingImg from "@/assets/templates/simply-living.jpg";
import purelisBotanicalImg from "@/assets/templates/purelis-botanical.jpg";
import timelessAtelierImg from "@/assets/templates/timeless-atelier.jpg";
import jenaharaModestImg from "@/assets/templates/jenahara-modest.jpg";
import museAtelierImg from "@/assets/templates/muse-atelier.jpg";
import frznAlpineImg from "@/assets/templates/frzn-alpine.jpg";
import electovaTechImg from "@/assets/templates/electova-tech.jpg";
import gazuStreetImg from "@/assets/templates/gazu-street.jpg";
import beloraLavenderImg from "@/assets/templates/belora-lavender.jpg";
import freshHarvestImg from "@/assets/templates/fresh-harvest.jpg";
import novatrendPopImg from "@/assets/templates/novatrend-pop.jpg";
import lunoraFashionImg from "@/assets/templates/lunora-fashion.jpg";
import wstDropsImg from "@/assets/templates/wst-drops.jpg";
import leafGrainCafeImg from "@/assets/templates/leaf-grain-cafe.jpg";

export type TemplateBlueprintId =
  | "classic"
  | "espresso_pillars"
  | "marketplace_carousel"
  | "beauty_editorial"
  | "athletic_drops"
  | "bento_editorial"
  | "architectural_serif"
  | "organic_furniture"
  | "botanical_clean"
  | "obsidian_atelier"
  | "studio_watermark"
  | "monochrome_bands"
  | "alpine_techgrid"
  | "tech_curved"
  | "street_bold"
  | "lavender_story"
  | "fresh_deals"
  | "pop_floating"
  | "linen_lookbook"
  | "urban_concrete"
  | "cafe_sage";

export type PhotoTemplateMeta = {
  presetKey: string;
  blueprint: TemplateBlueprintId;
  photoUrl: string;
  brandSample: string;
  tier: "free" | "growth" | "pro";
  category: string;
  structureNotes: string[];
  announcementText: string;
  heroTitle: string;
  heroSubtitle: string;
  heroCta: string;
  trustBadges: { title: string; sub: string }[];
  promoTitle: string;
  promoBody: string;
  promoCta: string;
  storyTitle: string;
  storyItems: { title: string; body: string }[];
  columnsDesktop: 2 | 3 | 4 | 5;
  gridLayout: "grid" | "carousel" | "list";
  imageShape: "square" | "portrait" | "landscape";
};

export const PHOTO_TEMPLATES: Record<string, PhotoTemplateMeta> = {
  minimal_premium: {
    presetKey: "minimal_premium",
    blueprint: "bento_editorial",
    photoUrl: theActEditorialImg,
    brandSample: "the act.",
    tier: "free",
    category: "Beauty",
    structureNotes: [
      "Rounded bento editorial container",
      "Hero with floating promo & quote card",
      "2-column Brand Mission split",
      "4 tinted category cards with diagonal arrows",
      "Oversized typographic showcase band",
    ],
    announcementText: "Clean daily rituals · Free shipping on orders over ₹799",
    heroTitle: "Essentials for the whole routine. For every day.",
    heroSubtitle: "Thoughtfully formulated products designed to feel effortless without distraction.",
    heroCta: "Explore catalog",
    trustBadges: [
      { title: "Clean Formula", sub: "Honest everyday ingredients" },
      { title: "Fast Dispatch", sub: "Ships within 24 hours" },
      { title: "Verified Quality", sub: "Dermatologically tested" },
      { title: "Easy Support", sub: "Direct WhatsApp help" },
    ],
    promoTitle: "Brand Mission",
    promoBody: "Our goal is to deliver luxury studio care without being over the top — pure experience and clean craft.",
    promoCta: "Learn more",
    storyTitle: "Customer Rituals",
    storyItems: [
      { title: "Aarohi K.", body: "Turned my daily routine into a calm ritual. Minimal packaging and lovely texture." },
      { title: "Riya M.", body: "Feels genuinely refined and arrived carefully packed." },
      { title: "Devika N.", body: "Clean, honest products without any clutter." },
    ],
    columnsDesktop: 4,
    gridLayout: "grid",
    imageShape: "square",
  },
  nord_stone: {
    presetKey: "nord_stone",
    blueprint: "architectural_serif",
    photoUrl: nordStoneImg,
    brandSample: "NORD",
    tier: "free",
    category: "Footwear",
    structureNotes: [
      "Centered serif brand header + stone announcement",
      "Oversized serif watermark hero with side metadata",
      "Dark 3-column category showcase strip",
      "RAW TEXTURES split editorial banner",
      "4-icon trust strip & Best Sellers grid",
    ],
    announcementText: "FREE SHIPPING ON ORDERS ABOVE ₹1,999 · TRACK ORDER | HELP",
    heroTitle: "DESIGN THAT ENDURES",
    heroSubtitle: "Architectural silhouettes built with enduring materials and refined comfort.",
    heroCta: "SHOP NOW",
    trustBadges: [
      { title: "FAST DELIVERY", sub: "Quick & safe delivery" },
      { title: "EASY RETURNS", sub: "Within 15 days" },
      { title: "QUALITY ASSURED", sub: "Best craft, best quality" },
      { title: "SECURE PAYMENT", sub: "100% secure checkout" },
    ],
    promoTitle: "RAW TEXTURES",
    promoBody: "Explore our latest materials and timeless craftsmanship across every silhouette.",
    promoCta: "EXPLORE COLLECTION",
    storyTitle: "Craft Notes",
    storyItems: [
      { title: "Refined Performance", body: "Engineered soles and breathable uppers for all-day wear." },
      { title: "Classic Utility", body: "Structured leather and stone-toned neutrals built to last." },
      { title: "Pure Form", body: "Zero visual noise — just clean proportions." },
    ],
    columnsDesktop: 4,
    gridLayout: "grid",
    imageShape: "square",
  },
  fresh_harvest: {
    presetKey: "fresh_harvest",
    blueprint: "fresh_deals",
    photoUrl: freshHarvestImg,
    brandSample: "FreshCart",
    tier: "free",
    category: "Grocery",
    structureNotes: [
      "Leaf-green top bar + search & category ribbon",
      "Freshness hero with circular quality badge",
      "8-column circular category bubbles",
      "Dual seasonal promo banners + Daily Deals grid",
      "Recommended grid + Customer reviews + Dark green footer",
    ],
    announcementText: "Fresh Food. Brighter Days! Free delivery on orders over ₹499",
    heroTitle: "Freshness Delivered Daily",
    heroSubtitle: "Farm-fresh groceries and daily essentials picked for a healthier home.",
    heroCta: "Shop Fresh Now",
    trustBadges: [
      { title: "Fast & Reliable", sub: "At your doorstep" },
      { title: "100% Fresh Guarantee", sub: "Farm-fresh quality" },
      { title: "Secure Payments", sub: "UPI & Cash on Delivery" },
      { title: "Easy Returns", sub: "Hassle-free service" },
    ],
    promoTitle: "Season's Best · Fresh & Healthy",
    promoBody: "Save up to 30% on farm-fresh harvest bundles and pantry staples today.",
    promoCta: "Shop Seasonal",
    storyTitle: "What Our Customers Say",
    storyItems: [
      { title: "Ayesha K.", body: "Great quality and super fast delivery! FreshCart makes daily shopping so easy." },
      { title: "Bilal S.", body: "Fresh fruits and vegetables every single time. Highly recommended." },
      { title: "Sara M.", body: "Amazing service and crisp packaging. My go-to neighborhood store." },
    ],
    columnsDesktop: 5,
    gridLayout: "grid",
    imageShape: "square",
  },
  viva_emerald: {
    presetKey: "viva_emerald",
    blueprint: "marketplace_carousel",
    photoUrl: vivaEmeraldImg,
    brandSample: "ViVA",
    tier: "growth",
    category: "General",
    structureNotes: [
      "Dark emerald announcement bar & search header",
      "Rounded hero card with promo tag & 3 trust pills",
      "8-item circular category icon strip",
      "5-column Top Picks carousel + 3-col promo banners",
      "Loved By Thousands reviews + Dark green newsletter footer",
    ],
    announcementText: "Free Shipping on Orders Over ₹799  |  30-Day Easy Returns  |  Secure Payments",
    heroTitle: "Elevate Your Everyday",
    heroSubtitle: "Discover quality products across every category — made for the way you live.",
    heroCta: "Shop Now",
    trustBadges: [
      { title: "Free Shipping", sub: "On orders over ₹799" },
      { title: "Easy Returns", sub: "30 days return policy" },
      { title: "Secure Payments", sub: "100% secure checkout" },
      { title: "24/7 Support", sub: "We're here to help" },
    ],
    promoTitle: "Fresh Styles Just In · Up to 40% Off",
    promoBody: "Curated lifestyle essentials, home upgrades, and daily tech favorites.",
    promoCta: "Explore Deals",
    storyTitle: "Loved By Thousands",
    storyItems: [
      { title: "Sarah J.", body: "Amazing quality and fast delivery! My go-to store for everything." },
      { title: "Michael T.", body: "Great prices, excellent customer service, and super easy returns." },
      { title: "Priya K.", body: "I love the variety they offer. Everything I need in one clean store." },
    ],
    columnsDesktop: 5,
    gridLayout: "carousel",
    imageShape: "square",
  },
  velvetique_rose: {
    presetKey: "velvetique_rose",
    blueprint: "beauty_editorial",
    photoUrl: velvetiqueRoseImg,
    brandSample: "VELVETIQUE",
    tier: "growth",
    category: "Beauty",
    structureNotes: [
      "Dusty rose announcement bar & centered beauty header",
      "Editorial beauty hero with soft blush depth",
      "4-column Clean Ingredients benefit strip",
      "6-column circular Shop by Category photos",
      "50/50 split Limited Time Offer banner + 4-col Best Sellers",
    ],
    announcementText: "Free Shipping on orders over ₹999 | Clean & Cruelty-Free Formulations",
    heroTitle: "Radiant Skin. Real Confidence.",
    heroSubtitle: "Clean beauty that nourishes, enhances and empowers your daily routine.",
    heroCta: "SHOP NOW",
    trustBadges: [
      { title: "Clean Ingredients", sub: "Safe & toxin-free" },
      { title: "Clinically Proven", sub: "Dermatologically tested" },
      { title: "Cruelty Free", sub: "Never tested on animals" },
      { title: "Sustainable Beauty", sub: "Good for you & the planet" },
    ],
    promoTitle: "Up to 30% Off on Best Sellers",
    promoBody: "Glow more, spend less. Treat your skin to our most-loved serums and creams.",
    promoCta: "SHOP THE SALE",
    storyTitle: "Why Customers Love Us",
    storyItems: [
      { title: "Naina R.", body: "Lightweight serum that absorbed immediately and left my skin glowing." },
      { title: "Shreya P.", body: "Gentle cleanser with zero dryness — already on my third bottle." },
      { title: "Tara V.", body: "The packaging feels luxury and shipping was super quick." },
    ],
    columnsDesktop: 4,
    gridLayout: "grid",
    imageShape: "square",
  },
  solex_mono: {
    presetKey: "solex_mono",
    blueprint: "athletic_drops",
    photoUrl: solexMonoImg,
    brandSample: "SOLEX",
    tier: "growth",
    category: "Footwear",
    structureNotes: [
      "High-contrast black announcement bar & clean nav",
      "Bold athletic hero with dual action buttons",
      "TOP BRANDS showcase strip + 7-col square categories",
      "5-column Best Sellers grid with ratings",
      "Dark Summer Sale 40% Off banner + Trust strip",
    ],
    announcementText: "Free shipping on all orders over ₹1,499  |  Easy 30-day returns",
    heroTitle: "Step Into Greatness",
    heroSubtitle: "Discover authentic footwear and performance staples for every step of your journey.",
    heroCta: "Shop Now",
    trustBadges: [
      { title: "Free Shipping", sub: "On orders over ₹1,499" },
      { title: "30-Day Returns", sub: "Hassle-free returns" },
      { title: "100% Authentic", sub: "Verified quality goods" },
      { title: "Secure Payments", sub: "Safe & encrypted checkout" },
    ],
    promoTitle: "Summer Sale · Up to 40% Off",
    promoBody: "Limited-time drops on our fastest-moving performance and lifestyle pairs.",
    promoCta: "Shop the Sale",
    storyTitle: "Athlete Reviews",
    storyItems: [
      { title: "Rohan D.", body: "Cushioning and grip feel unreal straight out of the box." },
      { title: "Kabir S.", body: "Delivered in 48 hours with crisp authentic packaging." },
      { title: "Vikram M.", body: "My third order here — sizing and finish are always spot-on." },
    ],
    columnsDesktop: 5,
    gridLayout: "grid",
    imageShape: "square",
  },
  simply_living: {
    presetKey: "simply_living",
    blueprint: "organic_furniture",
    photoUrl: simplyLivingImg,
    brandSample: "simply",
    tier: "growth",
    category: "Home",
    structureNotes: [
      "Sage-olive hero with oversized lowercase watermark",
      "Floating right-side quick preview thumbnails",
      "Asymmetric editorial 'Simplifying life' + 3 rounded category cards",
      "Dark marquee ribbon & limited collection spotlight",
    ],
    announcementText: "Crafted comfort for modern interiors · Free white-glove shipping",
    heroTitle: "simply living",
    heroSubtitle: "Simple, tactile furniture and home pieces crafted for a softer everyday life.",
    heroCta: "Explore collection",
    trustBadges: [
      { title: "Solid Craft", sub: "Kiln-dried natural wood" },
      { title: "Soft Forms", sub: "Ergonomic upholstery" },
      { title: "Safe Delivery", sub: "Insured doorstep shipping" },
      { title: "5-Year Warranty", sub: "Built for daily living" },
    ],
    promoTitle: "Simplifying life with the soft forms",
    promoBody: "We create more than furniture — cozy armchairs, soft sofas, and warm pieces that invite you to rest.",
    promoCta: "Shop collection",
    storyTitle: "Studio Craftsmanship",
    storyItems: [
      { title: "Koda Lounge", body: "Deep sculpted seating wrapped in breathable bouclé fabric." },
      { title: "Dana Armchair", body: "Warm walnut legs paired with supportive curved cushions." },
      { title: "Verta Studio", body: "Compact silhouette tailored for modern apartments." },
    ],
    columnsDesktop: 3,
    gridLayout: "grid",
    imageShape: "portrait",
  },
  purelis_botanical: {
    presetKey: "purelis_botanical",
    blueprint: "botanical_clean",
    photoUrl: purelisBotanicalImg,
    brandSample: "PURELIS",
    tier: "growth",
    category: "Beauty",
    structureNotes: [
      "Forest green announcement bar & botanical serif header",
      "Clean botanical hero on warm stone backdrop",
      "4-icon natural ingredients trust strip",
      "6-column Shop by Category photo grid",
      "Split 'Up to 25% Off Sitewide' eco banner + 4-col New Arrivals",
    ],
    announcementText: "Free shipping on orders over ₹499 | Use code PURE20 for 20% OFF",
    heroTitle: "NATURALLY PURE. BEAUTIFULLY YOU.",
    heroSubtitle: "Clean, effective & cruelty-free formulas enriched with nature's finest botanicals.",
    heroCta: "SHOP NOW",
    trustBadges: [
      { title: "Natural Ingredients", sub: "Safe & toxin-free" },
      { title: "Clinically Tested", sub: "Dermatologically proven" },
      { title: "Cruelty Free", sub: "Never tested on animals" },
      { title: "For All Types", sub: "Gentle & effective care" },
    ],
    promoTitle: "Up to 25% Off Sitewide",
    promoBody: "Good for your skin. Good for the planet. Clean beauty & eco-friendly packaging.",
    promoCta: "EXPLORE OFFERS",
    storyTitle: "Purelis Promise",
    storyItems: [
      { title: "Green Tea Extracts", sub: "", body: "Cold-pressed botanical actives that calm and hydrate naturally." } as { title: string; body: string },
      { title: "Zero Harsh Sulfates", body: "Gentle plant-derived cleansers safe for sensitive daily use." },
      { title: "Recyclable Glass", body: "Thoughtfully packaged to reduce single-use plastic waste." },
    ],
    columnsDesktop: 4,
    gridLayout: "grid",
    imageShape: "square",
  },
  belora_lavender: {
    presetKey: "belora_lavender",
    blueprint: "lavender_story",
    photoUrl: beloraLavenderImg,
    brandSample: "BELORA",
    tier: "growth",
    category: "Beauty",
    structureNotes: [
      "Lavender announcement bar & clean beauty header",
      "Soft violet hero with 3 trust icons",
      "4-card benefit bar + 6 circular line-icon categories",
      "Split 'Indulge in Everyday Self Care' promo banner",
      "5-col Best Sellers + Purple 'Our Story' metrics band",
    ],
    announcementText: "FREE SHIPPING ON ORDERS OVER ₹799  |  GET 10% OFF YOUR FIRST ORDER!",
    heroTitle: "Pure Ingredients, Powerful Results",
    heroSubtitle: "Discover clean, effective & cruelty-free essentials crafted for everyday confidence.",
    heroCta: "SHOP NOW",
    trustBadges: [
      { title: "Natural & Safe", sub: "Botanical ingredients you trust" },
      { title: "Dermatologically Tested", sub: "Suitable for all skin" },
      { title: "Premium Quality", sub: "High performance formulas" },
      { title: "Sustainable Beauty", sub: "Eco-conscious packaging" },
    ],
    promoTitle: "Indulge in Everyday Self Care",
    promoBody: "Pamper your skin with nourishing formulas that bring out your natural glow.",
    promoCta: "DISCOVER MORE",
    storyTitle: "Beauty That Cares",
    storyItems: [
      { title: "100% Cruelty Free", body: "Certified clean formulations with zero animal testing." },
      { title: "50+ Botanical Actives", body: "Sourced from verified sustainable farms." },
      { title: "10K+ Happy Customers", body: "Rated 4.9/5 across India for visible glow." },
    ],
    columnsDesktop: 5,
    gridLayout: "grid",
    imageShape: "square",
  },
  electova_tech: {
    presetKey: "electova_tech",
    blueprint: "tech_curved",
    photoUrl: electovaTechImg,
    brandSample: "ELECTOVA",
    tier: "growth",
    category: "Electronics",
    structureNotes: [
      "Black promo strip & crisp centered tech header",
      "Curved slate-blue hero with spec callout",
      "4-column Featured Devices grid",
      "Asymmetric 'NEW COLLECTION' laptop & flagship showcase",
      "4-column Smartphones & Audio grid",
    ],
    announcementText: "FREE SHIPPING WORLDWIDE  |  Up to 12% off on selected tech. Limited time only.",
    heroTitle: "NEW COLLECTION",
    heroSubtitle: "Smartwatches, audio & flagship devices built for what's next.",
    heroCta: "Shop Now",
    trustBadges: [
      { title: "1-Year Warranty", sub: "Official brand coverage" },
      { title: "Express Dispatch", sub: "Insured tech shipping" },
      { title: "UPI & Cards", sub: "Instant checkout" },
      { title: "Verified Authentic", sub: "100% sealed box" },
    ],
    promoTitle: "NEW COLLECTION · Built for Performance",
    promoBody: "From powerful workstations to next-gen smartphones, our collection unites technology and industrial design.",
    promoCta: "See more",
    storyTitle: "Why Tech Buyers Choose Us",
    storyItems: [
      { title: "Arjun V.", body: "Sealed box delivery next day with GST invoice included." },
      { title: "Sneha T.", body: "Clean product comparisons and instant UPI checkout." },
      { title: "Karan P.", body: "Best pricing on audio gear and accessories." },
    ],
    columnsDesktop: 4,
    gridLayout: "grid",
    imageShape: "square",
  },
  novatrend_pop: {
    presetKey: "novatrend_pop",
    blueprint: "pop_floating",
    photoUrl: novatrendPopImg,
    brandSample: "NovaTrend",
    tier: "growth",
    category: "General",
    structureNotes: [
      "Black top bar & coral-orange brand accents",
      "Hero with floating product callout chips & social proof",
      "4-column trust strip + 6-col Shop by Categories",
      "6-column New Arrivals + 3-col Best Sellers horizontal cards",
      "Dual Flash Sale countdown & Summer Collection banners",
    ],
    announcementText: "Free Worldwide Shipping Over ₹999  |  Summer Sale Up To 70% Off  |  Limited Flash Deals",
    heroTitle: "Discover Products You'll Love",
    heroSubtitle: "Shop the latest trending products curated for modern lifestyles.",
    heroCta: "Shop Now",
    trustBadges: [
      { title: "Free Shipping", sub: "On orders over ₹999" },
      { title: "Secure Payments", sub: "100% secure checkout" },
      { title: "Easy Returns", sub: "30-day return policy" },
      { title: "24/7 Support", sub: "Always here to help" },
    ],
    promoTitle: "Flash Sale · Up To 70% Off",
    promoBody: "Limited-time drops across apparel, audio gear, and everyday lifestyle essentials.",
    promoCta: "Shop Sale Now",
    storyTitle: "Trusted by 50,000+ Shoppers",
    storyItems: [
      { title: "Riya C.", body: "Super trendy selection and super fast shipping." },
      { title: "Aditya G.", body: "Checkout took 20 seconds on mobile with UPI." },
      { title: "Neha B.", body: "Quality exceeded expectations for the price." },
    ],
    columnsDesktop: 5,
    gridLayout: "grid",
    imageShape: "square",
  },
  leaf_grain_cafe: {
    presetKey: "leaf_grain_cafe",
    blueprint: "cafe_sage",
    photoUrl: leafGrainCafeImg,
    brandSample: "Leaf & Grain",
    tier: "growth",
    category: "Food & Cafe",
    structureNotes: [
      "Warm cream + sage split hero with organic rounded frame",
      "4-column craft coffee & bakery quality pillars",
      "Sage-green rounded 'Popular Picks' 3-col spotlight",
      "3-column fresh pastries grid with quick-add '+' buttons",
      "Specialty beans promo card + Cafe hours & newsletter footer",
    ],
    announcementText: "Freshly roasted specialty beans & artisan bakes delivered daily",
    heroTitle: "Craft you fall in love with from the first sip",
    heroSubtitle: "Specialty roasts, fresh artisan bakes, and warm everyday rituals.",
    heroCta: "View menu",
    trustBadges: [
      { title: "Single-Origin", sub: "Verified estate micro-lots" },
      { title: "Fresh Roast", sub: "Small batches every week" },
      { title: "Master Bakers", sub: "Handmade every morning" },
      { title: "Cozy Packaging", sub: "Aroma-locked delivery" },
    ],
    promoTitle: "Beans we are proud of",
    promoBody: "Sourced directly from partner farms, roasted with care, and packed fresh to preserve every note.",
    promoCta: "Choose beans",
    storyTitle: "Cafe Favorites",
    storyItems: [
      { title: "Signature Latte", body: "Velvety double espresso balanced with steamed oat or whole milk." },
      { title: "Matcha Reserve", body: "Ceremonial-grade emerald matcha whisked smooth to order." },
      { title: "Almond Croissant", body: "Flaky laminated pastry filled with toasted almond frangipane." },
    ],
    columnsDesktop: 3,
    gridLayout: "grid",
    imageShape: "landscape",
  },
  bodrin_espresso: {
    presetKey: "bodrin_espresso",
    blueprint: "espresso_pillars",
    photoUrl: bodrinEspressoImg,
    brandSample: "BODRIN",
    tier: "pro",
    category: "Food & Cafe",
    structureNotes: [
      "Centered frosted pill navigation bar on espresso canvas",
      "Bold editorial headline + sage pill CTA",
      "3-column signature menu cards with ratings & '+' add",
      "4 numbered brand pillars (01–04) around center showcase",
      "Interactive taste finder CTA banner",
    ],
    announcementText: "Freshly roasted espresso blends & artisan pours · Same-day local dispatch",
    heroTitle: "Discover extraordinary flavor in every single sip",
    heroSubtitle: "Coffee is not just a drink — it is craft, warmth, and an unforgettable daily ritual.",
    heroCta: "Choose your blend",
    trustBadges: [
      { title: "01 · Finest Beans", sub: "Hand-selected specialty estates" },
      { title: "02 · Cozy Atmosphere", sub: "Crafted for slow mornings" },
      { title: "03 · Personal Touch", sub: "Ground to your exact brewer" },
      { title: "04 · Master Roasters", sub: "Precision small-batch profiles" },
    ],
    promoTitle: "Find the roast that matches your palate",
    promoBody: "From velvety dark chocolate notes to bright citrus single-origins — discover your signature cup.",
    promoCta: "Explore roasts",
    storyTitle: "Why Coffee Lovers Switch",
    storyItems: [
      { title: "01 · Select Estates", body: "Only top 2% arabica harvests roasted fresh every Tuesday." },
      { title: "02 · Balanced Crema", body: "Rich hazelnut body engineered for espresso, moka pot, and pour-over." },
      { title: "03 · Fast Dispatch", body: "One-way valve bags shipped within 24 hours of roasting." },
    ],
    columnsDesktop: 3,
    gridLayout: "grid",
    imageShape: "portrait",
  },
  timeless_atelier: {
    presetKey: "timeless_atelier",
    blueprint: "obsidian_atelier",
    photoUrl: timelessAtelierImg,
    brandSample: "ATELIER",
    tier: "pro",
    category: "Fashion",
    structureNotes: [
      "Deep obsidian canvas with champagne gold accents",
      "Split luxury collection hero with bold serif title",
      "3-column fabric & craftsmanship trust strip",
      "4-column tall portrait 'Elevated Essentials' category cards",
      "6-col New Arrivals + Split lookbook + 'From The Journal' 3-col editorial",
    ],
    announcementText: "NEW COLLECTION · Complimentary express shipping on atelier orders",
    heroTitle: "TIMELESS BY NATURE",
    heroSubtitle: "Premium essentials crafted for the modern wardrobe.",
    heroCta: "SHOP NOW",
    trustBadges: [
      { title: "PREMIUM FABRICS", sub: "Carefully selected materials" },
      { title: "TIMELESS DESIGN", sub: "Built to last beyond trends" },
      { title: "WORLDWIDE SHIPPING", sub: "Delivering luxury anywhere" },
    ],
    promoTitle: "Light. Refined. Effortless.",
    promoBody: "Breathable fabrics. Relaxed architectural fits. Designed for sunlit days and cool evenings.",
    promoCta: "EXPLORE COLLECTION",
    storyTitle: "Style. Culture. Timeless.",
    storyItems: [
      { title: "5 Ways to Elevate Your Look", body: "Start with tonal neutral layers and structured tailored trousers." },
      { title: "The Art of Timeless Living", body: "Why fewer, better-made garments define modern luxury." },
      { title: "Caring for Natural Fibers", body: "Simple garment care rituals that preserve drape and finish." },
    ],
    columnsDesktop: 5,
    gridLayout: "grid",
    imageShape: "portrait",
  },
  lunora_fashion: {
    presetKey: "lunora_fashion",
    blueprint: "linen_lookbook",
    photoUrl: lunoraFashionImg,
    brandSample: "LUNORA",
    tier: "pro",
    category: "Fashion",
    structureNotes: [
      "Split warm linen hero with 01/02/03 editorial index",
      "8-column circular category bubbles + Sale highlight",
      "4-column tall portrait collection cards",
      "Dual Spring Sale & Fresh Styles promo banners",
      "5-col 'Our Most Loved Picks' + Split newsletter & black footer",
    ],
    announcementText: "NEW SEASON · Complimentary shipping on orders over ₹1,999",
    heroTitle: "Elevate Your Everyday Style",
    heroSubtitle: "Discover timeless pieces crafted for comfort, designed for elegance, made for you.",
    heroCta: "Shop Now",
    trustBadges: [
      { title: "Free Shipping", sub: "On orders over ₹1,999" },
      { title: "Easy Returns", sub: "30-day returns" },
      { title: "Secure Payment", sub: "100% protected" },
      { title: "24/7 Support", sub: "We're here to help" },
    ],
    promoTitle: "Spring Sale · Up to 50% Off",
    promoBody: "Fresh tailored silhouettes and breathable linen sets just landed.",
    promoCta: "Shop The Sale",
    storyTitle: "Style Journal",
    storyItems: [
      { title: "Effortless Tailoring", body: "Relaxed blazers styled from desk to dinner." },
      { title: "Capsule Essentials", body: "Neutral tones that mix and match seamlessly." },
      { title: "Artisan Leather", body: "Structured everyday bags built with vegetable-tanned hides." },
    ],
    columnsDesktop: 5,
    gridLayout: "grid",
    imageShape: "portrait",
  },
  muse_atelier: {
    presetKey: "muse_atelier",
    blueprint: "monochrome_bands",
    photoUrl: museAtelierImg,
    brandSample: "muse",
    tier: "pro",
    category: "Fashion",
    structureNotes: [
      "Warm ivory header with centered serif wordmark",
      "Oversized editorial headline hero + capsule captions",
      "High-contrast obsidian black 'NEW COLLECTION' band",
      "Asymmetric '(02)' studio story & collage section",
    ],
    announcementText: "// 01  NEW CAPSULE ACCESSORIES  ·  EXPRESS DISPATCH ACROSS INDIA",
    heroTitle: "YOUR SIGNATURE STYLE",
    heroSubtitle: "Modern bags and sculpted accessories for those who notice every detail.",
    heroCta: "VIEW CATALOG",
    trustBadges: [
      { title: "Sculpted Hardware", sub: "Custom polished clasps" },
      { title: "Small-Batch", sub: "Limited seasonal drops" },
      { title: "Gift Ready", sub: "Signature dust bag included" },
      { title: "Tracked Delivery", sub: "Insured courier shipping" },
    ],
    promoTitle: "MORE THAN JUST BAGS",
    promoBody: "We craft accessories that complete your personal story — inspired by contemporary form and lasting detail.",
    promoCta: "LEARN MORE",
    storyTitle: "Design Philosophy",
    storyItems: [
      { title: "LUNA Silhouette", body: "Structured everyday carryall with detachable metallic charm." },
      { title: "SOLÉ Minimal", body: "Crisp ivory leather proportions for effortless day-to-night styling." },
      { title: "ARÍA Soft", body: "Supple pastel curves built for lightweight city commutes." },
    ],
    columnsDesktop: 3,
    gridLayout: "carousel",
    imageShape: "square",
  },
  frzn_alpine: {
    presetKey: "frzn_alpine",
    blueprint: "alpine_techgrid",
    photoUrl: frznAlpineImg,
    brandSample: "FRZN",
    tier: "pro",
    category: "Fashion",
    structureNotes: [
      "Glacier slate technical hero with circular CTA & metadata",
      "Dark slate 'NEW COLLECTION' bento grid",
      "4-column technical outerwear cards with swatch indicators",
      "Full-bleed alpine manifesto footer banner",
    ],
    announcementText: "[ SERIES: ALPINE 01 ]  ·  TECHNICAL OUTERWEAR & EXTREME COLD LINE",
    heroTitle: "COLLECTION ARTIC 01™",
    heroSubtitle: "Engineered thermal insulation and storm-grade silhouettes forged for altitude.",
    heroCta: "EXPLORE DROP",
    trustBadges: [
      { title: "Thermal Rated", sub: "Down-filled insulation" },
      { title: "Weatherproof", sub: "Wind & water resistant" },
      { title: "Limited Run", sub: "Numbered capsule pieces" },
      { title: "Express Ship", sub: "Worldwide tracked courier" },
    ],
    promoTitle: "BUILT FOR COLD. MADE FOR HEIGHT. FORGED TO LAST.",
    promoBody: "Born in the mountains — not as a trend, but as a functional response to the elements.",
    promoCta: "VIEW CAPSULE",
    storyTitle: "Technical Specs",
    storyItems: [
      { title: "Aurora Silver Shell", body: "Reflective ripstop exterior with high-loft baffled chambers." },
      { title: "Stealth Matte", body: "Abrasion-resistant storm weave with sealed zip pockets." },
      { title: "Glacier Insulated", body: "High collar storm hood built for sub-zero windchill." },
    ],
    columnsDesktop: 4,
    gridLayout: "grid",
    imageShape: "portrait",
  },
  gazu_street: {
    presetKey: "gazu_street",
    blueprint: "street_bold",
    photoUrl: gazuStreetImg,
    brandSample: "GAZU",
    tier: "pro",
    category: "Fashion",
    structureNotes: [
      "Black top bar & oversized bold brand watermark hero",
      "Solid black 3-column MEN / WOMEN / KIDS category strip",
      "Monochrome 'NEW VIBES' editorial split banner",
      "4-column trust icons & Best Sellers portrait grid",
    ],
    announcementText: "FREE DELIVERY ON ORDERS ABOVE ₹999  |  TRACK ORDER  |  HELP",
    heroTitle: "FASHION THAT MOVES WITH YOU.",
    heroSubtitle: "Elevated everyday streetwear silhouettes crafted with heavyweight organic cotton.",
    heroCta: "SHOP NOW",
    trustBadges: [
      { title: "FAST DELIVERY", sub: "Quick & safe delivery" },
      { title: "EASY RETURNS", sub: "Within 15 days" },
      { title: "QUALITY ASSURED", sub: "Heavyweight 280 GSM" },
      { title: "SECURE PAYMENT", sub: "100% secure checkout" },
    ],
    promoTitle: "NEW SEASON · NEW VIBES",
    promoBody: "Discover everything new and now across our monochrome studio essentials.",
    promoCta: "EXPLORE COLLECTION",
    storyTitle: "Community Drops",
    storyItems: [
      { title: "Boxy Studio Cuts", body: "Relaxed dropped shoulders that drape cleanly on every frame." },
      { title: "Pre-Shrunk Jersey", body: "Combed ring-spun cotton washed for instant lived-in softness." },
      { title: "Clean Monochrome", body: "Tonal stone, charcoal, and bone palettes built to layer." },
    ],
    columnsDesktop: 4,
    gridLayout: "grid",
    imageShape: "portrait",
  },
  wst_drops: {
    presetKey: "wst_drops",
    blueprint: "urban_concrete",
    photoUrl: wstDropsImg,
    brandSample: "WSTABLISHED",
    tier: "pro",
    category: "Fashion",
    structureNotes: [
      "Charcoal dark hero with oversized watermark & coordinates",
      "4-column dark overlay category cards",
      "Light stone 'FRESH DROPS' contrast split section",
      "4-column trust strip & 5-column Featured Products",
    ],
    announcementText: "FREE SHIPPING ON ORDERS OVER ₹1,499  |  WORLDWIDE / INR",
    heroTitle: "BUILT FOR THE REAL ONES.",
    heroSubtitle: "More than clothing — it's a mindset for the dreamers, the doers, and the ones who stay solid.",
    heroCta: "SHOP NOW",
    trustBadges: [
      { title: "FAST SHIPPING", sub: "Tracked delivery" },
      { title: "SECURE PAYMENTS", sub: "Shop with confidence" },
      { title: "EASY RETURNS", sub: "Hassle-free returns" },
      { title: "PREMIUM QUALITY", sub: "Built to last" },
    ],
    promoTitle: "NEW ARRIVALS · FRESH DROPS",
    promoBody: "The latest limited-stock capsule pieces from our studio. Don't miss out.",
    promoCta: "VIEW ALL",
    storyTitle: "Rooted In Culture",
    storyItems: [
      { title: "Heavyweight Tees", body: "Custom puff & screen-printed graphics on 260 GSM cotton." },
      { title: "Structured Caps", body: "Embroidered 6-panel twill crowns with tonal stitching." },
      { title: "Limited Capsules", body: "Once a drop sells through, it never restocks." },
    ],
    columnsDesktop: 5,
    gridLayout: "grid",
    imageShape: "square",
  },
  jenahara_modest: {
    presetKey: "jenahara_modest",
    blueprint: "studio_watermark",
    photoUrl: jenaharaModestImg,
    brandSample: "JENAHARA",
    tier: "pro",
    category: "Fashion",
    structureNotes: [
      "Minimalist top bar with Menu/Search/Cart",
      "Sculpted silver studio hero with giant serif brand backdrop",
      "3-column rounded 'New Arrivals' cards with quick-cart icon",
      "Clean minimalist editorial footer",
    ],
    announcementText: "Step Into Effortless Elegance · New Modest & Contemporary Arrivals",
    heroTitle: "EFFORTLESS ELEGANCE",
    heroSubtitle: "New arrivals built to move with your day while keeping your silhouette refined.",
    heroCta: "Shop Now",
    trustBadges: [
      { title: "Tailored Drape", sub: "Breathable woven fabrics" },
      { title: "Modest Cuts", sub: "Contemporary proportions" },
      { title: "Fast Dispatch", sub: "Ships across India" },
      { title: "Easy Exchanges", sub: "14-day size swap" },
    ],
    promoTitle: "Signature Capsule",
    promoBody: "Crisp shirting, flowing tunics, and sculpted outer layers designed for everyday grace.",
    promoCta: "Explore Capsule",
    storyTitle: "Client Notes",
    storyItems: [
      { title: "Farah A.", body: "The fabric drapes so effortlessly and stays wrinkle-free all day." },
      { title: "Zoya H.", body: "Tailoring and neutral colors look genuinely runway-grade." },
      { title: "Hina S.", body: "Ordered two shirts and came back for the full capsule." },
    ],
    columnsDesktop: 3,
    gridLayout: "grid",
    imageShape: "portrait",
  },
};

export function getPhotoTemplateMeta(presetOrBlueprint: string | null | undefined): PhotoTemplateMeta | null {
  if (!presetOrBlueprint) return null;
  if (PHOTO_TEMPLATES[presetOrBlueprint]) return PHOTO_TEMPLATES[presetOrBlueprint]!;
  return Object.values(PHOTO_TEMPLATES).find((t) => t.blueprint === presetOrBlueprint) ?? null;
}

export function buildPhotoTemplateSections(meta: PhotoTemplateMeta): ThemeSection[] {
  return [
    {
      id: "hero",
      type: "hero",
      enabled: true,
      title: meta.heroTitle,
      subtitle: meta.heroSubtitle,
      body: "",
      imagePath: "",
      ctaLabel: meta.heroCta,
      ctaHref: "#products",
      category: "",
      limit: 8,
      productIds: [],
      items: [],
    },
    {
      id: "categories",
      type: "categories",
      enabled: true,
      title: "Shop by Category",
      subtitle: "",
      body: "",
      imagePath: "",
      ctaLabel: "",
      ctaHref: "",
      category: "",
      limit: 8,
      productIds: [],
      items: [],
    },
    {
      id: "products",
      type: "products",
      enabled: true,
      title: "Best Sellers & New Arrivals",
      subtitle: "",
      body: "",
      imagePath: "",
      ctaLabel: "",
      ctaHref: "",
      category: "",
      limit: 12,
      productIds: [],
      items: [],
    },
    {
      id: "banner",
      type: "banner",
      enabled: true,
      title: meta.promoTitle,
      subtitle: "",
      body: meta.promoBody,
      imagePath: "",
      ctaLabel: meta.promoCta,
      ctaHref: "#products",
      category: "",
      limit: 8,
      productIds: [],
      items: [],
    },
    {
      id: "testimonials",
      type: "testimonials",
      enabled: true,
      title: meta.storyTitle,
      subtitle: "",
      body: "",
      imagePath: "",
      ctaLabel: "",
      ctaHref: "",
      category: "",
      limit: 8,
      productIds: [],
      items: meta.storyItems.map((it, idx) => ({
        id: `t-${idx + 1}`,
        title: it.title,
        body: it.body,
      })),
    },
    {
      id: "contact",
      type: "contact",
      enabled: true,
      title: "Store Support & Contact",
      subtitle: "",
      body: "Questions about sizing, bulk orders, or shipping? Reach out anytime.",
      imagePath: "",
      ctaLabel: "",
      ctaHref: "",
      category: "",
      limit: 8,
      productIds: [],
      items: [],
    },
  ];
}

export function applyPhotoTemplateToTheme(base: Theme, presetKey: string, applyPresetFn: (t: Theme, k: string) => Theme): Theme {
  const styled = applyPresetFn(base, presetKey);
  const meta = PHOTO_TEMPLATES[presetKey];
  if (!meta) return styled;

  const existingHeroImg = base.sections.find((s) => s.type === "hero" && s.imagePath)?.imagePath ?? "";
  const existingBannerImg = base.sections.find((s) => s.type === "banner" && s.imagePath)?.imagePath ?? "";
  const sections = buildPhotoTemplateSections(meta).map((sec) => {
    if (sec.type === "hero" && existingHeroImg) return { ...sec, imagePath: existingHeroImg };
    if (sec.type === "banner" && existingBannerImg) return { ...sec, imagePath: existingBannerImg };
    return sec;
  });

  const navLinks = [
    { id: "n-shop", label: "Shop", type: "section" as const, target: "products" },
    { id: "n-cats", label: "Categories", type: "section" as const, target: "categories" },
    { id: "n-offers", label: "Collection", type: "section" as const, target: "banner" },
    { id: "n-contact", label: "Contact", type: "section" as const, target: "contact" },
  ];

  return {
    ...styled,
    layout: {
      ...styled.layout,
      blueprint: meta.blueprint,
    },
    grid: {
      ...styled.grid,
      layout: meta.gridLayout,
      columnsDesktop: meta.columnsDesktop,
      imageShape: meta.imageShape,
    },
    header: {
      ...styled.header,
      announcement: {
        enabled: true,
        text: meta.announcementText,
        href: "#products",
      },
    },
    nav: {
      ...styled.nav,
      style: "bar",
      links: navLinks,
    },
    sections,
  };
}
