// public/js/api.js — tiny fetch wrapper + shared UI helpers

const api = {
  async get(path) {
    const res = await fetch(path, { credentials: 'same-origin' });
    return handle(res);
  },
  async post(path, body) {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(body || {}),
    });
    return handle(res);
  },
  async put(path, body) {
    const res = await fetch(path, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(body || {}),
    });
    return handle(res);
  },
  async del(path) {
    const res = await fetch(path, { method: 'DELETE', credentials: 'same-origin' });
    return handle(res);
  },
};

async function handle(res) {
  let data = null;
  try { data = await res.json(); } catch (_) { /* non-json */ }
  if (!res.ok) {
    const msg = (data && data.error) || `HTTP ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    err.payload = data;
    throw err;
  }
  return data;
}

// ---------- Toast ----------
function toast(msg, type) {
  let t = document.querySelector('.toast');
  if (!t) {
    t = document.createElement('div');
    t.className = 'toast';
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.className = 'toast' + (type === 'error' ? ' error' : '');
  // force reflow
  void t.offsetWidth;
  t.classList.add('show');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove('show'), 3000);
}

// ---------- Modal helpers ----------
function openModal(id)  { document.getElementById(id).classList.add('show'); }
function closeModal(id) { document.getElementById(id).classList.remove('show'); }

// ---------- Util ----------
function fmtDate(s) {
  if (!s) return '';
  const d = new Date(s.length <= 10 ? s + 'T00:00:00' : s);
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
}
function escapeHTML(s) {
  if (s == null) return '';
  return String(s).replace(/[&<>"']/g, c => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  })[c]);
}
function pillClass(prefix, value) {
  return prefix + (value || '').toLowerCase().replace(/\s+/g, '-');
}
function levelLabel(l) { return ({1: 'L1 Sr Manager', 2: 'L2 Deputy Manager', 3: 'L3 Asst Manager', 4: 'L4 Officer'})[l] || `L${l}`; }
function roleLabel(u) {
  if (!u) return '';
  if (u.is_admin || u.level === 1) return 'Administrator';
  return levelLabel(u.level);
}

// ---------- Auth guard / nav ----------
async function bootProtectedPage(activeKey) {
  let me;
  try { me = (await api.get('/api/auth/me')).user; }
  catch (e) { window.location.href = '/login.html'; return null; }

  const isAdmin = me.is_admin || me.level === 1;

  // Build top nav
  const nav = document.querySelector('.topnav');
  if (nav) {
    nav.innerHTML = `
      <div class="brand">
        <span class="dot"></span>
        MEL <em style="font-style: italic; font-weight: 400;">/</em> Tasks
        <small>Manager Console</small>
      </div>
      <div class="navlinks">
        <a href="/pages/dashboard.html" data-key="dashboard">Dashboard</a>
        <a href="/pages/tasks.html"     data-key="tasks">Tasks</a>
        <a href="/pages/sections.html"  data-key="sections">Sections</a>
        <a href="/pages/members.html"   data-key="members">${isAdmin ? 'Team Members' : 'My Team'}</a>
      </div>
      <div class="userbox">
        <div>
          <div class="name">${escapeHTML(me.name)}</div>
          <div class="role">${roleLabel(me)}</div>
        </div>
        <button id="btn-pwd" title="Change password">Password</button>
        <button id="btn-logout">Sign out</button>
      </div>
    `;
    nav.querySelectorAll('.navlinks a').forEach(a => {
      if (a.dataset.key === activeKey) a.classList.add('active');
    });
    document.getElementById('btn-logout').addEventListener('click', async () => {
      await api.post('/api/auth/logout');
      window.location.href = '/login.html';
    });
    document.getElementById('btn-pwd').addEventListener('click', () => openPasswordModal());
  }

  // Inject password-change modal once
  if (!document.getElementById('modal-pwd')) {
    const m = document.createElement('div');
    m.id = 'modal-pwd';
    m.className = 'modal-backdrop';
    m.innerHTML = `
      <div class="modal">
        <div class="modal-head"><h2>Change Password</h2><button class="close" onclick="closeModal('modal-pwd')">×</button></div>
        <div class="modal-body">
          <div class="form-row full"><div><label>Current password</label><input type="password" id="pwd-cur"></div></div>
          <div class="form-row full"><div><label>New password (min 8 chars)</label><input type="password" id="pwd-new"></div></div>
          <div class="form-row full"><div><label>Confirm new password</label><input type="password" id="pwd-cf"></div></div>
        </div>
        <div class="modal-foot">
          <button class="btn secondary" onclick="closeModal('modal-pwd')">Cancel</button>
          <button class="btn" id="btn-pwd-save">Update password</button>
        </div>
      </div>`;
    document.body.appendChild(m);
    document.getElementById('btn-pwd-save').addEventListener('click', async () => {
      const cur = document.getElementById('pwd-cur').value;
      const ne  = document.getElementById('pwd-new').value;
      const cf  = document.getElementById('pwd-cf').value;
      if (ne !== cf) return toast('Passwords do not match', 'error');
      try {
        await api.post('/api/auth/change-password', { current_password: cur, new_password: ne });
        toast('Password updated');
        closeModal('modal-pwd');
        ['pwd-cur','pwd-new','pwd-cf'].forEach(id => document.getElementById(id).value = '');
      } catch (e) { toast(e.message, 'error'); }
    });
  }
  return me;
}
function openPasswordModal() { openModal('modal-pwd'); }

window.api = api;
window.toast = toast;
window.openModal = openModal;
window.closeModal = closeModal;
window.fmtDate = fmtDate;
window.escapeHTML = escapeHTML;
window.pillClass = pillClass;
window.levelLabel = levelLabel;
window.roleLabel = roleLabel;
window.bootProtectedPage = bootProtectedPage;
