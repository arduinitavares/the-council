(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const sample = new URLSearchParams(location.search).get('demo') === '1' ? CouncilRunData.example() : null;
  $('my-runs').hidden = !sample;
  $('run-selector').hidden = !!sample;
  const theme = $('theme');
  function setTheme(dark) {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    theme.setAttribute('aria-pressed', String(dark));
  }
  try { setTheme(localStorage.getItem('council-theme') === 'dark'); }
  catch { setTheme(false); }
  theme.onclick = () => {
    setTheme(document.documentElement.dataset.theme !== 'dark');
    try { localStorage.setItem('council-theme', document.documentElement.dataset.theme); }
    catch { /* Local file storage may be disabled. */ }
  };

  let active, lastKey, lastDone, signature, selectedNode;
  function show(name) {
    active = name;
    for (const panel of document.querySelectorAll('[data-panel]')) {
      panel.hidden = !panel.dataset.panel.split(' ').includes(name) || !!(sample && panel.id === 'metrics');
    }
    for (const button of document.querySelectorAll('[data-go]')) {
      button.setAttribute('aria-pressed', String(button.dataset.go === name));
    }
  }
  for (const button of document.querySelectorAll('[data-go]')) {
    button.onclick = () => {
      show(button.dataset.go);
      if (button.hidden || button.closest('[hidden]')) {
        $('views').querySelector('[aria-pressed=true]')?.focus();
      }
    };
  }
  $('back-now').onclick = () => $('btn-jump-latest').click();

  function el(tag, cls, text) {
    const item = document.createElement(tag);
    item.className = cls;
    if (text != null) item.textContent = text;
    if (tag === 'button') item.type = 'button';
    return item;
  }
  function nameOf(person) {
    const model = person?.model || '';
    const match = model.match(/\b(astra|neon|carbon|opus|sol|hydrogen)\b/i);
    return match ? match[1][0].toUpperCase() + match[1].slice(1) : model || person?.id || 'Unknown';
  }
  function avatar(person, index) {
    const initial = el('span', 'initial', nameOf(person)[0].toUpperCase());
    if (index >= 0) initial.dataset.color = index % 4;
    initial.setAttribute('aria-hidden', 'true');
    return initial;
  }
  function vote(seat) {
    return { accepted: '✓ Agree', objected: 'Objects', excused: 'Excused', proof_submitted: 'Submitted',
      idle: 'Waiting' }[seat.status] || seat.status?.replaceAll('_', ' ') || '—';
  }
  function duration(ms) {
    if (ms == null) return 'Unknown';
    return ms % 60000 === 0 ? ms / 60000 + ' min' : ms / 1000 + ' s';
  }
  function roster(d) {
    const title = el('h2', 'vote-total', 'Votes');
    if (d.seats.length) title.append(el('span', '', d.votes + ' of ' + d.seats.length + ' agree'));
    $('votes').replaceChildren(title);
    $('config-list').replaceChildren();
    function person(p, judge) {
      const row = el('div', judge ? 'person judge' : 'person');
      const name = nameOf(p);
      const duplicate = !judge && d.seats.filter(s => nameOf(s) === name).length > 1;
      row.append(avatar(p, d.seats.indexOf(p)), el('span', '', duplicate ? name + ' · ' + p.id : name),
        el('span', !judge && p.status === 'accepted' ? 'agreed' : 'muted', judge ? 'Judge' : vote(p)));
      $('votes').append(row);
      const detail = el('div', 'config-row');
      detail.append(el('strong', '', judge ? 'Judge' : p.id || 'Seat'), el('span', '', p.model || 'Unknown'),
        el('span', 'muted', judge ? 'Non-voting' : 'Voting limit · ' + duration(p.limit)));
      $('config-list').append(detail);
    }
    d.seats.forEach(s => person(s, false));
    if (d.judge) person(d.judge, true);
    else $('config-list').append(el('p', '', 'Judge unknown'));
    if (!d.seats.length) {
      $('votes').append(el('p', 'muted', 'No Seats recorded'));
      $('config-list').prepend(el('p', '', 'Seats unknown'));
    }
  }

  function discussion(d, run, step) {
    const feed = $('discussion');
    feed.replaceChildren();
    const steps = (run?.steps || []).slice(0, step >= 0 ? step + 1 : undefined);
    const submissions = steps.filter(s => s.event?.type === 'SUBMIT_PROOF');
    function entry(person, role, text, stamp) {
      const row = el('article', 'entry');
      const body = el('div', '');
      body.append(el('strong', '', nameOf(person)), el('span', 'muted', role), el('p', '', text));
      row.append(avatar(person, d.seats.indexOf(person)), body);
      const secs = Math.floor((Date.parse(stamp) - Date.parse(run?.startedAt)) / 1000);
      if (secs >= 0) row.append(el('span', 'stamp', [Math.floor(secs / 60), secs % 60].map(x => String(x).padStart(2, '0')).join(':')));
      feed.append(row);
    }
    for (const [i, proof] of d.proofs.entries()) {
      const submission = submissions[i]?.event.seatId === proof.seatId ? submissions[i] : null;
      entry(d.seats.find(s => s.id === proof.seatId) || { id: proof.seatId },
        proof.status === 'rejected' ? ' · Rejected' : '', proof.statement, submission?.timestamp);
    }
    if (d.candidate?.summary) {
      entry(d.judge, ' · Judge', d.candidate.summary,
        steps.findLast(s => s.event?.type === 'JUDGE_AUDIT_AND_SYNTHESIZE')?.timestamp);
    }
    for (const o of d.objections) entry(d.seats.find(s => s.id === o.seatId), ' · Objection', o.reason);
    if (!feed.childElementCount) {
      feed.append(el('p', 'muted', !run ? 'Open a saved run or try the example.' :
        d.done ? 'No discussion recorded.' : 'Waiting for the first proof…'));
      if (!run) {
        const link = el('a', '', 'Open simulated Audit ↗');
        link.href = '?demo=1';
        feed.append(link);
      }
    }
  }

  function map(d) {
    const board = $('map');
    const detail = $('map-detail');
    const focus = board.contains(document.activeElement);
    const seats = el('div', 'map-seats');
    board.replaceChildren(seats);
    detail.replaceChildren();
    const buttons = [];
    function node(parent, key, label, note, info, seat) {
      const button = el('button', 'node');
      if (seat) button.append(avatar(seat, d.seats.indexOf(seat)));
      button.append(el('strong', '', label), el('span', '', note));
      button.onclick = () => {
        selectedNode = key;
        for (const b of buttons) b.setAttribute('aria-pressed', String(b === button));
        detail.replaceChildren(el('strong', '', label), el('div', '', info));
      };
      button.dataset.key = key;
      parent.append(button);
      buttons.push(button);
    }
    d.seats.forEach((seat, i) => {
      const info = d.proofs.filter(p => p.seatId === seat.id).map(p => p.id + ' · ' + p.statement);
      const duplicate = d.seats.filter(p => nameOf(p) === nameOf(seat)).length > 1;
      const label = duplicate ? nameOf(seat) + ' · ' + seat.id : nameOf(seat);
      node(seats, 'seat:' + seat.id, label, vote(seat), info.join('\n') || seat.excusedReason || 'No proof recorded.', seat);
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 100 100');
      svg.setAttribute('preserveAspectRatio', 'none');
      svg.setAttribute('aria-hidden', 'true');
      const path = document.createElementNS(svg.namespaceURI, 'path');
      const y = (i + 0.5) * 100 / d.seats.length;
      path.setAttribute('d', 'M0 ' + y + ' C44 ' + y + ' 60 50 100 50');
      svg.append(path);
      seats.append(svg);
    });
    node(board, 'judge', nameOf(d.judge), 'Judge', d.candidate?.summary || 'No proposal recorded.');
    node(board, 'result', d.consensus && d.headline.length < 75 ? d.headline : d.done ? 'Verdict' : 'Proposal', d.status, d.headline);
    const current = buttons.find(b => b.dataset.key === selectedNode) || buttons[0];
    current.click();
    if (focus) current.focus({ preventScroll: true });
  }

  function render(run, state, step, following, selection) {
    const key = JSON.stringify([selection, run?.runId]);
    const d = CouncilRunData.project(run, state, step);
    const sig = JSON.stringify([key, d, step, run?.steps?.length]);
    if (sig === signature) return;
    signature = sig;
    if (key !== lastKey) {
      selectedNode = null;
      show(d.done ? 'verdict' : 'discussion');
    } else if (following && !d.inspecting && !lastDone && d.done && active === 'discussion') {
      show('verdict');
    }
    lastKey = key;
    lastDone = d.done;
    $('btn-live-follow').hidden = !!sample || selection !== 'latest';
    $('simulated').hidden = !d.simulated;
    $('lbl-verdict-status').hidden = d.inspecting;
    $('verdict-box').hidden = d.inspecting;
    $('concern-list').hidden = !d.objections.length;
    $('outcome').textContent = d.status;
    $('outcome').className = d.consensus ? 'agreed' : d.done ? 'stopped' : '';
    $('inspection').hidden = !d.inspecting;
    $('step-name').textContent = 'Viewing step ' + (step + 1);
    $('run-id').textContent = sample ? 'Simulated example' : run?.runId || 'No run selected';
    const headline = $('headline');
    headline.textContent = d.headline;
    headline.className = (d.consensus ? 'accepted' : '') + (d.headline.length > 95 ? ' long' : '');
    const proposal = d.candidate?.summary;
    const clause = d.candidate?.clauses?.[0];
    $('reason').textContent = d.consensus ? (d.candidate?.clauses?.length === 1 && clause.conclusion !== d.headline
      ? (clause.context ? clause.context + ' — ' : '') + clause.conclusion : d.verdict?.note || '') :
      d.verdict?.note || (proposal && d.done ? 'Last proposal · ' + proposal : '');
    $('concerns').replaceChildren(...d.objections.map(o => el('p', 'stopped', o.seatId + ' · ' + o.reason)));
    $('evidence-link').textContent = 'Evidence · ' + d.proofs.length;
    $('activity-link').textContent = d.round ? 'Activity · Round ' + d.round : 'Activity';
    roster(d);
    discussion(d, run, step);
    map(d);
  }

  function failed() {
    $('outcome').textContent = 'Load failed';
    $('discussion').textContent = 'Choose another run.';
    show('discussion');
  }
  window.CouncilView = { render, sample, failed };
})();
