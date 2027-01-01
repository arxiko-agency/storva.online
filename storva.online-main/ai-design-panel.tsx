import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  Check,
  Eye,
  ImagePlus,
  Infinity as InfinityIcon,
  Loader2,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  Palette,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Type,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { AI_DESIGN_STARTER_PROMPTS } from "@/lib/ai-design-rules";
import {
  applyAiDesignSnapshot,
  createAiDesignSession,
  getAiDesignSession,
  listAiDesignSessions,
  restoreAiDesignSnapshot,
  runAiDesignAssistant,
} from "@/lib/ai-design.functions";
import { signOwnImage } from "@/lib/theme.functions";
import { uploadImage } from "@/lib/upload-image";
import type { Theme } from "@/lib/theme-rules";

type SpeechRec = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
};

type Props = {
  currentTheme: Theme;
  onApplyTheme: (next: Theme, label?: string) => void;
  onPreviewTheme?: (next: Theme, label?: string) => void;
  onSignedImage: (path: string, url: string) => void;
};

function ThemeMiniPreviewCard({ theme }: { theme: Theme }) {
  const c = theme.colors;
  const hero = theme.sections.find((s) => s.type === "hero" && s.enabled);
  const swatches = [
    { label: "Primary", color: c.primary },
    { label: "Bg", color: c.background },
    { label: "Card", color: c.surface },
    { label: "Accent", color: c.accent },
    { label: "Text", color: c.text },
  ];

  return (
    <div className="mt-2.5 overflow-hidden rounded-[20px] border border-[#DCE3DF] bg-white shadow-2xs">
      <div
        className="p-3"
        style={{
          backgroundColor: c.background,
          color: c.text,
          fontFamily: theme.fonts.body,
        }}
      >
        <div
          className="flex items-center justify-between rounded-xl px-2.5 py-1.5 text-[10px]"
          style={{ backgroundColor: c.surface, borderBottom: `1px solid ${c.secondary}` }}
        >
          <span className="font-bold" style={{ fontFamily: theme.fonts.heading }}>
            Storefront Header ({theme.header.style})
          </span>
          <span
            className="rounded-full px-2 py-0.5 text-[9px] font-semibold"
            style={{ backgroundColor: c.primary, color: "#FFFFFF" }}
          >
            Cart (0)
          </span>
        </div>

        <div
          className="mt-2 rounded-xl p-2.5"
          style={{ backgroundColor: c.secondary }}
        >
          <p className="text-xs font-bold leading-tight" style={{ fontFamily: theme.fonts.heading }}>
            {hero?.title || "Featured Collection"}
          </p>
          <p className="mt-0.5 text-[10px]" style={{ color: c.muted }}>
            {hero?.subtitle || "Previewing typography, spacing, and card layout"}
          </p>
          <div className="mt-2 grid grid-cols-3 gap-1.5">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="rounded-lg p-1.5"
                style={{
                  backgroundColor: c.surface,
                  border: `1px solid ${c.secondary}`,
                }}
              >
                <div className="h-6 rounded-md" style={{ backgroundColor: c.secondary }} />
                <p className="mt-1 truncate text-[9px] font-semibold">Item {n}</p>
                <span
                  className="mt-1 inline-block rounded px-1.5 py-0.5 text-[8px] font-semibold"
                  style={{
                    backgroundColor: theme.grid.buttonColor || c.primary,
                    color: "#FFFFFF",
                    borderRadius: theme.grid.buttonShape === "pill" ? "999px" : "4px",
                  }}
                >
                  ₹499
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E3E3E3] bg-[#F6F6F7] px-3 py-2 text-[10px] text-[#616161]">
        <div className="flex items-center gap-1.5">
          {swatches.map((s) => (
            <span key={s.label} title={`${s.label}: ${s.color}`} className="inline-flex items-center gap-1">
              <span className="size-3 rounded-full border border-black/15" style={{ backgroundColor: s.color }} />
            </span>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 font-medium text-[#1A1A1A]">
          <span className="inline-flex items-center gap-1">
            <Type className="size-3" /> {theme.fonts.heading}
          </span>
          <span>· {theme.grid.columnsDesktop} cols</span>
          <span>· {theme.layout.animation}</span>
        </div>
      </div>
    </div>
  );
}

export function AiDesignPanel({ currentTheme, onApplyTheme, onPreviewTheme, onSignedImage }: Props) {
  const client = useQueryClient();
  const listFn = useServerFn(listAiDesignSessions);
  const getSessionFn = useServerFn(getAiDesignSession);
  const createSessionFn = useServerFn(createAiDesignSession);
  const runAiFn = useServerFn(runAiDesignAssistant);
  const applySnapFn = useServerFn(applyAiDesignSnapshot);
  const restoreSnapFn = useServerFn(restoreAiDesignSnapshot);
  const signFn = useServerFn(signOwnImage);

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [referenceImage, setReferenceImage] = useState<string | undefined>();
  const [uploadedAsset, setUploadedAsset] = useState<{ path: string; target: "hero" | "banner" | "logo"; previewUrl?: string } | null>(null);
  const [assetTarget, setAssetTarget] = useState<"hero" | "banner" | "logo">("hero");
  const [uploadingAsset, setUploadingAsset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [appliedMessageIds, setAppliedMessageIds] = useState<Set<string>>(() => new Set());
  const [stagedPreviewId, setStagedPreviewId] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);

  const refInput = useRef<HTMLInputElement>(null);
  const assetInput = useRef<HTMLInputElement>(null);
  const recRef = useRef<SpeechRec | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const sessionsQuery = useQuery({
    queryKey: ["ai-design-sessions"],
    queryFn: () => listFn(),
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });

  const sessionQuery = useQuery({
    queryKey: ["ai-design-session", sessionId],
    queryFn: () => getSessionFn({ data: { sessionId: sessionId! } }),
    enabled: !!sessionId,
  });

  useEffect(() => {
    if (!sessionId && sessionsQuery.data?.sessions.length) {
      setSessionId(sessionsQuery.data.sessions[0]!.id);
    }
  }, [sessionId, sessionsQuery.data]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
      setVoiceSupported(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
    }
    return () => {
      recRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [sessionQuery.data?.messages.length, busy]);

  function toggleVoice() {
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRec;
      webkitSpeechRecognition?: new () => SpeechRec;
    };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      const transcript = e.results[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setPrompt((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  }

  function handleReferencePick(file?: File) {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Choose a JPEG, PNG, or WebP screenshot.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Reference image must be under 5 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setReferenceImage(reader.result);
    };
    reader.readAsDataURL(file);
  }

  async function handleStoreAssetUpload(file?: File) {
    if (!file) return;
    setUploadingAsset(true);
    try {
      const path = await uploadImage(file);
      const { url } = await signFn({ data: { path } });
      if (url) onSignedImage(path, url);
      setUploadedAsset({ path, target: assetTarget, ...(url ? { previewUrl: url } : {}) });
      toast.success(`Uploaded ${assetTarget} image. Send a prompt to place it.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Image upload failed.");
    } finally {
      setUploadingAsset(false);
      if (assetInput.current) assetInput.current.value = "";
    }
  }

  async function startNewSession() {
    try {
      const created = await createSessionFn({ data: {} });
      setSessionId(created.id);
      setStagedPreviewId(null);
      await client.invalidateQueries({ queryKey: ["ai-design-sessions"] });
      toast.success("Started a new AI design conversation.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not start new conversation.");
    }
  }

  async function submitPrompt(textOverride?: string) {
    const message = (textOverride ?? prompt).trim() || (referenceImage ? "Make my storefront look like this uploaded screenshot while keeping all my products and data intact." : "");
    if (!message || busy) return;
    setBusy(true);
    try {
      const res = await runAiFn({
        data: {
          ...(sessionId ? { sessionId } : {}),
          message,
          currentTheme,
          previewOnly: true,
          ...(referenceImage ? { referenceImage } : {}),
          ...(uploadedAsset ? { uploadedAsset: { path: uploadedAsset.path, target: uploadedAsset.target } } : {}),
        },
      });
      setSessionId(res.sessionId);
      setPrompt("");
      setReferenceImage(undefined);
      setUploadedAsset(null);
      if (refInput.current) refInput.current.value = "";
      if (res.messageId) setStagedPreviewId(res.messageId);
      if (onPreviewTheme) {
        onPreviewTheme(res.nextTheme, "Staged AI design preview");
      }
      if (res.warnings.length > 0) {
        toast.warning("Design preview ready — check contrast warnings before applying.");
      } else {
        toast.success("AI design preview ready! Review below and click Apply to Store when ready.");
      }
      await Promise.all([
        client.invalidateQueries({ queryKey: ["ai-design-sessions"] }),
        client.invalidateQueries({ queryKey: ["ai-design-session", res.sessionId] }),
        client.invalidateQueries({ queryKey: ["billing"] }),
      ]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "AI design request failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleApplyPreview(messageId: string) {
    setApplyingId(messageId);
    try {
      const res = await applySnapFn({ data: { messageId } });
      onApplyTheme(res.theme, "AI design applied to store draft");
      setAppliedMessageIds((prev) => new Set(prev).add(messageId));
      setStagedPreviewId(null);
      toast.success("Design applied to your store draft!");
      await client.invalidateQueries({ queryKey: ["theme-editor"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not apply design.");
    } finally {
      setApplyingId(null);
    }
  }

  async function handleRestoreSnapshot(messageId: string, which: "before" | "after") {
    setApplyingId(`${messageId}-${which}`);
    try {
      const res = await restoreSnapFn({ data: { messageId, which } });
      onApplyTheme(res.theme, which === "before" ? "Reverted AI change" : "Restored AI snapshot");
      toast.success(which === "before" ? "Reverted to design before this step." : "Restored this AI design snapshot.");
      await client.invalidateQueries({ queryKey: ["theme-editor"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not restore snapshot.");
    } finally {
      setApplyingId(null);
    }
  }

  const sessions = sessionsQuery.data?.sessions ?? [];
  const messages = sessionQuery.data?.messages ?? [];
  const aiConfigured = sessionsQuery.data?.aiConfigured ?? true;
  const isAllowed = sessionsQuery.data?.aiStudioAllowed ?? sessionsQuery.data?.isPremium ?? false;
  const isTrialing = sessionsQuery.data?.isTrialing ?? false;
  const isUnlimitedAi = sessionsQuery.data?.isUnlimitedAi ?? false;
  const planName = sessionsQuery.data?.planName ?? "Free";
  const aiRemaining = sessionsQuery.data?.aiCreditsRemaining ?? null;
  const aiLimit = sessionsQuery.data?.aiLimit ?? null;
  const canUseAi = isAllowed && aiConfigured;

  return (
    <div className="mt-3 grid gap-3.5">
      {/* Plan & Credit Status Pill */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] px-3.5 py-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-[#1A1A1A]">
          {isUnlimitedAi ? (
            <>
              <InfinityIcon className="size-3.5 text-[#1A1A1A]" />
              {planName} · Unlimited AI Studio
            </>
          ) : isAllowed ? (
            <>
              <Sparkles className="size-3.5 text-[#1A1A1A]" />
              {planName} · {aiRemaining ?? 0} / {aiLimit ?? 500} credits left
            </>
          ) : isTrialing ? (
            <>
              <Lock className="size-3.5 text-[#92400E]" />
              Free Trial · AI Studio Locked
            </>
          ) : (
            <>
              <Lock className="size-3.5 text-[#616161]" />
              {planName} · AI Studio Locked
            </>
          )}
        </span>
        {!isAllowed && (
          <Link to="/billing" className="rounded-md bg-[#163832] px-2.5 py-1 text-[11px] font-medium text-white transition hover:bg-[#235347]">
            Upgrade or Redeem Coupon
          </Link>
        )}
      </div>

      {/* Conversation History Selector + New Chat */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <MessageSquare className="size-4 shrink-0 text-[#616161]" />
          <select
            aria-label="AI design conversation"
            className="h-9 w-full min-w-0 rounded-lg border border-[#E3E3E3] bg-white px-3 text-xs font-medium text-[#1A1A1A] focus:border-[#1A1A1A]"
            value={sessionId ?? ""}
            onChange={(e) => {
              setSessionId(e.target.value || null);
              setStagedPreviewId(null);
            }}
          >
            {!sessions.length && <option value="">New design conversation</option>}
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
        </div>
        <Button type="button" size="sm" disabled={!isAllowed} onClick={startNewSession} title="Start a new design conversation" className="h-9 rounded-lg bg-[#163832] px-3 text-white hover:bg-[#235347]">
          <Plus className="size-3.5" />
          New chat
        </Button>
      </div>

      {!isAllowed && (
        <div role="status" className="grid gap-2 rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] p-3.5 text-xs">
          <p className="flex items-center gap-1.5 font-semibold text-[#1A1A1A]">
            <Lock className="size-3.5 text-[#616161]" />
            {isTrialing
              ? "Premium AI Studio is disabled during free trials"
              : "AI Website Design Studio requires an active paid plan"}
          </p>
          <p className="text-[#616161]">
            {isTrialing
              ? "Free trials do not include AI redesigns or screenshot matching. Upgrade to an active Growth (₹249/mo) or Premium (₹899/mo) plan, or redeem a valid coupon in Billing to unlock immediately."
              : "Upgrade to Growth (₹249/mo) or Premium (₹899/mo) — or redeem a coupon code — to unlock screenshot matching, layout redesign, live previews, and version restore."}
          </p>
          <div>
            <Button size="sm" asChild className="bg-[#163832] text-white hover:bg-[#235347]">
              <Link to="/billing">Upgrade or Redeem Coupon</Link>
            </Button>
          </div>
        </div>
      )}

      {isAllowed && !aiConfigured && (
        <div role="alert" className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>AI Website Designer requires `LOVABLE_API_KEY` on the server. Manual customization tabs remain available.</span>
        </div>
      )}

      {/* Chat Conversation Viewport */}
      <div className="max-h-96 min-h-56 overflow-y-auto rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] p-3.5">
        {!messages.length ? (
          <div className="grid gap-3 text-xs">
            <div className="flex items-center gap-3 rounded-lg border border-[#E3E3E3] bg-white p-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] text-[#1A1A1A]">
                <Sparkles className="size-4" />
              </span>
              <div>
                <p className="font-semibold text-[#1A1A1A]">STORVA AI Website Design Studio</p>
                <p className="text-[11px] text-[#616161]">
                  Describe colors, typography, product cards, animations — or upload any storefront screenshot to match its style.
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[#616161]">Suggested prompts</p>
              <div className="flex flex-wrap gap-1.5">
                {AI_DESIGN_STARTER_PROMPTS.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    disabled={busy || !canUseAi}
                    onClick={() => void submitPrompt(sample)}
                    className="rounded-full border border-[#E3E3E3] bg-white px-3 py-1.5 text-left text-[11px] font-medium text-[#1A1A1A] transition hover:border-[#1A1A1A] hover:bg-[#163832] hover:text-white disabled:opacity-50"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <ul className="grid gap-3 text-xs">
            {messages.map((m) => {
              const isApplied = appliedMessageIds.has(m.id);
              const isStaged = stagedPreviewId === m.id;
              return (
                <li
                  key={m.id}
                  className={`rounded-lg border p-3.5 ${
                    m.role === "user"
                      ? "ml-6 border-[#E3E3E3] bg-white text-[#1A1A1A]"
                      : "mr-2 border-[#E3E3E3] bg-white text-[#1A1A1A]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-[#616161]">
                    <span className="inline-flex items-center gap-1.5">
                      {m.role === "assistant" && <Sparkles className="size-3 text-[#1A1A1A]" />}
                      {m.role === "user" ? "You" : "STORVA AI"}
                    </span>
                    <div className="flex items-center gap-2">
                      {m.has_reference_image && (
                        <span className="rounded-full bg-[#F1F2F4] px-2 py-0.5 text-[9px] font-semibold text-[#1A1A1A]">
                          Screenshot Reference
                        </span>
                      )}
                      {isStaged && !isApplied && (
                        <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[9px] font-semibold text-[#92400E]">
                          Preview Only
                        </span>
                      )}
                      {isApplied && (
                        <span className="rounded-full bg-[#E3F5EC] px-2 py-0.5 text-[9px] font-semibold text-[#0D6832]">
                          Applied
                        </span>
                      )}
                    </div>
                  </div>

                  <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-[#1A1A1A]">{m.content}</p>

                  {m.role === "assistant" && m.changes.length > 0 && (
                    <ul className="mt-2 flex flex-wrap gap-1.5">
                      {m.changes.map((c, idx) => (
                        <li key={idx} className="rounded-full border border-[#E3E3E3] bg-[#F6F6F7] px-2.5 py-0.5 text-[10.5px] font-medium text-[#616161]">
                          • {c}
                        </li>
                      ))}
                    </ul>
                  )}

                  {m.role === "assistant" && m.theme_after && (
                    <ThemeMiniPreviewCard theme={m.theme_after} />
                  )}

                  {m.role === "assistant" && (m.theme_before || m.theme_after) && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      {m.theme_after && !isApplied && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={!isAllowed || applyingId === m.id}
                          className="h-8 rounded-lg bg-[#163832] px-3 text-[11px] font-medium text-white hover:bg-[#235347]"
                          onClick={() => void handleApplyPreview(m.id)}
                        >
                          {applyingId === m.id ? <Loader2 className="size-3 animate-spin" /> : <Check className="size-3" />}
                          Apply to Store
                        </Button>
                      )}
                      {m.theme_after && onPreviewTheme && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={!isAllowed}
                          className="h-8 rounded-lg border-[#E3E3E3] px-3 text-[11px] font-medium text-[#1A1A1A]"
                          onClick={() => {
                            onPreviewTheme(m.theme_after!, "Previewing AI design");
                            setStagedPreviewId(m.id);
                          }}
                        >
                          <Eye className="size-3" />
                          Live Preview
                        </Button>
                      )}
                      {m.theme_before && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={!isAllowed || applyingId === `${m.id}-before`}
                          className="h-8 rounded-lg px-2.5 text-[11px] text-[#616161] hover:bg-[#F6F6F7]"
                          onClick={() => void handleRestoreSnapshot(m.id, "before")}
                        >
                          <RotateCcw className="size-3" />
                          Undo / Revert
                        </Button>
                      )}
                      {m.theme_after && isApplied && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={!isAllowed || applyingId === `${m.id}-after`}
                          className="h-8 rounded-lg border-[#E3E3E3] px-3 text-[11px] text-[#1A1A1A]"
                          onClick={() => void handleRestoreSnapshot(m.id, "after")}
                        >
                          <Palette className="size-3" />
                          Restore this look
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
            {busy && (
              <li className="mr-2 flex items-center gap-2 rounded-lg border border-[#E3E3E3] bg-white p-3.5 text-xs text-[#616161]">
                <Loader2 className="size-3.5 animate-spin text-[#1A1A1A]" />
                {referenceImage ? "Analyzing reference screenshot palette, typography & layout…" : "Designing your storefront preview…"}
              </li>
            )}
          </ul>
        )}
        <div ref={chatEndRef} />
      </div>

      {/* Reference Screenshot & Asset Chips */}
      {(referenceImage || uploadedAsset) && (
        <div className="flex flex-wrap gap-2">
          {referenceImage && (
            <div className="flex items-center gap-2 rounded-lg border border-[#E3E3E3] bg-white p-2 text-xs">
              <img src={referenceImage} alt="Reference screenshot" className="size-10 rounded object-cover" />
              <div className="min-w-0">
                <p className="font-semibold text-[#1A1A1A]">Reference screenshot</p>
                <button
                  type="button"
                  disabled={busy || !canUseAi}
                  onClick={() => void submitPrompt("Make my storefront look like this uploaded screenshot while preserving all my store products and data.")}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1A1A1A] hover:underline"
                >
                  <Wand2 className="size-3" /> Make my storefront look like this
                </button>
              </div>
              <button type="button" aria-label="Remove reference image" onClick={() => setReferenceImage(undefined)} className="rounded p-1 text-[#616161] hover:bg-[#F6F6F7]">
                <X className="size-3.5" />
              </button>
            </div>
          )}
          {uploadedAsset && (
            <div className="flex items-center gap-2 rounded-lg border border-[#E3E3E3] bg-white p-2 text-xs">
              {uploadedAsset.previewUrl && <img src={uploadedAsset.previewUrl} alt="Uploaded asset" className="size-10 rounded object-cover" />}
              <span className="max-w-28 truncate text-[11px] font-medium text-[#1A1A1A]">Store {uploadedAsset.target}</span>
              <button type="button" aria-label="Remove uploaded store image" onClick={() => setUploadedAsset(null)} className="rounded p-1 text-[#616161] hover:bg-[#F6F6F7]">
                <X className="size-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Prompt Composer */}
      <div className="grid gap-2.5 rounded-lg border border-[#E3E3E3] bg-[#F6F6F7] p-3">
        <Textarea
          aria-label="AI design instructions"
          rows={3}
          maxLength={2000}
          disabled={!canUseAi}
          className="rounded-lg border-[#E3E3E3] bg-white text-xs text-[#1A1A1A] placeholder:text-[#8A8A8A]"
          placeholder={
            isAllowed
              ? "Describe theme colors, typography, layout, product card style, or upload a screenshot to match…"
              : isTrialing
                ? "Free trials do not unlock AI Studio. Upgrade to a paid plan or redeem a coupon in Billing."
                : "Upgrade to Growth or Premium in Billing to chat with STORVA AI Design Studio."
          }
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              void submitPrompt();
            }
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              ref={refInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              aria-label="Upload reference design image"
              onChange={(e) => handleReferencePick(e.target.files?.[0])}
            />
            <Button type="button" size="sm" variant="outline" disabled={busy || !canUseAi} onClick={() => refInput.current?.click()} title="Upload a website screenshot to match its look" className="h-8 rounded-lg border-[#E3E3E3] bg-white text-xs text-[#1A1A1A] hover:bg-[#F6F6F7]">
              <ImagePlus className="size-3.5" />
              Match Screenshot
            </Button>

            <input
              ref={assetInput}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="sr-only"
              aria-label="Upload store banner or logo"
              onChange={(e) => void handleStoreAssetUpload(e.target.files?.[0])}
            />
            <select
              aria-label="Store image target"
              disabled={!canUseAi}
              className="h-8 rounded-lg border border-[#E3E3E3] bg-white px-2 text-[11px] font-medium text-[#1A1A1A]"
              value={assetTarget}
              onChange={(e) => setAssetTarget(e.target.value as "hero" | "banner" | "logo")}
            >
              <option value="hero">Hero</option>
              <option value="banner">Banner</option>
              <option value="logo">Logo</option>
            </select>
            <Button type="button" size="sm" variant="outline" disabled={busy || uploadingAsset || !canUseAi} onClick={() => assetInput.current?.click()} title="Upload a store image asset" className="h-8 rounded-lg border-[#E3E3E3] bg-white text-xs text-[#1A1A1A] hover:bg-[#F6F6F7]">
              {uploadingAsset ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
              Asset
            </Button>

            {voiceSupported && (
              <Button
                type="button"
                size="sm"
                variant={listening ? "destructive" : "outline"}
                disabled={busy || !canUseAi}
                onClick={toggleVoice}
                aria-label={listening ? "Stop voice input" : "Voice input"}
                className={listening ? "h-8 rounded-lg" : "h-8 rounded-lg border-[#E3E3E3] bg-white text-[#1A1A1A] hover:bg-[#F6F6F7]"}
              >
                {listening ? <MicOff className="size-3.5" /> : <Mic className="size-3.5" />}
              </Button>
            )}
          </div>

          <Button type="button" size="sm" disabled={busy || (!prompt.trim() && !referenceImage) || !canUseAi} onClick={() => void submitPrompt()} className="h-8 rounded-lg bg-[#163832] px-3.5 font-medium text-white hover:bg-[#235347]">
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
            Generate Preview
          </Button>
        </div>
        <p className="text-[11px] text-[#616161]">
          AI generates a live preview first — inspect colors, typography, and layout before clicking <strong>Apply to Store</strong>.
        </p>
      </div>
    </div>
  );
}
