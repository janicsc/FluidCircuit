/* Share links: a whole circuit in about 40 to 330 characters behind the "#" of the address, nothing is stored online.
 *
 *   packCircuit(file) → '1…'      unpackCircuit('1…') → file   (same content as a circuit file, see circuitFile in app.js)
 *
 * How it gets short: every value is predicted from what usually stands there (adaptive arithmetic coding). The
 * predictions are learnt from CORPUS, defaults of part values come from PARTS, an end that touches another part is
 * stored as "same point". Values are kept exactly; running values such as the present temperature are left out.
 *
 * Links have to open for years. Everything in this file down to CORPUS is therefore FROZEN: any change, also to a
 * number in bit(), makes existing links unreadable (test/share-link.test.js holds old links). It needs no change when the
 * simulator gets new parts, values or other defaults: what PARTS does not know is added as text (extra).
 * For a better format write a second one, starting with '2', and keep reading this one.
 * Only + − × ÷ are used on fractions, because Math.exp and Math.log may differ between browsers.
 */
(function (G) {
  'use strict';
  const PARTS = [
    ['wire',2,[]],
    ['pipe',2,[['dmm',40],['lm',1],['K',0],['ends',true],['bend',0],['rough',0.0015]]],
    ['valve',2,[['dmm',40],['lmm',80],['K',0.5],['angle',false],['open',true]]],
    ['cvalve',2,[['spec','iso'],['C',0.5],['b',0.3],['Kv',0.1],['Cv',0.12],['K',0.9],['d',8],['deq',2],['inlet','round'],['shape','straight'],['pos',100],['open',true],['sw',true]]],
    ['needle',2,[['amax',1],['open',10]]],
    ['orifice',2,[['dia',2],['cd',0.86]]],
    ['rotary',2,[['S',10],['curve',''],['pult',0.002],['on',true]]],
    ['roots',2,[['S',70],['K0',40],['pon',15],['on',true]]],
    ['turbo',2,[['S',250],['K0',1000000000],['pcrit',5],['tup',120],['dmm',100],['on',true]]],
    ['diffusion',2,[['S',500],['K0',100000000],['pcrit',0.4],['tup',900],['dmm',100],['on',true]]],
    ['cryo',1,[['S',1500],['cap',200000],['pult',1e-10],['tup',3600],['on',true]]],
    ['ion',1,[['S',100],['pult',1e-11],['on',true]]],
    ['chamber',1,[['V',50],['A',8000],['mat','none'],['p0',1013]]],
    ['source',1,[['p',1013],['T',null]]],
    ['leak',1,[['QL',0.000001]]],
    ['mfc',1,[['sccm',1],['on',true]]],
    ['gauge',1,[['kind','pirani'],['fs',1000],['target',0],['tdir','any']]],
    ['lpump',2,[['kind','centrifugal'],['H0',30],['Qmax',40],['Qset',10],['prelief',6],['on',true]]],
    ['lflow',2,[]],
    ['ltemp',1,[['target',0],['tdir','any']]],
    ['lpart',2,[['P',300],['m',5],['mat','al'],['dch',6],['Lch',1],['K',3],['eps',0.02],['Rc',0],['hamb',0],['T0',20],['target',0],['tdir','any']]],
    ['compressor',2,[['disp',5],['rpm',2900],['c',3],['eta',60],['on',true]]],
    ['condenser',2,[['UA',25],['Tm',null],['dmm',6],['lm',8]]],
    ['evaporator',2,[['UA',20],['med','space'],['Tm',null],['T0',null],['C',20],['UAi',1.5],['load',0],['dmm',6],['lm',8]]],
    ['txv',2,[['dia',0.5],['sh',4],['band',6],['tau',20]]],
    ['receiver',1,[['V',0.3],['fill',150],['sep','liquid']]],
  ];
  const CORPUS = (
    'Ya8encbEa4g-1geHesKJSGqRML2QfH5IETCW96XZA_mc2to1AI8jchlwJ5xVHOdAcEa0oiQ8bc35srB4ngINvAiMkSmppqFjgjZCamhRijWBQg3UOowX-w9oohWRLZzCYj9uMXkXgRgZoykAtVzteE' +
    'uxRsC1vK-11_QoblrGAa5rkoNVS3fQwkpMPkGg30p9872344ekdnIxKCyCEkaFw0fjyNgKOOn6XT3ApGp0F6CuWra3b9LJRyaTfYBTrokSdghtCV0_ub_44Uay9lO_9lvwCUVYSYN4TiJXyxBerNOn' +
    'yOagwAnGuJUtUfLyWDKMdlXTCHb_qdGyA8GUow-4eU8D2XEAFPUKUe_sYOLwSuS5j1bJXYcjNSCB9DqWpCRpQVCK5vItcj77SvoF6jPDrp53SmMRk9FGi9oLH5XK5BN9CR6Z5ne35vtdDQ2tET4q4V' +
    'tgXOTZF5KjW0ICEMshfwcX7s7eJK9us7YYuT0nxU4M_leQcWmX5sZswfdIRLiIgu88GvbO6K6DlWORH-lgR-HaD3crPxp57gQd6KzB1lkd3sOPm-UVTqUcv88nm0IIC3_iNdnBcDKvUr9zJsZhaPfp' +
    'kNa-tj3VjGoPF369zE4ubELG4J106--RuFP3EAuGtTVe6DhZFSm2-HjIQDn1ngiSeeJI9i_1gPZIX1oYKUCNxeIt_G4swqg4x6UMttuJQ8FL7OT9DcLhv4Y_79jFkQgJyVt56Hh-Ocj9tCGyg4yhKf' +
    'tMzYb0UMeIPXmv_wDygqIdOnnVALltidXgUg-3vsWebUfeoDncmDZ8Tt8fRjT9mmH6COsQAYNmKDXlR2b7Blcf60oI3rko6ppiF13OfUTLexq63_HwOfna0lprUksxhbR5H4MvpZQf2nyXP7OcXVn4' +
    'avU_EbLOhdOj3JdIZmOXFhPNYhhC fZenulHGraCY8_CmgDhGl0lcEUrG7QbV4Wj2JEQz8HearIaauCTA3YTcv9FyO7v7zkl2cZgoX01UDfdhnXBj2bC_4aB8-RdlZiZasKBMW-9gxJpSa8nD1c3BT' +
    'RWPcrCfvYuypa9nWL0pbUx6GTiLda9W8MulIpZ2_GLH-Zb5YBNq5miCGg5PE12OhWSbXF7DJqPRh4_yKR_plIxWfcOU1APOy30tzqy6dCjvxWc_6NF15J249J3JtkSBBPvHBbK61ZN_tajRVcI6lrT' +
    'jI-Hhnrn0GfLE7Jk eqrr7n9eiaF5Ad3imhVElbpnhvzelJm_QBAkbj9C9sc2TfFWGXsntZC2mP7ngDUxAuLdoI9-GgNpOsqCdRe7lyrNy8SH_qnUy_6hKAxb2a3EgZ7JaYzlA_e6n3G9Snz1TP55p' +
    'nouqgxrLePyQ7niSZkIlAAHlYIayRye83SCWwt793v9rZhlKDO5phYAIB_5dJfqRylPzUnPVCnsxnkZ7lehAGsGNbmchJ6XUBpQJSHQYpHgBQnl3uilBMJMPUGgBFPxP2-7zkCegttRng_7aXD47us' +
    'Kkfrqc6WZozpNrGSajxeDFySQofuo35WcNi13PG2gQrihnIbdTK0zw-p_voGXRv7BY4g-bFsWXCLxQCDTNlHLV7NiAqi59iVuEw di4g4NvrBAaTCE4vv4M7jnGqGKQuR3a9TKmx1kbl3Q5zF_W08O' +
    'A5CUJ2KQoQUT0KcBTsPhCqSXSwA5HFSn7QvGqOVRusNbfk5DhXhGXA_91vbFOm_3T6NjDDxnA6rQzqgDAH2dwGs6wKtJu_zxA3aoEYxyuWl6CgH1IF1jpZ1-ZRpDPlgK15-4EwoWTEBcivBLzZnKRx' +
    'L9tzUuz7KSHwzGwXqvZRJ1YrckE ddcgJYDIL_N5AMXc9U2K-DJfGWDa8Orz2HgGLdhEDhkkqVy_p7BP1GOuQHyXPH2tYduJXTSr2nhnyazahrvz8eZFKaige_7-Bl81eJgfdshf5cF6d-BbQGUUbu' +
    'rxA1aComnvX-fZgU8tZqI-32u2jN5ZudPjzQ4Cg_NqAJeHtIubFDSlLEHwUQI6yFxYMo9KWUp0PvG9Z6pGfuOE4H7uxvk6a2ssnRe80bckbOPC0jNeDYjzLTp9dev4A04Grt4YagtyZ4w_ drjqb0S' +
    'pkyMZD9D-QeMsEAcsJOwdnIxVkUi1C-SysVE0B7TzrdtjLFJFm-i6hhjGPhAY6zGNw8qAbfv1SU-XhXhtxV9opWBQP6LMIyN6Yxp6hHUNStHCEYmw2rCdci7ygTveUC6DPlP9PzB4CgacibeIj_2MO' +
    'rZVByVEto6EhULJjL8sGOG4xoowXr6Ww8rIfmtfAW7aMdyd86wfKSYzfUw7BMoC0FsWeag ZqV-wHVDPP5dzXv7HNSK-dwS1ENO9pTRw7-aDq1QrbjLGibK8V44Ag2vLlMwI9lUUPBoJr1YbEizxVH' +
    'Aj8XETXTnNqrHqJ4vgNF0iPM2kC8AxxckOpxamLUkWg0bzPJaafrXuiX6PYEde6Oo9sCKq-LGQCtLSDypzQz_redDX0McL3ZaKhBKYwhB2jeC6Wj6X_tBbWIIa9POp0IIyLN1-EOpj-N3Qhe02-onb' +
    'g ZI1Gwvel_CZmgbmAbwrtoRg7mY6IZv4XcHZknKn6wK7cq1ANxq9ZOY_z10R9UK7sxHKchx5u4X1q1KOd1IxdTIpYF72H2ObDo2E18EX-FQoq18F4EVnGpB-pHSUe4Hux_fwYFMWjEUXTczwkFZZO' +
    'e6Zzp5UyRYHDWTqNRiiMsKNUAEVgBWntLQgdARMsep-HNiREB13bH02jYGVklCr70fsBxxsihDXqNNk_ V3LLSk8wc7ZvQMa5qndi--c13eDBF2DZYq_dF4RXiRnROfL55i2AbHpNXHUce_yXw1eE4' +
    'LB3WtH6yYU3Pgiqiy-jFpU6XUOn4kuRzh8CAUcwvPxHniB_YCbyI9LaoFXt3uv8b_t5YUQ_tNEdjVC593ObexIfvhtgodSNMrSLfbXJEtz7xg _4-nLToV_dJFNA9wnARHPKntgiYAGb10EkXL3IDx' +
    'IqdebQaKROBTW8EYWCTH8zCzLh2eBqkq2O8LVFBCirMMOZq5ny-zZyFUzHo9FekFLQbpV0uq3xxbwX2RuRA2tiKdktfsWT68Mx8FpZfqHp4ONOKzW3J5_WOITxQ6EXr4xnLDkE17UdeX_x1JT2yyKh' +
    'IIeLJ0bd1YJ_LGeEBAajZ1IvclkFMsyxTObwKWc0xvv-jdZRtSXS03RnKGYGU_-hdtOdTxim4l-KefMvEQOWehTVP4h_Yyk41ekqseasgZBcGzBJcGm8hDu_buegwsqsdV6nhI9-dJqr-tOCPttkqZ' +
    'Pxwg_U44stEqXRsVrKLiJW8hVGYHi2mdL7prqpnrtQh9NGL_NJqAd2gya5i41kI2EHEumGY5A-yGs2Ywa5mzJjM8jdg-HsQbhDKVrpDfEbj1brWyyKyTsE_Pac9_Nst2ZEVI-sN0cwKE-5I5TOe0_A' +
    ' 6-id-bA8P-UeGeXaLtrsduGL7_NXa31qGRg5bLI1zIr3EGDcCN_D7lK-Fc28Ljp5yQqx8UReg9P6k3M8iUA2LJ1el0Frj9xcclbdg5i5fr1sjuvqT-UKPW-k_ToVA5Cg4_csmJ_aEcyEgrsG0RGUN' +
    'HOwvD-ckB97jyphwuWjD_JvhntKuw39YGT4fpi4DTOR3grhhqmnbVbToy3Tgn7ZifyzCwFS6t692nb8NSap-b1WloI2Jskqd2ljwgRTJQ zWGApZ7oKv9Lo4aEQGD0b1UkK3qCGXnIfd-BeP4cI3bf' +
    '2UekA7ypJcMqLbPGv2XPGCHZR-HgCX9fsHJ8WfvkeHbbvcdWipOh9yek79dLd8fZVQ1JI10UhVPbMsXNQ3ZwMxqWhiNU-AgRrYfVmC5rEbtIOTPJBdBBjTm834oL-EOlJLw5QnUh80ido2cYEZfAf7' +
    '0cCv_iqnkmsxBUumI BVMGJ9WPmARFcc763BpQkBHx5_7MSmbxCHFVenm4y27B7_39Y36YsLBZaHGHYvjR3RdRa5aIrksiet8mPvOWmiodjFhtajNRgZitgf5nKF1fXwKlISMKMZVNBXFWJsONoQjh' +
    '_Pj6pq7EmYJNswHz0VA00vq2hPKr6caieRYkHXyf6nwnf2-WBvdBUb9mWdtRwpfIUgfdIg1T-SGBfXdlLbLK5RYy8ZIi0E0cd0hOg07tMStL7Z4_793Z_8QkjHV50s8anTeKjPPnn7B2O6OZOgF7kI' +
    'L6o5VX95iu0s4VfezWdECSpXc-2GgiLHEv6K8aRs3sZuv-pC6OwdOoJwsvyEpORnP4gwn5E2XaYw7moUCnpDDdp9K9pAxYEjVI1l9pYK1T8z6kDdjtXCnOH7zI72Q7U3H4iHbfR2WgX0550NMTugY7' +
    'N85e3ufV-BPnavVE0oCRVbYJgQ_7 vheyOnw2h0d_iUG1MsNZPkp4-u-JOLaVd0Bl4xsb3eZ940lqavtgdfMgkbtaHsaHnoZR55Auto_p7lULI45fTiXEf_nandeJ5IbAcqiCFJNf2FtdUNUup8hG4' +
    '-v_RAtJXq6PBkh7qlenGZe7JYNz0GRkuTHZUyT4m-CV-TSDANcLCaXxod0lQQkXwy4VpYMSpEuYx_M9Y1X-pao4WtKjkUkJF16dTrKeuzffIuLe0JIIE5MPDA F0Rtql7gxuR7ZbWuulV-Brysht15' +
    '-2moCRXjTHMZyZp9wf-roeRv5YR4epiQw1vErqXevCK0CjdkzyPuQX5jHgcArSXopyPAyqVuXbOl-j_NlbSMEF9oyPqouNFXiwgvYU-wICYnEl-Nkmdu8m2Vn4dz5pM_KYhNB8LnNOtGql1yjDA-QQ' +
    'hmU7VoatR1V4CGXFQKfQ051kbAklmvuUhGEWVX');

  const TYPE = Object.fromEntries(PARTS.map((p, i) => [p[0], i])), OTHER = 63; // OTHER: part type unknown to PARTS
  const GRID = 16, MAX_PARTS = 2000, MAX_TEXT = 100000, MAX_LINK = 50000;
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const tooLarge = () => new Error('the circuit is too large for a link');

  // Encoder and decoder in one: each method takes the value when writing and undefined when reading, and returns it.
  class Coder {
    constructor(model, input) {
      this.model = model; this.input = input; this.pos = 0; this.out = [];
      this.lo = 0; this.hi = 0xffffffff; this.x = 0; this.chars = 0;
      if (input) for (let i = 0; i < 4; i++) this.x = (this.x * 256 + this.next()) >>> 0;
    }
    next() {
      if (this.pos > this.input.length + 8) throw new Error('the link is incomplete');
      return this.input[this.pos++] || 0;
    }
    bit(ctxs, b) {
      let s = 0, w = 0;
      const seen = [];
      for (let i = 0; i < ctxs.length; i++) {
        let q = this.model.get(ctxs[i]);
        if (!q) this.model.set(ctxs[i], q = [0, 0]);
        const n = q[0] + q[1], c = (n + 0.01) * (i + 1) / (Math.min(q[0], q[1]) + 0.15);
        s += c * (q[1] + 0.08) / (n + 0.16); w += c;
        seen.push(q);
      }
      const p = Math.min(0.9995, Math.max(0.0005, s / w)), mid = this.lo + Math.floor((this.hi - this.lo) * (1 - p));
      if (this.input) b = this.x > mid ? 1 : 0;
      if (b) this.lo = mid + 1; else this.hi = mid;
      while (((this.lo ^ this.hi) >>> 24) === 0) {
        if (this.input) this.x = ((this.x << 8) | this.next()) >>> 0; else this.out.push(this.hi >>> 24);
        this.lo = (this.lo << 8) >>> 0; this.hi = ((this.hi << 8) | 255) >>> 0;
      }
      for (const q of seen) { q[b]++; if (q[1 - b] > 2) q[1 - b] = (q[1 - b] + 1) / 2; }
      return b;
    }
    // n-bit symbol; contexts from general to specific
    sym(ctxs, n, v) {
      let node = 1;
      for (let k = n - 1; k >= 0; k--) node = node * 2 + this.bit(ctxs.map(c => c + '/' + node), v === undefined ? 0 : (v >> k) & 1);
      return node - (1 << n);
    }
    // whole number: count of digits, then the binary digits
    int(c, v) {
      const z = v === undefined ? 0 : (v < 0 ? -2 * v - 1 : 2 * v) + 1;
      if (z >= 2 ** 30) throw tooLarge();
      const n = this.sym([c + '#n'], 5, v === undefined ? undefined : 31 - Math.clz32(z));
      if (n > 29) throw new Error('the link is damaged');
      let r = 1;
      for (let k = n - 1; k >= 0; k--) r = r * 2 + this.bit([c + '#' + n + ',' + (n - k < 4 ? r : 'x' + k)], (z >> k) & 1);
      r--;
      return r & 1 ? -(r + 1) / 2 : r / 2;
    }
    str(c, v) {
      const bytes = v === undefined ? null : [...new TextEncoder().encode(v.replace(/\0/g, '')), 0], got = [];
      for (let h = '', i = 0; ; i++) {
        if (++this.chars > MAX_TEXT) throw tooLarge();
        const b = this.sym([c + 0, 't2' + h.slice(-2), c + 1 + h.slice(-1), 't4' + h.slice(-4), c + 2 + h.slice(-2), c + 3 + h.slice(-3), c + 5 + h], 8, bytes ? bytes[i] : undefined);
        if (!b) return new TextDecoder().decode(new Uint8Array(got));
        got.push(b); h = (h + String.fromCharCode(b)).slice(-5);
      }
    }
    // the shortest bytes that lie between lo and hi
    finish() {
      for (let k = 1; k <= 4; k++) {
        const s = 32 - 8 * k, v = ((this.hi >>> s) << s) >>> 0;
        if (v >= this.lo) { for (let j = 0; j < k; j++) this.out.push((v >>> (24 - 8 * j)) & 255); break; }
      }
      return this.out;
    }
  }

  // Ids are replaced by the position in the parts list; text of a cycle step refers to them by {id: …}
  const mapIds = (o, f) => JSON.parse(JSON.stringify(o), (k, v) => (k === 'id' ? f(v) : v));

  // Writes the circuit o, or reads one if o is undefined
  function circuit(C, o) {
    const w = !!o, put = f => (w ? f() : undefined), els = w ? o.elements : [];
    const d = { v: 3, app: 'vacsim' }, ends = [], ids = new Map(), extra = {};
    d.sub = C.str('sub', put(() => o.sub || 'air'));
    d.sel = C.str('sel', put(() => o.sel || 'auto'));
    d.custom = JSON.parse(C.str('custom', put(() => JSON.stringify(o.custom || null))));
    d.Tamb = +C.str('n:Tamb', put(() => String(o.Tamb == null ? 20 : o.Tamb)));
    const n = C.int('count', put(() => els.length));
    if (n < 0 || n > MAX_PARTS) throw tooLarge();
    const touch = q => { const i = ends.findIndex(a => a[0] === q[0] && a[1] === q[1]); if (i >= 0) ends.splice(i, 1); ends.push(q); };
    let t1 = '', t2 = '';
    for (let i = 0; i < n; i++) {
      const src = els[i], more = {}, e = {};
      if (w) ids.set(src.id, i + 1);
      const ti = C.sym(['type', 'type1' + t1, 'type2' + t2 + t1], 6, put(() => (own(TYPE, src.t) ? TYPE[src.t] : OTHER)));
      if (ti !== OTHER && !PARTS[ti]) throw new Error('the link is damaged');
      const [t, terminals, params] = PARTS[ti] || ['', 2, []];
      if (w && ti === OTHER) more.t = src.t;
      e.id = i + 1; e.t = t; t2 = t1; t1 = t;
      // position on the grid; a point off the grid goes to more
      const g = w ? ['x1', 'y1', 'x2', 'y2'].map(k => { const v = Math.round(src[k] / GRID); if (v * GRID !== src[k]) more[k] = src[k]; return v; }) : [];
      const at = w ? ends.findIndex(a => a[0] === g[0] && a[1] === g[1]) : 0;
      const ref = C.int('same', put(() => (at < 0 ? 0 : ends.length - at))), last = ends[ends.length - 1] || [0, 0];
      const a = ref ? ends[ends.length - ref] : [last[0] + C.int('dx', put(() => g[0] - last[0])), last[1] + C.int('dy', put(() => g[1] - last[1]))];
      if (!a) throw new Error('the link is damaged');
      touch(a);
      const dx = g[2] - g[0], dy = g[3] - g[1];
      const dir = C.sym(['dir', 'dir' + t], 3, put(() => (dy === 0 && dx > 0 ? 0 : dy === 0 && dx < 0 ? 1 : dx === 0 && dy > 0 ? 2 : dx === 0 && dy < 0 ? 3 : 4)));
      let vx, vy;
      if (dir < 4) { const l = C.int('len' + t, put(() => Math.abs(dx + dy))); vx = [l, -l, 0, 0][dir]; vy = [0, 0, l, -l][dir]; }
      else { vx = C.int('vx', put(() => dx)); vy = C.int('vy', put(() => dy)); }
      const b = [a[0] + vx, a[1] + vy];
      if (terminals !== 1) touch(b);
      Object.assign(e, { x1: a[0] * GRID, y1: a[1] * GRID, x2: b[0] * GRID, y2: b[1] * GRID });
      // values: 0 default, 1 none, 2 number, 3 text, 4 yes, 5 no, 6 null
      for (const [k, def] of params) {
        const v = w ? src[k] : undefined;
        const kind = C.sym(['kind' + t + '.' + k], 3, put(() => (v === undefined ? 1 : v === def ? 0 : typeof v === 'number' ? 2 : typeof v === 'string' ? 3 : v === true ? 4 : v === false ? 5 : 6)));
        if (kind === 0) e[k] = def;
        else if (kind === 2) e[k] = +C.str('n:' + k, put(() => String(v)));
        else if (kind === 3) e[k] = C.str('s:' + k, put(() => v));
        else if (kind > 3) e[k] = [true, false, null][kind - 4];
      }
      const name = C.str('name', put(() => src.name || '')), part = C.str('part', put(() => src.part || ''));
      if (name) e.name = name;
      if (part) e.part = part;
      if (w) {
        const known = new Set(['id', 't', 'x1', 'y1', 'x2', 'y2', 'name', 'part', 'warn', 'wait', ...params.map(p => p[0]), ...Object.keys((G.VAC.TYPES[src.t] || {}).state || {})]);
        for (const k in src) if (!known.has(k) && k[0] !== '_' && src[k] !== undefined) more[k] = src[k];
        if (Object.keys(more).length) extra[i] = more;
      } else els.push(e);
    }
    d.elements = els;
    const cyc = C.str('cycle', put(() => (o.cycle && o.cycle.steps.length ? JSON.stringify(mapIds(o.cycle, v => ids.get(v) || 0)) : '')));
    d.cycle = cyc ? JSON.parse(cyc) : { steps: [] };
    const tr = C.str('traces', put(() => (o.traces || []).map(v => ids.get(v)).filter(Boolean).join()));
    d.traces = tr ? tr.split(',').map(Number) : [];
    d.notes = C.str('notes', put(() => o.notes || ''));
    const ex = C.str('extra', put(() => (Object.keys(extra).length ? JSON.stringify(extra) : '')));
    if (!w && ex) {
      const x = JSON.parse(ex);
      els.forEach((e, i) => { if (own(x, i)) for (const k in x[i]) if (k !== '__proto__') e[k] = x[i][k]; });
    }
    return d;
  }

  const toText = a => { let s = ''; for (const b of a) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const toBytes = s => Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  // CRC-16: a mistyped or cut link is refused instead of opening with a wrong value
  function crc(a) {
    let c = 0xffff;
    for (const b of a) { c ^= b << 8; for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff; }
    return c;
  }

  let learnt = null;
  function model() {
    if (!learnt) { learnt = new Map(); if (CORPUS) for (const s of CORPUS.split(' ')) circuit(new Coder(learnt, toBytes(s))); }
    const m = new Map();
    for (const [k, q] of learnt) m.set(k, [q[0], q[1]]);
    return m;
  }
  function packCircuit(o) {
    const C = new Coder(model());
    circuit(C, o);
    const a = C.finish(), c = crc(a), s = '1' + toText([...a, c >> 8, c & 255]);
    if (s.length > MAX_LINK) throw tooLarge();
    return s;
  }
  function unpackCircuit(s) {
    if (/^[2-9]/.test(s)) throw new Error('it was made with a newer version of FluidCircuit; reload the page and try again');
    if (!/^1[\w-]{4,}$/.test(s) || s.length > MAX_LINK) throw new Error('the link is incomplete or damaged');
    let a;
    try { a = toBytes(s.slice(1)); } catch (_) { throw new Error('the link is incomplete or damaged'); }
    const [h, l] = a.splice(-2);
    if (crc(a) !== (h << 8 | l)) throw new Error('the link is incomplete or damaged');
    return circuit(new Coder(model(), a));
  }

  Object.assign(G.VAC, { packCircuit, unpackCircuit });
})(typeof window !== 'undefined' ? window : globalThis);
