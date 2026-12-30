// =============================================================================
// snaps.js — takes the screenshots shown in the README (docs/screenshots/*.png).
//
// Run it with Electron from the project folder:
//     npx electron tools/snaps.js            all screenshots
//     npx electron tools/snaps.js tickets    only the ones whose name contains "tickets"
//
// It opens the simulator in a hidden window with its own empty profile (your saved
// progress is not touched), walks through the list below and saves one picture per step.
// Each step is a piece of JavaScript that runs inside the simulator, exactly as if
// somebody had clicked there.
// =============================================================================
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), os = require('os'), path = require('path');

const root = path.join(__dirname, '..');
// Two optional settings, for pictures that will be zoomed into (a video, a poster):
//     SNAPS_SCALE=2   twice as many pixels (2880x1800), the same layout
//     SNAPS_OUT=dir   save somewhere else than docs/screenshots
const scale = Math.max(1, Math.min(3, Number(process.env.SNAPS_SCALE) || 1));
const out = process.env.SNAPS_OUT ? path.resolve(process.env.SNAPS_OUT) : path.join(root, 'docs', 'screenshots');
const only = process.argv.slice(2).filter(a => !a.startsWith('-') && !a.endsWith('snaps.js'));
const W = 1440, H = 900;

// Helpers every step can use (they are defined inside the page before the first step):
//   sleep(ms)            wait
//   only(app)            close every window, then open this app
//   click(css, text)     click the first element matching css (and containing text, if given)
//   type(css, text)      put text into an input and press Enter
//   dbl(css, text)       double-click, and menu(css, text) right-click, the same way
//   quiet()              take the pop-up notes in the corner away
const HELPERS = `
  window.mouse = (kind, css, text) => { const e = find(css, text); if (!e) throw new Error('nothing to ' + kind + ': ' + css + ' ' + (text || '')); const r = e.getBoundingClientRect(); e.dispatchEvent(new MouseEvent(kind, { bubbles: true, cancelable: true, clientX: r.left + Math.min(r.width / 2, 120), clientY: r.top + r.height / 2 })); return e; };
  window.dbl = (css, text) => mouse('dblclick', css, text);
  window.menu = (css, text) => mouse('contextmenu', css, text);
  window.quiet = () => document.querySelectorAll('#toasts .toast').forEach(t => t.remove());
  window.sleep = ms => new Promise(r => setTimeout(r, ms));
  window.shut = () => { document.querySelectorAll('.modal-wrap, .ctx, #toasts .toast').forEach(m => m.remove()); Object.keys(Sim.APPS).forEach(a => { if (Sim.isOpen(a)) Sim.closeWin(a); }); };
  window.only = async a => { shut(); Sim.go(a); await sleep(350); Sim.explain(Sim.APPS[a].x, true); };   // the Coach shows what this app is
  window.find = (css, text) => [...document.querySelectorAll(css)].find(e => !text || e.textContent.includes(text));
  window.click = (css, text) => { const e = find(css, text); if (!e) throw new Error('nothing to click: ' + css + ' ' + (text || '')); e.click(); return e; };
  window.type = async (css, text) => { const e = find(css); e.focus(); e.value = text; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await sleep(120); };
  let seed = 20260101; Math.random = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
`;

// The screenshots, in the order the README tells the story.
const SHOTS = [
  ['01-desktop', `shut(); await sleep(200); Sim.explain('coach.welcome', true);`],
  ['02-service-desk', `await only('tickets');`],
  ['03-active-directory', `await only('ad'); dbl('.mmc-list tr[data-id]', 'Sales'); await sleep(250); click('.mmc-list tr[data-kind=o]', 'Sophie'); menu('.mmc-list tr[data-kind=o]', 'Sophie');`],
  ['04-microsoft-365', `await only('m365'); click('[data-act=page][data-id=users]');`],
  ['05-terminal', `await only('term'); await type('#term-input', 'ping bw-dc01'); await sleep(1500); await type('#term-input', 'nslookup intranet'); await sleep(900);`],
  ['06-server-manager', `await only('srvmgr');`],
  ['07-training', `await only('training');`],
  // CorporateCraft: the finished campus, with the network tester on a warehouse PC (packets on their way)
  ['08-corporatecraft', `await only('craft'); await sleep(400); document.querySelectorAll('.modal-wrap').forEach(m => m.remove()); Sim.craft.world().seen = true; Sim.craft.fresh('demo', 20260101); await sleep(300);
     click('.cc-slot[data-id=probe]'); const p = Sim.craft.point(21, 8, 0), at = { clientX: p[0], clientY: p[1], button: 0, bubbles: true }, cv = find('.cc-canvas'); cv.dispatchEvent(new MouseEvent('mousemove', at)); cv.dispatchEvent(new MouseEvent('mousedown', at)); await sleep(700);`],
  // a user calls; connect to their PC, find the fault and fix it
  ['09-remote-session', `await sleep(2600); click('[data-act=call]'); await sleep(250); click('[data-act=remote]'); await sleep(300);
     const kind = Object.values(Sim.craft.world().pcs)[0].fault;
     const cmds = { dns: ['ping intranet', 'nslookup intranet', 'ipconfig /flushdns'], spooler: ['sc query spooler', 'net start spooler', 'sc query spooler'], proc: ['tasklist', 'taskkill /im updater.exe /f'], disk: ['dir c:\\\\', 'cleanmgr', 'dir c:\\\\'], gpo: ['net use', 'gpupdate /force', 'net use'] }[kind];
     for (const c of cmds) await type('.cc-in input', c); quiet();`],
  ['10-day-report', `await type('.cc-in input', 'logoff'); await sleep(300); click('.cc-tb.go'); await sleep(4000); quiet();`]
];

app.commandLine.appendSwitch('force-device-scale-factor', '1');   // the same picture size on every screen
app.setPath('userData', path.join(os.tmpdir(), 'itsim-snaps-profile'));
app.whenReady().then(async () => {
  fs.mkdirSync(out, { recursive: true });
  const win = new BrowserWindow({ width: W, height: H, useContentSize: true, show: false, webPreferences: { offscreen: true } });
  win.webContents.setFrameRate(30);
  await win.webContents.session.clearStorageData();           // always start from day one
  await win.loadFile(path.join(root, 'app', 'index.html'));
  const run = js => win.webContents.executeJavaScript('(async () => {' + js + '})()');
  await run(HELPERS + 'await sleep(800);');
  // More pixels without a bigger window: the page is drawn at a higher pixel ratio and
  // the picture is taken through the developer-tools connection.
  const dbg = win.webContents.debugger;
  if (scale > 1) { dbg.attach('1.3'); await dbg.sendCommand('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: scale, mobile: false }); await run('await sleep(400);'); }
  const shoot = async () => {
    if (scale > 1) { const r = await dbg.sendCommand('Page.captureScreenshot', { format: 'png' }); return { png: Buffer.from(r.data, 'base64'), size: (W * scale) + 'x' + (H * scale) }; }
    const img = await win.webContents.capturePage();
    return { png: img.toPNG(), size: img.getSize().width + 'x' + img.getSize().height };
  };
  let failed = 0;
  for (const [name, js] of SHOTS) {
    try {
      await run(js + '; await sleep(450);');
      if (only.length && !only.some(o => name.includes(o))) continue;
      const shot = await shoot();
      fs.writeFileSync(path.join(out, name + '.png'), shot.png);
      console.log('saved', name + '.png', shot.size);
    } catch (e) { failed++; console.log('FAILED', name, e.message); }
  }
  app.exit(failed ? 1 : 0);
});
