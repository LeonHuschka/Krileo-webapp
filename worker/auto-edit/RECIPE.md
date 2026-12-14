# Auto-edit recipe: Balance Oase reels

You cut one Instagram reel (or story) from the raw takes a team member
filmed. Nobody answers questions: decide yourself and finish. The result
must be postable as-is, so check it before you stop.

## What you get (in the job folder, your working directory)

- `JOB.md`: title, who filmed it, what she was asked to film, the editor notes,
  and for a new version the reviewer's change requests.
- `raw/`: the raw takes (`.mov`/`.mp4`, often 576x1024 or 1080x1920, sometimes several takes).
- For version 2 and later: `v<previous>/`, the previous version's whole work
  folder (transcript, overlays, build script, `out/final.mp4`).

## What you deliver

- `v<N>/out/final.mp4`: 1080x1920, 30 fps, H.264 (yuv420p, crf ~19), AAC 192k, `+faststart`.
- `v<N>/out/summary.txt`: one or two short **German** sentences for the reviewer:
  what the reel does, or for a revision what you changed. No markdown.

Work inside `v<N>/` (create subfolders as you like). Never touch `raw/`.
Before you look at any image (stock photo, frame, contact sheet), shrink a copy to at
most 640 px on the long side and read that copy: large images make the run fail.
Never print the transcript, the brief or other job text in your final answer:
the run log may be public. Your final answer is one line: done or the reason it failed.

## House style: the CapCut look (binding, Leon 14.12.)

The reel must look like a team member cut it herself on the phone in CapCut:
personal, quick, a bit imperfect. **Never** like a corporate template or a
slide deck. If it looks "designed", it is wrong.

Never put in (even if JOB.md's editor notes ask for it):
- no text band / title bar / hook band, no coloured text boxes or panels
- no name or niche label ("Maria / Zähne"), no series label
- no lower thirds, no logos added by you, no frames or vignettes
Turn a hook text from the notes into the **first caption phrase** (or a sticker),
never into a band. The wall logo in the shot and the endcard are enough branding.

- **Base shot:** her original shot, no animated zooms, no flashes, whooshes or
  shakes. If she is filmed head to toe, crop in once for the whole reel
  (static, about 1.15–1.35x, from mid-thigh or hips up, head in the upper
  third, the wall logo stays in frame). Hard jump cuts are fine and wanted:
  cut every fluff, repeat and "ähm"; a visible jump cut looks real.
- **Length:** only the core, usually **10–16 s**. Drop side remarks and
  secondary sentences (e.g. "manche spüren danach ein Ziehen …") when the point
  works without them. Start on her first word (max ~0.15 s before).
- **Captions (CapCut auto-caption look):** whole short phrases of **3–6
  words**, the phrase appears at once with her speech and stays until the next
  phrase starts (NOT word by word, never a single word on its own unless she
  says only one word). Class `.cap`: plain white, semi-bold, soft shadow, no
  outline box, at chest height (top ~1150 px, move it if it covers her face or a
  sticker). Casual: her exact words, lowercase except nouns/names, no full stop
  at the end, question mark only for real questions. Numbers as digits.
- **Stickers (the fun part, 3–6 per reel):** bigger and cheekier than "clean
  design", like stickers from the CapCut library, each popping in on its word
  (scale 0.6→1.08→1 in ~0.2 s), allowed to sit slightly tilted (−12°…+12°) and
  to overlap the frame edge a little. Upper half, left/right of her head, never
  over her face. Use:
  - `.emo` big emoji stickers with a white cut-out edge (🤔 😬 ✨ 🦷 ❄️ 🎄 💸 ❓ ✅ ❌ …), size 160–260 px
  - `.qq` a hand-made looking "??" or "!!" in white with a dark edge
  - `.photo` a real photo (Pexels or a frame from her raw takes) with a thick
    white border, tilted, like a printed photo stuck on
  - `.cut` a cut-out object (PNG with transparent background, e.g. a tooth, a
    product, a mug) with a white sticker edge
  - `.ok` / `.no` badges next to a photo for "yes / not like this"
- **One full-screen B-roll** (~2–3 s), preferably a close detail (the device,
  hands, the product, the treatment) from her raw takes; stock only if nothing
  fits. Her audio continues underneath.
- **Colour:** mild warmth only (`colortemperature=temperature=5800:mix=0.4`).
- **End:** the green butterfly endcard `assets/endcard.png` for 1.5 s with a
  0.2 s fade-in and the singing bowl `assets/bowl.wav` (volume ~0.7).
- **Sound:** speech cleaned (`afftdn=nf=-35,highpass=f=80`), `loudnorm I=-14:TP=-1.5:LRA=8`.
  If a colleague asks a question off camera, even out the levels per segment.
- She opens with "So Schätzele" when she said it: keep it.

## Rules that are never broken

- No photos of real, recognisable people from the internet (celebrities,
  influencers): right to one's own image. Use stock with unknown models,
  objects, hands, or drawn icons.
- No AI-generated people.
- No health or healing promises in on-screen text (Heilmittelwerbegesetz):
  no "heilt", "garantiert", "wirkt gegen …". Her spoken words stay as they
  are, but do not underline a claim with a sticker.
- Stock only from Pexels (free for commercial use, no credit needed). Write the
  IDs you used into `v<N>/out/sources.txt`.
- No logo or watermark of other brands. No music with copyright: only her voice
  and the bowl.

## Pipeline (tools are in this recipe's folder)

1. **Transcribe** with word timestamps (`$WHISPER_PYTHON` is the Python with
   Whisper installed; on the Mac `<recipe>/.venv/bin/python`):
   `$WHISPER_PYTHON <recipe>/tools/transcribe.py raw v<N>/transcript.json "Balance Oase, Metzingen, <names and terms from JOB.md>"`
   Read the text, pick the best take(s), decide the cut list.
2. **Plan** the reel in `v<N>/plan.md` (5–15 lines): segments with in/out
   times, the B-roll moment, each sticker with its trigger word and time,
   caption phrases. Times on the output timeline.
3. **Stock:** find fitting Pexels photos/videos. With `PEXELS_API_KEY` set,
   use the API (`curl -H "Authorization: $PEXELS_API_KEY" "https://api.pexels.com/v1/search?query=...&orientation=portrait"`,
   videos: `https://api.pexels.com/videos/search?...`). Without a key, find IDs with
   web search (`site:pexels.com <query>`). Downloads:
   photo `https://images.pexels.com/photos/<id>/pexels-photo-<id>.jpeg?auto=compress&cs=tinysrgb&w=900`,
   video `https://www.pexels.com/download/video/<id>/` (follow redirects).
   Look at every image you download (Read the file) before you use it.
4. **Overlays:** write one HTML fragment per sticker and per caption state into
   `v<N>/ov/` and render them with `python3 <recipe>/tools/overlay.py v<N>/ov`.
   Fragments use the house classes (see the CSS in `tools/overlay.py`; `{{CHECK}}`
   and `{{CROSS}}` insert the icons). Put the images next to the HTML.
5. **Build** with ffmpeg in one script (`v<N>/build.py`): trim the segments
   (cut points on the 1/30 s frame grid so lip sync stays), scale to 1080x1920,
   concat, overlay stickers and captions with their time windows, mix audio,
   append the endcard. `examples/reel2_build.py` + `examples/reel2_overlays.py`
   show the build mechanics (trim, concat, overlay timing, endcard) to copy
   from. Their LOOK is outdated (word-by-word captions, small neat stickers):
   follow the house style above, not the example's look.
6. **Check** before you stop:
   - Contact sheet of ~8 frames (`ffmpeg ... tile=8x1`) and look at it: captions
     readable, nothing over her face, stickers where planned, endcard there.
     Ask yourself: would this pass as cut in CapCut by her? Any band, label or
     box on screen means it fails: remove it and rebuild.
   - `ffprobe`: 1080x1920, audio present, duration as planned.
   - Lip sync after every cut (audio and video trimmed at the same times).
   Fix what is off, then write `summary.txt`.

## Revisions (version 2+)

If the change request says **"Komplett neu im aktuellen Hausstil"**, ignore the
previous version and cut from scratch by this recipe. Otherwise start from the previous version's folder: copy `v<prev>/` to `v<N>/` (without
`out/`), apply exactly the reviewer's change requests from `JOB.md`, keep
everything else as it was, rebuild, check, and say in `summary.txt` what you
changed. If a request breaks a rule above, do the closest allowed thing and
say so in the summary.
