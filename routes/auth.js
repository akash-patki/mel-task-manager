// routes/auth.js
const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { requireLogin } = require('../middleware/auth');

const router = express.Router();

// -------------------- POST /api/auth/login --------------------
router.post('/login', (req, res) => {
  const { login_id, password } = req.body || {};
  if (!login_id || !password) {
    return res.status(400).json({ error: 'Login ID and password are required' });
  }
  const user = db.prepare(
    'SELECT * FROM users WHERE login_id = ? COLLATE NOCASE'
  ).get(login_id.trim());

  if (!user) return res.status(401).json({ error: 'Invalid credentials' });
  if (!user.is_active) return res.status(403).json({ error: 'Account is deactivated. Contact admin.' });

  const ok = bcrypt.compareSync(password, user.password_hash);
  if (!ok) return res.status(401).json({ error: 'Invalid credentials' });

  // Stamp last_login
  db.prepare("UPDATE users SET last_login = datetime('now') WHERE id = ?").run(user.id);

  req.session.userId = user.id;
  req.session.save(() => {
    res.json({
      ok: true,
      user: publicUser(user),
    });
  });
});

// -------------------- POST /api/auth/logout --------------------
router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('connect.sid');
    res.json({ ok: true });
  });
});

// -------------------- GET /api/auth/me --------------------
router.get('/me', requireLogin, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

// -------------------- POST /api/auth/change-password --------------------
router.post('/change-password', requireLogin, (req, res) => {
  const { current_password, new_password } = req.body || {};
  if (!current_password || !new_password) {
    return res.status(400).json({ error: 'Current and new password required' });
  }
  if (new_password.length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters' });
  }
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!bcrypt.compareSync(current_password, row.password_hash)) {
    return res.status(401).json({ error: 'Current password is incorrect' });
  }
  const newHash = bcrypt.hashSync(new_password, 10);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newHash, req.user.id);
  res.json({ ok: true });
});

function publicUser(u) {
  return {
    id: u.id,
    name: u.name,
    designation: u.designation,
    level: u.level,
    supervisor_id: u.supervisor_id,
    email: u.email,
    login_id: u.login_id,
    is_admin: u.is_admin,
    is_active: u.is_active,
  };
}

module.exports = router;
