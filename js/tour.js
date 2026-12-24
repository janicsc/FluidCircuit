/* Quick tour through the interface. It can be skipped and replayed from Help.
 * app: what the files of the interface share, see js/app.js */
VAC.tour = function (app) {
  'use strict';
  const { $, dlg, closeMenus } = app;

  // ---- Quick tour (skippable, can be replayed from Help) ---------------------------------------------
  const TOUR_KEY = 'vacsim.tour';
  let tourOpened = false; // “Cycle & analysis” unfolded by the tour
  const TOUR = [
    ['#medium', 'Substance', 'Choose what flows through the circuit, such as air, water or R134a. Pressure and temperature decide whether it is calculated as a gas or a liquid; parts and units follow.'],
    ['#menus', 'Examples and files', 'Examples has ready-made circuits sorted by field: compressed air, hydraulics, cooling, vacuum, refrigeration. File has the results report (CSV, PDF) and save / load.'],
    ['#tools', '1 · Build', 'Pick a part (or type its key), then drag on the grid to place it. Parts connect where their ends meet.'],
    ['#side', '2 · Set values', 'Select a part to see its live values and change its parameters here. Nothing selected: temperature, state of the substance and notes of the circuit.'],
    ['#run', '3 · Simulate', 'Pause and Run (Space), Reset (Home) and the simulation speed: − and + change it in steps, a click on the number lists all speeds. Hover a part to see its pressures and flow; click a valve or pump to switch it.'],
    ['#cycle', '4 · Analyse', 'Edit cycle… scripts the valve and pump switching, Run cycle measures each step. Steady state and Compare variants answer “what if”.'],
    ['#scope', 'Scope', 'Gauges and sensors are plotted over time. Right-click an element to add it to or remove it from the scope.'],
  ];
  let tourI = -1;
  const PANEL_OF = { '#tools': 'tools', '#side': 'side', '#cycle': 'side', '#scope': 'scope' }; // hidden panels are shown for their step
  function placeTour() {
    const cyc = $('#cycle');
    app.panels.peek(PANEL_OF[TOUR[tourI][0]] || null);
    if (TOUR[tourI][0] === '#cycle' && !cyc.open) cyc.open = tourOpened = true;
    const [sel, title, text] = TOUR[tourI], el = $(sel);
    const r = el.getBoundingClientRect(), hl = $('#tour-hl'), card = $('#tour-card');
    Object.assign(hl.style, { left: r.left - 4 + 'px', top: r.top - 4 + 'px', width: r.width + 8 + 'px', height: r.height + 8 + 'px' });
    $('#tour-n').textContent = `Step ${tourI + 1} of ${TOUR.length}`;
    $('#tour-t').textContent = title; $('#tour-x').textContent = text;
    $('#tour-back').disabled = tourI === 0;
    $('#tour-next').textContent = tourI === TOUR.length - 1 ? 'Done' : 'Next';
    const cw = card.offsetWidth, ch = card.offsetHeight, vw = innerWidth, vh = innerHeight;
    let x = r.left, y = r.bottom + 12;
    if (y + ch > vh - 8) y = r.top - ch - 12;
    if (y < 8) { y = Math.max(8, Math.min(vh - ch - 8, r.top)); x = r.left - cw - 16 > 8 ? r.left - cw - 16 : r.right + 16; }
    card.style.left = Math.max(8, Math.min(vw - cw - 8, x)) + 'px'; card.style.top = Math.max(8, Math.min(vh - ch - 8, y)) + 'px';
  }
  function startTour() { if (dlg.open) dlg.close(); closeMenus(); tourI = 0; $('#tour').hidden = false; placeTour(); $('#tour-next').focus(); }
  function endTour() { tourI = -1; $('#tour').hidden = true; app.panels.peek(null); if (tourOpened) $('#cycle').open = tourOpened = false; try { localStorage.setItem(TOUR_KEY, '1'); } catch (_) { /* storage unavailable */ } }
  $('#tour-next').addEventListener('click', () => { if (tourI >= TOUR.length - 1) endTour(); else { tourI++; placeTour(); } });
  $('#tour-back').addEventListener('click', () => { if (tourI > 0) { tourI--; placeTour(); } });
  $('#tour-skip').addEventListener('click', endTour);
  document.addEventListener('keydown', ev => { if (tourI >= 0 && ev.key === 'Escape') { ev.stopPropagation(); endTour(); } }, true);
  addEventListener('resize', () => { if (tourI >= 0) placeTour(); });

  return { TOUR_KEY, get tourI() { return tourI; }, placeTour, startTour };
};
