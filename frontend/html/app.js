/* CP400V Final Project - prototype frontend.
 *
 * Plain ES modules-free JavaScript, no framework and no build step, so the
 * container is a static Nginx image and the strict CSP needs no exceptions.
 * All API calls go to the same origin; Nginx proxies /api to the backend tier.
 */
'use strict';

const API = '/api';

// The token is held in memory only. It is deliberately NOT written to
// localStorage or sessionStorage: anything stored there is readable by any
// script that manages to run on the page, so a successful XSS would steal a
// long-lived session. A reload therefore requires signing in again, which is
// the trade-off we accept in the prototype. The cloud design uses an
// HttpOnly, Secure, SameSite cookie instead - see the security analysis.
let state = { token: null, user: null };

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
    throw new Error('Too many requests - the rate limit is in effect. Wait a moment.');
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

/* -------------------------------------------------------------- auth ---- */

$('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const btn = $('login-btn');
  const err = $('login-error');
  err.hidden = true;
  btn.disabled = true;
  btn.textContent = 'Signing in...';

  try {
    const { data } = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        identifier: $('identifier').value.trim(),
        password: $('password').value,
      }),
    });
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
    btn.textContent = 'Sign in';
  }
});

$('logout').addEventListener('click', signOut);

function signOut() {
  state = { token: null, user: null };
  $('app-view').hidden = true;
  $('session').hidden = true;
  $('login-view').hidden = false;
  $('identifier').focus();
}

function showApp() {
  $('login-view').hidden = true;
  $('app-view').hidden = false;
  $('session').hidden = false;
  $('who').textContent = `${state.user.fullName} (${state.user.studentNumber}) · ${state.user.role}`;
  $('advisor-card').hidden = state.user.role !== 'advisor';
}

/* ---------------------------------------------------------- schedule ---- */

async function loadSchedule() {
  const host = $('schedule');
  try {
    const { data } = await api('/enrollments/me');
    const active = data.enrollments.filter((e) => e.status === 'enrolled');

    const credits = active.reduce((sum, e) => sum + Number(e.credits), 0);
    $('credit-total').textContent = `${credits.toFixed(2)} credits`;

    if (!active.length) {
      host.innerHTML = '<p class="empty">No active enrollments. Add a course from the catalogue.</p>';
      return;
    }
    host.innerHTML = active.map((e) => `
      <div class="item">
        <div>
          <div class="code">${esc(e.code)} <span class="muted">${esc(e.term)}</span></div>
          <div class="title">${esc(e.title)}</div>
          <div class="meta">${esc(e.schedule)} &middot; ${esc(e.instructor)}</div>
        </div>
        <button class="ghost small" data-drop="${esc(e.code)}" type="button">Drop</button>
      </div>`).join('');
  } catch (e) {
    host.innerHTML = `<p class="error">${esc(e.message)}</p>`;
  }
}

/* --------------------------------------------------------- catalogue ---- */

async function loadCatalogue(searchTerm = '') {
  const host = $('catalogue');
  host.innerHTML = '<p class="empty">Loading...</p>';
  try {
    const qs = searchTerm ? `?q=${encodeURIComponent(searchTerm)}` : '';
    const { data, res } = await api(`/courses${qs}`);

    // The X-Cache header is set by the backend so a cache hit is visible in
    // the UI. Useful for the demonstration video.
    const cache = res.headers.get('X-Cache') || '—';
    const badge = $('cache-state');
    badge.textContent = `cache: ${cache.toLowerCase()}`;
    badge.className = `pill ${cache === 'HIT' ? 'ok' : ''}`;

    if (!data.courses.length) {
      host.innerHTML = '<p class="empty">No courses matched that search.</p>';
      return;
    }
    host.innerHTML = data.courses.map((c) => {
      const seats = Number(c.seats_available);
      const cls = seats <= 0 ? 'bad' : seats <= 5 ? 'warn' : 'ok';
      const label = seats <= 0 ? 'full' : `${seats} seat${seats === 1 ? '' : 's'}`;
      return `
      <div class="item">
        <div>
          <div class="code">${esc(c.code)} <span class="pill ${cls}">${label}</span></div>
          <div class="title">${esc(c.title)}</div>
          <div class="meta">${esc(c.schedule)} &middot; ${esc(c.instructor)} &middot; ${esc(c.credits)} cr</div>
        </div>
        <button class="small" data-enroll="${esc(c.code)}" type="button"
                ${seats <= 0 ? 'disabled' : ''}>Enroll</button>
      </div>`;
    }).join('');
  } catch (e) {
    host.innerHTML = `<p class="error">${esc(e.message)}</p>`;
  }
}

$('search-form').addEventListener('submit', (event) => {
  event.preventDefault();
  loadCatalogue($('search').value.trim());
});

/* Event delegation, so buttons rendered later still work. */
document.addEventListener('click', async (event) => {
  const enroll = event.target.closest('[data-enroll]');
  const drop = event.target.closest('[data-drop]');
  if (!enroll && !drop) return;

  const button = enroll || drop;
  const code = button.dataset.enroll || button.dataset.drop;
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
            <td>${esc(r.status)}</td>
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
  host.innerHTML = '<p class="empty">Probing...</p>';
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
