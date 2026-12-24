/* Colours of circuit, scope and charts. */
(function (G) {
  'use strict';
  // one set for the light and one for the dark system setting; screen is --screen in style.css. The PDF report always uses LIGHT.
  const DARK = {
    screen: '#101a1e', plate: 'rgba(16,26,30,.85)', grid: '#26343a', ink: '#e8eef4', body: '#c9d2dc', label: '#9aa6b4', off: '#68727e',
    warn: '#ff6b5b', note: '#ffb38a', leak: '#ff9b7a', channel: '#cfe8ff', acc: '#46c8ff', dot: '#ffd23f', sel: 'rgba(70,200,255,.35)', hov: 'rgba(255,255,255,.12)',
    lcd: '#1a1405', lcdLine: '#5c4a12', lcdInk: '#ffc94a', lcdDim: '#a08440', timer: '#06121a', timerLine: '#1b5a78', timerInk: '#46c8ff', timerDim: '#7fa8bd',
    axis: '#93a4a8', rule: '#223037', frame: '#33454c', cross: '#ffffff55', area: 'rgba(70,200,255,.09)',
    traces: ['#ffc94a', '#46c8ff', '#ff6b9a', '#7cf29c', '#c99bff', '#ff9b4a'], light: () => 58, cvd: [60, 75],
  };
  const LIGHT = {
    screen: '#ffffff', plate: 'rgba(255,255,255,.88)', grid: '#d3dad9', ink: '#1c2528', body: '#3f4b50', label: '#4f5c61', off: '#8b979b',
    warn: '#b3261e', note: '#a8430f', leak: '#b8431a', channel: '#2f4a5c', acc: '#0a6fb8', dot: '#1c2528', sel: 'rgba(10,111,184,.25)', hov: 'rgba(28,37,40,.1)',
    lcd: '#fff4d1', lcdLine: '#d2ab4c', lcdInk: '#6b4600', lcdDim: '#8a6a2a', timer: '#e8f4fb', timerLine: '#8fbdd8', timerInk: '#0a5f9e', timerDim: '#456a80',
    axis: '#4f5c61', rule: '#e1e6e5', frame: '#b3bcba', cross: '#1c252866', area: 'rgba(10,111,184,.08)',
    traces: ['#946200', '#0a6fb8', '#c2255c', '#1c7c3a', '#7a3fc4', '#cc4408'], light: h => lightOf[Math.round(h)], cvd: [25, 50],
  };
  // yellow, green and cyan are bright: on white every hue is darkened until it reaches a contrast of 3.2 : 1
  const lightOf = Array.from({ length: 361 }, (_, h) => {
    const lin = v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    for (let l = 52; ; l--) {
      const a = 0.85 * Math.min(l, 100 - l) / 100, ch = n => { const k = (n + h / 30) % 12; return lin(l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); };
      if (1.05 / (0.2126 * ch(0) + 0.7152 * ch(8) + 0.0722 * ch(4) + 0.05) >= 3.2) return l;
    }
  });
  G.VAC.COLOURS = { DARK, LIGHT };
})(window);
