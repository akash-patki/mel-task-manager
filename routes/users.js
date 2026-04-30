// routes/users.js
const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { requireLogin, requireAdmin, isAdmin, getVisibleUserIds } = require('../middleware/auth');

const router = express.Router();
router.use(requireLogin);

// -------------------- GET /api/users --------------------
// Lists users that the current user is allowed to see.
// Admin -> everyone; supervisors -> their subtree; L4 -> only self.
router.get('/', (req, res) => {
  const ids = getVisibleUserIds(req.user);
  if (ids.length === 0) return res.json({ users: [] });

  const placeholders = ids.map(() => '?').join(',');
  const rows = db.prepare(`
    SELECT u.id, u.name, u.designation, u.level, u.supervisor_id, u.email,
           u.login_id, u.is_active, u.is_admin, u.last_login, u.created_at,
           s.name AS supervisor_name
    FROM users u
    LEFT JOIN users s ON s.id = u.supervisor_id
    WHERE u.id IN (${placeholders})
    ORDER BY u.level, u.name
  `).all(...ids);
  res.json({ users: rows });
});

// -------------------- POST /api/users (admin only) --------------------
router.post('/', requireAdmin, (req, res) => {
  const { name, designation, level, supervisor_id, email, login_id, password, is_admin } = req.body || {};
  if (!name || !login_id || !password || !level) {
    return res.status(400).json({ error: 'name, login_id, password, level are required' });
  }
  if (![1, 2, 3, 4].includes(Number(level))) {
    return res.status(400).json({ error: 'level must be 1, 2, 3 or 4' });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters' });
  }
  const existing = db.prepare('SELECT id FROM users WHERE login_id = ? COLLATE NOCASE').get(login_id);
  if (existing) return res.status(409).json({ error: 'Login ID already exists' });

  const hash = bcrypt.hashSync(password, 10);
  const info = db.prepare(`
    INSERT INTO users (name, designation, level, supervisor_id, email, login_id, password_hash, is_admin, is_active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
  `).run(name, designation || null, Number(level), supervisor_id || null, email || null, login_id.trim(), hash, is_admin ? 1 : 0);

  res.status(201).json({ ok: true, id: info.lastInsertRowid });
});

// -------------------- PUT /api/users/:id (admin only) --------------------
// Updates name, designation, level, supervisor, email, is_admin
router.put('/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!u) return res.status(404).json({ error: 'User not found' });

  const { name, designation, level, supervisor_id, email, is_admin } = req.body || {};

  // Prevent setting a user as their own supervisor (or creating cycles upward)
  if (supervisor_id && Number(supervisor_id) === id) {
    return res.status(400).json({ error: 'A user cannot supervise themselves' });
  }
  if (supervisor_id && wouldCreateCycle(id, Number(supervisor_id))) {
    return res.status(400).json({ error: 'Supervisor assignment would create a cycle' });
  }

  db.prepare(`
    UPDATE users
       SET name = COALESCE(?, name),
           designation = COALESCE(?, designation),
           level = COALESCE(?, level),
           supervisor_id = ?,
           email = COALESCE(?, email),
           is_admin = COALESCE(?, is_admin)
     WHERE id = ?
  `).run(
    name ?? null,
    designation ?? null,
    level != null ? Number(level) : null,
    supervisor_id ?? null,
    email ?? null,
    is_admin != null ? (is_admin ? 1 : 0) : null,
    id
  );
  res.json({ ok: true });
});

// -------------------- POST /api/users/:id/activate (admin only) --------------------
router.post('/:id/activate', requireAdmin, (req, res) => {
  const { active } = req.body || {};
  db.prepare('UPDATE users SET is_active = ? WHERE id = ?').run(active ? 1 : 0, Number(req.params.id));
  res.json({ ok: true });
});

// -------------------- POST /api/users/:id/reset-password (admin only) --------------------
router.post('/:id/reset-password', requireAdmin, (req, res) => {
  const { new_password } = req.body || {};
  if (!new_password || new_password.length < 8) {
    return res.status(400).json({ error: 'new_password (>= 8 chars) is required' });
  }
  const hash = bcrypt.hashSync(new_password, 10);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, Number(req.params.id));
  res.json({ ok: true });
});

// Helper — detect supervisor cycle (walk up from candidate; if we hit user_id, it's a cycle)
function wouldCreateCycle(userId, supervisorCandidate) {
  let cursor = supervisorCandidate;
  const seen = new Set();
  while (cursor) {
    if (cursor === userId) return true;
    if (seen.has(cursor)) return true;
    seen.add(cursor);
    const row = db.prepare('SELECT supervisor_id FROM users WHERE id = ?').get(cursor);
    cursor = row ? row.supervisor_id : null;
  }
  return false;
}

module.exports = router;
