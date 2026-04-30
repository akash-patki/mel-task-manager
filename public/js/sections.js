// public/js/sections.js
let ME;

(async () => {
  ME = await bootProtectedPage('sections');
  if (!ME) return;

  const isAdmin = ME.is_admin || ME.level === 1;
  if (isAdmin) {
    document.getElementById('actions').innerHTML = `<button class="btn" id="btn-add-section">+ New Section</button>`;
    document.getElementById('btn-add-section').addEventListener('click', () => {
      document.getElementById('s-name').value = '';
      openModal('modal-section');
    });
    document.getElementById('btn-section-save').addEventListener('click', async () => {
      const name = document.getElementById('s-name').value.trim();
      if (!name) return toast('Section name is required', 'error');
      try {
        await api.post('/api/sections', { name });
        toast('Section created');
        closeModal('modal-section');
        await render();
      } catch (e) { toast(e.message, 'error'); }
    });
    document.getElementById('btn-comp-save').addEventListener('click', async () => {
      const name = document.getElementById('c-name').value.trim();
      const sid  = document.getElementById('c-section-id').value;
      if (!name) return toast('Component name is required', 'error');
      try {
        await api.post(`/api/sections/${sid}/components`, { name });
        toast('Component added');
        closeModal('modal-component');
        await render();
      } catch (e) { toast(e.message, 'error'); }
    });
  }

  await render();
})();

async function render() {
  const isAdmin = ME.is_admin || ME.level === 1;
  const { sections } = await api.get('/api/sections');

  if (sections.length === 0) {
    document.getElementById('sections-list').innerHTML = '<div class="empty">No sections yet.</div>';
    return;
  }

  const blocks = await Promise.all(sections.map(async s => {
    const { components } = await api.get(`/api/sections/${s.id}/components`);
    return `
      <div class="section-block">
        <div class="head">
          <div>
            <h2>${escapeHTML(s.name)}</h2>
            <div class="stats">${components.length} component${components.length === 1 ? '' : 's'} · ${s.task_count} task${s.task_count === 1 ? '' : 's'}</div>
          </div>
          <div class="row-actions">
            ${isAdmin ? `<button class="btn small" data-act="add-comp" data-id="${s.id}">+ Component</button>` : ''}
            ${isAdmin ? `<button class="btn small danger" data-act="del-section" data-id="${s.id}">Delete</button>` : ''}
          </div>
        </div>
        ${components.length === 0
          ? `<div class="muted" style="font-style: italic;">No components yet.</div>`
          : `<div class="component-tags">${components.map(c => `
              <span class="component-tag">
                ${escapeHTML(c.name)}
                ${isAdmin ? `<button title="Delete component" data-act="del-comp" data-id="${c.id}">×</button>` : ''}
              </span>`).join('')}</div>`}
      </div>`;
  }));

  const root = document.getElementById('sections-list');
  root.innerHTML = blocks.join('');

  root.querySelectorAll('[data-act="add-comp"]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.getElementById('c-section-id').value = btn.dataset.id;
      document.getElementById('c-name').value = '';
      openModal('modal-component');
    });
  });
  root.querySelectorAll('[data-act="del-section"]').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this section? Sections with tasks cannot be deleted.')) return;
      try { await api.del(`/api/sections/${btn.dataset.id}`); toast('Section deleted'); await render(); }
      catch (e) { toast(e.message, 'error'); }
    });
  });
  root.querySelectorAll('[data-act="del-comp"]').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this component?')) return;
      try { await api.del(`/api/components/${btn.dataset.id}`); toast('Component deleted'); await render(); }
      catch (e) { toast(e.message, 'error'); }
    });
  });
}
