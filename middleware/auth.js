// middleware/auth.js
const db = require('../db');

/**
 * Returns true if the user is an admin (Level 1 or has is_admin flag).
 */
function isAdmin(user) {
  return !!user && (user.is_admin === 1 || user.level === 1);
}

/**
 * Recursively returns the set of user IDs visible to a given user:
 *  - Admin: all active users
 *  - Level 2/3: themselves + everyone reporting (directly or transitively) to them
 *  - Level 4: only themselves
 *  Returns an array of integers.
 */
function getVisibleUserIds(user) {
  if (isAdmin(user)) {
    const rows = db.prepare('SELECT id FROM users').all();
    return rows.map(r => r.id);
  }
  if (user.level === 4) return [user.id];

  // Recursive CTE — anyone whose supervisor chain leads back to this user
  const rows = db.prepare(`
    WITH RECURSIVE subtree(id) AS (
      SELECT id FROM users WHERE id = ?
      UNION ALL
      SELECT u.id FROM users u JOIN subtree s ON u.supervisor_id = s.id
    )
    SELECT id FROM subtree
  `).all(user.id);
  return rows.map(r => r.id);
}

/** Require a logged-in user. */
function requireLogin(req, res, next) {
  if (!req.session || !req.session.userId) {
    if (req.accepts('html') && !req.path.startsWith('/api/')) {
      return res.redirect('/login.html');
    }
    return res.status(401).json({ error: 'Not authenticated' });
  }
  // Re-load user record on every request (catches deactivation immediately)
  const user = db.prepare(
    'SELECT id, name, designation, level, supervisor_id, email, login_id, is_active, is_admin FROM users WHERE id = ?'
  ).get(req.session.userId);

  if (!user || !user.is_active) {
    req.session.destroy(() => {});
    return res.status(401).json({ error: 'Account inactive or not found' });
  }
  req.user = user;
  next();
}

/** Require admin (Level 1 or is_admin=1). */
function requireAdmin(req, res, next) {
  if (!isAdmin(req.user)) {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
}

module.exports = { requireLogin, requireAdmin, isAdmin, getVisibleUserIds };
