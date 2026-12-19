#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
unset OPENROUTER_API_KEY COTI_EVAL
command -v codex >/dev/null
command -v pnpm >/dev/null
codex login status
if [[ ${1:-} == --check ]]; then
  codex exec --approve-for-me --help >/dev/null
  test -s docs/coti-noche.md
  echo "Preparado. Sin iniciar el agente."
  exit 0
fi
base="${XDG_STATE_HOME:-$HOME/.local/state}/lamula-process"
mkdir -p "$base"
run=$(mktemp -d "$base/coti-$(date +%Y%m%d-%H%M%S)-XXXXXX")
printf '%s\n' "$run" > "$base/ultima-noche"
echo "Registro en $run"
git status --short > "$run/inicio.txt"
trap 'printf "%s\n" "$?" > "$run/salida"' EXIT
timeout --signal=TERM --kill-after=1m 8h codex exec --approve-for-me \
  -o "$run/resumen.md" - < docs/coti-noche.md 2>&1 | tee "$run/registro.log"
