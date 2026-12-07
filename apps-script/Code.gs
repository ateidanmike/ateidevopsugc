/**
 * Atei Devops — UGC Creator Intake backend (Google Apps Script)
 *
 * What it does:
 *  - Creates a Drive folder "Atei Devops UGC Submissions" with one subfolder per creator
 *  - Lets the form upload videos/photos straight into that creator's folder (resumable upload, up to 1 GB)
 *  - Saves every submission to a Google Sheet "Atei Devops UGC Submissions" (one row per creator, updated on resubmit)
 *  - Writes an "answers.txt" into the creator's folder
 *  - Emails you each time someone submits
 *
 * Setup: see SETUP.md in the repo.
 */

// ===== SETTINGS =====
const NOTIFY_EMAIL = '';            // Leave empty to use the Google account that deploys this script
const ROOT_FOLDER_NAME = 'Atei Devops UGC Submissions';
const SHEET_NAME = 'Atei Devops UGC Submissions';
const MAX_BYTES = 1024 * 1024 * 1024; // 1 GB per file
// ====================

const PROPS = PropertiesService.getScriptProperties();

function doGet() {
  return json_({ ok: true, service: 'Atei Devops UGC intake' });
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || '{}');
    if (body.action === 'init') return json_(initUpload_(body));
    if (body.action === 'submit') return json_(submit_(body));
    return json_({ ok: false, error: 'Unknown action' });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

/** Run once from the editor to approve permissions and create the folder + sheet. */
function setup() {
  const root = rootFolder_();
  const sheet = sheet_();
  Logger.log('Folder: ' + root.getUrl());
  Logger.log('Sheet:  ' + sheet.getParent().getUrl());
}

// ---------- uploads ----------
function initUpload_(b) {
  const sid = cleanSid_(b.sid);
  const size = Number(b.size) || 0;
  if (!size || size > MAX_BYTES) throw new Error('File too large');
  const folder = creatorFolder_(sid, b.creator);
  const sub = b.kind === 'photo' ? childFolder_(folder, 'Photos') : childFolder_(folder, 'Videos');
  const name = String(b.filename || 'upload').slice(0, 180);
  const mime = String(b.mimeType || 'application/octet-stream');

  const headers = {
    Authorization: 'Bearer ' + ScriptApp.getOAuthToken(),
    'X-Upload-Content-Type': mime,
    'X-Upload-Content-Length': String(size)
  };
  // Lets the browser PUT the file directly to Google from your site (CORS).
  if (b.origin && /^https?:\/\/[^\s/]+$/.test(b.origin)) headers.Origin = b.origin;

  const res = UrlFetchApp.fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,name',
    {
      method: 'post',
      contentType: 'application/json; charset=UTF-8',
      headers: headers,
      payload: JSON.stringify({ name: name, mimeType: mime, parents: [sub.getId()] }),
      muteHttpExceptions: true
    }
  );
  if (res.getResponseCode() !== 200) throw new Error('Could not start upload: ' + res.getContentText().slice(0, 200));
  const loc = res.getAllHeaders()['Location'] || res.getAllHeaders()['location'];
  if (!loc) throw new Error('No upload URL returned');
  return { ok: true, uploadUrl: loc };
}

// ---------- submissions ----------
function submit_(b) {
  const sid = cleanSid_(b.sid);
  const a = b.answers || {};
  const folder = creatorFolder_(sid, a.fullName);
  const name = a.fullName || a.stageName || 'Unnamed creator';
  folder.setName(name + ' — ' + sid);

  const summary = String(b.summary || '').replace(/\*/g, '');
  const existing = folder.getFilesByName('answers.txt');
  while (existing.hasNext()) existing.next().setTrashed(true);
  folder.createFile('answers.txt', summary, MimeType.PLAIN_TEXT);

  const vids = (b.videos || []).filter(function (v) { return v && v.file; });
  const photos = b.photos || [];
  const row = [
    sid, new Date(), name, a.stageName || '', a.email || '', a.whatsapp || '', a.city || '',
    list_(a.niches), list_(a.styles), vids.length, photos.length,
    a.packages || '', a.startRate || '', a.format || '', a.domain || '',
    folder.getUrl(), summary
  ];

  const sh = sheet_();
  const ids = sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), 1).getValues().map(function (r) { return r[0]; });
  const idx = ids.indexOf(sid);
  if (idx > 0) sh.getRange(idx + 1, 1, 1, row.length).setValues([row]);
  else sh.appendRow(row);

  const to = NOTIFY_EMAIL || Session.getEffectiveUser().getEmail();
  if (to) {
    MailApp.sendEmail({
      to: to,
      subject: 'UGC intake ' + (idx > 0 ? 'updated' : 'submitted') + ': ' + name,
      body: summary + '\n\nFiles: ' + folder.getUrl() + '\nAll submissions: ' + sh.getParent().getUrl()
    });
  }
  return { ok: true, folderUrl: folder.getUrl() };
}

// ---------- helpers ----------
function rootFolder_() {
  const id = PROPS.getProperty('ROOT_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const f = DriveApp.createFolder(ROOT_FOLDER_NAME);
  PROPS.setProperty('ROOT_ID', f.getId());
  return f;
}

function creatorFolder_(sid, creator) {
  const key = 'F_' + sid;
  const id = PROPS.getProperty(key);
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const again = PROPS.getProperty(key);
    if (again) { try { return DriveApp.getFolderById(again); } catch (e) {} }
    const f = rootFolder_().createFolder((creator || 'New creator') + ' — ' + sid);
    PROPS.setProperty(key, f.getId());
    return f;
  } finally { lock.releaseLock(); }
}

function childFolder_(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function sheet_() {
  const id = PROPS.getProperty('SHEET_ID');
  let ss = null;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) {} }
  if (!ss) {
    ss = SpreadsheetApp.create(SHEET_NAME);
    const file = DriveApp.getFileById(ss.getId());
    file.moveTo(rootFolder_());
    const sh = ss.getSheets()[0];
    sh.appendRow(['ID', 'Last submitted', 'Name', 'Creator name', 'Email', 'WhatsApp', 'City', 'Niches', 'Styles',
      'Videos', 'Photos', 'Packages', 'Starting rate', 'Format', 'Domain', 'Drive folder', 'All answers']);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, 17).setFontWeight('bold');
    PROPS.setProperty('SHEET_ID', ss.getId());
  }
  return ss.getSheets()[0];
}

function cleanSid_(s) {
  const v = String(s || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 24);
  if (!v) throw new Error('Missing submission id');
  return v;
}

function list_(v) { return Array.isArray(v) ? v.join(', ') : (v || ''); }

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
