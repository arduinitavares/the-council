import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url);
const start = { mode: 'explore', topic: 'An open question', participants: [{ id: 'A' }, { id: 'B' }] };
const opening = { kind: 'opening', from: 'A', text: 'First position' };
const idPattern = /^discussion-[0-9a-f-]{36}$/;

function fixture(t) {
  const temp = mkdtempSync(join(realpathSync(tmpdir()), 'council-discuss-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const install = join(temp, 'Council copy');
  const projectA = join(temp, 'project-a');
  const projectB = join(temp, 'project-b');
  for (const dir of [join(install, 'bin'), join(install, 'src', 'cli'), projectA, projectB]) {
    mkdirSync(dir, { recursive: true });
  }
  for (const file of ['bin/council', 'package.json', 'src/cli/discuss.js']) {
    copyFileSync(new URL(file, root), join(install, file));
  }
  writeFileSync(join(install, 'src', 'cli', 'index.js'), 'export function runCli() { console.log("main CLI"); }');

  const executable = join(install, 'bin', 'council');
  const storage = join(install, '.council', 'discussions');
  const run = (input, { cwd = projectA, args = ['discuss'], raw = false } = {}) => new Promise((resolve, reject) => {
    const child = execFile(executable, args, { cwd }, (err, stdout, stderr) => {
      if (err && typeof err.code !== 'number') reject(err);
      else resolve({ code: err?.code ?? 0, stdout, stderr });
    });
    child.stdin.on('error', (err) => {
      if (err.code !== 'EPIPE') reject(err);
    });
    child.stdin.end(raw ? input : JSON.stringify(input));
  });
  const readScript = (file, name) => {
    const source = readFileSync(join(storage, file), 'utf8');
    const prefix = 'globalThis.' + name + ' = ';
    assert.ok(source.startsWith(prefix) && source.endsWith(';\n'));
    return JSON.parse(source.slice(prefix.length, -2));
  };
  const readSession = (id) => readScript(id + '.js', 'CouncilDiscussion');
  const readIndex = () => readScript('index.js', 'CouncilDiscussions');
  const startSession = async (input = start, options) => {
    const result = await run(input, options);
    assert.equal(result.code, 0, result.stderr);
    const saved = JSON.parse(result.stdout);
    assert.match(saved.id, idPattern);
    return saved;
  };
  return { install, projectA, projectB, storage, run, readSession, readIndex, startSession };
}

test('discuss help leaves storage alone and the main CLI still receives other commands', async (t) => {
  const { run, install } = fixture(t);
  const help = await run(undefined, { args: ['discuss', '--help'] });
  assert.equal(help.code, 0);
  assert.match(help.stdout, /one JSON object/);
  assert.equal(help.stderr, '');
  const main = await run(undefined, { args: ['--version'] });
  assert.equal(main.stdout, 'main CLI\n');
  assert.equal(existsSync(join(install, '.council')), false);
});

test('records normalized plain text from another cwd and keeps audits separate', async (t) => {
  const { install, projectA, storage, run, readSession, readIndex, startSession } = fixture(t);
  // Install from a checkout with spaces, then use the recorded path in project A.
  for (const dir of ['scripts', 'skills/ask-council']) mkdirSync(join(install, dir), { recursive: true });
  for (const file of ['scripts/install-skill.js', 'skills/ask-council/SKILL.md']) {
    copyFileSync(new URL(file, root), join(install, file));
  }
  const home = join(install, 'home');
  execFileSync(process.execPath, [join(install, 'scripts/install-skill.js'), '--user'], {
    cwd: projectA, env: { ...process.env, HOME: home },
  });
  const skill = readFileSync(join(home, '.agents/skills/ask-council/SKILL.md'), 'utf8');
  assert.ok(skill.includes('Installed executable `' + join(install, 'bin', 'council') + '`'));
  assert.ok(skill.includes('"$COUNCIL" discuss'));
  const audits = join(install, '.council', 'runs');
  mkdirSync(audits, { recursive: true });
  writeFileSync(join(audits, 'index.js'), 'audit sentinel');
  const topic = 'Compare <script> and café\u2028next line';
  const { id, url } = await startSession({
    mode: 'deliberate',
    topic: ' ' + topic + ' ',
    participants: [{ id: ' A ', model: ' model-a ', role: ' reviewer ', packet: { private: true } }, { id: 'B' }],
    packet: '/private/workspace/raw-packet',
  });
  const link = new URL(url);
  assert.equal(link.protocol, 'file:');
  assert.equal(fileURLToPath(link), join(install, 'src', 'visualizer', 'index.html'));
  assert.equal(link.search, '?discussion=' + id);
  const initial = readSession(id);
  assert.deepEqual(initial, {
    id, mode: 'deliberate', topic, project: 'project-a',
    participants: [{ id: 'A', model: 'model-a', role: 'reviewer' }, { id: 'B' }],
    events: [], startedAt: initial.startedAt, updatedAt: initial.startedAt, status: 'running', conclusion: null,
  });
  assert.equal(new Date(initial.startedAt).toISOString(), initial.startedAt);
  assert.deepEqual(readIndex(), [initial]);
  assert.equal(existsSync(join(projectA, '.council')), false);
  if (process.platform !== 'win32') {
    assert.equal(statSync(storage).mode & 0o777, 0o700);
    for (const file of ['index.js', id + '.js']) {
      assert.equal(statSync(join(storage, file)).mode & 0o777, 0o600);
    }
  }

  // An interrupted writer must never block the next moderator.
  mkdirSync(join(storage, '.write-lock'));
  const challenge = { kind: 'challenge', from: 'B', to: 'A', text: ' Explain this. ' };
  const update = await run({ id, events: [{ ...opening, packet: 'private' }, challenge] });
  assert.deepEqual(update, { code: 0, stdout: '', stderr: '' });
  const middle = readSession(id);
  assert.deepEqual(middle.events, [
    { ...opening, timestamp: middle.updatedAt },
    { ...challenge, text: 'Explain this.', timestamp: middle.updatedAt },
  ]);
  const finish = await run({
    id, status: 'partial', conclusion: ' Bound the claim. ',
    events: [{ kind: 'reply', from: 'A', to: 'B', text: '</script><script>bad()</script>' },
      { kind: 'withdrawal', from: 'B', text: 'I withdraw the objection.' }],
  });
  assert.equal(finish.code, 0, finish.stderr);
  const final = readSession(id);
  assert.equal(final.startedAt, initial.startedAt);
  assert.ok(final.updatedAt > middle.updatedAt && middle.updatedAt > initial.updatedAt);
  assert.equal(final.status, 'partial');
  assert.equal(final.conclusion, 'Bound the claim.');
  assert.equal(final.events.length, 4);
  assert.equal(final.events[2].text, '</script><script>bad()</script>');
  assert.deepEqual(readIndex(), [final]);
  for (const file of ['index.js', id + '.js']) {
    assert.doesNotMatch(readFileSync(join(storage, file), 'utf8'), /[<>\u2028]|raw-packet/);
  }
  const edit = await run({ id, events: [opening] });
  assert.equal(edit.code, 1);
  assert.match(edit.stderr, /already finished/);
  assert.deepEqual(readSession(id), final);
  assert.equal(readFileSync(join(audits, 'index.js'), 'utf8'), 'audit sentinel');
});

test('rejects a concurrent finish on the same discussion and ignores a departed writer', async (t) => {
  const { storage, run, startSession, readSession, projectB } = fixture(t);
  const { id } = await startSession();
  // Represent a paused CLI process between reading the session and appending.
  const marker = join(storage, id + '.writer-' + process.pid);
  mkdirSync(marker);
  const finish = { id, status: 'complete', conclusion: 'Done' };
  const conflict = await run(finish);
  assert.equal(conflict.code, 1);
  assert.match(conflict.stderr, /Concurrent update rejected/);
  assert.equal(readSession(id).status, 'running');
  await startSession(start, { cwd: projectB }); // Another project can continue recording.
  rmSync(marker, { recursive: true });

  const departed = execFileSync(process.execPath, ['-p', 'process.pid'], { encoding: 'utf8' }).trim();
  mkdirSync(join(storage, id + '.writer-' + departed));
  assert.equal((await run({ id, events: [opening] })).code, 0);
  assert.equal((await run(finish)).code, 0);
  assert.equal(readSession(id).events[0].text, opening.text);
  assert.equal(readSession(id).status, 'complete');
});

test('rejects invalid operations without echoing input or changing a session', async (t) => {
  const { run, startSession, readSession, readIndex } = fixture(t);
  const { id } = await startSession();
  const initial = readSession(id);
  for (const payload of [
    [], { ...start, mode: 'other' }, { ...start, topic: ' ' },
    { ...start, participants: [{ id: 'A' }, { id: ' A ' }] },
    { ...start, project: '/private/input-secret' },
    { id: '../input-secret', events: [opening] },
    { id: 'discussion-8b3380cf-2a65-4cff-830f-fbbaa0383b56', events: [opening] },
    { id, events: [] }, { id, events: [{ ...opening, text: ' ' }] },
    { id, events: [{ ...opening, kind: 'input-secret' }] },
    { id, events: [{ ...opening, from: 'input-secret' }] },
    { id, events: [{ ...opening, to: 'input-secret' }] },
    { id, events: [opening, { ...opening, kind: 'challenge' }] },
    { id, status: 'complete', conclusion: '' },
  ]) {
    const result = await run(payload);
    assert.equal(result.code, 1, JSON.stringify(payload));
    assert.equal(result.stdout, '');
    assert.doesNotMatch(result.stderr, /input-secret/);
  }
  const multiple = await run('{} {"input-secret":true}', { raw: true });
  assert.equal(multiple.code, 1);
  assert.doesNotMatch(multiple.stderr, /input-secret/);
  const argv = await run(start, { args: ['discuss', 'input-secret'] });
  assert.equal(argv.code, 1);
  assert.doesNotMatch(argv.stderr, /input-secret/);
  assert.deepEqual(readSession(id), initial);
  assert.deepEqual(readIndex(), [initial]);
});

test('parallel writers preserve sessions across projects and retain older pinned sessions', async (t) => {
  const { projectA, projectB, run, startSession, readIndex, readSession } = fixture(t);
  const first = await startSession();
  const others = await Promise.all(Array.from({ length: 25 }, (_, index) =>
    startSession({ ...start, topic: 'Session ' + index }, { cwd: index % 2 ? projectA : projectB })
  ));
  const recent = readIndex();
  assert.equal(recent.length, 25);
  assert.deepEqual(new Set(recent.map(({ id }) => id)), new Set(others.map(({ id }) => id)));
  assert.deepEqual(recent.map(({ updatedAt }) => updatedAt), recent.map(({ updatedAt }) => updatedAt).sort().reverse());
  assert.equal(readSession(first.id).topic, start.topic);

  const second = others[0];
  const updates = await Promise.all([
    run({ id: first.id, events: [opening] }, { cwd: projectA }),
    run({ id: second.id, status: 'stopped', conclusion: 'Moderator ended discussion.' }, { cwd: projectB }),
  ]);
  for (const update of updates) assert.equal(update.code, 0, update.stderr);
  const [latestA, latestB] = readIndex();
  assert.deepEqual(new Set([latestA.id, latestB.id]), new Set([first.id, second.id]));
  assert.deepEqual(latestA, readSession(latestA.id));
  assert.deepEqual(latestB, readSession(latestB.id));
  assert.equal(readSession(first.id).events.length, 1);
  assert.equal(readSession(second.id).status, 'stopped');
  assert.equal(readSession(second.id).project, 'project-b');

  const newest = await startSession();
  const older = [first, ...others.slice(1)];
  const results = await Promise.all(older.map(({ id }) => run({ id, events: [opening] })));
  for (const result of results) assert.equal(result.code, 0, result.stderr);
  assert.equal(readIndex().length, 25);
  assert.ok(readIndex().some(({ id }) => id === newest.id));
});

test('refuses to redirect discussion storage through a symlink', { skip: process.platform === 'win32' }, async (t) => {
  const { install, projectA, run } = fixture(t);
  symlinkSync(projectA, join(install, '.council'));
  const result = await run(start);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /local directories/);
  assert.equal(existsSync(join(projectA, 'discussions')), false);
});
