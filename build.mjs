// Builds radar.json (what the TV reads) from cases.json (what the daily routine writes).
// - checks the schema: only known fields, short texts, https sources, nothing personal
// - adds a QR code for every source link, so the TV only has to draw it
// - remembers which links were shown (history.json) so a case does not come back within 30 days
// Usage: node build.mjs            -> writes radar.json and history.json, exits 1 on any problem
//        node build.mjs --check    -> only checks cases.json
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const qrcode = require('./vendor/qrcode.js');

const DIR = new URL('.', import.meta.url).pathname;
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(DIR + f, 'utf8')); } catch (e) { if (d !== undefined) return d; throw new Error(f + ': ' + e.message); } };
const errs = [];
const bad = (p, m) => errs.push(`${p}: ${m}`);

// the public-data rule: the file is public, so it may hold only public facts about public cases
const PERSONAL = [
  [/[\w.+-]+@[\w-]+\.[\w.-]+/, 'e-mail'],
  [/\b(?:10|127|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}(?:\.\d{1,3})?\b/, 'IP local'],
  [/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/, 'endereço IP'],
  [/\+?\d[\d ()-]{9,}\d/, 'telefone'],
  [/\b(?:senha|password|token|api[_ -]?key|serial|duid)\b/i, 'credencial'],
  [/\b(?:minha tv|nossa casa|meu endereço)\b/i, 'dado da casa']
];
function text(p, v, max, opt) {
  if (v == null || v === '') { if (!opt) bad(p, 'falta'); return; }
  if (typeof v !== 'string') return bad(p, 'precisa ser texto');
  if (v.length > max) bad(p, `longo demais (${v.length} > ${max})`);
  for (const [re, what] of PERSONAL) if (re.test(v)) bad(p, `parece ${what}: proibido no arquivo público`);
}
function url(p, v) {
  let u; try { u = new URL(v); } catch (e) { return bad(p, 'link inválido'); }
  if (u.protocol !== 'https:') bad(p, 'o link precisa ser https');
  if (/^(localhost|10\.|127\.|192\.168\.|172\.)/.test(u.hostname)) bad(p, 'link local proibido');
  if (u.username || u.password) bad(p, 'link com usuário/senha proibido');
  if (v.length > 300) bad(p, 'link longo demais');
}
function keys(p, o, allowed) { for (const k of Object.keys(o || {})) if (!allowed.includes(k)) bad(p, `campo não permitido: ${k}`); }

const src = read('cases.json');
keys('raiz', src, ['date', 'cases', 'idea']);
if (!/^\d{4}-\d{2}-\d{2}$/.test(src.date || '')) bad('date', 'use AAAA-MM-DD');
if (!Array.isArray(src.cases) || src.cases.length < 3 || src.cases.length > 6) bad('cases', 'de 3 a 6 casos');
const ids = new Set();
(src.cases || []).forEach((c, i) => {
  const p = `cases[${i}]`;
  keys(p, c, ['id', 'who', 'what', 'ai', 'result', 'metric', 'when', 'source', 'verified', 'story']);
  if (!/^[a-z0-9-]{3,40}$/.test(c.id || '')) bad(p + '.id', 'use letras minúsculas, números e hífen');
  if (ids.has(c.id)) bad(p + '.id', 'repetido'); ids.add(c.id);
  text(p + '.who', c.who, 60); text(p + '.what', c.what, 110); text(p + '.ai', c.ai, 40);
  text(p + '.result', c.result, 160); text(p + '.metric', c.metric, 22); text(p + '.when', c.when, 20, true);
  text(p + '.story', c.story, 600);
  if (!['fundador', 'verificado', 'imprensa'].includes(c.verified)) bad(p + '.verified', 'fundador | verificado | imprensa');
  keys(p + '.source', c.source, ['name', 'url']);
  text(p + '.source.name', c.source && c.source.name, 30); url(p + '.source.url', c.source && c.source.url);
});
const I = src.idea || {};
keys('idea', I, ['title', 'from', 'pitch', 'effort', 'cost', 'first_step', 'why_now']);
text('idea.title', I.title, 60); text('idea.pitch', I.pitch, 220); text('idea.cost', I.cost, 40); text('idea.first_step', I.first_step, 160); text('idea.why_now', I.why_now, 160, true);
if (!['baixo', 'médio', 'alto'].includes(I.effort)) bad('idea.effort', 'baixo | médio | alto');
if (!ids.has(I.from)) bad('idea.from', 'precisa apontar para o id de um dos casos');

// a case already shown in the last 30 days does not come back
const hist = read('history.json', { shown: [] }), day = d => Date.parse(d + 'T12:00:00Z') / 864e5;
(src.cases || []).forEach((c, i) => { const h = hist.shown.find(x => c.source && x.url === c.source.url && x.date !== src.date); if (h && day(src.date) - day(h.date) < 30) bad(`cases[${i}]`, `já mostrado em ${h.date}`); });

if (errs.length) { console.error('radar: ' + errs.length + ' problema(s)\n- ' + errs.join('\n- ')); process.exit(1); }
if (process.argv.includes('--check')) { console.log('radar: cases.json ok'); process.exit(0); }

// QR: the bits of the matrix as hex, row by row (n x n), with no quiet zone: the TV draws it on a white square
function qr(u) {
  const q = qrcode(0, 'M'); q.addData(u); q.make();
  const n = q.getModuleCount(); let bits = '', hex = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) bits += q.isDark(r, c) ? '1' : '0';
  while (bits.length % 4) bits += '0';
  for (let i = 0; i < bits.length; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  return { n, hex };
}
const out = {
  v: 1, date: src.date, built: new Date().toISOString(),
  idea: I,
  cases: src.cases.map(c => Object.assign({}, c, { qr: qr(c.source.url) }))
};
fs.writeFileSync(DIR + 'radar.json', JSON.stringify(out));
const keep = hist.shown.filter(x => day(src.date) - day(x.date) < 90 && !src.cases.some(c => c.source.url === x.url));
fs.writeFileSync(DIR + 'history.json', JSON.stringify({ shown: src.cases.map(c => ({ date: src.date, id: c.id, url: c.source.url })).concat(keep) }, null, 1) + '\n');
console.log(`radar: radar.json ok, ${out.cases.length} casos, ${fs.statSync(DIR + 'radar.json').size} bytes`);
