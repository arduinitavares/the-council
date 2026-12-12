# The Council

> Compare independent viewpoints, challenge assumptions and see what changed. Use the proof engine for formal audits.

## Start a discussion

Use [Ask Council](skills/ask-council/SKILL.md) for a discussion or an evidence-backed audit. This checkout already includes the project skill. No install is needed here.

- After editing the source, run `npm run sync-skills` to refresh only the project copy.
- To use the skill in other projects, run `npm run sync-skills -- --user` to update only `~/.agents/skills/ask-council/SKILL.md`.

If both copies are visible in this project, you may see two menu entries. Sync reports the other path and leaves it alone. Compare any customizations and move the unused user copy outside the skills directory if you only need the project copy. Sync saves a changed destination beside it as `SKILL.md.bak-…` before replacement.

| Request | What happens |
| --- | --- |
| `/ask-council Explore the trade-offs of autosave` | Participants map alternatives and question the assumptions behind them. |
| `/ask-council Should this editor save directly to the original file?` | Participants give independent views, challenge a peer and respond before the moderator recommends a course. |
| `/ask-council Audit the migration against this compatibility contract using the proof engine` | A judge checks evidence and proposes a resolution for a vote. |

In a discussion, the coordinator circulates arguments under stable labels. A participant might support automatic saving, learn that users frequently experiment on shared originals, and narrow their proposal to private drafts. The moderator reports that change only if the participant actually made it. Agreement, a conditional recommendation and a clear unresolved disagreement are all valid outcomes.

## Choose participants

Use one T3 config across projects. Choose [the four-seat preset](configs/t3-best-of-families.json), [the routine preset](configs/t3-routine.json) or a custom JSON file with explicit `seats` and `judge`. Create `~/.agents/skills/ask-council/roster.json` with the absolute path to that file. Replace the example path with your own.

```json
{ "config": "/absolute/path/to/the-council/configs/t3-best-of-families.json" }
```

Syncing the skill leaves this file alone. Without it, the skill uses your explicit selection or asks you to choose participants.

Run `bin/council discuss --roster` to preview the participant labels, model selections and Audit judge without starting a session. Explore and Deliberate use every seat. Audit adds the separate judge. New discussions reject a different lineup or effort. Existing sessions keep their original participants. The moderator must still check T3 availability and permissions before launch.

## Watch a session

Open [the local viewer](src/visualizer/index.html) in your browser. On macOS, run `open src/visualizer/index.html` from this checkout. **Latest run** follows the newest session across modes. Select a discussion by project and topic or use the session URL from the moderator to follow just that discussion. **Follow** pauses or resumes updates.

**Explore** and **Deliberate** show short participant summaries, directed challenges, replies and the moderator’s conclusion. Updates appear when the moderator records them. An exchange can end in disagreement. **Audit** shows evidence, votes and a formal verdict. Increasing `--rounds` only raises the Audit limit.

Syncing the user skill records the absolute path to this installation. Repeat the sync if you move it. New discussions in any project will use this viewer. For a discussion already underway, ask the moderator to reload the skill, start recording and share the session link. Earlier messages are only shown if the moderator summarizes them as catch-up.

The moderator pipes JSON to `bin/council discuss` at start, during the exchange and at completion. See [the recording steps](skills/ask-council/SKILL.md#live-viewer) or `bin/council discuss --help`. Summaries persist in the installation’s git-ignored `.council/discussions/` directory. The selector keeps the newest discussion and up to 24 others by most recent update. Keep the session URL to reopen an older one. Ask the moderator to skip recording for sensitive work.

## Preview a T3 Audit

From the repository root, check the [routine preset](configs/t3-routine.json) against its [example policy](docs/t3-routine-policy.json).

```sh
bin/council plan --preset t3-routine --policy docs/t3-routine-policy.json
```

The preview runs offline. It uses the bundled T3 model catalog, launches no participants and leaves live availability unverified. Add `--json` for structured output. You can also pass `--config path/to/audit.json` and the same roster and timeout overrides you intend to use for a run.

For a future Audit, copy [configs/t3-routine.json](configs/t3-routine.json) and edit the roster, models, efforts or timeouts in your copy. Check it with `bin/council plan --config path/to/audit.json --policy docs/t3-routine-policy.json` before using the same `--config` and policy for a live run.

The routine preset uses Sol at high effort and Carbon at high effort as Seats, with Neon at xhigh as Judge. It preserves effort through voting and rebuttal. Voting allows 600,000 ms per Seat. Try `--seat-budget 145000` to see the effective first vote drop to 145,000 ms. Retries share the remaining phase budget. With `--retry-effort-fallback`, the preview also checks possible lower-effort retries after a timeout or tool denial. The example policy rejects those reductions.

Copy the policy to a location you control and adjust its `allow` rules for your task. Each rule matches a role (`seat` or `judge`), harness, canonical model ID and list of allowed efforts. Use `[null]` for a model with fixed effort. A missing or malformed file supplied to `--policy` stops the command. Omitting the flag leaves operator policy unchecked. The CLI does not read personal policy documents.

## Quickstart for a live Audit

Use Node.js 22 or newer and run these commands from the repository root. If T3 needs authentication, run `bin/council login t3 --no-browser` and open its authorization URL.

After previewing the preset, pass the same policy to the live command. T3 checks provider availability and the CLI checks the resolved selections against the policy before launching any participant. Both commands exit with code 1 on a policy conflict and identify the role and phase. Replace `migration.md` with your evidence file. A live Audit can consume credits.

```sh
bin/council run --live --backend t3 --preset t3-routine --policy docs/t3-routine-policy.json \
  --topic "Does the migration preserve client behavior?" --evidence migration.md
```

Copy the Audit viewer URL printed when the live run starts into your browser. `bin/council --help` also prints the absolute `file://` URL for [src/visualizer/index.html](src/visualizer/index.html). The viewer loads runs from `.council/runs` in this checkout, so leave off `--output-dir` to see your run there.

Append `?demo=explore`, `?demo=deliberate` or `?demo=1` (Audit) to the viewer URL to try a simulated session without calling providers. Select **My runs** to return to your recordings.

The viewer opens **Discussion** during an Audit and **Verdict** when it finishes. Select a participant in **Map** to see their contribution. **Settings** shows the selected run’s Seats, Judge and first-vote limits. Older runs show **Unknown** where the recording is incomplete. The moon button switches between light and dark. The viewer is read-only.

## Proof engine

The Council coordinates structured deliberation among an arbitrary roster of autonomous AI seats across multi-model Orca harnesses (`codex`, `antigravity`, `cursor`). Debates proceed in rounds where participants submit structured Proofs (`check | citation | benchmark | derivation`). A dedicated, non-voting Judge audits proofs, admits/rejects them, and synthesizes Candidate clauses strictly citing admitted Proof IDs. Active seats vote to accept or raise proof-backed objections.

Consensus requires unanimous acceptance from active seats, meeting minimum quorum (`minQuorum`, default 2), with zero open or preserved objections. If a seat suffers quota exhaustion or an unrecoverable fault, it transitions to Excused status, preserving prior turns and locking open objections into `preserved_excused` so that token exhaustion never manufactures false consensus. Telemetry streams seat activity in real time without phase disruption.

## Architecture

```
                  ┌──────────────────────────────────────────────┐
                  │              Topic Handoff                   │
                  └──────────────────────┬───────────────────────┘
                                         │
                                         ▼
                             ┌───────────────────────┐
                             │ ROSTER_CONFIGURATION  │
                             └───────────┬───────────┘
                                         │
                                         ▼
                             ┌───────────────────────┐
                             │       DISCOVERY       │ (Clarification Batches)
                             └───────────┬───────────┘
                                         │
                                         ▼
                             ┌───────────────────────┐
                        ┌───►│      DELIBERATION     │ (Submit Proofs)
                        │    └───────────┬───────────┘
                        │                │
                        │                ▼
                        │    ┌───────────────────────┐
                        │    │ JUDGE_AUDIT_SYNTHESIS │ (Audit & Proof-Bound Candidate)
                        │    └───────────┬───────────┘
                        │                │
                        │                ▼
                        │    ┌───────────────────────┐
           Next Round   │    │        VOTING         │ (Accept or Proof-Backed Object)
          (if < max)    │    └───────────┬───────────┘
                        │                │
                        │                ▼
                        │        [EVALUATE_ROUND]
                        │         /             \
                        │   No Objections     Objections Open / Preserved
                        │   & >= minQuorum     or Below Quorum / Round Limit
                        │       /                 \
                        │      ▼                   ▼
                        │ ┌──────────────┐     ┌──────────────┐
                        └─┤  Next Round  │     │DISSENT_REPORT│
                          └──────────────┘     │   (Verdict)  │
                                 │             └──────────────┘
                                 ▼
                         ┌─────────────────┐
                         │CONSENSUS_REACHED│
                         │    (Verdict)    │
                         └─────────────────┘
```

## Core Invariants

1. **Dynamic Seats with Souls (ADR 0001)**: Seats are defined by unique ID, harness (`codex`, `antigravity`, `cursor`), model/effort, and Soul (temperament or domain lens). Multiple seats may share the same model with different Souls.
2. **Direct Orca Harness Dispatch & Ephemeral Isolation (ADR 0002, R2: #15, #18, #37)**: Direct harness communication without legacy custody wrappers across `codex`, `antigravity`, and `cursor`:
   - **Codex Ephemeral & Hook Isolation (`--ephemeral --disable hooks`)**: All live seat and judge invocations pass `--ephemeral --disable hooks` to `codex exec`. `--ephemeral` isolates deliberation runs from disk session persistence (`~/.codex/sessions`), and `--disable hooks` prevents user hooks (`SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Stop`) from executing during Council turns while keeping `$CODEX_HOME/config.toml` and `$CODEX_HOME/auth.json` authentication active. Callers can opt into user hooks with `disableHooks: false` or full config isolation with `ignoreUserConfig: true` (`--ignore-user-config`).
   - **Verbatim Reasoning Effort Preservation**: Configured reasoning efforts (`low`, `medium`, `high`, `xhigh`, `max`) are mapped directly to Codex CLI flags (`-c model_reasoning_effort="<effort>"`). In particular, `max` is preserved verbatim without downscaling to `xhigh`. Specifying an unsupported effort string immediately raises a descriptive configuration error listing the allowed values.
   - **Provider Invocation Telemetry**: Every CLI execution records execution metadata—including `participantId`, `provider`, `tools`, `exitCode`, `durationMs`, and effective `argv` with deliberation prompts redacted (capturing prompt length and SHA-256 hash for privacy and auditability)—wired through `CouncilEngine`, `CouncilTelemetryEmitter`, and `VisualizerLiveWatcher` (`window.CouncilLatestLiveRun.providerCalls`).
3. **Judge Proof-Bound Synthesis (ADR 0003)**: Non-voting Judge audits proofs (`admitted` / `rejected`). Candidate clauses must cite at least one admitted Proof ID from the current round.
4. **Excused-Seat Objection Preservation (ADR 0003)**: Faulted/quota-exhausted seats are excused with turn retention. Open objections convert to `preserved_excused` and cannot be withdrawn by others, preventing manufactured false consensus.
5. **Real-Time Telemetry Decoupling**: `SEAT_TELEMETRY` events stream seat status updates without disturbing state machine phase transitions.
6. **Concurrent Seat Turns & Deterministic Reducer Ordering (ADR 0004, R3: #24)**: Active seats execute asynchronously in parallel during Deliberation (Proof Collection) and Confirmation (Voting) phases up to `maxConcurrentSeats` (defaulting to roster size, or 10). To prevent asynchronous completion race conditions, results are buffered and reduced onto the state machine in strict roster order, guaranteeing deterministic proof IDs (`P1..Pn`), objection IDs (`O1..On`), and reproducible state history.
7. **Read-Only Tool Policy & Verification Injections (R3: #25)**: Deliberation seats and the Judge enforce a strict tool access policy (`tools: 'none' | 'read-only'`, defaulting to `'read-only'`). Write tools are strictly forbidden and rejected at configuration validation. For `read-only` participants, verification directives are injected into prompt contracts instructing seats to inspect codebases, specifications, or benchmarks before submitting proofs or voting, and instructing the Judge to spot-check citations before admitting proofs. For `cursor-agent`, CLI invocation enforces `--mode plan` and `--sandbox enabled`.
8. **Configurable Time Budgets & Dynamic Effort-Scaled Timeouts (R3: #25)**: Per-turn timeouts (`timeoutMs`) can be configured globally or per-seat/judge. Unset timeouts dynamically scale by reasoning effort tier (`max`/`xhigh`: 300s, `high`: 240s, `medium`/`low`: 120s, default: 60s). Structured output extraction evaluates multi-block markdown code blocks in reverse order and extracts balanced-brace candidates, ensuring model outputs parse resiliently even when preceded by extensive read-only tool chatter.

Ordinary validation and quota retries preserve the phase's turn timeout within the remaining phase budget. Validation retries receive bounded corrective guidance. Timeout and headless-tool-denial recovery keeps a separate 90-second ceiling and the evidence-readiness gate before tools can be removed. Retry diagnostics record `turnTimeoutMs` and `timeoutReason`. Voting and rebuttal phase caps still apply.

`--retry-effort-fallback` is opt-in. It caps eligible timeout/denial recovery at medium effort without raising low effort or changing model families. Unsupported fallback fails explicitly. Antigravity capability preflight uses `agy models` when enabled. Requested and effective settings remain visible in retry diagnostics.

## Running tests

Use Node.js 22 or newer and npm 10 or newer. The test suite uses Node's native test runner (`node:test`).

```bash
# Run all tests
npm test

# Run unit tests
npm run test:unit

# Run integration tests
npm run test:integration

# Run e2e tests
npm run test:e2e
```

## Repository Layout

```
.
├── package.json                  # ESM ("type": "module"), Node >=22 target
├── src/
│   ├── index.js                  # Main library exports
│   ├── types.js                  # Domain contracts & JSDoc types
│   ├── machine/                  # Pure state machine (reducer, state, guards, constants)
│   ├── proofs/                   # Proof validation and indexing
│   ├── seats/                    # Dynamic seats, souls, roster management
│   ├── harness/                  # Orca harness adapters (codex, antigravity, cursor, mock)
│   ├── telemetry/                # Real-time observer pub/sub & snapshots
│   ├── engine/                   # Consensus engine coordinator
│   ├── visualizer/               # Audit viewer and live watcher
│   └── cli/                      # CLI entry point
├── test/
│   ├── unit/                     # Unit test suites
│   ├── integration/              # Multi-component integration tests
│   ├── e2e/                      # Opaque-box E2E test suites
│   └── fixtures/                 # Scenario fixtures
├── benchmark/                    # Matched review pilot and offline scoring
└── docs/
    ├── adr/                      # Architectural Decision Records
    └── prototype-context-pointer.md  # Prototype Governance Rule 6 pointer
```

## Prototype provenance

The [prototype context pointer](docs/prototype-context-pointer.md) records the original interactive prototype at commit `954e6ef` under Prototype Governance Rule 6.
