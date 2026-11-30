const webpush = require('web-push');
const config = require('./config');
const homeworkService = require('./homeworkService');

let vapidKeysPromise = null;
let cachedVapidKeys = null;
let schedulerTimer = null;

// In-memory deduplication for notifications sent today: key -> timestamp
const sentNotificationKeys = new Map();

function getIstNow() {
  const now = new Date();
  const istStr = now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
  const istDate = new Date(istStr);
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const dayName = days[istDate.getDay()];
  const yyyy = istDate.getFullYear();
  const mm = String(istDate.getMonth() + 1).padStart(2, '0');
  const dd = String(istDate.getDate()).padStart(2, '0');
  return {
    dateIso: `${yyyy}-${mm}-${dd}`,
    dayName,
    minutes: istDate.getHours() * 60 + istDate.getMinutes(),
    isSunday: istDate.getDay() === 0,
    isSaturday: istDate.getDay() === 6
  };
}

function pruneOldDedupeKeys(todayIso) {
  const prefix = `${todayIso}|`;
  for (const key of sentNotificationKeys.keys()) {
    if (!key.startsWith(prefix)) {
      sentNotificationKeys.delete(key);
    }
  }
}

async function ensureVapidKeys() {
  if (cachedVapidKeys) return cachedVapidKeys;
  if (vapidKeysPromise) return vapidKeysPromise;

  vapidKeysPromise = (async () => {
    const envPub = (process.env.VAPID_PUBLIC_KEY || '').trim();
    const envPriv = (process.env.VAPID_PRIVATE_KEY || '').trim();
    if (envPub && envPriv) {
      cachedVapidKeys = { publicKey: envPub, privateKey: envPriv };
    } else {
      if (config.gasWebAppUrl) {
        const gasRes = await homeworkService.callGasBridge('getVapidKeys');
        if (gasRes && gasRes.status === 'success' && gasRes.publicKey && gasRes.privateKey) {
          cachedVapidKeys = { publicKey: gasRes.publicKey, privateKey: gasRes.privateKey };
        }
      }
      if (!cachedVapidKeys) {
        cachedVapidKeys = webpush.generateVAPIDKeys();
        if (config.gasWebAppUrl) {
          await homeworkService.callGasBridge('saveVapidKeys', cachedVapidKeys);
        }
      }
    }

    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT || 'mailto:admin@successschoolindi.edu.in',
      cachedVapidKeys.publicKey,
      cachedVapidKeys.privateKey
    );
    return cachedVapidKeys;
  })();

  try {
    return await vapidKeysPromise;
  } finally {
    vapidKeysPromise = null;
  }
}

async function getPublicVapidKey() {
  const keys = await ensureVapidKeys();
  return keys.publicKey;
}

async function subscribeDevice(sessionUser, payload = {}) {
  const subscription = payload.subscription;
  if (!subscription || !subscription.endpoint) {
    return { status: 'error', message: 'Valid push subscription is required.' };
  }

  let usersList = [];
  if (config.gasWebAppUrl) {
    const bundle = await homeworkService.callGasBridge('getHomeworkBundle');
    if (bundle && Array.isArray(bundle.usersList)) {
      usersList = bundle.usersList;
    }
  }
  const profile = homeworkService.resolveTeacherProfile(sessionUser, usersList);
  const res = await homeworkService.callGasBridge('savePushSubscription', {
    deviceKey: String(payload.deviceKey || '').trim(),
    username: profile.username || (sessionUser && sessionUser.username) || '',
    teacherName: profile.teacherName || (sessionUser && (sessionUser.fullName || sessionUser.username)) || '',
    role: profile.isAdmin ? 'Admin' : (profile.isClassTeacher ? 'ClassTeacher' : 'Teacher'),
    classTeacher: (profile.classTeacherOf || []).join(', '),
    endpoint: String(subscription.endpoint).trim(),
    subscriptionJson: JSON.stringify(subscription),
    userAgent: String(payload.userAgent || '').slice(0, 200)
  });

  if (res && res.status === 'success') {
    return { status: 'success', message: 'Device mapped for notifications.', teacherName: profile.teacherName };
  }
  return { status: 'error', message: (res && res.message) || 'Failed to save device subscription.' };
}

async function unsubscribeDevice(payload = {}) {
  const res = await homeworkService.callGasBridge('removePushSubscription', {
    endpoint: String(payload.endpoint || '').trim(),
    deviceKey: String(payload.deviceKey || '').trim()
  });
  return res || { status: 'success' };
}

async function sendPushNotification(subRecord, notificationPayload) {
  try {
    await ensureVapidKeys();
    const sub = typeof subRecord.subscriptionJson === 'string'
      ? JSON.parse(subRecord.subscriptionJson)
      : subRecord.subscriptionJson;
    if (!sub || !sub.endpoint) return false;
    await webpush.sendNotification(sub, JSON.stringify(notificationPayload));
    return true;
  } catch (err) {
    if (err && (err.statusCode === 404 || err.statusCode === 410)) {
      await homeworkService.callGasBridge('removePushSubscription', {
        endpoint: subRecord.endpoint,
        deviceKey: subRecord.deviceKey
      }).catch(() => {});
    } else {
      console.warn('WebPush send error:', err.message);
    }
    return false;
  }
}

async function sendTestNotification(sessionUser) {
  const bundle = await homeworkService.callGasBridge('getHomeworkBundle');
  const subs = (bundle && Array.isArray(bundle.pushSubscriptions)) ? bundle.pushSubscriptions : [];
  const uname = String((sessionUser && sessionUser.username) || '').trim().toLowerCase();
  const matches = subs.filter(s => String(s.username || '').trim().toLowerCase() === uname);
  if (matches.length === 0) {
    return { status: 'error', message: 'No mapped device found for your login yet. Please enable alerts first.' };
  }
  let sentCount = 0;
  for (const sub of matches) {
    const ok = await sendPushNotification(sub, {
      title: '🔔 MySuccess Alerts Active',
      body: `Device mapped to ${sub.teacherName || sub.username}. You will receive 5-min period & 04:30 PM homework reminders.`,
      tag: `test-${uname}`,
      url: '/'
    });
    if (ok) sentCount++;
  }
  return { status: 'success', sentCount };
}

async function runNotificationCheck() {
  try {
    if (!config.gasWebAppUrl) return;
    const ist = getIstNow();
    if (ist.isSunday) return;

    pruneOldDedupeKeys(ist.dateIso);

    const bundle = await homeworkService.callGasBridge('getHomeworkBundle');
    if (!bundle || bundle.status !== 'success') return;

    const subscriptions = Array.isArray(bundle.pushSubscriptions) ? bundle.pushSubscriptions : [];
    if (subscriptions.length === 0) return;

    const dayType = ist.isSaturday ? 'Saturday' : 'Weekday';
    const defaultSchedule = ist.isSaturday ? homeworkService.BELL_SCHEDULE_SATURDAY : homeworkService.BELL_SCHEDULE_WEEKDAY;
    const timetableRows = bundle.timetable || [];
    const bellTimingsRows = bundle.bellTimings || [];
    const substitutionsRows = (bundle.substitutions || []).map(s => ({
      ...s,
      date: homeworkService.normalizeDateStr(s.date)
    }));
    const homeworkRows = (bundle.homework || []).map(h => ({
      ...h,
      date: homeworkService.normalizeDateStr(h.date)
    }));
    const sentLogs = (bundle.sentLogs || []).map(s => ({
      ...s,
      date: homeworkService.normalizeDateStr(s.date)
    }));
    const usersList = bundle.usersList || [];

    const dayRows = timetableRows.filter(t => String(t.day || '').toLowerCase().includes(ist.dayName.toLowerCase()));
    const classNames = Array.from(new Set([
      ...homeworkService.DEFAULT_CLASSES,
      ...bellTimingsRows.map(b => b.className),
      ...dayRows.map(r => r.className)
    ].filter(Boolean)));

    // 1. Pre-period 5-minute reminder for teachers who have that period
    for (const cls of classNames) {
      const customBell = bellTimingsRows.find(
        b => String(b.className || '').toLowerCase() === cls.toLowerCase() &&
             String(b.dayType || '').toLowerCase() === dayType.toLowerCase()
      );
      const clsSchedule = (customBell && Array.isArray(customBell.slots) && customBell.slots.length > 0)
        ? customBell.slots
        : defaultSchedule;

      const row = dayRows.find(r => String(r.className || '').toLowerCase() === cls.toLowerCase());
      const periods = (row && Array.isArray(row.periods)) ? row.periods.map((p, idx) => (
        typeof p === 'string'
          ? { period: idx + 1, subject: p, teacher: '' }
          : { period: p.period || (idx + 1), subject: p.subject || '', teacher: p.teacher || '' }
      )) : [];

      for (const slot of clsSchedule) {
        if (slot.type !== 'period') continue;
        const startMin = homeworkService.timeToMinutes(slot.start);
        const notifyMin = startMin - 5;
        if (ist.minutes < notifyMin || ist.minutes >= startMin) continue;

        const subOverride = substitutionsRows.find(s =>
          s.date === ist.dateIso &&
          String(s.className || '').toLowerCase() === cls.toLowerCase() &&
          Number(s.period) === Number(slot.period)
        );
        const periodInfo = periods.find(p => Number(p.period) === Number(slot.period));
        const teacherName = subOverride
          ? (subOverride.substituteTeacher || '')
          : (periodInfo ? periodInfo.teacher : '');
        const subjectName = subOverride
          ? (subOverride.subject || (periodInfo && periodInfo.subject) || 'Class')
          : ((periodInfo && periodInfo.subject) || 'Class');

        if (!teacherName) continue;

        const targetDevices = subscriptions.filter(dev =>
          homeworkService.teachersMatch(teacherName, dev.teacherName) ||
          (dev.username && teacherName.toLowerCase() === String(dev.username).toLowerCase())
        );

        for (const dev of targetDevices) {
          const dedupeKey = `${ist.dateIso}|period|${dev.endpoint}|${cls}|${slot.period}`;
          if (sentNotificationKeys.has(dedupeKey)) continue;
          sentNotificationKeys.set(dedupeKey, Date.now());

          await sendPushNotification(dev, {
            title: `⏰ Period ${slot.period} in 5 mins (${slot.start})`,
            body: `${subOverride ? 'Substitution: ' : ''}Get ready for ${cls} — ${subjectName}`,
            tag: `period-${ist.dateIso}-${cls}-${slot.period}`,
            url: '/?tab=liveClasses'
          });
        }
      }
    }

    // 2. Homework warning before 04:30 PM (fires in 04:15 PM - 04:29 PM IST window)
    if (ist.minutes >= (16 * 60 + 15) && ist.minutes < (16 * 60 + 30)) {
      const todayHw = homeworkRows.filter(h => h.date === ist.dateIso);
      const todaySent = sentLogs.filter(s => s.date === ist.dateIso && String(s.status || '').toUpperCase() === 'SENT');

      for (const dev of subscriptions) {
        const dedupeKey = `${ist.dateIso}|hw-warning|${dev.endpoint}`;
        if (sentNotificationKeys.has(dedupeKey)) continue;
        sentNotificationKeys.set(dedupeKey, Date.now());

        const matchedUser = usersList.find(u =>
          String(u.username || '').trim().toLowerCase() === String(dev.username || '').trim().toLowerCase()
        );
        const ctClasses = homeworkService.splitCsv(
          (matchedUser && matchedUser.classTeacher) || dev.classTeacher || ''
        );

        // Class teacher check: any assigned class not yet marked SENT today
        const pendingCtClasses = ctClasses.filter(cls =>
          !todaySent.some(s => String(s.className || '').toLowerCase() === cls.toLowerCase())
        );

        if (pendingCtClasses.length > 0) {
          await sendPushNotification(dev, {
            title: '⚠️ Send Homework Before 04:30 PM',
            body: `Homework for ${pendingCtClasses.join(', ')} is not sent yet. Please send before 04:30 PM.`,
            tag: `hw-ct-${ist.dateIso}-${dev.username}`,
            url: '/?tab=homework'
          });
          continue;
        }

        // Subject teacher check: teaches today (or has assigned classes) and hasn't saved any homework today
        const teacherName = (matchedUser && matchedUser.fullName) || dev.teacherName || '';
        const teachesToday = dayRows.some(r =>
          (r.periods || []).some(p => p && p.teacher && homeworkService.teachersMatch(p.teacher, teacherName))
        );
        if (teachesToday) {
          const hasSavedToday = todayHw.some(h =>
            homeworkService.teachersMatch(h.teacherName, teacherName) ||
            String(h.teacherPhone || '').trim() === String(dev.username || '').trim()
          );
          if (!hasSavedToday) {
            await sendPushNotification(dev, {
              title: '📝 Homework Reminder (Before 04:30 PM)',
              body: `You haven't saved today's homework yet. Please upload it before 04:30 PM.`,
              tag: `hw-st-${ist.dateIso}-${dev.username}`,
              url: '/?tab=homework'
            });
          }
        }
      }
    }
  } catch (err) {
    console.warn('Push scheduler error:', err.message);
  }
}

function startPushScheduler() {
  if (schedulerTimer) return;
  ensureVapidKeys().catch((err) => console.warn('VAPID init warning:', err.message));
  setTimeout(() => runNotificationCheck(), 15000);
  schedulerTimer = setInterval(() => runNotificationCheck(), 30000);
}

module.exports = {
  getPublicVapidKey,
  subscribeDevice,
  unsubscribeDevice,
  sendTestNotification,
  startPushScheduler
};
