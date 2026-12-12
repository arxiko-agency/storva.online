import { createContext, useContext, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Mic, MicOff, Paperclip, Plus, Send } from "lucide-react";
import storvaAiRobot from "@/assets/storva-ai-robot.png";
import { demo } from "@/components/dash";
import { GiftCodeDialog } from "@/components/shared-dialogs";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

export const SHOW_AI_NOTICE_DOT = true;

export const DemoActions = createContext({
  openGift: () => {},
  openAI: () => {},
  openUpgrade: (_feature?: string) => {},
});
export const useDemoActions = () => useContext(DemoActions);

export function GiftDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  return <GiftCodeDialog open={open} onOpenChange={onOpenChange} />;
}

const prompts = ["Redesign my homepage", "Write product descriptions", "Match this screenshot"];

type ChatSession = {
  id: string;
  title: string;
  messages: { who: "ai" | "you"; text: string; hasLook?: boolean; applied?: boolean }[];
};

const initialSessions: ChatSession[] = [
  {
    id: "s1",
    title: "Warm storefront refresh",
    messages: [
      { who: "ai", text: "Hi Ashraf! I’m your STORVA design companion. What shall we work on?" },
      { who: "you", text: "Help me make my store feel more inviting." },
      {
        who: "ai",
        text: "Try a warm welcome, a clear Shop now button and your four best-loved products. This is a demo suggestion.",
        hasLook: true,
        applied: false,
      },
    ],
  },
];

export function AssistantSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const [unlocked, setUnlocked] = useState(false);
  const [sessions, setSessions] = useState<ChatSession[]>(initialSessions);
  const [activeId, setActiveId] = useState("s1");
  const [input, setInput] = useState("");
  const [attachment, setAttachment] = useState("");
  const [listening, setListening] = useState(false);

  const current = sessions.find((s) => s.id === activeId) ?? sessions[0]!;

  const updateMessages = (fn: (msgs: ChatSession["messages"]) => ChatSession["messages"]) => {
    setSessions((prev) =>
      prev.map((s) => (s.id === current.id ? { ...s, messages: fn(s.messages) } : s)),
    );
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col sm:max-w-md">
        <SheetHeader className="pr-6">
          <SheetTitle className="flex items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl border bg-secondary p-1">
              <img
                src={storvaAiRobot}
                width={512}
                height={512}
                decoding="async"
                alt="STORVA AI Assistant"
                className="size-full rounded-full object-contain"
              />
            </span>
            <span>STORVA AI Assistant</span>
          </SheetTitle>
          <SheetDescription>Design, write and grow your store. Demo preview.</SheetDescription>
        </SheetHeader>

        <div className="flex items-center gap-2">
          <Select value={current.id} onValueChange={setActiveId}>
            <SelectTrigger aria-label="Chat history" className="h-8 flex-1 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {sessions.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              const id = `s-${Date.now()}`;
              setSessions((prev) => [
                {
                  id,
                  title: `New chat ${prev.length + 1}`,
                  messages: [
                    { who: "ai", text: "Started a fresh design session. What would you like to build?" },
                  ],
                },
                ...prev,
              ]);
              setActiveId(id);
            }}
          >
            <Plus className="size-3.5" /> New chat
          </Button>
        </div>

        <label className="flex items-center justify-between rounded-lg bg-secondary p-3 text-xs">
          Preview unlocked AI
          <Switch checked={unlocked} onCheckedChange={setUnlocked} />
        </label>

        <div className="flex flex-wrap gap-2">
          {prompts.map((p) => (
            <button
              key={p}
              disabled={!unlocked}
              onClick={() => setInput(p)}
              className="rounded-full border px-3 py-2 text-xs disabled:opacity-50"
            >
              {p}
            </button>
          ))}
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto" aria-label="AI conversation">
          {current.messages.map((m, i) => (
            <div
              key={i}
              className={`rounded-xl p-4 text-sm leading-relaxed ${
                m.who === "ai" ? "bg-forest-soft" : "ml-8 bg-secondary"
              }`}
            >
              <div className="mb-1.5 flex items-center gap-2">
                {m.who === "ai" ? (
                  <img
                    src={storvaAiRobot}
                    width={512}
                    height={512}
                    decoding="async"
                    alt=""
                    aria-hidden="true"
                    className="size-7 shrink-0 rounded-full object-contain"
                  />
                ) : null}
                <span className="text-xs font-medium text-forest">
                  {m.who === "ai" ? "STORVA AI" : "You"}
                </span>
              </div>
              <p>{m.text}</p>
              {m.hasLook ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={m.applied ? "outline" : "default"}
                    className={!m.applied ? "bg-forest text-primary-foreground" : ""}
                    onClick={() => {
                      updateMessages((msgs) =>
                        msgs.map((msg, idx) =>
                          idx === i ? { ...msg, applied: !msg.applied } : msg,
                        ),
                      );
                      demo(m.applied ? "Reverted AI look (demo)" : "Applied to store (demo)");
                    }}
                  >
                    {m.applied ? "Undo / Revert" : "Apply to Store"}
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <Link to="/design" onClick={() => onOpenChange(false)}>
                      Live Preview
                    </Link>
                  </Button>
                </div>
              ) : null}
            </div>
          ))}
        </div>

        {!unlocked && (
          <div className="rounded-xl border p-4 text-center">
            <img
              src={storvaAiRobot}
              width={512}
              height={512}
              decoding="async"
              alt="STORVA AI Assistant locked"
              className="mx-auto mb-2 size-12 rounded-full object-contain grayscale-[40%]"
            />
            <p className="font-medium">AI is locked on the Free plan</p>
            <Button asChild className="mt-3 bg-forest text-primary-foreground">
              <Link to="/billing" onClick={() => onOpenChange(false)}>
                Upgrade to unlock
              </Link>
            </Button>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!input.trim() || !unlocked) return;
            updateMessages((m) => [
              ...m,
              { who: "you", text: input },
              {
                who: "ai",
                text: "Demo response: I’d simplify your layout and highlight your best-selling collection. No AI credits were used.",
                hasLook: true,
                applied: false,
              },
            ]);
            setInput("");
          }}
          className="space-y-2"
        >
          <div className="flex gap-1.5">
            <Input
              aria-label="Message STORVA AI"
              placeholder="Ask your assistant…"
              value={input}
              disabled={!unlocked}
              onChange={(e) => setInput(e.target.value)}
            />
            <Button
              type="button"
              size="icon"
              variant="outline"
              disabled={!unlocked}
              aria-label={listening ? "Stop voice input" : "Voice input"}
              onClick={() => {
                setListening((v) => !v);
                if (!listening) demo("Voice dictation active (demo)");
              }}
            >
              {listening ? <MicOff className="size-4 text-danger" /> : <Mic className="size-4" />}
            </Button>
          </div>
          <div className="flex items-center justify-between">
            <label
              className={`inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground ${!unlocked ? "opacity-50" : ""}`}
            >
              <Paperclip className="size-4" />
              Attach screenshot
              <input
                aria-label="Attach screenshot"
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={!unlocked}
                onChange={(e) => {
                  setAttachment(e.target.files?.[0]?.name ?? "");
                  demo("Screenshot attached for this demo conversation");
                }}
              />
            </label>
            <Button type="submit" size="sm" disabled={!unlocked || !input.trim()}>
              <Send className="size-4" />
              Send
            </Button>
          </div>
          {attachment && <p className="text-xs text-muted-foreground">{attachment}</p>}
          <p className="text-xs text-muted-foreground">42 AI credits left · Demo only</p>
        </form>
      </SheetContent>
    </Sheet>
  );
}

export function AssistantFab({ onClick }: { onClick: () => void }) {
  return (
    <TooltipProvider delayDuration={150}>
      <div className="fixed right-[14px] bottom-[calc(100px+env(safe-area-inset-bottom))] z-40 lg:bottom-6 sv-float-gentle">
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={onClick}
              aria-label="Open STORVA AI Assistant"
              className="relative flex size-12 lg:size-14 cursor-pointer items-center justify-center rounded-full border border-forest/35 bg-surface p-1 shadow-[0_10px_26px_-8px_rgba(5,31,32,0.45),0_0_0_1px_rgba(22,56,50,0.2)] transition-[transform,border-color,box-shadow] duration-200 hover:scale-[1.08] hover:border-forest/60 hover:shadow-[0_10px_26px_-8px_rgba(5,31,32,0.45),0_0_0_6px_rgba(22,56,50,0.08)] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <img
                src={storvaAiRobot}
                width={512}
                height={512}
                decoding="async"
                alt="STORVA AI Assistant"
                className="size-full rounded-full object-contain drop-shadow-[0_2px_6px_rgba(5,31,32,0.5)]"
              />
              {SHOW_AI_NOTICE_DOT ? (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute right-0 top-0 size-2.5 rounded-full border-2 border-surface bg-forest"
                />
              ) : null}
            </button>
          </TooltipTrigger>
          <TooltipContent side="left">STORVA AI Assistant</TooltipContent>
        </Tooltip>
      </div>
    </TooltipProvider>
  );
}
