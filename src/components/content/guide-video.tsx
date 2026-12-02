import { ReelEmbed, embedUrl } from "@/components/content/reel";
import { guideEmbed } from "@/lib/content/team-guide";

/** Leon's video at the top of the team guide, whatever service it lives on. */
export function GuideVideo({ url }: { url: string }) {
  const e = guideEmbed(url);
  if (!e) return null;
  if (e.kind === "reel") return embedUrl(e.url) ? <ReelEmbed url={e.url} title="Video von Leon" height={600} /> : null;
  if (e.kind === "file")
    return <video src={e.src} controls playsInline className="mx-auto max-h-[75vh] w-full rounded-3xl bg-black shadow-sm" />;
  return (
    <div className={`mx-auto w-full overflow-hidden rounded-3xl bg-black shadow-sm ${e.portrait ? "aspect-[9/16] max-w-sm" : "aspect-video"}`}>
      <iframe src={e.src} title="Video von Leon" allow="autoplay; encrypted-media; fullscreen" allowFullScreen className="h-full w-full" />
    </div>
  );
}
