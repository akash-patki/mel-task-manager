// public/js/dashboard.js
(async () => {
  const me = await bootProtectedPage('dashboard');
  if (!me) return;

  // Populate dropdowns
  const [{ sections }, { users }] = await Promise.all([
    api.get('/api/sections'),
    api.get('/api/users'),
  ]);

  fillSelect('f-section', sections, 'id', 'name');
  fillSelect('f-owner',   users.filter(u => u.is_active),   'id', u => `${u.name} (${levelLabel(u.level)})`);
  fillSelect('f-supervisor', users.filter(u => u.is_active && u.level <= 3), 'id', u => `${u.name} (${levelLabel(u.level)})`);

  document.getElementById('f-section').addEventListener('change', loadComponents);
  document.getElementById('btn-apply').addEventListener('click', refresh);
  document.getElementById('btn-clear').addEventListener('click', () => {
    document.querySelectorAll('.filter-grid select, .filter-grid input').forEach(el => el.value = '');
    document.getElementById('f-component').innerHTML = '<option value="">All</option>';
    refresh();
  });

  await refresh();

  async function loadComponents() {
    const sid = document.getElementById('f-section').value;
    const sel = document.getElementById('f-component');
    sel.innerHTML = '<option value="">All</option>';
    if (!sid) return;
    const { components } = await api.get(`/api/sections/${sid}/components`);
    fillSelect('f-component', components, 'id', 'name');
  }

  async function refresh() {
    const params = new URLSearchParams();
    [['f-section','section_id'],['f-component','component_id'],['f-owner','owner_id'],
     ['f-status','status'],['f-priority','priority'],['f-level','level'],
     ['f-supervisor','supervisor_id'],['f-start','start_date'],['f-end','end_date']]
      .forEach(([id, k]) => {
        const v = document.getElementById(id).value;
        if (v) params.set(k, v);
      });

    const data = await api.get('/api/dashboard?' + params.toString());

    // KPIs
    const s = data.summary;
    document.getElementById('kpi-grid').innerHTML = [
      kpi('Total Tasks', s.total, 'accent'),
      kpi('Completed', s.completed, 'good'),
      kpi('Pending', s.pending),
      kpi('Delayed', s.delayed, 'warn'),
      kpi('On Hold', s.on_hold, 'amber'),
      kpi('Overdue', s.overdue, 'warn'),
      kpi('High priority', s.high_priority),
    ].join('');

    // Charts
    drawBars('chart-status', data.by_status);
    drawBars('chart-section', data.by_section);
    drawBars('chart-owner', data.by_owner.map(r => ({ label: r.label, count: r.count })));

    // Table
    const tbody = document.querySelector('#dash-table tbody');
    if (!data.tasks.length) {
      tbody.innerHTML = `<tr><td colspan="6" class="empty">No tasks match these filters.</td></tr>`;
      return;
    }
    tbody.innerHTML = data.tasks.map(t => `
      <tr>
        <td>
          <div class="title">${escapeHTML(t.title)}</div>
          ${t.description ? `<div class="meta">${escapeHTML(t.description.slice(0, 110))}${t.description.length > 110 ? '…' : ''}</div>` : ''}
        </td>
        <td><div>${escapeHTML(t.section_name)}</div><div class="meta">${escapeHTML(t.component_name)}</div></td>
        <td><div>${escapeHTML(t.owner_name)}</div><div class="meta">${levelLabel(t.owner_level)}</div></td>
        <td><span class="pill ${pillClass('status-', t.status)}">${escapeHTML(t.status)}</span></td>
        <td><span class="pill ${pillClass('pri-', t.priority)}">${escapeHTML(t.priority)}</span></td>
        <td>${fmtDate(t.expected_completion_date) || '<span class="muted">—</span>'}</td>
      </tr>
    `).join('');
  }
})();

function kpi(label, value, cls) {
  return `<div class="kpi ${cls || ''}"><div class="label">${escapeHTML(label)}</div><div class="value">${value}</div></div>`;
}

function fillSelect(id, items, valueKey, labelKey) {
  const sel = document.getElementById(id);
  for (const it of items) {
    const opt = document.createElement('option');
    opt.value = it[valueKey];
    opt.textContent = typeof labelKey === 'function' ? labelKey(it) : it[labelKey];
    sel.appendChild(opt);
  }
}

function drawBars(id, rows) {
  const el = document.getElementById(id);
  if (!rows || rows.length === 0) {
    el.innerHTML = '<div class="empty" style="padding: 30px 0;">No data.</div>';
    return;
  }
  const max = Math.max(...rows.map(r => r.count), 1);
  el.innerHTML = rows.map(r => `
    <div class="bar-row">
      <div class="lbl" title="${escapeHTML(r.label)}">${escapeHTML(r.label)}</div>
      <div class="bar-track"><div class="bar-fill" style="width: ${(r.count/max*100).toFixed(1)}%"></div></div>
      <div class="num">${r.count}</div>
    </div>`).join('');
}
