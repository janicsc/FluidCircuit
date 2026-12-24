/* Parts library: built-in and own parts.
 * app: what the files of the interface share, see js/app.js */
VAC.library = function (app) {
  'use strict';
  const { TYPES } = VAC;
  const { esc, sim, ALL_PRESETS, fits, typeName, changed, setMode, dlg, openEdit, toast, download } = app;

  // ---- Parts library ------------------------------------------------------------------------
  const PARTS_KEY = 'vacsim.parts';
  let myParts = [];
  // checked like a file; parts saved by the two-mode version are turned into the shared part types
  // read again before every change, because another tab may have changed the list
  const readParts = () => { try { return VAC.cleanParts(JSON.parse(localStorage.getItem(PARTS_KEY) || '[]')).parts; } catch (_) { return myParts; } };
  myParts = readParts();
  const changeParts = fn => { myParts = fn(readParts()); try { localStorage.setItem(PARTS_KEY, JSON.stringify(myParts)); } catch (_) { /* storage unavailable */ } };
  // parts that work with the present state (for an element: parts of its type)
  const sameBlock = (a, b) => a === b || (VAC.isValve({ t: a }) && VAC.isValve({ t: b }));
  const libFor = t => myParts.map(p => Object.assign({ mine: true, cat: 'My parts' }, p)).concat(VAC_CATALOG).filter(p => ((!t || sameBlock(p.t, t)) && fits(p.t, p.p)) && (!p.ph || p.ph === sim.domain));
  const libPresets = new Map();
  function partPreset(part) {
    const id = 'lib:' + part.id;
    const pr = { id, t: part.t, label: part.name, p: Object.assign({}, part.p, { part: part.name }) };
    libPresets.set(id, pr);
    return pr;
  }
  function partParams(e) {
    const p = {};
    for (const q of TYPES[e.t].params) p[q.k] = e[q.k];
    if (e.name) p.name = e.name;
    return p;
  }
  function saveAsPart(e, nm) {
    const name = String(nm || '').trim();
    if (!name) return false;
    changeParts(l => [{ id: 'my' + Date.now(), t: e.t, name, p: partParams(e), note: 'Saved by you.' }, ...l.filter(p => !(p.name === name && p.t === e.t))]);
    e.part = name; app.dirty = true;
    toast(`Saved “${name}” to My parts`);
    return true;
  }
  // for searching: KF25 is found as DN25 too, spaces do not matter
  const searchText = x => x.toLowerCase().replace(/×/g, 'x').replace(/\bkf(\d+)/g, '$& dn$1').replace(/\s+/g, '');
  // the words of a search in any order: “water cooling” finds “cooling water”
  const matches = (text, q) => { const t = searchText(text); return t.includes(searchText(q)) || (/\s/.test(q.trim()) && q.trim().split(/[\s-]+/).every(w => t.includes(searchText(w)))); };
  const findOf = p => (ALL_PRESETS.find(x => x.t === p.t && x.find) || {}).find || ''; // other names of the part type
  const partType = p => typeName({ t: p.t, sw: p.p.sw });
  // forEl: apply the chosen part to this element; otherwise arm placement
  function openLibrary(forEl) {
    dlg.className = 'wide';
    const tFilter = forEl ? forEl.t : null;
    dlg.innerHTML = `<form method="dialog"><h3>Parts library${forEl ? ' – ' + esc(typeName(forEl)) : ''}</h3>
      <p class="desc">Built-in parts carry <b>typical</b> values – replace them with datasheet values and save them under “My parts” (stored in this browser; export to share).</p>
      <input type="search" id="lib-q" placeholder="Search…" aria-label="Search parts">
      <div id="lib-list" class="lib"></div>
      <menu><button type="button" id="lib-exp">Export my parts</button><label class="btn">Import<input type="file" id="lib-imp" accept=".json,application/json" hidden></label><button value="ok" class="primary">Close</button></menu></form>`;
    const list = dlg.querySelector('#lib-list');
    const draw = () => {
      const q = dlg.querySelector('#lib-q').value.trim();
      const parts = libFor(tFilter).filter(p => !q || matches(p.name + ' ' + p.cat + ' ' + partType(p), q) || matches(findOf(p), q));
      const cats = [...new Set(parts.map(p => p.cat))];
      list.innerHTML = cats.map(c => `<h4>${esc(c)}</h4>` + parts.filter(p => p.cat === c).map(p =>
        `<div class="it"><button type="button" data-id="${esc(p.id)}" title="${esc(p.note || '')}"><span>${esc(p.name)}</span><small>${esc(partType(p))}${p.note ? ' · ' + esc(p.note) : ''}</small></button>${p.mine ? `<button type="button" class="del" data-del="${esc(p.id)}" title="Delete this part" aria-label="Delete ${esc(p.name)}">×</button>` : ''}</div>`).join('')).join('') ||
        '<p class="desc">No matching parts.</p>';
    };
    draw();
    dlg.querySelector('#lib-q').addEventListener('input', draw);
    list.addEventListener('click', ev => {
      const del = ev.target.closest('[data-del]');
      if (del) {
        const i = myParts.findIndex(p => p.id === del.dataset.del), gone = myParts[i];
        changeParts(l => l.filter(p => p.id !== gone.id)); draw();
        toast(`Deleted “${gone.name}”`, ['Undo', () => { changeParts(l => l.toSpliced(i, 0, gone)); if (dlg.open && dlg.querySelector('#lib-list')) draw(); }]);
        return;
      }
      const b = ev.target.closest('[data-id]');
      if (!b) return;
      const part = libFor(tFilter).find(p => p.id === b.dataset.id);
      if (!part) return;
      dlg.close();
      if (forEl) { VAC.applyPart(forEl, part); changed(); openEdit(forEl); }
      else setMode(partPreset(part).id);
    });
    dlg.querySelector('#lib-exp').onclick = () => download('my-parts.json', JSON.stringify(myParts, null, 1));
    dlg.querySelector('#lib-imp').onchange = ev => {
      const f = ev.target.files[0];
      if (f) f.text().then(t => {
        try {
          const { parts, fixed } = VAC.cleanParts(JSON.parse(t));
          for (const p of parts) p.id = p.id || 'my' + Math.random().toString(36).slice(2);
          changeParts(l => [...l, ...parts.filter(p => !l.some(x => x.id === p.id))]); draw();
          if (fixed.length) list.insertAdjacentHTML('afterbegin', app.fixedHtml(fixed));
        } catch (err) { list.insertAdjacentHTML('afterbegin', `<p class="w">Could not read the file: ${esc(err.message)}</p>`); }
      });
    };
    if (!dlg.open) dlg.showModal();
    dlg.querySelector('#lib-q').focus();
  }

  return { libFor, libPresets, partPreset, saveAsPart, matches, openLibrary };
};
