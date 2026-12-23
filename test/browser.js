// The browser that the interface tests run in: BROWSER=firefox or BROWSER=webkit, otherwise Chromium.
// WebKit is the engine of Safari, not Safari itself.
const pw = require('playwright');
const name = process.env.BROWSER || 'chromium';
if (!['chromium', 'firefox', 'webkit'].includes(name)) throw new Error(`BROWSER=${name}: use chromium, firefox or webkit`);
// Firefox reports a font as failed when a reload interrupts its download (NS_BINDING_ABORTED). A font that is missing has another status.
const interrupted = text => /downloadable font: download failed .*status=2152398850\b/.test(text);
module.exports = { name, browserType: pw[name], interrupted };
