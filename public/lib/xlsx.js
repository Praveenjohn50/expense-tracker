// Small .xlsx reader and writer. Files are opened on the phone and never leave it.
const td = new TextDecoder();
async function unzip(buf) {
  const v = new DataView(buf), u = new Uint8Array(buf);
  let e = buf.byteLength - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not-xlsx');
  const files = {}; let p = v.getUint32(e + 16, true);
  for (let i = 0, n = v.getUint16(e + 10, true); i < n; i++) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), at = v.getUint32(p + 42, true);
    const name = td.decode(u.subarray(p + 46, p + 46 + nl));
    const start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), data = u.subarray(start, start + size);
    files[name.replace(/^\//, '')] = async () => td.decode(method === 0 ? data : await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    p += 46 + nl + xl + cl;
  }
  return files;
}
const xml = s => new DOMParser().parseFromString(s, 'application/xml');
const tags = (n, t) => [...n.getElementsByTagNameNS('*', t)];
const colNo = ref => { let n = 0; for (const ch of ref) { const c = ch.charCodeAt(0); if (c < 65 || c > 90) break; n = n * 26 + c - 64; } return n - 1; };

export async function readXlsx(buf) {
  const f = await unzip(buf);
  if (!f['xl/workbook.xml']) throw new Error('not-xlsx');
  const wb = xml(await f['xl/workbook.xml']()), rels = f['xl/_rels/workbook.xml.rels'] ? xml(await f['xl/_rels/workbook.xml.rels']()) : null;
  const target = {}; if (rels) tags(rels, 'Relationship').forEach(r => target[r.getAttribute('Id')] = r.getAttribute('Target').replace(/^\/?(xl\/)?/, 'xl/'));
  const strings = f['xl/sharedStrings.xml'] ? tags(xml(await f['xl/sharedStrings.xml']()), 'si').map(si => tags(si, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('')) : [];
  const sheets = [];
  for (const s of tags(wb, 'sheet')) {
    const id = s.getAttribute('r:id') || s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    const path = target[id] || `xl/worksheets/sheet${sheets.length + 1}.xml`;
    if (!f[path]) continue;
    const rows = [];
    tags(xml(await f[path]()), 'row').forEach((row, i) => {
      const at = Number(row.getAttribute('r') || rows.length + 1) - 1, out = [];
      tags(row, 'c').forEach((c, j) => {
        const ref = c.getAttribute('r'), t = c.getAttribute('t'), v = tags(c, 'v')[0]?.textContent;
        let val = null;
        if (t === 's') val = strings[Number(v)] ?? null;
        else if (t === 'inlineStr') val = tags(c, 't').map(x => x.textContent).join('');
        else if (t === 'b') val = v === '1';
        else if (t === 'str' || t === 'd') val = v ?? null;
        else if (t !== 'e' && v != null && v !== '') val = Number(v);
        out[ref ? colNo(ref) : j] = val;
      });
      rows[at] = out;
    });
    sheets.push({ name: s.getAttribute('name'), rows: Array.from(rows, r => r || []) });
  }
  return sheets;
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = b => { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
const colName = n => { let s = ''; for (n++; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
// Cells: number, string, boolean, null, or {date: 'YYYY-MM-DD'} / {bold: 'text'}.
export function writeXlsx(sheets) {
  const te = new TextEncoder(), H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006';
  const cell = (v, r, c) => {
    const at = `r="${colName(c)}${r + 1}"`;
    if (v == null || v === '') return '';
    if (typeof v === 'number') return `<c ${at} s="2"><v>${v}</v></c>`;
    if (typeof v === 'boolean') return `<c ${at} t="b"><v>${v ? 1 : 0}</v></c>`;
    const o = typeof v === 'object' ? v : {}; // strings have a built-in .bold
    if (o.date) return `<c ${at} s="1"><v>${Date.parse(o.date) / 864e5 + 25569}</v></c>`;
    return `<c ${at}${o.bold ? ' s="3"' : ''} t="inlineStr"><is><t xml:space="preserve">${esc(o.bold ?? v)}</t></is></c>`;
  };
  const files = {
    '[Content_Types].xml': `${H}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `${H}<Relationships xmlns="${P}/relationships"><Relationship Id="r1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${H}<workbook xmlns="${NS}" xmlns:r="${R}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="r${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${H}<Relationships xmlns="${P}/relationships">${sheets.map((_, i) => `<Relationship Id="r${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rs" Type="${R}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `${H}<styleSheet xmlns="${NS}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf xfId="0"/><xf numFmtId="14" applyNumberFormat="1" xfId="0"/><xf numFmtId="4" applyNumberFormat="1" xfId="0"/><xf fontId="1" applyFont="1" xfId="0"/></cellXfs></styleSheet>`
  };
  sheets.forEach((s, i) => files[`xl/worksheets/sheet${i + 1}.xml`] = `${H}<worksheet xmlns="${NS}"><cols>${(s.widths || [12]).map((w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${s.rows.map((r, ri) => `<row r="${ri + 1}">${Array.from(r, (v, c) => cell(v, ri, c)).join('')}</row>`).join('')}</sheetData></worksheet>`);
  const parts = [], dir = []; let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = te.encode(name), d = te.encode(text), c = crc(d), h = new DataView(new ArrayBuffer(30)), e = new DataView(new ArrayBuffer(46));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(12, 33, true); h.setUint32(14, c, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, n.length, true);
    e.setUint32(0, 0x02014b50, true); e.setUint16(4, 20, true); e.setUint16(6, 20, true); e.setUint16(8, 0x800, true); e.setUint16(14, 33, true); e.setUint32(16, c, true); e.setUint32(20, d.length, true); e.setUint32(24, d.length, true); e.setUint16(28, n.length, true); e.setUint32(42, at, true);
    parts.push(h, n, d); dir.push(e, n); at += 30 + n.length + d.length;
  }
  const size = dir.reduce((t, x) => t + x.byteLength, 0), end = new DataView(new ArrayBuffer(22)), k = Object.keys(files).length;
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, k, true); end.setUint16(10, k, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
  return new Blob([...parts, ...dir, end], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
