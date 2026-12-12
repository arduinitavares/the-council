import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function viewer(search = '') {
  const controls = new Map();
  function element() {
    return {
      dataset: {}, children: [], hidden: false,
      get childElementCount() { return this.children.length; },
      append(...nodes) { this.children.push(...nodes); },
      replaceChildren(...nodes) { this.children = nodes; },
      getBoundingClientRect() { return { bottom: 200 }; },
      querySelector: get, setAttribute() {}
    };
  }
  function get(key) {
    if (!controls.has(key)) controls.set(key, element());
    return controls.get(key);
  }
  const tabs = ['all', 'exchange', 'conclusion'].map(feed => Object.assign(element(), { dataset: { feed } }));
  const context = vm.createContext({
    URLSearchParams, location: { search }, innerHeight: 800, window: {},
    document: { getElementById: get, createElement: element, querySelector: get, querySelectorAll: () => tabs },
    CouncilView: { reset() {} }
  });
  for (const file of ['run-data.js', 'discussion-view.js']) {
    vm.runInContext(readFileSync(new URL('../../src/visualizer/' + file, import.meta.url), 'utf8'), context);
  }
  return { context, get, tabs, talks: context.window.CouncilTalks };
}

const first = 'discussion-3fc8ee78-9d92-4b58-a73f-251046fdfffe';
const second = 'discussion-3fc8ee78-9d92-4b58-a73f-251046fdffff';

test('latest follows start time across modes, explicit selection keeps its own session', () => {
  const { context, talks } = viewer('?discussion=' + first);
  const early = { id: first, mode: 'explore', startedAt: '2026-01-01', updatedAt: '2026-01-04' };
  const later = { id: second, mode: 'deliberate', startedAt: '2026-01-03', status: 'running' };
  context.CouncilDiscussions = [early, later];
  const audit = { startedAt: '2026-01-02' };
  assert.equal(talks.select('latest', audit).session, later);
  assert.equal(talks.select(talks.initialId, audit).session, early);
  assert.equal(talks.select('latest', { startedAt: '2026-01-05' }), null);
  assert.equal(talks.select('run-history', audit), null);
  context.CouncilDiscussions = [];
  assert.ok(talks.select(first, audit).unavailable);
  assert.equal(viewer('?discussion=../other').talks.initialId, null);
});

test('opening, directed exchange and partial conclusion never display Audit controls', () => {
  const { context, talks, tabs, get } = viewer();
  const sample = context.CouncilRunData.discussionExample('deliberate').session;
  const session = { ...sample, id: first, status: 'running', simulated: false, conclusion: null, events: sample.events.slice(0, 3) };
  context.CouncilDiscussions = [session];
  function draw() { talks.render(talks.select(first), true); }
  draw();
  assert.equal(get('messages').children.length, 3);
  assert.equal(get('audit-content').hidden, true);
  assert.equal(get('simulated').hidden, true);
  session.events = sample.events;
  draw();
  tabs[1].onclick();
  const items = get('messages').children;
  assert.equal(items.length, 2);
  assert.match(items[0].children[1].children[1].textContent, /Challenge → A/);
  assert.match(items[1].children[1].children[1].textContent, /Reply → B/);
  session.status = 'partial';
  session.conclusion = '<b>Only part of the discussion arrived</b>';
  draw();
  assert.equal(get('outcome').textContent, 'Partial');
  tabs[2].onclick();
  assert.equal(get('messages').children[1].textContent, session.conclusion);
  talks.render({ startedAt: '2026-01-02' }, false);
  assert.equal(get('conversation').hidden, true);
  assert.equal(get('audit-content').hidden, false);
});
