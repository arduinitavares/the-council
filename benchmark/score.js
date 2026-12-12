import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const read = name => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));

// No answer key or participant names enter label extraction.
export function labels(text, ids) {
  const votes = new Map(ids.map(id => [id, new Set()]));
  for (const [, id, label] of text.matchAll(/\b(C\d{2})\s*=\s*(SUPPORTED|FLAWED)\b/g)) {
    votes.get(id)?.add(label[0]);
  }
  return ids.map(id => votes.get(id).size === 1 ? [...votes.get(id)][0] : '?').join('');
}

function majority(votes) {
  return ['S', 'F'].find(label => votes.filter(v => v === label).length >= 2) ?? '?';
}

export function score(key, record) {
  const ids = Object.keys(key);
  const { openings, finals, audit } = record;
  if (openings.length !== 3 || finals.length !== 3 ||
      ![...openings, ...finals, audit.labels].every(s => typeof s === 'string' && s.length === ids.length && /^[SF?]+$/.test(s))) {
    throw new Error('Expected three openings, three replies and one Audit, each with one S, F or ? per case.');
  }
  const rows = ids.map((id, i) => ({
    id, expected: key[id].label[0],
    single: openings[0][i],
    independent: majority(openings.map(s => s[i])),
    peer: majority(finals.map(s => s[i])),
    audit: audit.consensus ? audit.labels[i] : '?'
  }));
  const summary = {};
  for (const [arm, panel] of Object.entries({ single: null, independent: openings, peer: finals, audit: [audit.labels] })) {
    const m = { correct: 0, missed: 0, falseAlarms: 0, unresolved: 0, falseAgreement: panel ? 0 : null };
    rows.forEach((row, i) => {
      if (row[arm] === '?') m.unresolved++;
      else if (row[arm] === row.expected) m.correct++;
      else {
        if (row.expected === 'F') m.missed++;
        else m.falseAlarms++;
        if (panel?.every(s => s[i] === row[arm])) m.falseAgreement++;
      }
    });
    summary[arm] = m;
  }
  const changed = rows.filter(r => r.independent !== r.peer);
  return { rows, summary,
    corrections: changed.filter(r => r.peer === r.expected).map(r => r.id),
    regressions: changed.filter(r => r.independent === r.expected).map(r => r.id)
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = score(read('key.json'), read('results.json'));
  console.table(result.rows);
  console.table(result.summary);
  console.log('Peer corrections', result.corrections, 'Regressions', result.regressions);
}
