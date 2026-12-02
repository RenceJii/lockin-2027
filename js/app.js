import * as L from './logic.js';
import { createStore } from './store.js';

const $app = document.getElementById('app');
const $layer = document.getElementById('layer');
const TABS = ['today', 'tasks', 'workouts', 'weight', 'money', 'calendar'];
const CATS = ['Food', 'Transport', 'School', 'Load/Data', 'Fun', 'Other'];

const ui = {
  tab: 'today',
  day: { tasks: L.todayStr(), workouts: L.todayStr() },
  taskPri: 2,
  woType: 'run',
  woDone: false,
  expCat: 'Food',
  range: 30,
  calMonth: L.todayStr().slice(0, 7),
  calDay: L.todayStr(),
  modal: null, // { kind, ...data }
  focusPick: false,
};

let pendingRender = false;
let pendingGuardResult = null; // saved once we know whether you're signed in, so it lands in the right place
const store = createStore(() => { flushGuard(); scheduleRender(); });
function flushGuard() {
  if (pendingGuardResult && store.state.authKnown) { const q = pendingGuardResult; pendingGuardResult = null; saveGuardResult(q); }
}

// ---------- helpers ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const today = () => L.todayStr();
const S = () => store.getSettings();
const cur = () => S().currency || '₱';
const m = (n) => L.money(n, cur());

function dayLabel(d) {
  const t = today();
  if (d === t) return 'Today';
  if (d === L.addDays(t, 1)) return 'Tomorrow';
  if (d === L.addDays(t, -1)) return 'Yesterday';
  return L.parseDate(d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}
const shortDate = (d) => L.parseDate(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

function toast(msg, actionLabel, onAction) {
  document.querySelectorAll('.toast').forEach((x) => x.remove());
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'status');
  t.textContent = msg;
  if (actionLabel) {
    const b = document.createElement('button');
    b.textContent = actionLabel;
    b.onclick = () => { t.remove(); onAction(); };
    t.appendChild(b);
  }
  document.body.appendChild(t);
  setTimeout(() => t.remove(), actionLabel ? 5000 : 2000);
}
const buzz = () => navigator.vibrate?.(12);

function scheduleRender() {
  const a = document.activeElement;
  if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.type !== 'file') {
    pendingRender = true; // don't wipe what the user is typing
    return;
  }
  render();
}
// wait a moment so a click that caused the blur lands before the screen redraws
document.addEventListener('focusout', () => setTimeout(() => {
  if (pendingRender) { pendingRender = false; scheduleRender(); }
}, 300));

// keep half-typed values when the screen redraws
function snapshotInputs() {
  const saved = {};
  document.querySelectorAll('#app [id], #layer [id]').forEach((el) => {
    if (/INPUT|SELECT|TEXTAREA/.test(el.tagName) && el.type !== 'file' && el.type !== 'checkbox') saved[el.id] = el.value;
  });
  return saved;
}
function restoreInputs(saved) {
  for (const [id, v] of Object.entries(saved)) {
    const el = document.getElementById(id);
    if (el && el.type !== 'file' && el.type !== 'checkbox') el.value = v;
  }
}

// ---------- sync chip ----------
function syncChip() {
  const st = store.state;
  if (st.mode === 'local') return `<span class="chip" data-act="settings" title="Data is stored on this device only">📱 Local</span>`;
  if (!navigator.onLine) return `<span class="chip warn" data-act="settings">📴 Offline · saved</span>`;
  if (st.syncing) return `<span class="chip warn" data-act="settings">⏳ Syncing</span>`;
  return `<span class="chip ok" data-act="settings">☁️ Synced</span>`;
}

// ---------- render ----------
function render() {
  pendingRender = false;
  const active = document.activeElement?.id;
  const saved = snapshotInputs();
  const views = { today: vToday, tasks: vTasks, workouts: vWorkouts, weight: vWeight, money: vMoney, calendar: vCalendar };
  $app.innerHTML = views[ui.tab]();
  document.querySelectorAll('#tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === ui.tab));
  renderLayer(saved);
  restoreInputs(saved);
  if (active && active !== 'app') document.getElementById(active)?.focus();
}

// Phone Back button closes an open sheet instead of leaving the app.
let layerPushed = false;
function syncHistory() {
  const open = !!(ui.modal || ui.focusPick);
  if (open && !layerPushed) { history.pushState({ layer: 1 }, ''); layerPushed = true; }
  else if (!open && layerPushed) { layerPushed = false; history.back(); }
}
window.addEventListener('popstate', () => {
  if (!layerPushed) return;
  layerPushed = false;
  ui.modal = null;
  ui.focusPick = false;
  renderLayer();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && (ui.modal || ui.focusPick)) { ui.modal = null; ui.focusPick = false; renderLayer(); }
});

function renderLayer(saved) {
  saved = saved || snapshotInputs();
  syncHistory();
  let html = '';
  if (ui.modal) html += vModal();
  const f = getFocus();
  if (f || ui.focusPick) html += vFocus(f);
  $layer.innerHTML = html;
  restoreInputs(saved);
  if (f) tickFocus();
}

// ---------- TODAY ----------
function vToday() {
  const t = today();
  const s = S();
  const all = store.all();
  const tasks = store.all('task');
  const todays = L.sortTasks(tasks.filter((x) => x.date === t));
  const open = todays.filter((x) => !x.done);
  const overdue = L.overdueTasks(tasks, t);
  const wos = store.all('workout').filter((w) => w.date === t);
  const week = L.weekWorkoutStats(store.all('workout'), t);
  const target = Number(s.weeklyTarget) || 4;
  const wp = L.weightProgress(store.all('weight'), s);
  const period = L.activePeriod(store.all('period'), t);
  const ps = period ? L.periodSummary(period, store.all('expense'), t) : null;
  const cd = L.countdown2027(t);
  const st = L.streak(all, t);
  const focusToday = store.all('focus').filter((f) => f.date === t);
  const focusMin = focusToday.reduce((a, f) => a + Number(f.minutes || 0), 0);
  const hr = new Date().getHours();
  const greet = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  // local-only data: remind weekly; synced data: remind monthly to keep a file outside the cloud
  // never backed up: count from the oldest entry, so there's no nag on day 1
  const backupAge = Date.now() - (s.lastBackup || all.reduce((o, i) => Math.min(o, i.createdAt > 1e12 ? i.createdAt : o), Date.now()));
  const needBackup = all.length > 0 && (store.state.mode === 'local' ? backupAge > 7 * 864e5 : backupAge > 30 * 864e5);

  return `
  <div class="top">
    <div class="grow"><p class="mute small">${L.parseDate(t).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</p>
      <h1 class="greet">${greet}${s.name ? `, <span class="acc">${esc(s.name)}</span>` : ''}</h1></div>
    <div class="row" style="gap:4px">${syncChip()}<button class="icon-btn" data-act="settings" aria-label="Settings">⚙️</button></div>
  </div>
  ${store.state.cloudError ? `<div class="banner">${esc(store.state.cloudError)}</div>` : ''}
  ${!s.name && !all.length ? `<div class="card" style="margin-bottom:12px"><h2>👋 Welcome!</h2>
    <p class="mute small" style="margin:6px 0 12px">Take 1 minute to set your name, goal weight and weekly workout target.</p>
    <button class="btn-acc btn-block" data-act="settings">Set my 2027 goals</button></div>` : ''}
  ${needBackup ? `<div class="banner"><span>${store.state.mode === 'local' ? 'Your data is only on this device. Back it up.' : 'Monthly reminder: download a backup file.'}</span><button data-act="backup">Back up</button></div>` : ''}

  <div class="card hero">
    <div class="row between">
      <div><div class="big acc num">${cd.days}</div><p class="mute small">${cd.label}</p></div>
      <div style="text-align:right"><div class="mid num">🔥 ${st}</div><p class="mute small">day streak</p></div>
    </div>
    <p style="margin:14px 0;font-weight:600">“${esc(s.why)}”</p>
    <button class="btn-acc lockin" data-act="focus-pick">🔒 Lock In · focus now</button>
    <p class="mute small" style="text-align:center;margin-top:8px">${focusToday.length ? `${focusToday.length} focus session${focusToday.length > 1 ? 's' : ''} · ${focusMin} min today` : 'Feel the urge to scroll? Tap this instead.'}</p>
  </div>

  <div class="desk2" style="margin-top:12px">
    <div class="card">
      <div class="row between"><h3>Tasks today</h3><span class="mute small num">${todays.length - open.length}/${todays.length} done</span></div>
      ${open.length ? `<ul class="list">${open.slice(0, 3).map(taskRow).join('')}</ul>` : `<p class="empty">${todays.length ? 'All done today. 💪' : 'No tasks yet for today.'}</p>`}
      ${overdue.length ? `<p class="small amber" style="margin-top:6px">${overdue.length} overdue from earlier days</p>` : ''}
      <button class="btn-ghost btn-block" style="margin-top:8px" data-go="tasks">${todays.length ? 'All tasks →' : '+ Add today’s tasks'}</button>
    </div>

    <div class="card">
      <div class="row between"><h3>Workouts today</h3><span class="mute small num">${week.count}/${target} this week</span></div>
      <div class="bar" style="margin:10px 0"><i style="width:${Math.min(100, (week.count / target) * 100)}%"></i></div>
      ${wos.length ? `<ul class="list">${wos.map(woRow).join('')}</ul>` : `<p class="empty">No workout planned today.</p>`}
      <button class="btn-ghost btn-block" style="margin-top:8px" data-go="workouts">${wos.length ? 'Workouts →' : '+ Plan a workout'}</button>
    </div>

    <div class="card">
      <div class="row between"><h3>Weight</h3>${wp ? `<span class="mute small">last: ${dayLabel(wp.last)}</span>` : ''}</div>
      ${wp ? `<div class="row between" style="margin:8px 0">
          <div><span class="mid num">${wp.current}</span> <span class="mute">kg</span></div>
          <div style="text-align:right" class="small">${wp.lost > 0 ? `<span class="acc">−${wp.lost} kg</span> so far` : wp.lost < 0 ? `<span class="red">+${-wp.lost} kg</span>` : 'no change yet'}
          ${wp.toGo != null ? `<br><span class="mute">${wp.toGo > 0 ? wp.toGo + ' kg to goal' : 'Goal reached! 🎉'}</span>` : ''}</div></div>
          ${wp.pct != null ? `<div class="bar"><i style="width:${wp.pct}%"></i></div>` : ''}` : `<p class="mute small" style="margin:8px 0">Log your first weigh-in to start your trend.</p>`}
      <form class="row" data-form="quick-weight" style="margin-top:12px">
        <input id="qWeight" enterkeyhint="done" type="number" inputmode="decimal" step="0.1" min="20" max="400" placeholder="Today’s weight (kg)" required>
        <button class="btn-acc">Log</button>
      </form>
    </div>

    <div class="card">
      <div class="row between"><h3>Allowance</h3>${ps ? `<span class="mute small">${ps.daysLeft} days left</span>` : ''}</div>
      ${ps ? `<div class="row between" style="margin:8px 0">
          <div><span class="mid num ${ps.left < 0 ? 'red' : ''}">${m(ps.left)}</span><span class="mute small"> left</span></div>
          <div style="text-align:right" class="small"><span class="acc num">${m(ps.safePerDay)}</span>/day safe<br><span class="mute num">${m(ps.spentToday)} spent today</span></div></div>
          ${ps.spentToday > ps.safePerDay && ps.safePerDay >= 0 && ps.spentToday > 0 ? `<p class="small amber">Over today’s safe amount. Go easy tomorrow.</p>` : ''}
        <form class="row" data-form="quick-expense" style="margin-top:12px">
          <input id="qExpense" enterkeyhint="done" type="number" inputmode="decimal" step="0.01" min="0.01" placeholder="Spent (${esc(cur())})" required>
          <select id="qCat" style="width:auto">${CATS.map((c) => `<option ${c === ui.expCat ? 'selected' : ''}>${c}</option>`).join('')}</select>
          <button class="btn-acc">Add</button>
        </form>` : `<p class="mute small" style="margin:8px 0">Set your allowance to see how much you can spend per day.</p>
        <button class="btn-acc btn-block" data-go="money">Set allowance</button>`}
    </div>
  </div>`;
}

function taskRow(t) {
  return `<li class="item ${t.done ? 'done' : ''}">
    <button class="check ${t.done ? 'on' : ''}" data-act="task-toggle" data-id="${t.id}" aria-label="Done">${t.done ? '✓' : ''}</button>
    <span class="title grow" data-act="task-toggle" data-id="${t.id}">${esc(t.title)}</span>
    <span class="pill p${t.priority}">${L.PRIORITIES[t.priority]}</span>
  </li>`;
}

function woRow(w) {
  const T = L.WORKOUT_TYPES[w.type];
  const min = w.done ? w.actualMin || w.plannedMin : w.plannedMin;
  const bits = [min ? `${min} min` : '', w.distanceKm ? `${w.distanceKm} km` : ''].filter(Boolean).join(' · ');
  return `<li class="item">
    <button class="check ${w.done ? 'on' : ''}" data-act="wo-toggle" data-id="${w.id}" aria-label="Done">${w.done ? '✓' : ''}</button>
    <span style="font-size:22px">${T.icon}</span>
    <div class="grow"><div class="title">${T.label}</div>${bits || w.note ? `<div class="mute small">${esc(bits)}${bits && w.note ? ' · ' : ''}${esc(w.note || '')}</div>` : ''}</div>
  </li>`;
}

// ---------- TASKS ----------
function dayNav(key) {
  const d = ui.day[key];
  return `<div class="daynav">
    <button data-act="day" data-key="${key}" data-n="-1" aria-label="Previous day">‹</button>
    <div class="d grow">${dayLabel(d)}<div class="mute small" style="font-weight:400">${shortDate(d)}</div></div>
    ${d !== today() ? `<button data-act="day-today" data-key="${key}">Today</button>` : ''}
    <button data-act="day" data-key="${key}" data-n="1" aria-label="Next day">›</button>
  </div>`;
}

function vTasks() {
  const d = ui.day.tasks;
  const t = today();
  const tasks = store.all('task');
  const list = L.sortTasks(tasks.filter((x) => x.date === d));
  const done = list.filter((x) => x.done).length;
  const overdue = d === t ? L.overdueTasks(tasks, t) : [];
  return `
  <div class="top"><h1>Tasks</h1><span class="chip num">${done}/${list.length} done</span></div>
  ${dayNav('tasks')}
  <form class="card stack" data-form="task">
    <input id="taskTitle" enterkeyhint="send" placeholder="What will you do?" maxlength="140" autocomplete="off" required>
    <div class="seg p">${[1, 2, 3].map((p) => `<button type="button" data-act="pri" data-v="${p}" class="${ui.taskPri === p ? 'on' : ''}">${L.PRIORITIES[p]}</button>`).join('')}</div>
    <button class="btn-acc btn-block">Add task</button>
  </form>
  ${overdue.length ? `<div class="card">
    <div class="row between"><h3 class="amber">Overdue (${overdue.length})</h3><button class="btn-ghost small" data-act="move-all">Move all to today</button></div>
    <ul class="list">${overdue.map((x) => `<li class="item">
      <button class="check" data-act="task-toggle" data-id="${x.id}" aria-label="Done"></button>
      <div class="grow"><div class="title">${esc(x.title)}</div><div class="mute small">${dayLabel(x.date)}</div></div>
      <button class="small" style="min-height:38px;padding:6px 12px" data-act="task-move" data-id="${x.id}">→ Today</button>
    </li>`).join('')}</ul></div>` : ''}
  <div class="card">
    ${list.length ? `<ul class="list">${list.map((x) => `<li class="item ${x.done ? 'done' : ''}">
      <button class="check ${x.done ? 'on' : ''}" data-act="task-toggle" data-id="${x.id}" aria-label="Done">${x.done ? '✓' : ''}</button>
      <span class="title grow" data-act="task-toggle" data-id="${x.id}">${esc(x.title)}</span>
      <button class="pill p${x.priority}" style="border:0;min-height:0" data-act="task-pri" data-id="${x.id}" title="Change priority">${L.PRIORITIES[x.priority]}</button>
      <button class="icon-btn" data-act="del" data-id="${x.id}" aria-label="Delete">✕</button>
    </li>`).join('')}</ul>` : `<p class="empty">Nothing planned for ${dayLabel(d).toLowerCase()}. Add your Must-do first.</p>`}
  </div>`;
}

// ---------- WORKOUTS ----------
function vWorkouts() {
  const d = ui.day.workouts;
  const t = today();
  const all = store.all('workout');
  const week = L.weekWorkoutStats(all, t);
  const target = Number(S().weeklyTarget) || 4;
  const list = all.filter((w) => w.date === d).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  return `
  <div class="top"><h1>Workouts</h1><span class="chip num">${week.count}/${target} this week</span></div>
  <div class="card">
    <div class="row between"><h3>This week</h3><span class="mute small">${shortDate(week.start)} – ${shortDate(week.end)}</span></div>
    <div class="bar" style="margin:10px 0 14px"><i style="width:${Math.min(100, (week.count / target) * 100)}%"></i></div>
    <div class="grid2" style="grid-template-columns:repeat(3,1fr)">
      ${Object.entries(L.WORKOUT_TYPES).map(([k, T]) => `<div class="stat"><span>${T.icon}</span><b class="num">${week.byType[k]}</b><span class="mute small">${T.label}</span></div>`).join('')}
    </div>
    <p class="mute small" style="margin-top:10px">${week.minutes} min active${week.km ? ` · ${week.km} km run` : ''}${week.count >= target ? ' · <span class="acc">Weekly target hit! 🔥</span>' : ` · ${target - week.count} to go`}</p>
  </div>

  <div class="section-title"><h2>Plan or log</h2></div>
  ${dayNav('workouts')}
  <form class="card stack" data-form="workout">
    <div class="types">${Object.entries(L.WORKOUT_TYPES).map(([k, T]) => `<button type="button" data-act="wotype" data-v="${k}" class="${ui.woType === k ? 'on' : ''}"><span>${T.icon}</span>${T.label}</button>`).join('')}</div>
    <div class="row">
      <input id="woMin" enterkeyhint="done" type="number" inputmode="numeric" min="1" max="600" placeholder="Minutes" style="width:40%">
      ${ui.woType === 'run' ? `<input id="woKm" enterkeyhint="done" type="number" inputmode="decimal" step="0.1" min="0" placeholder="km (optional)">` : `<input id="woNote" enterkeyhint="done" maxlength="120" placeholder="${ui.woType === 'gym' ? 'e.g. Push day: bench, OHP' : 'e.g. 3 games with friends'}">`}
    </div>
    <div class="seg"><button type="button" data-act="wodone" data-v="0" class="${!ui.woDone ? 'on' : ''}">Plan it</button><button type="button" data-act="wodone" data-v="1" class="${ui.woDone ? 'on' : ''}">Already did it</button></div>
    <button class="btn-acc btn-block">${ui.woDone ? 'Log workout' : 'Add to ' + dayLabel(d).toLowerCase()}</button>
  </form>
  <div class="card">
    ${list.length ? `<ul class="list">${list.map((w) => woRow(w).replace('</li>', `<button class="icon-btn" data-act="wo-edit" data-id="${w.id}" aria-label="Edit">✎</button><button class="icon-btn" data-act="del" data-id="${w.id}" aria-label="Delete">✕</button></li>`)).join('')}</ul>` : `<p class="empty">No workout on ${dayLabel(d).toLowerCase()}. Even 20 minutes counts.</p>`}
  </div>`;
}

// ---------- WEIGHT ----------
function vWeight() {
  const s = S();
  const ws = store.all('weight');
  const wp = L.weightProgress(ws, s);
  const ma = L.movingAvg(ws);
  const hist = [...ma].reverse().slice(0, 5); // enough to fix a typo; full history is in Calendar
  return `
  <div class="top"><h1>Weight</h1>${s.goalKg ? `<span class="chip">Goal ${esc(s.goalKg)} kg</span>` : `<button class="chip" data-act="settings">Set goal</button>`}</div>
  <form class="card" data-form="weight">
    <div class="row">
      <input id="wDate" type="date" value="${today()}" max="${today()}" style="width:48%">
      <input id="wKg" enterkeyhint="done" type="number" inputmode="decimal" step="0.1" min="20" max="400" placeholder="kg" required>
      <button class="btn-acc">Save</button>
    </div>  </form>
  ${wp ? `<div class="card">
    <div class="grid2" style="grid-template-columns:repeat(4,1fr)">
      <div class="stat"><span class="mute small">Start</span><b class="num">${wp.start}</b></div>
      <div class="stat"><span class="mute small">Now</span><b class="num">${wp.current}</b></div>
      <div class="stat"><span class="mute small">Lost</span><b class="num ${wp.lost > 0 ? 'acc' : wp.lost < 0 ? 'red' : ''}">${wp.lost > 0 ? '−' + wp.lost : wp.lost < 0 ? '+' + -wp.lost : 0}</b></div>
      <div class="stat"><span class="mute small">To go</span><b class="num">${wp.toGo != null ? Math.max(0, wp.toGo) : '–'}</b></div>
    </div>
    ${wp.pct != null ? `<div class="bar" style="margin-top:12px"><i style="width:${wp.pct}%"></i></div><p class="mute small" style="margin-top:6px">${wp.pct}% of the way to your goal${s.targetDate ? ` · target ${shortDate(s.targetDate)} ${s.targetDate.slice(0, 4)}` : ''}</p>` : `<p class="mute small" style="margin-top:10px">Set a goal weight in ⚙️ Settings to see progress.</p>`}
  </div>
  <div class="card">
    <div class="row between"><h3>Trend</h3>
      <div class="seg" style="width:180px">${[[30, '30d'], [90, '90d'], [0, 'All']].map(([v, l]) => `<button type="button" data-act="range" data-v="${v}" class="${ui.range === v ? 'on' : ''}">${l}</button>`).join('')}</div>
    </div>
    ${chart(ma, Number(s.goalKg) || null)}
  </div>
  <div class="card"><h3>History</h3><ul class="list">${hist.map((w) => `<li class="item">
    <span class="grow">${dayLabel(w.date)}</span><b class="num">${w.kg} kg</b><span class="mute small num" style="width:70px;text-align:right">avg ${w.avg}</span>
    <button class="icon-btn" data-act="del" data-id="w-${w.date}" aria-label="Delete">✕</button></li>`).join('')}</ul></div>`
  : `<p class="empty">No weigh-ins yet. Log one above. Your trend line starts with the first entry.</p>`}`;
}

function chart(ma, goal) {
  let pts = ma;
  if (ui.range) {
    const from = L.addDays(today(), -(ui.range - 1));
    pts = ma.filter((p) => p.date >= from);
  }
  if (pts.length < 2) return `<p class="empty">Log at least 2 weigh-ins${ui.range ? ' in this range' : ''} to see the chart.</p>`;
  const W = 340, H = 170, P = { l: 34, r: 8, t: 10, b: 22 };
  const d0 = pts[0].date, d1 = pts[pts.length - 1].date;
  const span = Math.max(1, L.daysBetween(d0, d1));
  // goal is left out of the scale so a far-off goal doesn't flatten the trend; its line shows once in range
  const vals = pts.flatMap((p) => [p.kg, p.avg]);
  let lo = Math.floor(Math.min(...vals) - 0.5), hi = Math.ceil(Math.max(...vals) + 0.5);
  if (hi - lo < 2) { lo -= 1; hi += 1; }
  const x = (d) => P.l + (L.daysBetween(d0, d) / span) * (W - P.l - P.r);
  const y = (v) => P.t + ((hi - v) / (hi - lo)) * (H - P.t - P.b);
  const avgPath = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.avg).toFixed(1)}`).join('');
  const ticks = [lo, (lo + hi) / 2, hi];
  const goalIn = goal && goal >= lo && goal <= hi;
  const legend = `<div class="legend"><span><i style="background:var(--mute)"></i>Weigh-ins</span><span><i style="background:var(--acc)"></i>7-day avg</span>${goalIn ? '<span><i style="background:var(--blue)"></i>Goal</span>' : goal ? `<span>Goal ${goal} kg ↓</span>` : ''}</div>`;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Weight trend chart">
    ${ticks.map((v) => `<line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${P.l - 6}" y="${y(v) + 4}" fill="var(--mute)" font-size="10" text-anchor="end">${Math.round(v * 10) / 10}</text>`).join('')}
    ${goalIn ? `<line x1="${P.l}" x2="${W - P.r}" y1="${y(goal)}" y2="${y(goal)}" stroke="var(--blue)" stroke-dasharray="4 4"/>` : ''}
    ${pts.map((p) => `<circle cx="${x(p.date)}" cy="${y(p.kg)}" r="3" fill="var(--mute)"/>`).join('')}
    <path d="${avgPath}" fill="none" stroke="var(--acc)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
    <text x="${P.l}" y="${H - 6}" fill="var(--mute)" font-size="10">${shortDate(d0)}</text>
    <text x="${W - P.r}" y="${H - 6}" fill="var(--mute)" font-size="10" text-anchor="end">${shortDate(d1)}</text>
  </svg>${legend}`;
}

// ---------- CALENDAR ----------
function vCalendar() {
  const t = today();
  const ym = ui.calMonth;
  const sel = ui.calDay;
  const idx = L.dayIndex(store.all());
  const ms = L.monthSummary(idx, ym);
  const monthName = L.parseDate(ym + '-01').toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const cells = L.monthGrid(ym).map((d) => {
    if (!d) return '<span></span>';
    const x = idx[d];
    const dots = x ? [
      x.tasks.some((k) => k.done) ? '<i style="background:var(--acc)"></i>' : '',
      x.workouts.some((w) => w.done) ? '<i style="background:var(--blue)"></i>' : '',
      x.weight ? '<i style="background:var(--tx)"></i>' : '',
      x.spent ? '<i style="background:var(--amber)"></i>' : '',
    ].join('') : '';
    const cls = [d === sel ? 'sel' : '', d === t ? 'today' : '', d > t ? 'future' : ''].join(' ');
    return `<button class="cal-day ${cls}" data-act="cal-day" data-d="${d}" aria-label="${dayLabel(d)}"><span>${Number(d.slice(8))}</span><span class="dots">${dots}</span></button>`;
  }).join('');

  const x = idx[sel];
  const cur$ = cur();
  let detail = '<p class="empty">Nothing logged this day.</p>';
  if (x) {
    const parts = [];
    if (x.tasks.length) parts.push(`<h3 style="margin-top:12px">Tasks · ${x.tasks.filter((k) => k.done).length}/${x.tasks.length} done</h3><ul class="list">${L.sortTasks(x.tasks).map((k) => `<li class="item ${k.done ? 'done' : ''}" style="padding:8px 0"><span>${k.done ? '✅' : '⬜'}</span><span class="title grow">${esc(k.title)}</span><span class="pill p${k.priority}">${L.PRIORITIES[k.priority]}</span></li>`).join('')}</ul>`);
    if (x.workouts.length) parts.push(`<h3 style="margin-top:12px">Workouts</h3><ul class="list">${x.workouts.map((w) => { const T = L.WORKOUT_TYPES[w.type]; const min = w.actualMin || w.plannedMin; return `<li class="item" style="padding:8px 0"><span>${T.icon}</span><span class="grow">${T.label}${w.done ? '' : ' <span class="mute small">(planned)</span>'}</span><span class="mute small">${[min ? min + ' min' : '', w.distanceKm ? w.distanceKm + ' km' : '', esc(w.note || '')].filter(Boolean).join(' · ')}</span></li>`; }).join('')}</ul>`);
    if (x.weight) parts.push(`<div class="row between" style="margin-top:12px"><h3>Weight</h3><b class="num">${x.weight} kg</b></div>`);
    if (x.expenses.length) parts.push(`<div class="row between" style="margin-top:12px"><h3>Spent</h3><b class="num">${L.money(x.spent, cur$)}</b></div><ul class="list">${x.expenses.map((e) => `<li class="item" style="padding:6px 0"><span class="grow small">${esc(e.category)}${e.note ? ' · <span class="mute">' + esc(e.note) + '</span>' : ''}</span><span class="num small">${L.money(e.amount, cur$)}</span></li>`).join('')}</ul>`);
    if (x.focusMin) parts.push(`<div class="row between" style="margin-top:12px"><h3>Focus</h3><b class="num">🔒 ${x.focusMin} min${x.focusLeaves ? ` <span class="amber small">· left ${x.focusLeaves}×</span>` : ''}</b></div>`);
    if (parts.length) detail = parts.join('');
  }

  return `
  <div class="top"><h1>Calendar</h1>${ym !== t.slice(0, 7) || sel !== t ? `<button class="chip" data-act="cal-today">Today</button>` : ''}</div>
  <div class="card">
    <div class="daynav" style="margin-bottom:8px">
      <button data-act="cal-month" data-n="-1" aria-label="Previous month">‹</button>
      <label class="d grow" style="margin:0;color:var(--tx);font-size:16px;position:relative">${monthName}
        <input data-cal-pick type="month" value="${ym}" aria-label="Jump to month" style="position:absolute;inset:0;opacity:0;min-height:0;padding:0"></label>
      <button data-act="cal-month" data-n="1" aria-label="Next month">›</button>
    </div>
    <div class="cal">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((w) => `<span class="wk">${w}</span>`).join('')}${cells}</div>
    <div class="legend" style="flex-wrap:wrap"><span><i style="background:var(--acc)"></i>Task done</span><span><i style="background:var(--blue)"></i>Workout</span><span><i style="background:var(--tx)"></i>Weigh-in</span><span><i style="background:var(--amber)"></i>Spent</span></div>
  </div>
  <div class="card">
    <h2>${dayLabel(sel)}<span class="mute small" style="font-weight:400"> · ${L.parseDate(sel).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</span></h2>
    ${detail}
    ${sel >= t ? `<button class="btn-ghost btn-block" style="margin-top:12px" data-act="cal-plan">+ Plan tasks for this day</button>` : ''}
  </div>
  <div class="card">
    <h3 style="margin-bottom:10px">${monthName} summary</h3>
    <div class="grid2">
      <div class="stat"><span class="mute small">Active days</span><b class="num">${ms.activeDays}</b></div>
      <div class="stat"><span class="mute small">Tasks done</span><b class="num">${ms.tasksDone}<span class="mute small">/${ms.tasksTotal}</span></b></div>
      <div class="stat"><span class="mute small">Workouts</span><b class="num">${ms.workouts}<span class="mute small"> · ${ms.workoutMin} min</span></b></div>
      <div class="stat"><span class="mute small">Weight change</span><b class="num ${ms.wChange < 0 ? 'acc' : ms.wChange > 0 ? 'red' : ''}">${ms.wChange == null ? '–' : (ms.wChange > 0 ? '+' : '') + ms.wChange + ' kg'}</b></div>
      <div class="stat"><span class="mute small">Spent</span><b class="num">${L.money(ms.spent, cur$)}</b></div>
      <div class="stat"><span class="mute small">Focus</span><b class="num">${Math.round(ms.focusMin / 6) / 10} h</b></div>
    </div>
  </div>`;
}

// ---------- MONEY ----------
function periodForm(prefix) {
  const t = today();
  const ws = L.weekStart(t);
  const d = L.parseDate(t);
  const mStart = L.todayStr(new Date(d.getFullYear(), d.getMonth(), 1));
  const mEnd = L.todayStr(new Date(d.getFullYear(), d.getMonth() + 1, 0));
  return `
    <div class="field"><label for="${prefix}Amt">Allowance amount (${esc(cur())})</label><input id="${prefix}Amt" type="number" inputmode="decimal" min="1" step="0.01" required></div>
    <div class="field"><label>Quick pick</label><div class="seg">
      <button type="button" data-act="pfill" data-p="${prefix}" data-s="${ws}" data-e="${L.addDays(ws, 6)}">This week</button>
      <button type="button" data-act="pfill" data-p="${prefix}" data-s="${t}" data-e="${L.addDays(t, 13)}">2 weeks</button>
      <button type="button" data-act="pfill" data-p="${prefix}" data-s="${mStart}" data-e="${mEnd}">This month</button></div></div>
    <div class="grid2" style="margin-top:12px">
      <div><label for="${prefix}Start">From</label><input id="${prefix}Start" type="date" value="${t}" required></div>
      <div><label for="${prefix}End">Until</label><input id="${prefix}End" type="date" value="${L.addDays(t, 6)}" required></div>
    </div>`;
}

function vMoney() {
  const t = today();
  const periods = store.all('period');
  const p = L.activePeriod(periods, t);
  if (!p) return `
    <div class="top"><h1>Money</h1></div>
    <form class="card" data-form="period" data-prefix="np">
      <h2>Set your allowance</h2>
      <p class="mute small" style="margin:6px 0 14px">Enter how much you got and how long it has to last. The app tells you how much is safe to spend each day.</p>
      ${periodForm('np')}
      <button class="btn-acc btn-block" style="margin-top:16px">Start tracking</button>
    </form>`;
  const exps = store.all('expense');
  const s = L.periodSummary(p, exps, t);
  const spentPct = p.amount > 0 ? Math.min(100, (s.spent / p.amount) * 100) : 0;
  const list = exps.filter((e) => e.periodId === p.id).sort((a, b) => (a.date === b.date ? (b.createdAt || 0) - (a.createdAt || 0) : a.date < b.date ? 1 : -1));
  const cats = Object.entries(s.byCategory).sort((a, b) => b[1] - a[1]);
  const maxCat = cats.length ? cats[0][1] : 1;
  return `
  <div class="top"><h1>Money</h1><span class="chip">${shortDate(p.start)} – ${shortDate(p.end)}</span></div>
  <div class="card hero">
    <p class="mute small">Left of ${m(p.amount)}</p>
    <div class="big num ${s.left < 0 ? 'red' : ''}" style="margin:4px 0 12px">${m(s.left)}</div>
    <div class="bar ${s.left < 0 ? 'red' : ''}"><i style="width:${spentPct}%"></i></div>
    <div class="grid2" style="margin-top:14px">
      <div class="stat"><span class="mute small">Safe per day</span><b class="num acc">${m(s.safePerDay)}</b></div>
      <div class="stat"><span class="mute small">Spent today</span><b class="num ${s.spentToday > s.safePerDay ? 'amber' : ''}">${m(s.spentToday)}</b></div>
      <div class="stat"><span class="mute small">Days left</span><b class="num">${s.daysLeft}</b></div>
      <div class="stat"><span class="mute small">Spent total</span><b class="num">${m(s.spent)}</b></div>
    </div>
    ${s.left < 0 ? `<p class="small red" style="margin-top:10px">You’re over budget by ${m(-s.left)}.</p>` : s.daysLeft === 0 ? `<p class="small amber" style="margin-top:10px">This period has ended. Start a new one below.</p>` : ''}
  </div>
  <form class="card stack" data-form="expense">
    <h3>Add expense</h3>
    <div class="row"><input id="eAmt" enterkeyhint="done" type="number" inputmode="decimal" step="0.01" min="0.01" placeholder="Amount (${esc(cur())})" required><input id="eDate" type="date" value="${t}" max="${t}" style="width:45%"></div>
    <div class="row wrap">${CATS.map((c) => `<button type="button" class="chip ${ui.expCat === c ? 'ok' : ''}" style="min-height:36px;font-size:14px;${ui.expCat === c ? 'border-color:var(--acc)' : ''}" data-act="cat" data-v="${c}">${c}</button>`).join('')}</div>
    <input id="eNote" enterkeyhint="done" maxlength="80" placeholder="Note (optional): e.g. lunch, jeep fare">
    <button class="btn-acc btn-block">Add expense</button>
  </form>
  ${cats.length ? `<div class="card"><h3>Where it went</h3>${cats.map(([c, v]) => `<div style="margin-top:10px"><div class="row between small"><span>${esc(c)}</span><span class="num">${m(v)}</span></div><div class="bar" style="height:8px;margin-top:4px"><i style="width:${(v / maxCat) * 100}%"></i></div></div>`).join('')}</div>` : ''}
  <div class="card"><h3>Expenses (${list.length})</h3>
    ${list.length ? `<ul class="list">${list.map((e) => `<li class="item"><div class="grow"><div>${esc(e.category)}${e.note ? ` · <span class="mute">${esc(e.note)}</span>` : ''}</div><div class="mute small">${dayLabel(e.date)}</div></div><b class="num">${m(e.amount)}</b><button class="icon-btn" data-act="del" data-id="${e.id}" aria-label="Delete">✕</button></li>`).join('')}</ul>` : `<p class="empty">No expenses yet. Log every peso, even small ones.</p>`}
  </div>
  <div class="row" style="margin-top:12px"><button class="grow" data-act="new-period">New allowance period</button><button data-act="edit-period" data-id="${p.id}">Edit</button></div>`;
}

// ---------- MODALS ----------
function vModal() {
  const md = ui.modal;
  let body = '';
  if (md.kind === 'settings') body = vSettings();
  if (md.kind === 'wo-edit') {
    const w = store.get(md.id);
    if (!w) { ui.modal = null; return ''; }
    const T = L.WORKOUT_TYPES[w.type];
    body = `<h2>${T.icon} ${T.label} · ${dayLabel(w.date)}</h2>
      <form data-form="wo-edit" data-id="${w.id}" style="margin-top:16px">
        <div class="field"><label for="mMin">Minutes</label><input id="mMin" type="number" inputmode="numeric" min="1" max="600" value="${esc(w.actualMin || w.plannedMin || '')}"></div>
        ${w.type === 'run' ? `<div class="field"><label for="mKm">Distance (km)</label><input id="mKm" type="number" inputmode="decimal" step="0.1" min="0" value="${esc(w.distanceKm || '')}"></div>` : ''}
        <div class="field"><label for="mNote">Note</label><input id="mNote" maxlength="120" value="${esc(w.note || '')}"></div>
        <div class="field"><label for="mDate">Date</label><input id="mDate" type="date" value="${w.date}"></div>
        <label class="row" style="margin-top:14px;color:var(--tx);font-size:16px"><input id="mDone" type="checkbox" style="width:22px;min-height:22px" ${w.done ? 'checked' : ''}> Done</label>
        <div class="row" style="margin-top:16px"><button type="button" class="grow" data-act="close">Cancel</button><button class="btn-acc grow">Save</button></div>
      </form>`;
  }
  if (md.kind === 'guard-missing') {
    body = `<h2>🔒 Install Lock In Guard</h2>
      <p class="mute" style="margin:10px 0 16px">Phones don't let a website stop you from leaving. Guard can: it pins your screen, blocks TikTok, Facebook, Instagram and YouTube, and buzzes until you come back. One-time install, about 5 minutes.</p>
      <a class="btn btn-acc btn-block" style="display:block;text-align:center;text-decoration:none;line-height:22px" href="guard/" target="_blank" rel="noopener">Get Lock In Guard</a>
      <p class="mute small" style="margin:10px 0 0">After installing: open Guard, tap its 3 steps, then tap 🔒 Lock In here again.</p>
      <button class="btn-ghost btn-block" style="margin-top:12px" data-act="focus-start" data-n="${md.n}" data-web="1">Start without blocking</button>`;
  }
  if (md.kind === 'period') {
    const p = md.id ? store.get(md.id) : null;
    body = `<h2>${p ? 'Edit allowance period' : 'New allowance period'}</h2>
      <form data-form="period" data-prefix="mp" data-id="${p ? p.id : ''}" style="margin-top:16px">${periodForm('mp')}
        <div class="row" style="margin-top:16px"><button type="button" class="grow" data-act="close">Cancel</button><button class="btn-acc grow">Save</button></div>
        ${p ? `<button type="button" class="btn-ghost btn-danger btn-block" style="margin-top:8px" data-act="del-period" data-id="${p.id}">Delete this period and its expenses</button>` : ''}
      </form>`;
  }
  return `<div class="modal-bg" data-act="close-bg"><div class="modal" role="dialog" aria-modal="true">${body}</div></div>`;
}

function vSettings() {
  const s = S();
  const st = store.state;
  const installed = !!window.LockInApp || matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const swReady = !!navigator.serviceWorker?.controller;
  let account;
  if (st.mode === 'cloud') {
    account = `<p>Signed in as <b>${esc(st.user.email)}</b></p>
      <p class="mute small" style="margin:4px 0 12px">Your data syncs between your phone and PC. It works offline and syncs when you’re back online.</p>
      <button class="btn-block" data-act="signout">Sign out</button>`;
  } else if (st.cloudAvailable) {
    account = `<p class="mute small" style="margin-bottom:12px">Sign in to sync between your phone and PC. Use the same email and password on both. Anything already saved on this device will be uploaded.</p>
      <form data-form="auth">
        <div class="field"><input id="aEmail" type="email" autocomplete="email" placeholder="Email" required></div>
        <div class="field"><input id="aPw" type="password" autocomplete="current-password" placeholder="Password (min 6 characters)" minlength="6" required></div>
        <div class="row" style="margin-top:12px"><button class="btn-acc grow" data-mode="in">Sign in</button><button class="grow" data-mode="up">Create account</button></div>
        <button type="button" class="btn-ghost btn-block small" style="margin-top:6px" data-act="reset-pw">Forgot password?</button>
        <p id="authMsg" class="small red" style="margin-top:6px"></p>
      </form>`;
  } else {
    account = `<p class="mute small">${st.cloudError ? esc(st.cloudError) : 'Sync isn’t set up yet, so data stays on this device. To sync your phone and PC, follow step 1 in README.md (Firebase setup, about 10 minutes).'}</p>`;
  }
  return `<div class="row between"><h2>Settings</h2><button class="icon-btn" data-act="close" aria-label="Close">✕</button></div>
  <div class="card" style="margin-top:14px"><h3 style="margin-bottom:10px">Sync account</h3>${account}</div>
  ${window.LockInApp ? '' : `<div class="card"><h3 style="margin-bottom:10px">Lock In for Android</h3>
    <p class="mute small">The Android app blocks TikTok, Facebook, Instagram, YouTube and every other app during Lock In: your screen is pinned and the phone buzzes you back.
      <a href="guard/" target="_blank" rel="noopener" style="color:var(--acc)">Get the app</a></p>
  </div>`}
  <form class="card" data-form="settings">
    <h3 style="margin-bottom:10px">You & your 2027 goals</h3>
    <div class="field"><label for="sName">Your name</label><input id="sName" maxlength="30" value="${esc(s.name)}"></div>
    <div class="field"><label for="sWhy">Your “why” (shown on Today and during focus)</label><input id="sWhy" maxlength="120" value="${esc(s.why)}"></div>
    <div class="grid2" style="margin-top:12px">
      <div><label for="sStart">Starting weight (kg)</label><input id="sStart" type="number" inputmode="decimal" step="0.1" value="${esc(s.startKg)}" placeholder="first weigh-in"></div>
      <div><label for="sGoal">Goal weight (kg)</label><input id="sGoal" type="number" inputmode="decimal" step="0.1" value="${esc(s.goalKg)}"></div>
      <div><label for="sTarget">Reach goal by</label><input id="sTarget" type="date" value="${esc(s.targetDate)}"></div>
      <div><label for="sWeekly">Workouts per week</label><input id="sWeekly" type="number" inputmode="numeric" min="1" max="14" value="${esc(s.weeklyTarget)}"></div>
      <div><label for="sCur">Currency symbol</label><input id="sCur" maxlength="4" value="${esc(s.currency)}"></div>
    </div>
    <button class="btn-acc btn-block" style="margin-top:14px">Save</button>
  </form>
  ${st.mode === 'cloud' ? `<div class="card"><h3 style="margin-bottom:10px">Cloud backups</h3>
    <p class="mute small" style="margin-bottom:10px">Every backup holds <b style="color:var(--tx)">all your data since day 1</b> (${store.all().length} entries now). A fresh copy is saved to your account every week; the newest 5 are kept.
      ${s.lastCloudBackup ? `Last: <b style="color:var(--tx)">${new Date(s.lastCloudBackup).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</b>.` : 'None yet.'}</p>
    <div class="row"><button class="grow" data-act="cloud-backup">☁️ Back up now</button><button class="grow" data-act="cloud-list">Show backups</button></div>
    ${ui.cloudList ? (ui.cloudList.length ? `<ul class="list" style="margin-top:8px">${ui.cloudList.map((b) => `<li class="item"><div class="grow"><div>${new Date(b.createdAt).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</div><div class="mute small">${b.count} entries</div></div><button class="small" style="min-height:38px;padding:6px 12px" data-act="cloud-restore" data-id="${b.id}">Restore</button></li>`).join('')}</ul>` : '<p class="empty">No cloud backups yet.</p>') : ''}
  </div>` : ''}
  <div class="card"><h3 style="margin-bottom:10px">Backup file</h3>
    <p class="mute small" style="margin-bottom:10px">Download all your data since day 1 as one file to keep outside the app (do this monthly). Restoring merges the backup into your current data.${s.lastBackup ? ` Last backup: ${new Date(s.lastBackup).toLocaleDateString()}.` : ''}</p>
    <div class="row"><button class="grow" data-act="backup">⬇ Download backup</button><label class="btn grow" style="text-align:center;margin:0;color:var(--tx);font-size:16px;display:flex;align-items:center;justify-content:center">⬆ Restore<input id="restoreFile" type="file" accept=".json,application/json" hidden></label></div>
  </div>
  <div class="card small"><h3 style="margin-bottom:10px">Status</h3>
    ${store.storageWorks() ? '' : '<p>❌ This browser blocks saving (private mode?). Data will be lost.</p>'}
    <p>${installed ? '✅ Installed as an app' : '➖ Not installed: browser menu → “Add to home screen”'}</p>
    <p>${swReady ? '✅ Works offline' : '➖ Offline mode starts after the next open'}</p>
  </div>`;
}

// ---------- FOCUS (Lock In) ----------
const FKEY = 'lockin.focus';
function getFocus() {
  try { return JSON.parse(localStorage.getItem(FKEY) || 'null'); } catch { return null; }
}
let focusTimer = null;
function vFocus(f) {
  const s = S();
  if (!f) {
    const top = L.sortTasks(store.all('task').filter((t) => t.date === today() && !t.done))[0];
    return `<div class="focus">
      <h1>🔒 Lock In</h1>
      <p class="why">Phone down. One thing. ${top ? `Your top task: <b style="color:var(--tx)">${esc(top.title)}</b>` : ''}</p>
      <div class="row" style="width:100%;max-width:360px">${[15, 25, 50].map((n) => `<button class="grow ${n === 25 ? 'btn-acc' : ''}" data-act="focus-start" data-n="${n}">${n} min</button>`).join('')}</div>
      <form class="row" data-form="focus-custom" style="width:100%;max-width:360px">
        <input id="fMin" type="number" inputmode="numeric" enterkeyhint="go" min="5" max="180" step="1" placeholder="Your own: 5–180 min" aria-label="Minutes" required>
        <button class="btn-acc" style="flex:none">Start</button>
      </form>
      <button class="btn-ghost" data-act="focus-cancel">Not now</button></div>`;
  }
  const leaves = f.leaves || 0;
  return `<div class="focus">
    <p class="mute">Locked in${f.task ? ` on <b style="color:var(--tx)">${esc(f.task)}</b>` : ''}</p>
    <div class="clock" id="clock">--:--</div>
    <p class="why">“${esc(s.why)}”</p>
    <p class="small ${leaves ? 'amber' : 'mute'}">${leaves ? `You left the app ${leaves} time${leaves > 1 ? 's' : ''}. Stay with it.` : 'The screen stays on. Switching apps or turning the screen off counts as leaving.'}</p>
    <button class="btn-ghost" data-act="focus-stop">End session</button></div>`;
}

// A web app can't block other apps; it can stay full-screen, keep the screen on, and count every exit.
let wakeLock = null;
async function lockScreenOn() {
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* not supported or denied */ }
}
function releaseFocusMode() {
  wakeLock?.release?.().catch(() => {});
  wakeLock = null;
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
}
document.addEventListener('visibilitychange', () => {
  const f = getFocus();
  if (!f || Date.now() >= f.end) return;
  if (document.visibilityState === 'hidden') {
    f.leaves = (f.leaves || 0) + 1;
    localStorage.setItem(FKEY, JSON.stringify(f));
  } else {
    lockScreenOn(); // the browser drops the wake lock when the app is hidden
    renderLayer();
    navigator.vibrate?.(200);
    toast(`👀 Left ${f.leaves} time${f.leaves > 1 ? 's' : ''}. Back to it!`);
  }
});
function tickFocus() {
  clearInterval(focusTimer);
  const step = () => {
    const f = getFocus();
    if (!f) return clearInterval(focusTimer);
    const left = Math.max(0, Math.round((f.end - Date.now()) / 1000));
    const el = document.getElementById('clock');
    if (el) el.textContent = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
    if (left <= 0) finishFocus(f.minutes);
  };
  step();
  focusTimer = setInterval(step, 1000);
}
function finishFocus(minutes) {
  clearInterval(focusTimer);
  const leaves = getFocus()?.leaves || 0;
  localStorage.removeItem(FKEY);
  releaseFocusMode();
  if (minutes >= 5) store.put({ id: L.uid(), kind: 'focus', date: today(), minutes, leaves, createdAt: Date.now() });
  navigator.vibrate?.([200, 100, 200]);
  render();
  toast(minutes >= 5 ? `🔥 ${minutes} min locked in${leaves ? ` · left ${leaves}×` : ' · no exits!'}` : 'Session ended');
}

// ---------- actions ----------
const go = (tab) => { location.hash = tab; };

function toggleTask(id) {
  const t = store.get(id);
  if (!t) return;
  const done = !t.done;
  store.put({ ...t, done, doneOn: done ? today() : null });
  buzz();
  if (done) toast('✓ Done');
}

const actions = {
  settings: () => { ui.modal = { kind: 'settings' }; ui.cloudList = null; renderLayer(); },
  close: () => { ui.modal = null; renderLayer(); },
  'close-bg': (el, e) => { if (e.target === el) actions.close(); },
  'task-toggle': (el) => toggleTask(el.dataset.id),
  'task-move': (el) => { const t = store.get(el.dataset.id); store.put({ ...t, date: today() }); },
  'move-all': () => L.overdueTasks(store.all('task'), today()).forEach((t) => store.put({ ...t, date: today() })),
  'task-pri': (el) => { const t = store.get(el.dataset.id); store.put({ ...t, priority: (t.priority % 3) + 1 }); },
  pri: (el) => { ui.taskPri = Number(el.dataset.v); render(); },
  del: (el) => {
    const it = store.get(el.dataset.id);
    if (!it) return;
    store.remove(it.id);
    toast('Deleted', 'Undo', () => store.put(it));
  },
  day: (el) => { const k = el.dataset.key; ui.day[k] = L.addDays(ui.day[k], Number(el.dataset.n)); render(); },
  'day-today': (el) => { ui.day[el.dataset.key] = today(); render(); },
  wotype: (el) => { ui.woType = el.dataset.v; render(); },
  wodone: (el) => { ui.woDone = el.dataset.v === '1'; render(); },
  'wo-toggle': (el) => {
    const w = store.get(el.dataset.id);
    if (!w) return;
    buzz();
    if (!w.done) { ui.modal = { kind: 'wo-edit', id: w.id }; store.put({ ...w, done: true }); toast('💪 Nice work'); }
    else store.put({ ...w, done: false });
  },
  'wo-edit': (el) => { ui.modal = { kind: 'wo-edit', id: el.dataset.id }; renderLayer(); },
  range: (el) => { ui.range = Number(el.dataset.v); render(); },
  'cal-day': (el) => { ui.calDay = el.dataset.d; render(); },
  'cal-month': (el) => setCalMonth(L.addMonths(ui.calMonth, Number(el.dataset.n))),
  'cal-today': () => { ui.calMonth = today().slice(0, 7); ui.calDay = today(); render(); },
  'cal-plan': () => { ui.day.tasks = ui.calDay; go('tasks'); },
  cat: (el) => { ui.expCat = el.dataset.v; render(); },
  pfill: (el) => {
    const p = el.dataset.p;
    document.getElementById(p + 'Start').value = el.dataset.s;
    document.getElementById(p + 'End').value = el.dataset.e;
  },
  'new-period': () => { ui.modal = { kind: 'period' }; renderLayer(); },
  'edit-period': (el) => {
    ui.modal = { kind: 'period', id: el.dataset.id };
    renderLayer();
    const p = store.get(el.dataset.id);
    document.getElementById('mpAmt').value = p.amount;
    document.getElementById('mpStart').value = p.start;
    document.getElementById('mpEnd').value = p.end;
  },
  'del-period': (el) => {
    if (!confirm('Delete this period and all its expenses? This cannot be undone.')) return;
    store.all('expense').filter((e) => e.periodId === el.dataset.id).forEach((e) => store.remove(e.id));
    store.remove(el.dataset.id);
    ui.modal = null;
    render();
  },
  backup: () => {
    const data = store.exportBackup();
    const name = `lockin-backup-${today()}.json`;
    if (window.LockInApp) {
      // the Android app saves straight into the phone's Download folder
      const where = window.LockInApp.saveFile(name, JSON.stringify(data, null, 1));
      if (!where) return toast('Could not save the backup');
      store.saveSettings({ lastBackup: Date.now() });
      return toast('Saved to ' + where);
    }
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    store.saveSettings({ lastBackup: Date.now() });
    toast('Backup downloaded');
  },
  signout: async () => { if (confirm('Sign out? Your data stays safe in your account.')) { await store.signOut(); ui.modal = null; render(); } },
  'reset-pw': async () => {
    const email = document.getElementById('aEmail').value.trim();
    const msg = document.getElementById('authMsg');
    if (!email) { msg.textContent = 'Type your email first.'; return; }
    try { await store.resetPassword(email); msg.textContent = 'Reset email sent. Check your inbox.'; } catch (e) { msg.textContent = authError(e); }
  },
  'cloud-backup': async (el) => {
    el.disabled = true; el.textContent = 'Backing up…';
    try { await store.backupToCloud(); ui.cloudList = null; toast('☁️ Backup saved'); }
    catch (e) { toast('Backup failed: ' + (navigator.onLine ? e.message : 'you are offline')); }
    renderLayer();
  },
  'cloud-list': async (el) => {
    el.disabled = true; el.textContent = 'Loading…';
    try { ui.cloudList = await store.cloudBackups(); }
    catch (e) { toast(navigator.onLine ? 'Could not load backups' : 'Go online to see cloud backups'); }
    renderLayer();
  },
  'cloud-restore': async (el) => {
    const b = ui.cloudList?.find((x) => x.id === el.dataset.id);
    if (!b || !confirm(`Restore the backup from ${new Date(b.createdAt).toLocaleString()} (${b.count} entries)? It's merged into your current data; nothing newer is removed.`)) return;
    el.disabled = true; el.textContent = 'Restoring…';
    try {
      const obj = await store.readCloudBackup(b.id);
      const v = L.validateBackup(obj);
      if (!v.ok) throw new Error(v.error);
      store.importBackup(obj);
      toast('Backup restored');
    } catch (e) { toast('Restore failed: ' + e.message); }
    renderLayer();
  },
  'focus-pick': () => { ui.focusPick = true; renderLayer(); },
  'focus-cancel': () => { ui.focusPick = false; renderLayer(); },
  'focus-start': (el) => {
    const n = Number(el.dataset.n);
    if (window.LockInApp) {
      // inside the Lock In Android app: the focus lock runs natively, no browser involved
      ui.focusPick = false;
      ui.modal = null;
      renderLayer();
      window.LockInApp.focus(n);
      return;
    }
    if (ON_ANDROID && !el.dataset.web) {
      // Phone: Guard runs the session (pins the screen, blocks apps, buzzes) and sends the result back.
      ui.focusPick = false;
      ui.modal = null;
      renderLayer();
      openGuard(n);
      return;
    }
    ui.modal = null;
    const top = L.sortTasks(store.all('task').filter((t) => t.date === today() && !t.done))[0];
    localStorage.setItem(FKEY, JSON.stringify({ end: Date.now() + n * 60000, minutes: n, start: Date.now(), task: top?.title || '', leaves: 0 }));
    ui.focusPick = false;
    renderLayer();
    document.documentElement.requestFullscreen?.().catch(() => {});
    lockScreenOn();
  },
  'focus-stop': () => {
    const f = getFocus();
    if (!f) return;
    const done = Math.floor((Date.now() - f.start) / 60000);
    if (!confirm(done >= 5 ? `End now? ${done} min will still count.` : 'End now? Sessions under 5 min don’t count.')) return;
    finishFocus(done);
  },
};

function authError(e) {
  const c = e?.code || '';
  if (c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found')) return 'Wrong email or password.';
  if (c.includes('email-already-in-use')) return 'That email already has an account. Tap Sign in.';
  if (c.includes('weak-password')) return 'Password must be at least 6 characters.';
  if (c.includes('invalid-email')) return 'That email doesn’t look right.';
  if (c.includes('network')) return 'No internet. You need to be online to sign in the first time.';
  if (c.includes('operation-not-allowed')) return 'Email/password sign-in is not enabled in Firebase (README step 1.4).';
  return e?.message || 'Something went wrong.';
}

const val = (id) => document.getElementById(id)?.value.trim() ?? '';
const clear = (...ids) => ids.forEach((id) => { const el = document.getElementById(id); if (el) el.value = ''; });
const forms = {
  'focus-custom': () => {
    const n = Math.round(Number(val('fMin')));
    if (!(n >= 5 && n <= 180)) return toast('Pick 5 to 180 minutes');
    clear('fMin');
    actions['focus-start']({ dataset: { n: String(n) } });
  },
  task: () => {
    const title = val('taskTitle');
    if (!title) return;
    store.put({ id: L.uid(), kind: 'task', title, priority: ui.taskPri, date: ui.day.tasks, done: false, createdAt: Date.now() });
    document.getElementById('taskTitle').value = '';
    render();
    document.getElementById('taskTitle')?.focus();
  },
  workout: () => {
    const min = Number(val('woMin')) || null;
    const w = { id: L.uid(), kind: 'workout', type: ui.woType, date: ui.day.workouts, plannedMin: min, done: ui.woDone, createdAt: Date.now() };
    if (ui.woDone) w.actualMin = min;
    if (ui.woType === 'run') w.distanceKm = Number(val('woKm')) || null;
    else w.note = val('woNote');
    clear('woMin', 'woKm', 'woNote');
    store.put(w);
    toast(ui.woDone ? '💪 Logged' : 'Planned');
    ui.woDone = false;
    render();
  },
  'wo-edit': (f) => {
    const w = store.get(f.dataset.id);
    const min = Number(val('mMin')) || null;
    store.put({ ...w, actualMin: min, plannedMin: w.plannedMin || min, distanceKm: w.type === 'run' ? Number(val('mKm')) || null : w.distanceKm, note: val('mNote'), date: val('mDate') || w.date, done: document.getElementById('mDone').checked });
    ui.modal = null;
    render();
  },
  weight: () => saveWeight(val('wDate') || today(), val('wKg')),
  'quick-weight': () => saveWeight(today(), val('qWeight')),
  expense: () => addExpense(val('eAmt'), ui.expCat, val('eNote'), val('eDate') || today()),
  'quick-expense': () => { ui.expCat = val('qCat'); addExpense(val('qExpense'), ui.expCat, '', today()); },
  period: (f) => {
    const p = f.dataset.prefix;
    const amount = Number(val(p + 'Amt'));
    const start = val(p + 'Start');
    const end = val(p + 'End');
    if (!(amount > 0)) return toast('Enter an amount');
    if (!start || !end || end < start) return toast('“Until” must be after “From”');
    const id = f.dataset.id || L.uid();
    const old = store.get(id) || {};
    store.put({ ...old, id, kind: 'period', amount, start, end, createdAt: old.createdAt || Date.now() });
    ui.modal = null;
    render();
    toast('Allowance saved');
  },
  settings: () => {
    store.saveSettings({
      name: val('sName'), why: val('sWhy') || 'Lock in. Become the 2027 version of me.', startKg: val('sStart'), goalKg: val('sGoal'),
      targetDate: val('sTarget'), weeklyTarget: Math.max(1, Number(val('sWeekly')) || 4), currency: val('sCur') || '₱',
    });
    toast('Saved');
  },
  auth: async (f, e) => {
    const mode = e.submitter?.dataset.mode || 'in';
    const msg = document.getElementById('authMsg');
    msg.textContent = mode === 'up' ? 'Creating account…' : 'Signing in…';
    try {
      if (mode === 'up') await store.signUp(val('aEmail'), document.getElementById('aPw').value);
      else await store.signIn(val('aEmail'), document.getElementById('aPw').value);
      ui.modal = null;
      render();
      toast('☁️ Signed in, syncing');
    } catch (err) { msg.textContent = authError(err); }
  },
};

function saveWeight(date, kgStr) {
  const kg = Math.round(Number(kgStr) * 10) / 10;
  if (!(kg >= 20 && kg <= 400)) return toast('Enter a weight between 20 and 400 kg');
  clear('wKg', 'qWeight');
  document.activeElement?.blur();
  store.put({ id: 'w-' + date, kind: 'weight', date, kg, createdAt: Date.now() });
  render();
  toast(`⚖️ ${kg} kg saved`);
}

function addExpense(amtStr, category, note, date) {
  const amount = Math.round(Number(amtStr) * 100) / 100;
  if (!(amount > 0)) return toast('Enter an amount');
  const p = L.activePeriod(store.all('period'), date);
  if (!p) return toast('Set your allowance first');
  clear('eAmt', 'eNote', 'qExpense');
  document.activeElement?.blur();
  store.put({ id: L.uid(), kind: 'expense', periodId: p.id, amount, category, note, date, createdAt: Date.now() });
  render();
  toast(`${m(amount)} added`);
}

document.addEventListener('click', (e) => {
  const goEl = e.target.closest('[data-go]');
  if (goEl) return go(goEl.dataset.go);
  const el = e.target.closest('[data-act]');
  if (el && actions[el.dataset.act]) actions[el.dataset.act](el, e);
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest('[data-form]');
  if (!f) return;
  e.preventDefault();
  forms[f.dataset.form]?.(f, e);
});
// switching month keeps the selected day if it's in that month, else picks today or the 1st
function setCalMonth(ym) {
  if (!/^\d{4}-\d{2}$/.test(ym)) return;
  ui.calMonth = ym;
  if (!ui.calDay.startsWith(ym)) ui.calDay = today().startsWith(ym) ? today() : ym + '-01';
  render();
}
document.addEventListener('change', (e) => {
  if ('calPick' in e.target.dataset) { e.target.blur(); setCalMonth(e.target.value); }
});
document.addEventListener('change', async (e) => {
  if (e.target.id !== 'restoreFile') return;
  const file = e.target.files[0];
  if (!file) return;
  try {
    const obj = JSON.parse(await file.text());
    const v = L.validateBackup(obj);
    if (!v.ok) return alert(v.error);
    if (!confirm(`Restore ${obj.items.length} entries from ${obj.exportedAt?.slice(0, 10) || 'backup'}? They’ll be merged into your current data.`)) return;
    store.importBackup(obj);
    toast('Backup restored');
  } catch {
    alert('Could not read that file. Pick a Lock In backup (.json).');
  } finally {
    e.target.value = '';
  }
});

// ---------- routing & boot ----------
// On a phone, Lock In always goes through the Guard app: a website can't stop you from leaving, Guard can.
const ON_ANDROID = /Android/i.test(navigator.userAgent);
function openGuard(n) {
  const base = location.origin + location.pathname;
  // intent:// opens Guard; if it isn't installed the browser goes to the fallback (the install screen)
  location.href = `intent://focus?m=${n}&ret=${encodeURIComponent(base)}#Intent;scheme=lockinguard;package=app.lockin.guard;` +
    `S.browser_fallback_url=${encodeURIComponent(base + '#guard-missing?m=' + n)};end`;
  // browsers without intent:// support: if we're still on screen 3 s later, Guard didn't open
  let left = false;
  const away = () => { left = true; };
  document.addEventListener('visibilitychange', away, { once: true });
  setTimeout(() => {
    document.removeEventListener('visibilitychange', away);
    if (!left && document.visibilityState === 'visible' && !ui.modal) { ui.modal = { kind: 'guard-missing', n }; renderLayer(); }
  }, 3000);
}

// Result sent back by Guard: #guard-done?s=<start ms>&m=<minutes>&a=<escape attempts>
function saveGuardResult(query) {
  const p = new URLSearchParams(query);
  const s = Number(p.get('s')), m = Number(p.get('m')), a = Number(p.get('a'));
  if (!(s > 1e12 && s <= Date.now() && m >= 0 && m <= 180 && a >= 0 && a < 10000)) return;
  const id = 'g-' + s; // same session twice → saved once
  if (m >= 5 && !store.get(id)) store.put({ id, kind: 'focus', date: L.todayStr(new Date(s)), minutes: Math.floor(m), leaves: Math.floor(a), createdAt: s });
  toast(m >= 5 ? `🔥 ${Math.floor(m)} min locked in${a ? ` · ${a} escape attempts` : ' · no escapes!'}` : 'Session ended');
}

function route() {
  if (location.hash.startsWith('#guard-done?')) {
    const q = location.hash.slice('#guard-done?'.length);
    history.replaceState(null, '', location.pathname + '#today');
    pendingGuardResult = q;
    setTimeout(flushGuard, 0); // app already open and signed in
  }
  let missing = null;
  if (location.hash.startsWith('#guard-missing')) {
    missing = Number(new URLSearchParams(location.hash.split('?')[1]).get('m')) || 25;
    history.replaceState(null, '', location.pathname + '#today');
  }
  const h = location.hash.slice(1);
  ui.tab = TABS.includes(h) ? h : 'today';
  ui.modal = missing ? { kind: 'guard-missing', n: missing } : null;
  ui.focusPick = false;
  layerPushed = false; // a tab change replaces any open sheet
  render();
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
window.addEventListener('online', () => scheduleRender());
window.addEventListener('offline', () => scheduleRender());
// New day at 12:00 AM: move every "today" view forward and redraw (streak, date, countdown, lists).
let lastDay = today();
function checkNewDay() {
  const t = today();
  if (t === lastDay) return;
  for (const k of ['tasks', 'workouts']) if (ui.day[k] === lastDay) ui.day[k] = t;
  if (ui.calDay === lastDay) { ui.calDay = t; ui.calMonth = t.slice(0, 7); }
  lastDay = t;
  scheduleRender();
}
(function atMidnight() {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
  setTimeout(() => { checkNewDay(); atMidnight(); }, next - now);
})();
setInterval(checkNewDay, 30000); // backup: timers pause while the phone sleeps
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkNewDay(); });
window.addEventListener('focus', checkNewDay);
window.addEventListener('pageshow', checkNewDay);

route();
window.LockInApp?.ready?.(); // Android app: Today is drawn, the splash can fade out
store.init();
navigator.storage?.persist?.(); // ask the browser not to auto-clear our data when space is low

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').then((reg) => {
    // an installed app can stay open for days: look for updates whenever it comes back to the front
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch((e) => console.warn('SW', e));
  // sw.js sends 'updated' only when it replaced an older version: switch to it now, not on the next open
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data !== 'updated') return;
    const busy = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '') || ui.modal;
    if (busy) toast('✨ App updated', 'Refresh', () => location.reload());
    else location.reload();
  });
}
