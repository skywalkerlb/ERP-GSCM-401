import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const guard = fs.readFileSync(new URL('../ai-guard/guard.sh', import.meta.url));
function fixture(t, provider = 'codex') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'glazed guard '));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const dir of ['scripts/ai-guard', 'design-system', 'src', 'dist']) fs.mkdirSync(path.join(root, dir), { recursive: true });
  for (const [file, body] of Object.entries({
    'README.md': 'Project guidance\n', 'PROGRESS.md': 'Current progress\n',
    'design-system/DESIGN_SYSTEM.md': 'Design guidance\n',
    '.gitignore': '.ai-state/\ndist/\n.env*\n', 'feature.txt': 'Original\n',
  })) fs.writeFileSync(path.join(root, file), body);
  fs.writeFileSync(path.join(root, 'scripts/ai-guard/guard.sh'), guard);
  assert.equal(spawnSync('git', ['init', '-q', root]).status, 0);
  function hook(event, cmd = '', extra = {}) {
    const result = spawnSync('sh', [path.join(root, 'scripts/ai-guard/guard.sh'), provider, event], {
      cwd: root, encoding: 'utf8', input: JSON.stringify({ session_id: 'test', tool_name: 'exec_command', tool_input: { cmd }, ...extra }),
    });
    return { ...result, output: result.stdout + result.stderr };
  }
  const write = (file, body) => fs.writeFileSync(path.join(root, file), body);
  function action(cmd, mutate = () => {}, extra = {}) {
    const pre = hook('pre', cmd, extra);
    assert.equal(pre.status, 0, pre.output);
    assert.doesNotMatch(pre.output, /permission.*deny/, pre.output);
    mutate();
    const post = hook('post', cmd, extra);
    assert.equal(post.status, 0, post.output);
  }
  const read = () => action('cat README.md PROGRESS.md design-system/DESIGN_SYSTEM.md');
  const log = () => action('python3 /private/tmp/update-log.py', () => write('PROGRESS.md', fs.readFileSync(path.join(root, 'PROGRESS.md'), 'utf8') + 'Logged change\n'));
  const stop = () => hook('stop');
  return { root, hook, write, action, read, log, stop };
}

test('authored edits still require the project guidance to be read first', t => {
  const f = fixture(t);
  assert.equal(f.hook('pre', 'sed -i update feature.txt').status, 2);
  f.read();
  assert.equal(f.hook('pre', 'sed -i update feature.txt').status, 0);
});

test('an unlogged real edit blocks once, including an unfamiliar script edit', t => {
  const f = fixture(t); f.read();
  f.action('python3 helper.py', () => f.write('feature.txt', 'Changed\n'));
  assert.match(f.stop().output, /PROGRESS.md was not updated/);
  assert.equal(f.stop().output, '');
});

test('an indirect progress update clears the reminder without naming PROGRESS.md', t => {
  const f = fixture(t); f.read();
  f.action('python3 helper.py', () => f.write('feature.txt', 'Changed\n'));
  f.log();
  assert.equal(f.stop().output, '');
});

test('updating source and progress together is recognized through a wrapped tool', t => {
  const f = fixture(t); f.read();
  f.action('', () => { f.write('feature.txt', 'Changed\n'); f.write('PROGRESS.md', 'Logged\n'); },
    { tool_name: 'functions.exec', tool_input: { code: 'await tools.exec_command({cmd: "python3 helper.py"})' } });
  assert.equal(f.stop().output, '');
});

test('builds, test commands, ignored output and external redirections do not create edits', t => {
  const f = fixture(t); f.read();
  f.action('python3 helper.py', () => f.write('feature.txt', 'Changed\n')); f.log();
  f.action('npm run build', () => f.write('dist/index.html', '<html>Built</html>'));
  f.action('npm run test:browser > /private/tmp/check.log');
  f.action('node --input-type=module -e "console.log([1].map(x => x + 1))"');
  f.action('npm run typecheck');
  assert.equal(f.stop().output, '');
});

test('a command that really changes source still needs a newer log after validation', t => {
  const f = fixture(t); f.read(); f.log();
  f.action('npm run generate', () => f.write('feature.txt', 'Generated change\n'));
  assert.match(f.stop().output, /PROGRESS.md was not updated/);
});

test('reading or merely mentioning the progress file does not discharge pending work', t => {
  const f = fixture(t); f.read();
  f.action('python3 helper.py', () => f.write('feature.txt', 'Changed\n'));
  f.action('node helper.js # PROGRESS.md', () => f.write('feature.txt', 'Still changed\n'));
  f.read();
  assert.match(f.stop().output, /PROGRESS.md was not updated/);
});

test('touching progress without changing its contents does not count as a log update', t => {
  const f = fixture(t); f.read();
  f.action('python3 helper.py', () => f.write('feature.txt', 'Changed\n'));
  f.action('touch PROGRESS.md', () => fs.utimesSync(path.join(f.root, 'PROGRESS.md'), new Date(), new Date()));
  assert.match(f.stop().output, /PROGRESS.md was not updated/);
});

test('stop recognizes a completed log update even if the post event was omitted', t => {
  const f = fixture(t); f.read();
  f.action('python3 helper.py', () => f.write('feature.txt', 'Changed\n'));
  f.write('PROGRESS.md', 'Logged without a post event\n');
  assert.equal(f.stop().output, '');
});

test('staging and committing cannot hide an unlogged edit or rearm a documented one', t => {
  const f = fixture(t); f.read();
  f.action('git add .', () => assert.equal(spawnSync('git', ['add', '.'], { cwd: f.root }).status, 0));
  assert.equal(f.stop().output, '');
  f.action('python3 helper.py', () => f.write('feature.txt', 'Changed\n'));
  f.action('git commit', () => {
    spawnSync('git', ['add', '.'], { cwd: f.root });
    assert.equal(spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'Fixture'], { cwd: f.root }).status, 0);
  });
  assert.match(f.stop().output, /PROGRESS.md was not updated/);
  f.log();
  f.action('git add .', () => assert.equal(spawnSync('git', ['add', '.'], { cwd: f.root }).status, 0));
  assert.equal(f.stop().output, '');
});

test('pure pulls stay exempt but cannot clear an existing authored-edit reminder', t => {
  const f = fixture(t); f.read();
  f.action('git pull --ff-only', () => { f.write('feature.txt', 'Upstream\n'); f.write('PROGRESS.md', 'Upstream log\n'); });
  assert.equal(f.stop().output, ''); f.read();
  f.action('python3 helper.py', () => f.write('feature.txt', 'Authored\n'));
  f.action('git pull --ff-only', () => f.write('PROGRESS.md', 'Another upstream log\n'));
  assert.match(f.stop().output, /PROGRESS.md was not updated/);
});

test('compound and multiline pulls with authored edits still need a log', t => {
  for (const cmd of ['git pull && python3 helper.py', 'git pull\npython3 helper.py']) {
    const f = fixture(t); f.read();
    f.action(cmd, () => f.write('feature.txt', 'Changed after pull\n'));
    assert.match(f.stop().output, /PROGRESS.md was not updated/);
  }
});

test('owned README edits allow the required progress follow-up without rereading', t => {
  const f = fixture(t); f.read();
  f.action('python3 helper.py', () => f.write('README.md', 'Updated guidance\n'));
  f.log();
  assert.equal(f.stop().output, '');
});

test('the UI checklist remains separate from a correctly updated progress log', t => {
  const f = fixture(t); f.read();
  f.action('python3 helper.py', () => f.write('src/Header.tsx', 'export const Header = () => null;'));
  f.log();
  const output = f.stop().output;
  assert.match(output, /UI files changed/);
  assert.doesNotMatch(output, /PROGRESS.md was not updated/);
  assert.equal(f.stop().output, '');
});

for (const provider of ['claude', 'cursor', 'copilot']) {
  test(`${provider} uses the same actual-change and log-update tracking`, t => {
    const f = fixture(t, provider); f.read();
    f.action('python3 helper.py', () => f.write('feature.txt', 'Changed\n'));
    f.log(); f.action('npm run build');
    assert.doesNotMatch(f.stop().output, /PROGRESS.md was not updated|decision.*block|followup_message/);
  });
}

test('a fingerprint format upgrade invents no UI changes and retains real pending work', t => {
  const f = fixture(t); f.read();
  const observed = path.join(f.root, '.ai-state/codex-test/observed');
  function legacySnapshot() {
    fs.rmSync(path.join(observed, 'format'));
    fs.writeFileSync(path.join(observed, 'ui'), 'Legacy fingerprint format\n');
    assert.equal(f.hook('post', 'cat feature.txt').status, 0);
  }
  legacySnapshot();
  assert.equal(f.stop().output, '');
  f.action('python3 helper.py', () => f.write('feature.txt', 'Authored\n'));
  legacySnapshot();
  const output = f.stop().output;
  assert.match(output, /PROGRESS.md was not updated/);
  assert.doesNotMatch(output, /UI files changed/);
});
