#!/bin/zsh
# One-time setup of the auto-edit worker on this Mac.
#   ./setup.sh            check tools, create the Whisper venv
#   ./setup.sh install    also start the worker in the background (launchd, starts with the Mac)
#   ./setup.sh uninstall  stop and remove the background worker
set -e
HERE=${0:A:h}
LABEL=com.krileo.autoedit
PLIST=~/Library/LaunchAgents/$LABEL.plist

if [[ $1 == uninstall ]]; then
  launchctl bootout gui/$UID/$LABEL 2>/dev/null || true
  rm -f $PLIST
  echo "Worker gestoppt und entfernt."
  exit 0
fi

ok() { print -P "%F{green}✓%f $1" }
bad() { print -P "%F{red}✗%f $1"; MISSING=1 }
MISSING=0
command -v ffmpeg >/dev/null && ok ffmpeg || bad "ffmpeg fehlt: brew install ffmpeg"
command -v node >/dev/null && ok node || bad "node fehlt: brew install node"
[[ -x "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" ]] && ok Chrome || bad "Google Chrome fehlt"
CLAUDE=$(command -v claude || ls ~/.local/bin/claude 2>/dev/null || true)
[[ -n $CLAUDE ]] && ok "Claude Code CLI ($CLAUDE)" || bad "Claude Code CLI fehlt: curl -fsSL https://claude.ai/install.sh | bash   danach einmal 'claude' starten und anmelden"
[[ -f $HERE/../../.env.local ]] && ok ".env.local" || bad ".env.local der Webapp fehlt"

if [[ ! -x $HERE/.venv/bin/python ]]; then
  echo "Lege Whisper-Umgebung an …"
  python3 -m venv $HERE/.venv
  $HERE/.venv/bin/pip install -q --upgrade pip
  $HERE/.venv/bin/pip install -q mlx-whisper
fi
$HERE/.venv/bin/python -c "import mlx_whisper" && ok "Whisper (mlx)" || bad "mlx-whisper ließ sich nicht installieren"

[[ $MISSING == 1 ]] && { echo "\nBitte erst das Fehlende installieren."; exit 1 }

if [[ $1 == install ]]; then
  mkdir -p ~/KrileoAutoEdit
  cat > $PLIST <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>$(command -v node)</string><string>$HERE/worker.mjs</string></array>
  <key>WorkingDirectory</key><string>$HERE</string>
  <key>EnvironmentVariables</key><dict>
    <key>PATH</key><string>${CLAUDE:h}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
    <key>CLAUDE_BIN</key><string>$CLAUDE</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$HOME/KrileoAutoEdit/worker.log</string>
  <key>StandardErrorPath</key><string>$HOME/KrileoAutoEdit/worker.log</string>
</dict></plist>
PL
  launchctl bootout gui/$UID/$LABEL 2>/dev/null || true
  launchctl bootstrap gui/$UID $PLIST
  ok "Worker läuft im Hintergrund. Log: ~/KrileoAutoEdit/worker.log"
fi
