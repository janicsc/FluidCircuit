// The browser that the interface tests run in: BROWSER=firefox or BROWSER=webkit, otherwise Chromium.
// WebKit is the engine of Safari, not Safari itself.
const pw = require('playwright');
const name = process.env.BROWSER || 'chromium';
if (!['chromium', 'firefox', 'webkit'].includes(name)) throw new Error(`BROWSER=${name}: use chromium, firefox or webkit`);
module.exports = { name, browserType: pw[name] };
