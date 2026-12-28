/**
 * MVP SENSI Backend Server
 * - Local: stores data in db.json (persistent)
 * - Railway/Cloud: stores data in memory (resets on redeploy — upgrade to MongoDB for persistence)
 *
 * Set environment variable ADMIN_PASSWORD to change default password on Railway.
 */

const express = require('express');
const cors    = require('cors');
const { v4: uuidv4 } = require('uuid');
const fs   = require('fs');
const path = require('path');

const app  = express();
const PORT = process.env.PORT || 3000;
const DB   = path.join(__dirname, 'db.json');

// On Railway filesystem is ephemeral — use memory store
const IS_CLOUD = !!process.env.RAILWAY_ENVIRONMENT || !!process.env.RENDER || !fs.existsSync(path.dirname(DB));

app.use(cors());
app.use(express.json());

// ── DB (file locally, memory on cloud) ───────────────────────────────────────

let _memDb = null;

function defaultDb() {
  return {
    announcements: [],
    popup: null,
    appConfig: {
      homeBanner: '',
      homeNotice: '',
      maintenanceMode: false,
      maintenanceMessage: 'Server maintenance in progress. Please try again shortly.',
      appVersion: '1.1.0',
      forceUpdateVersion: '',
      forceUpdateMessage: ''
    },
    feedback: [],
    shared: [],
    adminPassword: process.env.ADMIN_PASSWORD || 'admin123'
  };
}

function readDb() {
  if (IS_CLOUD) {
    if (!_memDb) _memDb = defaultDb();
    return _memDb;
  }
  if (!fs.existsSync(DB)) return defaultDb();
  try { return JSON.parse(fs.readFileSync(DB, 'utf8')); }
  catch { return defaultDb(); }
}

function writeDb(data) {
  if (IS_CLOUD) {
    _memDb = data;
    return;
  }
  fs.writeFileSync(DB, JSON.stringify(data, null, 2));
}

// ── Admin auth ────────────────────────────────────────────────────────────────

function adminAuth(req, res, next) {
  const token = req.headers['x-admin-token'];
  const db    = readDb();
  if (token === db.adminPassword) return next();
  res.status(401).json({ error: 'Unauthorized' });
}

// ── Admin login ───────────────────────────────────────────────────────────────

app.post('/api/admin/login', (req, res) => {
  const { password } = req.body;
  const db = readDb();
  if (password === db.adminPassword) {
    res.json({ success: true, token: password });
  } else {
    res.status(401).json({ error: 'Wrong password' });
  }
});

app.post('/api/admin/change-password', adminAuth, (req, res) => {
  const { newPassword } = req.body;
  if (!newPassword) return res.status(400).json({ error: 'Password required' });
  const db = readDb();
  db.adminPassword = newPassword;
  writeDb(db);
  res.json({ success: true });
});

// ── Announcements ─────────────────────────────────────────────────────────────

app.get('/api/announcements', (req, res) => {
  res.json(readDb().announcements);
});

app.post('/api/announcements', adminAuth, (req, res) => {
  const { title, message, isNew, publishedAt } = req.body;
  if (!title || !message) return res.status(400).json({ error: 'title and message required' });
  const db = readDb();
  const ann = {
    id: uuidv4(),
    title,
    message,
    isNew: isNew !== false,
    publishedAt: publishedAt || new Date().toISOString().slice(0, 10)
  };
  db.announcements.unshift(ann);
  writeDb(db);
  res.json(ann);
});

app.put('/api/announcements/:id', adminAuth, (req, res) => {
  const db = readDb();
  const idx = db.announcements.findIndex(a => a.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Not found' });
  db.announcements[idx] = { ...db.announcements[idx], ...req.body };
  writeDb(db);
  res.json(db.announcements[idx]);
});

app.delete('/api/announcements/:id', adminAuth, (req, res) => {
  const db = readDb();
  db.announcements = db.announcements.filter(a => a.id !== req.params.id);
  writeDb(db);
  res.json({ success: true });
});

// ── Popup ─────────────────────────────────────────────────────────────────────

app.get('/api/popup', (req, res) => {
  res.json(readDb().popup || null);
});

app.post('/api/popup', adminAuth, (req, res) => {
  const { title, message, type } = req.body;
  if (!message) return res.status(400).json({ error: 'message required' });
  const db = readDb();
  db.popup = { id: uuidv4(), title: title || 'Message from Admin', message, type: type || 'info', createdAt: new Date().toISOString() };
  writeDb(db);
  res.json(db.popup);
});

app.delete('/api/popup', adminAuth, (req, res) => {
  const db = readDb();
  db.popup = null;
  writeDb(db);
  res.json({ success: true });
});

// ── App config ────────────────────────────────────────────────────────────────

app.get('/api/app-config', (req, res) => {
  res.json(readDb().appConfig);
});

app.post('/api/app-config', adminAuth, (req, res) => {
  const db = readDb();
  db.appConfig = { ...db.appConfig, ...req.body };
  writeDb(db);
  res.json(db.appConfig);
});

// ── Feedback ──────────────────────────────────────────────────────────────────

app.get('/api/feedback', adminAuth, (req, res) => {
  res.json(readDb().feedback);
});

app.post('/api/feedback', (req, res) => {
  const { name, email, category, subject, message } = req.body;
  if (!name || !email || !message) return res.status(400).json({ error: 'name, email, message required' });
  const db = readDb();
  const entry = {
    id: uuidv4(), name, email,
    category: category || 'General',
    subject: subject || '(no subject)',
    message,
    status: 'New',
    submittedAt: new Date().toISOString()
  };
  db.feedback.unshift(entry);
  writeDb(db);
  res.json({ success: true, id: entry.id });
});

app.put('/api/feedback/:id', adminAuth, (req, res) => {
  const db = readDb();
  const idx = db.feedback.findIndex(f => f.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Not found' });
  db.feedback[idx] = { ...db.feedback[idx], ...req.body };
  writeDb(db);
  res.json(db.feedback[idx]);
});

app.delete('/api/feedback/:id', adminAuth, (req, res) => {
  const db = readDb();
  db.feedback = db.feedback.filter(f => f.id !== req.params.id);
  writeDb(db);
  res.json({ success: true });
});

// ── Shared sensi ──────────────────────────────────────────────────────────────

app.get('/api/shared', (req, res) => {
  res.json(readDb().shared);
});

app.post('/api/shared', (req, res) => {
  const db = readDb();
  const entry = { id: uuidv4(), ...req.body, createdAt: new Date().toISOString() };
  db.shared.unshift(entry);
  writeDb(db);
  res.json(entry);
});

app.delete('/api/shared/:id', adminAuth, (req, res) => {
  const db = readDb();
  db.shared = db.shared.filter(s => s.id !== req.params.id);
  writeDb(db);
  res.json({ success: true });
});

// ── Health ────────────────────────────────────────────────────────────────────

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', app: 'MVP SENSI', time: new Date().toISOString(), mode: IS_CLOUD ? 'cloud' : 'local' });
});

// ── Serve admin dashboard ─────────────────────────────────────────────────────

app.use('/dashboard', express.static(path.join(__dirname, 'public')));
app.get('/dashboard', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`\n🦅 MVP SENSI Backend running at http://localhost:${PORT}`);
  console.log(`📊 Admin Dashboard: http://localhost:${PORT}/dashboard`);
  console.log(`🌐 Mode: ${IS_CLOUD ? 'CLOUD (memory)' : 'LOCAL (db.json)'}`);
});
