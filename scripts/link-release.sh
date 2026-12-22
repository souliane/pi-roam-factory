#!/usr/bin/env bash
# Makes plugins/node_modules, the one development install of the Pi Roam plugins here: the npm tools their package.json
# files name, and the packages of an installed Pi Roam release (`@earendil-works/pi-roam` is not on npm yet).
#
# Usage: scripts/link-release.sh <release folder>    the folder holding the release's `node/` and `node_modules/`
set -euo pipefail

if [[ $# -ne 1 || ! -d "$1/node_modules/@earendil-works/pi-roam" ]]; then
  echo "usage: scripts/link-release.sh <release folder>  (the one holding node_modules/@earendil-works/pi-roam)" >&2
  exit 2
fi
release=$(cd "$1" && pwd -P)
here=$(cd "$(dirname "${BASH_SOURCE[0]}")/../plugins" && pwd -P)
modules="$here/node_modules"

# shellcheck disable=SC2016  # JavaScript, not shell
mapfile -t tools < <(node -e '
  const { readFileSync } = require("node:fs");
  const wanted = new Set();
  for (const file of process.argv.slice(1))
    for (const [name, version] of Object.entries(JSON.parse(readFileSync(file, "utf8")).devDependencies ?? {}))
      if (name !== "@earendil-works/pi-roam") wanted.add(`${name}@${version}`);
  console.log([...wanted].join("\n"));
' "$here"/../package.json "$here"/*/package.json)

rm -rf "$modules"
npm install --prefix "$here" --no-save --no-package-lock --ignore-scripts --no-audit --no-fund "${tools[@]}"

# Pi Roam itself is copied: its page tests import jsdom and Testing Library, found from where Pi Roam really is.
mkdir -p "$modules/@earendil-works"
cp -a "$release/node_modules/@earendil-works/pi-roam" "$modules/@earendil-works/pi-roam"
ln -s ../@earendil-works/pi-roam/dist/pi-roam.js "$modules/.bin/pi-roam"

# A package npm installed stays: a tool's own dependency. Every other one is a link to the release's.
for package in "$release"/node_modules/* "$release"/node_modules/@*/*; do
  name=${package#"$release/node_modules/"}
  [[ $name == @* && $name != */* ]] && continue
  [[ -e "$modules/$name" ]] && continue
  mkdir -p "$(dirname "$modules/$name")"
  ln -s "$package" "$modules/$name"
done
echo "plugins/node_modules is ready, over $release"
