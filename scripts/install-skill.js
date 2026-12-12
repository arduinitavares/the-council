#!/usr/bin/env node
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const PACKAGE_ROOT = path.resolve(import.meta.dirname, '..');
const SOURCE_SKILL_PATH = path.join(PACKAGE_ROOT, 'skills', 'ask-council', 'SKILL.md');

// An existing ancestor can link the two scopes before the first install.
function destination(dir) {
  // A dangling link must fail realpath instead of looking like a new directory.
  if (fs.lstatSync(dir, { throwIfNoEntry: false })) return fs.realpathSync(dir);
  const parent = path.dirname(dir);
  if (parent === dir) return dir;
  return path.join(destination(parent), path.basename(dir));
}

/** Update one discovery root. Keep customized copies recoverable. */
export function installSkill({ scope = 'project', workspaceSkillsRoot, userSkillsRoot } = {}) {
  if (scope !== 'project' && scope !== 'user') throw new Error('Expected project or user scope.');
  const project = path.resolve(workspaceSkillsRoot || path.join(PACKAGE_ROOT, '.agents', 'skills'));
  const user = path.resolve(userSkillsRoot || path.join(os.homedir(), '.agents', 'skills'));
  const [selected, other] = scope === 'user' ? [user, project] : [project, user];
  const dir = path.join(selected, 'ask-council');
  const target = path.join(dir, 'SKILL.md');
  const otherFile = path.join(other, 'ask-council', 'SKILL.md');
  const template = fs.readFileSync(SOURCE_SKILL_PATH, 'utf8');
  const source = Buffer.from(scope === 'user'
    ? template.replace('<!-- installed-council -->', () => 'Installed executable `' + path.join(PACKAGE_ROOT, 'bin', 'council') + '`')
    : template);
  const otherPath = fs.existsSync(otherFile) ? otherFile : undefined;

  if (fs.lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink() ||
      destination(dir) === destination(path.dirname(otherFile))) {
    throw new Error(`Check the linked skill directory before syncing: ${dir}`);
  }
  fs.mkdirSync(dir, { recursive: true });

  const current = fs.lstatSync(target, { throwIfNoEntry: false });
  let backupPath;
  if (!current?.isFile() || !fs.readFileSync(target).equals(source)) {
    if (current?.isFile()) {
      backupPath = `${target}.bak-${randomUUID()}`;
      fs.copyFileSync(target, backupPath, fs.constants.COPYFILE_EXCL);
    }
    // Rename replaces a file symlink without writing through it.
    const temp = path.join(dir, `.sync-${randomUUID()}`);
    fs.writeFileSync(temp, source, { flag: 'wx' });
    try {
      fs.renameSync(temp, target);
    } finally {
      fs.rmSync(temp, { force: true });
    }
  }

  return { sourcePath: SOURCE_SKILL_PATH, installedPaths: [target], otherPath, backupPath };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length && !['--project', '--user'].includes(args[0]))) {
    console.error('Usage: npm run sync-skills -- [--project | --user]');
    process.exitCode = 1;
  } else {
    const scope = args[0] === '--user' ? 'user' : 'project';
    const { installedPaths, otherPath, backupPath } = installSkill({ scope });
    console.log(`Synced ${scope} skill: ${installedPaths[0]}`);
    if (backupPath) console.log(`Previous contents saved at ${backupPath}`);
    if (otherPath) {
      console.log(`Another copy exists at ${otherPath}. Both may appear in this project. Compare your edits and move the unused copy outside the skills directories.`);
    }
  }
}
