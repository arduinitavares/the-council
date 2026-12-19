# Triage Labels

The skills speak in terms of five canonical triage roles. This file maps those roles to the actual label strings used in this repo's issue tracker.

| Label in mattpocock/skills | Label in our tracker | Meaning                                  |
| -------------------------- | -------------------- | ---------------------------------------- |
| `needs-triage`             | `needs-triage`       | Maintainer needs to evaluate this issue  |
| `needs-info`               | `needs-info`         | Waiting on reporter for more information |
| `ready-for-agent`          | `ready-for-agent`    | Fully specified, ready for an AFK agent  |
| `ready-for-human`          | `ready-for-human`    | Requires human implementation            |
| `wontfix`                  | `wontfix`            | Will not be actioned                     |

When a skill mentions a role (e.g. "apply the AFK-ready triage label"), use the corresponding label string from this table.

Edit the "Label in our tracker" column to match whatever vocabulary you actually use.

## Automatic triage

With `AI_TRIAGE_ENABLED=true`, the [caller](../../.github/workflows/issue-triage.yml)
starts one assessment when the owner opens an undecided issue. Sol 6.2 receives
the issue, project rules, selected excerpts and an index of available passages.
It can request more excerpts to resolve a specific question. Each request uses
OpenAI API credits and must add new evidence. All requests share five minutes.
Sol has no tools. A separate job rechecks the issue before adding labels.

Check the Actions summary for missing evidence or questions. Missing guidance
or an API failure leaves labels unchanged. Follow up manually. Set
`AI_TRIAGE_ENABLED=false` to pause new assessments. The former workflow ignores this
switch. To roll back, disable the workflow in Actions first, then revert the
migration as a whole and verify the restored files before enabling it again.

Triage adds a category (`bug` or `enhancement`)
and one state from the table, excluding `wontfix`. The Actions run summary holds
the rationale, acceptance checks and questions. No issue comments are posted.

Leave the state unset when opening an issue for automatic triage. An existing
state, conflicting categories, a closed or locked issue, or a changed title or
body skips labeling. Edits and reopens do not trigger another assessment. Use
interactive `/triage` for follow-up or change the labels directly.

`ready-for-agent` means you can start implementation in Codex. The label starts
no coding job.
