#!/usr/bin/env bash
# Package both Jellyfin builds: <output-dir>/cinepersona-jellyfin-<version>.zip
# x.y.z.0 = net8.0 for Jellyfin 10.10, x.y.z.1 = net9.0 for Jellyfin 10.11 and later.
set -euo pipefail
cd "$(dirname "$0")/.."
out="${1:?usage: package-jellyfin.sh <output-dir>}"
mkdir -p "$out"
out="$(cd "$out" && pwd)"
project=jellyfin/Jellyfin.Plugin.CinePersona
base="$(jq -r .version jellyfin/meta.json)"
base="${base%.*}"

package() { # <framework> <version> <targetAbi>
  local stage
  stage="$(mktemp -d)"
  grep -q "<Version>$2</Version>" "$project/Jellyfin.Plugin.CinePersona.csproj" || {
    echo "csproj has no build with version $2" >&2
    exit 1
  }
  cp "$project/bin/Release/$1/Jellyfin.Plugin.CinePersona.dll" "$stage/"
  jq --arg v "$2" --arg abi "$3" '.version = $v | .targetAbi = $abi' jellyfin/meta.json > "$stage/meta.json"
  rm -f "$out/cinepersona-jellyfin-$2.zip"
  (cd "$stage" && zip -q -X -r "$out/cinepersona-jellyfin-$2.zip" .)
  rm -rf "$stage"
  echo "cinepersona-jellyfin-$2.zip targetAbi $3"
}

package net8.0 "$base.0" 10.10.0.0
package net9.0 "$base.1" 10.11.0.0
