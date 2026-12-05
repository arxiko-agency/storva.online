import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Sparkles, Lock, ArrowUpRight, Copy, Loader2, History, ImagePlus, Infinity as InfinityIcon, Calendar } from "lucide-react";
import { Button } from "./ui/button";
import { Textarea } from "./ui/textarea";
import { generateAi, getAiCreditsSummary, getAiHistory } from "@/lib/ai.functions";
import { AI_TOOLS, plainAiText, type AiInput } from "@/lib/ai-tools";
import { canUseAiForPlan, getAiCreditCost } from "@/lib/plan-rules";
import { toast } from "sonner";

export function AiStudio() {
  const summaryFn = useServerFn(getAiCreditsSummary);
  const historyFn = useServerFn(getAiHistory);
  const generate = useServerFn(generateAi);
  const client = useQueryClient();
  const summary = useQuery({ queryKey: ["ai-credits"], queryFn: () => summaryFn() });
  const history = useQuery({ queryKey: ["ai-history"], queryFn: () => historyFn() });

  const [kind, setKind] = useState<AiInput["kind"]>("title");
  const [details, setDetails] = useState("");
  const [language, setLanguage] = useState<AiInput["language"]>("English");
  const [tone, setTone] = useState<AiInput["tone"]>("Natural");
  const [image, setImage] = useState<string>();
  const [result, setResult] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const ent = summary.data;
  const planId = ent?.planId ?? "free";
  const aiAllowed = Boolean(ent?.aiStudioAllowed);
  const isUnlimited = Boolean(ent?.isUnlimitedAi);
  const toolAllowed = canUseAiForPlan(planId, kind);
  const tool = AI_TOOLS.find((t) => t.id === kind);
  const creditCost = getAiCreditCost(kind, ent?.creditConfig);
  const remaining = ent?.aiCreditsRemaining ?? 0;
  const monthlyCap = ent?.aiCreditsMonthly ?? 0;
  const creditsExhausted = !isUnlimited && aiAllowed && remaining < creditCost;
  const resetDateLabel = ent?.aiResetAt
    ? new Date(ent.aiResetAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
    : "";

  async function run() {
    setBusy(true);
    setError("");
    setResult("");
    try {
      const response = await generate({
        data: { kind, details, language, tone, ...(image && kind === "image_extract" ? { image } : {}) },
      });
      if (response.error) {
        setError(response.error);
      } else {
        setResult(plainAiText(response.text ?? ""));
        if (!isUnlimited && typeof response.creditsUsed === "number") {
          toast.success(`Generated · ${response.creditsUsed} credit${response.creditsUsed === 1 ? "" : "s"} deducted.`);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Generation failed.");
    } finally {
      setBusy(false);
      void client.invalidateQueries({ queryKey: ["ai-credits"] });
      void client.invalidateQueries({ queryKey: ["billing"] });
      void client.invalidateQueries({ queryKey: ["ai-history"] });
    }
  }

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-12">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-[#8EB69B]">GEMINI / CREATIVE WORKSPACE</p>
          <h1 className="font-display text-4xl font-semibold text-white">AI Studio</h1>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          {ent && (
            <div className="rounded-xl border border-[#8EB69B]/30 bg-[#0B2B26]/85 px-4 py-2 text-right">
              {isUnlimited ? (
                <>
                  <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#DAF1DE]">
                    <InfinityIcon className="size-4" /> Unlimited AI Active
                  </p>
                  <p className="text-xs text-[#8EB69B]">{ent.planName} plan · All tools unlocked</p>
                </>
              ) : aiAllowed ? (
                <>
                  <p className="text-sm font-semibold text-white">
                    {remaining.toLocaleString("en-IN")} / {monthlyCap.toLocaleString("en-IN")} AI credits left
                  </p>
                  <p className="inline-flex items-center gap-1 text-xs text-[#8EB69B]">
                    <Calendar className="size-3" /> {ent.planName} · Resets {resetDateLabel}
                  </p>
                </>
              ) : (
                <>
                  <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#DAF1DE]">
                    <Lock className="size-3.5" /> AI Studio Locked
                  </p>
                  <p className="text-xs text-[#8EB69B]">Upgrade to Growth (₹249) or Premium (₹899)</p>
                </>
              )}
            </div>
          )}
          <Button variant="outline" asChild>
            <Link to="/billing">
              {isUnlimited ? "Manage plan" : "Upgrade plan"}
              <ArrowUpRight />
            </Link>
          </Button>
        </div>
      </div>

      {summary.error && <p role="alert" className="mt-6 text-red-300">{summary.error.message}</p>}

      {ent && !aiAllowed && (
        <section className="sv-card mt-6 flex flex-wrap items-center justify-between gap-4 border-[#8EB69B]/35 bg-gradient-to-br from-[#163832]/85 to-[#051F20]/95">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#235347] text-[#DAF1DE]">
              <Lock className="size-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-white">Unlock AI Studio with Growth (₹249/mo) or Premium (₹899/mo)</h2>
              <p className="mt-1 text-xs text-[#8EB69B]">
                Free plans include store creation &amp; basic checkout. Upgrade to Growth for 500 monthly AI credits (titles, descriptions, SEO, categories, photo extraction &amp; marketing copy), or Premium for Unlimited AI.
              </p>
            </div>
          </div>
          <Button asChild>
            <Link to="/billing">
              Upgrade now <ArrowUpRight />
            </Link>
          </Button>
        </section>
      )}

      {creditsExhausted && (
        <section role="alert" className="sv-card mt-6 flex flex-wrap items-center justify-between gap-4 border-amber-400/35 bg-amber-950/35">
          <div>
            <h2 className="text-sm font-semibold text-amber-100">Monthly AI credits exhausted</h2>
            <p className="mt-1 text-xs text-amber-200/85">
              You have {remaining} credits left (this tool needs {creditCost}). Credits reset on {resetDateLabel}, or upgrade to Premium (₹899/mo) for Unlimited AI.
            </p>
          </div>
          <Button asChild>
            <Link to="/billing">Upgrade to Premium · ₹899</Link>
          </Button>
        </section>
      )}

      <div className="mt-9 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        {AI_TOOLS.map((t) => {
          const permitted = canUseAiForPlan(planId, t.id);
          const cost = getAiCreditCost(t.id, ent?.creditConfig);
          return (
            <Button
              key={t.id}
              variant={kind === t.id ? "secondary" : "outline"}
              className={`h-auto min-h-24 items-start justify-start whitespace-normal px-4 py-4 text-left ${kind === t.id ? "border border-[#DAF1DE]/60" : ""}`}
              onClick={() => {
                setKind(t.id);
                setError("");
              }}
            >
              <div className="min-w-0 flex-1">
                <p className="flex items-center justify-between gap-2 font-medium">
                  <span>{t.label}</span>
                  {!permitted ? <Lock className="size-3.5 text-[#8EB69B]" /> : <Sparkles className="size-3.5 text-[#DAF1DE]" />}
                </p>
                <p className="mt-1.5 text-xs font-normal text-[#8EB69B]">{t.detail}</p>
                <p className="mt-2 text-[10px] font-semibold uppercase tracking-wide text-[#DAF1DE]/90">
                  {!permitted ? (t.id === "recommendations" ? "Premium Only" : "Growth+ Locked") : isUnlimited ? "Unlimited" : `${cost} credit${cost === 1 ? "" : "s"}`}
                </p>
              </div>
            </Button>
          );
        })}
      </div>

      <div className="mt-9 grid gap-8 lg:grid-cols-[1.05fr_1fr]">
        <section className="min-w-0">
          <div className="mb-5 flex items-center justify-between">
            <h2 className="font-display text-xl font-semibold text-white">{tool?.label}</h2>
            <span className="text-xs text-[#8EB69B]">
              {isUnlimited ? "UNLIMITED AI" : `${creditCost} CREDIT${creditCost === 1 ? "" : "S"} PER RUN`}
            </span>
          </div>
          <label className="grid gap-2 text-sm font-medium text-[#DAF1DE]">
            Product details
            <Textarea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              rows={7}
              maxLength={8000}
              placeholder="Product name, materials, features, audience…"
              className="resize-y bg-[#051F20]/70 font-normal text-white"
            />
          </label>
          {kind === "image_extract" && (
            <label className="mt-4 flex cursor-pointer flex-col items-center gap-3 rounded-md border border-dashed border-[#8EB69B]/35 bg-[#051F20]/60 p-5 text-sm text-[#DAF1DE]">
              <ImagePlus className="text-[#DAF1DE]" />
              Product photo · JPEG, PNG or WebP · up to 5 MB
              <input
                aria-label="Product photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 5 * 1024 * 1024) {
                    toast.error("Choose a photo under 5 MB.");
                    return;
                  }
                  const reader = new FileReader();
                  reader.onload = () => setImage(typeof reader.result === "string" ? reader.result : undefined);
                  reader.readAsDataURL(file);
                }}
              />
              {image && <img src={image} alt="Selected product" width={160} height={160} className="size-40 object-contain" />}
            </label>
          )}
          <div className="mt-5 grid grid-cols-2 gap-4">
            <label className="grid gap-2 text-sm text-[#DAF1DE]">
              Language
              <select
                aria-label="Language"
                className="h-10 rounded-md border border-[#8EB69B]/25 bg-[#051F20]/80 px-3 text-white"
                value={language}
                onChange={(e) => setLanguage(e.target.value as AiInput["language"])}
              >
                {["English", "Malayalam", "Hindi"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label className="grid gap-2 text-sm text-[#DAF1DE]">
              Tone
              <select
                aria-label="Tone"
                className="h-10 rounded-md border border-[#8EB69B]/25 bg-[#051F20]/80 px-3 text-white"
                value={tone}
                onChange={(e) => setTone(e.target.value as AiInput["tone"])}
              >
                {["Natural", "Professional", "Playful", "Luxury"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          </div>
          <Button
            className="mt-6 h-11 w-full"
            disabled={busy || !toolAllowed || creditsExhausted || details.trim().length < 3 || (kind === "image_extract" && !image)}
            onClick={run}
          >
            {busy ? <Loader2 className="animate-spin" /> : <Sparkles />}
            {busy ? "Creating…" : isUnlimited ? "Generate content (Unlimited)" : `Generate content (${creditCost} cr)`}
          </Button>
          {!toolAllowed && ent && (
            <p className="mt-3 text-sm text-[#8EB69B]">
              This tool is not included in your {ent.planName} plan.{" "}
              <Link className="font-semibold text-[#DAF1DE] underline" to="/billing">
                Upgrade plan
              </Link>
            </p>
          )}
          {error && <p role="alert" className="mt-4 break-words text-sm text-red-300">{error}</p>}
        </section>

        <section className="min-w-0">
          <div className="mb-5 flex items-center justify-between">
            <h2 className="font-display text-xl font-semibold text-white">Your content</h2>
            <Button
              size="icon"
              variant="ghost"
              title="Copy content"
              aria-label="Copy content"
              disabled={!result}
              onClick={() => navigator.clipboard.writeText(result).then(() => toast.success("Copied"))}
            >
              <Copy />
            </Button>
          </div>
          <div className="min-h-80 rounded-xl border border-[#8EB69B]/25 bg-[#051F20]/60 p-6 text-white">
            {result ? (
              <p className="whitespace-pre-wrap break-words text-sm leading-7" data-testid="ai-result">
                {result}
              </p>
            ) : (
              <div className="flex min-h-64 flex-col items-center justify-center text-center">
                <ImagePlus className="size-10 text-[#8EB69B]" aria-hidden="true" />
                <p className="mt-5 font-medium text-white">
                  {busy ? "Gemini is creating your content…" : "A fresh start for your next product"}
                </p>
                <p className="mt-2 text-xs text-[#8EB69B]">
                  {busy ? "Request in progress" : "Credits deduct only when a generation succeeds"}
                </p>
              </div>
            )}
          </div>
        </section>
      </div>

      <section className="mt-12 border-t border-[#8EB69B]/20 pt-6">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold text-white">Request history</h2>
          <Button variant="ghost" onClick={() => setShowHistory(!showHistory)}>
            <History />
            {showHistory ? "Hide history" : "Show history"}
          </Button>
        </div>
        {showHistory && (
          <div className="mt-4 divide-y divide-[#8EB69B]/15">
            {history.error && <p role="alert">{history.error.message}</p>}
            {!history.data?.length && <p className="py-6 text-sm text-[#8EB69B]">No requests yet.</p>}
            {history.data?.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div>
                  <p className="text-sm font-medium text-white">
                    {AI_TOOLS.find((t) => t.id === r.kind)?.label ?? r.kind}{" "}
                    <span className={r.status === "error" ? "text-red-300" : "text-[#8EB69B]"}>· {r.status}</span>
                  </p>
                  <p className="mt-1 text-xs text-[#8EB69B]">{new Date(r.created_at).toLocaleString()}</p>
                  {r.error && <p className="mt-1 text-xs text-red-300">{r.error}</p>}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!r.output}
                  onClick={() => {
                    const out = r.output as { text?: string } | null;
                    setResult(plainAiText(out?.text ?? ""));
                  }}
                >
                  View result
                </Button>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
