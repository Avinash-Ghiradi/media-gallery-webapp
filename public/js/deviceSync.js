/* ==========================================================================
   CLOUD-FREE P2P DEVICE SYNC (WebRTC DataChannel + File System Access API)
   - Zero cloud file storage: files transfer directly between devices
   - Connected automatically by the same email/account login
   - Supports instant/timed sync schedules & active IST hours
   - Accidental delete protection: missing files auto-restore from peer devices
   ========================================================================== */

const P2P_DEVICE_ID_KEY = 'mysuccess_p2p_device_id';
const P2P_DEVICE_NAME_KEY = 'mysuccess_p2p_device_name';
const P2P_SYNC_INTERVAL_KEY = 'mysuccess_p2p_sync_interval';
const P2P_MAIN_HUB_KEY = 'mysuccess_p2p_is_main_computer';
const P2P_ORGANIZE_FORMAT_KEY = 'mysuccess_p2p_organize_by_format';
const P2P_DEVICE_TOKEN_KEY = 'mysuccess_p2p_device_token';
const P2P_SYNC_LEDGER_KEY = 'mysuccess_p2p_sync_ledger';
const P2P_CHUNK_SIZE = 32768; // 32KB base64 chunks over DataChannel

function getP2pBaseName(relPath) {
  return String(relPath || '').split('/').pop() || '';
}

function loadP2pSyncLedger() {
  try {
    return JSON.parse(localStorage.getItem(P2P_SYNC_LEDGER_KEY) || '{}') || {};
  } catch (_) {
    return {};
  }
}

function saveP2pSyncLedgerEntry(peerId, relPath, size, lastModified) {
  try {
    const ledger = loadP2pSyncLedger();
    const rec = { size: Number(size) || 0, lastModified: Number(lastModified) || 0, syncedAt: Date.now() };
    ledger[`${peerId}::${relPath}`] = rec;
    ledger[`global::${relPath}`] = rec;
    const base = getP2pBaseName(relPath);
    if (base) {
      ledger[`${peerId}::name::${base}`] = rec;
      ledger[`global::name::${base}`] = rec;
    }
    const keys = Object.keys(ledger);
    if (keys.length > 2500) {
      keys.slice(0, keys.length - 1800).forEach(k => delete ledger[k]);
    }
    localStorage.setItem(P2P_SYNC_LEDGER_KEY, JSON.stringify(ledger));
  } catch (_) {}
}

let p2pDeviceId = '';
let p2pDirHandle = null;
let p2pLocalFiles = new Map(); // relPath -> { relPath, size, lastModified, fileHandle }
let p2pLocalFolders = new Set(); // folder paths including empty subfolders
let p2pSelectedFolderFilter = 'ALL';
let p2pOrganizeByFormat = true;
let p2pActiveTransfers = new Map(); // relPath -> { direction: 'upload'|'download', percent: 0..100, peerName }
let p2pFileBadges = new Map(); // relPath -> { label: 'Updated'|'Uploaded'|'Restored', at: number }
let p2pKnownFiles = new Set(); // tracks files from previous scan to detect deletions
let p2pPendingDeletes = []; // [{ id, relPath, requestedBy, deviceName, requestedAt, status }]
let p2pPendingDeletePaths = new Set();
let p2pApprovedDeletePaths = new Set();
let p2pPeersOnline = [];
let p2pConnections = new Map(); // peerId -> { pc, dc, status, remoteManifest, incoming }
let p2pPollTimer = null;
let p2pSyncTimer = null;
let p2pHeartbeatTimer = null;
let p2pAutoSyncEnabled = true;
let p2pSyncInitialized = false;
let p2pPollInFlight = false;
let p2pCurrentUser = { login: '', fullName: '', roleDetails: '', isSuperAdmin: false };
let p2pIsMainComputer = false;
let p2pSavedHandlePendingGrant = null;

function openP2pHandleDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable'));
    const req = indexedDB.open('mysuccess_p2p_db', 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('handles')) db.createObjectStore('handles');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveP2pDirHandleToDb(handle) {
  try {
    const db = await openP2pHandleDb();
    const tx = db.transaction('handles', 'readwrite');
    tx.objectStore('handles').put(handle, 'sync_folder');
  } catch (_) {}
}

async function loadP2pDirHandleFromDb() {
  try {
    const db = await openP2pHandleDb();
    return await new Promise((resolve) => {
      const tx = db.transaction('handles', 'readonly');
      const req = tx.objectStore('handles').get('sync_folder');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch (_) {
    return null;
  }
}

async function autoStartP2pBackgroundSync() {
  if (typeof window.showDirectoryPicker === 'function' && !p2pDirHandle) {
    const saved = await loadP2pDirHandleFromDb();
    if (saved) {
      try {
        const perm = await saved.queryPermission({ mode: 'readwrite' });
        if (perm === 'granted') {
          p2pDirHandle = saved;
          p2pSavedHandlePendingGrant = null;
          await scanLocalP2pFolder(false);
          p2pKnownFiles = new Set(p2pLocalFiles.keys());
          const badge = document.getElementById('p2pFolderBadge');
          if (badge) {
            badge.textContent = `📁 ${p2pDirHandle.name}`;
            badge.style.background = '#dcfce7';
            badge.style.color = '#166534';
            badge.style.borderColor = '#86efac';
          }
        } else {
          p2pSavedHandlePendingGrant = saved;
          updateP2pReconnectBanner();
        }
      } catch (_) {}
    }
  }
  initializeDeviceSyncTab();
}

function updateP2pReconnectBanner() {
  const wrap = document.getElementById('p2pReconnectSavedWrap');
  const nameEl = document.getElementById('p2pReconnectFolderName');
  if (!wrap) return;
  if (p2pSavedHandlePendingGrant && !p2pDirHandle) {
    wrap.style.display = 'flex';
    if (nameEl) nameEl.textContent = p2pSavedHandlePendingGrant.name || 'Saved Folder';
  } else {
    wrap.style.display = 'none';
  }
}

async function reconnectSavedP2pFolder() {
  if (!p2pSavedHandlePendingGrant) return selectP2pLocalFolder();
  try {
    const perm = await p2pSavedHandlePendingGrant.requestPermission({ mode: 'readwrite' });
    if (perm === 'granted') {
      p2pDirHandle = p2pSavedHandlePendingGrant;
      p2pSavedHandlePendingGrant = null;
      updateP2pReconnectBanner();
      const badge = document.getElementById('p2pFolderBadge');
      if (badge) {
        badge.textContent = `📁 ${p2pDirHandle.name}`;
        badge.style.background = '#dcfce7';
        badge.style.color = '#166534';
        badge.style.borderColor = '#86efac';
      }
      await scanLocalP2pFolder(false);
      p2pKnownFiles = new Set(p2pLocalFiles.keys());
      await registerP2pDevice(false);
      appendP2pSyncLog(`Reconnected saved folder "${p2pDirHandle.name}" (${p2pLocalFiles.size} file(s)).`, 'success');
      await runP2pSyncCycle(true);
    }
  } catch (err) {
    if (typeof showStatus === 'function') showStatus('Could not reconnect folder: ' + err.message, 'error');
  }
}

function getP2pDeviceToken() {
  try { return localStorage.getItem(P2P_DEVICE_TOKEN_KEY) || ''; } catch (_) { return ''; }
}

async function p2pApiCall(endpoint, method = 'GET', data = null) {
  const tok = getP2pDeviceToken();
  const headers = { 'Content-Type': 'application/json' };
  if (tok) headers['x-p2p-device-token'] = tok;
  const opts = { method, headers, credentials: 'same-origin' };
  if (data !== null && method !== 'GET') opts.body = JSON.stringify(data);
  const resp = await fetch(endpoint, opts);
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(json.message || `HTTP ${resp.status}`);
  return json;
}

async function ensureP2pDeviceToken() {
  const existing = getP2pDeviceToken();
  if (existing) return existing;
  try {
    const deviceId = getOrCreateP2pDeviceId();
    const deviceName = String(document.getElementById('p2pDeviceNameInput')?.value || getDefaultDeviceName()).trim();
    const res = await p2pApiCall('/api/p2p-sync/issue-device-token', 'POST', {
      deviceId,
      deviceName,
      isMainComputer: p2pIsMainComputer
    });
    if (res && res.status === 'success' && res.deviceToken) {
      localStorage.setItem(P2P_DEVICE_TOKEN_KEY, res.deviceToken);
      return res.deviceToken;
    }
  } catch (_) {}
  return '';
}

function downloadP2pWindowsAgent() {
  const tok = getP2pDeviceToken();
  if (!tok) {
    if (typeof showStatus === 'function') showStatus('Please log in once to link this device first.', 'warning');
    return;
  }
  const serverUrl = window.location.origin;
  const deviceId = getOrCreateP2pDeviceId();
  const deviceName = String(document.getElementById('p2pDeviceNameInput')?.value || getDefaultDeviceName()).trim();
  const isMain = p2pIsMainComputer ? 'true' : 'false';
  const script = `// MySuccess Cloud-Free Background Sync Agent (Runs without browser login)
// Usage: node MySuccess-Background-Sync.js "E:\\\\Success School, Indi"
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const SERVER_URL = ${JSON.stringify(serverUrl)};
const DEVICE_TOKEN = ${JSON.stringify(tok)};
const DEVICE_ID = ${JSON.stringify(deviceId + '_bg')};
const DEVICE_NAME = ${JSON.stringify(deviceName + ' (BG)')};
const IS_MAIN = ${isMain};
const SYNC_DIR = process.argv[2] ? path.resolve(process.argv[2]) : process.cwd();
if (!fs.existsSync(SYNC_DIR)) fs.mkdirSync(SYNC_DIR, { recursive: true });
const incoming = new Map();
const syncedLedger = new Map();
let tickRunning = false;
const parsedServer = new URL(SERVER_URL);
const isHttps = parsedServer.protocol === 'https:';
const netAgent = isHttps
  ? new https.Agent({ keepAlive: true, family: 4 })
  : new http.Agent({ keepAlive: true, family: 4 });
function getFormatFolder(name) {
  const ext = path.extname(name).slice(1).toLowerCase();
  if (['png','jpg','jpeg','gif','webp','svg','bmp','ico','heic'].includes(ext)) return 'Images';
  if (ext === 'pdf') return 'PDFs';
  if (['doc','docx','txt','rtf','odt','md'].includes(ext)) return 'Documents';
  if (['xls','xlsx','csv','ods'].includes(ext)) return 'Spreadsheets';
  if (['ppt','pptx','odp'].includes(ext)) return 'Presentations';
  if (['mp4','mov','avi','mkv','webm','m4v'].includes(ext)) return 'Videos';
  if (['mp3','wav','m4a','aac','ogg','flac'].includes(ext)) return 'Audio';
  if (['zip','rar','7z','tar','gz'].includes(ext)) return 'Archives';
  return 'Others';
}
function scanDir(dir, prefix = '', out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name.startsWith('.')) continue;
    const full = path.join(dir, ent.name);
    const rel = prefix ? prefix + '/' + ent.name : ent.name;
    if (ent.isDirectory()) scanDir(full, rel, out);
    else if (ent.isFile()) {
      const st = fs.statSync(full);
      out.push({ relPath: rel, size: st.size, lastModified: st.mtimeMs, full });
    }
  }
  return out;
}
function api(ep, method = 'GET', body = null) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const reqOpts = {
      protocol: parsedServer.protocol,
      hostname: parsedServer.hostname,
      port: parsedServer.port || (isHttps ? 443 : 80),
      path: ep,
      method,
      family: 4,
      agent: netAgent,
      timeout: 20000,
      headers: {
        'Content-Type': 'application/json',
        'x-p2p-device-token': DEVICE_TOKEN
      }
    };
    if (payload) reqOpts.headers['Content-Length'] = Buffer.byteLength(payload);
    const mod = isHttps ? https : http;
    const req = mod.request(reqOpts, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try { resolve(JSON.parse(data || '{}')); } catch (_) { resolve({}); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('Request timeout')));
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}
async function tick() {
  if (tickRunning) return;
  tickRunning = true;
  try {
    const files = scanDir(SYNC_DIR);
    await api('/api/p2p-sync/register', 'POST', {
      deviceId: DEVICE_ID, deviceName: DEVICE_NAME, folderName: path.basename(SYNC_DIR),
      fileCount: files.length, syncMode: 'Background 24/7', isMainComputer: IS_MAIN
    });
    const poll = await api('/api/p2p-sync/poll?deviceId=' + encodeURIComponent(DEVICE_ID));
    for (const sig of (poll.signals || [])) {
      if (sig.type === 'relay-msg' && sig.payload) {
        const m = sig.payload;
        if (m.type === 'manifest') {
          const rList = m.files || [];
          const rMap = new Map(rList.map(f => [f.relPath, f]));
          const rByName = new Map(rList.map(f => [path.basename(f.relPath), f]));
          for (const lf of files) {
            const rf = rMap.get(lf.relPath) || rByName.get(path.basename(lf.relPath));
            const prev = syncedLedger.get(lf.relPath) || syncedLedger.get(path.basename(lf.relPath));
            if (rf && rf.size === lf.size && !prev) {
              syncedLedger.set(lf.relPath, { size: lf.size, lastModified: lf.lastModified });
              syncedLedger.set(path.basename(lf.relPath), { size: lf.size, lastModified: lf.lastModified });
              continue;
            }
            const modified = prev ? (prev.size !== lf.size || Math.abs(lf.lastModified - prev.lastModified) > 2000) : true;
            if ((!rf && !prev) || (rf && modified && (lf.size !== rf.size || lf.lastModified > (rf.lastModified || 0) + 2000))) {
              const b64 = fs.readFileSync(lf.full).toString('base64');
              await api('/api/p2p-sync/signal', 'POST', { fromDeviceId: DEVICE_ID, toDeviceId: sig.fromDeviceId, type: 'relay-msg', payload: { type: 'file-start', relPath: lf.relPath, size: lf.size, lastModified: lf.lastModified } });
              for (let i = 0; i < b64.length; i += 524288) {
                await api('/api/p2p-sync/signal', 'POST', { fromDeviceId: DEVICE_ID, toDeviceId: sig.fromDeviceId, type: 'relay-msg', payload: { type: 'file-chunk', relPath: lf.relPath, data: b64.slice(i, i + 524288) } });
              }
              await api('/api/p2p-sync/signal', 'POST', { fromDeviceId: DEVICE_ID, toDeviceId: sig.fromDeviceId, type: 'relay-msg', payload: { type: 'file-end', relPath: lf.relPath } });
              syncedLedger.set(sig.fromDeviceId + '::' + lf.relPath, { size: lf.size, lastModified: lf.lastModified });
            }
          }
        } else if (m.type === 'file-start') {
          incoming.set(m.relPath, []);
        } else if (m.type === 'file-chunk' && incoming.has(m.relPath)) {
          incoming.get(m.relPath).push(m.data);
        } else if (m.type === 'file-end' && incoming.has(m.relPath)) {
          const chunks = incoming.get(m.relPath); incoming.delete(m.relPath);
          let rel = m.relPath.replace(/^\\/+/, '');
          if (!rel.includes('/')) rel = getFormatFolder(rel) + '/' + rel;
          const dest = path.join(SYNC_DIR, ...rel.split('/'));
          fs.mkdirSync(path.dirname(dest), { recursive: true });
          fs.writeFileSync(dest, Buffer.from(chunks.join(''), 'base64'));
          const st = fs.statSync(dest);
          syncedLedger.set(sig.fromDeviceId + '::' + rel, { size: st.size, lastModified: st.mtimeMs });
          console.log('Synced:', rel);
        }
      }
    }
  } catch (e) {
    console.error('Sync err:', (e && (e.code || e.message)) || e);
  } finally {
    tickRunning = false;
  }
}
console.log('MySuccess Background Sync running on:', SYNC_DIR);
try {
  const { execFile } = require('child_process');
  const rootAbs = path.resolve(SYNC_DIR);
  http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
    const u = new URL(req.url, 'http://127.0.0.1:47890');
    if (u.pathname === '/open') {
      const rel = String(u.searchParams.get('relPath') || '').replace(/^\\/+/, '');
      const target = path.resolve(rootAbs, ...rel.split('/'));
      if (!target.startsWith(rootAbs + path.sep) || !fs.existsSync(target)) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ status: 'error', message: 'File not found' }));
      }
      if (process.platform === 'win32') {
        execFile('cmd', ['/c', 'start', '', target], { windowsHide: true });
      } else {
        execFile(process.platform === 'darwin' ? 'open' : 'xdg-open', [target]);
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ status: 'success', opened: rel }));
    }
    res.writeHead(404); res.end();
  }).listen(47890, '127.0.0.1', () => console.log('Local app launcher ready on 127.0.0.1:47890'));
} catch (_) {}
setInterval(tick, 5000);
tick();
`;
  const blob = new Blob([script], { type: 'application/javascript' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'MySuccess-Background-Sync.js';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  appendP2pSyncLog('Downloaded MySuccess-Background-Sync.js for no-login Windows background sync.', 'success');
}

if (typeof window !== 'undefined') {
  window.addEventListener('load', () => {
    setTimeout(() => {
      if (getP2pDeviceToken() && !p2pSyncInitialized) {
        autoStartP2pBackgroundSync();
      }
    }, 1500);
  });
}

function getOrCreateP2pDeviceId() {
  if (p2pDeviceId) return p2pDeviceId;
  try {
    let saved = localStorage.getItem(P2P_DEVICE_ID_KEY) || sessionStorage.getItem(P2P_DEVICE_ID_KEY);
    if (!saved) {
      saved = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
    }
    localStorage.setItem(P2P_DEVICE_ID_KEY, saved);
    p2pDeviceId = saved;
  } catch (_) {
    p2pDeviceId = 'dev_' + Math.random().toString(36).slice(2, 10);
  }
  return p2pDeviceId;
}

function getDefaultDeviceName() {
  try {
    const saved = localStorage.getItem(P2P_DEVICE_NAME_KEY);
    if (saved) return saved;
  } catch (_) {}
  const ua = navigator.userAgent || '';
  if (/Windows/i.test(ua)) return 'Windows PC';
  if (/Mac/i.test(ua)) return 'Mac Device';
  if (/Android/i.test(ua)) return 'Android Device';
  if (/iPhone|iPad/i.test(ua)) return 'iOS Device';
  return 'My Device';
}

function escapeP2pHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatP2pBytes(bytes) {
  const b = Number(bytes) || 0;
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function appendP2pSyncLog(msg, tone = 'info') {
  const logEl = document.getElementById('p2pSyncLogList');
  if (!logEl) return;
  const placeholder = logEl.querySelector('.p2p-log-empty');
  if (placeholder) placeholder.remove();
  const timeIst = new Date().toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true
  });
  const colors = {
    success: '#15803d',
    restore: '#7c3aed',
    warning: '#b45309',
    error: '#dc2626',
    info: '#334155'
  };
  const item = document.createElement('div');
  item.style.cssText = `padding:6px 10px;border-bottom:1px solid #f1f5f9;font-size:0.78rem;color:${colors[tone] || '#334155'};display:flex;justify-content:space-between;gap:8px;`;
  item.innerHTML = `<span style="font-weight:600;">${escapeP2pHtml(msg)}</span><span style="font-size:0.7rem;color:#94a3b8;white-space:nowrap;">${escapeP2pHtml(timeIst)}</span>`;
  logEl.prepend(item);
  while (logEl.children.length > 60) {
    logEl.removeChild(logEl.lastChild);
  }
}

function toggleP2pSetupDrawer(forceState) {
  const drawer = document.getElementById('p2pSetupDrawer');
  const btn = document.getElementById('p2pSetupToggleBtn');
  if (!drawer) return;
  const shouldShow = typeof forceState === 'boolean' ? forceState : drawer.style.display === 'none';
  drawer.style.display = shouldShow ? 'block' : 'none';
  if (btn) {
    btn.innerHTML = shouldShow
      ? '<i class="fas fa-chevron-up"></i> Hide Setup'
      : '<i class="fas fa-cog"></i> Setup &amp; Timing';
  }
}

function updateP2pQuickSummary() {
  const el = document.getElementById('p2pQuickSummaryText');
  if (!el) return;
  const devName = String(document.getElementById('p2pDeviceNameInput')?.value || getDefaultDeviceName()).trim();
  const sel = document.getElementById('p2pSyncIntervalSelect');
  const freq = sel ? (sel.options[sel.selectedIndex]?.text || 'Instant') : 'Instant';
  el.textContent = `${devName} • ${freq}`;
}

function initializeDeviceSyncTab() {
  getOrCreateP2pDeviceId();
  try {
    p2pIsMainComputer = localStorage.getItem(P2P_MAIN_HUB_KEY) === 'true' && Boolean(window._isSuperAdmin);
    const savedOrg = localStorage.getItem(P2P_ORGANIZE_FORMAT_KEY);
    p2pOrganizeByFormat = savedOrg === null ? true : savedOrg === 'true';
  } catch (_) {
    p2pIsMainComputer = false;
    p2pOrganizeByFormat = true;
  }
  const orgChk = document.getElementById('p2pOrganizeByFormatChk');
  if (orgChk) orgChk.checked = p2pOrganizeByFormat;
  const nameInp = document.getElementById('p2pDeviceNameInput');
  if (nameInp && !nameInp.value) {
    nameInp.value = getDefaultDeviceName();
  }
  const intervalSel = document.getElementById('p2pSyncIntervalSelect');
  if (intervalSel) {
    try {
      const savedInt = localStorage.getItem(P2P_SYNC_INTERVAL_KEY);
      if (savedInt !== null) intervalSel.value = savedInt;
    } catch (_) {}
  }

  const supportBanner = document.getElementById('p2pBrowserSupportNote');
  if (supportBanner) {
    const supported = typeof window.showDirectoryPicker === 'function';
    supportBanner.style.display = supported ? 'none' : 'block';
    if (!supported) {
      supportBanner.textContent = 'Folder sync requires Chrome or Edge on Desktop (File System Access API).';
    }
  }

  updateP2pMainHubButtonUI();

  if (!p2pSyncInitialized) {
    p2pSyncInitialized = true;
    registerP2pDevice(true);
    startP2pPollingAndTimers();
  } else {
    registerP2pDevice(false);
  }
  renderP2pLocalFilesTable();
  renderP2pPeersList();
  renderP2pPendingDeletes();
  updateP2pQuickSummary();
  toggleP2pSetupDrawer(!p2pDirHandle);
}

function updateP2pMainHubButtonUI() {
  const btn = document.getElementById('p2pMainHubToggleBtn');
  if (!btn) return;
  const isSuper = Boolean(p2pCurrentUser.isSuperAdmin || window._isSuperAdmin);
  btn.style.display = isSuper ? 'inline-flex' : 'none';
  if (p2pIsMainComputer && isSuper) {
    btn.innerHTML = '<i class="fas fa-server"></i> Main Computer: ON';
    btn.style.background = '#dcfce7';
    btn.style.color = '#166534';
    btn.style.borderColor = '#86efac';
  } else {
    btn.innerHTML = '<i class="fas fa-server"></i> Set as Main Computer';
    btn.style.background = '#f8fafc';
    btn.style.color = '#334155';
    btn.style.borderColor = '#cbd5e1';
  }
}

function toggleP2pMainComputer() {
  const isSuper = Boolean(p2pCurrentUser.isSuperAdmin || window._isSuperAdmin);
  if (!isSuper) {
    if (typeof showStatus === 'function') showStatus('Only Admin can set the Main Computer.', 'warning');
    return;
  }
  p2pIsMainComputer = !p2pIsMainComputer;
  try { localStorage.setItem(P2P_MAIN_HUB_KEY, p2pIsMainComputer ? 'true' : 'false'); } catch (_) {}
  updateP2pMainHubButtonUI();
  registerP2pDevice(false);
  appendP2pSyncLog(
    p2pIsMainComputer
      ? 'This PC is now set as the MAIN COMPUTER (Master Hub).'
      : 'Main Computer mode turned off for this PC.',
    p2pIsMainComputer ? 'success' : 'info'
  );
}

function onP2pDeviceNameChange() {
  const nameInp = document.getElementById('p2pDeviceNameInput');
  const val = String(nameInp?.value || '').trim();
  if (val) {
    try { localStorage.setItem(P2P_DEVICE_NAME_KEY, val); } catch (_) {}
    registerP2pDevice(false);
  }
}

function onP2pSyncTimingChange() {
  const intervalSel = document.getElementById('p2pSyncIntervalSelect');
  if (intervalSel) {
    try { localStorage.setItem(P2P_SYNC_INTERVAL_KEY, intervalSel.value); } catch (_) {}
  }
  restartP2pSyncScheduleTimer();
  registerP2pDevice(false);
}

function toggleP2pAutoSync() {
  p2pAutoSyncEnabled = !p2pAutoSyncEnabled;
  const btn = document.getElementById('p2pToggleAutoBtn');
  if (btn) {
    btn.innerHTML = p2pAutoSyncEnabled
      ? '<i class="fas fa-pause"></i> Pause Auto-Sync'
      : '<i class="fas fa-play"></i> Resume Auto-Sync';
    btn.style.background = p2pAutoSyncEnabled ? '#fff7ed' : '#f0fdf4';
    btn.style.color = p2pAutoSyncEnabled ? '#c2410c' : '#15803d';
    btn.style.borderColor = p2pAutoSyncEnabled ? '#fdba74' : '#86efac';
  }
  appendP2pSyncLog(p2pAutoSyncEnabled ? 'Auto-sync resumed.' : 'Auto-sync paused.', 'info');
  restartP2pSyncScheduleTimer();
}

function isWithinP2pActiveWindow() {
  const useWindow = document.getElementById('p2pUseTimeWindow')?.checked;
  if (!useWindow) return true;
  const startVal = document.getElementById('p2pWindowStart')?.value || '08:00';
  const endVal = document.getElementById('p2pWindowEnd')?.value || '20:00';
  const istNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const curMin = istNow.getHours() * 60 + istNow.getMinutes();
  const [sh, sm] = startVal.split(':').map(Number);
  const [eh, em] = endVal.split(':').map(Number);
  const startMin = (sh || 0) * 60 + (sm || 0);
  const endMin = (eh || 0) * 60 + (em || 0);
  if (startMin <= endMin) return curMin >= startMin && curMin <= endMin;
  return curMin >= startMin || curMin <= endMin;
}

function startP2pPollingAndTimers() {
  if (p2pPollTimer) clearInterval(p2pPollTimer);
  p2pPollTimer = setInterval(pollP2pSignals, 2500);

  if (p2pHeartbeatTimer) clearInterval(p2pHeartbeatTimer);
  p2pHeartbeatTimer = setInterval(() => registerP2pDevice(false), 12000);

  restartP2pSyncScheduleTimer();
}

function restartP2pSyncScheduleTimer() {
  if (p2pSyncTimer) {
    clearInterval(p2pSyncTimer);
    p2pSyncTimer = null;
  }
  if (!p2pAutoSyncEnabled) return;
  const ms = parseInt(document.getElementById('p2pSyncIntervalSelect')?.value || '5000', 10);
  if (!ms || ms <= 0) return;
  p2pSyncTimer = setInterval(() => {
    if (!p2pAutoSyncEnabled || !isWithinP2pActiveWindow()) return;
    runP2pSyncCycle(false);
  }, ms);
}

async function selectP2pLocalFolder() {
  if (typeof window.showDirectoryPicker !== 'function') {
    if (typeof showStatus === 'function') {
      showStatus('Folder access requires Chrome or Edge on Desktop.', 'warning');
    }
    return;
  }
  try {
    p2pDirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
    p2pSavedHandlePendingGrant = null;
    updateP2pReconnectBanner();
    await saveP2pDirHandleToDb(p2pDirHandle);
    const badge = document.getElementById('p2pFolderBadge');
    if (badge) {
      badge.textContent = `📁 ${p2pDirHandle.name}`;
      badge.style.background = '#dcfce7';
      badge.style.color = '#166534';
      badge.style.borderColor = '#86efac';
    }
    await scanLocalP2pFolder(false);
    p2pKnownFiles = new Set(p2pLocalFiles.keys());
    toggleP2pSetupDrawer(false);
    updateP2pQuickSummary();
    await registerP2pDevice(false);
    appendP2pSyncLog(`Selected local folder "${p2pDirHandle.name}" (${p2pLocalFiles.size} file(s)).`, 'success');
    await runP2pSyncCycle(true);
  } catch (err) {
    if (err && err.name !== 'AbortError') {
      if (typeof showStatus === 'function') showStatus('Could not open folder: ' + err.message, 'error');
    }
  }
}

async function walkDirectoryHandle(dirHandle, prefix = '', outMap = new Map(), folderSet = new Set()) {
  for await (const [name, handle] of dirHandle.entries()) {
    if (!name || name.startsWith('.')) continue;
    const relPath = prefix ? `${prefix}/${name}` : name;
    if (handle.kind === 'file') {
      try {
        const file = await handle.getFile();
        outMap.set(relPath, {
          relPath,
          size: file.size,
          lastModified: file.lastModified || Date.now(),
          fileHandle: handle
        });
      } catch (_) {}
    } else if (handle.kind === 'directory') {
      folderSet.add(relPath);
      await walkDirectoryHandle(handle, relPath, outMap, folderSet);
    }
  }
  return outMap;
}

function getP2pFormatFolder(fileName) {
  const ext = String(fileName || '').split('.').pop().toLowerCase();
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico', 'heic'].includes(ext)) return 'Images';
  if (ext === 'pdf') return 'PDFs';
  if (['doc', 'docx', 'txt', 'rtf', 'odt', 'md'].includes(ext)) return 'Documents';
  if (['xls', 'xlsx', 'csv', 'ods'].includes(ext)) return 'Spreadsheets';
  if (['ppt', 'pptx', 'odp'].includes(ext)) return 'Presentations';
  if (['mp4', 'mov', 'avi', 'mkv', 'webm', 'm4v'].includes(ext)) return 'Videos';
  if (['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac'].includes(ext)) return 'Audio';
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return 'Archives';
  return 'Others';
}

function toggleP2pOrganizeByFormat() {
  const chk = document.getElementById('p2pOrganizeByFormatChk');
  p2pOrganizeByFormat = chk ? chk.checked : true;
  try { localStorage.setItem(P2P_ORGANIZE_FORMAT_KEY, p2pOrganizeByFormat ? 'true' : 'false'); } catch (_) {}
  appendP2pSyncLog(
    p2pOrganizeByFormat
      ? 'Format folders ON: Incoming files will save into Images, PDFs, Documents, etc.'
      : 'Format folders OFF: Incoming files will save with original relative paths.',
    'info'
  );
}

let p2pViewMode = 'list'; // 'list' | 'grid'
let p2pSelectedFilesSet = new Set();

function toggleP2pViewMode() {
  p2pViewMode = p2pViewMode === 'list' ? 'grid' : 'list';
  const btn = document.getElementById('p2pViewModeBtn');
  if (btn) {
    btn.innerHTML = p2pViewMode === 'grid'
      ? '<i class="fas fa-list"></i> List'
      : '<i class="fas fa-th-large"></i> Grid';
  }
  renderP2pLocalFilesTable();
}

async function promptCreateP2pSubfolder() {
  if (!p2pDirHandle) {
    if (typeof showStatus === 'function') showStatus('Please choose a local folder first.', 'warning');
    return;
  }
  const raw = window.prompt('Enter new folder name:');
  const clean = String(raw || '').trim().replace(/[\\/:*?"<>|]/g, '');
  if (!clean) return;
  try {
    await p2pDirHandle.getDirectoryHandle(clean, { create: true });
    p2pSelectedFolderFilter = clean;
    await scanLocalP2pFolder(false);
    appendP2pSyncLog(`Created folder "${clean}".`, 'success');
  } catch (err) {
    if (typeof showStatus === 'function') showStatus('Could not create folder: ' + err.message, 'error');
  }
}

async function handleP2pDropFiles(ev) {
  ev.preventDefault();
  if (ev.currentTarget) ev.currentTarget.style.outline = 'none';
  if (ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files.length > 0) {
    await handleP2pAddFilesInput(ev.dataTransfer.files);
  }
}

async function handleP2pAddFilesInput(fileList) {
  if (!p2pDirHandle) {
    if (typeof showStatus === 'function') showStatus('Please choose a local sync folder first.', 'warning');
    return;
  }
  const files = Array.from(fileList || []);
  if (files.length === 0) return;
  let added = 0;
  for (const f of files) {
    try {
      let targetFolder = '';
      if (p2pSelectedFolderFilter !== 'ALL' && p2pSelectedFolderFilter !== 'ROOT') {
        targetFolder = p2pSelectedFolderFilter;
      } else if (p2pOrganizeByFormat) {
        targetFolder = getP2pFormatFolder(f.name);
      }
      let dir = p2pDirHandle;
      if (targetFolder) {
        dir = await dir.getDirectoryHandle(targetFolder, { create: true });
      }
      const fh = await dir.getFileHandle(f.name, { create: true });
      const w = await fh.createWritable();
      await w.write(await f.arrayBuffer());
      await w.close();
      const rel = targetFolder ? `${targetFolder}/${f.name}` : f.name;
      p2pFileBadges.set(rel, { label: 'Uploaded', at: Date.now() });
      added++;
    } catch (_) {}
  }
  await scanLocalP2pFolder(false);
  await registerP2pDevice(false);
  if (added > 0) {
    appendP2pSyncLog(`Added ${added} file(s) to sync folder.`, 'success');
    runP2pSyncCycle(false);
  }
}

async function renameP2pLocalFile(relPath) {
  const f = p2pLocalFiles.get(relPath);
  if (!f || !f.fileHandle || !p2pDirHandle) return;
  const oldName = getP2pBaseName(relPath);
  const newNameRaw = window.prompt('Rename file to:', oldName);
  const newName = String(newNameRaw || '').trim().replace(/[\\/:*?"<>|]/g, '');
  if (!newName || newName === oldName) return;
  try {
    const parts = relPath.split('/').filter(Boolean);
    let dir = p2pDirHandle;
    for (let i = 0; i < parts.length - 1; i++) {
      dir = await dir.getDirectoryHandle(parts[i], { create: false });
    }
    const file = await f.fileHandle.getFile();
    const destHandle = await dir.getFileHandle(newName, { create: true });
    const w = await destHandle.createWritable();
    await w.write(await file.arrayBuffer());
    await w.close();
    await dir.removeEntry(oldName);
    const newRel = parts.length > 1 ? `${parts.slice(0, -1).join('/')}/${newName}` : newName;
    p2pFileBadges.set(newRel, { label: 'Updated', at: Date.now() });
    await scanLocalP2pFolder(false);
    await registerP2pDevice(false);
    appendP2pSyncLog(`Renamed "${oldName}" to "${newName}".`, 'success');
  } catch (err) {
    if (typeof showStatus === 'function') showStatus('Rename failed: ' + err.message, 'error');
  }
}

function toggleP2pSelectFile(relPath, checked) {
  if (checked) p2pSelectedFilesSet.add(relPath);
  else p2pSelectedFilesSet.delete(relPath);
  updateP2pBulkDeleteBtn();
}

function updateP2pBulkDeleteBtn() {
  const btn = document.getElementById('p2pBulkDeleteBtn');
  if (!btn) return;
  if (p2pSelectedFilesSet.size > 0) {
    btn.style.display = 'inline-flex';
    btn.innerHTML = `<i class="fas fa-trash-alt"></i> Delete Selected (${p2pSelectedFilesSet.size})`;
  } else {
    btn.style.display = 'none';
  }
}

async function deleteSelectedP2pFiles() {
  const paths = Array.from(p2pSelectedFilesSet);
  if (paths.length === 0) return;
  p2pSelectedFilesSet.clear();
  updateP2pBulkDeleteBtn();
  for (const p of paths) {
    await requestP2pFileDelete(p, true);
  }
}

async function createP2pSubfolder() {
  if (!p2pDirHandle) {
    if (typeof showStatus === 'function') showStatus('Please choose a local folder first.', 'warning');
    return;
  }
  const inp = document.getElementById('p2pNewFolderNameInput');
  const rawName = String(inp?.value || '').trim().replace(/[\\/:*?"<>|]/g, '');
  if (!rawName) {
    if (typeof showStatus === 'function') showStatus('Enter a folder name.', 'warning');
    return;
  }
  try {
    await p2pDirHandle.getDirectoryHandle(rawName, { create: true });
    if (inp) inp.value = '';
    p2pSelectedFolderFilter = rawName;
    await scanLocalP2pFolder(false);
    appendP2pSyncLog(`Created folder "${rawName}".`, 'success');
  } catch (err) {
    if (typeof showStatus === 'function') showStatus('Could not create folder: ' + err.message, 'error');
  }
}

async function organizeExistingP2pFilesByFormat() {
  if (!p2pDirHandle) {
    if (typeof showStatus === 'function') showStatus('Please choose a local folder first.', 'warning');
    return;
  }
  await scanLocalP2pFolder(false);
  let moved = 0;
  for (const [relPath, localFile] of Array.from(p2pLocalFiles.entries())) {
    if (relPath.includes('/')) continue; // already inside a subfolder
    const targetFolder = getP2pFormatFolder(relPath);
    try {
      const file = await localFile.fileHandle.getFile();
      const buf = await file.arrayBuffer();
      const subDir = await p2pDirHandle.getDirectoryHandle(targetFolder, { create: true });
      const destHandle = await subDir.getFileHandle(relPath, { create: true });
      const writable = await destHandle.createWritable();
      await writable.write(buf);
      await writable.close();
      await p2pDirHandle.removeEntry(relPath);
      p2pFileBadges.set(`${targetFolder}/${relPath}`, { label: 'Updated', at: Date.now() });
      moved++;
    } catch (_) {}
  }
  await scanLocalP2pFolder(false);
  await registerP2pDevice(false);
  appendP2pSyncLog(
    moved > 0 ? `Organized ${moved} file(s) into format folders (Images, PDFs, Documents, etc.).` : 'All files are already organized in folders.',
    moved > 0 ? 'success' : 'info'
  );
}

function setP2pFolderFilter(folderName) {
  p2pSelectedFolderFilter = folderName || 'ALL';
  renderP2pLocalFilesTable();
}

async function openP2pLocalFile(relPath) {
  const f = p2pLocalFiles.get(relPath);
  if (!f || !f.fileHandle) return;

  // 1. Try opening directly in native Windows/Mac app via local PC Agent (no separate download, saves in-place)
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 900);
    const resp = await fetch(`http://127.0.0.1:47890/open?relPath=${encodeURIComponent(relPath)}`, { signal: ctrl.signal });
    clearTimeout(timer);
    if (resp.ok) {
      appendP2pSyncLog(`Opened "${relPath}" in its desktop app (edits save directly in sync folder).`, 'success');
      if (typeof showStatus === 'function') showStatus(`Opened "${getP2pBaseName(relPath)}" in desktop app.`, 'success');
      return;
    }
  } catch (_) {}

  // 2. Pure browser fallback (no separate UUID download!)
  try {
    const file = await f.fileHandle.getFile();
    const ext = getP2pBaseName(relPath).split('.').pop().toLowerCase();
    const isImg = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp'].includes(ext);
    const isPdf = ext === 'pdf';
    const isVid = ['mp4', 'webm', 'mov'].includes(ext);
    const isAud = ['mp3', 'wav', 'ogg', 'm4a'].includes(ext);

    let modal = document.getElementById('p2pInAppPreviewModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'p2pInAppPreviewModal';
      modal.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(15,23,42,0.68);display:flex;align-items:center;justify-content:center;padding:16px;';
      document.body.appendChild(modal);
    }

    const fileName = getP2pBaseName(relPath);
    const folderName = p2pDirHandle ? p2pDirHandle.name : 'Sync Folder';
    let bodyHtml = '';
    let blobUrl = '';

    if (isImg || isPdf || isVid || isAud) {
      blobUrl = URL.createObjectURL(file);
      if (isImg) {
        bodyHtml = `<img src="${blobUrl}" alt="${escapeP2pHtml(fileName)}" style="max-width:100%;max-height:70vh;border-radius:8px;display:block;margin:0 auto;">`;
      } else if (isPdf) {
        bodyHtml = `<iframe src="${blobUrl}" style="width:100%;height:70vh;border:none;border-radius:8px;"></iframe>`;
      } else if (isVid) {
        bodyHtml = `<video src="${blobUrl}" controls autoplay style="max-width:100%;max-height:70vh;border-radius:8px;display:block;margin:0 auto;"></video>`;
      } else {
        bodyHtml = `<audio src="${blobUrl}" controls autoplay style="width:100%;margin:20px 0;"></audio>`;
      }
    } else {
      bodyHtml = `
        <div style="padding:18px;text-align:center;color:#334155;">
          <div style="font-size:2rem;margin-bottom:8px;">📄</div>
          <div style="font-weight:800;font-size:0.95rem;color:#0f172a;margin-bottom:6px;">${escapeP2pHtml(fileName)}</div>
          <p style="font-size:0.82rem;color:#475569;line-height:1.5;margin:0 0 14px 0;">
            Browsers block opening Word/Excel files directly without downloading a copy.<br>
            To open and edit directly inside <strong>${escapeP2pHtml(folderName)}</strong> (so Ctrl+S updates this folder with the same name), run the <strong>PC 24/7 Agent</strong> or open it from File Explorer:
          </p>
          <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:8px 12px;font-family:monospace;font-size:0.78rem;color:#0f172a;margin-bottom:14px;word-break:break-all;">
            ${escapeP2pHtml(folderName)}/${escapeP2pHtml(relPath)}
          </div>
          <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;">
            <button type="button" onclick="downloadP2pWindowsAgent()" class="btn-primary" style="padding:8px 14px;font-size:0.78rem;">
              <i class="fas fa-desktop"></i> Download PC 24/7 Agent
            </button>
          </div>
        </div>
      `;
    }

    modal.style.display = 'flex';
    modal.innerHTML = `
      <div style="background:#ffffff;border-radius:14px;max-width:860px;width:100%;max-height:90vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,0.3);">
        <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border-bottom:1px solid #e2e8f0;background:#f8fafc;">
          <strong style="font-size:0.88rem;color:#0f172a;"><i class="fas fa-file-alt" style="color:#2563eb;margin-right:6px;"></i>${escapeP2pHtml(relPath)}</strong>
          <button type="button" id="p2pPreviewCloseBtn" style="padding:5px 11px;border:1px solid #cbd5e1;border-radius:7px;background:#fff;color:#334155;font-weight:700;font-size:0.78rem;cursor:pointer;">Close</button>
        </div>
        <div style="padding:14px;overflow:auto;">${bodyHtml}</div>
      </div>
    `;
    const closeFn = () => {
      modal.style.display = 'none';
      modal.innerHTML = '';
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
    const closeBtn = document.getElementById('p2pPreviewCloseBtn');
    if (closeBtn) closeBtn.onclick = closeFn;
    modal.onclick = (ev) => { if (ev.target === modal) closeFn(); };
  } catch (err) {
    if (typeof showStatus === 'function') showStatus('Could not open file: ' + err.message, 'error');
  }
}

function renderP2pTransferBanner() {
  const banner = document.getElementById('p2pTransferStatusBanner');
  if (!banner) return;
  const active = Array.from(p2pActiveTransfers.entries());
  if (active.length === 0) {
    banner.style.display = 'none';
    banner.innerHTML = '';
    return;
  }
  const [relPath, info] = active[0];
  const isUp = info.direction === 'upload';
  const pct = Math.min(100, Math.max(0, Math.round(info.percent || 0)));
  banner.style.display = 'block';
  banner.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:6px;">
      <div style="display:flex;align-items:center;gap:8px;font-size:0.8rem;font-weight:800;color:${isUp ? '#1d4ed8' : '#047857'};">
        <i class="fas ${isUp ? 'fa-cloud-upload-alt' : 'fa-cloud-download-alt'} fa-beat-fade"></i>
        <span>${isUp ? 'Uploading' : 'Syncing'}: ${escapeP2pHtml(relPath)}</span>
      </div>
      <span style="font-size:0.74rem;font-weight:800;color:#334155;">${pct}%</span>
    </div>
    <div style="width:100%;height:6px;background:#e2e8f0;border-radius:999px;overflow:hidden;">
      <div style="width:${pct}%;height:100%;background:${isUp ? 'linear-gradient(90deg,#2563eb,#7c3aed)' : 'linear-gradient(90deg,#059669,#0ea5e9)'};transition:width 0.2s ease;"></div>
    </div>
  `;
}

async function scanLocalP2pFolder(detectDeletes = true) {
  if (!p2pDirHandle) return p2pLocalFiles;
  const folderSet = new Set();
  const fresh = await walkDirectoryHandle(p2pDirHandle, '', new Map(), folderSet);

  if (detectDeletes && p2pKnownFiles.size > 0) {
    for (const prevPath of p2pKnownFiles) {
      if (!fresh.has(prevPath) && !p2pApprovedDeletePaths.has(prevPath) && !p2pPendingDeletePaths.has(prevPath)) {
        if (p2pIsMainComputer) {
          p2pApprovedDeletePaths.add(prevPath);
          appendP2pSyncLog(`Removed on Main Computer: ${prevPath}`, 'warning');
        } else {
          requestP2pFileDelete(prevPath);
        }
      }
    }
  }

  p2pLocalFiles = fresh;
  p2pLocalFolders = folderSet;
  p2pKnownFiles = new Set(fresh.keys());
  renderP2pLocalFilesTable();
  const countEl = document.getElementById('p2pLocalFileCount');
  if (countEl) countEl.textContent = `${p2pLocalFiles.size} file(s)`;
  return p2pLocalFiles;
}

async function requestP2pFileDelete(relPath, removeLocal = false) {
  if (!relPath) return;
  if (p2pCurrentUser.isSuperAdmin && p2pIsMainComputer) {
    p2pApprovedDeletePaths.add(relPath);
    if (removeLocal) await deleteLocalP2pFile(relPath);
    appendP2pSyncLog(`Main Computer removed: ${relPath}`, 'warning');
    return;
  }

  p2pPendingDeletePaths.add(relPath);
  if (removeLocal) {
    await deleteLocalP2pFile(relPath);
  }
  const deviceId = getOrCreateP2pDeviceId();
  const deviceName = String(document.getElementById('p2pDeviceNameInput')?.value || getDefaultDeviceName()).trim();
  try {
    const res = await p2pApiCall('/api/p2p-sync/delete-request', 'POST', {
      deviceId,
      deviceName,
      relPath
    });
    if (res && res.status === 'success') {
      if (res.request && !p2pPendingDeletes.some(d => d.id === res.request.id)) {
        p2pPendingDeletes.unshift(res.request);
      }
      renderP2pPendingDeletes();
      appendP2pSyncLog(`Delete detected for "${relPath}" — sent for Admin approval.`, 'warning');
    }
  } catch (err) {
    appendP2pSyncLog(`Could not send delete approval request for ${relPath}: ${err.message}`, 'error');
  }
}

async function deleteLocalP2pFile(relPath) {
  if (!p2pDirHandle || !relPath) return;
  try {
    const parts = String(relPath).split('/').filter(Boolean);
    if (parts.length === 0) return;
    let dir = p2pDirHandle;
    for (let i = 0; i < parts.length - 1; i++) {
      dir = await dir.getDirectoryHandle(parts[i], { create: false });
    }
    await dir.removeEntry(parts[parts.length - 1]);
    p2pLocalFiles.delete(relPath);
    p2pKnownFiles.delete(relPath);
    renderP2pLocalFilesTable();
    const countEl = document.getElementById('p2pLocalFileCount');
    if (countEl) countEl.textContent = `${p2pLocalFiles.size} file(s)`;
  } catch (_) {}
}

async function decideP2pDelete(requestId, decision) {
  try {
    const res = await apiCall('/api/p2p-sync/delete-decision', 'POST', { requestId, decision });
    if (res && res.status === 'success') {
      p2pPendingDeletes = p2pPendingDeletes.filter(d => d.id !== requestId);
      renderP2pPendingDeletes();
      if (typeof showStatus === 'function') {
        showStatus(decision === 'approved' ? 'Deletion approved.' : 'Deletion rejected — file will be restored.', 'success');
      }
    }
  } catch (err) {
    if (typeof showStatus === 'function') showStatus('Action failed: ' + err.message, 'error');
  }
}

function renderP2pPendingDeletes() {
  const wrap = document.getElementById('p2pPendingDeletesWrap');
  const countBadge = document.getElementById('p2pPendingDeleteCount');
  if (countBadge) countBadge.textContent = `${p2pPendingDeletes.length} pending`;
  if (!wrap) return;

  if (!p2pPendingDeletes || p2pPendingDeletes.length === 0) {
    wrap.innerHTML = `
      <div style="padding:12px;text-align:center;color:#9a3412;font-size:0.8rem;background:#ffffff;border-radius:8px;border:1px dashed #fdba74;">
        No pending delete requests. Any deleted file stays protected until Admin approves.
      </div>
    `;
    return;
  }

  const isSuper = Boolean(p2pCurrentUser.isSuperAdmin || window._isSuperAdmin);
  wrap.innerHTML = p2pPendingDeletes.map(d => `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;padding:10px 12px;background:#ffffff;border:1px solid #fdba74;border-radius:10px;">
      <div>
        <div style="font-weight:800;color:#9a3412;font-size:0.84rem;">
          <i class="fas fa-trash-alt"></i> ${escapeP2pHtml(d.relPath)}
        </div>
        <div style="font-size:0.74rem;color:#475569;margin-top:2px;">
          Deleted by <strong>${escapeP2pHtml(d.requestedBy || 'User')}</strong> on <em>${escapeP2pHtml(d.deviceName || 'Device')}</em> &bull; ${escapeP2pHtml(d.requestedAt || '')}
        </div>
      </div>
      ${isSuper ? `
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" onclick="decideP2pDelete('${escapeP2pHtml(d.id)}','approved')" style="padding:6px 11px;border:none;border-radius:8px;background:#dc2626;color:#fff;font-size:0.75rem;font-weight:700;cursor:pointer;">
            <i class="fas fa-check"></i> Approve Delete
          </button>
          <button type="button" onclick="decideP2pDelete('${escapeP2pHtml(d.id)}','rejected')" style="padding:6px 11px;border:none;border-radius:8px;background:#059669;color:#fff;font-size:0.75rem;font-weight:700;cursor:pointer;">
            <i class="fas fa-undo"></i> Reject &amp; Restore
          </button>
        </div>
      ` : `
        <span style="background:#fef3c7;color:#92400e;padding:4px 10px;border-radius:999px;font-size:0.73rem;font-weight:700;">
          ⏳ Waiting for Admin Approval
        </span>
      `}
    </div>
  `).join('');
}

function renderP2pLocalFilesTable() {
  const wrap = document.getElementById('p2pLocalFilesWrap');
  const folderWrap = document.getElementById('p2pFolderFilterWrap');
  if (!wrap) return;
  if (!p2pDirHandle) {
    if (folderWrap) folderWrap.innerHTML = '';
    wrap.innerHTML = '<div style="padding:18px;text-align:center;color:#64748b;border:1px dashed #cbd5e1;border-radius:10px;">Click <strong>Choose Local Folder</strong> above to start syncing files directly between your devices (zero cloud storage).</div>';
    return;
  }

  const allFiles = Array.from(p2pLocalFiles.values()).sort((a, b) => a.relPath.localeCompare(b.relPath));

  // Build folder-wise stats
  const folderStats = new Map();
  for (const folderName of p2pLocalFolders) {
    folderStats.set(folderName, { count: 0, bytes: 0 });
  }
  let rootCount = 0;
  let rootBytes = 0;
  for (const f of allFiles) {
    const slashIdx = f.relPath.indexOf('/');
    if (slashIdx > 0) {
      const topFolder = f.relPath.slice(0, slashIdx);
      const st = folderStats.get(topFolder) || { count: 0, bytes: 0 };
      st.count += 1;
      st.bytes += Number(f.size) || 0;
      folderStats.set(topFolder, st);
    } else {
      rootCount += 1;
      rootBytes += Number(f.size) || 0;
    }
  }

  if (folderWrap) {
    const pills = [
      `<button type="button" onclick="setP2pFolderFilter('ALL')" style="padding:5px 10px;border-radius:999px;font-size:0.74rem;font-weight:700;cursor:pointer;border:1px solid ${p2pSelectedFolderFilter === 'ALL' ? '#2563eb' : '#cbd5e1'};background:${p2pSelectedFolderFilter === 'ALL' ? '#dbeafe' : '#ffffff'};color:${p2pSelectedFolderFilter === 'ALL' ? '#1d4ed8' : '#334155'};">📁 All (${allFiles.length})</button>`
    ];
    if (rootCount > 0) {
      pills.push(`<button type="button" onclick="setP2pFolderFilter('ROOT')" style="padding:5px 10px;border-radius:999px;font-size:0.74rem;font-weight:700;cursor:pointer;border:1px solid ${p2pSelectedFolderFilter === 'ROOT' ? '#2563eb' : '#cbd5e1'};background:${p2pSelectedFolderFilter === 'ROOT' ? '#dbeafe' : '#ffffff'};color:${p2pSelectedFolderFilter === 'ROOT' ? '#1d4ed8' : '#334155'};">📄 Root (${rootCount} &bull; ${formatP2pBytes(rootBytes)})</button>`);
    }
    Array.from(folderStats.entries()).sort((a, b) => a[0].localeCompare(b[0])).forEach(([fname, st]) => {
      const active = p2pSelectedFolderFilter === fname;
      const safeFolder = escapeP2pHtml(fname).replace(/'/g, "\\'");
      pills.push(`<button type="button" onclick="setP2pFolderFilter('${safeFolder}')" style="padding:5px 10px;border-radius:999px;font-size:0.74rem;font-weight:700;cursor:pointer;border:1px solid ${active ? '#2563eb' : '#cbd5e1'};background:${active ? '#dbeafe' : '#ffffff'};color:${active ? '#1d4ed8' : '#334155'};">📂 ${escapeP2pHtml(fname)} (${st.count}${st.bytes ? ' &bull; ' + formatP2pBytes(st.bytes) : ''})</button>`);
    });
    folderWrap.innerHTML = pills.join('');
  }

  const searchQ = String(document.getElementById('p2pFileSearchInput')?.value || '').trim().toLowerCase();
  const sortMode = document.getElementById('p2pFilesSortSelect')?.value || 'name';
  const totalBytesAll = allFiles.reduce((s, f) => s + (Number(f.size) || 0), 0);
  const storageEl = document.getElementById('p2pStorageBadge');
  if (storageEl) storageEl.textContent = `${allFiles.length} files • ${formatP2pBytes(totalBytesAll)}`;

  let files = allFiles.filter(f => {
    const matchFolder = p2pSelectedFolderFilter === 'ALL'
      ? true
      : (p2pSelectedFolderFilter === 'ROOT'
        ? !f.relPath.includes('/')
        : (f.relPath === p2pSelectedFolderFilter || f.relPath.startsWith(p2pSelectedFolderFilter + '/')));
    if (!matchFolder) return false;
    if (searchQ && !f.relPath.toLowerCase().includes(searchQ)) return false;
    return true;
  });

  if (sortMode === 'newest') {
    files.sort((a, b) => (b.lastModified || 0) - (a.lastModified || 0));
  } else if (sortMode === 'largest') {
    files.sort((a, b) => (b.size || 0) - (a.size || 0));
  } else {
    files.sort((a, b) => a.relPath.localeCompare(b.relPath));
  }

  if (files.length === 0) {
    wrap.innerHTML = '<div style="padding:20px;text-align:center;color:#64748b;border:1px dashed #cbd5e1;border-radius:10px;">No files here yet. Click <strong>+ Add Files</strong> or drag &amp; drop files here.</div>';
    return;
  }

  const now = Date.now();
  const ledger = loadP2pSyncLedger();
  const ledgerKeys = Object.keys(ledger);

  const buildStatusHtml = (f) => {
    const activeTx = p2pActiveTransfers.get(f.relPath);
    const badge = p2pFileBadges.get(f.relPath);
    const baseName = getP2pBaseName(f.relPath);
    const hasSyncedBefore = ledgerKeys.some(k => k.endsWith(`::${f.relPath}`) || k.endsWith(`::name::${baseName}`));
    if (p2pPendingDeletePaths.has(f.relPath)) {
      return '<span title="Waiting for Admin delete approval" style="display:inline-flex;align-items:center;gap:4px;color:#d97706;font-size:0.75rem;font-weight:700;"><i class="fas fa-clock"></i> Pending</span>';
    }
    if (activeTx) {
      return `<span title="Syncing..." style="display:inline-flex;align-items:center;gap:4px;color:#2563eb;font-size:0.74rem;font-weight:800;"><i class="fas fa-sync-alt fa-spin"></i> ${Math.round(activeTx.percent || 0)}%</span>`;
    }
    if (badge && (now - badge.at) < 300000) {
      const isRest = badge.label === 'Restored';
      return `<span title="${escapeP2pHtml(badge.label)}" style="display:inline-flex;align-items:center;gap:4px;color:${isRest ? '#7e22ce' : '#16a34a'};font-size:0.74rem;font-weight:800;"><i class="fas fa-check-circle"></i> ${escapeP2pHtml(badge.label)}</span>`;
    }
    return hasSyncedBefore
      ? '<span title="Synced across devices" style="display:inline-flex;align-items:center;gap:5px;color:#16a34a;font-size:0.86rem;"><i class="fas fa-check-circle"></i><i class="fas fa-user" style="color:#64748b;font-size:0.7rem;"></i></span>'
      : '<span title="Sync pending with peer" style="display:inline-flex;align-items:center;gap:5px;color:#0284c7;font-size:0.8rem;"><i class="fas fa-sync-alt"></i><i class="fas fa-user" style="color:#94a3b8;font-size:0.7rem;"></i></span>';
  };

  if (p2pViewMode === 'grid') {
    wrap.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(175px,1fr));gap:10px;">
        ${files.map(f => {
          const safePath = escapeP2pHtml(f.relPath).replace(/'/g, "\\'");
          const baseName = getP2pBaseName(f.relPath);
          const ext = baseName.split('.').pop().toLowerCase();
          const isImg = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp'].includes(ext);
          const icon = ext === 'pdf' ? 'fa-file-pdf' : (['doc', 'docx'].includes(ext) ? 'fa-file-word' : (['xls', 'xlsx', 'csv'].includes(ext) ? 'fa-file-excel' : (isImg ? 'fa-image' : 'fa-file-alt')));
          const iconCol = ext === 'pdf' ? '#dc2626' : (['doc', 'docx'].includes(ext) ? '#2563eb' : (['xls', 'xlsx', 'csv'].includes(ext) ? '#16a34a' : (isImg ? '#7c3aed' : '#475569')));
          return `
            <div style="border:1px solid #e2e8f0;border-radius:10px;padding:10px;background:#fff;display:flex;flex-direction:column;gap:6px;">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <input type="checkbox" ${p2pSelectedFilesSet.has(f.relPath) ? 'checked' : ''} onchange="toggleP2pSelectFile('${safePath}', this.checked)" style="width:14px;height:14px;cursor:pointer;">
                ${buildStatusHtml(f)}
              </div>
              <div onclick="openP2pLocalFile('${safePath}')" style="height:68px;background:#f8fafc;border-radius:8px;display:flex;align-items:center;justify-content:center;cursor:pointer;">
                <i class="fas ${icon}" style="font-size:1.8rem;color:${iconCol};"></i>
              </div>
              <div title="${escapeP2pHtml(f.relPath)}" style="font-weight:700;font-size:0.78rem;color:#0f172a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeP2pHtml(baseName)}</div>
              <div style="font-size:0.7rem;color:#64748b;">${formatP2pBytes(f.size)}</div>
              <div style="display:flex;gap:4px;">
                <button type="button" onclick="openP2pLocalFile('${safePath}')" style="flex:1;padding:3px 5px;border:1px solid #bfdbfe;border-radius:5px;background:#eff6ff;color:#1d4ed8;font-size:0.68rem;font-weight:700;cursor:pointer;">Open</button>
                <button type="button" onclick="renameP2pLocalFile('${safePath}')" style="padding:3px 6px;border:1px solid #cbd5e1;border-radius:5px;background:#f8fafc;color:#334155;font-size:0.68rem;font-weight:700;cursor:pointer;" title="Rename"><i class="fas fa-pen"></i></button>
                <button type="button" onclick="requestP2pFileDelete('${safePath}', true)" style="padding:3px 6px;border:1px solid #fecaca;border-radius:5px;background:#fef2f2;color:#dc2626;font-size:0.68rem;font-weight:700;cursor:pointer;" title="Delete"><i class="fas fa-trash"></i></button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
    return;
  }

  wrap.innerHTML = `
    <table style="width:100%;border-collapse:collapse;font-size:0.81rem;">
      <thead>
        <tr style="background:#f8fafc;border-bottom:2px solid #cbd5e1;text-align:left;">
          <th style="padding:7px 6px;width:26px;"></th>
          <th style="padding:7px 8px;">Name</th>
          <th style="padding:7px 8px;width:90px;">Status</th>
          <th style="padding:7px 8px;width:75px;">Size</th>
          <th style="padding:7px 8px;width:130px;">Date modified</th>
          <th style="padding:7px 8px;width:135px;text-align:right;">Actions</th>
        </tr>
      </thead>
      <tbody>
        ${files.map(f => {
          const dtStr = new Date(f.lastModified).toLocaleString('en-IN', {
            timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true
          });
          const safePath = escapeP2pHtml(f.relPath).replace(/'/g, "\\'");
          const statusHtml = buildStatusHtml(f);
          return `
            <tr style="border-bottom:1px solid #f1f5f9;">
              <td style="padding:6px 6px;"><input type="checkbox" ${p2pSelectedFilesSet.has(f.relPath) ? 'checked' : ''} onchange="toggleP2pSelectFile('${safePath}', this.checked)" style="width:14px;height:14px;cursor:pointer;"></td>
              <td style="padding:6px 8px;font-weight:600;color:#0f172a;word-break:break-word;"><i class="fas fa-file-alt" style="color:#2563eb;margin-right:6px;"></i>${escapeP2pHtml(f.relPath)}</td>
              <td style="padding:6px 8px;">${statusHtml}</td>
              <td style="padding:6px 8px;color:#475569;white-space:nowrap;">${formatP2pBytes(f.size)}</td>
              <td style="padding:6px 8px;color:#64748b;font-size:0.74rem;white-space:nowrap;">${escapeP2pHtml(dtStr)}</td>
              <td style="padding:6px 8px;text-align:right;white-space:nowrap;">
                <button type="button" onclick="openP2pLocalFile('${safePath}')" style="padding:3px 7px;min-height:0;border:1px solid #bfdbfe;border-radius:6px;background:#eff6ff;color:#1d4ed8;font-size:0.7rem;font-weight:700;cursor:pointer;margin-right:3px;">Open</button>
                <button type="button" onclick="renameP2pLocalFile('${safePath}')" style="padding:3px 6px;min-height:0;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc;color:#334155;font-size:0.7rem;font-weight:700;cursor:pointer;margin-right:3px;" title="Rename"><i class="fas fa-pen"></i></button>
                <button type="button" onclick="requestP2pFileDelete('${safePath}', true)" style="padding:3px 6px;min-height:0;border:1px solid #fecaca;border-radius:6px;background:#fef2f2;color:#dc2626;font-size:0.7rem;font-weight:700;cursor:pointer;" title="Delete (Requires Admin approval)"><i class="fas fa-trash"></i></button>
              </td>
            </tr>
          `;
        }).join('')}
      </tbody>
    </table>
  `;
}

async function registerP2pDevice(isInitial = false) {
  const deviceId = getOrCreateP2pDeviceId();
  const deviceName = String(document.getElementById('p2pDeviceNameInput')?.value || getDefaultDeviceName()).trim();
  const folderName = p2pDirHandle ? p2pDirHandle.name : 'Not selected';
  const intervalSel = document.getElementById('p2pSyncIntervalSelect');
  const syncMode = intervalSel ? intervalSel.options[intervalSel.selectedIndex]?.text || 'Instant' : 'Instant';

  try {
    await ensureP2pDeviceToken();
    const res = await p2pApiCall('/api/p2p-sync/register', 'POST', {
      deviceId,
      deviceName,
      folderName,
      fileCount: p2pLocalFiles.size,
      syncMode,
      isMainComputer: p2pIsMainComputer
    });
    if (res && res.status === 'success') {
      if (res.user) p2pCurrentUser = res.user;
      updateP2pMainHubButtonUI();
      const emailEl = document.getElementById('p2pConnectedEmailBadge');
      if (emailEl) {
        const rawRole = p2pCurrentUser.isSuperAdmin ? '' : String(p2pCurrentUser.roleDetails || '').trim();
        const roleSuffix = rawRole && !/super\s*admin/i.test(rawRole) ? ` (${rawRole})` : '';
        emailEl.innerHTML = `<i class="fas fa-user-shield"></i> ${escapeP2pHtml(p2pCurrentUser.fullName || p2pCurrentUser.login || 'Signed in')}${escapeP2pHtml(roleSuffix)}`;
      }
      p2pPeersOnline = Array.isArray(res.peers) ? res.peers : [];
      p2pPendingDeletes = Array.isArray(res.pendingDeletes) ? res.pendingDeletes : [];
      p2pPendingDeletePaths = new Set(p2pPendingDeletes.map(d => d.relPath));
      renderP2pPeersList();
      renderP2pPendingDeletes();
      if (isInitial) {
        appendP2pSyncLog(`Connected to school sync workspace as ${p2pCurrentUser.fullName || p2pCurrentUser.login}.`, 'info');
      }
      // Auto-connect to online peers if our ID is lexicographically smaller (polite initiator rule)
      p2pPeersOnline.forEach(p => {
        if (!p2pConnections.has(p.deviceId) && deviceId < p.deviceId) {
          connectToP2pPeer(p.deviceId);
        }
      });
    }
  } catch (_) {}
}

function renderP2pPeersList() {
  const wrap = document.getElementById('p2pPeersListWrap');
  if (!wrap) return;
  if (!p2pPeersOnline || p2pPeersOnline.length === 0) {
    wrap.innerHTML = `
      <div style="padding:14px;text-align:center;color:#64748b;background:#f8fafc;border:1px dashed #cbd5e1;border-radius:10px;font-size:0.82rem;">
        No other devices online in the school workspace right now.<br>
        Open MySuccess on the <strong>Main Computer</strong> or another staff PC and open <strong>Device Sync</strong>.
      </div>
    `;
    return;
  }
  wrap.innerHTML = p2pPeersOnline.map(p => {
    const conn = p2pConnections.get(p.deviceId);
    const isConnected = isPeerConnected(conn);
    const modeTag = conn && conn.transport === 'relay' ? ' (Direct Relay)' : ' P2P';
    const statusLabel = isConnected ? `🟢 Connected${modeTag}` : (conn ? '🟡 Connecting...' : '⚪ Standby');
    const hubBadge = p.isMainComputer
      ? '<span style="background:#dcfce7;color:#166534;padding:2px 7px;border-radius:999px;font-size:0.68rem;font-weight:800;margin-left:6px;">⭐ MAIN COMPUTER</span>'
      : '';
    return `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;padding:10px 12px;border:1px solid ${p.isMainComputer ? '#86efac' : (isConnected ? '#93c5fd' : '#e2e8f0')};background:${p.isMainComputer ? '#f0fdf4' : '#ffffff'};border-radius:10px;margin-bottom:8px;">
        <div>
          <div style="font-weight:800;color:#0f172a;font-size:0.88rem;">
            <i class="fas ${p.isMainComputer ? 'fa-server' : 'fa-laptop'}" style="color:${p.isMainComputer ? '#15803d' : '#2563eb'};"></i>
            ${escapeP2pHtml(p.deviceName)}${hubBadge}
          </div>
          <div style="font-size:0.74rem;color:#334155;margin-top:2px;">
            👤 <strong>${escapeP2pHtml(p.userName || p.userLogin || 'Staff')}</strong>${(!p.isSuperAdmin && p.userRole && !/super\s*admin/i.test(p.userRole)) ? ` (${escapeP2pHtml(p.userRole)})` : ''}
          </div>
          <div style="font-size:0.73rem;color:#475569;margin-top:2px;">
            📁 ${escapeP2pHtml(p.folderName)} &bull; ${p.fileCount || 0} file(s) &bull; <strong>${statusLabel}</strong>
          </div>
        </div>
        <button type="button" onclick="${isConnected ? `sendManifestToPeer('${escapeP2pHtml(p.deviceId)}')` : `connectToP2pPeer('${escapeP2pHtml(p.deviceId)}', true)`}"
          class="btn-primary lc-inline-btn" style="padding:6px 12px;font-size:0.76rem;background:${isConnected ? '#15803d' : '#1d4ed8'};">
          <i class="fas ${isConnected ? 'fa-sync-alt' : 'fa-plug'}"></i> ${isConnected ? 'Sync Now' : 'Connect P2P'}
        </button>
      </div>
    `;
  }).join('');
}

function isPeerConnected(entry) {
  return Boolean(entry && ((entry.dc && entry.dc.readyState === 'open') || entry.relayOpen));
}

async function sendP2pPacket(peerId, obj) {
  const entry = p2pConnections.get(peerId);
  if (!entry) return false;
  if (entry.dc && entry.dc.readyState === 'open') {
    while (entry.dc.bufferedAmount > 512 * 1024) {
      await new Promise(r => setTimeout(r, 25));
    }
    entry.dc.send(JSON.stringify(obj));
    return true;
  }
  if (entry.relayOpen) {
    await p2pApiCall('/api/p2p-sync/signal', 'POST', {
      fromDeviceId: getOrCreateP2pDeviceId(),
      toDeviceId: peerId,
      type: 'relay-msg',
      payload: obj
    });
    return true;
  }
  return false;
}

function activateRelayFallback(peerId, silent = false) {
  const entry = p2pConnections.get(peerId);
  if (!entry || (entry.dc && entry.dc.readyState === 'open') || entry.relayOpen) return;
  entry.relayOpen = true;
  entry.transport = 'relay';
  entry.status = 'open';
  if (entry.relayTimer) {
    clearTimeout(entry.relayTimer);
    entry.relayTimer = null;
  }
  renderP2pPeersList();
  if (!silent) {
    appendP2pSyncLog(`Connected to "${getPeerName(peerId)}" via Direct Relay (5G/NAT bypass, zero cloud storage).`, 'success');
  }
  p2pApiCall('/api/p2p-sync/signal', 'POST', {
    fromDeviceId: getOrCreateP2pDeviceId(),
    toDeviceId: peerId,
    type: 'relay-ready',
    payload: { ok: true }
  }).catch(() => {});
  sendManifestToPeer(peerId);
}

function createPeerConnection(peerId) {
  const existing = p2pConnections.get(peerId);
  if (existing && existing.pc && existing.pc.connectionState !== 'closed' && existing.pc.connectionState !== 'failed') {
    return existing;
  }
  const pc = new RTCPeerConnection({
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
    ]
  });
  const entry = {
    pc,
    dc: null,
    status: 'connecting',
    transport: 'connecting',
    relayOpen: false,
    relayTimer: null,
    pendingIce: [],
    remoteManifest: null,
    isSending: false,
    incomingMap: new Map()
  };
  p2pConnections.set(peerId, entry);

  // Automatic Direct Relay fallback if WebRTC STUN cannot punch through 5G/firewall within 5.5s
  entry.relayTimer = setTimeout(() => {
    activateRelayFallback(peerId, false);
  }, 5500);

  pc.onicecandidate = (ev) => {
    if (ev.candidate) {
      p2pApiCall('/api/p2p-sync/signal', 'POST', {
        fromDeviceId: getOrCreateP2pDeviceId(),
        toDeviceId: peerId,
        type: 'ice',
        payload: ev.candidate
      }).catch(() => {});
    }
  };

  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'failed' || pc.connectionState === 'closed' || pc.connectionState === 'disconnected') {
      if (!entry.relayOpen) {
        activateRelayFallback(peerId, false);
      }
    }
  };

  pc.ondatachannel = (ev) => {
    attachP2pDataChannel(peerId, ev.channel);
  };

  return entry;
}

function attachP2pDataChannel(peerId, dc) {
  const entry = p2pConnections.get(peerId);
  if (!entry) return;
  entry.dc = dc;

  dc.onopen = () => {
    entry.status = 'open';
    entry.transport = 'webrtc';
    if (entry.relayTimer) {
      clearTimeout(entry.relayTimer);
      entry.relayTimer = null;
    }
    renderP2pPeersList();
    appendP2pSyncLog(`Connected directly P2P to device "${getPeerName(peerId)}".`, 'success');
    sendManifestToPeer(peerId);
  };

  dc.onclose = () => {
    if (!entry.relayOpen) {
      entry.status = 'closed';
      renderP2pPeersList();
    }
  };

  dc.onmessage = async (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      await handleP2pDataMessage(peerId, msg);
    } catch (_) {}
  };
}

function getPeerName(peerId) {
  const p = p2pPeersOnline.find(x => x.deviceId === peerId);
  return (p && p.deviceName) || peerId;
}

async function connectToP2pPeer(peerId, userClicked = false) {
  const existing = p2pConnections.get(peerId);
  if (userClicked && existing && !isPeerConnected(existing)) {
    activateRelayFallback(peerId, false);
    return;
  }
  const entry = createPeerConnection(peerId);
  if (!entry.dc) {
    const dc = entry.pc.createDataChannel('p2p-file-sync');
    attachP2pDataChannel(peerId, dc);
  }
  const offer = await entry.pc.createOffer();
  await entry.pc.setLocalDescription(offer);
  await p2pApiCall('/api/p2p-sync/signal', 'POST', {
    fromDeviceId: getOrCreateP2pDeviceId(),
    toDeviceId: peerId,
    type: 'offer',
    payload: offer
  });
  renderP2pPeersList();
}

async function pollP2pSignals() {
  if (!p2pSyncInitialized || p2pPollInFlight) return;
  p2pPollInFlight = true;
  try {
    const res = await p2pApiCall(`/api/p2p-sync/poll?deviceId=${encodeURIComponent(getOrCreateP2pDeviceId())}`);
    if (!res || res.status !== 'success') return;
    if (res.user) p2pCurrentUser = res.user;
    p2pPeersOnline = Array.isArray(res.peers) ? res.peers : [];
    p2pPendingDeletes = Array.isArray(res.pendingDeletes) ? res.pendingDeletes : [];
    p2pPendingDeletePaths = new Set(p2pPendingDeletes.map(d => d.relPath));
    renderP2pPendingDeletes();
    const signals = Array.isArray(res.signals) ? res.signals : [];

    for (const sig of signals) {
      const fromId = sig.fromDeviceId;
      if (sig.type === 'delete-decision' && sig.payload) {
        const { relPath, decision, targetDeviceId, decidedBy } = sig.payload;
        p2pPendingDeletePaths.delete(relPath);
        if (decision === 'approved') {
          p2pApprovedDeletePaths.add(relPath);
          await deleteLocalP2pFile(relPath);
          appendP2pSyncLog(`Admin (${decidedBy || 'Admin'}) approved deletion of "${relPath}".`, 'warning');
        } else if (decision === 'rejected') {
          appendP2pSyncLog(`Admin (${decidedBy || 'Admin'}) rejected deletion of "${relPath}" — restoring file.`, 'restore');
          const localFile = p2pLocalFiles.get(relPath);
          if (localFile && targetDeviceId) {
            const targetConn = p2pConnections.get(targetDeviceId);
            if (isPeerConnected(targetConn)) {
              await sendFileOverDataChannel(targetDeviceId, localFile, true);
            }
          }
        }
        continue;
      }
      if (sig.type === 'relay-ready') {
        const entry = createPeerConnection(fromId);
        if (!entry.relayOpen) {
          entry.relayOpen = true;
          entry.transport = 'relay';
          entry.status = 'open';
          if (entry.relayTimer) {
            clearTimeout(entry.relayTimer);
            entry.relayTimer = null;
          }
          renderP2pPeersList();
          appendP2pSyncLog(`Connected to "${getPeerName(fromId)}" via Direct Relay.`, 'success');
          sendManifestToPeer(fromId);
        }
        continue;
      }
      if (sig.type === 'relay-msg' && sig.payload) {
        const entry = createPeerConnection(fromId);
        if (!entry.relayOpen) {
          entry.relayOpen = true;
          entry.transport = 'relay';
          entry.status = 'open';
          if (entry.relayTimer) {
            clearTimeout(entry.relayTimer);
            entry.relayTimer = null;
          }
        }
        await handleP2pDataMessage(fromId, sig.payload);
        continue;
      }
      if (sig.type === 'offer') {
        const entry = createPeerConnection(fromId);
        await entry.pc.setRemoteDescription(new RTCSessionDescription(sig.payload));
        while (entry.pendingIce.length > 0) {
          const cand = entry.pendingIce.shift();
          await entry.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
        }
        const answer = await entry.pc.createAnswer();
        await entry.pc.setLocalDescription(answer);
        await p2pApiCall('/api/p2p-sync/signal', 'POST', {
          fromDeviceId: getOrCreateP2pDeviceId(),
          toDeviceId: fromId,
          type: 'answer',
          payload: answer
        });
      } else if (sig.type === 'answer') {
        const entry = p2pConnections.get(fromId);
        if (entry && entry.pc.signalingState !== 'stable') {
          await entry.pc.setRemoteDescription(new RTCSessionDescription(sig.payload));
          while (entry.pendingIce.length > 0) {
            const cand = entry.pendingIce.shift();
            await entry.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          }
        }
      } else if (sig.type === 'ice') {
        const entry = p2pConnections.get(fromId);
        if (entry && sig.payload) {
          if (entry.pc.remoteDescription) {
            await entry.pc.addIceCandidate(new RTCIceCandidate(sig.payload)).catch(() => {});
          } else {
            entry.pendingIce.push(sig.payload);
          }
        }
      }
    }

    const myId = getOrCreateP2pDeviceId();
    p2pPeersOnline.forEach(p => {
      if (!p2pConnections.has(p.deviceId) && myId < p.deviceId) {
        connectToP2pPeer(p.deviceId);
      }
    });
    renderP2pPeersList();
  } catch (_) {
  } finally {
    p2pPollInFlight = false;
  }
}

async function sendManifestToPeer(peerId) {
  const entry = p2pConnections.get(peerId);
  if (!isPeerConnected(entry) || entry.isSending) return;
  await scanLocalP2pFolder();
  const files = Array.from(p2pLocalFiles.values()).map(f => ({
    relPath: f.relPath,
    size: f.size,
    lastModified: f.lastModified
  }));
  await sendP2pPacket(peerId, { type: 'manifest', files });
}

async function runP2pSyncCycle(manual = false) {
  if (!p2pDirHandle) {
    if (manual && typeof showStatus === 'function') showStatus('Please choose a local folder first.', 'warning');
    return;
  }
  await scanLocalP2pFolder();
  let syncedPeers = 0;
  for (const [peerId, entry] of p2pConnections.entries()) {
    if (isPeerConnected(entry)) {
      if (!entry.isSending) {
        await sendManifestToPeer(peerId);
      }
      syncedPeers++;
    }
  }
  if (manual) {
    if (syncedPeers === 0) {
      appendP2pSyncLog('Scanned local folder. Connect a second device to sync.', 'info');
    } else {
      appendP2pSyncLog(`Triggered sync check with ${syncedPeers} connected device(s).`, 'info');
    }
  }
}

async function handleP2pDataMessage(peerId, msg) {
  if (!msg || !msg.type) return;
  const entry = p2pConnections.get(peerId);
  if (!entry) return;

  if (msg.type === 'manifest') {
    if (entry.isSending) return;
    entry.isSending = true;
    try {
      await scanLocalP2pFolder();
      const remoteFiles = msg.files || [];
      const remoteMap = new Map(remoteFiles.map(f => [f.relPath, f]));
      const remoteByName = new Map(remoteFiles.map(f => [getP2pBaseName(f.relPath), f]));
      const ledger = loadP2pSyncLedger();
      // OneDrive-style sync: only upload missing files OR files modified since last sync
      for (const [relPath, localFile] of p2pLocalFiles.entries()) {
        const baseName = getP2pBaseName(relPath);
        const remoteFile = remoteMap.get(relPath) || (p2pOrganizeByFormat ? remoteByName.get(baseName) : null);
        if (!remoteFile && p2pPendingDeletePaths.has(relPath)) {
          continue;
        }
        if (!remoteFile && p2pApprovedDeletePaths.has(relPath)) {
          continue;
        }
        const prevSynced = ledger[`global::${relPath}`] || ledger[`global::name::${baseName}`] || ledger[`${peerId}::${relPath}`] || ledger[`${peerId}::name::${baseName}`];

        // If peer already has the exact same file size and we haven't recorded it yet, mark synced & skip (prevents ping-pong!)
        if (remoteFile && remoteFile.size === localFile.size && !prevSynced) {
          saveP2pSyncLedgerEntry(peerId, relPath, localFile.size, localFile.lastModified);
          continue;
        }

        const isEditedLocally = prevSynced
          ? (prevSynced.size !== localFile.size || Math.abs(localFile.lastModified - prevSynced.lastModified) > 2000)
          : true;

        if (!remoteFile) {
          if (!prevSynced || remoteFiles.length === 0 || isEditedLocally) {
            await sendFileOverDataChannel(peerId, localFile, false);
          }
        } else if (isEditedLocally && (localFile.size !== remoteFile.size || localFile.lastModified > (remoteFile.lastModified || 0) + 2000)) {
          await sendFileOverDataChannel(peerId, localFile, false);
        }
      }
    } finally {
      entry.isSending = false;
    }
  } else if (msg.type === 'file-start') {
    entry.incomingMap.set(msg.relPath, {
      relPath: msg.relPath,
      size: msg.size,
      lastModified: msg.lastModified,
      isRestore: !!msg.isRestore,
      receivedChars: 0,
      chunks: []
    });
    p2pActiveTransfers.set(msg.relPath, { direction: 'download', percent: 5, peerName: getPeerName(peerId) });
    renderP2pTransferBanner();
    appendP2pSyncLog(`Receiving "${msg.relPath}" from ${getPeerName(peerId)}...`, 'info');
  } else if (msg.type === 'file-chunk') {
    const inc = entry.incomingMap.get(msg.relPath);
    if (inc) {
      inc.chunks.push(msg.data);
      inc.receivedChars += (msg.data ? msg.data.length : 0);
      const estTotalChars = Math.max(1, Math.ceil((inc.size || 1) * 1.37));
      const pct = Math.min(95, Math.round((inc.receivedChars / estTotalChars) * 100));
      p2pActiveTransfers.set(msg.relPath, { direction: 'download', percent: pct, peerName: getPeerName(peerId) });
      renderP2pTransferBanner();
    }
  } else if (msg.type === 'file-end') {
    const inc = entry.incomingMap.get(msg.relPath);
    p2pActiveTransfers.delete(msg.relPath);
    renderP2pTransferBanner();
    if (inc) {
      entry.incomingMap.delete(msg.relPath);
      await writeReceivedP2pFile(inc, peerId);
    }
  }
}

function arrayBufferToBase64(buf) {
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function base64ChunksToBlob(chunks) {
  const byteArrays = chunks.map(b64 => {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  });
  return new Blob(byteArrays);
}

async function sendFileOverDataChannel(peerId, localFile, isRestore) {
  const entry = p2pConnections.get(peerId);
  if (!isPeerConnected(entry) || !localFile.fileHandle) return;
  try {
    const file = await localFile.fileHandle.getFile();
    const buf = await file.arrayBuffer();
    const b64 = arrayBufferToBase64(buf);
    const useRelayChunk = entry.relayOpen && !(entry.dc && entry.dc.readyState === 'open');
    const chunkSize = useRelayChunk ? 524288 : P2P_CHUNK_SIZE;
    p2pActiveTransfers.set(localFile.relPath, { direction: 'upload', percent: 5, peerName: getPeerName(peerId) });
    renderP2pTransferBanner();
    renderP2pLocalFilesTable();

    await sendP2pPacket(peerId, {
      type: 'file-start',
      relPath: localFile.relPath,
      size: file.size,
      lastModified: file.lastModified || Date.now(),
      isRestore: !!isRestore
    });
    const totalLen = Math.max(1, b64.length);
    for (let offset = 0; offset < b64.length; offset += chunkSize) {
      await sendP2pPacket(peerId, {
        type: 'file-chunk',
        relPath: localFile.relPath,
        data: b64.slice(offset, offset + chunkSize)
      });
      const pct = Math.min(98, Math.round(((offset + chunkSize) / totalLen) * 100));
      p2pActiveTransfers.set(localFile.relPath, { direction: 'upload', percent: pct, peerName: getPeerName(peerId) });
      renderP2pTransferBanner();
    }
    await sendP2pPacket(peerId, { type: 'file-end', relPath: localFile.relPath });
    saveP2pSyncLedgerEntry(peerId, localFile.relPath, file.size, localFile.lastModified);
    p2pActiveTransfers.delete(localFile.relPath);
    p2pFileBadges.set(localFile.relPath, { label: isRestore ? 'Restored' : 'Uploaded', at: Date.now() });
    renderP2pTransferBanner();
    renderP2pLocalFilesTable();
    appendP2pSyncLog(`${isRestore ? 'Auto-restored missing file to peer' : 'Sent updated file'}: ${localFile.relPath}`, isRestore ? 'restore' : 'success');
  } catch (err) {
    p2pActiveTransfers.delete(localFile.relPath);
    renderP2pTransferBanner();
    appendP2pSyncLog(`Failed sending ${localFile.relPath}: ${err.message}`, 'error');
  }
}

async function writeReceivedP2pFile(inc, peerId) {
  if (!p2pDirHandle) {
    appendP2pSyncLog(`Received "${inc.relPath}" from ${getPeerName(peerId)} (select a folder to auto-save).`, 'warning');
    return;
  }
  try {
    let targetRelPath = String(inc.relPath || '').replace(/^\/+/, '');
    if (p2pOrganizeByFormat && targetRelPath && !targetRelPath.includes('/')) {
      targetRelPath = `${getP2pFormatFolder(targetRelPath)}/${targetRelPath}`;
    }
    const parts = targetRelPath.split('/').filter(Boolean);
    if (parts.length === 0) return;
    let dir = p2pDirHandle;
    for (let i = 0; i < parts.length - 1; i++) {
      dir = await dir.getDirectoryHandle(parts[i], { create: true });
    }
    const fileHandle = await dir.getFileHandle(parts[parts.length - 1], { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(base64ChunksToBlob(inc.chunks));
    await writable.close();
    const savedFile = await fileHandle.getFile();
    saveP2pSyncLedgerEntry(peerId, targetRelPath, savedFile.size, savedFile.lastModified);
    p2pFileBadges.set(targetRelPath, { label: inc.isRestore ? 'Restored' : 'Updated', at: Date.now() });
    await scanLocalP2pFolder(false);
    await registerP2pDevice(false);
    appendP2pSyncLog(
      `${inc.isRestore ? 'Auto-restored deleted/missing file' : 'Synced updated file'} from ${getPeerName(peerId)}: ${targetRelPath}`,
      inc.isRestore ? 'restore' : 'success'
    );
  } catch (err) {
    appendP2pSyncLog(`Failed saving ${inc.relPath}: ${err.message}`, 'error');
  }
}
