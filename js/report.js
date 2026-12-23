/* PDF design report: a small PDF writer (standard fonts, JPEG images, an embedded
 * file) and a reader that gets the embedded circuit back out of such a PDF.
 * No libraries; the circuit travels as a PDF attachment ("circuit.json"), which
 * viewers show only in their attachments panel, so the printed report stays clean. */
(function (G) {
  'use strict';

  // ---- Glyph metrics (Adobe AFM widths, 1/1000 em) -------------------------------------------
  const HV = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
  const HB = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
  // WinAnsi code, width regular, width bold
  const WIN = { '·': [0xB7, 278, 278], '°': [0xB0, 400, 400], '²': [0xB2, 333, 333], '³': [0xB3, 333, 333], '¹': [0xB9, 333, 333],
    '×': [0xD7, 584, 584], '±': [0xB1, 584, 584], 'µ': [0xB5, 556, 611], 'Ø': [0xD8, 778, 778], '“': [0x93, 333, 500], '”': [0x94, 333, 500],
    '‘': [0x91, 222, 278], '’': [0x92, 222, 278], '–': [0x96, 556, 556], '—': [0x97, 1000, 1000], '…': [0x85, 1000, 1000], '›': [0x9B, 333, 333],
    '‹': [0x8B, 333, 333], '€': [0x80, 556, 556], '•': [0x95, 350, 350], 'ß': [0xDF, 611, 611] };
  // Symbol font code, width
  const SYM = { 'Δ': [0x44, 612], '≈': [0xBB, 549], '→': [0xAE, 987], '←': [0xAC, 987], '≥': [0xB3, 549], '≤': [0xA3, 549], 'ρ': [0x72, 549],
    'ε': [0x65, 439], 'α': [0x61, 631], 'γ': [0x67, 411], 'λ': [0x6C, 549], 'η': [0x68, 603], 'ν': [0x6E, 521], 'π': [0x70, 549], 'Σ': [0x53, 592],
    '√': [0xD6, 549], '∞': [0xA5, 713], '∝': [0xB5, 713], '−': [0x2D, 549], '↑': [0xAD, 603], '↓': [0xAF, 603], '≠': [0xB9, 549] };
  const REPL = { '⚠': '(!)', '✓': 'ok', '⅔': '2/3', '⌀': 'Ø', '\u2003': ' ', '\u2002': ' ', '\u2009': ' ', '\u202F': ' ', '\u00A0': ' ', '\u2011': '-' };
  const SUPS = '⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺', SUPN = '0123456789-+';
  const SUBS = '₀₁₂₃₄₅₆₇₈₉ₕₘₓ', SUBN = '0123456789hmx';

  function glyph(ch, bold) {
    const c = ch.charCodeAt(0);
    if (c >= 32 && c <= 126) return { f: bold ? 'B' : 'R', code: c, w: (bold ? HB : HV)[c - 32] };
    if (WIN[ch]) return { f: bold ? 'B' : 'R', code: WIN[ch][0], w: WIN[ch][bold ? 2 : 1] };
    if (SYM[ch]) return { f: 'S', code: SYM[ch][0], w: SYM[ch][1] };
    if (c >= 0xA0 && c <= 0xFF) return { f: bold ? 'B' : 'R', code: c, w: 556 };
    return { f: bold ? 'B' : 'R', code: 63, w: 556 }; // '?'
  }
  // split a string into runs of one font / size / baseline shift
  function runs(str, size, bold) {
    str = String(str).replace(/[⚠✓⅔⌀\u2003\u2002\u2009\u202F\u00A0\u2011]/g, c => REPL[c]);
    const out = [];
    let i = 0;
    const push = (g, sz, rise) => {
      const last = out[out.length - 1];
      if (last && last.f === g.f && last.size === sz && last.rise === rise) { last.codes.push(g.code); last.w += g.w * sz / 1000; }
      else out.push({ f: g.f, size: sz, rise, codes: [g.code], w: g.w * sz / 1000 });
    };
    while (i < str.length) {
      const ch = str[i];
      if (SUPS.includes(ch)) {
        let j = i; while (j < str.length && SUPS.includes(str[j])) j++;
        const seq = str.slice(i, j);
        if (seq.length === 1 && '¹²³'.includes(seq)) push(glyph(seq, bold), size, 0); // m², m³ keep their own glyph
        else for (const c of seq) push(glyph(SUPN[SUPS.indexOf(c)], bold), size * 0.7, size * 0.36);
        i = j; continue;
      }
      if (SUBS.includes(ch)) { push(glyph(SUBN[SUBS.indexOf(ch)], bold), size * 0.7, -size * 0.18); i++; continue; }
      push(glyph(ch, bold), size, 0); i++;
    }
    return out;
  }
  const textWidth = (str, size, bold) => runs(str, size, bold).reduce((a, r) => a + r.w, 0);
  function wrap(str, size, bold, maxW) {
    const lines = [];
    for (const para of String(str).split('\n')) {
      let line = '';
      for (const word of para.split(/ +/)) {
        const t = line ? line + ' ' + word : word;
        if (!line || textWidth(t, size, bold) <= maxW) { line = t; continue; }
        lines.push(line); line = word;
        while (textWidth(line, size, bold) > maxW && line.length > 1) { // a word wider than the box is cut
          let k = line.length - 1; while (k > 1 && textWidth(line.slice(0, k), size, bold) > maxW) k--;
          lines.push(line.slice(0, k)); line = line.slice(k);
        }
      }
      lines.push(line);
    }
    return lines;
  }

  // ---- Bytes ---------------------------------------------------------------------------------
  const latin1 = s => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; };
  const hex2 = n => (n < 16 ? '0' : '') + n.toString(16);
  const utf16hex = s => '<FEFF' + [...String(s)].map(ch => { const c = ch.codePointAt(0); if (c < 0x10000) return c.toString(16).padStart(4, '0'); const v = c - 0x10000; return ((0xD800 + (v >> 10)).toString(16) + (0xDC00 + (v & 1023)).toString(16)); }).join('') + '>';
  const num = v => (Math.round(v * 100) / 100).toString();
  const rgb = c => { const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c || '#000000'); return [1, 2, 3].map(i => num(parseInt(m[i], 16) / 255)).join(' '); };
  const pdfDate = d => 'D:' + d.getFullYear() + [d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()].map(v => String(v).padStart(2, '0')).join('');
  function dataUrlBytes(url) { const b = atob(url.slice(url.indexOf(',') + 1)); return latin1(b); }

  // ---- PDF writer ----------------------------------------------------------------------------
  class Pdf {
    constructor() { this.pages = []; this.images = []; this.files = []; this.info = {}; }
    addPage(w, h) { const p = { w: w || 595.28, h: h || 841.89, ops: [] }; this.pages.push(p); return p; }
    image(dataUrl, w, h) { const name = 'Im' + (this.images.length + 1); this.images.push({ name, bytes: dataUrlBytes(dataUrl), w, h }); return name; }
    attach(name, text, desc, mime) { this.files.push({ name, bytes: new TextEncoder().encode(text), desc: desc || '', mime: mime || 'application/json' }); }
    text(p, x, y, str, size, bold, color) {
      const rs = runs(str, size, bold);
      let ops = 'BT ' + rgb(color) + ' rg ' + num(x) + ' ' + num(y) + ' Td';
      for (const r of rs) ops += ` /F${r.f} ${num(r.size)} Tf ${num(r.rise)} Ts <${r.codes.map(hex2).join('')}> Tj`;
      p.ops.push(ops + ' 0 Ts ET');
    }
    rect(p, x, y, w, h, fill) { p.ops.push(`${rgb(fill)} rg ${num(x)} ${num(y)} ${num(w)} ${num(h)} re f`); }
    line(p, x1, y1, x2, y2, color, lw) { p.ops.push(`${rgb(color)} RG ${num(lw || 0.5)} w ${num(x1)} ${num(y1)} m ${num(x2)} ${num(y2)} l S`); }
    drawImage(p, name, x, y, w, h) { p.ops.push(`q ${num(w)} 0 0 ${num(h)} ${num(x)} ${num(y)} cm /${name} Do Q`); }

    bytes() {
      const chunks = [], offs = [];
      let len = 0;
      const put = x => { const b = typeof x === 'string' ? latin1(x) : x; chunks.push(b); len += b.length; };
      let nObj = 0;
      const objs = [];
      const alloc = () => ++nObj;
      const def = (id, body, stream) => objs.push({ id, body, stream });
      const cat = alloc(), pagesId = alloc(), fR = alloc(), fB = alloc(), fS = alloc(), infoId = alloc();
      def(fR, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
      def(fB, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
      def(fS, '<< /Type /Font /Subtype /Type1 /BaseFont /Symbol >>');
      const imgRefs = this.images.map(im => {
        const id = alloc();
        def(id, `<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bytes.length} >>`, im.bytes);
        return `/${im.name} ${id} 0 R`;
      }).join(' ');
      const res = `<< /Font << /FR ${fR} 0 R /FB ${fB} 0 R /FS ${fS} 0 R >>${imgRefs ? ' /XObject << ' + imgRefs + ' >>' : ''} >>`;
      const kids = this.pages.map(p => {
        const cid = alloc(), pid = alloc(), body = latin1(p.ops.join('\n'));
        def(cid, `<< /Length ${body.length} >>`, body);
        def(pid, `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${num(p.w)} ${num(p.h)}] /Resources ${res} /Contents ${cid} 0 R >>`);
        return pid;
      });
      def(pagesId, `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`);
      const now = pdfDate(new Date());
      const specs = this.files.map(f => {
        const sid = alloc(), fid = alloc();
        def(sid, `<< /Type /EmbeddedFile /Subtype /${f.mime.replace('/', '#2F')} /Params << /Size ${f.bytes.length} /ModDate (${now}) >> /Length ${f.bytes.length} >>`, f.bytes);
        def(fid, `<< /Type /Filespec /F (${f.name}) /UF ${utf16hex(f.name)} /Desc ${utf16hex(f.desc)} /AFRelationship /Source /EF << /F ${sid} 0 R /UF ${sid} 0 R >> >>`);
        return { name: f.name, id: fid };
      });
      const names = specs.length ? ` /Names << /EmbeddedFiles << /Names [${specs.map(s => `(${s.name}) ${s.id} 0 R`).join(' ')}] >> >> /AF [${specs.map(s => s.id + ' 0 R').join(' ')}]` : '';
      def(cat, `<< /Type /Catalog /Pages ${pagesId} 0 R${names} >>`);
      def(infoId, `<< ${Object.entries(this.info).map(([k, v]) => `/${k} ${utf16hex(v)}`).join(' ')} /CreationDate (${now}) >>`);
      objs.sort((a, b) => a.id - b.id);
      put('%PDF-1.7\n%\xE2\xE3\xCF\xD3\n');
      for (const o of objs) {
        offs[o.id] = len;
        put(`${o.id} 0 obj\n${o.body}\n`);
        if (o.stream) { put('stream\n'); put(o.stream); put('\nendstream\n'); }
        put('endobj\n');
      }
      const xref = len;
      put(`xref\n0 ${nObj + 1}\n0000000000 65535 f \n`);
      for (let i = 1; i <= nObj; i++) put(String(offs[i]).padStart(10, '0') + ' 00000 n \n');
      put(`trailer\n<< /Size ${nObj + 1} /Root ${cat} 0 R /Info ${infoId} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
      const out = new Uint8Array(len);
      let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
      return out;
    }
  }

  // ---- Flowing report layout (A4 portrait) ---------------------------------------------------
  const INK = '#1a1f26', MUTED = '#5b6573', RULE = '#c9d0d8', HEAD = '#e9edf2', WARN = '#b3261e';
  class Report {
    constructor() { this.pdf = new Pdf(); this.M = 48; this.newPage(); }
    get W() { return this.page.w - 2 * this.M; }
    newPage() { this.page = this.pdf.addPage(); this.y = this.page.h - this.M; }
    need(h) { if (this.y - h < this.M + 24) { this.newPage(); return true; } return false; }
    gap(h) { this.y -= h; }
    title(t, sub) {
      this.pdf.text(this.page, this.M, this.y - 18, t, 18, true, INK); this.y -= 26;
      if (sub) { for (const l of wrap(sub, 9.5, false, this.W)) { this.pdf.text(this.page, this.M, this.y - 10, l, 9.5, false, MUTED); this.y -= 13; } }
      this.y -= 4; this.pdf.line(this.page, this.M, this.y, this.M + this.W, this.y, RULE, 0.8); this.y -= 10;
    }
    h2(t) { this.need(60); this.y -= 8; this.pdf.text(this.page, this.M, this.y - 12, t, 12.5, true, INK); this.y -= 20; }
    h3(t) { this.need(90); this.pdf.text(this.page, this.M, this.y - 10, t, 10, true, INK); this.y -= 15; }
    para(t, o) {
      o = o || {};
      const size = o.size || 9.5, lh = size * 1.35;
      for (const l of wrap(t, size, o.bold, this.W - (o.indent || 0))) { this.need(lh); this.pdf.text(this.page, this.M + (o.indent || 0), this.y - size, l, size, o.bold, o.color || INK); this.y -= lh; }
      this.y -= o.after == null ? 4 : o.after;
    }
    image(dataUrl, pxW, pxH, maxH) {
      let w = this.W, h = w * pxH / pxW;
      if (h > maxH) { h = maxH; w = h * pxW / pxH; }
      this.need(h + 6);
      const name = this.pdf.image(dataUrl, pxW, pxH);
      this.pdf.drawImage(this.page, name, this.M + (this.W - w) / 2, this.y - h, w, h);
      this.y -= h + 8;
    }
    // cols: [{ label, w (fraction), align }]; rows: [[cell…] | { cells, bold, color }]
    table(cols, rows) {
      const size = 8.5, lh = size * 1.3, pad = 3, W = this.W;
      const xs = []; let acc = this.M; for (const c of cols) { xs.push(acc); acc += c.w * W; }
      const cell = (txt, i, bold, color, yTop) => {
        const cw = cols[i].w * W - 2 * pad, lines = wrap(txt == null ? '' : txt, size, bold, cw);
        lines.forEach((l, k) => {
          const x = cols[i].align === 'right' ? xs[i] + cols[i].w * W - pad - textWidth(l, size, bold) : xs[i] + pad;
          this.pdf.text(this.page, x, yTop - pad - size - k * lh + 1.5, l, size, bold, color);
        });
      };
      const height = (cells, bold) => pad * 2 + lh * Math.max(1, ...cells.map((c, i) => wrap(c == null ? '' : c, size, bold, cols[i].w * W - 2 * pad).length));
      const header = () => {
        const h = height(cols.map(c => c.label), true);
        this.pdf.rect(this.page, this.M, this.y - h, W, h, HEAD);
        cols.forEach((c, i) => cell(c.label, i, true, INK, this.y));
        this.y -= h;
      };
      this.need(40); header();
      for (const r of rows) {
        const cells = Array.isArray(r) ? r : r.cells, bold = !Array.isArray(r) && r.bold, color = (!Array.isArray(r) && r.color) || INK;
        const h = height(cells, bold);
        if (this.need(h)) header();
        cells.forEach((c, i) => cell(c, i, bold, color, this.y));
        this.y -= h;
        this.pdf.line(this.page, this.M, this.y, this.M + W, this.y, RULE, 0.4);
      }
      this.y -= 10;
    }
    finish(footer) {
      const n = this.pdf.pages.length;
      this.pdf.pages.forEach((p, i) => {
        const l = footer(i + 1, n);
        this.pdf.line(p, this.M, this.M - 6, p.w - this.M, this.M - 6, RULE, 0.5);
        this.pdf.text(p, this.M, this.M - 18, l[0], 7.5, false, MUTED);
        const r = l[1]; this.pdf.text(p, p.w - this.M - textWidth(r, 7.5, false), this.M - 18, r, 7.5, false, MUTED);
      });
      return this.pdf.bytes();
    }
  }

  // ---- Reading the embedded circuit back -----------------------------------------------------
  async function inflate(bytes) {
    if (typeof DecompressionStream !== 'function') throw new Error('this browser cannot read compressed PDF attachments');
    const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  // Returns the parsed JSON of the first embedded file that holds a circuit, or null.
  async function readEmbedded(buf) {
    const b = new Uint8Array(buf);
    let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192));
    if (!/^\s*%PDF-/.test(s.slice(0, 1024))) return null;
    const re = /\/Type\s*\/EmbeddedFile\b/g;
    let m;
    while ((m = re.exec(s))) {
      const objStart = s.lastIndexOf(' obj', m.index), st = s.indexOf('stream', m.index);
      if (st < 0) break;
      const dict = s.slice(objStart, st);
      if (/endobj/.test(dict)) continue;
      let a = st + 6; if (s[a] === '\r') a++; if (s[a] === '\n') a++;
      const lm = /\/Length\s+(\d+)(\s+\d+\s+R)?/.exec(dict);
      let e;
      if (lm && !lm[2]) e = a + +lm[1];
      else { e = s.indexOf('endstream', a); if (s[e - 1] === '\n') e--; if (s[e - 1] === '\r') e--; }
      let data = b.subarray(a, e);
      try {
        if (/\/FlateDecode/.test(dict)) data = await inflate(data);
        const o = JSON.parse(new TextDecoder().decode(data));
        if (o && (Array.isArray(o) || Array.isArray(o.elements))) return o;
      } catch (_) { /* not ours – try the next attachment */ }
    }
    return null;
  }

  G.VACPDF = { Pdf, Report, readEmbedded, textWidth, wrap };
})(typeof window !== 'undefined' ? window : globalThis);
