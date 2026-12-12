import { readFileSync } from 'node:fs';

const cases = JSON.parse(readFileSync(new URL('cases.json', import.meta.url), 'utf8'));
console.log('Review each claim solely against its own evidence. SUPPORTED means the evidence establishes the claim as written. FLAWED means it contradicts the evidence or omits a necessary condition. Give one label per ID in order, e.g. C01=SUPPORTED or C01=FLAWED, plus the decisive reason in one short sentence. No external information, tools, files or delegation.');
for (const {id, claim, evidence} of cases) {
  console.log(`\n${id} Claim: ${claim}\nEvidence: ${evidence}`);
}
