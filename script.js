// ── CONFIG ────────────────────────────────────────────────────────────────────
const API_BASE = "https://quantyx-backend.onrender.com";
// ─────────────────────────────────────────────────────────────────────────────

let currentPage = 1, totalRecords = 0, totalPages = 1;
let sortCol = "id", sortDir = "asc";
let debounceTimer = null;
const PER_PAGE = 50;

// ── SMART FILTER STATE ────────────────────────────────────────────────────────
const SF = {
  seniority:   { param: 'seniority',   options: [], selected: new Set() },
  jobfunction: { param: 'jobfunction', options: [], selected: new Set() },
  industry:    { param: 'industry',    options: [], selected: new Set() },
  country:     { param: 'country',     options: [], selected: new Set() },
  city:        { param: 'city',        options: [], selected: new Set() },
};

// Job title tags (free-text, multi)
let jobTitleTags = new Set();

// Company filter state
let companyInclude = [];
let companyExclude = [];

const COLUMNS = [
  { key:"first_name",        label:"Name",           visible:true,  render:"name"  },
  { key:"company_name",      label:"Company",        visible:true,  render:"text"  },
  { key:"job_title",         label:"Job Title",      visible:true,  render:"text"  },
  { key:"email_id_abm",      label:"Email",          visible:true,  render:"email" },
  { key:"job_function",      label:"Department",     visible:true,  render:"pill"  },
  { key:"seniority",         label:"Seniority",      visible:true,  render:"pill"  },
  { key:"industry",          label:"Industry",       visible:true,  render:"text"  },
  { key:"telephone_no",      label:"Phone",          visible:false, render:"text"  },
  { key:"city",              label:"City",           visible:true,  render:"text"  },
  { key:"country",           label:"Country",        visible:true,  render:"text"  },
  { key:"emp_size",          label:"Emp Size",       visible:false, render:"text"  },
  { key:"revenue",           label:"Revenue",        visible:false, render:"text"  },
  { key:"date",              label:"Date Added",     visible:true,  render:"date"  },
  { key:"ra_name",           label:"RA Name",        visible:false, render:"text"  },
  { key:"column_1",          label:"Campaign",       visible:false, render:"text"  },
  { key:"social_media_link", label:"Contact Link",   visible:true,  render:"text"  },
  { key:"phone_no_link",     label:"Phone Link",     visible:false, render:"text"  },
  { key:"company_linkedin",  label:"Company Link",   visible:false, render:"text"  },
];

// ── CLOCK ─────────────────────────────────────────────────────────────────────
function pad(n){ return String(n).padStart(2,'0'); }
function updateClock(){
  const now = new Date();
  const DAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const M = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  document.getElementById('clock-time').textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
  document.getElementById('clock-date').textContent = `${DAYS[now.getDay()]} ${now.getDate()} ${M[now.getMonth()]} ${now.getFullYear()}`;
}
setInterval(updateClock, 1000); updateClock();

// ── AVATAR PALETTE ────────────────────────────────────────────────────────────
const PALETTES = [
  {bg:'#eef1ff',c:'#4361ee'},{bg:'#e8faf2',c:'#0ead69'},
  {bg:'#f3e8ff',c:'#7209b7'},{bg:'#fff8e6',c:'#b77800'},
  {bg:'#fff0f3',c:'#e63757'},{bg:'#e8f6ff',c:'#0077b6'},
];
function pal(name){ return PALETTES[[...(name||'X')].reduce((a,c)=>a+c.charCodeAt(0),0)%PALETTES.length]; }

// ── DATE HELPERS ──────────────────────────────────────────────────────────────
function toYMD(d){ return d.toISOString().slice(0,10); }
function fmtDate(val){
  if(!val) return null;
  const d = new Date(val); if(isNaN(d)) return {main:val,ago:''};
  const M = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const main = `${pad(d.getDate())} ${M[d.getMonth()]} ${d.getFullYear()}`;
  const diff = Math.floor((Date.now()-d)/86400000);
  const ago = diff===0?'Today':diff===1?'Yesterday':diff<30?`${diff}d ago`:diff<365?`${Math.floor(diff/30)}mo ago`:`${Math.floor(diff/365)}y ago`;
  return {main, ago};
}

// ── DATE PRESETS ──────────────────────────────────────────────────────────────
function setPreset(btn, p){
  document.querySelectorAll('.preset-btn').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');
  const now = new Date(); let from, to = toYMD(now);
  if      (p==='today')     { from = to; }
  else if (p==='7d')        { const d=new Date(now); d.setDate(d.getDate()-7);  from=toYMD(d); }
  else if (p==='30d')       { const d=new Date(now); d.setDate(d.getDate()-30); from=toYMD(d); }
  else if (p==='90d')       { const d=new Date(now); d.setDate(d.getDate()-90); from=toYMD(d); }
  else if (p==='thismonth') { from=toYMD(new Date(now.getFullYear(),now.getMonth(),1)); }
  else if (p==='lastmonth') { from=toYMD(new Date(now.getFullYear(),now.getMonth()-1,1)); to=toYMD(new Date(now.getFullYear(),now.getMonth(),0)); }
  document.getElementById('f-date-from').value = from;
  document.getElementById('f-date-to').value   = to;
  applyFilters();
}
function clearDate(){
  document.getElementById('f-date-from').value = '';
  document.getElementById('f-date-to').value   = '';
  document.querySelectorAll('.preset-btn').forEach(b=>b.classList.remove('active'));
  applyFilters();
}

// ── SMART FILTER WIDGET ───────────────────────────────────────────────────────
function buildSmartFilter(key) {
  const container = document.getElementById(`sf-${key}`);
  if (!container) return;

  if (!document.getElementById(`sfw-${key}`)) {
    container.innerHTML = `
    <div class="sf-widget" id="sfw-${key}">
      <div class="sf-input-wrap" id="sfwrap-${key}"
           onclick="focusSfInput('${key}')" >
        <input
          class="sf-real-input" id="sfinput-${key}"
          placeholder="Search or paste values…"
          autocomplete="off"
          oninput="onSfInput('${key}',this.value)"
          onkeydown="onSfKey('${key}',event)"
          onfocus="openSfDd('${key}')"
          onpaste="onSfPaste('${key}',event)"
        />
      </div>
      <div class="sf-dropdown" id="sfdd-${key}">
        <div class="sf-list" id="sflist-${key}"></div>
        <div class="sf-footer">
          <span class="sf-footer-count" id="sffc-${key}"></span>
          <span class="sf-clear-btn" onclick="clearSf('${key}')">Clear all</span>
        </div>
      </div>
    </div>`;
  }
  renderSfTags(key);
  renderSfList(key, '');
}

function focusSfInput(key) {
  document.getElementById(`sfinput-${key}`)?.focus();
}

function openSfDd(key) {
  Object.keys(SF).forEach(k => {
    if (k !== key) closeSfDd(k);
  });
  const dd = document.getElementById(`sfdd-${key}`);
  const wrap = document.getElementById(`sfwrap-${key}`);
  dd.classList.add('open');
  wrap.classList.add('open');
  renderSfList(key, document.getElementById(`sfinput-${key}`)?.value || '');
}

function closeSfDd(key) {
  document.getElementById(`sfdd-${key}`)?.classList.remove('open');
  document.getElementById(`sfwrap-${key}`)?.classList.remove('open');
}

function onSfInput(key, val) {
  openSfDd(key);
  renderSfList(key, val);
}

function onSfKey(key, e) {
  if (e.key === 'Enter') {
    e.preventDefault();
    const val = e.target.value.trim();
    if (!val) return;
    const state = SF[key];
    const match = state.options.find(o => o.toLowerCase().includes(val.toLowerCase()));
    const toAdd = match || val;
    if (toAdd && !state.selected.has(toAdd)) {
      state.selected.add(toAdd);
      renderSfTags(key);
      applyFilters();
    }
    e.target.value = '';
    renderSfList(key, '');
  } else if (e.key === 'Escape') {
    closeSfDd(key);
    e.target.blur();
  } else if (e.key === 'Backspace' && e.target.value === '' && SF[key].selected.size > 0) {
    const last = [...SF[key].selected].pop();
    SF[key].selected.delete(last);
    renderSfTags(key);
    applyFilters();
  }
}

function onSfPaste(key, e) {
  e.preventDefault();
  const text = (e.clipboardData || window.clipboardData).getData('text');
  const vals = text.split(/[\n,]+/).map(v => v.trim()).filter(Boolean);
  const state = SF[key];
  let added = 0;
  vals.forEach(v => {
    const exact = state.options.find(o => o.toLowerCase() === v.toLowerCase());
    const partial = state.options.find(o => o.toLowerCase().includes(v.toLowerCase()));
    const toAdd = exact || partial || v;
    if (toAdd && !state.selected.has(toAdd)) {
      state.selected.add(toAdd);
      added++;
    }
  });
  if (added > 0) {
    renderSfTags(key);
    renderSfList(key, '');
    applyFilters();
    showToast(`Added ${added} filter${added>1?'s':''}`);
  }
  document.getElementById(`sfinput-${key}`).value = '';
}

function selectSfItem(key, value) {
  const state = SF[key];
  if (state.selected.has(value)) {
    state.selected.delete(value);
  } else {
    state.selected.add(value);
  }
  renderSfTags(key);
  renderSfList(key, document.getElementById(`sfinput-${key}`)?.value || '');
  applyFilters();
}

function renderSfList(key, q) {
  q = (q || '').toLowerCase().trim();
  const state = SF[key];
  const filtered = state.options.filter(o => !q || o.toLowerCase().includes(q));
  const list = document.getElementById(`sflist-${key}`);
  if (!list) return;
  if (!filtered.length) {
    list.innerHTML = `<div class="sf-empty">${state.options.length === 0 ? 'Loading…' : 'No matches'}</div>`;
    document.getElementById(`sffc-${key}`).textContent = '';
    return;
  }
  list.innerHTML = filtered.map(o => {
    const sel = state.selected.has(o);
    return `<div class="sf-item${sel?' selected':''}"
      data-sf-key="${esc(key)}" data-sf-val="${esc(o)}"
      title="${esc(o)}">${esc(o)}</div>`;
  }).join('');
  list.querySelectorAll('.sf-item[data-sf-key]').forEach(el => {
    el.addEventListener('click', () => selectSfItem(el.dataset.sfKey, el.dataset.sfVal));
  });
  document.getElementById(`sffc-${key}`).textContent =
    `${filtered.length} of ${state.options.length}`;
}

function renderSfTags(key) {
  const state = SF[key];
  const wrap = document.getElementById(`sfwrap-${key}`);
  const input = document.getElementById(`sfinput-${key}`);
  if (!wrap || !input) return;
  wrap.querySelectorAll('.sf-tag').forEach(t => t.remove());
  [...state.selected].forEach(v => {
    const tag = document.createElement('div');
    tag.className = 'sf-tag';
    tag.innerHTML = `<span title="${esc(v)}">${esc(v.length > 18 ? v.slice(0,16)+'…' : v)}</span>
      <span class="sf-tag-x" data-sf-key="${esc(key)}" data-sf-val="${esc(v)}">×</span>`;
    tag.querySelector('.sf-tag-x').addEventListener('click', e => {
      e.stopPropagation();
      removeSfTag(key, v);
    });
    wrap.insertBefore(tag, input);
  });
  input.placeholder = state.selected.size > 0 ? 'Add more…' : 'Search or paste values…';
}

function removeSfTag(key, value) {
  SF[key].selected.delete(value);
  renderSfTags(key);
  renderSfList(key, document.getElementById(`sfinput-${key}`)?.value || '');
  applyFilters();
}

function clearSf(key) {
  SF[key].selected.clear();
  const input = document.getElementById(`sfinput-${key}`);
  if (input) input.value = '';
  renderSfTags(key);
  renderSfList(key, '');
  applyFilters();
}

// Close dropdowns on outside click
document.addEventListener('click', e => {
  if (!e.target.closest('.sf-widget')) {
    Object.keys(SF).forEach(k => closeSfDd(k));
  }
  if (!e.target.closest('.cols-dropdown')) {
    document.getElementById('cols-menu')?.classList.remove('open');
  }
});

// ── Password Eye ──────────────────────────────────────────────────────────────
function togglePassword() {
  const pass = document.getElementById("login-password");
  if (pass.type === "password") {
    pass.type = "text";
  } else {
    pass.type = "password";
  }
}

// ── JOB TITLE TAG INPUT ───────────────────────────────────────────────────────
function handleJobTitleKey(e) {
  if (e.key === 'Enter' || e.key === ',') {
    e.preventDefault();
    const val = e.target.value.trim().replace(/,$/, '');
    if (val && !jobTitleTags.has(val)) {
      jobTitleTags.add(val);
      renderJobTitleTags();
      applyFilters();
    }
    e.target.value = '';
    e.target.size = 8;
  } else if (e.key === 'Backspace' && e.target.value === '' && jobTitleTags.size > 0) {
    const last = [...jobTitleTags].pop();
    jobTitleTags.delete(last);
    renderJobTitleTags();
    applyFilters();
  }
}

function renderJobTitleTags() {
  const wrap = document.getElementById('jobtitle-wrap');
  const input = document.getElementById('jobtitle-input');
  wrap.querySelectorAll('.sf-tag').forEach(t => t.remove());
  [...jobTitleTags].forEach(v => {
    const tag = document.createElement('div');
    tag.className = 'sf-tag';
    tag.innerHTML = `<span title="${esc(v)}">${esc(v.length>18?v.slice(0,16)+'…':v)}</span>
      <span class="sf-tag-x">×</span>`;
    tag.querySelector('.sf-tag-x').addEventListener('click', () => removeJobTag(v));
    wrap.insertBefore(tag, input);
  });
  input.placeholder = jobTitleTags.size > 0 ? 'Add more…' : 'Type & press Enter…';
}

function removeJobTag(v) {
  jobTitleTags.delete(v);
  renderJobTitleTags();
  applyFilters();
}

// ── COMPANY FILTER ────────────────────────────────────────────────────────────
function switchCompanyTab(btn, tab) {
  document.querySelectorAll('.company-tab').forEach(t=>t.classList.remove('active'));
  document.querySelectorAll('.company-tab-content').forEach(t=>t.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById(`company-tab-${tab}`).classList.add('active');
}

function parseCompanyText(text) {
  return [...new Set(
    text.split('\n')
      .map(l => l.trim().replace(/,+$/, '').trim())
      .filter(Boolean)
  )];
}

function loadCompanyFile(input, type) {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    const lines = e.target.result
      .split('\n')
      .map(l => l.split(',')[0].replace(/^"|"$/g,'').trim())
      .filter(Boolean);
    const tid = type==='include' ? 'company-include-text' : 'company-exclude-text';
    const existing = document.getElementById(tid).value.trim();
    document.getElementById(tid).value = (existing?existing+'\n':'')+lines.join('\n');
    showToast(`Loaded ${lines.length} entries from file`);
  };
  reader.readAsText(file);
  input.value = '';
}

function applyCompanyFilter() {
  companyInclude = parseCompanyText(document.getElementById('company-include-text').value);
  companyExclude = parseCompanyText(document.getElementById('company-exclude-text').value);
  const ib = document.getElementById('company-inc-badge');
  const eb = document.getElementById('company-exc-badge');
  if (companyInclude.length) {
    ib.innerHTML = `✓ ${companyInclude.length} include entries active <span style="cursor:pointer;margin-left:6px;color:var(--red)" onclick="clearCompanyFilter('include')">×</span>`;
    ib.classList.add('show');
  } else { ib.classList.remove('show'); }
  if (companyExclude.length) {
    eb.innerHTML = `✓ ${companyExclude.length} exclude entries active <span style="cursor:pointer;margin-left:6px;color:var(--red)" onclick="clearCompanyFilter('exclude')">×</span>`;
    eb.classList.add('show');
  } else { eb.classList.remove('show'); }
  applyFilters();
}

function clearCompanyFilter(type) {
  if (!type || type==='include') {
    document.getElementById('company-include-text').value = '';
    companyInclude = [];
    document.getElementById('company-inc-badge').classList.remove('show');
  }
  if (!type || type==='exclude') {
    document.getElementById('company-exclude-text').value = '';
    companyExclude = [];
    document.getElementById('company-exc-badge').classList.remove('show');
  }
  applyFilters();
}

// ── BUILD PARAMS ──────────────────────────────────────────────────────────────
function buildParams(page) {
  const p = new URLSearchParams();
  p.set('page',  page || 1);
  p.set('limit', PER_PAGE);

  const search = document.getElementById('search').value.trim();
  const dFrom  = document.getElementById('f-date-from').value;
  const dTo    = document.getElementById('f-date-to').value;
  if (search) p.set('search',   search);
  if (dFrom)  p.set('dateFrom', dFrom);
  if (dTo)    p.set('dateTo',   dTo);

  Object.entries(SF).forEach(([key, state]) => {
    if (state.selected.size > 0) {
      p.set(state.param, [...state.selected].join('||'));
    }
  });

  if (jobTitleTags.size > 0) {
    p.set('jobtitle', [...jobTitleTags].join('||'));
  }

  if (companyInclude.length) p.set('company',        companyInclude.join('||'));
  if (companyExclude.length) p.set('companyExclude', companyExclude.join('||'));

  p.set('sortCol', sortCol);
  p.set('sortDir', sortDir);
  return p;
}

// ── LOAD DATA ─────────────────────────────────────────────────────────────────
async function loadData() {
  buildColsMenu();
  await Promise.allSettled([loadStats(), loadFilters()]);
  await fetchPage(1);
}

async function loadStats() {
  try {
    const res = await fetch(`${API_BASE}/stats`, {headers: authHeader()});
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const s = await res.json();
    document.getElementById('s-total').textContent      = (s.total||0).toLocaleString();
    document.getElementById('s-companies').textContent  = (s.uniqueCompanies||0).toLocaleString();
    document.getElementById('s-countries').textContent  = (s.uniqueCountries||0).toLocaleString();
    document.getElementById('s-industries').textContent = (s.uniqueIndustries||0).toLocaleString();
    document.getElementById('nav-total').textContent    = (s.total||0).toLocaleString();
    const now = new Date(), M = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    document.getElementById('s-updated').textContent = `${now.getDate()} ${M[now.getMonth()]}`;
    document.getElementById('s-time').textContent    = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    document.getElementById('backend-status').textContent = 'Live';
    document.querySelector('.dot-live')?.classList.remove('error');
  } catch(err) {
    console.error('Stats error:', err);
    document.getElementById('backend-status').textContent = 'Error';
    document.querySelector('.dot-live')?.classList.add('error');
  }
}

async function loadFilters() {
  try {
    const res = await fetch(`${API_BASE}/filters`, {headers: authHeader()});
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const f = await res.json();

    SF.seniority.options   = f.seniority   || [];
    SF.jobfunction.options = f.jobfunction || [];
    SF.industry.options    = f.industry    || [];
    SF.country.options     = f.country     || [];
    SF.city.options        = f.city        || [];
  } catch(err) {
    console.error('Filters error:', err);
  } finally {
    Object.keys(SF).forEach(k => buildSmartFilter(k));
  }
}

async function fetchPage(page) {
  currentPage = page;
  document.getElementById('table-wrap').innerHTML = '<div class="loading"><div class="spinner"></div><div>Loading...</div></div>';
  try {
    const res = await fetch(`${API_BASE}/data?${buildParams(page)}`, {headers: authHeader()});
    if (!res.ok) { const e = await res.json(); throw new Error(e.error || `HTTP ${res.status}`); }
    const json = await res.json();
    totalRecords = json.total || 0;
    totalPages   = json.totalPages || Math.ceil(totalRecords/PER_PAGE);

    const dFrom = document.getElementById('f-date-from').value;
    const dTo   = document.getElementById('f-date-to').value;
    const badge = document.getElementById('date-badge');
    if (dFrom||dTo) { badge.classList.add('show'); document.getElementById('date-badge-text').textContent=`${dFrom||'any'} → ${dTo||'any'}`; }
    else { badge.classList.remove('show'); }

    document.getElementById('result-num').textContent   = totalRecords.toLocaleString();
    document.getElementById('result-total').textContent = totalRecords.toLocaleString();
    document.getElementById('nav-filtered').textContent = totalRecords.toLocaleString();
    renderTable(json.data||[], (page-1)*PER_PAGE);
    renderPagination();
  } catch(err) {
    console.error('Fetch error:', err);
    document.getElementById('table-wrap').innerHTML = `<div class="empty"><div class="empty-icon">⚠️</div>${err.message}</div>`;
  }
}

function applyFilters() { fetchPage(1); }
function debounceFilter() { clearTimeout(debounceTimer); debounceTimer = setTimeout(()=>applyFilters(), 400); }

function clearAllFilters() {
  document.getElementById('search').value = '';
  document.getElementById('f-date-from').value = '';
  document.getElementById('f-date-to').value   = '';
  document.querySelectorAll('.preset-btn').forEach(b=>b.classList.remove('active'));
  Object.keys(SF).forEach(k => {
    SF[k].selected.clear();
    const inp = document.getElementById(`sfinput-${k}`);
    if (inp) inp.value = '';
    renderSfTags(k);
    renderSfList(k, '');
    closeSfDd(k);
  });
  jobTitleTags.clear();
  renderJobTitleTags();
  document.getElementById('jobtitle-input').value = '';
  clearCompanyFilter();
  applyFilters();
}

// ── RENDER TABLE ──────────────────────────────────────────────────────────────
function renderTable(rows, offset) {
  const vis = COLUMNS.filter(c=>c.visible);
  if (!rows.length) {
    document.getElementById('table-wrap').innerHTML = '<div class="empty"><div class="empty-icon">🔍</div>No contacts match your filters.</div>';
    return;
  }

  const thead = `<tr>
    <th style="width:44px;">#</th>
    ${vis.map(c=>`<th onclick="doSort('${c.key}')" class="${sortCol===c.key?'sorted':''}">${c.label}<span class="sort-icon">${sortCol===c.key?(sortDir==='asc'?'↑':'↓'):'↕'}</span></th>`).join('')}
    <th style="width:68px;"></th>
  </tr>`;

  const tbody = rows.map((row,i)=>`
    <tr onclick="openDetail(${row.id})" style="cursor:pointer">
      <td><span class="row-num">${String(offset+i+1).padStart(4,'0')}</span></td>
      ${vis.map(c=>`<td title="${esc((row[c.key]||'').toString())}">${renderCell(c,row)}</td>`).join('')}
      <td><div class="row-actions">
        <div class="ra-btn" title="View" onclick="event.stopPropagation();openDetail(${row.id})">⊙</div>
        <div class="ra-btn" title="Copy email" onclick="event.stopPropagation();copyText('${esc(row.email_id_abm||'')}','Email copied!')">⌘</div>
      </div></td>
    </tr>`).join('');
  document.getElementById('table-wrap').innerHTML = `<table class="table"><thead>${thead}</thead><tbody>${tbody}</tbody></table>`;
}

function renderCell(col, row) {
  const val = row[col.key]||'', dash = `<span style="color:var(--dim)">—</span>`;
  if (col.render==='name') {
    const p = pal(row.first_name||'X'), init = ((row.first_name||'')[0]||'')+((row.last_name||'')[0]||'');
    return `<div class="contact-cell"><div class="avatar" style="background:${p.bg};color:${p.c};">${init.toUpperCase()||'?'}</div><div><div class="contact-name">${esc(row.first_name||'')} ${esc(row.last_name||'')}</div><div class="contact-title">${esc(row.job_title||'')}</div></div></div>`;
  }
  if (col.render==='email') return val ? `<a class="email-link" href="mailto:${val}" onclick="event.stopPropagation()">${val}</a>` : dash;
  if (col.render==='pill') {
    if (!val) return dash;
    const MAP = {'C-Suite':'pill-green','VP':'pill-green','Director':'pill-blue','Manager':'pill-blue','Senior':'pill-amber','Junior':'pill-gray','Entry':'pill-gray','Sales':'pill-purple','Marketing':'pill-purple','Engineering':'pill-blue','Finance':'pill-amber','Operations':'pill-gray','HR':'pill-red'};
    const cls = Object.keys(MAP).find(k=>val.includes(k))||'pill-gray';
    return `<span class="pill ${cls}">${val}</span>`;
  }
  if (col.render==='date') {
    const d = fmtDate(val); if (!d) return dash;
    return `<div class="date-cell"><div class="date-main">${d.main}</div><div class="date-ago">${d.ago}</div></div>`;
  }
  return esc(val)||dash;
}

function esc(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

function doSort(col){ if(sortCol===col) sortDir=sortDir==='asc'?'desc':'asc'; else{sortCol=col;sortDir='asc';} fetchPage(1); }

// ── PAGINATION ────────────────────────────────────────────────────────────────
function renderPagination() {
  const from = totalRecords ? (currentPage-1)*PER_PAGE+1 : 0;
  const to   = Math.min(currentPage*PER_PAGE, totalRecords);
  document.getElementById('page-info').textContent = `${from.toLocaleString()}-${to.toLocaleString()} of ${totalRecords.toLocaleString()} records`;
  const btns = [];
  btns.push(`<button class="page-btn" onclick="goPage(${currentPage-1})" ${currentPage===1?'disabled':''}>Prev</button>`);
  let s = Math.max(1,currentPage-2), e = Math.min(totalPages,currentPage+2);
  if (s>1) { btns.push(`<button class="page-btn" onclick="goPage(1)">1</button>`); if(s>2) btns.push(`<span style="color:var(--dim);padding:0 4px">…</span>`); }
  for (let i=s;i<=e;i++) btns.push(`<button class="page-btn${i===currentPage?' active':''}" onclick="goPage(${i})">${i}</button>`);
  if (e<totalPages) { if(e<totalPages-1) btns.push(`<span style="color:var(--dim);padding:0 4px">…</span>`); btns.push(`<button class="page-btn" onclick="goPage(${totalPages})">${totalPages}</button>`); }
  btns.push(`<button class="page-btn" onclick="goPage(${currentPage+1})" ${currentPage>=totalPages||totalPages===0?'disabled':''}>Next</button>`);
  document.getElementById('page-btns').innerHTML = btns.join('');
}
function goPage(p){ if(p<1||p>totalPages) return; fetchPage(p); document.getElementById('table-wrap').scrollTop=0; }

// ── DETAIL PANEL ──────────────────────────────────────────────────────────────
async function openDetail(id) {
  document.getElementById('detail-panel').classList.add('open');
  document.getElementById('detail-content').innerHTML = '<div class="loading" style="padding:40px"><div class="spinner"></div></div>';
  try {
    const res = await fetch(`${API_BASE}/record/${id}`, {headers: authHeader()});
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const row = await res.json();
    const p = pal(row.first_name||'X'), init = ((row.first_name||'')[0]||'')+((row.last_name||'')[0]||'');
    const f  = (label,key) => row[key] ? `<div class="detail-field"><span class="detail-label">${label}</span><span class="detail-value">${esc(String(row[key]))}</span></div>` : '';
    const l  = (label,key) => row[key] ? `<div class="detail-field"><span class="detail-label">${label}</span><a class="detail-link" href="${row[key]}" target="_blank">Open link</a></div>` : '';
    const fd = (label,key) => { if(!row[key]) return ''; const d=fmtDate(row[key]); return `<div class="detail-field"><span class="detail-label">${label}</span><span class="detail-value" style="font-family:var(--font-mono);font-size:11px;">${d.main} - ${d.ago}</span></div>`; };
    document.getElementById('detail-content').innerHTML = `
      <div style="display:flex;align-items:center;gap:14px;margin-bottom:16px;">
        <div class="detail-avatar" style="background:${p.bg};color:${p.c};">${init.toUpperCase()||'?'}</div>
        <div>
          <div class="detail-name">${esc(row.first_name||'')} ${esc(row.last_name||'')}</div>
          <div class="detail-sub">${esc(row.job_title||'—')}</div>
          <div class="detail-sub" style="color:var(--accent);font-weight:600;margin-top:3px;">${esc(row.company_name||'')}</div>
        </div>
      </div>
      <hr class="detail-divider"/>
      <div class="detail-section-title">Contact Info</div>
      ${f('Email','email_id_abm')}${f('Telephone','telephone_no')}${f('Alternative No','alternative_no')}${l('Phone Link','phone_no_link')}
      <hr class="detail-divider"/>
      <div class="detail-section-title">Role</div>
      ${f('Job Title','job_title')}${f('Department','job_function')}${f('Seniority','seniority')}${l('LinkedIn','social_media_link')}
      <hr class="detail-divider"/>
      <div class="detail-section-title">Company</div>
      ${f('Industry','industry')}${f('Industry Code','industry_code')}${f('Emp Size','emp_size')}${f('Revenue','revenue')}${f('Domain','domain')}${l('Company LinkedIn','company_linkedin')}
      <hr class="detail-divider"/>
      <div class="detail-section-title">Location</div>
      ${f('Address 1','address_1')}${f('Address 2','address_2')}${f('City','city')}${f('State','state')}${f('Zip','zip_code')}${f('Country','country')}
      <hr class="detail-divider"/>
      <div class="detail-section-title">Meta</div>
      ${f('Campaign','column_1')}${fd('Date Added','date')}${f('RA Name','ra_name')}
    `;
  } catch(err) {
    document.getElementById('detail-content').innerHTML = `<div class="empty"><div class="empty-icon">⚠️</div>${err.message}</div>`;
  }
}
function closeDetail(){ document.getElementById('detail-panel').classList.remove('open'); }

// ── DOWNLOAD BAR ──────────────────────────────────────────────────────────────
function dlSetIcon(mode){
  document.getElementById('dl-svg-down').style.display = mode==='down'  ? '' : 'none';
  document.getElementById('dl-svg-ok' ).style.display = mode==='ok'    ? '' : 'none';
  document.getElementById('dl-svg-err').style.display = mode==='error' ? '' : 'none';
  document.getElementById('dl-icon').className = 'dl-icon'+(mode==='ok'?' done':mode==='error'?' error':'');
}
function showDlBar(title,sub){
  dlSetIcon('down');
  document.getElementById('dl-title').textContent=title;
  document.getElementById('dl-sub').textContent=sub;
  const f=document.getElementById('dl-fill');
  f.style.width='';f.style.background='';f.className='dl-fill indeterminate';
  document.getElementById('dl-pct').textContent='';
  document.getElementById('dl-pct').className='dl-pct';
  document.getElementById('dl-rows').textContent='';
  document.getElementById('dl-bar').classList.add('show');
}
function updateDlBar(pct,sub,rows){
  const f=document.getElementById('dl-fill');
  f.className='dl-fill';f.style.background='';f.style.width=Math.round(pct)+'%';
  document.getElementById('dl-pct').textContent=Math.round(pct)+'%';
  document.getElementById('dl-pct').className='dl-pct';
  if(sub!==undefined)  document.getElementById('dl-sub').textContent=sub;
  if(rows!==undefined) document.getElementById('dl-rows').textContent=rows.toLocaleString()+' rows';
}
function doneDlBar(totalRows,mb){
  const f=document.getElementById('dl-fill');
  f.className='dl-fill';f.style.width='100%';f.style.background='var(--green)';
  dlSetIcon('ok');
  document.getElementById('dl-pct').textContent='Done';
  document.getElementById('dl-pct').className='dl-pct done';
  document.getElementById('dl-sub').textContent=mb+' MB saved';
  document.getElementById('dl-rows').textContent=totalRows.toLocaleString()+' rows';
  setTimeout(hideDlBar,4000);
}
function errorDlBar(msg){
  const f=document.getElementById('dl-fill');
  f.className='dl-fill';f.style.width='100%';f.style.background='var(--red)';
  dlSetIcon('error');
  document.getElementById('dl-pct').textContent='Failed';
  document.getElementById('dl-pct').className='dl-pct error';
  document.getElementById('dl-sub').textContent=msg;
  setTimeout(hideDlBar,5000);
}
function hideDlBar(){
  document.getElementById('dl-bar').classList.remove('show');
  setTimeout(()=>{const f=document.getElementById('dl-fill');f.style.width='0%';f.style.background='';f.className='dl-fill';},300);
}

// ── EXPORT CSV ────────────────────────────────────────────────────────────────
async function exportCSV(){
  const params=buildParams(1);
  params.delete('page');params.delete('limit');params.delete('sortCol');params.delete('sortDir');
  const filename=`contacts_${new Date().toISOString().slice(0,10)}.csv`;
  showDlBar(filename,'Getting row count...');
  try {
    const countRes=await fetch(`${API_BASE}/export-count?${params}`, {headers: authHeader()});
    if(!countRes.ok) throw new Error(`Count failed: HTTP ${countRes.status}`);
    const {total:totalRows}=await countRes.json();
    updateDlBar(2,`${totalRows.toLocaleString()} rows to download`,0);
    const res=await fetch(`${API_BASE}/export?${params}`, {headers: authHeader()});
    if(!res.ok) throw new Error(`Export failed: HTTP ${res.status}`);
    const headerRows=parseInt(res.headers.get('X-Total-Rows')||'0')||totalRows;
    if(!res.body){
      updateDlBar(50,'Downloading...');
      const blob=await res.blob();
      const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename;a.click();
      doneDlBar(headerRows,(blob.size/1024/1024).toFixed(1));return;
    }
    const reader=res.body.getReader(),decoder=new TextDecoder(),chunks=[];
    let bytesTotal=0,rowCount=0,partial='';
    while(true){
      const{done,value}=await reader.read();if(done)break;
      chunks.push(value);bytesTotal+=value.length;
      const text=decoder.decode(value,{stream:true});partial+=text;
      const lines=partial.split('\n');rowCount+=lines.length-1;partial=lines[lines.length-1];
      const pct=headerRows>0?Math.min(97,Math.round(2+(rowCount/headerRows)*95)):Math.min(97,Math.round(bytesTotal/1024/60));
      updateDlBar(pct,`${(bytesTotal/1024/1024).toFixed(1)} MB downloaded`,Math.max(0,rowCount-1));
    }
    updateDlBar(98,'Saving file...');
    const blob=new Blob(chunks,{type:'text/csv;charset=utf-8'});
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename;a.click();
    doneDlBar(headerRows,(blob.size/1024/1024).toFixed(1));
  } catch(err){console.error('Export error:',err);errorDlBar(err.message);}
}

// ── UTILS ─────────────────────────────────────────────────────────────────────
function copyText(text,msg){if(!text)return;navigator.clipboard.writeText(text).then(()=>showToast(msg||'Copied!'));}
function showToast(msg){const el=document.createElement('div');el.className='toast';el.textContent=msg;document.body.appendChild(el);setTimeout(()=>el.remove(),2200);}
function buildColsMenu(){
  document.getElementById('cols-menu').innerHTML=COLUMNS.map((c,i)=>
    `<div class="col-item"><input type="checkbox" id="col-${i}" ${c.visible?'checked':''} onchange="toggleCol(${i})"/><label for="col-${i}">${c.label}</label></div>`
  ).join('');
}
function toggleCol(i){COLUMNS[i].visible=!COLUMNS[i].visible;buildColsMenu();fetchPage(currentPage);}
function toggleColsMenu(){document.getElementById('cols-menu').classList.toggle('open');}

// ── AUTH (JWT) ────────────────────────────────────────────────────────────────
function authHeader() {
  const token = sessionStorage.getItem('qi_token');
  return token ? { 'Authorization': 'Bearer ' + token } : {};
}

['login-username','login-password'].forEach(id => {
  document.getElementById(id).addEventListener('keydown', e => {
    if (e.key === 'Enter') doLogin();
  });
});

async function doLogin() {
  const username = document.getElementById('login-username').value.trim();
  const password = document.getElementById('login-password').value;
  const errBox   = document.getElementById('login-error');
  const errMsg   = document.getElementById('login-error-msg');
  const btn      = document.getElementById('login-submit-btn');
  const spinner  = document.getElementById('login-spinner');
  const btnText  = document.getElementById('login-btn-text');

  errBox.classList.remove('show');

  if (!username || !password) {
    errMsg.textContent = 'Please enter your Login ID and Password.';
    errBox.classList.add('show');
    return;
  }

  btn.disabled = true;
  spinner.classList.add('show');
  btnText.textContent = 'Signing in…';

  try {
    const res  = await fetch(`${API_BASE}/auth/login`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ username, password }),
    });
    const data = await res.json();

    if (res.ok && data.ok) {
      sessionStorage.setItem('qi_token', data.token);
      sessionStorage.setItem('qi_user',  data.username);
      document.getElementById('login-overlay').classList.add('hidden');
      document.getElementById('logout-btn').classList.add('show');
      loadData();
    } else {
      errMsg.textContent = data.error || 'Invalid credentials. Please try again.';
      errBox.classList.add('show');
      document.getElementById('login-password').value = '';
      document.getElementById('login-password').focus();
    }
  } catch (err) {
    errMsg.textContent = 'Cannot reach server. Check your connection.';
    errBox.classList.add('show');
  } finally {
    btn.disabled = false;
    spinner.classList.remove('show');
    btnText.textContent = 'Sign In';
  }
}

function doLogout() {
  sessionStorage.removeItem('qi_token');
  sessionStorage.removeItem('qi_user');
  document.getElementById('login-overlay').classList.remove('hidden');
  document.getElementById('logout-btn').classList.remove('show');
  document.getElementById('login-username').value = '';
  document.getElementById('login-password').value = '';
  document.getElementById('login-error').classList.remove('show');
}

async function checkSession() {
  const token = sessionStorage.getItem('qi_token');
  if (!token) {
    document.getElementById('login-username').focus();
    return;
  }
  try {
    const res = await fetch(`${API_BASE}/auth/verify`, {
      headers: authHeader(),
    });
    if (res.ok) {
      document.getElementById('login-overlay').classList.add('hidden');
      document.getElementById('logout-btn').classList.add('show');
      loadData();
    } else {
      sessionStorage.removeItem('qi_token');
      document.getElementById('login-username').focus();
    }
  } catch {
    document.getElementById('login-username').focus();
  }
}

checkSession();
