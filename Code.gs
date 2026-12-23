// Add these configuration variables at the top
var USERS_SHEET_ID = '14Qf8_lT3D61fbpRTGw1GRKxB2V0UccjBe2LDT0n5DME';
var USERS_SHEET_NAME = 'users';
var SESSION_TIMEOUT = 30 * 60 * 1000; // 30 minutes
var DEFAULT_WATERMARK = true;

// Add these configuration variables for spreadsheets
var LOG_SHEET_ID = '14Qf8_lT3D61fbpRTGw1GRKxB2V0UccjBe2LDT0n5DME';
var URL_SHEET_ID = '19BwOHx7jmTjCQlh-oiBtXHO_ugG9rpgRghly0sPqJng';
var DRIVE_ROOT_FOLDER_ID = '1bK-DO_ZtsUe2ASqMWqr0St7zoUv8UlNw';

function doGet(e) {
  try {
    if (e && e.parameter && e.parameter.action) {
      var action = e.parameter.action;
      var res;
      if (action === 'getAllFolders') {
        res = getAllExistingFolders();
      } else if (action === 'getSubfoldersForEvent') {
        res = getSubfoldersForEvent(e.parameter.eventName);
      } else if (action === 'getEventsFromSheet2') {
        res = getEventsFromSheet2();
      } else if (action === 'getFolderLinksFromSheet2') {
        res = getFolderLinksFromSheet2();
      } else if (action === 'getFolderLinksForEvent') {
        res = getFolderLinksForEvent(e.parameter.eventName);
      } else if (action === 'getWithoutWatermarkFolderLinks') {
        res = getWithoutWatermarkFolderLinks(e.parameter.eventName);
      } else if (action === 'getRecentUploads') {
        res = getRecentUploads();
      } else if (action === 'getRandomPhotos') {
        res = getRandomPhotos();
      } else if (action === 'getAllEventsForDeletion') {
        res = getAllEventsForDeletion();
      } else if (action === 'getEventsForWhatsApp') {
        res = getEventsForWhatsApp();
      } else if (action === 'getClassesForWhatsApp') {
        res = getClassesForWhatsApp(e.parameter.eventName);
      } else if (action === 'getFolderInfoForWhatsApp') {
        res = getFolderInfoForWhatsApp(e.parameter.eventName, e.parameter.className);
      } else if (action === 'getUsersFromSheet') {
        res = getUsersFromSheet();
      } else if (action === 'getUsersListForAdmin') {
        res = getUsersListForAdmin();
      } else if (action === 'getHomeworkBundle') {
        res = getHomeworkBundle();
      } else if (action === 'getNoticesFromSheet') {
        res = getNoticesFromSheet();
      }

      if (res) {
        return ContentService.createTextOutput(JSON.stringify(res))
          .setMimeType(ContentService.MimeType.JSON);
      }
    }
  } catch (err) {}

  return ContentService.createTextOutput("Media Gallery Web App Bridge Active!")
    .setMimeType(ContentService.MimeType.TEXT);
}

function doPost(e) {
  try {
    var contents = JSON.parse(e.postData.contents);
    var action = contents.action;
    var res;

    if (action === 'uploadFilesToDrive') {
      res = uploadFilesToDrive(contents.filesData, contents.eventName, contents.className, contents.addWatermark, contents.originalFilesData);
    } else if (action === 'getAllFolders') {
      res = getAllExistingFolders();
    } else if (action === 'getSubfoldersForEvent') {
      res = getSubfoldersForEvent(contents.eventName);
    } else if (action === 'getEventsFromSheet2') {
      res = getEventsFromSheet2();
    } else if (action === 'getFolderLinksFromSheet2') {
      res = getFolderLinksFromSheet2();
    } else if (action === 'getFolderLinksForEvent') {
      res = getFolderLinksForEvent(contents.eventName);
    } else if (action === 'getWithoutWatermarkFolderLinks') {
      res = getWithoutWatermarkFolderLinks(contents.eventName);
    } else if (action === 'getRecentUploads') {
      res = getRecentUploads();
    } else if (action === 'getRandomPhotos') {
      res = getRandomPhotos();
    } else if (action === 'getAlbumMedia') {
      res = getAlbumMediaGAS();
    } else if (action === 'getAllEventsForDeletion') {
      res = getAllEventsForDeletion();
    } else if (action === 'deleteEventFolder') {
      res = deleteEventFolder(contents.eventName);
    } else if (action === 'deleteClassFolder') {
      res = deleteClassFolder(contents.eventName, contents.className);
    } else if (action === 'getEventsForWhatsApp') {
      res = getEventsForWhatsApp();
    } else if (action === 'getClassesForWhatsApp') {
      res = getClassesForWhatsApp(contents.eventName);
    } else if (action === 'getFolderInfoForWhatsApp') {
      res = getFolderInfoForWhatsApp(contents.eventName, contents.className);
    } else if (action === 'getUsersFromSheet') {
      res = getUsersFromSheet();
    } else if (action === 'getUsersListForAdmin') {
      res = getUsersListForAdmin();
    } else if (action === 'addOrUpdateUser') {
      res = addOrUpdateUserInSheet(contents.username, contents.password, contents.assignedClass, contents.details, contents.photoUrl, contents.originalUsername, contents.fullName);
    } else if (action === 'deleteUser') {
      res = deleteUserFromSheet(contents.username);
    } else if (action === 'changeUserPassword') {
      res = changeUserPasswordInSheet(contents.username, contents.newPassword);
    } else if (action === 'applyDefaultPasswordToNamedUsers') {
      res = applyDefaultPasswordToNamedUsersInSheet();
    } else if (action === 'getBrandingFromSheet') {
      res = getBrandingFromSheet();
    } else if (action === 'saveBrandingToSheet') {
      res = saveBrandingToSheet(contents.kind, contents.url);
    } else if (action === 'getHomeworkBundle') {
      res = getHomeworkBundle();
    } else if (action === 'saveHomeworkInSheet') {
      res = saveHomeworkInSheet(contents.record || contents);
    } else if (action === 'deleteHomeworkInSheet') {
      res = deleteHomeworkInSheet(contents.id);
    } else if (action === 'generateHomeworkPdf') {
      res = generateHomeworkPdfInDrive(contents);
    } else if (action === 'uploadHomeworkFile') {
      res = uploadHomeworkFileToDrive(contents);
    } else if (action === 'markHomeworkSent') {
      res = markHomeworkSentInSheet(contents);
    } else if (action === 'saveBellTimings') {
      res = saveBellTimingsInSheet(contents);
    } else if (action === 'saveAttendance') {
      res = saveAttendanceInSheet(contents);
    } else if (action === 'saveClassStrengths') {
      res = saveClassStrengthsInSheet(contents);
    } else if (action === 'saveSubstitutions') {
      res = saveSubstitutionsInSheet(contents);
    } else if (action === 'deleteSubstitution') {
      res = deleteSubstitutionInSheet(contents.id);
    } else if (action === 'generateSubstitutionPdf') {
      res = generateSubstitutionPdfInDrive(contents);
    } else if (action === 'saveExamPattern') {
      res = saveExamPatternInSheet(contents);
    } else if (action === 'deleteExamPattern') {
      res = deleteExamPatternInSheet(contents.id);
    } else if (action === 'generateExamPatternPdf') {
      res = generateExamPatternPdfInDrive(contents);
    } else if (action === 'generateConsolidatedExamPdf') {
      res = generateConsolidatedExamPdfInDrive(contents);
    } else if (action === 'uploadExamPaperPdf') {
      res = uploadExamPaperPdfToDrive(contents);
    } else if (action === 'markExamPaperPrinted') {
      res = markExamPaperPrintedInSheet(contents);
    } else if (action === 'updateExamPaperPrintType') {
      res = updateExamPaperPrintTypeInSheet(contents);
    } else if (action === 'saveCustomQuestionType') {
      res = saveCustomQuestionTypeInSheet(contents);
    } else if (action === 'saveGeneratedQuestionPaper') {
      res = saveGeneratedQuestionPaperInDrive(contents);
    } else if (action === 'getNoticesFromSheet') {
      res = getNoticesFromSheet();
    } else if (action === 'saveNoticesToSheet') {
      res = saveNoticesToSheet(contents);
    } else if (action === 'getGeneratedQuestionPaper') {
      res = getGeneratedQuestionPaperFromDrive(contents);
    } else if (action === 'deleteGeneratedQuestionPaper') {
      res = deleteGeneratedQuestionPaperInDrive(contents);
    } else if (action === 'saveClassStudents') {
      res = saveClassStudentsInSheet(contents);
    } else if (action === 'saveExamTimetable') {
      res = saveExamTimetableInSheet(contents);
    } else if (action === 'getSecretChatMessages') {
      res = getSecretChatMessagesGAS(contents);
    } else if (action === 'sendSecretChatMessage') {
      res = sendSecretChatMessageGAS(contents);
    } else if (action === 'clearSecretChat') {
      res = clearSecretChatGAS(contents);
    } else if (action === 'getSecretChatAccess') {
      res = getSecretChatAccessGAS();
    } else if (action === 'saveSecretChatAccess') {
      res = saveSecretChatAccessGAS(contents);
    } else if (action === 'getVapidKeys') {
      res = getVapidKeysGAS();
    } else if (action === 'saveVapidKeys') {
      res = saveVapidKeysGAS(contents);
    } else if (action === 'savePushSubscription') {
      res = savePushSubscriptionInSheet(contents);
    } else if (action === 'removePushSubscription') {
      res = removePushSubscriptionInSheet(contents);
    } else if (action === 'authenticateUser') {
      res = authenticateUser(contents.password);
    } else {
      res = { status: 'error', message: 'Unknown action: ' + action };
    }

    return ContentService.createTextOutput(JSON.stringify(res))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Include HTML file content
 */
function ensureBrandingSheetExists() {
  var ss = SpreadsheetApp.openById(USERS_SHEET_ID);
  var sheet = ss.getSheetByName('branding');
  if (!sheet) {
    sheet = ss.insertSheet('branding');
    sheet.appendRow(['Key', 'Logo URL', 'Updated At']);
    sheet.getRange(1, 1, 1, 3).setFontWeight('bold').setBackground('#4f46e5').setFontColor('#ffffff');
  }
  return sheet;
}

function getBrandingFromSheet() {
  try {
    var sheet = ensureBrandingSheetExists();
    var data = sheet.getDataRange().getValues();
    var appLogoUrl = '';
    var photoLogoUrl = '';
    var examLogoUrl = '';
    var logoBg = '';
    var liveViewBg = '';
    var liveViewBgOpacity = '20';
    for (var i = 1; i < data.length; i++) {
      var k = data[i][0] ? data[i][0].toString().trim() : '';
      var u = data[i][1] ? data[i][1].toString().trim() : '';
      if (k === 'app_logo' && u) appLogoUrl = u;
      if (k === 'photo_logo' && u) photoLogoUrl = u;
      if (k === 'exam_logo' && u) examLogoUrl = u;
      if (k === 'logo_bg' && u) logoBg = u;
      if (k === 'live_view_bg' && u !== '') liveViewBg = u;
      if (k === 'live_view_bg_opacity' && u !== '') liveViewBgOpacity = u;
    }
    return {
      status: 'success',
      appLogoUrl: appLogoUrl,
      photoLogoUrl: photoLogoUrl,
      examLogoUrl: examLogoUrl,
      logoBg: logoBg,
      liveViewBg: liveViewBg,
      liveViewBgOpacity: liveViewBgOpacity
    };
  } catch (e) {
    return { status: 'error', message: e.message };
  }
}

function saveBrandingToSheet(kind, url) {
  try {
    var key = 'app_logo';
    if (kind === 'photo') key = 'photo_logo';
    else if (kind === 'exam') key = 'exam_logo';
    else if (kind === 'logo_bg') key = 'logo_bg';
    else if (kind === 'live_view_bg') key = 'live_view_bg';
    else if (kind === 'live_view_bg_opacity') key = 'live_view_bg_opacity';
    var cleanUrl = url ? url.toString().trim() : '';
    var sheet = ensureBrandingSheetExists();
    var data = sheet.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) {
      if (data[i][0] && data[i][0].toString().trim() === key) {
        sheet.getRange(i + 1, 1, 1, 3).setValues([[key, cleanUrl, new Date()]]);
        return { status: 'success', key: key, url: cleanUrl };
      }
    }
    sheet.appendRow([key, cleanUrl, new Date()]);
    return { status: 'success', key: key, url: cleanUrl };
  } catch (e) {
    return { status: 'error', message: e.message };
  }
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/**
 * Check authentication status
 */
function checkAuthStatus() {
  var user = getCurrentUser();
  return {
    isAuthenticated: user !== null,
    username: user ? user.username : '',
    timestamp: user ? user.timestamp : null
  };
}

/**
 * Get current user info
 */
function getCurrentUser() {
  try {
    var cache = CacheService.getScriptCache();
    var session = cache.get('user_session');
    
    if (!session) {
      return null;
    }
    
    var sessionData = JSON.parse(session);
    var now = new Date().getTime();
    
    if (now - sessionData.timestamp > SESSION_TIMEOUT) {
      cache.remove('user_session');
      return null;
    }
    
    sessionData.timestamp = now;
    cache.put('user_session', JSON.stringify(sessionData), 1800);
    
    return sessionData;
  } catch (e) {
    console.error('Error getting current user:', e);
    return null;
  }
}

/**
 * Check if user is authenticated
 */
function isUserAuthenticated() {
  return true; // Web App Bridge bypasses Apps Script UI session (Auth is managed by Node.js server)
}

function ensureUsersSheetExists() {
  var spreadsheet = SpreadsheetApp.openById(USERS_SHEET_ID);
  var sheet = spreadsheet.getSheetByName(USERS_SHEET_NAME);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(USERS_SHEET_NAME);
    sheet.getRange(1, 1, 1, 6).setValues([['Mobile / Username', 'Password', 'Class', 'Role / Details', 'Profile Photo', 'Full Name']]);
    sheet.appendRow(['admin', 'password123', '', 'Administrator', '', 'Admin']);
    sheet.appendRow(['Avinash', 'Avinash123', '', 'Administrator', '', 'Avinash']);
  } else if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, 6).setValues([['Mobile / Username', 'Password', 'Class', 'Role / Details', 'Profile Photo', 'Full Name']]);
  } else if (sheet.getLastColumn() < 6) {
    if (sheet.getLastColumn() < 5) sheet.getRange(1, 5).setValue('Profile Photo');
    sheet.getRange(1, 6).setValue('Full Name');
  }
  return sheet;
}

function saveProfilePhotoToDrive(username, photoDataUrl) {
  if (!photoDataUrl || photoDataUrl.indexOf('data:image/') !== 0) {
    return photoDataUrl || '';
  }
  try {
    var parts = photoDataUrl.split(',');
    var mimeMatch = parts[0].match(/data:(image\/[^;]+);/);
    var contentType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    var base64Data = parts[1];

    var rootFolder = DriveApp.getFolderById(DRIVE_ROOT_FOLDER_ID);
    var profilesFolder = getOrCreateFolder(rootFolder, '_UserProfiles');
    var safeName = sanitizeFilename(username) + '_profile.jpg';

    var existing = profilesFolder.getFilesByName(safeName);
    while (existing.hasNext()) {
      existing.next().setTrashed(true);
    }

    var blob = Utilities.newBlob(Utilities.base64Decode(base64Data), contentType, safeName);
    var file = profilesFolder.createFile(blob);
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (permErr) {}

    return 'https://lh3.googleusercontent.com/d/' + file.getId();
  } catch (e) {
    console.error('Profile photo Drive upload fallback:', e);
    return photoDataUrl;
  }
}

/**
 * Get users from Google Sheet (auto-creates users tab if missing)
 */
function getUsersFromSheet() {
  try {
    var sheet = ensureUsersSheetExists();
    var dataRange = sheet.getDataRange();
    var data = dataRange.getValues();
    
    var startRow = data[0] && data[0][0] && (data[0][0].toString().toLowerCase().indexOf('username') !== -1 || data[0][0].toString().toLowerCase().indexOf('mobile') !== -1) ? 1 : 0;
    
    var users = {};
    for (var i = startRow; i < data.length; i++) {
      var row = data[i];
      var fullName = row[5] ? row[5].toString().trim() : '';
      var pwd = row[1] ? row[1].toString().trim() : (fullName ? 'Success@123' : '');
      if (row[0] && pwd) {
        var uname = row[0].toString().trim();
        var assignedClass = row[2] ? row[2].toString().trim() : '';
        var details = row[3] ? row[3].toString().trim() : '';
        var photoUrl = row[4] ? row[4].toString().trim() : '';
        var assignedClasses = row[6] ? row[6].toString().trim() : '';
        var assignedSubjects = row[7] ? row[7].toString().trim() : '';
        users[uname] = {
          password: pwd,
          assignedClass: assignedClass,
          details: details,
          photoUrl: photoUrl,
          fullName: fullName,
          assignedClasses: assignedClasses,
          assignedSubjects: assignedSubjects
        };
      }
    }
    
    return users;
  } catch (e) {
    console.error('Error reading users from sheet:', e);
    return { 'admin': 'password123' };
  }
}

function getUsersListForAdmin() {
  try {
    var sheet = ensureUsersSheetExists();
    var data = sheet.getDataRange().getValues();
    var startRow = data[0] && data[0][0] && (data[0][0].toString().toLowerCase().indexOf('username') !== -1 || data[0][0].toString().toLowerCase().indexOf('mobile') !== -1) ? 1 : 0;
    var list = [];
    for (var i = startRow; i < data.length; i++) {
      var row = data[i];
      var fullName = row[5] ? row[5].toString().trim() : '';
      var pwd = row[1] ? row[1].toString().trim() : (fullName ? 'Success@123' : '');
      if (row[0] && pwd) {
        list.push({
          username: row[0].toString().trim(),
          password: pwd,
          assignedClass: row[2] ? row[2].toString().trim() : '',
          details: row[3] ? row[3].toString().trim() : '',
          photoUrl: row[4] ? row[4].toString().trim() : '',
          fullName: fullName
        });
      }
    }
    return { status: 'success', data: list };
  } catch (e) {
    return { status: 'error', message: e.message };
  }
}

function addOrUpdateUserInSheet(username, password, assignedClass, details, photoUrl, originalUsername, fullName) {
  try {
    var cleanUser = username ? username.toString().trim() : '';
    var cleanFullName = fullName ? fullName.toString().trim() : '';
    var cleanPass = password ? password.toString().trim() : (cleanFullName ? 'Success@123' : '');
    if (!cleanUser || !cleanPass) {
      return { status: 'error', message: 'Mobile number / username and password are required' };
    }
    var cleanClass = assignedClass ? assignedClass.toString().trim() : '';
    var cleanDetails = details ? details.toString().trim() : '';
    var lookupUser = (originalUsername ? originalUsername.toString().trim() : cleanUser).toLowerCase();
    var finalPhotoUrl = saveProfilePhotoToDrive(cleanUser, photoUrl ? photoUrl.toString().trim() : '');

    var sheet = ensureUsersSheetExists();
    var data = sheet.getDataRange().getValues();
    var startRow = data[0] && data[0][0] && (data[0][0].toString().toLowerCase().indexOf('username') !== -1 || data[0][0].toString().toLowerCase().indexOf('mobile') !== -1) ? 1 : 0;

    for (var i = startRow; i < data.length; i++) {
      if (data[i][0] && data[i][0].toString().trim().toLowerCase() === lookupUser) {
        sheet.getRange(i + 1, 1, 1, 6).setValues([[cleanUser, cleanPass, cleanClass, cleanDetails, finalPhotoUrl, cleanFullName]]);
        return { status: 'success', message: 'User "' + (cleanFullName || cleanUser) + '" updated in Google Sheet.' };
      }
    }

    sheet.appendRow([cleanUser, cleanPass, cleanClass, cleanDetails, finalPhotoUrl, cleanFullName]);
    return { status: 'success', message: 'User "' + (cleanFullName || cleanUser) + '" added to Google Sheet.' };
  } catch (e) {
    return { status: 'error', message: 'Failed to save user: ' + e.message };
  }
}

function changeUserPasswordInSheet(username, newPassword) {
  try {
    if (!username || !newPassword) {
      return { status: 'error', message: 'Username and new password are required' };
    }
    var cleanUser = username.toString().trim().toLowerCase();
    var cleanPass = newPassword.toString().trim();
    var sheet = ensureUsersSheetExists();
    var data = sheet.getDataRange().getValues();
    var startRow = data[0] && data[0][0] && (data[0][0].toString().toLowerCase().indexOf('username') !== -1 || data[0][0].toString().toLowerCase().indexOf('mobile') !== -1) ? 1 : 0;

    for (var i = startRow; i < data.length; i++) {
      if (data[i][0] && data[i][0].toString().trim().toLowerCase() === cleanUser) {
        sheet.getRange(i + 1, 2).setValue(cleanPass);
        return { status: 'success', message: 'Password updated successfully.' };
      }
    }
    return { status: 'error', message: 'User not found in sheet' };
  } catch (e) {
    return { status: 'error', message: e.message };
  }
}

function applyDefaultPasswordToNamedUsersInSheet() {
  try {
    var sheet = ensureUsersSheetExists();
    var data = sheet.getDataRange().getValues();
    var startRow = data[0] && data[0][0] && (data[0][0].toString().toLowerCase().indexOf('username') !== -1 || data[0][0].toString().toLowerCase().indexOf('mobile') !== -1) ? 1 : 0;
    var updated = 0;

    for (var i = startRow; i < data.length; i++) {
      var fullName = data[i][5] ? data[i][5].toString().trim() : '';
      if (data[i][0] && fullName) {
        sheet.getRange(i + 1, 2).setValue('Success@123');
        updated++;
      }
    }
    return { status: 'success', message: 'Default password (Success@123) applied to ' + updated + ' user(s) with Full Name.' };
  } catch (e) {
    return { status: 'error', message: e.message };
  }
}

function deleteUserFromSheet(username) {
  try {
    if (!username) return { status: 'error', message: 'Username is required' };
    var cleanUser = username.toString().trim().toLowerCase();
    var sheet = ensureUsersSheetExists();
    var data = sheet.getDataRange().getValues();
    for (var i = data.length - 1; i >= 1; i--) {
      if (data[i][0] && data[i][0].toString().trim().toLowerCase() === cleanUser) {
        sheet.deleteRow(i + 1);
        return { status: 'success', message: 'User "' + username + '" deleted.' };
      }
    }
    return { status: 'error', message: 'User not found' };
  } catch (e) {
    return { status: 'error', message: e.message };
  }
}

/**
 * Authenticate user with password
 */
function authenticateUser(password) {
  try {
    var users = getUsersFromSheet();
    
    for (var username in users) {
      if (users[username] === password) {
        var cache = CacheService.getScriptCache();
        var sessionData = {
          username: username,
          timestamp: new Date().getTime()
        };
        cache.put('user_session', JSON.stringify(sessionData), 1800);
        
        return {
          status: 'success',
          username: username,
          message: 'Authentication successful'
        };
      }
    }
    
    return {
      status: 'error',
      message: 'Invalid password'
    };
  } catch (e) {
    console.error('Authentication error:', e);
    return {
      status: 'error',
      message: 'Authentication failed: ' + e.message
    };
  }
}

/**
 * Logout user
 */
function logoutUser() {
  try {
    var cache = CacheService.getScriptCache();
    cache.remove('user_session');
    return { status: 'success', message: 'Logged out successfully' };
  } catch (e) {
    return { status: 'error', message: 'Logout failed: ' + e.message };
  }
}

function saveFileToDriveFolder(targetFolder, fileData) {
  var filename = sanitizeFilename(fileData.filename);
  var base64Data = fileData.data;
  if (base64Data.indexOf('base64,') !== -1) {
    base64Data = base64Data.split('base64,')[1];
  }
  var contentType = fileData.contentType || 'image/jpeg';

  var existingFiles = targetFolder.getFilesByName(filename);
  if (existingFiles.hasNext()) {
    var timestamp = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyyMMdd-HHmmss');
    var ext = filename.split('.').pop();
    var baseName = filename.substring(0, filename.lastIndexOf('.'));
    filename = baseName + '_' + timestamp + '.' + ext;
  }

  var blob = Utilities.newBlob(
    Utilities.base64Decode(base64Data),
    contentType,
    filename
  );
  var file = targetFolder.createFile(blob);

  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (permErr) {}

  return {
    originalName: fileData.filename,
    savedName: filename,
    url: file.getUrl(),
    contentType: contentType,
    size: file.getSize()
  };
}

/**
 * Uploads files to Drive in separate "With Watermark" (WhatsApp) and "Without Watermark" folders
 */
function uploadFilesToDrive(filesData, eventName, className, addWatermark, originalFilesData) {
  if (addWatermark === undefined) addWatermark = true;
  if (!originalFilesData) originalFilesData = [];
  
  try {
    if (!filesData || !filesData.length) throw new Error('No files provided');
    if (!eventName) throw new Error('Event name is required');
    if (!className) throw new Error('Class name is required');
    
    var rootFolderId = DRIVE_ROOT_FOLDER_ID;
    var rootFolder = DriveApp.getFolderById(rootFolderId);
    
    var spreadsheetId = LOG_SHEET_ID;
    var spreadsheet = SpreadsheetApp.openById(spreadsheetId);
    var sheet = spreadsheet.getSheetByName('Sheet1') || spreadsheet.getSheets()[0];
    var sheet2 = spreadsheet.getSheetByName('Sheet2') || spreadsheet.insertSheet('Sheet2');
    
    var additionalSpreadsheetId = URL_SHEET_ID;
    var additionalSpreadsheet = SpreadsheetApp.openById(additionalSpreadsheetId);
    var dataSheet = additionalSpreadsheet.getSheetByName('data');
    
    if (!dataSheet) {
      dataSheet = additionalSpreadsheet.insertSheet('data');
    }
    
    var fileUrls = [];
    
    // 1. Get or create EVENT folder & CLASS subfolder
    var eventFolder = getOrCreateFolder(rootFolder, eventName);
    var classSubfolder = getOrCreateFolder(eventFolder, className);

    // 2. Create separate "With Watermark" (for WhatsApp) and "Without Watermark" folders
    var withWatermarkFolder = addWatermark ? getOrCreateFolder(classSubfolder, 'With Watermark') : null;
    var withoutWatermarkFolder = getOrCreateFolder(classSubfolder, 'Without Watermark');
    var primaryTargetFolder = withWatermarkFolder || withoutWatermarkFolder;
    
    // 3. Save watermarked files (or unwatermarked when toggle is OFF)
    filesData.forEach(function(fileData, index) {
      try {
        var saved = saveFileToDriveFolder(primaryTargetFolder, fileData);
        fileUrls.push({
          originalName: saved.originalName,
          savedName: saved.savedName,
          url: saved.url
        });
        
        sheet.appendRow([
          eventName, 
          className, 
          saved.savedName, 
          saved.url, 
          new Date(),
          saved.contentType,
          saved.size,
          addWatermark ? 'With Watermark' : 'Without Watermark'
        ]);
      } catch (e) {
        console.error('Error uploading file #' + (index + 1) + ': ' + fileData.filename, e);
        fileUrls.push({
          originalName: fileData.filename,
          error: 'Error: ' + e.message
        });
      }
    });

    // 4. Save original unwatermarked copies into "Without Watermark" folder
    if (addWatermark && originalFilesData.length > 0) {
      originalFilesData.forEach(function(origData, index) {
        try {
          saveFileToDriveFolder(withoutWatermarkFolder, origData);
        } catch (origErr) {
          console.error('Error uploading original file #' + (index + 1) + ': ' + origData.filename, origErr);
        }
      });
    }

    var withWatermarkFolderUrl = withWatermarkFolder ? withWatermarkFolder.getUrl() : '';
    var withoutWatermarkFolderUrl = withoutWatermarkFolder.getUrl();
    var shareFolderUrl = withWatermarkFolderUrl || withoutWatermarkFolderUrl;
    
    updateSheet2(sheet2, eventName, className, shareFolderUrl, fileUrls);
    updateAdditionalSheet(dataSheet, eventName, fileUrls);
    
    return {
      status: 'success',
      message: addWatermark
        ? filesData.length + ' file(s) saved to both "With Watermark" (WhatsApp) and "Without Watermark" folders'
        : filesData.length + ' file(s) saved to "Without Watermark" folder',
      urls: fileUrls,
      folderUrl: shareFolderUrl,
      withWatermarkFolderUrl: withWatermarkFolderUrl,
      withoutWatermarkFolderUrl: withoutWatermarkFolderUrl,
      watermarkApplied: addWatermark
    };
    
  } catch (e) {
    console.error('Error in uploadFilesToDrive:', e);
    return {
      status: 'error',
      message: e.message
    };
  }
}

/**
 * Gets or creates a folder
 */
function getOrCreateFolder(parentFolder, folderName) {
  if (!parentFolder) throw new Error('Parent folder not provided');
  if (!folderName) throw new Error('Folder name not provided');
  
  var safeFolderName = sanitizeFolderName(folderName);
  var folders = parentFolder.getFoldersByName(safeFolderName);
  
  var folder;
  if (folders.hasNext()) {
    folder = folders.next();
  } else {
    folder = parentFolder.createFolder(safeFolderName);
  }
  
  try {
    folder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch(e){}
  
  return folder;
}

/**
 * Gets all existing folders under the root folder and spreadsheet logs
 */
function getAllExistingFolders() {
  try {
    var folderNames = [];

    // 1. Scan Google Drive root folder only (avoid returning deleted events from old Sheet rows)
    try {
      var rootFolderId = DRIVE_ROOT_FOLDER_ID;
      var rootFolder = DriveApp.getFolderById(rootFolderId);
      var folders = rootFolder.getFolders();
      while (folders.hasNext()) {
        var folder = folders.next();
        var name = folder.getName();
        if (name !== '_UserProfiles' && folderNames.indexOf(name) === -1) {
          folderNames.push(name);
        }
      }
    } catch(dErr) {
      console.error('Drive root folder scan error:', dErr);
    }

    return folderNames.sort();
  } catch (e) {
    console.error('Error getting folders:', e);
    return [];
  }
}

/**
 * Gets all existing subfolders under a specific event folder and spreadsheet logs
 */
function getSubfoldersForEvent(eventName) {
  try {
    var subfolderNames = [];

    // 1. Scan Google Drive subfolders for event
    try {
      var rootFolderId = DRIVE_ROOT_FOLDER_ID;
      var rootFolder = DriveApp.getFolderById(rootFolderId);
      var eventFolders = rootFolder.getFoldersByName(eventName);
      if (eventFolders.hasNext()) {
        var eventFolder = eventFolders.next();
        var subfolders = eventFolder.getFolders();
        while (subfolders.hasNext()) {
          var subfolder = subfolders.next();
          var sName = subfolder.getName();
          if (subfolderNames.indexOf(sName) === -1) {
            subfolderNames.push(sName);
          }
        }
      }
    } catch(dErr) {}

    // 2. Scan Sheet1 & Sheet2 for event classes
    try {
      var spreadsheet = SpreadsheetApp.openById(LOG_SHEET_ID);
      var sheetNames = ['Sheet1', 'Sheet2'];
      sheetNames.forEach(function(sName) {
        var sheet = spreadsheet.getSheetByName(sName);
        if (sheet && sheet.getLastRow() > 1) {
          var data = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues();
          data.forEach(function(row) {
            if (row[0] && row[0].toString().trim() === eventName && row[1] && row[1].toString().trim() !== '') {
              var className = row[1].toString().trim();
              if (subfolderNames.indexOf(className) === -1) {
                subfolderNames.push(className);
              }
            }
          });
        }
      });
    } catch(sErr) {}

    return subfolderNames.sort();
  } catch (e) {
    console.error('Error getting subfolders:', e);
    return [];
  }
}

/**
 * Updates Sheet2
 */
function updateSheet2(sheet2, eventName, className, folderUrl, fileUrls) {
  try {
    if (sheet2.getLastRow() === 0) {
      var headers = ['Event Name', 'Class Name', 'Folder URL'];
      var maxImages = 10;
      for (var i = 1; i <= maxImages; i++) {
        headers.push('Image ' + i + ' URL');
      }
      sheet2.getRange(1, 1, 1, headers.length).setValues([headers]);
    }
    
    var dataRange = sheet2.getDataRange();
    var data = dataRange.getValues();
    
    var existingRowIndex = -1;
    for (var i = 1; i < data.length; i++) {
      if (data[i][0] === eventName && data[i][1] === className) {
        existingRowIndex = i;
        break;
      }
    }
    
    if (existingRowIndex !== -1) {
      var row = data[existingRowIndex];
      
      fileUrls.forEach(function(fileUrl) {
        if (fileUrl.url) {
          var emptyCellIndex = findFirstEmptyCell(row, 3);
          if (emptyCellIndex !== -1 && emptyCellIndex < row.length) {
            row[emptyCellIndex] = fileUrl.url;
          } else {
            row.push(fileUrl.url);
          }
        }
      });
      
      sheet2.getRange(existingRowIndex + 1, 1, 1, row.length).setValues([row]);
    } else {
      var nextRow = sheet2.getLastRow() + 1;
      var rowData = [eventName, className, folderUrl];
      
      fileUrls.forEach(function(fileUrl) {
        if (fileUrl.url) {
          rowData.push(fileUrl.url);
        }
      });
      
      sheet2.getRange(nextRow, 1, 1, rowData.length).setValues([rowData]);
    }
    
    var lastColumn = sheet2.getLastColumn();
    sheet2.autoResizeColumns(1, lastColumn);
  } catch (e) {
    console.error('Error updating Sheet2:', e);
  }
}

/**
 * Updates additional data sheet
 */
function updateAdditionalSheet(dataSheet, eventName, fileUrls) {
  try {
    if (dataSheet.getLastRow() === 0) {
      var headers = ['Event Name'];
      var maxImages = 10;
      for (var i = 1; i <= maxImages; i++) {
        headers.push('Image ' + i + ' URL');
      }
      dataSheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    }
    
    var dataRange = dataSheet.getDataRange();
    var data = dataRange.getValues();
    
    var existingRowIndex = -1;
    for (var i = 1; i < data.length; i++) {
      if (data[i][0] === eventName) {
        existingRowIndex = i;
        break;
      }
    }
    
    if (existingRowIndex !== -1) {
      var row = data[existingRowIndex];
      
      fileUrls.forEach(function(fileUrl) {
        if (fileUrl.url) {
          var emptyCellIndex = findFirstEmptyCell(row, 1);
          if (emptyCellIndex !== -1 && emptyCellIndex < row.length) {
            row[emptyCellIndex] = fileUrl.url;
          } else {
            row.push(fileUrl.url);
          }
        }
      });
      
      dataSheet.getRange(existingRowIndex + 1, 1, 1, row.length).setValues([row]);
    } else {
      var rowData = [eventName];
      
      fileUrls.forEach(function(fileUrl) {
        if (fileUrl.url) {
          rowData.push(fileUrl.url);
        }
      });
      
      if (dataSheet.getLastRow() >= 1) {
        dataSheet.insertRowAfter(1);
      }
      dataSheet.getRange(2, 1, 1, rowData.length).setValues([rowData]);
    }
    
    var lastColumn = dataSheet.getLastColumn();
    dataSheet.autoResizeColumns(1, lastColumn);
  } catch (e) {
    console.error('Error updating additional sheet:', e);
  }
}

/**
 * Finds the first empty cell in an array
 */
function findFirstEmptyCell(row, startIndex) {
  for (var i = startIndex; i < row.length; i++) {
    if (!row[i] || row[i] === '') {
      return i;
    }
  }
  return -1;
}

/**
 * Sanitizes folder names
 */
function sanitizeFolderName(name) {
  if (!name) return '';
  return name.replace(/[\/\\?%*:|"<>]/g, '-').trim();
}

/**
 * Sanitizes filenames
 */
function sanitizeFilename(name) {
  if (!name) return 'unnamed-file';
  return name.replace(/[\/\\?%*:|"<>]/g, '-').trim();
}

/**
 * Gets all event names from Sheet2
 */
function getEventsFromSheet2() {
  try {
    var spreadsheetId = LOG_SHEET_ID;
    var spreadsheet = SpreadsheetApp.openById(spreadsheetId);
    var sheet2 = spreadsheet.getSheetByName('Sheet2');
    
    if (!sheet2) {
      var sheets = spreadsheet.getSheets();
      sheet2 = sheets.length > 1 ? sheets[1] : null;
    }
    
    if (!sheet2 || sheet2.getLastRow() <= 1) {
      return [];
    }
    
    var dataRange = sheet2.getDataRange();
    var data = dataRange.getValues();
    
    var eventNames = [];
    for (var i = 1; i < data.length; i++) {
      var eventName = data[i][0];
      if (eventName && eventName.toString().trim() !== '') {
        var cleanName = eventName.toString().trim();
        if (eventNames.indexOf(cleanName) === -1) {
          eventNames.push(cleanName);
        }
      }
    }
    
    return eventNames.sort();
  } catch (e) {
    console.error('Error getting events from Sheet2:', e);
    try {
      var rootFolderId = DRIVE_ROOT_FOLDER_ID;
      var rootFolder = DriveApp.getFolderById(rootFolderId);
      var folders = rootFolder.getFolders();
      var folderNames = [];
      
      while (folders.hasNext()) {
        var folder = folders.next();
        folderNames.push(folder.getName());
      }
      
      return folderNames.sort();
    } catch (driveError) {
      console.error('Error getting folders from Drive:', driveError);
      return [];
    }
  }
}

/**
 * Get folder links from Sheet2 for all events
 */
function getFolderLinksFromSheet2() {
  try {
    var spreadsheetId = LOG_SHEET_ID;
    var spreadsheet = SpreadsheetApp.openById(spreadsheetId);
    var sheet2 = spreadsheet.getSheetByName('Sheet2') || spreadsheet.getSheets()[1];
    
    if (!sheet2 || sheet2.getLastRow() <= 1) {
      return { status: 'success', data: [] };
    }
    
    var dataRange = sheet2.getDataRange();
    var data = dataRange.getValues();
    var folderLinks = [];
    
    for (var i = 1; i < data.length; i++) {
      var row = data[i];
      var eventName = row[0] || '';
      var className = row[1] || '';
      var folderUrl = row[2] || '';
      
      if (eventName && className && folderUrl) {
        var existingEvent = folderLinks.find(function(event) {
          return event.eventName === eventName;
        });
        
        if (!existingEvent) {
          folderLinks.push({
            eventName: eventName,
            classes: [{ className: className, folderUrl: folderUrl }]
          });
        } else {
          var existingClass = existingEvent.classes.find(function(cls) {
            return cls.className === className;
          });
          
          if (!existingClass) {
            existingEvent.classes.push({ className: className, folderUrl: folderUrl });
          }
        }
      }
    }
    
    folderLinks.sort(function(a, b) {
      return a.eventName.localeCompare(b.eventName);
    });
    
    folderLinks.forEach(function(event) {
      event.classes.sort(function(a, b) {
        return a.className.localeCompare(b.className);
      });
    });
    
    return { status: 'success', data: folderLinks };
  } catch (e) {
    console.error('Error getting folder links:', e);
    return { status: 'error', message: 'Error loading folder links: ' + e.message };
  }
}

/**
 * Get all folder links for a specific event
 */
function getFolderLinksForEvent(eventName) {
  try {
    var spreadsheetId = LOG_SHEET_ID;
    var spreadsheet = SpreadsheetApp.openById(spreadsheetId);
    var sheet2 = spreadsheet.getSheetByName('Sheet2') || spreadsheet.getSheets()[1];
    
    if (!sheet2 || sheet2.getLastRow() <= 1) {
      return { status: 'success', data: [] };
    }
    
    var dataRange = sheet2.getDataRange();
    var data = dataRange.getValues();
    var folderLinks = [];
    
    for (var i = 1; i < data.length; i++) {
      var row = data[i];
      var currentEventName = row[0] || '';
      var className = row[1] || '';
      var folderUrl = row[2] || '';
      
      if (currentEventName === eventName && className && folderUrl) {
        folderLinks.push({ className: className, folderUrl: folderUrl });
      }
    }
    
    folderLinks.sort(function(a, b) {
      return a.className.localeCompare(b.className);
    });
    
    return { status: 'success', data: folderLinks };
  } catch (e) {
    console.error('Error getting folder links for event:', e);
    return { status: 'error', message: 'Error loading folder links: ' + e.message };
  }
}

function getWithoutWatermarkFolderLinks(eventName) {
  try {
    var rootFolder = DriveApp.getFolderById(DRIVE_ROOT_FOLDER_ID);
    var isAll = !eventName || eventName === 'all';

    if (!isAll) {
      var eventFolders = rootFolder.getFoldersByName(eventName);
      if (!eventFolders.hasNext()) return { status: 'success', data: [] };
      var eventFolder = eventFolders.next();
      var classFolders = eventFolder.getFolders();
      var links = [];
      while (classFolders.hasNext()) {
        var clsFolder = classFolders.next();
        var withoutFolders = clsFolder.getFoldersByName('Without Watermark');
        if (withoutFolders.hasNext()) {
          links.push({
            className: clsFolder.getName(),
            folderUrl: withoutFolders.next().getUrl()
          });
        }
      }
      links.sort(function(a, b) { return a.className.localeCompare(b.className); });
      return { status: 'success', data: links };
    }

    var allEventFolders = rootFolder.getFolders();
    var results = [];
    while (allEventFolders.hasNext()) {
      var evFolder = allEventFolders.next();
      if (evFolder.getName() === '_UserProfiles') continue;
      var evClasses = [];
      var clsIter = evFolder.getFolders();
      while (clsIter.hasNext()) {
        var cFolder = clsIter.next();
        var wmOff = cFolder.getFoldersByName('Without Watermark');
        if (wmOff.hasNext()) {
          evClasses.push({
            className: cFolder.getName(),
            folderUrl: wmOff.next().getUrl()
          });
        }
      }
      if (evClasses.length > 0) {
        evClasses.sort(function(a, b) { return a.className.localeCompare(b.className); });
        results.push({ eventName: evFolder.getName(), classes: evClasses });
      }
    }
    results.sort(function(a, b) { return a.eventName.localeCompare(b.eventName); });
    return { status: 'success', data: results };
  } catch (e) {
    return { status: 'error', message: 'Error loading Without Watermark folders: ' + e.message };
  }
}

/**
 * Check if a folder still exists in Drive
 */
function checkIfFolderExists(eventName, className) {
  try {
    var rootFolderId = DRIVE_ROOT_FOLDER_ID;
    var rootFolder = DriveApp.getFolderById(rootFolderId);
    
    var eventFolders = rootFolder.getFoldersByName(eventName);
    if (!eventFolders.hasNext()) {
      return false;
    }
    
    var eventFolder = eventFolders.next();
    var classFolders = eventFolder.getFoldersByName(className);
    return classFolders.hasNext();
  } catch (e) {
    console.error('Error checking folder existence:', e);
    return false;
  }
}

/**
 * Get recent uploads from Sheet2
 */
function getRecentUploads() {
  try {
    var spreadsheetId = LOG_SHEET_ID;
    var spreadsheet = SpreadsheetApp.openById(spreadsheetId);
    var sheet2 = spreadsheet.getSheetByName('Sheet2') || spreadsheet.getSheets()[1];
    
    if (!sheet2 || sheet2.getLastRow() <= 1) {
      return { status: 'success', data: [] };
    }
    
    var dataRange = sheet2.getDataRange();
    var data = dataRange.getValues();
    
    var recentData = [];
    var numRowsToShow = 10;
    var startFrom = Math.max(1, data.length - numRowsToShow);
    
    for (var i = data.length - 1; i >= startFrom; i--) {
      var row = data[i];
      var eventName = row[0] || '';
      var className = row[1] || '';
      var folderUrl = row[2] || '';
      
      if (eventName && className && folderUrl) {
        var rowNumber = i + 1;
        var uploadTime = getRelativeTime(rowNumber);
        
        recentData.push({
          eventName: eventName.toString().trim(),
          className: className.toString().trim(),
          folderUrl: folderUrl.toString().trim(),
          uploadTime: uploadTime,
          isNew: (data.length - i) <= 3
        });
      }
      
      if (recentData.length >= 5) break;
    }
    
    return { status: 'success', data: recentData };
  } catch (error) {
    console.error('Error getting recent uploads:', error);
    return { status: 'error', message: error.toString() };
  }
}

function getRandomPhotos() {
  try {
    var spreadsheet = SpreadsheetApp.openById(LOG_SHEET_ID);
    var sheet = spreadsheet.getSheetByName('Sheet1') || spreadsheet.getSheets()[0];
    if (!sheet || sheet.getLastRow() <= 1) {
      return { status: 'success', data: [] };
    }
    var data = sheet.getDataRange().getValues();
    var photos = [];
    for (var i = 1; i < data.length; i++) {
      var row = data[i];
      var eventName = row[0] ? row[0].toString().trim() : '';
      var className = row[1] ? row[1].toString().trim() : '';
      var fileName = row[2] ? row[2].toString().trim() : '';
      var rawUrl = row[3] ? row[3].toString().trim() : '';
      var contentType = row[5] ? row[5].toString().trim().toLowerCase() : '';
      if (!rawUrl) continue;
      if (eventName === 'Without Watermark' || eventName === '__AppBranding__') continue;
      if (contentType && contentType.indexOf('image/') !== 0) continue;
      if (/\.(mp4|mov|avi|mkv|webm|3gp|pdf|doc|docx)$/i.test(fileName)) continue;
      var idMatch = rawUrl.match(/\/d\/([-\w]{20,})/) || rawUrl.match(/[?&]id=([-\w]{20,})/);
      var imageUrl = idMatch ? ('https://lh3.googleusercontent.com/d/' + idMatch[1] + '=w400') : rawUrl;
      photos.push({
        eventName: eventName,
        className: className,
        fileName: fileName,
        imageUrl: imageUrl
      });
    }
    // Fisher-Yates shuffle and cap at 40
    for (var j = photos.length - 1; j > 0; j--) {
      var k = Math.floor(Math.random() * (j + 1));
      var tmp = photos[j];
      photos[j] = photos[k];
      photos[k] = tmp;
    }
    return { status: 'success', data: photos.slice(0, 40) };
  } catch (error) {
    console.error('Error getting random photos:', error);
    return { status: 'error', message: error.toString() };
  }
}

function getAlbumMediaGAS() {
  try {
    var spreadsheet = SpreadsheetApp.openById(LOG_SHEET_ID);
    var sheet = spreadsheet.getSheetByName('Sheet1') || spreadsheet.getSheets()[0];
    if (!sheet || sheet.getLastRow() <= 1) {
      return { status: 'success', items: [] };
    }
    var data = sheet.getDataRange().getValues();
    var items = [];
    for (var i = data.length - 1; i >= 1; i--) {
      var row = data[i];
      var eventName = row[0] ? row[0].toString().trim() : '';
      var className = row[1] ? row[1].toString().trim() : '';
      var fileName = row[2] ? row[2].toString().trim() : '';
      var rawUrl = row[3] ? row[3].toString().trim() : '';
      var uploadedAt = row[4] ? row[4].toString() : '';
      var contentType = row[5] ? row[5].toString().trim().toLowerCase() : '';
      var wmFlag = row[7] ? row[7].toString().trim().toLowerCase() : '';
      if (!rawUrl) continue;
      if (wmFlag === 'without watermark') continue;
      if (eventName === 'Without Watermark' || eventName === '__AppBranding__' || eventName === '_UserProfiles' || eventName === '_AppBranding') continue;
      if (/\.(pdf|doc|docx|xls|xlsx|txt|json)$/i.test(fileName)) continue;

      var isVideo = (contentType && contentType.indexOf('video/') === 0) ||
        /\.(mp4|mov|avi|mkv|webm|3gp|m4v)$/i.test(fileName);
      var idMatch = rawUrl.match(/\/d\/([-\w]{20,})/) || rawUrl.match(/[?&]id=([-\w]{20,})/);
      var fileId = idMatch ? idMatch[1] : '';
      var thumbUrl = fileId ? ('https://lh3.googleusercontent.com/d/' + fileId + '=w300') : rawUrl;
      var fullUrl = fileId ? ('https://lh3.googleusercontent.com/d/' + fileId + '=w1200') : rawUrl;
      var previewUrl = fileId ? ('https://drive.google.com/file/d/' + fileId + '/preview') : rawUrl;

      items.push({
        fileId: fileId,
        eventName: eventName,
        className: className,
        fileName: fileName,
        fileUrl: rawUrl,
        thumbUrl: thumbUrl,
        fullUrl: fullUrl,
        previewUrl: previewUrl,
        mediaType: isVideo ? 'video' : 'photo',
        contentType: contentType,
        uploadedAt: uploadedAt
      });
    }
    return { status: 'success', items: items };
  } catch (error) {
    return { status: 'error', message: error.toString(), items: [] };
  }
}

/**
 * Helper function to get relative time
 */
function getRelativeTime(rowNumber) {
  if (rowNumber <= 3) return 'Just now';
  if (rowNumber <= 6) return 'Recently';
  return 'A while ago';
}

/**
 * Get all events and their classes for deletion
 */
function getAllEventsForDeletion() {
  try {
    var rootFolderId = DRIVE_ROOT_FOLDER_ID;
    var rootFolder = DriveApp.getFolderById(rootFolderId);
    var eventFolders = rootFolder.getFolders();
    
    var events = [];
    
    while (eventFolders.hasNext()) {
      var eventFolder = eventFolders.next();
      var eventName = eventFolder.getName();
      var classFolders = eventFolder.getFolders();
      
      var classes = [];
      while (classFolders.hasNext()) {
        var classFolder = classFolders.next();
        classes.push({
          name: classFolder.getName(),
          id: classFolder.getId(),
          url: classFolder.getUrl(),
          dateCreated: formatDate(classFolder.getDateCreated()),
          fileCount: countFilesInFolder(classFolder)
        });
      }
      
      classes.sort(function(a, b) {
        return a.name.localeCompare(b.name);
      });
      
      events.push({
        name: eventName,
        id: eventFolder.getId(),
        url: eventFolder.getUrl(),
        dateCreated: formatDate(eventFolder.getDateCreated()),
        classCount: classes.length,
        classes: classes
      });
    }
    
    events.sort(function(a, b) {
      return a.name.localeCompare(b.name);
    });
    
    return { status: 'success', data: events };
  } catch (e) {
    console.error('Error getting events for deletion:', e);
    return getAllEventsFromSheet2ForDeletion();
  }
}

/**
 * Get all events and classes from Sheet2 as fallback
 */
function getAllEventsFromSheet2ForDeletion() {
  try {
    var spreadsheetId = LOG_SHEET_ID;
    var spreadsheet = SpreadsheetApp.openById(spreadsheetId);
    var sheet2 = spreadsheet.getSheetByName('Sheet2') || spreadsheet.getSheets()[1];
    
    if (!sheet2 || sheet2.getLastRow() <= 1) {
      return { status: 'success', data: [] };
    }
    
    var dataRange = sheet2.getDataRange();
    var data = dataRange.getValues();
    
    var eventsMap = {};
    
    for (var i = 1; i < data.length; i++) {
      var row = data[i];
      var eventName = row[0] || '';
      var className = row[1] || '';
      var folderUrl = row[2] || '';
      
      if (eventName && className && folderUrl) {
        eventName = eventName.toString().trim();
        className = className.toString().trim();
        
        if (!eventsMap[eventName]) {
          eventsMap[eventName] = {
            name: eventName,
            url: '',
            dateCreated: 'Unknown date',
            classCount: 0,
            classes: []
          };
        }
        
        var classExists = false;
        for (var j = 0; j < eventsMap[eventName].classes.length; j++) {
          if (eventsMap[eventName].classes[j].name === className) {
            classExists = true;
            break;
          }
        }
        
        if (!classExists) {
          eventsMap[eventName].classes.push({
            name: className,
            url: folderUrl,
            dateCreated: 'Unknown date',
            fileCount: 0
          });
          eventsMap[eventName].classCount++;
        }
      }
    }
    
    var events = [];
    for (var eventName in eventsMap) {
      if (eventsMap.hasOwnProperty(eventName)) {
        eventsMap[eventName].classes.sort(function(a, b) {
          return a.name.localeCompare(b.name);
        });
        events.push(eventsMap[eventName]);
      }
    }
    
    events.sort(function(a, b) {
      return a.name.localeCompare(b.name);
    });
    
    return { status: 'success', data: events };
  } catch (e) {
    console.error('Error getting events from Sheet2:', e);
    return { status: 'error', message: 'Failed to load events: ' + e.message };
  }
}

/**
 * Format date for display
 */
function formatDate(date) {
  if (!date) return 'Unknown date';
  try {
    return Utilities.formatDate(date, 'Asia/Kolkata', 'dd/MM/yyyy');
  } catch (e) {
    return date.toString();
  }
}

/**
 * Count files in a folder
 */
function countFilesInFolder(folder) {
  try {
    var files = folder.getFiles();
    var count = 0;
    while (files.hasNext()) {
      files.next();
      count++;
    }
    return count;
  } catch (e) {
    console.error('Error counting files:', e);
    return 0;
  }
}

/**
 * Count all files in an event
 */
function countAllFilesInEvent(eventFolder) {
  var totalFiles = 0;
  try {
    var files = eventFolder.getFiles();
    while (files.hasNext()) {
      files.next();
      totalFiles++;
    }
    
    var classFolders = eventFolder.getFolders();
    while (classFolders.hasNext()) {
      var classFolder = classFolders.next();
      var classFiles = classFolder.getFiles();
      while (classFiles.hasNext()) {
        classFiles.next();
        totalFiles++;
      }
    }
  } catch (e) {
    console.error('Error counting files in event:', e);
  }
  return totalFiles;
}

/**
 * Remove event from Sheet2
 */
function removeEventFromSheet2(eventName) {
  try {
    var spreadsheetId = LOG_SHEET_ID;
    var spreadsheet = SpreadsheetApp.openById(spreadsheetId);
    var sheet2 = spreadsheet.getSheetByName('Sheet2') || spreadsheet.getSheets()[1];
    
    if (!sheet2) return;
    
    var dataRange = sheet2.getDataRange();
    var data = dataRange.getValues();
    
    var rowsToDelete = [];
    for (var i = data.length - 1; i >= 1; i--) {
      if (data[i][0] === eventName) {
        rowsToDelete.push(i + 1);
      }
    }
    
    rowsToDelete.sort(function(a, b) { return b - a; });
    rowsToDelete.forEach(function(row) {
      sheet2.deleteRow(row);
    });
  } catch (e) {
    console.error('Error removing event from Sheet2:', e);
  }
}

/**
 * Remove class from Sheet2
 */
function removeClassFromSheet2(eventName, className) {
  try {
    var spreadsheetId = LOG_SHEET_ID;
    var spreadsheet = SpreadsheetApp.openById(spreadsheetId);
    var sheet2 = spreadsheet.getSheetByName('Sheet2') || spreadsheet.getSheets()[1];
    
    if (!sheet2) return;
    
    var dataRange = sheet2.getDataRange();
    var data = dataRange.getValues();
    
    for (var i = data.length - 1; i >= 1; i--) {
      if (data[i][0] === eventName && data[i][1] === className) {
        sheet2.deleteRow(i + 1);
        break;
      }
    }
  } catch (e) {
    console.error('Error removing class from Sheet2:', e);
  }
}

/**
 * Remove event from additional spreadsheet
 */
function removeEventFromAdditionalSheet(eventName) {
  try {
    var additionalSpreadsheetId = URL_SHEET_ID;
    var additionalSpreadsheet = SpreadsheetApp.openById(additionalSpreadsheetId);
    var dataSheet = additionalSpreadsheet.getSheetByName('data');
    
    if (!dataSheet) return;
    
    var dataRange = dataSheet.getDataRange();
    var data = dataRange.getValues();
    
    for (var i = data.length - 1; i >= 1; i--) {
      if (data[i][0] === eventName) {
        dataSheet.deleteRow(i + 1);
      }
    }
  } catch (e) {
    console.error('Error removing event from additional sheet:', e);
  }
}

/**
 * Remove class from additional spreadsheet
 */
function removeClassFromAdditionalSheet(eventName, className) {
  try {
    var additionalSpreadsheetId = URL_SHEET_ID;
    var additionalSpreadsheet = SpreadsheetApp.openById(additionalSpreadsheetId);
    var dataSheet = additionalSpreadsheet.getSheetByName('data');
    
    if (!dataSheet) return;
    
    var dataRange = dataSheet.getDataRange();
    var data = dataRange.getValues();
    
    for (var i = 1; i < data.length; i++) {
      if (data[i][0] === eventName) {
        break;
      }
    }
  } catch (e) {
    console.error('Error removing class from additional sheet:', e);
  }
}

/**
 * Delete event folder and all its contents
 */
function deleteEventFolder(eventName) {
  try {
    var rootFolderId = DRIVE_ROOT_FOLDER_ID;
    var rootFolder = DriveApp.getFolderById(rootFolderId);
    var eventFolders = rootFolder.getFoldersByName(eventName);
    
    var totalFiles = 0;
    
    if (eventFolders.hasNext()) {
      var eventFolder = eventFolders.next();
      totalFiles = countAllFilesInEvent(eventFolder);
      eventFolder.setTrashed(true);
    }
    
    removeEventFromSheet2(eventName);
    removeEventFromAdditionalSheet(eventName);
    
    return {
      status: 'success',
      message: 'Event "' + eventName + '" and all its contents ' + 
               (totalFiles > 0 ? '(' + totalFiles + ' files) ' : '') + 
               'have been deleted successfully.',
      eventName: eventName,
      filesDeleted: totalFiles
    };
  } catch (e) {
    console.error('Error deleting event folder:', e);
    return {
      status: 'error',
      message: 'Error deleting event: ' + e.message
    };
  }
}

/**
 * Delete class folder within an event
 */
function deleteClassFolder(eventName, className) {
  try {
    var rootFolderId = DRIVE_ROOT_FOLDER_ID;
    var rootFolder = DriveApp.getFolderById(rootFolderId);
    var eventFolders = rootFolder.getFoldersByName(eventName);
    
    var fileCount = 0;
    
    if (eventFolders.hasNext()) {
      var eventFolder = eventFolders.next();
      var classFolders = eventFolder.getFoldersByName(className);
      
      if (classFolders.hasNext()) {
        var classFolder = classFolders.next();
        fileCount = countFilesInFolder(classFolder);
        classFolder.setTrashed(true);
      }
    }
    
    removeClassFromSheet2(eventName, className);
    removeClassFromAdditionalSheet(eventName, className);
    
    return {
      status: 'success',
      message: 'Class folder "' + className + '" and all its contents ' + 
               (fileCount > 0 ? '(' + fileCount + ' files) ' : '') + 
               'have been deleted successfully.',
      eventName: eventName,
      className: className,
      filesDeleted: fileCount
    };
  } catch (e) {
    console.error('Error deleting class folder:', e);
    return {
      status: 'error',
      message: 'Error deleting class folder: ' + e.message
    };
  }
}

/**
 * Get all event names for WhatsApp sharing
 */
function getEventsForWhatsApp() {
  try {
    var spreadsheetId = LOG_SHEET_ID;
    var spreadsheet = SpreadsheetApp.openById(spreadsheetId);
    var sheet2 = spreadsheet.getSheetByName('Sheet2') || spreadsheet.getSheets()[1];
    
    var eventNames = [];
    
    if (sheet2 && sheet2.getLastRow() > 1) {
      var dataRange = sheet2.getDataRange();
      var data = dataRange.getValues();
      
      for (var i = 1; i < data.length; i++) {
        var eventName = data[i][0];
        if (eventName && eventName.toString().trim() !== '') {
          var cleanName = eventName.toString().trim();
          if (eventNames.indexOf(cleanName) === -1) {
            eventNames.push(cleanName);
          }
        }
      }
    }
    
    if (eventNames.length === 0) {
      var rootFolderId = DRIVE_ROOT_FOLDER_ID;
      var rootFolder = DriveApp.getFolderById(rootFolderId);
      var folders = rootFolder.getFolders();
      
      while (folders.hasNext()) {
        var folder = folders.next();
        eventNames.push(folder.getName());
      }
    }
    
    return {
      status: 'success',
      data: eventNames.sort()
    };
  } catch (e) {
    console.error('Error getting events for WhatsApp:', e);
    return {
      status: 'error',
      message: 'Error loading events: ' + e.message
    };
  }
}

/**
 * Check if event folder exists
 */
function checkIfEventExists(eventName) {
  try {
    var rootFolderId = DRIVE_ROOT_FOLDER_ID;
    var rootFolder = DriveApp.getFolderById(rootFolderId);
    var eventFolders = rootFolder.getFoldersByName(eventName);
    return eventFolders.hasNext();
  } catch (e) {
    return false;
  }
}

/**
 * Get classes for a specific event for WhatsApp sharing
 */
function getClassesForWhatsApp(eventName) {
  try {
    var spreadsheetId = LOG_SHEET_ID;
    var spreadsheet = SpreadsheetApp.openById(spreadsheetId);
    var sheet2 = spreadsheet.getSheetByName('Sheet2') || spreadsheet.getSheets()[1];
    
    var classes = [];
    
    if (sheet2 && sheet2.getLastRow() > 1) {
      var dataRange = sheet2.getDataRange();
      var data = dataRange.getValues();
      
      for (var i = 1; i < data.length; i++) {
        var currentEventName = data[i][0];
        var className = data[i][1];
        var folderUrl = data[i][2];
        
        if (currentEventName === eventName && className && folderUrl) {
          var cleanClassName = className.toString().trim();
          var cleanFolderUrl = folderUrl.toString().trim();
          
          var classExists = false;
          for (var j = 0; j < classes.length; j++) {
            if (classes[j].className === cleanClassName) {
              classExists = true;
              break;
            }
          }
          
          if (!classExists) {
            classes.push({
              className: cleanClassName,
              folderUrl: cleanFolderUrl
            });
          }
        }
      }
    }
    
    if (classes.length === 0) {
      try {
        var rootFolderId = DRIVE_ROOT_FOLDER_ID;
        var rootFolder = DriveApp.getFolderById(rootFolderId);
        var eventFolders = rootFolder.getFoldersByName(eventName);
        
        if (eventFolders.hasNext()) {
          var eventFolder = eventFolders.next();
          var classFolders = eventFolder.getFolders();
          
          while (classFolders.hasNext()) {
            var classFolder = classFolders.next();
            classes.push({
              className: classFolder.getName(),
              folderUrl: classFolder.getUrl()
            });
          }
        }
      } catch (e) {
        console.error('Error getting classes from Drive:', e);
      }
    }
    
    classes.sort(function(a, b) {
      return a.className.localeCompare(b.className);
    });
    
    return {
      status: 'success',
      data: classes
    };
  } catch (e) {
    console.error('Error getting classes for WhatsApp:', e);
    return {
      status: 'error',
      message: 'Error loading classes: ' + e.message
    };
  }
}

/**
 * Get folder info for WhatsApp sharing
 */
function getFolderInfoForWhatsApp(eventName, className) {
  try {
    var folderUrl = '';
    var fileCount = 0;
    
    var spreadsheetId = LOG_SHEET_ID;
    var spreadsheet = SpreadsheetApp.openById(spreadsheetId);
    var sheet2 = spreadsheet.getSheetByName('Sheet2') || spreadsheet.getSheets()[1];
    
    if (sheet2 && sheet2.getLastRow() > 1) {
      var dataRange = sheet2.getDataRange();
      var data = dataRange.getValues();
      
      for (var i = 1; i < data.length; i++) {
        var row = data[i];
        var currentEventName = row[0] || '';
        var currentClassName = row[1] || '';
        var currentFolderUrl = row[2] || '';
        
        if (currentEventName === eventName && currentClassName === className) {
          folderUrl = currentFolderUrl.toString().trim();
          break;
        }
      }
    }
    
    if (!folderUrl) {
      try {
        var rootFolderId = DRIVE_ROOT_FOLDER_ID;
        var rootFolder = DriveApp.getFolderById(rootFolderId);
        var eventFolders = rootFolder.getFoldersByName(eventName);
        
        if (eventFolders.hasNext()) {
          var eventFolder = eventFolders.next();
          var classFolders = eventFolder.getFoldersByName(className);
          
          if (classFolders.hasNext()) {
            var classFolder = classFolders.next();
            folderUrl = classFolder.getUrl();
          }
        }
      } catch (e) {
        console.error('Error getting folder from Drive:', e);
      }
    }
    
    if (!folderUrl) {
      return {
        status: 'error',
        message: 'Folder not found'
      };
    }
    
    if (folderUrl.includes('lh3.google.com')) {
      var match = folderUrl.match(/\/d\/([^\/]+)/);
      if (match) {
        folderUrl = 'https://drive.google.com/drive/folders/' + match[1];
      }
    }
    
    try {
      var rootFolderId = DRIVE_ROOT_FOLDER_ID;
      var rootFolder = DriveApp.getFolderById(rootFolderId);
      var eventFolders = rootFolder.getFoldersByName(eventName);
      
      if (eventFolders.hasNext()) {
        var eventFolder = eventFolders.next();
        var classFolders = eventFolder.getFoldersByName(className);
        
        if (classFolders.hasNext()) {
          var classFolder = classFolders.next();
          fileCount = countFilesInFolder(classFolder);
        }
      }
    } catch (e) {
      console.error('Error counting files:', e);
    }
    
    var message = generateWhatsAppMessage(eventName, className, folderUrl, fileCount);
    var whatsappLink = 'https://wa.me/?text=' + encodeURIComponent(message);
    
    return {
      status: 'success',
      eventName: eventName,
      className: className,
      folderUrl: folderUrl,
      fileCount: fileCount,
      whatsappLink: whatsappLink,
      formattedMessage: message
    };
  } catch (e) {
    console.error('Error getting folder info for WhatsApp:', e);
    return {
      status: 'error',
      message: 'Error: ' + e.message
    };
  }
}

/**
 * Generate WhatsApp sharing message with folder links
 */
function generateWhatsAppMessage(eventName, className, folderUrl, fileCount) {
  if (fileCount === undefined) fileCount = 0;
  var date = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'd MMMM yyyy');
  
  var cleanUrl = folderUrl;
  if (folderUrl.includes('drive.google.com/drive/folders/')) {
  } else if (folderUrl.includes('drive.google.com/')) {
    var match = folderUrl.match(/[-\w]{25,}/);
    if (match) {
      cleanUrl = 'https://drive.google.com/drive/folders/' + match[0];
    }
  }
  
  var message = '*📸 SUCCESS SCHOOL INDI - Media Gallery Update* 📸\n\n' +
    '*Event:* ' + eventName + '\n' +
    '*Class:* ' + className + '\n' +
    '*Date:* ' + date + '\n\n' +
    '📁 *Google Drive Folder:*\n' +
    cleanUrl + '\n\n' +
    (fileCount > 0 ? '📊 *Total Files:* ' + fileCount : '📊 Files are being uploaded...') + '\n\n' +
    '*📱 How to Access:* \n' +
    '1️⃣ Click the link above\n' +
    '2️⃣ Sign in with your Google account\n' +
    '3️⃣ Click "Download" to save all files\n' +
    '4️⃣ Or click individual files to view\n\n' +
    '*💡 Tips:*\n' +
    '• Use Google Drive app for mobile access\n' +
    '• Files are organized by class\n' +
    '• Share with parents/students as needed\n\n' +
    '*🏫 Success School Indi*\n' +
    '*📧 Contact: School Administration*\n' +
    '*📞 Phone: School Office Number*';

  return message;
}

// =====================================================================
// HOMEWORK & WHATSAPP GROUPS BRIDGE (USES USERS_SHEET_ID)
// =====================================================================

var HW_DEFAULT_CLASSES = [
  'Nursery', 'LKG A', 'LKG B', 'UKG',
  '1st Standard', '2nd Standard', '3rd Standard A', '3rd Standard B',
  '4th Standard', '5th Standard', '6th Standard'
];

function formatHwDateValue(val) {
  if (val === null || val === undefined || val === '') return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, 'Asia/Kolkata', 'yyyy-MM-dd');
  }
  var s = val.toString().trim().replace(/^'/, '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  var dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    return dmy[3] + '-' + ('0' + dmy[2]).slice(-2) + '-' + ('0' + dmy[1]).slice(-2);
  }
  return s;
}

function ensureHomeworkSheetsGAS() {
  var ss = SpreadsheetApp.openById(USERS_SHEET_ID);

  var wgSheet = ss.getSheetByName('WhatsAppGroups');
  if (!wgSheet) {
    wgSheet = ss.insertSheet('WhatsAppGroups');
  }
  if (wgSheet.getLastRow() === 0) {
    var wgRows = [['Group ID', 'Group Name', 'Class', 'PhoneOrGroupLink', 'IsActive']];
    for (var i = 0; i < HW_DEFAULT_CLASSES.length; i++) {
      var cls = HW_DEFAULT_CLASSES[i];
      wgRows.push(['G' + (i + 1), cls + ' Parents', cls, '', 'YES']);
    }
    wgSheet.getRange(1, 1, wgRows.length, 5).setValues(wgRows);
  }

  var hwSheet = ss.getSheetByName('Homework');
  if (!hwSheet) {
    hwSheet = ss.insertSheet('Homework');
  }
  if (hwSheet.getLastRow() === 0) {
    hwSheet.getRange(1, 1, 1, 13).setValues([
      ['HomeworkID', 'Date', 'Class', 'Subject', 'TeacherName', 'TeacherPhone', 'Description', 'UpdatedAt', 'HomeworkType', 'VideoLink', 'TeacherNote', 'AttachmentUrl', 'PdfNotesUrl']
    ]);
  }
  hwSheet.getRange('B:B').setNumberFormat('@');
  hwSheet.getRange('H:H').setNumberFormat('@');

  var sentSheet = ss.getSheetByName('HomeworkSentLog');
  if (!sentSheet) {
    sentSheet = ss.insertSheet('HomeworkSentLog');
  }
  if (sentSheet.getLastRow() === 0) {
    sentSheet.getRange(1, 1, 1, 6).setValues([
      ['Date', 'Class', 'ClassTeacher', 'SentAt', 'SubjectsCount', 'PdfUrl']
    ]);
  }
  sentSheet.getRange('A:A').setNumberFormat('@');
  sentSheet.getRange('D:D').setNumberFormat('@');

  var bellSheet = ss.getSheetByName('BellTimings');
  if (!bellSheet) {
    bellSheet = ss.insertSheet('BellTimings');
  }
  if (bellSheet.getLastRow() === 0) {
    bellSheet.getRange(1, 1, 1, 3).setValues([['Class', 'DayType', 'SlotsJSON']]);
  }

  var attSheet = ss.getSheetByName('Attendance');
  if (!attSheet) {
    attSheet = ss.insertSheet('Attendance');
  }
  if (attSheet.getLastRow() === 0) {
    attSheet.getRange(1, 1, 1, 8).setValues([
      ['Date', 'Class', 'TotalStudents', 'Present', 'Absent', 'MarkedBy', 'MarkedAt', 'Notes']
    ]);
  }
  attSheet.getRange('A:A').setNumberFormat('@');
  attSheet.getRange('G:G').setNumberFormat('@');

  var strengthSheet = ss.getSheetByName('ClassStrength');
  if (!strengthSheet) {
    strengthSheet = ss.insertSheet('ClassStrength');
  }
  if (strengthSheet.getLastRow() === 0) {
    var stRows = [['Class', 'TotalStrength']];
    for (var sIdx = 0; sIdx < HW_DEFAULT_CLASSES.length; sIdx++) {
      stRows.push([HW_DEFAULT_CLASSES[sIdx], 0]);
    }
    strengthSheet.getRange(1, 1, stRows.length, 2).setValues(stRows);
  }

  var subSheet = ss.getSheetByName('Substitutions');
  if (!subSheet) {
    subSheet = ss.insertSheet('Substitutions');
  }
  if (subSheet.getLastRow() === 0) {
    subSheet.getRange(1, 1, 1, 9).setValues([
      ['SubID', 'Date', 'Class', 'Period', 'Subject', 'AbsentTeacher', 'SubstituteTeacher', 'AssignedBy', 'UpdatedAt']
    ]);
  }
  subSheet.getRange('B:B').setNumberFormat('@');
  subSheet.getRange('I:I').setNumberFormat('@');

  var examPatSheet = ss.getSheetByName('ExamPatterns');
  if (!examPatSheet) {
    examPatSheet = ss.insertSheet('ExamPatterns');
  }
  if (examPatSheet.getLastRow() === 0) {
    examPatSheet.getRange(1, 1, 1, 17).setValues([
      ['ExamID', 'AcademicYear', 'ExamName', 'Class', 'Section', 'Subject', 'Teacher', 'ExamDate', 'Duration', 'MaxMarks', 'Instructions', 'QuestionStructureJSON', 'Syllabus', 'TotalQuestions', 'TotalMarks', 'UpdatedBy', 'UpdatedAt']
    ]);
  }
  examPatSheet.getRange('H:H').setNumberFormat('@');
  examPatSheet.getRange('Q:Q').setNumberFormat('@');

  var examPaperSheet = ss.getSheetByName('ExamQuestionPapers');
  if (!examPaperSheet) {
    examPaperSheet = ss.insertSheet('ExamQuestionPapers');
  }
  if (examPaperSheet.getLastRow() === 0) {
    examPaperSheet.getRange(1, 1, 1, 12).setValues([
      ['PaperID', 'ExamName', 'Class', 'Subject', 'ExamDate', 'FileName', 'FileUrl', 'UploadedBy', 'UpdatedAt', 'PrintedBy', 'PrintedAt', 'PrintType']
    ]);
  }
  examPaperSheet.getRange('E:E').setNumberFormat('@');
  examPaperSheet.getRange('I:I').setNumberFormat('@');

  var pushSheet = ss.getSheetByName('PushSubscriptions');
  if (!pushSheet) {
    pushSheet = ss.insertSheet('PushSubscriptions');
  }
  if (pushSheet.getLastRow() === 0) {
    pushSheet.getRange(1, 1, 1, 9).setValues([
      ['DeviceKey', 'Username', 'TeacherName', 'Role', 'ClassTeacher', 'Endpoint', 'SubscriptionJSON', 'UserAgent', 'UpdatedAt']
    ]);
  }
  pushSheet.getRange('B:B').setNumberFormat('@');

  var customQSheet = ss.getSheetByName('CustomQuestionTypes');
  if (!customQSheet) {
    customQSheet = ss.insertSheet('CustomQuestionTypes');
  }
  if (customQSheet.getLastRow() === 0) {
    customQSheet.getRange(1, 1, 1, 4).setValues([
      ['Subject', 'QuestionType', 'CreatedBy', 'UpdatedAt']
    ]);
  }

  var savedQpSheet = ss.getSheetByName('SavedQuestionPapers');
  if (!savedQpSheet) {
    savedQpSheet = ss.insertSheet('SavedQuestionPapers');
  }
  if (savedQpSheet.getLastRow() === 0) {
    savedQpSheet.getRange(1, 1, 1, 9).setValues([
      ['PaperID', 'ExamName', 'Class', 'Subject', 'Title', 'FileId', 'UpdatedBy', 'UpdatedAt', 'Status']
    ]);
  }

  var secretChatSheet = ss.getSheetByName('SecretChats');
  if (!secretChatSheet) {
    secretChatSheet = ss.insertSheet('SecretChats');
  }
  if (secretChatSheet.getLastRow() === 0) {
    secretChatSheet.getRange(1, 1, 1, 8).setValues([
      ['MsgID', 'RoomKey', 'SenderUsername', 'SenderName', 'ReceiverUsername', 'ReceiverName', 'Message', 'CreatedAt']
    ]);
  }
  secretChatSheet.getRange('C:C').setNumberFormat('@');
  secretChatSheet.getRange('E:E').setNumberFormat('@');

  var classStudentsSheet = ss.getSheetByName('ClassStudents');
  if (!classStudentsSheet) {
    classStudentsSheet = ss.insertSheet('ClassStudents');
  }
  if (classStudentsSheet.getLastRow() === 0) {
    classStudentsSheet.getRange(1, 1, 1, 4).setValues([
      ['Class', 'StudentsJson', 'UpdatedBy', 'UpdatedAt']
    ]);
  }

  return { ss: ss, wgSheet: wgSheet, hwSheet: hwSheet, sentSheet: sentSheet, bellSheet: bellSheet, attSheet: attSheet, strengthSheet: strengthSheet, subSheet: subSheet, examPatSheet: examPatSheet, examPaperSheet: examPaperSheet, pushSheet: pushSheet, customQSheet: customQSheet, savedQpSheet: savedQpSheet, secretChatSheet: secretChatSheet, classStudentsSheet: classStudentsSheet };
}

function getHomeworkBundle() {
  try {
    var sheetsObj = ensureHomeworkSheetsGAS();
    var usersSheet = ensureUsersSheetExists();
    var uData = usersSheet.getDataRange().getValues();
    var uStart = uData[0] && uData[0][0] && (uData[0][0].toString().toLowerCase().indexOf('username') !== -1 || uData[0][0].toString().toLowerCase().indexOf('mobile') !== -1) ? 1 : 0;
    var usersList = [];
    for (var i = uStart; i < uData.length; i++) {
      var r = uData[i];
      var uname = r[0] ? r[0].toString().trim() : '';
      if (!uname || uname.indexOf('__BRANDING_') === 0) continue;
      usersList.push({
        username: uname,
        classTeacher: r[2] ? r[2].toString().trim() : '',
        designation: r[3] ? r[3].toString().trim() : '',
        fullName: r[5] ? r[5].toString().trim() : '',
        classes: r[6] ? r[6].toString().trim() : '',
        subjects: r[7] ? r[7].toString().trim() : ''
      });
    }

    var wgData = sheetsObj.wgSheet.getDataRange().getValues();
    var groups = [];
    for (var g = 1; g < wgData.length; g++) {
      var gr = wgData[g];
      if (!gr[2] && !gr[1]) continue;
      groups.push({
        id: gr[0] ? gr[0].toString().trim() : '',
        name: gr[1] ? gr[1].toString().trim() : '',
        className: gr[2] ? gr[2].toString().trim() : '',
        phoneOrLink: gr[3] ? gr[3].toString().trim() : '',
        isActive: (gr[4] ? gr[4].toString().trim() : 'YES').toUpperCase()
      });
    }

    var hwData = sheetsObj.hwSheet.getDataRange().getValues();
    var homework = [];
    for (var h = 1; h < hwData.length; h++) {
      var hr = hwData[h];
      if (!hr[0] && !hr[1] && !hr[2]) continue;
      homework.push({
        id: hr[0] ? hr[0].toString().trim() : ('HW-' + (h + 1)),
        date: formatHwDateValue(hr[1]),
        className: hr[2] ? hr[2].toString().trim() : '',
        subject: hr[3] ? hr[3].toString().trim() : '',
        teacherName: hr[4] ? hr[4].toString().trim() : '',
        teacherPhone: hr[5] ? hr[5].toString().trim() : '',
        description: hr[6] ? hr[6].toString().trim() : '',
        updatedAt: (Object.prototype.toString.call(hr[7]) === '[object Date]' && !isNaN(hr[7].getTime()))
          ? Utilities.formatDate(hr[7], 'Asia/Kolkata', 'yyyy-MM-dd HH:mm:ss')
          : (hr[7] ? hr[7].toString().trim() : ''),
        homeworkType: hr[8] ? hr[8].toString().trim() : 'Writing',
        videoLink: hr[9] ? hr[9].toString().trim() : '',
        teacherNote: hr[10] ? hr[10].toString().trim() : '',
        attachmentUrl: hr[11] ? hr[11].toString().trim() : '',
        pdfNotesUrl: hr[12] ? hr[12].toString().trim() : ''
      });
    }

    var timetable = [];
    var ttSheet = sheetsObj.ss.getSheetByName('TimeTable');
    if (ttSheet && ttSheet.getLastRow() > 1) {
      var ttData = ttSheet.getDataRange().getValues();
      for (var t = 1; t < ttData.length; t++) {
        var tr = ttData[t];
        var clsName = tr[0] ? tr[0].toString().trim() : '';
        var dayName = tr[1] ? tr[1].toString().trim() : '';
        if (!clsName || !dayName) continue;
        if (clsName.toLowerCase() === 'class' && dayName.toLowerCase() === 'day') continue;
        var periods = [];
        for (var p = 2; p < tr.length; p += 2) {
          var subj = tr[p] ? tr[p].toString().trim() : '';
          var tchr = (p + 1 < tr.length && tr[p + 1]) ? tr[p + 1].toString().trim() : '';
          if (subj) {
            periods.push({
              period: (p - 2) / 2 + 1,
              subject: subj,
              teacher: tchr
            });
          }
        }
        timetable.push({
          className: clsName,
          day: dayName,
          periods: periods
        });
      }
    }

    var sentData = sheetsObj.sentSheet.getDataRange().getValues();
    var sentLogs = [];
    for (var sl = 1; sl < sentData.length; sl++) {
      var sr = sentData[sl];
      if (!sr[0] && !sr[1]) continue;
      sentLogs.push({
        date: formatHwDateValue(sr[0]),
        className: sr[1] ? sr[1].toString().trim() : '',
        classTeacher: sr[2] ? sr[2].toString().trim() : '',
        sentAt: (Object.prototype.toString.call(sr[3]) === '[object Date]' && !isNaN(sr[3].getTime()))
          ? Utilities.formatDate(sr[3], 'Asia/Kolkata', 'yyyy-MM-dd HH:mm:ss')
          : (sr[3] ? sr[3].toString().trim() : ''),
        subjectsCount: sr[4] ? Number(sr[4]) : 0,
        pdfUrl: sr[5] ? sr[5].toString().trim() : ''
      });
    }

    var bellData = sheetsObj.bellSheet.getDataRange().getValues();
    var bellTimings = [];
    for (var b = 1; b < bellData.length; b++) {
      var br = bellData[b];
      if (!br[0] || !br[2]) continue;
      try {
        bellTimings.push({
          className: br[0].toString().trim(),
          dayType: br[1] ? br[1].toString().trim() : 'Weekday',
          slots: JSON.parse(br[2].toString())
        });
      } catch (parseErr) {}
    }

    var attData = sheetsObj.attSheet.getDataRange().getValues();
    var attendance = [];
    for (var a = 1; a < attData.length; a++) {
      var ar = attData[a];
      if (!ar[0] && !ar[1]) continue;
      attendance.push({
        date: formatHwDateValue(ar[0]),
        className: ar[1] ? ar[1].toString().trim() : '',
        totalStudents: ar[2] ? Number(ar[2]) : 0,
        present: ar[3] ? Number(ar[3]) : 0,
        absent: ar[4] ? Number(ar[4]) : 0,
        markedBy: ar[5] ? ar[5].toString().trim() : '',
        markedAt: (Object.prototype.toString.call(ar[6]) === '[object Date]' && !isNaN(ar[6].getTime()))
          ? Utilities.formatDate(ar[6], 'Asia/Kolkata', 'yyyy-MM-dd HH:mm:ss')
          : (ar[6] ? ar[6].toString().trim() : ''),
        notes: ar[7] ? ar[7].toString().trim() : ''
      });
    }

    var stData = sheetsObj.strengthSheet.getDataRange().getValues();
    var classStrengths = {};
    for (var st = 1; st < stData.length; st++) {
      var str = stData[st];
      if (!str[0]) continue;
      classStrengths[str[0].toString().trim()] = str[1] ? Number(str[1]) : 0;
    }

    var subData = sheetsObj.subSheet.getDataRange().getValues();
    var substitutions = [];
    for (var sb = 1; sb < subData.length; sb++) {
      var sbr = subData[sb];
      if (!sbr[0] && !sbr[1]) continue;
      substitutions.push({
        id: sbr[0] ? sbr[0].toString().trim() : ('SUB-' + sb),
        date: formatHwDateValue(sbr[1]),
        className: sbr[2] ? sbr[2].toString().trim() : '',
        period: sbr[3] ? Number(sbr[3]) : 0,
        subject: sbr[4] ? sbr[4].toString().trim() : '',
        absentTeacher: sbr[5] ? sbr[5].toString().trim() : '',
        substituteTeacher: sbr[6] ? sbr[6].toString().trim() : '',
        assignedBy: sbr[7] ? sbr[7].toString().trim() : '',
        updatedAt: (Object.prototype.toString.call(sbr[8]) === '[object Date]' && !isNaN(sbr[8].getTime()))
          ? Utilities.formatDate(sbr[8], 'Asia/Kolkata', 'yyyy-MM-dd HH:mm:ss')
          : (sbr[8] ? sbr[8].toString().trim() : '')
      });
    }

    // Read Examination timetable tab (if present)
    var examTimetable = [];
    var allSheetsForExam = sheetsObj.ss.getSheets();
    var examTtSheet = null;
    for (var es = 0; es < allSheetsForExam.length; es++) {
      if (allSheetsForExam[es].getName().toLowerCase() === 'examination') {
        examTtSheet = allSheetsForExam[es];
        break;
      }
    }
    if (examTtSheet) {
      var exRange = examTtSheet.getDataRange();
      var exData = exRange.getValues();
      var exDisp = exRange.getDisplayValues();
      var exHeaders = exData[0] || [];
      var parseExamDispDate = function(rawVal, dispVal) {
        var ds = String(dispVal || '').trim().replace(/^'/, '');
        var dmy = ds.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
        if (dmy) {
          var dd = ('0' + dmy[1]).slice(-2);
          var mm = ('0' + dmy[2]).slice(-2);
          var yyyy = dmy[3];
          if (Number(mm) >= 1 && Number(mm) <= 12 && Number(dd) >= 1 && Number(dd) <= 31) {
            return yyyy + '-' + mm + '-' + dd;
          }
        }
        return formatHwDateValue(rawVal);
      };
      for (var exRowIdx = 1; exRowIdx < exData.length; exRowIdx++) {
        var exr = exData[exRowIdx];
        var exd = exDisp[exRowIdx] || [];
        var exCls = exr[0] ? exr[0].toString().replace(/\s+/g, ' ').trim() : '';
        var exName = exr[1] ? exr[1].toString().replace(/\s+/g, ' ').trim() : '';
        if (!exCls && !exName) continue;
        var mxCol = -1, wrCol = -1, orCol = -1;
        for (var hc = 0; hc < exHeaders.length; hc++) {
          var hLow = String(exHeaders[hc] || '').trim().toLowerCase();
          if (hLow === 'mx.marks' || hLow === 'max marks' || hLow === 'maxmarks') mxCol = hc;
          else if (hLow === 'writing' || hLow === 'written') wrCol = hc;
          else if (hLow === 'oral') orCol = hc;
        }
        var slots = [];
        for (var c = 2; c < exr.length; c += 4) {
          var hdr = exHeaders[c] ? exHeaders[c].toString().trim().toLowerCase() : '';
          if (hdr && hdr.indexOf('subject') === -1) continue;
          var subName = exr[c] ? exr[c].toString().replace(/\s+/g, ' ').trim() : '';
          if (!subName || /^\d+(\.\d+)?$/.test(subName)) continue;
          slots.push({
            subject: subName,
            date: parseExamDispDate(exr[c + 1], exd[c + 1]),
            day: exr[c + 2] ? exr[c + 2].toString().trim() : '',
            timings: exr[c + 3] ? exr[c + 3].toString().trim() : ''
          });
        }
        if (slots.length > 0 || exName) {
          examTimetable.push({
            className: exCls,
            examName: exName,
            slots: slots,
            maxMarks: mxCol >= 0 && exr[mxCol] !== '' ? exr[mxCol].toString().trim() : '',
            writingMarks: wrCol >= 0 && exr[wrCol] !== '' ? exr[wrCol].toString().trim() : '',
            oralMarks: orCol >= 0 && exr[orCol] !== '' ? exr[orCol].toString().trim() : ''
          });
        }
      }
    }

    // Read ExamPatterns sheet
    var epData = sheetsObj.examPatSheet.getDataRange().getValues();
    var examPatterns = [];
    for (var ep = 1; ep < epData.length; ep++) {
      var epr = epData[ep];
      if (!epr[0] && !epr[2]) continue;
      var qStruct = [];
      try { qStruct = JSON.parse(epr[11] ? epr[11].toString() : '[]'); } catch (qe) { qStruct = []; }
      examPatterns.push({
        id: epr[0] ? epr[0].toString().trim() : ('EXM-' + ep),
        academicYear: epr[1] ? epr[1].toString().trim() : '2026-27',
        examName: epr[2] ? epr[2].toString().trim() : '',
        className: epr[3] ? epr[3].toString().trim() : '',
        section: epr[4] ? epr[4].toString().trim() : '',
        subject: epr[5] ? epr[5].toString().trim() : '',
        teacher: epr[6] ? epr[6].toString().trim() : '',
        examDate: formatHwDateValue(epr[7]),
        duration: epr[8] ? epr[8].toString().trim() : '',
        maxMarks: Number(epr[9] || 0),
        instructions: epr[10] ? epr[10].toString().trim() : '',
        questionStructure: qStruct,
        syllabus: epr[12] ? epr[12].toString() : '',
        totalQuestions: Number(epr[13] || 0),
        totalMarks: Number(epr[14] || 0),
        updatedBy: epr[15] ? epr[15].toString().trim() : '',
        updatedAt: (Object.prototype.toString.call(epr[16]) === '[object Date]' && !isNaN(epr[16].getTime()))
          ? Utilities.formatDate(epr[16], 'Asia/Kolkata', 'yyyy-MM-dd HH:mm:ss')
          : (epr[16] ? epr[16].toString().trim() : '')
      });
    }

    // Read ExamQuestionPapers sheet
    var epqData = sheetsObj.examPaperSheet.getDataRange().getValues();
    var examQuestionPapers = [];
    for (var epq = 1; epq < epqData.length; epq++) {
      var qr = epqData[epq];
      if (!qr[0] && !qr[2]) continue;
      examQuestionPapers.push({
        id: qr[0] ? qr[0].toString().trim() : ('QP-' + epq),
        examName: qr[1] ? qr[1].toString().trim() : '',
        className: qr[2] ? qr[2].toString().trim() : '',
        subject: qr[3] ? qr[3].toString().trim() : '',
        examDate: formatHwDateValue(qr[4]),
        fileName: qr[5] ? qr[5].toString().trim() : '',
        fileUrl: qr[6] ? qr[6].toString().trim() : '',
        uploadedBy: qr[7] ? qr[7].toString().trim() : '',
        updatedAt: qr[8] ? qr[8].toString().trim() : '',
        printedBy: qr[9] ? qr[9].toString().trim() : '',
        printedAt: qr[10] ? qr[10].toString().trim() : '',
        printType: qr[11] ? qr[11].toString().trim() : 'Single Side'
      });
    }

    var pushData = sheetsObj.pushSheet.getDataRange().getValues();
    var pushSubscriptions = [];
    for (var ps = 1; ps < pushData.length; ps++) {
      var pr = pushData[ps];
      if (!pr[5] || !pr[6]) continue;
      pushSubscriptions.push({
        deviceKey: pr[0] ? pr[0].toString().trim() : '',
        username: pr[1] ? pr[1].toString().trim() : '',
        teacherName: pr[2] ? pr[2].toString().trim() : '',
        role: pr[3] ? pr[3].toString().trim() : '',
        classTeacher: pr[4] ? pr[4].toString().trim() : '',
        endpoint: pr[5] ? pr[5].toString().trim() : '',
        subscriptionJson: pr[6] ? pr[6].toString().trim() : '',
        userAgent: pr[7] ? pr[7].toString().trim() : '',
        updatedAt: pr[8] ? pr[8].toString().trim() : ''
      });
    }

    var customQData = sheetsObj.customQSheet.getDataRange().getValues();
    var customQuestionTypes = [];
    for (var cq = 1; cq < customQData.length; cq++) {
      var cqr = customQData[cq];
      if (!cqr[1]) continue;
      customQuestionTypes.push({
        subject: cqr[0] ? cqr[0].toString().trim() : 'All',
        questionType: cqr[1] ? cqr[1].toString().trim() : '',
        createdBy: cqr[2] ? cqr[2].toString().trim() : '',
        updatedAt: cqr[3] ? cqr[3].toString().trim() : ''
      });
    }

    var savedQpData = sheetsObj.savedQpSheet.getDataRange().getValues();
    var savedQuestionPapers = [];
    for (var sq = 1; sq < savedQpData.length; sq++) {
      var sqr = savedQpData[sq];
      if (!sqr[1]) continue;
      savedQuestionPapers.push({
        paperId: sqr[0] ? sqr[0].toString().trim() : '',
        examName: sqr[1] ? sqr[1].toString().trim() : '',
        className: sqr[2] ? sqr[2].toString().trim() : '',
        subject: sqr[3] ? sqr[3].toString().trim() : '',
        title: sqr[4] ? sqr[4].toString().trim() : '',
        fileId: sqr[5] ? sqr[5].toString().trim() : '',
        updatedBy: sqr[6] ? sqr[6].toString().trim() : '',
        updatedAt: sqr[7] ? sqr[7].toString().trim() : '',
        paperStatus: sqr[8] ? sqr[8].toString().trim().toLowerCase() : 'submitted'
      });
    }

    var csData = sheetsObj.classStudentsSheet.getDataRange().getValues();
    var classStudentsMap = {};
    for (var cs = 1; cs < csData.length; cs++) {
      var csr = csData[cs];
      var clsN = csr[0] ? csr[0].toString().trim() : '';
      if (!clsN) continue;
      try {
        var parsedSt = JSON.parse(csr[1] || '[]');
        if (Array.isArray(parsedSt)) classStudentsMap[clsN] = parsedSt;
      } catch (e) {}
    }

    return {
      status: 'success',
      source: 'google-sheet',
      usersList: usersList,
      groups: groups,
      homework: homework,
      timetable: timetable,
      sentLogs: sentLogs,
      bellTimings: bellTimings,
      attendance: attendance,
      classStrengths: classStrengths,
      substitutions: substitutions,
      examTimetable: examTimetable,
      examPatterns: examPatterns,
      examQuestionPapers: examQuestionPapers,
      pushSubscriptions: pushSubscriptions,
      customQuestionTypes: customQuestionTypes,
      savedQuestionPapers: savedQuestionPapers,
      classStudentsMap: classStudentsMap
    };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function saveHomeworkInSheet(record) {
  try {
    var sheetsObj = ensureHomeworkSheetsGAS();
    var hwSheet = sheetsObj.hwSheet;
    var data = hwSheet.getDataRange().getValues();
    var targetDate = formatHwDateValue(record.date);
    var targetClass = (record.className || '').toString().trim();
    var targetSubject = (record.subject || '').toString().trim();

    var items = [];
    var existingId = '';
    for (var i = 1; i < data.length; i++) {
      var r = data[i];
      if (!r[0] && !r[1] && !r[2]) continue;
      var d = formatHwDateValue(r[1]);
      var c = r[2] ? r[2].toString().trim() : '';
      var s = r[3] ? r[3].toString().trim() : '';
      if (d === targetDate && c.toLowerCase() === targetClass.toLowerCase() && s.toLowerCase() === targetSubject.toLowerCase()) {
        existingId = r[0] ? r[0].toString().trim() : '';
        continue;
      }
      items.push([
        r[0] ? r[0].toString().trim() : '',
        d,
        c,
        s,
        r[4] ? r[4].toString().trim() : '',
        r[5] ? r[5].toString().trim() : '',
        r[6] ? r[6].toString().trim() : '',
        r[7] ? r[7].toString().trim() : '',
        r[8] ? r[8].toString().trim() : 'Writing',
        r[9] ? r[9].toString().trim() : '',
        r[10] ? r[10].toString().trim() : '',
        r[11] ? r[11].toString().trim() : '',
        r[12] ? r[12].toString().trim() : ''
      ]);
    }

    var finalId = existingId || record.id || ('HW-' + new Date().getTime());
    items.push([
      finalId,
      targetDate,
      targetClass,
      targetSubject,
      record.teacherName || '',
      record.teacherPhone || '',
      record.description || '',
      record.updatedAt || '',
      record.homeworkType || 'Writing',
      record.videoLink || '',
      record.teacherNote || '',
      record.attachmentUrl || '',
      record.pdfNotesUrl || ''
    ]);

    // Sort datewise (newest date first, then Class, then Subject)
    items.sort(function(a, b) {
      if (a[1] !== b[1]) return b[1] > a[1] ? 1 : -1;
      var clsCmp = a[2].localeCompare(b[2]);
      if (clsCmp !== 0) return clsCmp;
      return a[3].localeCompare(b[3]);
    });

    var header = ['HomeworkID', 'Date', 'Class', 'Subject', 'TeacherName', 'TeacherPhone', 'Description', 'UpdatedAt', 'HomeworkType', 'VideoLink', 'TeacherNote', 'AttachmentUrl', 'PdfNotesUrl'];
    var allRows = [header].concat(items);
    hwSheet.clearContents();
    hwSheet.getRange('B:B').setNumberFormat('@');
    hwSheet.getRange('H:H').setNumberFormat('@');
    hwSheet.getRange(1, 1, allRows.length, 13).setValues(allRows);

    return { status: 'success', id: finalId, message: 'Homework saved datewise to Google Sheet.' };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function deleteHomeworkInSheet(homeworkId) {
  try {
    var sheetsObj = ensureHomeworkSheetsGAS();
    var hwSheet = sheetsObj.hwSheet;
    var data = hwSheet.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) {
      if (data[i][0] && data[i][0].toString().trim() === homeworkId) {
        hwSheet.deleteRow(i + 1);
        return { status: 'success', message: 'Homework deleted from Google Sheet.' };
      }
    }
    return { status: 'error', message: 'Homework entry not found.' };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function escapeHtmlGAS(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function generateHomeworkPdfInDrive(payload) {
  try {
    var className = (payload.className || '').toString().trim();
    var friendlyDate = (payload.friendlyDate || payload.date || '').toString().trim();
    var dateIso = (payload.date || '').toString().trim();
    var classTeacher = (payload.classTeacher || '').toString().trim();
    var items = payload.items || [];
    var tomorrowPeriods = payload.tomorrowPeriods || [];
    var tomorrowDayLabel = (payload.tomorrowDayLabel || "Tomorrow's Timetable").toString();

    var logoDataUri = '';
    try {
      var branding = getBrandingFromSheet();
      var logoUrl = (branding && (branding.appLogoUrl || branding.photoLogoUrl)) || 'https://lh3.googleusercontent.com/d/1stbNALlpjg5CCGlXXX84l29UoolnvrbN';
      var logoIdMatch = String(logoUrl).match(/[-\w]{25,}/);
      if (logoIdMatch) {
        try {
          var logoBlob = DriveApp.getFileById(logoIdMatch[0]).getBlob();
          logoDataUri = 'data:' + (logoBlob.getContentType() || 'image/png') + ';base64,' + Utilities.base64Encode(logoBlob.getBytes());
        } catch (driveLogoErr) {}
      }
      if (!logoDataUri && /^https?:\/\//i.test(logoUrl)) {
        var resp = UrlFetchApp.fetch(logoUrl, { muteHttpExceptions: true, followRedirects: true });
        if (resp.getResponseCode() === 200) {
          var fetchedBlob = resp.getBlob();
          logoDataUri = 'data:' + (fetchedBlob.getContentType() || 'image/png') + ';base64,' + Utilities.base64Encode(fetchedBlob.getBytes());
        }
      }
    } catch (logoErr) {}

    var rowsHtml = '';
    if (items.length === 0) {
      rowsHtml = '<tr><td colspan="3" style="text-align:center;color:#64748b;padding:18px;">No homework entries recorded for this date.</td></tr>';
    } else {
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        var extrasHtml = '';
        if (it.teacherNote) {
          extrasHtml += '<div style="margin-top:6px;padding:5px 8px;background:#fefce8;border-left:3px solid #d97706;font-size:11.5px;color:#713f12;"><strong>Note:</strong> ' + escapeHtmlGAS(it.teacherNote) + '</div>';
        }
        if (it.videoLink) {
          extrasHtml += '<div style="margin-top:5px;font-size:11.5px;"><strong>Video Link:</strong> <a href="' + escapeHtmlGAS(it.videoLink) + '" style="color:#dc2626;">' + escapeHtmlGAS(it.videoLink) + '</a></div>';
        }
        if (it.pdfNotesUrl) {
          extrasHtml += '<div style="margin-top:5px;font-size:11.5px;"><strong>PDF Notes:</strong> <a href="' + escapeHtmlGAS(it.pdfNotesUrl) + '" style="color:#4f46e5;">Open PDF Study Material</a></div>';
        }
        if (it.attachmentUrl) {
          var imgDataUri = '';
          try {
            var idMatch = String(it.attachmentUrl).match(/[-\w]{25,}/);
            if (idMatch) {
              var imgBlob = DriveApp.getFileById(idMatch[0]).getBlob();
              var mime = imgBlob.getContentType() || 'image/jpeg';
              imgDataUri = 'data:' + mime + ';base64,' + Utilities.base64Encode(imgBlob.getBytes());
            }
          } catch (imgErr) {}
          if (imgDataUri) {
            extrasHtml += '<div style="margin-top:6px;"><img src="' + imgDataUri + '" style="max-width:240px;max-height:180px;border-radius:6px;border:1px solid #cbd5e1;" /><br><a href="' + escapeHtmlGAS(it.attachmentUrl) + '" style="font-size:11px;color:#2563eb;">View Full Image</a></div>';
          } else {
            extrasHtml += '<div style="margin-top:5px;font-size:11.5px;"><strong>Image Attachment:</strong> <a href="' + escapeHtmlGAS(it.attachmentUrl) + '" style="color:#2563eb;">View Image</a></div>';
          }
        }
        rowsHtml += '<tr>' +
          '<td style="width:34px;font-weight:700;color:#92400e;font-size:13px;vertical-align:top;">' + (i + 1) + '</td>' +
          '<td style="vertical-align:top;">' +
            '<div style="font-family:Georgia,serif;font-weight:700;font-size:14px;color:#0f172a;">' + escapeHtmlGAS(it.subject) + '</div>' +
            '<div style="font-size:11.5px;color:#1d4ed8;font-weight:600;margin:3px 0 5px 0;">&#128221; Type: ' + escapeHtmlGAS(it.homeworkType || 'Writing') + '</div>' +
            '<div style="white-space:pre-wrap;color:#334155;font-size:12.5px;line-height:1.45;">' + escapeHtmlGAS(it.description) + '</div>' +
            extrasHtml +
          '</td>' +
          '<td style="width:140px;color:#475569;font-size:12px;vertical-align:top;">' + escapeHtmlGAS(it.teacherName || '') + '</td>' +
          '</tr>';
      }
    }

    var ttHtml = '';
    if (tomorrowPeriods && tomorrowPeriods.length > 0) {
      var ordinals = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
      ttHtml += '<div style="margin-top:18px;border:1px solid #e2e8f0;border-radius:8px;padding:12px;background:#f8fafc;">' +
        '<div style="font-size:12px;font-weight:700;color:#92400e;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:6px;">' + escapeHtmlGAS(tomorrowDayLabel) + '</div>' +
        '<div style="font-size:12px;line-height:1.6;color:#334155;">';
      for (var p = 0; p < tomorrowPeriods.length; p++) {
        var label = (ordinals[p] || ((p + 1) + 'th')) + ' Period';
        ttHtml += '<div><strong>' + label + ':</strong> ' + escapeHtmlGAS(tomorrowPeriods[p]) + '</div>';
      }
      ttHtml += '</div></div>';
    }

    var isoParts = String(dateIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    var shortDate = isoParts ? (isoParts[3] + '/' + isoParts[2] + '/' + isoParts[1]) : (friendlyDate || dateIso);
    var logoImgHtml = logoDataUri
      ? '<img src="' + logoDataUri + '" style="width:62px;height:62px;object-fit:contain;border-radius:50%;border:1px solid #e2e8f0;" />'
      : '';

    var html = '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' +
      'body{font-family:Arial,Helvetica,sans-serif;color:#0f172a;margin:26px 30px;}' +
      '.header{display:flex;align-items:center;gap:14px;border-bottom:3px solid #0f172a;padding-bottom:12px;margin-bottom:12px;}' +
      '.school{font-family:Georgia,serif;font-size:24px;font-weight:bold;color:#0f172a;line-height:1.15;}' +
      '.tagline{font-size:11px;color:#92400e;letter-spacing:1.2px;text-transform:uppercase;margin-top:3px;font-weight:600;}' +
      '.addr{font-size:11px;color:#475569;margin-top:3px;}' +
      '.subbar{display:flex;justify-content:space-between;align-items:center;font-size:11px;font-weight:700;color:#92400e;letter-spacing:0.8px;text-transform:uppercase;margin-bottom:10px;}' +
      '.meta-box{display:flex;border:1px solid #cbd5e1;border-radius:8px;margin-bottom:18px;overflow:hidden;}' +
      '.meta-col{flex:1;padding:10px 14px;}' +
      '.meta-col + .meta-col{border-left:1px solid #cbd5e1;}' +
      '.meta-label{font-size:10px;font-weight:700;color:#92400e;letter-spacing:0.6px;text-transform:uppercase;margin-bottom:3px;}' +
      '.meta-val{font-size:14px;color:#0f172a;font-weight:500;}' +
      'table{width:100%;border-collapse:collapse;}' +
      'th{font-size:10.5px;color:#94a3b8;text-transform:uppercase;letter-spacing:0.6px;padding:8px 6px;border-bottom:1px solid #e2e8f0;text-align:left;}' +
      'td{padding:12px 6px;border-bottom:1px solid #e2e8f0;}' +
      '.footer{margin-top:26px;display:flex;justify-content:space-between;font-size:12px;color:#475569;}' +
      '</style></head><body>' +
      '<div class="header">' +
        (logoImgHtml ? '<div>' + logoImgHtml + '</div>' : '') +
        '<div>' +
          '<div class="school">Success School Indi</div>' +
          '<div class="tagline">EDUCATION FOR EXCELLENCE</div>' +
          '<div class="addr">#Bhyavanti Nagar, Indi, Karnataka &bull; +91 99648 82070</div>' +
        '</div>' +
      '</div>' +
      '<div class="subbar">' +
        '<div>DAILY HOMEWORK ASSIGNMENT</div>' +
        '<div>' + escapeHtmlGAS(shortDate) + '</div>' +
      '</div>' +
      '<div class="meta-box">' +
        '<div class="meta-col"><div class="meta-label">CLASS</div><div class="meta-val">' + escapeHtmlGAS(className) + '</div></div>' +
        '<div class="meta-col"><div class="meta-label">TOTAL SUBJECTS</div><div class="meta-val">' + items.length + '</div></div>' +
      '</div>' +
      '<table><thead><tr><th style="width:34px;">#</th><th>SUBJECT &amp; ASSIGNMENT</th><th style="width:140px;">TEACHER</th></tr></thead>' +
      '<tbody>' + rowsHtml + '</tbody></table>' +
      ttHtml +
      '<div class="footer">' +
      '<div>Class Teacher: <strong>' + escapeHtmlGAS(classTeacher) + '</strong></div>' +
      '<div>Principal / Coordinator</div>' +
      '</div></body></html>';

    var blob = HtmlService.createHtmlOutput(html).getAs('application/pdf');
    var safeClass = className.replace(/[^a-zA-Z0-9_-]/g, '_');
    var timeSuffix = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'HHmmss');
    var fileName = 'Homework_' + safeClass + '_' + (dateIso || 'Notice') + '_' + timeSuffix + '.pdf';
    blob.setName(fileName);

    var rootFolder = DriveApp.getFolderById(DRIVE_ROOT_FOLDER_ID);
    var subFolders = rootFolder.getFoldersByName('Daily Homework PDFs');
    var pdfFolder = subFolders.hasNext() ? subFolders.next() : rootFolder.createFolder('Daily Homework PDFs');
    try {
      pdfFolder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (shareFolderErr) {}

    var file = pdfFolder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    var pdfUrl = 'https://drive.google.com/file/d/' + file.getId() + '/view?usp=drivesdk';

    return { status: 'success', pdfUrl: pdfUrl, fileName: fileName };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function uploadHomeworkFileToDrive(payload) {
  try {
    var fileName = (payload.fileName || ('homework_' + new Date().getTime())).toString();
    var contentType = (payload.contentType || 'application/octet-stream').toString();
    var base64Data = (payload.base64Data || '').toString();
    if (base64Data.indexOf(',') !== -1) {
      base64Data = base64Data.split(',')[1];
    }
    if (!base64Data) {
      return { status: 'error', message: 'Empty file data.' };
    }

    var bytes = Utilities.base64Decode(base64Data);
    var blob = Utilities.newBlob(bytes, contentType, fileName);

    // Save homework photos/images in a separate Drive folder outside the Gallery root folder
    var myDriveRoot = DriveApp.getRootFolder();
    var subFolders = myDriveRoot.getFoldersByName('Daily Homework Attachments');
    var targetFolder = subFolders.hasNext() ? subFolders.next() : myDriveRoot.createFolder('Daily Homework Attachments');
    try {
      targetFolder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (eShare) {}

    var file = targetFolder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    var url = 'https://drive.google.com/file/d/' + file.getId() + '/view?usp=drivesdk';
    return { status: 'success', url: url, fileName: file.getName() };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function markHomeworkSentInSheet(payload) {
  try {
    var sheetsObj = ensureHomeworkSheetsGAS();
    var sentSheet = sheetsObj.sentSheet;
    var targetDate = formatHwDateValue(payload.date);
    var targetClass = (payload.className || '').toString().trim();
    var classTeacher = (payload.classTeacher || '').toString().trim();
    var sentAt = (payload.sentAt || Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd HH:mm:ss') + ' IST').toString();
    var subjectsCount = payload.subjectsCount || 0;
    var pdfUrl = (payload.pdfUrl || '').toString().trim();

    var data = sentSheet.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) {
      var d = formatHwDateValue(data[i][0]);
      var c = data[i][1] ? data[i][1].toString().trim() : '';
      if (d === targetDate && c.toLowerCase() === targetClass.toLowerCase()) {
        sentSheet.getRange(i + 1, 1, 1, 6).setValues([[targetDate, targetClass, classTeacher, sentAt, subjectsCount, pdfUrl]]);
        return { status: 'success', sentAt: sentAt };
      }
    }
    sentSheet.appendRow([targetDate, targetClass, classTeacher, sentAt, subjectsCount, pdfUrl]);
    return { status: 'success', sentAt: sentAt };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function saveBellTimingsInSheet(payload) {
  try {
    var sheetsObj = ensureHomeworkSheetsGAS();
    var bellSheet = sheetsObj.bellSheet;
    var classes = payload.classes || [];
    var dayType = (payload.dayType || 'Weekday').toString().trim();
    var slotsJson = JSON.stringify(payload.slots || []);

    if (!classes.length) {
      return { status: 'error', message: 'Select at least one class.' };
    }

    var data = bellSheet.getDataRange().getValues();
    var rows = [];
    for (var i = 1; i < data.length; i++) {
      var r = data[i];
      if (!r[0]) continue;
      var c = r[0].toString().trim();
      var dt = r[1] ? r[1].toString().trim() : 'Weekday';
      var isTarget = false;
      for (var k = 0; k < classes.length; k++) {
        if (c.toLowerCase() === classes[k].toString().trim().toLowerCase() && dt.toLowerCase() === dayType.toLowerCase()) {
          isTarget = true;
          break;
        }
      }
      if (!isTarget) {
        rows.push([c, dt, r[2] ? r[2].toString() : '[]']);
      }
    }

    for (var j = 0; j < classes.length; j++) {
      rows.push([classes[j].toString().trim(), dayType, slotsJson]);
    }

    bellSheet.clearContents();
    var allRows = [['Class', 'DayType', 'SlotsJSON']].concat(rows);
    bellSheet.getRange(1, 1, allRows.length, 3).setValues(allRows);

    // Ensure any newly added classes also reflect in ClassStrengths sheet
    var strengthsSheet = sheetsObj.strengthsSheet;
    if (strengthsSheet) {
      var stData = strengthsSheet.getDataRange().getValues();
      var existingClasses = {};
      for (var sIdx = 1; sIdx < stData.length; sIdx++) {
        if (stData[sIdx][0]) {
          existingClasses[stData[sIdx][0].toString().trim().toLowerCase()] = true;
        }
      }
      var addedStrengthRows = [];
      for (var cIdx = 0; cIdx < classes.length; cIdx++) {
        var clsName = classes[cIdx].toString().trim();
        if (clsName && !existingClasses[clsName.toLowerCase()]) {
          existingClasses[clsName.toLowerCase()] = true;
          addedStrengthRows.push([clsName, 0]);
        }
      }
      if (addedStrengthRows.length > 0) {
        var startRow = Math.max(2, strengthsSheet.getLastRow() + 1);
        strengthsSheet.getRange(startRow, 1, addedStrengthRows.length, 2).setValues(addedStrengthRows);
      }
    }

    return { status: 'success', message: 'Period timings saved for ' + classes.length + ' class(es).' };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function saveAttendanceInSheet(payload) {
  try {
    var sheetsObj = ensureHomeworkSheetsGAS();
    var attSheet = sheetsObj.attSheet;
    var targetDate = formatHwDateValue(payload.date);
    var targetClass = (payload.className || '').toString().trim();
    var totalStudents = Number(payload.totalStudents || 0);
    var present = Number(payload.present || 0);
    var absent = Number(payload.absent || 0);
    var markedBy = (payload.markedBy || '').toString().trim();
    var markedAt = (payload.markedAt || Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd HH:mm:ss') + ' IST').toString();
    var notes = (payload.notes || '').toString().trim();

    // Also remember class strength in ClassStrength tab
    if (totalStudents > 0) {
      saveClassStrengthsInSheet({ strengths: [{ className: targetClass, totalStrength: totalStudents }] });
    }

    var data = attSheet.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) {
      var d = formatHwDateValue(data[i][0]);
      var c = data[i][1] ? data[i][1].toString().trim() : '';
      if (d === targetDate && c.toLowerCase() === targetClass.toLowerCase()) {
        attSheet.getRange(i + 1, 1, 1, 8).setValues([[targetDate, targetClass, totalStudents, present, absent, markedBy, markedAt, notes]]);
        return { status: 'success', markedAt: markedAt, message: 'Attendance updated for ' + targetClass + '.' };
      }
    }
    attSheet.appendRow([targetDate, targetClass, totalStudents, present, absent, markedBy, markedAt, notes]);
    return { status: 'success', markedAt: markedAt, message: 'Attendance marked for ' + targetClass + '.' };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function saveClassStrengthsInSheet(payload) {
  try {
    var sheetsObj = ensureHomeworkSheetsGAS();
    var stSheet = sheetsObj.strengthSheet;
    var updates = payload.strengths || [];
    var data = stSheet.getDataRange().getValues();
    var map = {};
    for (var i = 1; i < data.length; i++) {
      if (data[i][0]) {
        map[data[i][0].toString().trim()] = data[i][1] ? Number(data[i][1]) : 0;
      }
    }
    for (var j = 0; j < updates.length; j++) {
      var u = updates[j];
      if (u && u.className) {
        map[u.className.toString().trim()] = Math.max(0, Number(u.totalStrength || 0));
      }
    }
    var rows = [['Class', 'TotalStrength']];
    for (var k in map) {
      if (Object.prototype.hasOwnProperty.call(map, k)) {
        rows.push([k, map[k]]);
      }
    }
    stSheet.clearContents();
    stSheet.getRange(1, 1, rows.length, 2).setValues(rows);
    return { status: 'success', message: 'Class strengths saved.' };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function saveSubstitutionsInSheet(payload) {
  try {
    var sheetsObj = ensureHomeworkSheetsGAS();
    var subSheet = sheetsObj.subSheet;
    var entries = payload.entries || [];
    var payloadDate = formatHwDateValue(payload.date || '');
    var data = subSheet.getDataRange().getValues();
    var rows = [];
    for (var i = 1; i < data.length; i++) {
      var r = data[i];
      if (!r[0] && !r[1]) continue;
      var d = formatHwDateValue(r[1]);
      var c = r[2] ? r[2].toString().trim() : '';
      var p = r[3] ? Number(r[3]) : 0;
      var replaced = false;
      for (var j = 0; j < entries.length; j++) {
        var e = entries[j];
        var eDate = formatHwDateValue(e.date || payloadDate);
        if (eDate === d && String(e.className || '').toLowerCase() === c.toLowerCase() && Number(e.period) === p) {
          replaced = true;
          break;
        }
      }
      if (!replaced) {
        rows.push([
          r[0] ? r[0].toString().trim() : '',
          d, c, p,
          r[4] ? r[4].toString().trim() : '',
          r[5] ? r[5].toString().trim() : '',
          r[6] ? r[6].toString().trim() : '',
          r[7] ? r[7].toString().trim() : '',
          r[8] ? r[8].toString().trim() : ''
        ]);
      }
    }

    for (var k = 0; k < entries.length; k++) {
      var ent = entries[k];
      if (!ent.substituteTeacher) continue;
      rows.push([
        ent.id || ent.subId || ('SUB-' + new Date().getTime() + '-' + k),
        formatHwDateValue(ent.date || payloadDate),
        ent.className,
        Number(ent.period),
        ent.subject || '',
        ent.absentTeacher || '',
        ent.substituteTeacher,
        ent.assignedBy || payload.assignedBy || '',
        ent.updatedAt || payload.updatedAt || ''
      ]);
    }

    rows.sort(function(a, b) {
      if (a[1] !== b[1]) return b[1] > a[1] ? 1 : -1;
      return Number(a[3]) - Number(b[3]);
    });

    var header = ['SubID', 'Date', 'Class', 'Period', 'Subject', 'AbsentTeacher', 'SubstituteTeacher', 'AssignedBy', 'UpdatedAt'];
    var allRows = [header].concat(rows);
    subSheet.clearContents();
    subSheet.getRange('B:B').setNumberFormat('@');
    subSheet.getRange('I:I').setNumberFormat('@');
    subSheet.getRange(1, 1, allRows.length, 9).setValues(allRows);

    var savedForDate = [];
    for (var m = 0; m < rows.length; m++) {
      if (!payloadDate || rows[m][1] === payloadDate) {
        savedForDate.push({
          subId: rows[m][0],
          date: rows[m][1],
          className: rows[m][2],
          period: Number(rows[m][3]),
          subject: rows[m][4],
          absentTeacher: rows[m][5],
          substituteTeacher: rows[m][6],
          assignedBy: rows[m][7],
          updatedAt: rows[m][8]
        });
      }
    }

    return { status: 'success', message: 'Substitutions saved.', savedSubstitutions: savedForDate };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function deleteSubstitutionInSheet(subId) {
  try {
    var sheetsObj = ensureHomeworkSheetsGAS();
    var subSheet = sheetsObj.subSheet;
    var data = subSheet.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) {
      if (data[i][0] && data[i][0].toString().trim() === subId) {
        subSheet.deleteRow(i + 1);
        return { status: 'success', message: 'Substitution deleted.' };
      }
    }
    return { status: 'error', message: 'Substitution not found.' };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function generateSubstitutionPdfInDrive(payload) {
  try {
    var dateIso = (payload.date || '').toString().trim();
    var friendlyDate = (payload.friendlyDate || dateIso).toString().trim();
    var items = payload.items || payload.entries || [];

    var logoDataUri = '';
    try {
      var branding = getBrandingFromSheet();
      var logoUrl = (branding && (branding.appLogoUrl || branding.photoLogoUrl)) || 'https://lh3.googleusercontent.com/d/1stbNALlpjg5CCGlXXX84l29UoolnvrbN';
      var logoIdMatch = String(logoUrl).match(/[-\w]{25,}/);
      if (logoIdMatch) {
        try {
          var logoBlob = DriveApp.getFileById(logoIdMatch[0]).getBlob();
          logoDataUri = 'data:' + (logoBlob.getContentType() || 'image/png') + ';base64,' + Utilities.base64Encode(logoBlob.getBytes());
        } catch (e1) {}
      }
      if (!logoDataUri && /^https?:\/\//i.test(logoUrl)) {
        var resp = UrlFetchApp.fetch(logoUrl, { muteHttpExceptions: true, followRedirects: true });
        if (resp.getResponseCode() === 200) {
          var fb = resp.getBlob();
          logoDataUri = 'data:' + (fb.getContentType() || 'image/png') + ';base64,' + Utilities.base64Encode(fb.getBytes());
        }
      }
    } catch (logoErr) {}

    var rowsHtml = '';
    if (items.length === 0) {
      rowsHtml = '<tr><td colspan="6" style="text-align:center;color:#64748b;padding:16px;">No substitutions assigned for this date.</td></tr>';
    } else {
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        rowsHtml += '<tr>' +
          '<td style="text-align:center;font-weight:700;">' + (i + 1) + '</td>' +
          '<td><strong>' + escapeHtmlGAS(it.className) + '</strong><br><span style="font-size:11px;color:#4f46e5;">Period ' + escapeHtmlGAS(it.period) + '</span></td>' +
          '<td>' + escapeHtmlGAS(it.subject) + '</td>' +
          '<td>' + escapeHtmlGAS(it.absentTeacher) + '</td>' +
          '<td><strong>' + escapeHtmlGAS(it.substituteTeacher) + '</strong></td>' +
          '<td style="height:36px;"></td>' +
          '</tr>';
      }
    }

    var logoImgHtml = logoDataUri
      ? '<img src="' + logoDataUri + '" style="width:58px;height:58px;object-fit:contain;border-radius:50%;border:1px solid #e2e8f0;" />'
      : '';

    var html = '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' +
      'body{font-family:Arial,Helvetica,sans-serif;color:#0f172a;margin:24px 28px;}' +
      '.header{display:flex;align-items:center;gap:14px;border-bottom:3px solid #0f172a;padding-bottom:12px;margin-bottom:12px;}' +
      '.school{font-family:Georgia,serif;font-size:23px;font-weight:bold;color:#0f172a;}' +
      '.tagline{font-size:11px;color:#92400e;letter-spacing:1.1px;text-transform:uppercase;font-weight:600;}' +
      '.addr{font-size:11px;color:#475569;margin-top:2px;}' +
      '.subbar{display:flex;justify-content:space-between;background:#eef2ff;padding:10px 14px;border-radius:8px;font-size:12px;font-weight:700;color:#1e1b4b;margin-bottom:16px;}' +
      'table{width:100%;border-collapse:collapse;font-size:12px;}' +
      'th{background:#0f172a;color:#fff;padding:8px;text-align:left;font-size:11px;text-transform:uppercase;}' +
      'td{border:1px solid #cbd5e1;padding:8px;vertical-align:middle;}' +
      '.footer{margin-top:28px;display:flex;justify-content:space-between;font-size:12px;color:#475569;}' +
      '</style></head><body>' +
      '<div class="header">' +
        (logoImgHtml ? '<div>' + logoImgHtml + '</div>' : '') +
        '<div>' +
          '<div class="school">Success School Indi</div>' +
          '<div class="tagline">EDUCATION FOR EXCELLENCE</div>' +
          '<div class="addr">#Bhyavanti Nagar, Indi, Karnataka &bull; +91 99648 82070</div>' +
        '</div>' +
      '</div>' +
      '<div class="subbar"><div>SUBSTITUTION &amp; SIGNATURE SHEET</div><div>' + escapeHtmlGAS(friendlyDate) + '</div></div>' +
      '<table><thead><tr><th style="width:32px;text-align:center;">#</th><th>Class &amp; Period</th><th>Subject</th><th>In Place Of</th><th>Substitute Teacher</th><th style="width:120px;">Signature</th></tr></thead>' +
      '<tbody>' + rowsHtml + '</tbody></table>' +
      '<div class="footer"><div>Prepared by: Administration</div><div>Principal Signature</div></div>' +
      '</body></html>';

    var blob = HtmlService.createHtmlOutput(html).getAs('application/pdf');
    var timeSuffix = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'HHmmss');
    var fileName = 'Substitution_' + (dateIso || 'List') + '_' + timeSuffix + '.pdf';
    blob.setName(fileName);

    var rootFolder = DriveApp.getFolderById(DRIVE_ROOT_FOLDER_ID);
    var subFolders = rootFolder.getFoldersByName('Daily Substitutions PDFs');
    var pdfFolder = subFolders.hasNext() ? subFolders.next() : rootFolder.createFolder('Daily Substitutions PDFs');
    try {
      pdfFolder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (e2) {}

    var file = pdfFolder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return { status: 'success', pdfUrl: 'https://drive.google.com/file/d/' + file.getId() + '/view?usp=drivesdk', fileName: fileName };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function saveExamPatternInSheet(payload) {
  try {
    var sheetsObj = ensureHomeworkSheetsGAS();
    var sheet = sheetsObj.examPatSheet;
    var data = sheet.getDataRange().getValues();

    var finalId = (payload.id || '').toString().trim();
    var academicYear = (payload.academicYear || '2026-27').toString().trim();
    var examName = (payload.examName || '').toString().trim();
    var className = (payload.className || '').toString().trim();
    var section = (payload.section || '').toString().trim();
    var subject = (payload.subject || '').toString().trim();
    var teacher = (payload.teacher || '').toString().trim();
    var examDate = formatHwDateValue(payload.examDate || '');
    var duration = (payload.duration || '').toString().trim();
    var maxMarks = Number(payload.maxMarks || 0);
    var instructions = (payload.instructions || '').toString().trim();
    var qStructJson = JSON.stringify(payload.questionStructure || []);
    var syllabus = (payload.syllabus || '').toString();
    var totalQuestions = Number(payload.totalQuestions || 0);
    var totalMarks = Number(payload.totalMarks || 0);
    var updatedBy = (payload.updatedBy || teacher).toString().trim();
    var updatedAt = (payload.updatedAt || Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd HH:mm:ss') + ' IST').toString();

    var targetRow = -1;
    for (var i = 1; i < data.length; i++) {
      var r = data[i];
      if (finalId && r[0] && r[0].toString().trim() === finalId) {
        targetRow = i + 1;
        break;
      }
      if (!finalId &&
          String(r[1] || '').trim().toLowerCase() === academicYear.toLowerCase() &&
          String(r[2] || '').trim().toLowerCase() === examName.toLowerCase() &&
          String(r[3] || '').trim().toLowerCase() === className.toLowerCase() &&
          String(r[4] || '').trim().toLowerCase() === section.toLowerCase() &&
          String(r[5] || '').trim().toLowerCase() === subject.toLowerCase()) {
        targetRow = i + 1;
        finalId = r[0] ? r[0].toString().trim() : ('EXM-' + new Date().getTime());
        break;
      }
    }

    if (!finalId) {
      finalId = 'EXM-' + new Date().getTime();
    }

    var rowValues = [
      finalId, academicYear, examName, className, section, subject, teacher,
      examDate, duration, maxMarks, instructions, qStructJson, syllabus,
      totalQuestions, totalMarks, updatedBy, updatedAt
    ];

    if (targetRow > 0) {
      sheet.getRange(targetRow, 1, 1, 17).setValues([rowValues]);
    } else {
      sheet.appendRow(rowValues);
      targetRow = sheet.getLastRow();
    }
    sheet.getRange(targetRow, 8).setNumberFormat('@');
    sheet.getRange(targetRow, 17).setNumberFormat('@');

    return { status: 'success', id: finalId, message: 'Examination pattern saved to Google Sheet!' };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function deleteExamPatternInSheet(examId) {
  try {
    var sheetsObj = ensureHomeworkSheetsGAS();
    var sheet = sheetsObj.examPatSheet;
    var data = sheet.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) {
      if (data[i][0] && data[i][0].toString().trim() === examId) {
        sheet.deleteRow(i + 1);
        return { status: 'success', message: 'Examination pattern deleted.' };
      }
    }
    return { status: 'error', message: 'Examination pattern not found.' };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function generateExamPatternPdfInDrive(payload) {
  try {
    var p = payload || {};
    var logoDataUri = '';
    try {
      var branding = getBrandingFromSheet();
      var logoUrl = (branding && (branding.appLogoUrl || branding.photoLogoUrl)) || 'https://lh3.googleusercontent.com/d/1stbNALlpjg5CCGlXXX84l29UoolnvrbN';
      var logoIdMatch = String(logoUrl).match(/[-\w]{25,}/);
      if (logoIdMatch) {
        try {
          var logoBlob = DriveApp.getFileById(logoIdMatch[0]).getBlob();
          logoDataUri = 'data:' + (logoBlob.getContentType() || 'image/png') + ';base64,' + Utilities.base64Encode(logoBlob.getBytes());
        } catch (e1) {}
      }
    } catch (logoErr) {}

    var logoImgHtml = logoDataUri
      ? '<img src="' + logoDataUri + '" style="width:56px;height:56px;object-fit:contain;border-radius:50%;border:1px solid #e2e8f0;" />'
      : '';

    var qList = p.questionStructure || [];
    var qRowsHtml = '';
    for (var i = 0; i < qList.length; i++) {
      var q = qList[i];
      var qTot = (Number(q.count || 0) * Number(q.marksEach || 0));
      qRowsHtml += '<tr>' +
        '<td style="text-align:center;">' + (i + 1) + '</td>' +
        '<td><strong>' + escapeHtmlGAS(q.type) + '</strong></td>' +
        '<td style="text-align:center;">' + escapeHtmlGAS(q.count) + '</td>' +
        '<td style="text-align:center;">' + escapeHtmlGAS(q.marksEach) + '</td>' +
        '<td style="text-align:center;font-weight:700;">' + qTot + '</td>' +
        '</tr>';
    }
    if (!qRowsHtml) {
      qRowsHtml = '<tr><td colspan="5" style="text-align:center;color:#64748b;">No question structure added.</td></tr>';
    }

    var syllabusHtml = escapeHtmlGAS(p.syllabus || '').replace(/\n/g, '<br>');
    var instHtml = escapeHtmlGAS(p.instructions || '').replace(/\n/g, '<br>');

    var html = '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' +
      'body{font-family:Arial,Helvetica,sans-serif;color:#0f172a;margin:24px 28px;font-size:12px;}' +
      '.header{display:flex;align-items:center;gap:14px;border-bottom:3px solid #7f1d1d;padding-bottom:12px;margin-bottom:14px;}' +
      '.school{font-family:Georgia,serif;font-size:22px;font-weight:bold;color:#7f1d1d;}' +
      '.tagline{font-size:11px;color:#92400e;letter-spacing:1px;text-transform:uppercase;font-weight:600;}' +
      '.addr{font-size:11px;color:#475569;margin-top:2px;}' +
      '.subbar{display:flex;justify-content:space-between;background:#fef2f2;padding:10px 14px;border-radius:8px;font-size:12px;font-weight:700;color:#7f1d1d;margin-bottom:14px;}' +
      '.meta{width:100%;border-collapse:collapse;margin-bottom:14px;}' +
      '.meta td{border:1px solid #cbd5e1;padding:6px 10px;}' +
      '.meta .lbl{background:#f8fafc;font-weight:700;color:#334155;width:18%;}' +
      '.qtable{width:100%;border-collapse:collapse;margin-bottom:14px;}' +
      '.qtable th{background:#1e293b;color:#fff;padding:7px 8px;font-size:11px;text-transform:uppercase;}' +
      '.qtable td{border:1px solid #cbd5e1;padding:7px 8px;}' +
      '.box{border:1px solid #cbd5e1;border-radius:8px;padding:10px 12px;margin-bottom:12px;background:#fff;}' +
      '.box-title{font-weight:700;color:#7f1d1d;margin-bottom:6px;text-transform:uppercase;font-size:11px;}' +
      '</style></head><body>' +
      '<div class="header">' +
        (logoImgHtml ? '<div>' + logoImgHtml + '</div>' : '') +
        '<div>' +
          '<div class="school">Success School Indi</div>' +
          '<div class="tagline">EDUCATION FOR EXCELLENCE</div>' +
          '<div class="addr">#Bhyavanti Nagar, Indi, Karnataka &bull; +91 99648 82070</div>' +
        '</div>' +
      '</div>' +
      '<div class="subbar"><div>EXAMINATION PATTERN &amp; SYLLABUS</div><div>Academic Year: ' + escapeHtmlGAS(p.academicYear || '2026-27') + '</div></div>' +
      '<table class="meta">' +
        '<tr><td class="lbl">Exam Name</td><td><strong>' + escapeHtmlGAS(p.examName) + '</strong></td><td class="lbl">Class</td><td><strong>' + escapeHtmlGAS(p.className) + (p.section ? ' (' + escapeHtmlGAS(p.section) + ')' : '') + '</strong></td></tr>' +
        '<tr><td class="lbl">Subject</td><td><strong>' + escapeHtmlGAS(p.subject) + '</strong></td><td class="lbl">Teacher</td><td>' + escapeHtmlGAS(p.teacher) + '</td></tr>' +
        '<tr><td class="lbl">Exam Date</td><td>' + escapeHtmlGAS(p.friendlyDate || p.examDate) + '</td><td class="lbl">Duration / Marks</td><td>' + escapeHtmlGAS(p.duration || '-') + ' &bull; Max Marks: <strong>' + escapeHtmlGAS(p.maxMarks) + '</strong></td></tr>' +
      '</table>' +
      '<table class="qtable"><thead><tr><th style="width:36px;">#</th><th style="text-align:left;">Question Type</th><th>No. of Qs</th><th>Marks Each</th><th>Total</th></tr></thead><tbody>' +
      qRowsHtml +
      '<tr style="background:#f8fafc;font-weight:700;"><td colspan="2" style="text-align:right;">TOTAL</td><td style="text-align:center;">' + escapeHtmlGAS(p.totalQuestions || 0) + '</td><td></td><td style="text-align:center;">' + escapeHtmlGAS(p.totalMarks || 0) + '</td></tr>' +
      '</tbody></table>' +
      (syllabusHtml ? '<div class="box"><div class="box-title">Syllabus</div><div>' + syllabusHtml + '</div></div>' : '') +
      (instHtml ? '<div class="box"><div class="box-title">Instructions</div><div>' + instHtml + '</div></div>' : '') +
      '</body></html>';

    var blob = HtmlService.createHtmlOutput(html).getAs('application/pdf');
    var safeCls = (p.className || 'Class').replace(/[^a-zA-Z0-9_-]/g, '_');
    var safeSub = (p.subject || 'Subject').replace(/[^a-zA-Z0-9_-]/g, '_');
    var fileName = 'ExamPattern_' + safeCls + '_' + safeSub + '_' + Utilities.formatDate(new Date(), 'Asia/Kolkata', 'HHmmss') + '.pdf';
    blob.setName(fileName);

    var myDriveRoot = DriveApp.getRootFolder();
    var subFolders = myDriveRoot.getFoldersByName('Examination Pattern PDFs');
    var pdfFolder = subFolders.hasNext() ? subFolders.next() : myDriveRoot.createFolder('Examination Pattern PDFs');
    try {
      pdfFolder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (e2) {}

    var file = pdfFolder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return { status: 'success', pdfUrl: 'https://drive.google.com/file/d/' + file.getId() + '/view?usp=drivesdk', fileName: fileName };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function generateConsolidatedExamPdfInDrive(payload) {
  try {
    var p = payload || {};
    var items = p.items || [];
    var logoDataUri = '';
    try {
      var branding = getBrandingFromSheet();
      var logoUrl = (branding && (branding.appLogoUrl || branding.photoLogoUrl)) || 'https://lh3.googleusercontent.com/d/1stbNALlpjg5CCGlXXX84l29UoolnvrbN';
      var logoIdMatch = String(logoUrl).match(/[-\w]{25,}/);
      if (logoIdMatch) {
        try {
          var logoBlob = DriveApp.getFileById(logoIdMatch[0]).getBlob();
          logoDataUri = 'data:' + (logoBlob.getContentType() || 'image/png') + ';base64,' + Utilities.base64Encode(logoBlob.getBytes());
        } catch (e1) {}
      }
    } catch (logoErr) {}

    var logoImgHtml = logoDataUri
      ? '<img src="' + logoDataUri + '" style="width:56px;height:56px;object-fit:contain;border-radius:50%;border:1px solid #e2e8f0;" />'
      : '';

    var cardsHtml = '';
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var qRows = '';
      var qList = it.questionStructure || [];
      for (var j = 0; j < qList.length; j++) {
        var q = qList[j];
        var qTot = (Number(q.count || 0) * Number(q.marksEach || 0));
        qRows += '<tr><td>' + escapeHtmlGAS(q.type) + '</td><td style="text-align:center;">' + escapeHtmlGAS(q.count) + '</td><td style="text-align:center;">' + escapeHtmlGAS(q.marksEach) + '</td><td style="text-align:center;font-weight:700;">' + qTot + '</td></tr>';
      }
      cardsHtml += '<div class="subcard">' +
        '<div class="subhead"><span>' + (i + 1) + '. ' + escapeHtmlGAS(it.subject) + '</span><span>Date: ' + escapeHtmlGAS(it.friendlyDate || it.examDate || '-') + ' &bull; Max Marks: ' + escapeHtmlGAS(it.maxMarks || 0) + '</span></div>' +
        (qRows ? '<table class="qt"><thead><tr><th style="text-align:left;">Question Type</th><th>Qs</th><th>Marks</th><th>Total</th></tr></thead><tbody>' + qRows + '</tbody></table>' : '') +
        (it.syllabus ? '<div class="syl"><strong>Syllabus:</strong> ' + escapeHtmlGAS(it.syllabus).replace(/\n/g, '<br>') + '</div>' : '') +
        (it.instructions ? '<div class="syl"><strong>Instructions:</strong> ' + escapeHtmlGAS(it.instructions).replace(/\n/g, '<br>') + '</div>' : '') +
      '</div>';
    }
    if (!cardsHtml) {
      cardsHtml = '<p style="color:#64748b;">No subject patterns submitted yet.</p>';
    }

    var html = '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' +
      'body{font-family:Arial,Helvetica,sans-serif;color:#0f172a;margin:22px 26px;font-size:11.5px;}' +
      '.header{display:flex;align-items:center;gap:14px;border-bottom:3px solid #7f1d1d;padding-bottom:10px;margin-bottom:12px;}' +
      '.school{font-family:Georgia,serif;font-size:21px;font-weight:bold;color:#7f1d1d;}' +
      '.tagline{font-size:10.5px;color:#92400e;letter-spacing:1px;text-transform:uppercase;font-weight:600;}' +
      '.addr{font-size:10.5px;color:#475569;margin-top:2px;}' +
      '.subbar{display:flex;justify-content:space-between;background:#fef2f2;padding:8px 12px;border-radius:8px;font-size:12px;font-weight:700;color:#7f1d1d;margin-bottom:12px;}' +
      '.subcard{border:1px solid #cbd5e1;border-radius:8px;padding:10px;margin-bottom:10px;page-break-inside:avoid;}' +
      '.subhead{display:flex;justify-content:space-between;font-weight:700;color:#1e293b;margin-bottom:6px;border-bottom:1px solid #e2e8f0;padding-bottom:4px;}' +
      '.qt{width:100%;border-collapse:collapse;margin-bottom:6px;font-size:11px;}' +
      '.qt th{background:#1e293b;color:#fff;padding:4px 6px;}' +
      '.qt td{border:1px solid #cbd5e1;padding:4px 6px;}' +
      '.syl{margin-top:4px;line-height:1.4;}' +
      '</style></head><body>' +
      '<div class="header">' + (logoImgHtml ? '<div>' + logoImgHtml + '</div>' : '') +
        '<div><div class="school">Success School Indi</div><div class="tagline">EDUCATION FOR EXCELLENCE</div><div class="addr">#Bhyavanti Nagar, Indi, Karnataka &bull; +91 99648 82070</div></div>' +
      '</div>' +
      '<div class="subbar"><div>' + escapeHtmlGAS(p.examName || 'EXAMINATION') + ' &mdash; ' + escapeHtmlGAS(p.className || '') + '</div><div>Consolidated Blueprint</div></div>' +
      cardsHtml +
      '</body></html>';

    var blob = HtmlService.createHtmlOutput(html).getAs('application/pdf');
    var safeCls = (p.className || 'Class').replace(/[^a-zA-Z0-9_-]/g, '_');
    var fileName = 'ConsolidatedExam_' + safeCls + '_' + Utilities.formatDate(new Date(), 'Asia/Kolkata', 'HHmmss') + '.pdf';
    blob.setName(fileName);

    var myDriveRoot = DriveApp.getRootFolder();
    var subFolders = myDriveRoot.getFoldersByName('Examination Pattern PDFs');
    var pdfFolder = subFolders.hasNext() ? subFolders.next() : myDriveRoot.createFolder('Examination Pattern PDFs');
    try { pdfFolder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e2) {}

    var file = pdfFolder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return { status: 'success', pdfUrl: 'https://drive.google.com/file/d/' + file.getId() + '/view?usp=drivesdk', fileName: fileName };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function uploadExamPaperPdfToDrive(payload) {
  try {
    var p = payload || {};
    var fileName = (p.fileName || ('QuestionPaper_' + new Date().getTime() + '.pdf')).toString();
    var contentType = (p.contentType || 'application/pdf').toString();
    var base64Data = (p.base64Data || '').toString();
    if (base64Data.indexOf(',') !== -1) {
      base64Data = base64Data.split(',')[1];
    }
    if (!base64Data) {
      return { status: 'error', message: 'Empty PDF data.' };
    }

    var bytes = Utilities.base64Decode(base64Data);
    var blob = Utilities.newBlob(bytes, contentType, fileName);

    var myDriveRoot = DriveApp.getRootFolder();
    var subFolders = myDriveRoot.getFoldersByName('Examination Question Papers');
    var targetFolder = subFolders.hasNext() ? subFolders.next() : myDriveRoot.createFolder('Examination Question Papers');
    try { targetFolder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (eShare) {}

    var file = targetFolder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    var fileUrl = 'https://drive.google.com/file/d/' + file.getId() + '/view?usp=drivesdk';

    var sheetsObj = ensureHomeworkSheetsGAS();
    var sheet = sheetsObj.examPaperSheet;
    var data = sheet.getDataRange().getValues();
    var examName = (p.examName || '').toString().trim();
    var className = (p.className || '').toString().trim();
    var subject = (p.subject || '').toString().trim();
    var examDate = formatHwDateValue(p.examDate || '');
    var uploadedBy = (p.uploadedBy || '').toString().trim();
    var updatedAt = (p.updatedAt || Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd HH:mm:ss') + ' IST').toString();

    var targetRow = -1;
    var finalId = '';
    var existingPrintType = 'Single Side';
    for (var i = 1; i < data.length; i++) {
      var r = data[i];
      if (String(r[1] || '').trim().toLowerCase() === examName.toLowerCase() &&
          String(r[2] || '').trim().toLowerCase() === className.toLowerCase() &&
          String(r[3] || '').trim().toLowerCase() === subject.toLowerCase()) {
        targetRow = i + 1;
        finalId = r[0] ? r[0].toString().trim() : ('QP-' + new Date().getTime());
        if (r[11]) existingPrintType = r[11].toString().trim();
        break;
      }
    }
    if (!finalId) finalId = 'QP-' + new Date().getTime();
    var printType = (p.printType || existingPrintType || 'Single Side').toString().trim();

    var rowValues = [finalId, examName, className, subject, examDate, file.getName(), fileUrl, uploadedBy, updatedAt, '', '', printType];
    if (targetRow > 0) {
      sheet.getRange(targetRow, 1, 1, 12).setValues([rowValues]);
    } else {
      sheet.appendRow(rowValues);
      targetRow = sheet.getLastRow();
    }
    sheet.getRange(targetRow, 5).setNumberFormat('@');
    sheet.getRange(targetRow, 9).setNumberFormat('@');
    sheet.getRange(targetRow, 11).setNumberFormat('@');

    return {
      status: 'success',
      id: finalId,
      fileName: file.getName(),
      fileUrl: fileUrl,
      message: 'Question paper PDF uploaded!'
    };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function markExamPaperPrintedInSheet(payload) {
  try {
    var p = payload || {};
    var sheetsObj = ensureHomeworkSheetsGAS();
    var sheet = sheetsObj.examPaperSheet;
    var data = sheet.getDataRange().getValues();
    var paperId = (p.id || '').toString().trim();
    var printedBy = (p.printedBy || '').toString().trim();
    var printedAt = (p.printedAt || Utilities.formatDate(new Date(), 'Asia/Kolkata', 'dd/MM/yyyy HH:mm') + ' IST').toString();

    for (var i = 1; i < data.length; i++) {
      var r = data[i];
      if ((paperId && String(r[0] || '').trim() === paperId) ||
          (p.examName && p.className && p.subject &&
           String(r[1] || '').trim().toLowerCase() === String(p.examName).trim().toLowerCase() &&
           String(r[2] || '').trim().toLowerCase() === String(p.className).trim().toLowerCase() &&
           String(r[3] || '').trim().toLowerCase() === String(p.subject).trim().toLowerCase())) {
        sheet.getRange(i + 1, 10, 1, 2).setValues([[printedBy, printedAt]]);
        sheet.getRange(i + 1, 11).setNumberFormat('@');
        return { status: 'success', printedBy: printedBy, printedAt: printedAt };
      }
    }
    return { status: 'error', message: 'Question paper record not found.' };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function updateExamPaperPrintTypeInSheet(p) {
  try {
    var sheetsObj = ensureHomeworkSheetsGAS();
    var sheet = sheetsObj.examPaperSheet;
    if (sheet.getLastColumn() < 12) {
      sheet.getRange(1, 12).setValue('PrintType');
    }
    var data = sheet.getDataRange().getValues();
    var paperId = (p.id || '').toString().trim();
    var printType = (p.printType || 'Single Side').toString().trim() || 'Single Side';

    for (var i = 1; i < data.length; i++) {
      var r = data[i];
      if ((paperId && String(r[0] || '').trim() === paperId) ||
          (p.examName && p.className && p.subject &&
           String(r[1] || '').trim().toLowerCase() === String(p.examName).trim().toLowerCase() &&
           String(r[2] || '').trim().toLowerCase() === String(p.className).trim().toLowerCase() &&
           String(r[3] || '').trim().toLowerCase() === String(p.subject).trim().toLowerCase())) {
        sheet.getRange(i + 1, 12).setValue(printType);
        return { status: 'success', printType: printType };
      }
    }
    return { status: 'error', message: 'Question paper record not found.' };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function getVapidKeysGAS() {
  try {
    var props = PropertiesService.getScriptProperties();
    var publicKey = props.getProperty('VAPID_PUBLIC_KEY') || '';
    var privateKey = props.getProperty('VAPID_PRIVATE_KEY') || '';
    return { status: 'success', publicKey: publicKey, privateKey: privateKey };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function saveVapidKeysGAS(p) {
  try {
    var props = PropertiesService.getScriptProperties();
    if (p.publicKey && p.privateKey) {
      props.setProperty('VAPID_PUBLIC_KEY', String(p.publicKey));
      props.setProperty('VAPID_PRIVATE_KEY', String(p.privateKey));
    }
    return { status: 'success' };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function savePushSubscriptionInSheet(p) {
  try {
    var sheetsObj = ensureHomeworkSheetsGAS();
    var sheet = sheetsObj.pushSheet;
    var data = sheet.getDataRange().getValues();
    var deviceKey = (p.deviceKey || '').toString().trim();
    var username = (p.username || '').toString().trim();
    var teacherName = (p.teacherName || '').toString().trim();
    var role = (p.role || '').toString().trim();
    var classTeacher = (p.classTeacher || '').toString().trim();
    var endpoint = (p.endpoint || '').toString().trim();
    var subJson = (p.subscriptionJson || '').toString();
    var userAgent = (p.userAgent || '').toString().slice(0, 200);
    var updatedAt = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'dd/MM/yyyy HH:mm') + ' IST';

    if (!endpoint || !subJson) {
      return { status: 'error', message: 'Missing push subscription endpoint.' };
    }

    for (var i = 1; i < data.length; i++) {
      var r = data[i];
      var rowDev = String(r[0] || '').trim();
      var rowEndpoint = String(r[5] || '').trim();
      if ((endpoint && rowEndpoint === endpoint) || (deviceKey && rowDev === deviceKey)) {
        sheet.getRange(i + 1, 1, 1, 9).setValues([[deviceKey || rowDev, username, teacherName, role, classTeacher, endpoint, subJson, userAgent, updatedAt]]);
        sheet.getRange(i + 1, 2).setNumberFormat('@');
        return { status: 'success', updated: true };
      }
    }

    sheet.appendRow([deviceKey || ('DEV-' + new Date().getTime()), username, teacherName, role, classTeacher, endpoint, subJson, userAgent, updatedAt]);
    var lastR = sheet.getLastRow();
    sheet.getRange(lastR, 2).setNumberFormat('@');
    return { status: 'success', created: true };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function removePushSubscriptionInSheet(p) {
  try {
    var sheetsObj = ensureHomeworkSheetsGAS();
    var sheet = sheetsObj.pushSheet;
    var data = sheet.getDataRange().getValues();
    var endpoint = (p.endpoint || '').toString().trim();
    var deviceKey = (p.deviceKey || '').toString().trim();
    for (var i = data.length - 1; i >= 1; i--) {
      var rowDev = String(data[i][0] || '').trim();
      var rowEndpoint = String(data[i][5] || '').trim();
      if ((endpoint && rowEndpoint === endpoint) || (deviceKey && rowDev === deviceKey)) {
        sheet.deleteRow(i + 1);
      }
    }
    return { status: 'success' };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function saveCustomQuestionTypeInSheet(p) {
  try {
    var sheetsObj = ensureHomeworkSheetsGAS();
    var sheet = sheetsObj.customQSheet;
    var subject = (p.subject || 'All').toString().trim() || 'All';
    var questionType = (p.questionType || '').toString().trim();
    var createdBy = (p.createdBy || '').toString().trim();
    var updatedAt = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'dd/MM/yyyy HH:mm') + ' IST';

    if (!questionType) {
      return { status: 'error', message: 'Question type name is required.' };
    }

    var data = sheet.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) {
      var rSub = String(data[i][0] || '').trim().toLowerCase();
      var rQ = String(data[i][1] || '').trim().toLowerCase();
      if (rSub === subject.toLowerCase() && rQ === questionType.toLowerCase()) {
        return { status: 'success', subject: subject, questionType: questionType, duplicate: true };
      }
    }

    sheet.appendRow([subject, questionType, createdBy, updatedAt]);
    return { status: 'success', subject: subject, questionType: questionType };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function getSavedQpDriveFolder() {
  var folderName = 'MySuccess_Generated_QuestionPapers';
  var folders = DriveApp.getFoldersByName(folderName);
  if (folders.hasNext()) return folders.next();
  return DriveApp.createFolder(folderName);
}

function saveGeneratedQuestionPaperInDrive(p) {
  try {
    var sheetsObj = ensureHomeworkSheetsGAS();
    var sheet = sheetsObj.savedQpSheet;
    var examName = (p.examName || '').toString().trim();
    var className = (p.className || '').toString().trim();
    var subject = (p.subject || '').toString().trim();
    var title = (p.title || (examName + ' - ' + className + ' ' + subject)).toString().trim();
    var updatedBy = (p.updatedBy || '').toString().trim();
    var updatedAt = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'dd/MM/yyyy HH:mm') + ' IST';
    var paperStatus = (p.paperStatus || 'draft').toString().trim().toLowerCase() === 'submitted' ? 'submitted' : 'draft';
    var paperData = p.paperData || {};

    if (!examName || !className || !subject) {
      return { status: 'error', message: 'Exam Name, Class, and Subject are required.' };
    }

    var reqPaperId = (p.paperId || '').toString().trim();
    var reqFileId = (p.fileId || '').toString().trim();
    var data = sheet.getDataRange().getValues();
    var matchRow = -1;
    var existingFileId = '';
    var paperId = '';
    for (var i = 1; i < data.length; i++) {
      var r = data[i];
      var rowPid = String(r[0] || '').trim();
      var rowFid = String(r[5] || '').trim();
      var isIdMatch = (reqPaperId && rowPid === reqPaperId) || (reqFileId && rowFid === reqFileId);
      var isMetaMatch = !reqPaperId && !reqFileId &&
        String(r[1] || '').trim().toLowerCase() === examName.toLowerCase() &&
        String(r[2] || '').trim().toLowerCase() === className.toLowerCase() &&
        String(r[3] || '').trim().toLowerCase() === subject.toLowerCase();
      if (isIdMatch || isMetaMatch) {
        matchRow = i + 1;
        paperId = rowPid;
        existingFileId = rowFid;
        break;
      }
    }

    var jsonStr = JSON.stringify(paperData);
    var fileId = existingFileId;
    if (fileId && fileId.indexOf('SHEET-') !== 0) {
      try {
        var existingFile = DriveApp.getFileById(fileId);
        existingFile.setContent(jsonStr);
      } catch (e) {
        fileId = '';
      }
    }
    if (!fileId) {
      try {
        var folder = getSavedQpDriveFolder();
        var safeName = (examName + '_' + className + '_' + subject).replace(/[^a-zA-Z0-9_-]/g, '_') + '.json';
        var file = folder.createFile(safeName, jsonStr, MimeType.PLAIN_TEXT);
        fileId = file.getId();
      } catch (driveErr) {
        fileId = 'SHEET-' + new Date().getTime();
      }
    }

    if (!paperId) paperId = 'QPG-' + new Date().getTime();
    var sheetJson = jsonStr.length <= 48000 ? jsonStr : '';
    if (matchRow > 0) {
      sheet.getRange(matchRow, 1, 1, 10).setValues([[paperId, examName, className, subject, title, fileId, updatedBy, updatedAt, paperStatus, sheetJson]]);
    } else {
      sheet.appendRow([paperId, examName, className, subject, title, fileId, updatedBy, updatedAt, paperStatus, sheetJson]);
    }

    return { status: 'success', paperId: paperId, fileId: fileId, updatedAt: updatedAt, paperStatus: paperStatus };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function getGeneratedQuestionPaperFromDrive(p) {
  try {
    var fileId = (p.fileId || '').toString().trim();
    var examName = (p.examName || '').toString().trim().toLowerCase();
    var className = (p.className || '').toString().trim().toLowerCase();
    var subject = (p.subject || '').toString().trim().toLowerCase();
    var sheetJson = '';

    var sheetsObj = ensureHomeworkSheetsGAS();
    var data = sheetsObj.savedQpSheet.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) {
      var r = data[i];
      var matchById = fileId && String(r[5] || '').trim() === fileId;
      var matchByMeta = examName && className && subject &&
        String(r[1] || '').trim().toLowerCase() === examName &&
        String(r[2] || '').trim().toLowerCase() === className &&
        String(r[3] || '').trim().toLowerCase() === subject;
      if (matchById || matchByMeta) {
        if (!fileId) fileId = String(r[5] || '').trim();
        sheetJson = String(r[9] || '').trim();
        break;
      }
    }

    if (sheetJson) {
      try {
        return { status: 'success', fileId: fileId, paperData: JSON.parse(sheetJson) };
      } catch (e) {}
    }
    if (!fileId || fileId.indexOf('SHEET-') === 0) {
      return { status: 'not_found', message: 'No saved question paper found.' };
    }
    var file = DriveApp.getFileById(fileId);
    var parsed = JSON.parse(file.getBlob().getDataAsString());
    return { status: 'success', fileId: fileId, paperData: parsed };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function deleteGeneratedQuestionPaperInDrive(p) {
  try {
    var reqPaperId = (p.paperId || '').toString().trim();
    var reqFileId = (p.fileId || '').toString().trim();
    var examName = (p.examName || '').toString().trim().toLowerCase();
    var className = (p.className || '').toString().trim().toLowerCase();
    var subject = (p.subject || '').toString().trim().toLowerCase();

    var sheetsObj = ensureHomeworkSheetsGAS();
    var sheet = sheetsObj.savedQpSheet;
    var data = sheet.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) {
      var r = data[i];
      var rowPid = String(r[0] || '').trim();
      var rowFid = String(r[5] || '').trim();
      var isIdMatch = (reqPaperId && rowPid === reqPaperId) || (reqFileId && rowFid === reqFileId);
      var isMetaMatch = examName && className && subject &&
        String(r[1] || '').trim().toLowerCase() === examName &&
        String(r[2] || '').trim().toLowerCase() === className &&
        String(r[3] || '').trim().toLowerCase() === subject;
      if (isIdMatch || isMetaMatch) {
        if (rowFid) {
          try { DriveApp.getFileById(rowFid).setTrashed(true); } catch (e) {}
        }
        sheet.deleteRow(i + 1);
        return { status: 'success', message: 'Saved question paper deleted.' };
      }
    }
    return { status: 'error', message: 'Saved question paper not found.' };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function saveExamTimetableInSheet(p) {
  try {
    var sheetsObj = ensureHomeworkSheetsGAS();
    var ss = sheetsObj.ss;
    var sheet = null;
    var allSheets = ss.getSheets();
    for (var s = 0; s < allSheets.length; s++) {
      if (allSheets[s].getName().toLowerCase() === 'examination') {
        sheet = allSheets[s];
        break;
      }
    }
    var expectedHeaders = [
      'Class', 'Exam Name',
      'Subject1', 'Date1', 'Day1', 'Timings1',
      'Subject2', 'Date2', 'Day2', 'Timings2',
      'Subject3', 'Date3', 'Day3', 'Timings3',
      'Subject4', 'Date4', 'Day4', 'Timings4',
      'Subject5', 'Date5', 'Day5', 'Timings5',
      'Subject6', 'Date6', 'Day6', 'Timings6',
      'Subject7', 'Date7', 'Day7', 'Timings7',
      'Subject8', 'Date8', 'Day8', 'Timings8',
      'Mx.Marks', 'Writing', 'Oral'
    ];
    if (!sheet) {
      sheet = ss.insertSheet('Examination');
      sheet.appendRow(expectedHeaders);
      sheet.setFrozenRows(1);
    } else if (sheet.getLastRow() === 0) {
      sheet.appendRow(expectedHeaders);
      sheet.setFrozenRows(1);
    }

    var className = String(p.className || '').trim();
    var examName = String(p.examName || '').trim();
    if (!className || !examName) {
      return { status: 'error', message: 'Class and Exam Name are required.' };
    }
    var slots = Array.isArray(p.slots) ? p.slots : [];
    var fmtDateForSheet = function(val) {
      var str = String(val || '').trim();
      var iso = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (iso) return "'" + iso[3] + '/' + iso[2] + '/' + iso[1];
      return str;
    };

    var rowVals = [className, examName];
    for (var idx = 0; idx < 8; idx++) {
      var sl = slots[idx] || {};
      rowVals.push(String(sl.subject || '').trim());
      rowVals.push(fmtDateForSheet(sl.date));
      rowVals.push(String(sl.day || '').trim());
      rowVals.push(String(sl.timings || '').trim());
    }
    rowVals.push(p.maxMarks !== undefined && p.maxMarks !== null ? String(p.maxMarks).trim() : '');
    rowVals.push(p.writingMarks !== undefined && p.writingMarks !== null ? String(p.writingMarks).trim() : '');
    rowVals.push(p.oralMarks !== undefined && p.oralMarks !== null ? String(p.oralMarks).trim() : '');

    var data = sheet.getDataRange().getValues();
    for (var r = 1; r < data.length; r++) {
      var rCls = String(data[r][0] || '').trim().toLowerCase();
      var rEx = String(data[r][1] || '').trim().toLowerCase();
      if (rCls === className.toLowerCase() && rEx === examName.toLowerCase()) {
        sheet.getRange(r + 1, 1, 1, rowVals.length).setValues([rowVals]);
        return { status: 'success', updated: true, className: className, examName: examName };
      }
    }
    sheet.appendRow(rowVals);
    return { status: 'success', updated: false, className: className, examName: examName };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function saveClassStudentsInSheet(p) {
  try {
    var sheetsObj = ensureHomeworkSheetsGAS();
    var sheet = sheetsObj.classStudentsSheet;
    var className = (p.className || '').toString().trim();
    var students = Array.isArray(p.students) ? p.students : [];
    var updatedBy = (p.updatedBy || '').toString().trim();
    var updatedAt = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'dd/MM/yyyy HH:mm') + ' IST';
    if (!className) return { status: 'error', message: 'Class name is required.' };
    var jsonStr = JSON.stringify(students);
    var data = sheet.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][0] || '').trim().toLowerCase() === className.toLowerCase()) {
        sheet.getRange(i + 1, 1, 1, 4).setValues([[className, jsonStr, updatedBy, updatedAt]]);
        return { status: 'success', className: className, count: students.length };
      }
    }
    sheet.appendRow([className, jsonStr, updatedBy, updatedAt]);
    return { status: 'success', className: className, count: students.length };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function buildSecretRoomKeyGAS(u1, u2) {
  var a = String(u1 || '').trim().toLowerCase();
  var b = String(u2 || '').trim().toLowerCase();
  return [a, b].sort().join('__');
}

function getSecretChatMessagesGAS(p) {
  try {
    var me = String(p.me || '').trim();
    var peer = String(p.peer || '').trim();
    if (!me || !peer) return { status: 'success', messages: [] };
    var roomKey = buildSecretRoomKeyGAS(me, peer);
    var sheetsObj = ensureHomeworkSheetsGAS();
    var sheet = sheetsObj.secretChatSheet;
    var data = sheet.getDataRange().getValues();
    var messages = [];
    var rowsToDelete = [];
    var meLower = me.toLowerCase();
    for (var i = 1; i < data.length; i++) {
      var r = data[i];
      if (String(r[1] || '').trim().toLowerCase() !== roomKey) continue;
      var recvUser = String(r[4] || '').trim();
      messages.push({
        id: r[0] ? r[0].toString().trim() : '',
        senderUsername: r[2] ? r[2].toString().trim() : '',
        senderName: r[3] ? r[3].toString().trim() : '',
        receiverUsername: recvUser,
        receiverName: r[5] ? r[5].toString().trim() : '',
        text: r[6] ? r[6].toString() : '',
        createdAt: r[7] ? r[7].toString().trim() : ''
      });
    }
    return { status: 'success', messages: messages.slice(-150), deletedCount: 0 };
  } catch (err) {
    return { status: 'error', message: err.message, messages: [] };
  }
}

function sendSecretChatMessageGAS(p) {
  try {
    var senderUsername = String(p.senderUsername || '').trim();
    var senderName = String(p.senderName || senderUsername).trim();
    var receiverUsername = String(p.receiverUsername || '').trim();
    var receiverName = String(p.receiverName || receiverUsername).trim();
    var text = String(p.text || '').trim();
    if (!senderUsername || !receiverUsername || !text) {
      return { status: 'error', message: 'Sender, recipient, and message are required.' };
    }
    var roomKey = buildSecretRoomKeyGAS(senderUsername, receiverUsername);
    var msgId = 'SC-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000);
    var createdAt = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'hh:mm a');
    var sheetsObj = ensureHomeworkSheetsGAS();
    var sheet = sheetsObj.secretChatSheet;
    // Delete previous messages sent to senderUsername in this room (auto-delete after reply)
    var existing = sheet.getDataRange().getValues();
    var senderLow = senderUsername.toLowerCase();
    for (var i = existing.length - 1; i >= 1; i--) {
      if (String(existing[i][1] || '').trim().toLowerCase() === roomKey &&
          String(existing[i][4] || '').trim().toLowerCase() === senderLow) {
        sheet.deleteRow(i + 1);
      }
    }
    sheet.appendRow([msgId, roomKey, senderUsername, senderName, receiverUsername, receiverName, text, createdAt]);
    var lr = sheet.getLastRow();
    sheet.getRange(lr, 3).setNumberFormat('@');
    sheet.getRange(lr, 5).setNumberFormat('@');
    sheet.getRange(lr, 8).setNumberFormat('@');
    return {
      status: 'success',
      message: {
        id: msgId,
        senderUsername: senderUsername,
        senderName: senderName,
        receiverUsername: receiverUsername,
        receiverName: receiverName,
        text: text,
        createdAt: createdAt
      }
    };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function clearSecretChatGAS(p) {
  try {
    var me = String(p.me || '').trim();
    var peer = String(p.peer || '').trim();
    if (!me || !peer) return { status: 'success' };
    var roomKey = buildSecretRoomKeyGAS(me, peer);
    var sheetsObj = ensureHomeworkSheetsGAS();
    var sheet = sheetsObj.secretChatSheet;
    var data = sheet.getDataRange().getValues();
    for (var i = data.length - 1; i >= 1; i--) {
      if (String(data[i][1] || '').trim().toLowerCase() === roomKey) {
        sheet.deleteRow(i + 1);
      }
    }
    return { status: 'success' };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function getSecretChatAccessGAS() {
  try {
    var props = PropertiesService.getScriptProperties();
    var raw = props.getProperty('SECRET_CHAT_ALLOWED_USERS') || '[]';
    var list = [];
    try { list = JSON.parse(raw); } catch (e) { list = []; }
    if (!Array.isArray(list)) list = [];
    return { status: 'success', allowedUsers: list };
  } catch (err) {
    return { status: 'error', message: err.message, allowedUsers: [] };
  }
}

function saveSecretChatAccessGAS(p) {
  try {
    var list = Array.isArray(p.allowedUsers) ? p.allowedUsers : [];
    var clean = [];
    var seen = {};
    for (var i = 0; i < list.length; i++) {
      var u = String(list[i] || '').trim().toLowerCase();
      if (u && !seen[u]) {
        seen[u] = true;
        clean.push(u);
      }
    }
    PropertiesService.getScriptProperties().setProperty('SECRET_CHAT_ALLOWED_USERS', JSON.stringify(clean));
    return { status: 'success', allowedUsers: clean };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function ensureNoticesSheetGAS() {
  var ss = SpreadsheetApp.openById(USERS_SHEET_ID);
  var sheet = ss.getSheetByName('Notices');
  if (!sheet) {
    sheet = ss.insertSheet('Notices');
  }
  if (sheet.getLastRow() === 0 || sheet.getLastColumn() < 23) {
    sheet.getRange(1, 1, 1, 23).setValues([[
      'ID', 'NoticeType', 'RefNo', 'DateStr', 'Title', 'Salutation',
      'Body', 'WishLine', 'Regards', 'PerSheet', 'TotalCopies', 'CreatedBy', 'UpdatedAtIST',
      'BothSides', 'Side2Title', 'Side2Body', 'Side2WishLine', 'Side2Regards',
      'PerClassMode', 'PerClassTargetSide', 'PerClassDetailsJson',
      'ApplyScope', 'SelectedClassesJson'
    ]]);
  }
  return sheet;
}

function getNoticesFromSheet() {
  try {
    var sheet = ensureNoticesSheetGAS();
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return { status: 'success', notices: [] };
    var rows = sheet.getRange(2, 1, lastRow - 1, 23).getValues();
    var notices = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (!r[0]) continue;
      var perClassDetails = {};
      var selectedClasses = [];
      try { if (r[20]) perClassDetails = JSON.parse(String(r[20])); } catch (e) {}
      try { if (r[22]) selectedClasses = JSON.parse(String(r[22])); } catch (e) {}
      notices.push({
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
      });
    }
    return { status: 'success', notices: notices };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function saveNoticesToSheet(payload) {
  try {
    var sheet = ensureNoticesSheetGAS();
    var lastRow = sheet.getLastRow();
    if (lastRow >= 2) {
      sheet.getRange(2, 1, lastRow - 1, 23).clearContent();
    }
    var list = Array.isArray(payload && payload.notices) ? payload.notices : [];
    if (list.length > 0) {
      var values = [];
      for (var i = 0; i < list.length; i++) {
        var n = list[i] || {};
        values.push([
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
      }
      sheet.getRange(2, 1, values.length, 23).setValues(values);
    }
    return { status: 'success', count: list.length };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}
