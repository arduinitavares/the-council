import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { installSkill } from '../../scripts/install-skill.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
const SOURCE_SKILL_PATH = path.join(REPO_ROOT, 'skills', 'ask-council', 'SKILL.md');
const MIRROR_SKILL_PATH = path.join(REPO_ROOT, '.agents', 'skills', 'ask-council', 'SKILL.md');

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function assertRegularFile(filePath, label) {
  assert.ok(fs.existsSync(filePath), `${label} must exist`);
  const stat = fs.lstatSync(filePath);
  assert.equal(stat.isSymbolicLink(), false, `${label} must not be a symlink`);
  assert.equal(stat.isFile(), true, `${label} must be a regular file`);
}

function extractSection(markdown, startHeading, endHeading) {
  const startIdx = markdown.indexOf(startHeading);
  assert.notEqual(startIdx, -1, `Missing section heading: ${startHeading}`);
  const endIdx = markdown.indexOf(endHeading, startIdx + startHeading.length);
  assert.notEqual(endIdx, -1, `Missing following heading: ${endHeading}`);
  return markdown.slice(startIdx, endIdx).trimEnd();
}

describe('Issue #111: Worked gRPC load-balancing condition & skill mirror parity', () => {
  it('keeps skills/ask-council/SKILL.md and .agents/skills/ask-council/SKILL.md as regular files with identical SHA-256 digests', () => {
    assertRegularFile(SOURCE_SKILL_PATH, 'skills/ask-council/SKILL.md');
    assertRegularFile(MIRROR_SKILL_PATH, '.agents/skills/ask-council/SKILL.md');

    const sourceDigest = sha256File(SOURCE_SKILL_PATH);
    const mirrorDigest = sha256File(MIRROR_SKILL_PATH);
    assert.equal(
      mirrorDigest,
      sourceDigest,
      'skills/ask-council/SKILL.md and .agents/skills/ask-council/SKILL.md must have identical SHA-256 digests'
    );
  });

  it('refuses a first install when project and user skills share a directory', t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'council-linked-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const userSkillsRoot = path.join(root, 'user');
    const workspaceSkillsRoot = path.join(root, 'project');
    fs.mkdirSync(userSkillsRoot);
    fs.symlinkSync(userSkillsRoot, workspaceSkillsRoot, 'dir');
    assert.throws(() => installSkill({ workspaceSkillsRoot, userSkillsRoot }), /linked skill directory/);
    assert.deepEqual(fs.readdirSync(userSkillsRoot), []);
    fs.unlinkSync(workspaceSkillsRoot);
    const project = path.join(workspaceSkillsRoot, 'ask-council');
    fs.symlinkSync(project, path.join(userSkillsRoot, 'ask-council'), 'dir');
    assert.throws(() => installSkill({ workspaceSkillsRoot, userSkillsRoot }), { code: 'ENOENT' });
    assert.equal(fs.existsSync(workspaceSkillsRoot), false);
  });

  it('installSkill copies skills/ask-council/SKILL.md byte-identically as real files into temp directories (replacing pre-existing symlinks)', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'council-issue-111-'));
    const tmpWorkspaceRoot = path.join(tmpRoot, 'workspace-skills');
    const tmpUserRoot = path.join(tmpRoot, 'user-skills');

    try {
      // Seed a symlink at one destination to prove installSkill replaces symlinks with real files.
      const preExistingDir = path.join(tmpWorkspaceRoot, 'ask-council');
      fs.mkdirSync(preExistingDir, { recursive: true });
      fs.symlinkSync(SOURCE_SKILL_PATH, path.join(preExistingDir, 'SKILL.md'));

      const result = installSkill({
        workspaceSkillsRoot: tmpWorkspaceRoot,
        userSkillsRoot: tmpUserRoot
      });

      const expectedWorkspaceDest = path.join(tmpWorkspaceRoot, 'ask-council', 'SKILL.md');
      const expectedUserDest = path.join(tmpUserRoot, 'ask-council', 'SKILL.md');
      assert.deepEqual(result.installedPaths, [expectedWorkspaceDest]);
      assert.equal(fs.existsSync(expectedUserDest), false);

      const sourceBytes = fs.readFileSync(SOURCE_SKILL_PATH);
      const sourceDigest = sha256File(SOURCE_SKILL_PATH);

      for (const destPath of result.installedPaths) {
        assertRegularFile(destPath, destPath);
        assert.equal(sha256File(destPath), sourceDigest, `${destPath} SHA-256 must match source`);
        assert.equal(
          Buffer.compare(fs.readFileSync(destPath), sourceBytes),
          0,
          `${destPath} must be byte-identical to skills/ask-council/SKILL.md`
        );
      }
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('aligns Final Answer, [C1], and [P4] in the audit example on L7 (request-level) or client-side load balancing and backend-hotspotting prevention', () => {
    const expectedPhrase = 'L7 (request-level) or client-side load balancing';

    for (const filePath of [SOURCE_SKILL_PATH, MIRROR_SKILL_PATH]) {
      const content = fs.readFileSync(filePath, 'utf8');
      assert.equal(
        content.includes('L7 client-side load balancing'),
        false,
        `${filePath} must not contain stale "L7 client-side load balancing" phrasing`
      );

      const verdictSection = extractSection(
        content,
        '### Reading an audit',
        '### Verdict Kinds'
      );

      const finalAnswerMatch = verdictSection.match(/^Final Answer:\n([^\n]+)/m);
      assert.ok(finalAnswerMatch, `${filePath} must contain Final Answer block in Verdict Interpretation`);
      const finalAnswerLine = finalAnswerMatch[1];
      assert.ok(
        finalAnswerLine.includes(expectedPhrase),
        `Final Answer must include "${expectedPhrase}"`
      );
      assert.match(
        finalAnswerLine,
        /prevent .*backend hotspotting/i,
        'Final Answer must explain preventing backend hotspotting'
      );

      const c1Match = verdictSection.match(/^\s*- \[C1\][^\n]+/m);
      assert.ok(c1Match, `${filePath} must contain [C1] clause in Verdict Interpretation`);
      assert.ok(
        c1Match[0].includes(expectedPhrase),
        `[C1] must include "${expectedPhrase}"`
      );
      assert.match(
        c1Match[0],
        /prevent backend hotspotting/i,
        '[C1] must mention preventing backend hotspotting'
      );

      const p4Match = verdictSection.match(/^\s*- \[P4\][^\n]+/m);
      assert.ok(p4Match, `${filePath} must contain [P4] proof in Verdict Interpretation`);
      assert.ok(
        p4Match[0].includes(expectedPhrase),
        `[P4] must include "${expectedPhrase}"`
      );
      assert.match(
        p4Match[0],
        /prevent backend hotspotting/i,
        '[P4] must mention preventing backend hotspotting'
      );
    }
  });

  it('keeps topic discussions independent of the old mandatory minimal-change suffix', () => {
    const source = fs.readFileSync(SOURCE_SKILL_PATH, 'utf8');
    const discussion = extractSection(source, '## Explore and Deliberate', '## Audit');
    assert.doesNotMatch(source, /append this sentence once|Ground your answer in the supplied evidence: recommend/i);
    assert.doesNotMatch(discussion, /smallest justified action|--live|--mock/);
    assert.match(discussion, /independent openings/i);
    assert.match(discussion, /peer challenges/i);
    assert.match(discussion, /answers and revisions/i);
    assert.match(discussion, /unchanged position/i);
  });
});
