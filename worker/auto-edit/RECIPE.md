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

## House style (Leon's reference cut, binding)

Calm, but never boring. Between a plain talking head (too dull) and a
TikTok-style edit with constant effects (too wild).

- **Base shot:** she stays in the original wide shot. No punch-in zooms,
  no flashes, no whooshes, no shakes. At most about 3 hard cuts in total
  (take changes, dropping a fluff or a repeated sentence).
- **Captions:** word by word in sync with her speech, white bold Montserrat
  with a thin dark outline, no box, centred at chest height (class `.cap`,
  top 1130 px; move it if it covers her face or a sticker). Group words into
  short phrases (2–7 words, max two lines); a phrase disappears when the
  next one starts. Keep her wording; fix obvious transcription errors.
  Numbers as digits ("129 Euro").
- **Stickers:** small visual support over the wide shot, popping in on the
  matching word (scale 0.9→1 in ~0.14 s plus a quick fade): round photo
  stickers (`.circ`), a slightly tilted photo card (`.card`), check / cross
  badges, a green/gold price badge (`.price`). Place them in the upper half,
  left/right of her head, never over her face or the wall logo. 3–7
  stickers per reel. Each sticker stays until its topic ends.
- **One full-screen B-roll** (~2–3 s) for the moment that benefits most
  (what she explains, the treatment itself, the "picture" she paints).
  Her audio continues underneath.
- **Colour:** mild warmth only (`colortemperature=temperature=5800:mix=0.4`).
- **End:** the green butterfly endcard `assets/endcard.png` for 1.5 s with a
  0.2 s fade-in and the singing bowl `assets/bowl.wav` (volume ~0.7).
- **Sound:** speech cleaned (`afftdn=nf=-35,highpass=f=80`), `loudnorm I=-14:TP=-1.5:LRA=8`.
  If a colleague asks a question off camera, even out the levels per segment.
- **Length:** as short as the content allows, usually 10–30 s. Cut dead air
  at the start and end (start on her first word, max ~0.15 s before).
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
   are a complete, approved example (Reel 2, Maria, Glühwein) to copy from.
6. **Check** before you stop:
   - Contact sheet of ~8 frames (`ffmpeg ... tile=8x1`) and look at it: captions
     readable, nothing over her face, stickers where planned, endcard there.
   - `ffprobe`: 1080x1920, audio present, duration as planned.
   - Lip sync after every cut (audio and video trimmed at the same times).
   Fix what is off, then write `summary.txt`.

## Revisions (version 2+)

Start from the previous version's folder: copy `v<prev>/` to `v<N>/` (without
`out/`), apply exactly the reviewer's change requests from `JOB.md`, keep
everything else as it was, rebuild, check, and say in `summary.txt` what you
changed. If a request breaks a rule above, do the closest allowed thing and
say so in the summary.
