/* ============================================================================
 * CiteFacet Kernel v2 — Domain-Agnostic Research Knowledge Network Engine
 * Pure browser JS, zero dependencies, Open-Core & Local-First.
 * ============================================================================ */

const PALETTE = [
  '#3b82f6', '#8b5cf6', '#10b981', '#f59e0b', '#ec4899', '#06b6d4',
  '#ef4444', '#6366f1', '#14b8a6', '#f97316', '#a855f7', '#0ea5e9',
  '#84cc16', '#e11d48', '#2563eb', '#0d9488',
];

const READING_STATUS_META = {
  unread:  { label: '未读', color: 'var(--muted-foreground)', bg: 'rgba(107,114,128,0.12)' },
  must:    { label: '★ 必读', color: '#d97706', bg: 'rgba(245,158,11,0.16)' },
  reading: { label: '精读中', color: '#2563eb', bg: 'rgba(59,130,246,0.16)' },
  done:    { label: '已读', color: '#059669', bg: 'rgba(16,185,129,0.16)' },
  pitfall: { label: '⚠ 避坑/存疑', color: '#dc2626', bg: 'rgba(239,68,68,0.16)' },
};

const STOP_KEYWORDS = new Set([
  'article', 'review', 'paper', 'study', 'research', 'analysis', 'method', 'methods',
  'model', 'models', 'approach', 'system', 'systems', 'data', 'based', 'using', 'new',
  'science', 'chemistry', 'physics', 'biology', 'engineering', 'computer science',
  'mathematics', 'medicine', 'human', 'humans', 'male', 'female', 'adults',
  'general', 'results', 'performance', 'design', 'development', 'application',
  'applications', 'effect', 'effects', 'properties', 'structure', 'process',
]);

function normalizeDOI(raw) {
  if (!raw) return '';
  let s = String(raw).trim();
  s = s.replace(/^doi:\s*/i, '').replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').trim();
  s = s.replace(/[.,;)\]]+$/, '');
  return /^10\.\d{4,9}\/.+/.test(s) ? s.toLowerCase() : '';
}

function shortOAId(urlOrId) {
  if (!urlOrId) return '';
  const m = String(urlOrId).trim().match(/([WASICT]\d+)$/i);
  return m ? m[1].toUpperCase() : String(urlOrId).replace(/\/+$/, '').split('/').pop();
}

function slugId(name) {
  const cleaned = String(name || 'topic').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '_').replace(/^_|_$/g, '');
  return (cleaned || 'topic').slice(0, 28) + '_' + Math.random().toString(36).slice(2, 6);
}

function normTitleKey(title, year) {
  return String(title || '').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]/g, '').slice(0, 80) + '|' + (year || 0);
}

function genLocalPaperId(title, year) {
  let h = 2166136261;
  const s = `${title || ''}|${year || 0}|${Math.random().toString(36).slice(2, 7)}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return 'L' + (h >>> 0).toString(36).toUpperCase();
}

function cleanLatexBraces(str) {
  return String(str || '')
    .replace(/\\&/g, '&')
    .replace(/\\%/g, '%')
    .replace(/\\_/g, '_')
    .replace(/\\textit\{([^}]*)\}/g, '$1')
    .replace(/\\textbf\{([^}]*)\}/g, '$1')
    .replace(/\\emph\{([^}]*)\}/g, '$1')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitAuthorString(raw) {
  if (!raw) return [];
  const s = cleanLatexBraces(raw);
  const parts = /\band\b/i.test(s) ? s.split(/\s+and\s+/i) : s.split(/\s*;\s*/);
  return parts
    .map(p => p.trim())
    .filter(Boolean)
    .map(p => {
      if (p.includes(',')) {
        const [last, ...rest] = p.split(',');
        const first = rest.join(' ').trim();
        return first ? `${first} ${last.trim()}` : last.trim();
      }
      return p;
    })
    .filter(n => n.length >= 2 && !/^et\s+al\.?$/i.test(n));
}

function decodeOAInvertedAbstract(invIdx, maxLen = 400) {
  if (!invIdx || typeof invIdx !== 'object') return '';
  const pos = [];
  for (const [word, idxs] of Object.entries(invIdx)) {
    if (!Array.isArray(idxs)) continue;
    for (const i of idxs) {
      if (i < 200) pos.push([i, word]);
    }
  }
  if (!pos.length) return '';
  pos.sort((a, b) => a[0] - b[0]);
  let txt = pos.map(x => x[1]).join(' ');
  if (txt.length > maxLen) txt = txt.slice(0, maxLen - 1).replace(/\s+\S*$/, '') + '…';
  return txt;
}

// ============================================================================
// 1. Universal Citation File Parsers (BibTeX, RIS, CSV/TSV, DOI List, JSON)
// ============================================================================

function parseBibTeX(text) {
  const entries = [];
  const len = text.length;
  let i = 0;
  while (i < len) {
    const at = text.indexOf('@', i);
    if (at === -1) break;
    const open = text.indexOf('{', at);
    if (open === -1) break;
    const entryType = text.slice(at + 1, open).trim().toLowerCase();
    if (['comment', 'preamble', 'string'].includes(entryType)) {
      i = open + 1;
      continue;
    }
    let depth = 1;
    let j = open + 1;
    while (j < len && depth > 0) {
      const ch = text[j];
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
      j++;
    }
    const body = text.slice(open + 1, j - 1);
    i = j;

    const commaIdx = body.indexOf(',');
    if (commaIdx === -1) continue;
    const citeKey = body.slice(0, commaIdx).trim();
    const fieldsStr = body.slice(commaIdx + 1);

    const fields = {};
    let k = 0;
    const flen = fieldsStr.length;
    while (k < flen) {
      while (k < flen && /[\s,]/.test(fieldsStr[k])) k++;
      if (k >= flen) break;
      const eq = fieldsStr.indexOf('=', k);
      if (eq === -1) break;
      const key = fieldsStr.slice(k, eq).trim().toLowerCase();
      k = eq + 1;
      while (k < flen && /\s/.test(fieldsStr[k])) k++;
      let val = '';
      if (fieldsStr[k] === '{') {
        let d = 1; k++;
        const start = k;
        while (k < flen && d > 0) {
          if (fieldsStr[k] === '{') d++;
          else if (fieldsStr[k] === '}') d--;
          k++;
        }
        val = fieldsStr.slice(start, k - 1);
      } else if (fieldsStr[k] === '"') {
        k++;
        const start = k;
        while (k < flen) {
          if (fieldsStr[k] === '"' && fieldsStr[k - 1] !== '\\') break;
          k++;
        }
        val = fieldsStr.slice(start, k);
        k++;
      } else {
        const start = k;
        while (k < flen && fieldsStr[k] !== ',' && fieldsStr[k] !== '\n') k++;
        val = fieldsStr.slice(start, k).trim();
      }
      if (key) fields[key] = cleanLatexBraces(val);
    }

    const title = fields.title || '';
    if (!title && !fields.doi) continue;
    const yearMatch = (fields.year || fields.date || '').match(/\d{4}/);
    const year = yearMatch ? Number(yearMatch[0]) : 0;
    const doi = normalizeDOI(fields.doi || fields.url || '');
    const kws = (fields.keywords || fields.keyword || '')
      .split(/[,;]+/)
      .map(s => s.trim())
      .filter(s => s.length >= 2 && s.length <= 44);
    entries.push({
      citeKey,
      title,
      year: year || new Date().getFullYear(),
      journal: fields.journal || fields.booktitle || fields.publisher || '',
      doi,
      url: fields.url || (doi ? `https://doi.org/${doi}` : ''),
      abstract: fields.abstract || '',
      authors: splitAuthorString(fields.author || ''),
      keywords: kws.slice(0, 8),
      type: /review/i.test(title) ? 'review' : (entryType === 'inproceedings' ? 'article' : (entryType === 'misc' ? 'preprint' : 'article')),
      cited_by_count: Number(fields.citations || fields.cited_by_count || 0) || 0,
    });
  }
  return entries;
}

function parseRIS(text) {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const entries = [];
  let cur = null;
  let lastTag = '';

  const flush = () => {
    if (!cur) return;
    if (cur.title || cur.doi) {
      entries.push({
        title: cur.title || '',
        year: cur.year || new Date().getFullYear(),
        journal: cur.journal || '',
        doi: normalizeDOI(cur.doi || ''),
        url: cur.url || (cur.doi ? `https://doi.org/${normalizeDOI(cur.doi)}` : ''),
        abstract: cur.abstract || '',
        authors: cur.authors || [],
        keywords: (cur.keywords || []).slice(0, 8),
        type: cur.type || 'article',
        cited_by_count: cur.cited_by_count || 0,
      });
    }
    cur = null;
    lastTag = '';
  };

  for (const line of lines) {
    const m = line.match(/^([A-Z0-9]{2})\s{1,2}-\s*(.*)$/);
    if (!m) {
      if (cur && lastTag === 'AB' && line.trim()) {
        cur.abstract = (cur.abstract + ' ' + line.trim()).trim();
      }
      continue;
    }
    const [, tag, rawVal] = m;
    const val = rawVal.trim();
    lastTag = tag;
    if (tag === 'TY') {
      flush();
      cur = { authors: [], keywords: [], type: /RPRT|THES/i.test(val) ? 'preprint' : 'article' };
      continue;
    }
    if (tag === 'ER') { flush(); continue; }
    if (!cur) cur = { authors: [], keywords: [], type: 'article' };

    if (tag === 'TI' || tag === 'T1') cur.title = val;
    else if (tag === 'AU' || tag === 'A1') {
      const nm = val.includes(',') ? (() => { const [l, ...r] = val.split(','); return `${r.join(' ').trim()} ${l.trim()}`.trim(); })() : val;
      if (nm) cur.authors.push(nm);
    } else if (tag === 'PY' || tag === 'Y1' || tag === 'DA') {
      const ym = val.match(/\d{4}/);
      if (ym && !cur.year) cur.year = Number(ym[0]);
    } else if (tag === 'JO' || tag === 'JF' || tag === 'T2' || tag === 'JA') {
      if (!cur.journal) cur.journal = val;
    } else if (tag === 'DO') cur.doi = normalizeDOI(val);
    else if (tag === 'UR') cur.url = val;
    else if (tag === 'AB' || tag === 'N2') cur.abstract = cur.abstract ? `${cur.abstract} ${val}` : val;
    else if (tag === 'KW') cur.keywords.push(val);
  }
  flush();
  return entries;
}

function parseCSVRows(text, delimiter = ',') {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === delimiter) { row.push(field); field = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(field); field = '';
        if (row.some(c => c.trim())) rows.push(row);
        row = [];
      } else field += ch;
    }
  }
  if (field || row.length) {
    row.push(field);
    if (row.some(c => c.trim())) rows.push(row);
  }
  return rows;
}

function parseCSV(text) {
  const firstLine = text.split(/\r?\n/)[0] || '';
  const delim = (firstLine.split('\t').length > firstLine.split(',').length) ? '\t' : ',';
  const rows = parseCSVRows(text, delim);
  if (rows.length < 2) return [];
  const headers = rows[0].map(h => h.replace(/^\uFEFF/, '').trim().toLowerCase());
  const pick = (rowObj, keys) => {
    for (const k of keys) {
      const idx = headers.findIndex(h => h === k || h.includes(k));
      if (idx !== -1 && rowObj[idx] != null && String(rowObj[idx]).trim()) return String(rowObj[idx]).trim();
    }
    return '';
  };

  const entries = [];
  for (let r = 1; r < rows.length; r++) {
    const ro = rows[r];
    const title = pick(ro, ['title', 'display_name', 'document title', 'article title', '标题', '篇名']);
    const doiRaw = pick(ro, ['doi', 'identifier']);
    const doi = normalizeDOI(doiRaw);
    if (!title && !doi) continue;
    const yrRaw = pick(ro, ['publication year', 'year', 'date', '年份']);
    const ym = yrRaw.match(/\d{4}/);
    const authRaw = pick(ro, ['authors', 'author', '作者']);
    const kwRaw = pick(ro, ['author keywords', 'keywords', 'index keywords', '关键词']);
    const citedRaw = pick(ro, ['cited by', 'cited_by_count', 'citations', 'times cited', '被引']);
    entries.push({
      title,
      year: ym ? Number(ym[0]) : new Date().getFullYear(),
      journal: pick(ro, ['journal', 'publication title', 'source title', 'source', 'venue', '期刊']),
      doi,
      url: pick(ro, ['url', 'link']) || (doi ? `https://doi.org/${doi}` : ''),
      abstract: pick(ro, ['abstract', 'summary', '摘要']),
      authors: authRaw ? splitAuthorString(authRaw.replace(/\s*;\s*/g, ' and ')) : [],
      keywords: kwRaw ? kwRaw.split(/[;,|]+/).map(x => x.trim()).filter(Boolean).slice(0, 8) : [],
      type: /review/i.test(pick(ro, ['document type', 'type', 'item type'])) ? 'review' : 'article',
      cited_by_count: Number(citedRaw.replace(/[^0-9]/g, '')) || 0,
    });
  }
  return entries;
}

function parseDOIList(text) {
  const seen = new Set();
  const entries = [];
  for (const line of text.split(/[\r\n,;]+/)) {
    const s = line.trim();
    if (!s) continue;
    const oaMatch = s.match(/(?:https?:\/\/openalex\.org\/)?(W\d{5,})/i);
    if (oaMatch) {
      const id = oaMatch[1].toUpperCase();
      if (!seen.has(id)) {
        seen.add(id);
        entries.push({ openalex_id: id, title: id, doi: '', year: new Date().getFullYear(), authors: [], keywords: [] });
      }
      continue;
    }
    const dm = s.match(/(10\.\d{4,9}\/[^\s"'>\]]+)/i);
    if (dm) {
      const doi = normalizeDOI(dm[1]);
      if (doi && !seen.has(doi)) {
        seen.add(doi);
        entries.push({ doi, title: doi, year: new Date().getFullYear(), authors: [], keywords: [] });
      }
    }
  }
  return entries;
}

function detectAndParse(text, filename = '') {
  const raw = String(text || '').trim();
  const ext = (filename || '').toLowerCase().split('.').pop();
  if (!raw) return { format: 'empty', entries: [] };

  // JSON CiteFacet Library Pack
  if (ext === 'json' || (raw.startsWith('{') && raw.includes('"papers"'))) {
    try {
      const obj = JSON.parse(raw);
      if (obj && Array.isArray(obj.papers)) {
        return { format: 'json_lib', library: obj, entries: obj.papers };
      }
    } catch {}
  }
  if (ext === 'bib' || ext === 'bibtex' || /@[a-zA-Z]+\s*\{[^,]+,/.test(raw)) {
    return { format: 'bibtex', entries: parseBibTeX(raw) };
  }
  if (ext === 'ris' || /^TY\s{1,2}-/m.test(raw)) {
    return { format: 'ris', entries: parseRIS(raw) };
  }
  const firstLine = raw.split(/\r?\n/)[0] || '';
  const hasDelim = firstLine.includes(',') || firstLine.includes('\t');
  const looksLikeURLorDOI = /^(https?:\/\/|10\.\d{4,9}\/|W\d{5,})/i.test(firstLine.trim());
  if (ext === 'csv' || ext === 'tsv' || (raw.includes('\n') && hasDelim && !looksLikeURLorDOI && /(title|doi|author|标题)/i.test(firstLine))) {
    const csvRes = parseCSV(raw);
    if (csvRes.length) return { format: 'csv', entries: csvRes };
  }
  const doiRes = parseDOIList(raw);
  if (doiRes.length) return { format: 'doi', entries: doiRes };
  return { format: 'unknown', entries: [] };
}

// ============================================================================
// 2. Live OpenAlex Browser Enrichment & Topic Search (Keyless or Optional Key)
// ============================================================================

const OA_WORK_SELECT = 'id,doi,display_name,publication_year,publication_date,cited_by_count,fwci,type,open_access,primary_location,authorships,concepts,topics,keywords,referenced_works,related_works,abstract_inverted_index';
const OA_AUTHOR_SELECT = 'id,display_name,works_count,cited_by_count,summary_stats,last_known_institutions';
const OA_SOURCE_SELECT = 'id,display_name,type,is_oa,cited_by_count,works_count,summary_stats';

async function oaFetchJSON(url, apiKey = '') {
  const full = apiKey ? `${url}${url.includes('?') ? '&' : '?'}api_key=${encodeURIComponent(apiKey)}` : url;
  const resp = await fetch(full, { headers: { Accept: 'application/json' } });
  if (!resp.ok) throw new Error(`OpenAlex HTTP ${resp.status}`);
  return resp.json();
}

function oaWorkToRawRecord(w, sourcesMap = new Map(), authorsMap = new Map()) {
  const wid = shortOAId(w.id);
  const loc = w.primary_location || {};
  const src = loc.source || {};
  const sid = shortOAId(src.id);
  const srcObj = sourcesMap.get(sid) || {};
  const oa = w.open_access || {};
  const doi = normalizeDOI(w.doi || '');

  const auths = [];
  const rawAuths = w.authorships || [];
  const seenA = new Set();
  for (let idx = 0; idx < rawAuths.length; idx++) {
    if (idx >= 6 && idx !== rawAuths.length - 1) continue;
    const au = rawAuths[idx].author || {};
    const aid = shortOAId(au.id);
    const nm = au.display_name || '';
    if (!nm || seenA.has(aid || nm)) continue;
    seenA.add(aid || nm);
    const ainfo = authorsMap.get(aid) || {};
    auths.push({
      id: aid || '',
      n: nm,
      h: ainfo.h_index || 0,
      if: ainfo.author_if_2yr || 0,
      c: ainfo.cited_by_count || 0,
      inst: ainfo.institution || '',
      l: idx === rawAuths.length - 1 ? 1 : 0,
    });
  }

  const kws = [];
  const seenKw = new Set();
  for (const k of (w.keywords || []).slice(0, 10)) {
    const dn = (k.display_name || '').trim();
    if (dn && dn.length <= 44 && !seenKw.has(dn.toLowerCase())) {
      seenKw.add(dn.toLowerCase());
      kws.push(dn);
    }
  }
  for (const c of (w.concepts || []).slice(0, 8)) {
    const dn = (c.display_name || '').trim();
    if (dn && (c.score || 0) >= 0.3 && dn.length <= 44 && !seenKw.has(dn.toLowerCase())) {
      seenKw.add(dn.toLowerCase());
      kws.push(dn);
    }
  }
  const oaTopics = (w.topics || []).slice(0, 3).map(tp => ({
    id: shortOAId(tp.id),
    name: (tp.display_name || '').trim(),
    subfield: ((tp.subfield || {}).display_name || '').trim(),
  })).filter(x => x.name);

  return {
    id: wid,
    t: (w.display_name || doi || wid).trim(),
    y: Number(w.publication_year) || new Date().getFullYear(),
    c: Number(w.cited_by_count) || 0,
    cy: 0,
    fw: Math.round((Number(w.fwci) || 0) * 100) / 100,
    ty: w.type || 'article',
    oa: oa.is_oa ? 1 : 0,
    ou: oa.oa_url || loc.pdf_url || '',
    d: doi ? `https://doi.org/${doi}` : '',
    u: w.id || `https://openalex.org/${wid}`,
    sid,
    j: srcObj.name || src.display_name || 'Preprint / Other',
    jf: Number(srcObj.if_2yr) || 0,
    a: auths,
    bh: 0,
    bi: 0,
    ab: decodeOAInvertedAbstract(w.abstract_inverted_index),
    kw: kws.slice(0, 8),
    oat: oaTopics,
    pt: '',
    ts: {},
    sg: 0,
    tr: 'core',
    trz: '领域参考',
    ri: (w.referenced_works || []).map(shortOAId).filter(Boolean),
    ci: [],
    rl: (w.related_works || []).map(shortOAId).filter(Boolean),
    rs: 'unread',
    note: '',
    ai: {},
  };
}

async function fetchAuthorsAndSources(oaWorks, apiKey, onProgress) {
  const sids = new Set();
  const aidsCount = new Map();
  for (const w of oaWorks) {
    const sid = shortOAId(((w.primary_location || {}).source || {}).id);
    if (sid) sids.add(sid);
    const auths = w.authorships || [];
    for (let i = 0; i < auths.length; i++) {
      if (i < 3 || i === auths.length - 1) {
        const aid = shortOAId((auths[i].author || {}).id);
        if (aid) aidsCount.set(aid, (aidsCount.get(aid) || 0) + 1);
      }
    }
  }
  const sourcesMap = new Map();
  const sidArr = Array.from(sids);
  for (let i = 0; i < sidArr.length; i += 45) {
    const batch = sidArr.slice(i, i + 45);
    if (onProgress) onProgress(`补全期刊 Cited IF (${Math.min(i + 45, sidArr.length)}/${sidArr.length})...`, 0.58);
    try {
      const res = await oaFetchJSON(`https://api.openalex.org/sources?filter=openalex_id:${batch.join('|')}&per-page=50&select=${OA_SOURCE_SELECT}`, apiKey);
      for (const s of (res.results || [])) {
        const ss = s.summary_stats || {};
        sourcesMap.set(shortOAId(s.id), {
          name: s.display_name || '',
          if_2yr: Math.round((Number(ss['2yr_mean_citedness']) || 0) * 100) / 100,
          h_index: Number(ss.h_index) || 0,
        });
      }
    } catch {}
  }

  const authorsMap = new Map();
  // Cap at top 250 authors for snappy browser enrichment
  const aidArr = Array.from(aidsCount.entries()).sort((a, b) => b[1] - a[1]).slice(0, 250).map(x => x[0]);
  for (let i = 0; i < aidArr.length; i += 45) {
    const batch = aidArr.slice(i, i + 45);
    if (onProgress) onProgress(`补全学者 h-index / Author IF (${Math.min(i + 45, aidArr.length)}/${aidArr.length})...`, 0.78);
    try {
      const res = await oaFetchJSON(`https://api.openalex.org/authors?filter=openalex_id:${batch.join('|')}&per-page=50&select=${OA_AUTHOR_SELECT}`, apiKey);
      for (const a of (res.results || [])) {
        const ss = a.summary_stats || {};
        const inst = (a.last_known_institutions || [])[0] || {};
        authorsMap.set(shortOAId(a.id), {
          h_index: Number(ss.h_index) || 0,
          author_if_2yr: Math.round((Number(ss['2yr_mean_citedness']) || 0) * 100) / 100,
          cited_by_count: Number(a.cited_by_count) || 0,
          institution: inst.display_name || '',
        });
      }
    } catch {}
  }
  return { sourcesMap, authorsMap };
}

async function enrichRecordsWithOpenAlex(entries, opts = {}, onProgress = null) {
  const apiKey = opts.openalexApiKey || '';
  const doEnrich = opts.enrich !== false;
  const oaWorksMap = new Map(); // key (doi or oaId) -> raw OA work
  let networkFailed = false;

  if (doEnrich) {
    const dois = Array.from(new Set(entries.map(e => normalizeDOI(e.doi || '')).filter(Boolean)));
    const wids = Array.from(new Set(entries.map(e => e.openalex_id).filter(Boolean)));

    for (let i = 0; i < dois.length; i += 35) {
      const batch = dois.slice(i, i + 35);
      if (onProgress) onProgress(`联网 OpenAlex 匹配 DOI (${Math.min(i + 35, dois.length)}/${dois.length})...`, 0.15 + 0.3 * (i / Math.max(1, dois.length)));
      try {
        const filter = 'doi:' + batch.map(d => encodeURIComponent(d)).join('|');
        const res = await oaFetchJSON(`https://api.openalex.org/works?filter=${filter}&per-page=50&select=${OA_WORK_SELECT}`, apiKey);
        for (const w of (res.results || [])) {
          const d = normalizeDOI(w.doi || '');
          if (d) oaWorksMap.set(d, w);
          const wid = shortOAId(w.id);
          if (wid) oaWorksMap.set(wid, w);
        }
      } catch (err) {
        networkFailed = true;
        break;
      }
    }

    if (!networkFailed && wids.length) {
      for (let i = 0; i < wids.length; i += 40) {
        const batch = wids.slice(i, i + 40);
        if (onProgress) onProgress(`联网 OpenAlex 拉取 ID (${Math.min(i + 40, wids.length)}/${wids.length})...`, 0.45);
        try {
          const res = await oaFetchJSON(`https://api.openalex.org/works?filter=openalex_id:${batch.join('|')}&per-page=50&select=${OA_WORK_SELECT}`, apiKey);
          for (const w of (res.results || [])) {
            const wid = shortOAId(w.id);
            if (wid) oaWorksMap.set(wid, w);
          }
        } catch { networkFailed = true; break; }
      }
    }

    // For entries without DOI/ID, try lightweight title search for up to 15 records
    if (!networkFailed) {
      const noDoi = entries.filter(e => !normalizeDOI(e.doi || '') && !e.openalex_id && e.title && e.title.length >= 12).slice(0, 15);
      for (let i = 0; i < noDoi.length; i++) {
        const e = noDoi[i];
        if (onProgress) onProgress(`按标题补全无 DOI 文献 (${i + 1}/${noDoi.length})...`, 0.5);
        try {
          const q = encodeURIComponent(e.title.slice(0, 100));
          const res = await oaFetchJSON(`https://api.openalex.org/works?search=${q}&per-page=1&select=${OA_WORK_SELECT}`, apiKey);
          const w = (res.results || [])[0];
          if (w && w.display_name) {
            const a = e.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 32);
            const b = w.display_name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 32);
            if (a && b && (a.includes(b.slice(0, 16)) || b.includes(a.slice(0, 16)))) {
              oaWorksMap.set(normTitleKey(e.title, e.year), w);
            }
          }
        } catch {}
      }
    }
  }

  const allRawWorks = Array.from(new Map(Array.from(oaWorksMap.values()).map(w => [shortOAId(w.id), w])).values());
  const { sourcesMap, authorsMap } = allRawWorks.length
    ? await fetchAuthorsAndSources(allRawWorks, apiKey, onProgress)
    : { sourcesMap: new Map(), authorsMap: new Map() };

  const papers = [];
  let enrichedCount = 0;
  for (const e of entries) {
    const d = normalizeDOI(e.doi || '');
    const hit = (d && oaWorksMap.get(d)) || (e.openalex_id && oaWorksMap.get(e.openalex_id)) || oaWorksMap.get(normTitleKey(e.title, e.year));
    if (hit) {
      enrichedCount++;
      const p = oaWorkToRawRecord(hit, sourcesMap, authorsMap);
      if (e.keywords && e.keywords.length) {
        const merged = Array.from(new Set([...e.keywords, ...p.kw]));
        p.kw = merged.slice(0, 8);
      }
      if (!p.ab && e.abstract) p.ab = e.abstract.slice(0, 400);
      papers.push(p);
    } else {
      // Pure local fallback record
      if (!e.title || (e.title === e.doi && !e.authors?.length)) {
        // Still keep bare DOI placeholder so user sees what failed
      }
      papers.push({
        id: e.openalex_id || genLocalPaperId(e.title || d, e.year),
        t: e.title || d || 'Untitled Paper',
        y: Number(e.year) || new Date().getFullYear(),
        c: Number(e.cited_by_count) || 0,
        cy: 0,
        fw: 0,
        ty: e.type || 'article',
        oa: 0,
        ou: '',
        d: d ? `https://doi.org/${d}` : '',
        u: e.url || (d ? `https://doi.org/${d}` : ''),
        j: e.journal || 'Imported / Local',
        jf: 0,
        a: (e.authors || []).slice(0, 6).map((nm, idx, arr) => ({ id: '', n: nm, h: 0, if: 0, c: 0, l: idx === arr.length - 1 ? 1 : 0 })),
        bh: 0,
        bi: 0,
        ab: (e.abstract || '').slice(0, 400),
        kw: (e.keywords || []).slice(0, 8),
        oat: [],
        pt: '',
        ts: {},
        sg: 0,
        tr: 'core',
        trz: '领域参考',
        ri: [],
        ci: [],
        rl: [],
        rs: 'unread',
        note: '',
        ai: {},
      });
    }
  }
  return { papers, enrichedCount, networkFailed };
}

async function searchOpenAlexTopic(query, opts = {}, onProgress = null) {
  const apiKey = opts.openalexApiKey || '';
  const limit = Math.min(80, Math.max(10, Number(opts.limit) || 40));
  const half = Math.ceil(limit * 0.6);
  const rest = Math.max(8, limit - half);
  const q = encodeURIComponent(query.trim());

  if (onProgress) onProgress(`检索「${query}」高被引经典论文...`, 0.2);
  const rClassic = await oaFetchJSON(`https://api.openalex.org/works?search=${q}&filter=type:article|review|preprint&sort=cited_by_count:desc&per-page=${half}&select=${OA_WORK_SELECT}`, apiKey);

  if (onProgress) onProgress(`检索「${query}」近年前沿突破 (2020–2026)...`, 0.42);
  const rModern = await oaFetchJSON(`https://api.openalex.org/works?search=${q}&filter=publication_year:2020-2026,type:article|review|preprint&sort=cited_by_count:desc&per-page=${rest}&select=${OA_WORK_SELECT}`, apiKey);

  const uniq = new Map();
  for (const w of [...(rClassic.results || []), ...(rModern.results || [])]) {
    const id = shortOAId(w.id);
    if (id && w.display_name) uniq.set(id, w);
  }
  const works = Array.from(uniq.values());
  const { sourcesMap, authorsMap } = await fetchAuthorsAndSources(works, apiKey, onProgress);
  return works.map(w => oaWorkToRawRecord(w, sourcesMap, authorsMap));
}

// ============================================================================
// 3. Domain-Agnostic Graph Recomputation (Auto-Topics, Propagation, Edges)
// ============================================================================

function autoDiscoverTopics(papers, maxTopics = 8) {
  const counts = new Map();
  const displayName = new Map();

  // Prefer OpenAlex topics if present, fallback to keywords
  for (const p of papers) {
    const items = (p.oat && p.oat.length)
      ? p.oat.map(x => ({ key: x.name.toLowerCase(), label: x.name, wt: 2.2 }))
      : (p.kw || []).map(k => ({ key: k.toLowerCase(), label: k, wt: 1.0 }));
    for (const it of items) {
      if (it.label.length < 2 || STOP_KEYWORDS.has(it.key)) continue;
      counts.set(it.key, (counts.get(it.key) || 0) + it.wt);
      if (!displayName.has(it.key)) displayName.set(it.key, it.label);
    }
  }
  // If papers had both OA topics and keywords and yielded too few topics, supplement with keywords
  if (counts.size < 4) {
    for (const p of papers) {
      for (const k of (p.kw || [])) {
        const kl = k.toLowerCase();
        if (k.length < 2 || STOP_KEYWORDS.has(kl)) continue;
        counts.set(kl, (counts.get(kl) || 0) + 1);
        if (!displayName.has(kl)) displayName.set(kl, k);
      }
    }
  }

  const ranked = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxTopics);

  if (!ranked.length) {
    return [{
      id: 'general',
      name_zh: '核心主题',
      name_en: 'Core Topic',
      short_zh: '核心主题',
      color: PALETTE[0],
      description: '自动创建的默认主题，可在「管理话题」中重命名或拆分。',
      match_kws: [],
    }];
  }

  return ranked.map(([kl], idx) => {
    const label = displayName.get(kl);
    const short = label.length > 16 ? label.slice(0, 15) + '…' : label;
    return {
      id: slugId(label),
      name_zh: label,
      name_en: label,
      short_zh: short,
      color: PALETTE[idx % PALETTE.length],
      description: `自动聚类生成的主题分支（匹配关键词：${label}），可在「管理话题」中自定义编辑。`,
      match_kws: [label],
    };
  });
}

function dedupePapers(papers) {
  const byDoi = new Map();
  const byTitle = new Map();
  const out = [];
  for (const p of papers) {
    const d = normalizeDOI(p.d || '');
    const tk = normTitleKey(p.t, p.y);
    const existing = (d && byDoi.get(d)) || byTitle.get(tk);
    if (existing) {
      // Preserve user annotations & merge richer metadata
      if ((p.c || 0) > (existing.c || 0)) existing.c = p.c;
      if ((p.jf || 0) > (existing.jf || 0)) { existing.jf = p.jf; existing.j = p.j || existing.j; }
      if (!existing.ab && p.ab) existing.ab = p.ab;
      if (p.note && !existing.note) existing.note = p.note;
      if (p.rs && p.rs !== 'unread' && (!existing.rs || existing.rs === 'unread')) existing.rs = p.rs;
      existing.kw = Array.from(new Set([...(existing.kw || []), ...(p.kw || [])])).slice(0, 8);
      continue;
    }
    if (d) byDoi.set(d, p);
    byTitle.set(tk, p);
    out.push(p);
  }
  return out;
}

function recomputeLibraryGraph(lib, options = {}) {
  const nowYear = new Date().getFullYear();
  lib.papers = dedupePapers(lib.papers || []);
  const papers = lib.papers;

  // Ensure topics exist (auto-cluster for fresh libraries unless user keeps existing ones)
  let topics = Array.isArray(lib.topics) ? lib.topics : [];
  if (!topics.length || options.recluster) {
    topics = autoDiscoverTopics(papers, options.maxTopics || 8);
  }

  // Keep existing topic_scores for curated demo library when not forcing full rescore
  const preserveCuratedScores = options.preserveScores === true && papers.some(p => p.ts && Object.keys(p.ts).length);

  const paperIds = new Set(papers.map(p => p.id));
  const paperMap = new Map(papers.map(p => [p.id, p]));

  // 1. Basic derived metrics per paper
  for (const p of papers) {
    p.y = Number(p.y) || nowYear;
    p.c = Number(p.c) || 0;
    const age = Math.max(1, nowYear - p.y + 1);
    p.cy = Math.round((p.c / age) * 10) / 10;
    p.jf = Number(p.jf) || 0;
    p.fw = Number(p.fw) || 0;
    p.a = Array.isArray(p.a) ? p.a : [];
    p.bh = p.a.reduce((m, x) => Math.max(m, Number(x.h) || 0), Number(p.bh) || 0);
    p.bi = Math.round(p.a.reduce((m, x) => Math.max(m, Number(x.if) || 0), Number(p.bi) || 0) * 100) / 100;
    p.kw = Array.isArray(p.kw) ? p.kw : [];
    p.ri = Array.isArray(p.ri) ? p.ri.filter(x => paperIds.has(x) && x !== p.id) : [];
    p.rl = Array.isArray(p.rl) ? p.rl.filter(x => paperIds.has(x) && x !== p.id) : [];
    p.rs = p.rs || 'unread';
    p.note = p.note || '';
    p.ai = p.ai || {};

    const citeBoost = Math.min(1, Math.log10(p.c + 10) / 5.3);
    const cpyBoost = Math.min(1, Math.log10(p.cy + 5) / 3.7);
    const jifBoost = Math.min(1, p.jf / 35);
    const hBoost = Math.min(1, p.bh / 130);
    const fwNorm = p.fw > 0 ? Math.min(1, Math.log10(p.fw + 1) / 2.2) : 0;
    p.sg = Math.round(Math.min(99.9, Math.max(8, (0.34 * citeBoost + 0.28 * cpyBoost + 0.14 * fwNorm + 0.14 * jifBoost + 0.10 * hBoost) * 100)) * 10) / 10;

    if (p.y <= 2006 && p.c >= 5000) { p.tr = 'seminal'; p.trz = '奠基经典'; }
    else if (p.ty === 'review' && p.c >= 300) { p.tr = 'review'; p.trz = '必读综述'; }
    else if (p.y >= nowYear - 6 && p.cy >= 60) { p.tr = 'rising'; p.trz = '前沿爆款'; }
    else if (p.c >= 1500 || p.sg >= 65) { p.tr = 'high_impact'; p.trz = '高影响力'; }
    else { p.tr = 'core'; p.trz = '领域参考'; }
  }

  // 2. Score papers against topics (unless preserving curated scores)
  if (!preserveCuratedScores) {
    for (const p of papers) {
      const titleL = (p.t || '').toLowerCase();
      const bodyL = [p.ab || '', ...(p.kw || []), ...((p.oat || []).map(x => x.name))].join(' ').toLowerCase();
      const citeBoost = Math.min(1, Math.log10(p.c + 10) / 5.3);
      const cpyBoost = Math.min(1, Math.log10(p.cy + 5) / 3.7);
      const jifBoost = Math.min(1, p.jf / 35);
      const hBoost = Math.min(1, p.bh / 130);

      // Keep manual topic pins if any
      const manualPins = new Set(p.manualTopics || []);
      const scores = {};

      for (const tp of topics) {
        const kws = (tp.match_kws && tp.match_kws.length)
          ? tp.match_kws
          : [tp.name_zh, tp.short_zh, tp.name_en].filter(Boolean);
        let tHit = 0, bHit = 0;
        for (const rawKw of kws) {
          const kw = String(rawKw || '').trim().toLowerCase();
          if (!kw || kw.length < 2) continue;
          if (titleL.includes(kw)) tHit += 1.1;
          else if (bodyL.includes(kw)) bHit += 0.58;
        }
        let rel = manualPins.has(tp.id) ? 0.96 : Math.min(1, tHit + Math.min(0.75, bHit));
        if (rel >= 0.34) {
          scores[tp.id] = Math.round(Math.min(99.9, Math.max(15, (0.52 * rel + 0.22 * citeBoost + 0.14 * cpyBoost + 0.06 * jifBoost + 0.06 * hBoost) * 100)) * 10) / 10;
        }
      }
      if (!Object.keys(scores).length && topics.length) {
        // Assign fallback based on word overlap or primary topic
        const fallback = topics[0].id;
        scores[fallback] = Math.round(Math.max(22, (0.32 + 0.3 * citeBoost + 0.15 * cpyBoost) * 70) * 10) / 10;
      }
      const sorted = Object.entries(scores).sort((a, b) => b[1] - a[1]).slice(0, 5);
      p.ts = Object.fromEntries(sorted);
      p.pt = sorted[0] ? sorted[0][0] : (topics[0]?.id || 'general');
    }
  }

  // 3. Reverse citations + 1-hop real citation topic propagation
  const citedByMap = new Map();
  for (const p of papers) {
    for (const r of p.ri) {
      if (!citedByMap.has(r)) citedByMap.set(r, new Set());
      citedByMap.get(r).add(p.id);
    }
  }
  for (const p of papers) p.ci = Array.from(citedByMap.get(p.id) || []);

  if (!preserveCuratedScores) {
    const directSnapshot = new Map(papers.map(p => [p.id, { ...p.ts }]));
    for (const p of papers) {
      const peers = new Set([...p.ri, ...p.ci, ...p.rl]);
      if (!peers.size) continue;
      const wts = new Map();
      let sumW = 0;
      for (const pid of peers) {
        const pts = directSnapshot.get(pid);
        if (!pts) continue;
        const best = Object.entries(pts).sort((a, b) => b[1] - a[1])[0];
        if (!best) continue;
        wts.set(best[0], (wts.get(best[0]) || 0) + best[1] / 100);
        sumW += best[1] / 100;
      }
      const cur = { ...p.ts };
      const citeBoost = Math.min(1, Math.log10(p.c + 10) / 5.3);
      for (const [tid, wt] of Array.from(wts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5)) {
        if (tid in cur) continue;
        if (wt >= 1.0 || (Object.keys(cur).length < 3 && wt >= 0.65)) {
          const share = Math.min(1, wt / Math.max(2, sumW * 0.55));
          cur[tid] = Math.round(Math.min(78, Math.max(24, (0.42 * share + 0.34 * citeBoost + 0.12) * 85)) * 10) / 10;
        }
      }
      const sorted = Object.entries(cur).sort((a, b) => b[1] - a[1]).slice(0, 5);
      p.ts = Object.fromEntries(sorted);
      if (!p.pt && sorted[0]) p.pt = sorted[0][0];
    }
  }

  // 4. Build paper-paper edges (cites, related, coauthor, topic_sim)
  const edgeSeen = new Set();
  const paperEdges = [];
  const addEdge = (src, tgt, kind, weight, label) => {
    if (src === tgt || !paperMap.has(src) || !paperMap.has(tgt)) return;
    const key = kind === 'cites' ? `${src}>${tgt}:${kind}` : [src, tgt].sort().join('~') + ':' + kind;
    if (edgeSeen.has(key)) return;
    edgeSeen.add(key);
    paperEdges.push({ source: src, target: tgt, kind, weight: Math.round(weight * 100) / 100, label });
  };
  for (const p of papers) {
    for (const r of p.ri) addEdge(p.id, r, 'cites', 0.94, '引用');
    for (const r of p.rl) addEdge(p.id, r, 'related', 0.80, '语义相关');
  }
  for (let i = 0; i < papers.length; i++) {
    const wa = papers[i];
    const scored = [];
    const ta = wa.ts || {};
    const ka = new Set((wa.kw || []).map(k => k.toLowerCase()));
    const aa = new Set((wa.a || []).map(a => a.id || a.n.toLowerCase()));
    for (let j = 0; j < papers.length; j++) {
      if (i === j) continue;
      const wb = papers[j];
      const tb = wb.ts || {};
      const shT = Object.keys(ta).filter(t => t in tb);
      const kb = new Set((wb.kw || []).map(k => k.toLowerCase()));
      const ab = new Set((wb.a || []).map(a => a.id || a.n.toLowerCase()));
      let shA = false;
      for (const x of aa) { if (x && ab.has(x)) { shA = true; break; } }
      let shK = 0;
      for (const x of ka) { if (kb.has(x)) shK++; }
      if (!shT.length && !shA && !shK) continue;

      let dot = 0, na = 0, nb = 0;
      for (const v of Object.values(ta)) na += v * v;
      for (const v of Object.values(tb)) nb += v * v;
      for (const t of shT) dot += ta[t] * tb[t];
      const cosT = (na && nb) ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
      const kwSim = (ka.size && kb.size) ? shK / Math.min(ka.size, kb.size) : 0;
      if (shA) scored.push([0.68 + 0.24 * cosT + 0.08 * kwSim, wb.id, 'coauthor', '同作者']);
      else if (cosT >= 0.42 || kwSim >= 0.25) scored.push([0.36 + 0.44 * cosT + 0.20 * kwSim, wb.id, 'topic_sim', '同话题']);
    }
    scored.sort((a, b) => b[0] - a[0]);
    for (const [sim, nbid, kind, label] of scored.slice(0, 4)) {
      addEdge(wa.id, nbid, kind, Math.min(0.95, sim), label);
    }
  }

  // 5. Recompute Topic Summaries & Topic Edges
  const validTopicIds = new Set(topics.map(t => t.id));
  const topicSummaries = topics.map(tp => {
    const tWorks = papers.filter(p => p.ts && tp.id in p.ts);
    const jifs = tWorks.map(w => w.jf).filter(v => v > 0);
    const dec = {};
    for (const w of tWorks) {
      const k = `${Math.floor(w.y / 10) * 10}s`;
      dec[k] = (dec[k] || 0) + 1;
    }
    return {
      ...tp,
      paper_count: tWorks.length,
      total_citations: tWorks.reduce((s, w) => s + w.c, 0),
      avg_journal_if: jifs.length ? Math.round((jifs.reduce((a, b) => a + b, 0) / jifs.length) * 100) / 100 : 0,
      decade_counts: dec,
      year_min: tWorks.length ? Math.min(...tWorks.map(w => w.y)) : nowYear,
      year_max: tWorks.length ? Math.max(...tWorks.map(w => w.y)) : nowYear,
    };
  });

  // Clean orphan topic keys on papers
  for (const p of papers) {
    for (const k of Object.keys(p.ts || {})) {
      if (!validTopicIds.has(k)) delete p.ts[k];
    }
    if (!validTopicIds.has(p.pt)) p.pt = Object.keys(p.ts || {})[0] || (topics[0]?.id || '');
  }

  const topicEdges = [];
  for (let i = 0; i < topicSummaries.length; i++) {
    for (let j = i + 1; j < topicSummaries.length; j++) {
      const a = topicSummaries[i].id, b = topicSummaries[j].id;
      const shared = papers.filter(p => p.ts && a in p.ts && b in p.ts);
      if (shared.length) {
        topicEdges.push({
          source: a, target: b,
          shared_count: shared.length,
          shared_cites: shared.reduce((s, p) => s + p.c, 0),
        });
      }
    }
  }

  const authorSet = new Set();
  const journalSet = new Set();
  for (const p of papers) {
    for (const a of (p.a || [])) authorSet.add(a.id || a.n);
    if (p.j) journalSet.add(p.j);
  }

  lib.topics = topicSummaries;
  lib.topic_edges = topicEdges;
  lib.paper_edges = paperEdges;
  lib.papers = [...papers].sort((a, b) => b.sg - a.sg || b.c - a.c);
  lib.meta = {
    ...(lib.meta || {}),
    paper_count: papers.length,
    author_count: authorSet.size,
    source_count: journalSet.size,
    topic_count: topicSummaries.length,
    paper_edge_count: paperEdges.length,
    year_min: papers.length ? Math.min(...papers.map(p => p.y)) : nowYear,
    year_max: papers.length ? Math.max(...papers.map(p => p.y)) : nowYear,
    updated_at: new Date().toISOString().slice(0, 19).replace('T', ' '),
  };
  return lib;
}

// ============================================================================
// 4. Local Zero-LLM Delta Card & Optional BYOK LLM Synthesis
// ============================================================================

function computeStructuralDelta(pA, pB, originTopic) {
  const yearDelta = pB.y - pA.y;
  const citeDelta = pB.c - pA.c;
  const cpyDelta = Math.round((pB.cy - pA.cy) * 10) / 10;
  const jifDelta = Math.round((pB.jf - pA.jf) * 10) / 10;
  const kA = new Set((pA.kw || []).map(k => k.toLowerCase()));
  const kB = new Set((pB.kw || []).map(k => k.toLowerCase()));
  const sharedKw = (pB.kw || []).filter(k => kA.has(k.toLowerCase()));
  const newKw = (pB.kw || []).filter(k => !kA.has(k.toLowerCase()));
  const newTopics = Object.keys(pB.ts || {}).filter(t => !(t in (pA.ts || {})));
  const oid = originTopic?.id;
  const attA = oid ? ((pA.ts || {})[oid] || 0) : pA.sg;
  const attB = oid ? ((pB.ts || {})[oid] || 0) : pB.sg;

  return {
    yearDelta,
    citeDelta,
    cpyDelta,
    jifDelta,
    attDelta: Math.round((attB - attA) * 10) / 10,
    sharedKw,
    newKw,
    newTopics,
    direction: yearDelta > 0 ? `B 比 A 新 ${yearDelta} 年（演进/后续工作）` : (yearDelta < 0 ? `B 比 A 早 ${Math.abs(yearDelta)} 年（前置/奠基工作）` : '同期平行工作'),
  };
}

async function callBYOKLLM(messages, cfg) {
  if (!cfg || !cfg.baseUrl || !cfg.model) {
    throw new Error('请先在右上角「设置」填写兼容 OpenAI 格式的 Base URL 与模型名。');
  }
  const base = cfg.baseUrl.replace(/\/+$/, '');
  const endpoint = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
  const headers = { 'Content-Type': 'application/json' };
  if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({ model: cfg.model, messages, temperature: 0.3 }),
  });
  if (!resp.ok) {
    const t = await resp.text().catch(() => '');
    throw new Error(`模型请求失败 (HTTP ${resp.status})：${t.slice(0, 140)}`);
  }
  const data = await resp.json();
  return data.choices?.[0]?.message?.content?.trim() || '模型未返回文本内容。';
}

// ============================================================================
// 5. IndexedDB Local-First Persistence (with graceful in-memory fallback)
// ============================================================================

const CiteFacetStore = (() => {
  const DB_NAME = 'citefacet_universal_kb_v2';
  const STORE = 'libraries';
  let dbPromise = null;
  let memFallback = new Map();

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
      try {
        if (typeof indexedDB === 'undefined') return resolve(null);
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(STORE)) {
            db.createObjectStore(STORE, { keyPath: 'id' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return dbPromise;
  }

  return {
    async listAll() {
      const db = await openDB();
      if (!db) return Array.from(memFallback.values());
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(STORE, 'readonly');
          const req = tx.objectStore(STORE).getAll();
          req.onsuccess = () => resolve(req.result || []);
          req.onerror = () => resolve(Array.from(memFallback.values()));
        } catch { resolve(Array.from(memFallback.values())); }
      });
    },
    async save(lib) {
      memFallback.set(lib.id, lib);
      const db = await openDB();
      if (!db) return false;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(STORE, 'readwrite');
          tx.objectStore(STORE).put(lib);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch { resolve(false); }
      });
    },
    async remove(id) {
      memFallback.delete(id);
      const db = await openDB();
      if (!db) return false;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(STORE, 'readwrite');
          tx.objectStore(STORE).delete(id);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch { resolve(false); }
      });
    },
  };
})();
