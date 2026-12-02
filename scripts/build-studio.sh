#!/usr/bin/env bash
# Builds one of the open-source web apps (WebAssembly) into a static folder.
#   usage: scripts/build-studio.sh <source-dir> <repo-name> <out-dir>
# Used by .github/workflows/studios.yml. The apps use either Trunk (apps/<repo>-web/Trunk.toml)
# or their own `cargo xtask web`; both end in a plain static folder.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
SRC=$(cd "$1" && pwd); REPO=$2; OUT=$3
mkdir -p "$OUT"; OUT=$(cd "$OUT" && pwd)
cd "$SRC"

# Shootcut identity: names, colours, logos and community links are replaced in the sources before compiling
python3 -m pip install --quiet pillow 2>/dev/null || pip install --quiet --break-system-packages pillow || true
python3 "$HERE/patch-studio.py" source "$SRC" "$REPO"

# Fonts: the web builds have no system fonts, so without these the apps show boxes for Arabic.
# craft-fonts (open-licence fonts, a build input only) is cloned and the build.rs filters (patched above)
# let the Arabic face into the wasm.
FONTS=$(mktemp -d)
git clone --quiet --depth 1 https://github.com/storytold/craft-fonts "$FONTS" && export CRAFT_FONTS_DIR="$FONTS" \
  || echo "warning: craft-fonts not available; the app will have no Arabic font" >&2

# TextureCraft takes its UI translations (including Arabic) from the shared craft-i18n catalogs, a build input only
if [ "$REPO" = "texturecraft" ] || [ "$REPO" = "anicraft" ]; then
  I18N=$(mktemp -d)
  git clone --quiet --depth 1 https://github.com/storytold/craft-i18n "$I18N" && export CRAFT_I18N_DIR="$I18N" \
    || echo "warning: craft-i18n not available; the app will be English only" >&2
  # Shoot Motion has no Arabic catalog upstream: Shootcut's own (scripts/studio-patches/anicraft/ar.tsv) goes in beside the shared one
  if [ "$REPO" = "anicraft" ] && [ -f "$HERE/studio-patches/anicraft/ar.tsv" ] && [ -d "$I18N/locales/ar" ]; then
    cp "$HERE/studio-patches/anicraft/ar.tsv" "$I18N/locales/ar/anicraft.tsv"
  fi
  # the shared catalogs name the old apps too: same scrub as the sources, so labels match and no old name shows in any language
  python3 "$HERE/patch-studio.py" catalogs "$I18N"
fi

if [ -f "apps/$REPO-web/Trunk.toml" ]; then
  echo "== $REPO: trunk"
  curl -fsSL https://github.com/trunk-rs/trunk/releases/latest/download/trunk-x86_64-unknown-linux-gnu.tar.gz \
    | tar -xz -C "$HOME/.cargo/bin" trunk
  (cd "apps/$REPO-web" && trunk build --release)
  DIST="$SRC/dist/web"
else
  echo "== $REPO: cargo xtask web"
  V=$(grep -A1 '^name = "wasm-bindgen"$' Cargo.lock | sed -n 's/^version = "\(.*\)"/\1/p' | head -1)
  echo "wasm-bindgen $V"
  T=$(mktemp -d)
  if curl -fsSL "https://github.com/wasm-bindgen/wasm-bindgen/releases/download/$V/wasm-bindgen-$V-x86_64-unknown-linux-musl.tar.gz" | tar -xz -C "$T"; then
    cp "$T"/wasm-bindgen-*/wasm-bindgen "$HOME/.cargo/bin/"
  else
    cargo install wasm-bindgen-cli --version "$V" --locked
  fi
  DIST=""
  if [ "$REPO" = "anicraft" ]; then
    # AniCraft has no xtask: its own script builds web/ (the native guide generator needs system audio libraries, so it is skipped)
    sed -i '/anicraft-cli -- guide/d' scripts/build-web.sh
    bash scripts/build-web.sh
    [ -f web/index.html ] && DIST="$SRC/web"
  else
    cargo xtask web
    for c in target/web/dist target/web-site; do
      [ -f "$c/index.html" ] && DIST="$SRC/$c" && break
    done
  fi
fi

[ -n "${DIST:-}" ] && [ -f "$DIST/index.html" ] || { echo "no index.html found after the build" >&2; exit 1; }
cp -r "$DIST"/. "$OUT"/
python3 "$HERE/patch-studio.py" dist "$OUT" "$REPO"
# PhotoCraft embeds no fonts on the web: it fetches the ones listed in fonts/manifest.txt next to index.html
if [ "$REPO" = "photocraft" ] && [ -n "${CRAFT_FONTS_DIR:-}" ]; then
  mkdir -p "$OUT/fonts/noto-sans-arabic"
  cp "$CRAFT_FONTS_DIR"/fonts/noto-sans-arabic/* "$OUT/fonts/noto-sans-arabic/"
  grep -E '^Noto Sans Arabic \|' "$CRAFT_FONTS_DIR/fonts/manifest.txt" > "$OUT/fonts/manifest.txt"
fi
for f in LICENSE LICENSE-MIT LICENSE-APACHE; do if [ -f "$f" ]; then cp "$f" "$OUT/$f"; fi; done
[ -f NOTICE ] && cp NOTICE "$OUT/NOTICE"
[ -f ATTRIBUTION.md ] && cp ATTRIBUTION.md "$OUT/ATTRIBUTION.md"
WASM=$(find "$OUT" -maxdepth 1 -name '*.wasm' -printf '%s\n' | sort -n | tail -1)
echo "== what is left of the old names in $REPO"; python3 "$HERE/patch-studio.py" report "$OUT" || true
printf '{"repo":"%s","sha":"%s","builtAt":"%s","wasmBytes":%s}\n' \
  "$REPO" "$(git rev-parse HEAD)" "$(date -u +%FT%TZ)" "${WASM:-0}" > "$OUT/build.json"
echo "done: $(du -sh "$OUT" | cut -f1)"
