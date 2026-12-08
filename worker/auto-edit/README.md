# Auto-Edit-Worker (Claude schneidet die Reels)

Ablauf: Das Team lädt die Rohvideos hoch → die Webapp legt einen Auftrag an
(`content_edits`, Status `wartet`) → dieser Worker auf Leons Mac holt ihn ab,
lässt Claude Code nach `RECIPE.md` schneiden und lädt das fertige Video in den
Drive-Ordner des Videos → in der Webapp unter **Editing → Fertig** erscheint es
mit „Wartet auf Approve“. Approve → Fertige Schnitte + Vault. Änderungen →
neue Version mit den Edit Notes.

Einrichten (einmal):

    ./setup.sh            # prüft ffmpeg, Chrome, Claude Code, legt Whisper an
    ./setup.sh install    # startet den Worker im Hintergrund (auch nach Neustart)

Der Mac muss an sein (Deckel zu = Ruhezustand = kein Schnitt). Optional
`PEXELS_API_KEY=…` in `.env.local` für bessere Stock-Suche.

Von Hand: `node worker.mjs --once` (ein Auftrag), Log in `~/KrileoAutoEdit/worker.log`,
pro Video ein Ordner `~/KrileoAutoEdit/<item-id>/` mit `raw/`, `v1/`, `v2/` … und `claude.log`.
