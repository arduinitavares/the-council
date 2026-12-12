import fs from 'node:fs';
import { resolveRebuttalSeatConfig, resolveVotingSeatConfig } from '../engine/council-engine.js';
import { resolveRetryModelAndEffort } from '../engine/recovery.js';
import { HarnessRegistry } from '../harness/index.js';
import { ALLOWED_EFFORTS } from '../harness/model-utils.js';
import { STATIC_T3_CAPABILITIES, T3HarnessAdapter } from '../harness/t3.js';

export function readModelPolicy(file) {
  if (file === undefined) return null;
  let policy;
  try {
    policy = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`Cannot read --policy "${file}" (${error.code || 'invalid JSON'}).`);
  }
  if (!Array.isArray(policy?.allow) || !policy.allow.length || Object.keys(policy).length !== 1) {
    throw new Error('--policy must contain a non-empty "allow" array and no other keys.');
  }
  for (const [i, rule] of policy.allow.entries()) {
    if (!['judge', 'seat'].includes(rule?.role) ||
        !['codex', 'antigravity', 'cursor'].includes(rule.harness) ||
        typeof rule.model !== 'string' || !rule.model.trim() ||
        !Array.isArray(rule.efforts) || !rule.efforts.length ||
        !rule.efforts.every(e => e === null || ALLOWED_EFFORTS.includes(e)) ||
        Object.keys(rule).length !== 4) {
      throw new Error(`Invalid --policy allow[${i}]. Specify role, harness, model and supported efforts.`);
    }
  }
  return policy.allow;
}

function selection(adapter, model, reasoningEffort) {
  const translated = adapter.translateModelSelection(model, { reasoningEffort });
  const effort = translated.options ? Object.values(translated.options)[0] : null;
  return { model: translated.model, effort };
}

function describe({ model, effort }) {
  return `${model} (${effort ?? 'fixed'})`;
}

// Preview uses the adapter's static catalog with no transport. Live checks reuse
// the registry populated by healthCheck, including models added by the provider.
export function buildT3Plan(config, rules, registry = new HarnessRegistry({ backend: 't3', mcpClient: {} })) {
  const violations = [];
  function participant(role, original) {
    const { id, totalSeatBudgetMs } = original;
    const adapter = registry.get(original.harness);
    if (!(adapter instanceof T3HarnessAdapter)) {
      throw new Error(`${role} "${id}" requires a T3 harness.`);
    }
    const harness = adapter.provider;
    const maxRetries = role === 'judge' ? config.maxRetriesPerJudge : config.maxRetriesPerSeat;

    function check(phase, choice) {
      if (!rules) return;
      const allowed = rules.filter(r => r.role === role && r.harness === harness && r.model === choice.model);
      if (!allowed.some(r => r.efforts.includes(choice.effort))) {
        const reason = allowed.length ? 'effort not allowed' : 'model not allowed for this role and harness';
        violations.push(`${role} "${id}" ${phase}: ${harness} ${describe(choice)} — ${reason}`);
      }
    }

    function phase(name, input, timeoutMs) {
      const label = `${role} "${id}" ${name}`;
      try {
        const choice = selection(adapter, input.model, input.reasoningEffort);
        check(name, choice);
        const result = { ...choice, timeoutMs };
        if (config.retryEffortFallback && maxRetries > 0) {
          const caps = adapter.getVerifiedCapabilities();
          const retry = resolveRetryModelAndEffort({
            harness, model: input.model, reasoningEffort: input.reasoningEffort,
            hasExplicitReasoningEffort: original._explicitReasoningEffort,
            retryEffortFallback: true,
            capabilityCatalog: caps?.selectors,
            verifiedCapabilities: caps ?? { models: STATIC_T3_CAPABILITIES[harness] }
          });
          if (!retry.supported) throw new Error(`retry: ${retry.error}`);
          result.retry = selection(adapter, retry.effectiveModel, retry.effectiveEffort);
          check(`${name} retry`, result.retry);
        }
        return result;
      } catch (error) {
        throw new Error(`${label}: ${error.message}`);
      }
    }

    const base = Math.min(totalSeatBudgetMs, adapter.resolveTimeoutMs(original.model, original.timeoutMs ?? config.timeoutMs));
    const phases = {};
    if (role === 'judge') {
      phases.audit = phase('audit', original, base);
    } else {
      phases.deliberation = phase('deliberation', original, base);
      if (config.maxRounds > 1) {
        const rebuttal = resolveRebuttalSeatConfig(original, config, { harness: adapter });
        phases.rebuttal = phase('rebuttal', rebuttal, rebuttal.rebuttalTimeoutMs);
      }
      const vote = resolveVotingSeatConfig(original, config);
      phases.voting = phase('voting', vote, vote.votingTimeoutMs);
      phases.voting.configuredTimeoutMs = original.votingTimeoutMs;
    }
    return { role, id, harness, totalSeatBudgetMs, maxRetries, phases };
  }

  const participants = [participant('judge', config.judge), ...config.seats.map(s => participant('seat', s))];
  return {
    backend: 't3', availability: 'unverified',
    policy: !rules ? 'unchecked' : violations.length ? 'denied' : 'allowed',
    maxRounds: config.maxRounds, minQuorum: config.minQuorum,
    retryEffortFallback: config.retryEffortFallback,
    participants, violations
  };
}

export function formatT3Plan(plan) {
  const lines = [
    `T3 Audit preview · policy ${plan.policy} · live availability ${plan.availability}`,
    `Rounds up to ${plan.maxRounds} · quorum ${plan.minQuorum} · retry effort fallback ${plan.retryEffortFallback ? 'enabled' : 'disabled'}`
  ];
  for (const p of plan.participants) {
    lines.push(`${p.role} "${p.id}" · ${p.harness} · phase budget ${p.totalSeatBudgetMs} ms · max retries ${p.maxRetries}`);
    for (const [name, phase] of Object.entries(p.phases)) {
      const limit = phase.configuredTimeoutMs ? ` (configured ${phase.configuredTimeoutMs} ms)` : '';
      const retry = phase.retry ? ` · fallback retry ${describe(phase.retry)}` : '';
      lines.push(`  ${name}  ${describe(phase)} · up to ${phase.timeoutMs} ms${limit}${retry}`);
    }
  }
  return [...lines, ...plan.violations.map(v => `Denied: ${v}`)].join('\n');
}
