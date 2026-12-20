#!/usr/bin/env bash
set -eu
if [[ -z ${OPENROUTER_API_KEY:-} && -r .env ]]; then
  OPENROUTER_API_KEY=$(node -e 'const {parseEnv}=require("node:util"); process.stdout.write(parseEnv(require("node:fs").readFileSync(".env","utf8")).OPENROUTER_API_KEY || "")')
fi
if [[ -z ${OPENROUTER_API_KEY:-} ]]; then
  if [[ ! -t 0 ]]; then
    echo 'Abre una terminal interactiva o configura OPENROUTER_API_KEY.' >&2
    exit 1
  fi
  read -r -s -p 'Clave de OpenRouter (entrada oculta): ' OPENROUTER_API_KEY
  printf '\n'
  if [[ -z $OPENROUTER_API_KEY ]]; then
    echo 'Falta la clave de OpenRouter.' >&2
    exit 1
  fi
fi
export OPENROUTER_API_KEY
if [[ ${1:-} == eval ]]; then
  echo 'Evaluando hasta seis ejemplos en OpenRouter…'
  export COTI_EVAL=1
  exec pnpm exec vitest run src/lib/application/cotiServer.spec.ts --reporter=verbose --bail=1
fi
exec pnpm dev --host localhost
