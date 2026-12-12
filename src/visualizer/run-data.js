// Pure projections of one recorded Audit. This viewer never reads a current preset.
(function (root) {
  'use strict';

  function votingLimit(seat) {
    const valid = n => Number.isFinite(n) && n > 0;
    if (valid(seat.effectiveVotingTimeoutMs)) return seat.effectiveVotingTimeoutMs;
    const { votingTimeoutMs: vote, totalSeatBudgetMs: budget, timeoutMs: base } = seat;
    if (!valid(vote) || !valid(budget)) return null;
    const limit = Math.min(vote, budget);
    // Older serialized configs lose the explicit flag. A 90s default can be
    // capped by the base timeout, whereas an explicit 90s override need not be.
    if (seat._explicitVotingTimeout === false) return valid(base) ? Math.min(base, limit) : null;
    if (vote === 90000 && seat._explicitVotingTimeout == null && (!valid(base) || base < limit)) return null;
    return limit;
  }

  function nameOf(person) {
    const model = person?.model || '';
    const match = model.match(/\b(astra|neon|carbon|opus|sol|hydrogen)\b/i);
    return match ? match[1][0].toUpperCase() + match[1].slice(1) : model || person?.id || 'Unknown';
  }

  function project(run, snapshot, step) {
    const config = run?.initialConfig || {};
    const state = snapshot || {};
    const configured = config.seats || [];
    const seats = (state.seats ?? configured).map(s => {
      const recorded = configured.find(c => c.id === s.id);
      const seat = { ...recorded, ...s };
      return { ...seat, limit: votingLimit(seat) };
    });
    const counts = new Map();
    for (const s of seats) counts.set(nameOf(s), (counts.get(nameOf(s)) || 0) + 1);
    for (const s of seats) {
      const name = nameOf(s);
      s.displayName = counts.get(name) > 1 ? name + ' · ' + s.id : name;
    }
    const judge = state.judge || config.judge;
    const simulated = run?.mode === 'mock' || run?.simulated === true ||
      [...seats, judge].some(s => s?.harness === 'mock');
    const verdict = state.verdict;
    const inspecting = step >= 0;
    const kind = verdict?.kind || (!inspecting && run?.verdictKind);
    const consensus = kind === 'Unanimous Consensus';
    const done = !!kind || state.phase === 'completed' || (!inspecting && run?.isRunning === false);
    const candidate = verdict?.candidate || state.candidate;
    const headline = consensus ? candidate?.summary || 'Unanimous consensus' :
      kind || (done ? 'No verdict recorded' : candidate?.summary || 'Awaiting a proposal');
    const objections = (state.objections || []).filter(o => o.status !== 'withdrawn');
    const proofs = state.proofs || [];
    const active = seats.filter(s => s.status !== 'excused');
    const votes = active.filter(s => s.status === 'accepted').length;
    const tally = active.length ? votes + ' of ' + active.length + ' agree' : '';
    const status = consensus ? '✓ Consensus' : /^Dissent/i.test(kind) ? 'Dissent' : done ? 'Stopped' :
      !run ? 'Idle' : (state.phase || 'Starting').replaceAll('_', ' ');
    return { seats, judge, simulated, verdict, consensus, done, candidate, headline,
      objections, proofs, votes, tally, status, inspecting, round: state.round };
  }

  function example() {
    const topic = 'Can we roll back after migration?';
    const judge = { id: 'judge', model: 'gpt-6.3-astra', harness: 'mock' };
    const seats = ['gpt-6.3-astra', 'gemini-4-carbon (high)', 'gemini-4-neon (xhigh)', 'claude-opus-5-5 (medium)']
      .map((model, i) => ({ id: 'seat-' + (i + 1), model, harness: 'mock',
        votingTimeoutMs: 600000, totalSeatBudgetMs: 600000 }));
    const statements = [
      'Version 1 can read every original record.',
      'Version 2 saves changes in a new format.',
      'A rollback replaces the app, but leaves stored records alone.',
      'One updated record is enough to make a full rollback unsafe.'
    ];
    const proofs = statements.map((statement, i) => ({
      id: 'P' + (i + 1), seatId: seats[i].id, kind: 'derivation', scope: 'Migration',
      statement, status: 'admitted', source: 'Simulated migration notes', round: 1
    }));
    const candidate = { summary: 'Only before the first update.',
      clauses: [{ id: 'C1', context: 'After an update', citedProofIds: proofs.map(p => p.id),
        conclusion: 'The old app can’t read records edited in version 2. To roll back later, convert those records first.' }] };
    const verdict = { kind: 'Unanimous Consensus', candidate };
    const initialConfig = { topic, seats, judge, maxRounds: 3, minQuorum: 2 };
    const at = seconds => new Date(Date.UTC(2026, 0, 1, 0, 0, seconds)).toISOString();
    const steps = [19, 32, 49, 62, 107, 136].map((seconds, i) => {
      const proof = proofs[i];
      const phase = proof ? 'deliberation' : i === 4 ? 'voting' : 'completed';
      return {
        label: proof ? proof.statement : i === 4 ? 'Judge proposed a conclusion' : 'All four Seats agreed',
        timestamp: at(seconds),
        event: proof ? { type: 'SUBMIT_PROOF', seatId: proof.seatId } :
          { type: i === 4 ? 'JUDGE_AUDIT_AND_SYNTHESIZE' : 'CONSENSUS_REACHED' },
        stateSnapshot: { ...initialConfig, phase, round: 1,
          seats: seats.map((s, j) => ({ ...s, status: i === 5 ? 'accepted' : j <= i ? 'proof_submitted' : 'idle' })),
          proofs: proofs.slice(0, i + 1).map(p => proof ? { ...p, status: 'pending' } : p),
          candidate: i >= 4 ? candidate : null, verdict: i === 5 ? verdict : null }
      };
    });
    return { runId: 'example', simulated: true, initialConfig, steps, currentState: steps.at(-1).stateSnapshot,
      isRunning: false, startedAt: at(0), updatedAt: at(136), verdictKind: verdict.kind };
  }

  function discussionExample(mode) {
    const at = seconds => new Date(Date.UTC(2026, 0, 1, 9, 14, seconds)).toISOString();
    const session = {
      id: 'example', mode, simulated: true, project: 'Sketchbook',
      topic: mode === 'explore' ? 'Where could we save unfinished work?' : 'Should autosave update the shared original?',
      participants: [
        { id: 'A', role: 'Reliability', model: 'Astra 6.3 · xhigh' },
        { id: 'B', role: 'Collaboration', model: 'Carbon · high' },
        { id: 'C', role: 'Usability', model: 'Neon · xhigh' }
      ],
      events: [
        { kind: 'opening', from: 'A', text: 'Save changes to the original every few seconds so a crash costs almost nothing.' },
        { kind: 'opening', from: 'B', text: 'Keep a private draft. People often try ideas they don’t want to share yet.' },
        { kind: 'opening', from: 'C', text: 'Make it clear which version teammates can see.' },
        { kind: 'challenge', from: 'B', to: 'A', text: 'What if I open a shared sketch just to experiment with the colors?' },
        { kind: 'reply', from: 'A', to: 'B', text: 'I’d narrow that to personal files. Save experiments privately until the author publishes them.' }
      ].map((event, i) => ({ ...event, timestamp: at((i + 1) * 27) })),
      status: 'complete', startedAt: at(0), updatedAt: at(148),
      conclusion: mode === 'explore'
        ? 'Personal work can autosave in place. Shared work needs a private draft or explicit publishing. Test which choice makes visibility clearest.'
        : 'Save shared edits as private drafts. Update the original only when the author publishes.'
    };
    return { session, runId: session.id, startedAt: session.startedAt, updatedAt: session.updatedAt, isRunning: false };
  }

  root.CouncilRunData = { project, example, discussionExample, nameOf };
})(globalThis);
