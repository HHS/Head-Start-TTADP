# Dev Setup

## Local Docker Setup

### Prerequisites

1. Install Docker Desktop (or Docker Engine + Compose v2).
2. Install Node using the version in `.nvmrc` (`24.22.3`).
3. Install a global `yarn` command for that Node version: `npm install -g yarn@1.22.22`. The repository pins Yarn 4 (`packageManager: yarn@4.18.1`) and commits that release under `.yarn/releases/`; `yarnPath` in `.yarnrc.yml` makes the global `yarn` hand off to it, so `yarn --version` in the repository prints `4.18.1`.
4. Install [Taskfile](https://taskfile.dev/) for advanced workflows.
5. Copy `.env.example` to `.env` and set required values (notably `AUTH_CLIENT_ID`).
6. Set `FONTAWESOME_NPM_AUTH_TOKEN` in your shell before installing frontend dependencies. `.yarnrc.yml` reads it to authenticate to the FontAwesome Pro registry; without it, the frontend install fails with `YN0041: Invalid authentication`.
7. Confirm the tools are available (`task`, `node`, `yarn`, `docker`).

> **nvm gotcha:** Global packages (including Yarn) are installed per Node version and do not carry over when you switch versions. If `yarn` reports "command not found" after switching Node versions, reinstall it for the active version with `npm install -g yarn@1.22.22`, or copy globals when installing a new version via `nvm install <version> --reinstall-packages-from=current`.

### Primary Workflows

- Install frontend and backend dependencies: `yarn deps`
- Build frontend/backend code: `yarn build`
- On first startup, when switching branches, or after significant changes: `yarn docker:refresh`
  - This will rebuild code and images, run migrations/reseed the DB
- Start core stack (`frontend`, `backend`, `db`, `redis`): `yarn docker:start`
- Start full stack (adds `worker`, `minio`, `mailpit`, `testingonly`): `yarn docker:start:full` — set `SMTP_HOST=mailpit` in `.env` when using this profile for email testing
  - A `minio-init` job creates the bucket named by `S3_BUCKET` in `.env` automatically; the MinIO console is at http://localhost:9001
- Tail logs: `yarn docker:logs`
- Open backend shell: `yarn docker:shell:backend`
- Open frontend shell: `yarn docker:shell:frontend`
- Stop stack: `yarn docker:stop`
- Rebuild and restart stack: `yarn docker:refresh`
- Reset Docker resources for this repo: `yarn docker:reset`

Once the stack is running, open `http://localhost:3000`.
For testing commands, see [testing](./testing.md).

### Docker Compose Design

Local Docker development uses [`docker/compose/docker-compose.yml`](../../docker/compose/docker-compose.yml).
The baseline/dev services have no profile and start by default.
Additional services use the `fullstack` profile and are included by `yarn docker:start:full`. For local email testing with that profile, set `SMTP_HOST=mailpit` in `.env`.
Dynamic security scan uses [`docker/compose/dss.yml`](../../docker/compose/dss.yml) via `yarn docker:dss`.

The Docker stack uses bind mounts for source code and named volumes for dependencies/cache (for example `backend-node-modules`, `backend-yarn-cache`) to speed up rebuilds.

If you need internals, Yarn `docker:*` scripts are wrappers around Taskfile commands.

### Biome

This repo uses [Biome](https://biomejs.dev/) for linting.
Configuration is in [`biome.json`](../../biome.json)
- Run lint on all files: `yarn lint`
- Apply auto-fixes and auto-formatting: `yarn lint:fix`

### ShellCheck

This repo uses [ShellCheck](https://www.shellcheck.net/) for tracked Bash scripts, including `.sh` files and extensionless files with a Bash shebang. Generated, vendor, and dependency paths are excluded. The project command fails on ShellCheck warnings and errors.
- Install ShellCheck locally: `brew install shellcheck` on macOS, or use your package manager's `shellcheck` package.
- Run Bash lint: `yarn lint:shell`

If you use VS Code, install the `Biome` extension so diagnostics and safe fixes show up in the editor. After installing it, enable Biome for this workspace if VS Code prompts you to choose a formatter or code action provider.

## AI Coding Agents

Project instructions for coding agents live in [`AGENTS.md`](../../AGENTS.md). Reusable workflows live in [`.github/skills/`](../../.github/skills/), with a `SKILL.md` file describing when and how to use each skill.

### Codex skill discovery

Codex automatically discovers repository skills in `.agents/skills` and supports symlinked skill folders. To make the existing `.github/skills` workflows discoverable without copying them, run these commands once from the repository root, provided `.agents/skills` does not already exist:

```sh
mkdir -p .agents
ln -s ../.github/skills .agents/skills
```

Keep editing skills in `.github/skills`; the symlink exposes the same files to Codex. If the skills do not appear, restart Codex. In Codex CLI or the IDE extension, use `/skills` or type `$` to select a skill. See the [official Codex skills documentation](https://learn.chatgpt.com/docs/build-skills#where-codex-loads-local-skills).

## Dependency Security

CI runs `yarn deps:audit` against all backend dependencies and the frontend's production dependencies. The backend audit includes devDependencies because cloud.gov installs them with Yarn 4, which has no production-only install, so they ship in the deployed app. The frontend ships only its built bundle.

Dependabot checks the root and frontend packages each Monday. Production and development minor or patch updates are combined into one grouped pull request per package location when updates are available. Scheduled major version updates are ignored to limit pull request volume. Major security findings remain visible through GitHub alerts and the Slack digest and are handled as planned engineering work with broader regression testing.

When a vulnerability can be resolved with a minor or patch update, review the Dependabot pull request and verify the normal CI suite. If remediation requires a major update, create planned engineering work, review the migration guidance, and run tests for the affected behavior before merging. Continue tracking the finding through the GitHub alert and Slack digest until it is resolved.

`yarn deps:audit` runs `tools/run-yarn-audit.js --environment all` in the repository root and `tools/run-yarn-audit.js` in `frontend/`. The script runs `yarn npm audit --recursive --environment <all|production> --no-deprecations --severity low --json` (production when `--environment` is not given) and fails on any advisory that is not listed in that package's `yarn-audit-known-issues` file. Entries are matched by advisory (GHSA ID), package, and installed version, so a new advisory for an already-listed package version still fails. The script also fails when the audit itself fails (for example, a registry or network error) instead of treating empty output as a clean result.

If a finding cannot be fixed immediately, assess whether it is reachable and document the temporary exception in the applicable `yarn-audit-known-issues` file by adding that advisory's line from the `yarn npm audit` output above. Then run `yarn security:sca:baseline` and `yarn security:sca:pending` so the SCA baselines and `security/dependencies/pending-observations.json` record it (see [security/README.md](../../security/README.md)). Do not baseline a finding solely to make CI pass; remove the exception after remediation.

## Precommit hooks

Our CI will fail if code is committed that does not pass Biome linting. This repo includes a pre-commit hook in `.githooks/pre-commit`.

Besides running Biome on staged files, the hook runs two safety checks that CI also runs, so problems are caught before a commit or PR:
- **Data file guard** (`tools/validate-data-file-guard.js --staged`): blocks staged HSES data extracts and staff email addresses in data files (`.csv`, `.xml`, `.tsv`).
- **Secret-printing check** (`tools/checkSecretPrinting.js`): blocks scripts and the CircleCI config that print the environment or secret values, because CircleCI logs are public. It runs when files under `automation/`, `bin/` or the CircleCI config are staged. See [Secret-Printing Check](./circle-ci.md#secret-printing-check).

The hook runs both checks last, after Biome has formatted and re-staged your files, and both read the git index (what will be committed), not the working tree. So an unstaged edit or an unstaged exception can't change the result, but an edit to a staged file is pulled into the index by the hook's re-staging and is checked. If a check blocks the commit, run `git restore --staged <file>` for the files it names.

Neither check prints the offending text. The hook is a convenience: CI is the enforced check, and `git commit --no-verify` skips the hook but not CI.

If you are not using custom hooks:
1. `chmod 755 .githooks/pre-commit`
2. `git config core.hooksPath .githooks`

## Import Production Data

Make sure you have access to cloud.gov spaces and required credentials.

On macOS:
1. Install cloud foundry cli: `brew install cloudfoundry/tap/cf-cli@8`
2. `cf login -a api.fr.cloud.gov --sso`
3. `bash ./bin/latest_backup.sh`
4. Ensure `psql` is installed.
5. Start the Docker stack: `yarn docker:start`
6. Load the downloaded backup and run migrations: `./bin/load-prod-db -m db.sql`
7. Set `CURRENT_USER_ID` in `.env` to a valid production user ID.

To reset the local database to seed data instead, run `./bin/load-test-db`.

## Puppeteer & Playwright

If you are using a newer Mac with the Apple Silicon chipset, Puppeteer install fails with the message: `"The chromium binary is not available for arm64"`.

You will need to have Chromium installed (you probably do not). The recommended installation method is to use brew: `brew install chromium --no-quarantine`

To `~/.zshrc` (or your particular shell config) you'll need to add:

```sh
export PUPPETEER_SKIP_DOWNLOAD=true
export PUPPETEER_EXECUTABLE_PATH=`which chromium`
```

Don't forget to run `source ~/.zshrc` or the equivalent after adding the above environment variables.

#### Playwright setup

If running E2E tests for the first time, install the required browsers:

```sh
npx playwright install
```
