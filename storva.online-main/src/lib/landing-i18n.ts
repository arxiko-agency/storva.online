import type { EditorLocale } from "./i18n";

export type LandingCopy = {
  nav: {
    features: string;
    howItWorks: string;
    templates: string;
    payments: string;
    pricing: string;
    faq: string;
    login: string;
    dashboard: string;
    startSelling: string;
    openStore: string;
  };
  hero: {
    badge: string;
    titleLine1: string;
    titleAccent: string;
    subtitle: string;
    storePlaceholder: string;
    storeAria: string;
    claimAria: string;
    primaryCta: string;
    primaryCtaSignedIn: string;
    secondaryCta: string;
    trustLine: string;
  };
  trust: {
    caption: string;
    items: readonly { value: string; label: string; isSample?: boolean }[];
  };
  features: {
    eyebrow: string;
    title: string;
    titleAccent: string;
    subtitle: string;
    cards: readonly { title: string; text: string }[];
  };
  howItWorks: {
    eyebrow: string;
    title: string;
    titleAccent: string;
    steps: readonly { num: string; title: string; text: string }[];
  };
  templates: {
    eyebrow: string;
    title: string;
    titleAccent: string;
    subtitle: string;
    freeBadge: string;
    premiumBadge: string;
    useTemplateCta: string;
  };
  payments: {
    eyebrow: string;
    title: string;
    titleAccent: string;
    subtitle: string;
    highlights: readonly string[];
    cta: string;
  };
  pricingTeaser: {
    eyebrow: string;
    title: string;
    titleAccent: string;
    subtitle: string;
    viewAllCta: string;
    perMonth: string;
    forever: string;
    recommended: string;
    upToProducts: string;
  };
  testimonials: {
    eyebrow: string;
    title: string;
    titleAccent: string;
    notice: string;
    badge: string;
    items: readonly { quote: string; author: string; store: string; city: string }[];
  };
  faq: {
    eyebrow: string;
    title: string;
    titleAccent: string;
    items: readonly { q: string; a: string }[];
  };
  cta: {
    eyebrow: string;
    title: string;
    titleAccent: string;
    subtitle: string;
    button: string;
    buttonSignedIn: string;
    stickyMobile: string;
  };
  footer: {
    tagline: string;
    platformHeading: string;
    resourcesHeading: string;
    legalHeading: string;
    connectHeading: string;
    featuresLink: string;
    templatesLink: string;
    howItWorksLink: string;
    pricingLink: string;
    faqLink: string;
    privacyLink: string;
    termsLink: string;
    contactLink: string;
    merchantLogin: string;
    adminLogin: string;
    rights: string;
    closingLine: string;
  };
};

export const LANDING_COPY: Record<EditorLocale, LandingCopy> = {
  en: {
    nav: {
      features: "Features",
      howItWorks: "How it works",
      templates: "Templates",
      payments: "Payments",
      pricing: "Pricing",
      faq: "FAQ",
      login: "Login",
      dashboard: "Dashboard",
      startSelling: "Start for free",
      openStore: "Open store",
    },
    hero: {
      badge: "Built for Indian small businesses",
      titleLine1: "Launch your online store in minutes.",
      titleAccent: "Run everything from one place.",
      subtitle:
        "Register your store name on STORVA, add products from your phone, accept direct UPI, bank transfer, COD or payment gateways, and grow faster with AI.",
      storePlaceholder: "Enter your store name (e.g. bodrincafe)",
      storeAria: "Enter your store name",
      claimAria: "Claim store name and continue",
      primaryCta: "Start for free",
      primaryCtaSignedIn: "Open dashboard",
      secondaryCta: "Explore features",
      trustLine: "No credit card required · 0% STORVA fee",
    },
    trust: {
      caption: "Storefront specs & sample benchmark indicators (illustrative setup timing):",
      items: [
        { value: "36+", label: "Mobile-ready storefront templates" },
        { value: "0%", label: "STORVA transaction commission" },
        { value: "₹0", label: "Free plan forever (up to 25 products)" },
        { value: "~3 min", label: "Sample avg. first-store launch", isSample: true },
      ],
    },
    features: {
      eyebrow: "All-in-one commerce",
      title: "Everything you need to",
      titleAccent: "sell online.",
      subtitle:
        "Designed specifically for mobile-first merchants who want fast checkout, clean GST billing, and zero coding.",
      cards: [
        {
          title: "Branded storefront",
          text: "Customize colors, fonts, sections and product cards on your phone with instant live preview.",
        },
        {
          title: "Products & inventory",
          text: "Add photos, discounts, HSN/GST slabs, variants, and automatic stock reservation on checkout.",
        },
        {
          title: "Orders & payments",
          text: "Accept Direct UPI, NEFT/IMPS bank transfers, Cash on Delivery, Razorpay, Cashfree, PhonePe & PayPal.",
        },
        {
          title: "GST invoices",
          text: "Automatic CGST, SGST and IGST breakdown, sequential tax invoices, and one-click CSV exports.",
        },
        {
          title: "STORVA AI assistant",
          text: "Generate product titles, descriptions and SEO copy in English, Malayalam and Hindi from a photo.",
        },
        {
          title: "WhatsApp ordering",
          text: "Send instant order alerts and shareable tracking links straight to your customer's phone.",
        },
        {
          title: "Analytics & funnel",
          text: "Track live revenue, top-selling products, visitor funnel and 7d / 30d / 12m trends.",
        },
        {
          title: "Custom store link",
          text: "Go live immediately on yourstore.storva.online with HTTPS and fast edge caching.",
        },
      ],
    },
    howItWorks: {
      eyebrow: "Simple setup",
      title: "How STORVA works in",
      titleAccent: "three steps.",
      steps: [
        {
          num: "01",
          title: "Claim your store name",
          text: "Pick your store address, sign in with Google in one tap, and unlock your live merchant dashboard.",
        },
        {
          num: "02",
          title: "Add products and design your store",
          text: "Pick a free or premium template, upload product photos, and configure UPI, bank transfer, or COD.",
        },
        {
          num: "03",
          title: "Start selling",
          text: "Share your store link on WhatsApp and Instagram, track orders in real time, and print GST invoices.",
        },
      ],
    },
    templates: {
      eyebrow: "Template showcase",
      title: "Storefront designs for",
      titleAccent: "every category.",
      subtitle:
        "Pick any template and customize every text, image, product, font, and color on your mobile.",
      freeBadge: "Free",
      premiumBadge: "Premium",
      useTemplateCta: "Preview & start",
    },
    payments: {
      eyebrow: "Zero commission",
      title: "Funds settle straight to your bank with",
      titleAccent: "0% STORVA fee.",
      subtitle:
        "STORVA never holds your sales money or cuts a commission. Connect your own gateway account or zero-fee manual methods and receive payouts directly.",
      highlights: [
        "Direct UPI QR & UTR verification with duplicate UTR blocking",
        "Structured NEFT / IMPS / RTGS Bank Transfer with one-tap Copy A/C & IFSC",
        "Cash on Delivery with pincode & order value rules",
        "Connect Razorpay, Cashfree, PhonePe, Paytm or PayPal directly",
      ],
      cta: "Connect your payments free",
    },
    pricingTeaser: {
      eyebrow: "Transparent pricing",
      title: "Start free, upgrade only",
      titleAccent: "as you grow.",
      subtitle:
        "Every plan includes 0% STORVA transaction fee, GST invoicing, and mobile store management.",
      viewAllCta: "Compare all plans & features",
      perMonth: "/mo",
      forever: "/forever",
      recommended: "Popular",
      upToProducts: "products",
    },
    testimonials: {
      eyebrow: "Merchant stories",
      title: "Built for real",
      titleAccent: "small businesses.",
      notice: "Sample illustrative previews — real verified merchant stories will appear here as stores onboard.",
      badge: "Sample preview",
      items: [
        {
          quote:
            "Customers scan my Direct UPI QR or transfer to my bank account and upload the UTR. No gateway fee eating into thin bakery margins.",
          author: "Ananya Menon",
          store: "Hearth & Crumb",
          city: "Kochi, Kerala",
        },
        {
          quote:
            "I photographed 20 handmade diyas on my phone and STORVA AI drafted the Malayalam and English titles in seconds.",
          author: "Rahul Nair",
          store: "Kala Craft House",
          city: "Thrissur, Kerala",
        },
        {
          quote:
            "GST invoices, pincode COD filters, and one-tap WhatsApp updates saved two hours of manual order sorting every evening.",
          author: "Priya Kulkarni",
          store: "Desi Loom Co.",
          city: "Pune, Maharashtra",
        },
      ],
    },
    faq: {
      eyebrow: "Questions",
      title: "Frequently asked",
      titleAccent: "questions.",
      items: [
        {
          q: "Do I need technical skills to launch a store?",
          a: "No. Pick a template, add products from your phone, set your brand colors and fonts, and publish your store link with zero code.",
        },
        {
          q: "Does STORVA charge any commission on my sales?",
          a: "No. Customer payments settle directly to your bank account or gateway account with 0% STORVA transaction fee.",
        },
        {
          q: "What payment methods can my customers use?",
          a: "Direct UPI (QR + UTR verification), NEFT/IMPS Bank Transfer, Cash on Delivery (with pincode & order limits), Custom manual methods, and your own Razorpay, Cashfree, PhonePe, Paytm, or PayPal accounts.",
        },
        {
          q: "Does STORVA generate GST invoices and reports?",
          a: "Yes. Enter your GSTIN and product HSN/GST slabs to auto-calculate CGST/SGST/IGST, print GST invoices, and export CSV reports.",
        },
        {
          q: "Can I use STORVA in Malayalam?",
          a: "Yes. Switch between English and Malayalam in your editor and payment settings, and generate product copy in English, Malayalam, and Hindi with AI.",
        },
        {
          q: "Can I start on the Free plan?",
          a: "Yes. Start free forever with up to 25 products, 50 monthly orders, Free templates, Direct UPI, Bank Transfer, and COD.",
        },
      ],
    },
    cta: {
      eyebrow: "Ready in minutes",
      title: "Open your online store",
      titleAccent: "today.",
      subtitle: "No credit card required · 0% STORVA fee · Built for mobile",
      button: "Start for free",
      buttonSignedIn: "Open my dashboard",
      stickyMobile: "Start for free · ₹0",
    },
    footer: {
      tagline:
        "Mobile-first multi-tenant store builder for small businesses: storefronts, zero-fee payouts, GST billing, and AI tools.",
      platformHeading: "Product",
      resourcesHeading: "Company",
      legalHeading: "Legal & Support",
      connectHeading: "Social",
      featuresLink: "Features",
      templatesLink: "Templates",
      howItWorksLink: "How it works",
      pricingLink: "Pricing",
      faqLink: "FAQ",
      privacyLink: "Privacy Policy",
      termsLink: "Terms & Conditions",
      contactLink: "Contact Support",
      merchantLogin: "Merchant Login",
      adminLogin: "Admin Login",
      rights: "STORVA. All rights reserved.",
      closingLine: "Funds settle straight to your bank · 0% STORVA fee.",
    },
  },
  ml: {
    nav: {
      features: "സവിശേഷതകൾ",
      howItWorks: "പ്രവർത്തനം",
      templates: "ടെംപ്ലേറ്റുകൾ",
      payments: "പേയ്‌മെന്റ്",
      pricing: "വിലനിർണ്ണയം",
      faq: "സംശയങ്ങൾ",
      login: "ലോഗിൻ",
      dashboard: "ഡാഷ്‌ബോർഡ്",
      startSelling: "സൗജന്യമായി തുടങ്ങൂ",
      openStore: "സ്റ്റോർ തുറക്കൂ",
    },
    hero: {
      badge: "ചെറുകിട ബിസിനസുകൾക്കായി നിർമ്മിച്ചത്",
      titleLine1: "മിനിറ്റുകൾക്കുള്ളിൽ ഓൺലൈൻ സ്റ്റോർ തുടങ്ങൂ.",
      titleAccent: "എല്ലാം ഒരൊറ്റ സ്ഥലത്ത് നിയന്ത്രിക്കൂ.",
      subtitle:
        "STORVA-യിൽ നിങ്ങളുടെ സ്റ്റോർ പേര് രജിസ്റ്റർ ചെയ്യൂ, ഫോണിൽ നിന്ന് ഉൽപ്പന്നങ്ങൾ ചേർക്കൂ, Direct UPI, ബാങ്ക് ട്രാൻസ്ഫർ, COD, ഗേറ്റ്‌വേ പേയ്‌മെന്റുകൾ സ്വീകരിക്കൂ.",
      storePlaceholder: "സ്റ്റോറിന്റെ പേര് നൽകുക (ഉദാ: bodrincafe)",
      storeAria: "നിങ്ങളുടെ സ്റ്റോറിന്റെ പേര് നൽകുക",
      claimAria: "സ്റ്റോർ പേര് തിരഞ്ഞെടുത്ത് തുടരുക",
      primaryCta: "സൗജന്യമായി തുടങ്ങൂ",
      primaryCtaSignedIn: "ഡാഷ്‌ബോർഡ് തുറക്കൂ",
      secondaryCta: "സവിശേഷതകൾ കാണുക",
      trustLine: "ക്രെഡിറ്റ് കാർഡ് ആവശ്യമില്ല · 0% STORVA ഫീസ്",
    },
    trust: {
      caption: "സ്റ്റോർ സവിശേഷതകളും സാമ്പിൾ സൂചകങ്ങളും:",
      items: [
        { value: "36+", label: "മൊബൈൽ സ്റ്റോർ ടെംപ്ലേറ്റുകൾ" },
        { value: "0%", label: "STORVA കമ്മീഷൻ ഇല്ല" },
        { value: "₹0", label: "എന്നും സൗജന്യ പ്ലാൻ (25 ഉൽപ്പന്നങ്ങൾ)" },
        { value: "~3 മിനിറ്റ്", label: "സാമ്പിൾ സ്റ്റോർ തുടങ്ങാൻ വേണ്ട സമയം", isSample: true },
      ],
    },
    features: {
      eyebrow: "സമ്പൂർണ്ണ കൊമേഴ്‌സ്",
      title: "ഓൺലൈൻ വിൽപ്പനയ്ക്ക്",
      titleAccent: "ആവശ്യമായതെല്ലാം.",
      subtitle:
        "കോഡിംഗ് അറിയാതെ തന്നെ ഫോണിൽ നിന്ന് എളുപ്പത്തിൽ സ്റ്റോർ നടത്താൻ ചെറുകിട വ്യാപാരികൾക്കായി ഒരുക്കിയത്.",
      cards: [
        {
          title: "ബ്രാൻഡഡ് സ്റ്റോർഫ്രണ്ട്",
          text: "ഫോണിൽ നിന്ന് നിറങ്ങളും ഫോണ്ടുകളും സെക്ഷനുകളും ലൈവ് പ്രിവ്യൂവോടെ മാറ്റുക.",
        },
        {
          title: "ഉൽപ്പന്നങ്ങളും സ്റ്റോക്കും",
          text: "ചിത്രങ്ങൾ, ഓഫർ വില, HSN/GST നിരക്കുകൾ, സ്റ്റോക്ക് നിയന്ത്രണം എന്നിവ എളുപ്പത്തിൽ.",
        },
        {
          title: "ഓർഡറുകളും പേയ്‌മെന്റും",
          text: "Direct UPI, ബാങ്ക് ട്രാൻസ്ഫർ, COD, Razorpay, Cashfree, PhonePe, PayPal പിന്തുണ.",
        },
        {
          title: "GST ഇൻവോയ്‌സുകൾ",
          text: "താനേയുള്ള CGST, SGST, IGST കണക്കുകൂട്ടലും പ്രിന്റ് ചെയ്യാവുന്ന GST ബില്ലുകളും.",
        },
        {
          title: "STORVA AI സഹായി",
          text: "ഉൽപ്പന്ന ഫോട്ടോയിൽ നിന്ന് മലയാളത്തിലും ഇംഗ്ലീഷിലും ഹിന്ദിയിലും വിവരണവും SEO-യും.",
        },
        {
          title: "WhatsApp ഓർഡറുകൾ",
          text: "ഓർഡർ അറിയിപ്പുകളും ട്രാക്കിംഗ് ലിങ്കുകളും ഉപഭോക്താക്കളുടെ ഫോണിലേക്ക് ഉടൻ.",
        },
        {
          title: "അനലിറ്റിക്സ്",
          text: "ദിവസേനയും മാസേനയുമുള്ള വരുമാനം, പ്രധാന ഉൽപ്പന്നങ്ങൾ, വിസിറ്റർ വിവരങ്ങൾ കാണൂ.",
        },
        {
          title: "കസ്റ്റം സ്റ്റോർ ലിങ്ക്",
          text: "HTTPS സുരക്ഷയോടെ yourstore.storva.online ലിങ്കിൽ ഉടൻ ലൈവാകൂ.",
        },
      ],
    },
    howItWorks: {
      eyebrow: "എളുപ്പമുള്ള തുടക്കം",
      title: "STORVA പ്രവർത്തനം",
      titleAccent: "മൂന്ന് പടികളിൽ.",
      steps: [
        {
          num: "01",
          title: "സ്റ്റോർ പേര് സ്വന്തമാക്കൂ",
          text: "സ്റ്റോറിന്റെ പേര് നൽകി Google വഴി ലോഗിൻ ചെയ്യൂ; ഉടൻ ഡാഷ്‌ബോർഡ് ലഭിക്കും.",
        },
        {
          num: "02",
          title: "ഉൽപ്പന്നങ്ങൾ ചേർത്ത് ഡിസൈൻ ചെയ്യൂ",
          text: "അനുയോജ്യമായ ടെംപ്ലേറ്റ് തിരഞ്ഞെടുത്ത് ഫോട്ടോകളും UPI / ബാങ്ക് / COD വിവരങ്ങളും ചേർക്കൂ.",
        },
        {
          num: "03",
          title: "വിൽപ്പന തുടങ്ങൂ",
          text: "WhatsApp-ലും Instagram-ലും സ്റ്റോർ ലിങ്ക് പങ്കിട്ട് ഓർഡറുകൾ സ്വീകരിക്കൂ.",
        },
      ],
    },
    templates: {
      eyebrow: "ടെംപ്ലേറ്റ് ശേഖരം",
      title: "എല്ലാ ബിസിനസുകൾക്കും",
      titleAccent: "മികച്ച ഡിസൈനുകൾ.",
      subtitle:
        "ഏത് ടെംപ്ലേറ്റും തിരഞ്ഞെടുത്ത് എഴുത്തുകളും ചിത്രങ്ങളും നിറങ്ങളും ഫോണിൽ മാറ്റാം.",
      freeBadge: "സൗജന്യം",
      premiumBadge: "പ്രീമിയം",
      useTemplateCta: "തുടങ്ങൂ",
    },
    payments: {
      eyebrow: "പൂജ്യം കമ്മീഷൻ",
      title: "പണം നേരിട്ട് നിങ്ങളുടെ ബാങ്കിലേക്ക് —",
      titleAccent: "0% STORVA ഫീസ്.",
      subtitle:
        "STORVA നിങ്ങളുടെ വിൽപ്പന തുക പിടിച്ചുവയ്ക്കുകയോ കമ്മീഷൻ ഈടാക്കുകയോ ചെയ്യുന്നില്ല. സ്വന്തം ഗേറ്റ്‌വേയോ മാനുവൽ രീതികളോ ഉപയോഗിക്കാം.",
      highlights: [
        "ഡയറക്ട് UPI QR-ഉം ഡ്യൂപ്ലിക്കേറ്റ് UTR തടയുന്ന സംവിധാനവും",
        "അക്കൗണ്ട് നമ്പറും IFSC-യും കോപ്പി ചെയ്യാവുന്ന NEFT / IMPS ബാങ്ക് ട്രാൻസ്ഫർ",
        "പിൻകോഡ്, ഓർഡർ പരിധി എന്നിവയുള്ള ക്യാഷ് ഓൺ ഡെലിവറി",
        "Razorpay, Cashfree, PhonePe, Paytm, PayPal നേരിട്ട് ബന്ധിപ്പിക്കാം",
      ],
      cta: "സൗജന്യമായി പേയ്‌മെന്റ് തുടങ്ങൂ",
    },
    pricingTeaser: {
      eyebrow: "വ്യക്തമായ നിരക്കുകൾ",
      title: "സൗജന്യമായി തുടങ്ങൂ,",
      titleAccent: "വളരുമ്പോൾ മാത്രം അപ്‌ഗ്രേഡ് ചെയ്യൂ.",
      subtitle:
        "എല്ലാ പ്ലാനിലും 0% STORVA ഫീസും GST ബില്ലിംഗും മൊബൈൽ നിയന്ത്രണവും ഉൾപ്പെടുന്നു.",
      viewAllCta: "എല്ലാ പ്ലാനുകളും താരതമ്യം ചെയ്യുക",
      perMonth: "/മാസം",
      forever: "/എന്നും സൗജന്യം",
      recommended: "ജനപ്രിയം",
      upToProducts: "ഉൽപ്പന്നങ്ങൾ",
    },
    testimonials: {
      eyebrow: "വ്യാപാരികളുടെ അനുഭവം",
      title: "ചെറുകിട ബിസിനസുകൾക്ക്",
      titleAccent: "വിശ്വാസയോഗ്യം.",
      notice: "സാമ്പിൾ പ്രിവ്യൂ ഉദാഹരണങ്ങൾ — യഥാർത്ഥ ഉപഭോക്തൃ അഭിപ്രായങ്ങൾ ഇവിടെ ചേർക്കുന്നതാണ്.",
      badge: "സാമ്പിൾ പ്രിവ്യൂ",
      items: [
        {
          quote:
            "ഉപഭോക്താക്കൾ Direct UPI QR സ്കാൻ ചെയ്ത് പണമടച്ച് UTR നൽകുന്നു. ഗേറ്റ്‌വേ ഫീസ് നഷ്ടപ്പെടാതെ മുഴുവൻ തുകയും ബാങ്കിൽ എത്തുന്നു.",
          author: "അനന്യ മേനോൻ",
          store: "Hearth & Crumb",
          city: "കൊച്ചി, കേരളം",
        },
        {
          quote:
            "ഉൽപ്പന്നങ്ങളുടെ ഫോട്ടോ എടുത്തപ്പോൾ തന്നെ STORVA AI മലയാളത്തിലും ഇംഗ്ലീഷിലും വിവരങ്ങൾ തയ്യാറാക്കി നൽകി.",
          author: "രാഹുൽ നായർ",
          store: "Kala Craft House",
          city: "തൃശ്ശൂർ, കേരളം",
        },
        {
          quote:
            "GST ഇൻവോയ്സുകളും COD പിൻകോഡ് നിയന്ത്രണവും WhatsApp അപ്‌ഡേറ്റുകളും ദിവസേന രണ്ട് മണിക്കൂർ സമയം ലാഭിച്ചു.",
          author: "പ്രിയ കുൽക്കർണി",
          store: "Desi Loom Co.",
          city: "പൂനെ, മഹാരാഷ്ട്ര",
        },
      ],
    },
    faq: {
      eyebrow: "ചോദ്യോത്തരങ്ങൾ",
      title: "സാധാരണ",
      titleAccent: "ചോദ്യങ്ങൾ.",
      items: [
        {
          q: "സ്റ്റോർ തുടങ്ങാൻ കോഡിംഗ് അറിയണോ?",
          a: "വേണ്ട. ടെംപ്ലേറ്റ് തിരഞ്ഞെടുത്ത് ഫോണിൽ നിന്ന് ഉൽപ്പന്നങ്ങൾ ചേർത്ത് മിനിറ്റുകൾക്കുള്ളിൽ ലൈവാക്കാം.",
        },
        {
          q: "വിൽപ്പനയിൽ STORVA കമ്മീഷൻ എടുക്കുമോ?",
          a: "ഇല്ല. പണം നേരിട്ട് നിങ്ങളുടെ ബാങ്കിലേക്കോ സ്വന്തം പേയ്‌മെന്റ് ഗേറ്റ്‌വേയിലേക്കോ എത്തും — 0% STORVA ഫീസ്.",
        },
        {
          q: "ഏതൊക്കെ പേയ്‌മെന്റ് രീതികൾ ലഭ്യമാണ്?",
          a: "Direct UPI, ബാങ്ക് ട്രാൻസ്ഫർ (NEFT/IMPS), ക്യാഷ് ഓൺ ഡെലിവറി, കസ്റ്റം രീതികൾ, കൂടാതെ Razorpay, Cashfree, PhonePe, Paytm, PayPal എന്നിവയും.",
        },
        {
          q: "GST ബില്ലിംഗും റിപ്പോർട്ടുകളും ലഭിക്കുമോ?",
          a: "ഉണ്ട്. GSTIN-ഉം HSN/GST നിരക്കുകളും നൽകിയാൽ CGST/SGST/IGST ബില്ലുകളും CSV റിപ്പോർട്ടും തയ്യാറാകും.",
        },
        {
          q: "മലയാളത്തിൽ ഉപയോഗിക്കാനാകുമോ?",
          a: "തീർച്ചയായും. പേയ്‌മെന്റ് സെറ്റിംഗ്‌സും സ്റ്റോർ എഡിറ്ററും ലാൻഡിംഗ് പേജും മലയാളത്തിലും ഇംഗ്ലീഷിലും ഉപയോഗിക്കാം.",
        },
        {
          q: "സൗജന്യ പ്ലാനിൽ തുടങ്ങാനാകുമോ?",
          a: "അതെ. 25 ഉൽപ്പന്നങ്ങൾ വരെ എന്നും സൗജന്യ പ്ലാനിൽ Direct UPI, ബാങ്ക് ട്രാൻസ്ഫർ, COD എന്നിവയോടെ തുടങ്ങാം.",
        },
      ],
    },
    cta: {
      eyebrow: "മിനിറ്റുകളിൽ തയ്യാർ",
      title: "ഇന്ന് തന്നെ നിങ്ങളുടെ",
      titleAccent: "ഓൺലൈൻ സ്റ്റോർ തുറക്കൂ.",
      subtitle: "ക്രെഡിറ്റ് കാർഡ് വേണ്ട · 0% STORVA ഫീസ് · മൊബൈൽ ഫസ്റ്റ്",
      button: "സൗജന്യമായി തുടങ്ങൂ",
      buttonSignedIn: "ഡാഷ്‌ബോർഡ് തുറക്കൂ",
      stickyMobile: "സൗജന്യമായി തുടങ്ങൂ · ₹0",
    },
    footer: {
      tagline:
        "ചെറുകിട ബിസിനസുകൾക്കായുള്ള മൊബൈൽ-ഫസ്റ്റ് സ്റ്റോർ ബിൽഡർ: സീറോ ഫീ പേയ്‌മെന്റ്, GST ബില്ലിംഗ്, AI സഹായം.",
      platformHeading: "പ്രൊഡക്ട്",
      resourcesHeading: "വിവരങ്ങൾ",
      legalHeading: "നിയമവും പിന്തുണയും",
      connectHeading: "സോഷ്യൽ",
      featuresLink: "സവിശേഷതകൾ",
      templatesLink: "ടെംപ്ലേറ്റുകൾ",
      howItWorksLink: "പ്രവർത്തനം",
      pricingLink: "വിലനിർണ്ണയം",
      faqLink: "ചോദ്യോത്തരങ്ങൾ",
      privacyLink: "സ്വകാര്യതാ നയം",
      termsLink: "നിബന്ധനകൾ",
      contactLink: "ബന്ധപ്പെടുക",
      merchantLogin: "മെർച്ചന്റ് ലോഗിൻ",
      adminLogin: "അഡ്മിൻ ലോഗിൻ",
      rights: "STORVA. എല്ലാ അവകാശങ്ങളും നിക്ഷിപ്തം.",
      closingLine: "പണം നേരിട്ട് നിങ്ങളുടെ ബാങ്കിലേക്ക് · 0% STORVA ഫീസ്.",
    },
  },
};
