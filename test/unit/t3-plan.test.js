import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runCli } from '../../src/cli/index.js';

const preset = ['--preset', 't3-routine'];
const policy = ['--policy', path.resolve(import.meta.dirname, '../../docs/t3-routine-policy.json')];

function jsonFile(t, obj) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'council-plan-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'input.json');
  fs.writeFileSync(file, JSON.stringify(obj));
  return file;
}

async function cli(args, extra = {}) {
  let out = '';
  let err = '';
  const calls = [];
  const code = await runCli(args, {
    stdout: { write(s) { out += s; return true; } },
    stderr: { write(s) { err += s; return true; } },
    exit: n => n,
    t3McpClient: { callTool(name) { calls.push(name); throw new Error(name); } },
    onEngine() { calls.push('engine'); },
    ...extra
  });
  return { code, out, err, calls };
}

test('offline plan shows the routine Audit roster and the voting budget cap without a live check', async () => {
  const result = await cli(['plan', ...preset, ...policy, '--seat-budget', '145000', '--json']);
  assert.equal(result.code, 0, result.err);
  assert.deepEqual(result.calls, []);
  const plan = JSON.parse(result.out);
  assert.equal(plan.availability, 'unverified');
  assert.equal(plan.policy, 'allowed');
  const [judge, clients, operations] = plan.participants;
  assert.equal(judge.role, 'judge');
  assert.equal(judge.phases.audit.effort, 'xhigh');
  assert.equal(judge.phases.voting, undefined);
  assert.equal(clients.phases.deliberation.model, 'gpt-6.2-sol');
  assert.equal(operations.phases.voting.model, 'gemini-4-carbon');
  for (const participant of [clients, operations]) {
    assert.equal(participant.phases.rebuttal.effort, 'high');
    assert.equal(participant.phases.voting.effort, 'high');
    assert.equal(participant.phases.voting.configuredTimeoutMs, 600000);
    assert.equal(participant.phases.voting.timeoutMs, 145000);
  }
});

test('text plan distinguishes no policy from a passed check and identifies conditional retry effort', async () => {
  const result = await cli(['plan', ...preset, '--retry-effort-fallback']);
  assert.equal(result.code, 0, result.err);
  assert.match(result.out, /policy.*unchecked/i);
  assert.match(result.out, /availability.*unverified/i);
  assert.match(result.out, /gemini-4-neon.*xhigh.*retry.*medium/i);
  assert.match(result.out, /voting.*600000/);
  assert.deepEqual(result.calls, []);
});

test('policy checks translated voting and rebuttal choices and possible fallbacks', async t => {
  const config = jsonFile(t, {
    preset: 't3-routine',
    seats: [
      { id: 'client', harness: 'codex', model: 'gpt-6.2-sol-high', soul: 'client',
        votingModel: 'gpt-6.2-sol (low)', rebuttalModel: 'gpt-6.2-astra (xhigh)' },
      { id: 'ops', harness: 'antigravity', model: 'gemini-4-carbon', soul: 'ops' }
    ]
  });
  const result = await cli(['plan', '-c', config, ...policy, '--retry-effort-fallback', '--json']);
  assert.equal(result.code, 1);
  assert.deepEqual(result.calls, []);
  const plan = JSON.parse(result.out);
  assert.equal(plan.policy, 'denied');
  const reasons = plan.violations.join('\n');
  assert.match(reasons, /client.*voting.*low/);
  assert.match(reasons, /client.*rebuttal.*gpt-6.2-astra/);
  assert.match(reasons, /judge.*retry.*medium/);
  assert.match(reasons, /ops.*voting.*retry.*medium/);
  assert.equal(plan.participants[1].phases.voting.retry.effort, 'low');
});

test('an empty config argument never selects the default roster or contacts T3', async () => {
  for (const command of [['plan'], ['run', '--live', '--backend', 't3']]) {
    const result = await cli([...command, '--config', '', '--topic', 'Check the selected roster']);
    assert.equal(result.code, 1);
    assert.match(result.err, /--config requires a non-empty path/);
    assert.deepEqual(result.calls, []);
  }
});

test('refuses missing or malformed policy and unsupported execution modes', async t => {
  const file = jsonFile(t, { allow: [{ role: 'seat', harness: 'codex', model: 'gpt-6.2-sol', efforts: ['typo'] }] });
  for (const args of [
    ['plan', '--policy', file],
    ['run', '--live', '--backend', 't3', '--policy', file + '.missing'],
    ['run', '--mock', ...policy],
    ['run', '--live', '--backend', 'cli', ...policy],
    ['plan', '--live'], ['plan', '--mock'], ['plan', '--backend', 'cli']
  ]) {
    const result = await cli([...args, ...preset]);
    assert.equal(result.code, 1, args.join(' '));
    assert.match(result.err, /policy|plan/i);
    assert.deepEqual(result.calls, []);
  }
});

test('live preflight checks provider availability and policy before any T3 participant launches', async t => {
  const dir = path.dirname(jsonFile(t, {}));
  const requests = [];
  const launches = [];
  const providers = [
    { providerInstanceId: 'codex', models: ['gpt-6.2-sol'] },
    { providerInstanceId: 'antigravity', models: ['gemini-4-carbon', 'gemini-4-neon'] }
  ];
  const io = {
    outputDir: dir, telemetryDir: dir, registerSignalHandlers: false,
    t3McpClient: {
      healthCheck: async () => ({ ok: true, capabilities: { providers } }),
      async callTool(name, args) {
        requests.push(name);
        if (name === 't3_project_list') return { projects: [] };
        if (name === 't3_thread_launch') {
          launches.push(args.modelSelection);
          return { threadId: String(launches.length), runId: 'run' };
        }
        if (name === 't3_thread_wait') return { status: 'completed', timedOut: false, runId: 'run' };
        if (name === 't3_thread_read' && args.view === 'messages') {
          const proof = { scope: 'example', kind: 'check', source: 'README.md', statement: 'Audit uses the CLI.' };
          const judge = {
            summary: 'Check complete',
            proofDecisions: { P1: { status: 'admitted' }, P2: { status: 'admitted' } },
            clauses: [{ context: 'Audit', conclusion: 'Use the CLI', citedProofIds: ['P1', 'P2'] }]
          };
          const reply = [proof, proof, judge, { vote: 'accept' }, { vote: 'accept' }][Number(args.threadId) - 1];
          return { items: [{ id: 'm', role: 'assistant', runId: 'run', text: JSON.stringify(reply) }], hasMore: false };
        }
        return { items: [] };
      }
    }
  };
  const args = ['run', '--live', '--backend', 't3', ...preset, ...policy, '--json'];
  const rejected = await cli([...args, '--retry-effort-fallback'], io);
  assert.equal(rejected.code, 1);
  assert.match(rejected.err, /policy denied[\s\S]*operations.*voting retry.*medium/);
  assert.deepEqual(rejected.calls, []);
  assert.equal(launches.length, 0);

  providers[0].canRunChildTask = false;
  const unavailable = await cli(args, io);
  assert.equal(unavailable.code, 1);
  assert.match(unavailable.err, /codex.*unavailable/);
  assert.equal(launches.length, 0);
  providers[0].canRunChildTask = true;

  const preview = await cli(['plan', ...preset, ...policy, '--json'], io);
  const [judge, first, second] = JSON.parse(preview.out).participants;
  assert.ok(requests.every(name => name === 't3_project_list'));
  const allowed = await cli(args, io);
  assert.equal(allowed.code, 0, allowed.err);
  const choices = [first.phases.deliberation, second.phases.deliberation, judge.phases.audit,
    first.phases.voting, second.phases.voting];
  assert.deepEqual(launches.map(s => [s.model, Object.values(s.options)[0]]),
    choices.map(s => [s.model, s.effort]));
});
