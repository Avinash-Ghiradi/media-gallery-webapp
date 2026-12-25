const { google } = require('googleapis');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('./config');

const SCHOOL_NAME = 'Success School Indi';
const FALLBACK_FILE = path.join(__dirname, '..', 'homework_data.json');
const COMPETITIONS_FILE = path.join(__dirname, '..', 'competitions_data.json');

const DEFAULT_CLASSES = [
  'Nursery', 'LKG A', 'LKG B', 'UKG',
  '1st Standard', '2nd Standard', '3rd Standard A', '3rd Standard B',
  '4th Standard', '5th Standard', '6th Standard'
];

const DEFAULT_SUBJECTS = [
  'English', 'Kannada', 'Hindi', 'Mathematics', 'Science',
  'Social', 'EVS', 'Computer', 'GK', 'Reasoning', 'Coaching - Maths'
];

let sheetsClient = null;
let ensureSheetsPromise = null;
let sheetsEnsured = false;

function getSheetsClient() {
  if (sheetsClient) return sheetsClient;
  try {
    const scopes = ['https://www.googleapis.com/auth/spreadsheets'];
    let auth = null;
    if (config.serviceAccountEmail && config.privateKey) {
      auth = new google.auth.JWT(
        config.serviceAccountEmail,
        null,
        config.privateKey,
        scopes
      );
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
  } catch (err) {
    console.warn('Homework Sheets client init failed:', err.message);
    return null;
  }
}

let gasBundleCache = null;
let gasBundleCacheAt = 0;
let gasBundleInFlight = null;
const GAS_BUNDLE_TTL_MS = 120000;

function invalidateGasBundleCache() {
  gasBundleCache = null;
  gasBundleCacheAt = 0;
}

async function callGasBridge(action, payload = {}) {
  if (!config.gasWebAppUrl) return null;

  if (action === 'getHomeworkBundle') {
    if (gasBundleCache && (Date.now() - gasBundleCacheAt) < GAS_BUNDLE_TTL_MS) {
      return gasBundleCache;
    }
    if (gasBundleCache && !gasBundleInFlight) {
      // Stale-while-revalidate: serve cached bundle immediately & refresh in background
      gasBundleInFlight = (async () => {
        try {
          const url = new URL(config.gasWebAppUrl);
          url.searchParams.set('action', 'getHomeworkBundle');
          const res = await fetch(url.toString(), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'getHomeworkBundle' }),
            redirect: 'follow',
            signal: AbortSignal.timeout(25000)
          });
          if (res.ok) {
            const parsed = JSON.parse(await res.text());
            if (parsed && parsed.status === 'success') {
              gasBundleCache = parsed;
              gasBundleCacheAt = Date.now();
            }
          }
        } catch (e) {}
      })().finally(() => { gasBundleInFlight = null; });
      return gasBundleCache;
    }
    if (gasBundleInFlight) {
      return gasBundleCache || gasBundleInFlight;
    }
  } else if (['saveHomeworkInSheet', 'deleteHomeworkInSheet', 'markHomeworkSent', 'saveBellTimings', 'saveAttendance', 'saveClassStrengths', 'saveSubstitutions', 'deleteSubstitution', 'saveExamPattern', 'deleteExamPattern', 'uploadExamPaperPdf', 'markExamPaperPrinted', 'updateExamPaperPrintType', 'saveCustomQuestionType', 'saveGeneratedQuestionPaper', 'deleteGeneratedQuestionPaper', 'saveClassStudents', 'saveExamTimetable', 'savePushSubscription', 'removePushSubscription'].includes(action)) {
    invalidateGasBundleCache();
  }

  const execFetch = async () => {
    try {
      const url = new URL(config.gasWebAppUrl);
      url.searchParams.set('action', action);
      const timeoutMs = (String(action || '').includes('Pdf') || String(action || '').includes('upload')) ? 45000 : 25000;
      const res = await fetch(url.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...payload }),
        redirect: 'follow',
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (res.ok) {
        const text = await res.text();
        const parsed = JSON.parse(text);
        if (action === 'getHomeworkBundle' && parsed && parsed.status === 'success') {
          gasBundleCache = parsed;
          gasBundleCacheAt = Date.now();
        }
        return parsed;
      }
    } catch (err) {
      console.warn(`Homework GAS bridge failed for ${action}:`, err.message);
    }
    return null;
  };

  if (action === 'getHomeworkBundle') {
    gasBundleInFlight = execFetch().finally(() => { gasBundleInFlight = null; });
    return gasBundleInFlight;
  }

  return execFetch();
}

function normalizePhone(val) {
  const digits = String(val || '').replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

function normalizeName(val) {
  return String(val || '')
    .toLowerCase()
    .replace(/\b(mr|mrs|ms|miss|dr|prof)\.?\s*/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function teachersMatch(nameA, nameB) {
  const normA = normalizeName(nameA);
  const normB = normalizeName(nameB);
  // Ignore empty or short 1-2 character placeholder codes (e.g. "K", "N", "P", "L", "UU")
  if (!normA || !normB || normA.length < 3 || normB.length < 3) return false;
  if (normA === normB) return true;

  const extractWords = (val) => String(val || '')
    .toLowerCase()
    .replace(/\b(mr|mrs|ms|miss|dr|prof)\.?\s*/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(w => w.length >= 2);

  const wordsA = extractWords(nameA);
  const wordsB = extractWords(nameB);
  if (wordsA.length === 0 || wordsB.length === 0) return false;

  const shorter = wordsA.length <= wordsB.length ? wordsA : wordsB;
  const longer = wordsA.length <= wordsB.length ? wordsB : wordsA;
  if (shorter.length === 1 && shorter[0].length < 4) return false;
  return shorter.every(w => longer.includes(w));
}

function splitCsv(val) {
  return String(val || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
}

function uniqueList(arr) {
  const seen = new Set();
  const out = [];
  for (const item of arr) {
    const clean = String(item || '').replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
}

function todayIso() {
  try {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  } catch (e) {
    const now = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
    return now.toISOString().slice(0, 10);
  }
}

function nowIstString() {
  try {
    return new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Kolkata' }) + ' IST';
  } catch (e) {
    const now = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
    return now.toISOString().replace('T', ' ').slice(0, 19) + ' IST';
  }
}

function normalizeDateStr(val) {
  const s = String(val || '').trim().replace(/^'/, '');
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return s;
}

function formatDateFriendly(dateStr) {
  if (!dateStr) return '';
  const m = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return String(dateStr);
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function formatDateWithWeekday(dateStr) {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return String(dateStr || '');
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function getNextSchoolDayName(dateStr) {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const d = new Date(Date.UTC(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10)));
  d.setUTCDate(d.getUTCDate() + 1);
  if (d.getUTCDay() === 0) d.setUTCDate(d.getUTCDate() + 1); // Skip Sunday -> Monday
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return days[d.getUTCDay()];
}

function readFallbackData() {
  try {
    if (fs.existsSync(FALLBACK_FILE)) {
      return JSON.parse(fs.readFileSync(FALLBACK_FILE, 'utf8'));
    }
  } catch (e) {}
  return {
    users: [
      { username: '9900944375', classTeacher: '', designation: 'Administrator', fullName: 'Mr Avinash Ghiradi', classes: '', subjects: '' },
      { username: '9964882070', classTeacher: '', designation: 'Administrator', fullName: 'Mr Siddappa Kamble', classes: '', subjects: '' },
      { username: '9901583738', classTeacher: '', designation: 'Administrator', fullName: 'Mrs. Jyoti Sanath', classes: '1st Standard, 2nd Standard', subjects: 'Mathematics' },
      { username: '9980352950', classTeacher: '', designation: 'Principal', fullName: 'Mrs. Trupti R Chabukswar', classes: '3rd Standard A, 3rd Standard B, 6th Standard', subjects: 'Mathematics, Science, GK' },
      { username: '7259731118', classTeacher: 'Nursery', designation: 'Ass. Teacher', fullName: 'Mrs. Jyoti Jadava', classes: 'Nursery, LKG A, LKG B, UKG', subjects: 'Kannada' },
      { username: '8431889115', classTeacher: 'LKG A', designation: 'Ass. Teacher', fullName: 'Ms. Sneha G', classes: 'Nursery, LKG A, LKG B, UKG, 6th Standard', subjects: 'EVS, Computer' },
      { username: '8668878802', classTeacher: 'LKG B', designation: 'Ass. Teacher', fullName: 'Mrs. Minal Patil', classes: 'Nursery, LKG A, LKG B, UKG', subjects: 'Mathematics' },
      { username: '9566267696', classTeacher: 'UKG', designation: 'Ass. Teacher', fullName: 'Mrs. Sridevi Devar', classes: 'Nursery, LKG A, LKG B, UKG', subjects: 'English' },
      { username: '6361999247', classTeacher: '1st Standard', designation: 'Ass. Teacher', fullName: 'Ms.Disha S Rathod', classes: '1st Standard, 2nd Standard', subjects: 'English, Hindi' },
      { username: '9901583738', classTeacher: '2nd Standard', designation: 'Ass. Teacher', fullName: 'Ms. Chandrikha Pattar', classes: '1st Standard, 2nd Standard', subjects: 'Kannada, EVS' },
      { username: '9823996329', classTeacher: '3rd Standard A', designation: 'Ass. Teacher', fullName: 'Ms. Vaishali P Badiger', classes: '3rd Standard A, 3rd Standard B, 4th Standard, 5th Standard, 6th Standard', subjects: 'Social' },
      { username: '7204017903', classTeacher: '3rd Standard B', designation: 'Ass. Teacher', fullName: 'Mrs. Ujwala S Barikai', classes: '3rd Standard A, 3rd Standard B, 4th Standard, 5th Standard, 6th Standard', subjects: 'Kannada' },
      { username: '9449540726', classTeacher: '4th Standard', designation: 'Ass. Teacher', fullName: 'Ms. Nagma M Kazi', classes: '3rd Standard A, 3rd Standard B, 4th Standard, 5th Standard, 6th Standard', subjects: 'Science' },
      { username: '8830471427', classTeacher: '5th Standard', designation: 'Ass. Teacher', fullName: 'Mrs. Rekha Kolekar', classes: '3rd Standard A, 3rd Standard B, 4th Standard, 5th Standard, 6th Standard', subjects: 'English' },
      { username: '9380260297', classTeacher: '6th Standard', designation: 'Ass. Teacher', fullName: 'Mr. Akash Jalageri', classes: '4th Standard, 5th Standard, 6th Standard', subjects: 'Mathematics, Reasoning, Coaching - Maths' },
      { username: '8073323445', classTeacher: '', designation: 'Ass. Teacher', fullName: 'Ms. Sonali S Paradeshi', classes: '3rd Standard A, 3rd Standard B, 4th Standard, 5th Standard, 6th Standard', subjects: 'Hindi' }
    ],
    groups: [],
    homework: []
  };
}

function writeFallbackData(data) {
  try {
    fs.writeFileSync(FALLBACK_FILE, JSON.stringify(data, null, 2));
  } catch (e) {}
}

function mapRowsByHeaders(rows) {
  if (!rows || rows.length < 2) return { headers: rows && rows[0] ? rows[0] : [], items: [] };
  const headers = rows[0].map(h => String(h || '').trim());
  const items = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.every(c => !String(c || '').trim())) continue;
    const obj = { _rowIndex: i + 1 };
    headers.forEach((h, idx) => {
      const key = h.toLowerCase().replace(/[^a-z0-9]/g, '');
      obj[key] = row[idx] !== undefined ? String(row[idx]).trim() : '';
    });
    items.push(obj);
  }
  return { headers, items };
}

async function ensureHomeworkSheets() {
  if (sheetsEnsured) return true;
  if (ensureSheetsPromise) return ensureSheetsPromise;

  ensureSheetsPromise = (async () => {
    const sheets = getSheetsClient();
    if (!sheets || !config.homeworkSheetId) return false;
    try {
      const ss = await sheets.spreadsheets.get({ spreadsheetId: config.homeworkSheetId });
      const existingTitles = new Set((ss.data.sheets || []).map(s => s.properties.title));
      const requiredTabs = ['WhatsAppGroups', 'Homework'];
      const missingTabs = requiredTabs.filter(t => !existingTitles.has(t));

      if (missingTabs.length > 0) {
        await sheets.spreadsheets.batchUpdate({
          spreadsheetId: config.homeworkSheetId,
          requestBody: {
            requests: missingTabs.map(title => ({ addSheet: { properties: { title } } }))
          }
        });
        console.log('Created homework tabs in Media Gallery Google Sheet:', missingTabs.join(', '));
      }

      const seedSpecs = [
        {
          tab: 'WhatsAppGroups',
          headers: ['Group ID', 'Group Name', 'Class', 'PhoneOrGroupLink', 'IsActive'],
          rows: DEFAULT_CLASSES.map((c, idx) => [`G${idx + 1}`, `${c} Parents`, c, '', 'YES'])
        },
        {
          tab: 'Homework',
          headers: ['HomeworkID', 'Date', 'Class', 'Subject', 'TeacherName', 'TeacherPhone', 'Description', 'UpdatedAt'],
          rows: []
        }
      ];

      for (const spec of seedSpecs) {
        const existing = await sheets.spreadsheets.values.get({
          spreadsheetId: config.homeworkSheetId,
          range: `${spec.tab}!A1:Z2`
        });
        const values = existing.data.values || [];
        if (values.length === 0) {
          await sheets.spreadsheets.values.update({
            spreadsheetId: config.homeworkSheetId,
            range: `${spec.tab}!A1`,
            valueInputOption: 'USER_ENTERED',
            requestBody: { values: [spec.headers, ...spec.rows] }
          });
        }
      }

      sheetsEnsured = true;
      return true;
    } catch (err) {
      console.warn('ensureHomeworkSheets failed:', err.message);
      return false;
    } finally {
      ensureSheetsPromise = null;
    }
  })();

  return ensureSheetsPromise;
}

async function readSheetTab(tabName) {
  const sheets = getSheetsClient();
  if (!sheets || !config.homeworkSheetId) return null;
  if (!sheetsEnsured) {
    await ensureHomeworkSheets();
  }
  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: config.homeworkSheetId,
      range: `${tabName}!A:Z`
    });
    return mapRowsByHeaders(res.data.values || []);
  } catch (err) {
    console.warn(`Could not read sheet tab "${tabName}":`, err.message);
    return null;
  }
}

async function loadMetadata() {
  if (config.gasWebAppUrl) {
    const gasBundle = await callGasBridge('getHomeworkBundle');
    if (gasBundle && gasBundle.status === 'success') {
      const usersList = gasBundle.usersList || [];
      return {
        usersList,
        allClasses: uniqueList([
          ...DEFAULT_CLASSES,
          ...usersList.flatMap(u => [...splitCsv(u.classTeacher), ...splitCsv(u.classes)])
        ]),
        allSubjects: uniqueList([
          ...DEFAULT_SUBJECTS,
          ...usersList.flatMap(u => splitCsv(u.subjects))
        ]),
        groups: gasBundle.groups || [],
        source: 'google-sheet'
      };
    }
  }

  const [usersTab, groupsTab] = await Promise.all([
    readSheetTab(config.usersSheetName || 'users'),
    readSheetTab('WhatsAppGroups')
  ]);

  const fallback = readFallbackData();

  const usersList = usersTab && usersTab.items.length > 0
    ? usersTab.items
        .filter(r => (r.username || r.mobile) && !(r.username || '').startsWith('__BRANDING_'))
        .map(r => ({
          username: r.username || r.mobile || '',
          classTeacher: r.classteacher || r.assignedclass || '',
          designation: r.designation || r.details || '',
          fullName: r.fullname || r.name || '',
          classes: r.classes || '',
          subjects: r.subjects || ''
        }))
    : fallback.users;

  const allClasses = uniqueList([
    ...DEFAULT_CLASSES,
    ...usersList.flatMap(u => [...splitCsv(u.classTeacher), ...splitCsv(u.classes)])
  ]);

  const allSubjects = uniqueList([
    ...DEFAULT_SUBJECTS,
    ...usersList.flatMap(u => splitCsv(u.subjects))
  ]);

  const groups = groupsTab && groupsTab.items.length > 0
    ? groupsTab.items.map(r => ({
        id: r.groupid || r.id || '',
        name: r.groupname || r.name || '',
        className: r.class || r.classname || '',
        phoneOrLink: r.phoneorgrouplink || r.phone || r.grouplink || r.link || r.whatsapp || '',
        isActive: (r.isactive || 'YES').toUpperCase()
      }))
    : fallback.groups;

  return {
    usersList,
    allClasses,
    allSubjects,
    groups,
    source: usersTab ? 'google-sheet' : 'fallback'
  };
}

function isAdminDesignation(designation) {
  const d = String(designation || '').trim().toLowerCase();
  return d === 'administrator' || d === 'admin' || d === 'principal' || d === 'super admin' || d === 'superadmin' || d === 'super administrator';
}

function isAttendanceDesignation(designation) {
  const d = String(designation || '').trim().toLowerCase();
  return d === 'attendance' || d === 'attendance staff' || d === 'attendance officer';
}

function isLiveViewDesignation(designation) {
  const d = String(designation || '').trim().toLowerCase();
  return d === 'live view' || d === 'liveview' || d === 'live display' || d === 'tv display' || d === 'display';
}

function isAdminUser(sessionUser, matchedRow) {
  if (!sessionUser) return false;
  const uname = String(sessionUser.username || '').trim().toLowerCase();
  const aClass = String(sessionUser.assignedClass || '').trim().toUpperCase();
  if (uname === 'admin' || aClass === 'ALL') return true;
  if (isAdminDesignation(sessionUser.details)) return true;
  if (matchedRow && isAdminDesignation(matchedRow.designation)) return true;
  return false;
}

async function resolveTeacherProfile(sessionUser) {
  const meta = await loadMetadata();

  const userPhone = normalizePhone(sessionUser && sessionUser.username);
  const userNameNorm = normalizeName(sessionUser && (sessionUser.fullName || sessionUser.username));

  let matchedUser = null;
  if (sessionUser) {
    matchedUser = meta.usersList.find(u => {
      const uPhone = normalizePhone(u.username);
      const uName = normalizeName(u.fullName);
      if (userPhone && uPhone && userPhone === uPhone) {
        if (userNameNorm && uName && userNameNorm !== uName) {
          // If two rows share a phone number, prefer exact name match
          return false;
        }
        return true;
      }
      return false;
    }) || meta.usersList.find(u => {
      const uPhone = normalizePhone(u.username);
      const uName = normalizeName(u.fullName);
      if (userPhone && uPhone && userPhone === uPhone) return true;
      if (userNameNorm && uName && (userNameNorm === uName || uName.includes(userNameNorm) || userNameNorm.includes(uName))) return true;
      return false;
    }) || null;
  }

  const admin = isAdminUser(sessionUser, matchedUser);
  const attendanceOnly = !admin && (
    isAttendanceDesignation((matchedUser && matchedUser.designation) || '') ||
    isAttendanceDesignation((sessionUser && sessionUser.details) || '')
  );
  const liveViewOnly = !admin && !attendanceOnly && (
    isLiveViewDesignation((matchedUser && matchedUser.designation) || '') ||
    isLiveViewDesignation((sessionUser && sessionUser.details) || '')
  );

  const rowClasses = splitCsv((matchedUser && matchedUser.classes) || (sessionUser && sessionUser.assignedClasses) || '');
  const rowSubjects = splitCsv((matchedUser && matchedUser.subjects) || (sessionUser && sessionUser.assignedSubjects) || '');
  const rowClassTeacher = splitCsv((matchedUser && matchedUser.classTeacher) || (sessionUser && sessionUser.assignedClass) || '')
    .filter(c => c.toUpperCase() !== 'ALL');

  const assignedClasses = admin
    ? meta.allClasses
    : (rowClasses.length > 0 ? rowClasses : rowClassTeacher);

  const assignedSubjects = admin
    ? meta.allSubjects
    : (rowSubjects.length > 0 ? rowSubjects : meta.allSubjects);

  const classTeacherOf = admin ? meta.allClasses : rowClassTeacher;

  return {
    status: 'success',
    source: meta.source,
    isAdmin: admin,
    isAttendanceOnly: attendanceOnly,
    isLiveViewOnly: liveViewOnly,
    teacherName: (matchedUser && matchedUser.fullName) || (sessionUser && (sessionUser.fullName || sessionUser.username)) || 'Teacher',
    teacherPhone: (matchedUser && matchedUser.username) || (sessionUser && sessionUser.username) || '',
    designation: (matchedUser && matchedUser.designation) || (sessionUser && sessionUser.details) || '',
    assignedClasses,
    assignedSubjects,
    isClassTeacher: classTeacherOf.length > 0 || admin,
    classTeacherOf,
    allClasses: meta.allClasses,
    allSubjects: meta.allSubjects,
    groups: meta.groups
  };
}

async function ensureHomeworkHeaders(sheets) {
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: config.homeworkSheetId,
    range: 'Homework!A1:Z1'
  });
  const firstRow = (res.data.values && res.data.values[0]) || [];
  if (firstRow.length > 0) return firstRow.map(h => String(h || '').trim());

  const defaultHeaders = ['HomeworkID', 'Date', 'Class', 'Subject', 'TeacherName', 'TeacherPhone', 'Description', 'UpdatedAt', 'HomeworkType', 'VideoLink', 'TeacherNote', 'AttachmentUrl', 'PdfNotesUrl'];
  await sheets.spreadsheets.values.update({
    spreadsheetId: config.homeworkSheetId,
    range: 'Homework!A1:H1',
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [defaultHeaders] }
  });
  return defaultHeaders;
}

function normalizeHwRow(r) {
  return {
    id: r.homeworkid || r.id || `HW-${r._rowIndex || ''}`,
    date: normalizeDateStr(r.date || r.homeworkdate || ''),
    className: r.class || r.classname || '',
    subject: r.subject || r.subjectname || '',
    homeworkType: r.homeworktype || r.type || 'Writing',
    teacherName: r.teachername || r.teacher || r.createdby || '',
    teacherPhone: r.teacherphone || r.phone || '',
    description: r.description || r.homework || r.details || r.content || r.task || '',
    videoLink: r.videolink || r.video || '',
    teacherNote: r.teachernote || r.note || '',
    attachmentUrl: r.attachmenturl || r.attachment || '',
    pdfNotesUrl: r.pdfnotesurl || r.pdfnotes || '',
    updatedAt: r.updatedat || r.createdat || r.timestamp || '',
    _rowIndex: r._rowIndex
  };
}

async function readAllHomework() {
  if (config.gasWebAppUrl) {
    const gasBundle = await callGasBridge('getHomeworkBundle');
    if (gasBundle && gasBundle.status === 'success') {
      return {
        source: 'google-sheet',
        headers: [],
        items: (gasBundle.homework || []).map(x => ({ ...x, date: normalizeDateStr(x.date) }))
      };
    }
  }
  const tab = await readSheetTab('Homework');
  if (tab) {
    return {
      source: 'google-sheet',
      headers: tab.headers,
      items: tab.items.map(normalizeHwRow).filter(x => x.date || x.className || x.subject)
    };
  }
  const fallback = readFallbackData();
  return { source: 'fallback', headers: [], items: fallback.homework || [] };
}

function isHomeworkOwner(item, profile) {
  if (!item || !profile) return false;
  if (profile.isAdmin) return true;
  const byName = item.teacherName && profile.teacherName &&
    normalizeName(item.teacherName) === normalizeName(profile.teacherName);
  const byPhone = item.teacherPhone && profile.teacherPhone &&
    normalizePhone(item.teacherPhone) === normalizePhone(profile.teacherPhone);
  return !!(byName || byPhone);
}

async function listHomework(sessionUser, date, className) {
  const targetDate = normalizeDateStr(date || todayIso());
  const profile = await resolveTeacherProfile(sessionUser);
  const { items, source } = await readAllHomework();

  const filtered = items
    .filter(item => {
      if (item.date !== targetDate) return false;
      if (className && item.className.toLowerCase() !== className.toLowerCase()) return false;
      if (!profile.isAdmin) {
        const inAssignedClass = profile.assignedClasses.some(c => c.toLowerCase() === item.className.toLowerCase());
        const isClassTeacherClass = profile.classTeacherOf.some(c => c.toLowerCase() === item.className.toLowerCase());
        if (!inAssignedClass && !isClassTeacherClass) return false;
      }
      return true;
    })
    .map(item => ({
      ...item,
      canModify: isHomeworkOwner(item, profile)
    }));

  return { status: 'success', source, date: targetDate, items: filtered };
}

function buildRowFromHeaders(headers, record) {
  return headers.map(h => {
    const key = h.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (key === 'homeworkid' || key === 'id') return record.id;
    if (key === 'date' || key === 'homeworkdate') return record.date;
    if (key === 'class' || key === 'classname') return record.className;
    if (key === 'subject' || key === 'subjectname') return record.subject;
    if (key === 'homeworktype' || key === 'type') return record.homeworkType || 'Writing';
    if (key === 'teachername' || key === 'teacher' || key === 'createdby') return record.teacherName;
    if (key === 'teacherphone' || key === 'phone') return record.teacherPhone;
    if (key === 'description' || key === 'homework' || key === 'details' || key === 'content' || key === 'task') return record.description;
    if (key === 'videolink' || key === 'video') return record.videoLink || '';
    if (key === 'teachernote' || key === 'note') return record.teacherNote || '';
    if (key === 'attachmenturl' || key === 'attachment') return record.attachmentUrl || '';
    if (key === 'pdfnotesurl' || key === 'pdfnotes') return record.pdfNotesUrl || '';
    if (key === 'updatedat' || key === 'createdat' || key === 'timestamp') return record.updatedAt;
    if (key === 'status') return 'ACTIVE';
    return '';
  });
}

async function saveHomework(sessionUser, payload) {
  const profile = await resolveTeacherProfile(sessionUser);
  const date = normalizeDateStr(payload.date || todayIso());
  const className = (payload.className || '').trim();
  const subject = (payload.subject || '').trim();
  const homeworkType = (payload.homeworkType || 'Writing').trim();
  const description = (payload.description || '').trim();
  const videoLink = (payload.videoLink || '').trim();
  const teacherNote = (payload.teacherNote || '').trim();
  const attachmentUrl = (payload.attachmentUrl || '').trim();
  const pdfNotesUrl = (payload.pdfNotesUrl || '').trim();

  if (!className || !subject || !description) {
    return { status: 'error', message: 'Class, Subject, and Homework description are required.' };
  }

  if (!profile.isAdmin) {
    const hasClass = profile.assignedClasses.some(c => c.toLowerCase() === className.toLowerCase());
    const hasSubject = profile.assignedSubjects.some(s => s.toLowerCase() === subject.toLowerCase());
    if (!hasClass || !hasSubject) {
      return { status: 'error', message: 'You can only add homework for your assigned classes and subjects.' };
    }
  }

  // Prevent overwriting another teacher's homework entry
  const existingData = await readAllHomework();
  const existingMatch = (existingData.items || []).find(
    x => x.date === date &&
      x.className.toLowerCase() === className.toLowerCase() &&
      x.subject.toLowerCase() === subject.toLowerCase()
  );
  if (existingMatch && !isHomeworkOwner(existingMatch, profile)) {
    return {
      status: 'error',
      message: `Only ${existingMatch.teacherName || 'the original teacher'} can update this homework. You cannot modify another teacher's homework.`
    };
  }

  const nowStr = nowIstString();
  const record = {
    id: payload.id || `HW-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
    date,
    className,
    subject,
    homeworkType,
    teacherName: profile.teacherName,
    teacherPhone: profile.teacherPhone,
    description,
    videoLink,
    teacherNote,
    attachmentUrl,
    pdfNotesUrl,
    updatedAt: nowStr
  };

  if (config.gasWebAppUrl) {
    const gasRes = await callGasBridge('saveHomeworkInSheet', { record });
    if (gasRes && gasRes.status === 'success') {
      record.id = gasRes.id || record.id;
      return { status: 'success', source: 'google-sheet', item: record, message: gasRes.message || 'Homework saved datewise to Google Sheet.' };
    }
    if (gasRes && gasRes.status === 'error') {
      console.warn('GAS saveHomeworkInSheet error:', gasRes.message);
    }
  }

  const sheets = getSheetsClient();
  if (sheets && config.homeworkSheetId) {
    try {
      await ensureHomeworkSheets();
      const headers = await ensureHomeworkHeaders(sheets);
      const { items } = await readAllHomework();

      const updatedItems = items.filter(
        x => !(x.date === date &&
          x.className.toLowerCase() === className.toLowerCase() &&
          x.subject.toLowerCase() === subject.toLowerCase())
      );

      const existing = items.find(
        x => x.date === date &&
          x.className.toLowerCase() === className.toLowerCase() &&
          x.subject.toLowerCase() === subject.toLowerCase()
      );
      if (existing) record.id = existing.id;

      updatedItems.push(record);

      // Sort datewise (newest date first, then class, then subject)
      updatedItems.sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        const clsCmp = a.className.localeCompare(b.className);
        if (clsCmp !== 0) return clsCmp;
        return a.subject.localeCompare(b.subject);
      });

      const allRows = [headers, ...updatedItems.map(item => buildRowFromHeaders(headers, item))];

      await sheets.spreadsheets.values.clear({
        spreadsheetId: config.homeworkSheetId,
        range: 'Homework!A:Z'
      });

      await sheets.spreadsheets.values.update({
        spreadsheetId: config.homeworkSheetId,
        range: 'Homework!A1',
        valueInputOption: 'RAW',
        requestBody: { values: allRows }
      });

      return { status: 'success', source: 'google-sheet', item: record, message: 'Homework saved datewise to Google Sheet.' };
    } catch (err) {
      console.error('Google Sheet homework save failed:', err.message);
      return { status: 'error', message: `Failed to save homework to Google Sheet: ${err.message}` };
    }
  }

  const fallback = readFallbackData();
  const idx = (fallback.homework || []).findIndex(
    x => x.date === date &&
      x.className.toLowerCase() === className.toLowerCase() &&
      x.subject.toLowerCase() === subject.toLowerCase()
  );
  if (idx >= 0) {
    record.id = fallback.homework[idx].id;
    fallback.homework[idx] = record;
  } else {
    fallback.homework = fallback.homework || [];
    fallback.homework.push(record);
  }
  writeFallbackData(fallback);
  return { status: 'success', source: 'fallback', item: record, message: 'Homework saved.' };
}

async function deleteHomework(sessionUser, homeworkId) {
  const profile = await resolveTeacherProfile(sessionUser);
  const { items } = await readAllHomework();
  const target = items.find(x => x.id === homeworkId);
  if (!target) return { status: 'error', message: 'Homework entry not found.' };

  if (!isHomeworkOwner(target, profile)) {
    return { status: 'error', message: `Only ${target.teacherName || 'the original teacher'} can delete this homework.` };
  }

  const sheets = getSheetsClient();
  if (sheets && config.homeworkSheetId && target._rowIndex) {
    try {
      const ss = await sheets.spreadsheets.get({ spreadsheetId: config.homeworkSheetId });
      const hwSheet = (ss.data.sheets || []).find(s => s.properties.title === 'Homework');
      if (hwSheet) {
        await sheets.spreadsheets.batchUpdate({
          spreadsheetId: config.homeworkSheetId,
          requestBody: {
            requests: [{
              deleteDimension: {
                range: {
                  sheetId: hwSheet.properties.sheetId,
                  dimension: 'ROWS',
                  startIndex: target._rowIndex - 1,
                  endIndex: target._rowIndex
                }
              }
            }]
          }
        });
        return { status: 'success', message: 'Homework deleted from Google Sheet.' };
      }
    } catch (err) {
      console.warn('Google Sheet homework delete failed:', err.message);
    }
  }

  if (config.gasWebAppUrl) {
    const gasRes = await callGasBridge('deleteHomeworkInSheet', { id: homeworkId });
    if (gasRes && gasRes.status === 'success') {
      return { status: 'success', message: gasRes.message || 'Homework deleted from Google Sheet.' };
    }
  }

  const fallback = readFallbackData();
  fallback.homework = (fallback.homework || []).filter(x => x.id !== homeworkId);
  writeFallbackData(fallback);
  return { status: 'success', message: 'Homework deleted.' };
}

async function getConsolidatedHomework(sessionUser, date, className, pdfUrl = '') {
  const targetDate = normalizeDateStr(date || todayIso());
  const profile = await resolveTeacherProfile(sessionUser);

  if (!profile.isAdmin && !profile.isClassTeacher) {
    return { status: 'error', message: 'Only Class Teachers or Admins can send consolidated class homework.' };
  }

  const selectedClass = className || profile.classTeacherOf[0] || '';
  if (!selectedClass) {
    return { status: 'error', message: 'No class selected or assigned as Class Teacher.' };
  }

  if (!profile.isAdmin && !profile.classTeacherOf.some(c => c.toLowerCase() === selectedClass.toLowerCase())) {
    return { status: 'error', message: `You are not the Class Teacher for ${selectedClass}.` };
  }

  let timetableRows = [];
  let hwItems = [];
  let sentLogs = [];
  let source = 'fallback';

  if (config.gasWebAppUrl) {
    const gasBundle = await callGasBridge('getHomeworkBundle');
    if (gasBundle && gasBundle.status === 'success') {
      source = 'google-sheet';
      hwItems = (gasBundle.homework || []).map(x => ({ ...x, date: normalizeDateStr(x.date) }));
      timetableRows = gasBundle.timetable || [];
      sentLogs = (gasBundle.sentLogs || []).map(s => ({ ...s, date: normalizeDateStr(s.date) }));
    }
  }

  if (source !== 'google-sheet') {
    const res = await readAllHomework();
    source = res.source;
    hwItems = res.items || [];
    sentLogs = (readFallbackData().sentLogs || []).map(s => ({ ...s, date: normalizeDateStr(s.date) }));
  }

  const sentInfo = sentLogs.find(
    s => s.date === targetDate && s.className.toLowerCase() === selectedClass.toLowerCase()
  ) || null;

  const classItems = hwItems.filter(
    x => x.date === targetDate && x.className.toLowerCase() === selectedClass.toLowerCase()
  );

  // Find tomorrow's timetable for this class
  const tomorrowDayName = getNextSchoolDayName(targetDate);
  const ttMatch = timetableRows.find(t =>
    normalizeExamClass(String(t.className || '')).toLowerCase() === normalizeExamClass(selectedClass).toLowerCase() &&
    String(t.day || '').toLowerCase().split(/[,\s]+/).map(d => d.trim()).some(d => d === tomorrowDayName.toLowerCase())
  );
  const tomorrowPeriods = ttMatch
    ? (ttMatch.periods || []).map(p => {
        if (typeof p === 'string') return p;
        return p.teacher ? `${p.subject} (${p.teacher})` : p.subject;
      })
    : [];

  const friendlyDate = formatDateWithWeekday(targetDate);

  // Auto-generate PDF in Google Drive immediately when homework items exist
  let finalPdfUrl = pdfUrl;
  let pdfFileName = '';
  if (!finalPdfUrl && classItems.length > 0 && config.gasWebAppUrl) {
    const pdfRes = await callGasBridge('generateHomeworkPdf', {
      date: targetDate,
      friendlyDate,
      className: selectedClass,
      classTeacher: profile.teacherName,
      items: classItems,
      tomorrowPeriods,
      tomorrowDayLabel: tomorrowDayName ? `Tomorrow's Timetable (${tomorrowDayName})` : "Tomorrow's Timetable"
    });
    if (pdfRes && pdfRes.status === 'success' && pdfRes.pdfUrl) {
      finalPdfUrl = pdfRes.pdfUrl;
      pdfFileName = pdfRes.fileName || '';
    }
  }

  const bar = '▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬';
  const lines = [
    `*${SCHOOL_NAME.toUpperCase()}*`,
    '_Education for Excellence_',
    bar,
    '*📋 Daily Homework Notice*',
    '',
    `*🏫 Class:* ${selectedClass}`,
    `*📅 Date:* ${friendlyDate}`,
    `*📝 Subjects Today:* ${classItems.length}`,
    bar,
    ''
  ];

  if (classItems.length === 0) {
    lines.push('_No subject homework submitted yet for this date._');
    lines.push('');
  } else {
    classItems.forEach((item, idx) => {
      const hwType = item.homeworkType || 'Writing';
      lines.push(`*${idx + 1}. ${item.subject}*`);
      lines.push(`   📝 *Type:* ${hwType}`);
      lines.push(`   📝 ${item.description}`);
      if (item.teacherNote) {
        lines.push(`   📌 *Note:* ${item.teacherNote}`);
      }
      if (item.videoLink) {
        lines.push(`   🎥 *Video:* ${item.videoLink}`);
      }
      if (item.attachmentUrl) {
        lines.push(`   🖼️ *Image:* ${item.attachmentUrl}`);
      }
      if (item.pdfNotesUrl) {
        lines.push(`   📄 *PDF Notes:* ${item.pdfNotesUrl}`);
      }
      if (item.teacherName) {
        lines.push(`   👨‍🏫 *Teacher:* ${item.teacherName}`);
      }
      lines.push('');
    });
  }

  if (tomorrowPeriods.length > 0) {
    const ordinals = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
    lines.push('');
    lines.push(`📅 *Tomorrow's Timetable*`);
    lines.push(bar);
    tomorrowPeriods.forEach((p, idx) => {
      const label = `${ordinals[idx] || `${idx + 1}th`} Period`;
      lines.push(`*${label}:* ${p}`);
    });
    lines.push(bar);
  }

  lines.push(bar);
  lines.push('#Bhyavanti Nagar, Indi, Karnataka');
  lines.push('📞 +91 99648 82070');
  lines.push(bar);
  lines.push('');
  lines.push('📱 *Thank you*');
  lines.push('──────────────────────────────────────────────────');

  if (finalPdfUrl) {
    lines.push('');
    lines.push(`📎 *PDF Attachment:* ${finalPdfUrl}`);
  }

  const formattedMessage = lines.join('\n').trim();

  const group = profile.groups.find(
    g => g.isActive !== 'NO' && g.className.toLowerCase() === selectedClass.toLowerCase()
  ) || null;

  const rawTarget = group ? String(group.phoneOrLink || '').trim() : '';
  const isInviteLink = /^https?:\/\//i.test(rawTarget);
  const phoneDigits = !isInviteLink ? rawTarget.replace(/\D/g, '') : '';

  const whatsappLink = phoneDigits
    ? `https://wa.me/${phoneDigits}?text=${encodeURIComponent(formattedMessage)}`
    : `https://wa.me/?text=${encodeURIComponent(formattedMessage)}`;

  const meta = await loadMetadata();
  const ctUser = (meta.usersList || []).find(u =>
    splitCsv(u.classTeacher).some(c => c.toLowerCase() === selectedClass.toLowerCase())
  );

  // Strictly inspect today's TimeTable for this class (no Users fallback so unrelated subjects like Computer never appear)
  const todayDayName = getDayNameFromDate(targetDate);
  const isSunday = todayDayName.toLowerCase() === 'sunday';
  // Normalize both sides: strip trailing section suffix (e.g. "3rd Standard A" → "3rd Standard")
  const normSelectedCls = normalizeExamClass(selectedClass).toLowerCase();
  const todayTtRow = !isSunday ? timetableRows.find(t => {
    const normTtCls = normalizeExamClass(String(t.className || '')).toLowerCase();
    const dayMatch = String(t.day || '').toLowerCase().split(/[,\/]+/).map(d => d.trim()).some(d => d === todayDayName.toLowerCase());
    console.log(`[TT-match] ttCls="${normTtCls}" sel="${normSelectedCls}" day="${t.day}" dayMatch=${dayMatch}`);
    return normTtCls === normSelectedCls && dayMatch;
  }) : null;
  console.log(`[TT] todayDayName=${todayDayName} normSelected=${normSelectedCls} isSunday=${isSunday} found=${!!todayTtRow} totalTtRows=${timetableRows.length}`);

  const IGNORED_TT_SUBJECTS = new Set(['md', 'play', 'march past', 'activity', 'activity / compitation/exam', 'pt', 'moral education', 'drawing']);
  const ttSubjectsRaw = [];
  const ttTeachersRaw = [];
  if (todayTtRow && Array.isArray(todayTtRow.periods)) {
    todayTtRow.periods.forEach(p => {
      const subj = (typeof p === 'object' ? String(p.subject || '') : String(p || '')).replace(/\s+/g, ' ').trim();
      const teacher = (typeof p === 'object' ? String(p.teacher || '') : '').replace(/\s+/g, ' ').trim();
      if (!subj || IGNORED_TT_SUBJECTS.has(subj.toLowerCase())) return;
      if (teacher && teacher.length <= 2) return;
      ttSubjectsRaw.push(subj);
      if (teacher && teacher.length > 2) ttTeachersRaw.push(teacher);
    });
  }

  const expectedSubjects = isSunday
    ? []
    : uniqueList([...ttSubjectsRaw, ...classItems.map(hw => hw.subject)]);
  const expectedTeacherNames = isSunday ? [] : uniqueList(ttTeachersRaw);
  const submittedTeacherNames = expectedTeacherNames.filter(tName =>
    classItems.some(hw => hw.teacherName && teachersMatch(hw.teacherName, tName))
  );
  const pendingTeachers = expectedTeacherNames.filter(tName => !submittedTeacherNames.includes(tName));
  const submittedTeachersCount = submittedTeacherNames.length;
  const expectedTeachersCount = expectedTeacherNames.length;

  const subjectStatuses = expectedSubjects.map(subj => ({
    subject: subj,
    submitted: classItems.some(hw => hw.subject.toLowerCase() === subj.toLowerCase())
  }));
  let light = 'red';
  if (isSunday) light = 'holiday';
  else if (classItems.length === 0 && expectedSubjects.length > 0) light = 'red';
  else if (pendingTeachers.length === 0 && (sentInfo || expectedSubjects.length === 0)) light = 'green';
  else light = 'yellow';

  return {
    status: 'success',
    source,
    date: targetDate,
    friendlyDate,
    className: selectedClass,
    items: classItems,
    tomorrowPeriods,
    tomorrowDayLabel: tomorrowDayName ? `Tomorrow's Timetable (${tomorrowDayName})` : "Tomorrow's Timetable",
    pdfUrl: finalPdfUrl,
    pdfFileName,
    formattedMessage,
    whatsappGroup: group,
    groupInviteUrl: isInviteLink ? rawTarget : '',
    whatsappLink,
    alreadySent: !!sentInfo,
    sentInfo,
    classStatus: {
      className: selectedClass,
      dayName: todayDayName,
      isHoliday: isSunday,
      classTeacher: ctUser ? (ctUser.fullName || ctUser.username) : 'Not Assigned',
      submittedTeachersCount,
      expectedTeachersCount,
      pendingTeachers,
      subjectStatuses,
      sentInfo,
      light
    }
  };
}

async function generateHomeworkPdf(sessionUser, payload) {
  const date = normalizeDateStr(payload.date || todayIso());
  const className = (payload.className || '').trim();
  const profile = await resolveTeacherProfile(sessionUser);
  const consolidated = await getConsolidatedHomework(sessionUser, date, className);
  if (consolidated.status !== 'success') return consolidated;

  if (!config.gasWebAppUrl) {
    return { status: 'error', message: 'GAS WebApp URL is required to generate PDF in Google Drive.' };
  }

  const pdfRes = await callGasBridge('generateHomeworkPdf', {
    date: consolidated.date,
    friendlyDate: consolidated.friendlyDate,
    className: consolidated.className,
    classTeacher: profile.teacherName,
    items: consolidated.items,
    tomorrowPeriods: consolidated.tomorrowPeriods,
    tomorrowDayLabel: consolidated.tomorrowDayLabel
  });

  if (!pdfRes || pdfRes.status !== 'success') {
    return { status: 'error', message: (pdfRes && pdfRes.message) || 'Failed to generate PDF in Google Drive.' };
  }

  const updated = await getConsolidatedHomework(sessionUser, date, className, pdfRes.pdfUrl);
  return {
    ...updated,
    pdfFileName: pdfRes.fileName
  };
}

async function uploadHomeworkAttachment(payload) {
  if (!payload || !payload.base64Data) {
    return { status: 'error', message: 'No file data provided.' };
  }
  if (!config.gasWebAppUrl) {
    return { status: 'error', message: 'GAS WebApp URL is required for file uploads.' };
  }
  const gasRes = await callGasBridge('uploadHomeworkFile', {
    fileName: payload.fileName || `homework_${Date.now()}`,
    contentType: payload.contentType || 'application/octet-stream',
    base64Data: payload.base64Data
  });
  if (gasRes && gasRes.status === 'success') {
    return gasRes;
  }
  return { status: 'error', message: (gasRes && gasRes.message) || 'Failed to upload homework file.' };
}

async function getHomeworkHistory(sessionUser, filters = {}) {
  const profile = await resolveTeacherProfile(sessionUser);
  const { items, source } = await readAllHomework();

  const fromDate = filters.fromDate ? normalizeDateStr(filters.fromDate) : '';
  const toDate = filters.toDate ? normalizeDateStr(filters.toDate) : '';
  const className = (filters.className || '').trim().toLowerCase();
  const subject = (filters.subject || '').trim().toLowerCase();
  const search = (filters.search || '').trim().toLowerCase();

  const filtered = items
    .filter(item => {
      if (!item.date) return false;
      if (!profile.isAdmin) {
        const inAssignedClass = profile.assignedClasses.some(c => c.toLowerCase() === item.className.toLowerCase());
        const isClassTeacherClass = profile.classTeacherOf.some(c => c.toLowerCase() === item.className.toLowerCase());
        if (!inAssignedClass && !isClassTeacherClass) return false;
      }
      if (fromDate && item.date < fromDate) return false;
      if (toDate && item.date > toDate) return false;
      if (className && item.className.toLowerCase() !== className) return false;
      if (subject && item.subject.toLowerCase() !== subject) return false;
      if (search) {
        const hay = `${item.className} ${item.subject} ${item.description} ${item.teacherName} ${item.teacherNote || ''} ${item.homeworkType || ''}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      const clsCmp = a.className.localeCompare(b.className);
      if (clsCmp !== 0) return clsCmp;
      return a.subject.localeCompare(b.subject);
    })
    .map(item => ({
      ...item,
      friendlyDate: formatDateWithWeekday(item.date)
    }));

  return { status: 'success', source, items: filtered };
}

async function markHomeworkSent(sessionUser, payload) {
  const profile = await resolveTeacherProfile(sessionUser);
  const date = normalizeDateStr((payload && payload.date) || todayIso());
  const className = ((payload && payload.className) || '').trim();
  if (!className) return { status: 'error', message: 'Class is required.' };

  const sentAt = nowIstString();
  const entry = {
    date,
    className,
    classTeacher: profile.teacherName,
    sentAt,
    subjectsCount: Number((payload && payload.subjectsCount) || 0),
    pdfUrl: ((payload && payload.pdfUrl) || '').trim()
  };

  if (config.gasWebAppUrl) {
    const gasRes = await callGasBridge('markHomeworkSent', entry);
    if (gasRes && gasRes.status === 'success') {
      return { status: 'success', entry };
    }
  }

  const fallback = readFallbackData();
  fallback.sentLogs = fallback.sentLogs || [];
  const idx = fallback.sentLogs.findIndex(
    s => s.date === date && s.className.toLowerCase() === className.toLowerCase()
  );
  if (idx >= 0) fallback.sentLogs[idx] = entry;
  else fallback.sentLogs.push(entry);
  writeFallbackData(fallback);
  return { status: 'success', entry };
}

async function getDailyTrafficLights(sessionUser, date) {
  const targetDate = normalizeDateStr(date || todayIso());
  const meta = await loadMetadata();

  let hwItems = [];
  let sentLogs = [];
  let timetableRowsTL = [];
  if (config.gasWebAppUrl) {
    const gasBundle = await callGasBridge('getHomeworkBundle');
    if (gasBundle && gasBundle.status === 'success') {
      hwItems = (gasBundle.homework || []).map(x => ({ ...x, date: normalizeDateStr(x.date) }));
      sentLogs = (gasBundle.sentLogs || []).map(s => ({ ...s, date: normalizeDateStr(s.date) }));
      timetableRowsTL = gasBundle.timetable || [];
    }
  } else {
    const res = await readAllHomework();
    hwItems = res.items || [];
    sentLogs = (readFallbackData().sentLogs || []).map(s => ({ ...s, date: normalizeDateStr(s.date) }));
  }

  const todayDayNameTL = getDayNameFromDate(targetDate);
  const isSundayTL = todayDayNameTL.toLowerCase() === 'sunday';
  const IGNORED_TT_SUBJECTS_TL = new Set(['md', 'play', 'march past', 'activity', 'activity / compitation/exam', 'pt', 'moral education', 'drawing']);

  const dayHw = hwItems.filter(x => x.date === targetDate);
  const daySent = sentLogs.filter(s => s.date === targetDate);

  // Build teacher-wise lights
  const teachersWithAssignments = meta.usersList.filter(u => splitCsv(u.classes).length > 0 && splitCsv(u.subjects).length > 0);
  const teacherLights = teachersWithAssignments.map(u => {
    const tClasses = splitCsv(u.classes);
    const tSubjects = splitCsv(u.subjects);
    const tName = u.fullName || u.username;
    const expectedCount = tClasses.length * tSubjects.length;

    const submitted = dayHw.filter(hw =>
      (hw.teacherName && normalizeName(hw.teacherName) === normalizeName(tName)) ||
      (hw.teacherPhone && u.username && normalizePhone(hw.teacherPhone) === normalizePhone(u.username))
    );

    let light = 'red';
    if (submitted.length >= expectedCount && expectedCount > 0) {
      light = 'green';
    } else if (submitted.length > 0) {
      light = 'yellow';
    }

    return {
      teacherName: tName,
      phone: u.username,
      classTeacherOf: u.classTeacher || '',
      expectedCount,
      submittedCount: submitted.length,
      submittedDetails: submitted.map(s => `${s.className} (${s.subject})`),
      light
    };
  });

  // Build class-wise lights (including Class Teacher WhatsApp sent status)
  const classLights = meta.allClasses.map(cls => {
    const ctUser = meta.usersList.find(u =>
      splitCsv(u.classTeacher).some(c => c.toLowerCase() === cls.toLowerCase())
    );
    const expectedTeachers = teachersWithAssignments.filter(u =>
      splitCsv(u.classes).some(c => c.toLowerCase() === cls.toLowerCase())
    );
    const classHw = dayHw.filter(hw => hw.className.toLowerCase() === cls.toLowerCase());
    const sentInfo = daySent.find(s => s.className.toLowerCase() === cls.toLowerCase()) || null;

    // Use timetable to determine today's expected subjects for this class
    // ttRowFound=true means we searched and found a row; ttRowFound=false means no row for this class+day
    // hasTimetableData=true means GAS returned timetable rows at all
    const hasTimetableData = !isSundayTL && timetableRowsTL.length > 0;
    let ttExpectedSubjects = [];
    let ttRowFound = false;
    if (hasTimetableData) {
      const normCls = normalizeExamClass(cls).toLowerCase();
      const ttRow = timetableRowsTL.find(t => {
        const normTtCls = normalizeExamClass(String(t.className || '')).toLowerCase();
        // Split on comma or slash for multi-day entries like "Monday, Thursday"
        const dayMatch = String(t.day || '').toLowerCase().split(/[,\/]+/).map(d => d.trim()).some(d => d === todayDayNameTL.toLowerCase());
        return normTtCls === normCls && dayMatch;
      });
      if (ttRow) {
        ttRowFound = true;
        (ttRow.periods || []).forEach(p => {
          const subj = (typeof p === 'object' ? String(p.subject || '') : String(p || '')).replace(/\s+/g, ' ').trim();
          if (!subj || IGNORED_TT_SUBJECTS_TL.has(subj.toLowerCase())) return;
          if (/^\d+(\.\d+)?$/.test(subj)) return; // skip numeric values
          ttExpectedSubjects.push(subj);
        });
      }
      // If ttRowFound=false → this class has no timetable entry for today → no subjects expected
    }

    // Filter pendingTeachers only to those who teach subjects scheduled today (per timetable)
    const submittedTeachers = expectedTeachers.filter(u => {
      const tName = u.fullName || u.username;
      return classHw.some(hw =>
        (hw.teacherName && normalizeName(hw.teacherName) === normalizeName(tName)) ||
        (hw.teacherPhone && u.username && normalizePhone(hw.teacherPhone) === normalizePhone(u.username))
      );
    });

    // Pending = teachers whose subjects appear in today's timetable but haven't submitted
    const pendingTeachers = expectedTeachers
      .filter(u => {
        if (!submittedTeachers.includes(u)) {
          // If timetable data available and row found, only mark pending if at least one of their subjects is in today's timetable
          if (hasTimetableData && ttRowFound && ttExpectedSubjects.length > 0) {
            return splitCsv(u.subjects).some(s => ttExpectedSubjects.some(ts => ts.toLowerCase() === s.toLowerCase()));
          }
          // If timetable data available but no row found (class not scheduled today), no pending teachers
          if (hasTimetableData && !ttRowFound) return false;
          return true;
        }
        return false;
      })
      .map(u => u.fullName || u.username);

    // Subjects to show:
    // - If timetable data present and row found: use timetable subjects + any submitted homework subjects
    // - If timetable data present but no row for today: class not scheduled → show submitted hw subjects only
    // - If no timetable data at all: fall back to Users metadata subjects + submitted
    let baseExpectedSubjects;
    if (hasTimetableData) {
      baseExpectedSubjects = ttExpectedSubjects; // could be [] if no row (class not scheduled today)
    } else {
      baseExpectedSubjects = uniqueList(expectedTeachers.flatMap(u => splitCsv(u.subjects)));
    }

    const expectedSubjects = uniqueList([
      ...baseExpectedSubjects,
      ...classHw.map(hw => hw.subject)
    ]);
    const subjectStatuses = expectedSubjects.map(subj => ({
      subject: subj,
      submitted: classHw.some(hw => hw.subject.toLowerCase() === subj.toLowerCase())
    }));

    let light = 'red';
    if (isSundayTL) {
      light = 'holiday';
    } else if (classHw.length === 0) {
      light = 'red';
    } else if (pendingTeachers.length === 0 && sentInfo) {
      light = 'green';
    } else {
      light = 'yellow';
    }

    return {
      className: cls,
      classTeacher: ctUser ? (ctUser.fullName || ctUser.username) : 'Not Assigned',
      submittedCount: classHw.length,
      expectedTeachersCount: expectedTeachers.length,
      submittedTeachersCount: submittedTeachers.length,
      pendingTeachers,
      subjectStatuses,
      sentInfo,
      light
    };
  });

  return {
    status: 'success',
    date: targetDate,
    friendlyDate: formatDateWithWeekday(targetDate),
    teacherLights,
    classLights
  };
}

const BELL_SCHEDULE_WEEKDAY = [
  { type: 'period', period: 1, label: '1st Period', start: '09:30', end: '10:15' },
  { type: 'period', period: 2, label: '2nd Period', start: '10:15', end: '11:00' },
  { type: 'break', label: 'Short Break', start: '11:00', end: '11:15' },
  { type: 'period', period: 3, label: '3rd Period', start: '11:15', end: '12:00' },
  { type: 'period', period: 4, label: '4th Period', start: '12:00', end: '12:45' },
  { type: 'break', label: 'Lunch Break', start: '12:45', end: '13:30' },
  { type: 'period', period: 5, label: '5th Period', start: '13:30', end: '14:15' },
  { type: 'period', period: 6, label: '6th Period', start: '14:15', end: '15:00' },
  { type: 'period', period: 7, label: '7th Period', start: '15:00', end: '15:45' }
];

const BELL_SCHEDULE_SATURDAY = [
  { type: 'period', period: 1, label: '1st Period', start: '09:00', end: '09:35' },
  { type: 'period', period: 2, label: '2nd Period', start: '09:35', end: '10:10' },
  { type: 'period', period: 3, label: '3rd Period', start: '10:10', end: '10:45' },
  { type: 'break', label: 'Short Break', start: '10:45', end: '11:00' },
  { type: 'period', period: 4, label: '4th Period', start: '11:00', end: '11:35' },
  { type: 'period', period: 5, label: '5th Period', start: '11:35', end: '12:10' },
  { type: 'period', period: 6, label: '6th Period', start: '12:10', end: '12:45' }
];

function timeToMinutes(hhmm) {
  const [h, m] = String(hhmm || '00:00').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function getIstDayAndMinutes() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(now);
  const map = {};
  parts.forEach(p => { map[p.type] = p.value; });
  const dayName = map.weekday || 'Monday';
  const h = parseInt(map.hour, 10) || 0;
  const m = parseInt(map.minute, 10) || 0;
  return { dayName, minutes: (h % 24) * 60 + m };
}

async function getLiveTimetableData(sessionUser, dayOverride = '') {
  const profile = await resolveTeacherProfile(sessionUser);
  const { dayName: istDayName, minutes: istMinutes } = getIstDayAndMinutes();
  const activeDay = String(dayOverride || istDayName || '').trim();
  const isSaturday = activeDay.toLowerCase().includes('saturday');
  const isSunday = activeDay.toLowerCase().includes('sunday');
  const dayType = isSaturday ? 'Saturday' : 'Weekday';
  const defaultSchedule = isSaturday ? BELL_SCHEDULE_SATURDAY : BELL_SCHEDULE_WEEKDAY;
  const todayDate = todayIso();

  let timetableRows = [];
  let bellTimingsRows = [];
  let attendanceRows = [];
  let substitutionsRows = [];
  let classStrengths = {};
  let source = 'fallback';
  if (config.gasWebAppUrl) {
    const gasBundle = await callGasBridge('getHomeworkBundle');
    if (gasBundle && gasBundle.status === 'success') {
      source = 'google-sheet';
      timetableRows = gasBundle.timetable || [];
      bellTimingsRows = gasBundle.bellTimings || [];
      classStrengths = gasBundle.classStrengths || {};
      attendanceRows = (gasBundle.attendance || []).map(a => ({ ...a, date: normalizeDateStr(a.date) }));
      substitutionsRows = (gasBundle.substitutions || []).map(s => ({ ...s, date: normalizeDateStr(s.date) }));
    }
  }

  function evaluateScheduleState(sched) {
    if (isSunday) return { dayState: 'holiday', currentSlot: null };
    if (!sched || sched.length === 0) return { dayState: 'ended', currentSlot: null };
    const firstStart = timeToMinutes(sched[0].start);
    const lastEnd = timeToMinutes(sched[sched.length - 1].end);
    if (istMinutes < firstStart) return { dayState: 'before', currentSlot: null };
    if (istMinutes >= lastEnd) return { dayState: 'ended', currentSlot: null };
    const slot = sched.find(s => istMinutes >= timeToMinutes(s.start) && istMinutes < timeToMinutes(s.end)) || null;
    const state = slot && slot.type === 'break' ? 'break' : 'live';
    return { dayState: state, currentSlot: slot };
  }

  const defaultState = evaluateScheduleState(defaultSchedule);

  const dayRows = timetableRows.filter(t => t.day.toLowerCase().includes(activeDay.toLowerCase()));
  const classNames = uniqueList([
    ...DEFAULT_CLASSES,
    ...Object.keys(classStrengths),
    ...bellTimingsRows.map(b => b.className),
    ...dayRows.map(r => r.className)
  ]);

  const classesTimetable = classNames.map(cls => {
    const customBell = bellTimingsRows.find(
      b => b.className.toLowerCase() === cls.toLowerCase() && b.dayType.toLowerCase() === dayType.toLowerCase()
    );
    const clsSchedule = (customBell && Array.isArray(customBell.slots) && customBell.slots.length > 0)
      ? customBell.slots
      : defaultSchedule;
    const clsEval = evaluateScheduleState(clsSchedule);

    const row = dayRows.find(r => r.className.toLowerCase() === cls.toLowerCase());
    const periods = (row && row.periods) ? row.periods.map((p, idx) => {
      if (typeof p === 'string') return { period: idx + 1, subject: p, teacher: '' };
      return { period: p.period || (idx + 1), subject: p.subject || '', teacher: p.teacher || '' };
    }) : [];

    let currentPeriodObj = null;
    let nextPeriodObj = null;

    if (clsEval.dayState === 'live' && clsEval.currentSlot && clsEval.currentSlot.type === 'period') {
      currentPeriodObj = periods.find(p => p.period === clsEval.currentSlot.period) || null;
      nextPeriodObj = periods.find(p => p.period === clsEval.currentSlot.period + 1) || null;
    } else if (clsEval.dayState === 'before') {
      nextPeriodObj = periods[0] || null;
    } else if (clsEval.dayState === 'break' && clsEval.currentSlot) {
      const nextBell = clsSchedule.find(s => s.type === 'period' && timeToMinutes(s.start) >= timeToMinutes(clsEval.currentSlot.end));
      if (nextBell) {
        nextPeriodObj = periods.find(p => p.period === nextBell.period) || null;
      }
    }

    const attToday = attendanceRows.find(
      a => a.date === todayDate && a.className.toLowerCase() === cls.toLowerCase()
    ) || null;

    return {
      className: cls,
      periods,
      bellSchedule: clsSchedule,
      hasCustomBell: !!customBell,
      dayState: clsEval.dayState,
      currentSlot: clsEval.currentSlot,
      currentPeriod: currentPeriodObj,
      nextPeriod: nextPeriodObj,
      attendanceToday: attToday
    };
  });

  // Extract logged-in teacher's periods for the active day
  const myPeriods = [];
  classesTimetable.forEach(clsObj => {
    clsObj.periods.forEach(p => {
      if (p.teacher && profile.teacherName && teachersMatch(p.teacher, profile.teacherName)) {
        const bell = (clsObj.bellSchedule || defaultSchedule).find(s => s.type === 'period' && s.period === p.period);
        myPeriods.push({
          className: clsObj.className,
          period: p.period,
          subject: p.subject,
          teacher: p.teacher,
          time: bell ? `${bell.start} - ${bell.end}` : `Period ${p.period}`,
          isLiveNow: clsObj.dayState === 'live' && clsObj.currentSlot && clsObj.currentSlot.period === p.period
        });
      }
    });
  });
  myPeriods.sort((a, b) => a.period - b.period);

  const mySubstitutions = [];
  if (profile.teacherName) {
    substitutionsRows
      .filter(s => s.date >= todayDate && s.substituteTeacher && teachersMatch(s.substituteTeacher, profile.teacherName))
      .forEach(s => {
        const clsObj = classesTimetable.find(c => c.className.toLowerCase() === String(s.className || '').toLowerCase());
        const sched = (clsObj && clsObj.bellSchedule) || defaultSchedule;
        const bell = sched.find(b => b.type === 'period' && b.period === Number(s.period));
        const isToday = s.date === todayDate;
        mySubstitutions.push({
          subId: s.subId,
          date: s.date,
          isToday,
          friendlyDate: formatDateFriendly(s.date),
          dayName: getDayNameFromDate(s.date),
          className: s.className,
          period: Number(s.period),
          subject: s.subject,
          absentTeacher: s.absentTeacher,
          substituteTeacher: s.substituteTeacher,
          time: bell ? `${bell.start} - ${bell.end}` : `Period ${s.period}`,
          isLiveNow: !!(isToday && clsObj && clsObj.dayState === 'live' && clsObj.currentSlot && clsObj.currentSlot.period === Number(s.period))
        });
      });
    mySubstitutions.sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return a.period - b.period;
    });
  }

  let totalStudents = 0;
  let totalPresent = 0;
  let totalAbsent = 0;
  let notMarkedCount = 0;
  classNames.forEach(cls => {
    const attToday = attendanceRows.find(
      a => a.date === todayDate && a.className.toLowerCase() === cls.toLowerCase()
    );
    const strength = Number(classStrengths[cls] || (attToday && attToday.totalStudents) || 0);
    totalStudents += strength;
    if (attToday) {
      totalPresent += Number(attToday.present || 0);
      totalAbsent += Number(attToday.absent || 0);
    } else {
      notMarkedCount += 1;
    }
  });

  return {
    status: 'success',
    source,
    attendanceTotals: {
      totalStudents,
      present: totalPresent,
      absent: totalAbsent,
      notMarked: notMarkedCount
    },
    todayDate,
    activeDay,
    dayType,
    istDayName,
    dayState: defaultState.dayState,
    currentSlot: defaultState.currentSlot,
    bellSchedule: defaultSchedule,
    classesTimetable,
    myPeriods,
    mySubstitutions,
    teacherName: profile.teacherName,
    isAdmin: !!profile.isAdmin,
    canEditTimings: !!(profile.isAdmin || profile.isClassTeacher)
  };
}

async function saveBellTimings(sessionUser, payload) {
  const profile = await resolveTeacherProfile(sessionUser);
  if (!profile.isAdmin && !profile.isClassTeacher) {
    return { status: 'error', message: 'Only Class Teachers or Admins can update period timings.' };
  }
  const classes = Array.isArray(payload.classes) ? payload.classes.filter(Boolean) : [];
  const dayType = payload.dayType === 'Saturday' ? 'Saturday' : 'Weekday';
  const slots = Array.isArray(payload.slots) ? payload.slots : [];

  if (classes.length === 0 || slots.length === 0) {
    return { status: 'error', message: 'Select at least one class and provide period timings.' };
  }

  if (config.gasWebAppUrl) {
    const gasRes = await callGasBridge('saveBellTimings', { classes, dayType, slots });
    if (gasRes && gasRes.status === 'success') {
      return gasRes;
    }
    return { status: 'error', message: (gasRes && gasRes.message) || 'Failed to save timings to Google Sheet.' };
  }
  return { status: 'error', message: 'GAS WebApp URL is required to save timings.' };
}

async function saveAttendance(sessionUser, payload) {
  const profile = await resolveTeacherProfile(sessionUser);
  const date = normalizeDateStr(payload.date || todayIso());
  const className = (payload.className || '').trim();
  const totalStudents = Math.max(0, parseInt(payload.totalStudents, 10) || 0);
  const present = Math.max(0, parseInt(payload.present, 10) || 0);
  const absent = Math.max(0, totalStudents - present);
  const notes = (payload.notes || '').trim();

  if (!className || totalStudents <= 0) {
    return { status: 'error', message: 'Class and Total Students (> 0) are required.' };
  }
  if (present > totalStudents) {
    return { status: 'error', message: 'Present count cannot exceed Total Students.' };
  }

  const record = {
    date,
    className,
    totalStudents,
    present,
    absent,
    markedBy: profile.teacherName,
    markedAt: nowIstString(),
    notes
  };

  if (config.gasWebAppUrl) {
    const gasRes = await callGasBridge('saveAttendance', record);
    if (gasRes && gasRes.status === 'success') {
      return { status: 'success', record, message: gasRes.message || 'Attendance saved.' };
    }
    return { status: 'error', message: (gasRes && gasRes.message) || 'Failed to save attendance to Google Sheet.' };
  }
  return { status: 'error', message: 'GAS WebApp URL is required to save attendance.' };
}

async function getAttendanceSummary(sessionUser, dateStr) {
  const targetDate = normalizeDateStr(dateStr || todayIso());
  let classStrengths = {};
  let attendanceRows = [];
  let timetableRows = [];
  let bellTimingsRows = [];

  if (config.gasWebAppUrl) {
    const gasBundle = await callGasBridge('getHomeworkBundle');
    if (gasBundle && gasBundle.status === 'success') {
      classStrengths = gasBundle.classStrengths || {};
      attendanceRows = (gasBundle.attendance || []).map(a => ({ ...a, date: normalizeDateStr(a.date) }));
      timetableRows = gasBundle.timetable || [];
      bellTimingsRows = gasBundle.bellTimings || [];
    }
  }

  const classNames = uniqueList([
    ...DEFAULT_CLASSES,
    ...Object.keys(classStrengths),
    ...bellTimingsRows.map(b => b.className),
    ...timetableRows.map(r => r.className)
  ]);

  let totalStudentsSum = 0;
  let presentSum = 0;
  let absentSum = 0;
  let notMarkedCount = 0;

  const rows = classNames.map(cls => {
    const att = attendanceRows.find(a => a.date === targetDate && a.className.toLowerCase() === cls.toLowerCase()) || null;
    const savedTotal = Number(classStrengths[cls] || 0);
    const totalStrength = att && att.totalStudents > 0 ? att.totalStudents : savedTotal;
    const marked = !!att;
    const present = marked ? Number(att.present || 0) : 0;
    const absent = marked ? Math.max(0, totalStrength - present) : 0;

    totalStudentsSum += totalStrength;
    if (marked) {
      presentSum += present;
      absentSum += absent;
    } else {
      notMarkedCount += 1;
    }

    return {
      className: cls,
      totalStrength,
      marked,
      present: marked ? present : null,
      absent: marked ? absent : null,
      markedBy: att ? att.markedBy : '',
      markedAt: att ? att.markedAt : '',
      notes: att ? att.notes : ''
    };
  });

  return {
    status: 'success',
    date: targetDate,
    friendlyDate: formatDateFriendly(targetDate),
    totals: {
      totalStudents: totalStudentsSum,
      present: presentSum,
      absent: absentSum,
      notMarked: notMarkedCount
    },
    rows
  };
}

async function saveClassStrengths(sessionUser, payload) {
  const authCode = String(payload.authCode || '').trim();
  if (authCode !== 'UPDATE' && authCode !== 'Principal@123') {
    return { status: 'error', message: 'Invalid Principal code. Class strengths are locked.' };
  }
  const strengths = Array.isArray(payload.strengths) ? payload.strengths : [];
  if (strengths.length === 0) {
    return { status: 'error', message: 'No class strengths provided.' };
  }
  if (config.gasWebAppUrl) {
    const gasRes = await callGasBridge('saveClassStrengths', { strengths });
    if (gasRes && gasRes.status === 'success') {
      return gasRes;
    }
    return { status: 'error', message: (gasRes && gasRes.message) || 'Failed to save class strengths.' };
  }
  return { status: 'error', message: 'GAS WebApp URL is required to save class strengths.' };
}

function getDayNameFromDate(dateStr) {
  const iso = normalizeDateStr(dateStr || todayIso());
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return getIstDayAndMinutes().dayName;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0));
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return days[d.getUTCDay()];
}

function formatSubstitutionWhatsAppText(dateStr, entries, pdfUrl) {
  const dayName = getDayNameFromDate(dateStr);
  const friendly = formatDateFriendly(dateStr);
  const lines = [
    '*SUCCESS SCHOOL INDI*',
    '_Education for Excellence_',
    '▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬',
    '*🔄 Substitution List*',
    `*📅 ${dayName}, ${friendly}*`,
    '▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬',
    ''
  ];

  const sorted = [...(entries || [])].sort((a, b) => Number(a.period) - Number(b.period));
  sorted.forEach((item, idx) => {
    lines.push(`*${idx + 1}. 🏫 ${item.className} — Period ${item.period}*`);
    lines.push(`   📘 Subject: ${item.subject || 'General'}`);
    lines.push(`   👤 In place of: ${item.absentTeacher}`);
    lines.push(`   🔄 Substitute: *${item.substituteTeacher}*`);
    lines.push('');
  });

  lines.push('▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬');
  lines.push('#Bhyavanti Nagar, Indi, Karnataka');
  lines.push('📞 +91 99648 82070');
  lines.push('▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬');
  if (pdfUrl) {
    lines.push('');
    lines.push(`📎 *Signature Sheet PDF:* ${pdfUrl}`);
  }
  return lines.join('\n');
}

function computeTimetableSubstitutionState(timetableRows, bellTimingsRows, substitutionsRows, targetDate) {
  const dayName = getDayNameFromDate(targetDate);
  const isSaturday = dayName.toLowerCase().includes('saturday');
  const defaultSchedule = isSaturday ? BELL_SCHEDULE_SATURDAY : BELL_SCHEDULE_WEEKDAY;
  const dayType = isSaturday ? 'Saturday' : 'Weekday';

  const dayRows = timetableRows.filter(t => String(t.day || '').toLowerCase().includes(dayName.toLowerCase()));
  const allTeachersSet = new Set();
  timetableRows.forEach(row => {
    (row.periods || []).forEach(p => {
      const t = String((typeof p === 'object' ? p.teacher : '') || '').trim();
      if (t.length > 2) allTeachersSet.add(t);
    });
  });
  const teachers = Array.from(allTeachersSet).sort((a, b) => a.localeCompare(b));

  const busyByPeriod = {};
  const teacherPeriods = {};
  const maxPeriod = isSaturday ? 6 : 8;
  for (let p = 1; p <= maxPeriod; p++) busyByPeriod[p] = new Set();

  let lunchTime = '12:45 - 13:30';
  dayRows.forEach(row => {
    const customBell = bellTimingsRows.find(
      b => b.className.toLowerCase() === row.className.toLowerCase() && b.dayType.toLowerCase() === dayType.toLowerCase()
    );
    const sched = (customBell && Array.isArray(customBell.slots) && customBell.slots.length > 0) ? customBell.slots : defaultSchedule;
    const lunchSlot = sched.find(s => s.type === 'break' && /lunch/i.test(String(s.label || '')));
    const lunchStartMin = lunchSlot ? timeToMinutes(lunchSlot.start) : timeToMinutes('12:45');
    if (lunchSlot) lunchTime = `${lunchSlot.start} - ${lunchSlot.end}`;

    (row.periods || []).forEach((p, idx) => {
      const periodNum = typeof p === 'object' ? Number(p.period || idx + 1) : (idx + 1);
      const subject = typeof p === 'object' ? String(p.subject || '').trim() : String(p || '').trim();
      const teacher = typeof p === 'object' ? String(p.teacher || '').trim() : '';
      if (!teacher || teacher.length <= 2) return;

      if (!busyByPeriod[periodNum]) busyByPeriod[periodNum] = new Set();
      busyByPeriod[periodNum].add(normalizeName(teacher));

      if (!teacherPeriods[teacher]) teacherPeriods[teacher] = [];
      const bell = sched.find(s => s.type === 'period' && s.period === periodNum);
      const isSecondHalf = bell ? (timeToMinutes(bell.start) >= lunchStartMin) : (periodNum > Math.ceil(maxPeriod / 2));
      teacherPeriods[teacher].push({
        className: row.className,
        period: periodNum,
        subject,
        time: bell ? `${bell.start} - ${bell.end}` : `Period ${periodNum}`,
        sessionHalf: isSecondHalf ? 'second' : 'first'
      });
    });
  });

  Object.keys(teacherPeriods).forEach(t => {
    teacherPeriods[t].sort((a, b) => a.period - b.period);
  });

  const savedSubstitutions = (substitutionsRows || [])
    .filter(s => normalizeDateStr(s.date) === targetDate)
    .sort((a, b) => Number(a.period) - Number(b.period));

  const subAssignedByPeriod = {};
  savedSubstitutions.forEach(s => {
    const p = Number(s.period);
    if (!subAssignedByPeriod[p]) subAssignedByPeriod[p] = new Set();
    if (s.substituteTeacher) subAssignedByPeriod[p].add(normalizeName(s.substituteTeacher));
  });

  const freeTeachersByPeriod = {};
  for (let p = 1; p <= maxPeriod; p++) {
    const busy = busyByPeriod[p] || new Set();
    const subBusy = subAssignedByPeriod[p] || new Set();
    freeTeachersByPeriod[p] = teachers.filter(t => {
      const norm = normalizeName(t);
      return !busy.has(norm) && !subBusy.has(norm);
    });
  }

  return {
    dayName,
    lunchTime,
    teachers,
    teacherPeriods,
    freeTeachersByPeriod,
    savedSubstitutions,
    busyByPeriod
  };
}

function signSubstitutionPdfDate(dateStr) {
  const norm = normalizeDateStr(dateStr || todayIso());
  return crypto.createHmac('sha256', String(config.sessionSecret || 'sub-pdf-secret'))
    .update(`sub-pdf:${norm}`)
    .digest('hex')
    .slice(0, 24);
}

function pdfEsc(str) {
  return String(str || '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function pdfTrunc(str, maxLen) {
  const s = String(str || '').replace(/[^\x20-\x7E]/g, ' ').trim();
  return s.length > maxLen ? `${s.slice(0, Math.max(1, maxLen - 3))}...` : s;
}

function buildSubstitutionPdfBuffer(dateStr, entries) {
  const dayName = getDayNameFromDate(dateStr);
  const friendly = formatDateFriendly(dateStr);
  const sorted = [...(entries || [])].sort((a, b) => Number(a.period) - Number(b.period));

  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const marginX = 34;
  const tableW = pageWidth - marginX * 2;
  const colWidths = [26, 86, 42, 74, 110, 114, 75]; // sums to 527 ~ tableW (527.28)
  const colStarts = [];
  let cx = marginX;
  for (const w of colWidths) {
    colStarts.push(cx);
    cx += w;
  }

  const rowsPerPage = 20;
  const chunks = [];
  for (let i = 0; i < sorted.length; i += rowsPerPage) {
    chunks.push(sorted.slice(i, i + rowsPerPage));
  }
  if (chunks.length === 0) chunks.push([]);

  const pageStreams = chunks.map((chunk, pIdx) => {
    const ops = [];
    const drawText = (font, size, x, y, text) => {
      ops.push(`BT /${font} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${pdfEsc(text)}) Tj ET`);
    };
    const drawLine = (x1, y1, x2, y2, lw = 0.7) => {
      ops.push(`${lw} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
    };

    // Header
    ops.push('0.06 0.09 0.16 rg');
    drawText('F2', 16, marginX, 800, 'SUCCESS SCHOOL INDI');
    ops.push('0.28 0.33 0.41 rg');
    drawText('F1', 9.5, marginX, 785, 'Education for Excellence  |  Bhyavanti Nagar, Indi, Karnataka  |  +91 99648 82070');
    ops.push('0.12 0.25 0.69 RG');
    drawLine(marginX, 776, pageWidth - marginX, 776, 1.4);

    ops.push('0.06 0.09 0.16 rg');
    drawText('F2', 12.5, marginX, 756, 'TEACHER SUBSTITUTION LIST & SIGNATURE SHEET');
    drawText('F1', 10, marginX, 740, `Date: ${dayName}, ${friendly}    |    Total Substitutions: ${sorted.length}${chunks.length > 1 ? `    |    Page ${pIdx + 1}/${chunks.length}` : ''}`);

    // Table Header
    const hdrTop = 724;
    const hdrH = 22;
    const hdrBottom = hdrTop - hdrH;
    ops.push('0.93 0.95 0.98 rg');
    ops.push(`${marginX.toFixed(2)} ${hdrBottom.toFixed(2)} ${tableW.toFixed(2)} ${hdrH} re f`);
    ops.push('0.20 0.25 0.33 RG');
    drawLine(marginX, hdrTop, marginX + tableW, hdrTop, 0.9);
    drawLine(marginX, hdrBottom, marginX + tableW, hdrBottom, 0.9);

    const headers = ['No.', 'Class', 'Period', 'Subject', 'In Place Of', 'Substitute Teacher', 'Signature'];
    ops.push('0.06 0.09 0.16 rg');
    headers.forEach((h, idx) => {
      drawText('F2', 8.5, colStarts[idx] + 4, hdrBottom + 7, h);
    });

    const rowH = 26;
    let curTop = hdrBottom;
    if (chunk.length === 0) {
      const rowBot = curTop - rowH;
      drawLine(marginX, rowBot, marginX + tableW, rowBot, 0.6);
      drawText('F1', 9.5, marginX + 10, rowBot + 9, 'No substitutions recorded for this date.');
      curTop = rowBot;
    } else {
      chunk.forEach((item, idx) => {
        const globalIdx = pIdx * rowsPerPage + idx + 1;
        const rowBot = curTop - rowH;
        if (idx % 2 === 1) {
          ops.push('0.98 0.98 0.99 rg');
          ops.push(`${marginX.toFixed(2)} ${rowBot.toFixed(2)} ${tableW.toFixed(2)} ${rowH} re f`);
        }
        ops.push('0.06 0.09 0.16 rg');
        drawText('F1', 8.5, colStarts[0] + 5, rowBot + 9, String(globalIdx));
        drawText('F2', 8.5, colStarts[1] + 4, rowBot + 9, pdfTrunc(item.className || '', 15));
        drawText('F1', 8.5, colStarts[2] + 12, rowBot + 9, String(item.period || ''));
        drawText('F1', 8.5, colStarts[3] + 4, rowBot + 9, pdfTrunc(item.subject || 'General', 13));
        drawText('F1', 8.5, colStarts[4] + 4, rowBot + 9, pdfTrunc(item.absentTeacher || '', 20));
        drawText('F2', 8.5, colStarts[5] + 4, rowBot + 9, pdfTrunc(item.substituteTeacher || '', 21));
        ops.push('0.70 0.74 0.80 RG');
        drawLine(marginX, rowBot, marginX + tableW, rowBot, 0.5);
        curTop = rowBot;
      });
    }

    // Vertical grid lines
    ops.push('0.70 0.74 0.80 RG');
    colStarts.forEach(xPos => drawLine(xPos, hdrTop, xPos, curTop, 0.6));
    drawLine(marginX + tableW, hdrTop, marginX + tableW, curTop, 0.6);

    // Footer Signature
    const sigY = Math.max(58, curTop - 46);
    ops.push('0.28 0.33 0.41 rg');
    drawText('F1', 9, marginX, sigY, 'Prepared By: ______________________');
    drawText('F1', 9, pageWidth - marginX - 180, sigY, 'Principal Signature: ______________________');

    return ops.join('\n');
  });

  const objects = [];
  const addObj = (body) => {
    objects.push(body);
    return objects.length;
  };

  const f1Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const f2Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  const pagesId = addObj('PAGES_PLACEHOLDER');
  const pageIds = [];

  for (const streamStr of pageStreams) {
    const streamLen = Buffer.byteLength(streamStr, 'latin1');
    const contentId = addObj(`<< /Length ${streamLen} >>\nstream\n${streamStr}\nendstream`);
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 ${f1Id} 0 R /F2 ${f2Id} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  }

  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
  const catalogId = addObj(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

async function getSubstitutionPdfData(dateStr) {
  const targetDate = normalizeDateStr(dateStr || todayIso());
  let timetableRows = [];
  let bellTimingsRows = [];
  let substitutionsRows = [];
  if (config.gasWebAppUrl) {
    const gasBundle = await callGasBridge('getHomeworkBundle');
    if (gasBundle && gasBundle.status === 'success') {
      timetableRows = gasBundle.timetable || [];
      bellTimingsRows = gasBundle.bellTimings || [];
      substitutionsRows = gasBundle.substitutions || [];
    }
  }
  const state = computeTimetableSubstitutionState(timetableRows, bellTimingsRows, substitutionsRows, targetDate);
  const buffer = buildSubstitutionPdfBuffer(targetDate, state.savedSubstitutions);
  return {
    date: targetDate,
    friendlyDate: formatDateFriendly(targetDate),
    dayName: state.dayName,
    entries: state.savedSubstitutions,
    buffer
  };
}

async function getSubstitutionBoard(sessionUser, dateStr, publicOrigin = '') {
  const profile = await resolveTeacherProfile(sessionUser);
  if (!profile.isAdmin) {
    return { status: 'error', message: 'Only Principal / Admin can manage substitutions.' };
  }
  const targetDate = normalizeDateStr(dateStr || todayIso());
  let timetableRows = [];
  let bellTimingsRows = [];
  let substitutionsRows = [];

  if (config.gasWebAppUrl) {
    const gasBundle = await callGasBridge('getHomeworkBundle');
    if (gasBundle && gasBundle.status === 'success') {
      timetableRows = gasBundle.timetable || [];
      bellTimingsRows = gasBundle.bellTimings || [];
      substitutionsRows = gasBundle.substitutions || [];
    }
  }

  const state = computeTimetableSubstitutionState(timetableRows, bellTimingsRows, substitutionsRows, targetDate);
  let pdfUrl = '';
  if (state.savedSubstitutions.length > 0) {
    if (config.gasWebAppUrl) {
      try {
        const pdfRes = await callGasBridge('generateSubstitutionPdf', {
          date: targetDate,
          friendlyDate: formatDateFriendly(targetDate),
          dayName: state.dayName,
          items: state.savedSubstitutions,
          entries: state.savedSubstitutions
        });
        if (pdfRes && pdfRes.status === 'success' && pdfRes.pdfUrl) {
          pdfUrl = pdfRes.pdfUrl;
        }
      } catch (_) {}
    }
    if (!pdfUrl && publicOrigin) {
      pdfUrl = `${publicOrigin}/api/public/substitution-pdf?date=${encodeURIComponent(targetDate)}&sig=${signSubstitutionPdfDate(targetDate)}`;
    }
  }

  const whatsappText = state.savedSubstitutions.length > 0
    ? formatSubstitutionWhatsAppText(targetDate, state.savedSubstitutions, pdfUrl)
    : '';

  return {
    status: 'success',
    date: targetDate,
    friendlyDate: formatDateFriendly(targetDate),
    dayName: state.dayName,
    lunchTime: state.lunchTime,
    teachers: state.teachers,
    teacherPeriods: state.teacherPeriods,
    freeTeachersByPeriod: state.freeTeachersByPeriod,
    savedSubstitutions: state.savedSubstitutions,
    pdfUrl,
    whatsappText
  };
}

async function saveSubstitutions(sessionUser, payload, publicOrigin = '') {
  const profile = await resolveTeacherProfile(sessionUser);
  if (!profile.isAdmin) {
    return { status: 'error', message: 'Only Principal / Admin can assign substitutions.' };
  }
  const targetDate = normalizeDateStr(payload.date || todayIso());
  const entries = Array.isArray(payload.entries) ? payload.entries : [];
  if (entries.length === 0) {
    return { status: 'error', message: 'Select at least one substitute teacher to save.' };
  }

  if (!config.gasWebAppUrl) {
    return { status: 'error', message: 'GAS WebApp URL is required to save substitutions.' };
  }

  const gasBundle = await callGasBridge('getHomeworkBundle');
  const timetableRows = (gasBundle && gasBundle.timetable) || [];
  const bellTimingsRows = (gasBundle && gasBundle.bellTimings) || [];
  const substitutionsRows = (gasBundle && gasBundle.substitutions) || [];
  const state = computeTimetableSubstitutionState(timetableRows, bellTimingsRows, substitutionsRows, targetDate);

  const absentSet = new Set(entries.map(e => normalizeName(e.absentTeacher)).filter(Boolean));
  (substitutionsRows || []).forEach(s => {
    if (normalizeDateStr(s.date) === targetDate && s.absentTeacher) {
      absentSet.add(normalizeName(s.absentTeacher));
    }
  });
  const batchSubByPeriod = {};

  for (const e of entries) {
    const p = Number(e.period);
    const subNorm = normalizeName(e.substituteTeacher);
    const absNorm = normalizeName(e.absentTeacher);
    if (!e.className || !p || !e.absentTeacher || !e.substituteTeacher) {
      return { status: 'error', message: 'Each substitution needs class, period, absent teacher, and substitute teacher.' };
    }
    if (subNorm === absNorm || absentSet.has(subNorm)) {
      return { status: 'error', message: `${e.substituteTeacher} is marked absent on ${targetDate} and cannot be assigned as a substitute.` };
    }
    if (state.busyByPeriod[p] && state.busyByPeriod[p].has(subNorm)) {
      return { status: 'error', message: `${e.substituteTeacher} already has a regular class in Period ${p} on ${state.dayName}.` };
    }
    if (!batchSubByPeriod[p]) batchSubByPeriod[p] = new Set();
    if (batchSubByPeriod[p].has(subNorm)) {
      return { status: 'error', message: `${e.substituteTeacher} cannot be assigned to multiple classes in Period ${p}.` };
    }
    batchSubByPeriod[p].add(subNorm);
  }

  const assignedAt = nowIstString();
  const enrichedEntries = entries.map(e => ({
    ...e,
    date: targetDate,
    assignedBy: profile.teacherName,
    updatedAt: assignedAt
  }));

  const gasRes = await callGasBridge('saveSubstitutions', {
    date: targetDate,
    entries: enrichedEntries,
    assignedBy: profile.teacherName,
    updatedAt: assignedAt
  });

  if (!gasRes || gasRes.status !== 'success') {
    return { status: 'error', message: (gasRes && gasRes.message) || 'Failed to save substitutions.' };
  }

  const allDateSubs = (Array.isArray(gasRes.savedSubstitutions) && gasRes.savedSubstitutions.length > 0)
    ? gasRes.savedSubstitutions
    : enrichedEntries;
  let pdfUrl = '';
  try {
    const pdfRes = await callGasBridge('generateSubstitutionPdf', {
      date: targetDate,
      friendlyDate: formatDateFriendly(targetDate),
      dayName: state.dayName,
      items: allDateSubs,
      entries: allDateSubs
    });
    if (pdfRes && pdfRes.status === 'success' && pdfRes.pdfUrl) {
      pdfUrl = pdfRes.pdfUrl;
    }
  } catch (err) {
    console.warn('[Substitution] PDF generation failed:', err.message);
  }
  if (!pdfUrl && allDateSubs.length > 0 && publicOrigin) {
    pdfUrl = `${publicOrigin}/api/public/substitution-pdf?date=${encodeURIComponent(targetDate)}&sig=${signSubstitutionPdfDate(targetDate)}`;
  }

  const whatsappText = formatSubstitutionWhatsAppText(targetDate, allDateSubs, pdfUrl);
  return {
    status: 'success',
    message: gasRes.message || 'Substitutions saved.',
    savedSubstitutions: allDateSubs,
    pdfUrl,
    whatsappText
  };
}

async function deleteSubstitution(sessionUser, subId) {
  const profile = await resolveTeacherProfile(sessionUser);
  if (!profile.isAdmin) {
    return { status: 'error', message: 'Only Principal / Admin can delete substitutions.' };
  }
  if (!subId) {
    return { status: 'error', message: 'Substitution ID is required.' };
  }
  if (!config.gasWebAppUrl) {
    return { status: 'error', message: 'GAS WebApp URL is required.' };
  }
  const gasRes = await callGasBridge('deleteSubstitution', { subId });
  if (gasRes && gasRes.status === 'success') {
    return gasRes;
  }
  return { status: 'error', message: (gasRes && gasRes.message) || 'Failed to delete substitution.' };
}

function normalizeExamClass(cls) {
  return String(cls || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\bstd\b/gi, 'Standard')
    .replace(/\s+[A-Z]$/i, '')
    .trim();
}

async function getExaminationData(sessionUser) {
  const profile = await resolveTeacherProfile(sessionUser);
  let examTimetable = [];
  let examPatterns = [];
  let examQuestionPapers = [];
  let customQuestionTypes = [];
  let savedQuestionPapers = [];
  let classStudentsMap = {};
  let timetableRows = [];
  let classStrengths = {};

  if (config.gasWebAppUrl) {
    const gasBundle = await callGasBridge('getHomeworkBundle');
    if (gasBundle && gasBundle.status === 'success') {
      examTimetable = (gasBundle.examTimetable || []).map(e => ({ ...e, className: normalizeExamClass(e.className) }));
      examPatterns = (gasBundle.examPatterns || []).map(p => ({ ...p, className: normalizeExamClass(p.className) }));
      examQuestionPapers = (gasBundle.examQuestionPapers || []).map(q => ({ ...q, className: normalizeExamClass(q.className) }));
      customQuestionTypes = Array.isArray(gasBundle.customQuestionTypes) ? gasBundle.customQuestionTypes : [];
      savedQuestionPapers = (gasBundle.savedQuestionPapers || []).map(s => ({ ...s, className: normalizeExamClass(s.className) }));
      if (gasBundle.classStudentsMap && typeof gasBundle.classStudentsMap === 'object') {
        Object.keys(gasBundle.classStudentsMap).forEach(k => {
          const nk = normalizeExamClass(k).toLowerCase();
          if (nk && Array.isArray(gasBundle.classStudentsMap[k])) {
            classStudentsMap[nk] = gasBundle.classStudentsMap[k];
          }
        });
      }
      timetableRows = gasBundle.timetable || [];
      classStrengths = gasBundle.classStrengths || {};
    }
  }
  try {
    const localPapers = readLocalSavedQuestionPapers();
    if (localPapers.length > 0) {
      const seen = new Set(savedQuestionPapers.map(s => `${String(s.examName || '').toLowerCase()}|${String(s.className || '').toLowerCase()}|${String(s.subject || '').toLowerCase()}`));
      localPapers.forEach(lp => {
        const k = `${String(lp.examName || '').toLowerCase()}|${String(lp.className || '').toLowerCase()}|${String(lp.subject || '').toLowerCase()}`;
        if (!seen.has(k)) {
          seen.add(k);
          savedQuestionPapers.push({
            paperId: lp.paperId,
            examName: lp.examName,
            className: normalizeExamClass(lp.className),
            subject: lp.subject,
            title: lp.title,
            fileId: lp.fileId,
            updatedBy: lp.updatedBy,
            updatedAt: lp.updatedAt,
            paperStatus: lp.paperStatus || 'draft'
          });
        }
      });
    }
  } catch (_) {}

  try {
    const supaStMap = await readClassStudentsFromSupabase();
    if (supaStMap && typeof supaStMap === 'object') {
      classStudentsMap = {};
      Object.entries(supaStMap).forEach(([k, list]) => {
        const nk = normalizeExamClass(k).toLowerCase();
        if (nk && Array.isArray(list)) {
          classStudentsMap[nk] = list;
        }
      });
    } else {
      const sheetStMap = await readClassStudentsFromSheet();
      if (sheetStMap && typeof sheetStMap === 'object') {
        Object.entries(sheetStMap).forEach(([k, list]) => {
          const nk = normalizeExamClass(k).toLowerCase();
          if (nk && Array.isArray(list) && list.length > 0) {
            classStudentsMap[nk] = list;
          }
        });
      }
    }
  } catch (_) {}

  const sheetExamNames = uniqueList([
    ...examTimetable.map(e => e.examName),
    ...examPatterns.map(p => p.examName)
  ]);
  const examNames = sheetExamNames.length > 0
    ? sheetExamNames
    : ['Formative Assessment 1', 'Formative Assessment 2', 'Summative Assessment 1', 'Summative Assessment 2'];

  const strengthClasses = uniqueList(Object.keys(classStrengths || {}).map(normalizeExamClass));
  const classes = strengthClasses.length > 0 ? strengthClasses : uniqueList(DEFAULT_CLASSES.map(normalizeExamClass));

  const subjectsSet = [];
  examTimetable.forEach(e => (e.slots || []).forEach(s => {
    const sub = String(s.subject || '').replace(/\s+/g, ' ').trim();
    if (sub && !/^\d+(\.\d+)?$/.test(sub)) subjectsSet.push(sub);
  }));
  examPatterns.forEach(p => {
    const sub = String(p.subject || '').replace(/\s+/g, ' ').trim();
    if (sub && !/^\d+(\.\d+)?$/.test(sub)) subjectsSet.push(sub);
  });
  const sheetSubjects = uniqueList(subjectsSet);
  const subjects = sheetSubjects.length > 0 ? sheetSubjects : uniqueList(DEFAULT_SUBJECTS);

  const teachersList = [];
  if (profile.teacherName) teachersList.push(profile.teacherName);
  timetableRows.forEach(r => (r.periods || []).forEach(p => {
    const t = typeof p === 'object' ? String(p.teacher || '').trim() : '';
    if (t.length > 2) teachersList.push(t);
  }));
  const teachers = uniqueList(teachersList).sort((a, b) => a.localeCompare(b));

  // Build per-teacher allotted classes & subjects from TimeTable (filtered to ClassStrengths classes)
  const teacherAssignments = {};
  teachers.forEach(tName => {
    const tClasses = [];
    const tSubjects = [];
    const tSubjectsByClass = {};
    timetableRows.forEach(row => {
      const rowCls = normalizeExamClass(row.className);
      const matchedCls = classes.find(c => c.toLowerCase() === rowCls.toLowerCase()) || rowCls;
      if (strengthClasses.length > 0 && !classes.some(c => c.toLowerCase() === matchedCls.toLowerCase())) {
        return;
      }
      (row.periods || []).forEach(p => {
        const pTeacher = typeof p === 'object' ? String(p.teacher || '').trim() : '';
        const pSubject = typeof p === 'object' ? String(p.subject || '').replace(/\s+/g, ' ').trim() : '';
        if (pTeacher && teachersMatch(pTeacher, tName)) {
          tClasses.push(matchedCls);
          if (pSubject && !/^\d+(\.\d+)?$/.test(pSubject)) {
            tSubjects.push(pSubject);
            if (!tSubjectsByClass[matchedCls]) tSubjectsByClass[matchedCls] = [];
            tSubjectsByClass[matchedCls].push(pSubject);
          }
        }
      });
    });

    const uniqueSubByCls = {};
    Object.keys(tSubjectsByClass).forEach(clsKey => {
      uniqueSubByCls[clsKey] = uniqueList(tSubjectsByClass[clsKey]);
    });

    teacherAssignments[tName] = {
      classes: uniqueList(tClasses),
      subjects: uniqueList(tSubjects),
      subjectsByClass: uniqueSubByCls
    };
  });

  // For non-admin teachers, scope classes, examPatterns, and examTimetable to their allotted subjects & classTeacherOf class
  let visibleClasses = classes;
  let visibleExamPatterns = examPatterns;
  let visibleExamTimetable = examTimetable;
  let visibleExamQuestionPapers = examQuestionPapers;
  let visibleTeachers = teachers;
  const normalizedCtClasses = uniqueList((profile.classTeacherOf || []).map(normalizeExamClass));

  if (!profile.isAdmin) {
    const myAssign = (profile.teacherName && teacherAssignments[profile.teacherName]) || { classes: [], subjects: [], subjectsByClass: {} };
    const ctSet = new Set(normalizedCtClasses.map(c => c.toLowerCase()));
    const allowedClsSet = new Set([
      ...ctSet,
      ...(myAssign.classes || []).map(c => normalizeExamClass(c).toLowerCase()),
      ...(profile.assignedClasses || []).map(c => normalizeExamClass(c).toLowerCase())
    ]);

    visibleClasses = classes.filter(c => allowedClsSet.has(c.toLowerCase()));
    if (visibleClasses.length === 0 && ctSet.size > 0) {
      visibleClasses = normalizedCtClasses;
    }

    const normSubjAlias = (s) => {
      const v = String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
      return (v === 'maths' || v === 'math') ? 'mathematics' : v;
    };
    const hasTimetableAssign = Object.keys(myAssign.subjectsByClass || {}).length > 0;
    const teachesSubjectInClass = (cls, sub) => {
      const normCls = normalizeExamClass(cls);
      const targetSub = normSubjAlias(sub);
      if (!normCls || !targetSub) return false;
      const clsKey = Object.keys(myAssign.subjectsByClass || {}).find(k => normalizeExamClass(k).toLowerCase() === normCls.toLowerCase());
      if (clsKey) {
        return (myAssign.subjectsByClass[clsKey] || []).some(s => normSubjAlias(s) === targetSub);
      }
      if (!hasTimetableAssign) {
        const hasCls = (profile.assignedClasses || []).some(c => normalizeExamClass(c).toLowerCase() === normCls.toLowerCase());
        const hasSub = (profile.assignedSubjects || []).some(s => normSubjAlias(s) === targetSub);
        return hasCls && hasSub;
      }
      return false;
    };

    visibleExamPatterns = examPatterns.filter(p => {
      const clsLower = normalizeExamClass(p.className).toLowerCase();
      if (ctSet.has(clsLower)) return true;
      if (profile.teacherName && teachersMatch(p.teacher, profile.teacherName)) return true;
      return allowedClsSet.has(clsLower) && teachesSubjectInClass(p.className, p.subject);
    });

    visibleExamQuestionPapers = examQuestionPapers.filter(qp => {
      const clsLower = normalizeExamClass(qp.className).toLowerCase();
      if (ctSet.has(clsLower)) return true;
      return allowedClsSet.has(clsLower) && teachesSubjectInClass(qp.className, qp.subject);
    });

    savedQuestionPapers = savedQuestionPapers
      .filter(sp => {
        const clsLower = normalizeExamClass(sp.className).toLowerCase();
        if (ctSet.has(clsLower)) return true;
        return allowedClsSet.has(clsLower) && teachesSubjectInClass(sp.className, sp.subject);
      })
      .map(sp => ({
        ...sp,
        canEdit: teachesSubjectInClass(sp.className, sp.subject)
      }));

    visibleExamTimetable = examTimetable
      .filter(t => {
        const clsLow = normalizeExamClass(t.className).toLowerCase();
        if (ctSet.size > 0) return ctSet.has(clsLow);
        return allowedClsSet.has(clsLow);
      })
      .map(t => {
        if (ctSet.has(normalizeExamClass(t.className).toLowerCase())) return t;
        const filteredSlots = (t.slots || []).filter(s => teachesSubjectInClass(t.className, s.subject));
        return { ...t, slots: filteredSlots };
      })
      .filter(t => (t.slots || []).length > 0);

    visibleTeachers = profile.teacherName ? [profile.teacherName] : teachers;
  }

  // Build class -> subjects & class+subject -> teacher maps directly from TimeTable
  const classSubjectsMap = {};
  const classSubjectTeachers = {};
  const IGNORED_EX_TT = new Set(['md', 'play', 'march past', 'activity', 'activity / compitation/exam', 'pt', 'moral education', 'drawing']);
  const normExSubj = (sub) => {
    const s = String(sub || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (s === 'maths' || s === 'math') return 'mathematics';
    return s;
  };
  (timetableRows || []).forEach(tt => {
    const cls = normalizeExamClass(tt.className);
    if (!cls) return;
    const clsKey = cls.toLowerCase();
    if (!classSubjectsMap[clsKey]) classSubjectsMap[clsKey] = [];
    (tt.periods || []).forEach(p => {
      if (typeof p !== 'object') return;
      const subj = String(p.subject || '').replace(/\s+/g, ' ').trim();
      const tName = String(p.teacher || '').replace(/\s+/g, ' ').trim();
      if (!subj || /^\d+(\.\d+)?$/.test(subj) || IGNORED_EX_TT.has(subj.toLowerCase()) || /\(\s*p\s*\)/i.test(subj)) return;
      if (!classSubjectsMap[clsKey].some(x => x.toLowerCase() === subj.toLowerCase())) {
        classSubjectsMap[clsKey].push(subj);
      }
      if (tName && tName.length > 2) {
        const pairKey = `${clsKey}|${normExSubj(subj)}`;
        if (!classSubjectTeachers[pairKey]) {
          classSubjectTeachers[pairKey] = tName;
        }
      }
    });
  });

  if (profile.isAdmin) {
    savedQuestionPapers = savedQuestionPapers.map(sp => ({ ...sp, canEdit: true }));
  }

  const mySubjectsByClass = {};
  if (!profile.isAdmin) {
    const myAssign = (profile.teacherName && teacherAssignments[profile.teacherName]) || { subjectsByClass: {} };
    const srcMap = myAssign.subjectsByClass || {};
    if (Object.keys(srcMap).length > 0) {
      Object.keys(srcMap).forEach(k => {
        mySubjectsByClass[normalizeExamClass(k).toLowerCase()] = uniqueList(srcMap[k] || []);
      });
    } else {
      (profile.assignedClasses || []).forEach(c => {
        const ck = normalizeExamClass(c).toLowerCase();
        if (ck) mySubjectsByClass[ck] = uniqueList(profile.assignedSubjects || []);
      });
    }
  }

  return {
    status: 'success',
    teacherName: profile.teacherName,
    isAdmin: !!profile.isAdmin,
    isClassTeacher: !!profile.isClassTeacher,
    classTeacherOf: normalizedCtClasses,
    assignedClasses: uniqueList((profile.assignedClasses || []).map(normalizeExamClass)),
    mySubjectsByClass,
    examNames,
    classes: visibleClasses,
    subjects,
    teachers: visibleTeachers,
    teacherAssignments,
    classSubjectsMap,
    classSubjectTeachers,
    examTimetable: visibleExamTimetable,
    examPatterns: visibleExamPatterns,
    examQuestionPapers: visibleExamQuestionPapers,
    customQuestionTypes,
    savedQuestionPapers,
    classStudentsMap
  };
}

async function saveExamPattern(sessionUser, payload) {
  const profile = await resolveTeacherProfile(sessionUser);
  const examName = (payload.examName || '').trim();
  const className = normalizeExamClass(payload.className || '');
  const subject = (payload.subject || '').trim();
  const maxMarks = Number(payload.maxMarks || 0);
  const examDate = normalizeDateStr(payload.examDate || todayIso());

  if (examDate && examDate < todayIso()) {
    return { status: 'error', message: 'This examination date has already passed and is locked.' };
  }

  if (!examName || !className || !subject || maxMarks <= 0) {
    return { status: 'error', message: 'Exam Name, Class, Subject, and Maximum Marks (> 0) are required.' };
  }
  if (!config.gasWebAppUrl) {
    return { status: 'error', message: 'GAS WebApp URL is required to save examination patterns.' };
  }

  const questionStructure = Array.isArray(payload.questionStructure) ? payload.questionStructure : [];
  const totalQuestions = questionStructure.reduce((sum, q) => sum + (Number(q.count) || 0), 0);
  const totalMarks = questionStructure.reduce((sum, q) => sum + ((Number(q.count) || 0) * (Number(q.marksEach) || 0)), 0);

  const gasRes = await callGasBridge('saveExamPattern', {
    id: (payload.id || '').trim(),
    academicYear: (payload.academicYear || '2026-27').trim(),
    examName,
    className,
    section: (payload.section || '').trim(),
    subject,
    teacher: (payload.teacher || profile.teacherName || '').trim(),
    examDate: normalizeDateStr(payload.examDate || todayIso()),
    duration: (payload.duration || '').trim(),
    maxMarks,
    instructions: (payload.instructions || '').trim(),
    questionStructure,
    syllabus: payload.syllabus || '',
    totalQuestions,
    totalMarks,
    updatedBy: profile.teacherName,
    updatedAt: nowIstString()
  });

  if (gasRes && gasRes.status === 'success') {
    return gasRes;
  }
  return { status: 'error', message: (gasRes && gasRes.message) || 'Failed to save examination pattern.' };
}

async function deleteExamPattern(sessionUser, examId) {
  if (!examId) return { status: 'error', message: 'Exam ID is required.' };
  if (!config.gasWebAppUrl) return { status: 'error', message: 'GAS WebApp URL is required.' };
  const gasRes = await callGasBridge('deleteExamPattern', { id: examId });
  if (gasRes && gasRes.status === 'success') return gasRes;
  return { status: 'error', message: (gasRes && gasRes.message) || 'Failed to delete examination pattern.' };
}

async function generateExamPatternPdf(sessionUser, payload) {
  if (!config.gasWebAppUrl) return { status: 'error', message: 'GAS WebApp URL is required.' };
  const examDate = normalizeDateStr(payload.examDate || todayIso());
  const gasRes = await callGasBridge('generateExamPatternPdf', {
    ...payload,
    examDate,
    friendlyDate: formatDateFriendly(examDate)
  });
  if (gasRes && gasRes.status === 'success') return gasRes;
  return { status: 'error', message: (gasRes && gasRes.message) || 'Failed to generate examination PDF.' };
}

async function getConsolidatedExamination(sessionUser, query = {}) {
  const profile = await resolveTeacherProfile(sessionUser);
  if (!profile.isAdmin && !profile.isClassTeacher) {
    return { status: 'error', message: 'Only Class Teachers or Admins can send consolidated class examination.' };
  }

  let examTimetable = [];
  let examPatterns = [];
  if (config.gasWebAppUrl) {
    const gasBundle = await callGasBridge('getHomeworkBundle');
    if (gasBundle && gasBundle.status === 'success') {
      examTimetable = gasBundle.examTimetable || [];
      examPatterns = gasBundle.examPatterns || [];
    }
  }

  const className = normalizeExamClass(query.className || (profile.classTeacherOf && profile.classTeacherOf[0]) || '');
  const normCtList = (profile.classTeacherOf || []).map(c => normalizeExamClass(c).toLowerCase());
  if (!profile.isAdmin && className && !normCtList.includes(className.toLowerCase())) {
    return { status: 'error', message: 'You can only view consolidated examination for your assigned class.' };
  }

  const examName = (query.examName || '').trim();
  const submitted = examPatterns.filter(p =>
    (!examName || p.examName.toLowerCase() === examName.toLowerCase()) &&
    (!className || normalizeExamClass(p.className).toLowerCase() === className.toLowerCase())
  );

  const ttMatch = examTimetable.find(t =>
    (!examName || t.examName.toLowerCase() === examName.toLowerCase()) &&
    (!className || normalizeExamClass(t.className).toLowerCase() === className.toLowerCase())
  );
  const expectedSubjects = ttMatch ? (ttMatch.slots || []).map(s => s.subject) : [];
  const submittedSubjectsSet = new Set(submitted.map(s => String(s.subject || '').toLowerCase()));
  const pendingSubjects = expectedSubjects.filter(sub => !submittedSubjectsSet.has(String(sub || '').toLowerCase()));

  const lines = [
    '*SUCCESS SCHOOL INDI*',
    '_Education for Excellence_',
    '▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬',
    `*📝 ${examName || 'Examination Pattern & Syllabus'}*`,
    `*🏫 Class:* ${className}`,
    '▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬',
    ''
  ];

  submitted.forEach((p, idx) => {
    const friendly = p.examDate ? formatDateFriendly(p.examDate) : '-';
    lines.push(`*${idx + 1}. 📘 ${p.subject}*`);
    lines.push(`   📅 Date: ${friendly}${p.duration ? ` | ⏱️ ${p.duration}` : ''}`);
    lines.push(`   🎯 Max Marks: *${p.maxMarks}*`);
    if (Array.isArray(p.questionStructure) && p.questionStructure.length > 0) {
      lines.push('   📋 *Pattern:*');
      p.questionStructure.forEach(q => {
        const tot = (Number(q.count) || 0) * (Number(q.marksEach) || 0);
        lines.push(`      • ${q.type}: ${q.count} × ${q.marksEach} = *${tot} Marks*`);
      });
    }
    if (p.syllabus) {
      lines.push(`   📚 *Syllabus:* ${p.syllabus}`);
    }
    if (p.instructions) {
      lines.push(`   ℹ️ *Instructions:* ${p.instructions}`);
    }
    lines.push('');
  });

  lines.push('▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬');
  lines.push('#Bhyavanti Nagar, Indi, Karnataka');
  lines.push('📞 +91 99648 82070');
  lines.push('▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬');

  return {
    status: 'success',
    examName,
    className,
    submitted,
    pendingSubjects,
    whatsappText: submitted.length > 0 ? lines.join('\n') : ''
  };
}

async function generateConsolidatedExamPdf(sessionUser, payload) {
  const profile = await resolveTeacherProfile(sessionUser);
  if (!profile.isAdmin && !profile.isClassTeacher) {
    return { status: 'error', message: 'Only Class Teachers or Admins can generate consolidated exam PDF.' };
  }
  if (!config.gasWebAppUrl) return { status: 'error', message: 'GAS WebApp URL is required.' };
  const items = (payload.items || []).map(it => ({
    ...it,
    friendlyDate: it.examDate ? formatDateFriendly(it.examDate) : ''
  }));
  const gasRes = await callGasBridge('generateConsolidatedExamPdf', {
    examName: payload.examName || '',
    className: payload.className || '',
    items
  });
  if (gasRes && gasRes.status === 'success') return gasRes;
  return { status: 'error', message: (gasRes && gasRes.message) || 'Failed to generate consolidated PDF.' };
}

async function uploadExamQuestionPaper(sessionUser, payload) {
  const profile = await resolveTeacherProfile(sessionUser);
  const examName = (payload.examName || '').trim();
  const className = normalizeExamClass(payload.className || '');
  const subject = (payload.subject || '').trim();
  const examDate = normalizeDateStr(payload.examDate || todayIso());
  const fileName = (payload.fileName || '').trim();
  const base64Data = payload.base64Data || '';

  if (!examName || !className || !subject || !base64Data) {
    return { status: 'error', message: 'Exam Name, Class, Subject, and PDF file are required.' };
  }
  if (examDate && examDate < todayIso()) {
    return { status: 'error', message: 'This examination date has already passed and is locked.' };
  }
  if (fileName && !fileName.toLowerCase().endsWith('.pdf')) {
    return { status: 'error', message: 'Only PDF files are allowed for Question Papers.' };
  }
  if (!config.gasWebAppUrl) {
    return { status: 'error', message: 'GAS WebApp URL is required.' };
  }

  const gasRes = await callGasBridge('uploadExamPaperPdf', {
    examName,
    className,
    subject,
    examDate,
    fileName: fileName || `${className}_${subject}.pdf`,
    contentType: 'application/pdf',
    base64Data,
    uploadedBy: profile.teacherName,
    updatedAt: nowIstString()
  });

  if (gasRes && gasRes.status === 'success') {
    return gasRes;
  }
  return { status: 'error', message: (gasRes && gasRes.message) || 'Failed to upload question paper PDF.' };
}

async function markExamPaperPrinted(sessionUser, payload) {
  const profile = await resolveTeacherProfile(sessionUser);
  if (!config.gasWebAppUrl) {
    return { status: 'error', message: 'GAS WebApp URL is required.' };
  }
  const gasRes = await callGasBridge('markExamPaperPrinted', {
    id: (payload.id || '').trim(),
    examName: (payload.examName || '').trim(),
    className: normalizeExamClass(payload.className || ''),
    subject: (payload.subject || '').trim(),
    printedBy: profile.teacherName,
    printedAt: nowIstString()
  });
  if (gasRes && gasRes.status === 'success') return gasRes;
  return { status: 'error', message: (gasRes && gasRes.message) || 'Failed to mark question paper as printed.' };
}

async function updateExamPaperPrintType(sessionUser, payload) {
  await resolveTeacherProfile(sessionUser);
  if (!config.gasWebAppUrl) {
    return { status: 'error', message: 'GAS WebApp URL is required.' };
  }
  const printType = String((payload && payload.printType) || 'Single Side').trim();
  const gasRes = await callGasBridge('updateExamPaperPrintType', {
    id: (payload.id || '').trim(),
    examName: (payload.examName || '').trim(),
    className: normalizeExamClass(payload.className || ''),
    subject: (payload.subject || '').trim(),
    printType
  });
  if (gasRes && gasRes.status === 'success') return gasRes;
  return { status: 'error', message: (gasRes && gasRes.message) || 'Failed to update print type.' };
}

async function saveCustomQuestionType(sessionUser, payload = {}) {
  const profile = await resolveTeacherProfile(sessionUser);
  const subject = String(payload.subject || 'All').trim() || 'All';
  const questionType = String(payload.questionType || '').replace(/\s+/g, ' ').trim();
  if (!questionType) {
    return { status: 'error', message: 'Question type name is required.' };
  }
  if (!config.gasWebAppUrl) {
    return { status: 'error', message: 'GAS WebApp URL is required.' };
  }
  const gasRes = await callGasBridge('saveCustomQuestionType', {
    subject,
    questionType,
    createdBy: profile.teacherName || profile.username || ''
  });
  if (gasRes && gasRes.status === 'success') return gasRes;
  return { status: 'error', message: (gasRes && gasRes.message) || 'Failed to save custom question type.' };
}

async function canTeacherEditQuestionPaper(profile, className, subject) {
  if (!profile) return false;
  if (profile.isAdmin) return true;
  const normCls = normalizeExamClass(className || '');
  const normSubjAlias = (s) => {
    const v = String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
    return (v === 'maths' || v === 'math') ? 'mathematics' : v;
  };
  const targetSub = normSubjAlias(subject || '');
  if (!normCls || !targetSub) return false;

  let timetableRows = [];
  if (config.gasWebAppUrl) {
    const gasBundle = await callGasBridge('getHomeworkBundle').catch(() => null);
    if (gasBundle && gasBundle.status === 'success') {
      timetableRows = gasBundle.timetable || [];
    }
  }

  let hasAnyTimetableForTeacher = false;
  for (const row of timetableRows) {
    const rowCls = normalizeExamClass(row.className);
    for (const p of (row.periods || [])) {
      const pTeacher = typeof p === 'object' ? String(p.teacher || '').trim() : '';
      const pSubject = typeof p === 'object' ? String(p.subject || '').replace(/\s+/g, ' ').trim() : '';
      if (pTeacher && teachersMatch(pTeacher, profile.teacherName)) {
        hasAnyTimetableForTeacher = true;
        if (rowCls.toLowerCase() === normCls.toLowerCase() && normSubjAlias(pSubject) === targetSub) {
          return true;
        }
      }
    }
  }
  if (!hasAnyTimetableForTeacher) {
    const hasCls = (profile.assignedClasses || []).some(c => normalizeExamClass(c).toLowerCase() === normCls.toLowerCase());
    const hasSub = (profile.assignedSubjects || []).some(s => normSubjAlias(s) === targetSub);
    return hasCls && hasSub;
  }
  return false;
}

const SAVED_QP_FALLBACK_FILE = path.join(__dirname, '..', 'saved_question_papers.json');

function readLocalSavedQuestionPapers() {
  try {
    if (fs.existsSync(SAVED_QP_FALLBACK_FILE)) {
      const arr = JSON.parse(fs.readFileSync(SAVED_QP_FALLBACK_FILE, 'utf8'));
      return Array.isArray(arr) ? arr : [];
    }
  } catch (_) {}
  return [];
}

function writeLocalSavedQuestionPapers(list) {
  try {
    fs.writeFileSync(SAVED_QP_FALLBACK_FILE, JSON.stringify(list, null, 2));
  } catch (_) {}
}

async function saveGeneratedQuestionPaper(sessionUser, payload = {}) {
  const profile = await resolveTeacherProfile(sessionUser);
  const examName = String(payload.examName || '').trim();
  const className = normalizeExamClass(payload.className || '');
  const subject = String(payload.subject || '').trim();
  if (!examName || !className || !subject) {
    return { status: 'error', message: 'Exam Name, Class, and Subject are required.' };
  }
  const allowed = await canTeacherEditQuestionPaper(profile, className, subject);
  if (!allowed) {
    return { status: 'error', message: 'Permission denied: You can only generate, edit, or update question papers for your assigned classes and subjects.' };
  }
  const paperStatus = String(payload.paperStatus || 'draft').trim().toLowerCase() === 'submitted' ? 'submitted' : 'draft';
  const title = String(payload.title || `${examName} - ${className} ${subject}`).trim();
  const updatedBy = profile.teacherName || profile.username || '';
  const nowIst = new Date().toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false
  }) + ' IST';

  let gasRes = null;
  if (config.gasWebAppUrl) {
    gasRes = await callGasBridge('saveGeneratedQuestionPaper', {
      paperId: String(payload.paperId || '').trim(),
      fileId: String(payload.fileId || '').trim(),
      examName,
      className,
      subject,
      title,
      updatedBy,
      paperStatus,
      paperData: payload.paperData || {}
    }).catch(() => null);
  }

  const paperId = (gasRes && gasRes.paperId) || String(payload.paperId || '').trim() || ('QPG-' + Date.now());
  const fileId = (gasRes && gasRes.fileId) || String(payload.fileId || '').trim() || ('LOCAL-' + Date.now());
  const updatedAt = (gasRes && gasRes.updatedAt) || nowIst;

  // Always mirror in local JSON store so it works even if GAS/Drive is unreachable
  const localList = readLocalSavedQuestionPapers();
  const idx = localList.findIndex(s =>
    (s.paperId && s.paperId === paperId) ||
    (String(s.examName || '').toLowerCase() === examName.toLowerCase() &&
     String(s.className || '').toLowerCase() === className.toLowerCase() &&
     String(s.subject || '').toLowerCase() === subject.toLowerCase())
  );
  const entry = {
    paperId,
    examName,
    className,
    subject,
    title,
    fileId,
    updatedBy,
    updatedAt,
    paperStatus,
    paperData: payload.paperData || {}
  };
  if (idx >= 0) localList[idx] = entry;
  else localList.unshift(entry);
  writeLocalSavedQuestionPapers(localList);

  examinationCacheData = null;
  if (gasRes && gasRes.status === 'success') {
    return { ...gasRes, paperStatus, cloudSynced: true };
  }
  return {
    status: 'success',
    paperId,
    fileId,
    updatedAt,
    paperStatus,
    cloudSynced: false,
    cloudError: (gasRes && gasRes.message) || 'Saved on server (redeploy Code.gs for Google Sheet/Drive sync).'
  };
}

async function getGeneratedQuestionPaper(sessionUser, query = {}) {
  await resolveTeacherProfile(sessionUser);
  const fileId = String(query.fileId || '').trim();
  const examName = String(query.examName || '').trim();
  const className = normalizeExamClass(query.className || '');
  const subject = String(query.subject || '').trim();

  if (config.gasWebAppUrl && !fileId.startsWith('LOCAL-')) {
    const gasRes = await callGasBridge('getGeneratedQuestionPaper', {
      fileId,
      examName,
      className,
      subject
    }).catch(() => null);
    if (gasRes && gasRes.status === 'success' && gasRes.paperData) {
      return gasRes;
    }
  }

  const localList = readLocalSavedQuestionPapers();
  const found = localList.find(s =>
    (fileId && s.fileId === fileId) ||
    (examName && className && subject &&
      String(s.examName || '').toLowerCase() === examName.toLowerCase() &&
      String(s.className || '').toLowerCase() === className.toLowerCase() &&
      String(s.subject || '').toLowerCase() === subject.toLowerCase())
  );
  if (found && found.paperData) {
    return { status: 'success', fileId: found.fileId, paperData: found.paperData };
  }
  return { status: 'not_found', message: 'No saved question paper found.' };
}

async function deleteGeneratedQuestionPaper(sessionUser, payload = {}) {
  const profile = await resolveTeacherProfile(sessionUser);
  const className = normalizeExamClass(payload.className || '');
  const subject = String(payload.subject || '').trim();
  const allowed = await canTeacherEditQuestionPaper(profile, className, subject);
  if (!allowed) {
    return { status: 'error', message: 'Permission denied: You can only delete question papers for your assigned classes and subjects.' };
  }
  const paperId = String(payload.paperId || '').trim();
  const fileId = String(payload.fileId || '').trim();
  const examName = String(payload.examName || '').trim();

  const localList = readLocalSavedQuestionPapers().filter(s =>
    !(paperId && s.paperId === paperId) &&
    !(fileId && s.fileId === fileId) &&
    !(examName && className && subject &&
      String(s.examName || '').toLowerCase() === examName.toLowerCase() &&
      String(s.className || '').toLowerCase() === className.toLowerCase() &&
      String(s.subject || '').toLowerCase() === subject.toLowerCase())
  );
  writeLocalSavedQuestionPapers(localList);

  let gasRes = null;
  if (config.gasWebAppUrl) {
    gasRes = await callGasBridge('deleteGeneratedQuestionPaper', {
      paperId,
      fileId,
      examName,
      className,
      subject
    }).catch(() => null);
  }
  examinationCacheData = null;
  return (gasRes && gasRes.status === 'success') ? gasRes : { status: 'success' };
}

async function saveExamTimetable(sessionUser, payload = {}) {
  const profile = await resolveTeacherProfile(sessionUser);
  const className = normalizeExamClass(payload.className || '');
  const examName = String(payload.examName || '').trim();
  const slots = Array.isArray(payload.slots)
    ? payload.slots.slice(0, 8).map(sl => ({
        subject: String(sl.subject || '').trim(),
        date: String(sl.date || '').trim(),
        day: String(sl.day || '').trim(),
        timings: String(sl.timings || '').trim()
      })).filter(sl => sl.subject)
    : [];
  if (!className || !examName) {
    return { status: 'error', message: 'Class and Exam Name are required.' };
  }
  if (!profile.isAdmin) {
    const ctClasses = uniqueList((profile.classTeacherOf || []).map(normalizeExamClass)).map(c => c.toLowerCase());
    if (!ctClasses.includes(className.toLowerCase())) {
      return { status: 'error', message: 'Only the Class Teacher (or Admin) can enter/edit the timetable for this class.' };
    }
  }
  if (!config.gasWebAppUrl) {
    return { status: 'error', message: 'Google Apps Script URL not configured.' };
  }
  const gasRes = await callGasBridge('saveExamTimetable', {
    className,
    examName,
    slots,
    maxMarks: payload.maxMarks !== undefined && payload.maxMarks !== null ? String(payload.maxMarks).trim() : '',
    writingMarks: payload.writingMarks !== undefined && payload.writingMarks !== null ? String(payload.writingMarks).trim() : '',
    oralMarks: payload.oralMarks !== undefined && payload.oralMarks !== null ? String(payload.oralMarks).trim() : '',
    updatedBy: profile.teacherName || profile.username || ''
  });
  if (gasRes && gasRes.status === 'success') {
    examinationCacheData = null;
    return {
      ...gasRes,
      entry: {
        className,
        examName,
        slots,
        maxMarks: payload.maxMarks !== undefined && payload.maxMarks !== null ? String(payload.maxMarks).trim() : '',
        writingMarks: payload.writingMarks !== undefined && payload.writingMarks !== null ? String(payload.writingMarks).trim() : '',
        oralMarks: payload.oralMarks !== undefined && payload.oralMarks !== null ? String(payload.oralMarks).trim() : ''
      }
    };
  }
  return { status: 'error', message: (gasRes && gasRes.message) || 'Failed to save examination timetable.' };
}

let compSheetsEnsured = false;
let noticeSheetEnsured = false;
let lastNoticeSheetError = '';

function getLastNoticeSheetError() {
  return lastNoticeSheetError;
}

async function ensureNoticesSheetTab() {
  if (noticeSheetEnsured) return true;
  const sheetId = config.homeworkSheetId || config.usersSheetId;
  const sheets = getSheetsClient();
  if (!sheets || !sheetId) {
    lastNoticeSheetError = !sheetId ? 'Sheet ID missing' : 'Google Sheets Service Account not configured';
    return false;
  }
  try {
    const ss = await sheets.spreadsheets.get({ spreadsheetId: sheetId });
    const existingTitles = new Set((ss.data.sheets || []).map(s => s.properties.title));
    if (!existingTitles.has('Notices')) {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId: sheetId,
        requestBody: { requests: [{ addSheet: { properties: { title: 'Notices' } } }] }
      });
    }
    const ex = await sheets.spreadsheets.values.get({ spreadsheetId: sheetId, range: 'Notices!A1:W2' });
    if (!ex.data.values || ex.data.values.length === 0 || (ex.data.values[0] && ex.data.values[0].length < 23)) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: sheetId,
        range: 'Notices!A1',
        valueInputOption: 'USER_ENTERED',
        requestBody: {
          values: [[
            'ID', 'NoticeType', 'RefNo', 'DateStr', 'Title', 'Salutation', 'Body', 'WishLine', 'Regards',
            'PerSheet', 'TotalCopies', 'CreatedBy', 'UpdatedAtIST',
            'BothSides', 'Side2Title', 'Side2Body', 'Side2WishLine', 'Side2Regards',
            'PerClassMode', 'PerClassTargetSide', 'PerClassDetailsJson',
            'ApplyScope', 'SelectedClassesJson'
          ]]
        }
      });
    }
    noticeSheetEnsured = true;
    lastNoticeSheetError = '';
    return true;
  } catch (e) {
    lastNoticeSheetError = e.message || 'ensureNoticesSheetTab failed';
    console.warn('[Sheets] ensureNoticesSheetTab failed:', lastNoticeSheetError);
    return false;
  }
}

async function readNoticesFromSheet() {
  const sheetId = config.homeworkSheetId || config.usersSheetId;
  const ok = await ensureNoticesSheetTab();
  if (ok) {
    const sheets = getSheetsClient();
    try {
      const res = await sheets.spreadsheets.values.get({
        spreadsheetId: sheetId,
        range: 'Notices!A2:W'
      });
      const rows = res.data.values || [];
      lastNoticeSheetError = '';
      return rows.filter(r => r && r[0]).map(r => {
        let perClassDetails = {};
        let selectedClasses = [];
        try { if (r[20]) perClassDetails = JSON.parse(String(r[20])); } catch (_) {}
        try { if (r[22]) selectedClasses = JSON.parse(String(r[22])); } catch (_) {}
        return {
          id: String(r[0] || ''),
          noticeType: String(r[1] || 'general'),
          refNo: String(r[2] || ''),
          dateStr: String(r[3] || ''),
          title: String(r[4] || ''),
          salutation: String(r[5] || ''),
          body: String(r[6] || ''),
          wishLine: String(r[7] || ''),
          regards: String(r[8] || ''),
          perSheet: String(r[9] || '6'),
          totalCopies: Number(r[10]) || 0,
          createdBy: String(r[11] || ''),
          updatedAtIst: String(r[12] || ''),
          bothSides: String(r[13] || '').toLowerCase() === 'true',
          side2Title: String(r[14] || ''),
          side2Body: String(r[15] || ''),
          side2WishLine: String(r[16] || ''),
          side2Regards: String(r[17] || ''),
          perClassMode: String(r[18] || '').toLowerCase() === 'true',
          perClassTargetSide: String(r[19] || 'auto'),
          perClassDetails: (perClassDetails && typeof perClassDetails === 'object') ? perClassDetails : {},
          applyScope: String(r[21] || 'all'),
          selectedClasses: Array.isArray(selectedClasses) ? selectedClasses : []
        };
      });
    } catch (e) {
      lastNoticeSheetError = e.message || 'readNoticesFromSheet failed';
      console.warn('[Sheets] readNoticesFromSheet failed:', lastNoticeSheetError);
    }
  }
  if (config.gasWebAppUrl) {
    const gasRes = await callGasBridge('getNoticesFromSheet').catch(() => null);
    if (gasRes && gasRes.status === 'success' && Array.isArray(gasRes.notices)) {
      lastNoticeSheetError = '';
      return gasRes.notices;
    }
    if (gasRes && gasRes.message) lastNoticeSheetError = gasRes.message;
  }
  return null;
}

async function writeNoticesToSheet(noticesList = []) {
  const sheetId = config.homeworkSheetId || config.usersSheetId;
  const ok = await ensureNoticesSheetTab();
  if (ok) {
    const sheets = getSheetsClient();
    try {
      await sheets.spreadsheets.values.clear({
        spreadsheetId: sheetId,
        range: 'Notices!A2:W'
      });
      if (noticesList.length > 0) {
        const values = noticesList.map(n => [
          n.id || '',
          n.noticeType || 'general',
          n.refNo || '',
          n.dateStr || '',
          n.title || '',
          n.salutation || '',
          n.body || '',
          n.wishLine || '',
          n.regards || '',
          String(n.perSheet || '6'),
          Number(n.totalCopies) || 0,
          n.createdBy || '',
          n.updatedAtIst || '',
          n.bothSides ? 'true' : 'false',
          n.side2Title || '',
          n.side2Body || '',
          n.side2WishLine || '',
          n.side2Regards || '',
          n.perClassMode ? 'true' : 'false',
          n.perClassTargetSide || 'auto',
          n.perClassDetails ? JSON.stringify(n.perClassDetails) : '{}',
          n.applyScope || 'all',
          Array.isArray(n.selectedClasses) ? JSON.stringify(n.selectedClasses) : '[]'
        ]);
        await sheets.spreadsheets.values.update({
          spreadsheetId: sheetId,
          range: 'Notices!A2',
          valueInputOption: 'USER_ENTERED',
          requestBody: { values }
        });
      }
      lastNoticeSheetError = '';
      return true;
    } catch (e) {
      lastNoticeSheetError = e.message || 'writeNoticesToSheet failed';
      console.warn('[Sheets] writeNoticesToSheet failed:', lastNoticeSheetError);
    }
  }
  if (config.gasWebAppUrl) {
    const gasRes = await callGasBridge('saveNoticesToSheet', { notices: noticesList }).catch(() => null);
    if (gasRes && gasRes.status === 'success') {
      lastNoticeSheetError = '';
      return true;
    }
    if (gasRes && gasRes.message) lastNoticeSheetError = gasRes.message;
  }
  return false;
}

async function ensureExtraSheetTabs() {
  if (compSheetsEnsured) return true;
  const sheets = getSheetsClient();
  if (!sheets || !config.homeworkSheetId) return false;
  try {
    const ss = await sheets.spreadsheets.get({ spreadsheetId: config.homeworkSheetId });
    const existingTitles = new Set((ss.data.sheets || []).map(s => s.properties.title));
    const needed = ['Competitions', 'ClassStudents'].filter(t => !existingTitles.has(t));
    if (needed.length > 0) {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId: config.homeworkSheetId,
        requestBody: { requests: needed.map(title => ({ addSheet: { properties: { title } } })) }
      });
    }
    const specs = [
      { tab: 'Competitions', headers: ['ID', 'Class', 'Section', 'StudentName', 'RollNo', 'Category', 'SubCategory', 'CompetitionName', 'Prize', 'Points', 'Date', 'Venue', 'CreatedBy', 'CreatedAt'] },
      { tab: 'ClassStudents', headers: ['Class', 'RollNo', 'StudentName', 'UpdatedBy'] }
    ];
    for (const sp of specs) {
      const ex = await sheets.spreadsheets.values.get({ spreadsheetId: config.homeworkSheetId, range: `${sp.tab}!A1:N2` });
      if (!ex.data.values || ex.data.values.length === 0) {
        await sheets.spreadsheets.values.update({
          spreadsheetId: config.homeworkSheetId,
          range: `${sp.tab}!A1`,
          valueInputOption: 'USER_ENTERED',
          requestBody: { values: [sp.headers] }
        });
      }
    }
    compSheetsEnsured = true;
    return true;
  } catch (e) {
    console.warn('[Sheets] ensureExtraSheetTabs failed:', e.message);
    return false;
  }
}

async function readClassStudentsFromSupabase() {
  if (!isSupabaseSecretChatConfigured()) return null;
  try {
    const rows = await supabaseSecretChatRequest('GET', 'class_students?select=*&order=roll_no.asc');
    if (!Array.isArray(rows)) return null;
    const map = {};
    rows.forEach(r => {
      const cls = normalizeExamClass(r.class_name || '');
      const name = String(r.student_name || '').trim();
      if (!cls || !name) return;
      if (!map[cls]) map[cls] = [];
      map[cls].push({
        id: String(r.id || ''),
        studentId: String(r.student_id || r.admission_number || ''),
        admissionNumber: String(r.admission_number || r.student_id || ''),
        rollNo: String(r.roll_no || '').trim(),
        name,
        section: String(r.section || 'A').trim(),
        firstName: String(r.first_name || ''),
        fatherName: String(r.father_name || ''),
        lastName: String(r.last_name || ''),
        motherName: String(r.mother_name || ''),
        academicYear: String(r.academic_year || ''),
        admissionDate: String(r.admission_date || ''),
        gender: String(r.gender || ''),
        bloodGroup: String(r.blood_group || ''),
        dob: String(r.dob || ''),
        phone: String(r.phone || r.father_phone || ''),
        fatherPhone: String(r.father_phone || r.phone || ''),
        motherPhone: String(r.mother_phone || ''),
        emergencyContact: String(r.emergency_contact || ''),
        email: String(r.email || ''),
        address: String(r.address || ''),
        city: String(r.city || ''),
        state: String(r.state || ''),
        pinCode: String(r.pin_code || ''),
        transportMode: String(r.transport_mode || ''),
        admissionType: String(r.admission_type || 'Regular'),
        satsNumber: String(r.sats_number || ''),
        penNumber: String(r.pen_number || ''),
        udiseNumber: String(r.udise_number || ''),
        apaarId: String(r.apaar_id || ''),
        status: String(r.status || 'active'),
        photoUrl: String(r.photo_url || '')
      });
    });
    return map;
  } catch (e) {
    console.warn('[Supabase] readClassStudentsFromSupabase failed:', e.message);
    return null;
  }
}

function formatStudentDateDdMmYyyy(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^\d{4,5}(\.\d+)?$/.test(s)) {
    const num = Math.floor(Number(s));
    if (num >= 1000 && num <= 90000) {
      const dt = new Date(Date.UTC(1899, 11, 30) + num * 86400000);
      return `${String(dt.getUTCDate()).padStart(2, '0')}/${String(dt.getUTCMonth() + 1).padStart(2, '0')}/${dt.getUTCFullYear()}`;
    }
  }
  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) return `${iso[3].padStart(2, '0')}/${iso[2].padStart(2, '0')}/${iso[1]}`;
  const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (dmy) {
    const yr = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${dmy[1].padStart(2, '0')}/${dmy[2].padStart(2, '0')}/${yr}`;
  }
  return s;
}

async function writeClassStudentsToSupabase(className, students, updatedBy) {
  if (!isSupabaseSecretChatConfigured()) return false;
  try {
    await supabaseSecretChatRequest('DELETE', `class_students?class_name=eq.${encodeURIComponent(className)}`);
    if (Array.isArray(students) && students.length > 0) {
      const nowIso = new Date().toISOString();
      const rows = students.map((s, idx) => ({
        id: String(s.id || s.admissionNumber || s.studentId || `${className.toLowerCase().replace(/[^a-z0-9]/g, '')}_${String(s.rollNo || idx + 1)}_${Date.now()}_${idx}`),
        student_id: String(s.studentId || s.admissionNumber || ''),
        admission_number: String(s.admissionNumber || s.studentId || ''),
        class_name: className,
        section: String(s.section || 'A').trim(),
        roll_no: String(s.rollNo != null ? s.rollNo : (idx + 1)).trim(),
        student_name: String(s.name || '').trim(),
        first_name: String(s.firstName || ''),
        father_name: String(s.fatherName || ''),
        last_name: String(s.lastName || ''),
        mother_name: String(s.motherName || ''),
        academic_year: String(s.academicYear || ''),
        admission_date: formatStudentDateDdMmYyyy(s.admissionDate || ''),
        gender: String(s.gender || ''),
        blood_group: String(s.bloodGroup || ''),
        dob: formatStudentDateDdMmYyyy(s.dob || ''),
        phone: String(s.phone || s.fatherPhone || ''),
        father_phone: String(s.fatherPhone || s.phone || ''),
        mother_phone: String(s.motherPhone || ''),
        emergency_contact: String(s.emergencyContact || ''),
        email: String(s.email || ''),
        address: String(s.address || ''),
        city: String(s.city || ''),
        state: String(s.state || ''),
        pin_code: String(s.pinCode || ''),
        transport_mode: String(s.transportMode || ''),
        admission_type: String(s.admissionType || 'Regular'),
        sats_number: String(s.satsNumber || ''),
        pen_number: String(s.penNumber || ''),
        udise_number: String(s.udiseNumber || ''),
        apaar_id: String(s.apaarId || ''),
        status: String(s.status || 'active'),
        photo_url: String(s.photoUrl || ''),
        updated_by: updatedBy || '',
        updated_at: nowIso
      }));
      await supabaseSecretChatRequest('POST', 'class_students', rows, {
        Prefer: 'resolution=merge-duplicates,return=minimal'
      });
    }
    return true;
  } catch (e) {
    console.warn('[Supabase] writeClassStudentsToSupabase failed:', e.message);
    return false;
  }
}

function getStudentClassCode(cls) {
  const s = String(cls || '').trim().toLowerCase();
  if (s.includes('nursery')) return 'NR';
  if (s.includes('lkg')) return 'LK';
  if (s.includes('ukg')) return 'UK';
  const m = s.match(/(\d+)/);
  if (m) return `${m[1]}ND`.slice(0, 3);
  return 'ST';
}

async function addSingleStudentToSupabase(sessionUser, payload = {}) {
  const profile = await resolveTeacherProfile(sessionUser);
  const className = normalizeExamClass(payload.className || '');
  const section = String(payload.section || 'A').replace(/^Section\s+/i, '').trim() || 'A';
  const firstName = String(payload.firstName || '').trim();
  const fatherName = String(payload.fatherName || '').trim();
  const lastName = String(payload.lastName || '').trim();
  const rollNo = String(payload.rollNo || '').trim();
  const fullName = String(payload.studentName || '').trim() ||
    [firstName, fatherName ? fatherName.charAt(0).toUpperCase() : '', lastName].filter(Boolean).join(' ');

  if (!className) return { status: 'error', message: 'Class is required.' };
  if (!fullName) return { status: 'error', message: 'Student name is required.' };

  const updatedBy = profile.teacherName || profile.username || '';
  const supaMap = await readClassStudentsFromSupabase();
  const existingList = (supaMap && Array.isArray(supaMap[className])) ? [...supaMap[className]] : [];

  const yy = String(new Date().getFullYear()).slice(-2);
  const seq = String(existingList.length + 1).padStart(4, '0');
  const studentId = String(payload.studentId || '').trim() || `${yy}${getStudentClassCode(className)}${section.charAt(0).toUpperCase()}${seq}`;

  const editId = String(payload.editId || '').trim();
  const matchIdx = editId
    ? existingList.findIndex(s =>
        String(s.id || '') === editId ||
        String(s.studentId || '') === editId ||
        String(s.admissionNumber || '') === editId
      )
    : -1;
  const prev = matchIdx >= 0 ? existingList[matchIdx] : {};

  const newStudent = {
    ...prev,
    id: prev.id || studentId,
    studentId: prev.studentId || studentId,
    admissionNumber: prev.admissionNumber || prev.studentId || studentId,
    rollNo: rollNo || prev.rollNo || String(existingList.length + 1),
    name: fullName,
    section,
    firstName,
    fatherName,
    lastName,
    motherName: String(payload.motherName || '').trim(),
    gender: String(payload.gender || '').trim(),
    bloodGroup: String(payload.bloodGroup || '').trim(),
    dob: formatStudentDateDdMmYyyy(payload.dob || ''),
    phone: String(payload.phone || '').trim(),
    fatherPhone: String(payload.phone || prev.fatherPhone || '').trim(),
    email: String(payload.email || '').trim(),
    address: String(payload.address || '').trim(),
    admissionType: String(payload.admissionType || 'Regular').trim(),
    satsNumber: String(payload.satsNumber || '').trim(),
    penNumber: String(payload.penNumber || '').trim(),
    photoUrl: String(payload.photoUrl || '').trim()
  };

  if (matchIdx >= 0) {
    existingList[matchIdx] = newStudent;
  } else {
    existingList.push(newStudent);
  }
  const supaSaved = await writeClassStudentsToSupabase(className, existingList, updatedBy);
  examinationCacheData = null;

  if (!supaSaved) {
    return { status: 'error', message: 'Failed to save student to Supabase. Make sure class_students table is created.' };
  }
  return {
    status: 'success',
    student: newStudent,
    className,
    students: existingList,
    message: matchIdx >= 0
      ? `Student "${fullName}" updated in Supabase!`
      : `Student "${fullName}" (${studentId}) saved to Supabase!`
  };
}

async function readClassStudentsFromSheet() {
  const ok = await ensureExtraSheetTabs();
  const sheets = getSheetsClient();
  if (!ok || !sheets || !config.homeworkSheetId) return null;
  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: config.homeworkSheetId,
      range: 'ClassStudents!A2:D10000'
    });
    const rows = res.data.values || [];
    const map = {};
    rows.forEach(r => {
      const cls = String(r[0] || '').trim();
      const rollNo = String(r[1] || '').trim();
      const name = String(r[2] || '').trim();
      if (!cls || !name) return;
      if (!map[cls]) map[cls] = [];
      map[cls].push({ rollNo, name });
    });
    return map;
  } catch (e) {
    console.warn('[Sheets] readClassStudentsFromSheet failed:', e.message);
    return null;
  }
}

async function writeClassStudentsToSheet(className, students, updatedBy) {
  const ok = await ensureExtraSheetTabs();
  const sheets = getSheetsClient();
  if (!ok || !sheets || !config.homeworkSheetId) return false;
  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: config.homeworkSheetId,
      range: 'ClassStudents!A2:D10000'
    });
    const existing = (res.data.values || []).filter(r =>
      String(r[0] || '').trim().toLowerCase() !== className.toLowerCase()
    );
    const newRows = students.map(s => [className, s.rollNo, s.name, updatedBy]);
    const allRows = [
      ['Class', 'RollNo', 'StudentName', 'UpdatedBy'],
      ...existing,
      ...newRows
    ];
    await sheets.spreadsheets.values.clear({
      spreadsheetId: config.homeworkSheetId,
      range: 'ClassStudents!A1:D10000'
    });
    await sheets.spreadsheets.values.update({
      spreadsheetId: config.homeworkSheetId,
      range: 'ClassStudents!A1',
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: allRows }
    });
    return true;
  } catch (e) {
    console.warn('[Sheets] writeClassStudentsToSheet failed:', e.message);
    return false;
  }
}

async function saveClassStudents(sessionUser, payload = {}) {
  const profile = await resolveTeacherProfile(sessionUser);
  const className = normalizeExamClass(payload.className || '');
  const students = Array.isArray(payload.students)
    ? payload.students.map((st, idx) => ({
        ...st,
        rollNo: String(st.rollNo != null ? st.rollNo : (idx + 1)).trim(),
        name: String(st.name || '').trim(),
        section: String(st.section || 'A').trim(),
        studentId: String(st.studentId || st.admissionNumber || '')
      })).filter(st => st.name)
    : [];
  if (!className) return { status: 'error', message: 'Class name is required.' };
  const updatedBy = profile.teacherName || profile.username || '';
  const supaSaved = await writeClassStudentsToSupabase(className, students, updatedBy);
  const sheetSaved = await writeClassStudentsToSheet(className, students, updatedBy);
  let gasRes = null;
  if (!supaSaved && config.gasWebAppUrl) {
    try {
      gasRes = await callGasBridge('saveClassStudents', { className, students, updatedBy });
    } catch (_) {}
  }
  examinationCacheData = null;
  if (supaSaved || sheetSaved || (gasRes && gasRes.status === 'success')) {
    return {
      status: 'success',
      className,
      students,
      savedToSupabase: supaSaved,
      savedToSheet: sheetSaved,
      message: supaSaved ? `Saved ${students.length} student(s) for ${className} to Supabase!` : undefined
    };
  }
  return { status: 'error', message: (gasRes && gasRes.message) || 'Failed to save class students.' };
}

const COMP_SETTINGS_ID = '__COMP_SETTINGS__';
const DEFAULT_MAX_COMP_SLOTS = 5;

function normalizeMaxCompSlots(val) {
  const n = parseInt(val, 10);
  if (!Number.isFinite(n) || n < 1) return DEFAULT_MAX_COMP_SLOTS;
  return Math.min(50, n);
}

function normalizeCompSlotPair(val, fallback = null) {
  if (typeof val === 'number' || typeof val === 'string') {
    const n = normalizeMaxCompSlots(val);
    return { Individual: n, Group: n };
  }
  const obj = val && typeof val === 'object' ? val : {};
  const fb = (fallback && typeof fallback === 'object') ? fallback : {};
  return {
    Individual: normalizeMaxCompSlots(obj.Individual != null ? obj.Individual : (fb.Individual != null ? fb.Individual : DEFAULT_MAX_COMP_SLOTS)),
    Group: normalizeMaxCompSlots(obj.Group != null ? obj.Group : (fb.Group != null ? fb.Group : DEFAULT_MAX_COMP_SLOTS))
  };
}

function normalizeMaxCompSlotsByCat(val, fallback = null) {
  const fb = fallback && typeof fallback === 'object' ? fallback : {};
  const obj = val && typeof val === 'object' ? val : {};
  return {
    Cultural: normalizeCompSlotPair(obj.Cultural != null ? obj.Cultural : fb.Cultural, fb.Cultural),
    Sports: normalizeCompSlotPair(obj.Sports != null ? obj.Sports : fb.Sports, fb.Sports)
  };
}

function readCompetitionsStore() {
  try {
    if (fs.existsSync(COMPETITIONS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(COMPETITIONS_FILE, 'utf8'));
      if (parsed && Array.isArray(parsed.achievements)) {
        const legacyMax = parsed.maxSlotsPerCategory != null ? normalizeMaxCompSlots(parsed.maxSlotsPerCategory) : DEFAULT_MAX_COMP_SLOTS;
        return {
          achievements: parsed.achievements.filter(a => a && a.id !== COMP_SETTINGS_ID),
          maxSlotsByCategory: normalizeMaxCompSlotsByCat(parsed.maxSlotsByCategory, { Cultural: legacyMax, Sports: legacyMax })
        };
      }
    }
  } catch (_) {}
  return {
    achievements: [],
    maxSlotsByCategory: {
      Cultural: { Individual: DEFAULT_MAX_COMP_SLOTS, Group: DEFAULT_MAX_COMP_SLOTS },
      Sports: { Individual: DEFAULT_MAX_COMP_SLOTS, Group: DEFAULT_MAX_COMP_SLOTS }
    }
  };
}

function writeCompetitionsStore(store) {
  try {
    const prev = readCompetitionsStore();
    const maxSlotsByCategory = store.maxSlotsByCategory
      ? normalizeMaxCompSlotsByCat(store.maxSlotsByCategory, prev.maxSlotsByCategory)
      : prev.maxSlotsByCategory;
    fs.writeFileSync(COMPETITIONS_FILE, JSON.stringify({
      achievements: (store.achievements || []).filter(a => a && a.id !== COMP_SETTINGS_ID),
      maxSlotsByCategory
    }, null, 2));
  } catch (e) {
    console.warn('[Competitions] Write failed:', e.message);
  }
}

async function readCompetitionsFromSupabase() {
  if (!isSupabaseSecretChatConfigured()) return null;
  try {
    const rows = await supabaseSecretChatRequest('GET', 'competition_achievements?select=*&order=created_at.desc');
    if (!Array.isArray(rows)) return null;
    let maxSlotsByCategory = null;
    const achievements = [];
    rows.forEach(r => {
      if (String(r.id || '') === COMP_SETTINGS_ID) {
        let parsedPrize = null;
        try {
          if (r.prize && String(r.prize).trim().startsWith('{')) {
            parsedPrize = JSON.parse(r.prize);
          }
        } catch (_) {}
        const single = normalizeMaxCompSlots(r.points);
        maxSlotsByCategory = normalizeMaxCompSlotsByCat(parsedPrize, { Cultural: single, Sports: single });
        return;
      }
      const rawSub = String(r.sub_category || '');
      const hasGrpPrefix = rawSub.startsWith('[Group] ');
      const evType = r.event_type ? (String(r.event_type) === 'Group' ? 'Group' : 'Individual') : (hasGrpPrefix ? 'Group' : 'Individual');
      achievements.push({
        id: String(r.id || ''),
        className: String(r.class_name || ''),
        section: String(r.section || 'A'),
        studentName: String(r.student_name || ''),
        rollNo: String(r.roll_no || ''),
        category: String(r.category || 'Cultural'),
        eventType: evType,
        subCategory: hasGrpPrefix ? rawSub.slice(8) : rawSub,
        competitionName: String(r.competition_name || ''),
        prize: String(r.prize || ''),
        points: Number(r.points) || 0,
        date: String(r.event_date || ''),
        venue: String(r.venue || ''),
        createdBy: String(r.created_by || ''),
        createdAt: String(r.created_at || '')
      });
    });
    return { achievements, maxSlotsByCategory };
  } catch (e) {
    console.warn('[Supabase] readCompetitionsFromSupabase failed:', e.message);
    return null;
  }
}

async function insertCompetitionsToSupabase(items) {
  if (!isSupabaseSecretChatConfigured() || !Array.isArray(items) || items.length === 0) {
    return { ok: false, error: 'Supabase not configured' };
  }
  try {
    const payload = items.map(a => ({
      id: a.id,
      class_name: a.className || '',
      section: a.section || 'A',
      student_name: a.studentName || '',
      roll_no: a.rollNo || '',
      category: a.category || 'Cultural',
      event_type: a.eventType || 'Individual',
      sub_category: a.subCategory || '',
      competition_name: a.competitionName || '',
      prize: a.prize || '',
      points: Number(a.points) || 0,
      event_date: a.date || '',
      venue: a.venue || '',
      created_by: a.createdBy || '',
      created_at: a.createdAt || new Date().toISOString()
    }));
    try {
      await supabaseSecretChatRequest('POST', 'competition_achievements', payload, {
        Prefer: 'resolution=merge-duplicates,return=minimal'
      });
    } catch (colErr) {
      if (String(colErr.message || '').includes('event_type')) {
        const fallbackPayload = items.map(a => ({
          id: a.id,
          class_name: a.className || '',
          section: a.section || 'A',
          student_name: a.studentName || '',
          roll_no: a.rollNo || '',
          category: a.category || 'Cultural',
          sub_category: (a.eventType === 'Group' ? '[Group] ' : '') + (a.subCategory || ''),
          competition_name: a.competitionName || '',
          prize: a.prize || '',
          points: Number(a.points) || 0,
          event_date: a.date || '',
          venue: a.venue || '',
          created_by: a.createdBy || '',
          created_at: a.createdAt || new Date().toISOString()
        }));
        await supabaseSecretChatRequest('POST', 'competition_achievements', fallbackPayload, {
          Prefer: 'resolution=merge-duplicates,return=minimal'
        });
      } else {
        throw colErr;
      }
    }
    return { ok: true };
  } catch (e) {
    console.warn('[Supabase] insertCompetitionsToSupabase failed:', e.message);
    return { ok: false, error: e.message || 'Supabase insert failed' };
  }
}

async function deleteCompetitionFromSupabase(id) {
  if (!isSupabaseSecretChatConfigured()) return { ok: false };
  try {
    await supabaseSecretChatRequest('DELETE', `competition_achievements?id=eq.${encodeURIComponent(id)}`);
    return { ok: true };
  } catch (e) {
    console.warn('[Supabase] deleteCompetitionFromSupabase failed:', e.message);
    return { ok: false, error: e.message };
  }
}

async function readCompetitionsFromSheet() {
  const ok = await ensureExtraSheetTabs();
  const sheets = getSheetsClient();
  if (!ok || !sheets || !config.homeworkSheetId) return null;
  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: config.homeworkSheetId,
      range: 'Competitions!A2:N10000'
    });
    const rows = res.data.values || [];
    return rows
      .filter(r => r[0] && r[3])
      .map(r => ({
        id: String(r[0] || ''),
        className: String(r[1] || ''),
        section: String(r[2] || 'A'),
        studentName: String(r[3] || ''),
        rollNo: String(r[4] || ''),
        category: String(r[5] || 'Cultural'),
        subCategory: String(r[6] || ''),
        competitionName: String(r[7] || ''),
        prize: String(r[8] || ''),
        points: Number(r[9]) || 0,
        date: String(r[10] || ''),
        venue: String(r[11] || ''),
        createdBy: String(r[12] || ''),
        createdAt: String(r[13] || '')
      }));
  } catch (e) {
    console.warn('[Sheets] readCompetitionsFromSheet failed:', e.message);
    return null;
  }
}

async function writeCompetitionsToSheet(achievements) {
  writeCompetitionsStore({ achievements });
  const ok = await ensureExtraSheetTabs();
  const sheets = getSheetsClient();
  if (!ok || !sheets || !config.homeworkSheetId) {
    return { ok: false, error: 'Google Sheets client or Sheet ID not configured.' };
  }
  try {
    const headers = ['ID', 'Class', 'Section', 'StudentName', 'RollNo', 'Category', 'SubCategory', 'CompetitionName', 'Prize', 'Points', 'Date', 'Venue', 'CreatedBy', 'CreatedAt'];
    const rows = (achievements || []).map(a => [
      a.id || '', a.className || '', a.section || '', a.studentName || '', a.rollNo || '',
      a.category || '', a.subCategory || '', a.competitionName || '', a.prize || '',
      Number(a.points) || 0, a.date || '', a.venue || '', a.createdBy || '', a.createdAt || ''
    ]);
    await sheets.spreadsheets.values.clear({
      spreadsheetId: config.homeworkSheetId,
      range: 'Competitions!A1:N10000'
    });
    await sheets.spreadsheets.values.update({
      spreadsheetId: config.homeworkSheetId,
      range: 'Competitions!A1',
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [headers, ...rows] }
    });
    return { ok: true };
  } catch (e) {
    console.warn('[Sheets] writeCompetitionsToSheet failed:', e.message);
    return { ok: false, error: e.message || 'Sheets write failed' };
  }
}

function getPrizePoints(prize) {
  const p = String(prize || '').toLowerCase();
  if (p.includes('gold') || p === '1' || p === '1st') return 5;
  if (p.includes('silver') || p === '2' || p === '2nd') return 3;
  if (p.includes('bronze') || p === '3' || p === '3rd') return 1;
  return 0;
}

function normalizePrizeLabel(prize) {
  const p = String(prize || '').toLowerCase();
  if (p.includes('gold') || p === '1' || p === '1st') return 'Gold';
  if (p.includes('silver') || p === '2' || p === '2nd') return 'Silver';
  if (p.includes('bronze') || p === '3' || p === '3rd') return 'Bronze';
  return '';
}

async function getCompetitionsData(sessionUser) {
  const profile = await resolveTeacherProfile(sessionUser);
  const supaRes = await readCompetitionsFromSupabase();
  const supaAch = supaRes ? supaRes.achievements : null;
  const sheetAch = await readCompetitionsFromSheet();
  const localStore = readCompetitionsStore();
  const localAch = localStore.achievements || [];
  const maxSlotsByCategory = (supaRes && supaRes.maxSlotsByCategory)
    ? supaRes.maxSlotsByCategory
    : localStore.maxSlotsByCategory;
  let mergedAch = [];
  if (Array.isArray(supaAch) && supaAch.length > 0) {
    mergedAch = supaAch;
    writeCompetitionsStore({ achievements: mergedAch, maxSlotsByCategory });
  } else if (Array.isArray(sheetAch) && sheetAch.length > 0) {
    mergedAch = sheetAch;
    writeCompetitionsStore({ achievements: mergedAch, maxSlotsByCategory });
  } else {
    mergedAch = localAch;
  }
  const store = { achievements: mergedAch };
  let classes = [...DEFAULT_CLASSES];
  let classStudents = {};
  let classStrengths = {};
  try {
    const ex = await getExaminationData(sessionUser);
    if (ex && ex.status === 'success') {
      if (Array.isArray(ex.classes) && ex.classes.length > 0) classes = ex.classes;
      if (ex.classStudents && typeof ex.classStudents === 'object') classStudents = { ...ex.classStudents };
    }
  } catch (_) {}
  try {
    const supaStudents = await readClassStudentsFromSupabase();
    if (supaStudents && typeof supaStudents === 'object') {
      classStudents = supaStudents;
    } else {
      const sheetStudents = await readClassStudentsFromSheet();
      if (sheetStudents && typeof sheetStudents === 'object') {
        Object.entries(sheetStudents).forEach(([k, v]) => {
          if (Array.isArray(v) && v.length > 0) classStudents[k] = v;
        });
      }
    }
  } catch (_) {}
  try {
    if (config.gasWebAppUrl) {
      const bundle = await callGasBridge('getHomeworkBundle');
      if (bundle && bundle.status === 'success' && Array.isArray(bundle.classStrengths)) {
        bundle.classStrengths.forEach(r => {
          if (r && r.className) classStrengths[r.className] = Number(r.totalStrength) || 0;
        });
      }
    }
  } catch (_) {}
  const normalizedCtClasses = uniqueList((profile.classTeacherOf || []).map(normalizeExamClass));
  const normalizedAssignedClasses = uniqueList((profile.assignedClasses || []).map(normalizeExamClass));
  const teacherAllowedClasses = profile.isAdmin
    ? null
    : (normalizedCtClasses.length > 0 ? normalizedCtClasses : normalizedAssignedClasses);
  const allowedLower = teacherAllowedClasses
    ? new Set(teacherAllowedClasses.map(c => c.toLowerCase()))
    : null;

  if (allowedLower) {
    classes = teacherAllowedClasses.length > 0 ? teacherAllowedClasses : [];
    mergedAch = mergedAch.filter(a => allowedLower.has(normalizeExamClass(a.className || '').toLowerCase()));
    const filteredStudents = {};
    Object.entries(classStudents).forEach(([k, v]) => {
      if (allowedLower.has(normalizeExamClass(k).toLowerCase())) filteredStudents[k] = v;
    });
    classStudents = filteredStudents;
  }

  return {
    status: 'success',
    achievements: mergedAch || [],
    maxSlotsByCategory,
    classes,
    classStudents,
    classStrengths,
    profile: {
      username: profile.username,
      teacherName: profile.teacherName,
      isAdmin: !!profile.isAdmin,
      classTeacherOf: normalizedCtClasses
    }
  };
}

async function saveBulkCompetitions(sessionUser, payload = {}) {
  const profile = await resolveTeacherProfile(sessionUser);
  const className = normalizeExamClass(payload.className || '');
  const category = String(payload.category || '').trim() === 'Sports' ? 'Sports' : 'Cultural';
  const eventType = String(payload.eventType || '').trim() === 'Group' ? 'Group' : 'Individual';
  const subCategory = String(payload.subCategory || '').trim();
  const competitionName = String(payload.competitionName || subCategory || '').trim();
  const date = normalizeDateStr(payload.date || todayIso());
  const venue = String(payload.venue || '').trim();
  const entries = Array.isArray(payload.entries) ? payload.entries : [];

  if (!className) return { status: 'error', message: 'Please select a Class.' };
  if (!profile.isAdmin) {
    const normalizedCt = uniqueList((profile.classTeacherOf || []).map(normalizeExamClass));
    const normalizedAssigned = uniqueList((profile.assignedClasses || []).map(normalizeExamClass));
    const allowed = normalizedCt.length > 0 ? normalizedCt : normalizedAssigned;
    if (!allowed.some(c => c.toLowerCase() === className.toLowerCase())) {
      return { status: 'error', message: `You can only enter achievements for your assigned class (${allowed.join(', ') || 'none'}).` };
    }
  }
  if (!competitionName) return { status: 'error', message: 'Please enter a Competition Name.' };
  if (entries.length === 0) return { status: 'error', message: 'Please select at least one prize.' };

  const supaRes = await readCompetitionsFromSupabase();
  const supaAch = supaRes ? supaRes.achievements : null;
  const sheetAch = await readCompetitionsFromSheet();
  const localStore = readCompetitionsStore();
  const localAch = localStore.achievements || [];
  const maxSlotsByCategory = (supaRes && supaRes.maxSlotsByCategory)
    ? supaRes.maxSlotsByCategory
    : localStore.maxSlotsByCategory;
  const catPair = (maxSlotsByCategory && maxSlotsByCategory[category]) || {};
  const maxSlots = (typeof catPair === 'object' ? catPair[eventType] : catPair) || DEFAULT_MAX_COMP_SLOTS;
  const existing = (Array.isArray(supaAch) && supaAch.length > 0)
    ? supaAch
    : ((Array.isArray(sheetAch) && sheetAch.length > 0) ? sheetAch : localAch);
  const added = [];
  const skipped = [];

  entries.forEach(item => {
    const studentName = String(item.studentName || '').trim();
    const rollNo = String(item.rollNo || '').trim();
    const section = String(item.section || payload.section || 'A').trim();
    const prize = normalizePrizeLabel(item.prize);
    if (!studentName || !prize) return;

    const currentCatCount = existing.filter(a =>
      String(a.className || '').toLowerCase() === className.toLowerCase() &&
      String(a.studentName || '').toLowerCase() === studentName.toLowerCase() &&
      String(a.category || '') === category &&
      (String(a.eventType || 'Individual') === eventType)
    ).length + added.filter(a =>
      String(a.studentName || '').toLowerCase() === studentName.toLowerCase() &&
      String(a.category || '') === category &&
      (String(a.eventType || 'Individual') === eventType)
    ).length;

    if (currentCatCount >= maxSlots) {
      skipped.push(studentName);
      return;
    }

    added.push({
      id: `comp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      className,
      section,
      studentName,
      rollNo,
      category,
      eventType,
      subCategory: subCategory || competitionName,
      competitionName,
      prize,
      points: getPrizePoints(prize),
      date,
      venue,
      createdBy: profile.teacherName || profile.username || '',
      createdAt: new Date().toISOString()
    });
  });

  const updatedList = [...added, ...existing];
  const supaWrite = await insertCompetitionsToSupabase(added);
  const sheetWrite = await writeCompetitionsToSheet(updatedList);
  const savedToSupabase = !!(supaWrite && supaWrite.ok);
  const savedToSheet = !!(sheetWrite && sheetWrite.ok);
  const savedToCloud = savedToSupabase || savedToSheet;
  const storageLabel = savedToSupabase ? 'Supabase' : (savedToSheet ? 'Google Sheet' : '');

  return {
    status: 'success',
    addedCount: added.length,
    skipped,
    savedToSupabase,
    savedToSheet,
    savedToCloud,
    sheetError: (!savedToCloud && ((supaWrite && supaWrite.error) || (sheetWrite && sheetWrite.error))) || '',
    achievements: updatedList,
    message: skipped.length > 0
      ? `Saved ${added.length} achievement(s)${storageLabel ? ' to ' + storageLabel : ''}. Skipped ${skipped.length} student(s) (max ${maxSlots} per category).`
      : `Saved ${added.length} achievement(s)${storageLabel ? ' to ' + storageLabel : ''}!`
  };
}

async function saveCompetitionSettings(sessionUser, payload = {}) {
  const profile = await resolveTeacherProfile(sessionUser);
  if (!profile.isAdmin) {
    return { status: 'error', message: 'Only Admin can change the maximum slot limits.' };
  }
  const store = readCompetitionsStore();
  const incoming = payload.maxSlotsByCategory && typeof payload.maxSlotsByCategory === 'object'
    ? payload.maxSlotsByCategory
    : {
        Cultural: {
          Individual: payload.culturalIndividualSlots != null ? payload.culturalIndividualSlots : payload.culturalMaxSlots,
          Group: payload.culturalGroupSlots != null ? payload.culturalGroupSlots : payload.culturalMaxSlots
        },
        Sports: {
          Individual: payload.sportsIndividualSlots != null ? payload.sportsIndividualSlots : payload.sportsMaxSlots,
          Group: payload.sportsGroupSlots != null ? payload.sportsGroupSlots : payload.sportsMaxSlots
        }
      };
  const maxSlotsByCategory = normalizeMaxCompSlotsByCat(incoming, store.maxSlotsByCategory);
  writeCompetitionsStore({ achievements: store.achievements || [], maxSlotsByCategory });

  let savedToSupabase = false;
  if (isSupabaseSecretChatConfigured()) {
    try {
      await supabaseSecretChatRequest('POST', 'competition_achievements', [{
        id: COMP_SETTINGS_ID,
        class_name: '',
        section: '',
        student_name: 'SETTINGS',
        roll_no: '',
        category: 'Settings',
        sub_category: 'max_slots',
        competition_name: 'Max Slots By Category',
        prize: JSON.stringify(maxSlotsByCategory),
        points: maxSlotsByCategory.Cultural.Individual,
        event_date: '',
        venue: '',
        created_by: profile.teacherName || profile.username || '',
        created_at: new Date().toISOString()
      }], {
        Prefer: 'resolution=merge-duplicates,return=minimal'
      });
      savedToSupabase = true;
    } catch (e) {
      console.warn('[Supabase] saveCompetitionSettings failed:', e.message);
    }
  }

  return {
    status: 'success',
    maxSlotsByCategory,
    savedToSupabase,
    message: `Slot limits updated (Cultural Ind: ${maxSlotsByCategory.Cultural.Individual}, Grp: ${maxSlotsByCategory.Cultural.Group} | Sports Ind: ${maxSlotsByCategory.Sports.Individual}, Grp: ${maxSlotsByCategory.Sports.Group})${savedToSupabase ? ' & saved to Supabase' : ''}.`
  };
}

async function deleteCompetitionEntry(sessionUser, id) {
  await resolveTeacherProfile(sessionUser);
  const supaRes = await readCompetitionsFromSupabase();
  const supaAch = supaRes ? supaRes.achievements : null;
  const sheetAch = await readCompetitionsFromSheet();
  const list = (Array.isArray(supaAch) && supaAch.length > 0)
    ? supaAch
    : (sheetAch !== null ? sheetAch : (readCompetitionsStore().achievements || []));
  const filtered = list.filter(a => String(a.id) !== String(id));
  if (filtered.length === list.length) {
    return { status: 'error', message: 'Achievement record not found.' };
  }
  await deleteCompetitionFromSupabase(id);
  await writeCompetitionsToSheet(filtered);
  return { status: 'success', achievements: filtered };
}

let secretChatAllowedCache = null;
let secretChatAllowedCacheAt = 0;
// In-memory unread & seen trackers
const secretChatPendingUnread = new Map();
// receiverLower -> Set<messageId> already viewed in UI (stays in DB until receiver replies)
const secretChatSeenIds = new Map();

function markSecretChatUnread(senderUsername, receiverUsername) {
  const s = String(senderUsername || '').trim().toLowerCase();
  const r = String(receiverUsername || '').trim().toLowerCase();
  if (!s || !r || s === r) return;
  if (!secretChatPendingUnread.has(r)) secretChatPendingUnread.set(r, new Set());
  secretChatPendingUnread.get(r).add(s);
}

function clearSecretChatUnreadFor(receiverUsername, senderUsername) {
  const r = String(receiverUsername || '').trim().toLowerCase();
  const s = String(senderUsername || '').trim().toLowerCase();
  if (!r || !secretChatPendingUnread.has(r)) return;
  if (!s) {
    secretChatPendingUnread.delete(r);
  } else {
    secretChatPendingUnread.get(r).delete(s);
    if (secretChatPendingUnread.get(r).size === 0) secretChatPendingUnread.delete(r);
  }
}

function markSecretChatIdsSeen(receiverUsername, ids = []) {
  const r = String(receiverUsername || '').trim().toLowerCase();
  if (!r || !Array.isArray(ids) || ids.length === 0) return;
  if (!secretChatSeenIds.has(r)) secretChatSeenIds.set(r, new Set());
  const set = secretChatSeenIds.get(r);
  ids.forEach(id => {
    if (id) set.add(String(id));
  });
  if (set.size > 1000) {
    const arr = Array.from(set).slice(-500);
    secretChatSeenIds.set(r, new Set(arr));
  }
}

function isSecretChatMsgSeen(receiverUsername, msgId) {
  const r = String(receiverUsername || '').trim().toLowerCase();
  const set = secretChatSeenIds.get(r);
  return !!(set && msgId && set.has(String(msgId)));
}

function isSuperAdminSessionUser(sessionUser) {
  const detailsLower = String((sessionUser && sessionUser.details) || '').trim().toLowerCase();
  return detailsLower === 'super admin' || detailsLower === 'superadmin' || detailsLower === 'super administrator';
}

function isSupabaseSecretChatConfigured() {
  return !!(config.supabaseUrl && config.supabaseServiceRoleKey);
}

async function supabaseSecretChatRequest(method, pathWithQuery, body = null, extraHeaders = {}) {
  if (!isSupabaseSecretChatConfigured()) return null;
  const fetchFn = typeof fetch === 'function' ? fetch : require('undici').fetch;
  const url = `${config.supabaseUrl}/rest/v1/${pathWithQuery}`;
  const headers = {
    apikey: config.supabaseServiceRoleKey,
    ...extraHeaders
  };
  if (String(config.supabaseServiceRoleKey).startsWith('eyJ')) {
    headers.Authorization = `Bearer ${config.supabaseServiceRoleKey}`;
  }
  const opts = { method, headers };
  if (body !== null && body !== undefined) {
    headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetchFn(url, opts);
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Supabase ${method} ${pathWithQuery} failed (${res.status}): ${text.slice(0, 200)}`);
  }
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (e) {
    return null;
  }
}

function formatSupabaseTimeIst(isoOrDate) {
  const d = isoOrDate ? new Date(isoOrDate) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).toUpperCase();
}

const SECRET_CHAT_BUCKET = 'secret-chat-media';
let secretChatBucketReady = false;

async function ensureSecretChatBucket() {
  if (secretChatBucketReady || !isSupabaseSecretChatConfigured()) return;
  const fetchFn = typeof fetch === 'function' ? fetch : require('undici').fetch;
  const headers = {
    apikey: config.supabaseServiceRoleKey,
    Authorization: `Bearer ${config.supabaseServiceRoleKey}`,
    'Content-Type': 'application/json'
  };
  const listRes = await fetchFn(`${config.supabaseUrl}/storage/v1/bucket/${SECRET_CHAT_BUCKET}`, { headers });
  if (listRes.ok) {
    secretChatBucketReady = true;
    return;
  }
  const createRes = await fetchFn(`${config.supabaseUrl}/storage/v1/bucket`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ id: SECRET_CHAT_BUCKET, name: SECRET_CHAT_BUCKET, public: false })
  });
  if (createRes.ok || createRes.status === 409) {
    secretChatBucketReady = true;
    return;
  }
  const errTxt = await createRes.text().catch(() => '');
  throw new Error(`Supabase bucket setup failed (${createRes.status}): ${errTxt.slice(0, 160)}`);
}

async function uploadSecretChatMediaToSupabase(objectPath, buffer, mimeType) {
  await ensureSecretChatBucket();
  const fetchFn = typeof fetch === 'function' ? fetch : require('undici').fetch;
  const safePath = objectPath.split('/').map(encodeURIComponent).join('/');
  const res = await fetchFn(`${config.supabaseUrl}/storage/v1/object/${SECRET_CHAT_BUCKET}/${safePath}`, {
    method: 'POST',
    headers: {
      apikey: config.supabaseServiceRoleKey,
      Authorization: `Bearer ${config.supabaseServiceRoleKey}`,
      'Content-Type': mimeType || 'application/octet-stream',
      'x-upsert': 'true'
    },
    body: buffer
  });
  if (!res.ok) {
    const errTxt = await res.text().catch(() => '');
    throw new Error(`Supabase media upload failed (${res.status}): ${errTxt.slice(0, 160)}`);
  }
  return objectPath;
}

async function deleteSecretChatMediaPaths(paths = []) {
  if (!isSupabaseSecretChatConfigured() || !Array.isArray(paths) || paths.length === 0) return;
  const fetchFn = typeof fetch === 'function' ? fetch : require('undici').fetch;
  const cleanPaths = paths.map(p => String(p || '').trim()).filter(Boolean);
  if (cleanPaths.length === 0) return;
  await fetchFn(`${config.supabaseUrl}/storage/v1/object/${SECRET_CHAT_BUCKET}`, {
    method: 'DELETE',
    headers: {
      apikey: config.supabaseServiceRoleKey,
      Authorization: `Bearer ${config.supabaseServiceRoleKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ prefixes: cleanPaths })
  }).catch(() => {});
}

function normalizeReplyTo(raw) {
  if (!raw) return null;
  let obj = raw;
  if (typeof raw === 'string') {
    try { obj = JSON.parse(raw); } catch (e) { return null; }
  }
  if (!obj || typeof obj !== 'object') return null;
  const senderName = String(obj.senderName || '').trim();
  const text = String(obj.text || '').trim();
  const mediaType = obj.mediaType === 'video' ? 'video' : (obj.mediaType === 'audio' ? 'audio' : (obj.mediaType === 'image' ? 'image' : ''));
  const id = String(obj.id || '').trim();
  if (!senderName && !text && !mediaType) return null;
  return { id, senderName, text: text.slice(0, 140), mediaType };
}

function encodeSecretChatMediaText(caption, mediaType, mediaPath, fileName, replyTo = null) {
  const mt = mediaType === 'video' ? 'video' : (mediaType === 'audio' ? 'audio' : 'image');
  const payload = {
    __scMedia: 1,
    text: String(caption || '').trim(),
    mediaType: mt,
    mediaPath: String(mediaPath || ''),
    fileName: String(fileName || '')
  };
  if (replyTo) payload.replyTo = replyTo;
  return JSON.stringify(payload);
}

function decodeSecretChatTextPayload(rawText) {
  const s = String(rawText || '');
  if (s.startsWith('{"__scMedia":') || s.startsWith('{"__scWrap":')) {
    try {
      const obj = JSON.parse(s);
      if (obj && (obj.__scMedia === 1 || obj.__scWrap === 1)) {
        const hiddenFor = Array.isArray(obj.hiddenFor)
          ? obj.hiddenFor.map(u => String(u || '').trim().toLowerCase()).filter(Boolean)
          : [];
        const mt = obj.mediaType === 'video' ? 'video' : (obj.mediaType === 'audio' ? 'audio' : 'image');
        return {
          text: String(obj.text || ''),
          mediaType: obj.mediaPath ? mt : '',
          mediaPath: String(obj.mediaPath || ''),
          mediaUrl: obj.mediaPath ? `/api/secret-chat/media?path=${encodeURIComponent(obj.mediaPath)}` : '',
          fileName: String(obj.fileName || ''),
          replyTo: normalizeReplyTo(obj.replyTo),
          hiddenFor
        };
      }
    } catch (e) {}
  }
  return { text: s, mediaType: '', mediaPath: '', mediaUrl: '', fileName: '', replyTo: null, hiddenFor: [] };
}

function encodeSecretChatPayloadWithHidden(decoded, hiddenFor) {
  if (decoded.mediaPath) {
    const p = {
      __scMedia: 1,
      text: decoded.text || '',
      mediaType: decoded.mediaType || 'image',
      mediaPath: decoded.mediaPath,
      fileName: decoded.fileName || '',
      hiddenFor
    };
    if (decoded.replyTo) p.replyTo = decoded.replyTo;
    return JSON.stringify(p);
  }
  const p = {
    __scWrap: 1,
    text: decoded.text || '',
    hiddenFor
  };
  if (decoded.replyTo) p.replyTo = decoded.replyTo;
  return JSON.stringify(p);
}

async function hideAllMessagesInRoomForUser(roomKey, meLower) {
  if (isSupabaseSecretChatConfigured()) {
    const rows = await supabaseSecretChatRequest(
      'GET',
      `secret_chat_messages?room_key=eq.${encodeURIComponent(roomKey)}&select=id,sender_username,receiver_username,text`
    ).catch(() => []);
    if (!Array.isArray(rows) || rows.length === 0) return;

    const idsToDelete = [];
    const mediaPathsToDelete = [];
    for (const r of rows) {
      const decoded = decodeSecretChatTextPayload(r.text);
      const hiddenSet = new Set(decoded.hiddenFor || []);
      hiddenSet.add(meLower);
      const senderLow = String(r.sender_username || '').trim().toLowerCase();
      const receiverLow = String(r.receiver_username || '').trim().toLowerCase();
      if (senderLow && receiverLow && hiddenSet.has(senderLow) && hiddenSet.has(receiverLow)) {
        idsToDelete.push(r.id);
        if (decoded.mediaPath) mediaPathsToDelete.push(decoded.mediaPath);
      } else {
        const nextText = encodeSecretChatPayloadWithHidden(decoded, Array.from(hiddenSet));
        await supabaseSecretChatRequest(
          'PATCH',
          `secret_chat_messages?id=eq.${encodeURIComponent(r.id)}`,
          { text: nextText },
          { Prefer: 'return=minimal' }
        ).catch(() => {});
      }
    }
    if (mediaPathsToDelete.length > 0) {
      await deleteSecretChatMediaPaths(mediaPathsToDelete);
    }
    if (idsToDelete.length > 0) {
      const inList = idsToDelete.map(id => `"${String(id).replace(/"/g, '')}"`).join(',');
      await supabaseSecretChatRequest('DELETE', `secret_chat_messages?id=in.(${encodeURIComponent(inList)})`).catch(() => {});
    }
    return;
  }
  const fb = readFallbackData();
  if (Array.isArray(fb.secretChatMessages)) {
    fb.secretChatMessages = fb.secretChatMessages.map(m => {
      if (String(m.roomKey || '').toLowerCase() === roomKey) {
        const hs = new Set(Array.isArray(m.hiddenFor) ? m.hiddenFor : []);
        hs.add(meLower);
        return { ...m, hiddenFor: Array.from(hs) };
      }
      return m;
    });
    writeFallbackData(fb);
  }
}

async function getSecretChatMediaSignedUrl(sessionUser, objectPath) {
  if (!(await hasSecretChatAccess(sessionUser))) {
    return { status: 'error', message: 'Secret Chat is not enabled for your account.' };
  }
  if (!isSupabaseSecretChatConfigured()) {
    return { status: 'error', message: 'Supabase is not configured.' };
  }
  const cleanPath = String(objectPath || '').trim().replace(/^\/+/, '');
  if (!cleanPath || cleanPath.includes('..')) {
    return { status: 'error', message: 'Invalid media path.' };
  }
  const meLower = String((sessionUser && sessionUser.username) || '').trim().toLowerCase();
  const roomPart = cleanPath.split('/')[0] || '';
  const members = roomPart.toLowerCase().split('__');
  if (!meLower || !members.includes(meLower)) {
    return { status: 'error', message: 'Access denied to this media.' };
  }
  const fetchFn = typeof fetch === 'function' ? fetch : require('undici').fetch;
  const safePath = cleanPath.split('/').map(encodeURIComponent).join('/');
  const res = await fetchFn(`${config.supabaseUrl}/storage/v1/object/sign/${SECRET_CHAT_BUCKET}/${safePath}`, {
    method: 'POST',
    headers: {
      apikey: config.supabaseServiceRoleKey,
      Authorization: `Bearer ${config.supabaseServiceRoleKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ expiresIn: 300 })
  });
  if (!res.ok) {
    return { status: 'error', message: 'Media not found or expired.' };
  }
  const data = await res.json();
  const signedRel = data && (data.signedURL || data.signedUrl);
  if (!signedRel) return { status: 'error', message: 'Could not generate media URL.' };
  const signedUrl = signedRel.startsWith('http') ? signedRel : `${config.supabaseUrl}/storage/v1${signedRel}`;
  return { status: 'success', signedUrl };
}

async function getSecretChatAllowedUsers() {
  if (secretChatAllowedCache && (Date.now() - secretChatAllowedCacheAt) < 60000) {
    return secretChatAllowedCache;
  }
  if (isSupabaseSecretChatConfigured()) {
    try {
      const rows = await supabaseSecretChatRequest('GET', 'secret_chat_access?select=username');
      if (Array.isArray(rows)) {
        secretChatAllowedCache = rows.map(r => String(r.username || '').trim().toLowerCase()).filter(Boolean);
        secretChatAllowedCacheAt = Date.now();
        return secretChatAllowedCache;
      }
    } catch (err) {
      console.warn('Supabase getSecretChatAllowedUsers error:', err.message);
    }
  }
  if (config.gasWebAppUrl) {
    const res = await callGasBridge('getSecretChatAccess');
    if (res && res.status === 'success' && Array.isArray(res.allowedUsers)) {
      secretChatAllowedCache = res.allowedUsers.map(u => String(u || '').trim().toLowerCase()).filter(Boolean);
      secretChatAllowedCacheAt = Date.now();
      return secretChatAllowedCache;
    }
  }
  const fb = readFallbackData();
  if (Array.isArray(fb.secretChatAllowedUsers)) {
    secretChatAllowedCache = fb.secretChatAllowedUsers.map(u => String(u || '').trim().toLowerCase()).filter(Boolean);
    secretChatAllowedCacheAt = Date.now();
    return secretChatAllowedCache;
  }
  return secretChatAllowedCache || [];
}

async function hasSecretChatAccess(sessionUser) {
  if (!sessionUser || !sessionUser.username) return false;
  if (isSuperAdminSessionUser(sessionUser)) return true;
  const allowed = await getSecretChatAllowedUsers();
  return allowed.includes(String(sessionUser.username).trim().toLowerCase());
}

async function getSecretChatAccessConfig(sessionUser) {
  if (!isSuperAdminSessionUser(sessionUser)) {
    return { status: 'error', message: 'Only Super Admin can manage Secret Chat access.' };
  }
  const allowedUsers = await getSecretChatAllowedUsers();
  let usersList = [];
  if (config.gasWebAppUrl) {
    const bundle = await callGasBridge('getHomeworkBundle');
    if (bundle && Array.isArray(bundle.usersList)) usersList = bundle.usersList;
  }
  const seen = new Set();
  const users = [];
  usersList.forEach(u => {
    const uname = String(u.username || '').trim();
    const low = uname.toLowerCase();
    if (!uname || seen.has(low)) return;
    seen.add(low);
    users.push({
      username: uname,
      fullName: u.fullName || uname,
      designation: u.designation || '',
      allowed: allowedUsers.includes(low)
    });
  });
  users.sort((a, b) => a.fullName.localeCompare(b.fullName));
  return { status: 'success', allowedUsers, users };
}

async function saveSecretChatAccessConfig(sessionUser, payload = {}) {
  if (!isSuperAdminSessionUser(sessionUser)) {
    return { status: 'error', message: 'Only Super Admin can assign Secret Chat access.' };
  }
  const list = Array.isArray(payload.allowedUsers) ? payload.allowedUsers : [];
  const clean = Array.from(new Set(list.map(u => String(u || '').trim().toLowerCase()).filter(Boolean)));
  const fb = readFallbackData();
  fb.secretChatAllowedUsers = clean;
  writeFallbackData(fb);

  if (isSupabaseSecretChatConfigured()) {
    try {
      await supabaseSecretChatRequest('DELETE', 'secret_chat_access?username=neq.__never__');
      if (clean.length > 0) {
        await supabaseSecretChatRequest('POST', 'secret_chat_access', clean.map(username => ({ username })), {
          Prefer: 'return=minimal'
        });
      }
      secretChatAllowedCache = clean;
      secretChatAllowedCacheAt = Date.now();
      return { status: 'success', allowedUsers: secretChatAllowedCache };
    } catch (err) {
      console.warn('Supabase saveSecretChatAccessConfig error:', err.message);
      return { status: 'error', message: 'Supabase access save failed: ' + err.message };
    }
  }

  const res = await callGasBridge('saveSecretChatAccess', { allowedUsers: clean });
  secretChatAllowedCache = (res && res.status === 'success' && Array.isArray(res.allowedUsers)) ? res.allowedUsers : clean;
  secretChatAllowedCacheAt = Date.now();
  return { status: 'success', allowedUsers: secretChatAllowedCache };
}

async function getSecretChatPeers(sessionUser) {
  const allowedSelf = await hasSecretChatAccess(sessionUser);
  if (!allowedSelf) {
    return { status: 'error', message: 'Secret Chat is not enabled for your account.' };
  }
  const allowedList = await getSecretChatAllowedUsers();
  const me = String((sessionUser && sessionUser.username) || '').trim().toLowerCase();
  let usersList = [];
  if (config.gasWebAppUrl) {
    const bundle = await callGasBridge('getHomeworkBundle');
    if (bundle && Array.isArray(bundle.usersList)) {
      usersList = bundle.usersList;
    }
  }
  const unreadSenders = new Set(secretChatPendingUnread.get(me) || []);
  if (isSupabaseSecretChatConfigured()) {
    try {
      const rows = await supabaseSecretChatRequest('GET', `secret_chat_messages?receiver_username=ilike.${encodeURIComponent(me)}&select=id,sender_username`);
      if (Array.isArray(rows)) {
        rows.forEach(r => {
          if (isSecretChatMsgSeen(me, r.id)) return;
          const s = String(r.sender_username || '').trim().toLowerCase();
          if (s) unreadSenders.add(s);
        });
      }
    } catch (err) {
      console.warn('Supabase getSecretChatPeers unread error:', err.message);
    }
  } else {
    const fb = readFallbackData();
    const fbMsgs = Array.isArray(fb.secretChatMessages) ? fb.secretChatMessages : [];
    fbMsgs.forEach(m => {
      if (String(m.receiverUsername || '').trim().toLowerCase() === me && !isSecretChatMsgSeen(me, m.id)) {
        const s = String(m.senderUsername || '').trim().toLowerCase();
        if (s) unreadSenders.add(s);
      }
    });
  }
  const seen = new Set();
  const peers = [];
  usersList.forEach(u => {
    const uname = String(u.username || '').trim();
    const low = uname.toLowerCase();
    if (!uname || low === me || seen.has(low)) return;
    const desigLower = String(u.designation || '').trim().toLowerCase();
    const isSuper = desigLower === 'super admin' || desigLower === 'superadmin' || desigLower === 'super administrator';
    if (!isSuper && !allowedList.includes(low)) return;
    seen.add(low);
    peers.push({
      username: uname,
      fullName: u.fullName || uname,
      designation: u.designation || '',
      hasUnread: unreadSenders.has(low)
    });
  });
  peers.sort((a, b) => (b.hasUnread ? 1 : 0) - (a.hasUnread ? 1 : 0) || a.fullName.localeCompare(b.fullName));
  return { status: 'success', peers };
}

function buildSecretRoomKey(a, b) {
  return [String(a || '').trim().toLowerCase(), String(b || '').trim().toLowerCase()].sort().join('__');
}

async function getSecretChatUnreadStatus(sessionUser) {
  if (!(await hasSecretChatAccess(sessionUser))) {
    return { status: 'success', unreadCount: 0, senders: [] };
  }
  const me = String((sessionUser && sessionUser.username) || '').trim().toLowerCase();
  if (!me) return { status: 'success', unreadCount: 0, senders: [] };
  if (isSupabaseSecretChatConfigured()) {
    try {
      const rows = await supabaseSecretChatRequest('GET', `secret_chat_messages?receiver_username=ilike.${encodeURIComponent(me)}&select=id,sender_username`);
      if (Array.isArray(rows)) {
        const unseen = rows.filter(r => !isSecretChatMsgSeen(me, r.id));
        const senderSet = new Set(unseen.map(r => String(r.sender_username || '').trim().toLowerCase()).filter(Boolean));
        return { status: 'success', unreadCount: unseen.length, senders: Array.from(senderSet) };
      }
    } catch (err) {
      console.warn('Supabase getSecretChatUnreadStatus error:', err.message);
    }
  }
  const fb = readFallbackData();
  const fbMsgs = Array.isArray(fb.secretChatMessages) ? fb.secretChatMessages : [];
  let unreadCount = 0;
  const senderSet = new Set(secretChatPendingUnread.get(me) || []);
  fbMsgs.forEach(m => {
    if (String(m.receiverUsername || '').trim().toLowerCase() === me && !isSecretChatMsgSeen(me, m.id)) {
      unreadCount++;
      const s = String(m.senderUsername || '').trim().toLowerCase();
      if (s) senderSet.add(s);
    }
  });
  unreadCount = Math.max(unreadCount, senderSet.size);
  return { status: 'success', unreadCount, senders: Array.from(senderSet) };
}

async function getSecretChatRoomTheme(sessionUser, peerUsername) {
  const me = String((sessionUser && sessionUser.username) || '').trim();
  const peer = String(peerUsername || '').trim();
  if (!me || !peer) return { bg: 'default', opacity: 0.76, bgImageUrl: '' };
  const roomKey = buildSecretRoomKey(me, peer);
  const themeId = `THEME__${roomKey}`;
  if (isSupabaseSecretChatConfigured()) {
    try {
      const rows = await supabaseSecretChatRequest('GET', `secret_chat_messages?id=eq.${encodeURIComponent(themeId)}&select=text`);
      if (Array.isArray(rows) && rows[0] && rows[0].text) {
        const parsed = JSON.parse(rows[0].text);
        const bgImagePath = String(parsed.bgImagePath || '');
        return {
          bg: String(parsed.bg || 'default'),
          opacity: Math.min(0.96, Math.max(0.25, Number(parsed.opacity) || 0.76)),
          bgImagePath,
          bgImageUrl: bgImagePath ? `/api/secret-chat/media?path=${encodeURIComponent(bgImagePath)}` : ''
        };
      }
    } catch (e) {}
  }
  const fb = readFallbackData();
  if (fb.secretChatThemes && fb.secretChatThemes[roomKey]) {
    const t = fb.secretChatThemes[roomKey];
    const bgImagePath = String(t.bgImagePath || '');
    return {
      bg: String(t.bg || 'default'),
      opacity: Math.min(0.96, Math.max(0.25, Number(t.opacity) || 0.76)),
      bgImagePath,
      bgImageUrl: bgImagePath ? `/api/secret-chat/media?path=${encodeURIComponent(bgImagePath)}` : ''
    };
  }
  return { bg: 'default', opacity: 0.76, bgImagePath: '', bgImageUrl: '' };
}

async function saveSecretChatRoomTheme(sessionUser, peerUsername, payload = {}) {
  if (!(await hasSecretChatAccess(sessionUser))) {
    return { status: 'error', message: 'Secret Chat is not enabled for your account.' };
  }
  const me = String((sessionUser && sessionUser.username) || '').trim();
  const peer = String(peerUsername || '').trim();
  if (!me || !peer) return { status: 'error', message: 'Peer is required.' };
  const roomKey = buildSecretRoomKey(me, peer);
  const prev = await getSecretChatRoomTheme(sessionUser, peer);
  const bgImagePath = payload.clearBgImage ? '' : (payload.bgImagePath !== undefined ? String(payload.bgImagePath || '') : (prev.bgImagePath || ''));
  if ((payload.clearBgImage || (payload.bgImagePath && payload.bgImagePath !== prev.bgImagePath)) && prev.bgImagePath) {
    await deleteSecretChatMediaPaths([prev.bgImagePath]);
  }
  const theme = {
    bg: String(payload.bg || prev.bg || 'default').slice(0, 32),
    opacity: Math.min(0.96, Math.max(0.25, Number(payload.opacity || prev.opacity) || 0.76)),
    bgImagePath
  };
  const fb = readFallbackData();
  fb.secretChatThemes = fb.secretChatThemes || {};
  fb.secretChatThemes[roomKey] = theme;
  writeFallbackData(fb);

  if (isSupabaseSecretChatConfigured()) {
    try {
      const themeId = `THEME__${roomKey}`;
      await supabaseSecretChatRequest(
        'POST',
        'secret_chat_messages',
        {
          id: themeId,
          room_key: `__theme__${roomKey}`,
          sender_username: '__theme__',
          sender_name: '__theme__',
          receiver_username: '__theme__',
          receiver_name: '__theme__',
          text: JSON.stringify(theme)
        },
        { Prefer: 'resolution=merge-duplicates,return=minimal' }
      );
    } catch (err) {
      console.warn('Supabase saveSecretChatRoomTheme error:', err.message);
    }
  }
  return {
    status: 'success',
    theme: {
      ...theme,
      bgImageUrl: bgImagePath ? `/api/secret-chat/media?path=${encodeURIComponent(bgImagePath)}` : ''
    }
  };
}

async function saveSecretChatRoomThemeImage(sessionUser, peerUsername, file = null) {
  if (!(await hasSecretChatAccess(sessionUser))) {
    return { status: 'error', message: 'Secret Chat is not enabled for your account.' };
  }
  if (!isSupabaseSecretChatConfigured()) {
    return { status: 'error', message: 'Supabase must be configured for background images.' };
  }
  const me = String((sessionUser && sessionUser.username) || '').trim();
  const peer = String(peerUsername || '').trim();
  const hasFileData = !!(file && (file.buffer || (file.path && fs.existsSync(file.path))));
  if (!me || !peer || !hasFileData) {
    return { status: 'error', message: 'Peer and image file are required.' };
  }
  const roomKey = buildSecretRoomKey(me, peer);
  const extMatch = String(file.originalname || '').match(/\.([a-zA-Z0-9]{1,8})$/);
  const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
  const objectPath = `${roomKey}/bg_${Date.now()}.${ext}`;
  try {
    const fileBuffer = file.buffer || fs.readFileSync(file.path);
    await uploadSecretChatMediaToSupabase(objectPath, fileBuffer, file.mimetype || 'image/jpeg');
    return await saveSecretChatRoomTheme(sessionUser, peer, { bgImagePath: objectPath });
  } catch (err) {
    return { status: 'error', message: 'Background upload failed: ' + err.message };
  } finally {
    if (file && file.path && fs.existsSync(file.path)) {
      try { fs.unlinkSync(file.path); } catch (e) {}
    }
  }
}

async function getSecretChatMessages(sessionUser, peerUsername) {
  if (!(await hasSecretChatAccess(sessionUser))) {
    return { status: 'error', message: 'Secret Chat is not enabled for your account.', messages: [] };
  }
  const me = String((sessionUser && sessionUser.username) || '').trim();
  const peer = String(peerUsername || '').trim();
  if (!me || !peer || me.toLowerCase() === peer.toLowerCase()) {
    return { status: 'success', messages: [] };
  }
  const roomKey = buildSecretRoomKey(me, peer);
  const meLower = me.toLowerCase();

  if (isSupabaseSecretChatConfigured()) {
    try {
      const rows = await supabaseSecretChatRequest(
        'GET',
        `secret_chat_messages?room_key=eq.${encodeURIComponent(roomKey)}&order=created_at.asc&limit=150&select=id,sender_username,sender_name,receiver_username,receiver_name,text,created_at`
      );
      const list = Array.isArray(rows) ? rows : [];
      const seenIds = [];
      const messages = [];
      for (const r of list) {
        const decoded = decodeSecretChatTextPayload(r.text);
        if (decoded.hiddenFor && decoded.hiddenFor.includes(meLower)) continue;
        if (String(r.receiver_username || '').trim().toLowerCase() === meLower && r.id) {
          seenIds.push(r.id);
        }
        messages.push({
          id: r.id,
          senderUsername: r.sender_username,
          senderName: r.sender_name,
          receiverUsername: r.receiver_username,
          receiverName: r.receiver_name,
          text: decoded.text,
          mediaType: decoded.mediaType,
          mediaUrl: decoded.mediaUrl,
          fileName: decoded.fileName,
          replyTo: decoded.replyTo || null,
          createdAt: formatSupabaseTimeIst(r.created_at)
        });
      }
      markSecretChatIdsSeen(me, seenIds);
      clearSecretChatUnreadFor(me, peer);
      const theme = await getSecretChatRoomTheme(sessionUser, peer);
      return { status: 'success', messages, theme, deletedCount: 0 };
    } catch (err) {
      console.warn('Supabase getSecretChatMessages error:', err.message);
      return { status: 'error', message: 'Failed to load messages from Supabase.', messages: [] };
    }
  }

  if (config.gasWebAppUrl) {
    const res = await callGasBridge('getSecretChatMessages', { me, peer });
    if (res && res.status === 'success') {
      const seenIds = (res.messages || []).filter(m => String(m.receiverUsername || '').trim().toLowerCase() === meLower).map(m => m.id);
      markSecretChatIdsSeen(me, seenIds);
      clearSecretChatUnreadFor(me, peer);
      return res;
    }
  }

  // Fallback local storage (stays visible until receiver replies)
  const fb = readFallbackData();
  const all = Array.isArray(fb.secretChatMessages) ? fb.secretChatMessages : [];
  const messages = [];
  const seenIds = [];
  for (const m of all) {
    if (String(m.roomKey || '').toLowerCase() !== roomKey) continue;
    if (Array.isArray(m.hiddenFor) && m.hiddenFor.includes(meLower)) continue;
    messages.push({
      id: m.id,
      senderUsername: m.senderUsername,
      senderName: m.senderName,
      receiverUsername: m.receiverUsername,
      receiverName: m.receiverName,
      text: m.text,
      createdAt: m.createdAt
    });
    if (String(m.receiverUsername || '').trim().toLowerCase() === meLower) {
      seenIds.push(m.id);
    }
  }
  markSecretChatIdsSeen(me, seenIds);
  clearSecretChatUnreadFor(me, peer);
  const theme = await getSecretChatRoomTheme(sessionUser, peer);
  return { status: 'success', messages: messages.slice(-150), theme, deletedCount: 0 };
}

async function sendSecretChatMessage(sessionUser, payload = {}) {
  if (!(await hasSecretChatAccess(sessionUser))) {
    return { status: 'error', message: 'Secret Chat is not enabled for your account.' };
  }
  const me = String((sessionUser && sessionUser.username) || '').trim();
  const myName = String((sessionUser && (sessionUser.fullName || sessionUser.username)) || me).trim();
  const peer = String(payload.peer || '').trim();
  const peerName = String(payload.peerName || peer).trim();
  const text = String(payload.text || '').trim();
  if (!me || !peer || me.toLowerCase() === peer.toLowerCase() || !text) {
    return { status: 'error', message: 'Recipient and message text are required.' };
  }
  const roomKey = buildSecretRoomKey(me, peer);
  const meLower = me.toLowerCase();

  const autoDeleteAfterReply = payload.autoDeleteAfterReply === true || payload.autoDeleteAfterReply === 'true';
  const replyTo = normalizeReplyTo(payload.replyTo);
  const storedText = replyTo ? JSON.stringify({ __scWrap: 1, text, replyTo }) : text;

  if (isSupabaseSecretChatConfigured()) {
    try {
      // One-sided erase: hide all previous messages in this room ONLY for the user who enabled Auto-Del
      if (autoDeleteAfterReply) {
        await hideAllMessagesInRoomForUser(roomKey, meLower);
      }
      const id = `SC-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const inserted = await supabaseSecretChatRequest(
        'POST',
        'secret_chat_messages',
        {
          id,
          room_key: roomKey,
          sender_username: me,
          sender_name: myName,
          receiver_username: peer,
          receiver_name: peerName,
          text: storedText
        },
        { Prefer: 'return=representation' }
      );
      const row = Array.isArray(inserted) && inserted[0] ? inserted[0] : null;
      clearSecretChatUnreadFor(me, peer);
      markSecretChatUnread(me, peer);
      return {
        status: 'success',
        repliedCleared: autoDeleteAfterReply,
        message: {
          id,
          senderUsername: me,
          senderName: myName,
          receiverUsername: peer,
          receiverName: peerName,
          text,
          replyTo,
          createdAt: formatSupabaseTimeIst(row && row.created_at)
        }
      };
    } catch (err) {
      console.warn('Supabase sendSecretChatMessage error:', err.message);
      return { status: 'error', message: 'Failed to send message via Supabase.' };
    }
  }

  if (config.gasWebAppUrl) {
    const res = await callGasBridge('sendSecretChatMessage', {
      senderUsername: me,
      senderName: myName,
      receiverUsername: peer,
      receiverName: peerName,
      text
    });
    if (res && res.status === 'success') {
      clearSecretChatUnreadFor(me, peer);
      markSecretChatUnread(me, peer);
      return res;
    }
  }

  // Fallback local storage: delete messages sent to me before saving reply
  const now = new Date();
  const createdAt = now.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).toUpperCase();
  const msgObj = {
    id: `SC-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    roomKey,
    senderUsername: me,
    senderName: myName,
    receiverUsername: peer,
    receiverName: peerName,
    text,
    createdAt
  };
  const fb = readFallbackData();
  const all = Array.isArray(fb.secretChatMessages) ? fb.secretChatMessages : [];
  const filtered = autoDeleteAfterReply
    ? all.map(m => {
        if (String(m.roomKey || '').toLowerCase() === roomKey) {
          const hs = new Set(Array.isArray(m.hiddenFor) ? m.hiddenFor : []);
          hs.add(meLower);
          return { ...m, hiddenFor: Array.from(hs) };
        }
        return m;
      })
    : all;
  filtered.push(msgObj);
  fb.secretChatMessages = filtered.slice(-500);
  writeFallbackData(fb);
  clearSecretChatUnreadFor(me, peer);
  markSecretChatUnread(me, peer);
  return { status: 'success', repliedCleared: autoDeleteAfterReply, message: msgObj };
}

async function sendSecretChatMedia(sessionUser, payload = {}, file = null) {
  if (!(await hasSecretChatAccess(sessionUser))) {
    return { status: 'error', message: 'Secret Chat is not enabled for your account.' };
  }
  if (!isSupabaseSecretChatConfigured()) {
    return { status: 'error', message: 'Supabase must be configured to send Secret Chat photos/videos (not saved in Google Sheets).' };
  }
  const me = String((sessionUser && sessionUser.username) || '').trim();
  const myName = String((sessionUser && (sessionUser.fullName || sessionUser.username)) || me).trim();
  const peer = String(payload.peer || '').trim();
  const peerName = String(payload.peerName || peer).trim();
  const caption = String(payload.caption || '').trim();
  const hasFileData = !!(file && (file.buffer || (file.path && fs.existsSync(file.path))));
  if (!me || !peer || me.toLowerCase() === peer.toLowerCase() || !hasFileData) {
    return { status: 'error', message: 'Recipient and photo/video file are required.' };
  }

  let mime = String(file.mimetype || '').toLowerCase();
  const extMatch = String(file.originalname || '').match(/\.([a-zA-Z0-9]{1,8})$/);
  const extLower = extMatch ? extMatch[1].toLowerCase() : '';
  const videoExts = new Set(['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi', '3gp', '3gpp', 'wmv', 'flv', 'mpeg', 'mpg']);
  const imageExts = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'heic', 'heif']);
  const audioExts = new Set(['ogg', 'oga', 'opus', 'mp3', 'm4a', 'wav', 'aac']);
  let mediaType = '';
  if (mime.startsWith('audio/') || (audioExts.has(extLower) && !mime.startsWith('video/'))) {
    mediaType = 'audio';
    if (!mime.startsWith('audio/')) mime = extLower === 'mp3' ? 'audio/mpeg' : (extLower === 'm4a' ? 'audio/mp4' : 'audio/webm');
  } else if (mime.startsWith('video/') || videoExts.has(extLower)) {
    mediaType = 'video';
    if (!mime.startsWith('video/')) mime = extLower === 'webm' ? 'video/webm' : (extLower === 'mov' ? 'video/quicktime' : 'video/mp4');
  } else if (mime.startsWith('image/') || imageExts.has(extLower)) {
    mediaType = 'image';
    if (!mime.startsWith('image/')) mime = extLower === 'png' ? 'image/png' : 'image/jpeg';
  }
  if (!mediaType) {
    if (file.path && fs.existsSync(file.path)) { try { fs.unlinkSync(file.path); } catch (e) {} }
    return { status: 'error', message: 'Only image, video, and voice note files are supported.' };
  }

  const fileSize = Number(file.size || (file.buffer ? file.buffer.length : 0));
  if (fileSize > 50 * 1024 * 1024) {
    if (file.path && fs.existsSync(file.path)) { try { fs.unlinkSync(file.path); } catch (e) {} }
    return { status: 'error', message: 'Video/photo is larger than 50MB. Please send a smaller or shorter clip.' };
  }

  const roomKey = buildSecretRoomKey(me, peer);
  const meLower = me.toLowerCase();
  const ext = extLower || (mediaType === 'video' ? 'mp4' : 'jpg');
  const id = `SC-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const objectPath = `${roomKey}/${id}.${ext}`;

  const autoDeleteAfterReply = payload.autoDeleteAfterReply === true || payload.autoDeleteAfterReply === 'true';
  const replyTo = normalizeReplyTo(payload.replyTo);

  try {
    const fileBuffer = file.buffer || fs.readFileSync(file.path);
    await uploadSecretChatMediaToSupabase(objectPath, fileBuffer, mime);
    if (autoDeleteAfterReply) {
      await hideAllMessagesInRoomForUser(roomKey, meLower);
    }
    const encodedText = encodeSecretChatMediaText(caption, mediaType, objectPath, file.originalname || `${mediaType}.${ext}`, replyTo);
    const inserted = await supabaseSecretChatRequest(
      'POST',
      'secret_chat_messages',
      {
        id,
        room_key: roomKey,
        sender_username: me,
        sender_name: myName,
        receiver_username: peer,
        receiver_name: peerName,
        text: encodedText
      },
      { Prefer: 'return=representation' }
    );
    const row = Array.isArray(inserted) && inserted[0] ? inserted[0] : null;
    clearSecretChatUnreadFor(me, peer);
    markSecretChatUnread(me, peer);
    return {
      status: 'success',
      repliedCleared: autoDeleteAfterReply,
      message: {
        id,
        senderUsername: me,
        senderName: myName,
        receiverUsername: peer,
        receiverName: peerName,
        text: caption,
        mediaType,
        mediaUrl: `/api/secret-chat/media?path=${encodeURIComponent(objectPath)}`,
        fileName: file.originalname || `${mediaType}.${ext}`,
        replyTo,
        createdAt: formatSupabaseTimeIst(row && row.created_at)
      }
    };
  } catch (err) {
    console.warn('Supabase sendSecretChatMedia error:', err.message);
    return { status: 'error', message: 'Failed to send media via Supabase: ' + err.message };
  } finally {
    if (file && file.path && fs.existsSync(file.path)) {
      try { fs.unlinkSync(file.path); } catch (e) {}
    }
  }
}

async function deleteSelectedSecretChatMessages(sessionUser, peerUsername, ids = []) {
  if (!(await hasSecretChatAccess(sessionUser))) {
    return { status: 'error', message: 'Secret Chat is not enabled for your account.', deletedIds: [] };
  }
  const me = String((sessionUser && sessionUser.username) || '').trim();
  const peer = String(peerUsername || '').trim();
  const cleanIds = Array.isArray(ids) ? Array.from(new Set(ids.map(x => String(x || '').trim()).filter(Boolean))) : [];
  if (!me || !peer || cleanIds.length === 0) {
    return { status: 'success', deletedIds: [] };
  }
  const roomKey = buildSecretRoomKey(me, peer);

  if (isSupabaseSecretChatConfigured()) {
    try {
      const inList = cleanIds.map(id => `"${id.replace(/"/g, '')}"`).join(',');
      const rows = await supabaseSecretChatRequest(
        'GET',
        `secret_chat_messages?room_key=eq.${encodeURIComponent(roomKey)}&id=in.(${encodeURIComponent(inList)})&select=id,text`
      ).catch(() => []);
      if (Array.isArray(rows) && rows.length > 0) {
        const mediaPaths = rows.map(r => decodeSecretChatTextPayload(r.text).mediaPath).filter(Boolean);
        if (mediaPaths.length > 0) await deleteSecretChatMediaPaths(mediaPaths);
      }
      await supabaseSecretChatRequest(
        'DELETE',
        `secret_chat_messages?room_key=eq.${encodeURIComponent(roomKey)}&id=in.(${encodeURIComponent(inList)})`
      );
      return { status: 'success', deletedIds: cleanIds };
    } catch (err) {
      console.warn('Supabase deleteSelectedSecretChatMessages error:', err.message);
      return { status: 'error', message: 'Failed to delete selected messages.', deletedIds: [] };
    }
  }

  const fb = readFallbackData();
  if (Array.isArray(fb.secretChatMessages)) {
    const idSet = new Set(cleanIds);
    fb.secretChatMessages = fb.secretChatMessages.filter(m => !(String(m.roomKey || '').toLowerCase() === roomKey && idSet.has(String(m.id || ''))));
    writeFallbackData(fb);
  }
  return { status: 'success', deletedIds: cleanIds };
}

async function clearSecretChat(sessionUser, peerUsername) {
  if (!(await hasSecretChatAccess(sessionUser))) {
    return { status: 'error', message: 'Secret Chat is not enabled for your account.' };
  }
  const me = String((sessionUser && sessionUser.username) || '').trim();
  const peer = String(peerUsername || '').trim();
  if (!me || !peer) return { status: 'success' };
  const roomKey = buildSecretRoomKey(me, peer);

  const fb = readFallbackData();
  if (Array.isArray(fb.secretChatMessages)) {
    fb.secretChatMessages = fb.secretChatMessages.filter(m => String(m.roomKey || '').toLowerCase() !== roomKey);
    writeFallbackData(fb);
  }
  clearSecretChatUnreadFor(me, peer);
  clearSecretChatUnreadFor(peer, me);

  if (isSupabaseSecretChatConfigured()) {
    try {
      const toDelete = await supabaseSecretChatRequest(
        'GET',
        `secret_chat_messages?room_key=eq.${encodeURIComponent(roomKey)}&select=text`
      ).catch(() => []);
      if (Array.isArray(toDelete) && toDelete.length > 0) {
        const mediaPaths = toDelete.map(r => decodeSecretChatTextPayload(r.text).mediaPath).filter(Boolean);
        if (mediaPaths.length > 0) await deleteSecretChatMediaPaths(mediaPaths);
      }
      await supabaseSecretChatRequest('DELETE', `secret_chat_messages?room_key=eq.${encodeURIComponent(roomKey)}`);
      return { status: 'success' };
    } catch (err) {
      console.warn('Supabase clearSecretChat error:', err.message);
      return { status: 'error', message: 'Failed to clear chat in Supabase.' };
    }
  }

  if (config.gasWebAppUrl) {
    const res = await callGasBridge('clearSecretChat', { me, peer });
    if (res && res.status === 'success') return res;
  }
  return { status: 'success' };
}

/* ==========================================================================
   WEBAUTHN CREDENTIALS DATABASE (GOOGLE SHEETS + LOCAL FALLBACK CACHE)
   ========================================================================== */
const WEBAUTHN_SHEET_TAB = 'WebAuthnCredentials';
const WEBAUTHN_SHEET_HEADERS = [
  'CredentialID',
  'Username',
  'FullName',
  'PublicKeySpki',
  'Alg',
  'SignCount',
  'DeviceLabel',
  'CreatedAt',
  'LastUsedAt',
  'UpdatedAt'
];
const WEBAUTHN_FALLBACK_FILE = path.join(__dirname, '..', 'data', 'webauthn_creds.json');
let webAuthnDbCache = null;
let webAuthnDbCacheAt = 0;
let webAuthnSheetEnsured = false;
let webAuthnSheetEnsurePromise = null;
const WEBAUTHN_CACHE_TTL_MS = 30000;

function readLocalWebAuthnFile() {
  try {
    if (fs.existsSync(WEBAUTHN_FALLBACK_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(WEBAUTHN_FALLBACK_FILE, 'utf8'));
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {}
  return [];
}

function writeLocalWebAuthnFile(creds) {
  try {
    const dir = path.dirname(WEBAUTHN_FALLBACK_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(WEBAUTHN_FALLBACK_FILE, JSON.stringify(creds || [], null, 2));
  } catch (e) {}
}

async function ensureWebAuthnSheet() {
  if (webAuthnSheetEnsured) return true;
  if (webAuthnSheetEnsurePromise) return webAuthnSheetEnsurePromise;

  webAuthnSheetEnsurePromise = (async () => {
    const sheets = getSheetsClient();
    const spreadsheetId = config.usersSheetId || config.homeworkSheetId;
    if (!sheets || !spreadsheetId) return false;
    try {
      const ss = await sheets.spreadsheets.get({ spreadsheetId });
      const exists = (ss.data.sheets || []).some(s => s.properties && s.properties.title === WEBAUTHN_SHEET_TAB);
      if (!exists) {
        await sheets.spreadsheets.batchUpdate({
          spreadsheetId,
          requestBody: {
            requests: [{ addSheet: { properties: { title: WEBAUTHN_SHEET_TAB } } }]
          }
        });
      }
      const existing = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `${WEBAUTHN_SHEET_TAB}!A1:J1`
      });
      const firstRow = (existing.data.values && existing.data.values[0]) || [];
      if (firstRow.length === 0) {
        await sheets.spreadsheets.values.update({
          spreadsheetId,
          range: `${WEBAUTHN_SHEET_TAB}!A1`,
          valueInputOption: 'USER_ENTERED',
          requestBody: { values: [WEBAUTHN_SHEET_HEADERS] }
        });
      }
      webAuthnSheetEnsured = true;
      return true;
    } catch (err) {
      console.warn('ensureWebAuthnSheet failed:', err.message);
      return false;
    } finally {
      webAuthnSheetEnsurePromise = null;
    }
  })();

  return webAuthnSheetEnsurePromise;
}

async function loadWebAuthnCredsFromDb(forceRefresh = false) {
  if (!forceRefresh && Array.isArray(webAuthnDbCache) && (Date.now() - webAuthnDbCacheAt) < WEBAUTHN_CACHE_TTL_MS) {
    return webAuthnDbCache;
  }

  if (isSupabaseSecretChatConfigured()) {
    try {
      const rows = await supabaseSecretChatRequest('GET', 'webauthn_credentials?select=*');
      if (Array.isArray(rows)) {
        const creds = rows
          .filter(r => r && r.credential_id && r.username && r.public_key_spki)
          .map(r => ({
            credentialId: String(r.credential_id).trim(),
            username: String(r.username).trim(),
            fullName: String(r.full_name || r.username).trim(),
            publicKeySpki: String(r.public_key_spki).trim(),
            alg: Number(r.alg) || -7,
            signCount: Number(r.sign_count) || 0,
            deviceLabel: String(r.device_label || 'This Device').trim(),
            createdAt: String(r.created_at || '').trim(),
            lastUsedAt: String(r.last_used_at || '').trim(),
            updatedAt: String(r.updated_at || '').trim()
          }));
        webAuthnDbCache = creds;
        webAuthnDbCacheAt = Date.now();
        writeLocalWebAuthnFile(creds);
        return creds;
      }
    } catch (err) {
      console.warn('Supabase loadWebAuthnCredsFromDb fallback:', err.message);
    }
  }

  const sheets = getSheetsClient();
  const spreadsheetId = config.usersSheetId || config.homeworkSheetId;
  if (sheets && spreadsheetId) {
    try {
      const ok = await ensureWebAuthnSheet();
      if (ok) {
        const res = await sheets.spreadsheets.values.get({
          spreadsheetId,
          range: `${WEBAUTHN_SHEET_TAB}!A2:J`
        });
        const rows = (res.data && res.data.values) || [];
        const creds = rows
          .filter(r => r && r[0] && r[1] && r[3])
          .map(r => ({
            credentialId: String(r[0]).trim(),
            username: String(r[1]).trim(),
            fullName: String(r[2] || r[1]).trim(),
            publicKeySpki: String(r[3]).trim(),
            alg: Number(r[4]) || -7,
            signCount: Number(r[5]) || 0,
            deviceLabel: String(r[6] || 'This Device').trim(),
            createdAt: String(r[7] || '').trim(),
            lastUsedAt: String(r[8] || '').trim(),
            updatedAt: String(r[9] || '').trim()
          }));
        webAuthnDbCache = creds;
        webAuthnDbCacheAt = Date.now();
        writeLocalWebAuthnFile(creds);
        return creds;
      }
    } catch (err) {
      console.warn('loadWebAuthnCredsFromDb error:', err.message);
    }
  }
  const local = readLocalWebAuthnFile();
  webAuthnDbCache = local;
  webAuthnDbCacheAt = Date.now();
  return local;
}

async function saveWebAuthnCredsToDb(creds) {
  const list = Array.isArray(creds) ? creds : [];
  const prevIds = Array.isArray(webAuthnDbCache) ? webAuthnDbCache.map(c => c.credentialId).filter(Boolean) : [];
  webAuthnDbCache = list;
  webAuthnDbCacheAt = Date.now();
  writeLocalWebAuthnFile(list);

  if (isSupabaseSecretChatConfigured()) {
    try {
      const nowIso = new Date().toISOString();
      const currentIds = new Set(list.map(c => c.credentialId).filter(Boolean));
      const removedIds = prevIds.filter(id => !currentIds.has(id));
      for (const remId of removedIds) {
        await supabaseSecretChatRequest(
          'DELETE',
          `webauthn_credentials?credential_id=eq.${encodeURIComponent(remId)}`
        );
      }
      if (list.length > 0) {
        const payload = list.map(c => ({
          credential_id: String(c.credentialId || ''),
          username: String(c.username || ''),
          full_name: String(c.fullName || c.username || ''),
          public_key_spki: String(c.publicKeySpki || ''),
          alg: Number(c.alg) || -7,
          sign_count: Number(c.signCount) || 0,
          device_label: String(c.deviceLabel || 'This Device'),
          created_at: c.createdAt || nowIso,
          last_used_at: c.lastUsedAt || null,
          updated_at: c.updatedAt || nowIso
        }));
        await supabaseSecretChatRequest(
          'POST',
          'webauthn_credentials?on_conflict=credential_id',
          payload,
          { Prefer: 'resolution=merge-duplicates,return=minimal' }
        );
      }
      return true;
    } catch (err) {
      console.warn('Supabase saveWebAuthnCredsToDb fallback:', err.message);
    }
  }

  const sheets = getSheetsClient();
  const spreadsheetId = config.usersSheetId || config.homeworkSheetId;
  if (!sheets || !spreadsheetId) return true;
  try {
    const ok = await ensureWebAuthnSheet();
    if (!ok) return false;
    const rows = list.map(c => [
      String(c.credentialId || ''),
      String(c.username || ''),
      String(c.fullName || c.username || ''),
      String(c.publicKeySpki || ''),
      Number(c.alg) || -7,
      Number(c.signCount) || 0,
      String(c.deviceLabel || 'This Device'),
      String(c.createdAt || ''),
      String(c.lastUsedAt || ''),
      String(c.updatedAt || new Date().toISOString())
    ]);
    await sheets.spreadsheets.values.clear({
      spreadsheetId,
      range: `${WEBAUTHN_SHEET_TAB}!A1:J`
    });
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `${WEBAUTHN_SHEET_TAB}!A1`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [WEBAUTHN_SHEET_HEADERS, ...rows] }
    });
    return true;
  } catch (err) {
    console.warn('saveWebAuthnCredsToDb error:', err.message);
    return false;
  }
}

async function syncWebAuthnUserInDb(oldUsername, newUsername, newFullName) {
  const oldLower = String(oldUsername || '').trim().toLowerCase();
  const nextUser = String(newUsername || oldUsername || '').trim();
  if (!oldLower || !nextUser) return;
  const creds = await loadWebAuthnCredsFromDb(true);
  let changed = false;
  const nowIso = new Date().toISOString();
  const updated = creds.map(c => {
    if (String(c.username || '').trim().toLowerCase() === oldLower) {
      changed = true;
      return {
        ...c,
        username: nextUser,
        fullName: newFullName ? String(newFullName).trim() : (c.fullName || nextUser),
        updatedAt: nowIso
      };
    }
    return c;
  });
  if (changed) {
    await saveWebAuthnCredsToDb(updated);
  }
}

async function deleteWebAuthnUserInDb(username) {
  const targetLower = String(username || '').trim().toLowerCase();
  if (!targetLower) return;
  const creds = await loadWebAuthnCredsFromDb(true);
  const next = creds.filter(c => String(c.username || '').trim().toLowerCase() !== targetLower);
  if (next.length !== creds.length) {
    await saveWebAuthnCredsToDb(next);
  }
}

module.exports = {
  ensureHomeworkSheets,
  resolveTeacherProfile,
  listHomework,
  getHomeworkHistory,
  saveHomework,
  deleteHomework,
  getConsolidatedHomework,
  generateHomeworkPdf,
  uploadHomeworkAttachment,
  markHomeworkSent,
  getDailyTrafficLights,
  getLiveTimetableData,
  saveBellTimings,
  saveAttendance,
  getAttendanceSummary,
  saveClassStrengths,
  getSubstitutionBoard,
  saveSubstitutions,
  deleteSubstitution,
  signSubstitutionPdfDate,
  getSubstitutionPdfData,
  getExaminationData,
  getCompetitionsData,
  saveBulkCompetitions,
  saveCompetitionSettings,
  deleteCompetitionEntry,
  saveExamPattern,
  deleteExamPattern,
  generateExamPatternPdf,
  getConsolidatedExamination,
  generateConsolidatedExamPdf,
  uploadExamQuestionPaper,
  markExamPaperPrinted,
  updateExamPaperPrintType,
  saveCustomQuestionType,
  saveGeneratedQuestionPaper,
  getGeneratedQuestionPaper,
  deleteGeneratedQuestionPaper,
  readNoticesFromSheet,
  writeNoticesToSheet,
  getLastNoticeSheetError,
  loadMetadata,
  saveClassStudents,
  addSingleStudentToSupabase,
  saveExamTimetable,
  getSecretChatPeers,
  getSecretChatUnreadStatus,
  getSecretChatMessages,
  saveSecretChatRoomTheme,
  saveSecretChatRoomThemeImage,
  sendSecretChatMessage,
  sendSecretChatMedia,
  getSecretChatMediaSignedUrl,
  deleteSelectedSecretChatMessages,
  clearSecretChat,
  hasSecretChatAccess,
  getSecretChatAccessConfig,
  saveSecretChatAccessConfig,
  isSupabaseSecretChatConfigured,
  loadWebAuthnCredsFromDb,
  saveWebAuthnCredsToDb,
  syncWebAuthnUserInDb,
  deleteWebAuthnUserInDb,
  callGasBridge,
  teachersMatch,
  timeToMinutes,
  BELL_SCHEDULE_WEEKDAY,
  BELL_SCHEDULE_SATURDAY,
  DEFAULT_CLASSES,
  normalizeDateStr,
  splitCsv,
  todayIso
};
