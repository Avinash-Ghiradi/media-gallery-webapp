process.env.TZ = 'Asia/Kolkata';
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const os = require('os');
const multer = require('multer');
const config = require('./src/config');
const auth = require('./src/auth');
const googleService = require('./src/googleService');
const homeworkService = require('./src/homeworkService');
const pushService = require('./src/pushService');
const docxGenerator = require('./src/docxGenerator');
const videoWatermark = require('./src/videoWatermark');

const MAX_FILE_SIZE_BYTES = 500 * 1024 * 1024; // 500MB per file
const upload = multer({
  dest: path.join(os.tmpdir(), 'media-gallery-uploads'),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1000
  }
});
const secretChatUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB per Secret Chat photo/video
    files: 1
  }
});

const app = express();

// Trust reverse proxy (required for Railway / Render / Heroku / Cloudflare)
app.set('trust proxy', 1);

// Enable CORS
app.use(cors());

// Body parsers with 500MB limit for large media uploads
app.use(express.json({ limit: '500mb' }));
app.use(express.urlencoded({ limit: '500mb', extended: true }));

// Express Session configuration
app.use(session({
  secret: config.sessionSecret,
  resave: true,
  rolling: true,
  saveUninitialized: false,
  cookie: {
    maxAge: config.sessionTimeoutMs,
    httpOnly: true,
    secure: false,
    sameSite: 'lax'
  }
}));

// Dynamic PWA manifest (so updated app logo icon URLs bust browser cache)
const CUSTOM_PUBLIC_LOGO = path.join(__dirname, 'public', 'custom-logo.png');
const CUSTOM_LOGO_BG = path.join(__dirname, 'public', 'custom-logo-bg.png');
const CUSTOM_LIVE_VIEW_BG = path.join(__dirname, 'public', 'custom-live-card-bg.png');
app.get('/manifest.json', async (req, res) => {
  await ensurePersistentAppLogoLoaded();
  let version = '1';
  if (fs.existsSync(CUSTOM_PUBLIC_LOGO)) {
    const buf = fs.readFileSync(CUSTOM_PUBLIC_LOGO);
    version = require('crypto').createHash('md5').update(buf).digest('hex').slice(0, 10);
  }
  res.json({
    name: 'MySuccess',
    short_name: 'MySuccess',
    description: 'MySuccess — Digital School Platform for Success School Indi',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    orientation: 'any',
    icons: [
      {
        src: `/icons/icon-192.png?v=${version}`,
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any maskable'
      },
      {
        src: `/icons/icon-512.png?v=${version}`,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any maskable'
      }
    ]
  });
});

// Restore custom logos from persistent storage if requested directly on a fresh container
app.get('/custom-logo.png', async (req, res, next) => {
  await ensurePersistentAppLogoLoaded();
  if (fs.existsSync(CUSTOM_PUBLIC_LOGO)) {
    return res.sendFile(CUSTOM_PUBLIC_LOGO);
  }
  next();
});

app.get('/custom-photo-logo.png', async (req, res, next) => {
  await ensurePersistentAppLogoLoaded();
  if (fs.existsSync(CUSTOM_PHOTO_LOGO)) {
    return res.sendFile(CUSTOM_PHOTO_LOGO);
  }
  next();
});

app.get('/custom-exam-logo.png', async (req, res, next) => {
  await ensurePersistentAppLogoLoaded();
  if (fs.existsSync(CUSTOM_EXAM_LOGO)) {
    return res.sendFile(CUSTOM_EXAM_LOGO);
  }
  if (fs.existsSync(CUSTOM_PHOTO_LOGO)) {
    return res.sendFile(CUSTOM_PHOTO_LOGO);
  }
  next();
});

// Serve static frontend files
app.use(express.static(path.join(__dirname, 'public')));

/* ==========================================================================
   REAL-TIME LIVE SYNC (SSE) ACROSS ALL ACTIVE LOGINS
   ========================================================================== */

const liveSyncClients = new Set();

function broadcastLiveSync(domain, reqPath = '', actor = '') {
  if (liveSyncClients.size === 0) return;
  const payload = `data: ${JSON.stringify({ domain, path: reqPath, actor, ts: Date.now() })}\n\n`;
  for (const clientRes of liveSyncClients) {
    try {
      clientRes.write(payload);
    } catch (e) {
      liveSyncClients.delete(clientRes);
    }
  }
}

function getLiveSyncDomainForPath(reqPath) {
  const p = String(reqPath || '').toLowerCase();
  if (p.startsWith('/api/homework')) return 'homework';
  if (p.startsWith('/api/live-classes')) return 'liveClasses';
  if (p.startsWith('/api/examination')) return 'examination';
  if (p.startsWith('/api/users')) return 'users';
  if (p.startsWith('/api/branding')) return 'branding';
  if (p.startsWith('/api/upload') || p.startsWith('/api/manage')) return 'gallery';
  return null;
}

app.use('/api', (req, res, next) => {
  if (req.method === 'POST' || req.method === 'PUT' || req.method === 'DELETE') {
    const p = String(req.path || '').toLowerCase();
    const skip = p.startsWith('/auth/login') ||
      p.startsWith('/auth/logout') ||
      p.startsWith('/push/') ||
      p.startsWith('/secret-chat/') ||
      p.endsWith('/pdf') ||
      p.endsWith('/consolidated-pdf') ||
      p.endsWith('/docx');
    if (!skip) {
      res.on('finish', () => {
        if (res.statusCode >= 200 && res.statusCode < 400) {
          const domain = getLiveSyncDomainForPath(req.originalUrl || req.url);
          if (domain) {
            if (domain === 'gallery') {
              googleService.invalidateAlbumMediaCache(true);
              googleService.invalidateSwrCache('folderLinks', 'recentUploads');
            } else if (domain === 'users') {
              googleService.invalidateSwrCache('users');
            }
            const actor = (req.session && req.session.user && req.session.user.username) || '';
            broadcastLiveSync(domain, req.originalUrl || req.url, actor);
          }
        }
      });
    }
  }
  next();
});

const secretChatLastSeenMap = new Map();

function touchSecretChatLastSeen(username) {
  const low = String(username || '').trim().toLowerCase();
  if (low) secretChatLastSeenMap.set(low, Date.now());
}

function isSecretChatUserOnline(username) {
  const low = String(username || '').trim().toLowerCase();
  if (!low) return false;
  for (const clientRes of liveSyncClients) {
    if (clientRes._scUsername === low) return true;
  }
  return false;
}

function broadcastSecretChatPayload(obj) {
  if (liveSyncClients.size === 0) return;
  const payload = `data: ${JSON.stringify(obj)}\n\n`;
  for (const clientRes of liveSyncClients) {
    try {
      clientRes.write(payload);
    } catch (e) {
      liveSyncClients.delete(clientRes);
    }
  }
}

app.get('/api/live-sync', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  const scUser = (req.session && req.session.user && req.session.user.username)
    ? String(req.session.user.username).trim().toLowerCase()
    : '';
  res._scUsername = scUser;

  res.write(': connected\n\n');
  liveSyncClients.add(res);
  if (scUser) {
    touchSecretChatLastSeen(scUser);
    broadcastSecretChatPayload({ domain: 'secretChatPresence', user: scUser, online: true, lastSeen: Date.now(), ts: Date.now() });
  }

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch (e) {
      clearInterval(heartbeat);
      liveSyncClients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    liveSyncClients.delete(res);
    if (scUser) {
      touchSecretChatLastSeen(scUser);
      if (!isSecretChatUserOnline(scUser)) {
        broadcastSecretChatPayload({ domain: 'secretChatPresence', user: scUser, online: false, lastSeen: secretChatLastSeenMap.get(scUser) || Date.now(), ts: Date.now() });
      }
    }
  });
});

/* ==========================================================================
   AUTHENTICATION ROUTES
   ========================================================================== */

app.get('/api/auth/status', async (req, res) => {
  const status = auth.checkAuthStatus(req);
  status.googleConfigured = googleService.isConfigured();
  status.secretChatStorage = homeworkService.isSupabaseSecretChatConfigured() ? 'supabase' : 'gas';
  if (status.isAuthenticated && req.session && req.session.user) {
    status.secretChatAllowed = await homeworkService.hasSecretChatAccess(req.session.user).catch(() => false);
  } else {
    status.secretChatAllowed = false;
  }
  res.json(status);
});

app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;
  if (!password) {
    return res.status(400).json({ status: 'error', message: 'Password is required' });
  }
  const result = await auth.authenticateUser(req, password, username);
  if (result.status === 'success') {
    result.secretChatAllowed = await homeworkService.hasSecretChatAccess(req.session.user).catch(() => false);
    auth.setSignedSessionCookie(res, req.session.user);
    return req.session.save((err) => {
      if (err) console.error('Session save error:', err);
      res.json(result);
    });
  }
  res.json(result);
});

app.post('/api/auth/logout', async (req, res) => {
  const result = await auth.logoutUser(req);
  auth.clearSignedSessionCookie(res);
  res.json(result);
});

app.post('/api/auth/change-password', auth.requireAuth, async (req, res) => {
  try {
    const { newPassword } = req.body;
    const cleanNew = (newPassword || '').trim();
    if (!cleanNew || cleanNew.length < 6) {
      return res.status(400).json({ status: 'error', message: 'New password must be at least 6 characters.' });
    }
    if (cleanNew === 'Success@123') {
      return res.status(400).json({ status: 'error', message: 'Please choose a new password different from the default password (Success@123).' });
    }
    const result = await googleService.changeUserPassword(req.session.user.username, cleanNew);
    if (result && result.status === 'success') {
      req.session.user.mustChangePassword = false;
      auth.setSignedSessionCookie(res, req.session.user);
      return req.session.save(() => res.json(result));
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// Self-service profile update for any logged-in user
app.post('/api/auth/profile', auth.requireAuth, async (req, res) => {
  try {
    const currentUsername = req.session.user.username;
    const assignedClass = req.session.user.assignedClass || '';
    const { fullName, details, photoUrl, newPassword } = req.body;

    const isCallerSuperAdmin = auth.isSuperAdminUser(req.session.user);
    const cleanFullName = (fullName !== undefined ? fullName : (req.session.user.fullName || '')).toString().trim();
    const cleanDetails = (isCallerSuperAdmin && details !== undefined)
      ? details.toString().trim()
      : (req.session.user.details || '').toString().trim();
    const cleanPhotoUrl = (photoUrl !== undefined ? photoUrl : (req.session.user.photoUrl || '')).toString().trim();
    const cleanNewPass = (newPassword || '').toString().trim();

    if (cleanNewPass) {
      if (cleanNewPass.length < 6) {
        return res.status(400).json({ status: 'error', message: 'New password must be at least 6 characters.' });
      }
      if (cleanNewPass === 'Success@123') {
        return res.status(400).json({ status: 'error', message: 'Please choose a password different from Success@123.' });
      }
    }

    let finalPassword = cleanNewPass;
    if (!finalPassword) {
      const users = await googleService.getUsersFromSheet();
      const entry = users[currentUsername];
      finalPassword = (entry && typeof entry === 'object') ? entry.password : entry;
      if (!finalPassword) {
        return res.status(400).json({ status: 'error', message: 'Could not verify current password. Please enter a new password.' });
      }
    }

    const result = await googleService.addOrUpdateUser(
      currentUsername,
      finalPassword,
      assignedClass,
      cleanDetails,
      cleanPhotoUrl,
      currentUsername,
      cleanFullName
    );

    if (result && result.status === 'success') {
      homeworkService.syncWebAuthnUserInDb(currentUsername, currentUsername, cleanFullName).catch(() => {});
      req.session.user.fullName = cleanFullName;
      req.session.user.details = cleanDetails;
      req.session.user.photoUrl = cleanPhotoUrl;
      if (cleanNewPass) req.session.user.mustChangePassword = false;

      // Refresh photoUrl if Drive returned a hosted URL
      const users = await googleService.getUsersFromSheet();
      const updated = users[currentUsername];
      if (updated && typeof updated === 'object' && updated.photoUrl) {
        req.session.user.photoUrl = updated.photoUrl;
      }

      auth.setSignedSessionCookie(res, req.session.user);
      return req.session.save(() => {
        res.json({
          status: 'success',
          message: 'Profile updated successfully!',
          user: {
            username: currentUsername,
            fullName: req.session.user.fullName,
            assignedClass: req.session.user.assignedClass,
            details: req.session.user.details,
            photoUrl: req.session.user.photoUrl
          }
        });
      });
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

/* ==========================================================================
   UPLOAD & DRIVE ROUTES (Protected)
   ========================================================================== */

app.get('/api/events', auth.requireAuth, async (req, res) => {
  try {
    const folders = await googleService.getAllFolders();
    res.json(folders);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/events/:eventName/classes', auth.requireAuth, async (req, res) => {
  try {
    const { eventName } = req.params;
    const subfolders = await googleService.getSubfoldersForEvent(eventName);
    res.json(subfolders);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/upload', auth.requireAuth, async (req, res) => {
  try {
    const { filesData, eventName, className, addWatermark, originalFilesData } = req.body;
    const result = await googleService.uploadFilesToDrive(filesData, eventName, className, addWatermark, originalFilesData);
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// Multipart streaming upload route supporting files up to 500MB
const uploadMultipartFields = upload.fields([
  { name: 'files', maxCount: 500 },
  { name: 'originalFiles', maxCount: 500 }
]);

app.post('/api/upload-multipart', auth.requireAuth, (req, res) => {
  uploadMultipartFields(req, res, async (uploadErr) => {
    if (uploadErr) {
      const msg = uploadErr.code === 'LIMIT_FILE_SIZE'
        ? 'File exceeds the 500MB maximum size limit.'
        : uploadErr.message;
      return res.status(400).json({ status: 'error', message: msg });
    }

    const filesMap = req.files || {};
    const uploadedFiles = filesMap.files || [];
    const uploadedOriginals = filesMap.originalFiles || [];
    try {
      const { eventName, className } = req.body;
      const addWatermark = req.body.addWatermark !== 'false';

      if (uploadedFiles.length === 0) {
        return res.status(400).json({ status: 'error', message: 'No files provided' });
      }

      const toFileData = (f) => ({
        filename: f.originalname,
        contentType: f.mimetype,
        size: f.size,
        data: fs.readFileSync(f.path).toString('base64')
      });

      const filesData = uploadedFiles.map(toFileData);
      const originalFilesData = uploadedOriginals.map(toFileData);

      const result = await googleService.uploadFilesToDrive(filesData, eventName, className, addWatermark, originalFilesData);
      res.json(result);
    } catch (err) {
      res.status(500).json({ status: 'error', message: err.message });
    } finally {
      [...uploadedFiles, ...uploadedOriginals].forEach((f) => {
        try {
          if (f.path && fs.existsSync(f.path)) fs.unlinkSync(f.path);
        } catch (e) {}
      });
    }
  });
});

/* ==========================================================================
   FOLDER LINKS & RECENT ROUTES (Protected)
   ========================================================================== */

app.get('/api/events/sheet2', auth.requireAuth, async (req, res) => {
  try {
    const events = await googleService.getEventsFromSheet2();
    res.json(events);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/folders/links', auth.requireAuth, async (req, res) => {
  try {
    const result = await googleService.getFolderLinksFromSheet2();
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/folders/links/:eventName', auth.requireAuth, async (req, res) => {
  try {
    const { eventName } = req.params;
    const result = await googleService.getFolderLinksForEvent(eventName);
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/folders/without-watermark', auth.requireAuth, async (req, res) => {
  try {
    const result = await googleService.getWithoutWatermarkFolderLinks('all');
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/folders/without-watermark/:eventName', auth.requireAuth, async (req, res) => {
  try {
    const { eventName } = req.params;
    const result = await googleService.getWithoutWatermarkFolderLinks(eventName);
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/recent', auth.requireAuth, async (req, res) => {
  try {
    const result = await googleService.getRecentUploads();
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/photos/random', auth.requireAuth, async (req, res) => {
  try {
    const result = await googleService.getRandomPhotos();
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/album', auth.requireAuth, async (req, res) => {
  try {
    const query = { ...(req.query || {}) };
    if (req.session.user && req.session.user.assignedClass) {
      query.className = req.session.user.assignedClass;
    }
    const result = await googleService.getAlbumMedia(query);
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

/* ==========================================================================
   WHATSAPP SHARE ROUTES (Protected)
   ========================================================================== */

app.get('/api/whatsapp/events', auth.requireAuth, async (req, res) => {
  try {
    const result = await googleService.getEventsForWhatsApp();
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/whatsapp/classes/:eventName', auth.requireAuth, async (req, res) => {
  try {
    const { eventName } = req.params;
    const result = await googleService.getClassesForWhatsApp(eventName);
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/whatsapp/info/:eventName/:className', auth.requireAuth, async (req, res) => {
  try {
    const { eventName, className } = req.params;
    const result = await googleService.getFolderInfoForWhatsApp(eventName, className);
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

/* ==========================================================================
   HOMEWORK & CLASS TEACHER CONSOLIDATION ROUTES (Protected)
   ========================================================================== */

app.get('/api/homework/profile', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.resolveTeacherProfile(req.session.user);
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/homework/list', auth.requireAuth, async (req, res) => {
  try {
    const { date, className } = req.query;
    const result = await homeworkService.listHomework(req.session.user, date, className);
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/homework/history', auth.requireAuth, async (req, res) => {
  try {
    const { fromDate, toDate, className, subject, search } = req.query;
    const result = await homeworkService.getHomeworkHistory(req.session.user, {
      fromDate,
      toDate,
      className,
      subject,
      search
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/homework/save', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.saveHomework(req.session.user, req.body || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.delete('/api/homework/:id', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.deleteHomework(req.session.user, req.params.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/homework/consolidated', auth.requireAuth, async (req, res) => {
  try {
    const { date, className } = req.query;
    const result = await homeworkService.getConsolidatedHomework(req.session.user, date, className);
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/homework/pdf', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.generateHomeworkPdf(req.session.user, req.body || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/homework/upload', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.uploadHomeworkAttachment(req.body || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/homework/tracker', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.getDailyTrafficLights(req.session.user, req.query.date);
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/homework/mark-sent', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.markHomeworkSent(req.session.user, req.body || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/live-classes', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.getLiveTimetableData(req.session.user, req.query.day || '');
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/public/live-classes', async (req, res) => {
  try {
    const result = await homeworkService.getLiveTimetableData(null, req.query.day || '');
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/public/live-classes/attendance', async (req, res) => {
  try {
    const result = await homeworkService.getAttendanceSummary(null, req.query.date || '');
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/public/photos/random', async (req, res) => {
  try {
    const result = await googleService.getRandomPhotos();
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

const FALLBACK_SCHOOL_QUOTES = [
  { quote: 'Education is the most powerful weapon which you can use to change the world.', author: 'Nelson Mandela' },
  { quote: 'The roots of education are bitter, but the fruit is sweet.', author: 'Aristotle' },
  { quote: 'Live as if you were to die tomorrow. Learn as if you were to live forever.', author: 'Mahatma Gandhi' },
  { quote: 'Dream, dream, dream. Dreams transform into thoughts and thoughts result in action.', author: 'A. P. J. Abdul Kalam' },
  { quote: 'Arise, awake, and stop not until the goal is reached.', author: 'Swami Vivekananda' }
];

function getIndianPanchangDetails(dateObj = new Date()) {
  const istParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(dateObj);
  const y = Number(istParts.find(p => p.type === 'year')?.value || dateObj.getFullYear());
  const m = Number(istParts.find(p => p.type === 'month')?.value || (dateObj.getMonth() + 1));
  const d = Number(istParts.find(p => p.type === 'day')?.value || dateObj.getDate());

  const sakaFormatted = new Intl.DateTimeFormat('en-IN-u-ca-indian', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).format(dateObj);

  // Sunrise ~06:00 IST = 00:30 UTC
  const utcSunrise = Date.UTC(y, m - 1, d, 0, 30, 0);
  const jd = utcSunrise / 86400000 + 2440587.5;
  const T = (jd - 2451545.0) / 36525.0;
  const norm360 = (deg) => ((deg % 360) + 360) % 360;
  const rad = Math.PI / 180;

  // Mean & true longitudes (Meeus)
  const L0 = norm360(280.46646 + 36000.76983 * T + 0.0003032 * T * T);
  const M = norm360(357.52911 + 35999.05029 * T - 0.0001537 * T * T);
  const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(M * rad)
    + (0.019993 - 0.000101 * T) * Math.sin(2 * M * rad)
    + 0.000289 * Math.sin(3 * M * rad);
  const sunLon = norm360(L0 + C);

  const Lp = norm360(218.3164477 + 481267.88123421 * T - 0.0015786 * T * T);
  const D = norm360(297.8501921 + 445267.1114034 * T - 0.0018819 * T * T);
  const Mm = norm360(134.9633964 + 477198.8675055 * T + 0.0087414 * T * T);
  const F = norm360(93.2720950 + 483202.0175233 * T - 0.0036539 * T * T);
  const moonLon = norm360(
    Lp + 6.288774 * Math.sin(Mm * rad)
    + 1.274027 * Math.sin((2 * D - Mm) * rad)
    + 0.658314 * Math.sin(2 * D * rad)
    + 0.213618 * Math.sin(2 * Mm * rad)
    - 0.185116 * Math.sin(M * rad)
    - 0.114332 * Math.sin(2 * F * rad)
  );

  // Lahiri Ayanamsa (~24.22 deg around 2026)
  const ayanamsa = 23.85 + 0.01396 * (y - 2000);
  const sunSid = norm360(sunLon - ayanamsa);
  const moonSid = norm360(moonLon - ayanamsa);

  const tithiIdx = Math.floor(norm360(moonLon - sunLon) / 12); // 0..29
  const paksha = tithiIdx < 15 ? 'Shukla Paksha' : 'Krishna Paksha';
  const tithiNames = [
    'Pratipada', 'Dwitiya', 'Tritiya', 'Chaturthi', 'Panchami',
    'Shashthi', 'Saptami', 'Ashtami', 'Navami', 'Dashami',
    'Ekadashi', 'Dwadashi', 'Trayodashi', 'Chaturdashi', 'Purnima',
    'Pratipada', 'Dwitiya', 'Tritiya', 'Chaturthi', 'Panchami',
    'Shashthi', 'Saptami', 'Ashtami', 'Navami', 'Dashami',
    'Ekadashi', 'Dwadashi', 'Trayodashi', 'Chaturdashi', 'Amavasya'
  ];
  const nakshatras = [
    'Ashwini', 'Bharani', 'Krittika', 'Rohini', 'Mrigashirsha', 'Ardra',
    'Punarvasu', 'Pushya', 'Ashlesha', 'Magha', 'Purva Phalguni', 'Uttara Phalguni',
    'Hasta', 'Chitra', 'Swati', 'Vishakha', 'Anuradha', 'Jyeshtha',
    'Mula', 'Purva Ashadha', 'Uttara Ashadha', 'Shravana', 'Dhanishta', 'Shatabhisha',
    'Purva Bhadrapada', 'Uttara Bhadrapada', 'Revati'
  ];
  const nakIdx = Math.floor(moonSid / (360 / 27)) % 27;

  const rashiIdx = Math.floor(sunSid / 30) % 12;
  const rituByRashi = [
    'Vasanta', 'Grishma', 'Grishma', 'Varsha', 'Varsha', 'Sharad',
    'Sharad', 'Hemanta', 'Hemanta', 'Shishira', 'Shishira', 'Vasanta'
  ];
  const ritu = rituByRashi[rashiIdx] + ' Ritu';

  const vaarNames = ['Ravivara', 'Somavara', 'Mangalavara', 'Budhavara', 'Guruvara', 'Shukravara', 'Shanivara'];
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const vikramSamvat = (m < 4) ? (y + 56) : (y + 57);

  return {
    sakaDate: sakaFormatted,
    vikramSamvat: `VS ${vikramSamvat}`,
    vaar: vaarNames[wd],
    paksha,
    tithi: tithiNames[tithiIdx % 30],
    nakshatra: nakshatras[nakIdx],
    ritu
  };
}

const SCHOOL_YT_CHANNEL_ID = 'UCDKTbZ696JstoaSfJUEzuHQ';
let ytChannelVideosCache = { fetchedAt: 0, videos: [] };

app.get('/api/public/channel-videos', async (req, res) => {
  const now = Date.now();
  if (ytChannelVideosCache.videos.length > 0 && now - ytChannelVideosCache.fetchedAt < 3600000) {
    return res.json({ status: 'success', channelId: SCHOOL_YT_CHANNEL_ID, videos: ytChannelVideosCache.videos, cached: true });
  }
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const resp = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${SCHOOL_YT_CHANNEL_ID}`, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0' }
    });
    clearTimeout(t);
    if (resp.ok) {
      const xml = await resp.text();
      const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(m => {
        const block = m[1];
        const idM = block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/);
        const titleM = block.match(/<title>([^<]+)<\/title>/);
        return idM ? { id: idM[1].trim(), title: titleM ? titleM[1].trim() : 'Success School, Indi' } : null;
      }).filter(Boolean);
      if (entries.length > 0) {
        ytChannelVideosCache = { fetchedAt: now, videos: entries };
        return res.json({ status: 'success', channelId: SCHOOL_YT_CHANNEL_ID, videos: entries, cached: false });
      }
    }
  } catch (e) {}
  if (ytChannelVideosCache.videos.length > 0) {
    return res.json({ status: 'success', channelId: SCHOOL_YT_CHANNEL_ID, videos: ytChannelVideosCache.videos, cached: true });
  }
  res.json({
    status: 'success',
    channelId: SCHOOL_YT_CHANNEL_ID,
    videos: [
      { id: 'dPru49-tzNw', title: 'Success School, Indi' },
      { id: 'YN1vfEIn5Yo', title: 'Success School, Indi' },
      { id: '6MccMowkJH0', title: 'Success School, Indi' }
    ]
  });
});


app.get('/api/public/quote', async (req, res) => {
  const panchang = getIndianPanchangDetails(new Date());
  const fetchWithTimeout = async (url) => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 3500);
    try {
      const r = await fetch(url, { signal: ctrl.signal });
      clearTimeout(t);
      if (!r.ok) return null;
      return await r.json();
    } catch (e) {
      clearTimeout(t);
      return null;
    }
  };
  const isSchoolAppropriate = (q) => q && !/\b(politician|election|war|kill|murder|alcohol|wine|beer|drug|sex|hell|damn)\b/i.test(q);
  try {
    const d2 = await fetchWithTimeout('https://zenquotes.io/api/random');
    if (Array.isArray(d2) && d2[0] && d2[0].q && isSchoolAppropriate(d2[0].q)) {
      return res.json({ status: 'success', quote: String(d2[0].q).trim(), author: String(d2[0].a || 'Unknown').trim(), panchang, source: 'zenquotes' });
    }
    const d1 = await fetchWithTimeout('https://dummyjson.com/quotes/random');
    if (d1 && d1.quote && isSchoolAppropriate(d1.quote)) {
      return res.json({ status: 'success', quote: String(d1.quote).trim(), author: String(d1.author || 'Unknown').trim(), panchang, source: 'dummyjson' });
    }
  } catch (e) {}
  const pick = FALLBACK_SCHOOL_QUOTES[Math.floor(Math.random() * FALLBACK_SCHOOL_QUOTES.length)];
  res.json({ status: 'success', quote: pick.quote, author: pick.author, panchang, source: 'fallback' });
});

app.post('/api/live-classes/timings', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.saveBellTimings(req.session.user, req.body || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/live-classes/attendance', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.getAttendanceSummary(req.session.user, req.query.date || '');
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/live-classes/attendance', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.saveAttendance(req.session.user, req.body || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/live-classes/strengths', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.saveClassStrengths(req.session.user, req.body || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

function getRequestOrigin(req) {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.get('host') || '').split(',')[0].trim();
  return host ? `${proto}://${host}` : '';
}

app.get('/api/public/substitution-pdf', async (req, res) => {
  try {
    const dateStr = String(req.query.date || '').trim();
    const sig = String(req.query.sig || '').trim();
    if (!dateStr || !sig || sig !== homeworkService.signSubstitutionPdfDate(dateStr)) {
      return res.status(403).send('Invalid or expired Substitution PDF link.');
    }
    const data = await homeworkService.getSubstitutionPdfData(dateStr);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="Substitution_${data.date}.pdf"`);
    res.send(data.buffer);
  } catch (err) {
    res.status(500).send('Failed to generate Substitution PDF.');
  }
});

const AGE_CALC_SETTINGS_FILE = path.join(__dirname, 'age_calculator_settings.json');
const DEFAULT_AGE_CALC_SETTINGS = {
  cutoffMonth: 6,
  cutoffDay: 1,
  academicStartMonth: 4,
  academicStartDay: 11,
  minBirthYear: 2010,
  locked: true,
  grades: [
    { grade: 'Nursery', minYears: 2, minMonths: 10 },
    { grade: 'LKG', minYears: 3, minMonths: 10 },
    { grade: 'UKG', minYears: 4, minMonths: 10 },
    { grade: '1st Standard', minYears: 5, minMonths: 10 },
    { grade: '2nd Standard', minYears: 6, minMonths: 10 },
    { grade: '3rd Standard', minYears: 7, minMonths: 10 },
    { grade: '4th Standard', minYears: 8, minMonths: 10 },
    { grade: '5th Standard', minYears: 9, minMonths: 10 },
    { grade: '6th Standard', minYears: 10, minMonths: 10 },
    { grade: '7th Standard', minYears: 11, minMonths: 10 },
    { grade: '8th Standard', minYears: 12, minMonths: 10 },
    { grade: '9th Standard', minYears: 13, minMonths: 10 },
    { grade: '10th Standard', minYears: 14, minMonths: 10 },
    { grade: '11th Standard', minYears: 16, minMonths: 10 },
    { grade: '12th Standard', minYears: 17, minMonths: 10 }
  ]
};

function loadAgeCalcSettings() {
  try {
    if (fs.existsSync(AGE_CALC_SETTINGS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(AGE_CALC_SETTINGS_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        return {
          cutoffMonth: Math.min(12, Math.max(1, Number(parsed.cutoffMonth) || 6)),
          cutoffDay: Math.min(31, Math.max(1, Number(parsed.cutoffDay) || 1)),
          academicStartMonth: Math.min(12, Math.max(1, Number(parsed.academicStartMonth) || 4)),
          academicStartDay: Math.min(31, Math.max(1, Number(parsed.academicStartDay) || 11)),
          minBirthYear: Math.max(1990, Number(parsed.minBirthYear) || 2010),
          locked: parsed.locked !== false,
          grades: Array.isArray(parsed.grades) && parsed.grades.length > 0 ? parsed.grades : DEFAULT_AGE_CALC_SETTINGS.grades
        };
      }
    }
  } catch (_) {}
  return { ...DEFAULT_AGE_CALC_SETTINGS, grades: DEFAULT_AGE_CALC_SETTINGS.grades.map(g => ({ ...g })) };
}

app.get('/api/public/age-calculator-settings', (req, res) => {
  res.json({ status: 'success', settings: loadAgeCalcSettings() });
});

app.get('/api/live-classes/age-calculator-settings', auth.requireAuth, (req, res) => {
  res.json({ status: 'success', settings: loadAgeCalcSettings() });
});

app.post('/api/live-classes/age-calculator-settings', auth.requireAuth, (req, res) => {
  const user = req.session.user || {};
  const cls = String(user.assignedClass || '').trim();
  const isAdmin = auth.isSuperAdminUser(user) || !cls || /^(admin|super\s*admin|all|office)$/i.test(cls);
  if (!isAdmin) {
    return res.status(403).json({ status: 'error', message: 'Only Admin or Principal can update Age Calculator settings.' });
  }
  const b = req.body || {};
  const cleanGrades = Array.isArray(b.grades)
    ? b.grades
      .map(g => ({
        grade: String(g && g.grade ? g.grade : '').trim(),
        minYears: Math.max(0, Math.min(30, parseInt(g && g.minYears, 10) || 0)),
        minMonths: Math.max(0, Math.min(11, parseInt(g && g.minMonths, 10) || 0))
      }))
      .filter(g => g.grade)
    : DEFAULT_AGE_CALC_SETTINGS.grades;
  const next = {
    cutoffMonth: Math.min(12, Math.max(1, parseInt(b.cutoffMonth, 10) || 6)),
    cutoffDay: Math.min(31, Math.max(1, parseInt(b.cutoffDay, 10) || 1)),
    academicStartMonth: Math.min(12, Math.max(1, parseInt(b.academicStartMonth, 10) || 4)),
    academicStartDay: Math.min(31, Math.max(1, parseInt(b.academicStartDay, 10) || 11)),
    minBirthYear: Math.max(1990, Math.min(2035, parseInt(b.minBirthYear, 10) || 2010)),
    locked: Boolean(b.locked),
    grades: cleanGrades.length > 0 ? cleanGrades : DEFAULT_AGE_CALC_SETTINGS.grades
  };
  try {
    fs.writeFileSync(AGE_CALC_SETTINGS_FILE, JSON.stringify(next, null, 2));
  } catch (err) {
    return res.status(500).json({ status: 'error', message: 'Failed to save settings: ' + err.message });
  }
  res.json({ status: 'success', settings: next });
});

app.get('/api/live-classes/substitutions', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.getSubstitutionBoard(req.session.user, req.query.date || '', getRequestOrigin(req));
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/live-classes/substitutions', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.saveSubstitutions(req.session.user, req.body || {}, getRequestOrigin(req));
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.delete('/api/live-classes/substitutions/:id', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.deleteSubstitution(req.session.user, req.params.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/competitions', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.getCompetitionsData(req.session.user);
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/competitions/bulk', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.saveBulkCompetitions(req.session.user, req.body || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/competitions/settings', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.saveCompetitionSettings(req.session.user, req.body || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.delete('/api/competitions/:id', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.deleteCompetitionEntry(req.session.user, req.params.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/students/register', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.addSingleStudentToSupabase(req.session.user, req.body || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// ============================================================================
// CLOUD-FREE P2P DEVICE SYNC SIGNALING (No files stored on server/cloud)
// ============================================================================
const p2pSyncRooms = new Map();
const P2P_TOKENS_FILE = path.join(__dirname, 'p2p_device_tokens.json');
const p2pDeviceTokens = new Map();

try {
  if (fs.existsSync(P2P_TOKENS_FILE)) {
    const rawTokens = JSON.parse(fs.readFileSync(P2P_TOKENS_FILE, 'utf8'));
    if (Array.isArray(rawTokens)) {
      rawTokens.forEach(t => {
        if (t && t.token) p2pDeviceTokens.set(t.token, t);
      });
    }
  }
} catch (_) {}

function saveP2pTokensToDisk() {
  try {
    fs.writeFileSync(P2P_TOKENS_FILE, JSON.stringify(Array.from(p2pDeviceTokens.values()), null, 2));
  } catch (_) {}
}

function requireP2pAuth(req, res, next) {
  if (req.session && req.session.user) {
    req.p2pUser = req.session.user;
    return next();
  }
  const tok = String(
    req.headers['x-p2p-device-token'] || req.query.deviceToken || (req.body && req.body.deviceToken) || ''
  ).trim();
  if (tok && p2pDeviceTokens.has(tok)) {
    const rec = p2pDeviceTokens.get(tok);
    req.p2pUser = {
      username: rec.login,
      email: rec.login,
      fullName: rec.fullName,
      details: rec.roleDetails,
      _isSuperAdminToken: Boolean(rec.isSuperAdmin)
    };
    return next();
  }
  return res.status(401).json({ status: 'error', message: 'Authentication or linked device token required.' });
}

function getP2pSyncRoom() {
  const roomKey = 'school_workspace';
  if (!p2pSyncRooms.has(roomKey)) {
    p2pSyncRooms.set(roomKey, { peers: new Map(), signals: new Map(), pendingDeletes: [] });
  }
  const room = p2pSyncRooms.get(roomKey);
  const cutoff = Date.now() - 30000;
  for (const [id, peer] of room.peers.entries()) {
    if ((peer.lastSeen || 0) < cutoff) {
      room.peers.delete(id);
      room.signals.delete(id);
    }
  }
  // Keep delete requests from last 24 hours
  const delCutoff = Date.now() - 24 * 60 * 60 * 1000;
  room.pendingDeletes = room.pendingDeletes.filter(d => (d.createdAtMs || 0) >= delCutoff);
  return { roomKey, room };
}

function getP2pUserMeta(sessionUser) {
  const login = String((sessionUser && (sessionUser.email || sessionUser.username)) || '').trim();
  const fullName = String((sessionUser && (sessionUser.fullName || sessionUser.name || sessionUser.username)) || login || 'User').trim();
  const roleDetails = String((sessionUser && sessionUser.details) || '').trim();
  const isSuperAdmin = Boolean(sessionUser && sessionUser._isSuperAdminToken) || auth.isSuperAdminUser(sessionUser);
  return { login, fullName, roleDetails, isSuperAdmin };
}

app.post('/api/p2p-sync/issue-device-token', auth.requireAuth, (req, res) => {
  const userMeta = getP2pUserMeta(req.session.user);
  const { deviceId, deviceName, isMainComputer } = req.body || {};
  const id = String(deviceId || '').trim();
  if (!id) return res.status(400).json({ status: 'error', message: 'deviceId is required.' });

  let existingRec = null;
  for (const rec of p2pDeviceTokens.values()) {
    if (rec.deviceId === id && rec.login === userMeta.login) {
      existingRec = rec;
      break;
    }
  }
  const token = existingRec ? existingRec.token : crypto.randomBytes(24).toString('hex');
  const record = {
    token,
    deviceId: id,
    deviceName: String(deviceName || 'Device').slice(0, 60),
    login: userMeta.login,
    fullName: userMeta.fullName,
    roleDetails: userMeta.roleDetails,
    isSuperAdmin: userMeta.isSuperAdmin,
    isMainComputer: Boolean(isMainComputer) && userMeta.isSuperAdmin,
    updatedAt: Date.now()
  };
  p2pDeviceTokens.set(token, record);
  saveP2pTokensToDisk();
  res.json({ status: 'success', deviceToken: token });
});

app.post('/api/p2p-sync/register', requireP2pAuth, (req, res) => {
  const { room } = getP2pSyncRoom();
  const userMeta = getP2pUserMeta(req.p2pUser);
  const { deviceId, deviceName, folderName, fileCount, syncMode, isMainComputer } = req.body || {};
  const id = String(deviceId || '').trim();
  if (!id) return res.status(400).json({ status: 'error', message: 'deviceId is required.' });

  const mainHub = Boolean(isMainComputer) && userMeta.isSuperAdmin;
  room.peers.set(id, {
    deviceId: id,
    deviceName: String(deviceName || 'Device').slice(0, 60),
    folderName: String(folderName || 'No folder selected').slice(0, 80),
    fileCount: Number(fileCount) || 0,
    syncMode: String(syncMode || 'Instant'),
    userLogin: userMeta.login,
    userName: userMeta.fullName,
    userRole: userMeta.isSuperAdmin ? '' : (userMeta.roleDetails || 'Staff'),
    isSuperAdmin: userMeta.isSuperAdmin,
    isMainComputer: mainHub,
    lastSeen: Date.now()
  });

  const peers = Array.from(room.peers.values()).filter(p => p.deviceId !== id);
  const pendingDeletes = room.pendingDeletes.filter(d => d.status === 'pending');
  res.json({
    status: 'success',
    user: userMeta,
    peers,
    pendingDeletes
  });
});

app.post('/api/p2p-sync/signal', requireP2pAuth, (req, res) => {
  const { room } = getP2pSyncRoom();
  const { fromDeviceId, toDeviceId, type, payload } = req.body || {};
  const fromId = String(fromDeviceId || '').trim();
  const toId = String(toDeviceId || '').trim();
  if (!fromId || !toId || !type) {
    return res.status(400).json({ status: 'error', message: 'Missing signal fields.' });
  }
  if (!room.signals.has(toId)) room.signals.set(toId, []);
  const queue = room.signals.get(toId);
  queue.push({ fromDeviceId: fromId, type: String(type), payload, at: Date.now() });
  if (queue.length > 5000) queue.splice(0, queue.length - 5000);
  res.json({ status: 'success' });
});

app.post('/api/p2p-sync/delete-request', requireP2pAuth, (req, res) => {
  const { room } = getP2pSyncRoom();
  const userMeta = getP2pUserMeta(req.p2pUser);
  const { deviceId, deviceName, relPath } = req.body || {};
  const cleanPath = String(relPath || '').trim();
  if (!cleanPath) return res.status(400).json({ status: 'error', message: 'relPath is required.' });

  const existing = room.pendingDeletes.find(d => d.relPath === cleanPath && d.status === 'pending');
  if (existing) {
    return res.json({ status: 'success', request: existing, duplicate: true });
  }

  const reqObj = {
    id: 'del_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
    relPath: cleanPath,
    requestedBy: userMeta.fullName,
    requestedLogin: userMeta.login,
    deviceId: String(deviceId || '').trim(),
    deviceName: String(deviceName || 'Device').slice(0, 60),
    requestedAt: new Date().toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true
    }),
    createdAtMs: Date.now(),
    status: 'pending'
  };
  room.pendingDeletes.unshift(reqObj);
  res.json({ status: 'success', request: reqObj });
});

app.post('/api/p2p-sync/delete-decision', auth.requireSuperAdmin, (req, res) => {
  const { room } = getP2pSyncRoom();
  const { requestId, decision } = req.body || {};
  const id = String(requestId || '').trim();
  const act = String(decision || '').trim().toLowerCase();
  if (!id || (act !== 'approved' && act !== 'rejected')) {
    return res.status(400).json({ status: 'error', message: 'Valid requestId and decision (approved/rejected) required.' });
  }

  const item = room.pendingDeletes.find(d => d.id === id);
  if (!item) return res.status(404).json({ status: 'error', message: 'Delete request not found.' });

  item.status = act;
  item.decidedAt = new Date().toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true
  });
  const decider = getP2pUserMeta(req.session.user);
  item.decidedBy = decider.fullName;

  // Notify all online peers so Main Computer & clients execute approve/reject immediately
  for (const peerId of room.peers.keys()) {
    if (!room.signals.has(peerId)) room.signals.set(peerId, []);
    room.signals.get(peerId).push({
      fromDeviceId: 'super_admin_server',
      type: 'delete-decision',
      payload: {
        id: item.id,
        relPath: item.relPath,
        decision: act,
        targetDeviceId: item.deviceId,
        decidedBy: decider.fullName
      },
      at: Date.now()
    });
  }

  res.json({ status: 'success', request: item });
});

app.get('/api/p2p-sync/poll', requireP2pAuth, (req, res) => {
  const { room } = getP2pSyncRoom();
  const userMeta = getP2pUserMeta(req.p2pUser);
  const id = String(req.query.deviceId || '').trim();
  if (!id) return res.status(400).json({ status: 'error', message: 'deviceId is required.' });

  const existing = room.peers.get(id);
  if (existing) existing.lastSeen = Date.now();
  const signals = room.signals.get(id) || [];
  room.signals.set(id, []);
  const peers = Array.from(room.peers.values()).filter(p => p.deviceId !== id);
  const pendingDeletes = room.pendingDeletes.filter(d => d.status === 'pending');
  res.json({ status: 'success', user: userMeta, peers, signals, pendingDeletes });
});

app.get('/api/examination', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.getExaminationData(req.session.user);
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/examination/pattern', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.saveExamPattern(req.session.user, req.body || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.delete('/api/examination/pattern/:id', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.deleteExamPattern(req.session.user, req.params.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/examination/pdf', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.generateExamPatternPdf(req.session.user, req.body || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/examination/consolidated', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.getConsolidatedExamination(req.session.user, {
      examName: req.query.examName || '',
      className: req.query.className || ''
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/examination/consolidated-pdf', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.generateConsolidatedExamPdf(req.session.user, req.body || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/examination/question-paper/pdf', auth.requireAuth, async (req, res) => {
  try {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl) return res.status(400).send('PDF URL is required.');
    const idMatch = rawUrl.match(/\/d\/([-\w]{20,})/) || rawUrl.match(/[?&]id=([-\w]{20,})/);
    const fetchUrl = idMatch
      ? `https://drive.google.com/uc?export=download&id=${idMatch[1]}`
      : rawUrl;
    const driveResp = await fetch(fetchUrl, { redirect: 'follow' });
    if (!driveResp.ok) {
      return res.status(502).send('Could not fetch PDF from Google Drive.');
    }
    const buf = Buffer.from(await driveResp.arrayBuffer());
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="QuestionPaper.pdf"');
    res.setHeader('Cache-Control', 'private, max-age=60');
    res.send(buf);
  } catch (err) {
    res.status(500).send('Failed to load PDF: ' + err.message);
  }
});

app.post('/api/examination/question-paper', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.uploadExamQuestionPaper(req.session.user, req.body || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/examination/question-paper/printed', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.markExamPaperPrinted(req.session.user, req.body || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/examination/question-paper/print-type', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.updateExamPaperPrintType(req.session.user, req.body || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/examination/custom-question-type', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.saveCustomQuestionType(req.session.user, req.body || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/examination/generator/save', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.saveGeneratedQuestionPaper(req.session.user, req.body || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/examination/generator/load', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.getGeneratedQuestionPaper(req.session.user, req.query || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/examination/generator/delete', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.deleteGeneratedQuestionPaper(req.session.user, req.body || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/examination/timetable', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.saveExamTimetable(req.session.user, req.body || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/examination/generator/students', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.saveClassStudents(req.session.user, req.body || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/examination/generator/logo', auth.requireAuth, async (req, res) => {
  try {
    const { logoDataUrl, clear } = req.body || {};
    if (clear) {
      if (fs.existsSync(CUSTOM_EXAM_LOGO)) fs.unlinkSync(CUSTOM_EXAM_LOGO);
      persistedBrandingUrls.examLogoUrl = '';
      await googleService.saveBrandingUrlToSheet('exam', '').catch(() => null);
      return res.json({ status: 'success', cleared: true, message: 'Examination logo reset to default.' });
    }
    if (!logoDataUrl || typeof logoDataUrl !== 'string' || !logoDataUrl.startsWith('data:image/')) {
      return res.status(400).json({ status: 'error', message: 'Valid image data is required.' });
    }
    const base64 = logoDataUrl.split(',')[1];
    if (!base64) {
      return res.status(400).json({ status: 'error', message: 'Invalid image data.' });
    }
    const buf = Buffer.from(base64, 'base64');
    fs.writeFileSync(CUSTOM_EXAM_LOGO, buf);
    const savedLink = await googleService.saveAppLogoToDrive(buf, 'exam').catch(() => null);
    if (typeof savedLink === 'string' && savedLink.startsWith('http')) {
      persistedBrandingUrls.examLogoUrl = savedLink;
    }
    logoRestorePromise = Promise.resolve(true);
    return res.json({
      status: 'success',
      message: 'Examination logo saved permanently!',
      examLogoUrl: `/custom-exam-logo.png?v=${Date.now()}`
    });
  } catch (err) {
    res.status(500).json({ status: 'error', message: 'Failed to save examination logo: ' + err.message });
  }
});

async function callGeminiWithFallback(apiKey, requestBody) {
  const models = ['gemini-3.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'];
  let lastErr = 'Gemini API request failed';

  for (let mIdx = 0; mIdx < models.length; mIdx++) {
    const model = models[mIdx];
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody)
        });
        const json = await resp.json();
        if (resp.ok) {
          return { ok: true, json, model };
        }
        const errMsg = (json && json.error && json.error.message) || `Gemini API HTTP ${resp.status}`;
        lastErr = errMsg;
        const isTransient = resp.status === 503 || resp.status === 429 || /high demand|overloaded|unavailable|try again/i.test(errMsg);
        if (resp.status === 404 || (!isTransient && attempt === 0)) break;
        if (isTransient && attempt === 0) {
          await new Promise(r => setTimeout(r, 900));
        }
      } catch (e) {
        lastErr = e.message || 'Network error calling Gemini API';
        if (attempt === 0) await new Promise(r => setTimeout(r, 700));
      }
    }
  }
  return { ok: false, error: lastErr };
}

app.post('/api/notice/ai-generate', auth.requireAuth, async (req, res) => {
  try {
    const {
      subjects = '',
      noticeTitle = '',
      existingBody = '',
      language = 'Kannada',
      dateStr = '',
      schoolName = 'Success School, Indi',
      perClassCompetitions = '',
      noticeType = 'general'
    } = req.body || {};
    const topic = String(subjects || noticeTitle || existingBody || '').trim();
    if (!topic) {
      return res.status(400).json({ status: 'error', message: 'Please enter Subjects / Topic or Notice Name first.' });
    }
    const isTeacherNotice = String(noticeType) === 'teacher';
    const classCompNote = String(perClassCompetitions || '').trim();
    const apiKey = (process.env.GEMINI_API_KEY || process.env['Gemini API Key'] || '').trim();
    if (!apiKey) {
      const isKn = /kannada/i.test(language);
      const isBoth = /both/i.test(language);
      const enTeacherBody = `All teachers and staff members are hereby informed regarding ${topic} scheduled on ${dateStr || 'the scheduled date'}. Kindly take note of the instructions, ensure timely compliance, and sign below in acknowledgement.`;
      const knTeacherBody = `${topic} ಕುರಿತು ಶಾಲೆಯ ಎಲ್ಲಾ ಶಿಕ್ಷಕರು ಮತ್ತು ಸಿಬ್ಬಂದಿಗೆ ಪ್ರಮುಖ ಸೂಚನೆ. ದಿನಾಂಕ ${dateStr || 'ನಿಗದಿತ ದಿನಾಂಕ'} ರಂದು ನಿಗದಿತ ಸಮಯಕ್ಕೆ ಸರಿಯಾಗಿ ಹಾಜರಿದ್ದು, ಕೆಳಗೆ ಸಹಿ ಮಾಡಲು ವಿನಂತಿಸಲಾಗಿದೆ.`;
      return res.json({
        status: 'success',
        title: String(noticeTitle || '').trim() || (isKn ? `${topic} - ಪ್ರಕಟಣೆ` : `${topic} ${isTeacherNotice ? 'Staff Circular' : 'Notice'}`),
        salutation: isTeacherNotice
          ? (isKn ? 'ಆತ್ಮೀಯ ಸಿಬ್ಬಂದಿ ವರ್ಗದವರೇ,' : 'Respected Staff members,')
          : (isKn ? 'ಆತ್ಮೀಯ ಪಾಲಕರೇ,' : 'Dear Parents,'),
        body: isTeacherNotice
          ? (isBoth ? `${knTeacherBody}\n\n${enTeacherBody}` : (isKn ? knTeacherBody : enTeacherBody))
          : (isKn
            ? `${topic} ಕುರಿತು ಶಾಲೆಯಿಂದ ಪ್ರಮುಖ ಸೂಚನೆ. ದಿನಾಂಕ ${dateStr || 'ನಿಗದಿತ ದಿನಾಂಕ'} ರಂದು ನಡೆಯಲಿರುವ ಈ ಕಾರ್ಯಕ್ರಮ/ಸ್ಪರ್ಧೆಯಲ್ಲಿ ನಿಮ್ಮ ಮಗುವಿನ ತರಗತಿಗೆ ನೀಡಲಾದ ವಿಷಯದಂತೆ ಸಿದ್ಧತೆಯೊಂದಿಗೆ ಭಾಗವಹಿಸಲು ಪ್ರೋತ್ಸಾಹಿಸಬೇಕಾಗಿ ವಿನಂತಿ.`
            : `This is to inform all parents regarding ${topic} on ${dateStr || 'the scheduled date'}. Kindly encourage your child to prepare well according to their class topic/competition details shown on this slip and participate enthusiastically.`),
        wishLine: ''
      });
    }

    const audienceLabel = isTeacherNotice ? 'school teachers and staff circular' : 'school parent notice slip';
    const langRule = language === 'English'
      ? `Write strictly in clear, formal, polite English suitable for an Indian ${audienceLabel}.`
      : (language === 'Both'
        ? 'Write the message in BOTH Kannada and English (first a clear, natural Kannada paragraph, then a blank line, then its clear English translation) so all staff can read in both languages.'
        : `Write strictly in natural, polite, formal Kannada script suitable for a ${audienceLabel}.`);

    const compHint = (!isTeacherNotice && classCompNote)
      ? `\nNote: Each student's slip also displays their class-specific competition/topic (examples: ${classCompNote}). Write a clear, encouraging message that mentions the competition/topic shown for their class on the slip and asks parents to help their child prepare.`
      : '';

    const existingText = String(existingBody || '').trim();
    const prompt = existingText
      ? `You are a school Principal/Headmaster at "${schoolName}".
Convert and format this existing school notice into a clean, formal ${isTeacherNotice ? 'Staff Circular' : 'school notice'} in BOTH Kannada and English (first a clear, natural Kannada paragraph, then a blank line, then its clear English translation), keeping all dates and facts accurate.
Existing Title: "${noticeTitle || ''}"
Existing Message: "${existingText}"
Notice Date: "${dateStr || 'today'}".
Return ONLY valid JSON with these exact keys:
{
  "title": "Bilingual or clear Notice Title",
  "salutation": "${isTeacherNotice ? 'Respected Staff members,' : 'Dear Parents,'}",
  "body": "Kannada paragraph followed by blank line and English paragraph",
  "wishLine": ""
}`
      : `You are a school Principal/Headmaster at "${schoolName}".
Based on these subjects / topics: "${topic}"${noticeTitle && subjects ? ` (existing title hint: "${noticeTitle}")` : ''}, create a complete, ready-to-print ${isTeacherNotice ? 'teacher & staff circular (which has an All Staff Sign Table below it)' : 'school notice slip'} including a crisp Notice Title/Name and a clear, specific notice message.
Notice Date: "${dateStr || 'today'}".${compHint}
${langRule}
Keep the message compact (${isTeacherNotice ? '3 to 5 clear sentences, mentioning staff acknowledgement/signature below' : '2 to 4 sentences'}) so it fits neatly on ${isTeacherNotice ? 'an A4 staff circular above the signature table' : 'a small 6-per-sheet A4 notice slip'}.
Return ONLY valid JSON with these exact keys:
{
  "title": "Short, clear Notice Name / Heading suitable for the notice title",
  "salutation": "${isTeacherNotice ? 'Respected Staff members,' : 'e.g. ಆತ್ಮೀಯ ಪಾಲಕರೇ, or Dear Parents,'}",
  "body": "Main notice paragraph(s) without salutation or regards",
  "wishLine": "Short optional festive wish or closing highlight line (empty string if not applicable)"
}`;

    const out = await callGeminiWithFallback(apiKey, {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.4,
        responseMimeType: 'application/json'
      }
    });

    if (!out.ok) {
      return res.status(502).json({ status: 'error', message: out.error || 'AI generation failed.' });
    }
    const rawText = out.json?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    let parsed = {};
    try {
      parsed = JSON.parse(rawText.replace(/^```json\s*|\s*```$/g, '').trim());
    } catch (_) {
      parsed = {
        title: String(noticeTitle || topic).trim(),
        salutation: language === 'English' ? 'Dear Parents,' : 'ಆತ್ಮೀಯ ಪಾಲಕರೇ,',
        body: rawText,
        wishLine: ''
      };
    }
    res.json({
      status: 'success',
      title: String(parsed.title || noticeTitle || topic).trim(),
      salutation: String(parsed.salutation || '').trim(),
      body: String(parsed.body || '').trim(),
      wishLine: String(parsed.wishLine || '').trim()
    });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// ============================================================================
// SAVED NOTICES HISTORY (Persistent across sessions)
// ============================================================================
const NOTICES_HISTORY_FILE = path.join(__dirname, 'notices_history.json');
let savedNoticesCache = [];
try {
  if (fs.existsSync(NOTICES_HISTORY_FILE)) {
    const parsedNotices = JSON.parse(fs.readFileSync(NOTICES_HISTORY_FILE, 'utf8'));
    if (Array.isArray(parsedNotices)) savedNoticesCache = parsedNotices;
  }
} catch (_) {}

function persistNoticesHistory() {
  try {
    fs.writeFileSync(NOTICES_HISTORY_FILE, JSON.stringify(savedNoticesCache, null, 2));
  } catch (_) {}
}

app.get('/api/notice/staff-list', auth.requireAuth, async (req, res) => {
  try {
    const sessUser = req.session.user || {};
    const sessDet = String(sessUser.details || '').trim();
    const callerName = String(sessUser.fullName || '').trim();
    let callerDesignation = 'Principal';
    if (auth.isSuperAdminUser(sessUser)) {
      callerDesignation = 'President';
    } else if (/administrator/i.test(sessDet)) {
      callerDesignation = 'Administrator';
    } else if (/principal/i.test(sessDet)) {
      callerDesignation = 'Principal';
    } else if (sessDet) {
      callerDesignation = sessDet;
    }

    const hiddenNames = new Set();
    if (callerName) hiddenNames.add(callerName.toLowerCase().replace(/\s+/g, ' '));
    const staffMap = new Map();
    const addStaff = (name, designation, className) => {
      const cleanName = String(name || '').trim();
      if (!cleanName || cleanName.length < 2) return;
      const key = cleanName.toLowerCase().replace(/\s+/g, ' ');
      if (hiddenNames.has(key)) return;
      const cleanDesig = String(designation || '').trim();
      const cleanCls = String(className || '').trim();
      if (!staffMap.has(key)) {
        staffMap.set(key, { name: cleanName, designation: cleanDesig || 'Teacher', className: cleanCls || '-' });
      } else {
        const existing = staffMap.get(key);
        if (cleanDesig && existing.designation === 'Teacher') existing.designation = cleanDesig;
        if (cleanCls && cleanCls !== '-' && existing.className === '-') existing.className = cleanCls;
      }
    };

    try {
      const usersRes = await googleService.getUsersListForAdmin();
      const usersList = Array.isArray(usersRes && usersRes.data) ? usersRes.data : [];
      usersList.forEach(u => {
        const displayName = String(u.fullName || '').trim();
        if (auth.isSuperAdminUser(u)) {
          if (displayName) hiddenNames.add(displayName.toLowerCase().replace(/\s+/g, ' '));
          return;
        }
        if (sessUser.username && String(u.username || '').trim() === String(sessUser.username || '').trim()) {
          if (displayName) hiddenNames.add(displayName.toLowerCase().replace(/\s+/g, ' '));
          return;
        }
        if (!displayName) return;
        const cls = String(u.assignedClass || '').trim();
        const det = String(u.details || '').trim();
        let desig = 'Teacher';
        let className = '-';
        if (cls && !/^(admin|super\s*admin|all)$/i.test(cls)) {
          if (/^office$/i.test(cls)) {
            desig = 'Office Staff';
            className = 'Office';
          } else {
            desig = 'Class Teacher';
            className = cls;
          }
        } else if (det && !/^(admin|super\s*admin)$/i.test(det)) {
          desig = det;
        }
        addStaff(displayName, desig, className);
      });
    } catch (_) {}

    try {
      const subBoard = await homeworkService.getSubstitutionBoard(req.session.user, '', getRequestOrigin(req));
      const ttTeachers = Array.isArray(subBoard && subBoard.teachers) ? subBoard.teachers : [];
      ttTeachers.forEach(t => addStaff(t, 'Teacher', '-'));
    } catch (_) {}

    const getDesigRank = (d) => {
      const low = String(d || '').toLowerCase();
      if (/administrator/.test(low)) return 1;
      if (/\bprincipal\b/.test(low) && !/vice/.test(low)) return 2;
      if (/vice\s*principal|head\s*master|\bhm\b/.test(low)) return 3;
      if (/coordinator|incharge/.test(low)) return 4;
      if (/class\s*teacher/.test(low)) return 5;
      if (/teacher/.test(low)) return 6;
      if (/office|clerk|accountant/.test(low)) return 7;
      return 8;
    };
    const classOrder = [
      'nursery', 'lkg a', 'lkg b', 'lkg', 'ukg a', 'ukg b', 'ukg',
      '1st standard', '2nd standard', '3rd standard a', '3rd standard b', '3rd standard',
      '4th standard', '5th standard', '6th standard', '7th standard', '8th standard', '9th standard', '10th standard'
    ];
    const getClassRank = (c) => {
      const low = String(c || '').trim().toLowerCase();
      const idx = classOrder.indexOf(low);
      return idx >= 0 ? idx : 999;
    };

    const staff = Array.from(staffMap.values()).sort((a, b) => {
      const ra = getDesigRank(a.designation);
      const rb = getDesigRank(b.designation);
      if (ra !== rb) return ra - rb;
      if (ra === 5) {
        const ca = getClassRank(a.className);
        const cb = getClassRank(b.className);
        if (ca !== cb) return ca - cb;
      }
      return a.name.localeCompare(b.name);
    });
    res.json({ status: 'success', staff, callerDesignation, callerName });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message, staff: [], callerDesignation: 'Principal', callerName: '' });
  }
});

app.get('/api/notice/whatsapp-groups', auth.requireAuth, async (req, res) => {
  try {
    const meta = await homeworkService.loadMetadata();
    res.json({ status: 'success', groups: Array.isArray(meta && meta.groups) ? meta.groups : [] });
  } catch (err) {
    res.json({ status: 'success', groups: [] });
  }
});

app.get('/api/notices', auth.requireAuth, async (req, res) => {
  let sheetSynced = false;
  try {
    const sheetNotices = await homeworkService.readNoticesFromSheet();
    if (Array.isArray(sheetNotices)) {
      savedNoticesCache = sheetNotices;
      persistNoticesHistory();
      sheetSynced = true;
    }
  } catch (_) {}
  res.json({
    status: 'success',
    notices: savedNoticesCache,
    sheetSynced,
    sheetError: sheetSynced ? '' : (homeworkService.getLastNoticeSheetError ? homeworkService.getLastNoticeSheetError() : ''),
    storage: sheetSynced ? 'google_sheet' : 'local_fallback'
  });
});

app.post('/api/notices', auth.requireAuth, async (req, res) => {
  const b = req.body || {};
  const title = String(b.title || '').trim();
  const body = String(b.body || '').trim();
  if (!title && !body) {
    return res.status(400).json({ status: 'error', message: 'Enter a notice title or message before saving.' });
  }
  const user = req.session.user || {};
  const createdBy = String(user.fullName || user.username || 'Staff').trim();
  const nowIst = new Date().toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true
  });
  const id = String(b.id || '').trim() || ('nt_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6));
  const record = {
    id,
    noticeType: String(b.noticeType || 'general'),
    refNo: String(b.refNo || '').trim(),
    dateStr: String(b.dateStr || '').trim(),
    title,
    salutation: String(b.salutation || '').trim(),
    body,
    wishLine: String(b.wishLine || '').trim(),
    regards: String(b.regards || '').trim(),
    perSheet: String(b.perSheet || '6'),
    totalCopies: Number(b.totalCopies) || 0,
    createdBy,
    updatedAtIst: nowIst,
    bothSides: Boolean(b.bothSides),
    side2Title: String(b.side2Title || '').trim(),
    side2Body: String(b.side2Body || '').trim(),
    side2WishLine: String(b.side2WishLine || '').trim(),
    side2Regards: String(b.side2Regards || '').trim(),
    perClassMode: Boolean(b.perClassMode),
    perClassTargetSide: String(b.perClassTargetSide || 'auto').trim(),
    perClassDetails: (b.perClassDetails && typeof b.perClassDetails === 'object') ? b.perClassDetails : {},
    applyScope: String(b.applyScope || 'all').trim(),
    selectedClasses: Array.isArray(b.selectedClasses) ? b.selectedClasses : [],
    staffRows: Array.isArray(b.staffRows) ? b.staffRows : []
  };

  try {
    const sheetNotices = await homeworkService.readNoticesFromSheet();
    if (Array.isArray(sheetNotices)) savedNoticesCache = sheetNotices;
  } catch (_) {}

  const existingIdx = savedNoticesCache.findIndex(n => n.id === id);
  if (existingIdx >= 0) {
    savedNoticesCache[existingIdx] = record;
  } else {
    savedNoticesCache.unshift(record);
  }
  if (savedNoticesCache.length > 500) savedNoticesCache = savedNoticesCache.slice(0, 500);
  persistNoticesHistory();
  const sheetSynced = await homeworkService.writeNoticesToSheet(savedNoticesCache);
  res.json({
    status: 'success',
    notice: record,
    notices: savedNoticesCache,
    sheetSynced: Boolean(sheetSynced),
    sheetError: sheetSynced ? '' : (homeworkService.getLastNoticeSheetError ? homeworkService.getLastNoticeSheetError() : ''),
    storage: sheetSynced ? 'google_sheet' : 'local_fallback'
  });
});

app.delete('/api/notices/:id', auth.requireAuth, async (req, res) => {
  const id = String(req.params.id || '').trim();
  try {
    const sheetNotices = await homeworkService.readNoticesFromSheet();
    if (Array.isArray(sheetNotices)) savedNoticesCache = sheetNotices;
  } catch (_) {}
  savedNoticesCache = savedNoticesCache.filter(n => n.id !== id);
  persistNoticesHistory();
  const sheetSynced = await homeworkService.writeNoticesToSheet(savedNoticesCache);
  res.json({
    status: 'success',
    notices: savedNoticesCache,
    sheetSynced: Boolean(sheetSynced),
    sheetError: sheetSynced ? '' : (homeworkService.getLastNoticeSheetError ? homeworkService.getLastNoticeSheetError() : ''),
    storage: sheetSynced ? 'google_sheet' : 'local_fallback'
  });
});

app.post('/api/examination/generator/scan', auth.requireAuth, async (req, res) => {
  try {
    const { imageDataUrl, rawText: pastedText, subject, className, sectionTypeHint, autoGrammarFix } = req.body || {};
    const hasImage = Boolean(imageDataUrl && typeof imageDataUrl === 'string' && imageDataUrl.startsWith('data:image/'));
    const hasText = Boolean(pastedText && typeof pastedText === 'string' && pastedText.trim().length > 0);
    if (!hasImage && !hasText) {
      return res.status(400).json({ status: 'error', message: 'Valid image data or pasted question paper text is required.' });
    }
    const apiKey = (process.env.GEMINI_API_KEY || process.env['Gemini API Key'] || '').trim();
    if (!apiKey) {
      return res.json({ status: 'no_api_key', message: 'GEMINI_API_KEY not configured on server.' });
    }
    let mimeType = '';
    let base64Data = '';
    if (hasImage) {
      const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (!match) {
        return res.status(400).json({ status: 'error', message: 'Invalid base64 image format.' });
      }
      mimeType = match[1];
      base64Data = match[2];
    }
    const supportedTypes = [
      'MCQ', 'Statement MCQ', 'Fill in the Blanks', 'True / False', 'Match the Following',
      'Very Short / One Word', 'Short Answer', '2 or 3 Sentence Answer', 'Long Answer', 'Essay',
      'Letter Writing', 'Poem Writing (Complete the Poem)', 'Opposite Words', 'Plurals',
      'Make Own Sentence', 'Re-arrange Letters', 'Re-arrange Sentences', 'Odd One Out',
      'Addition (Vertical)', 'Subtraction (Vertical)', 'Multiplication (Vertical)',
      'Addition (Horizontal)', 'Subtraction (Horizontal)', 'Multiply (Horizontal)', 'Division (Horizontal)',
      'Long Division', 'Between Numbers', 'Before / After Numbers', 'Ascending / Descending Order',
      'Greater / Less / Equal (<, >, =)', 'Expand Numbers', 'Number Names', 'Missing Numbers',
      'Complete the Tables', 'Squares and Square Roots'
    ];
    const promptText = [
      'You are an expert school teacher assistant transcribing handwritten or printed exam questions from an image.',
      subject ? `Subject: ${subject}.` : '',
      className ? `Class: ${className}.` : '',
      sectionTypeHint ? `Hinted question type (override if image clearly shows another type): ${sectionTypeHint}.` : '',
      `Auto-identify the best matching "sectionType" from this exact list: ${supportedTypes.join(', ')}.`,
      'Extract the section "heading" if written (e.g. "I. Fill in the blanks:", "Choose the correct answer:"), or leave "" if none.',
      'Transcribe ALL questions visible in the image accurately, preserving the original language/script (English, Kannada, Hindi, etc.).',
      autoGrammarFix ? 'Auto-correct any spelling, grammar, capitalization, or punctuation mistakes in headings, questions, sub-questions, and options, while strictly preserving intentional _____ blanks and math formulas.' : '',
      'If a main question has sub-questions (like a), b), i), ii)), put them in "subQuestions": [{"text": "..."}] (strip leading a)/i) labels).',
      'If a question is an MCQ with choices (like (a)... (b)... (c)... (d)...), set "sectionType": "MCQ" (or "Statement MCQ") and put all choices in "options": [{"label": "A", "text": "..."}].',
      'If it is Match the Following, set "sectionType": "Match the Following" and put pairs in "pairs": [{"leftText": "...", "rightText": "..."}].',
      'For Mathematics: format fractions/rational numbers as a/b (e.g. 3/4, -5/7, 2 1/3), powers/squares as ^2 or ^3 (e.g. 5^2, x^2), square roots as √25 or √(3/4), cube roots as ∛27, angles as ∠ABC, triangles as △ABC, and fill-in-the-blanks as _____.',
      'If the image is a ruled "MQ | SQ | Questions." sheet, treat MQ (I, II, III) as Main Section headings, SQ (1, 2, a, b) as question/sub-question numbers, and Questions as the question text/options.',
      'If a section has a Word Bank or passage (e.g. "Word Bank: ..."), put it in "passage" on that section.',
      'Strip trailing "Answer: ______" lines from each question text (keep "_____" blanks inside Fill in the Blanks).',
      'If marks per question are shown in the section heading like "(4 x 1/2 = 2 M)" or "(5 x 1 = 5 M)", set each question "marks" accordingly (e.g. 0.5 or 1).',
      'Also extract metadata if visible at the top of the paper: "examName" (e.g. Formative Assessment - 1/2/3/4, Summative Assessment - 1/2), "className" (e.g. Nursery, LKG A, 1st Standard, 3rd Standard A, 6th Standard), "subject" (e.g. English, Kannada, Hindi, Mathematics, Science, Social, EVS), "maxMarks" (number or null), "duration" (e.g. "1 Hour" or ""), and "instructions" (if any Note/Instructions line is printed). Leave "" or null if not mentioned.',
      'Return ONLY valid JSON with this exact multi-section schema (no markdown fences). If the input has 1 section, put 1 item in "sections"; if it has multiple sections (e.g. A, B, C, D, E, F, G or I, II, III), put ALL of them in "sections":',
      '{"examName":"","className":"","subject":"","maxMarks":null,"duration":"","instructions":"","sections":[{"sectionType":"Short Answer","heading":"Answer the following:","passage":"","questions":[{"text":"Question text","subQuestions":[{"text":"Sub-question text"}],"options":[{"label":"A","text":"opt1"}],"pairs":[{"leftText":"","rightText":""}],"marks":1}]}]}',
      'Strip leading question numbers like "1." or "Q1." from each question text.'
    ].filter(Boolean).join('\n');

    const contentParts = hasImage
      ? [
          { text: promptText },
          { inline_data: { mime_type: mimeType, data: base64Data } }
        ]
      : [
          { text: `${promptText}\n\n--- PASTED QUESTION PAPER TEXT ---\n${pastedText.trim()}` }
        ];

    const gResult = await callGeminiWithFallback(apiKey, {
      contents: [{
        parts: contentParts
      }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json'
      }
    });
    if (!gResult.ok) {
      return res.status(502).json({ status: 'error', message: gResult.error });
    }
    const gJson = gResult.json;
    const rawText = gJson?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    let parsed = null;
    try {
      parsed = JSON.parse(cleaned);
    } catch (parseErr) {
      const lines = cleaned.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      parsed = {
        sections: [{
          sectionType: sectionTypeHint || 'Short Answer',
          heading: '',
          questions: lines.map(t => ({ text: t, subQuestions: [], options: [], pairs: [], marks: 1 }))
        }]
      };
    }

    const normalizeSecType = (rawType, qs) => {
      const t = String(rawType || '').trim();
      const l = t.toLowerCase();
      if (l === 'match' || l.includes('match')) return 'Match the Following';
      if (l === 'fillintheblanks' || l.includes('fill in')) return 'Fill in the Blanks';
      if (l === 'truefalse' || (l.includes('true') && l.includes('false'))) return 'True / False';
      if (l === 'subjective' || l === 'short') return 'Short Answer';
      if (l.includes('statement') && l.includes('mcq')) return 'Statement MCQ';
      if (l.includes('mcq') || l.includes('multiple') || l.includes('choose')) return 'MCQ';
      const exact = supportedTypes.find(st => st.toLowerCase() === l);
      if (exact) return exact;
      if (Array.isArray(qs) && qs.some(q => Array.isArray(q.pairs) && q.pairs.length > 0)) return 'Match the Following';
      if (Array.isArray(qs) && qs.some(q => Array.isArray(q.options) && q.options.length >= 2)) return 'MCQ';
      return t || sectionTypeHint || 'Short Answer';
    };

    const normalizeQuestions = (rawQs) => (Array.isArray(rawQs) ? rawQs : []).map(q => ({
      text: String(q.text || '').replace(/^\d+\s*[.):\-]\s*/, '').trim(),
      subQuestions: Array.isArray(q.subQuestions)
        ? q.subQuestions.map(sq => ({ text: String(sq && sq.text ? sq.text : sq || '').trim() })).filter(sq => sq.text)
        : [],
      options: Array.isArray(q.options)
        ? q.options.map((o, i) => ({
            label: String(o.label || String.fromCharCode(65 + i)).toUpperCase(),
            text: String(o.text || '').trim()
          })).filter(o => o.text)
        : [],
      pairs: Array.isArray(q.pairs)
        ? q.pairs.map(p => ({
            leftText: String(p.leftText ?? p.left ?? '').replace(/^\d+\s*[.):\-]\s*/, '').trim(),
            rightText: String(p.rightText ?? p.right ?? '').trim()
          })).filter(p => p.leftText || p.rightText)
        : [],
      marks: Number(q.marks) > 0 ? Number(q.marks) : 1
    })).filter(q => q.text || q.pairs.length > 0 || q.subQuestions.length > 0);

    const rawSections = Array.isArray(parsed)
      ? parsed
      : (Array.isArray(parsed && parsed.sections)
          ? parsed.sections
          : [{ sectionType: parsed && parsed.sectionType, heading: parsed && parsed.heading, questions: parsed && parsed.questions }]);

    const sections = rawSections.map(s => {
      const qs = normalizeQuestions(s && s.questions);
      return {
        sectionType: normalizeSecType(s && s.sectionType, qs),
        heading: String((s && s.heading) || '').trim(),
        passage: String((s && s.passage) || '').trim(),
        questions: qs
      };
    }).filter(s => s.questions.length > 0);

    const firstSec = sections[0] || { sectionType: sectionTypeHint || 'Short Answer', heading: '', questions: [] };
    return res.json({
      status: 'success',
      engine: 'gemini',
      examName: String((parsed && parsed.examName) || '').trim(),
      className: String((parsed && parsed.className) || '').trim(),
      subject: String((parsed && parsed.subject) || '').trim(),
      maxMarks: (parsed && Number(parsed.maxMarks) > 0) ? Number(parsed.maxMarks) : null,
      duration: String((parsed && parsed.duration) || '').trim(),
      instructions: String((parsed && parsed.instructions) || '').trim(),
      sections,
      sectionType: firstSec.sectionType,
      heading: firstSec.heading,
      questions: firstSec.questions
    });
  } catch (err) {
    res.status(500).json({ status: 'error', message: 'AI scan failed: ' + err.message });
  }
});

app.post('/api/examination/generator/grammar', auth.requireAuth, async (req, res) => {
  try {
    const { instructions, subject, className, sections } = req.body || {};
    if (!Array.isArray(sections) || sections.length === 0) {
      return res.status(400).json({ status: 'error', message: 'Please add at least one section with questions first.' });
    }
    const apiKey = (process.env.GEMINI_API_KEY || process.env['Gemini API Key'] || '').trim();
    if (!apiKey) {
      return res.status(400).json({ status: 'error', message: 'Gemini API Key is not configured on the server.' });
    }

    const compactSections = sections.map((sec, sIdx) => ({
      sIdx,
      heading: String(sec.heading || ''),
      passage: String(sec.passage || ''),
      questions: (sec.questions || []).map((q, qIdx) => ({
        qIdx,
        text: String(q.text || ''),
        subQuestions: (q.subQuestions || []).map(sq => String(sq.text || '')),
        options: (q.options || []).map(o => String(o.text || '')),
        pairs: (q.pairs || []).map(p => ({ leftText: String(p.leftText || ''), rightText: String(p.rightText || '') }))
      }))
    }));

    const promptText = [
      'You are an expert school editor proofreading an exam question paper.',
      subject ? `Subject: ${subject}.` : '',
      className ? `Class: ${className}.` : '',
      'Fix spelling, grammar, capitalization, and punctuation errors in instructions, section headings, passages, questions, subQuestions, options, and pairs.',
      'Rules:',
      '1. Keep the exact meaning, language/script (English, Kannada, Hindi), and array lengths/order identical.',
      '2. Do NOT alter intentional _____ fill-in-the-blank underscores, math numbers, fractions (3/4), roots (√25), powers (^2), or geometry symbols (∠ABC, △ABC).',
      '3. For Re-arrange Letters / Jumbled Words sections, do NOT unscramble the jumbled letters.',
      'Return ONLY valid JSON with the exact same structure plus "changesCount" (integer):',
      '{"instructions":"...","changesCount":0,"sections":[{"sIdx":0,"heading":"...","passage":"...","questions":[{"qIdx":0,"text":"...","subQuestions":["..."],"options":["..."],"pairs":[{"leftText":"...","rightText":"..."}]}]}]}',
      '\nInput JSON:\n' + JSON.stringify({ instructions: String(instructions || ''), sections: compactSections })
    ].filter(Boolean).join('\n');

    const gResult = await callGeminiWithFallback(apiKey, {
      contents: [{ parts: [{ text: promptText }] }],
      generationConfig: { temperature: 0.1, responseMimeType: 'application/json' }
    });
    if (!gResult.ok) {
      return res.status(502).json({ status: 'error', message: gResult.error });
    }
    const gJson = gResult.json;
    const rawText = gJson?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    const parsed = JSON.parse(cleaned);
    return res.json({
      status: 'success',
      instructions: parsed.instructions != null ? String(parsed.instructions) : String(instructions || ''),
      changesCount: Number(parsed.changesCount) || 0,
      sections: Array.isArray(parsed.sections) ? parsed.sections : []
    });
  } catch (err) {
    res.status(500).json({ status: 'error', message: 'Grammar check failed: ' + err.message });
  }
});

function numberToEnglishWords(n) {
  const num = Math.floor(Math.abs(Number(n) || 0));
  if (num === 0) return 'Zero';
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Thirteen', 'Eighteen', 'Nineteen'];
  ones[17] = 'Seventeen';
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const twoDigit = (x) => (x < 20 ? ones[x] : `${tens[Math.floor(x / 10)]}${x % 10 ? '-' + ones[x % 10].toLowerCase() : ''}`);
  if (num < 100) return twoDigit(num);
  if (num < 1000) {
    const h = ones[Math.floor(num / 100)] + ' Hundred';
    const rem = num % 100;
    return rem ? `${h} ${twoDigit(rem).toLowerCase()}` : h;
  }
  const th = twoDigit(Math.floor(num / 1000)) + ' Thousand';
  const rem = num % 1000;
  if (!rem) return th;
  const hPart = Math.floor(rem / 100) ? `${ones[Math.floor(rem / 100)]} Hundred ` : '';
  const dPart = (rem % 100) ? twoDigit(rem % 100) : '';
  return `${th} ${(hPart + dPart).trim().toLowerCase()}`;
}

function buildPictureSvgDataUrl(kind, paramA = 3, paramB = 0) {
  const iconSvg = (shape, x, y) => {
    if (shape === 'apple') {
      return `<g transform="translate(${x},${y})"><path d="M12 6 C12 2, 16 1, 17 4" stroke="#15803d" stroke-width="2" fill="none"/><ellipse cx="14" cy="4" rx="3" ry="1.6" fill="#22c55e" transform="rotate(-20 14 4)"/><path d="M12 7 C7 6, 4 10, 5 15 C6 20, 9 22, 12 20 C15 22, 18 20, 19 15 C20 10, 17 6, 12 7 Z" fill="#ef4444" stroke="#991b1b" stroke-width="1.2"/></g>`;
    }
    if (shape === 'star') {
      return `<polygon transform="translate(${x},${y})" points="12,2 15,9 22,9 16.5,13.5 18.5,21 12,16.5 5.5,21 7.5,13.5 2,9 9,9" fill="#facc15" stroke="#b45309" stroke-width="1.2"/>`;
    }
    if (shape === 'ball') {
      return `<g transform="translate(${x},${y})"><circle cx="12" cy="12" r="9.5" fill="#3b82f6" stroke="#1e3a8a" stroke-width="1.3"/><path d="M5 8 Q12 12 19 8 M5 16 Q12 12 19 16" stroke="#ffffff" stroke-width="1.3" fill="none"/></g>`;
    }
    if (shape === 'flower') {
      return `<g transform="translate(${x},${y})"><circle cx="12" cy="6" r="4" fill="#f472b6"/><circle cx="18" cy="11" r="4" fill="#f472b6"/><circle cx="15" cy="17" r="4" fill="#f472b6"/><circle cx="9" cy="17" r="4" fill="#f472b6"/><circle cx="6" cy="11" r="4" fill="#f472b6"/><circle cx="12" cy="12" r="3.5" fill="#facc15" stroke="#ca8a04" stroke-width="1"/></g>`;
    }
    if (shape === 'heart') {
      return `<path transform="translate(${x},${y})" d="M12 20 C12 20 3 14 3 8.5 C3 5.5 5.5 3.5 8 3.5 C9.8 3.5 11.2 4.6 12 6 C12.8 4.6 14.2 3.5 16 3.5 C18.5 3.5 21 5.5 21 8.5 C21 14 12 20 12 20 Z" fill="#f43f5e" stroke="#9f1239" stroke-width="1.2"/>`;
    }
    if (shape === 'pencil') {
      return `<g transform="translate(${x},${y}) rotate(-30 12 12)"><rect x="9" y="4" width="6" height="14" fill="#fbbf24" stroke="#92400e" stroke-width="1"/><polygon points="9,18 15,18 12,23" fill="#fde68a" stroke="#92400e" stroke-width="1"/><rect x="9" y="2" width="6" height="3" fill="#f472b6"/></g>`;
    }
    return `<g transform="translate(${x},${y})"><rect x="3" y="4" width="18" height="16" rx="3" fill="#10b981" stroke="#065f46" stroke-width="1.2"/></g>`;
  };

  let inner = '';
  let label = '';
  if (kind === 'count') {
    const shapes = ['apple', 'star', 'ball', 'flower', 'heart', 'pencil'];
    const sh = shapes[paramB % shapes.length];
    const cnt = Math.max(1, Math.min(10, paramA));
    for (let i = 0; i < cnt; i++) {
      const col = i % 5;
      const row = Math.floor(i / 5);
      inner += iconSvg(sh, 10 + col * 28, (cnt > 5 ? 10 : 24) + row * 28);
    }
    label = `Count the ${sh}s`;
  } else if (kind === 'pic_add') {
    const a = Math.max(1, Math.min(5, paramA));
    const b = Math.max(1, Math.min(5, paramB));
    for (let i = 0; i < a; i++) inner += iconSvg('apple', 6 + (i % 3) * 22, 12 + Math.floor(i / 3) * 24);
    inner += `<text x="74" y="38" font-family="Arial,sans-serif" font-size="20" font-weight="bold" fill="#0f172a">+</text>`;
    for (let j = 0; j < b; j++) inner += iconSvg('apple', 92 + (j % 3) * 22, 12 + Math.floor(j / 3) * 24);
    label = `${a} + ${b} = __`;
  } else if (kind === 'pic_sub') {
    const total = Math.max(3, Math.min(8, paramA));
    const take = Math.max(1, Math.min(total - 1, paramB));
    for (let i = 0; i < total; i++) {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const sx = 18 + col * 32;
      const sy = (total > 4 ? 10 : 24) + row * 28;
      inner += iconSvg('star', sx, sy);
      if (i >= total - take) {
        inner += `<line x1="${sx + 2}" y1="${sy + 2}" x2="${sx + 22}" y2="${sy + 22}" stroke="#dc2626" stroke-width="2.5"/>`;
        inner += `<line x1="${sx + 22}" y1="${sy + 2}" x2="${sx + 2}" y2="${sy + 22}" stroke="#dc2626" stroke-width="2.5"/>`;
      }
    }
    label = `${total} - ${take} = __`;
  } else if (kind === 'compare_pic') {
    const a = Math.max(1, Math.min(5, paramA));
    const b = Math.max(1, Math.min(5, paramB));
    for (let i = 0; i < a; i++) inner += iconSvg('heart', 6 + (i % 2) * 24, 10 + Math.floor(i / 2) * 22);
    inner += `<rect x="68" y="25" width="22" height="22" rx="4" fill="#f8fafc" stroke="#0f172a" stroke-width="1.5"/>`;
    for (let j = 0; j < b; j++) inner += iconSvg('heart', 102 + (j % 2) * 24, 10 + Math.floor(j / 2) * 22);
    label = 'Put <, >, or =';
  } else if (kind === 'shape') {
    const shapeDefs = [
      { svg: `<circle cx="80" cy="36" r="24" fill="#dbeafe" stroke="#1d4ed8" stroke-width="2.5"/>` },
      { svg: `<polygon points="80,10 108,60 52,60" fill="#fef3c7" stroke="#b45309" stroke-width="2.5"/>` },
      { svg: `<rect x="56" y="12" width="48" height="48" fill="#dcfce7" stroke="#15803d" stroke-width="2.5"/>` },
      { svg: `<rect x="38" y="18" width="84" height="36" fill="#fce7f3" stroke="#be185d" stroke-width="2.5"/>` },
      { svg: `<ellipse cx="80" cy="36" rx="34" ry="20" fill="#ede9fe" stroke="#6d28d9" stroke-width="2.5"/>` },
      { svg: `<polygon points="80,8 106,36 80,64 54,36" fill="#ffedd5" stroke="#c2410c" stroke-width="2.5"/>` },
      { svg: `<polygon points="80,10 106,28 96,58 64,58 54,28" fill="#cffafe" stroke="#0e7490" stroke-width="2.5"/>` }
    ];
    const picked = shapeDefs[paramA % shapeDefs.length];
    inner = picked.svg;
    label = 'Name this shape';
  } else if (kind === 'clock') {
    const hr = (paramA % 12) || 12;
    const mins = [0, 15, 30, 45];
    const min = mins[paramB % mins.length];
    const hrAngle = ((hr % 12) + min / 60) * 30 - 90;
    const minAngle = min * 6 - 90;
    const hx = 80 + Math.cos(hrAngle * Math.PI / 180) * 14;
    const hy = 38 + Math.sin(hrAngle * Math.PI / 180) * 14;
    const mx = 80 + Math.cos(minAngle * Math.PI / 180) * 21;
    const my = 38 + Math.sin(minAngle * Math.PI / 180) * 21;
    inner = `<circle cx="80" cy="38" r="26" fill="#ffffff" stroke="#0f172a" stroke-width="2"/>` +
      `<text x="75" y="20" font-size="7" font-family="Arial" font-weight="bold">12</text>` +
      `<text x="98" y="40" font-size="7" font-family="Arial" font-weight="bold">3</text>` +
      `<text x="77" y="60" font-size="7" font-family="Arial" font-weight="bold">6</text>` +
      `<text x="58" y="40" font-size="7" font-family="Arial" font-weight="bold">9</text>` +
      `<line x1="80" y1="38" x2="${hx.toFixed(1)}" y2="${hy.toFixed(1)}" stroke="#0f172a" stroke-width="2.4" stroke-linecap="round"/>` +
      `<line x1="80" y1="38" x2="${mx.toFixed(1)}" y2="${my.toFixed(1)}" stroke="#dc2626" stroke-width="1.6" stroke-linecap="round"/>` +
      `<circle cx="80" cy="38" r="2.2" fill="#0f172a"/>`;
    label = 'Write the time';
  } else if (kind === 'money') {
    const coins = Array.isArray(paramA) ? paramA : [5, 2, 1];
    coins.slice(0, 4).forEach((val, idx) => {
      const cx = 28 + idx * 34;
      inner += `<circle cx="${cx}" cy="36" r="14" fill="#fef08a" stroke="#b45309" stroke-width="1.8"/>`;
      inner += `<text x="${cx}" y="40" text-anchor="middle" font-family="Arial" font-size="10" font-weight="bold" fill="#78350f">₹${val}</text>`;
    });
    label = 'Total Rupees = ₹__';
  } else if (kind === 'tally') {
    const cnt = Math.max(1, Math.min(12, paramA));
    let x = 22;
    for (let i = 0; i < cnt; i++) {
      const mod = i % 5;
      if (mod < 4) {
        inner += `<line x1="${x}" y1="20" x2="${x}" y2="54" stroke="#0f172a" stroke-width="2.4" stroke-linecap="round"/>`;
        x += 8;
      } else {
        inner += `<line x1="${x - 34}" y1="52" x2="${x - 2}" y2="22" stroke="#dc2626" stroke-width="2.4" stroke-linecap="round"/>`;
        x += 14;
      }
    }
    label = 'Count tally marks';
  } else if (kind === 'pattern') {
    const patA = iconSvg('ball', 10, 22);
    const patB = iconSvg('star', 36, 22);
    const patC = iconSvg('ball', 62, 22);
    const patD = iconSvg('star', 88, 22);
    const patE = iconSvg('ball', 114, 22);
    inner = `${patA}${patB}${patC}${patD}${patE}<text x="142" y="40" font-family="Arial" font-size="16" font-weight="bold" fill="#dc2626">?</text>`;
    label = 'What comes next?';
  } else if (kind === 'ruler') {
    const cm = Math.max(2, Math.min(8, paramA));
    inner += `<rect x="18" y="20" width="${cm * 14}" height="10" rx="2" fill="#3b82f6" stroke="#1e3a8a" stroke-width="1.2"/>`;
    inner += `<rect x="14" y="38" width="132" height="22" fill="#fef3c7" stroke="#92400e" stroke-width="1.2"/>`;
    for (let t = 0; t <= 9; t++) {
      const tx = 18 + t * 14;
      inner += `<line x1="${tx}" y1="38" x2="${tx}" y2="46" stroke="#0f172a" stroke-width="1.2"/>`;
      inner += `<text x="${tx}" y="56" text-anchor="middle" font-family="Arial" font-size="7.5" font-weight="bold">${t}</text>`;
    }
    label = 'Length = __ cm';
  } else if (kind === 'perimeter') {
    const l = Math.max(3, Math.min(12, paramA));
    const w = Math.max(2, Math.min(9, paramB || 4));
    inner += `<rect x="40" y="16" width="80" height="40" fill="#ecfdf5" stroke="#047857" stroke-width="2"/>`;
    inner += `<text x="80" y="12" text-anchor="middle" font-family="Arial" font-size="9" font-weight="bold">${l} cm</text>`;
    inner += `<text x="126" y="40" font-family="Arial" font-size="9" font-weight="bold">${w} cm</text>`;
    label = 'Perimeter = __ cm';
  } else if (kind === 'angle') {
    const types = [
      { deg: 45, name: 'Acute' },
      { deg: 90, name: 'Right' },
      { deg: 130, name: 'Obtuse' },
      { deg: 180, name: 'Straight' }
    ];
    const picked = types[paramA % types.length];
    const rad = (-picked.deg * Math.PI) / 180;
    const x2 = 75 + Math.cos(rad) * 34;
    const y2 = 56 + Math.sin(rad) * 34;
    inner += `<line x1="75" y1="56" x2="115" y2="56" stroke="#0f172a" stroke-width="2.4" stroke-linecap="round"/>`;
    inner += `<line x1="75" y1="56" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#2563eb" stroke-width="2.4" stroke-linecap="round"/>`;
    inner += `<circle cx="75" cy="56" r="2.5" fill="#0f172a"/>`;
    label = 'Name the angle';
  } else if (kind === 'place_blocks') {
    const tens = Math.max(1, Math.min(5, Number(paramA) || 2));
    const ones = Math.max(1, Math.min(9, Number(paramB) || 3));
    for (let t = 0; t < tens; t++) {
      const rx = 14 + t * 14;
      inner += `<rect x="${rx}" y="12" width="10" height="50" rx="1.5" fill="#bfdbfe" stroke="#1d4ed8" stroke-width="1.3"/>`;
      for (let seg = 1; seg < 5; seg++) {
        inner += `<line x1="${rx}" y1="${12 + seg * 10}" x2="${rx + 10}" y2="${12 + seg * 10}" stroke="#1d4ed8" stroke-width="0.8"/>`;
      }
    }
    for (let o = 0; o < ones; o++) {
      const ox = 94 + (o % 3) * 16;
      const oy = 18 + Math.floor(o / 3) * 16;
      inner += `<rect x="${ox}" y="${oy}" width="11" height="11" rx="1.5" fill="#fde68a" stroke="#b45309" stroke-width="1.3"/>`;
    }
    label = 'Tens & Ones = __';
  } else if (kind === 'symmetry') {
    const symMode = Number(paramA) % 4;
    if (symMode === 0) {
      inner += `<polygon points="80,12 110,60 50,60" fill="#dcfce7" stroke="#15803d" stroke-width="2"/>`;
      inner += `<line x1="80" y1="8" x2="80" y2="66" stroke="#dc2626" stroke-width="1.8" stroke-dasharray="4 3"/>`;
    } else if (symMode === 1) {
      inner += `<rect x="44" y="16" width="72" height="40" fill="#dbeafe" stroke="#1d4ed8" stroke-width="2"/>`;
      inner += `<line x1="80" y1="10" x2="80" y2="62" stroke="#dc2626" stroke-width="1.8" stroke-dasharray="4 3"/>`;
    } else if (symMode === 2) {
      inner += `<polygon points="48,14 112,26 100,60 56,56" fill="#fee2e2" stroke="#b91c1c" stroke-width="2"/>`;
      inner += `<line x1="80" y1="8" x2="80" y2="64" stroke="#dc2626" stroke-width="1.8" stroke-dasharray="4 3"/>`;
    } else {
      inner += `<circle cx="80" cy="37" r="24" fill="#ede9fe" stroke="#6d28d9" stroke-width="2"/>`;
      inner += `<line x1="48" y1="37" x2="112" y2="37" stroke="#dc2626" stroke-width="1.8" stroke-dasharray="4 3"/>`;
    }
    label = 'Symmetrical? (Y/N)';
  } else {
    // fraction pie
    const den = Math.max(2, Math.min(6, paramB || 4));
    const num = Math.max(1, Math.min(den - 1, paramA || 1));
    const cx = 80, cy = 36, r = 24;
    let slices = '';
    for (let s = 0; s < den; s++) {
      const a1 = (s / den) * Math.PI * 2 - Math.PI / 2;
      const a2 = ((s + 1) / den) * Math.PI * 2 - Math.PI / 2;
      const x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
      const x2 = cx + r * Math.cos(a2), y2 = cy + r * Math.sin(a2);
      const large = (1 / den) > 0.5 ? 1 : 0;
      const fill = s < num ? '#f59e0b' : '#ffffff';
      slices += `<path d="M${cx},${cy} L${x1.toFixed(1)},${y1.toFixed(1)} A${r},${r} 0 ${large},1 ${x2.toFixed(1)},${y2.toFixed(1)} Z" fill="${fill}" stroke="#0f172a" stroke-width="1.4"/>`;
    }
    inner = slices;
    label = 'Shaded fraction?';
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="92" viewBox="0 0 160 92">` +
    `<rect x="1" y="1" width="158" height="90" rx="8" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>` +
    inner +
    `<text x="80" y="84" text-anchor="middle" font-family="Arial,sans-serif" font-size="10" font-weight="bold" fill="#334155">${label}</text>` +
    `</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

function getGradeThinkingProfile(className, difficulty, thinkingLevel) {
  const c = String(className || '').toLowerCase();
  const tl = String(thinkingLevel || 'Application').toLowerCase();
  const diff = String(difficulty || 'Medium').toLowerCase();

  let gradeNum = 3;
  if (c.includes('nursery')) gradeNum = -2;
  else if (c.includes('lkg')) gradeNum = -1;
  else if (c.includes('ukg')) gradeNum = 0;
  else {
    const m = c.match(/(\d+)/);
    if (m) gradeNum = parseInt(m[1], 10);
  }

  let minNum = 10, maxNum = 199, mulMaxA = 20, mulMaxB = 9, divMaxDivisor = 9, divMaxQuotient = 15;
  let pedagogyNote = 'Grade-level standard problems.';

  if (gradeNum <= -2) {
    minNum = 1; maxNum = 9; mulMaxA = 5; mulMaxB = 2; divMaxDivisor = 2; divMaxQuotient = 4;
    pedagogyNote = 'Nursery level: very simple single-digit counting (1 to 9), recognition, and concrete picture-like numbers. Avoid multi-digit, borrowing, or complex division.';
  } else if (gradeNum === -1) {
    minNum = 1; maxNum = 15; mulMaxA = 6; mulMaxB = 3; divMaxDivisor = 2; divMaxQuotient = 5;
    pedagogyNote = 'LKG level: numbers 1 to 20, single-digit addition/subtraction without carryover, simple number comparisons.';
  } else if (gradeNum === 0) {
    minNum = 1; maxNum = 49; mulMaxA = 9; mulMaxB = 5; divMaxDivisor = 3; divMaxQuotient = 6;
    pedagogyNote = 'UKG level: numbers 1 to 50, 1-digit and easy 2-digit addition/subtraction without borrowing, before/after/between.';
  } else if (gradeNum === 1) {
    minNum = 10; maxNum = 99; mulMaxA = 10; mulMaxB = 5; divMaxDivisor = 4; divMaxQuotient = 8;
    pedagogyNote = 'Class 1 level: 1-digit and 2-digit numbers up to 99, simple addition/subtraction, skip counting, and short 1-step daily-life word problems.';
  } else if (gradeNum === 2) {
    minNum = 12; maxNum = 299; mulMaxA = 15; mulMaxB = 9; divMaxDivisor = 5; divMaxQuotient = 12;
    pedagogyNote = 'Class 2 level: 2-digit and 3-digit addition/subtraction (with carryover/borrowing), multiplication tables 2-10, basic equal-sharing division, place value.';
  } else if (gradeNum === 3) {
    minNum = 25; maxNum = 999; mulMaxA = 99; mulMaxB = 9; divMaxDivisor = 9; divMaxQuotient = 25;
    pedagogyNote = 'Class 3 level: 3-digit addition/subtraction, 2-digit x 1-digit multiplication, basic long division, simple fractions, time & money problems.';
  } else if (gradeNum === 4) {
    minNum = 100; maxNum = 4999; mulMaxA = 250; mulMaxB = 19; divMaxDivisor = 12; divMaxQuotient = 40;
    pedagogyNote = 'Class 4 level: 4-digit operations, 3-digit x 2-digit multiplication, 3-digit division, factors/multiples, fractions, and 2-step word problems.';
  } else {
    minNum = 150; maxNum = 9999; mulMaxA = 499; mulMaxB = 25; divMaxDivisor = 18; divMaxQuotient = 65;
    pedagogyNote = `Class ${gradeNum}+ level: multi-digit operations, decimals/percentages, multi-step reasoning, and analytical problem solving.`;
  }

  if (tl.includes('foundational') || tl.includes('remember') || diff === 'easy') {
    maxNum = Math.max(minNum + 5, Math.round(maxNum * 0.55));
    pedagogyNote += ' Thinking Level: Foundational (Remember & Understand) — clear, direct, confidence-building questions.';
  } else if (tl.includes('analytical') || tl.includes('hots') || tl.includes('reason') || diff === 'challenging') {
    maxNum = Math.round(maxNum * 1.4);
    pedagogyNote += ' Thinking Level: Analytical / HOTS (Think & Reason) — multi-step logic, missing digits, tricky comparisons, and reasoning word problems.';
  } else {
    pedagogyNote += ' Thinking Level: Application (Apply & Solve) — real-world application and standard multi-concept practice.';
  }

  return { gradeNum, minNum, maxNum, mulMaxA, mulMaxB, divMaxDivisor, divMaxQuotient, pedagogyNote };
}

function buildDeterministicMathsWorksheet({ className, topic, difficulty, thinkingLevel, count, formats, sumStyles, includeHots }) {
  const n = Math.max(1, Math.min(500, Number(count) || 12));
  const prof = getGradeThinkingProfile(className, difficulty, thinkingLevel);
  const { minNum, maxNum, mulMaxA, mulMaxB, divMaxDivisor, divMaxQuotient } = prof;
  const rnd = (lo, hi) => Math.floor(Math.random() * (hi - lo + 1)) + lo;
  const topicLower = String(topic || '').toLowerCase();
  const isHots = Boolean(includeHots) || String(thinkingLevel || '').toLowerCase().includes('analytical') || String(thinkingLevel || '').toLowerCase().includes('hots') || String(difficulty || '').toLowerCase() === 'challenging';
  const isMoneyTime = /money|time|rupee|clock|measure|cm|kg|litre/.test(topicLower);
  const isFraction = /fraction|decimal|half|quarter|part/.test(topicLower);
  const isPlaceValue = /place\s*value|expand|tens|ones|hundred|compar/.test(topicLower);
  const isMulDiv = /multipl|table|divis|shar|factor/.test(topicLower);
  const isSub = /subtract|borrow|diff|left/.test(topicLower);

  const styles = Array.isArray(sumStyles) && sumStyles.length > 0 ? sumStyles : ['vertical'];
  const expanded = [];
  (Array.isArray(formats) && formats.length > 0 ? formats : ['add', 'sub', 'fill', 'mcq', 'word']).forEach(f => {
    if (f === 'add' || f === 'sub' || f === 'mul' || f === 'div' || f === 'division') {
      const opKey = f === 'division' ? 'div' : f;
      if (styles.includes('vertical')) expanded.push(`${opKey}_vert`);
      if (styles.includes('horizontal')) expanded.push(`${opKey}_horiz`);
    } else {
      expanded.push(f);
    }
  });
  const chosen = expanded.length > 0 ? expanded : ['add_vert', 'fill', 'mcq', 'word'];
  const effectiveN = Math.max(n, chosen.length);
  const baseCount = Math.floor(effectiveN / chosen.length);
  const remCount = effectiveN % chosen.length;
  const countFor = (fmt) => {
    const idx = chosen.indexOf(fmt);
    if (idx === -1) return 0;
    return baseCount + (idx < remCount ? 1 : 0);
  };
  const sections = [];
  const answerKey = [];

  const addArithOp = (key, opSym, secTypeVert, secTypeHoriz, headVert, headHoriz, isMul, isSub, isDiv) => {
    const vCnt = countFor(`${key}_vert`);
    if (vCnt > 0) {
      const qs = [];
      for (let i = 0; i < vCnt; i++) {
        if (isDiv) {
          const divisor = rnd(2, divMaxDivisor);
          const quotient = rnd(2, divMaxQuotient);
          const dividend = divisor * quotient;
          qs.push({ leftText: String(divisor), text: String(dividend), marks: 1 });
          answerKey.push(`Division (${i + 1}): ${dividend} ÷ ${divisor} = ${quotient}`);
        } else {
          let a = isMul ? rnd(2, mulMaxA) : rnd(minNum, maxNum);
          let b = isMul ? rnd(2, mulMaxB) : rnd(minNum, maxNum);
          if (isSub && b > a) { const t = a; a = b; b = t; }
          qs.push({ text: `${a}\n${b}`, marks: 1 });
          const ans = isSub ? (a - b) : (isMul ? (a * b) : (a + b));
          answerKey.push(`${secTypeVert} (${i + 1}): ${a} ${opSym} ${b} = ${ans}`);
        }
      }
      sections.push({ sectionType: secTypeVert, heading: headVert, mathOp: opSym, gridCols: 4, marksEach: 1, questions: qs });
    }
    const hCnt = countFor(`${key}_horiz`);
    if (hCnt > 0) {
      const qs = [];
      for (let i = 0; i < hCnt; i++) {
        if (isDiv) {
          const divisor = rnd(2, divMaxDivisor);
          const quotient = rnd(2, divMaxQuotient);
          const dividend = divisor * quotient;
          qs.push({ text: `${dividend} ÷ ${divisor}`, marks: 1 });
          answerKey.push(`Division (${i + 1}): ${dividend} ÷ ${divisor} = ${quotient}`);
        } else {
          let a = isMul ? rnd(2, mulMaxA) : rnd(minNum, maxNum);
          let b = isMul ? rnd(2, mulMaxB) : rnd(minNum, maxNum);
          if (isSub && b > a) { const t = a; a = b; b = t; }
          qs.push({ text: `${a} ${opSym} ${b}`, marks: 1 });
          const ans = isSub ? (a - b) : (isMul ? (a * b) : (a + b));
          answerKey.push(`${secTypeHoriz} (${i + 1}): ${a} ${opSym} ${b} = ${ans}`);
        }
      }
      sections.push({ sectionType: secTypeHoriz, heading: headHoriz, mathOp: opSym, gridCols: 4, marksEach: 1, questions: qs });
    }
  };

  addArithOp('add', '+', 'Addition', 'Horizontal Addition', 'Add the following (Vertical):', 'Add the following (Horizontal):', false, false, false);
  addArithOp('sub', '–', 'Subtraction', 'Horizontal Subtraction', 'Subtract the following (Vertical):', 'Subtract the following (Horizontal):', false, true, false);
  addArithOp('mul', '×', 'Multiplication', 'Horizontal Multiplication', 'Multiply the following (Vertical):', 'Multiply the following (Horizontal):', true, false, false);
  addArithOp('div', '÷', 'Long Division', 'Horizontal Division', 'Divide the following (Long Division):', 'Divide the following (Horizontal):', false, false, true);

  if (countFor('compare') > 0) {
    const cnt = countFor('compare');
    const qs = [];
    for (let i = 0; i < cnt; i++) {
      const a = rnd(minNum, maxNum);
      const b = rnd(minNum, maxNum);
      qs.push({ leftText: String(a), rightText: String(b), text: `${a} [ ] ${b}`, marks: 1 });
      answerKey.push(`Compare (${i + 1}): ${a} ${a > b ? '>' : (a < b ? '<' : '=')} ${b}`);
    }
    sections.push({
      sectionType: 'Greater / Less than',
      heading: 'Compare the numbers using >, <, or = :',
      marksEach: 1,
      questions: qs
    });
  }

  if (countFor('fill') > 0) {
    const cnt = countFor('fill');
    const qs = [];
    const seenFill = new Set();
    const buildFillItem = (idx) => {
      if (isFraction && prof.gradeNum >= 2) {
        const dens = [2, 3, 4, 5, 6];
        const d = dens[idx % dens.length];
        const nPart = rnd(1, d - 1);
        if (idx % 3 === 0) {
          const mult = rnd(2, 6);
          const whole = d * mult;
          return { text: `1/${d} of ${whole} = __`, ans: String(mult) };
        }
        if (idx % 3 === 1) {
          return { text: `${nPart}/${d} + __/${d} = 1 whole`, ans: String(d - nPart) };
        }
        return { text: `In ${nPart}/${d}, the denominator is __`, ans: String(d) };
      }
      if (isMoneyTime && prof.gradeNum >= 1) {
        const bank = [
          () => { const h = rnd(2, 6); return { text: `${h} hours = __ minutes`, ans: String(h * 60) }; },
          () => { const c = rnd(2, 9); return { text: `${c} coins of ₹5 = ₹__`, ans: String(c * 5) }; },
          () => { const m = rnd(2, 8); return { text: `${m} m = __ cm`, ans: String(m * 100) }; },
          () => { const r = rnd(15, 45); return { text: `₹50 - ₹${r} = ₹__`, ans: String(50 - r) }; },
          () => ({ text: `1 day = __ hours`, ans: '24' }),
          () => ({ text: `1 kilogram = __ grams`, ans: '1000' })
        ];
        return bank[idx % bank.length]();
      }
      if (isPlaceValue && prof.gradeNum >= 1) {
        const val = rnd(Math.max(12, minNum), Math.min(maxNum, 999));
        const t = Math.floor((val % 100) / 10);
        const o = val % 10;
        const h = Math.floor(val / 100);
        if (h > 0 && idx % 3 === 0) return { text: `${h} hundreds + ${t} tens + ${o} ones = __`, ans: String(val) };
        if (idx % 3 === 1) return { text: `In ${val}, the digit ${t} is in the __ place`, ans: 'tens' };
        return { text: `${val} = ${Math.floor(val / 10) * 10} + __`, ans: String(o) };
      }
      if (isMulDiv && prof.gradeNum >= 2) {
        const a = rnd(2, Math.min(12, mulMaxB));
        const b = rnd(2, 10);
        if (idx % 3 === 0) return { text: `${a} × __ = ${a * b}`, ans: String(b) };
        if (idx % 3 === 1) return { text: `${a * b} ÷ ${a} = __`, ans: String(b) };
        return { text: `${a} × 0 = __`, ans: '0' };
      }
      if (isSub || (!isHots && idx % 4 === 1)) {
        const a = rnd(Math.max(2, minNum), Math.min(maxNum, 120));
        const b = rnd(1, Math.min(a - 1, 45));
        return { text: `${a} - __ = ${a - b}`, ans: String(b) };
      }
      if (isHots && prof.gradeNum >= 2 && idx % 3 === 0) {
        const a = rnd(10, Math.min(maxNum, 80));
        const b = rnd(5, 30);
        const c = rnd(3, 18);
        return { text: `(${a} + ${b}) - __ = ${a + b - c}`, ans: String(c) };
      }
      if (prof.gradeNum <= 0) {
        const a = rnd(1, 10);
        const b = rnd(1, 8);
        return { text: `${a} + __ = ${a + b}`, ans: String(b) };
      }
      const a = rnd(Math.max(5, minNum), Math.min(maxNum, 150));
      const b = rnd(3, Math.min(45, Math.max(8, Math.floor(maxNum / 3))));
      if (idx % 4 === 2) return { text: `10 more than ${a} is __`, ans: String(a + 10) };
      if (idx % 4 === 3 && prof.gradeNum >= 2) return { text: `Double of ${b} is __`, ans: String(b * 2) };
      return { text: `${a} + __ = ${a + b}`, ans: String(b) };
    };
    for (let i = 0; i < cnt; i++) {
      let item = buildFillItem(i);
      let tries = 0;
      while (seenFill.has(item.text) && tries < 6) {
        item = buildFillItem(i + tries + 1);
        tries++;
      }
      seenFill.add(item.text);
      qs.push({ text: item.text, marks: 1 });
      answerKey.push(`Fill (${i + 1}): ${item.ans}`);
    }
    sections.push({
      sectionType: 'Fill in the Blanks',
      heading: 'Fill in the blanks:',
      gridCols: 1,
      marksEach: 1,
      questions: qs
    });
  }

  if (countFor('mcq') > 0) {
    const cnt = countFor('mcq');
    const qs = [];
    const seenMcq = new Set();
    const makeUniqueOpts = (ans, candidates) => {
      const set = [String(ans)];
      for (const c of candidates) {
        const s = String(c);
        if (s && !set.includes(s)) set.push(s);
        if (set.length === 4) break;
      }
      let extra = 1;
      while (set.length < 4) {
        const nVal = Number(ans);
        const cand = Number.isFinite(nVal) ? String(Math.max(0, nVal + extra)) : `Option ${extra}`;
        if (!set.includes(cand)) set.push(cand);
        extra++;
      }
      return set.sort(() => Math.random() - 0.5);
    };
    const buildMcqItem = (idx) => {
      if (isFraction && prof.gradeNum >= 2) {
        const d = [2, 3, 4, 5][idx % 4];
        const whole = d * rnd(3, 8);
        const ans = whole / d;
        return {
          text: `What is 1/${d} of ${whole}?`,
          ans: String(ans),
          opts: makeUniqueOpts(ans, [ans + 2, Math.max(1, ans - 1), whole - ans])
        };
      }
      if (isMoneyTime && prof.gradeNum >= 1) {
        if (idx % 3 === 0) {
          const coins = rnd(3, 8);
          const ans = coins * 5;
          return { text: `How much do ${coins} coins of ₹5 make?`, ans: `₹${ans}`, opts: makeUniqueOpts(`₹${ans}`, [`₹${ans + 5}`, `₹${Math.max(5, ans - 5)}`, `₹${coins * 10}`]) };
        }
        if (idx % 3 === 1) {
          const h = rnd(2, 5);
          const ans = h * 60;
          return { text: `How many minutes are there in ${h} hours?`, ans: `${ans} min`, opts: makeUniqueOpts(`${ans} min`, [`${ans - 30} min`, `${ans + 60} min`, `${h * 100} min`]) };
        }
        const paid = 100;
        const cost = rnd(25, 75);
        const ans = paid - cost;
        return { text: `Riya buys a book for ₹${cost} and pays ₹100. How much change does she get?`, ans: `₹${ans}`, opts: makeUniqueOpts(`₹${ans}`, [`₹${ans + 10}`, `₹${Math.max(1, ans - 5)}`, `₹${cost}`]) };
      }
      if (isPlaceValue && prof.gradeNum >= 1) {
        const h = rnd(1, 8), t = rnd(1, 9), o = rnd(1, 9);
        const num = prof.gradeNum >= 2 ? (h * 100 + t * 10 + o) : (t * 10 + o);
        const ans = prof.gradeNum >= 2 ? t * 10 : t * 10;
        return {
          text: `What is the place value of ${t} in ${num}?`,
          ans: String(ans),
          opts: makeUniqueOpts(ans, [t, t * 100, o])
        };
      }
      if (isMulDiv && prof.gradeNum >= 2) {
        const a = rnd(3, Math.min(12, mulMaxB));
        const b = rnd(3, 12);
        if (idx % 2 === 0) {
          const ans = a * b;
          return { text: `What is the product of ${a} and ${b}?`, ans: String(ans), opts: makeUniqueOpts(ans, [ans + a, Math.max(1, ans - b), a + b]) };
        }
        const ans = b;
        return { text: `What is ${a * b} ÷ ${a}?`, ans: String(ans), opts: makeUniqueOpts(ans, [ans + 1, Math.max(1, ans - 1), a]) };
      }
      if (isHots && idx % 3 === 0 && prof.gradeNum >= 2) {
        const x = rnd(8, 25);
        const ans = x;
        return {
          text: `I am a number. Double of me plus 4 equals ${2 * x + 4}. Who am I?`,
          ans: String(ans),
          opts: makeUniqueOpts(ans, [ans + 2, Math.max(1, ans - 2), 2 * x])
        };
      }
      const a = rnd(Math.max(4, minNum), Math.min(maxNum, 120));
      const b = rnd(2, Math.min(35, Math.max(6, Math.floor(maxNum / 3))));
      if (isSub || idx % 3 === 1) {
        const big = Math.max(a, b) + 10;
        const small = Math.min(a, b);
        const ans = big - small;
        return { text: `What is ${big} − ${small}?`, ans: String(ans), opts: makeUniqueOpts(ans, [ans + 10, Math.max(1, ans - 2), big + small]) };
      }
      const ans = a + b;
      return { text: `What is the sum of ${a} and ${b}?`, ans: String(ans), opts: makeUniqueOpts(ans, [ans + 10, Math.max(1, ans - 2), ans + 1]) };
    };
    for (let i = 0; i < cnt; i++) {
      let item = buildMcqItem(i);
      let tries = 0;
      while (seenMcq.has(item.text) && tries < 6) {
        item = buildMcqItem(i + tries + 1);
        tries++;
      }
      seenMcq.add(item.text);
      qs.push({
        text: item.text,
        marks: 1,
        options: item.opts.map((v, idx) => ({ label: String.fromCharCode(65 + idx), text: String(v) }))
      });
      answerKey.push(`MCQ (${i + 1}): ${item.ans}`);
    }
    sections.push({
      sectionType: 'MCQ',
      heading: 'Choose the correct answer:',
      marksEach: 1,
      questions: qs
    });
  }

  if (countFor('word') > 0) {
    const cnt = countFor('word');
    const qs = [];
    const seenWord = new Set();
    const lo = Math.max(5, Math.min(minNum, 40));
    const hi = Math.max(25, Math.min(maxNum, 450));
    const templates = [];
    if (isMoneyTime) {
      templates.push(
        () => { const a = rnd(25, 85), b = rnd(15, 65); return { q: `Aarav bought a notebook for ₹${a} and a geometry box for ₹${b}. How much money did he spend in total?`, a: `₹${a + b}` }; },
        () => { const cost = rnd(35, 90); return { q: `Meera gave a ₹100 note to the shopkeeper for a pencil box costing ₹${cost}. How much change should she get back?`, a: `₹${100 - cost}` }; },
        () => { const c = rnd(3, 8), p = rnd(12, 25); return { q: `One ice-cream costs ₹${p}. What is the cost of ${c} ice-creams?`, a: `₹${c * p}` }; },
        () => { const h = rnd(2, 4); return { q: `A school bus takes ${h} hours to complete a picnic trip. How many minutes is that?`, a: `${h * 60} minutes` }; }
      );
    } else if (isFraction) {
      templates.push(
        () => { const d = rnd(3, 6), each = rnd(3, 8), tot = d * each; return { q: `There are ${tot} apples in a basket. 1/${d} of them are green. How many green apples are there?`, a: `${each} apples` }; },
        () => { const n1 = rnd(1, 3), d = 5; return { q: `Kabir ate ${n1}/${d} of a chocolate bar and gave 1/${d} to his sister. What fraction of the bar did they eat altogether?`, a: `${n1 + 1}/${d}` }; },
        () => { const total = rnd(2, 5) * 4; return { q: `Out of ${total} students in a bus, one-fourth are wearing caps. How many students are wearing caps?`, a: `${total / 4} students` }; }
      );
    } else if (isMulDiv) {
      templates.push(
        () => { const a = rnd(4, Math.min(15, mulMaxB)), b = rnd(3, 12); return { q: `There are ${a} rows of desks in a hall with ${b} desks in each row. How many desks are there altogether?`, a: a * b }; },
        () => { const a = rnd(4, 9), b = rnd(4, 12); return { q: `${a * b} laddoos are packed equally into ${a} boxes. How many laddoos are in each box?`, a: b }; },
        () => { const a = rnd(5, 12), b = rnd(6, 15); return { q: `A baker bakes ${b} trays of ${a} muffins each. How many muffins does the baker make?`, a: a * b }; }
      );
    } else {
      templates.push(
        () => { const a = rnd(lo, hi), b = rnd(lo, Math.max(lo + 5, Math.floor(hi / 2))); return { q: `A school library has ${a} storybooks and ${b} science books. How many books are there in total?`, a: a + b }; },
        () => { const a = rnd(lo + 25, hi), b = rnd(lo, Math.min(a - 5, Math.floor(hi / 2))); return { q: `Riya had ${a} stickers. She gave ${b} stickers to her classmates. How many stickers are left with her?`, a: a - b }; },
        () => { const a = rnd(3, Math.min(12, mulMaxB)), b = rnd(3, 10); return { q: `There are ${a} rows of trees in a garden with ${b} trees in each row. How many trees are there altogether?`, a: a * b }; },
        () => { const a = rnd(3, 9), b = rnd(3, 9); return { q: `${a * b} chocolates are shared equally among ${a} students. How many chocolates does each student get?`, a: b }; }
      );
    }
    if (isHots || prof.gradeNum >= 3) {
      templates.push(
        () => {
          const a = rnd(20, 60), b = rnd(15, 45), c = rnd(10, 25);
          return { q: `[HOTS] Rohan collected ${a} marbles on Monday and ${b} marbles on Tuesday. He lost ${c} marbles on Wednesday. How many marbles does he have now?`, a: a + b - c };
        },
        () => {
          const packs = rnd(3, 6), perPack = rnd(6, 12), extra = rnd(2, 5);
          return { q: `[HOTS] A teacher bought ${packs} packets of ${perPack} crayons each and ${extra} loose crayons. How many crayons did she buy in all?`, a: packs * perPack + extra };
        }
      );
    }
    for (let i = 0; i < cnt; i++) {
      let item = templates[i % templates.length]();
      let tries = 0;
      while (seenWord.has(item.q) && tries < 6) {
        item = templates[(i + tries + 1) % templates.length]();
        tries++;
      }
      seenWord.add(item.q);
      qs.push({ text: item.q, marks: 2 });
      answerKey.push(`Word Problem (${i + 1}): ${item.a}`);
    }
    sections.push({
      sectionType: 'Short Answer',
      heading: 'Solve the following word problems:',
      marksEach: 2,
      questions: qs
    });
  }

  if (countFor('circle') > 0) {
    const cnt = countFor('circle');
    const qs = [];
    for (let i = 0; i < cnt; i++) {
      const nums = Array.from({ length: 4 }, () => rnd(minNum, maxNum));
      const askGreatest = i % 2 === 0;
      const ans = askGreatest ? Math.max(...nums) : Math.min(...nums);
      qs.push({ text: `Circle the ${askGreatest ? 'greatest' : 'smallest'} number:  ${nums.join(',  ')}`, marks: 1 });
      answerKey.push(`Circle (${i + 1}): ${ans}`);
    }
    sections.push({
      sectionType: 'Short Answer',
      heading: 'Circle the greatest / smallest number:',
      marksEach: 1,
      questions: qs
    });
  }

  if (countFor('order') > 0) {
    const cnt = countFor('order');
    const qs = [];
    for (let i = 0; i < cnt; i++) {
      const nums = Array.from({ length: 4 }, () => rnd(minNum, maxNum));
      const sorted = [...nums].sort((a, b) => a - b);
      qs.push({ text: nums.join(' '), marks: 1 });
      answerKey.push(`Order (${i + 1}): ${sorted.join(', ')}`);
    }
    sections.push({
      sectionType: 'Ascending Order',
      heading: 'Arrange the numbers in Ascending Order:',
      marksEach: 1,
      questions: qs
    });
  }

  if (countFor('numberline') > 0) {
    const cnt = countFor('numberline');
    const qs = [];
    for (let i = 0; i < cnt; i++) {
      const a = rnd(2, 9);
      const b = rnd(2, 7);
      qs.push({ text: `${a} + ${b}`, maxNum: Math.min(20, Math.max(12, a + b + 2)), marks: 1 });
      answerKey.push(`Number Line (${i + 1}): ${a + b}`);
    }
    sections.push({
      sectionType: 'Number Line',
      heading: 'Add using a number line:',
      mathOp: '+',
      marksEach: 1,
      questions: qs
    });
  }

  if (countFor('abacus') > 0) {
    const cnt = countFor('abacus');
    const qs = [];
    for (let i = 0; i < cnt; i++) {
      const h = prof.gradeNum >= 2 ? rnd(1, 9) : 0;
      const t = rnd(1, 9);
      const o = rnd(0, 9);
      const numVal = h * 100 + t * 10 + o;
      qs.push({ h, t, o, text: String(numVal), marks: 1 });
      answerKey.push(`Abacus (${i + 1}): ${numVal}`);
    }
    sections.push({
      sectionType: 'Abacus',
      heading: 'Read the abacus and write the number:',
      marksEach: 1,
      questions: qs
    });
  }

  if (countFor('between') > 0) {
    const cnt = countFor('between');
    const qs = [];
    for (let i = 0; i < cnt; i++) {
      const mid = rnd(Math.max(2, minNum), Math.max(10, maxNum - 1));
      qs.push({ leftText: String(mid - 1), rightText: String(mid + 1), text: `${mid - 1}, __, ${mid + 1}`, marks: 1 });
      answerKey.push(`Between (${i + 1}): ${mid}`);
    }
    sections.push({
      sectionType: 'Between Number',
      heading: 'Write the number that comes in between:',
      gridCols: 4,
      marksEach: 1,
      questions: qs
    });
  }

  if (countFor('missing') > 0) {
    const cnt = countFor('missing');
    const qs = [];
    for (let i = 0; i < cnt; i++) {
      const start = rnd(1, Math.min(50, maxNum));
      const step = rnd(2, 5);
      qs.push({ text: `${start}, ${start + step}, __, ${start + step * 3}`, marks: 1 });
      answerKey.push(`Missing (${i + 1}): ${start + step * 2}`);
    }
    sections.push({
      sectionType: 'Missing Number',
      heading: 'Write the missing number:',
      gridCols: 4,
      marksEach: 1,
      questions: qs
    });
  }

  if (countFor('expand') > 0) {
    const cnt = countFor('expand');
    const qs = [];
    for (let i = 0; i < cnt; i++) {
      const val = rnd(Math.max(20, minNum), Math.min(999, maxNum));
      const h = Math.floor(val / 100) * 100;
      const t = Math.floor((val % 100) / 10) * 10;
      const o = val % 10;
      qs.push({ text: String(val), marks: 1 });
      answerKey.push(`Expand (${i + 1}): ${[h, t, o].filter(x => x > 0).join(' + ') || val}`);
    }
    sections.push({
      sectionType: 'Expanded Form',
      heading: 'Write in Expanded Form:',
      gridCols: 4,
      marksEach: 1,
      questions: qs
    });
  }

  if (countFor('numnames') > 0) {
    const cnt = countFor('numnames');
    const qs = [];
    for (let i = 0; i < cnt; i++) {
      const val = rnd(minNum, Math.min(maxNum, 9999));
      qs.push({ text: String(val), marks: 1 });
      answerKey.push(`Number Name (${i + 1}): ${numberToEnglishWords(val)}`);
    }
    sections.push({
      sectionType: 'Number Names',
      heading: 'Write the number names for the given numbers:',
      gridCols: 4,
      marksEach: 1,
      questions: qs
    });
  }

  if (countFor('numwords') > 0) {
    const cnt = countFor('numwords');
    const qs = [];
    for (let i = 0; i < cnt; i++) {
      const val = rnd(minNum, Math.min(maxNum, 9999));
      const words = numberToEnglishWords(val);
      qs.push({ text: words, marks: 1 });
      answerKey.push(`In Figures (${i + 1}): ${val}`);
    }
    sections.push({
      sectionType: 'Number Names',
      heading: 'Write the numbers in figures (numerals) for the given words:',
      gridCols: 4,
      marksEach: 1,
      questions: qs
    });
  }

  if (countFor('tables') > 0) {
    const cnt = Math.min(8, Math.max(1, countFor('tables')));
    const minTbl = prof.gradeNum <= 1 ? 2 : (prof.gradeNum === 2 ? 2 : (prof.gradeNum === 3 ? 6 : 11));
    const maxTbl = prof.gradeNum <= 1 ? 5 : (prof.gradeNum === 2 ? 10 : (prof.gradeNum === 3 ? 12 : 20));
    const qs = [];
    const used = new Set();
    for (let i = 0; i < cnt; i++) {
      let tbl = minTbl + (i % (maxTbl - minTbl + 1));
      if (used.has(tbl) && used.size < (maxTbl - minTbl + 1)) {
        tbl = rnd(minTbl, maxTbl);
      }
      used.add(tbl);
      qs.push({ text: String(tbl), marks: 2 });
      answerKey.push(`Table of ${tbl}: ${Array.from({ length: 10 }, (_, k) => tbl * (k + 1)).join(', ')}`);
    }
    sections.push({
      sectionType: 'Multiplication Table',
      heading: 'Write the multiplication tables:',
      gridCols: 4,
      marksEach: 2,
      questions: qs
    });
  }

  if (countFor('pictures') > 0) {
    const cnt = Math.min(24, Math.max(1, countFor('pictures')));
    const qs = [];
    const shapes = ['Circle', 'Triangle', 'Square', 'Rectangle', 'Oval', 'Diamond', 'Pentagon'];
    const angleNames = ['Acute', 'Right', 'Obtuse', 'Straight'];
    for (let i = 0; i < cnt; i++) {
      let kind = 'count';
      let a = rnd(2, 9);
      let b = i;
      let ansStr = String(a);
      let picTitle = `Picture ${i + 1}`;
      if (prof.gradeNum <= 0) {
        const modes = ['count', 'shape', 'compare_pic', 'pattern'];
        kind = modes[i % modes.length];
        if (kind === 'shape') { a = i % 4; ansStr = shapes[a]; picTitle = 'Name the shape'; }
        else if (kind === 'compare_pic') { a = rnd(1, 5); b = rnd(1, 5); ansStr = a > b ? '>' : (a < b ? '<' : '='); picTitle = 'Compare groups'; }
        else if (kind === 'pattern') { ansStr = 'Star'; picTitle = 'Next in pattern'; }
        else { picTitle = 'Count objects'; }
      } else if (prof.gradeNum <= 2) {
        const modes = isPlaceValue
          ? ['place_blocks', 'compare_pic', 'count', 'tally', 'pattern']
          : (isMoneyTime ? ['clock', 'money', 'ruler', 'pic_add', 'pic_sub'] : ['count', 'pic_add', 'pic_sub', 'compare_pic', 'place_blocks', 'shape', 'clock', 'money', 'tally', 'pattern']);
        kind = modes[i % modes.length];
        if (kind === 'pic_add') { a = rnd(2, 5); b = rnd(1, 4); ansStr = String(a + b); picTitle = 'Picture Addition'; }
        else if (kind === 'pic_sub') { a = rnd(4, 8); b = rnd(1, a - 1); ansStr = String(a - b); picTitle = 'Picture Subtraction'; }
        else if (kind === 'compare_pic') { a = rnd(1, 5); b = rnd(1, 5); ansStr = a > b ? '>' : (a < b ? '<' : '='); picTitle = 'Compare groups'; }
        else if (kind === 'place_blocks') { a = rnd(1, 4); b = rnd(1, 8); ansStr = String(a * 10 + b); picTitle = 'Count Tens & Ones'; }
        else if (kind === 'shape') { a = i % shapes.length; ansStr = shapes[a]; picTitle = 'Identify shape'; }
        else if (kind === 'clock') { a = rnd(1, 12); b = i % 2 === 0 ? 0 : 2; ansStr = `${a}:${b === 0 ? '00' : '30'}`; picTitle = 'Read the clock'; }
        else if (kind === 'money') { const cs = [1, 2, 5, 10]; a = [cs[rnd(0, 3)], cs[rnd(0, 3)], cs[rnd(0, 2)]]; ansStr = `₹${a.reduce((s, x) => s + x, 0)}`; picTitle = 'Count Rupees'; }
        else if (kind === 'ruler') { a = rnd(2, 8); ansStr = `${a} cm`; picTitle = 'Measure length'; }
        else if (kind === 'tally') { a = rnd(3, 11); ansStr = String(a); picTitle = 'Tally marks'; }
        else if (kind === 'pattern') { ansStr = 'Star'; picTitle = 'Complete pattern'; }
        else { picTitle = 'Count objects'; }
      } else {
        const modes = isFraction
          ? ['fraction', 'symmetry', 'perimeter', 'ruler']
          : (isMoneyTime ? ['clock', 'money', 'ruler', 'perimeter'] : ['fraction', 'place_blocks', 'symmetry', 'clock', 'money', 'ruler', 'tally', 'perimeter', 'angle', 'shape', 'pic_sub']);
        kind = modes[i % modes.length];
        if (kind === 'fraction') { b = rnd(3, 6); a = rnd(1, b - 1); ansStr = `${a}/${b}`; picTitle = 'Shaded fraction'; }
        else if (kind === 'place_blocks') { a = rnd(2, 5); b = rnd(1, 9); ansStr = String(a * 10 + b); picTitle = 'Count Tens & Ones'; }
        else if (kind === 'symmetry') { a = i % 4; ansStr = a === 2 ? 'No' : 'Yes'; picTitle = 'Line of symmetry?'; }
        else if (kind === 'clock') { a = rnd(1, 12); b = i % 4; const mins = ['00', '15', '30', '45']; ansStr = `${a}:${mins[b]}`; picTitle = 'Read the clock'; }
        else if (kind === 'money') { const cs = [2, 5, 10, 20, 50]; a = [cs[rnd(0, 4)], cs[rnd(0, 4)], cs[rnd(0, 3)], cs[rnd(0, 2)]]; ansStr = `₹${a.reduce((s, x) => s + x, 0)}`; picTitle = 'Total Rupees'; }
        else if (kind === 'ruler') { a = rnd(2, 8); ansStr = `${a} cm`; picTitle = 'Measure length'; }
        else if (kind === 'tally') { a = rnd(4, 12); ansStr = String(a); picTitle = 'Tally marks'; }
        else if (kind === 'perimeter') { a = rnd(4, 12); b = rnd(2, 8); ansStr = `${2 * (a + b)} cm`; picTitle = 'Find perimeter'; }
        else if (kind === 'angle') { a = i % 4; ansStr = angleNames[a]; picTitle = 'Identify angle'; }
        else if (kind === 'shape') { a = i % shapes.length; ansStr = shapes[a]; picTitle = 'Identify shape'; }
        else if (kind === 'pic_sub') { a = rnd(4, 8); b = rnd(1, a - 1); ansStr = String(a - b); picTitle = 'Picture Subtraction'; }
      }
      qs.push({
        text: picTitle,
        marks: 1,
        image: { dataUrl: buildPictureSvgDataUrl(kind, a, b), widthCm: 3.4, heightCm: 2.0 }
      });
      answerKey.push(`Picture (${i + 1}): ${ansStr}`);
    }
    sections.push({
      sectionType: 'Pictures',
      heading: 'Observe the pictures and write the answers:',
      gridCols: 4,
      marksEach: 1,
      questions: qs
    });
  }

  return {
    title: `${className || 'Maths'} Practice Worksheet — ${topic || 'Mixed Maths'}`,
    instructions: 'Read each question carefully. Show your rough work neatly.',
    sections,
    answerKey: answerKey.slice(0, 150),
    source: 'template'
  };
}

function buildSubjectFallbackWorksheet({ className, subject, topic, difficulty, count }) {
  const n = Math.max(1, Math.min(500, Number(count) || 10));
  const cleanSub = String(subject || 'General').trim();
  const cleanTopic = String(topic || cleanSub).trim();
  const fillQs = [];
  const shortQs = [];
  const half = Math.max(2, Math.ceil(n / 2));
  for (let i = 1; i <= half; i++) {
    fillQs.push({ text: `${cleanTopic} practice statement ${i}: Write the correct term: _____.`, marks: 1 });
  }
  for (let i = 1; i <= (n - half); i++) {
    shortQs.push({ text: `Explain key point ${i} from "${cleanTopic}" (${className || cleanSub}).`, marks: 2 });
  }
  return {
    title: `${className || ''} ${cleanSub} Worksheet — ${cleanTopic}`.trim(),
    instructions: 'Read each question carefully and write neat answers.',
    sections: [
      { sectionType: 'Fill in the Blanks', heading: 'Fill in the blanks:', gridCols: 1, marksEach: 1, questions: fillQs },
      { sectionType: 'Short Answer', heading: 'Answer the following:', marksEach: 2, questions: shortQs }
    ],
    answerKey: [],
    source: 'template'
  };
}

async function handleGenerateWorksheet(req, res) {
  try {
    const { className = '', subject = 'Mathematics', topic = 'Mixed Practice', difficulty = 'Medium', thinkingLevel = 'Application', count = 12, formats = ['add', 'sub', 'compare', 'fill', 'mcq', 'word'], sumStyles = ['vertical', 'horizontal'], customPrompt = '', includeHots = false } = req.body || {};
    const targetCount = Math.max(1, Math.min(500, Number(count) || 12));
    const prof = getGradeThinkingProfile(className, difficulty, thinkingLevel);
    const subLower = String(subject || 'Mathematics').trim().toLowerCase();
    const isMaths = subLower.includes('math') || subLower === 'arithmetic';
    const apiKey = (process.env.GEMINI_API_KEY || process.env['Gemini API Key'] || '').trim();

    if (isMaths) {
      const baseWs = buildDeterministicMathsWorksheet({ className, topic, difficulty, thinkingLevel, count: targetCount, formats, sumStyles, includeHots });
      const creativeTypes = ['Fill in the Blanks', 'MCQ', 'Short Answer'];
      const creativeSections = baseWs.sections.filter(s => creativeTypes.includes(s.sectionType));
      const creativeCount = creativeSections.reduce((acc, s) => acc + (Array.isArray(s.questions) ? s.questions.length : 0), 0);
      const hasCustom = !!String(customPrompt || '').trim() || !!includeHots;

      if (apiKey && (creativeCount > 0 || hasCustom) && creativeCount <= 25) {
        try {
          const reqSpecs = creativeSections.map(s => `${s.sectionType}: ${s.questions.length} question(s)`).join(', ');
          const extraHots = (hasCustom && creativeCount === 0) ? 'Short Answer: 2 challenge/custom questions' : '';
          const promptText = [
            'You are an experienced school Mathematics teacher.',
            `Class / Grade: ${className || 'Primary / Middle School'}`,
            `Grade & Thinking Level Guidance: ${prof.pedagogyNote}`,
            `Topic(s): ${topic || 'Mixed Maths Practice'}`,
            `Difficulty: ${difficulty || 'Medium'} | Thinking Level: ${thinkingLevel || 'Application'}`,
            `Generate ONLY these sections: ${reqSpecs || extraHots}`,
            String(customPrompt || '').trim() ? `Teacher Custom Instructions: ${String(customPrompt).trim()}` : '',
            includeHots ? 'Include HOTS / Higher-Order Thinking reasoning questions.' : '',
            'Rules:',
            '- For "Fill in the Blanks", use compact __ for blanks.',
            '- For "MCQ", include 4 options A, B, C, D.',
            '- For "Short Answer", write clear grade-appropriate Maths word problems.',
            'Return ONLY valid JSON: {"sections":[{"sectionType":"Fill in the Blanks","heading":"...","marksEach":1,"questions":[{"text":"...","marks":1,"options":[{"label":"A","text":"..."}]}]}],"answerKey":["..."]}'
          ].filter(Boolean).join('\n');

          const gResult = await callGeminiWithFallback(apiKey, {
            contents: [{ parts: [{ text: promptText }] }],
            generationConfig: { temperature: 0.4, responseMimeType: 'application/json' }
          });
          if (gResult.ok) {
            const rawText = gResult.json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
            const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
            const parsed = JSON.parse(cleaned);
            const aiSecs = Array.isArray(parsed && parsed.sections) ? parsed.sections : [];
            if (aiSecs.length > 0) {
              const structuredSecs = baseWs.sections.filter(s => !creativeTypes.includes(s.sectionType));
              baseWs.sections = [...structuredSecs, ...aiSecs];
              if (Array.isArray(parsed.answerKey) && parsed.answerKey.length > 0) {
                baseWs.answerKey = [...(baseWs.answerKey || []).slice(0, 60), ...parsed.answerKey.map(String)].slice(0, 150);
              }
              baseWs.source = 'gemini';
            }
          }
        } catch (e) {}
      }
      return res.json({ status: 'success', ...baseWs });
    }

    if (!apiKey) {
      return res.json({ status: 'success', ...buildSubjectFallbackWorksheet({ className, subject, topic, difficulty, count: targetCount }) });
    }

    const advLine = String(customPrompt || '').trim() ? `Teacher Custom Instructions: ${String(customPrompt).trim()}` : '';
    const hotsLine = (includeHots || String(thinkingLevel).toLowerCase().includes('analytical'))
      ? 'Include 1-2 HOTS / Higher-Order Thinking challenge questions at the end.'
      : '';
    const promptText = [
      `You are an experienced school ${subject} teacher creating a neat printable practice worksheet.`,
      `Class / Grade: ${className || 'Primary / Middle School'}`,
      `Subject: ${subject}`,
      `Topic / Chapter: ${topic || subject}`,
      `Difficulty: ${difficulty || 'Medium'}`,
      `Target total questions: ${Math.max(4, Math.min(30, targetCount))}`,
      advLine,
      hotsLine,
      'Use age-appropriate language (if Kannada or Hindi, write questions in that script).',
      'Valid sectionType values: "Fill in the Blanks" (use __), "MCQ" (include 4 options A, B, C, D), "True / False", "Short Answer".',
      'Return ONLY valid JSON matching this schema:',
      '{"title":"...","instructions":"...","sections":[{"sectionType":"Fill in the Blanks","heading":"Fill in the blanks:","marksEach":1,"questions":[{"text":"...","marks":1,"options":[{"label":"A","text":"..."}]}]}],"answerKey":["1. ..."]}'
    ].filter(Boolean).join('\n');

    const gResult = await callGeminiWithFallback(apiKey, {
      contents: [{ parts: [{ text: promptText }] }],
      generationConfig: { temperature: 0.35, responseMimeType: 'application/json' }
    });
    if (!gResult.ok) {
      return res.json({ status: 'success', ...buildSubjectFallbackWorksheet({ className, subject, topic, difficulty, count: targetCount }) });
    }
    const rawText = gResult.json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    const parsed = JSON.parse(cleaned);
    const sections = Array.isArray(parsed && parsed.sections) ? parsed.sections : [];
    if (sections.length === 0) {
      return res.json({ status: 'success', ...buildSubjectFallbackWorksheet({ className, subject, topic, difficulty, count: targetCount }) });
    }
    return res.json({
      status: 'success',
      title: String(parsed.title || `${className || ''} ${subject} Worksheet`.trim()),
      instructions: String(parsed.instructions || 'Answer all questions neatly.'),
      sections,
      answerKey: Array.isArray(parsed.answerKey) ? parsed.answerKey.map(String) : [],
      source: 'gemini'
    });
  } catch (err) {
    const b = req.body || {};
    const subLower = String(b.subject || 'Mathematics').trim().toLowerCase();
    const fb = (subLower.includes('math') || subLower === 'arithmetic')
      ? buildDeterministicMathsWorksheet(b)
      : buildSubjectFallbackWorksheet(b);
    return res.json({ status: 'success', ...fb });
  }
}

app.post('/api/examination/generator/maths-worksheet', auth.requireAuth, handleGenerateWorksheet);
app.post('/api/examination/generator/worksheet', auth.requireAuth, handleGenerateWorksheet);



async function resolveFacebookPageToken(cfg) {
  const base = 'https://graph.facebook.com/v21.0';
  const rawToken = String(cfg.fbAccessToken || '').trim();
  if (!rawToken || !cfg.fbPageId) return rawToken;
  try {
    const r = await fetch(`${base}/${encodeURIComponent(cfg.fbPageId)}?fields=access_token&access_token=${encodeURIComponent(rawToken)}`);
    const j = await r.json().catch(() => ({}));
    if (r.ok && j && j.access_token) return String(j.access_token).trim();
  } catch (e) {}
  try {
    const mr = await fetch(`${base}/me/accounts?fields=id,access_token&access_token=${encodeURIComponent(rawToken)}`);
    const mj = await mr.json().catch(() => ({}));
    if (mr.ok && mj && Array.isArray(mj.data)) {
      const match = mj.data.find(p => String(p.id) === String(cfg.fbPageId));
      if (match && match.access_token) return String(match.access_token).trim();
    }
  } catch (e) {}
  return rawToken;
}

async function publishToFacebookPage(cfg, mediaItems, caption) {
  if (!cfg.fbPageId || !cfg.fbAccessToken) {
    return { ok: false, error: 'Facebook Page ID & Access Token not configured in Meta API Settings.' };
  }
  const base = 'https://graph.facebook.com/v21.0';
  const pageToken = await resolveFacebookPageToken(cfg);
  const videos = mediaItems.filter(m => m.mediaType === 'video');
  const photos = mediaItems.filter(m => m.mediaType !== 'video');

  if (videos.length > 0 && photos.length === 0) {
    const vUrl = videos[0].publicMediaUrl;
    const r = await fetch(`${base}/${cfg.fbPageId}/videos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file_url: vUrl, description: caption, access_token: pageToken })
    });
    const j = await r.json();
    if (!r.ok || j.error) return { ok: false, error: (j.error && j.error.message) || `HTTP ${r.status}` };
    return { ok: true, id: j.id };
  }

  if (photos.length === 1) {
    const r = await fetch(`${base}/${cfg.fbPageId}/photos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: photos[0].publicMediaUrl, caption, access_token: pageToken })
    });
    const j = await r.json();
    if (!r.ok || j.error) return { ok: false, error: (j.error && j.error.message) || `HTTP ${r.status}` };
    return { ok: true, id: j.post_id || j.id };
  }

  if (photos.length > 1) {
    const attachedMedia = [];
    let lastFbErr = '';
    for (const ph of photos.slice(0, 10)) {
      const ur = await fetch(`${base}/${cfg.fbPageId}/photos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: ph.publicMediaUrl, published: false, access_token: pageToken })
      });
      const uj = await ur.json().catch(() => ({}));
      if (ur.ok && uj.id) {
        attachedMedia.push({ media_fbid: uj.id });
      } else {
        lastFbErr = (uj.error && uj.error.message) || `HTTP ${ur.status}`;
      }
    }
    if (attachedMedia.length === 0) return { ok: false, error: lastFbErr || 'Failed to upload photos to Facebook.' };
    const fr = await fetch(`${base}/${cfg.fbPageId}/feed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: caption, attached_media: attachedMedia, access_token: pageToken })
    });
    const fj = await fr.json();
    if (!fr.ok || fj.error) return { ok: false, error: (fj.error && fj.error.message) || `HTTP ${fr.status}` };
    return { ok: true, id: fj.id };
  }

  const r = await fetch(`${base}/${cfg.fbPageId}/feed`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: caption, access_token: pageToken })
  });
  const j = await r.json();
  if (!r.ok || j.error) return { ok: false, error: (j.error && j.error.message) || `HTTP ${r.status}` };
  return { ok: true, id: j.id };
}

async function waitForIgContainer(base, creationId, token) {
  for (let i = 0; i < 15; i++) {
    await new Promise(r => setTimeout(r, 2000));
    const sr = await fetch(`${base}/${creationId}?fields=status_code&access_token=${encodeURIComponent(token)}`);
    const sj = await sr.json();
    if (sj.status_code === 'FINISHED') return true;
    if (sj.status_code === 'ERROR') return false;
  }
  return true;
}

async function publishToInstagram(cfg, mediaItems, caption) {
  if (!cfg.igUserId || !cfg.igAccessToken) {
    return { ok: false, error: 'Instagram Business User ID & Access Token not configured in Meta API Settings.' };
  }
  if (mediaItems.length === 0) return { ok: false, error: 'Instagram requires at least 1 photo or video.' };
  const base = 'https://graph.facebook.com/v21.0';
  let creationId = '';

  if (mediaItems.length === 1) {
    const it = mediaItems[0];
    const body = it.mediaType === 'video'
      ? { media_type: 'REELS', video_url: it.publicMediaUrl, caption, access_token: cfg.igAccessToken }
      : { image_url: it.publicMediaUrl, caption, access_token: cfg.igAccessToken };
    const r = await fetch(`${base}/${cfg.igUserId}/media`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const j = await r.json();
    if (!r.ok || !j.id) return { ok: false, error: (j.error && j.error.message) || `Container HTTP ${r.status}` };
    creationId = j.id;
    await waitForIgContainer(base, creationId, cfg.igAccessToken);
  } else {
    const childIds = [];
    let lastIgErr = '';
    for (const it of mediaItems.slice(0, 10)) {
      const cBody = it.mediaType === 'video'
        ? { media_type: 'VIDEO', video_url: it.publicMediaUrl, is_carousel_item: true, access_token: cfg.igAccessToken }
        : { image_url: it.publicMediaUrl, is_carousel_item: true, access_token: cfg.igAccessToken };
      const cr = await fetch(`${base}/${cfg.igUserId}/media`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cBody)
      });
      const cj = await cr.json().catch(() => ({}));
      if (cr.ok && cj.id) {
        await waitForIgContainer(base, cj.id, cfg.igAccessToken);
        childIds.push(cj.id);
      } else {
        lastIgErr = (cj.error && cj.error.message) || `HTTP ${cr.status}`;
      }
    }
    if (childIds.length === 0) return { ok: false, error: lastIgErr || 'Failed to create Instagram carousel items.' };
    const mr = await fetch(`${base}/${cfg.igUserId}/media`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        media_type: 'CAROUSEL',
        children: childIds.join(','),
        caption,
        access_token: cfg.igAccessToken
      })
    });
    const mj = await mr.json();
    if (!mr.ok || !mj.id) return { ok: false, error: (mj.error && mj.error.message) || `Carousel HTTP ${mr.status}` };
    creationId = mj.id;
    await waitForIgContainer(base, creationId, cfg.igAccessToken);
  }

  const pr = await fetch(`${base}/${cfg.igUserId}/media_publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ creation_id: creationId, access_token: cfg.igAccessToken })
  });
  const pj = await pr.json();
  if (!pr.ok || pj.error) return { ok: false, error: (pj.error && pj.error.message) || `Publish HTTP ${pr.status}` };
  return { ok: true, id: pj.id };
}

async function publishToThreads(cfg, mediaItems, caption) {
  if (!cfg.threadsUserId || !cfg.threadsAccessToken) {
    return { ok: false, error: 'Threads User ID & Access Token not configured in Meta API Settings.' };
  }
  const base = 'https://graph.threads.net/v1.0';
  let creationId = '';

  if (mediaItems.length === 0) {
    const r = await fetch(`${base}/${cfg.threadsUserId}/threads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ media_type: 'TEXT', text: caption.slice(0, 500), access_token: cfg.threadsAccessToken })
    });
    const j = await r.json();
    if (!r.ok || !j.id) return { ok: false, error: (j.error && j.error.message) || `HTTP ${r.status}` };
    creationId = j.id;
  } else if (mediaItems.length === 1) {
    const it = mediaItems[0];
    const body = it.mediaType === 'video'
      ? { media_type: 'VIDEO', video_url: it.publicMediaUrl, text: caption.slice(0, 500), access_token: cfg.threadsAccessToken }
      : { media_type: 'IMAGE', image_url: it.publicMediaUrl, text: caption.slice(0, 500), access_token: cfg.threadsAccessToken };
    const r = await fetch(`${base}/${cfg.threadsUserId}/threads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const j = await r.json();
    if (!r.ok || !j.id) return { ok: false, error: (j.error && j.error.message) || `HTTP ${r.status}` };
    creationId = j.id;
  } else {
    const childIds = [];
    for (const it of mediaItems.slice(0, 10)) {
      const cBody = it.mediaType === 'video'
        ? { media_type: 'VIDEO', video_url: it.publicMediaUrl, is_carousel_item: true, access_token: cfg.threadsAccessToken }
        : { media_type: 'IMAGE', image_url: it.publicMediaUrl, is_carousel_item: true, access_token: cfg.threadsAccessToken };
      const cr = await fetch(`${base}/${cfg.threadsUserId}/threads`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cBody)
      });
      const cj = await cr.json();
      if (cr.ok && cj.id) childIds.push(cj.id);
    }
    if (childIds.length === 0) return { ok: false, error: 'Failed to create Threads carousel items.' };
    await new Promise(r => setTimeout(r, 2000));
    const mr = await fetch(`${base}/${cfg.threadsUserId}/threads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        media_type: 'CAROUSEL',
        children: childIds.join(','),
        text: caption.slice(0, 500),
        access_token: cfg.threadsAccessToken
      })
    });
    const mj = await mr.json();
    if (!mr.ok || !mj.id) return { ok: false, error: (mj.error && mj.error.message) || `Carousel HTTP ${mr.status}` };
    creationId = mj.id;
  }

  await new Promise(r => setTimeout(r, 2500));
  const pr = await fetch(`${base}/${cfg.threadsUserId}/threads_publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ creation_id: creationId, access_token: cfg.threadsAccessToken })
  });
  const pj = await pr.json();
  if (!pr.ok || pj.error) return { ok: false, error: (pj.error && pj.error.message) || `Publish HTTP ${pr.status}` };
  return { ok: true, id: pj.id };
}

app.get('/api/public/drive-media/:fileId', async (req, res) => {
  const fileId = String(req.params.fileId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (!fileId) return res.status(400).send('Invalid file ID');
  const isVideo = req.query.type === 'video';

  try {
    const drive = googleService.getDriveClient ? googleService.getDriveClient() : null;
    if (drive) {
      const meta = await drive.files.get({ fileId, fields: 'mimeType,name,size', supportsAllDrives: true });
      const mime = (meta.data && meta.data.mimeType) || (isVideo ? 'video/mp4' : 'image/jpeg');
      res.setHeader('Content-Type', mime);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      if (meta.data && meta.data.size) res.setHeader('Content-Length', String(meta.data.size));
      if (req.method === 'HEAD') return res.end();
      const streamRes = await drive.files.get({ fileId, alt: 'media', supportsAllDrives: true }, { responseType: 'stream' });
      streamRes.data.on('error', () => {
        if (!res.headersSent) res.status(500).end();
      });
      return streamRes.data.pipe(res);
    }
  } catch (e) {}

  try {
    if (!isVideo) {
      const cdnRes = await fetch(`https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=w1600`);
      if (cdnRes.ok) {
        const buf = Buffer.from(await cdnRes.arrayBuffer());
        res.setHeader('Content-Type', cdnRes.headers.get('content-type') || 'image/jpeg');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.setHeader('Content-Length', String(buf.length));
        if (req.method === 'HEAD') return res.end();
        return res.send(buf);
      }
    }
    return res.redirect(`https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`);
  } catch (err) {
    if (!res.headersSent) res.status(404).send('Media not found');
  }
});

app.post('/api/examination/generator/docx', auth.requireAuth, async (req, res) => {
  try {
    const paper = req.body || {};
    const buf = await docxGenerator.buildQuestionPaperDocxBuffer(paper);
    const safeName = `${paper.className || 'Class'}_${paper.subject || 'Subject'}_${paper.examName || 'Exam'}`
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 80);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}.docx"`);
    res.send(buf);
  } catch (err) {
    res.status(500).json({ status: 'error', message: 'Failed to generate .docx: ' + err.message });
  }
});

/* ==========================================================================
   MANAGE & DELETE ROUTES (Protected)
   ========================================================================== */

app.get('/api/manage/events', auth.requireAuth, async (req, res) => {
  try {
    const result = await googleService.getAllEventsForDeletion();
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.delete('/api/manage/event/:eventName', auth.requireAuth, async (req, res) => {
  try {
    const { eventName } = req.params;
    const result = await googleService.deleteEventFolder(eventName);
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.delete('/api/manage/class/:eventName/:className', auth.requireAuth, async (req, res) => {
  try {
    const { eventName, className } = req.params;
    const result = await googleService.deleteClassFolder(eventName, className);
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

/* ==========================================================================
   ADMIN USER MANAGEMENT ROUTES (Admin Only)
   ========================================================================== */

app.get('/api/users', auth.requireSuperAdmin, async (req, res) => {
  try {
    const result = await googleService.getUsersListForAdmin();
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/users', auth.requireSuperAdmin, async (req, res) => {
  try {
    const { username, password, assignedClass, details, photoUrl, originalUsername, fullName } = req.body;
    if (!username || !password) {
      return res.status(400).json({ status: 'error', message: 'Mobile number / username and password are required' });
    }
    const result = await googleService.addOrUpdateUser(username, password, assignedClass, details, photoUrl, originalUsername, fullName);
    if (result && result.status === 'success') {
      homeworkService.syncWebAuthnUserInDb(originalUsername || username, username, fullName).catch(() => {});
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.delete('/api/users/:username', auth.requireSuperAdmin, async (req, res) => {
  try {
    const { username } = req.params;
    const result = await googleService.deleteUser(username);
    if (result && result.status === 'success') {
      homeworkService.deleteWebAuthnUserInDb(username).catch(() => {});
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/users/apply-default-password', auth.requireSuperAdmin, async (req, res) => {
  try {
    const result = await googleService.applyDefaultPasswordToNamedUsers();
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

/* ==========================================================================
   APP BRANDING & LOGO ROUTES
   ========================================================================== */

const DEFAULT_LOGO_URL = 'https://lh3.googleusercontent.com/d/1stbNALlpjg5CCGlXXX84l29UoolnvrbN';
const CUSTOM_PHOTO_LOGO = path.join(__dirname, 'public', 'custom-photo-logo.png');
const CUSTOM_EXAM_LOGO = path.join(__dirname, 'public', 'custom-exam-logo.png');
const SERVER_WATERMARK_LOGO = path.join(__dirname, 'src', 'school_logo.png');
let logoRestorePromise = null;

let persistedBrandingUrls = { appLogoUrl: '', photoLogoUrl: '', examLogoUrl: '' };

async function ensurePersistentAppLogoLoaded() {
  if (fs.existsSync(CUSTOM_PUBLIC_LOGO) && fs.existsSync(CUSTOM_PHOTO_LOGO) && fs.existsSync(CUSTOM_EXAM_LOGO)) return true;
  if (!logoRestorePromise) {
    logoRestorePromise = (async () => {
      try {
        persistedBrandingUrls = await googleService.getPersistedBrandingUrls();
        const [appBuf, photoBuf, examBuf] = await Promise.all([
          fs.existsSync(CUSTOM_PUBLIC_LOGO) ? Promise.resolve(null) : googleService.loadAppLogoFromDrive('app'),
          fs.existsSync(CUSTOM_PHOTO_LOGO) ? Promise.resolve(null) : googleService.loadAppLogoFromDrive('photo'),
          fs.existsSync(CUSTOM_EXAM_LOGO) ? Promise.resolve(null) : googleService.loadAppLogoFromDrive('exam')
        ]);
        if (appBuf && appBuf.length > 0) {
          fs.writeFileSync(CUSTOM_PUBLIC_LOGO, appBuf);
          await regeneratePwaIconsFromBuffer(appBuf);
        }
        if (photoBuf && photoBuf.length > 0) {
          fs.writeFileSync(CUSTOM_PHOTO_LOGO, photoBuf);
          fs.writeFileSync(SERVER_WATERMARK_LOGO, photoBuf);
          videoWatermark.reloadLogo();
        }
        if (examBuf && examBuf.length > 0) {
          fs.writeFileSync(CUSTOM_EXAM_LOGO, examBuf);
        }
        return true;
      } catch (e) {
        console.warn('Logo restore skipped:', e.message);
      }
      return false;
    })();
  }
  return logoRestorePromise;
}

app.get('/api/branding', async (req, res) => {
  await ensurePersistentAppLogoLoaded();
  if (!persistedBrandingUrls.appLogoUrl && !persistedBrandingUrls.photoLogoUrl) {
    persistedBrandingUrls = await googleService.getPersistedBrandingUrls();
  }
  const validAppLogo = /^https?:\/\/|^\//i.test(String(persistedBrandingUrls.appLogoUrl || '')) ? persistedBrandingUrls.appLogoUrl : '';
  const validPhotoLogo = /^https?:\/\/|^\//i.test(String(persistedBrandingUrls.photoLogoUrl || '')) ? persistedBrandingUrls.photoLogoUrl : '';
  let logoUrl = validAppLogo || DEFAULT_LOGO_URL;
  if (fs.existsSync(CUSTOM_PUBLIC_LOGO)) {
    const stat = fs.statSync(CUSTOM_PUBLIC_LOGO);
    logoUrl = `/custom-logo.png?v=${Math.floor(stat.mtimeMs)}`;
  }
  let photoLogoUrl = validPhotoLogo || logoUrl;
  if (fs.existsSync(CUSTOM_PHOTO_LOGO)) {
    const pStat = fs.statSync(CUSTOM_PHOTO_LOGO);
    photoLogoUrl = `/custom-photo-logo.png?v=${Math.floor(pStat.mtimeMs)}`;
  }
  const validExamLogo = /^https?:\/\/|^\//i.test(String(persistedBrandingUrls.examLogoUrl || '')) ? persistedBrandingUrls.examLogoUrl : '';
  let examLogoUrl = validExamLogo || photoLogoUrl;
  if (fs.existsSync(CUSTOM_EXAM_LOGO)) {
    const eStat = fs.statSync(CUSTOM_EXAM_LOGO);
    examLogoUrl = `/custom-exam-logo.png?v=${Math.floor(eStat.mtimeMs)}`;
  }
  let liveViewBg = persistedBrandingUrls.liveViewBg || '';
  if (fs.existsSync(CUSTOM_LIVE_VIEW_BG)) {
    const lvStat = fs.statSync(CUSTOM_LIVE_VIEW_BG);
    liveViewBg = `/custom-live-card-bg.png?v=${Math.floor(lvStat.mtimeMs)}`;
  }
  const liveViewBgOpacity = persistedBrandingUrls.liveViewBgOpacity !== undefined && persistedBrandingUrls.liveViewBgOpacity !== ''
    ? Number(persistedBrandingUrls.liveViewBgOpacity)
    : 20;
  res.json({
    status: 'success',
    appName: 'MySuccess',
    logoUrl,
    photoLogoUrl,
    examLogoUrl,
    hasCustomExamLogo: fs.existsSync(CUSTOM_EXAM_LOGO),
    logoBg: persistedBrandingUrls.logoBg || '',
    liveViewBg,
    liveViewBgOpacity,
    savedAppLogoLink: validAppLogo,
    savedPhotoLogoLink: validPhotoLogo
  });
});

app.post('/api/branding/live-view-bg', auth.requireSuperAdmin, async (req, res) => {
  try {
    const { imageDataUrl, opacity } = req.body || {};
    if (!imageDataUrl || typeof imageDataUrl !== 'string' || !imageDataUrl.startsWith('data:image/')) {
      return res.status(400).json({ status: 'error', message: 'Valid background image is required.' });
    }
    const base64Part = imageDataUrl.split(',')[1];
    const buf = Buffer.from(base64Part, 'base64');
    fs.writeFileSync(CUSTOM_LIVE_VIEW_BG, buf);
    const localUrl = `/custom-live-card-bg.png?v=${Date.now()}`;
    const driveUrl = await googleService.saveLiveViewCardBgToDrive(buf);
    const finalUrl = driveUrl || localUrl;
    persistedBrandingUrls.liveViewBg = finalUrl;
    if (opacity !== undefined) {
      const op = Math.max(0, Math.min(100, Number(opacity) || 0));
      persistedBrandingUrls.liveViewBgOpacity = String(op);
      await googleService.saveLiveViewCardBgOpacity(op);
    }
    return res.json({
      status: 'success',
      liveViewBg: localUrl,
      liveViewBgOpacity: Number(persistedBrandingUrls.liveViewBgOpacity ?? 20),
      message: 'Live View card background image uploaded!'
    });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/branding/live-view-bg-opacity', auth.requireSuperAdmin, async (req, res) => {
  try {
    const op = Math.max(0, Math.min(100, Number((req.body && req.body.opacity) ?? 20)));
    persistedBrandingUrls.liveViewBgOpacity = String(op);
    await googleService.saveLiveViewCardBgOpacity(op);
    return res.json({ status: 'success', liveViewBgOpacity: op, message: `Live View background opacity set to ${op}%!` });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.delete('/api/branding/live-view-bg', auth.requireSuperAdmin, async (req, res) => {
  try {
    if (fs.existsSync(CUSTOM_LIVE_VIEW_BG)) fs.unlinkSync(CUSTOM_LIVE_VIEW_BG);
    persistedBrandingUrls.liveViewBg = '';
    await googleService.saveLiveViewCardBgUrl('');
    return res.json({ status: 'success', liveViewBg: '', message: 'Live View card background removed.' });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/branding/logo-bg', auth.requireSuperAdmin, async (req, res) => {
  try {
    const logoBg = String((req.body && req.body.logoBg) || '').trim();
    if (!logoBg) {
      return res.status(400).json({ status: 'error', message: 'logoBg is required.' });
    }
    persistedBrandingUrls.logoBg = logoBg;
    if (fs.existsSync(CUSTOM_PUBLIC_LOGO)) {
      await regeneratePwaIconsFromBuffer(fs.readFileSync(CUSTOM_PUBLIC_LOGO));
    }
    const gasRes = await googleService.savePersistedLogoBg(logoBg);
    if (gasRes && gasRes.status === 'success') {
      return res.json({ status: 'success', logoBg, message: 'Logo background & app icon updated for all logins!' });
    }
    return res.json({ status: 'success', logoBg, message: 'Logo background & app icon updated!' });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/branding/logo-bg-image', auth.requireSuperAdmin, async (req, res) => {
  try {
    const { imageDataUrl } = req.body || {};
    if (!imageDataUrl || typeof imageDataUrl !== 'string' || !imageDataUrl.startsWith('data:image/')) {
      return res.status(400).json({ status: 'error', message: 'Valid background image is required.' });
    }
    const base64Part = imageDataUrl.split(',')[1];
    const buf = Buffer.from(base64Part, 'base64');
    fs.writeFileSync(CUSTOM_LOGO_BG, buf);
    const localUrl = `/custom-logo-bg.png?v=${Date.now()}`;
    const cssBg = `url('${localUrl}') center/cover no-repeat`;
    persistedBrandingUrls.logoBg = cssBg;
    if (fs.existsSync(CUSTOM_PUBLIC_LOGO)) {
      await regeneratePwaIconsFromBuffer(fs.readFileSync(CUSTOM_PUBLIC_LOGO));
    }
    await googleService.savePersistedLogoBg(cssBg);
    return res.json({ status: 'success', logoBg: cssBg, message: 'Logo background image uploaded & applied!' });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

async function regeneratePwaIconsFromBuffer(buf) {
  try {
    const { createCanvas, loadImage } = require('canvas');
    const iconsDir = path.join(__dirname, 'public', 'icons');
    fs.mkdirSync(iconsDir, { recursive: true });
    const img = await loadImage(buf);
    let bgImg = null;
    const bgStr = String(persistedBrandingUrls.logoBg || '');
    if (bgStr.includes('custom-logo-bg.png') && fs.existsSync(CUSTOM_LOGO_BG)) {
      try { bgImg = await loadImage(fs.readFileSync(CUSTOM_LOGO_BG)); } catch (e0) {}
    } else if (bgStr.startsWith('http')) {
      try {
        const bgResp = await fetch(bgStr);
        if (bgResp.ok) bgImg = await loadImage(Buffer.from(await bgResp.arrayBuffer()));
      } catch (e1) {}
    }
    const hexColors = bgStr.match(/#[0-9a-fA-F]{6}/g) || [];

    for (const size of [192, 512]) {
      const canvas = createCanvas(size, size);
      const ctx = canvas.getContext('2d');
      if (bgImg) {
        ctx.drawImage(bgImg, 0, 0, size, size);
      } else if (hexColors.length >= 2) {
        const grad = ctx.createLinearGradient(0, 0, size, size);
        hexColors.forEach((hex, idx) => {
          grad.addColorStop(idx / (hexColors.length - 1), hex);
        });
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, size, size);
      } else {
        ctx.fillStyle = hexColors[0] || '#ffffff';
        ctx.fillRect(0, 0, size, size);
      }
      const pad = Math.round(size * 0.1);
      const maxBox = size - pad * 2;
      const scale = Math.min(maxBox / img.width, maxBox / img.height);
      const drawW = Math.max(1, Math.round(img.width * scale));
      const drawH = Math.max(1, Math.round(img.height * scale));
      const x = Math.round((size - drawW) / 2);
      const y = Math.round((size - drawH) / 2);
      ctx.drawImage(img, x, y, drawW, drawH);
      fs.writeFileSync(path.join(iconsDir, `icon-${size}.png`), canvas.toBuffer('image/png'));
    }
  } catch (e) {
    console.warn('Could not regenerate PWA icons:', e.message);
  }
}

app.post('/api/branding/logo', auth.requireSuperAdmin, async (req, res) => {
  try {
    const { logoDataUrl, logoLink } = req.body;
    if (logoLink && typeof logoLink === 'string' && logoLink.trim().startsWith('http')) {
      const cleanLink = googleService.extractDriveDirectImageUrl(logoLink.trim());
      const resp = await fetch(cleanLink);
      const ctype = (resp.headers.get('content-type') || '').toLowerCase();
      if (!resp.ok || !ctype.startsWith('image/')) {
        return res.status(400).json({ status: 'error', message: 'Could not download an image from that link. Make sure the Drive file is shared as Anyone with the link.' });
      }
      const buf = Buffer.from(await resp.arrayBuffer());
      fs.writeFileSync(CUSTOM_PUBLIC_LOGO, buf);
      await regeneratePwaIconsFromBuffer(buf);
      await googleService.saveBrandingUrlToSheet('app', cleanLink);
      persistedBrandingUrls.appLogoUrl = cleanLink;
      logoRestorePromise = Promise.resolve(true);
      return res.json({
        status: 'success',
        message: 'App logo link saved & applied!',
        logoUrl: `/custom-logo.png?v=${Date.now()}`,
        savedAppLogoLink: cleanLink
      });
    }
    if (!logoDataUrl || typeof logoDataUrl !== 'string' || !logoDataUrl.startsWith('data:image/')) {
      return res.status(400).json({ status: 'error', message: 'Valid image file or link is required' });
    }
    const base64 = logoDataUrl.split(',')[1];
    if (!base64) {
      return res.status(400).json({ status: 'error', message: 'Invalid image data' });
    }
    const buf = Buffer.from(base64, 'base64');
    fs.writeFileSync(CUSTOM_PUBLIC_LOGO, buf);
    await regeneratePwaIconsFromBuffer(buf);
    const savedLink = await googleService.saveAppLogoToDrive(buf, 'app');
    if (typeof savedLink === 'string' && savedLink.startsWith('http')) {
      persistedBrandingUrls.appLogoUrl = savedLink;
    }
    logoRestorePromise = Promise.resolve(true);

    const logoUrl = `/custom-logo.png?v=${Date.now()}`;
    res.json({
      status: 'success',
      message: 'App logo & install icon updated and saved!',
      logoUrl,
      savedAppLogoLink: persistedBrandingUrls.appLogoUrl || ''
    });
  } catch (err) {
    res.status(500).json({ status: 'error', message: 'Failed to save logo: ' + err.message });
  }
});

app.post('/api/branding/photo-logo', auth.requireSuperAdmin, async (req, res) => {
  try {
    const { logoDataUrl, logoLink } = req.body;
    if (logoLink && typeof logoLink === 'string' && logoLink.trim().startsWith('http')) {
      const cleanLink = googleService.extractDriveDirectImageUrl(logoLink.trim());
      const resp = await fetch(cleanLink);
      const ctype = (resp.headers.get('content-type') || '').toLowerCase();
      if (!resp.ok || !ctype.startsWith('image/')) {
        return res.status(400).json({ status: 'error', message: 'Could not download an image from that link. Make sure the Drive file is shared as Anyone with the link.' });
      }
      const buf = Buffer.from(await resp.arrayBuffer());
      fs.writeFileSync(CUSTOM_PHOTO_LOGO, buf);
      fs.writeFileSync(SERVER_WATERMARK_LOGO, buf);
      videoWatermark.reloadLogo();
      await googleService.saveBrandingUrlToSheet('photo', cleanLink);
      persistedBrandingUrls.photoLogoUrl = cleanLink;
      logoRestorePromise = Promise.resolve(true);
      return res.json({
        status: 'success',
        message: 'Photo & Video watermark logo link saved & applied!',
        photoLogoUrl: `/custom-photo-logo.png?v=${Date.now()}`,
        savedPhotoLogoLink: cleanLink
      });
    }
    if (!logoDataUrl || typeof logoDataUrl !== 'string' || !logoDataUrl.startsWith('data:image/')) {
      return res.status(400).json({ status: 'error', message: 'Valid image file or link is required' });
    }
    const base64 = logoDataUrl.split(',')[1];
    if (!base64) {
      return res.status(400).json({ status: 'error', message: 'Invalid image data' });
    }
    const buf = Buffer.from(base64, 'base64');
    fs.writeFileSync(CUSTOM_PHOTO_LOGO, buf);
    fs.writeFileSync(SERVER_WATERMARK_LOGO, buf);
    videoWatermark.reloadLogo();
    const savedLink = await googleService.saveAppLogoToDrive(buf, 'photo');
    if (typeof savedLink === 'string' && savedLink.startsWith('http')) {
      persistedBrandingUrls.photoLogoUrl = savedLink;
    }
    logoRestorePromise = Promise.resolve(true);

    const photoLogoUrl = `/custom-photo-logo.png?v=${Date.now()}`;
    res.json({
      status: 'success',
      message: 'Photo & Video watermark logo updated and saved!',
      photoLogoUrl,
      savedPhotoLogoLink: persistedBrandingUrls.photoLogoUrl || ''
    });
  } catch (err) {
    res.status(500).json({ status: 'error', message: 'Failed to save photo logo: ' + err.message });
  }
});

// Regenerate white-background PWA icons on startup if a custom logo exists, or restore from Google Drive
if (fs.existsSync(CUSTOM_PUBLIC_LOGO)) {
  regeneratePwaIconsFromBuffer(fs.readFileSync(CUSTOM_PUBLIC_LOGO));
} else {
  ensurePersistentAppLogoLoaded();
}

// ==========================================
// WEB PUSH NOTIFICATION & DEVICE MAPPING API
// ==========================================
app.get('/api/push/vapid-public-key', auth.requireAuth, async (req, res) => {
  try {
    const publicKey = await pushService.getPublicVapidKey();
    res.json({ status: 'success', publicKey });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/push/subscribe', auth.requireAuth, async (req, res) => {
  try {
    const result = await pushService.subscribeDevice(req.session.user, req.body || {});
    if (result.status === 'error') return res.status(400).json(result);
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/push/unsubscribe', auth.requireAuth, async (req, res) => {
  try {
    const result = await pushService.unsubscribeDevice(req.body || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/push/test', auth.requireAuth, async (req, res) => {
  try {
    const result = await pushService.sendTestNotification(req.session.user);
    if (result.status === 'error') return res.status(400).json(result);
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// ==========================================
// SECRET 1-TO-1 CHAT API (STRICTLY SCOPED TO SENDER & RECEIVER)
// ==========================================
app.get('/api/secret-chat/access', auth.requireSuperAdmin, async (req, res) => {
  try {
    const result = await homeworkService.getSecretChatAccessConfig(req.session.user);
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/secret-chat/access', auth.requireSuperAdmin, async (req, res) => {
  try {
    const result = await homeworkService.saveSecretChatAccessConfig(req.session.user, req.body || {});
    if (result.status === 'success') {
      broadcastLiveSync('secretChatAccess', req.originalUrl || req.url, '');
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/secret-chat/users', auth.requireAuth, async (req, res) => {
  try {
    if (req.session && req.session.user && req.session.user.username) {
      touchSecretChatLastSeen(req.session.user.username);
    }
    const result = await homeworkService.getSecretChatPeers(req.session.user);
    if (result.status === 'error') return res.status(403).json(result);
    if (Array.isArray(result.peers) && result.peers.length > 0) {
      const sheetUsers = await googleService.getUsersFromSheet().catch(() => ({}));
      const photoMap = {};
      Object.keys(sheetUsers || {}).forEach(k => {
        const entry = sheetUsers[k];
        if (entry && typeof entry === 'object' && entry.photoUrl) {
          photoMap[String(k).trim().toLowerCase()] = entry.photoUrl;
        }
      });
      result.peers.forEach(p => {
        const low = String(p.username || '').trim().toLowerCase();
        p.photoUrl = photoMap[low] || '';
        p.online = isSecretChatUserOnline(low);
        p.lastSeen = p.online ? Date.now() : (secretChatLastSeenMap.get(low) || null);
      });
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/secret-chat/unread', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.getSecretChatUnreadStatus(req.session.user);
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/secret-chat/messages', auth.requireAuth, async (req, res) => {
  try {
    const peer = String(req.query.peer || '').trim();
    const result = await homeworkService.getSecretChatMessages(req.session.user, peer);
    if (result.status === 'error') return res.status(403).json(result);
    if (result.deletedCount > 0 && liveSyncClients.size > 0) {
      const me = String((req.session.user && req.session.user.username) || '').trim();
      const payload = `data: ${JSON.stringify({ domain: 'secretChat', sender: me, target: peer, seenCleared: true, ts: Date.now() })}\n\n`;
      for (const clientRes of liveSyncClients) {
        try { clientRes.write(payload); } catch (e) { liveSyncClients.delete(clientRes); }
      }
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/secret-chat/send', auth.requireAuth, async (req, res) => {
  try {
    const result = await homeworkService.sendSecretChatMessage(req.session.user, req.body || {});
    if (result.status === 'success') {
      const sender = String((req.session.user && req.session.user.username) || '').trim();
      const target = String((req.body && req.body.peer) || '').trim();
      if (liveSyncClients.size > 0) {
        const payload = `data: ${JSON.stringify({ domain: 'secretChat', sender, target, message: result.message || null, repliedCleared: !!result.repliedCleared, ts: Date.now() })}\n\n`;
        for (const clientRes of liveSyncClients) {
          try { clientRes.write(payload); } catch (e) { liveSyncClients.delete(clientRes); }
        }
      }
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/secret-chat/activity', auth.requireAuth, (req, res) => {
  try {
    const sender = String((req.session.user && req.session.user.username) || '').trim();
    if (sender) touchSecretChatLastSeen(sender);
    const target = String((req.body && req.body.peer) || '').trim();
    const state = String((req.body && req.body.state) || 'idle').trim().toLowerCase();
    if (sender && target) {
      broadcastSecretChatPayload({ domain: 'secretChatActivity', sender, target, state, ts: Date.now() });
    }
    res.json({ status: 'success' });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/secret-chat/theme', auth.requireAuth, async (req, res) => {
  try {
    const sender = String((req.session.user && req.session.user.username) || '').trim();
    const target = String((req.body && req.body.peer) || '').trim();
    const result = await homeworkService.saveSecretChatRoomTheme(req.session.user, target, req.body || {});
    if (result.status === 'success' && sender && target) {
      broadcastSecretChatPayload({ domain: 'secretChatTheme', sender, target, theme: result.theme, ts: Date.now() });
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/secret-chat/theme-image', auth.requireAuth, (req, res) => {
  upload.single('file')(req, res, async (uploadErr) => {
    if (uploadErr) {
      return res.status(400).json({ status: 'error', message: uploadErr.message || 'Image upload failed.' });
    }
    try {
      const sender = String((req.session.user && req.session.user.username) || '').trim();
      const target = String((req.body && req.body.peer) || '').trim();
      const result = await homeworkService.saveSecretChatRoomThemeImage(req.session.user, target, req.file || null);
      if (result.status === 'success' && sender && target) {
        broadcastSecretChatPayload({ domain: 'secretChatTheme', sender, target, theme: result.theme, ts: Date.now() });
      }
      res.json(result);
    } catch (err) {
      res.status(500).json({ status: 'error', message: err.message });
    }
  });
});

app.post('/api/secret-chat/send-media', auth.requireAuth, (req, res) => {
  upload.single('file')(req, res, async (uploadErr) => {
    if (uploadErr) {
      return res.status(400).json({ status: 'error', message: uploadErr.message || 'File upload failed.' });
    }
    try {
      const result = await homeworkService.sendSecretChatMedia(req.session.user, req.body || {}, req.file || null);
      if (result.status === 'success') {
        const sender = String((req.session.user && req.session.user.username) || '').trim();
        const target = String((req.body && req.body.peer) || '').trim();
        if (liveSyncClients.size > 0) {
          const payload = `data: ${JSON.stringify({ domain: 'secretChat', sender, target, message: result.message || null, repliedCleared: !!result.repliedCleared, ts: Date.now() })}\n\n`;
          for (const clientRes of liveSyncClients) {
            try { clientRes.write(payload); } catch (e) { liveSyncClients.delete(clientRes); }
          }
        }
      }
      res.json(result);
    } catch (err) {
      res.status(500).json({ status: 'error', message: err.message });
    }
  });
});

app.get('/api/secret-chat/media', auth.requireAuth, async (req, res) => {
  try {
    const objectPath = String((req.query && req.query.path) || '').trim();
    const result = await homeworkService.getSecretChatMediaSignedUrl(req.session.user, objectPath);
    if (result.status !== 'success' || !result.signedUrl) {
      return res.status(403).send(result.message || 'Access denied');
    }
    res.redirect(302, result.signedUrl);
  } catch (err) {
    res.status(500).send(err.message);
  }
});

app.post('/api/secret-chat/delete-messages', auth.requireAuth, async (req, res) => {
  try {
    const peer = String((req.body && req.body.peer) || '').trim();
    const ids = Array.isArray(req.body && req.body.ids) ? req.body.ids : [];
    const result = await homeworkService.deleteSelectedSecretChatMessages(req.session.user, peer, ids);
    if (result.status === 'success' && Array.isArray(result.deletedIds) && result.deletedIds.length > 0) {
      const sender = String((req.session.user && req.session.user.username) || '').trim();
      broadcastSecretChatPayload({ domain: 'secretChat', sender, target: peer, deletedIds: result.deletedIds, ts: Date.now() });
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.delete('/api/secret-chat/clear', auth.requireAuth, async (req, res) => {
  try {
    const peer = String((req.query && req.query.peer) || '').trim();
    const result = await homeworkService.clearSecretChat(req.session.user, peer);
    if (result.status === 'success') {
      const sender = String((req.session.user && req.session.user.username) || '').trim();
      if (liveSyncClients.size > 0) {
        const payload = `data: ${JSON.stringify({ domain: 'secretChat', sender, target: peer, ts: Date.now() })}\n\n`;
        for (const clientRes of liveSyncClients) {
          try { clientRes.write(payload); } catch (e) { liveSyncClients.delete(clientRes); }
        }
      }
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

/* ==========================================================================
   ANONYMOUS SUGGESTION BOX WITH AI & STRICT CONTENT MODERATION
   ========================================================================== */

const SUGGESTIONS_DATA_DIR = path.join(__dirname, 'data');
const SUGGESTIONS_FILE = path.join(SUGGESTIONS_DATA_DIR, 'suggestions.json');

function readSuggestionsStore() {
  try {
    if (fs.existsSync(SUGGESTIONS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SUGGESTIONS_FILE, 'utf8'));
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {
    console.error('Error reading suggestions store:', e.message);
  }
  return [];
}

function writeSuggestionsStore(items) {
  try {
    if (!fs.existsSync(SUGGESTIONS_DATA_DIR)) {
      fs.mkdirSync(SUGGESTIONS_DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(SUGGESTIONS_FILE, JSON.stringify(items, null, 2));
  } catch (e) {
    console.error('Error writing suggestions store:', e.message);
  }
}

function checkSuggestionRuleFilter(text) {
  const raw = String(text || '');
  const lower = raw.toLowerCase();
  const normalized = lower
    .replace(/[@]/g, 'a')
    .replace(/[1!|]/g, 'i')
    .replace(/[3]/g, 'e')
    .replace(/[0]/g, 'o')
    .replace(/[$5]/g, 's')
    .replace(/[7]/g, 't')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const collapsed = normalized.replace(/\s+/g, '');

  const bannedWords = [
    'fuck', 'fucking', 'fucker', 'motherfucker', 'bitch', 'bitches', 'bastard',
    'asshole', 'dick', 'pussy', 'cunt', 'whore', 'slut', 'cock', 'bullshit',
    'shit', 'crap', 'idiot', 'moron', 'stupid', 'dumbass', 'loser', 'retard',
    'suck', 'bloody', 'hell', 'chutiya', 'chutiye', 'madarchod', 'behenchod',
    'bhenchod', 'bhosdike', 'bhosdi', 'harami', 'haramkhor', 'kamina', 'kamine',
    'kutte', 'kutta', 'kutti', 'gandu', 'randi', 'sala', 'saala', 'kaminey',
    'ullu', 'bewakoof', 'gadha', 'nalayak', 'suar', 'louda', 'lavda', 'lauda',
    'chut', 'lund', 'gaand', 'terimaki', 'bewarsi', 'thooku', 'sule', 'bolimaga',
    'ninajji', 'keya', 'soole', 'loafer', 'rascal'
  ];

  const violencePatterns = [
    /\bkill\b/, /\bmurder\b/, /\bstab\b/, /\bshoot\b/, /\bbomb\b/, /\bsuicide\b/,
    /\battack\b/, /\bassault\b/, /\brape\b/, /\bbeat\s+(you|him|her|them|up)\b/,
    /\bslap\s+(you|him|her|them)\b/, /\bpunch\s+(you|him|her|them)\b/,
    /\bdestroy\s+(you|him|her|them)\b/, /\bhurt\s+(you|him|her|them)\b/,
    /\bburn\s+(you|him|her|them|school)\b/, /\bbreak\s+(your|his|her)\b/,
    /\bgo\s+die\b/, /\bhang\s+yourself\b/, /\bthreaten\b/, /\bweapon\b/,
    /\bknife\b/, /\bgun\b/, /\bbloodshed\b/
  ];

  for (const w of bannedWords) {
    const re = new RegExp(`\\b${w}\\b`, 'i');
    if (re.test(normalized) || (w.length >= 5 && collapsed.includes(w))) {
      return {
        allowed: false,
        category: 'abuse',
        reason: 'Bad words or abusive language are strictly prohibited.'
      };
    }
  }

  for (const pat of violencePatterns) {
    if (pat.test(normalized) || pat.test(lower)) {
      return {
        allowed: false,
        category: 'violence',
        reason: 'Violent words or threats are strictly prohibited.'
      };
    }
  }

  return { allowed: true, category: 'safe', reason: '' };
}

async function moderateSuggestionText(message) {
  const ruleRes = checkSuggestionRuleFilter(message);
  if (!ruleRes.allowed) {
    return { ...ruleRes, engine: 'rule-filter' };
  }

  const apiKey = (process.env.GEMINI_API_KEY || process.env['Gemini API Key'] || '').trim();
  if (!apiKey) {
    return { allowed: true, category: 'safe', reason: '', engine: 'rule-filter' };
  }

  const prompt = [
    'You are a strict school content moderator for an anonymous staff suggestion box.',
    'Check the following message for ANY bad words, profanity, slurs, insults, personal attacks, harassment, bullying, threats, or violent language (in English, Hindi, Kannada, or transliterated text).',
    'Constructive professional feedback or appreciation is ALLOWED.',
    'Return ONLY strict JSON with no markdown:',
    '{"allowed": true or false, "category": "safe"|"profanity"|"violence"|"abuse"|"harassment", "reason": "short 1-sentence reason if blocked, else empty"}',
    '',
    `Message: """${String(message).slice(0, 1200)}"""`
  ].join('\n');

  try {
    const gResult = await callGeminiWithFallback(apiKey, {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.1, maxOutputTokens: 200 }
    });
    if (gResult && gResult.ok && gResult.json) {
      const textOut =
        gResult.json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const jsonMatch = textOut.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        if (parsed && parsed.allowed === false) {
          return {
            allowed: false,
            category: parsed.category || 'abuse',
            reason: parsed.reason || 'AI blocked this message because bad words, violence, or abusive language are strictly prohibited.',
            engine: 'gemini-ai'
          };
        }
        return { allowed: true, category: 'safe', reason: '', engine: 'gemini-ai' };
      }
    }
  } catch (e) {
    console.warn('AI suggestion moderation fallback to rule filter:', e.message);
  }

  return { allowed: true, category: 'safe', reason: '', engine: 'rule-filter' };
}

app.get('/api/suggestions/staff', auth.requireAuth, async (req, res) => {
  try {
    const result = await googleService.getUsersListForAdmin();
    const list = (result && Array.isArray(result.data) ? result.data : [])
      .filter(u => u && u.username && !String(u.username).startsWith('__BRANDING_'))
      .map(u => ({
        username: String(u.username).trim(),
        fullName: String(u.fullName || u.username).trim(),
        details: String(u.details || '').trim(),
        assignedClass: String(u.assignedClass || '').trim()
      }))
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
    res.json({ status: 'success', staff: list });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/suggestions', auth.requireAuth, async (req, res) => {
  try {
    const { recipientUsername, category, message } = req.body || {};
    const cleanRecipient = String(recipientUsername || '').trim();
    const cleanCategory = String(category || 'General').trim().slice(0, 40) || 'General';
    const cleanMessage = String(message || '').trim();

    if (!cleanRecipient) {
      return res.status(400).json({ status: 'error', message: 'Please select a staff member.' });
    }
    if (cleanMessage.length < 3) {
      return res.status(400).json({ status: 'error', message: 'Please write a message (at least 3 characters).' });
    }
    if (cleanMessage.length > 1000) {
      return res.status(400).json({ status: 'error', message: 'Message must be under 1000 characters.' });
    }

    const moderation = await moderateSuggestionText(`${cleanCategory}: ${cleanMessage}`);
    if (!moderation.allowed) {
      return res.status(400).json({
        status: 'error',
        moderated: true,
        category: moderation.category,
        message: moderation.reason || 'Strictly prohibited: bad words, violence, or abusive language are not allowed.'
      });
    }

    const usersRes = await googleService.getUsersListForAdmin().catch(() => ({ data: [] }));
    const usersList = (usersRes && Array.isArray(usersRes.data)) ? usersRes.data : [];
    const recipientObj = usersList.find(
      u => u && String(u.username || '').trim().toLowerCase() === cleanRecipient.toLowerCase()
    );
    if (!recipientObj) {
      return res.status(404).json({ status: 'error', message: 'Selected staff member was not found.' });
    }

    const me = req.session.user || {};
    const record = {
      id: `sug_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      senderUsername: String(me.username || '').trim(),
      senderName: String(me.fullName || me.username || 'Staff').trim(),
      senderRole: String(me.details || '').trim(),
      recipientUsername: String(recipientObj.username).trim(),
      recipientName: String(recipientObj.fullName || recipientObj.username).trim(),
      category: cleanCategory,
      message: cleanMessage,
      moderationEngine: moderation.engine || 'rule-filter',
      readAt: null,
      createdAt: new Date().toISOString()
    };

    const all = readSuggestionsStore();
    all.unshift(record);
    writeSuggestionsStore(all.slice(0, 2000));
    broadcastLiveSync('suggestions', req.originalUrl || req.url, '');
    if (liveSyncClients.size > 0) {
      const payload = `data: ${JSON.stringify({
        domain: 'suggestionNew',
        recipientUsername: record.recipientUsername,
        category: record.category,
        ts: Date.now()
      })}\n\n`;
      for (const clientRes of liveSyncClients) {
        try { clientRes.write(payload); } catch (e) { liveSyncClients.delete(clientRes); }
      }
    }

    res.json({
      status: 'success',
      message: `Suggestion sent anonymously to ${record.recipientName}!`,
      moderationEngine: record.moderationEngine
    });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/suggestions/unread', auth.requireAuth, (req, res) => {
  try {
    const meLower = String((req.session.user && req.session.user.username) || '').trim().toLowerCase();
    const all = readSuggestionsStore();
    const unreadCount = all.filter(
      item => String(item.recipientUsername || '').trim().toLowerCase() === meLower && !item.readAt
    ).length;
    res.json({ status: 'success', unreadCount });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/suggestions/inbox', auth.requireAuth, (req, res) => {
  try {
    const meLower = String((req.session.user && req.session.user.username) || '').trim().toLowerCase();
    const all = readSuggestionsStore();
    const nowIso = new Date().toISOString();
    let dirty = false;
    const inbox = all
      .filter(item => String(item.recipientUsername || '').trim().toLowerCase() === meLower)
      .map(item => {
        if (!item.readAt) {
          item.readAt = nowIso;
          dirty = true;
        }
        return {
          id: item.id,
          category: item.category || 'General',
          message: item.message,
          createdAt: item.createdAt,
          senderDisplay: 'Anonymous Staff'
        };
      });
    if (dirty) writeSuggestionsStore(all);
    res.json({ status: 'success', suggestions: inbox });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.get('/api/suggestions/all', auth.requireSuperAdmin, (req, res) => {
  try {
    const all = readSuggestionsStore();
    res.json({ status: 'success', suggestions: all });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.delete('/api/suggestions/:id', auth.requireSuperAdmin, (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    const all = readSuggestionsStore();
    const next = all.filter(item => item.id !== id);
    if (next.length === all.length) {
      return res.status(404).json({ status: 'error', message: 'Suggestion not found.' });
    }
    writeSuggestionsStore(next);
    broadcastLiveSync('suggestions', req.originalUrl || req.url, '');
    res.json({ status: 'success', message: 'Suggestion deleted.' });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

/* ==========================================================================
   WEBAUTHN DEVICE LOCK UNLOCK (FINGERPRINT / FACE / PIN / WINDOWS HELLO)
   ========================================================================== */

const WEBAUTHN_CREDS_FILE = path.join(SUGGESTIONS_DATA_DIR, 'webauthn_creds.json');
const webauthnChallengeStore = new Map();

function readWebAuthnCreds() {
  try {
    if (fs.existsSync(WEBAUTHN_CREDS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(WEBAUTHN_CREDS_FILE, 'utf8'));
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {
    console.error('Error reading WebAuthn credentials:', e.message);
  }
  return [];
}

function writeWebAuthnCreds(creds) {
  try {
    if (!fs.existsSync(SUGGESTIONS_DATA_DIR)) {
      fs.mkdirSync(SUGGESTIONS_DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(WEBAUTHN_CREDS_FILE, JSON.stringify(creds, null, 2));
  } catch (e) {
    console.error('Error writing WebAuthn credentials:', e.message);
  }
}

function signWebAuthnCredToken(cred) {
  const payloadObj = {
    credentialId: String(cred.credentialId || ''),
    username: String(cred.username || ''),
    fullName: String(cred.fullName || ''),
    publicKeySpki: String(cred.publicKeySpki || ''),
    alg: Number(cred.alg) || -7
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', config.sessionSecret).update(`wa:${payloadB64}`).digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifyWebAuthnCredToken(token) {
  try {
    if (!token || typeof token !== 'string') return null;
    const dot = token.indexOf('.');
    if (dot === -1) return null;
    const payloadB64 = token.slice(0, dot);
    const sig = token.slice(dot + 1);
    if (!payloadB64 || !sig) return null;
    const expectedSig = crypto.createHmac('sha256', config.sessionSecret).update(`wa:${payloadB64}`).digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!parsed || !parsed.credentialId || !parsed.username || !parsed.publicKeySpki) return null;
    return {
      credentialId: String(parsed.credentialId),
      username: String(parsed.username),
      fullName: String(parsed.fullName || parsed.username),
      publicKeySpki: String(parsed.publicKeySpki),
      alg: Number(parsed.alg) || -7,
      signCount: 0
    };
  } catch (e) {
    return null;
  }
}

function getWebAuthnRpId(req) {
  const hostHeader = String((req && req.headers && (req.headers['x-forwarded-host'] || req.headers.host)) || '').split(',')[0].trim();
  const hostOnly = hostHeader.replace(/:\d+$/, '').toLowerCase();
  return hostOnly || String(req.hostname || 'localhost').toLowerCase();
}

function issueWebAuthnChallenge(extra = {}) {
  const now = Date.now();
  for (const [k, v] of webauthnChallengeStore.entries()) {
    if (!v || now - v.createdAt > 120000) webauthnChallengeStore.delete(k);
  }
  const challenge = crypto.randomBytes(32).toString('base64url');
  webauthnChallengeStore.set(challenge, { ...extra, createdAt: now });
  return challenge;
}

function consumeWebAuthnChallenge(challenge) {
  const entry = webauthnChallengeStore.get(challenge);
  if (!entry) return null;
  webauthnChallengeStore.delete(challenge);
  if (Date.now() - entry.createdAt > 120000) return null;
  return entry;
}

app.get('/api/auth/webauthn/status', auth.requireAuth, async (req, res) => {
  try {
    const meLower = String((req.session.user && req.session.user.username) || '').trim().toLowerCase();
    const allCreds = await homeworkService.loadWebAuthnCredsFromDb();
    const creds = allCreds.filter(c => String(c.username || '').trim().toLowerCase() === meLower);
    res.json({
      status: 'success',
      enrolledCount: creds.length,
      credentialIds: creds.map(c => c.credentialId)
    });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/auth/webauthn/has-device-lock', async (req, res) => {
  try {
    const { username, credentialId } = req.body || {};
    const allCreds = await homeworkService.loadWebAuthnCredsFromDb();
    let matched = [];
    if (credentialId) {
      matched = allCreds.filter(c => c.credentialId === String(credentialId));
    }
    if (matched.length === 0 && username) {
      const uLow = String(username).trim().toLowerCase();
      matched = allCreds.filter(c => String(c.username || '').trim().toLowerCase() === uLow);
    }
    res.json({
      status: 'success',
      hasDeviceLock: matched.length > 0,
      count: matched.length
    });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/auth/webauthn/register-options', auth.requireAuth, async (req, res) => {
  try {
    const user = req.session.user;
    const rpId = getWebAuthnRpId(req);
    const challenge = issueWebAuthnChallenge({ mode: 'register', username: user.username, rpId });
    const allCreds = await homeworkService.loadWebAuthnCredsFromDb();
    const existingCredIds = allCreds
      .filter(c => String(c.username || '').trim().toLowerCase() === String(user.username).trim().toLowerCase())
      .map(c => ({ type: 'public-key', id: c.credentialId, transports: ['internal'] }));

    res.json({
      status: 'success',
      options: {
        challenge,
        rp: { name: 'MySuccess', id: rpId },
        user: {
          id: Buffer.from(String(user.username), 'utf8').toString('base64url'),
          name: String(user.username),
          displayName: String(user.fullName || user.username)
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 }
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred'
        },
        excludeCredentials: existingCredIds,
        timeout: 60000,
        attestation: 'none'
      }
    });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/auth/webauthn/register-verify', auth.requireAuth, async (req, res) => {
  try {
    const { credentialId, clientDataJSON, authenticatorData, publicKeySpki, alg, deviceLabel } = req.body || {};
    if (!credentialId || !clientDataJSON || !authenticatorData || !publicKeySpki) {
      return res.status(400).json({ status: 'error', message: 'Incomplete device lock registration payload.' });
    }
    const clientDataBuf = Buffer.from(clientDataJSON, 'base64url');
    const clientData = JSON.parse(clientDataBuf.toString('utf8'));
    if (clientData.type !== 'webauthn.create') {
      return res.status(400).json({ status: 'error', message: 'Invalid WebAuthn registration type.' });
    }
    const chEntry = consumeWebAuthnChallenge(clientData.challenge);
    if (!chEntry || chEntry.mode !== 'register' || chEntry.username !== req.session.user.username) {
      return res.status(400).json({ status: 'error', message: 'Registration challenge expired. Please try again.' });
    }

    const authDataBuf = Buffer.from(authenticatorData, 'base64url');
    if (authDataBuf.length < 37) {
      return res.status(400).json({ status: 'error', message: 'Invalid authenticator data.' });
    }
    const rpIdHash = authDataBuf.subarray(0, 32);
    const expectedRpHash = crypto.createHash('sha256').update(chEntry.rpId).digest();
    if (!crypto.timingSafeEqual(rpIdHash, expectedRpHash)) {
      return res.status(400).json({ status: 'error', message: 'Domain mismatch for device lock credential.' });
    }
    const flags = authDataBuf[32];
    if ((flags & 0x01) === 0 || (flags & 0x04) === 0) {
      return res.status(400).json({ status: 'error', message: 'Device lock user verification is required.' });
    }

    const spkiBuf = Buffer.from(publicKeySpki, 'base64url');
    crypto.createPublicKey({ key: spkiBuf, format: 'der', type: 'spki' });

    const signCount = authDataBuf.readUInt32BE(33);
    const loadedCreds = await homeworkService.loadWebAuthnCredsFromDb(true);
    const existing = loadedCreds.find(c => c.credentialId === String(credentialId));
    const allCreds = loadedCreds.filter(c => c.credentialId !== String(credentialId));
    const nowIso = new Date().toISOString();
    const newCred = {
      credentialId: String(credentialId),
      username: String(req.session.user.username),
      fullName: String(req.session.user.fullName || req.session.user.username),
      publicKeySpki: String(publicKeySpki),
      alg: Number(alg) || -7,
      signCount,
      deviceLabel: String(deviceLabel || 'This Device').slice(0, 80),
      createdAt: (existing && existing.createdAt) || nowIso,
      lastUsedAt: (existing && existing.lastUsedAt) || '',
      updatedAt: nowIso
    };
    allCreds.push(newCred);
    await homeworkService.saveWebAuthnCredsToDb(allCreds);

    res.json({
      status: 'success',
      credentialId: String(credentialId),
      credToken: signWebAuthnCredToken(newCred),
      message: 'Device lock unlock enabled on this device!'
    });
  } catch (err) {
    res.status(400).json({ status: 'error', message: err.message || 'Device lock registration failed.' });
  }
});

app.post('/api/auth/webauthn/login-options', async (req, res) => {
  try {
    const { credentialId, username, credToken } = req.body || {};
    const allCreds = await homeworkService.loadWebAuthnCredsFromDb();
    let matched = [];
    if (credentialId) {
      matched = allCreds.filter(c => c.credentialId === String(credentialId));
    }
    if (matched.length === 0 && username) {
      const uLow = String(username).trim().toLowerCase();
      matched = allCreds.filter(c => String(c.username || '').trim().toLowerCase() === uLow);
    }
    if (matched.length === 0 && credToken) {
      const recovered = verifyWebAuthnCredToken(credToken);
      if (recovered && (!credentialId || recovered.credentialId === String(credentialId))) {
        const nextCreds = allCreds.filter(c => c.credentialId !== recovered.credentialId);
        nextCreds.push({ ...recovered, updatedAt: new Date().toISOString() });
        await homeworkService.saveWebAuthnCredsToDb(nextCreds);
        matched = [recovered];
      }
    }
    if (matched.length === 0) {
      return res.status(404).json({ status: 'error', code: 'WEBAUTHN_NOT_REGISTERED', message: 'No device lock registered for this account on this server. Please sign in with password.' });
    }
    const rpId = getWebAuthnRpId(req);
    const challenge = issueWebAuthnChallenge({ mode: 'login', rpId });
    res.json({
      status: 'success',
      options: {
        challenge,
        rpId,
        allowCredentials: matched.map(c => ({
          type: 'public-key',
          id: c.credentialId,
          transports: ['internal']
        })),
        userVerification: 'required',
        timeout: 60000
      }
    });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.post('/api/auth/webauthn/login-verify', async (req, res) => {
  try {
    const { credentialId, clientDataJSON, authenticatorData, signature, credToken } = req.body || {};
    if (!credentialId || !clientDataJSON || !authenticatorData || !signature) {
      return res.status(400).json({ status: 'error', message: 'Incomplete device lock assertion.' });
    }

    const allCreds = await homeworkService.loadWebAuthnCredsFromDb();
    let cred = allCreds.find(c => c.credentialId === String(credentialId));
    if (!cred && credToken) {
      const recovered = verifyWebAuthnCredToken(credToken);
      if (recovered && recovered.credentialId === String(credentialId)) {
        cred = recovered;
        allCreds.push(cred);
      }
    }
    if (!cred) {
      return res.status(404).json({ status: 'error', code: 'WEBAUTHN_NOT_REGISTERED', message: 'Device lock credential not found. Please sign in with password.' });
    }

    const clientDataBuf = Buffer.from(clientDataJSON, 'base64url');
    const clientData = JSON.parse(clientDataBuf.toString('utf8'));
    if (clientData.type !== 'webauthn.get') {
      return res.status(400).json({ status: 'error', message: 'Invalid WebAuthn login type.' });
    }
    const chEntry = consumeWebAuthnChallenge(clientData.challenge);
    if (!chEntry || chEntry.mode !== 'login') {
      return res.status(400).json({ status: 'error', message: 'Device lock challenge expired. Please try again.' });
    }

    const authDataBuf = Buffer.from(authenticatorData, 'base64url');
    if (authDataBuf.length < 37) {
      return res.status(400).json({ status: 'error', message: 'Invalid authenticator data.' });
    }
    const rpIdHash = authDataBuf.subarray(0, 32);
    const expectedRpHash = crypto.createHash('sha256').update(chEntry.rpId).digest();
    if (!crypto.timingSafeEqual(rpIdHash, expectedRpHash)) {
      return res.status(400).json({ status: 'error', message: 'Domain mismatch for device lock.' });
    }
    const flags = authDataBuf[32];
    if ((flags & 0x01) === 0 || (flags & 0x04) === 0) {
      return res.status(400).json({ status: 'error', message: 'Device lock verification was not completed.' });
    }

    const clientDataHash = crypto.createHash('sha256').update(clientDataBuf).digest();
    const signedPayload = Buffer.concat([authDataBuf, clientDataHash]);
    const pubKeyObj = crypto.createPublicKey({
      key: Buffer.from(cred.publicKeySpki, 'base64url'),
      format: 'der',
      type: 'spki'
    });
    const sigBuf = Buffer.from(signature, 'base64url');
    const isValid = crypto.createVerify('SHA256').update(signedPayload).verify(pubKeyObj, sigBuf);
    if (!isValid) {
      return res.status(401).json({ status: 'error', message: 'Device lock signature verification failed.' });
    }

    const newCount = authDataBuf.readUInt32BE(33);
    if (newCount > 0 && cred.signCount > 0 && newCount <= cred.signCount) {
      return res.status(401).json({ status: 'error', message: 'Device lock counter check failed.' });
    }
    const users = await googleService.getUsersFromSheet().catch(() => ({}));
    let matchedUsername = cred.username;
    let userRec = null;
    for (const uKey in users) {
      if (uKey.toLowerCase() === String(cred.username).trim().toLowerCase()) {
        matchedUsername = uKey;
        userRec = users[uKey];
        break;
      }
    }

    const nowIso = new Date().toISOString();
    cred.signCount = newCount;
    cred.lastUsedAt = nowIso;
    cred.updatedAt = nowIso;
    if (userRec && userRec.fullName) cred.fullName = String(userRec.fullName);
    await homeworkService.saveWebAuthnCredsToDb(allCreds);

    const sessionUser = {
      username: matchedUsername,
      fullName: (userRec && userRec.fullName) || cred.fullName || '',
      assignedClass: (userRec && userRec.assignedClass) || '',
      assignedClasses: (userRec && userRec.assignedClasses) || '',
      assignedSubjects: (userRec && userRec.assignedSubjects) || '',
      photoUrl: (userRec && userRec.photoUrl) || '',
      details: (userRec && userRec.details) || '',
      mustChangePassword: !!(userRec && userRec.password === 'Success@123'),
      timestamp: Date.now()
    };
    req.session.user = sessionUser;
    auth.setSignedSessionCookie(res, sessionUser);
    const secretChatAllowed = await homeworkService.hasSecretChatAccess(sessionUser).catch(() => false);

    return req.session.save((err) => {
      if (err) console.error('Session save error:', err);
      res.json({
        status: 'success',
        ...sessionUser,
        credToken: signWebAuthnCredToken(cred),
        secretChatAllowed,
        message: 'Unlocked with device lock!'
      });
    });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

app.delete('/api/auth/webauthn/:credentialId', auth.requireAuth, async (req, res) => {
  try {
    const cid = String(req.params.credentialId || '').trim();
    const meLower = String((req.session.user && req.session.user.username) || '').trim().toLowerCase();
    const allCreds = await homeworkService.loadWebAuthnCredsFromDb(true);
    const next = allCreds.filter(c => !(c.credentialId === cid && String(c.username || '').trim().toLowerCase() === meLower));
    await homeworkService.saveWebAuthnCredsToDb(next);
    res.json({ status: 'success', message: 'Device lock removed for this device.' });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// Fallback index.html for SPA routing
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Start Server
const server = app.listen(config.port, () => {
  console.log(`=================================================`);
  console.log(` Media Gallery Web App Server Running!`);
  console.log(` URL: http://localhost:${config.port}`);
  console.log(` Mode: ${googleService.isConfigured() ? 'Google Cloud Service Account' : 'Mock Service (Local Testing)'}`);
  console.log(` Secret Chat: ${homeworkService.isSupabaseSecretChatConfigured() ? 'Supabase' : 'Google Apps Script / Fallback'}`);
  console.log(`=================================================`);
  pushService.startPushScheduler();
  setTimeout(() => {
    homeworkService.callGasBridge('getHomeworkBundle').catch(() => {});
    googleService.getUsersFromSheet().catch(() => {});
  }, 4000);
});

// Allow up to 30 minutes for large (up to 500MB) uploads over mobile networks
server.requestTimeout = 30 * 60 * 1000;
server.headersTimeout = 30 * 60 * 1000;
