#!/usr/bin/env bash
# Run against a built nginx image or a deployed frontend. Requires curl with Brotli.
set -euo pipefail
base=${1:?Pass a frontend URL}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

check() {
  local path=$1 accept=$2 expected=$3
  curl -fsS --compressed -H "Accept-Encoding: $accept" -D "$tmp/headers" \
    -o "$tmp/body" "${base%/}$path"
  grep -Eiq '^vary:.*accept-encoding' "$tmp/headers"
  if [[ $expected == identity ]]; then
    if grep -iq '^content-encoding:' "$tmp/headers"; then return 1; fi
    cp "$tmp/body" "$tmp/original"
  else
    grep -Eiq "^content-encoding: $expected[[:space:]]*$" "$tmp/headers"
    cmp "$tmp/body" "$tmp/original"
  fi
}

curl -fsS --compressed "${base%/}/" -o "$tmp/index"
styles=$(grep -oE '/?styles-[a-zA-Z0-9_-]+\.css' "$tmp/index" | sort -u)
main=$(grep -oE "main-[a-zA-Z0-9_-]+\.js" "$tmp/index" | sort -u)
for path in / /home /ngsw.json "/$main" "/${styles#/}"; do
  echo "Checking $path"
  check "$path" identity identity
  check "$path" gzip gzip
  check "$path" br br
  check "$path" 'gzip, deflate, br, zstd' br
  check "$path" 'br;q=0, gzip' gzip
done
