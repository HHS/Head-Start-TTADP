#!/usr/bin/env node

// Fails when `yarn npm audit` reports an advisory that is not listed in the package's
// `yarn-audit-known-issues` file. Run from the package root (repository root or `frontend/`).
// Audits production dependencies by default; pass `--environment all` to include devDependencies
// (the backend deploys them).

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const {
  advisoryKey,
  buildYarnNpmAuditArgs,
  parseYarnNpmAudit,
  yarnNpmAuditCommand,
} = require('./security-findings/yarn-npm-audit');

/* eslint-disable no-console */

const ISSUES_FILE = 'yarn-audit-known-issues';

// Map of advisoryKey -> { advisory, version }, one entry per advisory and installed version.
function indexAdvisories(advisories) {
  const findings = new Map();
  advisories.forEach((advisory) => {
    advisory.versions.forEach((version) => {
      const key = advisoryKey(advisory, version);
      if (!findings.has(key)) {
        findings.set(key, { advisory, version });
      }
    });
  });
  return findings;
}

function readKnownIssues(issuesFile = ISSUES_FILE) {
  if (!fs.existsSync(issuesFile)) {
    fs.writeFileSync(issuesFile, '');
  }
  return indexAdvisories(parseYarnNpmAudit(fs.readFileSync(issuesFile, 'utf8')));
}

// Yarn exits 1 both when it finds advisories and when the audit itself fails (registry outage,
// auth error). Only trust a non-zero exit when the output contains advisory rows.
function runAudit(spawn = spawnSync, { environment } = {}) {
  const auditArgs = buildYarnNpmAuditArgs({ environment });
  const auditCommand = yarnNpmAuditCommand({ environment });
  const result = spawn('yarn', auditArgs, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) {
    throw new Error(`Unable to run "${auditCommand}": ${result.error.message}`);
  }
  if (result.signal || (result.status !== 0 && result.status !== 1)) {
    throw new Error(
      `"${auditCommand}" did not complete (signal: ${result.signal || 'none'}, status: ${result.status}):\n${result.stdout || ''}${result.stderr || ''}`
    );
  }

  let advisories;
  try {
    advisories = parseYarnNpmAudit(result.stdout);
  } catch (error) {
    throw new Error(`${error.message}\n${result.stdout || ''}${result.stderr || ''}`);
  }

  if (result.status !== 0 && advisories.length === 0) {
    throw new Error(
      `"${auditCommand}" exited with status ${result.status} without reporting advisories:\n${result.stdout || ''}${result.stderr || ''}`
    );
  }

  return indexAdvisories(advisories);
}

function findUnknownIssues(knownIssues, currentIssues) {
  return [...currentIssues.entries()]
    .filter(([key]) => !knownIssues.has(key))
    .map(([, finding]) => finding);
}

function formatIssue({ advisory, version }) {
  const id = advisory.ghsa || advisory.advisoryId;
  const subject = `${advisory.module}@${version} (${advisory.severity}) ${id}`.padEnd(60, ' ');
  const via = advisory.dependents.length ? ` via ${advisory.dependents.join(', ')}` : '';
  return `${subject} vulnerable: ${advisory.vulnerableVersions}${via}\n    ${advisory.title} ${advisory.url || ''}`.trimEnd();
}

// Reads `--environment <value>` from the command line; returns undefined when it is absent.
function parseEnvironmentArg(argv) {
  const index = argv.indexOf('--environment');
  if (index === -1) {
    return undefined;
  }
  const value = argv[index + 1];
  if (!value || value.startsWith('--')) {
    throw new Error('--environment requires a value');
  }
  return value;
}

function main({ spawn = spawnSync, issuesFile = ISSUES_FILE, environment } = {}) {
  console.log(`Checking for issues in "${path.basename(process.cwd())}/"`);
  const currentIssues = runAudit(spawn, { environment });
  const knownIssues = readKnownIssues(issuesFile);

  if (currentIssues.size === 0) {
    console.info('No issues found.');
    return 0;
  }

  console.log(`Found ${currentIssues.size} current issues.`);
  console.info(`Skipping ${knownIssues.size} known issues (${[...knownIssues.keys()].join(', ')})`);
  const unknownIssues = findUnknownIssues(knownIssues, currentIssues);
  console.info(
    `To update the ignore list, run '${yarnNpmAuditCommand({ environment })} > ${issuesFile}'`
  );
  console.info('---------------------');
  console.error(`Found ${unknownIssues.length} issues\n`);
  unknownIssues.forEach((issue) => {
    console.info(formatIssue(issue));
  });
  return unknownIssues.length === 0 ? 0 : 1;
}

if (require.main === module) {
  try {
    process.exitCode = main({ environment: parseEnvironmentArg(process.argv.slice(2)) });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = {
  ISSUES_FILE,
  findUnknownIssues,
  formatIssue,
  indexAdvisories,
  main,
  parseEnvironmentArg,
  readKnownIssues,
  runAudit,
};
