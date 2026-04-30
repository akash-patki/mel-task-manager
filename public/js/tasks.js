// public/js/tasks.js
let ME, USERS = [], SECTIONS = [];

(async () => {
  ME = await bootProtectedPage('tasks');
  if (!ME) return;

  const isAdmin = ME.is_admin || ME.level === 1;
  const canCreate = ME.level !== 4 || isAdmin;

  if (canCreate) document.getElementById('btn-new').style.display = '';

  // Load reference data
  const [secRes, userRes] = await Promise.all([
    api.get('/api/sections'),
    api.get('/api/users'),
  ]);
  SECTIONS = secRes.sections;
  USERS = userRes.users.filter(u => u.is_active);

  // Filter dropdowns
  fill('f-section', SECTIONS, 'id', 'name');
  fill('f-owner', USERS, 'id', u => `${u.name} (${levelLabel(u.level)})`);

  document.getElementById('f-section').addEventListener('change', () => loadComponents('f-section', 'f-component'));
  document.getElementById('btn-apply').addEventListener('click', refresh);
  document.getElementById('btn-clear').addEventListener('click', () => {
    document.querySelectorAll('.filter-grid select, .filter-grid input').forEach(el => el.value = '');
    document.getElementById('f-component').innerHTML = '<option value="">All</option>';
    refresh();
  });

  // Modal owner / section / component
  fill('t-section', SECTIONS, 'id', 'name', true);
  fill('t-owner', USERS, 'id', u => `${u.name} (${levelLabel(u.level)})`, true);
  document.getElementById('t-section').addEventListener('change', () => loadComponents('t-section', 't-component'));

  document.getElementById('btn-new').addEventListener('click', () => openTaskModal('create'));
  document.getElementById('btn-task-save').addEventListener('click', saveTask);
  document.getElementById('btn-task-delete').addEventListener('click', deleteCurrentTask);

  await refresh();
})();

function fill(id, items, valueKey, labelKey, noAll) {
  const sel = document.getElementById(id);
  sel.innerHTML = noAll ? '' : '<option value="">All</option>';
  for (const it of items) {
    const opt = document.createElement('option');
    opt.value = it[valueKey];
    opt.textContent = typeof labelKey === 'function' ? labelKey(it) : it[labelKey];
    sel.appendChild(opt);
  }
}

async function loadComponents(secSelectId, compSelectId, preselect) {
  const sid = document.getElementById(secSelectId).value;
  const sel = document.getElementById(compSelectId);
  const isFilter = compSelectId.startsWith('f-');
  sel.innerHTML = isFilter ? '<option value="">All</option>' : '';
  if (!sid) return;
  const { components } = await api.get(`/api/sections/${sid}/components`);
  for (const c of components) {
    const opt = document.createElement('option');
    opt.value = c.id; opt.textContent = c.name;
    sel.appendChild(opt);
  }
  if (preselect) sel.value = preselect;
}

async function refresh() {
  const params = new URLSearchParams();
  [['f-section','section_id'],['f-component','component_id'],['f-owner','owner_id'],
   ['f-status','status'],['f-priority','priority'],['f-start','start_date'],['f-end','end_date']]
    .forEach(([id, k]) => { const v = document.getElementById(id).value; if (v) params.set(k, v); });

  const { tasks } = await api.get('/api/tasks?' + params.toString());
  const tbody = document.querySelector('#tasks-table tbody');
  if (!tasks.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty">No tasks to show.</td></tr>`;
    return;
  }
  tbody.innerHTML = tasks.map(t => `
    <tr data-id="${t.id}" style="cursor: pointer;">
      <td><div class="title">${escapeHTML(t.title)}</div>
          ${t.description ? `<div class="meta">${escapeHTML(t.description.slice(0,90))}${t.description.length > 90 ? '…' : ''}</div>` : ''}</td>
      <td>${escapeHTML(t.section_name)}<div class="meta">${escapeHTML(t.component_name)}</div></td>
      <td>${escapeHTML(t.owner_name)}<div class="meta">${levelLabel(t.owner_level)}</div></td>
      <td><span class="pill ${pillClass('status-', t.status)}">${escapeHTML(t.status)}</span></td>
      <td><span class="pill ${pillClass('pri-', t.priority)}">${escapeHTML(t.priority)}</span></td>
      <td>${fmtDate(t.assigned_date) || '—'}</td>
      <td>${fmtDate(t.expected_completion_date) || '—'}</td>
      <td><button class="btn small secondary">Open</button></td>
    </tr>`).join('');
  tbody.querySelectorAll('tr').forEach(tr => {
    tr.addEventListener('click', () => openTaskModal('edit', Number(tr.dataset.id)));
  });
}

async function openTaskModal(mode, id) {
  const isAdmin = ME.is_admin || ME.level === 1;

  document.getElementById('t-mode').value = mode;
  document.getElementById('t-id').value = id || '';
  ['t-title','t-desc','t-remarks','t-assigned','t-due'].forEach(i => document.getElementById(i).value = '');
  document.getElementById('t-priority').value = 'Medium';
  document.getElementById('t-status').value = 'Not Started';
  document.getElementById('t-component').innerHTML = '';

  // visibility of delete button (full editors only)
  document.getElementById('btn-task-delete').style.display = 'none';

  // re-enable all fields by default
  ['t-title','t-desc','t-section','t-component','t-owner','t-priority','t-assigned','t-due'].forEach(i => {
    document.getElementById(i).disabled = false;
  });

  if (mode === 'create') {
    document.getElementById('task-modal-title').textContent = 'New Task';
    // Default owner = me
    document.getElementById('t-owner').value = ME.id;
    document.getElementById('t-assigned').value = new Date().toISOString().slice(0, 10);
  } else {
    document.getElementById('task-modal-title').textContent = 'Task Detail';
    const { task } = await api.get(`/api/tasks/${id}`);
    document.getElementById('t-title').value = task.title || '';
    document.getElementById('t-desc').value  = task.description || '';
    document.getElementById('t-section').value = task.section_id;
    await loadComponents('t-section', 't-component', task.component_id);
    document.getElementById('t-owner').value = task.owner_id;
    document.getElementById('t-priority').value = task.priority;
    document.getElementById('t-status').value = task.status;
    document.getElementById('t-assigned').value = task.assigned_date || '';
    document.getElementById('t-due').value = task.expected_completion_date || '';
    document.getElementById('t-remarks').value = task.remarks || '';

    // Determine permission: full editor if admin or if task owner is in subtree of ME (and ME != owner alone)
    const ownerId = task.owner_id;
    const fullEditor = isAdmin || isInMySubtree(ownerId, /*excludeSelf*/ true) || (ME.level <= 3 && ownerId === ME.id);
    const isOwnerOnly = !fullEditor && ownerId === ME.id;

    if (!fullEditor) {
      // Owner-only: lock everything except status & remarks
      ['t-title','t-desc','t-section','t-component','t-owner','t-priority','t-assigned','t-due'].forEach(i => {
        document.getElementById(i).disabled = true;
      });
    }
    if (fullEditor) document.getElementById('btn-task-delete').style.display = '';
  }
  openModal('modal-task');
}

function isInMySubtree(userId, excludeSelf) {
  // Approximate client-side using USERS list (server enforces strictly anyway)
  if (!excludeSelf && userId === ME.id) return true;
  // Walk up from userId and see if we reach ME.id
  let cur = USERS.find(u => u.id === userId);
  while (cur && cur.supervisor_id) {
    if (cur.supervisor_id === ME.id) return true;
    cur = USERS.find(u => u.id === cur.supervisor_id);
  }
  return false;
}

async function saveTask() {
  const mode = document.getElementById('t-mode').value;
  const id   = document.getElementById('t-id').value;
  const isAdmin = ME.is_admin || ME.level === 1;

  const body = {
    title:        document.getElementById('t-title').value.trim(),
    description:  document.getElementById('t-desc').value.trim(),
    section_id:   Number(document.getElementById('t-section').value) || null,
    component_id: Number(document.getElementById('t-component').value) || null,
    owner_id:     Number(document.getElementById('t-owner').value) || null,
    priority:     document.getElementById('t-priority').value,
    status:       document.getElementById('t-status').value,
    assigned_date: document.getElementById('t-assigned').value || null,
    expected_completion_date: document.getElementById('t-due').value || null,
    remarks:      document.getElementById('t-remarks').value.trim(),
  };

  try {
    if (mode === 'create') {
      if (!body.title || !body.section_id || !body.component_id || !body.owner_id) {
        return toast('Title, section, component, and owner are required.', 'error');
      }
      await api.post('/api/tasks', body);
      toast('Task created');
    } else {
      // For owner-only edits, only send status & remarks to avoid 403
      const t = (await api.get(`/api/tasks/${id}`)).task;
      const fullEditor = isAdmin || isInMySubtree(t.owner_id, true) || (ME.level <= 3 && t.owner_id === ME.id);
      const payload = fullEditor ? body : { status: body.status, remarks: body.remarks };
      await api.put(`/api/tasks/${id}`, payload);
      toast('Task updated');
    }
    closeModal('modal-task');
    await refresh();
  } catch (e) { toast(e.message, 'error'); }
}

async function deleteCurrentTask() {
  const id = document.getElementById('t-id').value;
  if (!id) return;
  if (!confirm('Delete this task? This cannot be undone.')) return;
  try {
    await api.del(`/api/tasks/${id}`);
    toast('Task deleted');
    closeModal('modal-task');
    await refresh();
  } catch (e) { toast(e.message, 'error'); }
}
