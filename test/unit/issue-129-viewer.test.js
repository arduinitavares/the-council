import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const context = {};
vm.runInNewContext(readFileSync(new URL('../../src/visualizer/run-data.js', import.meta.url), 'utf8'), context);
const { example, project } = context.CouncilRunData;

test('the simulated Audit distinguishes the current verdict from an earlier proposal', () => {
  const run = example();
  const now = project(run, run.currentState, -1);
  assert.equal(now.simulated, true);
  assert.equal(now.consensus, true);
  assert.equal(now.votes, 4);
  assert.equal(now.judge.id, 'judge');
  assert.equal(now.seats[0].limit, 600000);
  const earlier = project(run, run.steps[4].stateSnapshot, 4);
  assert.equal(earlier.done, false);
  assert.equal(earlier.consensus, false);
  assert.equal(earlier.votes, 0);
});

test('a recorded budget caps the selected Seat by ID without filling in historical settings', () => {
  const seats = [{ id: 'ops', votingTimeoutMs: 600000, totalSeatBudgetMs: 145000 },
    { id: 'client', timeoutMs: 30000, votingTimeoutMs: 90000, totalSeatBudgetMs: 60000 }];
  const run = { initialConfig: { seats, judge: { model: 'Recorded judge' } } };
  const state = { seats: [{ id: 'client' }, { id: 'ops', model: 'Recorded model' }] };
  const d = project(run, state, -1);
  assert.equal(d.seats[1].limit, 145000);
  assert.equal(d.seats[0].limit, null);
  assert.equal(d.judge.model, 'Recorded judge');
  const historic = project({ isRunning: false }, state, -1);
  assert.equal(historic.judge, undefined);
  assert.equal(historic.seats[1].model, 'Recorded model');
  assert.equal(historic.seats[1].limit, null);
  assert.equal(historic.simulated, false);
});

test('dissent and aborted preflight never promote a proposal to consensus', () => {
  const state = { candidate: { summary: 'Unsafe proposal' },
    objections: [{ status: 'withdrawn' }, { status: 'preserved_excused', reason: 'still open' }],
    verdict: { kind: 'Dissent Report (Below Quorum)' } };
  const d = project({ isRunning: false }, state, -1);
  assert.equal(d.status, 'Dissent');
  assert.equal(d.headline, state.verdict.kind);
  assert.equal(d.objections.length, 1);
  assert.equal(project({ isRunning: false, verdictKind: 'Aborted' }, null, -1).status, 'Stopped');
});

test('duplicate model names retain Seat identity and only active Seats count toward agreement', () => {
  const seats = [
    { id: 'reviewer', model: 'gemini-4-neon (xhigh)', status: 'accepted' },
    { id: 'operator', model: 'gemini-4-neon (xhigh)', status: 'accepted' },
    { id: 'other', model: 'gpt-6.2-sol', status: 'excused' }
  ];
  const d = project({ isRunning: false }, { seats, verdict: { kind: 'Unanimous Consensus' } }, -1);
  assert.equal(d.tally, '2 of 2 agree');
  assert.equal(d.seats[0].displayName, 'Neon · reviewer');
  assert.equal(d.seats[1].displayName, 'Neon · operator');
  assert.equal(d.seats[2].status, 'excused');
});
