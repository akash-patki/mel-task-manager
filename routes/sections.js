// routes/sections.js
const express = require('express');
const db = require('../db');
const { requireLogin, requireAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(requireLogin);

// -------------------- GET /api/sections --------------------
router.get('/', (req, res) => {
  const sections = db.prepare(`
    SELECT s.id, s.name,
           (SELECT COUNT(*) FROM components c WHERE c.section_id = s.id) AS component_count,
           (SELECT COUNT(*) FROM tasks t WHERE t.section_id = s.id) AS task_count
    FROM sections s
    ORDER BY s.name
  `).all();
  res.json({ sections });
});

// -------------------- POST /api/sections (admin only) --------------------
router.post('/', requireAdmin, (req, res) => {
  const { name } = req.body || {};
  if (!name || !name.trim()) return res.status(400).json({ error: 'name is required' });
  try {
    const info = db.prepare('INSERT INTO sections (name) VALUES (?)').run(name.trim());
    res.status(201).json({ ok: true, id: info.lastInsertRowid });
  } catch (e) {
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'Section name already exists' });
    }
    throw e;
  }
});

// -------------------- PUT /api/sections/:id (admin only) --------------------
router.put('/:id', requireAdmin, (req, res) => {
  const { name } = req.body || {};
  if (!name) return res.status(400).json({ error: 'name is required' });
  db.prepare('UPDATE sections SET name = ? WHERE id = ?').run(name.trim(), Number(req.params.id));
  res.json({ ok: true });
});

// -------------------- DELETE /api/sections/:id (admin only) --------------------
router.delete('/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const taskCount = db.prepare('SELECT COUNT(*) AS n FROM tasks WHERE section_id = ?').get(id).n;
  if (taskCount > 0) {
    return res.status(409).json({ error: `Cannot delete: ${taskCount} task(s) still reference this section.` });
  }
  db.prepare('DELETE FROM sections WHERE id = ?').run(id);
  res.json({ ok: true });
});

// -------------------- GET /api/sections/:id/components --------------------
router.get('/:id/components', (req, res) => {
  const rows = db.prepare(`
    SELECT id, section_id, name FROM components WHERE section_id = ? ORDER BY name
  `).all(Number(req.params.id));
  res.json({ components: rows });
});

// -------------------- POST /api/sections/:id/components (admin only) --------------------
router.post('/:id/components', requireAdmin, (req, res) => {
  const { name } = req.body || {};
  if (!name || !name.trim()) return res.status(400).json({ error: 'name is required' });
  try {
    const info = db.prepare('INSERT INTO components (section_id, name) VALUES (?, ?)')
      .run(Number(req.params.id), name.trim());
    res.status(201).json({ ok: true, id: info.lastInsertRowid });
  } catch (e) {
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'A component with that name already exists in this section' });
    }
    throw e;
  }
});

module.exports = router;
