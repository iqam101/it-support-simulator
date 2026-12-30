// Builds everything a GitHub release needs:  npm run release
//   dist/IT Support Simulator-win32-x64/        the standalone app (folder with the .exe)
//   dist/IT Support Simulator (Windows).zip     the same, zipped for download
//   dist/app-bundle.json                        the small file the in-app Update button downloads
//
// Then publish it (the tag must match "version" in package.json):
//   gh release create v1.2.0 "dist/IT Support Simulator (Windows).zip" dist/app-bundle.json --title "v1.2.0" --notes "What changed"
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const pkg = require(path.join(root, 'package.json'));
const dist = path.join(root, 'dist');
const TEXT = ['.html', '.css', '.js', '.json', '.svg'];

// 1. The update bundle: every file in /app as text, plus the version it belongs to.
function makeBundle() {
  const files = {};
  (function walk(dir, rel) {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name), r = rel ? rel + '/' + name : name;
      if (fs.statSync(full).isDirectory()) walk(full, r);
      else if (TEXT.includes(path.extname(name).toLowerCase())) files[r] = fs.readFileSync(full, 'utf8');
      else throw new Error('app/' + r + ' is not a text web file, so the updater cannot carry it.');
    }
  })(path.join(root, 'app'), '');
  fs.mkdirSync(dist, { recursive: true });
  const out = path.join(dist, 'app-bundle.json');
  // minShell: the oldest .exe that can load this content. Raise "minShell" in package.json
  // whenever main.js or preload.js changes in a way the content depends on.
  fs.writeFileSync(out, JSON.stringify({ version: pkg.version, minShell: pkg.minShell || pkg.version, files }));
  console.log('Bundle :', out, '(' + Object.keys(files).length + ' files, ' + Math.round(fs.statSync(out).size / 1024) + ' KB)');
}

// 2. The standalone app, then a zip of it.
async function makeApp() {
  const { packager } = await import('@electron/packager');
  const [folder] = await packager({
    dir: root, name: 'IT Support Simulator', platform: 'win32', arch: 'x64', out: dist, overwrite: true, asar: true, prune: true,
    // Only main.js, ai-main.js, preload.js, package.json and /app are needed at runtime.
    ignore: [/^\/tools($|\/)/, /^\/docs($|\/)/, /^\/brag-output($|\/)/, /^\/dist($|\/)/, /^\/\.claude($|\/)/, /^\/\.git($|\/)/, /^\/\.gitignore$/, /^\/task\.txt$/, /^\/README\.md$/, /^\/Start Simulator\.bat$/, /^\/package-lock\.json$/],
    appCopyright: 'Independent training simulation',
    win32metadata: { CompanyName: 'IT Support Simulator', FileDescription: 'IT Support Simulator', ProductName: 'IT Support Simulator' }
  });
  console.log('App    :', folder);
  const zip = path.join(dist, 'IT Support Simulator (Windows).zip');
  fs.rmSync(zip, { force: true });
  execFileSync('powershell.exe', ['-NoProfile', '-Command',
    'Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory($env:SRC, $env:ZIP, [System.IO.Compression.CompressionLevel]::Optimal, $true)'],
    { env: Object.assign({}, process.env, { SRC: folder, ZIP: zip }), stdio: 'inherit' });
  console.log('Zip    :', zip, '(' + Math.round(fs.statSync(zip).size / 1048576) + ' MB)');
}

(async () => {
  console.log('Building release', pkg.version);
  makeBundle();
  if (!process.argv.includes('--bundle-only')) await makeApp();
  console.log('\nPublish with:\n  gh release create v' + pkg.version + ' "dist/IT Support Simulator (Windows).zip" dist/app-bundle.json --title "v' + pkg.version + '" --notes "What changed"');
})().catch(e => { console.error(e); process.exit(1); });
