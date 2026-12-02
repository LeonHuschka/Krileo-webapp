import type { ContentClient } from "@/lib/content/types";

/** What the team guide (Leitfaden on her phone) shows, unless Leon changed it. */
export const DEFAULT_TEAM_POINTS = [
  "🦋 Unser Logo ist immer im Bild: Schmetterling-Anstecker oder Logo im Hintergrund",
  "👋 Jedes Video beginnt mit „So Schätzele“",
  "🟩 Was du in die Kamera sagst, sagst du vor der grünen Wand",
  "☀️ Warmes Licht von vorne, nie kühl",
  "🔔 Immer derselbe Schluss: Schmetterling-Endkarte mit Klangschale (macht die Cutterin)",
];

/** Leon's video and the main points, kept in content_clients.brand next to the brand kit. */
export function teamGuide(client: Pick<ContentClient, "brand">): { videoUrl: string | null; points: string[] } {
  const b = (client.brand ?? {}) as Record<string, unknown>;
  const url = typeof b.team_video_url === "string" && b.team_video_url.trim() ? b.team_video_url.trim() : null;
  const points = Array.isArray(b.team_points) ? (b.team_points as unknown[]).filter((p): p is string => typeof p === "string" && !!p.trim()) : [];
  return { videoUrl: url, points: points.length ? points : DEFAULT_TEAM_POINTS };
}

export type GuideEmbed =
  | { kind: "iframe"; src: string; portrait: boolean }
  | { kind: "reel"; url: string }
  | { kind: "file"; src: string };

/** YouTube (also Shorts), Google Drive, Loom, Instagram, TikTok or a plain video file. */
export function guideEmbed(url: string): GuideEmbed | null {
  const yt = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
  if (yt) return { kind: "iframe", src: `https://www.youtube.com/embed/${yt[1]}`, portrait: /shorts\//.test(url) };
  const drive = url.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([A-Za-z0-9_-]{10,})/);
  if (drive) return { kind: "iframe", src: `https://drive.google.com/file/d/${drive[1]}/preview`, portrait: true };
  const loom = url.match(/loom\.com\/(?:share|embed)\/([a-f0-9]{16,})/);
  if (loom) return { kind: "iframe", src: `https://www.loom.com/embed/${loom[1]}`, portrait: false };
  if (/instagram\.com|tiktok\.com/.test(url)) return { kind: "reel", url };
  if (/^https:\/\/\S+\.(mp4|mov|webm)(\?\S*)?$/i.test(url)) return { kind: "file", src: url };
  return null;
}
