import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runCli } from '../../src/cli/index.js';
import { MockAdapter } from '../../src/harness/mock.js';

const viewerPath = fileURLToPath(new URL('../../src/visualizer/index.html', import.meta.url));

async function cli(args, options = {}) {
  let stdout = '';
  let stderr = '';
  await runCli(args, {
    stdout: { write: (value) => { stdout += value; } },
    stderr: { write: (value) => { stderr += value; } },
    exit: (code) => code,
    registerSignalHandlers: false,
    ...options
  });
  return { stdout, stderr };
}

test('help gives a browser-ready URL for the local Audit viewer', async () => {
  const { stdout } = await cli(['--help']);
  const url = stdout.match(/Open in a browser: (file:\/\/\S+)/)?.[1];
  assert.ok(url);
  assert.equal(fileURLToPath(url), viewerPath);
});

test('live Audit reports the viewer and custom run directory on stderr', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'council audit '));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const outputDir = path.join(dir, 'custom runs');
  const adapter = new MockAdapter();
  const { stdout, stderr } = await cli(
    ['run', '--live', '--backend', 'cli', '--rounds', '1', '--json', '--output-dir', outputDir],
    { harnessRegistry: { get: () => adapter } }
  );

  assert.equal(JSON.parse(stdout).mode, 'live');
  assert.ok(adapter.callCount.seats > 0);
  assert.ok(fs.existsSync(path.join(outputDir, 'latest.js')));
  const url = stderr.match(/Open the Audit viewer in a browser: (file:\/\/\S+)/)?.[1];
  assert.ok(url);
  assert.equal(fileURLToPath(url), viewerPath);
  assert.ok(stderr.includes(`This run writes to ${outputDir}.`));
  assert.match(stderr, /The viewer loads runs from the default output directory/);
});

test('mock runs do not print a live viewer hint', async () => {
  const { stdout, stderr } = await cli(['run', '--mock', '--rounds', '1', '--json']);
  assert.equal(JSON.parse(stdout).mode, 'mock');
  assert.doesNotMatch(stderr, /Audit viewer/);
});
