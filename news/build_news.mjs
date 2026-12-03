// Builds news.json for the Metro "News" chapter of Horizon TV: the latest headlines of a few Brazilian news sites.
// The TV cannot read these sites itself (no CORS), so a GitHub Action runs this every 30 min and publishes the file
// on the "news" branch (one commit, replaced each time, so main keeps a clean history).
// Only public headlines: title, link, time, the site's own picture link, and a QR code of the link.
// Usage: node news/build_news.mjs [out.json]      (exits 1 only when no site at all could be read)
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const qrcode = require('../vendor/qrcode.js');

const OUT = process.argv[2] || new URL('../news.json', import.meta.url).pathname;
const PER = 8;                                                  // headlines kept per site
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

// id, name on the tile, where to read; "alt" is read when the main source gives nothing
const SITES = [
  { id: 'g1', name: 'g1', rss: 'https://g1.globo.com/rss/g1/' },
  { id: 'globo', name: 'globo.com', home: 'https://www.globo.com/', alt: { name: 'ge', rss: 'https://ge.globo.com/rss/ge/' } },
  { id: 'cnn', name: 'CNN Brasil', rss: 'https://www.cnnbrasil.com.br/feed/' },
  { id: 'uol', name: 'UOL Notícias', rss: 'https://rss.uol.com.br/feed/noticias.xml', alt: { name: 'UOL Notícias', home: 'https://noticias.uol.com.br/' } }
];

async function get(u) {
  const r = await fetch(u, { headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/xml, text/html, */*' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${u}: HTTP ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  const head = buf.subarray(0, 400).toString('latin1');
  const cs = ((r.headers.get('content-type') || '').match(/charset=([\w-]+)/i) || head.match(/encoding=["']([\w-]+)/i) || head.match(/charset=["']?([\w-]+)/i) || [, 'utf-8'])[1].toLowerCase();
  return new TextDecoder(cs === 'iso-8859-1' || cs === 'latin1' ? 'windows-1252' : cs).decode(buf);
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', laquo: '«', raquo: '»', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’' };
const unent = s => s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? m);
const clean = s => unent(String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const tag = (x, t) => { const m = x.match(new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`, 'i')); return m ? m[1] : ''; };
const okUrl = u => { try { const p = new URL(u); return p.protocol === 'https:' && !p.username && u.length <= 300 ? p.href : ''; } catch (e) { return ''; } };

// UOL writes its dates in Portuguese ("Qui, 03 Dez 2026 19:42:45 -0300"): English names, so Date.parse reads them
const PT_MO = { jan: 'Jan', fev: 'Feb', mar: 'Mar', abr: 'Apr', mai: 'May', jun: 'Jun', jul: 'Jul', ago: 'Aug', set: 'Sep', out: 'Oct', nov: 'Nov', dez: 'Dec' };
const ptDate = v => v.replace(/^[A-Za-zÀ-ú]{3},\s*/, '').replace(/\b([A-Za-z]{3})\b/g, (m, k) => PT_MO[k.toLowerCase()] || m);
function parseRss(xml) {
  return (xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || []).map(it => {
    const t = clean(tag(it, 'title')), link = okUrl(clean(tag(it, 'link')) || clean(tag(it, 'guid')).replace(/^http:/, 'https:'));
    const d = Date.parse(ptDate(clean(tag(it, 'pubDate')) || clean(tag(it, 'dc:date'))));
    const img = (it.match(/<media:content[^>]+url=["']([^"']+)["']/i) || it.match(/<media:thumbnail[^>]+url=["']([^"']+)["']/i) || it.match(/<enclosure[^>]+url=["']([^"']+\.(?:jpe?g|png|webp)[^"']*)["']/i)
      || unent(it).match(/<img[^>]+src=["']([^"']+)["']/i) || [])[1];
    return { t, url: link, time: isNaN(d) ? null : new Date(d).toISOString(), img: img ? okUrl(unent(img).replace(/^http:/, 'https:')) : '' };
  });
}

// a home page: the links to articles with a headline-sized text, in page order (the top of the page = the main news)
function parseHome(html, base) {
  const out = [], seen = new Set();
  for (const m of html.matchAll(/<a\s[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let u; try { u = new URL(unent(m[1]), base).href; } catch (e) { continue; }
    if (!/^https:\/\/[\w.-]*(globo\.com|uol\.com\.br)\//.test(u) || !/(\/noticia\/|\.ghtml|\/\d{4}\/\d{2}\/\d{2}\/)/.test(u)) continue;
    const t = clean(m[2]);
    if (t.length < 30 || t.length > 180 || seen.has(u)) continue;
    seen.add(u); out.push({ t, url: okUrl(u), time: null, img: '' });
  }
  return out;
}

async function read(s) {
  const items = s.rss ? parseRss(await get(s.rss)) : parseHome(await get(s.home), s.home);
  return items.filter(i => i.t && i.url && i.t.length >= 15).map(i => Object.assign(i, { t: i.t.length > 160 ? i.t.slice(0, 157).replace(/\s+\S*$/, '') + '…' : i.t }));
}

function qr(u) {                                           // same format as radar.json: hex bits row by row, n x n
  const q = qrcode(0, 'L'); q.addData(u); q.make();
  const n = q.getModuleCount(); let bits = '', hex = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) bits += q.isDark(r, c) ? '1' : '0';
  while (bits.length % 4) bits += '0';
  for (let i = 0; i < bits.length; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  return { n, hex };
}

const prev = (() => { try { return JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch (e) { return null; } })();
const sites = [];
for (const s of SITES) {
  let items = [], name = s.name, err = '';
  try { items = await read(s); } catch (e) { err = e.message; }
  if (!items.length && s.alt) { try { items = await read(s.alt); name = s.alt.name; } catch (e) { err += '; ' + e.message; } }
  if (!items.length && prev) { const p = (prev.sites || []).find(x => x.id === s.id); if (p) { console.warn(`news: ${s.id} kept from the last run (${err})`); sites.push(p); continue; } }
  if (!items.length) { console.warn(`news: ${s.id} empty (${err})`); continue; }
  const top = items.slice(0, PER).map(i => Object.assign(i, { qr: qr(i.url) }));
  sites.push({ id: s.id, name, items: top });
  console.log(`news: ${s.id} (${name}) ${top.length} manchetes, ${top.filter(i => i.img).length} com foto`);
}
if (!sites.length) { console.error('news: nenhum site respondeu'); process.exit(1); }
fs.writeFileSync(OUT, JSON.stringify({ v: 1, built: new Date().toISOString(), sites }));
console.log(`news: ${OUT} ${fs.statSync(OUT).size} bytes`);
