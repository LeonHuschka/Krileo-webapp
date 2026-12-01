import { Eye, Heart, MessageCircle, Send } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Instagram reel/post or TikTok video URL → the platform's embeddable
 * player URL, or null for anything else.
 */
export function embedUrl(url: string): string | null {
  const ig = url.match(/instagram\.com\/(?:[^/]+\/)?(reel|reels|p)\/([A-Za-z0-9_-]+)/);
  if (ig) return `https://www.instagram.com/${ig[1] === "reels" ? "reel" : ig[1]}/${ig[2]}/embed/`;
  const tt = url.match(/tiktok\.com\/(?:@[^/]+\/video|embed\/v2|v)\/(\d{8,})/);
  if (tt) return `https://www.tiktok.com/embed/v2/${tt[1]}`;
  return null;
}

export function reelPlatform(url: string | null | undefined): "instagram" | "tiktok" | null {
  if (!url) return null;
  if (/instagram\.com/.test(url)) return "instagram";
  if (/tiktok\.com/.test(url)) return "tiktok";
  return null;
}

function fmt(n: number | null | undefined): string {
  if (n === null || n === undefined) return "–";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(".", ",")}M`;
  if (n >= 10_000) return `${Math.round(n / 1000)}K`;
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(".", ",")}K`;
  return String(n);
}

/** Instagram's or TikTok's own player for a public video. */
export function ReelEmbed({
  url,
  title,
  className,
  height = 560,
}: {
  url: string;
  title: string;
  className?: string;
  height?: number;
}) {
  const src = embedUrl(url);
  if (!src) return null;
  return (
    <div className={cn("overflow-hidden rounded-xl bg-white", className)}>
      <iframe
        src={src}
        title={title}
        style={{ height }}
        className="block w-full"
        loading="lazy"
        scrolling="no"
        allow="autoplay; encrypted-media"
      />
    </div>
  );
}

export function ReelStats({
  views,
  likes,
  comments,
  shares,
}: {
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
}) {
  const cells = [
    { icon: <Eye className="h-3.5 w-3.5" />, value: views, label: "Aufrufe" },
    { icon: <Heart className="h-3.5 w-3.5" />, value: likes, label: "Likes" },
    { icon: <MessageCircle className="h-3.5 w-3.5" />, value: comments, label: "Kommentare" },
    { icon: <Send className="h-3.5 w-3.5" />, value: shares, label: "Geteilt" },
  ];
  return (
    <div className="grid grid-cols-4 gap-1 text-center">
      {cells.map((c) => (
        <div key={c.label} className="rounded-lg bg-white/[0.06] px-1 py-1.5" title={c.label}>
          <div className="flex items-center justify-center text-white/50">{c.icon}</div>
          <div className="mt-0.5 text-sm font-semibold tabular-nums">{fmt(c.value)}</div>
        </div>
      ))}
    </div>
  );
}
