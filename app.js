'use strict';
/*
 * My Medical: offline personal medical records.
 * All data is stored only in this browser on this device (localStorage).
 * Nothing is ever sent over the network.
 */

const APP_VERSION = '1.0.0';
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

function sortedRecords(s) {
  const { field, dir } = getSort(s);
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

async function shareTextFile(name, text) {
  const file = new File([text], name, { type: 'text/plain' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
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
  let incoming;
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) {
    try { incoming = normalize(JSON.parse(trimmed)); } catch (e) { alert('That backup file seems to be damaged and could not be read.'); return; }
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
  const ok = confirm(`Found ${n} records:\n\n${lines.join('\n')}\n\n` +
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
    <div class="card">
      <h2>Welcome</h2>
      <p>Your health records are stored <b>only on this phone</b> and work without the internet.</p>
      <p>To start, load your records file (the <b>.txt</b> file from your old app, or a backup saved from this app).</p>
      <div class="actions"><button class="btn primary wide" id="imp" type="button">📂 Load my records file</button></div>
      <div class="actions"><button class="btn wide" id="blank" type="button">Start with an empty record book</button></div>
    </div>`;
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
    <input id="q" type="search" placeholder="Search all records…" value="${esc(homeQuery)}" aria-label="Search all records">
    <div id="homeBody"></div>
    <a class="card big-link" href="#/settings"><span class="ico">⚙️</span> Backup &amp; Settings</a>`;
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

async function renderSettings() {
  setBar('Backup & Settings');
  const last = db.meta.lastBackup ? new Date(db.meta.lastBackup) : null;
  const hasPrev = !!localStorage.getItem(PREV_KEY);
  const n = countRecords(db);
  view.innerHTML = `
    <div class="card">
      <h2>Backup</h2>
      <p>Your records are only on this phone. Save a backup regularly, and before you change phones.</p>
      <p class="muted">Last backup: <b>${last ? esc(fmtDate(last)) : 'never'}</b> · ${n} records</p>
      <div class="actions"><button class="btn primary wide" id="bk" type="button">💾 Save backup to this phone</button></div>
      <div class="actions"><button class="btn wide" id="share" type="button">📤 Send a copy (email, Drive…)</button></div>
      <p class="small muted">"Save backup" puts a file in your phone's <b>Downloads</b> folder. "Send a copy" lets you email the records to yourself or save them to Google Drive, as a readable text file. Either file can be loaded back in below.</p>
    </div>
    <div class="card">
      <h2>Load records</h2>
      <p>Load a backup, or the text file exported from your old app.</p>
      <div class="actions"><button class="btn wide" id="imp" type="button">📂 Load a records file…</button></div>
      ${hasPrev ? '<div class="actions"><button class="btn wide" id="undo" type="button">↩️ Undo last load (restore what was here before)</button></div>' : ''}
    </div>
    <div class="card">
      <h2>Phone storage</h2>
      <p id="persist" class="muted">Checking…</p>
    </div>
    <div class="card">
      <h2>Erase</h2>
      <p class="muted">Removes all records from this phone. Save a backup first.</p>
      <div class="actions"><button class="btn danger wide" id="erase" type="button">Erase all records</button></div>
    </div>
    <p class="small muted" style="text-align:center">My Medical ${APP_VERSION} · Works offline · Your data never leaves this phone unless you send it.</p>`;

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
