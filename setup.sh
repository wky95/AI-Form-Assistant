#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
[[ "$(uname -sm)" == "Darwin arm64" ]] || { echo 'macOS Apple Silicon required'; exit 1; }
node -e 'if(+process.versions.node.split(".")[0]<24)process.exit(1)'
npm ci --prefer-offline --no-audit --ignore-scripts
mkdir -p dist
printf '%s\n' "$(command -v node)" >dist/node-path
swiftc -module-cache-path "$TMPDIR/afa-modules" scripts/mac.swift -o dist/mac
chmod +x start.sh validate.sh
./validate.sh
if [[ "${1:-}" != "--local" ]]; then
  ./scripts/install-host.sh
  echo "Load unpacked: $PWD/dist/extension"
fi
