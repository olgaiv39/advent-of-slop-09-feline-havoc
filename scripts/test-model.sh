#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

# The pinned Node runs TypeScript directly. TSC enables a local fallback for
# older hosts that already have a compatible TypeScript compiler.
if [ -n "${TSC:-}" ]; then
  output=$(mktemp -d)
  trap 'rm -rf "$output"' EXIT
  printf '%s\n' '{"type":"module"}' > "$output/package.json"
  "$TSC" --target ES2022 --module ESNext --moduleResolution bundler \
    --rewriteRelativeImportExtensions --strict --noUncheckedIndexedAccess \
    --outDir "$output" src/save.ts src/simulation.ts
  OLAF_MODEL_DIR="$output" node --test tests/save.test.mjs tests/simulation.test.mjs
else
  node --test tests/save.test.mjs tests/simulation.test.mjs
fi
