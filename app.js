// Fiverr Inbox: phone app for Rabnawaz's responder (Apps Script backend). Nothing is ever sent without a tap on Send.
'use strict';
const API = 'https://script.google.com/macros/s/AKfycbxY_xN7-uooGZHJ3L9rZ5f4ttZ7NPwlChN83GpxMBfiZvowWrvtoGcTgCvAu1mq-lrg/exec';
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => localStorage.setItem(k, JSON.stringify(v)) };
const ICON = {
  back: '<svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>',
  ext: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  refresh: '<svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-2.6-6.4M21 4v5h-5"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  send: '<svg viewBox="0 0 24 24"><path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  bell: '<svg viewBox="0 0 24 24"><path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/></svg>',
  spark: '<svg viewBox="0 0 24 24"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/></svg>',
  inbox: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'
};

// ---------- device + API ----------
function devId() {
  let d = localStorage.getItem('dev');
  if (!d) { const a = new Uint8Array(24); crypto.getRandomValues(a); d = Array.from(a, x => x.toString(16).padStart(2, '0')).join(''); localStorage.setItem('dev', d); }
  return d;
}
function devName() {
  const ua = navigator.userAgent, m = ua.match(/Android [\d.]+; ([^;)]+)/);
  return (m && m[1].trim() !== 'K' ? m[1].trim() : /Android/.test(ua) ? 'Android phone' : /iPhone|iPad/.test(ua) ? 'iPhone' : /Windows/.test(ua) ? 'Windows PC' : /Mac/.test(ua) ? 'Mac' : 'Device') + ' · ' + (/Edg\//.test(ua) ? 'Edge' : /Chrome/.test(ua) ? 'Chrome' : 'Browser');
}
async function api(op, data = {}) {
  // text/plain keeps it a "simple" request: Apps Script cannot answer CORS preflights
  let j;
  const limit = op === 'send' || op === 'rewrite' ? 45e3 : 20e3; // these two also start Claude
  try {
    const r = await fetch(API, { method: 'POST', signal: AbortSignal.timeout(limit), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ dev: devId(), name: devName(), op, ...data }) });
    j = await r.json();
  } catch (e) { throw new Error(e.name === 'TimeoutError' ? 'No answer from your inbox in ' + limit / 1000 + ' seconds. Try again.' : navigator.onLine ? 'No answer from your inbox. Try again in a minute.' : 'You are offline'); }
  if (j.auth && j.auth !== 'ok') { gate(j.auth, j.error); throw new Error('auth'); }
  if (!j.ok) throw new Error(j.error || 'Something went wrong');
  return j;
}

// ---------- tiny UI helpers ----------
let toastT;
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 3200); }
function buzz(ms = 10) { if (navigator.vibrate) navigator.vibrate(ms); }
function render(html, dir) {
  const v = $('#view'); v.className = 'view' + (dir ? ' in-' + dir : '') + (route().name === 'client' ? ' full' : '');
  v.innerHTML = html; void v.offsetWidth;
}
let shutT, watcher = null;
function sheet(html, onOpen) {
  if (window.CloseWatcher && !watcher) { watcher = new CloseWatcher(); watcher.onclose = () => { watcher = null; closeSheet(); }; } // Android Back (Esc on a PC) closes the sheet, not the chat
  const w = $('#sheet'), b = $('#sheet-body'); clearTimeout(shutT); b.className = 'sheet'; b.innerHTML = '<div class="grab"></div>' + html; w.hidden = false;
  w.querySelector('[data-close]').onclick = closeSheet; if (onOpen) onOpen(b);
}
function closeSheet() { const w = $('#sheet'), b = $('#sheet-body'); if (w.hidden) return; if (watcher) { watcher.destroy(); watcher = null; } b.classList.add('closing'); clearTimeout(shutT); shutT = setTimeout(() => { w.hidden = true; b.innerHTML = ''; if (cur) drawClient(cur.buyer); }, 200); }
function doneAnim() { const d = document.createElement('div'); d.className = 'done-anim'; d.innerHTML = '<div>' + ICON.check + '</div>'; document.body.appendChild(d); buzz([12, 40, 20]); setTimeout(() => d.remove(), 1100); }
const toMs = s => { if (!s) return 0; const t = Date.parse(String(s).replace(' ', 'T') + ':00+05:00'); return isNaN(t) ? 0 : t; };
function ago(s) {
  const t = toMs(s); if (!t) return '';
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? 'now' : m < 60 ? m + 'm' : m < 1440 ? Math.round(m / 60) + 'h' : m < 10080 ? Math.round(m / 1440) + 'd' : new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
const COLORS = ['#1dbf73', '#3b82f6', '#8b5cf6', '#ec4899', '#f59e0b', '#14b8a6', '#6366f1', '#ef4444'];
const color = s => COLORS[[...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
const RING = { 'site down': 'Site down', 'upset buyer': 'Upset buyer', 'ready to order': 'Ready to order', 'deadline risk': 'Deadline risk' };
const LANES = [['all', 'All'], ['reply', 'Needs reply'], ['ring', 'Rings'], ['summary', 'Summaries'], ['waiting', 'Waiting on buyer']];
const STAGES = ['lead', 'quoted', 'order', 'past'];

// ---------- routing ----------
function route() {
  const h = location.hash.replace(/^#\/?/, '');
  if (h.startsWith('c/')) return { name: 'client', buyer: decodeURIComponent(h.slice(2)) };
  return { name: h === 'prices' ? 'prices' : h === 'settings' ? 'settings' : 'inbox' };
}
let lastRoute = '';
function go() {
  const r = route(), back = lastRoute === 'client' && r.name !== 'client';
  lastRoute = r.name; closeSheet();
  $('#tabs').hidden = r.name === 'client' || gated;
  document.querySelectorAll('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.t === r.name));
  if (gated) return;
  if (r.name === 'client') showClient(r.buyer, 'fwd');
  else if (r.name === 'prices') showPrices();
  else if (r.name === 'settings') showSettings();
  else showInbox(back ? 'back' : 'fade');
}
window.addEventListener('hashchange', go);

// ---------- gate (device approval) ----------
let gated = false, gateT;
let gateState = '';
function gate(state, err) {
  clearTimeout(gateT);
  if (gated && gateState === state) { if (state === 'pending') gateT = setTimeout(() => hello(false), 6000); return; } // already showing
  gated = true; gateState = state; $('#tabs').hidden = true;
  const body = state === 'busy' ? '<p>' + esc(err) + '</p>' :
    state === 'pending' ? '<p>An email <b>"Approve new device"</b> was sent to your Gmail. Open it on any device, tap the link, then tap <b>Approve</b>.</p><p>This screen opens the app by itself once you approve.</p>' :
    '<p>For your safety each phone or computer is approved once. Tap below and an approval link is emailed to you.</p><p style="font-size:13px">Approved before? Clearing Chrome\'s history, cookies or this app\'s data also clears the approval. Just approve it once more.</p>';
  const btn = state === 'unknown' ? '<button class="btn primary" id="g-req" style="flex:none;padding:0 28px">Send approval email</button>' :
    '<button class="btn primary" id="g-check" style="flex:none;padding:0 28px">I approved it</button>';
  render('<div class="gate"><img src="icons/icon-192.png" alt=""><h1>Approve this device</h1>' + body + btn + '<p style="font-size:13px">Device: ' + esc(devName()) + '</p></div>', 'fade');
  if ($('#g-req')) $('#g-req').onclick = async () => { $('#g-req').disabled = true; try { await api('request'); } catch (e) { if (e.message !== 'auth') { toast(e.message); $('#g-req').disabled = false; } } };
  if ($('#g-check')) $('#g-check').onclick = () => hello(true);
  if (state === 'pending') gateT = setTimeout(() => hello(false), 6000);
}
async function hello(manual) {
  try { const j = await api('hello'); const was = gated; gated = false; gateState = ''; clearTimeout(gateT); setHome(j); if (was || !lastRoute) go(); else if (route().name === 'inbox') redrawInbox(); }
  catch (e) { if (e.message !== 'auth') { if (manual) toast(e.message); gateT = setTimeout(() => hello(false), 8000); } else if (manual) toast('Not approved yet'); }
}

// ---------- inbox ----------
let homeErr = '', homeAt = store.get('homeAt', 0);
// never "All good" from old data: only a fresh answer from the backend may say that
function healthNow(h) {
  if (homeErr || Date.now() - homeAt > 5 * 60e3) return { old: !homeErr, ok: false, text: (homeErr || 'Updating') + (homeAt ? ' · saved copy from ' + new Date(homeAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '') };
  return { ok: h.ok, text: h.text + (h.last && h.last !== 'never' ? ' · last run ' + (ago(h.last) === 'now' ? 'just now' : ago(h.last) + ' ago') : '') };
}
const setHome = j => { home = j; homeErr = ''; homeAt = Date.now(); store.set('home', j); store.set('homeAt', homeAt); };
let home = store.get('home', null), lane = 'all', stage = '', q = '';
function inboxHtml() {
  const L = home ? home.list : null, s = home ? home.stats : null, h = home ? healthNow(home.health) : null;
  const count = k => L ? L.filter(c => k === 'all' || c.lane === k).length : 0;
  let html = '<div class="top"><div class="row"><div class="grow"><h1>Inbox</h1>' +
    (h ? '<span class="health' + (h.ok ? '' : h.old ? ' old' : ' bad') + '"><i></i>' + esc(h.text) + '</span>' : '') +
    '</div><button class="icon-btn" id="refresh" aria-label="Refresh">' + ICON.refresh + '</button></div></div>';
  html += '<div class="stats">' + (s ? [
    [s.drafts, 'drafts to approve'], [s.quoted, 'quotes waiting'], ['$' + (s.month_usd || 0), 'quoted this month'], [s.reply_mins == null ? '–' : s.reply_mins < 60 ? s.reply_mins + 'm' : Math.round(s.reply_mins / 60) + 'h', 'median approve time']
  ].map((x, i) => '<div class="stat" style="animation-delay:' + i * 40 + 'ms"><b>' + esc(x[0]) + '</b><span>' + x[1] + '</span></div>').join('') :
    '<div class="stat sk" style="height:62px"></div>'.repeat(4)) + '</div>';
  html += '<label class="search">' + ICON.search + '<input id="q" type="search" placeholder="Search buyers or messages" value="' + esc(q) + '" autocomplete="off"></label>';
  html += '<div class="chips">' + LANES.map(([k, t]) => '<button class="chip' + (lane === k ? ' on' : '') + '" data-lane="' + k + '">' + t + (L ? '<span class="n">' + count(k) + '</span>' : '') + '</button>').join('') +
    STAGES.map(st => '<button class="chip' + (stage === st ? ' on' : '') + '" data-stage="' + st + '">' + st[0].toUpperCase() + st.slice(1) + '</button>').join('') + '</div>';
  html += '<div id="rows">' + rowsHtml() + '</div>';
  return html;
}
function rowsHtml() {
  if (!home) return '<div class="list">' + '<div class="item"><div class="av sk"></div><div class="body"><div class="sk" style="height:14px;width:40%"></div><div class="sk" style="height:12px;width:85%;margin-top:8px"></div></div></div>'.repeat(5) + '</div>';
  const ql = q.toLowerCase();
  const L = home.list.filter(c => (lane === 'all' || c.lane === lane) && (!stage || c.stage === stage) &&
    (!ql || (c.buyer + ' ' + (c.summary || '') + ' ' + (c.last ? c.last.text : '') + ' ' + (c.site || '')).toLowerCase().includes(ql)));
  if (!L.length) return '<div class="empty">' + ICON.inbox + '<div><b>All clear</b></div><div>' + (home.list.length ? 'Nothing matches this filter.' : 'Buyers show up here after their first message.') + '</div></div>';
  const groups = lane === 'all' ? [['ring', 'Rings'], ['reply', 'Needs reply'], ['summary', 'Summaries'], ['waiting', 'Waiting on buyer']] : [[lane, '']];
  let i = 0;
  return groups.map(([k, t]) => {
    const g = L.filter(c => c.lane === k); if (!g.length) return '';
    return (t ? '<div class="section">' + t + '</div>' : '') + '<div class="list">' + g.map(c => rowHtml(c, i++)).join('') + '</div>';
  }).join('');
}
function rowHtml(c, i) {
  const last = c.last, waitMs = c.lane !== 'waiting' && c.buyer_at ? Date.now() - toMs(c.buyer_at) : 0;
  const tags = [];
  if (c.ring) tags.push('<span class="tag red">' + esc(RING[c.ring] || c.ring) + '</span>');
  if (c.lane === 'reply') tags.push(c.status === 'not sent' ? '<span class="tag red">Not sent</span>' : c.status === 'unconfirmed' ? '<span class="tag red">Check if sent</span>' : '<span class="tag green">Draft ready</span>');
  if (c.lane === 'summary') tags.push('<span class="tag blue">Summary</span>');
  if (c.stage) tags.push('<span class="tag">' + esc(c.stage) + '</span>');
  if (c.price) tags.push('<span class="tag amber">$' + esc(c.price) + '</span>');
  return '<a class="item" href="#/c/' + encodeURIComponent(c.buyer) + '" style="animation-delay:' + Math.min(i, 10) * 30 + 'ms">' +
    '<div class="av" style="background:' + color(c.buyer) + '">' + esc(c.buyer[0].toUpperCase()) + (c.needs ? '<span class="dot' + (c.ring ? ' ring' : '') + '"></span>' : '') + '</div>' +
    '<div class="body"><div class="l1"><span class="name">' + esc(c.buyer) + '</span><span class="ago' + (waitMs > 3600e3 ? ' hot' : '') + '">' + esc(ago(c.buyer_at || (last && last.at) || c.updated)) + '</span></div>' +
    '<div class="l2">' + (last ? (last.from === 'me' ? '<em>You: </em>' : '') + esc(last.text) : esc(c.summary || '')) + '</div>' +
    '<div class="l3">' + tags.join('') + '</div></div></a>';
}
function showInbox(dir) {
  render(inboxHtml(), dir); bindInbox(); badge();
  refreshHome();
}
function bindInbox() {
  $('#refresh').onclick = () => refreshHome(true);
  $('#q').oninput = e => { q = e.target.value; $('#rows').innerHTML = rowsHtml(); };
  document.querySelectorAll('[data-lane]').forEach(b => b.onclick = () => { lane = b.dataset.lane; buzz(); redrawInbox(); });
  document.querySelectorAll('[data-stage]').forEach(b => b.onclick = () => { stage = stage === b.dataset.stage ? '' : b.dataset.stage; buzz(); redrawInbox(); });
}
function redrawInbox() { const y = scrollY, f = document.activeElement && document.activeElement.id === 'q'; render(inboxHtml()); bindInbox(); scrollTo(0, y); if (f) $('#q').focus(); }
let busyHome = false;
async function refreshHome(manual) {
  if (busyHome) return; busyHome = true; const b = $('#refresh'); if (b) b.classList.add('spin');
  try { setHome(await api('home')); if (route().name === 'inbox') redrawInbox(); badge(); if (manual) buzz(); }
  catch (e) { if (e.message !== 'auth') { homeErr = navigator.onLine ? 'Could not update' : 'You are offline'; if (route().name === 'inbox') redrawInbox(); if (manual) toast(e.message); } }
  finally { busyHome = false; const b2 = $('#refresh'); if (b2) b2.classList.remove('spin'); }
}
function badge() { const n = home ? home.list.filter(c => c.lane === 'reply' || c.lane === 'ring').length : 0, b = $('#badge'); b.hidden = !n; b.textContent = n; }

// ---------- client ----------
let cur = null, edits = store.get('edits', {}); // his unsent typing by draft id; kept on the phone until it is sent or discarded
function setEdit(id, t) { if (t == null) delete edits[id]; else edits[id] = t; store.set('edits', edits); }
const newest = L => L.reduce((a, x) => !a || String(x.created) > String(a.created) ? x : a, null);
// a reply after Send: what happened to it
const AFTER = { approved: 'Sending… not confirmed yet', 'not sent': 'Not sent', unconfirmed: 'Not confirmed: check the chat on Fiverr' };
function clientHtml(b, d) {
  const c = d ? d.client : { buyer: b }, drafts = d ? d.drafts : [], pend = drafts.find(x => x.status === 'pending'), top = pend ? null : newest(drafts);
  let h = '<div class="top" style="padding:0"><div class="bar"><a class="icon-btn" href="#/" aria-label="Back">' + ICON.back + '</a>' +
    '<div class="title"><b>' + esc(b) + '</b><small>' + esc([c.stage, c.site, c.price ? '$' + c.price : ''].filter(Boolean).join(' · ') || 'Loading…') + '</small></div>' +
    '<a class="icon-btn" href="https://www.fiverr.com/inbox/' + encodeURIComponent(b) + '" target="_blank" rel="noopener" aria-label="Open on Fiverr">' + ICON.ext + '</a></div></div>';
  if (!d) return h + '<div class="conv">' + [60, 75, 50].map((w, i) => '<div class="sk" style="height:56px;width:' + w + '%;margin:10px 0 0 ' + (i % 2 ? 'auto' : '0') + ';border-radius:18px"></div>').join('') + '</div>';
  const ring = drafts.find(x => x.ring && (x.status === 'pending' || (x.status === 'info' && c.needs_you && x === top)));
  if (ring) h += '<div class="banner red">' + ICON.bell + '<div><b>' + esc(RING[ring.ring] || ring.ring) + '</b>This chat rang your phone. Please look at it first.</div></div>';
  if (c.summary) h += '<div class="info"><div class="k">Where it stands</div>' + esc(c.summary) + '</div>';
  h += '<div class="conv">';
  let day = '';
  (d.messages || []).forEach((m, i) => {
    const dd = String(m.at).slice(0, 10); if (dd !== day) { day = dd; h += '<div class="day">' + esc(new Date(toMs(m.at) || Date.now()).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })) + '</div>'; }
    h += '<div class="bub ' + (m.from === 'buyer' ? 'buyer' : 'me') + '" style="animation-delay:' + Math.min(i, 8) * 25 + 'ms">' + esc(m.text) + '<time>' + esc(String(m.at).slice(11, 16)) + '</time></div>';
  });
  if (!(d.messages || []).length) h += '<div class="day">No messages saved yet: open the chat on Fiverr for the full history.</div>';
  if (pend) h += '<div class="bub draft' + (rewriting[pend.id] ? ' busy' : '') + '" id="draft"><div class="lbl">' + ICON.spark + (rewriting[pend.id] ? 'Claude is rewriting…' : 'Draft · not sent yet') +
    (pend.price ? '<span class="tag amber" style="margin-left:auto">$' + esc(pend.price) + '</span>' : '') + '</div>' + esc(edits[pend.id] ?? pend.text) + (edits[pend.id] != null ? '<time>edited</time>' : '') + '</div>';
  const after = top && AFTER[top.status];
  if (after) h += '<div class="bub draft' + (top.status === 'approved' ? ' busy' : '') + '" role="status"><div class="lbl">' + ICON.send + after + '</div>' + esc(top.final_text || top.text) + '</div>' +
    (top.status === 'approved' ? '' : '<div class="banner red" style="margin:10px 0 0">' + ICON.bell + '<div><b>' + (top.status === 'not sent' ? 'This reply did not go out' : 'This reply may not have gone out') + '</b>Open the chat on Fiverr first. If your reply is not there, tap "Use this text again".</div></div>');
  h += '</div>';
  const notes = drafts.find(x => x.notes);
  if (notes) h += '<details class="more note"' + (pend ? ' open' : '') + '><summary>Claude\'s private notes</summary><div class="in">' + esc(notes.notes) + '</div></details>';
  drafts.filter(x => x.status === 'superseded' && edits[x.id]).forEach(x => { h += '<details class="more" open><summary>Your unsent text (a newer draft replaced it)</summary><div class="in">' + esc(edits[x.id]) + '</div></details>'; });
  const sums = drafts.filter(x => x.kind === 'summary');
  if (sums.length) h += '<details class="more" open><summary>Order chat summary</summary><div class="in">' + sums.map(x => '<div class="k" style="color:var(--mute);font-size:12.5px">' + esc(x.created) + '</div>' + esc(x.text)).join('\n\n') + '</div></details>';
  if ((d.quotes || []).length) h += '<details class="more"><summary>Prices quoted (' + d.quotes.length + ')</summary><div class="in">' + d.quotes.map(x => '<div class="qt"><span>' + esc(x.service || 'Quote') + '<br><small style="color:var(--mute)">' + esc(x.scope || '') + ' · ' + esc(x.at) + '</small></span><b>$' + esc(x.price) + '</b></div>').join('') + '</div></details>';
  const past = drafts.filter(x => x.kind === 'reply' && x.status !== 'pending');
  if (past.length) h += '<details class="more"><summary>Earlier drafts (' + past.length + ')</summary><div class="in">' + past.map(x => '<div class="qt"><span>' + esc(String(x.final_text || x.text).slice(0, 160)) + '…</span><span class="tag">' + esc(x.status) + '</span></div>').join('') + '</div></details>';
  // bottom bar
  if (pend) h += '<div class="actions"><button class="btn danger" id="a-discard" aria-label="Discard">Discard</button><button class="btn ghost" id="a-edit">' + ICON.edit + 'Edit</button><button class="btn primary" id="a-send">' + ICON.send + 'Send</button></div>';
  else h += '<div class="actions" style="flex-wrap:wrap">' + (after && top.status !== 'approved' ? '<button class="btn primary" style="flex:1 0 100%" id="a-again">Use this text again</button>' : '') + '<a class="btn ghost" style="flex:1" href="https://www.fiverr.com/inbox/' + encodeURIComponent(b) + '" target="_blank" rel="noopener">' + ICON.ext + 'Open on Fiverr</a>' +
    (c.needs_you && !(top && top.status === 'approved') ? '<button class="btn ' + (after ? 'ghost' : 'primary') + '" id="a-done">' + ICON.check + 'Mark handled</button>' : '') + '</div>';
  return h;
}
function showClient(b, dir) {
  const cached = store.get('c:' + b, null);
  cur = { buyer: b, d: cached ? cached.data : null, quick: cached ? cached.quick : [] };
  render(clientHtml(b, cur.d), dir); bindClient(); focusChat();
  loadClient(b);
}
// the only way to redraw a chat: never over another screen, never under an open sheet (closing the sheet redraws)
function drawClient(b, first) {
  const r = route(); if (gated || r.name !== 'client' || r.buyer !== b || !cur || cur.buyer !== b || !$('#sheet').hidden) return;
  const y = scrollY; render(clientHtml(b, cur.d)); bindClient(); first ? focusChat() : scrollTo(0, y);
}
async function loadClient(b, quiet) {
  try {
    const j = await api('client', { buyer: b }); store.set('c:' + b, j);
    // typing is done with once the draft is sent or discarded, or the backend already has the same text
    j.data.drafts.forEach(x => { if (x.id in edits && (['sent', 'discarded'].includes(x.status) || (x.status === 'pending' && edits[x.id].trim() === x.text.trim()))) setEdit(x.id); });
    if (cur && cur.buyer === b) { const first = !cur.d; cur.d = j.data; cur.quick = j.quick || []; drawClient(b, first); }
    return j;
  } catch (e) { if (e.message !== 'auth' && !quiet) toast(e.message); }
}
// open on the buyer's newest message, so it is read before the draft under it
function focusChat() { const b = document.querySelectorAll('.bub.buyer'), el = b[b.length - 1]; scrollTo(0, el ? Math.max(0, el.getBoundingClientRect().top + scrollY - 76) : document.body.scrollHeight); }
function pending() { return cur && cur.d ? cur.d.drafts.find(x => x.status === 'pending') : null; }
function bindClient() {
  const p = pending();
  const on = (id, f) => { const e = $(id); if (e) e.onclick = f; };
  on('#a-send', () => confirmSend(p));
  on('#a-edit', () => editSheet(p));
  on('#draft', () => editSheet(p));
  on('#a-discard', () => sheet('<h2>Discard this draft?</h2><p class="sub">Nothing is sent to ' + esc(cur.buyer) + '. You can still reply on Fiverr yourself.</p><div class="row2"><button class="btn ghost" style="flex:1" data-x>Keep it</button><button class="btn danger" style="flex:1" id="s-discard">Discard</button></div>', s => {
    s.querySelector('[data-x]').onclick = closeSheet;
    s.querySelector('#s-discard').onclick = async () => { const b = cur.buyer; closeSheet(); try { await api('discard', { id: p.id }); setEdit(p.id); toast('Draft discarded'); buzz(); await loadClient(b); refreshHome(); } catch (e) { if (e.message !== 'auth') toast(e.message); } };
  }));
  on('#a-again', async () => { const b = cur.buyer; try { await api('reopen', { id: newest(cur.d.drafts).id }); await loadClient(b); refreshHome(); } catch (e) { if (e.message !== 'auth') toast(e.message); } });
  on('#a-done', async () => { const b = cur.buyer; try { await api('done', { buyer: b }); toast('Marked handled'); buzz(); refreshHome(); if (route().buyer === b) location.hash = '#/'; } catch (e) { if (e.message !== 'auth') toast(e.message); } });
}

// ---------- edit + quick replies + rewrite ----------
const STYLES = [['shorter', 'Shorter'], ['friendlier', 'Friendlier'], ['add price', 'Add price'], ['more formal', 'More formal']];
let rewriting = {};
function editSheet(p) {
  if (!p) return; if (rewriting[p.id]) return toast('Claude is still rewriting this draft');
  sheet('<h2 style="display:flex;align-items:center;justify-content:space-between;min-height:38px">Edit reply<button class="chip" id="e-orig" hidden>Undo my changes</button></h2><p class="sub">To ' + esc(cur.buyer) + ' · only sent when you tap Send</p><textarea id="ed" aria-label="Your reply">' + esc(edits[p.id] ?? p.text) + '</textarea>' +
    (cur.quick.length ? '<div class="mini">Quick replies (tap to insert)</div><div class="chips" style="padding:0 0 4px;flex-wrap:wrap">' + cur.quick.map((t, i) => '<button class="chip" data-q="' + i + '">' + esc(t.length > 38 ? t.slice(0, 36) + '…' : t) + '</button>').join('') + '</div>' : '') +
    '<div class="mini">Ask Claude to rewrite</div><div class="chips" style="padding:0 0 4px;flex-wrap:wrap">' + STYLES.map(([k, t]) => '<button class="chip" data-st="' + k + '">' + ICON.spark.replace('<svg', '<svg style="width:14px;height:14px;vertical-align:-2px;margin-right:4px"') + t + '</button>').join('') + '</div>' +
    '<div class="row2"><button class="btn ghost" style="flex:1" id="e-save">Save</button><button class="btn primary" id="e-send">' + ICON.send + 'Review & send</button></div>', s => {
    const ta = s.querySelector('#ed'), orig = s.querySelector('#e-orig');
    // saved on every key press: an outside tap, Back or Android closing the app loses nothing
    const keep = () => { const same = ta.value.trim() === String(p.text).trim(); setEdit(p.id, same ? null : ta.value); orig.hidden = same; };
    orig.hidden = edits[p.id] == null; ta.oninput = keep; orig.onclick = () => { ta.value = p.text; keep(); };
    s.querySelectorAll('[data-q]').forEach(b => b.onclick = () => {
      const t = cur.quick[b.dataset.q], st = ta.selectionStart ?? ta.value.length;
      const sig = ta.value.search(/\n+Kind Regards,/i), at = st === ta.value.length && sig > 0 ? sig : st;
      ta.value = ta.value.slice(0, at) + (at && ta.value[at - 1] !== '\n' ? '\n' : '') + t + ta.value.slice(at); keep(); buzz(); ta.focus();
    });
    s.querySelectorAll('[data-st]').forEach(b => b.onclick = () => rewrite(p, b.dataset.st));
    s.querySelector('#e-save').onclick = closeSheet;
    s.querySelector('#e-send').onclick = () => confirmSend(p);
  });
}
async function rewrite(p, style) {
  const buyer = cur.buyer, text = (edits[p.id] || '').trim() || undefined;
  closeSheet(); rewriting[p.id] = 1; toast('Claude is rewriting it: about a minute'); buzz();
  const stop = t => { delete rewriting[p.id]; drawClient(buyer); toast(t); };
  try { await api('rewrite', { id: p.id, style, text }); }
  catch (e) { delete rewriting[p.id]; if (e.message !== 'auth') { await loadClient(buyer, true); stop(e.message); } return; }
  if (text) { p.text = text; setEdit(p.id); } // the backend holds his version now, and Claude works from it
  const t0 = Date.now();
  const poll = async () => {
    const j = await loadClient(buyer, true), d = j && j.data.drafts.find(x => x.id === p.id);
    if (d && (d.notes !== String(p.notes) || d.status !== 'pending')) { stop(d.status === 'pending' ? 'New version ready for ' + buyer : buyer + ': this draft is no longer waiting'); buzz([10, 30, 10]); }
    else if (Date.now() - t0 > 4 * 60e3) stop('The rewrite for ' + buyer + ' did not come back. Check Settings → health.');
    else setTimeout(poll, 8000);
  };
  setTimeout(poll, 15000);
}

// ---------- send ----------
const CONTACT = /[\w.+-]+@[\w-]+\.[\w.]+|\+?\d[\d\s-]{8,}\d/;
function confirmSend(p) {
  if (!p) return;
  const text = (edits[p.id] ?? p.text).trim(), bad = CONTACT.test(text);
  sheet('<h2>Send to ' + esc(cur.buyer) + '?</h2><p class="sub">Sent on Fiverr exactly like this. Just before sending it checks the chat again and stops if the buyer wrote something new.</p>' +
    '<div class="preview">' + esc(text) + '</div>' + (bad ? '<div class="warn">Remove the email address or phone number first (Fiverr rule).</div>' : '') +
    '<div class="row2"><button class="btn ghost" style="flex:1" data-x>Back</button><button class="btn primary" id="s-go"' + (bad ? ' disabled' : '') + '>' + ICON.send + 'Send now</button></div>', s => {
    s.querySelector('[data-x]').onclick = closeSheet;
    const go = s.querySelector('#s-go'), buyer = cur.buyer, open = () => go.isConnected && !$('#sheet').hidden && !$('#sheet-body').classList.contains('closing');
    const label = (t, f) => { go.disabled = !f; go.innerHTML = t; go.onclick = f; };
    const warn = t => {
      if (!open()) return toast(buyer + ': ' + t);
      const w = s.querySelector('.warn') || go.parentNode.insertAdjacentElement('beforebegin', Object.assign(document.createElement('div'), { className: 'warn' })); w.setAttribute('role', 'alert'); w.textContent = t;
    };
    // no clear yes: ask the backend what really happened before offering Send again
    const check = async why => {
      label('Checking…');
      const j = await loadClient(buyer, true), d = j && j.data.drafts.find(x => x.id === p.id); refreshHome();
      if (!j) { warn('No answer, so your reply may already be on its way. Check again before you send it twice.'); return label('Check again', () => check(why)); }
      if (d && d.status !== 'pending') { if (open()) closeSheet(); toast(buyer + ': ' + (AFTER[d.status] || d.status)); if (d.status === 'approved') watchSend(buyer, p.id); return; }
      warn(/^Not sent/.test(why) ? why : 'Not sent. ' + why); label(ICON.send + 'Send now', send);
    };
    const send = async () => {
      label('Sending…');
      try { await api('send', { id: p.id, text }); }
      catch (e) { if (e.message !== 'auth') { setEdit(p.id, text); await check(e.message); } return; }
      if (open()) closeSheet(); setEdit(p.id); toast('Sending. The tick shows when Fiverr has it.'); refreshHome(); await loadClient(buyer); watchSend(buyer, p.id);
    };
    go.onclick = send;
  });
}

// follows a reply until the backend knows: only "sent" gets the big tick
function watchSend(buyer, id) {
  const t0 = Date.now();
  const look = async () => {
    let d; try { d = (await api('client', { buyer })).data.drafts.find(x => x.id === id); } catch (e) { if (e.message === 'auth') return; }
    if (!d || d.status === 'approved') { if (Date.now() - t0 < 6 * 60e3) setTimeout(look, 6000); return; }
    if (d.status === 'sent') { if ($('#sheet').hidden) doneAnim(); toast('Sent to ' + buyer); } else toast(buyer + ': ' + (AFTER[d.status] || d.status));
    loadClient(buyer, true); refreshHome();
  };
  setTimeout(look, 6000);
}

// ---------- prices ----------
async function showPrices() {
  const cached = store.get('prices', null);
  const draw = rows => {
    const prop = rows ? rows.filter(r => r.status !== 'approved').length : 0;
    render('<div class="top"><h1>Prices</h1><p style="margin:6px 0 0;color:var(--mute);font-size:14px">A size guide for Claude. It discusses the job first, then judges one price for the work: never below basic, no discounts.</p></div>' +
      (rows && prop ? '<div class="card" style="display:flex;align-items:center;gap:10px"><div style="flex:1"><b>' + prop + ' not approved yet</b><div style="color:var(--mute);font-size:13.5px">Approve them to confirm the guide.</div></div><button class="btn primary" style="flex:none" id="p-all">Approve all</button></div>' : '') +
      (rows ? rows.map((r, i) => '<div class="card" style="animation-delay:' + i * 30 + 'ms"><h3>' + esc(r.service) + '<span class="tag ' + (r.status === 'approved' ? 'green' : 'amber') + '">' + esc(r.status || 'proposed') + '</span></h3>' +
        '<div class="tiers">' + ['basic', 'standard', 'premium'].map(k => '<div class="field"><label>' + k + '</label><div class="money"><input inputmode="decimal" data-r="' + r._row + '" data-k="' + k + '" value="' + esc(r[k]) + '"></div></div>').join('') + '</div>' +
        '<div class="field"><label>Includes</label><textarea rows="2" data-r="' + r._row + '" data-k="includes">' + esc(r.includes) + '</textarea></div>' +
        (r.sources ? '<div class="src">' + esc(r.sources) + '</div>' : '') +
        '<div class="row2"><button class="btn ghost" style="flex:1" data-save="' + r._row + '">Save</button><button class="btn primary" data-ok="' + r._row + '">' + ICON.check + 'Approve</button></div></div>').join('') :
        '<div class="card sk" style="height:180px"></div>'.repeat(3)), 'fade');
    if (!rows) return;
    const save = async (row, approve) => {
      const o = { approve }; document.querySelectorAll('[data-r="' + row + '"]').forEach(e => { o[e.dataset.k] = e.value; });
      await api('savePrice', { row, o });
    };
    document.querySelectorAll('[data-save],[data-ok]').forEach(b => b.onclick = async () => {
      b.disabled = true; try { await save(b.dataset.save || b.dataset.ok, !!b.dataset.ok); toast(b.dataset.ok ? 'Approved' : 'Saved'); buzz(); load(); } catch (e) { b.disabled = false; if (e.message !== 'auth') toast(e.message); }
    });
    const all = $('#p-all'); if (all) all.onclick = async () => {
      all.disabled = true; all.textContent = 'Approving…';
      try { for (const r of rows.filter(x => x.status !== 'approved')) await save(r._row, true); doneAnim(); load(); } catch (e) { all.disabled = false; if (e.message !== 'auth') toast(e.message); }
    };
  };
  const load = async () => { try { const j = await api('prices'); store.set('prices', j.rows); if (route().name === 'prices') draw(j.rows); } catch (e) { if (e.message !== 'auth') toast(e.message); } };
  draw(cached); load();
}

// ---------- settings ----------
async function showSettings() {
  let fresh = false; // a saved copy never says "All good"
  const draw = h => {
    render('<div class="top"><h1>Settings</h1></div>' +
      '<div class="card"><h3>Responder health' + (h ? '<span class="tag ' + (!fresh ? '' : h.problems.length ? 'red' : 'green') + '">' + (!fresh ? 'Saved copy' : h.problems.length ? 'Needs a look' : 'All good') + '</span>' : '') + '</h3>' +
      (h && fresh && h.problems.length ? '<div class="warn">' + esc(h.problems.join(' · ')) + '</div>' : '') +
      (h ? '<div class="line"><div class="grow">Runs in the last 24 h<small>' + esc(Object.entries(h.byStatus || {}).map(([k, v]) => v + ' ' + k).join(', ') || 'none') + '</small></div><b>' + h.runs24h + '</b></div>' +
        '<div class="line"><div class="grow">Last good run</div><span>' + esc(h.lastDone) + '</span></div>' +
        '<div class="line"><div class="grow">Drafts waiting</div><b>' + h.pendingDrafts + '</b></div>' +
        '<div class="line"><div class="grow">Waiting to start<small>' + esc((h.queued || []).join(', ') || 'none') + '</small></div><b>' + (h.queued || []).length + '</b></div>' : '<div class="sk" style="height:120px"></div>') + '</div>' +
      (h ? '<details class="more"><summary>Recent runs</summary><div class="in">' + h.runs.map(r => '<div class="qt"><span>' + esc(r[1]) + ' · ' + esc(r[2]) + '<br><small style="color:var(--mute)">' + esc(r[0]) + ' · ' + esc(r[5]) + '</small></span><span class="tag ' + (r[3] === 'done' ? 'green' : /fail/.test(r[3]) ? 'red' : '') + '">' + esc(r[4] || r[3]) + '</span></div>').join('') + '</div></details>' : '') +
      (h ? '<div class="card"><h3>Quick replies</h3><div id="qr">' + h.quick.map((t, i) => qrLine(t, i)).join('') + '</div>' +
        '<div class="row2"><input id="qr-new" placeholder="Add a quick reply" style="flex:1;border:1px solid var(--line);background:var(--bg);border-radius:12px;padding:12px;outline:none"><button class="btn primary" style="flex:none" id="qr-add">Add</button></div></div>' : '') +
      (h ? '<div class="card"><h3>Devices</h3>' + h.devices.map(d => '<div class="line"><div class="grow">' + esc(d.name) + (d.id === devId() ? ' <span class="tag green">this one</span>' : '') +
        '<small>' + (d.status === 'ok' ? 'Approved · last used ' + esc(d.seen || d.at) : 'Waiting for approval') + '</small></div>' + (d.id === devId() ? '' : '<button class="btn danger" style="min-height:38px;padding:0 12px" data-rm="' + esc(d.id) + '">Remove</button>') + '</div>').join('') +
        '<p style="color:var(--mute);font-size:13px;margin:10px 0 0">A new device asks once; the approve link arrives in your Gmail.</p></div>' : '') +
      '<div class="card"><h3>This device</h3><div class="line"><div class="grow">Theme<small>Follows your phone\'s light or dark mode</small></div></div>' +
      '<div class="line"><div class="grow">App version<small>v3.2 · 23 Dec 2026</small></div></div><button class="btn danger wide" id="signout" style="margin-top:8px">Sign out this device</button></div>', 'fade');
    if (!h) return;
    const saveQuick = async list => { try { await api('quick', { list }); h.quick = list; draw(h); toast('Saved'); } catch (e) { if (e.message !== 'auth') toast(e.message); } };
    document.querySelectorAll('[data-qrm]').forEach(b => b.onclick = () => saveQuick(h.quick.filter((_, i) => i !== +b.dataset.qrm)));
    $('#qr-add').onclick = () => { const v = $('#qr-new').value.trim(); if (v) saveQuick(h.quick.concat([v])); };
    document.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => { try { await api('removeDevice', { id: b.dataset.rm }); toast('Removed'); load(); } catch (e) { if (e.message !== 'auth') toast(e.message); } });
    $('#signout').onclick = () => sheet('<h2>Sign out this device?</h2><p class="sub">You will need to approve it again from your Gmail.</p><div class="row2"><button class="btn ghost" style="flex:1" data-x>Cancel</button><button class="btn danger" style="flex:1" id="so">Sign out</button></div>', s => {
      s.querySelector('[data-x]').onclick = closeSheet;
      s.querySelector('#so').onclick = async () => { try { await api('removeDevice', { id: devId() }); } catch (e) { /* removed itself: auth error expected */ } localStorage.clear(); location.reload(); };
    });
  };
  const qrLine = (t, i) => '<div class="line"><div class="grow">' + esc(t) + '</div><button class="icon-btn" data-qrm="' + i + '" aria-label="Remove">✕</button></div>';
  const load = async () => { try { const j = await api('health'); store.set('health', j.health); fresh = true; if (route().name === 'settings') draw(j.health); } catch (e) { if (e.message !== 'auth') toast(e.message); } };
  draw(store.get('health', null)); load();
}

// ---------- start ----------
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
const startBuyer = new URLSearchParams(location.search).get('buyer');
if (startBuyer) { history.replaceState(null, '', location.pathname + '#/c/' + encodeURIComponent(startBuyer)); }
document.addEventListener('visibilitychange', () => { if (!document.hidden && !gated) { refreshHome(); if (cur && route().name === 'client') loadClient(cur.buyer); } });
setInterval(() => { if (!document.hidden && !gated && route().name === 'inbox') refreshHome(); }, 45000);
if (home) go(); else { render('<div class="gate"><img src="icons/icon-192.png" alt=""><p>Opening your inbox…</p></div>', 'fade'); hello(false); }
