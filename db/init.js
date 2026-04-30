// db/init.js
// Creates schema and seeds the initial team members, sections, and a sample admin.
// Run with: npm run init-db   (safe to re-run; uses INSERT OR IGNORE)

const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');

const DB_PATH = path.join(__dirname, 'mel.db');
const DEFAULT_PASSWORD = process.env.DEFAULT_PASSWORD || 'ChangeMe@123';
const SALT_ROUNDS = 10;

// Make sure db directory exists
if (!fs.existsSync(path.dirname(DB_PATH))) {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
}

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// -------------------- Schema --------------------
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  name            TEXT    NOT NULL,
  designation     TEXT,
  level           INTEGER NOT NULL CHECK (level BETWEEN 1 AND 4),
  supervisor_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  email           TEXT,
  login_id        TEXT    NOT NULL UNIQUE,
  password_hash   TEXT    NOT NULL,
  is_active       INTEGER NOT NULL DEFAULT 1,
  is_admin        INTEGER NOT NULL DEFAULT 0,
  last_login      TEXT,
  created_at      TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sections (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL UNIQUE,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS components (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  section_id  INTEGER NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
  name        TEXT    NOT NULL,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (section_id, name)
);

CREATE TABLE IF NOT EXISTS tasks (
  id                        INTEGER PRIMARY KEY AUTOINCREMENT,
  title                     TEXT    NOT NULL,
  description               TEXT,
  section_id                INTEGER NOT NULL REFERENCES sections(id),
  component_id              INTEGER NOT NULL REFERENCES components(id),
  owner_id                  INTEGER NOT NULL REFERENCES users(id),
  assigned_date             TEXT,
  expected_completion_date  TEXT,
  status                    TEXT    NOT NULL DEFAULT 'Not Started'
                                CHECK (status IN ('Not Started','In Progress','Completed','Delayed','On Hold')),
  priority                  TEXT    NOT NULL DEFAULT 'Medium'
                                CHECK (priority IN ('Low','Medium','High')),
  remarks                   TEXT,
  created_by                INTEGER REFERENCES users(id),
  created_at                TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at                TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_tasks_owner    ON tasks(owner_id);
CREATE INDEX IF NOT EXISTS idx_tasks_section  ON tasks(section_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status   ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_users_super    ON users(supervisor_id);
`);

// -------------------- Seed users --------------------
const seedUsers = [
  // Level 1
  { name: 'Akash',      designation: 'Sr Manager',         level: 1, supervisor: null,         is_admin: 1 },
  // Level 2
  { name: 'Sammruddhi', designation: 'Deputy Manager',     level: 2, supervisor: 'Akash',      is_admin: 0 },
  // Level 3
  { name: 'Alim',       designation: 'Assistant Manager',  level: 3, supervisor: 'Sammruddhi', is_admin: 0 },
  { name: 'Saeed',      designation: 'Assistant Manager',  level: 3, supervisor: 'Sammruddhi', is_admin: 0 },
  { name: 'Ashwin',     designation: 'Assistant Manager',  level: 3, supervisor: 'Sammruddhi', is_admin: 0 },
  { name: 'Eshita',     designation: 'Assistant Manager',  level: 3, supervisor: 'Sammruddhi', is_admin: 0 },
  // Level 4 — distributed across L3 supervisors (admin can re-assign anytime)
  { name: 'Ashish',     designation: 'Officer', level: 4, supervisor: 'Alim',   is_admin: 0 },
  { name: 'Rohit',      designation: 'Officer', level: 4, supervisor: 'Saeed',  is_admin: 0 },
  { name: 'Soham',      designation: 'Officer', level: 4, supervisor: 'Ashwin', is_admin: 0 },
  { name: 'Shubhangi',  designation: 'Officer', level: 4, supervisor: 'Eshita', is_admin: 0 },
  { name: 'Sanket',     designation: 'Officer', level: 4, supervisor: 'Alim',   is_admin: 0 },
];

const passwordHash = bcrypt.hashSync(DEFAULT_PASSWORD, SALT_ROUNDS);

const insertUser = db.prepare(`
  INSERT OR IGNORE INTO users (name, designation, level, supervisor_id, email, login_id, password_hash, is_active, is_admin)
  VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
`);
const findIdByLogin = db.prepare('SELECT id FROM users WHERE login_id = ?');
const updateSupervisor = db.prepare('UPDATE users SET supervisor_id = ? WHERE login_id = ?');

// First pass — create users without supervisor
const tx = db.transaction(() => {
  for (const u of seedUsers) {
    const login = u.name.toLowerCase();
    const email = `${login}@mel.local`;
    insertUser.run(u.name, u.designation, u.level, null, email, login, passwordHash, u.is_admin);
  }
  // Second pass — set supervisors
  for (const u of seedUsers) {
    if (!u.supervisor) continue;
    const sup = findIdByLogin.get(u.supervisor.toLowerCase());
    if (sup) updateSupervisor.run(sup.id, u.name.toLowerCase());
  }
});
tx();

// -------------------- Seed sections --------------------
const sections = [
  'MIS and Tech',
  'Research and Evaluation',
  'Quality Monitoring',
  'Program Monitoring',
  'Sharing and Dissemination',
];
const insertSection = db.prepare('INSERT OR IGNORE INTO sections (name) VALUES (?)');
for (const s of sections) insertSection.run(s);

console.log('================================================================');
console.log(' MEL Task Manager — database initialised');
console.log('================================================================');
console.log(' DB file        :', DB_PATH);
console.log(' Default login  : <firstname-lowercase>   e.g.  akash, sammruddhi');
console.log(' Default password:', DEFAULT_PASSWORD);
console.log(' Admin user     : akash  (Sr Manager / Level 1)');
console.log('');
console.log(' >>> CHANGE every default password right after first login. <<<');
console.log('================================================================');

db.close();
