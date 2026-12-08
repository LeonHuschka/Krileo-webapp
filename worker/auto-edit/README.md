# Auto-Edit-Worker (Claude schneidet die Reels)

**Läuft in der Cloud:** `.github/workflows/auto-edit.yml` schaut alle 10 Minuten
nach wartenden Schnitten und schneidet sie auf einem GitHub-Runner (kostenlos,
öffentliches Repo). Dafür braucht das Repo diese Secrets (Settings → Secrets and
variables → Actions): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
`GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `ANTHROPIC_API_KEY`,
optional `PEXELS_API_KEY`. Der Mac-Betrieb unten ist die Alternative.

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
