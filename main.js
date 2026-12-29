// =============================================================================
// main.js — Electron entry point: creates the window and runs the updater.
//
// Everything the learner sees lives in /app as plain HTML, CSS and JavaScript.
//
// HOW UPDATES WORK
//   Each GitHub release of this project carries a small file, app-bundle.json,
//   holding the simulator's content (the /app folder) and its version number.
//   "Update" in the app asks GitHub for the latest release. If it is newer, the
//   bundle is downloaded, unpacked into the user's data folder and the window
//   reloads from there. The .exe itself is not replaced, so no installer runs.
//   If a release needs a newer .exe (bundle.minShell), the user is sent to the
//   download page instead.
// =============================================================================
const { app, BrowserWindow, ipcMain, shell, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const REPO = 'iqam101/it-support-simulator';           // where releases are published
const BUNDLED = path.join(__dirname, 'app');           // the content shipped inside the app
const MAX_BUNDLE_BYTES = 20 * 1024 * 1024;
const ALLOWED_EXT = ['.html', '.css', '.js', '.json', '.svg'];   // text-based web files only
const HEADERS = { 'User-Agent': 'it-support-simulator-updater', 'Accept': 'application/vnd.github+json' };

let win = null;

// Compare versions like "1.2.0" and "1.10.3": returns 1, 0 or -1.
function cmp(a, b) {
  const pa = String(a).replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0) ? 1 : -1;
  return 0;
}

const updatesDir = () => path.join(app.getPath('userData'), 'updates');

// Which content should the window show: a downloaded update, or what shipped with the app?
function active() {
  try {
    const cur = JSON.parse(fs.readFileSync(path.join(updatesDir(), 'current.json'), 'utf8'));
    const dir = path.join(updatesDir(), cur.version);
    if (/^\d+\.\d+\.\d+$/.test(cur.version) && cmp(cur.version, app.getVersion()) > 0 && fs.existsSync(path.join(dir, 'index.html'))) {
      return { version: cur.version, dir };
    }
  } catch (e) { /* no update installed */ }
  return { version: app.getVersion(), dir: BUNDLED };
}

function forgetUpdate() {
  try { fs.rmSync(path.join(updatesDir(), 'current.json'), { force: true }); } catch (e) { /* ignore */ }
}

async function getJson(url) {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
  if (res.status === 404) return null;
  if (res.status === 403 || res.status === 429) throw new Error('GitHub is limiting requests from this network. Try again in a few minutes.');
  if (!res.ok) throw new Error('GitHub answered with status ' + res.status + '.');
  return res.json();
}

// Ask GitHub what the newest release is.
async function check() {
  const current = active().version;
  const rel = await getJson(`https://api.github.com/repos/${REPO}/releases/latest`);
  if (!rel) return { ok: true, current, latest: null, hasUpdate: false };
  const latest = String(rel.tag_name || '').replace(/^v/, '');
  const asset = (rel.assets || []).find(a => a.name === 'app-bundle.json') || null;
  return {
    ok: true, current, latest, hasUpdate: cmp(latest, current) > 0, canAuto: !!asset,
    notes: String(rel.body || '').slice(0, 4000), published: rel.published_at || null, asset
  };
}

// Download the newest content and switch the window over to it.
async function apply() {
  const info = await check();
  if (!info.hasUpdate) return { ok: true, version: info.current, already: true };
  const asset = info.asset;
  if (!asset) return { ok: false, needFull: true };
  const url = String(asset.browser_download_url || '');
  if (!url.startsWith(`https://github.com/${REPO}/releases/download/`)) throw new Error('The update file is not hosted where it should be. Update cancelled.');
  if (asset.size > MAX_BUNDLE_BYTES) throw new Error('The update file is unexpectedly large. Update cancelled.');

  const res = await fetch(url, { headers: { 'User-Agent': HEADERS['User-Agent'] }, signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error('Download failed with status ' + res.status + '.');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BUNDLE_BYTES) throw new Error('The update file is unexpectedly large. Update cancelled.');
  // GitHub publishes a SHA-256 for each release file; make sure what arrived matches it.
  if (typeof asset.digest === 'string' && asset.digest.startsWith('sha256:')) {
    const got = crypto.createHash('sha256').update(buf).digest('hex');
    if (got !== asset.digest.slice(7)) throw new Error('The downloaded update did not match its checksum. Update cancelled.');
  }

  const bundle = JSON.parse(buf.toString('utf8'));
  if (bundle.version !== info.latest || !bundle.files || typeof bundle.files['index.html'] !== 'string') throw new Error('The update file is not valid for this release.');
  if (bundle.minShell && cmp(app.getVersion(), bundle.minShell) < 0) return { ok: false, needFull: true };

  const dir = path.join(updatesDir(), bundle.version);
  fs.rmSync(dir, { recursive: true, force: true });
  for (const [rel, content] of Object.entries(bundle.files)) {
    // Only plain web files, and only inside the update folder.
    if (typeof content !== 'string' || !/^[A-Za-z0-9_\-./]+$/.test(rel) || rel.includes('..') || rel.startsWith('/') || !ALLOWED_EXT.includes(path.extname(rel).toLowerCase())) {
      fs.rmSync(dir, { recursive: true, force: true });
      throw new Error('The update contains an unexpected file (' + rel + '). Update cancelled.');
    }
    const dest = path.join(dir, rel);
    if (!dest.startsWith(dir + path.sep)) throw new Error('The update contains an unexpected path. Update cancelled.');
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, content, 'utf8');
  }
  fs.writeFileSync(path.join(updatesDir(), 'current.json'), JSON.stringify({ version: bundle.version, installed: new Date().toISOString() }));
  // Tidy up older downloaded versions.
  for (const name of fs.readdirSync(updatesDir())) {
    if (name !== bundle.version && name !== 'current.json') fs.rmSync(path.join(updatesDir(), name), { recursive: true, force: true });
  }
  // Give the page a moment to show "Updated", then reload it from the new files.
  setTimeout(() => { if (win && !win.isDestroyed()) win.loadFile(path.join(dir, 'index.html')); }, 600);
  return { ok: true, version: bundle.version };
}

// The page can only ask for these four things (see preload.js).
const safe = fn => async () => { try { return await fn(); } catch (e) { return { ok: false, error: e && e.name === 'TimeoutError' ? 'GitHub did not answer in time. Check your internet connection.' : (e && e.message) || 'Unknown error' }; } };
ipcMain.handle('update:info', () => ({ version: active().version, shell: app.getVersion(), repo: REPO }));
ipcMain.handle('update:check', safe(async () => { const r = await check(); delete r.asset; return r; }));
ipcMain.handle('update:apply', safe(apply));
ipcMain.handle('update:open', () => { shell.openExternal(`https://github.com/${REPO}/releases/latest`); return { ok: true }; });

// ---------------------------------------------------------------------------
// AI features (optional). The OpenRouter API key is kept on this side: stored
// encrypted with the Windows account in the user's data folder, and used only
// for requests to openrouter.ai. The page can ask "is a key saved?" and "ask
// the model this", but it can never read the key back. See ai-main.js.
// ---------------------------------------------------------------------------
let aiApi = null;
const ai = () => aiApi || (aiApi = require('./ai-main.js')({ file: path.join(app.getPath('userData'), 'ai.json'), safeStorage, fs, fetch }));
// Only the simulator's own page (loaded from local files, in the main frame) may use these.
const fromApp = e => !!(win && !win.isDestroyed() && e.sender === win.webContents && e.senderFrame && e.senderFrame === win.webContents.mainFrame && String(e.senderFrame.url).startsWith('file:'));
const aiCall = fn => async (e, arg) => {
  if (!fromApp(e)) return { ok: false, error: 'Not allowed.' };
  try { return await fn(arg); } catch (err) { return { ok: false, error: 'The AI request failed unexpectedly.' }; }
};
ipcMain.handle('ai:status', aiCall(() => ai().status()));
ipcMain.handle('ai:setKey', aiCall(k => ai().setKey(k)));
ipcMain.handle('ai:clearKey', aiCall(() => ai().clearKey()));
ipcMain.handle('ai:setModel', aiCall(m => ai().setModel(m)));
ipcMain.handle('ai:models', aiCall(() => ai().models()));
ipcMain.handle('ai:chat', aiCall(req => ai().chat(req)));
ipcMain.handle('ai:openKeys', aiCall(() => { shell.openExternal('https://openrouter.ai/settings/keys'); return { ok: true }; }));

function createWindow() {
  win = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1120,
    minHeight: 680,
    backgroundColor: '#0f172a',
    title: 'IT Support Simulator',
    autoHideMenuBar: true,
    webPreferences: {
      // The page never gets Node.js. It can only call the update and AI functions in preload.js.
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  win.loadFile(path.join(active().dir, 'index.html'));

  // If a downloaded update ever fails to load, fall back to the content shipped with the app.
  win.webContents.on('did-fail-load', (e, code, desc, url, isMainFrame) => {
    if (isMainFrame && active().dir !== BUNDLED) { forgetUpdate(); win.loadFile(path.join(BUNDLED, 'index.html')); }
  });

  // The simulator never opens other windows or navigates away from its own files.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) e.preventDefault(); });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
