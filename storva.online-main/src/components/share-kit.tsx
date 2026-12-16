import { Copy, Download, Facebook, Instagram, Mail, MessageCircle, QrCode, Send, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { shareLinks } from "@/lib/share-rules";

/** QR code + one-tap share buttons for the merchant's shop link. */
export function ShareKit({
  shopUrl,
  storeName,
  slug,
}: {
  shopUrl: string;
  storeName: string;
  slug: string;
}) {
  const [open, setOpen] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const links = shareLinks(shopUrl, storeName);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    import("qrcode")
      .then((m) =>
        m.toDataURL(links.qr, { width: 640, margin: 2, errorCorrectionLevel: "M" }),
      )
      .then((url) => {
        if (alive) setQr(url);
      })
      .catch(() => toast.error("Could not make the QR code."));
    return () => {
      alive = false;
    };
  }, [open, links.qr]);

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${what} copied.`);
    } catch {
      toast.error("Could not copy.");
    }
  }

  async function nativeShare() {
    try {
      await navigator.share({
        title: storeName,
        text: `Shop at ${storeName}`,
        url: links.qr.replace("utm_source=qr", "utm_source=share"),
      });
    } catch {
      /* cancelled */
    }
  }

  const ext = { target: "_blank", rel: "noreferrer" } as const;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="min-h-9 gap-1.5 text-xs">
          <QrCode className="size-3.5" /> QR &amp; Share
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Share your shop</DialogTitle>
          <DialogDescription>
            Print the QR code for your counter or packaging, or share the link across channels.
          </DialogDescription>
        </DialogHeader>
        <div className="grid justify-items-center gap-3">
          {qr ? (
            <img
              src={qr}
              alt={`QR code for ${storeName}`}
              className="size-56 rounded-xl border border-border bg-surface p-2"
            />
          ) : (
            <div className="size-56 animate-pulse rounded-xl bg-muted" aria-label="Making QR code" />
          )}
          <Button asChild size="sm" variant="outline" disabled={!qr}>
            <a href={qr ?? undefined} download={`${slug}-qr.png`}>
              <Download className="size-3.5" /> Download QR code
            </a>
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button asChild variant="outline">
            <a href={links.whatsapp} {...ext}>
              <MessageCircle className="size-4" /> WhatsApp
            </a>
          </Button>
          <Button asChild variant="outline">
            <a href={links.facebook} {...ext}>
              <Facebook className="size-4" /> Facebook
            </a>
          </Button>
          <Button asChild variant="outline">
            <a href={links.telegram} {...ext}>
              <Send className="size-4" /> Telegram
            </a>
          </Button>
          <Button asChild variant="outline">
            <a href={links.email}>
              <Mail className="size-4" /> Email
            </a>
          </Button>
          <Button variant="outline" onClick={() => copy(links.instagramBio, "Instagram bio link")}>
            <Instagram className="size-4" /> Instagram bio
          </Button>
          {typeof navigator !== "undefined" && "share" in navigator ? (
            <Button variant="outline" onClick={nativeShare}>
              <Share2 className="size-4" /> More…
            </Button>
          ) : (
            <Button variant="outline" onClick={() => copy(shopUrl, "Shop link")}>
              <Copy className="size-4" /> Copy link
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
