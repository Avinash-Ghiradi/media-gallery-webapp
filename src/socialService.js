const fs = require('fs');
const path = require('path');
const { google } = require('googleapis');
const config = require('./config');
const googleService = require('./googleService');

const SOCIAL_DATA_FILE = path.join(__dirname, '..', 'data', 'social_autopost.json');
const SOCIAL_SHEET_TAB = 'SocialAutoPost';

let sheetsClient = null;
let sheetEnsured = false;
let cachedState = null;
let publishers = {};
const pendingEventTimers = new Map();
const pendingEventPayloads = new Map();

function getSheetsClient() {
  if (sheetsClient) return sheetsClient;
  try {
    const scopes = ['https://www.googleapis.com/auth/spreadsheets'];
    let auth = null;
    if (config.serviceAccountEmail && config.privateKey) {
      auth = new google.auth.JWT(config.serviceAccountEmail, null, config.privateKey, scopes);
    } else if (fs.existsSync(config.googleCredentialsPath)) {
      let keyFilePath = config.googleCredentialsPath;
      if (fs.statSync(keyFilePath).isDirectory()) {
        const files = fs.readdirSync(keyFilePath).filter(f => f.endsWith('.json'));
        if (files.length > 0) keyFilePath = path.join(keyFilePath, files[0]);
      }
      if (fs.statSync(keyFilePath).isFile()) {
        auth = new google.auth.GoogleAuth({ keyFile: keyFilePath, scopes });
      }
    }
    if (!auth) return null;
    sheetsClient = google.sheets({ version: 'v4', auth });
    return sheetsClient;
  } catch (e) {
    return null;
  }
}

function defaultState() {
  return {
    config: {
      autoPostEnabled: process.env.SOCIAL_AUTOPOST_ENABLED === 'true',
      autoDelayMinutes: Number(process.env.SOCIAL_AUTOPOST_DELAY_MINUTES || 2),
      autoPlatforms: ['facebook', 'instagram', 'threads'],
      schoolHashtags: '#SuccessSchoolIndi #SchoolEvents #Indi #Education',
      useAiCaption: true,
      publicBaseUrl: String(process.env.PUBLIC_BASE_URL || '').trim().replace(/\/+$/, ''),
      fbPageId: String(process.env.FB_PAGE_ID || '').trim(),
      fbAccessToken: String(process.env.FB_PAGE_TOKEN || '').trim(),
      igUserId: String(process.env.IG_USER_ID || '').trim(),
      igAccessToken: String(process.env.IG_ACCESS_TOKEN || '').trim(),
      threadsUserId: String(process.env.THREADS_USER_ID || '').trim(),
      threadsAccessToken: String(process.env.THREADS_ACCESS_TOKEN || '').trim(),
      webhookUrl: String(process.env.SOCIAL_WEBHOOK_URL || '').trim()
    },
    logs: []
  };
}

function readLocalState() {
  try {
    if (fs.existsSync(SOCIAL_DATA_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SOCIAL_DATA_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        const def = defaultState();
        return {
          config: { ...def.config, ...(parsed.config || {}) },
          logs: Array.isArray(parsed.logs) ? parsed.logs.slice(0, 50) : []
        };
      }
    }
  } catch (e) {}
  return defaultState();
}

function writeLocalState(state) {
  try {
    const dir = path.dirname(SOCIAL_DATA_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(SOCIAL_DATA_FILE, JSON.stringify(state, null, 2));
  } catch (e) {}
}

async function ensureSocialSheet() {
  if (sheetEnsured) return true;
  const sheets = getSheetsClient();
  const spreadsheetId = config.usersSheetId || config.homeworkSheetId;
  if (!sheets || !spreadsheetId) return false;
  try {
    const ss = await sheets.spreadsheets.get({ spreadsheetId });
    const exists = (ss.data.sheets || []).some(s => s.properties && s.properties.title === SOCIAL_SHEET_TAB);
    if (!exists) {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: { requests: [{ addSheet: { properties: { title: SOCIAL_SHEET_TAB } } }] }
      });
    }
    const existing = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `${SOCIAL_SHEET_TAB}!A1:B1`
    });
    if (!existing.data.values || existing.data.values.length === 0) {
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `${SOCIAL_SHEET_TAB}!A1`,
        valueInputOption: 'USER_ENTERED',
        requestBody: { values: [['Key', 'JsonValue']] }
      });
    }
    sheetEnsured = true;
    return true;
  } catch (e) {
    return false;
  }
}

async function loadState(force = false) {
  if (cachedState && !force) return cachedState;
  const sheets = getSheetsClient();
  const spreadsheetId = config.usersSheetId || config.homeworkSheetId;
  if (sheets && spreadsheetId) {
    try {
      const ok = await ensureSocialSheet();
      if (ok) {
        const res = await sheets.spreadsheets.values.get({
          spreadsheetId,
          range: `${SOCIAL_SHEET_TAB}!A2:B10`
        });
        const rows = (res.data && res.data.values) || [];
        const def = defaultState();
        let cfg = { ...def.config };
        let logs = [];
        for (const r of rows) {
          if (!r || !r[0] || !r[1]) continue;
          try {
            if (r[0] === 'config') cfg = { ...cfg, ...JSON.parse(r[1]) };
            if (r[0] === 'logs') logs = JSON.parse(r[1]);
          } catch (e) {}
        }
        cachedState = { config: cfg, logs: Array.isArray(logs) ? logs.slice(0, 50) : [] };
        writeLocalState(cachedState);
        return cachedState;
      }
    } catch (e) {}
  }
  cachedState = readLocalState();
  return cachedState;
}

async function saveState(state) {
  cachedState = state;
  writeLocalState(state);
  const sheets = getSheetsClient();
  const spreadsheetId = config.usersSheetId || config.homeworkSheetId;
  if (!sheets || !spreadsheetId) return true;
  try {
    const ok = await ensureSocialSheet();
    if (!ok) return false;
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `${SOCIAL_SHEET_TAB}!A1:B3`,
      valueInputOption: 'USER_ENTERED',
      requestBody: {
        values: [
          ['Key', 'JsonValue'],
          ['config', JSON.stringify(state.config)],
          ['logs', JSON.stringify((state.logs || []).slice(0, 30))]
        ]
      }
    });
    return true;
  } catch (e) {
    return false;
  }
}

function resolvePublicBaseUrl(req, cfgBase) {
  if (cfgBase) return String(cfgBase).replace(/\/+$/, '');
  if (req) {
    const proto = String((req.headers && req.headers['x-forwarded-proto']) || req.protocol || 'https').split(',')[0].trim();
    const host = String((req.headers && (req.headers['x-forwarded-host'] || req.headers.host)) || '').split(',')[0].trim();
    if (host) return `${proto}://${host}`.replace(/\/+$/, '');
  }
  if (process.env.RENDER_EXTERNAL_URL) return String(process.env.RENDER_EXTERNAL_URL).replace(/\/+$/, '');
  return `http://localhost:${config.port}`;
}

function getSocialConfig(req = null) {
  const st = cachedState || readLocalState();
  return {
    ...st.config,
    publicBaseUrl: resolvePublicBaseUrl(req, st.config.publicBaseUrl)
  };
}

function maskToken(val) {
  const s = String(val || '').trim();
  if (!s) return '';
  if (s.length <= 8) return '••••••••';
  return `${s.slice(0, 4)}••••${s.slice(-4)}`;
}

async function getPublicSocialStatus(req = null) {
  const st = await loadState();
  const cfg = st.config;
  const pending = Array.from(pendingEventPayloads.values()).map(p => ({
    eventName: p.eventName,
    classes: Array.from(p.classes),
    mediaCount: p.items.length,
    scheduledAt: p.scheduledAt
  }));
  return {
    autoPostEnabled: !!cfg.autoPostEnabled,
    autoDelayMinutes: Number(cfg.autoDelayMinutes ?? 2),
    autoPlatforms: Array.isArray(cfg.autoPlatforms) ? cfg.autoPlatforms : ['facebook', 'instagram', 'threads'],
    schoolHashtags: cfg.schoolHashtags || '#SuccessSchoolIndi #SchoolEvents #Indi',
    useAiCaption: cfg.useAiCaption !== false,
    publicBaseUrl: resolvePublicBaseUrl(req, cfg.publicBaseUrl),
    fbPageId: cfg.fbPageId || '',
    hasFbToken: !!cfg.fbAccessToken,
    fbAccessTokenMasked: maskToken(cfg.fbAccessToken),
    igUserId: cfg.igUserId || '',
    hasIgToken: !!cfg.igAccessToken,
    igAccessTokenMasked: maskToken(cfg.igAccessToken),
    threadsUserId: cfg.threadsUserId || '',
    hasThreadsToken: !!cfg.threadsAccessToken,
    threadsAccessTokenMasked: maskToken(cfg.threadsAccessToken),
    webhookUrl: cfg.webhookUrl || '',
    pending,
    logs: Array.isArray(st.logs) ? st.logs : []
  };
}

async function updateSocialConfig(patch = {}, req = null) {
  const st = await loadState();
  const cur = st.config;
  const next = {
    ...cur,
    autoPostEnabled: patch.autoPostEnabled !== undefined ? !!patch.autoPostEnabled : cur.autoPostEnabled,
    autoDelayMinutes: patch.autoDelayMinutes !== undefined ? Math.max(0, Math.min(60, Number(patch.autoDelayMinutes) || 0)) : cur.autoDelayMinutes,
    autoPlatforms: Array.isArray(patch.autoPlatforms) ? patch.autoPlatforms.filter(Boolean) : cur.autoPlatforms,
    schoolHashtags: patch.schoolHashtags !== undefined ? String(patch.schoolHashtags).trim() : cur.schoolHashtags,
    useAiCaption: patch.useAiCaption !== undefined ? !!patch.useAiCaption : cur.useAiCaption,
    publicBaseUrl: patch.publicBaseUrl !== undefined ? String(patch.publicBaseUrl).trim().replace(/\/+$/, '') : cur.publicBaseUrl,
    fbPageId: patch.fbPageId !== undefined ? String(patch.fbPageId).trim() : cur.fbPageId,
    igUserId: patch.igUserId !== undefined ? String(patch.igUserId).trim() : cur.igUserId,
    threadsUserId: patch.threadsUserId !== undefined ? String(patch.threadsUserId).trim() : cur.threadsUserId,
    webhookUrl: patch.webhookUrl !== undefined ? String(patch.webhookUrl).trim() : cur.webhookUrl
  };

  if (patch.fbAccessToken !== undefined && !String(patch.fbAccessToken).includes('••••')) {
    next.fbAccessToken = String(patch.fbAccessToken).trim();
  }
  if (patch.igAccessToken !== undefined && !String(patch.igAccessToken).includes('••••')) {
    next.igAccessToken = String(patch.igAccessToken).trim();
  }
  if (patch.threadsAccessToken !== undefined && !String(patch.threadsAccessToken).includes('••••')) {
    next.threadsAccessToken = String(patch.threadsAccessToken).trim();
  }

  st.config = next;
  await saveState(st);
  return getPublicSocialStatus(req);
}

function registerSocialPublishers(fns = {}) {
  publishers = { ...publishers, ...fns };
}

function extractFileIdFromUrl(url) {
  const m = String(url || '').match(/(?:id=|\/d\/)([a-zA-Z0-9_-]{15,})/);
  return m ? m[1] : '';
}

async function generateEventCaption(eventName, classesList = [], hashtags = '', useAi = true) {
  const cleanEvent = String(eventName || 'School Event').trim();
  const cleanClasses = classesList.filter(Boolean).join(', ');
  const eventTag = '#' + cleanEvent.replace(/[^a-zA-Z0-9]+/g, '');
  const tagLine = [hashtags, eventTag.length > 2 ? eventTag : ''].filter(Boolean).join(' ').trim();

  const fallback = [
    `✨ ${cleanEvent} at Success English Medium School, Indi!`,
    cleanClasses ? `Proud moments from ${cleanClasses}.` : 'Memorable highlights from our students and staff.',
    tagLine
  ].filter(Boolean).join('\n\n');

  const apiKey = (process.env.GEMINI_API_KEY || process.env['Gemini API Key'] || '').trim();
  if (!useAi || !apiKey) return fallback;

  try {
    const prompt = [
      'Write a short, warm, joyful school social media post caption (2-3 sentences max, plus hashtags) for Success English Medium School, Indi.',
      `Event: ${cleanEvent}`,
      cleanClasses ? `Participating classes: ${cleanClasses}` : '',
      `Hashtags to include: ${tagLine}`,
      'Keep it natural, proud, and concise (under 380 characters total so it fits Threads, Instagram, and Facebook).'
    ].filter(Boolean).join('\n');

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.6 }
        })
      }
    );
    if (res.ok) {
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (text) return text.slice(0, 480);
    }
  } catch (e) {}
  return fallback;
}

async function publishViaWebhook(cfg, payload) {
  if (!cfg.webhookUrl) {
    return { ok: false, error: 'Automation Webhook URL is not configured.' };
  }
  try {
    const res = await fetch(cfg.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { ok: false, error: `Webhook HTTP ${res.status}: ${txt.slice(0, 120)}` };
    }
    return { ok: true, status: res.status };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

async function executeEventPublish({ eventName, classes = [], items = [], platforms = null, customCaption = '', publicBaseUrl = '', trigger = 'auto' }) {
  const st = await loadState();
  const cfg = {
    ...st.config,
    publicBaseUrl: resolvePublicBaseUrl(null, publicBaseUrl || st.config.publicBaseUrl)
  };
  const activePlatforms = Array.isArray(platforms) && platforms.length > 0
    ? platforms
    : (Array.isArray(cfg.autoPlatforms) ? cfg.autoPlatforms : ['facebook', 'instagram', 'threads']);

  let mediaList = Array.isArray(items) ? items : [];
  if (mediaList.length === 0) {
    try {
      const albumRes = await googleService.getAlbumMedia({ eventName });
      if (albumRes && Array.isArray(albumRes.items)) {
        mediaList = albumRes.items.slice(0, 10).map(it => ({
          fileId: it.fileId || extractFileIdFromUrl(it.fileUrl || it.fullUrl || it.url || it.thumbUrl || '') || '',
          mediaType: it.mediaType === 'video' ? 'video' : 'photo',
          fullUrl: it.fullUrl || it.fileUrl || it.url || ''
        }));
      }
    } catch (e) {}
  }

  const preparedMedia = mediaList
    .slice(0, 10)
    .map(it => {
      const fid = String(it.fileId || extractFileIdFromUrl(it.fullUrl || it.url || '')).replace(/[^a-zA-Z0-9_-]/g, '');
      const mType = it.mediaType === 'video' ? 'video' : 'photo';
      const proxyUrl = fid ? `${cfg.publicBaseUrl}/api/public/drive-media/${fid}?type=${mType}` : (it.fullUrl || '');
      return { ...it, fileId: fid, mediaType: mType, publicMediaUrl: proxyUrl };
    })
    .filter(it => it.publicMediaUrl);

  const caption = customCaption
    ? String(customCaption).trim()
    : await generateEventCaption(eventName, classes, cfg.schoolHashtags, cfg.useAiCaption !== false);

  const results = {};
  if (activePlatforms.includes('facebook') && publishers.publishToFacebookPage) {
    results.facebook = await publishers.publishToFacebookPage(cfg, preparedMedia, caption);
  }
  if (activePlatforms.includes('instagram') && publishers.publishToInstagram) {
    results.instagram = await publishers.publishToInstagram(cfg, preparedMedia, caption);
  }
  if (activePlatforms.includes('threads') && publishers.publishToThreads) {
    results.threads = await publishers.publishToThreads(cfg, preparedMedia, caption);
  }
  if (activePlatforms.includes('webhook') && cfg.webhookUrl) {
    results.webhook = await publishViaWebhook(cfg, {
      eventName,
      classes,
      caption,
      mediaCount: preparedMedia.length,
      mediaItems: preparedMedia,
      mediaUrls: preparedMedia.map(m => m.publicMediaUrl),
      publishedAt: new Date().toISOString()
    });
  }

  const logEntry = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    eventName,
    classes,
    mediaCount: preparedMedia.length,
    caption: caption.slice(0, 220),
    trigger,
    results,
    createdAt: new Date().toISOString()
  };

  st.logs = [logEntry, ...(Array.isArray(st.logs) ? st.logs : [])].slice(0, 30);
  await saveState(st);
  return { status: Object.values(results).some(r => r && r.ok) ? 'success' : 'error', results, log: logEntry };
}

async function queueEventAutoPost({ eventName, className, uploadedResult, req }) {
  try {
    const cleanEvent = String(eventName || '').trim();
    if (!cleanEvent) return;
    const st = await loadState();
    if (!st.config.autoPostEnabled) return;

    const baseUrl = resolvePublicBaseUrl(req, st.config.publicBaseUrl);
    const urls = Array.isArray(uploadedResult && uploadedResult.urls) ? uploadedResult.urls : [];
    const newItems = urls
      .map(u => {
        const str = typeof u === 'string' ? u : (u && (u.url || u.fullUrl || ''));
        const fid = extractFileIdFromUrl(str) || (u && u.fileId) || '';
        const isVid = !!(u && u.mediaType === 'video') || /\.(mp4|mov|webm|mkv)$/i.test(String((u && u.name) || ''));
        return fid ? { fileId: fid, mediaType: isVid ? 'video' : 'photo', fullUrl: str } : null;
      })
      .filter(Boolean);

    const key = cleanEvent.toLowerCase();
    const delayMs = Math.max(0, Number(st.config.autoDelayMinutes ?? 2)) * 60 * 1000;
    const scheduledAt = new Date(Date.now() + delayMs).toISOString();

    const existing = pendingEventPayloads.get(key) || {
      eventName: cleanEvent,
      classes: new Set(),
      items: [],
      publicBaseUrl: baseUrl,
      scheduledAt
    };
    if (className) existing.classes.add(String(className).trim());
    const seenIds = new Set(existing.items.map(i => i.fileId));
    for (const it of newItems) {
      if (!seenIds.has(it.fileId)) {
        existing.items.push(it);
        seenIds.add(it.fileId);
      }
    }
    existing.publicBaseUrl = baseUrl || existing.publicBaseUrl;
    existing.scheduledAt = scheduledAt;
    pendingEventPayloads.set(key, existing);

    if (pendingEventTimers.has(key)) {
      clearTimeout(pendingEventTimers.get(key));
    }

    const timer = setTimeout(async () => {
      pendingEventTimers.delete(key);
      const payload = pendingEventPayloads.get(key);
      pendingEventPayloads.delete(key);
      if (!payload) return;
      try {
        await executeEventPublish({
          eventName: payload.eventName,
          classes: Array.from(payload.classes),
          items: payload.items,
          publicBaseUrl: payload.publicBaseUrl,
          trigger: 'auto-event'
        });
      } catch (e) {
        console.error('Auto-post event publish failed:', e.message);
      }
    }, delayMs);
    pendingEventTimers.set(key, timer);
  } catch (e) {
    console.warn('queueEventAutoPost error:', e.message);
  }
}

module.exports = {
  getSocialConfig,
  getPublicSocialStatus,
  updateSocialConfig,
  registerSocialPublishers,
  queueEventAutoPost,
  executeEventPublish
};
