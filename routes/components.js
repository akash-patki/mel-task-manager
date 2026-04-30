// routes/components.js
const express = require('express');
const db = require('../db');
const { requireLogin, requireAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(requireLogin);

// -------------------- GET /api/components --------------------
router.get('/', (req, res) => {
  const rows = db.prepare(`
    SELECT c.id, c.section_id, c.name, s.name AS section_name
    FROM components c JOIN sections s ON s.id = c.section_id
    ORDER BY s.name, c.name
  `).all();
  res.json({ components: rows });
});

// -------------------- PUT /api/components/:id (admin only) --------------------
router.put('/:id', requireAdmin, (req, res) => {
  const { name, section_id } = req.body || {};
  const updates = [];
  const params = [];
  if (name) { updates.push('name = ?'); params.push(name.trim()); }
  if (section_id) { updates.push('section_id = ?'); params.push(Number(section_id)); }
  if (updates.length === 0) return res.status(400).json({ error: 'Nothing to update' });
  params.push(Number(req.params.id));
  db.prepare(`UPDATE components SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  res.json({ ok: true });
});

// -------------------- DELETE /api/components/:id (admin only) --------------------
router.delete('/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const n = db.prepare('SELECT COUNT(*) AS n FROM tasks WHERE component_id = ?').get(id).n;
  if (n > 0) return res.status(409).json({ error: `Cannot delete: ${n} task(s) still reference this component.` });
  db.prepare('DELETE FROM components WHERE id = ?').run(id);
  res.json({ ok: true });
});

module.exports = router;
