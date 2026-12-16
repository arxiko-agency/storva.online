import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  Check,
  Copy,
  History,
  ImagePlus,
  Loader2,
  Sparkles,
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import storvaAiRobot from "@/assets/storva-ai-robot.webp";
import { useAccount } from "@/components/account";
import { Field, panel, StatusBadge } from "@/components/dash";
import { generateAi, getAiCreditsSummary, getAiHistory } from "@/lib/ai.functions";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { pageHead } from "@/lib/head";
import { cn } from "@/lib/utils";

const AI_TOOLS = [
  { id: "title", label: "Product title", detail: "Clear, memorable names", credits: 1, minPlan: "Growth" },
  { id: "description", label: "Description & improve", detail: "Conversion-ready product copy", credits: 2, minPlan: "Growth" },
  { id: "seo", label: "SEO optimization", detail: "Search titles & keywords", credits: 2, minPlan: "Growth" },
  { id: "category", label: "Category suggestions", detail: "Find the right shelf", credits: 1, minPlan: "Growth" },
  { id: "pricing", label: "Price suggestion", detail: "A fair price range", credits: 1, minPlan: "Growth" },
  { id: "image_extract", label: "From a photo", detail: "Extract product details from image", credits: 3, minPlan: "Growth" },
  { id: "marketing", label: "Marketing copy", detail: "Campaigns & promotions", credits: 1, minPlan: "Pro" },
  { id: "social", label: "Social captions", detail: "Posts with personality", credits: 1, minPlan: "Pro" },
  { id: "recommendations", label: "Recommendations", detail: "Catalog bundle suggestions", credits: 2, minPlan: "Pro" },
] as const;

type ToolId = (typeof AI_TOOLS)[number]["id"];
type Language = "English" | "Malayalam" | "Hindi";
type ToneOpt = "Natural" | "Professional" | "Playful" | "Luxury";

type HistoryEntry = {
  id: string;
  toolLabel: string;
  language: Language;
  time: string;
  output: string;
};

export const Route = createFileRoute("/_dashboard/ai-studio")({
  head: () =>
    pageHead("STORVA AI", "Generate product titles, descriptions, SEO, pricing and social captions."),
  component: AiStudioPage,
});

function AiStudioPage() {
  const { user } = useAccount();
  const hasSupabaseEnv = Boolean(
    import.meta.env["VITE_SUPABASE_URL"] && import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"],
  );
  const queryClient = useQueryClient();
  const fetchEntitlements = useServerFn(getAiCreditsSummary);
  const fetchHistory = useServerFn(getAiHistory);
  const runAi = useServerFn(generateAi);
  // Access comes from the merchant's subscription row; refetching picks up a new paid plan automatically.
  const ent = useQuery({
    queryKey: ["ai-entitlements"],
    queryFn: () => fetchEntitlements(),
    enabled: Boolean(user && hasSupabaseEnv),
    refetchOnWindowFocus: true,
    refetchInterval: 30_000,
    retry: false,
  });
  const historyQuery = useQuery({
    queryKey: ["ai-history"],
    queryFn: () => fetchHistory(),
    enabled: Boolean(user && hasSupabaseEnv),
    retry: false,
  });
  const unlocked = Boolean(ent.data?.aiStudioAllowed);
  const unlimited = Boolean(ent.data?.isUnlimitedAi);
  const credits = unlimited ? Infinity : (ent.data?.aiCreditsRemaining ?? 0);
  const monthlyCredits = ent.data?.aiCreditsMonthly ?? 0;
  const [toolId, setToolId] = useState<ToolId>("description");
  const [details, setDetails] = useState("");
  const [language, setLanguage] = useState<Language>("English");
  const [tone, setTone] = useState<ToneOpt>("Natural");
  const [photo, setPhoto] = useState<string>("");
  const [output, setOutput] = useState("");
  const [busy, setBusy] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [localHistory, setLocalHistory] = useState<HistoryEntry[]>([]);

  const history: HistoryEntry[] = [
    ...localHistory,
    ...(historyQuery.data ?? [])
      .filter((row) => row.status === "success")
      .map((row) => {
        const outObj = (row.output && typeof row.output === "object" ? row.output : null) as Record<string, unknown> | null;
        const inObj = (row.input && typeof row.input === "object" ? row.input : null) as Record<string, unknown> | null;
        const tool = AI_TOOLS.find((t) => t.id === row.kind);
        return {
          id: row.id,
          toolLabel: tool?.label ?? row.kind,
          language: (typeof inObj?.["language"] === "string" ? inObj["language"] : "English") as Language,
          time: new Date(row.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
          output: typeof outObj?.["text"] === "string" ? outObj["text"] : "",
        };
      })
      .filter((h) => Boolean(h.output)),
  ];

  const activeTool = AI_TOOLS.find((t) => t.id === toolId) ?? AI_TOOLS[0];

  const generate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlocked) return;
    if (!details.trim()) {
      toast.error("Enter product details first");
      return;
    }
    if (credits < activeTool.credits) {
      toast.error("Monthly AI credits exhausted");
      return;
    }
    setBusy(true);
    try {
      const res = await runAi({
        data: { kind: toolId, details: details.trim(), language, tone, ...(photo ? { image: photo } : {}) },
      });
      if (res.error || !res.text) {
        toast.error(res.error ?? "AI could not generate a result.");
        return;
      }
      const nextText = res.text;
      setOutput(nextText);
      setLocalHistory((prev) => [
        { id: res.requestId ?? `h-${Date.now()}`, toolLabel: activeTool.label, language, time: "Just now", output: nextText },
        ...prev,
      ]);
      toast.success(`Generated · ${res.creditsUsed ?? activeTool.credits} credit(s) used`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "AI request failed.");
    } finally {
      setBusy(false);
      await queryClient.invalidateQueries({ queryKey: ["ai-entitlements"] });
      await queryClient.invalidateQueries({ queryKey: ["ai-history"] });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex min-w-0 items-center gap-3.5">
          <img
            src={storvaAiRobot}
            width={56}
            height={56}
            loading="lazy"
            decoding="async"
            alt="STORVA AI Assistant"
            className="size-14 shrink-0 rounded-full object-contain drop-shadow-[0_2px_6px_rgba(5,31,32,0.3)]"
          />
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight">STORVA AI</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Generate product listings, SEO tags, pricing guidance and marketing copy.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="rounded-lg border bg-forest-soft px-3 py-1.5 text-xs font-medium text-forest">
            {ent.isLoading
              ? "Checking plan…"
              : !unlocked
                ? "STORVA AI Locked"
                : unlimited
                  ? `${ent.data?.planName ?? "Premium"} · Unlimited AI`
                  : `${credits} / ${monthlyCredits} AI credits left`}
          </span>
          <Button asChild variant="outline" size="sm">
            <Link to="/billing">
              Upgrade plan <ArrowUpRight className="size-3.5" />
            </Link>
          </Button>
        </div>
      </div>

      {!ent.isLoading && !unlocked ? (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-forest/20 bg-forest-soft p-5">
          <div className="flex items-center gap-3">
            <img
              src={storvaAiRobot}
              width={48}
              height={48}
              loading="lazy"
              decoding="async"
              alt="STORVA AI locked"
              className="size-12 shrink-0 rounded-full object-contain grayscale-[40%]"
            />
            <div>
              <p className="font-semibold text-forest">
                Unlock AI Studio with Growth (₹249/mo) or Pro (₹899/mo)
              </p>
              <p className="text-xs text-muted-foreground">
                Upgrade or redeem a valid gift code in Billing to unlock all 9 tools.
              </p>
            </div>
          </div>
          <Button asChild className="bg-forest text-primary-foreground">
            <Link to="/billing">Upgrade or Redeem Coupon</Link>
          </Button>
        </section>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {AI_TOOLS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setToolId(t.id)}
            className={cn(
              "rounded-xl border bg-surface p-4 text-left transition",
              toolId === t.id
                ? "border-forest bg-forest-soft/60 ring-1 ring-forest/30"
                : "hover:bg-secondary/60",
            )}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-sm font-medium">{t.label}</span>
              <Sparkles className="size-3.5 shrink-0 text-forest" />
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{t.detail}</p>
            <p className="mt-2 text-[10px] font-semibold uppercase text-forest">
              {t.credits} credit{t.credits === 1 ? "" : "s"} · {t.minPlan}+
            </p>
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={generate} className={`${panel} space-y-4 p-5`}>
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{activeTool.label}</h2>
            <StatusBadge tone="good">{activeTool.credits} credit(s) per run</StatusBadge>
          </div>
          <Field id="ai-details" label="Product details">
            <Textarea
              id="ai-details"
              rows={5}
              maxLength={8000}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Product name, materials, features, audience…"
            />
          </Field>
          {toolId === "image_extract" ? (
            <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed bg-secondary/40 p-4 text-xs text-muted-foreground">
              <ImagePlus className="size-5 text-forest" />
              <span>Upload product photo (JPEG, PNG, WebP)</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const reader = new FileReader();
                  reader.onload = () => setPhoto(String(reader.result));
                  reader.readAsDataURL(f);
                }}
              />
              {photo ? <img src={photo} alt="Uploaded" className="h-24 rounded object-contain" /> : null}
            </label>
          ) : null}
          <div className="grid grid-cols-2 gap-3">
            <Field id="ai-lang" label="Language">
              <Select value={language} onValueChange={(v) => setLanguage(v as Language)}>
                <SelectTrigger id="ai-lang">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="English">English</SelectItem>
                  <SelectItem value="Malayalam">Malayalam</SelectItem>
                  <SelectItem value="Hindi">Hindi</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field id="ai-tone" label="Tone">
              <Select value={tone} onValueChange={(v) => setTone(v as ToneOpt)}>
                <SelectTrigger id="ai-tone">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Natural">Natural</SelectItem>
                  <SelectItem value="Professional">Professional</SelectItem>
                  <SelectItem value="Playful">Playful</SelectItem>
                  <SelectItem value="Luxury">Luxury</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>
          <Button
            type="submit"
            disabled={!unlocked || busy}
            className="w-full bg-forest text-primary-foreground"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
            Generate content
          </Button>
        </form>

        <section className={`${panel} flex flex-col justify-between p-5`}>
          <div>
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Your content</h2>
              {output ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(output);
                      toast.success("Copied generated content");
                    } catch {
                      toast.error("Copy unavailable here");
                    }
                  }}
                >
                  <Copy className="size-3.5" /> Copy content
                </Button>
              ) : null}
            </div>
            <div className="mt-4 min-h-48 whitespace-pre-wrap rounded-xl border bg-secondary/30 p-4 text-sm">
              {output || "Select a tool and click Generate content. Credits deduct only on success."}
            </div>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            <Check className="mr-1 inline size-3.5 text-forest" /> Clean plain-text output ready to paste into your product listing.
          </p>
        </section>
      </div>

      <section className={`${panel} p-5`}>
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-semibold">
            <History className="size-4 text-forest" /> Request history ({history.length})
          </h2>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setShowHistory((v) => !v)}
          >
            {showHistory ? "Hide history" : "Show history"}
          </Button>
        </div>
        {showHistory ? (
          <ul className="mt-4 divide-y text-sm">
            {history.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <p className="font-medium">
                    {h.toolLabel} · {h.language}
                  </p>
                  <p className="text-xs text-muted-foreground">{h.time}</p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setOutput(h.output)}
                >
                  View result
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
