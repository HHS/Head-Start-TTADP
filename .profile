# shellcheck shell=bash
# Cloud Foundry sources this file before starting each process or task (HOME is the app root).
# Put the relocatable `yarn` first on PATH; see bin/cf-runtime/yarn for why.
export PATH="${HOME}/bin/cf-runtime:${PATH}"
