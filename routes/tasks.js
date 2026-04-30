// routes/tasks.js
const express = require('express');
const db = require('../db');
const { requireLogin, isAdmin, getVisibleUserIds } = require('../middleware/auth');

const router = express.Router();
router.use(requireLogin);

const VALID_STATUS   = ['Not Started', 'In Progress', 'Completed', 'Delayed', 'On Hold'];
const VALID_PRIORITY = ['Low', 'Medium', 'High'];

// -------------------- GET /api/tasks --------------------
// Supports filters via query string:
//   section_id, component_id, owner_id, status, priority,
//   start_date, end_date  (filter on assigned_date),
//   supervisor_id, level
router.get('/', (req, res) => {
  const visibleIds = getVisibleUserIds(req.user);
  if (visibleIds.length === 0) return res.json({ tasks: [] });

  const where = [];
  const params = [];

  // Scope to visible owners
  where.push(`t.owner_id IN (${visibleIds.map(() => '?').join(',')})`);
  params.push(...visibleIds);

  // Apply filters
  if (req.query.section_id)   { where.push('t.section_id = ?');   params.push(Number(req.query.section_id)); }
  if (req.query.component_id) { where.push('t.component_id = ?'); params.push(Number(req.query.component_id)); }
  if (req.query.owner_id)     { where.push('t.owner_id = ?');     params.push(Number(req.query.owner_id)); }
  if (req.query.status)       { where.push('t.status = ?');       params.push(req.query.status); }
  if (req.query.priority)     { where.push('t.priority = ?');     params.push(req.query.priority); }
  if (req.query.start_date)   { where.push('date(t.assigned_date) >= date(?)'); params.push(req.query.start_date); }
  if (req.query.end_date)     { where.push('date(t.assigned_date) <= date(?)'); params.push(req.query.end_date); }
  if (req.query.level)        { where.push('u.level = ?');        params.push(Number(req.query.level)); }
  if (req.query.supervisor_id){
    // Owners whose supervisor (direct or transitive) is the given user
    const supId = Number(req.query.supervisor_id);
    const subtreeIds = db.prepare(`
      WITH RECURSIVE subtree(id) AS (
        SELECT id FROM users WHERE id = ?
        UNION ALL
        SELECT u.id FROM users u JOIN subtree s ON u.supervisor_id = s.id
      )
      SELECT id FROM subtree WHERE id != ?
    `).all(supId, supId).map(r => r.id);
    if (subtreeIds.length === 0) {
      return res.json({ tasks: [] });
    }
    where.push(`t.owner_id IN (${subtreeIds.map(() => '?').join(',')})`);
    params.push(...subtreeIds);
  }

  const sql = `
    SELECT t.*,
           s.name AS section_name,
           c.name AS component_name,
           u.name AS owner_name,
           u.level AS owner_level,
           cb.name AS created_by_name
    FROM tasks t
    JOIN sections   s  ON s.id  = t.section_id
    JOIN components c  ON c.id  = t.component_id
    JOIN users      u  ON u.id  = t.owner_id
    LEFT JOIN users cb ON cb.id = t.created_by
    WHERE ${where.join(' AND ')}
    ORDER BY datetime(t.updated_at) DESC, t.id DESC
  `;
  const tasks = db.prepare(sql).all(...params);
  res.json({ tasks });
});

// -------------------- GET /api/tasks/:id --------------------
router.get('/:id', (req, res) => {
  const t = loadTask(Number(req.params.id));
  if (!t) return res.status(404).json({ error: 'Task not found' });
  if (!canSeeOwner(req.user, t.owner_id)) return res.status(403).json({ error: 'Forbidden' });
  res.json({ task: t });
});

// -------------------- POST /api/tasks --------------------
// Permitted: admin, or any supervisor (level 1-3) creating for themselves or someone in their subtree.
// Level 4 cannot create tasks.
router.post('/', (req, res) => {
  if (req.user.level === 4 && !isAdmin(req.user)) {
    return res.status(403).json({ error: 'You are not allowed to create tasks' });
  }
  const {
    title, description, section_id, component_id, owner_id,
    assigned_date, expected_completion_date, status, priority, remarks,
  } = req.body || {};

  if (!title || !section_id || !component_id || !owner_id) {
    return res.status(400).json({ error: 'title, section_id, component_id, owner_id are required' });
  }
  if (status && !VALID_STATUS.includes(status))   return res.status(400).json({ error: 'Invalid status' });
  if (priority && !VALID_PRIORITY.includes(priority)) return res.status(400).json({ error: 'Invalid priority' });
  if (!canSeeOwner(req.user, Number(owner_id)))   return res.status(403).json({ error: 'Owner is outside your hierarchy' });

  // Verify component belongs to section
  const comp = db.prepare('SELECT section_id FROM components WHERE id = ?').get(Number(component_id));
  if (!comp || comp.section_id !== Number(section_id)) {
    return res.status(400).json({ error: 'Component does not belong to the chosen section' });
  }

  const info = db.prepare(`
    INSERT INTO tasks (title, description, section_id, component_id, owner_id,
                       assigned_date, expected_completion_date, status, priority, remarks,
                       created_by, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
  `).run(
    title.trim(),
    description || null,
    Number(section_id),
    Number(component_id),
    Number(owner_id),
    assigned_date || null,
    expected_completion_date || null,
    status || 'Not Started',
    priority || 'Medium',
    remarks || null,
    req.user.id
  );
  res.status(201).json({ ok: true, id: info.lastInsertRowid });
});

// -------------------- PUT /api/tasks/:id --------------------
// Full edit (title, dates, owner, etc): admin OR a supervisor of the current owner.
// Light edit (status, remarks only): the task owner themselves.
router.put('/:id', (req, res) => {
  const id = Number(req.params.id);
  const t = loadTask(id);
  if (!t) return res.status(404).json({ error: 'Task not found' });

  const fullEditAllowed = isAdmin(req.user) || isSupervisorOf(req.user.id, t.owner_id);
  const isOwner = req.user.id === t.owner_id;

  if (!fullEditAllowed && !isOwner) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const body = req.body || {};

  if (!fullEditAllowed) {
    // Owner-only update: status, remarks
    const allowedKeys = ['status', 'remarks'];
    for (const k of Object.keys(body)) {
      if (!allowedKeys.includes(k)) {
        return res.status(403).json({ error: `Owners may only update: ${allowedKeys.join(', ')}` });
      }
    }
  }

  if (body.status && !VALID_STATUS.includes(body.status))       return res.status(400).json({ error: 'Invalid status' });
  if (body.priority && !VALID_PRIORITY.includes(body.priority)) return res.status(400).json({ error: 'Invalid priority' });

  if (body.owner_id != null && !canSeeOwner(req.user, Number(body.owner_id))) {
    return res.status(403).json({ error: 'New owner is outside your hierarchy' });
  }

  if (body.section_id && body.component_id) {
    const comp = db.prepare('SELECT section_id FROM components WHERE id = ?').get(Number(body.component_id));
    if (!comp || comp.section_id !== Number(body.section_id)) {
      return res.status(400).json({ error: 'Component does not belong to the chosen section' });
    }
  }

  const fields = ['title','description','section_id','component_id','owner_id',
                  'assigned_date','expected_completion_date','status','priority','remarks'];
  const updates = [];
  const params = [];
  for (const f of fields) {
    if (body[f] !== undefined) {
      updates.push(`${f} = ?`);
      params.push(body[f] === '' ? null : body[f]);
    }
  }
  if (updates.length === 0) return res.json({ ok: true, unchanged: true });
  updates.push(`updated_at = datetime('now')`);
  params.push(id);

  db.prepare(`UPDATE tasks SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  res.json({ ok: true });
});

// -------------------- DELETE /api/tasks/:id --------------------
// Admin or supervisor of the owner.
router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  const t = loadTask(id);
  if (!t) return res.status(404).json({ error: 'Task not found' });
  if (!isAdmin(req.user) && !isSupervisorOf(req.user.id, t.owner_id)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ---------- helpers ----------
function loadTask(id) {
  return db.prepare(`
    SELECT t.*, s.name AS section_name, c.name AS component_name,
           u.name AS owner_name, u.level AS owner_level
    FROM tasks t
    JOIN sections   s ON s.id = t.section_id
    JOIN components c ON c.id = t.component_id
    JOIN users      u ON u.id = t.owner_id
    WHERE t.id = ?
  `).get(id);
}
function canSeeOwner(user, ownerId) {
  if (isAdmin(user)) return true;
  return getVisibleUserIds(user).includes(ownerId);
}
function isSupervisorOf(supervisorId, userId) {
  if (supervisorId === userId) return true; // can edit own
  const row = db.prepare(`
    WITH RECURSIVE subtree(id) AS (
      SELECT id FROM users WHERE id = ?
      UNION ALL
      SELECT u.id FROM users u JOIN subtree s ON u.supervisor_id = s.id
    )
    SELECT 1 AS hit FROM subtree WHERE id = ?
  `).get(supervisorId, userId);
  return !!row;
}

module.exports = router;
