'use strict';
/*
 * My Medical: offline personal medical records.
 * All data is stored only in this browser on this device (localStorage).
 * Nothing is ever sent over the network. Backups are files the user saves (e.g. to OneDrive through the
 * phone's share menu), normally password-encrypted on the device first.
 */

const APP_VERSION = '1.3.2';
const STORE_KEY = 'myMedical.v1';
const PREV_KEY = 'myMedical.v1.beforeImport';

/* ---------- Schema ---------- */

const PROFILE_GROUPS = [
  { header: 'General Information', fields: ['Name', 'Address', 'Phone', 'Email'] },
  { header: 'Employment', fields: ['Employer'] },
  { header: 'Vitals', fields: ['Date of Birth', 'Blood Type', 'Height', 'Weight', 'Body Mass Index',
    'Do you have any known allergies?', 'Are you an organ donor?'] },
  { header: 'Social History', fields: ['Do you exercise regularly?', 'Do you use tobacco?',
    'Do you use alcohol?', 'Do you use recreational drugs?', 'Note'] }
];

// sort: 'alpha' (by title), 'none' (as entered), or a date field name (newest first)
const SECTIONS = [
  { id: 'currentMeds', header: 'Current Medications', icon: '💊', title: 'Drug Name', sub: ['Dosage', 'Frequency'], sort: 'alpha',
    fields: ['Drug Name', 'Dosage', 'Frequency', 'Began On', 'Reason Taking', 'Side Effects', 'Note'] },
  { id: 'pastMeds', header: 'Past Medications', icon: '🗃️', title: 'Drug Name', sub: ['Dosage', 'Used From'], sort: 'alpha',
    fields: ['Drug Name', 'Dosage', 'Frequency', 'Used From', 'Used Until', 'Reason Taking', 'Reason Stopped', 'Side Effects', 'Note'] },
  { id: 'prescriptions', header: 'Prescriptions', icon: '📝', title: 'Drug Name', sub: ['Prescribing Physician', 'Pharmacy'], sort: 'alpha',
    fields: ['Drug Name', 'Prescribing Physician', 'Pharmacy', 'Note'] },
  { id: 'tests', header: 'Tests & Screenings', icon: '🔬', title: 'Name', sub: ['Date'], sort: 'Date',
    fields: ['Name', 'Date', 'Result', 'Note'] },
  { id: 'allergies', header: 'Allergies', icon: '⚠️', title: 'Allergen', sub: ['Severity', 'Reaction'], sort: 'alpha',
    fields: ['Allergen', 'Reaction', 'Severity', 'Note'] },
  { id: 'immunizations', header: 'Immunizations', icon: '💉', title: 'Vaccine', sub: ['Received On', 'Administered By'], sort: 'Received On',
    fields: ['Vaccine', 'Received On', 'Administered By', 'Manufacturer', 'Lot Number', 'Expires On', 'Note'] },
  { id: 'procedures', header: 'Surgical Procedures', icon: '🏥', title: 'Procedure', sub: ['Date', 'Attending Physician'], sort: 'Date',
    fields: ['Date', 'Procedure', 'Result', 'Hospital', 'Attending Physician', 'Note'] },
  { id: 'diagnoses', header: 'Diagnoses', icon: '🩺', title: 'Diagnosis', sub: ['Onset'], sort: 'Onset',
    fields: ['Onset', 'Diagnosis', 'Treatment', 'Note'] },
  { id: 'episodes', header: 'Episodes & Injuries', icon: '🩹', title: 'Description', sub: ['Onset'], sort: 'Onset',
    fields: ['Onset', 'Description', 'Recovery', 'Note'] },
  { id: 'hospitalizations', header: 'Hospitalizations', icon: '🛏️', title: 'Reason', sub: ['Date', 'Hospital'], sort: 'Date',
    fields: ['Date', 'Reason', 'Outcome', 'Hospital', 'Stay Length', 'Note'] },
  { id: 'contacts', header: 'Emergency Contacts', icon: '📞', title: 'Name', sub: ['Relationship', 'Phone 1'], sort: 'none',
    fields: ['Name', 'Relationship', 'Phone 1', 'Phone 2', 'Email', 'Address', 'Note'] },
  { id: 'physicians', header: 'Physicians', icon: '👩‍⚕️', title: 'Name', sub: ['Type', 'Phone'], sort: 'alpha',
    fields: ['Name', 'Type', 'Phone', 'Fax', 'Email', 'Address', 'Note'] },
  { id: 'visits', header: 'Office Visits', icon: '📅', title: 'Purpose', sub: ['Date', 'Doctor'], sort: 'Date',
    fields: ['Date', 'Doctor', 'Purpose', 'Questions for Doctor', 'Outcome', 'Note'] },
  { id: 'family', header: 'Family History', icon: '👪', title: 'Name', sub: ['Relationship'], sort: 'alpha',
    fields: ['Name', 'Relationship', 'Date of Birth', 'Date of Death', 'Family History'] },
  { id: 'insurance', header: 'Health Insurance', icon: '🪪', title: 'Company', sub: ['ID #'], sort: 'none',
    fields: ['Company', 'Address', 'Phone', 'Coverage', 'ID #', 'Group #', 'Copays', 'Note'] }
];
const SECTION_BY_ID = Object.fromEntries(SECTIONS.map((s) => [s.id, s]));

const DATE_KEYS = new Set(['Began On', 'Used From', 'Used Until', 'Received On', 'Expires On', 'Date', 'Onset', 'Date of Birth', 'Date of Death']);
const SHORT_KEYS = new Set(['Name', 'Drug Name', 'Vaccine', 'Allergen', 'Company', 'Doctor', 'Type', 'Manufacturer',
  'Phone', 'Phone 1', 'Phone 2', 'Fax', 'Email', 'Blood Type', 'Height', 'Weight', 'Body Mass Index', 'Severity',
  'Lot Number', 'ID #', 'Group #', 'Relationship', 'Dosage', 'Stay Length', 'Employer', 'Pharmacy',
  'Prescribing Physician', 'Attending Physician', 'Administered By']);
const isYesNo = (k) => /^(do you|are you)\b/i.test(k);
const isPhoneKey = (k) => /phone/i.test(k);
const isEmailKey = (k) => /email/i.test(k);

/* ---------- Helpers ---------- */

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const hasText = (v) => String(v ?? '').trim() !== '';
const firstLine = (v) => (String(v ?? '').split('\n').find((l) => l.trim()) || '').trim();
const norm = (s) => String(s).trim().replace(/\s+/g, ' ').toLowerCase();

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthIndex = (m) => MONTHS.findIndex((x) => x.toLowerCase() === m.slice(0, 3).toLowerCase());

/** Returns a timestamp for sorting, or null if the text is not a recognizable date. */
function parseDate(v) {
  const s = firstLine(v);
  if (!s) return null;
  let m;
  if ((m = /^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/.exec(s))) {
    const mo = monthIndex(m[1]);
    if (mo >= 0) return new Date(+m[3], mo, +m[2]).getTime();
  }
  if ((m = /^([A-Za-z]{3,9})\.?,?\s+(\d{4})/.exec(s))) {
    const mo = monthIndex(m[1]);
    if (mo >= 0) return new Date(+m[2], mo, 1).getTime();
  }
  if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(s))) {
    let y = +m[3];
    if (y < 100) y += y > 50 ? 1900 : 2000;
    return new Date(y, +m[1] - 1, +m[2]).getTime();
  }
  if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s))) return new Date(+m[1], +m[2] - 1, +m[3]).getTime();
  return null;
}
const fmtDate = (d) => `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
const todayStr = () => fmtDate(new Date());
function ageFrom(v) {
  const t = parseDate(v);
  if (t == null) return null;
  const b = new Date(t), n = new Date();
  let a = n.getFullYear() - b.getFullYear();
  if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--;
  return a;
}
function isoOf(v) {
  const t = parseDate(v);
  if (t == null) return '';
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Known fields first (in schema order), then any extra fields the record carries. */
function orderedKeys(fields, data) {
  const extras = Object.keys(data || {}).filter((k) => !fields.includes(k));
  return fields.concat(extras);
}

/* ---------- Data store ---------- */

function emptyDb() {
  const sections = {};
  SECTIONS.forEach((s) => { sections[s.id] = []; });
  return { app: 'my-medical', version: 1, profile: {}, sections, meta: { created: Date.now() } };
}

function normalize(o) {
  const d = emptyDb();
  if (!o || typeof o !== 'object') return d;
  if (o.profile && typeof o.profile === 'object') {
    for (const [g, vals] of Object.entries(o.profile)) {
      if (vals && typeof vals === 'object') d.profile[g] = { ...vals };
    }
  }
  for (const s of SECTIONS) {
    const arr = o.sections && Array.isArray(o.sections[s.id]) ? o.sections[s.id] : [];
    d.sections[s.id] = arr
      .filter((r) => r && typeof r === 'object')
      .map((r) => ({ id: String(r.id || uid()), data: r.data && typeof r.data === 'object' ? { ...r.data } : {} }));
  }
  if (o.meta && typeof o.meta === 'object') d.meta = { ...d.meta, ...o.meta };
  return d;
}

const countRecords = (d) => SECTIONS.reduce((n, s) => n + d.sections[s.id].length, 0);
const hasProfile = (d) => Object.values(d.profile).some((g) => g && Object.values(g).some(hasText));
const hasData = (d) => !!d && (countRecords(d) > 0 || hasProfile(d));

function loadDb() {
  try {
    const s = localStorage.getItem(STORE_KEY);
    if (s) return normalize(JSON.parse(s));
  } catch (e) {
    console.error('Load failed', e);
  }
  return emptyDb();
}

let db = loadDb();

function saveDb() {
  db.meta.updated = Date.now();
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(db));
  } catch (e) {
    alert('Could not save your changes. The phone may be out of storage.\n\nPlease make a backup now (Backup & Settings).\n\n' + e.message);
    return false;
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  return true;
}

const findRecord = (sid, rid) => (db.sections[sid] || []).find((r) => r.id === rid);

/* Sorting. The user's choice per section is kept on this device only (not part of backups). */

const SORT_KEY = 'myMedical.v1.sort';
const ADDED = '__added';  // pseudo-field: the order entries were added in
let sortPrefs = {};
try { sortPrefs = JSON.parse(localStorage.getItem(SORT_KEY)) || {}; } catch (e) { sortPrefs = {}; }

function defaultSort(s) {
  if (s.sort === 'alpha') return { field: s.title, dir: 'asc' };
  if (s.sort === 'none') return { field: ADDED, dir: 'asc' };
  return { field: s.sort, dir: 'desc' };
}

/** Every field that can be sorted on: schema fields plus any extra field some record carries. */
function sortableFields(s) {
  const extras = new Set();
  for (const r of db.sections[s.id]) for (const k of Object.keys(r.data)) if (!s.fields.includes(k)) extras.add(k);
  return s.fields.concat([...extras]);
}

function getSort(s) {
  const p = sortPrefs[s.id];
  if (p && (p.field === ADDED || sortableFields(s).includes(p.field)) && (p.dir === 'asc' || p.dir === 'desc')) return p;
  return defaultSort(s);
}

function setSort(s, pref) {
  const d = defaultSort(s);
  if (pref.field === d.field && pref.dir === d.dir) delete sortPrefs[s.id];
  else sortPrefs[s.id] = pref;
  try { localStorage.setItem(SORT_KEY, JSON.stringify(sortPrefs)); } catch (e) { /* not fatal */ }
}

const dirLabel = (field, dir) => field === ADDED
  ? (dir === 'asc' ? 'Oldest added first' : 'Newest added first')
  : DATE_KEYS.has(field) ? (dir === 'asc' ? 'Oldest first' : 'Newest first')
    : (dir === 'asc' ? 'A → Z' : 'Z → A');

/** Fields that hold a physician's name. "Doctor Smith" in these is shown as "Dr. Smith" (the saved text is unchanged). */
const PHYSICIAN_KEYS = new Set(['Doctor', 'Prescribing Physician', 'Attending Physician', 'Administered By']);
const isPhysicianField = (s, k) => PHYSICIAN_KEYS.has(k) || (s && s.id === 'physicians' && k === 'Name');
const showVal = (s, k, v) => isPhysicianField(s, k)
  ? String(v ?? '').replace(/^[ \t]*(doctor|dr)\b\.?[ \t]*(?=\S)/gim, 'Dr. ')
  : v;

/** Text used for sorting: a leading "Doctor" / "Dr." is ignored, so "Doctor Smith" sorts under S. */
const sortText = (v) => v.replace(/^(doctor|dr)\b\.?\s*/i, '').trim() || v;

function sortedRecords(s, pref = getSort(s)) {
  const { field, dir } = pref;
  const arr = db.sections[s.id].map((r, i) => ({ r, i }));
  const sign = dir === 'desc' ? -1 : 1;
  if (field === ADDED) {
    arr.sort((a, b) => sign * (a.i - b.i));
    return arr.map((o) => o.r);
  }
  const isDate = DATE_KEYS.has(field);
  const text = (o) => sortText(firstLine(o.r.data[field]));
  arr.sort((a, b) => {
    const ta = text(a), tb = text(b);
    // Blank values always go to the bottom, whichever direction is chosen.
    if (!ta || !tb) return (!ta - !tb) || a.i - b.i;
    if (isDate) {
      const x = parseDate(ta), y = parseDate(tb);
      if (x != null && y != null) return sign * (x - y) || a.i - b.i;
      if (x != null || y != null) return x != null ? -1 : 1; // unreadable dates after real ones
    }
    return sign * ta.localeCompare(tb, undefined, { sensitivity: 'base', numeric: true }) || a.i - b.i;
  });
  return arr.map((o) => o.r);
}

/* ---------- Text import / export (same layout as the original app's export) ---------- */

function nextNonBlank(lines, i) {
  for (; i < lines.length; i++) if (lines[i].trim()) return lines[i].trim();
  return '';
}

function parseText(text) {
  const out = emptyDb();
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/\s+$/, ''));
  const headers = {};
  PROFILE_GROUPS.forEach((g) => { headers[norm(g.header)] = { kind: 'profile', name: g.header, fields: g.fields }; });
  SECTIONS.forEach((s) => { headers[norm(s.header)] = { kind: 'list', id: s.id, fields: s.fields }; });

  let cur = null;      // current section descriptor
  let rec = null;      // record being built: { key: value }
  let lastKey = null;  // field that continuation lines are appended to
  let prevBlank = true;
  let pendingBlank = false;

  const finish = () => {
    if (rec && cur && Object.keys(rec).length) {
      for (const k of Object.keys(rec)) rec[k] = rec[k].trim();
      if (cur.kind === 'profile') out.profile[cur.name] = { ...(out.profile[cur.name] || {}), ...rec };
      else out.sections[cur.id].push({ id: uid(), data: rec });
    }
    rec = null;
    lastKey = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (!t) { prevBlank = true; pendingBlank = !!lastKey; continue; }

    const h = headers[norm(t)];
    if (h && prevBlank) {
      finish();
      cur = h;
      prevBlank = false;
      pendingBlank = false;
      continue;
    }
    if (!cur) { prevBlank = false; continue; } // e.g. e-mail header lines before the first section

    const m = /^([^:]{1,45}):(.*)$/.exec(t);
    const key = m ? cur.fields.find((f) => f.toLowerCase() === m[1].trim().toLowerCase()) : null;

    if (key) {
      if (rec && cur.kind === 'list') {
        const startsNew =
          key in rec ||
          (key === cur.fields[0] && Object.keys(rec).length > 0) ||
          (prevBlank && lastKey && cur.fields.indexOf(key) <= cur.fields.indexOf(lastKey));
        if (startsNew) finish();
      }
      rec = rec || {};
      rec[key] = m[2].trim();
      lastKey = key;
    } else if (cur.kind === 'list' && (cur.id === 'prescriptions' || cur.id === 'tests') &&
               prevBlank && /^date\s*:/i.test(nextNonBlank(lines, i + 1))) {
      // Test / screening entries are a title line followed by "Date:" etc.
      finish();
      cur = headers[norm('Tests & Screenings')];
      rec = { Name: t };
      lastKey = 'Name';
    } else if (rec && lastKey) {
      rec[lastKey] = rec[lastKey] ? rec[lastKey] + (pendingBlank ? '\n\n' : '\n') + t : t;
    } else {
      rec = rec || {};
      rec.Note = rec.Note ? rec.Note + '\n' + t : t;
      lastKey = 'Note';
    }
    prevBlank = false;
    pendingBlank = false;
  }
  finish();
  return out;
}

function toText(d) {
  const out = [];
  const put = (k, v) => {
    v = String(v ?? '').trim();
    if (!v) return;
    if (v.includes('\n')) out.push(k + ':', v);
    else out.push(`${k}: ${v}`);
  };
  for (const g of PROFILE_GROUPS) {
    const o = d.profile[g.header];
    if (!o || !Object.values(o).some(hasText)) continue;
    out.push(g.header, '');
    orderedKeys(g.fields, o).forEach((k) => put(k, o[k]));
    out.push('');
  }
  for (const s of SECTIONS) {
    const recs = d.sections[s.id];
    if (!recs.length) continue;
    out.push(s.header, '');
    for (const r of recs) {
      orderedKeys(s.fields, r.data).forEach((k) => put(k, r.data[k]));
      out.push('');
    }
  }
  return out.join('\n');
}

/* ---------- Files ---------- */

function stamp() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function downloadFile(name, text, type) {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

const shareTextFile = (name, text) => shareFile(new File([text], name, { type: 'text/plain' }), name);

/** Opens the phone's share sheet (email, Drive…) with the file attached. Returns false if the phone can't. */
async function shareFile(file, title, text) {
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share(text ? { files: [file], title, text } : { files: [file], title });
      return true;
    } catch (e) {
      if (e.name === 'AbortError') return true; // user closed the share sheet
    }
  }
  return false;
}

function markBackedUp() {
  db.meta.lastBackup = Date.now();
  saveDb();
}

async function importFile(file) {
  let text;
  try { text = await file.text(); } catch (e) { alert('Could not read that file.'); return; }
  return importText(text);
}

/** Loads records from backup or text-export contents, after confirming. `note` is shown at the top of the confirmation. */
async function importText(text, note = '') {
  let incoming;
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) {
    let obj;
    try { obj = JSON.parse(trimmed); } catch (e) { alert('That backup file seems to be damaged and could not be read.'); return; }
    if (obj && obj.format === ENC_FORMAT) {
      obj = await unlockBackup(obj);
      if (!obj) return;
    }
    incoming = normalize(obj);
  } else {
    incoming = parseText(text);
  }
  if (!hasData(incoming)) {
    alert("No health records were found in that file. Make sure you picked the right file.");
    return;
  }
  const n = countRecords(incoming);
  const lines = SECTIONS.filter((s) => incoming.sections[s.id].length).map((s) => `• ${s.header}: ${incoming.sections[s.id].length}`);
  if (hasProfile(incoming)) lines.unshift('• Profile');
  const replacing = hasData(db);
  const ok = confirm((note ? note + '\n\n' : '') + `Found ${n} records:\n\n${lines.join('\n')}\n\n` +
    (replacing ? 'This will REPLACE everything currently in the app. (You can undo this afterwards in Backup & Settings.)\n\n' : '') +
    'Continue?');
  if (!ok) return;
  if (replacing) {
    try { localStorage.setItem(PREV_KEY, JSON.stringify(db)); } catch (e) { /* not fatal */ }
  }
  incoming.meta.importedAt = Date.now();
  if (db.meta.lastBackup) incoming.meta.lastBackup = db.meta.lastBackup;
  db = incoming;
  if (saveDb()) {
    toast(`Imported ${n} records`);
    navigate('#/', true);
    render();
  }
}

function pickFile(onPick) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.txt,.json,text/plain,application/json';
  input.style.display = 'none';
  input.addEventListener('change', () => {
    const f = input.files && input.files[0];
    input.remove();
    if (f) onPick(f);
  });
  document.body.appendChild(input);
  input.click();
}

/* ---------- Password-protected backups ---------- */
// The backup JSON is encrypted with AES-GCM using a key made from the user's password (PBKDF2-SHA256).
// The password is never stored. A forgotten password means the backup cannot be opened.

const ENC_FORMAT = 'my-medical-encrypted';
const KDF_ROUNDS = 600000;
const randomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));
function bytesToB64(bytes) {
  bytes = new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const b64ToBytes = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));

async function passwordKey(password, salt, rounds) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, base,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function encryptBackup(obj, password) {
  const salt = randomBytes(16), iv = randomBytes(12);
  const key = await passwordKey(password, salt, KDF_ROUNDS);
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
  return JSON.stringify({ app: 'my-medical', format: ENC_FORMAT, version: 1, kdf: 'PBKDF2-SHA256', rounds: KDF_ROUNDS,
    salt: bytesToB64(salt), iv: bytesToB64(iv), savedAt: Date.now(), data: bytesToB64(data) });
}

/** Returns the backup object, or throws (a wrong password throws an 'OperationError'). */
async function decryptBackup(env, password) {
  const key = await passwordKey(password, b64ToBytes(env.salt), Number(env.rounds) || KDF_ROUNDS);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(env.iv) }, key, b64ToBytes(env.data));
  return JSON.parse(new TextDecoder().decode(plain));
}

/** Asks for the password of an encrypted backup until it is right. Returns the backup object, or null if cancelled. */
async function unlockBackup(env) {
  let error = '';
  for (;;) {
    const pw = await askPassword({ title: 'Enter your backup password', intro: 'This backup is protected with a password.', error });
    if (pw == null) return null;
    toast('Unlocking…');
    try {
      return await decryptBackup(env, pw);
    } catch (e) {
      if (e.name !== 'OperationError') { alert('That backup file seems to be damaged and could not be read.'); return null; }
      error = "That password isn't right. Please try again.";
    }
  }
}

/** A password box. `twice` asks for it a second time (for new backups). Resolves to the password, or null if cancelled. */
function askPassword({ title, intro = '', twice = false, error = '' }) {
  return new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `
      <form class="modal card" autocomplete="off">
        <h2>${esc(title)}</h2>
        ${intro ? `<p>${intro}</p>` : ''}
        <label for="pw1">Backup password</label>
        <input type="password" id="pw1" autocomplete="${twice ? 'new-password' : 'current-password'}">
        ${twice ? '<label for="pw2">Type the same password again</label><input type="password" id="pw2" autocomplete="new-password">' : ''}
        <label class="pw-show"><input type="checkbox" id="pwShow"> Show password</label>
        <p class="modal-err" id="pwErr" role="alert">${esc(error)}</p>
        <div class="actions"><button class="btn primary" type="submit">OK</button><button class="btn" type="button" id="pwCancel">Cancel</button></div>
      </form>`;
    document.body.appendChild(back);
    const p1 = $('#pw1', back), p2 = $('#pw2', back), err = $('#pwErr', back);
    const done = (v) => { back.remove(); resolve(v); };
    $('#pwShow', back).onchange = (e) => [p1, p2].forEach((p) => { if (p) p.type = e.target.checked ? 'text' : 'password'; });
    $('#pwCancel', back).onclick = () => done(null);
    $('form', back).onsubmit = (e) => {
      e.preventDefault();
      const v = p1.value;
      if (!v) { err.textContent = 'Please type your password.'; p1.focus(); return; }
      if (twice && v !== p2.value) { err.textContent = "The two passwords don't match. Please type the second one again."; p2.value = ''; p2.focus(); return; }
      done(v);
    };
    setTimeout(() => p1.focus(), 50);
  });
}

/* ---------- Saving a protected backup ---------- */
// Phones: the share menu opens, so the user can pick OneDrive (or Google Drive, email…).
// Computers (Chrome/Edge): a "Save as" box, where the OneDrive folder can be chosen. Otherwise: Downloads.

const isPhone = () => browserKind() !== 'desktop';
const hereName = () => (isPhone() ? 'this phone' : 'this computer');

/**
 * Puts the backup text somewhere. Resolves to { how, why }: how is 'done', 'cancel', 'blocked' (the browser wants a
 * fresh tap first) or 'none' (not possible here); why is the browser's error name, if any.
 * The share / save box is opened before the first await, so it still counts as part of the user's tap.
 */
async function placeBackup(text, base) {
  try {
    if (isPhone()) {
      // Not every phone accepts .json files in the share menu; the app reads a .txt copy just as well.
      for (const [ext, type] of [['json', 'application/json'], ['txt', 'text/plain']]) {
        const file = new File([text], `${base}.${ext}`, { type });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: 'My Medical backup' });
          return { how: 'done' };
        }
      }
    } else if (window.showSaveFilePicker) {
      const h = await window.showSaveFilePicker({ suggestedName: `${base}.json`,
        types: [{ description: 'My Medical backup', accept: { 'application/json': ['.json'] } }] });
      const w = await h.createWritable();
      await w.write(text);
      await w.close();
      return { how: 'done' };
    }
  } catch (e) {
    console.warn('Saving the backup failed', e);
    if (e.name === 'AbortError') return { how: 'cancel', why: e.name };
    if (e.name === 'NotAllowedError' || e.name === 'SecurityError') return { how: 'blocked', why: e.name };
    return { how: 'none', why: e.name };
  }
  return { how: 'none' };
}

/** "Your backup is ready" box with a big button: its tap is fresh, so the browser lets the share list open. */
function readyDialog(text, base) {
  return new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `
      <div class="modal card" role="dialog" aria-label="Your backup is ready">
        <h2>Your backup is ready</h2>
        <p>${isPhone() ? 'Tap the button below, then pick <b>OneDrive</b> from the list of apps.' : 'Tap the button below, then pick your <b>OneDrive</b> folder.'}</p>
        <div class="actions"><button class="btn primary wide" id="rdSave" type="button">☁️ Save backup…</button></div>
        <div class="actions"><button class="btn wide" id="rdCancel" type="button">Cancel</button></div>
      </div>`;
    document.body.appendChild(back);
    const done = (r) => { back.remove(); resolve(r); };
    $('#rdCancel', back).onclick = () => done({ how: 'cancel' });
    $('#rdSave', back).onclick = async () => done(await placeBackup(text, base));
  });
}

async function saveProtectedBackup() {
  const pw = await askPassword({
    title: 'Protect your backup',
    intro: 'Choose a password for this backup. Use the same one each time, and write it down somewhere safe. ' +
      "<b>If the password is forgotten, the backup can't be opened by anyone.</b>",
    twice: true
  });
  if (pw == null) return;
  toast('Locking your backup…');
  const text = await encryptBackup(db, pw);
  $('#toast').classList.remove('show');
  const base = `my-medical-backup-${stamp()}-protected`;

  // Locking takes a moment, so the browser may no longer count the OK tap; then ask for one more tap.
  let r = await placeBackup(text, base);
  if (r.how === 'blocked') r = await readyDialog(text, base);
  if (r.how === 'cancel') { toast('The backup was not saved.'); return; }
  if (r.how === 'done') {
    toast('Backup saved');
  } else {
    // The share list or save box couldn't open: save to Downloads so the backup is never lost.
    downloadFile(`${base}.json`, text, 'application/json');
    alert(`The ${isPhone() ? 'list of apps' : 'save box'} couldn't open, so the protected backup was saved to your Downloads folder instead.\n\n` +
      (isPhone() ? 'To put it in OneDrive: open the OneDrive app, tap +, choose Upload, and pick the backup file from Downloads.'
        : 'To put it in OneDrive, move the file from Downloads into your OneDrive folder.') +
      (r.why ? `\n\n(Details: ${r.why})` : ''));
  }
  markBackedUp();
  if (location.hash === '#/settings') renderSettings();
}

/* ---------- UI helpers ---------- */

const view = $('#view');
let toastTimer = null;

function toast(msg, actionLabel, action) {
  const el = $('#toast');
  el.innerHTML = esc(msg) + (actionLabel ? ` <button type="button">${esc(actionLabel)}</button>` : '');
  if (actionLabel) $('button', el).onclick = () => { el.classList.remove('show'); action(); };
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), actionLabel ? 12000 : 3000);
}

function setBar(title, showBack = true) {
  $('#title').textContent = title;
  $('#backBtn').hidden = !showBack;
  document.title = showBack ? `${title} – My Medical` : 'My Medical';
}

function linkify(k, v) {
  const e = esc(v);
  if (isEmailKey(k)) return e.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, (m) => `<a href="mailto:${m}">${m}</a>`);
  if (isPhoneKey(k)) {
    return e.replace(/(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/g, (m) => `<a href="tel:${m.replace(/[^\d+]/g, '')}">${m}</a>`);
  }
  return e;
}

const fieldView = (k, v) => `<div class="fv"><div class="fk">${esc(k)}</div><div class="fval">${linkify(k, v)}</div></div>`;

function itemHtml(s, r, showSection = false, sortField = null) {
  const title = firstLine(showVal(s, s.title, r.data[s.title])) || '(no name)';
  let sub = s.sub.map((k) => firstLine(showVal(s, k, r.data[k]))).filter(Boolean).join(' · ');
  // When sorted by a field the list doesn't normally show, show it so the order makes sense.
  if (sortField && sortField !== ADDED && sortField !== s.title && !s.sub.includes(sortField)) {
    const v = firstLine(showVal(s, sortField, r.data[sortField]));
    sub = `${sortField}: ${v || '—'}` + (sub ? ' · ' + sub : '');
  }
  return `<a class="item" href="#/s/${s.id}/${esc(r.id)}">` +
    (showSection ? `<div class="item-sec">${esc(s.header)}</div>` : '') +
    `<div class="item-title">${esc(title)}</div>` +
    (sub ? `<div class="item-sub">${esc(sub)}</div>` : '') + '</a>';
}

function matches(data, q) {
  const terms = norm(q).split(' ').filter(Boolean);
  if (!terms.length) return true;
  const hay = Object.values(data).join('\n').toLowerCase();
  return terms.every((t) => hay.includes(t));
}

function autoGrow(el) {
  el.style.height = 'auto';
  el.style.height = el.scrollHeight + 2 + 'px';
}

function fieldInput(k, v, extraAttr = '') {
  v = String(v ?? '');
  const id = 'f' + Math.random().toString(36).slice(2, 9);
  const label = `<label for="${id}">${esc(k)}</label>`;
  const attrs = `id="${id}" data-key="${esc(k)}" ${extraAttr}`;
  if (isYesNo(k)) {
    const opts = ['', 'Yes', 'No'];
    if (v && !opts.includes(v)) opts.push(v);
    return label + `<select ${attrs}>${opts.map((o) => `<option value="${esc(o)}"${o === v ? ' selected' : ''}>${o ? esc(o) : '—'}</option>`).join('')}</select>`;
  }
  if (DATE_KEYS.has(k) && !v.includes('\n')) {
    return label + `<div class="date-row"><input type="text" ${attrs} value="${esc(v)}" placeholder="e.g. ${esc(todayStr())}" autocomplete="off">` +
      `<span class="btn cal" aria-label="Pick a date">📅<input type="date" data-date-for="${id}" value="${esc(isoOf(v))}" tabindex="-1" aria-hidden="true"></span></div>`;
  }
  if (SHORT_KEYS.has(k) && !v.includes('\n')) {
    const type = isPhoneKey(k) || k === 'Fax' ? 'tel' : isEmailKey(k) ? 'email' : 'text';
    return label + `<input type="${type}" ${attrs} value="${esc(v)}" autocomplete="off">`;
  }
  return label + `<textarea ${attrs} rows="1">${esc(v)}</textarea>`;
}

function wireForm(form) {
  $$('textarea', form).forEach((t) => { autoGrow(t); t.addEventListener('input', () => autoGrow(t)); });
  $$('input[type=date][data-date-for]', form).forEach((d) => {
    d.addEventListener('click', () => { try { d.showPicker(); } catch (e) { /* tapping already opens it */ } });
    d.addEventListener('change', () => {
      if (!d.value) return;
      const [y, mo, day] = d.value.split('-').map(Number);
      const target = document.getElementById(d.dataset.dateFor);
      target.value = fmtDate(new Date(y, mo - 1, day));
      target.dispatchEvent(new Event('input'));
    });
  });
  const firstEmpty = $$('[data-key]', form)[0];
  if (firstEmpty && !firstEmpty.value) setTimeout(() => firstEmpty.focus(), 50);
}

const readForm = (form) => {
  const data = {};
  $$('[data-key]', form).forEach((el) => { if (hasText(el.value)) data[el.dataset.key] = el.value.trim(); });
  return data;
};

/* ---------- Navigation ---------- */
// Each history entry remembers its depth so the app's back arrow and the phone's back button agree.

let curDepth = 0;
let replacing = false;

function navigate(hash, replace = false) {
  if (replace) { replacing = true; location.replace(hash); } else { location.hash = hash; }
}

function goBack(fallback) {
  if (curDepth > 0) history.back();
  else navigate(fallback, true);
}

function onRoute() {
  if (!history.state || typeof history.state.d !== 'number') {
    history.replaceState({ d: replacing ? curDepth : curDepth + 1 }, '');
  }
  replacing = false;
  curDepth = history.state.d;
  render();
}

function parentOf(parts) {
  if (parts[0] === 's' && parts.length >= 3) return `#/s/${parts[1]}`;
  if (parts[0] === 'profile' && parts[1] === 'edit') return '#/profile';
  return '#/';
}

/* ---------- Views ---------- */

const sectionQueries = {};
let homeQuery = '';

function render() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  $('#backBtn').onclick = () => goBack(parentOf(parts));
  window.scrollTo(0, 0);
  try {
    if (!parts.length) return renderHome();
    if (parts[0] === 'profile') return parts[1] === 'edit' ? renderProfileEdit() : renderProfile();
    if (parts[0] === 'emergency') return renderEmergency();
    if (parts[0] === 'settings') return renderSettings();
    if (parts[0] === 'share') return renderShare();
    if (parts[0] === 's' && SECTION_BY_ID[parts[1]]) {
      const s = SECTION_BY_ID[parts[1]];
      if (!parts[2]) return renderSection(s);
      if (parts[2] === 'new') return renderEdit(s, null);
      const r = findRecord(s.id, parts[2]);
      if (!r) return navigate(`#/s/${s.id}`, true);
      return parts[3] === 'edit' ? renderEdit(s, r) : renderRecord(s, r);
    }
    navigate('#/', true);
  } catch (e) {
    console.error(e);
    view.innerHTML = `<div class="card"><h2>Something went wrong</h2><p>${esc(e.message)}</p><a class="btn" href="#/">Go home</a></div>`;
  }
}

function backupBanner() {
  if (!hasData(db)) return '';
  const last = db.meta.lastBackup;
  const days = last ? Math.floor((Date.now() - last) / 86400000) : null;
  if (days !== null && days < 30) return '';
  const msg = days === null ? "You haven't saved a backup yet." : `Your last backup was ${days} days ago.`;
  return `<div class="banner">${msg} <a href="#/settings">Save a backup</a> so your records are safe if you lose or change phones.</div>`;
}

function renderWelcome() {
  setBar('My Medical', false);
  view.innerHTML = `
    ${installSlot('home')}
    <div class="card">
      <h2>Welcome</h2>
      <p>Your health records are stored <b>only on this phone</b> and work without the internet.</p>
      <p>To start, load your records: a backup saved from this app (for example from your <b>OneDrive</b>), or the <b>.txt</b> file from your old app.</p>
      <div class="actions"><button class="btn primary wide" id="imp" type="button">📂 Load my backup or records file</button></div>
      <div class="actions"><button class="btn wide" id="blank" type="button">Start with an empty record book</button></div>
    </div>`;
  wireInstallCard();
  $('#imp').onclick = () => pickFile(importFile);
  $('#blank').onclick = () => { db.meta.started = Date.now(); saveDb(); navigate('#/profile/edit'); };
}

function renderHome() {
  if (!hasData(db) && !db.meta.started) return renderWelcome();
  setBar('My Medical', false);
  const gi = db.profile['General Information'] || {};
  const vit = db.profile['Vitals'] || {};
  const age = ageFrom(vit['Date of Birth']);
  const meta = [
    hasText(vit['Date of Birth']) ? `Born ${vit['Date of Birth']}${age != null ? ` (age ${age})` : ''}` : '',
    hasText(vit['Blood Type']) ? `Blood type ${vit['Blood Type']}` : ''
  ].filter(Boolean).join(' · ');
  view.innerHTML = `
    <a class="card profile-card" href="#/profile">
      <div class="pc-name">${esc((gi.Name || 'My profile').replace(/\s+/g, ' '))}</div>
      <div class="pc-meta">${esc(meta || 'Tap to add your details')}</div>
    </a>
    <a class="card big-link emergency-link" href="#/emergency"><span class="ico">🚑</span> Emergency Card</a>
    ${backupBanner()}
    ${installSlot('home')}
    <input id="q" type="search" placeholder="Search all records…" value="${esc(homeQuery)}" aria-label="Search all records">
    <div id="homeBody"></div>
    <a class="card big-link" href="#/settings"><span class="ico">⚙️</span> Backup &amp; Settings</a>
    <a class="quiet-link" href="#/share">📤 Share with a doctor</a>`;
  const drawBody = () => {
    const q = homeQuery.trim();
    if (!q) {
      $('#homeBody').innerHTML = '<div class="sections">' + SECTIONS.map((s) =>
        `<a class="sec" href="#/s/${s.id}"><span class="sec-icon">${s.icon}</span><span class="sec-name">${esc(s.header)}</span><span class="sec-count">${db.sections[s.id].length}</span></a>`
      ).join('') + '</div>';
      return;
    }
    const res = [];
    for (const s of SECTIONS) for (const r of sortedRecords(s)) if (matches(r.data, q)) res.push(itemHtml(s, r, true));
    $('#homeBody').innerHTML = `<p class="count-note">${res.length} result${res.length === 1 ? '' : 's'}</p>` +
      (res.length ? `<div class="list" style="margin-bottom:14px">${res.join('')}</div>` : '<p class="empty">Nothing matches that search.</p>');
  };
  $('#q').addEventListener('input', (e) => { homeQuery = e.target.value; drawBody(); });
  drawBody();
  wireInstallCard();
}

function renderSection(s) {
  setBar(s.header);
  view.innerHTML = `
    <input id="sq" type="search" placeholder="Search ${esc(s.header.toLowerCase())}…" value="${esc(sectionQueries[s.id] || '')}" aria-label="Search">
    <div class="sort-row">
      <label for="sortBy">Sort by</label>
      <select id="sortBy">
        ${sortableFields(s).map((k) => `<option value="${esc(k)}">${esc(k)}</option>`).join('')}
        <option value="${ADDED}">Order added</option>
      </select>
      <button class="btn" id="sortDir" type="button"></button>
    </div>
    <div id="list" class="list"></div>
    <a class="fab" href="#/s/${s.id}/new" aria-label="Add new">+</a>`;
  const sel = $('#sortBy'), dirBtn = $('#sortDir');
  const draw = () => {
    const q = sectionQueries[s.id] || '';
    const cur = getSort(s);
    sel.value = cur.field;
    dirBtn.textContent = dirLabel(cur.field, cur.dir);
    dirBtn.setAttribute('aria-label', `Sort direction: ${dirLabel(cur.field, cur.dir)}. Tap to reverse.`);
    const recs = sortedRecords(s).filter((r) => matches(r.data, q));
    $('#list').innerHTML = recs.length ? recs.map((r) => itemHtml(s, r, false, cur.field)).join('')
      : `<p class="empty">${q ? 'Nothing matches that search.' : 'Nothing here yet.<br>Tap + to add one.'}</p>`;
  };
  $('#sq').addEventListener('input', (e) => { sectionQueries[s.id] = e.target.value; draw(); });
  sel.addEventListener('change', () => {
    const field = sel.value;
    // Dates start newest-first; everything else starts A → Z.
    setSort(s, { field, dir: DATE_KEYS.has(field) ? 'desc' : 'asc' });
    draw();
  });
  dirBtn.addEventListener('click', () => {
    const cur = getSort(s);
    setSort(s, { field: cur.field, dir: cur.dir === 'asc' ? 'desc' : 'asc' });
    draw();
  });
  draw();
}

function renderRecord(s, r) {
  setBar(s.header);
  const titleVal = String(r.data[s.title] ?? '');
  const keys = orderedKeys(s.fields, r.data).filter((k) => hasText(r.data[k]) && !(k === s.title && !titleVal.includes('\n')));
  let move = '';
  if (s.id === 'currentMeds') move = '<button class="btn" id="move" type="button">Move to Past Medications</button>';
  if (s.id === 'pastMeds') move = '<button class="btn" id="move" type="button">Move to Current Medications</button>';
  view.innerHTML = `
    <div class="card">
      <h2>${esc(firstLine(showVal(s, s.title, titleVal)) || '(no name)')}</h2>
      ${keys.map((k) => fieldView(k, showVal(s, k, r.data[k]))).join('') || '<p class="muted">No details yet.</p>'}
    </div>
    <div class="actions">
      <a class="btn primary" href="#/s/${s.id}/${esc(r.id)}/edit">✏️ Edit</a>
      ${move}
      <button class="btn danger" id="del" type="button">Delete</button>
    </div>`;
  $('#del').onclick = () => {
    if (!confirm(`Delete "${firstLine(titleVal) || 'this entry'}"? This cannot be undone.`)) return;
    db.sections[s.id] = db.sections[s.id].filter((x) => x.id !== r.id);
    if (saveDb()) { toast('Deleted'); goBack(`#/s/${s.id}`); }
  };
  if (move) $('#move').onclick = () => moveMed(s, r);
}

function moveMed(s, r) {
  const toPast = s.id === 'currentMeds';
  const name = firstLine(r.data['Drug Name']) || 'this medication';
  if (!confirm(toPast
    ? `Move ${name} to Past Medications?\n\n"Used Until" will be set to today. You can change it afterwards.`
    : `Move ${name} back to Current Medications?`)) return;
  const d = { ...r.data };
  if (toPast) {
    if (hasText(d['Began On']) && !hasText(d['Used From'])) d['Used From'] = d['Began On'];
    delete d['Began On'];
    if (!hasText(d['Used Until'])) d['Used Until'] = todayStr();
  } else {
    if (hasText(d['Used From']) && !hasText(d['Began On'])) d['Began On'] = d['Used From'];
    delete d['Used From'];
    delete d['Used Until'];
  }
  const target = toPast ? 'pastMeds' : 'currentMeds';
  db.sections[s.id] = db.sections[s.id].filter((x) => x.id !== r.id);
  db.sections[target].push({ id: r.id, data: d });
  if (saveDb()) {
    toast(`Moved to ${SECTION_BY_ID[target].header}`);
    navigate(`#/s/${target}/${r.id}`, true);
  }
}

function renderEdit(s, r) {
  const isNew = !r;
  setBar(isNew ? `Add to ${s.header}` : 'Edit');
  const data = r ? r.data : {};
  view.innerHTML = `
    <form id="f" class="card form" autocomplete="off">
      ${orderedKeys(s.fields, data).map((k) => fieldInput(k, data[k])).join('')}
    </form>
    <div class="actions">
      <button class="btn primary" id="save" type="button">💾 Save</button>
      <button class="btn" id="cancel" type="button">Cancel</button>
    </div>`;
  const form = $('#f');
  wireForm(form);
  $('#cancel').onclick = () => goBack(isNew ? `#/s/${s.id}` : `#/s/${s.id}/${r.id}`);
  $('#save').onclick = () => {
    const next = readForm(form);
    if (!Object.keys(next).length) { alert('Please fill in at least one field.'); return; }
    if (isNew) {
      const id = uid();
      db.sections[s.id].push({ id, data: next });
      if (saveDb()) { toast('Saved'); navigate(`#/s/${s.id}/${id}`, true); }
    } else {
      r.data = next;
      if (saveDb()) { toast('Saved'); goBack(`#/s/${s.id}/${r.id}`); }
    }
  };
}

function renderProfile() {
  setBar('My Profile');
  const vit = db.profile['Vitals'] || {};
  const age = ageFrom(vit['Date of Birth']);
  const cards = PROFILE_GROUPS.map((g) => {
    const o = db.profile[g.header] || {};
    const keys = orderedKeys(g.fields, o).filter((k) => hasText(o[k]));
    if (!keys.length) return '';
    return `<div class="card"><h3>${esc(g.header)}</h3>${keys.map((k) => {
      let v = o[k];
      if (k === 'Date of Birth' && age != null) v = `${v} (age ${age})`;
      return fieldView(k, v);
    }).join('')}</div>`;
  }).join('');
  view.innerHTML = (cards || '<div class="card"><p class="muted">No profile details yet.</p></div>') +
    '<div class="actions"><a class="btn primary" href="#/profile/edit">✏️ Edit profile</a></div>';
}

function renderProfileEdit() {
  setBar('Edit Profile');
  view.innerHTML = `
    <form id="f" class="card form" autocomplete="off">
      ${PROFILE_GROUPS.map((g, gi) => {
        const o = db.profile[g.header] || {};
        return `<h3 class="${gi ? 'group-title' : ''}">${esc(g.header)}</h3>` +
          orderedKeys(g.fields, o).map((k) => fieldInput(k, o[k], `data-group="${esc(g.header)}"`)).join('');
      }).join('')}
    </form>
    <div class="actions">
      <button class="btn primary" id="save" type="button">💾 Save</button>
      <button class="btn" id="cancel" type="button">Cancel</button>
    </div>`;
  const form = $('#f');
  wireForm(form);
  $('#cancel').onclick = () => goBack('#/profile');
  $('#save').onclick = () => {
    const prof = {};
    $$('[data-key]', form).forEach((el) => {
      const g = el.dataset.group;
      prof[g] = prof[g] || {};
      if (hasText(el.value)) prof[g][el.dataset.key] = el.value.trim();
    });
    db.profile = prof;
    db.meta.started = db.meta.started || Date.now();
    if (saveDb()) { toast('Saved'); goBack('#/profile'); }
  };
}

function renderEmergency() {
  setBar('Emergency Card');
  const gi = db.profile['General Information'] || {};
  const vit = db.profile['Vitals'] || {};
  const age = ageFrom(vit['Date of Birth']);
  const allergies = sortedRecords(SECTION_BY_ID.allergies);
  const meds = sortedRecords(SECTION_BY_ID.currentMeds);
  const contacts = sortedRecords(SECTION_BY_ID.contacts);
  const ins = sortedRecords(SECTION_BY_ID.insurance);
  const callLinks = (d, keys) => keys.filter((k) => hasText(d[k])).map((k) => {
    const num = firstLine(d[k]);
    const digits = num.replace(/[^\d+]/g, '');
    return digits.length >= 7 ? `<a class="call" href="tel:${digits}">📞 ${esc(num)}</a>` : `<span class="sm">${esc(num)}</span>`;
  }).join('');

  view.innerHTML = `
    <div class="card">
      <div class="ec-head">${esc((gi.Name || 'Name not set').replace(/\s+/g, ' '))}</div>
      <div class="muted">${esc([
        hasText(vit['Date of Birth']) ? `Born ${vit['Date of Birth']}${age != null ? ` (age ${age})` : ''}` : '',
        hasText(vit['Blood Type']) ? `Blood type ${vit['Blood Type']}` : '',
        hasText(vit['Are you an organ donor?']) ? `Organ donor: ${vit['Are you an organ donor?']}` : ''
      ].filter(Boolean).join(' · '))}</div>
      ${hasText(gi.Address) ? `<div class="small">${esc(gi.Address)}</div>` : ''}
    </div>
    <div class="card ec-section">
      <h3>⚠️ Allergies</h3>
      ${allergies.length ? allergies.map((r) => `<div class="ec-row"><span class="pill">${esc(firstLine(r.data.Allergen))}</span>
        <div class="sm">${esc([firstLine(r.data.Reaction), r.data.Severity].filter(hasText).join(' · '))}</div></div>`).join('')
        : '<p class="muted">None recorded</p>'}
    </div>
    <div class="card ec-section">
      <h3>💊 Current medications</h3>
      ${meds.length ? meds.map((r) => `<div class="ec-row"><b>${esc(firstLine(r.data['Drug Name']))}</b>
        <div class="sm">${esc([firstLine(r.data.Dosage), firstLine(r.data.Frequency), firstLine(r.data['Reason Taking'])].filter(Boolean).join(' · '))}</div></div>`).join('')
        : '<p class="muted">None recorded</p>'}
    </div>
    <div class="card ec-section">
      <h3>📞 Emergency contacts</h3>
      ${contacts.length ? contacts.map((r) => `<div class="ec-row"><b>${esc(firstLine(r.data.Name))}</b>
        ${hasText(r.data.Relationship) ? `<span class="sm">(${esc(r.data.Relationship)})</span>` : ''}
        <div>${callLinks(r.data, ['Phone 1', 'Phone 2'])}</div></div>`).join('')
        : '<p class="muted">None recorded</p>'}
    </div>
    ${ins.length ? `<div class="card ec-section"><h3>🪪 Insurance</h3>${ins.map((r) => `<div class="ec-row"><b>${esc(firstLine(r.data.Company))}</b>
      <div class="sm">${esc([hasText(r.data['ID #']) ? 'ID ' + r.data['ID #'] : '', hasText(r.data['Group #']) ? 'Group ' + r.data['Group #'] : ''].filter(Boolean).join(' · '))}</div>
      <div>${callLinks(r.data, ['Phone'])}</div></div>`).join('')}</div>` : ''}
    <div class="actions"><button class="btn" id="print" type="button">🖨️ Print this card</button></div>`;
  $('#print').onclick = () => window.print();
}

/* ---------- Share with a doctor: a summary report as PDF or editable text ---------- */

// Report order: what a doctor usually wants to see first. 'patient' and 'social' come from the profile.
const REPORT_PARTS = [
  { id: 'patient', header: 'Patient Information', groups: ['General Information', 'Employment', 'Vitals'] },
  ...['allergies', 'currentMeds', 'diagnoses', 'procedures', 'hospitalizations', 'episodes', 'tests',
    'immunizations', 'pastMeds', 'prescriptions', 'family'].map((id) => ({ id, header: SECTION_BY_ID[id].header })),
  { id: 'social', header: 'Social History', groups: ['Social History'] },
  ...['visits', 'physicians', 'contacts', 'insurance'].map((id) => ({ id, header: SECTION_BY_ID[id].header }))
];
let shareExcluded = new Set();  // parts the user unticked (kept while the app is open)

/** The items of one report part: [{ title, fields: [[key, value]] }]. */
function reportItems(p) {
  if (p.groups) {
    const fields = [];
    const age = ageFrom((db.profile['Vitals'] || {})['Date of Birth']);
    for (const g of p.groups) {
      const o = db.profile[g] || {};
      const known = (PROFILE_GROUPS.find((x) => x.header === g) || { fields: [] }).fields;
      for (const k of orderedKeys(known, o)) {
        if (!hasText(o[k]) || k === 'Name' || k === 'Date of Birth') continue; // name and birth date are in the report heading
        fields.push([k, String(o[k]).trim()]);
      }
    }
    if (p.id === 'patient' && age != null) fields.unshift(['Age', String(age)]);
    return fields.length ? [{ title: '', fields }] : [];
  }
  const s = SECTION_BY_ID[p.id];
  return sortedRecords(s, defaultSort(s)).map((r) => {
    const titleVal = String(r.data[s.title] ?? '');
    const fields = orderedKeys(s.fields, r.data)
      .filter((k) => hasText(r.data[k]) && !(k === s.title && !titleVal.includes('\n')))
      .map((k) => [k, String(showVal(s, k, r.data[k])).trim()]);
    return { title: firstLine(showVal(s, s.title, titleVal)) || '(no name)', fields };
  });
}

function buildReport(include) {
  const gi = db.profile['General Information'] || {};
  const vit = db.profile['Vitals'] || {};
  const age = ageFrom(vit['Date of Birth']);
  const dob = firstLine(vit['Date of Birth']);
  return {
    name: firstLine(gi.Name).replace(/\s+/g, ' '),
    dobLine: dob ? `Date of birth: ${dob}${age != null ? ` (age ${age})` : ''}` : '',
    prepared: `Prepared ${todayStr()} from the patient's own records (My Medical app).`,
    parts: REPORT_PARTS.filter((p) => include.has(p.id))
      .map((p) => ({ header: p.header, items: reportItems(p) }))
      .filter((p) => p.items.length)
  };
}

function reportFileName(rep, ext) {
  const who = rep.name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `Health-Summary-${who ? who + '-' : ''}${stamp()}.${ext}`;
}

function reportToHtml(rep) {
  return `<div class="rp-title">Health Summary</div>` +
    (rep.name ? `<div class="rp-name">${esc(rep.name)}</div>` : '') +
    (rep.dobLine ? `<div>${esc(rep.dobLine)}</div>` : '') +
    `<div class="small muted">${esc(rep.prepared)}</div>` +
    rep.parts.map((p) => `<div class="rp-sec"><h4>${esc(p.header)}</h4>${p.items.map((it) =>
      `<div class="rp-item">${it.title ? `<div class="rp-it">${esc(it.title)}</div>` : ''}` +
      it.fields.map(([k, v]) => `<div class="rp-f"><b>${esc(k)}:</b> ${esc(v)}</div>`).join('') + '</div>'
    ).join('')}</div>`).join('');
}

function reportToText(rep) {
  const out = ['HEALTH SUMMARY', ''];
  if (rep.name) out.push(rep.name);
  if (rep.dobLine) out.push(rep.dobLine);
  out.push(rep.prepared, '');
  for (const p of rep.parts) {
    out.push('', p.header.toUpperCase(), '='.repeat(p.header.length), '');
    for (const it of p.items) {
      const pad = it.title ? '  ' : '';
      if (it.title) out.push('* ' + it.title);
      for (const [k, v] of it.fields) {
        const lines = v.split('\n');
        out.push(`${pad}${k}: ${lines[0]}`, ...lines.slice(1).map((l) => `${pad}    ${l}`));
      }
      out.push('');
    }
  }
  return out.join('\r\n');
}

/* A small PDF writer (no libraries): text only, using the Helvetica fonts every PDF reader has built in. */

const HELV = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, ...Array(10).fill(556),
  278, 278, 584, 584, 584, 556, 1015,
  667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611,
  278, 278, 278, 469, 556, 333,
  556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500,
  334, 260, 334, 584];
const HELV_B = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, ...Array(10).fill(556),
  333, 333, 584, 584, 584, 611, 975,
  722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611,
  333, 278, 333, 584, 556, 333,
  556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500,
  389, 280, 389, 584];
const WIN_ANSI = { '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, 'ˆ': 0x88, '‰': 0x89, 'Š': 0x8A,
  '‹': 0x8B, 'Œ': 0x8C, 'Ž': 0x8E, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '˜': 0x98,
  '™': 0x99, 'š': 0x9A, '›': 0x9B, 'œ': 0x9C, 'ž': 0x9E, 'Ÿ': 0x9F };
const PDF_SUBST = { '→': '->', '←': '<-', '≥': '>=', '≤': '<=', '≈': '~', '−': '-', '‐': '-', '‑': '-', '\t': '    ', ' ': ' ' };

/** Converts text to the PDF's one-byte (WinAnsi) characters. Emoji are left out; other unknown characters become '?'. */
function pdfChars(str) {
  let out = '';
  for (const ch of String(str).normalize('NFC')) {
    const c = ch.codePointAt(0);
    if (PDF_SUBST[ch]) out += PDF_SUBST[ch];
    else if ((c >= 32 && c <= 126) || (c >= 0xA1 && c <= 0xFF)) out += ch;
    else if (WIN_ANSI[ch]) out += String.fromCharCode(WIN_ANSI[ch]);
    else if (/\p{Extended_Pictographic}|[️‍⃣]|\p{Cc}/u.test(ch)) continue;
    else {
      const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
      out += base && base !== ch && /^[\x20-\xff]+$/.test(base) ? base : '?';
    }
  }
  return out;
}

function charWidth(code, bold) {
  if (code >= 32 && code <= 126) return (bold ? HELV_B : HELV)[code - 32];
  if (code === 0x95) return 350;
  if (code === 0x85 || code === 0x97) return 1000;
  if (code === 0x91 || code === 0x92) return bold ? 278 : 222;
  if (code === 0x93 || code === 0x94) return bold ? 500 : 333;
  return bold ? 611 : 556;
}
const pdfWidth = (s, bold, size) => { let w = 0; for (let i = 0; i < s.length; i++) w += charWidth(s.charCodeAt(i), bold); return w * size / 1000; };
const pdfLit = (s) => '(' + s.replace(/[\\()]/g, '\\$&') + ')';

function reportToPdf(rep) {
  const W = 612, H = 792, M = 54, CW = W - 2 * M, BOTTOM = M + 12;  // US Letter, 3/4 inch margins
  const TEAL = '0.06 0.46 0.43 rg', INK = '0 g', GREY = '0.35 g';
  const pages = [];
  let ops = null, y = 0;
  const newPage = () => { ops = []; pages.push(ops); y = H - M; };
  const ensure = (h) => { if (y - h < BOTTOM) newPage(); };
  const put = (x, yy, s, bold, size, color = INK) =>
    ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${color} ${x.toFixed(2)} ${yy.toFixed(2)} Td ${pdfLit(s)} Tj ET`);
  const rule = (yy) => ops.push(`0.75 G 0.7 w ${M} ${yy.toFixed(2)} m ${W - M} ${yy.toFixed(2)} l S`);

  /** Writes runs of text ([{t, b, c}]) wrapped to the page width. Lines after the first are indented by `hang`. */
  function para(runs, x, size, lead, hang = 0) {
    const toks = [];
    for (const r of runs) for (const part of pdfChars(r.t).split(/(?<= )/)) if (part) toks.push({ t: part, b: !!r.b, c: r.c || INK });
    let line = [], lw = 0, first = true;
    const avail = () => CW - (x - M) - (first ? 0 : hang);
    const flush = () => {
      ensure(lead);
      y -= lead;
      let cx = x + (first ? 0 : hang);
      // Join neighbouring pieces with the same style into one text command.
      const groups = [];
      for (const k of line) {
        const g = groups[groups.length - 1];
        if (g && g.b === k.b && g.c === k.c) g.t += k.t; else groups.push({ ...k });
      }
      for (const g of groups) { put(cx, y, g.t, g.b, size, g.c); cx += pdfWidth(g.t, g.b, size); }
      line = []; lw = 0; first = false;
    };
    for (let tok of toks) {
      const w = pdfWidth(tok.t, tok.b, size);
      if (line.length && lw + pdfWidth(tok.t.trimEnd(), tok.b, size) > avail()) flush();
      if (!line.length && w > avail()) {
        // A single word too long for a line: break it up.
        let piece = '';
        for (const ch of tok.t) {
          if (piece && pdfWidth(piece + ch, tok.b, size) > avail()) { line.push({ ...tok, t: piece }); flush(); piece = ''; }
          piece += ch;
        }
        tok = { ...tok, t: piece };
      }
      line.push(tok);
      lw += pdfWidth(tok.t, tok.b, size);
    }
    if (line.length) flush();
  }

  newPage();
  para([{ t: 'Health Summary', b: 1, c: TEAL }], M, 20, 22);
  if (rep.name) { y -= 4; para([{ t: rep.name, b: 1 }], M, 15, 18); }
  if (rep.dobLine) para([{ t: rep.dobLine }], M, 10.5, 15);
  para([{ t: rep.prepared, c: GREY }], M, 9, 13);
  y -= 8;
  rule(y);

  const SZ = 9.5, LEAD = 12.5, SEP = { t: '   ·   ' };
  for (const p of rep.parts) {
    ensure(26 + 14 + LEAD * 2);  // keep a heading with the start of its first entry
    y -= 12;
    para([{ t: p.header, b: 1, c: TEAL }], M, 12.5, 15);
    y -= 3;
    rule(y);
    y -= 2;
    for (const it of p.items) {
      ensure(14 + LEAD * 2);
      y -= 4;
      const x = it.title ? M + 10 : M;
      if (it.title) para([{ t: it.title, b: 1 }], M, 10.5, 14);
      // Short values share a line; long or multi-line values get their own lines.
      const short = it.fields.filter(([, v]) => !v.includes('\n') && v.length <= 60);
      const long = it.fields.filter((f) => !short.includes(f));
      if (short.length) {
        const runs = [];
        short.forEach(([k, v], i) => { if (i) runs.push(SEP); runs.push({ t: k + ': ', b: 1, c: GREY }, { t: v }); });
        para(runs, x, SZ, LEAD);
      }
      for (const [k, v] of long) {
        const paras = v.split('\n');
        para([{ t: k + ': ', b: 1, c: GREY }, { t: paras[0] }], x, SZ, LEAD, 12);
        for (const extra of paras.slice(1)) {
          if (extra.trim()) para([{ t: extra }], x + 12, SZ, LEAD); else y -= LEAD / 2;
        }
      }
      y -= 3;
    }
  }

  // Footer on every page.
  const foot = pdfChars(['Health summary', rep.name, rep.dobLine.replace('Date of birth: ', 'born ')].filter(Boolean).join(' - '));
  pages.forEach((pg, i) => {
    ops = pg;
    const num = `Page ${i + 1} of ${pages.length}`;
    put(M, 30, foot, false, 8, GREY);
    put(W - M - pdfWidth(num, false, 8), 30, num, false, 8, GREY);
  });

  // Assemble the file.
  const objs = [];
  const add = (s) => objs.push(s);
  const catalog = add(''), pagesId = add('');
  const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids = pages.map((pg) => {
    const stream = pg.join('\n');
    const c = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    return add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${W} ${H}] ` +
      `/Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${c} 0 R >>`);
  });
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map((k) => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
  const info = add(`<< /Title ${pdfLit(pdfChars('Health Summary' + (rep.name ? ' - ' + rep.name : '')))} /Producer (My Medical) >>`);
  let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets = objs.map((o, i) => { const at = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
  return bytes;
}

function renderShare() {
  setBar('Share with a Doctor');
  const parts = REPORT_PARTS.map((p) => ({ p, n: reportItems(p).length })).filter((o) => o.n);
  if (!parts.length) {
    view.innerHTML = '<div class="card"><h2>Nothing to share yet</h2><p>Add some health records first, then come back here to make a report.</p></div>';
    return;
  }
  view.innerHTML = `
    <div class="card">
      <h2>Share with a doctor</h2>
      <p>Make a summary of your health records to email to a doctor, clinic or hospital.</p>
      <div class="actions"><button class="btn primary wide" id="sendPdf" type="button">📄 Email as PDF</button></div>
      <div class="actions"><button class="btn wide" id="sendTxt" type="button">📝 Email as editable text</button></div>
      <p class="small muted">Your phone will ask which app to use: pick your email app and the report is attached, ready to address and send.
        The <b>PDF</b> is neat and easy to read. The <b>text</b> version can be changed before sending.</p>
      <p class="small muted">This report contains private health information. Only send it to people you trust.</p>
    </div>
    <div class="card">
      <h3>What to include</h3>
      <div class="checks">${parts.map(({ p, n }) => `<label class="check"><input type="checkbox" value="${p.id}"${shareExcluded.has(p.id) ? '' : ' checked'}>
        <span class="check-name">${esc(p.header)}</span>${p.groups ? '' : `<span class="sec-count">${n}</span>`}</label>`).join('')}</div>
    </div>
    <h3 class="preview-title">Preview</h3>
    <div class="card report" id="preview"></div>`;

  const included = () => new Set(parts.map((o) => o.p.id).filter((id) => !shareExcluded.has(id)));
  const draw = () => { $('#preview').innerHTML = reportToHtml(buildReport(included())); };
  $$('.check input').forEach((cb) => cb.addEventListener('change', () => {
    if (cb.checked) shareExcluded.delete(cb.value); else shareExcluded.add(cb.value);
    draw();
  }));
  const send = async (ext) => {
    const inc = included();
    if (!inc.size) { alert('Please tick at least one thing to include.'); return; }
    const rep = buildReport(inc);
    const name = reportFileName(rep, ext);
    const file = ext === 'pdf'
      ? new File([reportToPdf(rep)], name, { type: 'application/pdf' })
      : new File([reportToText(rep)], name, { type: 'text/plain' });
    const shared = await shareFile(file, 'Health summary', `Health summary${rep.name ? ' for ' + rep.name : ''} (attached).`);
    if (!shared) {
      downloadFile(name, file, file.type);
      toast('Saved to Downloads. Attach it to an email from there.');
    }
  };
  $('#sendPdf').onclick = () => send('pdf');
  $('#sendTxt').onclick = () => send('txt');
  draw();
}

async function renderSettings() {
  setBar('Backup & Settings');
  const last = db.meta.lastBackup ? new Date(db.meta.lastBackup) : null;
  const hasPrev = !!localStorage.getItem(PREV_KEY);
  const n = countRecords(db);
  const here = hereName();
  const how = isPhone()
    ? 'Tap <b>Save protected backup</b> and choose a password. When the list of apps appears, pick <b>OneDrive</b>. ' +
      '(If OneDrive isn\'t in the list, install the OneDrive app on your phone.)'
    : 'Tap <b>Save protected backup</b> and choose a password. When asked where to save it, pick your <b>OneDrive</b> folder.';
  view.innerHTML = `
    ${installSlot('settings')}
    <div class="card backup-card">
      <h2>🔒 Backup</h2>
      <p>Save a password-protected copy of your records to <b>OneDrive</b>. Your records stay safe if you lose your phone, and you can open them on another phone or your computer.</p>
      <p class="muted">Last backup: <b>${last ? esc(fmtDate(last)) : 'never'}</b> · ${n} record${n === 1 ? '' : 's'}</p>
      <div class="actions"><button class="btn primary wide" id="saveProt" type="button">🔒 Save protected backup</button></div>
      <div class="actions"><button class="btn wide" id="imp" type="button">📂 Load a backup…</button></div>
      ${hasPrev ? '<div class="actions"><button class="btn wide" id="undo" type="button">↩️ Undo last load (restore what was here before)</button></div>' : ''}
      <p class="small muted">${how}</p>
      <p class="small muted">To load it, tap <b>Load a backup</b> and pick the file from OneDrive. The same button also loads the <b>.txt</b> file from your old app.</p>
    </div>
    <div class="card">
      <h2>Other ways to save a copy</h2>
      <p class="muted">These copies are <b>not</b> password-protected: anyone who gets the file can read your records.</p>
      <div class="actions"><button class="btn wide" id="bk" type="button">💾 Save unprotected backup to ${here}</button></div>
      <div class="actions"><button class="btn wide" id="share" type="button">📤 Send a readable copy (email…)</button></div>
      <p class="small muted">"Save unprotected backup" puts a file in your <b>Downloads</b> folder. "Send a readable copy" lets you email the records to yourself as a text file. Either one can be loaded back in.</p>
    </div>
    <div class="card">
      <h2>Phone storage</h2>
      <p id="persist" class="muted">Checking…</p>
    </div>
    <div class="card">
      <h2>Erase</h2>
      <p class="muted">Removes all records from ${here}. Save a backup first.</p>
      <div class="actions"><button class="btn danger wide" id="erase" type="button">Erase all records</button></div>
    </div>
    <p class="small muted" style="text-align:center">My Medical ${APP_VERSION} · Works offline · Your data never leaves ${here} unless you save or send a copy.</p>`;

  $('#saveProt').onclick = () => saveProtectedBackup();

  $('#bk').onclick = () => {
    downloadFile(`my-medical-backup-${stamp()}.json`, JSON.stringify(db, null, 1), 'application/json');
    markBackedUp();
    toast('Backup saved to Downloads');
    setTimeout(() => { if (location.hash === '#/settings') renderSettings(); }, 400);
  };
  $('#share').onclick = async () => {
    const name = `my-medical-${stamp()}.txt`;
    const text = toText(db);
    const shared = await shareTextFile(name, text);
    if (!shared) { downloadFile(name, text, 'text/plain'); toast('Saved to Downloads'); }
    markBackedUp();
    if (location.hash === '#/settings') renderSettings();
  };
  wireInstallCard();
  $('#imp').onclick = () => pickFile(importFile);
  if (hasPrev) {
    $('#undo').onclick = () => {
      if (!confirm('Put back the records that were here before the last load? The current records will be replaced.')) return;
      try {
        db = normalize(JSON.parse(localStorage.getItem(PREV_KEY)));
        localStorage.removeItem(PREV_KEY);
        if (saveDb()) { toast('Restored'); renderSettings(); }
      } catch (e) { alert('Could not restore: ' + e.message); }
    };
  }
  $('#erase').onclick = () => {
    if (!confirm('Erase ALL health records from this phone?')) return;
    if (!confirm('Are you sure? This cannot be undone unless you have a backup.')) return;
    db = emptyDb();
    localStorage.removeItem(PREV_KEY);
    saveDb();
    toast('All records erased');
    navigate('#/', true);
  };

  const p = $('#persist');
  try {
    const persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : false;
    p.textContent = persisted
      ? '✅ This phone is set to keep the app\'s data permanently.'
      : 'Your data is saved on this phone. Tip: install the app to your home screen so the phone keeps the data safe. Never "clear data" for this site in Chrome.';
  } catch (e) {
    p.textContent = 'Your data is saved on this phone.';
  }
}

/* ---------- Install on phone ---------- */
// Shows an "Install on this phone" card when the app is open in a browser tab rather than installed.
// Chrome, Edge and Samsung Internet give us an install prompt we can trigger from a button
// (beforeinstallprompt); other browsers (Firefox, Safari on iPhone) get short step-by-step instructions.

const INSTALL_LATER_KEY = 'myMedical.v1.installLater';
let installPrompt = null;
let installedNow = false;  // installed from this tab: the tab itself stays a browser tab

function isInstalled() {
  return installedNow || ['standalone', 'fullscreen', 'minimal-ui'].some((m) => matchMedia(`(display-mode: ${m})`).matches) ||
    navigator.standalone === true;
}

function browserKind() {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (!/Android/.test(ua)) return 'desktop';
  if (/Firefox/.test(ua)) return 'firefox';
  if (/SamsungBrowser/.test(ua)) return 'samsung';
  return 'android';
}

function installSteps(kind) {
  if (kind === 'ios') return '<ol class="steps"><li>Tap the <b>Share</b> button <span aria-hidden="true">(a square with an arrow pointing up)</span>.</li><li>Scroll down and tap <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>.</li></ol><p class="small muted">If you don\'t see "Add to Home Screen", open this page in <b>Safari</b> and try again.</p>';
  if (kind === 'firefox') return '<ol class="steps"><li>Tap the <b>menu</b> button <b>⋮</b> (three dots).</li><li>Tap <b>Add app to Home screen</b> (it may say <b>Install</b> or <b>Add to Home screen</b>).</li><li>Tap <b>Add</b> to confirm.</li></ol>';
  if (kind === 'samsung') return '<ol class="steps"><li>Tap the <b>menu</b> button <b>☰</b> (three lines).</li><li>Tap <b>Add page to</b>, then <b>Home screen</b>.</li></ol>';
  return '<ol class="steps"><li>Tap the <b>menu</b> button <b>⋮</b> (three dots).</li><li>Tap <b>Install app</b> or <b>Add to Home screen</b>.</li></ol><p class="small muted">If you don\'t see either one, the app may already be installed: look for <b>My Medical</b> on your home screen.</p>';
}

// where: 'home' (can be put off with "Not now"), or 'settings' (always shown while not installed).
function installCard(where) {
  if (isInstalled()) return '';
  const kind = browserKind();
  if (!installPrompt && kind === 'desktop') return '';
  if (where === 'home' && localStorage.getItem(INSTALL_LATER_KEY)) return '';
  const body = installPrompt
    ? '<div class="actions"><button class="btn primary wide" id="installBtn" type="button">📲 Install on this phone</button></div>'
    : installSteps(kind);
  return `
    <div class="card install-card" id="installCard" data-where="${where}">
      <h2>📲 Install on this phone</h2>
      <p>Put My Medical on your home screen so it opens like a normal app and always works without the internet.</p>
      ${body}
      <p class="small muted">After installing, open My Medical from your home screen. If your records aren't there, load your backup file again.</p>
      ${where === 'home' ? '<button class="quiet-link" id="installLater" type="button">Not now</button>' : ''}
    </div>`;
}

function wireInstallCard() {
  const btn = $('#installBtn');
  if (btn) btn.onclick = async () => {
    if (!installPrompt) return;
    const p = installPrompt;
    installPrompt = null;
    p.prompt();
    try { await p.userChoice; } catch (e) { /* ignore */ }
    refreshInstallCard();
  };
  const later = $('#installLater');
  if (later) later.onclick = () => {
    localStorage.setItem(INSTALL_LATER_KEY, String(Date.now()));
    refreshInstallCard();
    toast('You can install it later from Backup & Settings.');
  };
}

function refreshInstallCard() {
  const card = $('#installCard') || $('#installSlot');
  if (!card) return;
  const html = installCard(card.dataset.where);
  card.outerHTML = html || `<div id="installSlot" data-where="${card.dataset.where}"></div>`;
  wireInstallCard();
}

// Always leaves a placeholder, so the card can appear later when the browser says installing is possible.
function installSlot(where) {
  return installCard(where) || `<div id="installSlot" data-where="${where}"></div>`;
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();  // we show our own button instead of the browser's mini bar
  installPrompt = e;
  refreshInstallCard();
});

window.addEventListener('appinstalled', () => {
  installPrompt = null;
  installedNow = true;
  refreshInstallCard();
  toast('Installed! You can now open My Medical from your home screen.');
});

/* ---------- Start ---------- */

if (!history.state || typeof history.state.d !== 'number') history.replaceState({ d: 0 }, '');
curDepth = history.state.d;
window.addEventListener('hashchange', onRoute);
render();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  let hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) toast('The app was updated.', 'Reload', () => location.reload());
    hadController = true;
  });
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW failed', e)));
}

// Other open copies of the app (e.g. a second tab) stay in sync.
window.addEventListener('storage', (e) => {
  if (e.key === STORE_KEY) { db = loadDb(); render(); }
});
