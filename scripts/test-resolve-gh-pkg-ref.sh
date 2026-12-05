#!/usr/bin/env bash
# Exercise only local refs; no checkout of workflow input and no registry access.
set -euo pipefail
helper="$(cd "$(dirname "$0")" && pwd)/resolve-gh-pkg-ref.sh"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/hbe-ref.XXXXXXXX")
trap 'rm -rf "$tmp"' EXIT
export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null
cd "$tmp"
git init -q
git config user.name 'Release test'
git config user.email 'test@example.invalid'
printf '{"version":"4.2.0-rc.1"}\n' > package.json
git add package.json
git commit -qm release
tag=v4.2.0-rc.1
ref="refs/tags/$tag"
git tag -a "$tag" -m release
sha=$(git rev-parse HEAD)

resolve() {
  INPUT_TAG=$1 EVENT_REF=$2 EVENT_SHA=$3 bash "$helper" >stdout 2>stderr
}
accept() {
  resolve "$@" || { cat stderr >&2; exit 1; }
  printf '%s\n' '4.2.0-rc.1' | cmp - stdout
}
reject() {
  local label=$1
  shift
  if resolve "$@" || [[ -s stdout || ! -s stderr ]]; then
    echo "Expected a diagnostic and no version for $label" >&2
    exit 1
  fi
}

accept '' "$ref" "$sha"
accept "$tag" "$ref" "$sha"
reject branch "$tag" refs/heads/main "$sha"
reject 'no event ref' "$tag" '' "$sha"
reject 'no such tag' '' refs/tags/v9.9.9 "$sha"
reject 'different input' v4.1.0 "$ref" "$sha"
reject 'invalid syntax' '' refs/tags/v4.2 "$sha"
reject delimiter 'v4.2.0;extra' 'refs/tags/v4.2.0;extra' "$sha"
reject 'missing event SHA' '' "$ref" ''
reject 'tag object instead of commit' '' "$ref" "$(git rev-parse "$ref")"
git tag v4.2.1
reject 'package version mismatch' '' refs/tags/v4.2.1 "$sha"
git commit --allow-empty -qm next
reject 'wrong HEAD' '' "$ref" "$sha"
reject 'tag not at event commit' '' "$ref" "$(git rev-parse HEAD)"
printf '%s\n' 'Release identity checks passed.'
