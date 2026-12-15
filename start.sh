#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
NODE="$(cat dist/node-path)"
unset OPENAI_API_KEY OPENAI_PROJECT_ID OPENAI_ORG_ID OPENAI_BASE_URL OPENAI_LOG NODE_OPTIONS
if [[ "${1:-}" == chrome-extension://* ]]; then
 exec "$NODE" src/host.js "$1"
fi
if [[ "${1:-}" == gemini ]]; then
 read -r -p 'Confirm no billing, free quota and Google data terms for 24h (YES): ' ok
 [[ "$ok" == YES ]] || exit 1
 read -rs -p 'Gemini API key: ' value
 echo
 printf '%s' "$value" | "$NODE" src/cli.js gemini
 exit
fi
exec "$NODE" src/cli.js "$@"
