// Builds trib/radar.json (what the TV reads for "Radar Tributário") from trib/cases.json (what the daily routine writes).
// Same idea as ../build.mjs (the AI radar), with its own fields: tax news for accountants and the next filing deadlines.
// - checks the schema: only known fields, short texts, https sources, nothing personal
// - adds a QR code for every source link, so the TV only has to draw it
// - remembers which links were shown (trib/history.json) so a story does not come back within 7 days
// Usage: node trib/build_trib.mjs            -> writes trib/radar.json and trib/history.json, exits 1 on any problem
//        node trib/build_trib.mjs --check    -> only checks trib/cases.json
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const qrcode = require('../vendor/qrcode.js');

const DIR = new URL('.', import.meta.url).pathname;
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(DIR + f, 'utf8')); } catch (e) { if (d !== undefined) return d; throw new Error(f + ': ' + e.message); } };
const errs = [];
const bad = (p, m) => errs.push(`${p}: ${m}`);

// the public-data rule: the file is public, so it may hold only public facts. Tax texts may say "senha gov.br", so that word is allowed here.
const PERSONAL = [
  [/[\w.+-]+@[\w-]+\.[\w.-]+/, 'e-mail'],
  [/\b(?:10|127|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}(?:\.\d{1,3})?\b/, 'IP local'],
  [/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/, 'endereço IP'],
  [/\(?\d{2}\)?\s?9?\d{4}-\d{4}\b/, 'telefone'],
  [/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/, 'CPF'],
  [/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/, 'CNPJ'],
  [/\b(?:password|token|api[_ -]?key|duid)\b/i, 'credencial'],
  [/\b(?:minha tv|nossa casa|meu endereço|meu cliente)\b/i, 'dado pessoal']
];
function text(p, v, max, opt) {
  if (v == null || v === '') { if (!opt) bad(p, 'falta'); return; }
  if (typeof v !== 'string') return bad(p, 'precisa ser texto');
  if (v.length > max) bad(p, `longo demais (${v.length} > ${max})`);
  if (/—|–/.test(v)) bad(p, 'sem travessão');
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
const isDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !isNaN(Date.parse(d + 'T12:00:00Z'));
const day = d => Date.parse(d + 'T12:00:00Z') / 864e5;

const src = read('cases.json');
keys('raiz', src, ['date', 'cases', 'agenda', 'agenda_source']);
if (!isDay(src.date)) bad('date', 'use AAAA-MM-DD');
if (!Array.isArray(src.cases) || src.cases.length < 3 || src.cases.length > 6) bad('cases', 'de 3 a 6 notícias');
const ids = new Set();
(src.cases || []).forEach((c, i) => {
  const p = `cases[${i}]`;
  keys(p, c, ['id', 'org', 'what', 'who', 'result', 'metric', 'when', 'kind', 'story', 'source']);
  if (!/^[a-z0-9-]{3,40}$/.test(c.id || '')) bad(p + '.id', 'use letras minúsculas, números e hífen');
  if (ids.has(c.id)) bad(p + '.id', 'repetido'); ids.add(c.id);
  text(p + '.org', c.org, 40);          // who issued it: Receita Federal, CGIBS, Senado, STF...
  text(p + '.what', c.what, 110);       // the headline
  text(p + '.who', c.who, 60);          // who is affected
  text(p + '.result', c.result, 170);   // what changes
  text(p + '.metric', c.metric, 22);    // the short highlight: "Prazo 15/12", "CBS 11,3% em 2027"
  text(p + '.when', c.when, 20, true);
  text(p + '.story', c.story, 600);     // what to do, and the context
  if (!['oficial', 'imprensa', 'especialista'].includes(c.kind)) bad(p + '.kind', 'oficial | imprensa | especialista');
  keys(p + '.source', c.source, ['name', 'url']);
  text(p + '.source.name', c.source && c.source.name, 30); url(p + '.source.url', c.source && c.source.url);
});
if (!Array.isArray(src.agenda) || src.agenda.length < 3 || src.agenda.length > 6) bad('agenda', 'de 3 a 6 prazos');
let last = '';
(src.agenda || []).forEach((a, i) => {
  const p = `agenda[${i}]`;
  keys(p, a, ['date', 'what', 'who']);
  if (!isDay(a.date)) bad(p + '.date', 'use AAAA-MM-DD');
  else if (isDay(src.date) && (day(a.date) < day(src.date) || day(a.date) - day(src.date) > 31)) bad(p + '.date', 'só prazos de hoje até 31 dias à frente');
  if (a.date < last) bad(p + '.date', 'em ordem de data'); last = a.date || last;
  text(p + '.what', a.what, 48); text(p + '.who', a.who, 40, true);
});
keys('agenda_source', src.agenda_source, ['name', 'url']);
text('agenda_source.name', src.agenda_source && src.agenda_source.name, 30); url('agenda_source.url', src.agenda_source && src.agenda_source.url);

// a story already shown in the last 7 days does not come back
const hist = read('history.json', { shown: [] });
(src.cases || []).forEach((c, i) => { const h = hist.shown.find(x => c.source && x.url === c.source.url && x.date !== src.date); if (h && day(src.date) - day(h.date) < 7) bad(`cases[${i}]`, `já mostrada em ${h.date}`); });

if (errs.length) { console.error('trib: ' + errs.length + ' problema(s)\n- ' + errs.join('\n- ')); process.exit(1); }
if (process.argv.includes('--check')) { console.log('trib: cases.json ok'); process.exit(0); }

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
  v: 1, topic: 'trib', date: src.date, built: new Date().toISOString(),
  cases: src.cases.map(c => Object.assign({}, c, { qr: qr(c.source.url) })),
  agenda: src.agenda,
  agenda_source: Object.assign({}, src.agenda_source, { qr: qr(src.agenda_source.url) })
};
fs.writeFileSync(DIR + 'radar.json', JSON.stringify(out));
const keep = hist.shown.filter(x => day(src.date) - day(x.date) < 30 && !src.cases.some(c => c.source.url === x.url));
fs.writeFileSync(DIR + 'history.json', JSON.stringify({ shown: src.cases.map(c => ({ date: src.date, id: c.id, url: c.source.url })).concat(keep) }, null, 1) + '\n');
console.log(`trib: radar.json ok, ${out.cases.length} notícias, ${out.agenda.length} prazos, ${fs.statSync(DIR + 'radar.json').size} bytes`);
