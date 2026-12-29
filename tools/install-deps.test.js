const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SCRIPT = path.join(__dirname, 'ci', 'install-deps.sh');

// Runs the script in a throwaway directory with a stand-in `yarn` that only records its arguments.
describe('tools/ci/install-deps.sh', () => {
  let root;

  const write = (file, content, options) => {
    const target = path.join(root, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, options);
  };

  const run = (yarnExit = 0) => {
    write(
      'bin/yarn',
      `#!/bin/bash\necho "$*" >> "${root}/yarn-calls"\n[[ "$*" != *install* ]] || exit ${yarnExit}\n`,
      { mode: 0o755 }
    );
    fs.rmSync(path.join(root, 'yarn-calls'), { force: true });
    const { status } = spawnSync(path.join(root, 'tools/ci/install-deps.sh'), ['deps.txt'], {
      env: { ...process.env, PATH: `${path.join(root, 'bin')}:${process.env.PATH}` },
    });
    const calls = path.join(root, 'yarn-calls');
    const installs = fs.existsSync(calls)
      ? fs
          .readFileSync(calls, 'utf8')
          .split('\n')
          .filter((line) => line.includes('install'))
      : [];
    return { status, installs };
  };

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'install-deps-'));
    fs.mkdirSync(path.join(root, 'node_modules'));
    fs.mkdirSync(path.join(root, 'frontend/node_modules'), { recursive: true });
    write('deps.txt', 'lockfile v1');
    write('tools/ci/install-deps.sh', fs.readFileSync(SCRIPT), { mode: 0o755 });
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('installs both packages, then skips when nothing changed', () => {
    expect(run()).toEqual({
      status: 0,
      installs: ['install --immutable', '--cwd frontend install --immutable'],
    });
    expect(run()).toEqual({ status: 0, installs: [] });
  });

  it('installs again when the dependencies change', () => {
    run();
    write('deps.txt', 'lockfile v2');
    expect(run().installs).toHaveLength(2);
  });

  it('installs again when frontend dependencies are missing', () => {
    run();
    fs.rmSync(path.join(root, 'frontend/node_modules'), { recursive: true });
    expect(run().installs).toHaveLength(2);
  });

  it('fails and does not mark the dependencies as installed when an install fails', () => {
    expect(run(1).status).toBe(1);
    expect(run().installs).toHaveLength(2);
  });
});
