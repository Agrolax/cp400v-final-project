/* CP400V Final Project - prototype frontend.
 * Session tokens remain in memory only rather than localStorage.
 */
'use strict';

const API = '/api';

let state = {
  token: null,
  user: null,
  enrollments: [],
  courses: [],
  scheduleMode: 'calendar',
  catalogueFilter: 'all',
  theme: 'light',
  portal: 'student', // login chip: student | staff
  expandedCourses: new Set(), // catalogue detail rows (multi-open)
};

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const CAL_START_HOUR = 8;
const CAL_END_HOUR = 18;
const HOUR_HEIGHT = 48; // matches .cal-hour-label height in styles.css

/* ----------------------------------------------------------- helpers ---- */

const $ = (id) => document.getElementById(id);

function toast(message, isError = false) {
  const el = $('toast');
  el.textContent = message;
  el.classList.toggle('bad', isError);
  el.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { el.hidden = true; }, 3200);
}

/** Single place where fetch, auth headers and error shapes are handled. */
async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body) headers['Content-Type'] = 'application/json';
  if (state.token) headers.Authorization = `Bearer ${state.token}`;

  const res = await fetch(`${API}${path}`, { ...options, headers });

  if (res.status === 401 && state.token) {
    signOut();
    throw new Error('Session expired, please sign in again');
  }
  if (res.status === 429) {
    throw new Error('Too many requests - rate limit active. Please wait a moment.');
  }

  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }

  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
  return { data, res };
}

/** Escape text before it reaches innerHTML. */
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * Parse strings like "Mon/Wed/Fri 10:30-11:20" or "Tue 11:30-14:20"
 * into structured weekly calendar blocks.
 */
function parseSchedule(scheduleStr) {
  const match = String(scheduleStr || '').match(/^([A-Za-z/]+)\s+(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const days = match[1].split('/').filter((d) => DAYS.includes(d));
  const startMin = Number(match[2]) * 60 + Number(match[3]);
  const endMin = Number(match[4]) * 60 + Number(match[5]);
  if (!days.length || endMin <= startMin) return null;
  return { days, startMin, endMin, timeLabel: `${match[2]}:${match[3]}-${match[4]}:${match[5]}` };
}

function hasScheduleConflict(candidateSchedule) {
  const cand = parseSchedule(candidateSchedule);
  if (!cand) return null;
  for (const en of state.enrollments) {
    if (en.status !== 'enrolled') continue;
    const active = parseSchedule(en.schedule);
    if (!active) continue;
    const sharedDay = cand.days.some((d) => active.days.includes(d));
    if (sharedDay && cand.startMin < active.endMin && active.startMin < cand.endMin) {
      return en.code;
    }
  }
  return null;
}

/* ----------------------------------------------------- theme & pw UI ---- */

$('theme-toggle').addEventListener('click', () => {
  state.theme = state.theme === 'light' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', state.theme);
});

$('pw-toggle').addEventListener('click', () => {
  const input = $('password');
  const btn = $('pw-toggle');
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  btn.classList.toggle('showing', show);
  btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
});

/* ------------------------------------------------------- portal chips --- */

function setPortal(portal) {
  state.portal = portal === 'staff' ? 'staff' : 'student';
  const isStaff = state.portal === 'staff';
  const chips = $('portal-chips');
  chips.dataset.portal = state.portal;
  $('portal-student').classList.toggle('active', !isStaff);
  $('portal-staff').classList.toggle('active', isStaff);
  $('portal-student').setAttribute('aria-selected', String(!isStaff));
  $('portal-staff').setAttribute('aria-selected', String(isStaff));
  $('id-label').textContent = isStaff ? 'Employee ID' : 'Student ID';
}

$('portal-chips').addEventListener('click', (event) => {
  const chip = event.target.closest('button[data-portal]');
  if (!chip) return;
  setPortal(chip.dataset.portal);
});

/* -------------------------------------------------------------- auth ---- */

$('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const btn = $('login-btn');
  const label = btn.querySelector('span');
  const err = $('login-error');
  err.hidden = true;
  btn.disabled = true;
  label.textContent = 'Signing in...';

  try {
    const { data } = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        identifier: $('identifier').value.trim(),
        password: $('password').value,
      }),
    });

    const isAdvisor = data.user.role === 'advisor';
    if (state.portal === 'staff' && !isAdvisor) {
      throw new Error('This account is not staff. Switch to Student, or use a staff Employee ID.');
    }
    if (state.portal === 'student' && isAdvisor) {
      throw new Error('This is a staff account. Switch to Staff to continue.');
    }

    state.token = data.token;
    state.user = data.user;
    $('password').value = '';
    showApp();
    await Promise.all([loadSchedule(), loadCatalogue()]);
  } catch (e) {
    err.textContent = e.message;
    err.hidden = false;
  } finally {
    btn.disabled = false;
    label.textContent = 'Continue';
  }
});

$('logout').addEventListener('click', signOut);

function roleLabel(role) {
  return role === 'advisor' ? 'Staff' : 'Student';
}

function signOut() {
  state.token = null;
  state.user = null;
  state.enrollments = [];
  state.courses = [];
  document.body.classList.add('is-login');
  $('topbar').hidden = true;
  $('app-view').hidden = true;
  $('session').hidden = true;
  $('advisor-bezel').hidden = true;
  $('login-view').hidden = false;
  $('identifier').focus();
}

function showApp() {
  document.body.classList.remove('is-login');
  $('login-view').hidden = true;
  $('app-view').hidden = false;
  $('topbar').hidden = false;
  $('session').hidden = false;
  $('avatar').textContent = initials(state.user.fullName);
  $('user-role').textContent = roleLabel(state.user.role);
  $('who').textContent = state.user.fullName;
  $('welcome-heading').textContent = `Welcome back, ${state.user.fullName.split(' ')[0]}`;
  $('welcome-sub').textContent = state.user.role === 'advisor'
    ? 'Review course rosters and probe the backend tier.'
    : 'Manage enrollments and browse available sections.';
  $('advisor-bezel').hidden = state.user.role !== 'advisor';
}

/* -------------------------------------------------- schedule & calendar -- */

$('view-calendar').addEventListener('click', () => setScheduleMode('calendar'));
$('view-list').addEventListener('click', () => setScheduleMode('list'));

function setScheduleMode(mode) {
  state.scheduleMode = mode;
  $('view-calendar').classList.toggle('active', mode === 'calendar');
  $('view-calendar').setAttribute('aria-selected', String(mode === 'calendar'));
  $('view-list').classList.toggle('active', mode === 'list');
  $('view-list').setAttribute('aria-selected', String(mode === 'list'));
  $('calendar-view').hidden = mode !== 'calendar';
  $('schedule').hidden = mode !== 'list';
}

function renderStats(active) {
  const credits = active.reduce((sum, e) => sum + Number(e.credits), 0);
  let totalMinutes = 0;
  for (const e of active) {
    const p = parseSchedule(e.schedule);
    if (p) totalMinutes += p.days.length * (p.endMin - p.startMin);
  }
  $('stat-courses').textContent = `${active.length} course${active.length === 1 ? '' : 's'}`;
  $('credit-total').textContent = credits.toFixed(2);
  $('stat-hours').textContent = `${(totalMinutes / 60).toFixed(1)} hrs`;
}

function renderCalendar(active) {
  const host = $('calendar-view');
  const hours = [];
  for (let h = CAL_START_HOUR; h < CAL_END_HOUR; h++) {
    const label = h === 12 ? '12 PM' : h > 12 ? `${h - 12} PM` : `${h} AM`;
    hours.push(`<div class="cal-hour-label">${label}</div>`);
  }

  const totalHeight = (CAL_END_HOUR - CAL_START_HOUR) * HOUR_HEIGHT;
  const byDay = { Mon: [], Tue: [], Wed: [], Thu: [], Fri: [] };

  active.forEach((course, idx) => {
    const parsed = parseSchedule(course.schedule);
    if (!parsed) return;
    const colorClass = `c${idx % 5}`;
    for (const day of parsed.days) {
      const top = ((parsed.startMin - CAL_START_HOUR * 60) / 60) * HOUR_HEIGHT;
      const height = Math.max(36, ((parsed.endMin - parsed.startMin) / 60) * HOUR_HEIGHT - 2);
      byDay[day].push(`
        <div class="cal-event ${colorClass}" data-top="${top}" data-height="${height}" title="${esc(course.code)}: ${esc(course.title)} (${esc(course.schedule)})">
          <div class="cal-ev-top">
            <span class="cal-ev-code">${esc(course.code)}</span>
            <button type="button" class="cal-ev-drop" data-drop="${esc(course.code)}" aria-label="Drop ${esc(course.code)}" title="Drop ${esc(course.code)}">&times;</button>
          </div>
          <div class="cal-ev-title">${esc(course.title)}</div>
          <div class="cal-ev-time">${esc(parsed.timeLabel)}</div>
        </div>`);
    }
  });

  host.innerHTML = `
    <div class="cal-grid">
      <div class="cal-header">
        <div class="cal-header-cell">Time</div>
        ${DAYS.map((d) => `<div class="cal-header-cell">${d}</div>`).join('')}
      </div>
      <div class="cal-body" id="cal-body">
        <div class="cal-times">${hours.join('')}</div>
        ${DAYS.map((d) => `<div class="cal-day-col" data-height="${totalHeight}">${byDay[d].join('')}</div>`).join('')}
      </div>
    </div>
    ${active.length ? '' : '<p class="cal-empty-banner">No active enrollments yet. Choose a course from the catalogue to populate your weekly timetable.</p>'}`;

  // Position events cleanly via JS style properties (no inline style attributes in HTML, keeping strict CSP happy).
  host.querySelectorAll('.cal-day-col').forEach((col) => {
    col.style.height = `${col.dataset.height}px`;
  });
  host.querySelectorAll('.cal-event').forEach((ev) => {
    ev.style.top = `${ev.dataset.top}px`;
    ev.style.height = `${ev.dataset.height}px`;
  });
}

function renderScheduleList(active) {
  const host = $('schedule');
  if (!active.length) {
    host.innerHTML = '<p class="empty">No active enrollments. Enroll in a course from the catalogue.</p>';
    return;
  }
  host.innerHTML = active.map((e) => `
    <div class="item">
      <div class="item-main">
        <div class="code-row">
          <span class="code">${esc(e.code)}</span>
          <span class="pill pill-blue">${esc(e.term)}</span>
        </div>
        <div class="title">${esc(e.title)}</div>
        <div class="meta">${esc(e.schedule)} &middot; ${esc(e.instructor)}</div>
      </div>
      <button class="btn-danger-ghost pill-btn btn-sm" data-drop="${esc(e.code)}" type="button">Drop</button>
    </div>`).join('');
}

async function loadSchedule() {
  const listHost = $('schedule');
  try {
    const { data } = await api('/enrollments/me');
    state.enrollments = data.enrollments;
    const active = data.enrollments.filter((e) => e.status === 'enrolled');
    renderStats(active);
    renderCalendar(active);
    renderScheduleList(active);
    if (state.courses.length) renderCatalogue();
  } catch (e) {
    listHost.innerHTML = `<p class="error">${esc(e.message)}</p>`;
    $('calendar-view').innerHTML = `<p class="error">${esc(e.message)}</p>`;
  }
}

/* --------------------------------------------------------- catalogue ---- */

$('dept-filters').addEventListener('click', (event) => {
  const btn = event.target.closest('[data-filter]');
  if (!btn) return;
  state.catalogueFilter = btn.dataset.filter;
  $('dept-filters').querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c === btn));
  renderCatalogue();
});

function renderCatalogue() {
  const host = $('catalogue');
  const enrolledCodes = new Set(
    state.enrollments.filter((e) => e.status === 'enrolled').map((e) => e.code)
  );

  let items = state.courses;
  if (state.catalogueFilter === 'available') {
    items = items.filter((c) => Number(c.seats_available) > 0 && !enrolledCodes.has(c.code));
  } else if (state.catalogueFilter === 'enrolled') {
    items = items.filter((c) => enrolledCodes.has(c.code));
  }

  if (!items.length) {
    host.innerHTML = '<p class="empty">No courses matched that filter.</p>';
    return;
  }

  host.innerHTML = items.map((c) => {
    const seats = Number(c.seats_available);
    const cap = Math.max(1, Number(c.capacity));
    const takenPct = Math.min(100, Math.round(((cap - seats) / cap) * 100));
    const isEnrolled = enrolledCodes.has(c.code);
    const conflict = isEnrolled ? null : hasScheduleConflict(c.schedule);
    const open = state.expandedCourses.has(c.code);

    const cls = seats <= 0 ? 'bad' : seats <= 5 ? 'warn' : 'ok';
    const label = seats <= 0 ? 'Full' : `${seats} seat${seats === 1 ? '' : 's'} left`;
    const barCls = seats <= 0 ? 'full' : seats <= 5 ? 'low' : '';
    const enrollDisabled = seats <= 0 || Boolean(conflict);

    const actionHtml = state.user && state.user.role === 'advisor'
      ? `<button class="btn-outline pill-btn btn-sm" data-roster="${esc(c.code)}" type="button">Students</button>`
      : isEnrolled
      ? `<button class="btn-outline pill-btn btn-sm" data-drop="${esc(c.code)}" type="button">Drop</button>`
      : `<button class="btn-primary pill-btn btn-sm" data-enroll="${esc(c.code)}" type="button" ${enrollDisabled ? 'disabled' : ''} title="${conflict ? `Conflicts with ${esc(conflict)}` : ''}">Enroll</button>`;

    return `
      <div class="item ${open ? 'is-open' : ''}" data-course="${esc(c.code)}">
        <div class="item-summary">
          <button type="button" class="item-toggle" data-toggle="${esc(c.code)}" aria-expanded="${open}" aria-label="${open ? 'Hide' : 'Show'} details for ${esc(c.code)}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polyline points="6 9 12 15 18 9"></polyline>
            </svg>
          </button>
          <div class="item-main">
            <div class="code-row">
              <span class="code">${esc(c.code)}</span>
              ${conflict ? `<span class="pill warn">Conflicts ${esc(conflict)}</span>` : ''}
              ${isEnrolled ? '<span class="pill ok">Enrolled</span>' : ''}
            </div>
            <div class="title">${esc(c.title)}</div>
            <div class="meta">${esc(c.schedule)}</div>
          </div>
          ${actionHtml}
        </div>
        <div class="item-details" ${open ? '' : 'hidden'}>
          <div class="detail-grid">
            <div><span class="detail-label">Instructor</span><span>${esc(c.instructor)}</span></div>
            <div><span class="detail-label">Credits</span><span>${esc(c.credits)}</span></div>
            <div><span class="detail-label">Department</span><span>${esc(c.department || '—')}</span></div>
            <div><span class="detail-label">Seats</span><span class="pill ${cls}">${label}</span></div>
          </div>
          <div class="seat-bar"><div class="seat-bar-fill ${barCls}" data-pct="${takenPct}"></div></div>
        </div>
      </div>`;
  }).join('');

  host.querySelectorAll('.seat-bar-fill').forEach((bar) => {
    bar.style.width = `${bar.dataset.pct}%`;
  });
}

async function loadCatalogue(searchTerm = '') {
  const host = $('catalogue');
  host.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>';
  try {
    const qs = searchTerm ? `?q=${encodeURIComponent(searchTerm)}` : '';
    const { data, res } = await api(`/courses${qs}`);

    const cache = res.headers.get('X-Cache') || '—';
    const badge = $('cache-state');
    badge.textContent = `cache: ${cache.toLowerCase()}`;
    badge.className = `pill ${cache === 'HIT' ? 'ok' : ''}`;

    state.courses = data.courses;
    renderCatalogue();
  } catch (e) {
    host.innerHTML = `<p class="error">${esc(e.message)}</p>`;
  }
}

$('search-form').addEventListener('submit', (event) => {
  event.preventDefault();
  loadCatalogue($('search').value.trim());
});

/* Event delegation for catalogue expand, Enroll, and Drop. */
document.addEventListener('click', async (event) => {
  const toggle = event.target.closest('[data-toggle]');
  if (toggle) {
    const code = toggle.dataset.toggle;
    if (state.expandedCourses.has(code)) state.expandedCourses.delete(code);
    else state.expandedCourses.add(code);
    renderCatalogue();
    return;
  }

  const rosterBtn = event.target.closest('[data-roster]');
  if (rosterBtn) {
    $('roster-code').value = rosterBtn.dataset.roster;
    $('roster-form').requestSubmit();
    $('advisor-bezel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }

  const enroll = event.target.closest('[data-enroll]');
  const drop = event.target.closest('[data-drop]');
  if (!enroll && !drop) return;

  const button = enroll || drop;
  const code = button.dataset.enroll || button.dataset.drop;

  if (enroll) {
    const course = state.courses.find((c) => c.code === code);
    const conflict = course ? hasScheduleConflict(course.schedule) : null;
    if (conflict) {
      toast(`Cannot enroll: conflicts with ${conflict}`, true);
      return;
    }
  }

  button.disabled = true;

  try {
    if (enroll) {
      const { data } = await api('/enrollments', {
        method: 'POST',
        body: JSON.stringify({ courseCode: code }),
      });
      toast(data.message);
    } else {
      const { data } = await api(`/enrollments/${encodeURIComponent(code)}`, { method: 'DELETE' });
      toast(data.message);
    }
    await Promise.all([loadSchedule(), loadCatalogue($('search').value.trim())]);
  } catch (e) {
    toast(e.message, true);
    await loadCatalogue($('search').value.trim());
  } finally {
    button.disabled = false;
  }
});

/* ----------------------------------------------------------- advisor ---- */

$('roster-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const host = $('roster');
  const code = $('roster-code').value.trim() || 'CP400V';
  try {
    const { data } = await api(`/enrollments/roster/${encodeURIComponent(code)}`);
    if (!data.roster.length) {
      host.innerHTML = '<p class="empty">No enrollments for that course.</p>';
      return;
    }
    host.innerHTML = `
      <table>
        <thead><tr><th>Student</th><th>Name</th><th>Status</th><th>Enrolled</th></tr></thead>
        <tbody>${data.roster.map((r) => `
          <tr>
            <td class="num">${esc(r.student_number)}</td>
            <td>${esc(r.full_name)}</td>
            <td><span class="pill ${r.status === 'enrolled' ? 'ok' : ''}">${esc(r.status)}</span></td>
            <td>${esc(new Date(r.enrolled_at).toLocaleDateString())}</td>
          </tr>`).join('')}
        </tbody>
      </table>`;
  } catch (e) {
    host.innerHTML = `<p class="error">${esc(e.message)}</p>`;
  }
});

/* ------------------------------------------------------- diagnostics ---- */

$('probe').addEventListener('click', async () => {
  const host = $('instances');
  const button = $('probe');
  button.disabled = true;
  host.innerHTML = '<div class="skeleton"></div>';
  try {
    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        fetch(`${API}/health/whoami`).then((r) => r.json()).catch(() => null))
    );
    const tally = {};
    for (const r of results) {
      if (r?.instance) tally[r.instance] = (tally[r.instance] ?? 0) + 1;
    }
    const names = Object.keys(tally);
    host.innerHTML = names.length
      ? `<table>
           <thead><tr><th>Backend container</th><th>Responses</th></tr></thead>
           <tbody>${names.map((n) =>
             `<tr><td><code>${esc(n)}</code></td><td class="num">${tally[n]}</td></tr>`).join('')}
           </tbody>
         </table>
         <p class="muted">${names.length} distinct instance${names.length === 1 ? '' : 's'} answered.</p>`
      : '<p class="error">No backend instance answered.</p>';
  } finally {
    button.disabled = false;
  }
});

$('identifier').focus();
