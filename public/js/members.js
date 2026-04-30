// public/js/members.js
let ME, USERS = [];

(async () => {
  ME = await bootProtectedPage('members');
  if (!ME) return;
  const isAdmin = ME.is_admin || ME.level === 1;

  if (!isAdmin) {
    document.getElementById('page-title').textContent = 'My Team';
    document.getElementById('page-blurb').textContent = 'People in your reporting hierarchy. Read-only — only the Sr Manager can edit member records.';
  } else {
    document.getElementById('actions').innerHTML = `<button class="btn" id="btn-add">+ New Member</button>`;
    document.getElementById('btn-add').addEventListener('click', () => openUserModal('create'));
  }

  document.getElementById('btn-user-save').addEventListener('click', saveUser);
  document.getElementById('btn-reset-pwd').addEventListener('click', resetPassword);

  await render();
})();

async function render() {
  const isAdmin = ME.is_admin || ME.level === 1;
  USERS = (await api.get('/api/users')).users;

  const tbody = document.querySelector('#users-table tbody');
  if (USERS.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty">No members visible.</td></tr>`;
    return;
  }
  tbody.innerHTML = USERS.map(u => `
    <tr data-id="${u.id}">
      <td>
        <div class="title">${escapeHTML(u.name)}</div>
        ${u.email ? `<div class="meta">${escapeHTML(u.email)}</div>` : ''}
      </td>
      <td>${escapeHTML(u.designation || '')}</td>
      <td><span class="pill level">${levelLabel(u.level)}</span>${u.is_admin ? ' <span class="pill pri-high">Admin</span>' : ''}</td>
      <td>${escapeHTML(u.supervisor_name || '—')}</td>
      <td><code style="font-size: 13px;">${escapeHTML(u.login_id)}</code></td>
      <td>${u.is_active ? '<span class="pill status-completed">Active</span>' : '<span class="pill status-delayed">Inactive</span>'}</td>
      <td class="meta">${u.last_login ? fmtDate(u.last_login) : '<span class="muted">Never</span>'}</td>
      <td>
        ${isAdmin ? `
          <div class="row-actions">
            <button class="btn small secondary" data-act="edit">Edit</button>
            <button class="btn small ghost" data-act="toggle">${u.is_active ? 'Deactivate' : 'Activate'}</button>
          </div>
        ` : ''}
      </td>
    </tr>
  `).join('');

  if (isAdmin) {
    tbody.querySelectorAll('[data-act="edit"]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const tr = btn.closest('tr');
        openUserModal('edit', Number(tr.dataset.id));
      });
    });
    tbody.querySelectorAll('[data-act="toggle"]').forEach(btn => {
      btn.addEventListener('click', async e => {
        e.stopPropagation();
        const tr = btn.closest('tr');
        const u = USERS.find(x => x.id === Number(tr.dataset.id));
        if (u.id === ME.id) return toast('You cannot deactivate your own account', 'error');
        try {
          await api.post(`/api/users/${u.id}/activate`, { active: !u.is_active });
          toast(u.is_active ? 'Account deactivated' : 'Account activated');
          await render();
        } catch (e) { toast(e.message, 'error'); }
      });
    });
  }
}

function openUserModal(mode, id) {
  document.getElementById('u-mode').value = mode;
  document.getElementById('u-id').value = id || '';
  document.getElementById('user-modal-title').textContent = mode === 'create' ? 'New Team Member' : 'Edit Member';

  // Populate supervisor dropdown — anyone except the user themselves
  const supSel = document.getElementById('u-supervisor');
  supSel.innerHTML = '<option value="">— None —</option>';
  for (const u of USERS) {
    if (id && u.id === id) continue;
    const opt = document.createElement('option');
    opt.value = u.id;
    opt.textContent = `${u.name} (${levelLabel(u.level)})`;
    supSel.appendChild(opt);
  }

  if (mode === 'create') {
    ['u-name','u-desg','u-email','u-login','u-pwd'].forEach(i => document.getElementById(i).value = '');
    document.getElementById('u-level').value = '3';
    document.getElementById('u-admin').value = '0';
    document.getElementById('pwd-row').style.display = '';
    document.getElementById('status-row').style.display = 'none';
    document.getElementById('btn-reset-pwd').style.display = 'none';
  } else {
    const u = USERS.find(x => x.id === id);
    document.getElementById('u-name').value = u.name || '';
    document.getElementById('u-desg').value = u.designation || '';
    document.getElementById('u-level').value = u.level;
    document.getElementById('u-supervisor').value = u.supervisor_id || '';
    document.getElementById('u-email').value = u.email || '';
    document.getElementById('u-login').value = u.login_id;
    document.getElementById('u-login').disabled = true; // login_id immutable here
    document.getElementById('u-admin').value = u.is_admin ? '1' : '0';
    document.getElementById('u-active').value = u.is_active ? '1' : '0';
    document.getElementById('pwd-row').style.display = 'none';
    document.getElementById('status-row').style.display = '';
    document.getElementById('btn-reset-pwd').style.display = '';
  }
  openModal('modal-user');
}

async function saveUser() {
  const mode = document.getElementById('u-mode').value;
  const id   = Number(document.getElementById('u-id').value);

  const body = {
    name:        document.getElementById('u-name').value.trim(),
    designation: document.getElementById('u-desg').value.trim(),
    level:       Number(document.getElementById('u-level').value),
    supervisor_id: document.getElementById('u-supervisor').value || null,
    email:       document.getElementById('u-email').value.trim() || null,
    is_admin:    document.getElementById('u-admin').value === '1',
  };

  try {
    if (mode === 'create') {
      body.login_id = document.getElementById('u-login').value.trim();
      body.password = document.getElementById('u-pwd').value;
      if (!body.name || !body.login_id || !body.password) return toast('Name, Login ID, and password are required', 'error');
      if (body.password.length < 8) return toast('Password must be at least 8 characters', 'error');
      await api.post('/api/users', body);
      toast('Member created');
    } else {
      await api.put(`/api/users/${id}`, body);
      // Active toggle
      const newActive = document.getElementById('u-active').value === '1';
      const u = USERS.find(x => x.id === id);
      if (u && u.is_active !== (newActive ? 1 : 0)) {
        await api.post(`/api/users/${id}/activate`, { active: newActive });
      }
      toast('Member updated');
    }
    document.getElementById('u-login').disabled = false;
    closeModal('modal-user');
    await render();
  } catch (e) { toast(e.message, 'error'); }
}

async function resetPassword() {
  const id = Number(document.getElementById('u-id').value);
  const u  = USERS.find(x => x.id === id);
  const pw = prompt(`Set a new temporary password for ${u.name} (min 8 chars). They should change it after logging in.`);
  if (!pw) return;
  if (pw.length < 8) return toast('Password must be at least 8 characters', 'error');
  try {
    await api.post(`/api/users/${id}/reset-password`, { new_password: pw });
    toast(`Password reset for ${u.name}`);
  } catch (e) { toast(e.message, 'error'); }
}
