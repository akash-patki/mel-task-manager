// server.js — MEL Task Manager
require('dotenv').config();

const path = require('path');
const fs = require('fs');
const express = require('express');
const session = require('express-session');
const SQLiteStore = require('connect-sqlite3')(session);

const PORT = process.env.PORT || 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || 'change-me-in-production-please';
const DB_FILE = path.join(__dirname, 'db', 'mel.db');

// Auto-init DB on first boot — convenience for non-technical hosts
if (!fs.existsSync(DB_FILE)) {
  console.log('First run detected — initializing database...');
  require('./db/init');
}

const app = express();

app.set('trust proxy', 1); // for hosts behind a reverse proxy
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

// -------------------- Session --------------------
app.use(session({
  store: new SQLiteStore({ db: 'sessions.sqlite', dir: path.join(__dirname, 'db') }),
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 1000 * 60 * 60 * 8, // 8h
    secure: process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE !== 'false',
  },
}));

// -------------------- API routes --------------------
app.use('/api/auth',       require('./routes/auth'));
app.use('/api/users',      require('./routes/users'));
app.use('/api/sections',   require('./routes/sections'));
app.use('/api/components', require('./routes/components'));
app.use('/api/tasks',      require('./routes/tasks'));
app.use('/api/dashboard',  require('./routes/dashboard'));

// -------------------- Static frontend --------------------
app.use(express.static(path.join(__dirname, 'public')));

// Root → redirect to login or dashboard depending on session
app.get('/', (req, res) => {
  if (req.session && req.session.userId) return res.redirect('/pages/dashboard.html');
  res.redirect('/login.html');
});

// 404 fallback for API
app.use('/api/', (req, res) => res.status(404).json({ error: 'Not found' }));

// -------------------- Error handler --------------------
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Server error', detail: err.message });
});

app.listen(PORT, () => {
  console.log(`\nMEL Task Manager running on http://localhost:${PORT}`);
  console.log(`Login as 'akash' (Sr Manager / admin) with default password ChangeMe@123\n`);
});
