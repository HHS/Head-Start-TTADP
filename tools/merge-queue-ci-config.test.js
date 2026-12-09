const fs = require('node:fs');
const path = require('node:path');

const config = fs.readFileSync(path.join(__dirname, '..', '.circleci', 'config.yml'), 'utf8');

// Returns the text of a two-space-indented block (a workflow or a job) up to the next sibling key.
const block = (name) => {
  const match = config.match(new RegExp(`^ {2}${name}:\\n((?: {3,}[^\\n]*\\n|\\n)+)`, 'm'));
  if (!match) {
    throw new Error(`${name} not found in .circleci/config.yml`);
  }
  return match[1];
};

// These guard against quietly breaking how the merge queue is routed in CircleCI. A broken route
// fails no other test: the queue either waits forever for ci/circleci: tests_done, or falls back to
// running the full suite.
describe('merge queue CircleCI configuration', () => {
  const workflows = config.slice(config.indexOf('\nworkflows:\n'), config.indexOf('\njobs:\n'));
  const jobs = config.slice(config.indexOf('\njobs:\n'));
  const buildTestDeploy = block('build_test_deploy');
  const mergeQueueCheck = block('merge_queue_check');

  it('defines both workflows under workflows:', () => {
    expect(workflows).toMatch(/^ {2}build_test_deploy:$/m);
    expect(workflows).toMatch(/^ {2}merge_queue_check:$/m);
  });

  it('declares the main merge queue branch pattern once, as the anchor both workflows use', () => {
    expect(buildTestDeploy).toMatch(
      /^ {8}- not:\n {12}matches: &merge_queue_branch\n(?: {14}#[^\n]*\n)* {14}pattern: "\^gh-readonly-queue\/main\/\.\*\$"\n {14}value: << pipeline\.git\.branch >>$/m
    );
  });

  it('runs merge_queue_check only on merge queue branches', () => {
    expect(mergeQueueCheck).toMatch(/^ {8}- matches: \*merge_queue_branch$/m);
    expect(mergeQueueCheck).not.toMatch(/not:/);
  });

  it('has merge_queue_check report tests_done, the status check the merge queue requires', () => {
    expect(mergeQueueCheck).toMatch(/^ {6}- checkpoint:\n {10}name: tests_done$/m);
  });

  it('runs build_and_lint in merge queue mode, so the migration ordering check runs', () => {
    expect(mergeQueueCheck).toMatch(/^ {6}- build_and_lint:\n {10}merge_queue: true$/m);
    expect(jobs).toMatch(
      /- when:\n\s+condition: << parameters\.merge_queue >>\n\s+steps:\n\s+- run:\n[^\n]*\n\s+command: npx jest src\/migrations\.test\.js/
    );
  });

  it('keeps the full tests_done and autodeploy_staging in build_test_deploy', () => {
    expect(buildTestDeploy).toMatch(/^ {6}- tests_done:$/m);
    expect(buildTestDeploy).toMatch(/^ {10}name: autodeploy_staging$/m);
  });
});
