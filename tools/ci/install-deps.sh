#!/bin/bash
# Installs backend and frontend dependencies, unless the restored CircleCI deps cache already holds
# exactly the ones this checkout asks for.
#
# The checksum file passed in is the one used for the cache key. It covers the lockfiles, both
# package.json files (which pin the Node version) and the Yarn config. The marker is written only
# after a full install, so a match means `yarn install --immutable` has already passed on the same
# inputs. A partial cache from an older key has a different marker and gets a normal install.
set -euo pipefail

cd "$(dirname "$0")/../.."

checksum_file="${1:?Usage: install-deps.sh <checksum file>}"
marker="node_modules/.ci-deps-checksum"
expected="$(sha256sum "${checksum_file}" | cut -d ' ' -f 1)"

if [[ -d frontend/node_modules && -f "${marker}" && "$(cat "${marker}")" == "${expected}" ]]; then
  echo "Dependencies restored from cache are up to date. Skipping install."
  exit 0
fi

echo "No exact cached dependencies found. Installing."
rm -f "${marker}"

# print the yarn version and cache dir for debugging purposes
yarn --version
yarn config get cacheFolder
# Yarn 4 cannot run package scripts (e.g. `yarn deps`) before node_modules exists,
# so install directly.
yarn install --immutable
yarn --cwd frontend install --immutable

echo "${expected}" > "${marker}"
