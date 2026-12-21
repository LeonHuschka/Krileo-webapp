import { notFound } from "next/navigation";
import { DropZone } from "@/components/content/asset-panel";
import { uploadAccess } from "@/lib/content/final-edit";

export const dynamic = "force-dynamic";
export const metadata = { title: "Final Edit · Krileo", robots: { index: false, follow: false }, referrer: "no-referrer" as const };

export default async function FinalEdit({ params }: { params: { key: string } }) {
  const access = await uploadAccess(params.key);
  if (!access) notFound();
  const { item, client, done, open } = access;
  return (
    <main className="mx-auto max-w-lg space-y-5 p-6 pt-16">
      <p className="text-sm text-violet-300">{client.name} · {item.kind === "story" ? "Story" : "Reel"} · #{item.id.slice(0,8)}</p>
      <h1 className="text-2xl font-semibold">{item.title}</h1>
      {done ? <p className="text-emerald-300">✅ Final Edit hochgeladen</p> : open ? (
        <>
          <DropZone role="final" token={params.key} itemId={item.id} lang="de" label="Final Edit hochladen" />
          <p className="text-sm text-white/60">Ein Video auswählen. Nach dem Upload geht es zur Freigabe. Es wird nichts automatisch veröffentlicht.</p>
        </>
      ) : <p>Der Upload ist geschlossen.</p>}
    </main>
  );
}
