// Pure functions: no DOM, no storage. Dates are local "YYYY-MM-DD" strings.

const pad = (n) => String(n).padStart(2, '0');

export function todayStr(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(s, n) {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return todayStr(d);
}

export function daysBetween(a, b) {
  // whole days from a to b (b - a); DST-safe via rounding
  return Math.round((parseDate(b) - parseDate(a)) / 86400000);
}

export function weekStart(s) {
  const day = parseDate(s).getDay(); // 0 Sun .. 6 Sat
  return addDays(s, day === 0 ? -6 : 1 - day); // Monday
}

export const PRIORITIES = { 1: 'Must', 2: 'Should', 3: 'Could' };

export function sortTasks(tasks) {
  return [...tasks].sort(
    (a, b) =>
      (a.done ? 1 : 0) - (b.done ? 1 : 0) ||
      (a.priority || 3) - (b.priority || 3) ||
      (a.createdAt || 0) - (b.createdAt || 0)
  );
}

// Unfinished tasks from the last 30 days; older ones stay visible in the Calendar instead of piling up.
export function overdueTasks(tasks, today, days = 30) {
  const from = addDays(today, -days);
  return sortTasks(tasks.filter((t) => !t.done && t.date < today && t.date >= from));
}

// Days where you finished at least one task or workout (or a focus session).
export function activeDays(items) {
  const set = new Set();
  for (const it of items) {
    if (it.kind === 'task' && it.done && it.doneOn) set.add(it.doneOn);
    if (it.kind === 'workout' && it.done) set.add(it.date);
    if (it.kind === 'focus') set.add(it.date);
  }
  return set;
}

// Consecutive active days ending today (or yesterday, if today isn't active yet).
export function streak(items, today) {
  const days = activeDays(items);
  let d = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (days.has(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

export const WORKOUT_TYPES = {
  run: { label: 'Running', icon: '🏃' },
  pickleball: { label: 'Pickleball', icon: '🏓' },
  gym: { label: 'Gym', icon: '🏋️' },
};

export function weekWorkoutStats(workouts, today) {
  const start = weekStart(today);
  const end = addDays(start, 6);
  const done = workouts.filter((w) => w.done && w.date >= start && w.date <= end);
  const byType = { run: 0, pickleball: 0, gym: 0 };
  let minutes = 0;
  let km = 0;
  for (const w of done) {
    byType[w.type] = (byType[w.type] || 0) + 1;
    minutes += Number(w.actualMin || w.plannedMin || 0);
    km += Number(w.distanceKm || 0);
  }
  return { start, end, count: done.length, byType, minutes, km: Math.round(km * 10) / 10 };
}

// For each weight entry (sorted by date), the average of entries in the 7 days ending that date.
export function movingAvg(weights, days = 7) {
  const sorted = [...weights].sort((a, b) => (a.date < b.date ? -1 : 1));
  return sorted.map((w) => {
    const from = addDays(w.date, -(days - 1));
    const win = sorted.filter((x) => x.date >= from && x.date <= w.date);
    const avg = win.reduce((s, x) => s + Number(x.kg), 0) / win.length;
    return { date: w.date, kg: Number(w.kg), avg: Math.round(avg * 10) / 10 };
  });
}

export function activePeriod(periods, today) {
  if (!periods.length) return null;
  const inside = periods.filter((p) => p.start <= today && today <= p.end);
  const pool = inside.length ? inside : periods;
  return [...pool].sort((a, b) => (a.start < b.start ? 1 : -1))[0];
}

export function periodSummary(period, expenses, today) {
  const mine = expenses.filter((e) => e.periodId === period.id);
  const spent = round2(mine.reduce((s, e) => s + Number(e.amount || 0), 0));
  const left = round2(Number(period.amount || 0) - spent);
  let daysLeft;
  if (today < period.start) daysLeft = daysBetween(period.start, period.end) + 1;
  else daysLeft = Math.max(0, daysBetween(today, period.end) + 1); // today counts
  // whole pesos, rounded down, so "safe" never overshoots
  const safePerDay = daysLeft > 0 && left > 0 ? Math.floor(left / daysLeft) : 0;
  const spentToday = round2(mine.filter((e) => e.date === today).reduce((s, e) => s + Number(e.amount || 0), 0));
  const byCategory = {};
  for (const e of mine) byCategory[e.category] = round2((byCategory[e.category] || 0) + Number(e.amount || 0));
  return { spent, left, daysLeft, safePerDay, spentToday, byCategory, count: mine.length };
}

export function countdown2027(today) {
  if (today < '2027-01-01') return { label: 'days until 2027', days: daysBetween(today, '2027-01-01') };
  if (today <= '2027-12-31') return { label: 'days left in 2027', days: daysBetween(today, '2027-12-31') + 1 };
  return { label: 'days since 2027 ended', days: daysBetween('2027-12-31', today) };
}

export function weightProgress(weights, settings) {
  const sorted = [...weights].sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!sorted.length) return null;
  const start = Number(settings.startKg) || Number(sorted[0].kg);
  const current = Number(sorted[sorted.length - 1].kg);
  const goal = Number(settings.goalKg) || null;
  const lost = round1(start - current);
  let pct = null;
  if (goal && start !== goal) pct = Math.max(0, Math.min(100, Math.round(((start - current) / (start - goal)) * 100)));
  const toGo = goal ? round1(current - goal) : null;
  return { start, current, goal, lost, pct, toGo, last: sorted[sorted.length - 1].date };
}

export function money(n, cur = '₱') {
  const v = Number(n) || 0;
  return (v < 0 ? '-' : '') + cur + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// Validates a backup file object. Returns { ok, error }.
export function validateBackup(obj) {
  if (!obj || typeof obj !== 'object') return { ok: false, error: 'Not a valid backup file.' };
  if (obj.app !== 'lockin-2027') return { ok: false, error: 'This file is not a Lock In 2027 backup.' };
  if (!Array.isArray(obj.items)) return { ok: false, error: 'Backup has no items list.' };
  const kinds = ['task', 'workout', 'weight', 'expense', 'period', 'focus'];
  if (obj.items.some((i) => !i || !i.id || !kinds.includes(i.kind))) return { ok: false, error: 'Backup contains broken entries.' };
  return { ok: true };
}

// ---------- calendar ----------

// Group everything by date: { 'YYYY-MM-DD': { tasks, workouts, weight, expenses, spent, focusMin } }
export function dayIndex(items) {
  const idx = {};
  const day = (d) => (idx[d] ||= { tasks: [], workouts: [], weight: null, expenses: [], spent: 0, focusMin: 0, focusLeaves: 0 });
  for (const it of items) {
    if (!it.date) continue;
    const d = day(it.date);
    if (it.kind === 'task') d.tasks.push(it);
    else if (it.kind === 'workout') d.workouts.push(it);
    else if (it.kind === 'weight') d.weight = Number(it.kg);
    else if (it.kind === 'expense') { d.expenses.push(it); d.spent = round2(d.spent + Number(it.amount || 0)); }
    else if (it.kind === 'focus') { d.focusMin += Number(it.minutes || 0); d.focusLeaves += Number(it.leaves || 0); }
  }
  return idx;
}

// Month grid starting Monday: array of 'YYYY-MM-DD' or null for leading blanks. ym = 'YYYY-MM'.
export function monthGrid(ym) {
  const [y, m] = ym.split('-').map(Number);
  const first = todayStr(new Date(y, m - 1, 1));
  const days = new Date(y, m, 0).getDate();
  const lead = (parseDate(first).getDay() + 6) % 7; // Mon=0
  const out = Array(lead).fill(null);
  for (let i = 0; i < days; i++) out.push(addDays(first, i));
  return out;
}

export function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

// Totals for one month, for reading your history later.
export function monthSummary(idx, ym) {
  let tasksDone = 0, tasksTotal = 0, workouts = 0, workoutMin = 0, spent = 0, focusMin = 0, activeDays = 0;
  const weights = [];
  for (const [d, x] of Object.entries(idx)) {
    if (!d.startsWith(ym)) continue;
    tasksTotal += x.tasks.length;
    tasksDone += x.tasks.filter((t) => t.done).length;
    const done = x.workouts.filter((w) => w.done);
    workouts += done.length;
    workoutMin += done.reduce((s, w) => s + Number(w.actualMin || w.plannedMin || 0), 0);
    spent += x.spent;
    focusMin += x.focusMin;
    if (x.weight) weights.push([d, x.weight]);
    if (x.tasks.some((t) => t.done) || done.length || x.focusMin) activeDays++;
  }
  weights.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const wStart = weights.length ? weights[0][1] : null;
  const wEnd = weights.length ? weights[weights.length - 1][1] : null;
  return {
    tasksDone, tasksTotal, workouts, workoutMin, spent: round2(spent), focusMin, activeDays,
    wStart, wEnd, wChange: weights.length > 1 ? round1(wEnd - wStart) : null,
  };
}

const round2 = (n) => Math.round(n * 100) / 100;
const round1 = (n) => Math.round(n * 10) / 10;
