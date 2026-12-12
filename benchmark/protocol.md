# Matched review pilot

## Question

Does peer challenge catch mistakes that survive individual review? Test one batch of ten synthetic claims. Each claim has its own evidence. A claim is supported only if the evidence establishes it as written, including its scope. A missing condition counts as a flaw. Apply the same standard to all arms.

## Freeze before collecting replies

- Freeze this protocol, `cases.json`, `key.json` and `packet.js` before collecting labels. Have a second reviewer check the answer key. Keep the key out of every participant message. No files, tools or external evidence are needed.
- Score the first explicit binary label per case ID in the requested answer list. An absent, conflicting, malformed or late label is unresolved. Count only labels, without considering rhetoric, model identity or the judge's explanation. The key includes reasons for independent verification.
- Measure missed flaws and false alarms on controls separately. A wrong unanimous label is false agreement. For Audit, count only a unanimous final Verdict. Keep dissent, missing answers and timeouts visible. They cannot earn correct answers or count as consensus.
- Pair results by case. For each arm, show correct, incorrect and unresolved labels. Report corrections and regressions after peer challenge. Give counts, not significance tests. One shared batch gives correlated results and only one elapsed time per method.

## Collection

1. Give the same packet from `node benchmark/packet.js` separately to Sol 6.2 high (A), Carbon high (B) and Neon xhigh (C) on T3. Collect all three before sharing replies. A's opening is the strong individual baseline. Take a majority of at least two explicit opening labels per case for the independent panel.
2. Reuse those threads. Each participant challenges one peer in a ring, including when they agree. Send the addressed challenge to each original author for a reply and a full revised label list. Apply the same majority rule to those final labels. Retain the opening and final votes separately.
3. Give the identical packet to the formal Audit engine with `t3-routine`, the example policy and no workspace. Sol and Carbon submit Proofs, Neon judges, and both Seats vote. Use one round without retries. Request the labels in the Candidate summary. Judge and Seat roles follow the engine's response contracts. A single proof can assess the entire batch.

The live pilot is opt-in. Before running, agree on a spend limit and use only included capacity within that limit. No paid overflow, resets or purchases. Cap at nine discussion turns and five Audit turns, six minutes per discussion turn, five minutes per Audit turn and ten minutes for a vote. Stop on unavailable capacity. Never replace a missing model. No test or scoring command starts a live run.

Use elapsed time from first start to last completion for each parallel pass and sum the passes for the peer arm, excluding time between passes spent by the operator. The individual arm uses A's opening time. Time the Audit command end to end. Report actual costs only when available. Reused openings count toward the time and logical calls of each method, but run only once.

## Interpretation

The pilot scores classification on the supplied evidence, not explanation quality. The comparison changes both protocol and participant roles for Audit. Even a perfect result does not demonstrate that broader engineering decisions improve. Recommend optimization only for a reproducible bottleneck or quality failure.
