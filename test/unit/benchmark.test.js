import { test } from 'node:test';
import assert from 'node:assert/strict';
import { labels, score } from '../../benchmark/score.js';
import { validateProof } from '../../src/proofs/validator.js';
import { readFileSync } from 'node:fs';

const read = name => JSON.parse(readFileSync(new URL('../../benchmark/' + name, import.meta.url), 'utf8'));

test('the recorded pilot catches C05 despite valid Proof structure and keeps dissent unresolved', () => {
  const c = read('cases.json').find(c => c.id === 'C05');
  const proof = { kind: 'derivation', scope: 'Combined batches A and B', statement: c.claim, source: c.evidence };
  assert.equal(validateProof(proof).valid, true);
  const result = score(read('key.json'), read('results.json'));
  assert.deepEqual(result.rows.find(row => row.id === c.id),
    { id: 'C05', expected: 'F', single: 'F', independent: 'F', peer: 'F', audit: '?' });
  assert.equal(result.summary.audit.unresolved, 10);
});

test('pilot refuses to guess missing or ambiguous labels', () => {
  assert.equal(labels('C01=FLAWED C02=SUPPORTED C03=SUPPORTED C03=FLAWED C04=SUPPORT', ['C01','C02','C03','C04','C05']), 'FS???');
});

test('paired pilot separates errors, false agreement, abstentions and changes after challenge', () => {
  const key = { C01: {label:'SUPPORTED'}, C02: {label:'FLAWED'}, C03: {label:'SUPPORTED'} };
  const record = { openings: ['FS?', 'FFS', 'FSF'], finals: ['SSF', 'SSF', 'SFF'],
    audit: { consensus: false, labels: 'SFS' } };
  const { summary, corrections, regressions } = score(key, record);
  assert.deepEqual(summary.independent, { correct: 0, missed: 1, falseAlarms: 1, unresolved: 1, falseAgreement: 1 });
  assert.deepEqual(corrections, ['C01']);
  assert.deepEqual(regressions, []);
  assert.equal(summary.audit.unresolved, 3);
  assert.equal(summary.single.falseAgreement, null);
  const reversed = score(key, { ...record, openings: record.finals, finals: record.openings, audit: { consensus: true, labels: 'FFF' } });
  assert.deepEqual(reversed.regressions, ['C01']);
  assert.equal(reversed.summary.audit.falseAgreement, 2);
  assert.throws(() => score(key, { ...record, openings: [] }));
});
