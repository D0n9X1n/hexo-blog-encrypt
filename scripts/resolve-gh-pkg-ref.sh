#!/usr/bin/env bash
# Print the package version only after the literal tag, checkout and event agree.
set -euo pipefail
export LC_ALL=C
die() { echo "$1" >&2; exit 1; }

tag=${INPUT_TAG:-${EVENT_REF#refs/tags/}}
[[ $tag =~ ^v[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ && $EVENT_REF == "refs/tags/$tag" ]] ||
  die 'Expected a release tag matching the event ref.'
commit=$(git rev-parse --verify "refs/tags/${tag}^{commit}")
head=$(git rev-parse --verify HEAD)
[[ $commit == "$EVENT_SHA" && $head == "$EVENT_SHA" ]] ||
  die 'Tag and checkout must both match the event commit.'
version=${tag#v}
node -e 'process.exit(require("./package.json").version === process.argv[1] ? 0 : 1)' "$version" ||
  die 'Package version does not match the release tag.'
printf '%s\n' "$version"
