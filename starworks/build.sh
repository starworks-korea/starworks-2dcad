#!/bin/sh
# 결과: dist/site  (trunk, wasm-bindgen 이 PATH 에 있어야 함)
set -eu
cd "$(dirname "$0")/.."
KO="locales/ko-KR/opencadstudio.ftl locales/ko-KR/command-summaries.txt"
restore() { git update-index --no-assume-unchanged $KO; git checkout -q -- locales/ko-KR; }
trap restore EXIT
python3 starworks/apply_ko.py
git update-index --assume-unchanged $KO
rm -rf dist/site
trunk build --locked --release --public-url "${PUBLIC_URL:-/starworks-2dcad/}" --dist dist/site --html-output index.html web-app.html
hash=$(find dist/site -type f ! -name sw.js -print0 | sort -z | xargs -0 sha256sum | sha256sum | cut -c 1-12)
sed -i "s/^const CACHE_VERSION = \"[^\"]*\";/const CACHE_VERSION = \"$hash\";/" dist/site/sw.js
grep -q "\"$hash\"" dist/site/sw.js
printf '{"upstream":"%s","commit":"%s"}\n' "$(cat starworks/UPSTREAM)" "$(git rev-parse HEAD)" > dist/site/release.json
echo '[]' > dist/site/supporters.json
touch dist/.nojekyll
du -sh dist/site
