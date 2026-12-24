/* Circuits from outside: files, text, links and examples.
 * app: what the files of the interface share, see js/app.js */
VAC.files = function (app) {
  'use strict';
  const { esc, sim, serialize, medium, undo, goBack, replaceCircuit, VIEW, scope, toggleTrace, setMode, dlg, toastEl, toast, showText, exampleSpeed } = app;

  // ---- Files ------------------------------------------------------------------------------------
  // substance and temperature of a saved circuit of any version
  function mediumOf(o) {
    if ((o.fluid || o.fluidKey) === 'water40' && !o.sub && (o.domain || 'liquid') === 'liquid') toast('The properties of water now follow the temperatures in the circuit instead of the fixed choice “40 °C”');
    const m = VAC.docSubstance(o, o.elements);
    return { sub: m.sub, sel: m.sel, custom: m.custom, Tamb: o.Tamb ?? 20 };
  }
  // the current circuit as a self-contained file (also embedded in the PDF report)
  const circuitFile = () => ({ v: 3, app: 'vacsim', project: app.curProject || undefined, ...medium(),
    notes: app.notes, cycle: sim.cycle || null, traces: scope.traces.map(t => t.id), elements: JSON.parse(serialize(sim.elements)) });
  // list of values of a file that could not be used
  function fixedHtml(fixed) {
    const max = 12;
    return `<div class="fixed"><p class="w">⚠ Some content could not be used. Invalid values were replaced by default values – please check:</p><ul>${fixed.slice(0, max).map(x => `<li>${esc(x)}</li>`).join('')}${fixed.length > max ? `<li>and ${fixed.length - max} more</li>` : ''}</ul></div>`;
  }
  // load a circuit file (text export, JSON file or the attachment of a PDF report); throws if it is not one
  // returns what had to be replaced or left out
  function importCircuit(file) {
    const { doc, fixed } = VAC.cleanCircuit(file);
    replaceCircuit({ ...doc, ...mediumOf(doc) });
    if (!doc.traces) for (const e of sim.elements) if (VIEW[e.t].scope === sim.domain) toggleTrace(e);
    return fixed;
  }
  const showFixed = fixed => { if (fixed.length) showText('Circuit opened with changes', fixedHtml(fixed)); };
  // a .json/.txt file or a PDF report made by this tool
  async function readCircuitFile(f) {
    const buf = await f.arrayBuffer(), head = new TextDecoder().decode(new Uint8Array(buf, 0, Math.min(8, buf.byteLength)));
    if (head.startsWith('%PDF')) {
      const o = await VACPDF.readEmbedded(buf);
      if (!o) throw new Error('this PDF holds no circuit – only reports made with this tool (File › Download PDF report) can be opened');
      return o;
    }
    return JSON.parse(new TextDecoder().decode(buf));
  }
  function openFile() {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.pdf,.json,.txt,application/pdf,application/json';
    inp.hidden = true; document.body.appendChild(inp); // outside the page Safari may drop it while the file is being chosen
    inp.onchange = () => { const f = inp.files[0]; inp.remove(); if (f) loadFile(f); };
    inp.oncancel = () => inp.remove();
    inp.click();
  }
  function loadFile(f) {
    return readCircuitFile(f).then(o => { const fixed = importCircuit(o); toast(`Opened “${f.name}”`); showFixed(fixed); }).catch(err => showText('Could not open the file', `<p class="desc">${esc(f.name)}: ${esc(err.message)}</p>`));
  }
  function openExport() {
    dlg.className = 'wide';
    const data = JSON.stringify(circuitFile());
    dlg.innerHTML = `<form method="dialog"><h3>Circuit as text</h3><p class="desc">Copy this text to save the circuit, or paste a saved circuit and press Load.</p>
      <textarea id="x-t" spellcheck="false" aria-label="Circuit JSON"></textarea>
      <p class="desc"><label>Or open a file (JSON, or a PDF report made with this tool): <input type="file" id="x-f" accept=".json,.txt,.pdf,application/json,application/pdf"></label></p>
      <p class="desc" id="x-m"></p>
      <menu><button type="button" id="x-copy">Copy</button><button type="button" id="x-load">Load</button><button value="ok" class="primary">Close</button></menu></form>`;
    const ta = dlg.querySelector('#x-t');
    ta.value = data;
    const msg = dlg.querySelector('#x-m');
    dlg.querySelector('#x-copy').onclick = () => navigator.clipboard.writeText(ta.value).then(() => { msg.textContent = 'Copied.'; }, () => { ta.select(); msg.textContent = 'Copy blocked – the text is selected, press Ctrl+C.'; });
    const doLoad = o => {
      try { const fixed = importCircuit(o); dlg.close(); showFixed(fixed); } catch (err) { msg.textContent = 'Could not read this circuit: ' + err.message; }
    };
    dlg.querySelector('#x-load').onclick = () => { let o; try { o = JSON.parse(ta.value); } catch (err) { msg.textContent = 'Could not read this circuit: ' + err.message; return; } doLoad(o); };
    dlg.querySelector('#x-f').onchange = ev => {
      const f = ev.target.files[0];
      if (f) readCircuitFile(f).then(o => { ta.value = JSON.stringify(o); doLoad(o); }, err => { msg.textContent = 'Could not read this file: ' + err.message; });
    };
    dlg.showModal();
  }

  function loadExample(ex) {
    const own = sim.elements.length && !app.isStored();
    toastEl.classList.remove('show'); // e.g. “Undo” of the circuit that is replaced now
    if (own) toast('Example opened instead of your circuit', ['Undo', undo]);
    const elements = JSON.parse(JSON.stringify(ex.els)).map((e, i) => ({ ...e, id: i + 1 }));
    exampleSpeed(ex.speed);
    replaceCircuit({ sub: ex.sub || 'air', sel: 'auto', custom: null, Tamb: ex.Tamb ?? 20, elements, notes: ex.name + ' — ' + ex.notes,
      cycle: ex.cycle && VAC.cycleFromNames(ex.cycle, elements), traces: (ex.scope || []).map(nm => (elements.find(e => e.name === nm) || {}).id) });
    setMode('select');
  }

  // ---- Sharing by link: the circuit is packed into the part of the address after "#" (js/share-link.js) -----
  const LINK = /^#\d/;
  function openShare() {
    if (window.claude || !/^https?:$/.test(location.protocol)) {
      showText('Share link', '<p class="desc">Links work only where FluidCircuit runs on its own web address. From here, send the circuit as a file: File › Download PDF report or File › Save / load as text.</p>');
      return;
    }
    const { project, ...file } = circuitFile(), base = location.href.split('#')[0] + '#'; // the project name stays private
    const make = withNotes => base + VAC.packCircuit(withNotes ? file : { ...file, notes: '' });
    let url, full;
    try { url = make(false); } catch (err) { showText('Share link', `<p class="desc">No link possible: ${esc(err.message)}. Send it as a file instead: File › Download PDF report or File › Save / load as text.</p>`); return; }
    if (app.notes) try { full = make(true); } catch (_) { /* the notes are too long: offered without them */ }
    showText('Share link', `<p class="desc">The link contains the circuit as it is now, with its values and names. Nothing is stored online, so later changes need a new link. Anyone with the link can open it.</p>
      <textarea id="ln-t" readonly spellcheck="false" aria-label="Link to this circuit"></textarea>
      ${full ? `<p class="desc"><label><input type="checkbox" id="ln-n"> Include the notes (${full.length - url.length} characters longer)</label></p>` : ''}
      <p class="desc" id="ln-m" role="status"></p>`, true);
    const ta = dlg.querySelector('#ln-t'), msg = dlg.querySelector('#ln-m'), box = dlg.querySelector('#ln-n'), b = document.createElement('button');
    const show = () => { ta.value = box && box.checked ? full : url; msg.textContent = `${ta.value.length} characters`; };
    if (box) box.onchange = show;
    show();
    b.type = 'button'; b.id = 'ln-copy'; b.textContent = 'Copy link';
    b.onclick = () => navigator.clipboard.writeText(ta.value).then(() => { msg.textContent = 'Copied.'; }, () => { ta.select(); msg.textContent = 'Copy blocked – the link is selected, press Ctrl+C.'; });
    dlg.querySelector('menu').prepend(b); b.focus();
  }
  // Opens the circuit of a share link. The circuit on screen is kept as a project first, unless it is stored already.
  function openLink() {
    if (!LINK.test(location.hash)) return;
    if (dlg.open) dlg.close();
    let o;
    try { o = VAC.unpackCircuit(location.hash.slice(1)); }
    catch (err) { showText('Could not open the link', `<p class="desc">${esc(err.message)}. If this happens again, ask the sender for a new link or for the circuit as a file.</p>`); return; }
    try { VAC.cleanCircuit(o); } catch (err) { showText('Could not open the link', `<p class="desc">${esc(err.message)}</p>`); return; }
    const own = sim.elements.length && !app.isStored(), name = own ? app.keepAsProject(`${app.curProject || 'My circuit'} (before opening a link)`, app.fullState()) : '';
    if (own && !name) {
      showText('Link not opened', '<p class="desc">Your current circuit could not be kept because the browser storage is full or blocked. Save it with File › Save / load as text, clear the circuit with File › New, then open the link again.</p>');
      return;
    }
    const fixed = importCircuit(o);
    app.curProject = ''; // saving must not overwrite a project of the receiver
    history.replaceState(null, '', location.href.split('#')[0]); // a reload continues with the circuit as edited since
    if (own) toast(`Opened the shared circuit. Yours is kept as project “${name}”`, ['Go back', goBack()]);
    else toast('Opened the shared circuit');
    showFixed(fixed);
  }

  return { mediumOf, circuitFile, fixedHtml, openFile, loadFile, openExport, loadExample, openShare, openLink };
};
