import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Sparkles,
  Send,
  ImagePlus,
  Upload,
  Mic,
  MicOff,
  Loader2,
  Lock,
  Plus,
  RotateCcw,
  X,
  MessageSquare,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { AI_DESIGN_STARTER_PROMPTS } from "@/lib/ai-design-rules";
import {
  createAiDesignSession,
  getAiDesignSession,
  listAiDesignSessions,
  restoreAiDesignSnapshot,
  runAiDesignAssistant,
} from "@/lib/ai-design.functions";
import { signOwnImage } from "@/lib/theme.functions";
import { uploadImage } from "@/lib/upload-image";
import storvaAiRobot from "@/assets/storva-ai-robot.png";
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
  onSignedImage: (path: string, url: string) => void;
};

export function AiDesignPanel({ currentTheme, onApplyTheme, onSignedImage }: Props) {
  const client = useQueryClient();
  const listFn = useServerFn(listAiDesignSessions);
  const getSessionFn = useServerFn(getAiDesignSession);
  const createSessionFn = useServerFn(createAiDesignSession);
  const runAiFn = useServerFn(runAiDesignAssistant);
  const restoreSnapFn = useServerFn(restoreAiDesignSnapshot);
  const signFn = useServerFn(signOwnImage);

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [referenceImage, setReferenceImage] = useState<string | undefined>();
  const [uploadedAsset, setUploadedAsset] = useState<{ path: string; target: "hero" | "banner" | "logo"; previewUrl?: string } | null>(null);
  const [assetTarget, setAssetTarget] = useState<"hero" | "banner" | "logo">("hero");
  const [uploadingAsset, setUploadingAsset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);

  const refInput = useRef<HTMLInputElement>(null);
  const assetInput = useRef<HTMLInputElement>(null);
  const recRef = useRef<SpeechRec | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const sessionsQuery = useQuery({
    queryKey: ["ai-design-sessions"],
    queryFn: () => listFn(),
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
      toast.success(`Uploaded ${assetTarget} image. Send a prompt or let AI place it.`);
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
      await client.invalidateQueries({ queryKey: ["ai-design-sessions"] });
      toast.success("Started a new AI design conversation.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not start new conversation.");
    }
  }

  async function submitPrompt(textOverride?: string) {
    const message = (textOverride ?? prompt).trim();
    if (!message || busy) return;
    setBusy(true);
    try {
      const res = await runAiFn({
        data: {
          ...(sessionId ? { sessionId } : {}),
          message,
          currentTheme,
          ...(referenceImage ? { referenceImage } : {}),
          ...(uploadedAsset ? { uploadedAsset: { path: uploadedAsset.path, target: uploadedAsset.target } } : {}),
        },
      });
      setSessionId(res.sessionId);
      setPrompt("");
      setReferenceImage(undefined);
      setUploadedAsset(null);
      if (refInput.current) refInput.current.value = "";
      onApplyTheme(res.nextTheme, "AI design applied to preview");
      if (res.warnings.length > 0) {
        toast.warning("Applied AI design — check contrast warnings in the Look tab before publishing.");
      } else {
        toast.success("AI updated your live storefront preview.");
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

  async function handleRestoreSnapshot(messageId: string, which: "before" | "after") {
    try {
      const res = await restoreSnapFn({ data: { messageId, which } });
      onApplyTheme(res.theme, which === "before" ? "Reverted AI change" : "Restored AI snapshot");
      toast.success(which === "before" ? "Reverted to design before this step." : "Restored this AI design snapshot.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not restore snapshot.");
    }
  }

  const sessions = sessionsQuery.data?.sessions ?? [];
  const messages = sessionQuery.data?.messages ?? [];
  const aiConfigured = sessionsQuery.data?.aiConfigured ?? true;
  const isPremium = sessionsQuery.data?.isPremium ?? false;
  const isUnlimitedAi = sessionsQuery.data?.isUnlimitedAi ?? false;
  const planName = sessionsQuery.data?.planName ?? "Free";
  const aiRemaining = sessionsQuery.data?.aiCreditsRemaining ?? null;
  const aiLimit = sessionsQuery.data?.aiLimit ?? null;
  const canUseAi = isPremium && aiConfigured;

  return (
    <div className="mt-4 grid gap-3">
      <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted/40 px-2.5 py-2 text-[11px]">
        <span className="font-medium text-foreground">
          {planName} ·{" "}
          {!isPremium
            ? "AI Studio Locked"
            : isUnlimitedAi
              ? "Unlimited AI"
              : `${aiRemaining ?? 0}/${aiLimit ?? 500} AI credits left`}
        </span>
        {!isPremium && (
          <Link to="/billing" className="font-semibold text-primary hover:underline">
            Upgrade
          </Link>
        )}
      </div>

      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <MessageSquare className="size-4 shrink-0 text-primary" />
          <select
            aria-label="AI design conversation"
            className="h-8 w-full min-w-0 rounded-md border border-input bg-background px-2 text-xs"
            value={sessionId ?? ""}
            onChange={(e) => setSessionId(e.target.value || null)}
          >
            {!sessions.length && <option value="">New design conversation</option>}
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
        </div>
        <Button type="button" size="sm" variant="outline" disabled={!isPremium} onClick={startNewSession} title="Start a new design conversation">
          <Plus className="size-3.5" />
          New chat
        </Button>
      </div>

      {!isPremium && (
        <div role="status" className="grid gap-2 rounded-md border border-primary/30 bg-primary/5 p-3 text-xs">
          <p className="flex items-center gap-1.5 font-semibold text-foreground">
            <Lock className="size-3.5 text-primary" />
            AI Website Designer is a Premium feature
          </p>
          <p className="text-muted-foreground">
            Upgrade to Growth or Pro to redesign your store via AI instructions, screenshot matching, custom animations, and version restoration.
          </p>
          <div>
            <Button size="sm" asChild>
              <Link to="/billing">View plans & upgrade</Link>
            </Button>
          </div>
        </div>
      )}

      {isPremium && !aiConfigured && (
        <div role="alert" className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>AI Website Designer requires `LOVABLE_API_KEY` on the server. Manual customization tabs remain available.</span>
        </div>
      )}

      <div className="max-h-72 min-h-48 overflow-y-auto rounded-md border border-border bg-muted/20 p-3">
        {!messages.length ? (
          <div className="grid gap-2.5 text-xs">
            <div className="flex items-center gap-2.5 rounded-md border border-border bg-card p-2.5">
              <img src={storvaAiRobot} alt="STORVA AI" width={36} height={36} className="size-9 shrink-0 rounded-full object-contain" />
              <div>
                <p className="font-semibold text-foreground">Chat with STORVA AI</p>
                <p className="text-[11px] text-muted-foreground">Describe any theme, layout, or upload a reference design screenshot.</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {AI_DESIGN_STARTER_PROMPTS.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  disabled={busy || !canUseAi}
                  onClick={() => void submitPrompt(sample)}
                  className="rounded-full border border-border bg-card px-2.5 py-1 text-left text-[11px] text-muted-foreground transition-colors hover:border-primary hover:text-foreground disabled:opacity-50"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <ul className="grid gap-3 text-xs">
            {messages.map((m) => (
              <li
                key={m.id}
                className={`rounded-md border p-2.5 ${
                  m.role === "user" ? "ml-4 border-primary/30 bg-primary/5" : "mr-2 border-border bg-card"
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    {m.role === "assistant" && (
                      <img src={storvaAiRobot} alt="" width={18} height={18} className="size-4 rounded-full object-contain" />
                    )}
                    {m.role === "user" ? "You" : "STORVA AI"}
                  </span>
                  {m.has_reference_image && <span className="text-primary">Reference image</span>}
                </div>
                <p className="mt-1 whitespace-pre-wrap text-foreground">{m.content}</p>
                {m.role === "assistant" && m.changes.length > 0 && (
                  <ul className="mt-2 list-disc space-y-0.5 pl-4 text-[11px] text-muted-foreground">
                    {m.changes.map((c, idx) => (
                      <li key={idx}>{c}</li>
                    ))}
                  </ul>
                )}
                {m.role === "assistant" && (m.theme_before || m.theme_after) && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {m.theme_before && (
                      <Button type="button" size="sm" variant="ghost" disabled={!isPremium} className="h-6 px-2 text-[11px]" onClick={() => void handleRestoreSnapshot(m.id, "before")}>
                        <RotateCcw className="size-3" />
                        Revert change
                      </Button>
                    )}
                    {m.theme_after && (
                      <Button type="button" size="sm" variant="outline" disabled={!isPremium} className="h-6 px-2 text-[11px]" onClick={() => void handleRestoreSnapshot(m.id, "after")}>
                        <Sparkles className="size-3" />
                        Restore this look
                      </Button>
                    )}
                  </div>
                )}
              </li>
            ))}
            {busy && (
              <li className="mr-2 flex items-center gap-2 rounded-md border border-border bg-card p-2.5 text-xs text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin text-primary" />
                Analyzing design and updating live preview…
              </li>
            )}
          </ul>
        )}
        <div ref={chatEndRef} />
      </div>

      {(referenceImage || uploadedAsset) && (
        <div className="flex flex-wrap gap-2">
          {referenceImage && (
            <div className="relative flex items-center gap-2 rounded-md border border-border bg-card p-1.5 text-xs">
              <img src={referenceImage} alt="Reference screenshot" className="size-10 rounded object-cover" />
              <span className="max-w-28 truncate text-[11px]">Reference look</span>
              <button type="button" aria-label="Remove reference image" onClick={() => setReferenceImage(undefined)} className="rounded p-0.5 hover:bg-muted">
                <X className="size-3.5" />
              </button>
            </div>
          )}
          {uploadedAsset && (
            <div className="relative flex items-center gap-2 rounded-md border border-border bg-card p-1.5 text-xs">
              {uploadedAsset.previewUrl && <img src={uploadedAsset.previewUrl} alt="Uploaded asset" className="size-10 rounded object-cover" />}
              <span className="max-w-28 truncate text-[11px]">Store {uploadedAsset.target}</span>
              <button type="button" aria-label="Remove uploaded store image" onClick={() => setUploadedAsset(null)} className="rounded p-0.5 hover:bg-muted">
                <X className="size-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      <div className="grid gap-2">
        <Textarea
          aria-label="AI design instructions"
          rows={3}
          maxLength={2000}
          disabled={!canUseAi}
          placeholder={isPremium ? "e.g. Change my homepage to a dark green and white luxury look with smooth animations…" : "Upgrade to a Premium plan in Billing to chat with STORVA AI Designer."}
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
          <div className="flex flex-wrap items-center gap-1">
            <input
              ref={refInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              aria-label="Upload reference design image"
              onChange={(e) => handleReferencePick(e.target.files?.[0])}
            />
            <Button type="button" size="sm" variant="outline" disabled={busy || !canUseAi} onClick={() => refInput.current?.click()} title="Upload a reference screenshot for AI to match">
              <ImagePlus className="size-3.5" />
              Reference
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
              className="h-8 rounded-md border border-input bg-background px-1.5 text-[11px]"
              value={assetTarget}
              onChange={(e) => setAssetTarget(e.target.value as "hero" | "banner" | "logo")}
            >
              <option value="hero">Hero image</option>
              <option value="banner">Banner image</option>
              <option value="logo">Logo</option>
            </select>
            <Button type="button" size="sm" variant="outline" disabled={busy || uploadingAsset || !canUseAi} onClick={() => assetInput.current?.click()} title="Upload an image into your store">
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
                title={listening ? "Stop listening" : "Speak your design instructions"}
              >
                {listening ? <MicOff className="size-3.5" /> : <Mic className="size-3.5" />}
              </Button>
            )}
          </div>

          <Button type="button" size="sm" disabled={busy || !prompt.trim() || !canUseAi} onClick={() => void submitPrompt()}>
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
            Apply with AI
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground">
          AI updates your draft preview only — review changes in Desktop/Mobile view and click <strong>Publish changes</strong> when ready.
        </p>
      </div>
    </div>
  );
}
