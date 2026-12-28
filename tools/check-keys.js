// Developer check: every Coach key used in the code must have an explanation,
// and every JS file must parse.  Run:  node tools/check-keys.js
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..', 'app', 'js');
const files = fs.readdirSync(dir).filter(f => f.endsWith('.js'));
const src = {};
files.forEach(f => { src[f] = fs.readFileSync(path.join(dir, f), 'utf8'); try { new Function(src[f]); } catch (e) { console.log('SYNTAX ERROR in', f, '-', e.message); process.exitCode = 1; } });

const defined = new Set();
for (const m of src['explain.js'].matchAll(/\b(?:sh|ad|m|t|k)\('([a-z0-9.]+)'/g)) defined.add(m[1]);

const used = new Set();
const html = fs.readFileSync(path.join(dir, '..', 'index.html'), 'utf8');
const re = /['"`=]((?:ad|m|t|tk|kb|rail|shell|home|arch|coach)\.[a-z0-9.]+)['"`]/g;
Object.entries(src).forEach(([f, s]) => { if (f !== 'explain.js') for (const m of s.matchAll(re)) used.add(m[1]); });
for (const m of html.matchAll(/data-x="([^"]+)"/g)) used.add(m[1]);
['general', 'account', 'organization', 'memberof', 'object', 'members', 'operatingsystem', 'managedby'].forEach(t => used.add('ad.tab.' + t));

const missing = [...used].filter(k => !defined.has(k) && !k.endsWith('.'));
console.log(defined.size, 'explanations defined,', used.size, 'keys used');
console.log(missing.length ? 'MISSING: ' + missing.join(', ') : 'All keys have explanations.');
