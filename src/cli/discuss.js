import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import { homedir } from 'node:os';
import { basename, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const storageRoot = fileURLToPath(new URL('../../.council', import.meta.url));
const directory = join(storageRoot, 'discussions');
const sessionId = /^discussion-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const label = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/;
const sessionPrefix = 'globalThis.CouncilDiscussion = ';
const indexPrefix = 'globalThis.CouncilDiscussions = ';
const scriptEnd = ';\n';
const help = [
  'Usage: council discuss [--help | --roster]',
  'Use --roster before dispatch to preview the configured T3 participants and efforts.',
  'Pipe one JSON object to start, append events to, or finish a discussion.',
  'Start fields: mode (explore or deliberate), topic, participants, optional project.',
  'Append fields: id and events. Finish fields: id, status, conclusion, optional events.',
  'Send updates for the same discussion in order, waiting for each command to finish.',
].join('\n');

class DiscussionError extends Error {}

function object(value, field) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new DiscussionError(field + ' must be a JSON object.');
  }
  return value;
}

function nonempty(value, field) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new DiscussionError(field + ' must be nonempty text.');
  }
  return value.trim();
}

function choice(value, allowed, field) {
  if (!allowed.includes(value)) {
    throw new DiscussionError(field + ' must be one of: ' + allowed.join(', ') + '.');
  }
  return value;
}

async function readRoster() {
  const file = join(homedir(), '.agents', 'skills', 'ask-council', 'roster.json');
  if (!fs.lstatSync(file, { throwIfNoEntry: false })) return { configured: false };
  try {
    const profile = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!isAbsolute(profile.config)) throw new Error();
    const raw = JSON.parse(fs.readFileSync(profile.config, 'utf8'));
    if (!raw.judge?.model || !raw.seats?.length || !raw.seats.every(s => s.model)) throw new Error();
    const { resolveConfig } = await import('../engine/config.js');
    const { T3HarnessAdapter } = await import('../harness/t3.js');
    const config = resolveConfig(raw);
    const select = ({ harness, model, reasoningEffort }) =>
      new T3HarnessAdapter({ provider: harness, mcpClient: {} }).translateModelSelection(model, { reasoningEffort });
    const launches = config.seats.map((seat, i) => ({
      id: i < 26 ? String.fromCharCode(65 + i) : 'P' + (i + 1),
      modelSelection: select(seat),
    }));
    const participants = launches.map(({ id, modelSelection: { model, options } }) => {
      const effort = options && Object.values(options)[0];
      return { id, model: effort ? model + ' (' + effort + ')' : model };
    });
    return {
      configured: true, config: profile.config, participants, launches, judge: select(config.judge),
      askCouncilAstra63Xhigh: profile.askCouncilAstra63Xhigh === true,
    };
  } catch {
    throw new DiscussionError('Cannot resolve the Ask Council roster. Check roster.json and its absolute config path before dispatch.');
  }
}

function normalizeStart(input, roster) {
  const mode = choice(input.mode, ['explore', 'deliberate'], 'mode');
  const topic = nonempty(input.topic, 'topic');
  const project = input.project === undefined ? basename(process.cwd()) : nonempty(input.project, 'project');
  if (/[/\\:\x00-\x1f]/.test(project) || project === '.' || project === '..') {
    throw new DiscussionError('project must be a name without a path.');
  }
  if (!Array.isArray(input.participants) || input.participants.length === 0) {
    throw new DiscussionError('participants must be a nonempty array.');
  }

  const labels = new Set();
  const participants = input.participants.map((entry) => {
    const participant = object(entry, 'participant');
    const id = nonempty(participant.id, 'participant.id');
    if (!label.test(id) || labels.has(id)) {
      throw new DiscussionError('Participant IDs must be unique labels of up to 32 letters, digits, hyphens or underscores.');
    }
    labels.add(id);
    const normalized = { id };
    if (participant.model !== undefined) normalized.model = nonempty(participant.model, 'participant.model');
    if (participant.role !== undefined) normalized.role = nonempty(participant.role, 'participant.role');
    return normalized;
  });
  if (roster.configured && (participants.length !== roster.participants.length ||
      participants.some(({ id, model }, i) => id !== roster.participants[i].id || model !== roster.participants[i].model))) {
    throw new DiscussionError('Roster mismatch. Stop before dispatch and use the exact participants from council discuss --roster.');
  }
  return { mode, topic, project, participants };
}

function updateSession(input, session, timestamp) {
  if (session.status !== 'running') throw new DiscussionError('Discussion is already finished.');
  const finishing = input.status !== undefined;
  const status = finishing ? choice(input.status, ['complete', 'partial', 'stopped'], 'status') : 'running';
  const conclusion = finishing ? nonempty(input.conclusion, 'conclusion') : null;
  if (!finishing && input.conclusion !== undefined) throw new DiscussionError('A conclusion requires a finish status.');

  const entries = finishing && input.events === undefined ? [] : input.events;
  if (!Array.isArray(entries) || (!finishing && entries.length === 0)) {
    throw new DiscussionError('An event update requires a nonempty events array.');
  }
  const labels = new Set(session.participants.map(({ id }) => id));
  const events = entries.map((entry) => {
    const event = object(entry, 'event');
    const kind = choice(event.kind, ['opening', 'challenge', 'reply', 'withdrawal'], 'event.kind');
    const from = nonempty(event.from, 'event.from');
    const to = event.to === undefined ? undefined : nonempty(event.to, 'event.to');
    if (!labels.has(from) || (to !== undefined && !labels.has(to))) {
      throw new DiscussionError('Event participants must match labels in the discussion.');
    }
    if (kind === 'challenge' && to === undefined) throw new DiscussionError('A challenge requires event.to.');
    const text = nonempty(event.text, 'event.text');
    return { kind, from, ...(to !== undefined ? { to } : {}), text, timestamp };
  });
  return { ...session, events: [...session.events, ...events], updatedAt: timestamp, status, conclusion };
}

function checkDirectory(path, create) {
  if (create) fs.mkdirSync(path, { mode: 0o700, recursive: true });
  const stat = fs.lstatSync(path, { throwIfNoEntry: false });
  if (!stat) throw new DiscussionError('Unknown discussion ID.');
  if (!stat.isDirectory()) throw new DiscussionError('Discussion storage must use local directories.');
}

function loadSessions() {
  return fs.readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.js') && sessionId.test(entry.name.slice(0, -3)))
    .map(({ name }) => {
      // Pinned files are the source of truth. Read the fixed wrapper as JSON data.
      const script = fs.readFileSync(join(directory, name), 'utf8');
      if (!script.startsWith(sessionPrefix) || !script.endsWith(scriptEnd)) {
        throw new DiscussionError('Invalid discussion file.');
      }
      const session = JSON.parse(script.slice(sessionPrefix.length, -scriptEnd.length));
      if (session?.id !== name.slice(0, -3) || !Number.isFinite(Date.parse(session.updatedAt))) {
        throw new DiscussionError('Invalid discussion file.');
      }
      return session;
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
}

function script(prefix, data) {
  const json = JSON.stringify(data).replace(/[<>&\u2028\u2029]/g, (char) =>
    '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0')
  );
  return prefix + json + scriptEnd;
}

function publish(name, contents) {
  const target = join(directory, name);
  const temp = target + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temp, contents, { mode: 0o600, flag: 'wx' });
    fs.renameSync(temp, target);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

function recentIndex() {
  const sessions = loadSessions();
  const recent = sessions.slice(0, 25);
  const newest = sessions.reduce((a, b) => a.startedAt >= b.startedAt ? a : b);
  if (!recent.includes(newest)) recent[recent.length - 1] = newest;
  return script(indexPrefix, recent);
}

function refreshIndex() {
  // Each moderator owns one pinned file. Recheck after publishing in case
  // another project changed its file while we were building the shared list.
  let next = recentIndex();
  while (true) {
    const snapshot = next;
    publish('index.js', snapshot);
    next = recentIndex();
    if (next === snapshot) return;
  }
}

function record(input, roster) {
  const starting = input.id === undefined;
  const start = starting ? normalizeStart(input, roster) : null;
  if (!starting && (typeof input.id !== 'string' || !sessionId.test(input.id))) {
    throw new DiscussionError('Invalid discussion ID.');
  }
  checkDirectory(storageRoot, starting);
  checkDirectory(directory, starting);

  if (starting) return save(input, start);

  // Reject overlapping commands for one discussion before either can read
  // stale state. Each CLI process announces itself before checking for peers.
  const prefix = input.id + '.writer-';
  const marker = prefix + process.pid;
  fs.mkdirSync(join(directory, marker), { recursive: true, mode: 0o700 });
  try {
    for (const name of fs.readdirSync(directory)) {
      if (name === marker || !name.startsWith(prefix)) continue;
      try {
        process.kill(Number(name.slice(prefix.length)), 0); // Check liveness only.
      } catch (err) {
        if (err.code === 'ESRCH') continue;
        throw err;
      }
      throw new DiscussionError('Concurrent update rejected. Wait for the other command to finish.');
    }
    return save(input, null);
  } finally {
    fs.rmdirSync(join(directory, marker));
  }
}

function save(input, start) {
  const starting = start !== null;
  const sessions = loadSessions();
  const previous = starting ? undefined : sessions.find(({ id }) => id === input.id);
  if (!starting && !previous) throw new DiscussionError('Unknown discussion ID.');
  const latest = sessions.length ? Date.parse(sessions[0].updatedAt) + 1 : 0;
  const timestamp = new Date(Math.max(Date.now(), latest)).toISOString();
  const session = starting ? {
    id: 'discussion-' + randomUUID(),
    ...start,
    events: [],
    startedAt: timestamp,
    updatedAt: timestamp,
    status: 'running',
    conclusion: null,
  } : updateSession(input, previous, timestamp);
  publish(session.id + '.js', script(sessionPrefix, session));
  try {
    refreshIndex();
  } catch {
    throw new DiscussionError('Discussion saved, but the recent discussion index could not be published.');
  }
  return session.id;
}

export async function runDiscuss(args) {
  if (args.length === 1 && (args[0] === '--help' || args[0] === '-h')) {
    process.stdout.write(help + '\n');
    return 0;
  }
  const preview = args.length === 1 && args[0] === '--roster';
  if (args.length && !preview) {
    process.stderr.write('Pass discussion input via stdin. See council discuss --help.\n');
    return 1;
  }
  try {
    if (preview) {
      process.stdout.write(JSON.stringify(await readRoster(), null, 2) + '\n');
      return 0;
    }
    let stdin = '';
    for await (const chunk of process.stdin.setEncoding('utf8')) stdin += chunk;
    let input;
    try {
      input = JSON.parse(stdin);
    } catch {
      throw new DiscussionError('Expected one JSON object on stdin.');
    }
    object(input, 'Input');
    const id = record(input, input.id === undefined ? await readRoster() : null);
    if (input.id === undefined) {
      const url = new URL('../visualizer/index.html', import.meta.url);
      url.searchParams.set('discussion', id);
      process.stdout.write(JSON.stringify({ id, url: url.href }) + '\n');
    }
    return 0;
  } catch (err) {
    const message = err instanceof DiscussionError ? err.message : 'Could not read or write discussion storage.';
    process.stderr.write('council discuss: ' + message + '\n');
    return 1;
  }
}
