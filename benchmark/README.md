# Does a second opinion catch more mistakes?

In this pilot, Sol alone caught all six flaws and accepted all four controls. A three-person panel reached the same answers before and after peer challenge. **Keep the engine unchanged.** Use harder cases with plausible counterarguments before investing in another round of discussion. A single timeout warrants a repeat measurement if another pilot is approved.

## Results on one shared batch

| Method | Correct | Missed flaws | False alarms | Wrong unanimity | Unresolved | Timeouts | Calls | Elapsed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Sol alone | 10 | 0 | 0 | — | 0 | 0 | 1 | 11.32 s |
| Independent majority | 10 | 0 | 0 | 0 | 0 | 0 | 3 | 69.49 s |
| Majority after challenge | 10 | 0 | 0 | 0 | 0 | 0 | 9 | 146.32 s |
| Formal Audit | 0 | 0 | 0 | 0 | 10 | 1 | 2 | 300.26 s |

All three participants returned the same ten labels twice. Peer exchange added 76.83 seconds to independent review, with zero corrections or regressions. It did sharpen one explanation. On C02 the affinity example disproves the routing claim, but the evidence says nothing about retries without tokens. Explanation quality was outside the score.

The Audit ended in dissent below quorum. Sol submitted a Proof in 9.38 seconds. Carbon timed out during deliberation at five minutes. The Judge and voters never ran. The zero error counts for Audit reflect zero decisions. This run cannot establish the quality of a completed Audit or a persistent provider bottleneck.

The individual and panel arms reused opening responses. There were 11 actual provider turns in total. The discussion and Audit overlapped in time. No per-call monetary costs were reported. Only included usage was authorized, with zero paid overflow.

## Reproduce the score offline

Run these commands from the repository root.

```sh
node benchmark/score.js
node --test test/unit/benchmark.test.js
```

[Results](results.json) record C01 to C10 in order. S means supported, F means flawed and ? means unresolved. Each discussion array follows Sol 6.2 high, Carbon high, Neon xhigh. Count two matching labels for a majority. Audit requires unanimity from a quorum. The [protocol](protocol.md), [cases](cases.json), [packet generator](packet.js) and independently checked [answer key](key.json) were fixed before collection. Scoring uses only the labels. C05's incorrect arithmetic passes the structural Proof guard, as the offline test demonstrates. Participants saw its statement and evidence as plain text.

This small, correlated sample left no headroom for a classification gain. C04 treats the stated commit conditions as the complete rule. C06 tests a general rollback guarantee, even though a read-only run could roll back safely. Clarify those assumptions in future cases. A single batch cannot predict performance on real engineering decisions.

## Optional live replication

Obtain a separate spend limit before collecting new answers. Follow the [collection procedure and time caps](protocol.md) with the packet printed by `node benchmark/packet.js`. The formal arm uses Sol and Carbon as Seats and Neon as Judge, at the efforts above. The [Audit configuration](audit.json) limits it to one round without retries, five minutes per submission and ten minutes per vote subject to the Seat budget. Preview it offline with `bin/council plan --config benchmark/audit.json --policy docs/t3-routine-policy.json`.

Only after approval, run the live arm in a fresh directory for results. This command consumes provider capacity.

```sh
out=$(mktemp -d)
node benchmark/packet.js > "$out/packet.md"
bin/council run --live --backend t3 --config benchmark/audit.json \
  --policy docs/t3-routine-policy.json --evidence "$out/packet.md" \
  --output-dir "$out/runs" --telemetry-dir "$out/telemetry" --json > "$out/result.json"
```
