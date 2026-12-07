/**
 * Atei Devops — UGC Creator Intake backend (Google Apps Script)
 *
 * What it does:
 *  - Creates a Drive folder "Atei Devops UGC Submissions" with one subfolder per creator
 *  - Lets the form upload videos/photos straight into that creator's folder (resumable upload, up to 1 GB)
 *  - Saves every submission to a Google Sheet "Atei Devops UGC Submissions" (one row per creator, updated on resubmit)
 *  - Writes an "answers.txt" into the creator's folder
 *  - Emails you each time someone submits, and emails the creator a confirmation
 *  - Powers admin.html (list of all creators) behind a private admin key
 *
 * Setup: see SETUP.md in the repo.
 */

// ===== SETTINGS =====
const NOTIFY_EMAIL = '';            // Leave empty to use the Google account that deploys this script
const ROOT_FOLDER_NAME = 'Atei Devops UGC Submissions';
const SHEET_NAME = 'Atei Devops UGC Submissions';
const MAX_BYTES = 1024 * 1024 * 1024; // 1 GB per file
const AGENCY_NAME = 'Atei Devops';
const AGENCY_SITE = 'https://www.ateidevops.co.ke';
const AGENCY_WHATSAPP = '0795 203 468';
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
    if (body.action === 'list') return json_(listCreators_(body));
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
  Logger.log('Admin key (paste into admin.html): ' + adminKey_());
}

/** Run from the editor any time to see your admin key again. */
function showAdminKey() { Logger.log('Admin key: ' + adminKey_()); }

function adminKey_() {
  let k = PROPS.getProperty('ADMIN_KEY');
  if (!k) { k = Utilities.getUuid().replace(/-/g, '').slice(0, 20); PROPS.setProperty('ADMIN_KEY', k); }
  return k;
}

// ---------- uploads ----------
function initUpload_(b) {
  const sid = cleanSid_(b.sid);
  const size = Number(b.size) || 0;
  if (!size || size > MAX_BYTES) throw new Error('File too large');
  const folder = creatorFolder_(sid, b.creator);
  const sub = childFolder_(folder, b.kind === 'photo' ? 'Photos' : b.kind === 'cover' ? 'Video covers' : 'Videos');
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
    a.packages || '', (a.startRate ? (a.rateCurrency || 'KES') + ' ' + a.startRate : ''), a.format || '', a.domain || '',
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
  // Confirmation to the creator
  const her = String(a.email || '').trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(her)) {
    const first = String(a.fullName || a.stageName || 'there').split(' ')[0];
    const body = 'Hi ' + first + ',\n\n' +
      'Thank you! We\'ve ' + (idx > 0 ? 'received your updated' : 'received your') + ' portfolio details at ' + AGENCY_NAME + '.\n\n' +
      'What we have: ' + vids.length + ' video(s) and ' + photos.length + ' photo(s), plus your answers.\n\n' +
      'Next, our team will review everything and get back to you with a first draft of your portfolio. ' +
      'If you need to change anything, open the form on the same device, edit it and submit again.\n\n' +
      'Questions? WhatsApp us on ' + AGENCY_WHATSAPP + '.\n\n' +
      AGENCY_NAME + ' — We did it before.\n' + AGENCY_SITE;
    try { MailApp.sendEmail({ to: her, subject: 'We\'ve received your portfolio details — ' + AGENCY_NAME, body: body, name: AGENCY_NAME, replyTo: to || undefined }); } catch (e) {}
  }
  return { ok: true, folderUrl: folder.getUrl() };
}

// ---------- admin list ----------
function listCreators_(b) {
  if (!b.key || b.key !== adminKey_()) throw new Error('Wrong admin key');
  const sh = sheet_();
  const n = sh.getLastRow();
  if (n < 2) return { ok: true, creators: [], sheetUrl: sh.getParent().getUrl() };
  const rows = sh.getRange(2, 1, n - 1, 17).getValues();
  const out = rows.map(function (r) {
    const sid = String(r[0]);
    const files = { videos: [], photos: [], covers: [] };
    const fid = PROPS.getProperty('F_' + sid);
    if (fid) {
      try {
        const f = DriveApp.getFolderById(fid);
        [['Videos', 'videos'], ['Photos', 'photos'], ['Video covers', 'covers']].forEach(function (p) {
          const it = f.getFoldersByName(p[0]);
          if (!it.hasNext()) return;
          const fi = it.next().getFiles();
          while (fi.hasNext()) {
            const x = fi.next();
            files[p[1]].push({ id: x.getId(), name: x.getName(), size: x.getSize(), url: x.getUrl() });
          }
        });
      } catch (e) {}
    }
    return {
      sid: sid, submitted: r[1] instanceof Date ? r[1].toISOString() : String(r[1]),
      name: r[2], stageName: r[3], email: r[4], whatsapp: r[5], city: r[6], niches: r[7], styles: r[8],
      videos: r[9], photos: r[10], packages: r[11], startRate: r[12], format: r[13], domain: r[14],
      folderUrl: r[15], answers: r[16], files: files
    };
  });
  out.sort(function (x, y) { return String(y.submitted).localeCompare(String(x.submitted)); });
  return { ok: true, creators: out, sheetUrl: sh.getParent().getUrl(), folderUrl: rootFolder_().getUrl() };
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
