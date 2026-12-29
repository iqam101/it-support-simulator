// Developer check: every Coach key used in the code must have an explanation,
// and every JS file must parse.  Run:  node tools/check-keys.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const dir = path.join(__dirname, '..', 'app', 'js');
const files = fs.readdirSync(dir).filter(f => f.endsWith('.js'));
const src = {};
files.forEach(f => { src[f] = fs.readFileSync(path.join(dir, f), 'utf8'); try { new Function(src[f]); } catch (e) { console.log('SYNTAX ERROR in', f, '-', e.message); process.exitCode = 1; } });

// The explanation files are plain data, so run them and read back what they define.
const isExplain = f => /^explain(-[a-z]+)?\.js$/.test(f);
const box = { Sim: {} };
vm.createContext(box);
['explain.js'].concat(files.filter(f => isExplain(f) && f !== 'explain.js')).forEach(f => { try { vm.runInContext(src[f], box, { filename: f }); } catch (e) { console.log('ERROR running', f, '-', e.message); process.exitCode = 1; } });
const defined = new Set(Object.keys(box.Sim.X || {}));
const bad = [...defined].filter(k => !/^[a-z0-9.]+$/.test(k));
if (bad.length) console.log('BAD KEY NAMES (use a-z 0-9 . only):', bad.join(', '));

// Keys start with the short name of the tool they belong to.
const PREFIX = 'ad|m|t|tk|kb|rail|shell|home|arch|coach|ol|tms|qa|fx|set|tmg|svc|ev|dm|en|ex|it|gp|dns|dhcp|cp|trn|ai|rdp|sm|cm|dk|fsrm|wsb|pm|iis|sp|wf|lu|crt|ts|pf|rm|reg|mc|si|ss|dt|adac|adsi|cc';
const used = new Set();
const html = fs.readFileSync(path.join(dir, '..', 'index.html'), 'utf8');
const re = new RegExp('[\'"`=]((?:' + PREFIX + ')\\.[a-z0-9.]+)[\'"`]', 'g');
Object.entries(src).forEach(([f, s]) => { if (!isExplain(f)) for (const m of s.matchAll(re)) used.add(m[1]); });
for (const m of html.matchAll(/data-x="([^"]+)"/g)) used.add(m[1]);
// The tabs of the Properties dialogs build their key from the tab's name.
['general', 'address', 'account', 'profile', 'telephones', 'organization', 'memberof', 'dialin', 'object', 'attributeeditor', 'members', 'operatingsystem', 'managedby'].forEach(t => used.add('ad.tab.' + t));

const missing = [...used].filter(k => !defined.has(k) && !k.endsWith('.'));
console.log(defined.size, 'explanations defined,', used.size, 'keys used');
console.log(missing.length ? 'MISSING: ' + missing.join(', ') : 'All keys have explanations.');
