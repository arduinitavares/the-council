// Local file viewers read the recorder's generated data scripts, just as Audits do.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const isDiscussion = id => /^discussion-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
  const query = new URLSearchParams(location.search).get('discussion');
  const initialId = isDiscussion(query) && !CouncilView.sample ? query : null;
  const title = word => word[0].toUpperCase() + word.slice(1);
  const date = iso => new Date(iso).toLocaleString(undefined, {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
  });
  let pinned, missing;
  function recent() {
    return globalThis.CouncilDiscussions || [];
  }

  function options(id) {
    const runs = recent().map(r => r.id === pinned?.id && r.updatedAt < pinned.updatedAt ? pinned : r);
    if (isDiscussion(id) && !runs.some(r => r.id === id)) {
      if (pinned?.id === id) runs.unshift(pinned);
      else runs.unshift({ id });
    }
    return runs.map(r => ({
      value: r.id, text: r.mode
        ? `${title(r.mode)} · ${r.project} · ${r.topic.slice(0, 52)} · ${date(r.startedAt)} (${r.status})`
        : 'Selected discussion'
    }));
  }

  function select(id, audit) {
    let session;
    if (isDiscussion(id)) {
      session = recent().find(r => r.id === id);
      if (pinned?.id === id && (!session || pinned.updatedAt > session.updatedAt)) session = pinned;
      if (!session) return { runId: id, unavailable: missing === id ? 'Session unavailable' : 'Loading discussion…' };
    } else if (id === 'latest') {
      // Starting a newer session moves Latest. An older session finishing cannot steal focus.
      session = recent().reduce((latest, r) => !latest || r.startedAt > latest.startedAt ? r : latest, null);
      if (!session || (audit?.startedAt && audit.startedAt >= session.startedAt)) return null;
    }
    if (!session) return null;
    return { runId: session.id, startedAt: session.startedAt, updatedAt: session.updatedAt,
      isRunning: session.status === 'running', session };
  }

  function load(name) {
    return new Promise(resolve => {
      const script = document.createElement('script');
      script.src = '../../.council/discussions/' + name + '.js?t=' + Date.now();
      script.onload = script.onerror = event => {
        script.remove();
        resolve(event.type === 'load');
      };
      document.head.appendChild(script);
    });
  }

  // Keep the selector fresh even when a link pins an older session outside the index.
  async function refresh(id, done) {
    const index = load('index');
    if (isDiscussion(id)) {
      if (await load(id) && globalThis.CouncilDiscussion?.id === id) {
        pinned = globalThis.CouncilDiscussion;
        missing = null;
      } else missing = id;
    }
    await index;
    done();
  }

  function element(tag, className, value) {
    const item = document.createElement(tag);
    item.className = className;
    if (value != null) item.textContent = value;
    return item;
  }
  function avatar(id) {
    const badge = element('span', 'initial', id);
    badge.dataset.color = String(current.participants.findIndex(p => p.id === id) % 4);
    badge.setAttribute('aria-hidden', 'true');
    return badge;
  }
  let current, tab, signature;
  const labels = { opening: 'Opening', challenge: 'Challenge', reply: 'Reply', withdrawal: 'Withdrew' };
  const tabs = document.querySelectorAll('[data-feed]');
  function show(next) {
    tab = next;
    const feed = $('messages');
    feed.replaceChildren();
    for (const button of tabs) button.setAttribute('aria-pressed', String(button.dataset.feed === tab));
    if (!current) return;
    if (tab === 'conclusion') {
      feed.append(element('p', 'summary-label', current.status === 'complete' ? 'Moderator’s conclusion' : title(current.status)),
        element('p', 'summary-text', current.conclusion));
      return;
    }
    for (const e of current.events) {
      if (tab === 'exchange' && e.kind !== 'challenge' && e.kind !== 'reply') continue;
      const row = element('article', 'entry');
      const body = element('div', '');
      const author = current.participants.find(p => p.id === e.from);
      const to = e.to ? ' → ' + e.to : '';
      const name = author.role || author.model || 'Participant ' + e.from;
      body.append(element('strong', '', name), element('span', 'muted', ' · ' + labels[e.kind] + to),
        element('p', '', e.text));
      const time = element('time', 'stamp', new Date(e.timestamp).toLocaleTimeString(undefined,
        { hour: '2-digit', minute: '2-digit', hour12: false }));
      time.dateTime = e.timestamp;
      row.append(avatar(e.from), body, time);
      feed.append(row);
    }
    if (!feed.childElementCount) {
      const empty = current.status === 'running' ? 'Waiting for ' + (tab === 'all' ? 'openings' : 'challenges') + '…'
        : tab === 'all' ? 'No contributions recorded.' : 'No exchange recorded.';
      feed.append(element('p', 'muted', empty));
    }
  }
  for (const button of tabs) button.onclick = () => show(button.dataset.feed);

  function render(run, following) {
    const session = run?.session;
    const peer = !!(session || run?.unavailable);
    const meta = $('session-meta');
    meta.hidden = !session && !run?.startedAt;
    $('audit-content').hidden = peer;
    $('conversation').hidden = !session;
    document.querySelector('[data-go="settings"]').hidden = peer;
    if (!peer) {
      if (signature) {
        CouncilView.reset();
        signature = null;
        current = null;
      }
      meta.textContent = run?.startedAt ? 'Audit · ' + date(run.startedAt) : '';
      return false;
    }
    $('btn-live-follow').hidden = !!session?.simulated;
    $('simulated').hidden = !session?.simulated;
    if (run.unavailable) {
      $('heading-topic').textContent = run.unavailable;
      $('outcome').textContent = '';
      signature = null;
      current = null;
      CouncilView.reset();
      return true;
    }
    const outdated = Date.now() - Date.parse(session.updatedAt) > 15 * 60 * 1000;
    const sig = JSON.stringify([session, outdated, missing]);
    if (signature === sig) return true;
    signature = sig;
    const newSession = current?.id !== session.id;
    const followTail = !newSession && following && session.events.length > current.events.length &&
      $('messages').getBoundingClientRect().bottom <= innerHeight + 24;
    const finished = current?.status === 'running' && !run.isRunning;
    current = session;
    meta.textContent = [title(session.mode), session.project, date(session.startedAt)].join(' · ');
    $('heading-topic').textContent = session.topic;
    $('outcome').className = ['running', 'complete'].includes(session.status) ? 'agreed' : 'stopped';
    $('outcome').textContent = missing === session.id ? 'Updates unavailable' :
      run.isRunning && outdated ? 'Last update ' + date(session.updatedAt) :
      run.isRunning ? 'In progress' : title(session.status);
    $('session-link').href = '?discussion=' + session.id;
    $('session-link').hidden = !!session.simulated;
    $('participant-count').textContent = session.participants.length;
    $('participants').replaceChildren();
    for (const person of session.participants) {
      const row = element('div', 'person');
      const info = element('div', '');
      info.append(element('strong', '', person.role || 'Participant ' + person.id));
      if (person.model) info.append(element('div', 'muted', person.model));
      const last = session.events.findLast(e => e.from === person.id);
      row.append(avatar(person.id), info, element('span', 'muted', last ? labels[last.kind] :
        run.isRunning ? 'Waiting' : 'No reply'));
      $('participants').append(row);
    }
    $('conversation').querySelector('[data-feed="conclusion"]').hidden = !session.conclusion;
    show(newSession || (following && finished && tab === 'all')
      ? session.conclusion ? 'conclusion' : 'all' : tab);
    if (followTail && tab !== 'conclusion') $('messages').lastElementChild?.scrollIntoView({ block: 'nearest' });
    return true;
  }
  window.CouncilTalks = { initialId, isDiscussion, select, options, refresh, render };
})();
