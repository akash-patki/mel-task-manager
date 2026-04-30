// routes/dashboard.js
const express = require('express');
const db = require('../db');
const { requireLogin, getVisibleUserIds } = require('../middleware/auth');

const router = express.Router();
router.use(requireLogin);

// -------------------- GET /api/dashboard --------------------
// Same filters as /api/tasks. Returns aggregated counts plus the raw filtered task list.
router.get('/', (req, res) => {
  const visibleIds = getVisibleUserIds(req.user);
  if (visibleIds.length === 0) {
    return res.json({ summary: emptySummary(), by_status: [], by_section: [], by_owner: [], tasks: [] });
  }

  const where = [];
  const params = [];
  where.push(`t.owner_id IN (${visibleIds.map(() => '?').join(',')})`);
  params.push(...visibleIds);

  if (req.query.section_id)   { where.push('t.section_id = ?');   params.push(Number(req.query.section_id)); }
  if (req.query.component_id) { where.push('t.component_id = ?'); params.push(Number(req.query.component_id)); }
  if (req.query.owner_id)     { where.push('t.owner_id = ?');     params.push(Number(req.query.owner_id)); }
  if (req.query.status)       { where.push('t.status = ?');       params.push(req.query.status); }
  if (req.query.priority)     { where.push('t.priority = ?');     params.push(req.query.priority); }
  if (req.query.start_date)   { where.push('date(t.assigned_date) >= date(?)'); params.push(req.query.start_date); }
  if (req.query.end_date)     { where.push('date(t.assigned_date) <= date(?)'); params.push(req.query.end_date); }
  if (req.query.level)        { where.push('u.level = ?');        params.push(Number(req.query.level)); }
  if (req.query.supervisor_id){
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
      return res.json({ summary: emptySummary(), by_status: [], by_section: [], by_owner: [], tasks: [] });
    }
    where.push(`t.owner_id IN (${subtreeIds.map(() => '?').join(',')})`);
    params.push(...subtreeIds);
  }

  const whereClause = where.join(' AND ');
  const baseFrom = `
    FROM tasks t
    JOIN sections   s ON s.id = t.section_id
    JOIN components c ON c.id = t.component_id
    JOIN users      u ON u.id = t.owner_id
  `;

  // Summary row
  const summary = db.prepare(`
    SELECT COUNT(*) AS total,
           SUM(CASE WHEN t.status = 'Completed'   THEN 1 ELSE 0 END) AS completed,
           SUM(CASE WHEN t.status = 'Delayed'     THEN 1 ELSE 0 END) AS delayed,
           SUM(CASE WHEN t.status IN ('Not Started','In Progress','On Hold','Delayed') THEN 1 ELSE 0 END) AS pending,
           SUM(CASE WHEN t.status = 'In Progress' THEN 1 ELSE 0 END) AS in_progress,
           SUM(CASE WHEN t.status = 'On Hold'     THEN 1 ELSE 0 END) AS on_hold,
           SUM(CASE WHEN t.status = 'Not Started' THEN 1 ELSE 0 END) AS not_started,
           SUM(CASE WHEN t.priority = 'High'      THEN 1 ELSE 0 END) AS high_priority,
           SUM(CASE WHEN date(t.expected_completion_date) < date('now')
                       AND t.status != 'Completed' THEN 1 ELSE 0 END) AS overdue
    ${baseFrom}
    WHERE ${whereClause}
  `).get(...params);

  const by_status = db.prepare(`
    SELECT t.status AS label, COUNT(*) AS count
    ${baseFrom}
    WHERE ${whereClause}
    GROUP BY t.status
    ORDER BY count DESC
  `).all(...params);

  const by_section = db.prepare(`
    SELECT s.name AS label, COUNT(*) AS count
    ${baseFrom}
    WHERE ${whereClause}
    GROUP BY s.id
    ORDER BY count DESC
  `).all(...params);

  const by_owner = db.prepare(`
    SELECT u.name AS label, u.id AS owner_id, u.level AS level, COUNT(*) AS count,
           SUM(CASE WHEN t.status = 'Completed' THEN 1 ELSE 0 END) AS completed,
           SUM(CASE WHEN t.status = 'Delayed'   THEN 1 ELSE 0 END) AS delayed
    ${baseFrom}
    WHERE ${whereClause}
    GROUP BY u.id
    ORDER BY count DESC
  `).all(...params);

  const tasks = db.prepare(`
    SELECT t.*,
           s.name AS section_name,
           c.name AS component_name,
           u.name AS owner_name,
           u.level AS owner_level
    ${baseFrom}
    WHERE ${whereClause}
    ORDER BY datetime(t.updated_at) DESC, t.id DESC
    LIMIT 500
  `).all(...params);

  res.json({
    summary: {
      total:        summary.total        || 0,
      completed:    summary.completed    || 0,
      pending:      summary.pending      || 0,
      delayed:      summary.delayed      || 0,
      in_progress:  summary.in_progress  || 0,
      on_hold:      summary.on_hold      || 0,
      not_started:  summary.not_started  || 0,
      high_priority:summary.high_priority|| 0,
      overdue:      summary.overdue      || 0,
    },
    by_status, by_section, by_owner, tasks,
  });
});

function emptySummary() {
  return { total: 0, completed: 0, pending: 0, delayed: 0, in_progress: 0,
           on_hold: 0, not_started: 0, high_priority: 0, overdue: 0 };
}

module.exports = router;
