// =============================================================================
// apps-pc.js — three Windows programs that look at ONE PC.
//
//   File Explorer   drives, the department shares on BW-FS01 and — the part that
//                   matters for support — who is allowed into a folder and why
//   Settings        network, printers, Windows Update, apps, accounts
//   Task Manager    what is running, what is hogging the PC, what starts with it
//
// They show your own PC (BW-IT-01) when you open them from the Start menu, and
// the user's PC when you open them inside a Quick Assist session or at their
// desk: see Sim.host() in apps-core.js. On a user's PC you are signed in as that
// user, so you see their drives and get their "Access denied" messages.
// =============================================================================
(function () {
  const S = Sim, h = S.h, $ = S.$, $$ = S.$$;
  const me = () => S.obj(S.ME);
  const userAt = c => (c.id !== S.MYPC && S.obj(c.user)) || me();            // who is signed in on that PC
  const inGrp = (gid, u) => { const g = S.obj(gid); return !!g && g.members.includes(u.id); };
  const hash = s => { let n = 7; for (const ch of String(s)) n = (n * 31 + ch.charCodeAt(0)) >>> 0; return n; };
  const shell = (app, cls, body) => `<div class="pcw">${S.remoteBar(app)}<div class="${cls}">${body}</div></div>`;
  const noNet = c => c.issues.dhcp || S.pcx(c.id).nicOff;
  const dhcpOk = c => !S.dhcpUp || S.dhcpUp(c);                              // is the DHCP server answering for this PC's network? (DHCP console)
  const act = (root, acts) => e => { const a = e.target.closest('[data-act]'); if (a && !a.disabled && acts[a.dataset.act]) acts[a.dataset.act](a.dataset, e, a); };
  // A Windows dialog with tabs.  tabs: [[id, label, coachKey, html(), wire(api)]]
  function tabsDlg(title, tabs, width, start) {
    let cur = start || tabs[0][0];
    const m = S.modal({ title, width: width || 400, body: '<div class="tabs"></div><div class="tabpane"></div>', buttons: [{ label: 'OK', primary: true }, { label: 'Cancel' }] });
    const draw = () => {
      const t = tabs.find(k => k[0] === cur);
      m.$('.tabs').innerHTML = tabs.map(k => `<button class="${k[0] === cur ? 'on' : ''}" data-t="${k[0]}" data-x="${k[2]}">${k[1]}</button>`).join('');
      m.$('.tabpane').innerHTML = t[3]();
      m.$$('.tabs button').forEach(b => b.onclick = () => { cur = b.dataset.t; draw(); });
      if (t[4]) t[4](m, draw);
    };
    draw();
    return m;
  }

  // ===========================================================================
  // FILE EXPLORER
  // ===========================================================================
  // The shares on the file server. acl = which AD group gets which access (M = Modify, R = Read).
  // Access is always given to a GROUP; people get it by being put in the group in Active Directory.
  const SHARES = {
    Finance: { note: 'Finance department', acl: [['g-finrw', 'M'], ['g-finro', 'R']], tree: { Budgets: { 'FY26 Budget v7.xlsx': 842, 'FY25 Actuals.xlsx': 1210, 'Forecast model.xlsx': 655 }, Invoices: { '2026-01': { 'INV-88101 Northgate.pdf': 96, 'INV-88144 Kestrel Freight.pdf': 112 }, '2026-02': { 'INV-88213 Northgate.pdf': 101 } }, 'Month-end': { 'Month-end checklist.docx': 48, 'Journal entries Feb.xlsx': 530 }, 'Supplier list.xlsx': 77 } },
    'HR-Confidential': { note: 'HR records', acl: [['g-hrconf', 'M']], tree: { Contracts: { 'Carter Zoe - offer letter.docx': 61, 'Template - employment contract.docx': 58 }, Leavers: { 'Brooks Ethan - exit checklist.docx': 44 }, 'Absence tracker.xlsx': 210 } },
    Sales: { note: 'Sales team', acl: [['g-sales', 'M']], tree: { Proposals: { 'Kestrel Freight proposal v3.docx': 320, 'Pricing 2026.xlsx': 150 }, 'Pipeline.xlsx': 410, 'Customer contacts.xlsx': 95 } },
    Public: { note: 'Company-wide documents', acl: [['g-all', 'M']], tree: { Policies: { 'Acceptable use policy.pdf': 180, 'Password policy.pdf': 92, 'Home working policy.pdf': 140 }, Templates: { 'Letterhead.dotx': 66, 'Expenses form.xlsx': 54 }, 'Staff handbook.pdf': 2200 } },
    'IT$': { note: 'IT tools (hidden share)', acl: [['g-it', 'M']], tree: { Installers: { 'Company Portal.msix': 24000, '7z2408-x64.msi': 1900, 'DellCommandUpdate.exe': 31000 }, Scripts: { 'New-Starter.ps1': 6, 'Reset-PrintSpooler.ps1': 2 }, 'Asset register.xlsx': 300 } }
  };
  const HOME = { Documents: { 'Notes.docx': 34, 'Expenses 2026.xlsx': 61 }, Scans: {} };
  const PRINTERS = [['Floor1-Mono', 'HP LaserJet M507 — Floor 1 print room'], ['Floor2-Colour', 'Canon iR-ADV C3826 — Floor 2']];
  const RANK = { P: 0, R: 1, M: 2, F: 3 };
  const FS = '\\\\BW-FS01';
  S.fsShares = SHARES;                                   // server-core.js adds the shares you create on the file server, and knows which ones you stopped sharing
  const live = n => !S.shareLive || S.shareLive(n);
  const FX ={ path: 'pc', back: [], fwd: [], sel: null, edit: false, q: '', host: null };
  const EXT = { xlsx: 'Microsoft Excel Worksheet', docx: 'Microsoft Word Document', dotx: 'Microsoft Word Template', pdf: 'PDF Document', ps1: 'Windows PowerShell Script', msi: 'Windows Installer Package', msix: 'MSIX Package', exe: 'Application', txt: 'Text Document', url: 'Internet Shortcut', spl: 'SPL File', shd: 'SHD File' };
  const typeOf = n => { const e = (/\.([a-z0-9]+)$/i.exec(n) || [])[1]; return e ? (EXT[e.toLowerCase()] || e.toUpperCase() + ' File') : 'File'; };
  const sizeTxt = kb => kb >= 1048576 ? (kb / 1048576).toFixed(1) + ' GB' : kb >= 1024 ? (kb / 1024).toFixed(1) + ' MB' : kb + ' KB';
  const modOf = n => S.fmtDate(new Date(Date.now() - (hash(n) % 300 + 1) * 86400000 - hash(n + 'x') % 80000000).toISOString());
  const made = () => { const f = S.ext('fs'); return f.made || (f.made = {}); };                // folders you created: { 'canonical path': [names] }
  function walk(node, segs, canon) {
    for (const s of segs) {
      if (!node || typeof node !== 'object') return undefined;
      const k = Object.keys(node).find(x => x.toLowerCase() === s.toLowerCase());
      if (k) node = node[k]; else if ((made()[canon.toLowerCase()] || []).some(x => x.toLowerCase() === s.toLowerCase())) node = {}; else return undefined;
      canon += '\\' + s;
    }
    return node;
  }
  // The highest access a user has to a share, and through which groups.
  function shareAccess(name, u, first) {
    if (inGrp('g-da', u)) return { lvl: 'F', by: ['Domain Admins'] };
    if (name === 'Home$') return first && first.toLowerCase() === u.sam.toLowerCase() ? { lvl: 'M', by: [u.display + ' (owner of this home folder)'] } : null;
    const hit = (SHARES[name] ? SHARES[name].acl : []).filter(a => inGrp(a[0], u)).sort((a, b) => RANK[b[1]] - RANK[a[1]]);
    return hit.length ? { lvl: hit[0][1], by: hit.filter(a => a[1] === hit[0][1]).map(a => S.obj(a[0]).name) } : null;
  }
  // The network drives Group Policy (BW-Drive-Maps) connects for this user, plus any you mapped by hand.
  function drives(c, u) {
    const d = [{ letter: 'H', unc: `${FS}\\Home$\\${u.sam}`, label: 'Home' }];
    if ((inGrp('g-finrw', u) || inGrp('g-finro', u)) && !c.issues.gpo) d.push({ letter: 'F', unc: FS + '\\Finance', label: 'Finance' });
    if (inGrp('g-sales', u)) d.push({ letter: 'S', unc: FS + '\\Sales', label: 'Sales' });
    if (inGrp('g-all', u)) d.push({ letter: 'P', unc: FS + '\\Public', label: 'Public' });
    if (inGrp('g-it', u)) d.push({ letter: 'I', unc: FS + '\\IT$', label: 'IT' });
    (S.pcx(c.id).maps || []).forEach(m => { if (!d.some(x => x.letter === m.letter)) d.push({ letter: m.letter, unc: m.unc, label: m.unc.split('\\').pop(), manual: true }); });
    const off = noNet(c) || c.trustBroken;
    return d.map(x => Object.assign(x, { off }));
  }
  function localTree(c, u) {
    const stuck = c.issues.spooler && !S.pcx(c.id).spoolCleared;
    return {
      PerfLogs: {}, 'Program Files': { Dell: {}, 'Microsoft Office': {}, 'Windows Defender': {} }, 'Program Files (x86)': { Microsoft: {} },
      Users: { Public: {}, [u.sam]: { Desktop: { 'Service Desk.url': 1, 'Intranet.url': 1 }, Documents: { 'Notes.txt': 2, 'Meeting notes.docx': 38 }, Downloads: { 'Teams_windows_x64.exe': 1400, 'Agenda.pdf': 220 }, Pictures: {} } },
      Windows: { System32: { drivers: { etc: { hosts: 1, 'lmhosts.sam': 4 } }, spool: { PRINTERS: stuck ? { '00012.SPL': 2300, '00012.SHD': 4, '00013.SPL': 880, '00013.SHD': 4 } : {} } }, SoftwareDistribution: { Download: {} }, Temp: {} }
    };
  }
  // What a path points at:  { kind: pc | home | net | server | folder | file | denied | missing | offline | nonet, … }
  function look(path, c, u) {
    if (path === 'pc' || path === 'home' || path === 'net') return { kind: path };
    let p = String(path).replace(/\//g, '\\').replace(/\\+$/, ''), drive = null;
    const dm = /^([A-Za-z]):(.*)$/.exec(p);
    if (dm && dm[1].toUpperCase() !== 'C') {
      drive = drives(c, u).find(d => d.letter === dm[1].toUpperCase());
      if (!drive) return { kind: 'missing' };
      if (drive.off) return { kind: 'offline', drive };
      p = drive.unc + dm[2];
    }
    if (/^C:/i.test(p)) {
      const segs = p.slice(2).split('\\').filter(Boolean), canon = c.name + '|C:', node = walk(localTree(c, u), segs, canon);
      if (node === undefined) return { kind: 'missing' };
      return typeof node === 'number' ? { kind: 'file' } : { kind: 'folder', node, canon: canon + segs.map(s => '\\' + s).join(''), local: true, segs, write: true, title: segs.length ? segs[segs.length - 1] : 'Local Disk (C:)', spool: /spool\\PRINTERS$/i.test(p), sys: /^C:\\(Windows|Program Files)/i.test(p) };
    }
    if (!/^\\\\/.test(p)) return { kind: 'missing' };
    if (noNet(c)) return { kind: 'nonet' };
    const segs = p.slice(2).split('\\').filter(Boolean), server = S.findComputer(segs[0] || '');
    if (!server) return { kind: 'missing' };
    if (segs.length === 1) return { kind: 'server', server };
    if (server.name !== 'BW-FS01') return { kind: 'missing' };
    const share = Object.keys(SHARES).concat('Home$').find(n => n.toLowerCase() === segs[1].toLowerCase() && live(n));
    if (!share) return { kind: 'missing' };
    const rest = segs.slice(2), acc = shareAccess(share, u, rest[0]), unc = FS + '\\' + share + rest.map(s => '\\' + s).join('');
    if (!acc) return { kind: 'denied', share, unc, rest };
    const node = share === 'Home$' ? walk(rest.length ? HOME : S.all('user').filter(v => v.parent && v.parent.startsWith('bw-') && v.parent !== 'bw-svc').reduce((o, v) => (o[v.sam] = {}, o), {}), rest.slice(1), FS + '\\Home$' + (rest[0] ? '\\' + rest[0] : '')) : walk(SHARES[share].tree, rest, FS + '\\' + share);
    if (node === undefined) return { kind: 'missing' };
    return typeof node === 'number' ? { kind: 'file' } : { kind: 'folder', node, canon: unc, share, rest, write: RANK[acc.lvl] >= 2, acc, drive, title: rest.length ? rest[rest.length - 1] : drive && !dm[2] ? `${drive.label} (${drive.letter}:)` : share };
  }
  const parentOf = path => { if (path === 'pc') return null; if (path === 'home' || path === 'net') return 'pc'; const p = path.replace(/\\+$/, ''); if (/^[A-Za-z]:$/.test(p)) return 'pc'; const i = p.lastIndexOf('\\'); if (/^\\\\[^\\]+$/.test(p)) return 'net'; return p.slice(0, i); };
  const disk = c => { const p = S.pcx(c.id), used = (c.id === 'c-lt001' ? 229 : 70 + hash(c.id) % 90) - (p.cleaned ? 21 : 0); return { total: 237, used, free: 237 - used }; };

  function fxGo(path, keep) { if (path === FX.path) return; if (!keep) { FX.back.push(FX.path); FX.fwd = []; } FX.path = path; FX.sel = null; FX.q = ''; FX.edit = false; S.render('explorer'); }
  function fxOpen(path) {
    const c = S.host('explorer'), u = userAt(c), r = look(path, c, u), name = path.split('\\').pop();
    if (r.kind === 'folder' || r.kind === 'server' || ['pc', 'home', 'net'].includes(r.kind)) return fxGo(path);
    if (r.kind === 'file') return S.alert(name, `<b>${h(name)}</b> is a simulated ${h(typeOf(name))}. On a real PC it would open in its program.<br><br>For support work what matters is <b>where</b> it is stored and <b>who</b> can reach it: right-click › Properties.`);
    if (r.kind === 'denied') { S.explain('fx.denied', true); return S.alert('Network Error', `<b>Windows cannot access ${h(r.unc)}</b><br><br>You do not have permission to access ${h(r.unc)}. Contact your network administrator to request access.<br><br><span class="muted">Signed in as ${h(S.NETBIOS)}\\${h(u.sam)}</span>`, null, 'error'); }
    if (r.kind === 'offline') return S.alert('Restoring Network Connections', `An error occurred while reconnecting <b>${r.drive.letter}:</b> to<br>${h(r.drive.unc)}<br><br>Microsoft Windows Network: The network path was not found.<br><br>This connection has not been restored.`, null, 'error');
    if (r.kind === 'nonet') return S.alert('Network Error', `<b>Windows cannot access ${h(path)}</b><br><br>Check the spelling of the name. Otherwise, there might be a problem with your network.<br><br>Error code: 0x80070035<br>The network path was not found.`, null, 'error');
    S.alert('File Explorer', `Windows can't find '<b>${h(path)}</b>'. Check the spelling and try again.`, null, 'error');
  }
  // The rows of the folder being shown.
  function fxItems(r, c, u) {
    if (r.kind === 'folder') {
      const base = FX.path.replace(/\\+$/, '');
      return Object.keys(r.node).map(n => ({ name: n, folder: typeof r.node[n] === 'object', size: r.node[n], path: base + '\\' + n }))
        .concat((made()[r.canon.toLowerCase()] || []).map(n => ({ name: n, folder: true, path: base + '\\' + n, mine: true })))
        .sort((a, b) => (b.folder - a.folder) || a.name.localeCompare(b.name));
    }
    if (r.kind === 'server') {
      const n = r.server.name;
      if (n === 'BW-FS01') return Object.keys(SHARES).filter(k => !k.endsWith('$') && live(k)).map(k => ({ name: k, share: true, note: SHARES[k].note, path: FS + '\\' + k }));
      if (n === 'BW-PRINT01') return PRINTERS.map(p => ({ name: p[0], printer: true, note: p[1], path: '\\\\BW-PRINT01\\' + p[0] }));
      if (r.server.parent === 'dc') return ['NETLOGON', 'SYSVOL'].map(k => ({ name: k, share: true, sys: true, note: 'Logon scripts and Group Policy files', path: '\\\\' + n + '\\' + k }));
      return [];
    }
    return [];
  }
  const crumbs = (c, u) => {
    if (FX.path === 'pc') return [['This PC', 'pc']];
    if (FX.path === 'home') return [['Home', 'home']];
    if (FX.path === 'net') return [['Network', 'net']];
    const p = FX.path.replace(/\\+$/, ''), out = [];
    if (/^\\\\/.test(p)) { out.push(['Network', 'net']); p.slice(2).split('\\').forEach((s, i, a) => out.push([s, '\\\\' + a.slice(0, i + 1).join('\\')])); return out; }
    out.push(['This PC', 'pc']);
    const segs = p.split('\\'), d = drives(c, u).find(x => x.letter === segs[0][0].toUpperCase());
    segs.forEach((s, i) => out.push([i ? s : (d ? `${d.label} (${d.letter}:)` : 'Local Disk (C:)'), segs.slice(0, i + 1).join('\\')]));
    return out;
  };
  const fIcon = it => it.printer ? S.fi('printer', 18) : it.share ? `<span class="fx-sh">${S.ic('folder')}</span>` : it.folder ? S.ic('folder') : `<span class="fx-file">${S.fi('file', 16)}</span>`;

  // ---- Properties: General, Sharing, Security (the important one), Previous Versions ----
  const PERMS = ['Full control', 'Modify', 'Read & execute', 'List folder contents', 'Read', 'Write', 'Special permissions'];
  const grants = lvl => lvl === 'F' ? [1, 1, 1, 1, 1, 1, 0] : lvl === 'M' ? [0, 1, 1, 1, 1, 1, 0] : lvl === 'R' ? [0, 0, 1, 1, 1, 0, 0] : [0, 0, 0, 0, 0, 0, 1];
  const LVL = { F: 'Full control', M: 'Modify', R: 'Read & execute', P: 'Read permissions' };
  function acesFor(r, u) {
    if (r.local) return [{ who: 'SYSTEM', lvl: 'F' }, { who: `Administrators (${S.host('explorer').name}\\Administrators)`, lvl: 'F' }].concat(/\\Users\\/i.test(r.canon) && !/\\Public/i.test(r.canon) ? [{ who: `${u.display} (${S.NETBIOS}\\${u.sam})`, lvl: 'F' }] : [{ who: `Users (${S.host('explorer').name}\\Users)`, lvl: 'R' }]);
    const a = [{ who: 'SYSTEM', lvl: 'F' }, { who: `Domain Admins (${S.NETBIOS}\\Domain Admins)`, lvl: 'F', gid: 'g-da' }];
    if (r.share === 'Home$') { const o = S.findUser(r.rest[0] || ''); if (o) a.push({ who: `${o.display} (${S.NETBIOS}\\${o.sam})`, lvl: 'M' }); }
    else SHARES[r.share].acl.forEach(x => { const g = S.obj(x[0]); if (g) a.push({ who: `${g.name} (${S.NETBIOS}\\${g.name})`, lvl: x[1], gid: g.id }); });
    a.push({ who: `Helpdesk-Operators (${S.NETBIOS}\\Helpdesk-Operators)`, lvl: 'P', gid: 'g-helpdesk', only: true });
    return a;
  }
  function advanced(r, u, name) {
    let who = null;
    const aces = acesFor(r, u);
    tabsDlg(`Advanced Security Settings for ${name}`, [
      ['perm', 'Permissions', 'fx.p.advanced', () => `<p data-x="fx.p.owner">Owner: &nbsp; ${r.local ? 'SYSTEM' : `Domain Admins (${S.NETBIOS}\\Domain Admins)`} &nbsp; <span class="lnk">Change</span></p>
        <div class="attr-box" style="height:190px;margin:8px 0"><table class="attred"><thead><tr><th>Type</th><th>Principal</th><th>Access</th><th>Inherited from</th><th>Applies to</th></tr></thead><tbody>${aces.map(a => `<tr data-x="fx.p.ace"><td>Allow</td><td>${h(a.who.replace(/ \(.*$/, ''))}</td><td>${LVL[a.lvl]}</td><td>${r.local || !r.rest || !r.rest.length ? 'None' : h(FS + '\\' + r.share + '\\')}</td><td>${a.only ? 'This folder only' : 'This folder, subfolders and files'}</td></tr>`).join('')}</tbody></table></div>
        <div class="btnrow" data-x="fx.p.inherit"><button class="btn" disabled>Add</button><button class="btn" disabled>Remove</button><button class="btn" disabled>${!r.rest || !r.rest.length ? 'Enable inheritance' : 'Disable inheritance'}</button></div>`],
      ['eff', 'Effective Access', 'fx.p.effective', () => `<p class="note">Effective Access shows what one person can really do here, after every group they belong to is added up.</p>
        <p data-x="fx.p.effective">User/ Group: &nbsp; <b>${who ? h(who.display) : 'None selected'}</b> &nbsp; <button class="btn" id="fx-eu">Select a user</button></p>
        <div class="attr-box" style="height:170px;margin:8px 0"><table class="attred"><thead><tr><th>Effective access</th><th>Permission</th><th>Access limited by</th></tr></thead><tbody>${who ? (() => { const acc = r.local ? { lvl: 'R', by: ['Users'] } : shareAccess(r.share, who, r.rest[0]), g = grants(acc ? acc.lvl : 'P'); return PERMS.slice(0, 6).map((p, i) => `<tr data-x="fx.p.effective"><td>${acc && g[i] ? '<b style="color:#107c10"><gl-i class=check></gl-i></b>' : '<b style="color:#c50f1f">✘</b>'}</td><td>${p}</td><td>${acc && g[i] ? '' : 'File Permissions'}</td></tr>`).join('') + `<tr><td colspan="3" class="muted">${acc ? 'Granted through: ' + h(acc.by.join(', ')) : h(who.display) + ' is not in any group that has access to this folder.'}</td></tr>`; })() : '<tr><td colspan="3" class="muted">Select a user to see what they can do in this folder.</td></tr>'}</tbody></table></div>`,
        (m, draw) => { m.$('#fx-eu').onclick = () => S.pick({ title: 'Select User, Computer, Service Account, or Group', types: 'User, Group, or Built-in security principal', multi: false, prompt: 'Enter the object name to select:', items: S.all('user').filter(v => v.parent && v.parent.startsWith('bw-')).map(v => ({ id: v.id, label: v.display, sub: v.title, icon: S.ic('user') })), onPick: ids => { who = S.obj(ids[0]); draw(); S.explain('fx.p.effective', true); } }); }]
    ], 640, 'perm');
  }
  function fxProps(it) {
    const c = S.host('explorer'), u = userAt(c);
    if (it.drive) return driveProps(c, it);
    const r = look(it.path, c, u), isFile = r.kind === 'file', name = it.path.split('\\').pop();
    // For a file, or a share you cannot open, read the permissions from the folder that holds them.
    const rr = r.kind === 'folder' ? r : r.kind === 'denied' ? { share: r.share, rest: r.rest, canon: r.unc } : isFile ? look(parentOf(it.path), c, u) : null;
    if (!rr || (rr.kind && rr.kind !== 'folder')) return S.alert(name, 'Properties are not available for this item in the simulator.');
    const aces = acesFor(rr, u);
    let sel = 0;
    const isShareRoot = !rr.local && (!rr.rest || !rr.rest.length);
    const tabs = [['general', 'General', 'fx.p.general', () => `<div class="ps-big">${isFile ? S.fi('file', 30) : S.ic('folder', 32)}<input type="text" value="${h(name)}" disabled style="flex:1"></div>
      <table class="attrs"><tr><th>Type:</th><td>${isFile ? h(typeOf(name)) : isShareRoot ? 'File folder (shared)' : 'File folder'}</td></tr><tr><th>Location:</th><td>${h(parentOf(it.path) === 'net' ? 'Network' : parentOf(it.path))}</td></tr><tr><th>Size:</th><td>${isFile ? sizeTxt(it.size || 1) : '—'}</td></tr><tr><th>Created:</th><td>${modOf(name + 'c')}</td></tr><tr><th>Modified:</th><td>${modOf(name)}</td></tr></table>
      <p class="note" style="margin-top:10px">Attributes: &nbsp; <label><input type="checkbox" disabled> Read-only</label> &nbsp; <label><input type="checkbox" disabled ${name.endsWith('$') ? 'checked' : ''}> Hidden</label></p>`]];
    if (isShareRoot && !isFile) tabs.push(['sharing', 'Sharing', 'fx.p.sharing', () => `<fieldset><legend>Network File and Folder Sharing</legend><p>${S.ic('folder')} <b>${h(name)}</b><br>Shared</p><p data-x="fx.unc">Network Path:<br><code>${h(FS + '\\' + rr.share)}</code></p><button class="btn" disabled>Share…</button></fieldset>
      <fieldset><legend>Advanced Sharing</legend><p>Set custom permissions, create multiple shares, and set other advanced sharing options.</p><button class="btn" id="fx-adv-share" data-x="fx.p.sharing">Advanced Sharing…</button></fieldset>`,
      m => { m.$('#fx-adv-share').onclick = () => S.modal({ title: 'Advanced Sharing', width: 360, body: `<div class="frm" data-x="fx.p.sharing"><label class="ck"><input type="checkbox" checked disabled><span>Share this folder</span></label><label>Share name:<input type="text" value="${h(rr.share)}" disabled></label><label>Limit the number of simultaneous users to:<input type="text" value="16777216" disabled></label><p class="note"><b>Share permissions:</b> Authenticated Users — Full Control.<br>The share is left wide open on purpose; the real restrictions are the NTFS permissions on the <b>Security</b> tab. When both apply, the most restrictive wins.</p></div>` }); }]);
    tabs.push(['security', 'Security', 'fx.p.security', () => `<p class="note">Object name: &nbsp; ${h(rr.local ? it.path : rr.canon)}</p><p>Group or user names:</p>
      <div class="pick-list" style="height:104px">${aces.map((a, i) => `<div class="pick-row ${i === sel ? 'sel' : ''}" data-i="${i}" data-x="fx.p.ace">${S.ic(a.gid ? 'group' : 'user')}<span>${h(a.who)}</span></div>`).join('')}</div>
      <p class="note">To change permissions, click Edit. &nbsp; <button class="btn" id="fx-edit" data-x="fx.p.edit">Edit…</button></p>
      <p>Permissions for ${h(aces[sel].who.replace(/ \(.*$/, ''))} &nbsp;<span class="muted" style="float:right">Allow &nbsp;&nbsp; Deny</span></p>
      <div class="pick-list" style="height:128px" data-x="fx.p.perm">${PERMS.map((p, i) => `<div class="pick-row"><span>${p}</span><em>${grants(aces[sel].lvl)[i] ? '<gl-i class=check></gl-i>' : '&nbsp;'} &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; &nbsp;</em></div>`).join('')}</div>
      <p class="note">For special permissions or advanced settings, click Advanced. &nbsp; <button class="btn" id="fx-advsec" data-x="fx.p.advanced">Advanced</button></p>`,
    (m, draw) => {
      m.$$('.pick-row[data-i]').forEach(el => el.onclick = () => { sel = +el.dataset.i; draw(); });
      m.$('#fx-advsec').onclick = () => advanced(rr, u, name);
      m.$('#fx-edit').onclick = () => {
        const a = aces[sel];
        S.modal({ title: `Permissions for ${name}`, width: 430, cls: 'msgbox', body: `<div class="msg"><div class="msg-ico">${S.ic('info', 32)}</div><div>On a file server you do <b>not</b> add people to this list. Access is given to a <b>group</b>, and people are put into the group in Active Directory.<br><br>${a.gid ? `To let someone into this folder with <b>${LVL[a.lvl]}</b> rights, add them to <b>${h(S.obj(a.gid).name)}</b>.` : 'Select one of the groups in the list to see which group to use.'}<br><br><span class="muted">Adding individuals here works, but nobody can tell later why they have access, and it is never removed when they change job.</span></div></div>`,
          buttons: a.gid ? [{ label: 'Open the group in Active Directory', primary: true, onClick: () => { m.close(); S.adShow(a.gid); } }, { label: 'Close' }] : [{ label: 'Close', primary: true }] });
      };
    }]);
    if (!rr.local) tabs.push(['prev', 'Previous Versions', 'fx.p.prev', () => `<p class="note">Previous versions come from shadow copies made on the file server at 07:00 and 12:00 every day.</p><div class="pick-list" style="height:150px">${[['Today', '12:00'], ['Today', '07:00'], ['Yesterday', '12:00'], ['Yesterday', '07:00']].map((v, i) => `<div class="pick-row ${i ? '' : 'sel'}" data-x="fx.p.prev">${S.ic('folder')}<span>${h(name)}</span><em>${v[0]}, ${v[1]}</em></div>`).join('')}</div><div class="btnrow"><button class="btn" id="fx-pv-open">Open</button><button class="btn" id="fx-pv-rest" data-x="fx.p.prev">Restore…</button></div>`,
      m => {
        m.$('#fx-pv-open').onclick = () => S.alert(name, 'This opens a read-only copy of the folder as it was at that time. The usual, safe way to recover one file is to open the old version and <b>copy the file out</b>, not to restore the whole folder.');
        m.$('#fx-pv-rest').onclick = () => rr.write === false || !rr.acc || RANK[rr.acc.lvl] < 2 ? S.alert('Previous Versions', 'You need Modify permission on this folder to restore a previous version.', null, 'error') : S.confirm('Previous Versions', `Are you sure you want to restore the previous version of "<b>${h(name)}</b>" from Today, 12:00?<br><br>This will replace the current version and <b>cannot be undone</b>.`, () => S.did(`Restored a previous version of ${name}`, '<p>Windows copied the folder back from the file server\'s <b>shadow copy</b> (Volume Shadow Copy Service). Everything saved after that snapshot was overwritten.</p><p>Shadow copies are quick, but they live on the same disk as the data, so they are a convenience, not a backup.</p>'));
      }]);
    tabsDlg(`${name} Properties`, tabs, 400, r.kind === 'denied' ? 'security' : 'general');
  }
  function driveProps(c, it) {
    const p = S.pcx(c.id), d = disk(c);
    if (it.drive !== 'C') { const dr = drives(c, userAt(c)).find(x => x.letter === it.drive); return S.modal({ title: `${dr.label} (${dr.letter}:) Properties`, width: 380, body: `<div class="ps-big">${S.fi('drive', 30)}<b>${h(dr.label)} (${dr.letter}:)</b></div><table class="attrs" data-x="fx.drive.net"><tr><th>Type:</th><td>Network Drive</td></tr><tr><th>File system:</th><td>NTFS</td></tr><tr><th>Network path:</th><td><code>${h(dr.unc)}</code></td></tr><tr><th>Connected by:</th><td>${dr.manual ? 'Mapped by hand on this PC' : 'Group Policy (BW-Drive-Maps)'}</td></tr></table>` }); }
    const draw = () => `<div class="ps-big">${S.fi('drive', 30)}<b>Local Disk (C:)</b></div><table class="attrs"><tr><th>Type:</th><td>Local Disk</td></tr><tr><th>File system:</th><td>NTFS</td></tr><tr><th>Used space:</th><td>${disk(c).used} GB</td></tr><tr><th>Free space:</th><td class="${disk(c).free < 15 ? 'bad' : ''}">${disk(c).free} GB</td></tr><tr><th>Capacity:</th><td>${d.total} GB</td></tr><tr data-x="fx.bitlocker"><th>BitLocker:</th><td>${p.bitlocker ? 'On — the drive is encrypted' : '<span class="bad">Off — the drive is not encrypted</span>'}</td></tr></table>
      <div class="fx-bar big ${disk(c).free < 15 ? 'full' : ''}"><i style="width:${disk(c).used / d.total * 100}%"></i></div><p style="margin-top:10px"><button class="btn" id="fx-clean" data-x="fx.cleanup" ${p.cleaned ? 'disabled' : ''}>Disk Clean-up</button></p>`;
    const m = S.modal({ title: 'Local Disk (C:) Properties', width: 380, body: `<div id="fx-dp">${draw()}</div>` });
    const wire = () => {
      m.$('#fx-clean').onclick = () => S.modal({
        title: 'Disk Clean-up for (C:)', width: 400, body: `<div class="frm" data-x="fx.cleanup"><p>You can use Disk Clean-up to free up to <b>21.4 GB</b> of disk space on (C:).</p><p>Files to delete:</p><div class="pick-list" style="height:118px">${[['Windows Update Clean-up', '11.4 GB'], ['Temporary files', '3.2 GB'], ['Recycle Bin', '6.1 GB'], ['Delivery Optimisation Files', '0.7 GB']].map(r => `<label class="pick-row"><input type="checkbox" checked><span>${r[0]}</span><em>${r[1]}</em></label>`).join('')}</div></div>`,
        buttons: [{ label: 'OK', primary: true, onClick: () => { p.cleaned = true; S.did(`Freed disk space on ${c.name}`, '<p>Disk Clean-up removed old Windows Update files, temporary files and the Recycle Bin contents: about 21 GB.</p><p>A system drive with less than 10–15% free causes slow performance, failed updates and Outlook errors. The usual culprits are the Downloads folder, a huge local mail cache and leftover update files.</p>'); S.commit(); m.$('#fx-dp').innerHTML = draw(); wire(); } }, { label: 'Cancel' }]
      });
    };
    wire();
  }
  function mapDrive(preset) {
    const c = S.host('explorer'), u = userAt(c), p = S.pcx(c.id), used = drives(c, u).map(d => d.letter).concat('C');
    const free = 'ZYXWVUTRQONMLKJG'.split('').filter(l => !used.includes(l));
    S.modal({
      title: 'Map Network Drive', width: 460,
      body: `<div class="frm" data-x="fx.cmd.map"><p><b>What network folder would you like to map?</b></p><p class="note">Specify the drive letter for the connection and the folder that you want to connect to:</p><label>Drive:<select id="md-l">${free.map(l => `<option>${l}:</option>`).join('')}</select></label><label>Folder:<input type="text" id="md-f" value="${h(preset || '')}" placeholder="Example: \\\\server\\share"></label><label class="ck"><input type="checkbox" checked><span>Reconnect at sign-in</span></label><label class="ck"><input type="checkbox"><span>Connect using different credentials</span></label></div>`,
      buttons: [{
        label: 'Finish', primary: true, onClick: api => {
          const unc = api.$('#md-f').value.trim().replace(/\\+$/, ''), r = look(unc, c, u);
          if (!/^\\\\[^\\]+\\[^\\]+/.test(unc) || r.kind === 'missing' || r.kind === 'nonet') { S.alert('Windows', `Windows cannot access <b>${h(unc || '(nothing typed)')}</b><br><br>Check the spelling of the name. Otherwise, there might be a problem with your network.<br><br>Error code: 0x80070035 — The network path was not found.`, null, 'error'); return false; }
          if (r.kind === 'denied') { S.explain('fx.denied', true); S.alert('Windows', `<b>${h(unc)}</b> is not accessible. You might not have permission to use this network resource.<br><br>Access is denied.`, null, 'error'); return false; }
          (p.maps = p.maps || []).push({ letter: api.$('#md-l').value[0], unc });
          S.did(`Mapped ${api.$('#md-l').value} to ${unc}`, `<p>A mapped drive is only a <b>shortcut with a letter</b> to a folder on a server. The files stay on the server; nothing is copied to the PC.</p><p>In a company the standard drives are mapped automatically by Group Policy according to group membership, so a missing drive usually means "not in the group yet" or "policy has not refreshed" (<code>gpupdate /force</code>) rather than something to map by hand.</p>`);
          S.commit(); fxGo(api.$('#md-l').value);
        }
      }, { label: 'Cancel' }]
    });
  }
  function newFolder() {
    const c = S.host('explorer'), u = userAt(c), r = look(FX.path, c, u);
    if (r.kind !== 'folder') return;
    if (!r.write) { S.explain('fx.denied', true); return S.alert('Destination Folder Access Denied', `<b>You need permission to perform this action</b><br><br>${S.ic('folder')} ${h(r.title)}<br><br><span class="muted">${h(u.display)} has <b>Read</b> access here (through ${h(r.acc.by.join(', '))}). Creating or changing files needs <b>Modify</b>.</span>`, null, 'error'); }
    const list = made()[r.canon.toLowerCase()] = made()[r.canon.toLowerCase()] || [];
    let n = 'New folder', i = 2;
    while (Object.keys(r.node).concat(list).some(x => x.toLowerCase() === n.toLowerCase())) n = `New folder (${i++})`;
    list.push(n); S.save(); FX.sel = FX.path.replace(/\\+$/, '') + '\\' + n; S.render('explorer');
  }
  function fxDelete(it) {
    const c = S.host('explorer'), u = userAt(c), r = look(FX.path, c, u), p = S.pcx(c.id);
    if (!it || r.kind !== 'folder') return;
    if (r.spool) {
      // The classic fix for a jammed print queue: stop the spooler, empty this folder, start the spooler.
      if (!c.issues.spooler) return S.alert('File In Use', `The action can't be completed because the file is open in <b>Print Spooler</b>.<br><br>Close the file and try again.`, null, 'warn');
      return S.confirm('Delete File', `Are you sure you want to permanently delete the ${Object.keys(r.node).length} files in this folder?`, () => { p.spoolCleared = true; S.did(`Cleared the print queue folder on ${c.name}`, '<p>Every document waiting to print is stored as a pair of files (.SPL and .SHD) in <code>C:\\Windows\\System32\\spool\\PRINTERS</code>. One corrupt job here can crash the Print Spooler every time it starts.</p><p>You deleted them while the spooler was stopped — the only time Windows lets you. Now start the <b>Print Spooler</b> service again (Services, or <code>Start-Service Spooler</code>).</p>'); S.commit(); });
    }
    if (it.mine) return S.confirm('Delete Folder', r.local ? `Are you sure you want to move this folder to the Recycle Bin?<br><br>${h(it.name)}` : `Are you sure you want to <b>permanently</b> delete this folder?<br><br>${h(it.name)}<br><br><span class="muted">Files deleted from a network share do not go to the Recycle Bin.</span>`, () => { const k = r.canon.toLowerCase(); made()[k] = made()[k].filter(x => x !== it.name); S.save(); FX.sel = null; S.render('explorer'); });
    if (!r.write) return S.alert('File Access Denied', '<b>You need permission to perform this action</b>', null, 'error');
    S.alert('Simulation', `The simulator keeps the company's files in place, so <b>${h(it.name)}</b> cannot be deleted. In real life this would ${r.local ? 'move it to the Recycle Bin' : 'delete it permanently — network shares have no Recycle Bin, so the only way back is Previous Versions or the backup'}.`);
  }
  function connectPrinter(it) {
    const c = S.host('explorer'), u = userAt(c), p = S.pcx(c.id);
    if (c.issues.spooler) return S.alert('Printers', 'Operation could not be completed (error 0x000006ba). The local Print Spooler service is not running. Please restart the spooler or restart the machine.', null, 'error');
    if (it.name === 'Floor2-Colour' && !inGrp('g-print2', u) && !inGrp('g-it', u)) return S.alert('Windows Printer Installation', `Windows cannot connect to the printer. Access is denied.<br><br><span class="muted">${h(u.display)} is not in the group <b>Printer-Floor2</b>.</span>`, null, 'error');
    p.printers = p.printers || [];
    if (!p.printers.includes(it.name)) p.printers.push(it.name);
    S.did(`Connected ${c.name} to ${it.path}`, '<p>Opening a printer on the print server downloads its driver and adds it to this user\'s printers. The print server holds the queue, the driver and the settings, so every PC prints the same way.</p><p>Printers that everyone needs are deployed automatically by Group Policy; connecting by hand like this is for one-offs.</p>');
    S.commit(); S.toast(`<b>${h(it.name)}</b> on BW-PRINT01 was added.`, 'ok', 'Printers');
  }

  const fxActs = {
    go(d) { fxOpen(d.id); }, nav(d) { fxGo(d.id); },
    back() { if (FX.back.length) { FX.fwd.push(FX.path); fxGo(FX.back.pop(), true); } }, fwd() { if (FX.fwd.length) { FX.back.push(FX.path); fxGo(FX.fwd.pop(), true); } },
    up() { const p = parentOf(FX.path); if (p) fxGo(p); }, refresh() { S.render('explorer'); },
    edit() { FX.edit = true; S.render('explorer'); },
    newf() { newFolder(); }, map() { mapDrive(/^\\\\[^\\]+\\[^\\]+$/.test(FX.sel || '') ? FX.sel : ''); },
    del() { const it = fxSel(); if (it) fxDelete(it); },
    props() { const it = fxSel(); if (it) return fxProps(it); if (FX.path !== 'pc' && FX.path !== 'home' && FX.path !== 'net') fxProps({ path: FX.path }); },
    info(d) { S.explain(d.x, true); }
  };
  let fxRows = [];
  const fxSel = () => fxRows.find(i => i.path === FX.sel || (i.drive && i.drive + ':' === FX.sel));
  function fxMenu(e, it) {
    if (!it) { const r = look(FX.path, S.host('explorer'), userAt(S.host('explorer'))); return S.ctx(e, [{ label: 'View', sub: [{ label: 'Details', checked: true }, { label: 'Large icons', disabled: true }] }, { label: 'Sort by', disabled: true }, { label: 'Refresh', onClick: () => S.render('explorer') }, { sep: 1 }, { label: 'New', disabled: r.kind !== 'folder', sub: [{ label: 'Folder', x: 'fx.cmd.new', onClick: newFolder }] }, { sep: 1 }, { label: 'Map network drive…', x: 'fx.cmd.map', onClick: () => mapDrive('') }, { label: 'Properties', x: 'fx.cmd.props', disabled: r.kind !== 'folder', onClick: () => fxProps({ path: FX.path }) }]); }
    S.ctx(e, [{ label: it.printer ? 'Connect…' : 'Open', bold: true, onClick: () => it.printer ? connectPrinter(it) : fxOpen(it.drive ? it.drive + ':' : it.path) }, { sep: 1 },
      { label: 'Map network drive…', x: 'fx.cmd.map', disabled: !it.share || it.sys, onClick: () => mapDrive(it.path) },
      { label: 'Copy as path', x: 'fx.unc', disabled: !!it.drive, onClick: () => S.toast(`Copied: <code>${h(it.path)}</code>`, '', 'File Explorer') }, { sep: 1 },
      { label: 'Delete', x: 'fx.cmd.delete', disabled: !!(it.drive || it.share || it.printer), onClick: () => fxDelete(it) }, { sep: 1 },
      { label: 'Properties', x: 'fx.cmd.props', disabled: !!(it.printer || it.sys), onClick: () => fxProps(it) }]);
  }

  S.views.explorer = {
    render(root) {
      const c = S.host('explorer'), u = userAt(c);
      if (FX.host !== c.id) Object.assign(FX, { host: c.id, path: 'pc', back: [], fwd: [], sel: null, edit: false, q: '' });
      let r = look(FX.path, c, u);
      if (!['pc', 'home', 'net', 'folder', 'server'].includes(r.kind)) { FX.path = 'pc'; r = { kind: 'pc' }; }
      const drv = drives(c, u), d = disk(c), p = S.pcx(c.id), prof = `C:\\Users\\${u.sam}`;
      const title = r.kind === 'pc' ? 'This PC' : r.kind === 'home' ? 'Home' : r.kind === 'net' ? 'Network' : r.kind === 'server' ? r.server.name : r.title;
      let main;
      if (r.kind === 'pc') {
        fxRows = [{ drive: 'C' }].concat(drv.map(x => ({ drive: x.letter })));
        const tile = (letter, label, sub, bar, x, cls) => `<button class="fx-tile ${FX.sel === letter + ':' ? 'sel' : ''} ${cls || ''}" data-sel="${letter}:" data-x="${x}">${S.fi('drive', 34)}<span><b>${h(label)} (${letter}:)</b>${bar}<em>${sub}</em></span></button>`;
        main = `<h5 data-x="fx.nav.pc">Devices and drives</h5><div class="fx-tiles">${tile('C', 'Local Disk', `${d.free} GB free of ${d.total} GB${p.bitlocker ? ' · <gl-i class=lock></gl-i> BitLocker' : ''}`, `<i class="fx-bar ${d.free < 15 ? 'full' : ''}"><i style="width:${d.used / d.total * 100}%"></i></i>`, 'fx.drive.c')}</div>
          <h5 data-x="fx.drive.net">Network locations</h5><div class="fx-tiles">${drv.map(x => tile(x.letter, x.label, x.off ? 'Disconnected network drive' : h(x.unc), x.off ? '' : `<i class="fx-bar"><i style="width:${30 + hash(x.unc) % 45}%"></i></i>`, x.letter === 'H' ? 'fx.home' : 'fx.drive.net', x.off ? 'off' : '')).join('')}</div>
          ${c.issues.gpo ? `<p class="fx-hint" data-x="fx.drive.net">${S.fi('info', 15)} ${h(u.first)} expects an F: drive here.</p>` : ''}`;
      } else if (r.kind === 'home') {
        fxRows = ['Desktop', 'Documents', 'Downloads', 'Pictures'].map(n => ({ name: n, folder: true, path: prof + '\\' + n }));
        main = `<h5 data-x="fx.nav.home">Quick access</h5><div class="fx-tiles">${fxRows.map(i => `<button class="fx-tile ${FX.sel === i.path ? 'sel' : ''}" data-sel="${h(i.path)}" data-x="fx.nav.home">${S.ic('folder', 32)}<span><b>${i.name}</b><em>Stored locally</em></span></button>`).join('')}</div>`;
      } else if (r.kind === 'net') {
        fxRows = noNet(c) ? [] : ['BW-FS01', 'BW-PRINT01', 'BW-DC01'].map(n => ({ name: n, server: true, path: '\\\\' + n }));
        main = noNet(c) ? `<p class="fx-hint" data-x="fx.nav.net">${S.fi('warn', 15)} This PC is not connected to a network, so no computers can be found.</p>` : `<h5 data-x="fx.nav.net">Computer</h5><div class="fx-tiles">${fxRows.map(i => `<button class="fx-tile ${FX.sel === i.path ? 'sel' : ''}" data-sel="${h(i.path)}" data-x="fx.item.server">${S.ic('computer', 32)}<span><b>${i.name}</b><em>${h((S.findComputer(i.name) || {}).desc || '')}</em></span></button>`).join('')}</div>`;
      } else {
        fxRows = fxItems(r, c, u).filter(i => !FX.q || i.name.toLowerCase().includes(FX.q.toLowerCase()));
        const xOf = i => i.printer ? 'fx.item.printer' : i.share ? 'fx.item.share' : r.spool ? 'fx.spool' : i.name === 'hosts' ? 'fx.hosts' : i.folder ? 'fx.item.folder' : 'fx.item.file';
        main = `<table class="fx-table"><thead><tr><th data-x="fx.col.name">Name</th><th data-x="fx.col.mod">${r.kind === 'server' ? 'Comments' : 'Date modified'}</th><th data-x="fx.col.type">Type</th><th data-x="fx.col.size">Size</th></tr></thead><tbody>${fxRows.map(i => `<tr class="${FX.sel === i.path ? 'sel' : ''}" data-sel="${h(i.path)}" data-x="${xOf(i)}"><td>${fIcon(i)}${h(i.name)}</td><td>${i.note ? h(i.note) : i.mine ? S.fmtDate(new Date().toISOString()) : modOf(i.name)}</td><td>${i.printer ? 'Shared printer' : i.share ? 'Share' : i.folder ? 'File folder' : h(typeOf(i.name))}</td><td>${i.folder || i.share || i.printer ? '' : sizeTxt(i.size)}</td></tr>`).join('') || `<tr class="empty"><td colspan="4">${FX.q ? 'No items match your search.' : 'This folder is empty.'}</td></tr>`}</tbody></table>`;
      }
      const navb = (id, icon, label, x, indent) => `<button class="${FX.path === id ? 'on' : ''}" data-act="nav" data-id="${h(id)}" data-x="${x}" style="padding-left:${8 + (indent || 0) * 16}px">${icon}<span>${h(label)}</span></button>`;
      const cr = crumbs(c, u), disp = FX.path === 'pc' ? 'This PC' : FX.path === 'home' ? 'Home' : FX.path === 'net' ? 'Network' : FX.path;
      const cb = (a, icon, label, x, off) => `<button data-act="${a}" data-x="${x}" title="${label}" ${off ? 'disabled' : ''}>${S.fi(icon, 16)}<span>${label}</span></button>`;
      const inFolder = r.kind === 'folder';
      root.innerHTML = S.frame.win({
        icon: S.app('explorer', 16), title: title + ' - File Explorer', x: 'fx.window', body: shell('explorer', 'fx', `
        <div class="fx-cmd">${cb('newf', 'add', 'New folder', 'fx.cmd.new', !inFolder)}<i></i>${cb('info', 'copy', 'Copy', 'fx.cmd.copy', true)}${cb('del', 'trash', 'Delete', 'fx.cmd.delete', !FX.sel || !inFolder)}${cb('props', 'info', 'Properties', 'fx.cmd.props', !(FX.sel || inFolder))}<i></i>${cb('map', 'net', 'Map network drive', 'fx.cmd.map')}<span class="grow"></span><span class="fx-as" data-x="fx.signedin">${S.fi('person', 14)} ${h(S.NETBIOS)}\\${h(u.sam)}</span></div>
        <div class="fx-addr"><button data-act="back" data-x="ad.tb.back" ${FX.back.length ? '' : 'disabled'} title="Back">${S.fi('back', 16)}</button><button data-act="fwd" data-x="ad.tb.back" ${FX.fwd.length ? '' : 'disabled'} title="Forward">${S.fi('fwd', 16)}</button><button data-act="up" data-x="ad.tb.up" ${parentOf(FX.path) ? '' : 'disabled'} title="Up">${S.fi('up', 16)}</button><button data-act="refresh" data-x="ad.tb.refresh" title="Refresh">${S.fi('refresh', 16)}</button>
          <div class="fx-path" data-x="fx.addr">${FX.edit ? `<input type="text" id="fx-in" value="${h(disp)}" spellcheck="false">` : cr.map((k, i) => `<button data-act="nav" data-id="${h(k[1])}">${h(k[0])}</button>${i < cr.length - 1 ? '<i>›</i>' : ''}`).join('') + '<span class="grow" data-act="edit" title="Click to type a path"></span>'}</div>
          <label class="fx-search" data-x="fx.search">${S.fi('search', 14)}<input type="text" id="fx-q" placeholder="Search ${h(title)}" value="${h(FX.q)}"></label></div>
        <div class="fx-main">
          <div class="fx-nav" data-scroll="fxnav">${navb('home', S.fi('home', 16), 'Home', 'fx.nav.home')}${['Desktop', 'Documents', 'Downloads'].map(n => navb(prof + '\\' + n, S.ic('folder'), n, 'fx.nav.home', 1)).join('')}<hr>${navb('pc', S.fi('device', 16), 'This PC', 'fx.nav.pc')}${navb('C:', S.fi('drive', 16), 'Local Disk (C:)', 'fx.drive.c', 1)}${drv.map(x => navb(x.letter + ':', S.fi('drive', 16), `${x.label} (${x.letter}:)`, x.letter === 'H' ? 'fx.home' : 'fx.drive.net', 1)).join('')}<hr>${navb('net', S.fi('net', 16), 'Network', 'fx.nav.net')}${noNet(c) ? '' : ['BW-FS01', 'BW-PRINT01'].map(n => navb('\\\\' + n, S.ic('computer'), n, 'fx.item.server', 1)).join('')}</div>
          <div class="fx-list" data-scroll="fxlist">${main}</div>
        </div>
        <div class="fx-status" data-x="fx.status"><span>${fxRows.length} item${fxRows.length === 1 ? '' : 's'}</span>${FX.sel ? '<span>1 item selected</span>' : ''}${r.acc ? `<span class="grow"></span><span data-x="fx.p.security">Your access here: <b>${LVL[r.acc.lvl]}</b> (through ${h(r.acc.by.join(', '))})</span>` : ''}</div>`) });
      const acts = act(root, fxActs);
      root.onclick = e => {
        if (e.target.closest('[data-act]')) return acts(e);
        const s = e.target.closest('[data-sel]');
        if (s || e.target.closest('.fx-list')) { FX.sel = s ? s.dataset.sel : null; $$('[data-sel].sel', root).forEach(x => x.classList.remove('sel')); if (s) s.classList.add('sel'); $$('.fx-cmd [data-act=del]', root).forEach(b => b.disabled = !FX.sel || !inFolder); $$('.fx-cmd [data-act=props]', root).forEach(b => b.disabled = !(FX.sel || inFolder)); }
      };
      root.ondblclick = e => { const s = e.target.closest('[data-sel]'); if (!s) return; const it = fxRows.find(i => i.path === s.dataset.sel); if (it && it.printer) connectPrinter(it); else fxOpen(s.dataset.sel); };
      root.oncontextmenu = e => { const s = e.target.closest('[data-sel]'); if (s) { FX.sel = s.dataset.sel; $$('[data-sel].sel', root).forEach(x => x.classList.remove('sel')); s.classList.add('sel'); fxMenu(e, fxSel()); } else if (e.target.closest('.fx-list')) fxMenu(e, null); };
      const inp = $('#fx-in', root), q = $('#fx-q', root);
      if (inp) { inp.focus(); inp.select(); inp.onkeydown = e => { if (e.key === 'Enter') { const v = inp.value.trim(), k = { 'this pc': 'pc', home: 'home', network: 'net' }[v.toLowerCase()] || v; FX.edit = false; if (k === FX.path) S.render('explorer'); else fxOpen(k); if (FX.edit === false && FX.path !== k) S.render('explorer'); } else if (e.key === 'Escape') { FX.edit = false; S.render('explorer'); } }; inp.onblur = () => { if (FX.edit) { FX.edit = false; S.render('explorer'); } }; }
      q.oninput = () => { FX.q = q.value; if (inFolder || r.kind === 'server') { S.render('explorer'); const n = $('#fx-q'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } } };
    }
  };
  S.fxShow = path => { FX.back.push(FX.path); FX.path = path; S.go('explorer'); };

  // ===========================================================================
  // SETTINGS
  // ===========================================================================
  const G = { page: 'system', sub: null, host: null, job: null };
  const NAV = [['system', 'device', 'System', 'set.nav.system'], ['devices', 'bluetooth', 'Bluetooth & devices', 'set.nav.devices'], ['network', 'wifi', 'Network & internet', 'set.nav.network'], ['apps', 'apps', 'Apps', 'set.nav.apps'], ['accounts', 'person', 'Accounts', 'set.nav.accounts'], ['time', 'clock', 'Time & language', 'set.nav.time'], ['privacy', 'shield', 'Privacy & security', 'set.nav.privacy'], ['update', 'sync', 'Windows Update', 'set.nav.update']];
  const SUBS = { about: 'About', troubleshoot: 'Troubleshoot', printers: 'Printers & scanners', ethernet: 'Ethernet', vpn: 'VPN', advnet: 'Advanced network settings', installed: 'Installed apps', startup: 'Startup', work: 'Access work or school', date: 'Date & time' };
  const UPDATES = [['2026-02 Cumulative Update for Windows 11 Version 23H2 for x64-based Systems (KB5051989)', 'Security update'], ['Security Intelligence Update for Microsoft Defender Antivirus - KB2267602', 'Definition update'], ['Dell Inc. - Firmware - 1.21.0', 'Driver update']];
  const card = (act, icon, title, sub, x, right, id) => `<button class="set-card" data-act="${act}" ${id ? `data-id="${id}"` : ''} data-x="${x}">${S.fi(icon, 20)}<span><b>${title}</b><em>${sub}</em></span>${right === undefined ? S.fi('fwd', 14) : right}</button>`;
  const row = (label, val, x) => `<div class="set-kv" data-x="${x}"><span>${label}</span><b>${val}</b></div>`;
  // Printers this user has: the ones Group Policy deploys, plus any connected by hand.
  function printersOf(c, u) {
    if (c.issues.spooler) return [];
    const p = S.pcx(c.id), list = [['Floor1-Mono on BW-PRINT01', 'net']];
    if (inGrp('g-print2', u) || (p.printers || []).includes('Floor2-Colour')) list.push(['Floor2-Colour on BW-PRINT01', 'net']);
    return list.concat([['Microsoft Print to PDF', 'local'], ['OneNote (Desktop)', 'local']]).filter(x => !(p.printersGone || []).includes(x[0]));
  }
  const appsOf = c => [['Microsoft 365 Apps for business - en-gb', 'Microsoft Corporation', '16.0.18429', '1.9 GB', 'repair'], ['Microsoft Teams', 'Microsoft', '25017.203', '380 MB'], ['Microsoft Edge', 'Microsoft Corporation', '132.0.2957', '710 MB', 'core'], ['Company Portal', 'Microsoft Corporation', '11.2.1002', '95 MB'], ['Dell Command | Update', 'Dell Inc.', '5.4.0', '160 MB'], ['7-Zip 24.08 (x64)', 'Igor Pavlov', '24.08', '5.6 MB'], ['Adobe Acrobat Reader', 'Adobe', '24.005', '590 MB']]
    .concat(c.id === 'c-lt001' ? [['WebCompanion', 'Lavasoft', '8.9.0', '44 MB', 'unwanted'], ['Free PDF Converter Pro', 'Unknown publisher', '3.1', '120 MB', 'unwanted']] : []).concat(c.id === S.MYPC ? [['Remote Server Administration Tools', 'Microsoft Corporation', '10.0.22621', '210 MB', 'core']] : []).filter(a => !(S.pcx(c.id).appsGone || []).includes(a[0]));
  // Programs that start when the user signs in. Task Manager's Start-up apps tab shows the same list.
  const startupOf = c => [['Microsoft Teams', 'Microsoft', 'High'], ['Microsoft OneDrive', 'Microsoft Corporation', 'Medium'], ['Windows Security notification icon', 'Microsoft Corporation', 'Low'], ['Dell SupportAssist', 'Dell Inc.', 'Medium']].concat(c.id === 'c-lt001' ? [['WebCompanion', 'Lavasoft', 'High'], ['Spotify', 'Spotify AB', 'High']] : []).filter(a => !(S.pcx(c.id).appsGone || []).includes(a[0])).map(a => ({ name: a[0], pub: a[1], impact: a[2], on: (S.pcx(c.id).startup || {})[a[0]] !== false }));
  const setStartup = (c, name, on) => { const p = S.pcx(c.id); (p.startup = p.startup || {})[name] = on; S.did(`${on ? 'Enabled' : 'Disabled'} "${name}" at start-up on ${c.name}`, `<p>Start-up apps launch by themselves every time the user signs in. Each one makes sign-in slower and keeps using memory all day.</p><p>Disabling one here does not uninstall it: the user can still open it when they want it. This is one of the safest ways to speed up a slow PC.</p>`); S.commit(); };

  function troubleshoot(kind) {
    const c = S.host('settings'), p = S.pcx(c.id);
    const m = S.modal({ title: kind === 'printer' ? 'Printer' : kind === 'net' ? 'Network and Internet' : 'Windows Update', theme: 'fluent', width: 460, body: `<div class="set-ts"><i class="qa-spin"></i><p>Detecting problems…</p></div>`, buttons: [{ label: 'Close' }] });
    setTimeout(() => {
      if (!m.root.isConnected) return;
      let found = null, fixed = false, tip = 'Install the updates from the Windows Update page.';
      if (kind === 'printer' && c.issues.spooler) { found = 'Print Spooler service isn\'t running'; fixed = true; c.issues.spooler = false; S.did(`The printer troubleshooter restarted the Print Spooler on ${c.name}`, '<p>The troubleshooter found the <b>Print Spooler</b> service stopped and started it. The printers are back and waiting jobs will print.</p><p>A troubleshooter only tries the obvious things. If the spooler stops again, look for the cause: Event Viewer › System, a corrupt job in <code>C:\\Windows\\System32\\spool\\PRINTERS</code>, or a bad driver.</p>'); }
      else if (kind === 'net' && c.issues.dhcp && !dhcpOk(c)) { found = '"Ethernet" doesn\'t have a valid IP configuration'; tip = 'Windows reset the adapter and asked again, but no DHCP server answered. The problem is not on this PC: check the DHCP console on the server.'; }
      else if (kind === 'net' && c.issues.dhcp) { found = '"Ethernet" doesn\'t have a valid IP configuration'; fixed = true; c.issues.dhcp = false; S.did(`The network troubleshooter renewed the IP address on ${c.name}`, `<p>The PC had a <b>169.254.x.x</b> address, which Windows gives itself when no DHCP server answers. The troubleshooter reset the adapter and asked again; the DHCP server leased <code>${c.ip}</code>.</p><p>It is the same as running <code>ipconfig /release</code> and <code>ipconfig /renew</code>.</p>`); }
      else if (kind === 'net' && c.issues.dns) found = null;
      else if (kind === 'update' && p.updates === 'due') found = 'Pending updates are waiting to be installed';
      m.body.innerHTML = `<div class="set-ts">${found ? `<h3>Troubleshooting has completed</h3><div class="set-kv"><span>${S.fi(fixed ? 'success' : 'warn', 18)} ${h(found)}</span><b class="${fixed ? '' : 'bad'}">${fixed ? 'Fixed' : 'Not fixed'}</b></div>${fixed ? '' : `<p class="muted">${tip}</p>`}` : `<h3>Troubleshooting couldn't identify the problem</h3><p class="muted">${kind === 'net' && c.issues.dns ? 'The adapter, the IP address and the gateway are all fine, so the troubleshooter sees nothing wrong. A wrong <b>name</b> lookup is not something it checks — try <code>nslookup</code> and <code>ipconfig /flushdns</code> in PowerShell.' : 'No changes or updates were necessary.'}</p>`}</div>`;
      if (fixed) S.commit();
    }, 1600);
  }
  function domainDlg() {
    const c = S.host('settings');
    const m = S.modal({
      title: 'System Properties', width: 420,
      body: `<div class="tabs"><button class="on">Computer Name</button><button disabled>Hardware</button><button disabled>Advanced</button><button disabled>Remote</button></div><div class="tabpane" style="min-height:0" data-x="set.domain"><p>${S.ic('computer', 32)} &nbsp;Windows uses the following information to identify your computer on the network.</p><table class="attrs"><tr><th>Full computer name:</th><td>${h(c.name.toLowerCase())}.${h(S.DOMAIN)}</td></tr><tr><th>Domain:</th><td>${h(S.DOMAIN)}</td></tr></table>${c.trustBroken ? `<p class="simtip"><gl-i class=warn></gl-i> The trust relationship between this workstation and the domain has failed. Rejoining the domain repairs it.</p>` : ''}<p class="note" style="margin-top:10px">To rename this computer or change its domain or workgroup, click Change. &nbsp; <button class="btn" id="sd-change">Change…</button></p></div>`,
      buttons: [{ label: 'Close', primary: true }]
    });
    m.$('#sd-change').onclick = () => {
      if (!S.handsOn('settings') || S.hostVia('settings') === 'qa') return S.alert('Computer Name/Domain Changes', 'Changing the domain membership needs a restart and a local administrator account, so it is done sitting at the PC, not through a remote session.', null, 'warn');
      if (!c.trustBroken) return S.alert('Computer Name/Domain Changes', `<b>${h(c.name)}</b> is already a healthy member of ${h(S.DOMAIN)}. Leaving and rejoining a domain is only for repairing a broken trust relationship.`);
      S.confirm('Computer Name/Domain Changes', `Rejoin <b>${h(c.name)}</b> to the domain <b>${h(S.DOMAIN)}</b>?<br><br>You will be asked for an account with permission to join computers, and the PC must restart.`, () => { S.act.resetComputer(c); m.close(); S.alert('Computer Name/Domain Changes', `Welcome to the ${h(S.DOMAIN)} domain.<br><br>You must restart your computer to apply these changes.`); S.commit(); });
    };
  }
  function repairOffice() {
    S.modal({
      title: 'How would you like to repair your Microsoft 365 and Office programs?', theme: 'fluent', width: 520,
      body: `<div class="ffrm" data-x="set.apps.repair"><label class="ck"><input type="radio" name="rp" value="q" checked><span><b>Quick Repair</b><br><span class="muted">Fixes most issues quickly without the need for an internet connection.</span></span></label><label class="ck"><input type="radio" name="rp" value="o"><span><b>Online Repair</b><br><span class="muted">Fixes all issues, but takes a little longer and requires an internet connection throughout. Reinstalls Office.</span></span></label></div>`,
      buttons: [{ label: 'Repair', primary: true, onClick: api => { const online = api.$('input[name=rp]:checked').value === 'o', c = S.host('settings'); S.did(`Ran ${online ? 'Online' : 'Quick'} Repair of Microsoft 365 Apps on ${c.name}`, `<p><b>Quick Repair</b> checks the installed Office files and replaces damaged ones from a local copy: a few minutes, no internet needed. It fixes most "Outlook will not open" and "Excel crashes on start" tickets.</p><p><b>Online Repair</b> downloads Office again and reinstalls it: 20–40 minutes. Use it only when Quick Repair did not help.</p><p>Neither touches the user's documents or mailbox.</p>`); S.toast('Done repairing!', 'ok', 'Microsoft 365'); } }, { label: 'Cancel' }]
    });
  }

  const pages = {
    system(c, u, p) {
      if (G.sub === 'about') return `<div class="set-box" data-x="set.about"><div class="set-bh">${S.fi('device', 20)}<b>${h(c.name)}</b><em>${S.isServer(c) ? 'PowerEdge R450' : 'Latitude 5440'}</em><span class="grow"></span><button class="btn" data-act="info" data-x="set.rename">Rename this PC</button></div></div>
        <div class="set-box"><h4>Device specifications</h4>${row('Device name', h(c.name), 'set.about.name')}${row('Processor', '13th Gen Intel(R) Core(TM) i5-1345U &nbsp; 1.60 GHz', 'set.about.spec')}${row('Installed RAM', '16.0 GB (15.7 GB usable)', 'set.about.spec')}${row('Device ID', (hash(c.id).toString(16) + '0000000').slice(0, 8).toUpperCase() + '-4F2A-4C1B-9D3E-' + (hash(c.name).toString(16) + '000000000000').slice(0, 12).toUpperCase(), 'set.about.spec')}${row('System type', '64-bit operating system, x64-based processor', 'set.about.spec')}</div>
        <div class="set-box"><h4>Windows specifications</h4>${row('Edition', h(c.os), 'set.about.win')}${row('Version', '23H2', 'set.about.win')}${row('OS build', S.osBuild(c).replace('10.0.', ''), 'set.about.build')}${row('Experience', 'Windows Feature Experience Pack 1000.22700.1055.0', 'set.about.win')}</div>
        <h5>Related links</h5>${card('domain', 'net', 'Domain or workgroup', `Member of ${h(S.DOMAIN)}${c.trustBroken ? ' — trust relationship failed' : ''}`, 'set.domain')}${card('goto', 'lock', 'BitLocker', p.bitlocker ? 'On — this device is encrypted' : 'Off', 'set.bitlocker', undefined, 'privacy')}`;
      if (G.sub === 'troubleshoot') return `<h5>Most frequent</h5>${[['net', 'wifi', 'Network and Internet', 'set.ts.net'], ['printer', 'printer', 'Printer', 'set.ts.printer'], ['update', 'sync', 'Windows Update', 'set.ts.update']].map(t => `<div class="set-card" data-x="${t[3]}">${S.fi(t[1], 20)}<span><b>${t[2]}</b></span><button class="btn" data-act="ts" data-id="${t[0]}">Run</button></div>`).join('')}<h5>Other</h5>${[['volume', 'Audio'], ['bluetooth', 'Bluetooth'], ['video', 'Camera']].map(t => `<div class="set-card" data-x="set.ts.other">${S.fi(t[0], 20)}<span><b>${t[1]}</b></span><button class="btn" data-act="info" data-x="set.ts.other">Run</button></div>`).join('')}`;
      return `<div class="set-hero" data-x="set.about"><div class="set-pc">${S.fi('device', 44)}</div><div><b>${h(c.name)}</b><em>${S.isServer(c) ? 'PowerEdge R450' : 'Latitude 5440'}</em><button class="lnk" data-act="info" data-x="set.rename">Rename</button></div><span class="grow"></span><div class="set-mini" data-x="set.nav.update">${S.fi('sync', 22)}<span><b>Windows Update</b><em>${p.restart ? 'Restart required' : p.updates === 'due' ? 'Updates available' : 'Up to date'}</em></span></div></div>
        ${card('info', 'device', 'Display', 'Monitors, brightness, night light, display profile', 'set.sys.display')}${card('info', 'volume', 'Sound', 'Volume levels, output, input, sound devices', 'set.sys.sound')}${card('info', 'bell', 'Notifications', 'Alerts from apps and system, do not disturb', 'set.sys.notify')}${card('info', 'power', 'Power & battery', 'Sleep, battery usage, battery saver', 'set.sys.power')}${card('info', 'drive', 'Storage', `${disk(c).used} GB used · ${disk(c).free} GB free`, 'set.sys.storage')}${card('sub', 'help', 'Troubleshoot', 'Recommended troubleshooters, preferences, history', 'set.ts', undefined, 'troubleshoot')}${card('sub', 'info', 'About', 'Device specifications, rename PC, Windows specifications', 'set.about', undefined, 'about')}`;
    },
    devices(c, u, p) {
      const list = printersOf(c, u);
      if (G.sub && G.sub.startsWith('printer:')) {
        const name = G.sub.slice(8), def = (p.defPrinter || list[0] && list[0][0]) === name;
        return `<div class="set-box" data-x="set.printer"><div class="set-bh">${S.fi('printer', 22)}<b>${h(name)}</b><em>Printer status: ${def ? 'Default, ' : ''}Idle</em><span class="grow"></span><button class="btn" data-act="pdef" data-id="${h(name)}" ${def ? 'disabled' : ''} data-x="set.printer.default">Set as default</button><button class="btn" data-act="premove" data-id="${h(name)}" data-x="set.printer.remove">Remove</button></div></div>
          <h5>Printer settings</h5>${card('ptest', 'file', 'Print test page', 'Check the printer works from this PC', 'set.printer.test', '', name)}${card('pqueue', 'menu', 'Open print queue', 'See documents waiting to print', 'set.printer.queue', undefined, name)}${card('info', 'gear', 'Printer properties', /BW-PRINT01/.test(name) ? 'Driver, port and sharing are managed on BW-PRINT01' : 'Local software printer', 'set.printer.props')}${card('info', 'gear', 'Printing preferences', 'Orientation, duplex, colour', 'set.printer.props')}`;
      }
      if (G.sub === 'printers') return `<div class="set-card" data-x="set.printer.add">${S.fi('printer', 20)}<span><b>Add a printer or scanner</b></span><button class="btn primary" data-act="padd">Add device</button></div>
        ${c.issues.spooler ? `<div class="banner warn" data-x="set.printer.spooler">${S.fi('warn', 16)}<span><b>The print spooler service isn't running.</b> No printers can be shown or used until it is started.</span></div>` : ''}
        ${list.map(x => `<button class="set-card" data-act="sub" data-id="printer:${h(x[0])}" data-x="${x[1] === 'net' ? 'set.printer' : 'set.printer.local'}">${S.fi('printer', 20)}<span><b>${h(x[0])}</b><em>${(p.defPrinter || list[0][0]) === x[0] ? 'Default' : ''}</em></span>${S.fi('fwd', 14)}</button>`).join('')}
        <h5>Printer preferences</h5><div class="set-card" data-x="set.printer.default">${S.fi('gear', 20)}<span><b>Let Windows manage my default printer</b><em>Windows sets the default to the printer used most recently at this location</em></span><b>Off</b></div>`;
      return `${card('info', 'bluetooth', 'Bluetooth', 'Discoverable as "' + h(c.name) + '"', 'set.dev.bt', '<b>On</b>')}${card('sub', 'printer', 'Printers & scanners', c.issues.spooler ? 'The print spooler service isn\'t running' : `${list.length} printers`, 'set.printers', undefined, 'printers')}${card('info', 'video', 'Cameras', 'Integrated Webcam', 'set.dev.camera')}${card('info', 'pointer', 'Mouse', 'Buttons, pointer speed, scrolling', 'set.dev.other')}${card('info', 'device', 'USB', 'Notifications, USB battery saver', 'set.dev.usb')}`;
    },
    network(c, u, p) {
      const off = p.nicOff, apipa = c.issues.dhcp && !off, server = S.isServer(c);
      if (G.sub === 'ethernet') return `<div class="set-box"><div class="set-bh" data-x="set.net.status">${S.fi('net', 22)}<b>${off ? 'Not connected' : apipa ? 'Unidentified network' : h(S.DOMAIN)}</b><em>${off ? 'The adapter is disabled' : apipa ? 'No internet' : 'Connected'}</em></div>${row('Network profile type', apipa || off ? 'Public network' : 'Domain network', 'set.net.profile')}</div>
        <div class="set-box">${row('IP assignment', `${server ? 'Manual' : 'Automatic (DHCP)'} &nbsp; <button class="btn" data-act="info" data-x="set.net.ipassign">Edit</button>`, 'set.net.ipassign')}${row('DNS server assignment', `${server ? 'Manual' : 'Automatic (DHCP)'} &nbsp; <button class="btn" data-act="info" data-x="set.net.dnsassign">Edit</button>`, 'set.net.dnsassign')}</div>
        <div class="set-box">${row('Link speed (Receive/Transmit)', off ? '—' : '1000/1000 (Mbps)', 'set.net.link')}${row('IPv4 address', off ? '—' : apipa ? '<span class="bad">169.254.41.77</span>' : c.ip, 'set.net.ip')}${row('IPv4 default gateway', off || apipa ? '—' : server ? '10.10.0.1' : '10.10.20.1', 'set.net.gateway')}${row('IPv4 DNS servers', off || apipa ? '—' : '10.10.0.10 (Unencrypted)<br>10.10.0.11 (Unencrypted)', 'set.net.dns')}${row('Primary DNS suffix', h(S.DOMAIN), 'set.net.dns')}${row('Manufacturer', 'Intel', 'set.net.link')}${row('Description', 'Intel(R) Ethernet Connection (16) I219-LM', 'set.net.link')}${row('Physical address (MAC)', S.macOf(c), 'set.net.mac')}</div>`;
      if (G.sub === 'vpn') return `<div class="set-card" data-x="set.vpn">${S.fi('shield', 20)}<span><b>BW-VPN</b><em>${p.vpn ? 'Connected' : 'IKEv2 · vpn.' + h(S.MAIL)}</em></span><button class="btn ${p.vpn ? '' : 'primary'}" data-act="vpn">${p.vpn ? 'Disconnect' : 'Connect'}</button></div><div class="set-card" data-x="set.vpn">${S.fi('add', 20)}<span><b>VPN connections</b><em>The company VPN is deployed by Intune; do not add another by hand</em></span><button class="btn" disabled>Add VPN</button></div>`;
      if (G.sub === 'advnet') return `<h5>Network adapters</h5><div class="set-card" data-x="set.net.adapter">${S.fi('net', 20)}<span><b>Ethernet</b><em>${off ? 'Disabled' : 'Intel(R) Ethernet Connection (16) I219-LM'}</em></span><button class="btn" data-act="nic">${off ? 'Enable' : 'Disable'}</button></div><div class="set-card" data-x="set.net.adapter">${S.fi('wifi', 20)}<span><b>Wi-Fi</b><em>Intel(R) Wi-Fi 6E AX211 · not connected (cable in use)</em></span><button class="btn" disabled>Disable</button></div><h5>More settings</h5>${card('info', 'refresh', 'Network reset', 'Reset all network adapters to factory settings', 'set.net.reset')}`;
      return `<div class="set-hero" data-x="set.net.status">${S.fi(off || apipa ? 'warn' : 'net', 40)}<div><b>${off ? 'Not connected' : apipa ? 'Ethernet — No internet' : 'Ethernet'}</b><em>${off ? 'You aren\'t connected to any networks' : apipa ? 'Unidentified network · 169.254.41.77' : 'Connected · ' + h(S.DOMAIN)}</em></div><span class="grow"></span><div class="set-mini" data-x="set.net.ip">${S.fi('info', 20)}<span><b>Properties</b><em>${off ? '—' : apipa ? 'Public network' : 'Domain network'}</em></span></div></div>
        ${apipa ? `<div class="banner warn" data-x="set.net.apipa">${S.fi('warn', 16)}<span>This PC gave itself a <b>169.254</b> address because no DHCP server answered. It cannot reach anything useful.</span></div>` : ''}
        ${card('sub', 'net', 'Ethernet', 'Authentication, IP and DNS settings, metered network', 'set.net.ethernet', undefined, 'ethernet')}${card('sub', 'shield', 'VPN', p.vpn ? 'BW-VPN: connected' : 'Add, connect, manage', 'set.vpn', undefined, 'vpn')}${card('info', 'globe', 'Proxy', 'Proxy server for Wi-Fi and Ethernet connections: Off', 'set.net.proxy')}${card('sub', 'gear', 'Advanced network settings', 'View all network adapters, network reset', 'set.net.adapter', undefined, 'advnet')}
        <div class="set-card" data-x="set.ts.net">${S.fi('help', 20)}<span><b>Network troubleshooter</b><em>Find and fix common connection problems</em></span><button class="btn" data-act="ts" data-id="net">Run</button></div>`;
    },
    apps(c, u, p) {
      if (G.sub === 'installed') return `<p class="muted" style="margin-bottom:8px">${appsOf(c).length} apps found</p>${appsOf(c).map(a => `<div class="set-card" data-x="${a[4] === 'unwanted' ? 'set.apps.unwanted' : a[4] === 'repair' ? 'set.apps.repair' : 'set.apps.row'}">${S.fi('apps', 20)}<span><b>${h(a[0])}</b><em>${h(a[2])} · ${h(a[1])}</em></span><em class="muted">${a[3]}</em><button class="set-more" data-act="appmenu" data-id="${h(a[0])}" title="More">${S.fi('more', 16)}</button></div>`).join('')}`;
      if (G.sub === 'startup') return `<p class="muted" style="margin-bottom:8px">Apps can be set to start when you sign in. They mostly start minimised or run only a background task.</p>${startupOf(c).map(a => `<div class="set-card" data-x="set.apps.startup">${S.fi('apps', 20)}<span><b>${h(a.name)}</b><em>${h(a.pub)} · ${a.impact} impact</em></span><button class="set-tog ${a.on ? 'on' : ''}" data-act="startup" data-id="${h(a.name)}"><i></i></button><b>${a.on ? 'On' : 'Off'}</b></div>`).join('')}`;
      return `${card('sub', 'apps', 'Installed apps', 'Uninstall and manage apps on your PC', 'set.apps.installed', undefined, 'installed')}${card('info', 'star', 'Default apps', 'Defaults for file and link types', 'set.apps.default')}${card('sub', 'play', 'Startup', 'Apps that start automatically when you sign in', 'set.apps.startup', undefined, 'startup')}`;
    },
    accounts(c, u, p) {
      if (G.sub === 'work') return `<div class="set-card" data-x="set.acc.work">${S.fi('grid', 20)}<span><b>Add a work or school account</b></span><button class="btn" disabled>Connect</button></div>
        <div class="set-card" data-x="set.acc.domain">${S.fi('net', 20)}<span><b>${h(S.NETBIOS)} AD domain</b><em>${c.trustBroken ? '<span class="bad">Trust relationship with the domain failed</span>' : 'Connected to ' + h(S.NETBIOS) + ' AD domain'}</em></span><button class="btn" data-act="domain">Info</button></div>
        <div class="set-card" data-x="set.acc.mdm">${S.fi('card', 20)}<span><b>Work or school account</b><em>${h(S.upn(u))} · Connected to ${h(S.COMPANY)} MDM</em></span><button class="btn" data-act="mdmsync">Sync</button></div>
        <p class="muted" data-x="set.acc.mdm">Device sync status: last attempted sync ${p.lastSync ? S.fmtDate(p.lastSync) : 'today 07:14'} — the sync was successful.</p>`;
      return `<div class="set-hero" data-x="set.acc.info"><span class="ava">${h((u.first[0] || '') + (u.last[0] || ''))}</span><div><b>${h(u.display)}</b><em>${h(S.upn(u))}</em><em>${u.id === S.ME || inGrp('g-da', u) ? 'Administrator' : 'Standard user'}</em></div></div>
        ${card('info', 'person', 'Your info', 'Profile photo, account type', 'set.acc.info')}${card('info', 'key', 'Sign-in options', 'Windows Hello PIN, fingerprint, security key, password', 'set.acc.signin')}${card('sub', 'card', 'Access work or school', 'Organisation resources such as email, apps and network', 'set.acc.work', undefined, 'work')}${card('info', 'people', 'Other users', 'Device access, work or school users', 'set.acc.other')}`;
    },
    time(c) {
      return `<div class="set-box" data-x="set.time"><div class="set-bh">${S.fi('clock', 22)}<b>${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</b><em>${new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</em></div>${row('Set time automatically', '<b>On</b>', 'set.time')}${row('Time zone', '(UTC+00:00) Dublin, Edinburgh, Lisbon, London', 'set.time')}</div>
        <div class="set-card" data-x="set.time.sync">${S.fi('sync', 20)}<span><b>Sync now</b><em>Last successful time synchronisation: ${S.pcx(c.id).timeSync ? S.fmtDate(S.pcx(c.id).timeSync) : 'today 06:02'}<br>Time server: BW-DC01.${h(S.DOMAIN)}</em></span><button class="btn" data-act="timesync">Sync now</button></div>${card('info', 'globe', 'Language & region', 'English (United Kingdom)', 'set.time.lang')}`;
    },
    privacy(c, u, p) {
      return `<h5>Security</h5><div class="set-card" data-x="set.sec.defender">${S.fi('shield', 20)}<span><b>Windows Security</b><em>Virus &amp; threat protection: no actions needed · Firewall: on (Domain network)</em></span><span class="st ok">${S.fi('success', 16)}</span></div>
        <div class="set-card" data-x="set.bitlocker">${S.fi('lock', 20)}<span><b>Device encryption (BitLocker)</b><em>${p.bitlocker ? 'On — the drive is encrypted and the recovery key is stored in Entra ID' : '<span class="bad">Off — anyone who takes this laptop can read its disk</span>'}</em></span>${p.bitlocker ? '<b>On</b>' : '<button class="btn primary" data-act="bitlocker">Turn on</button>'}</div>
        ${card('info', 'search', 'Find my device', 'On — lets Intune locate a lost laptop', 'set.sec.find')}<h5>Windows permissions</h5>${card('info', 'video', 'Camera', 'Camera access: On · apps can use the camera', 'set.dev.camera')}${card('info', 'volume', 'Microphone', 'Microphone access: On', 'set.sec.mic')}`;
    },
    update(c, u, p) {
      const j = G.job && G.job.id === c.id ? G.job : null;
      const head = j ? ['sync', 'Installing updates…', `${j.pct}% complete`] : p.restart ? ['power', 'Restart required', 'Your device will restart outside of active hours'] : p.updates === 'due' ? ['warn', 'Updates available', 'Your device is missing important security and quality fixes'] : ['success', 'You\'re up to date', 'Last checked: ' + (p.checked ? S.fmtDate(p.checked) : 'Today, 07:20')];
      const btn = j ? '' : p.restart ? `<button class="btn primary" data-act="wurestart" data-x="set.wu.restart">Restart now</button>` : p.updates === 'due' ? `<button class="btn primary" data-act="wuinstall" data-x="set.wu.install">Download &amp; install all</button>` : `<button class="btn primary" data-act="wucheck" data-x="set.wu.check">Check for updates</button>`;
      return `<div class="set-hero ${p.updates === 'due' && !j ? 'warn' : ''}" data-x="set.wu.status">${S.fi(head[0], 40)}<div><b>${head[1]}</b><em>${head[2]}</em></div><span class="grow"></span>${btn}</div>
        ${j ? `<div class="set-prog"><i style="width:${j.pct}%"></i></div>` : ''}
        ${p.updates === 'due' || j ? UPDATES.map(x => `<div class="set-card" data-x="set.wu.item">${S.fi('download', 20)}<span><b>${x[0]}</b><em>${x[1]}</em></span><em class="muted">${j ? (j.pct > 60 ? 'Installing' : 'Downloading') + ' - ' + j.pct + '%' : 'Pending download'}</em></div>`).join('') : ''}
        ${p.restart && !j ? UPDATES.slice(0, 1).map(x => `<div class="set-card" data-x="set.wu.item">${S.fi('download', 20)}<span><b>${x[0]}</b><em>${x[1]}</em></span><em class="muted">Pending restart</em></div>`).join('') : ''}
        <h5>More options</h5>${card('info', 'pause', 'Pause updates', 'Managed by your organisation', 'set.wu.pause', '<b>Off</b>')}${card('info', 'clock', 'Update history', 'Quality, driver and definition updates already installed', 'set.wu.history')}${card('info', 'gear', 'Advanced options', 'Active hours 08:00 – 18:00, optional updates', 'set.wu.hours')}
        <p class="muted" data-x="set.wu.managed" style="margin-top:10px">${S.fi('info', 14)} Some settings are managed by your organisation (Group Policy: BW-Windows-Update).</p>`;
    }
  };
  const sDraw = () => S.render('settings');
  const sActs = {
    page(d) { G.page = d.id; G.sub = null; sDraw(); }, sub(d) { G.sub = d.id; sDraw(); }, goto(d) { G.page = d.id; G.sub = null; sDraw(); }, up() { G.sub = G.sub && G.sub.startsWith('printer:') ? 'printers' : null; sDraw(); },
    info(d) { S.explain(d.x, true); }, ts(d) { troubleshoot(d.id); }, domain() { domainDlg(); },
    pdef(d) { S.pcx(S.host('settings').id).defPrinter = d.id; S.save(); sDraw(); },
    premove(d) { const c = S.host('settings'), p = S.pcx(c.id); S.confirm('Remove device', `Are you sure you want to remove <b>${h(d.id)}</b>?`, () => { (p.printersGone = p.printersGone || []).push(d.id); p.printers = (p.printers || []).filter(n => !d.id.startsWith(n)); G.sub = 'printers'; S.did(`Removed the printer ${d.id} from ${c.name}`, '<p>Removing and re-adding a printer is a standard fix when one printer misbehaves on one PC: it throws away the local copy of the queue and driver settings.</p><p>A printer that Group Policy deploys comes back by itself at the next policy refresh.</p>'); S.commit(); }, 'fluent'); },
    ptest(d) { const c = S.host('settings'); if (c.issues.spooler) return S.alert('Printers', 'Test page failed to print. The print spooler service is not running.', 'fluent', 'error'); if (noNet(c) && /BW-PRINT01/.test(d.id)) return S.alert('Printers', `Windows cannot connect to <b>${h(d.id)}</b>. The print server is not reachable.`, 'fluent', 'error'); S.did(`Printed a test page on ${d.id}`, '<p>A Windows test page proves the whole chain: PC → spooler → driver → print server → printer. If the test page prints but the user\'s document does not, the problem is the document or the application, not the printer.</p>'); S.toast(`A test page has been sent to <b>${h(d.id)}</b>.`, 'ok', 'Printers'); },
    pqueue(d) { S.explain('set.printer.queue', true); S.modal({ title: d.id + ' - Print queue', width: 560, body: `<div class="attr-box" style="height:140px" data-x="set.printer.queue"><table class="attred"><thead><tr><th>Document Name</th><th>Status</th><th>Owner</th><th>Pages</th><th>Size</th><th>Submitted</th></tr></thead><tbody><tr><td colspan="6" class="muted" style="padding:14px">There are no documents in the queue.</td></tr></tbody></table></div><p class="note">0 document(s) in queue</p>`, buttons: [{ label: 'Close', primary: true }] }); },
    padd() {
      const c = S.host('settings');
      if (c.issues.spooler) return S.alert('Add a device', 'Windows can\'t open Add Printer. The local Print Spooler service is not running. Please restart the spooler or restart the machine.', 'fluent', 'error');
      S.modal({ title: 'Add Printer', width: 460, body: `<div class="frm" data-x="set.printer.add"><p><b>Find a printer by other options</b></p><label class="ck"><input type="radio" name="ap" checked><span>Select a shared printer by name</span></label><label><input type="text" id="ap-n" value="\\\\BW-PRINT01\\Floor2-Colour"></label><p class="note">Example: \\\\computername\\printername</p><label class="ck"><input type="radio" name="ap" disabled><span>Add a printer using an IP address or hostname</span></label></div>`,
        buttons: [{ label: 'Next', primary: true, onClick: api => { const m = /^\\\\bw-print01\\(.+)$/i.exec(api.$('#ap-n').value.trim()), pr = m && PRINTERS.find(x => x[0].toLowerCase() === m[1].toLowerCase()); if (!pr) { S.alert('Add Printer', 'Windows couldn\'t connect to the printer. Check the printer name and try again.', null, 'error'); return false; } const p = S.pcx(c.id); p.printersGone = (p.printersGone || []).filter(n => !n.startsWith(pr[0])); connectPrinter({ name: pr[0], path: '\\\\BW-PRINT01\\' + pr[0] }); } }, { label: 'Cancel' }] });
    },
    vpn() {
      const c = S.host('settings'), u = userAt(c), p = S.pcx(c.id);
      if (p.vpn) { p.vpn = false; S.save(); return sDraw(); }
      if (noNet(c)) return S.alert('BW-VPN', 'Can\'t connect to BW-VPN. The network connection between your computer and the VPN server could not be established because the remote server is not responding.', 'fluent', 'error');
      if (!inGrp('g-vpn', u)) { S.explain('set.vpn', true); return S.alert('BW-VPN', `Can't connect to BW-VPN<br><br>The remote connection was denied because the user name and password combination you provided is not recognized, or the selected authentication protocol is not permitted on the remote access server.<br><br><span class="muted">Error 691 · ${h(u.display)} is not a member of <b>VPN-Users</b>.</span>`, 'fluent', 'error'); }
      p.vpn = true; S.did(`Connected ${c.name} to the company VPN`, `<p>The VPN server checked ${h(u.display)}'s sign-in <b>and</b> that the account is in the <b>VPN-Users</b> group, then built an encrypted tunnel into the office network.</p><p>"Error 691" on a VPN almost always means one of two things: wrong password, or not in the group that is allowed to connect.</p>`); S.commit();
    },
    nic() {
      const c = S.host('settings'), p = S.pcx(c.id), v = S.hostVia('settings');
      if (!p.nicOff) {
        if (v === 'qa') return S.alert('Network Connections', 'You are controlling this PC over the network. Disabling its network adapter would cut your own Quick Assist session, and nobody would be there to enable it again.', 'fluent', 'warn');
        if (!v) return S.alert('Network Connections', 'This is your own workstation. Disabling its adapter would disconnect every tool you are using.', 'fluent', 'warn');
        p.nicOff = true; S.save(); return sDraw();
      }
      p.nicOff = false;
      if (!dhcpOk(c)) { c.issues.dhcp = true; S.did(`Re-enabled the network adapter on ${c.name}`, '<p>The adapter came back and asked for an address, but <b>no DHCP server answered</b>, so Windows gave itself a 169.254 address.</p><p>Nothing more can be done on this PC. Look at the DHCP console on the server: is it authorized, and is the scope for this network active and not full?</p>'); return S.commit(); }
      const was = c.issues.dhcp; c.issues.dhcp = false;
      S.did(`Disabled and re-enabled the network adapter on ${c.name}`, `<p>Turning the adapter off and on makes Windows start the connection from scratch: it detects the cable, asks the DHCP server for an address again and re-registers in DNS.</p>${was ? `<p><gl-i class=ok></gl-i> This PC was stuck on a 169.254 address. It now has <code>${c.ip}</code>.</p>` : ''}<p>It is the mouse version of <code>ipconfig /release</code> then <code>ipconfig /renew</code>.</p>`); S.commit();
    },
    appmenu(d, e, el) {
      const c = S.host('settings'), a = appsOf(c).find(x => x[0] === d.id);
      S.ctx(e, [{ label: 'Modify', x: 'set.apps.repair', disabled: a[4] !== 'repair', onClick: repairOffice }, { label: 'Uninstall', x: 'set.apps.uninstall', disabled: a[4] === 'core', onClick: () => S.confirm('Uninstall', `This app and its related info will be uninstalled.<br><br><b>${h(a[0])}</b>`, () => { const p = S.pcx(c.id); (p.appsGone = p.appsGone || []).push(a[0]); S.did(`Uninstalled ${a[0]} from ${c.name}`, a[4] === 'unwanted' ? '<p><gl-i class=ok></gl-i> That was unwanted software: the kind that arrives bundled with a "free" download, starts with Windows, shows adverts and slows the PC down. Removing it is the right call; then ask how it got there.</p><p>Standard users cannot normally install software, which is exactly why companies do not make everyone a local administrator.</p>' : '<p>The app was removed from this PC. If it is one the company deploys through Intune, it will be reinstalled automatically at the next device sync.</p>'); S.commit(); }, 'fluent') }], el, 'fl');
    },
    startup(d) { const c = S.host('settings'), a = startupOf(c).find(x => x.name === d.id); setStartup(c, a.name, !a.on); },
    mdmsync() { const c = S.host('settings'); if (noNet(c)) return S.alert('Sync', 'The sync could not be initiated (0x80072ee7). Check the network connection.', 'fluent', 'error'); S.pcx(c.id).lastSync = new Date().toISOString(); S.did(`Started a device sync on ${c.name}`, '<p>The PC contacted <b>Intune</b> and asked for its latest policies, apps and compliance rules. This is the device-side twin of the <b>Sync</b> button in the Intune admin center.</p><p>Use it after you change something for a user in Intune and do not want to wait up to 8 hours for the PC to check in by itself.</p>'); S.toast('The sync was successful.', 'ok', 'Access work or school'); S.commit(); },
    timesync() { const c = S.host('settings'); if (noNet(c) || c.trustBroken) return S.alert('Date & time', 'Time synchronisation failed. The time server could not be reached.', 'fluent', 'error'); S.pcx(c.id).timeSync = new Date().toISOString(); S.did(`Synchronised the clock on ${c.name}`, `<p>The PC set its clock from the domain controller <b>BW-DC01</b>. Domain PCs take their time from the domain, and the domain controllers take theirs from an internet time source.</p><p>It matters: if a PC is more than <b>5 minutes</b> out, Kerberos refuses the sign-in.</p>`); S.save(); sDraw(); },
    bitlocker() { const c = S.host('settings'); S.pcx(c.id).bitlocker = true; S.did(`Turned on BitLocker on ${c.name}`, '<p>BitLocker encrypts the whole disk using the PC\'s TPM chip. A stolen laptop is then just a brick: the disk cannot be read in another computer.</p><p>The 48-digit <b>recovery key</b> was saved to the computer\'s record in Entra ID / Intune. That key is what you read out when a user is locked at the blue BitLocker screen.</p>'); S.commit(); },
    wucheck() { const c = S.host('settings'); if (noNet(c)) return S.alert('Windows Update', 'We couldn\'t connect to the update service. We\'ll try again later, or you can check now. If it still doesn\'t work, make sure you\'re connected to the internet. (0x8024402c)', 'fluent', 'error'); S.pcx(c.id).checked = new Date().toISOString(); S.save(); sDraw(); },
    wuinstall() {
      const c = S.host('settings'), p = S.pcx(c.id);
      if (noNet(c)) return S.alert('Windows Update', 'We couldn\'t connect to the update service. (0x8024402c)', 'fluent', 'error');
      G.job = { id: c.id, pct: 0 }; sDraw();
      const t = setInterval(() => {
        if (!G.job) return clearInterval(t);
        G.job.pct = Math.min(100, G.job.pct + 7 + Math.floor(Math.random() * 6));
        if (G.job.pct < 100) return sDraw();
        clearInterval(t); G.job = null; p.updates = 'ok'; p.restart = true;
        S.did(`Installed Windows updates on ${c.name}`, `<p>The cumulative update, the Defender definitions and the firmware were downloaded and installed. The OS build went from <code>22631.4460</code> to <code>22631.4890</code>. A <b>restart</b> is still needed to finish: until then Windows keeps running some of the old files.</p><p>Intune marks a PC "Not compliant" while it is below the minimum OS version. After the restart, press <b>Sync</b> on the device in Intune to re-check it.</p>`);
        S.commit();
      }, 450);
    },
    wurestart() {
      const c = S.host('settings'), p = S.pcx(c.id), v = S.hostVia('settings');
      S.confirm('Restart', `Restart <b>${h(c.name)}</b> now to finish installing updates?${v ? ' The user will lose anything that is not saved.' : ' Every window on your PC will close.'}`, () => {
        p.restart = false; p.killed = []; if (S.sysOnRestart) S.sysOnRestart(c);   // a waiting System Configuration choice takes effect now
        S.did(`Restarted ${c.name}`, '<p>The updates finished installing during the restart, and Windows started clean: every program closed, memory cleared, Group Policy re-applied.</p><p>On Windows 10 and 11 a <b>shut down</b> is not a full restart (Fast Startup saves the system state to disk), which is why "I turn it off every night" PCs can still show an up time of weeks.</p>');
        S.commit(); if (!v) S.restartPC(); else S.toast(`<b>${h(c.name)}</b> restarted and is back online.`, 'ok', 'Windows Update');
      }, 'fluent');
    }
  };

  S.views.settings = {
    render(root) {
      const c = S.host('settings'), u = userAt(c), p = S.pcx(c.id);
      if (G.host !== c.id) Object.assign(G, { host: c.id, page: G.host ? 'system' : G.page, sub: G.host ? null : G.sub });
      const nav = NAV.find(n => n[0] === G.page), subName = G.sub ? (G.sub.startsWith('printer:') ? G.sub.slice(8) : SUBS[G.sub]) : null;
      const head = `<h2 class="set-h">${subName ? `<button class="lnk" data-act="up">${nav[2]}</button><i>›</i>${G.sub && G.sub.startsWith('printer:') ? `<button class="lnk" data-act="sub" data-id="printers">Printers &amp; scanners</button><i>›</i>` : ''}${h(subName)}` : nav[2]}</h2>`;
      root.innerHTML = S.frame.win({
        icon: S.app('settings', 16), title: 'Settings', x: 'set.window', body: shell('settings', 'set', `
        <div class="set-nav" data-scroll="setnav"><div class="set-user" data-x="set.acc.info"><span class="ava sm">${h((u.first[0] || '') + (u.last[0] || ''))}</span><span><b>${h(u.display)}</b><em>${h(S.upn(u))}</em></span></div>
          <label class="set-find" data-x="set.search">${S.fi('search', 14)}<input type="text" id="set-q" placeholder="Find a setting"></label>
          ${NAV.map(n => `<button class="${G.page === n[0] ? 'on' : ''}" data-act="page" data-id="${n[0]}" data-x="${n[3]}">${S.fi(n[1], 18)}<span>${n[2]}</span>${n[0] === 'update' && (p.updates === 'due' || p.restart) ? '<i class="set-dot"></i>' : ''}</button>`).join('')}</div>
        <div class="set-page" data-scroll="setpage">${head}${pages[G.page](c, u, p)}</div>`) });
      root.onclick = act(root, sActs);
      // "Find a setting": Enter jumps to the first page whose name matches
      const q = $('#set-q', root);
      q.onkeydown = e => { if (e.key !== 'Enter') return; const t = q.value.trim().toLowerCase(); if (!t) return; const sub = Object.keys(SUBS).find(k => SUBS[k].toLowerCase().includes(t)), pg = NAV.find(n => n[2].toLowerCase().includes(t)); const home = { about: 'system', troubleshoot: 'system', printers: 'devices', ethernet: 'network', vpn: 'network', advnet: 'network', installed: 'apps', startup: 'apps', work: 'accounts', date: 'time' }; if (sub && sub !== 'date') { G.page = home[sub]; G.sub = sub; } else if (pg) { G.page = pg[0]; G.sub = null; } else if (/update/.test(t)) { G.page = 'update'; G.sub = null; } else if (/print/.test(t)) { G.page = 'devices'; G.sub = 'printers'; } else if (/ip|dns|network|internet/.test(t)) { G.page = 'network'; G.sub = 'ethernet'; } else return; sDraw(); };
    }
  };
  S.settingsShow = (page, sub) => { G.page = page; G.sub = sub || null; S.go('settings'); };

  // ===========================================================================
  // TASK MANAGER
  // ===========================================================================
  const M = { tab: 'processes', sel: null, perf: 'cpu', host: null, hist: {} };
  let timer = null;
  // What is running on a PC. kind: app | bg | win · crit: Windows will not let you end it
  function procs(c) {
    const u = userAt(c), p = S.pcx(c.id), fin = /Finance/.test(u.dept), L = [];
    const add = (kind, name, exe, cpu, mem, extra) => L.push(Object.assign({ kind, name, exe, cpu, mem, user: kind === 'win' || /Antimalware|Spooler|Installer|Intune|Indexer/.test(name) ? 'SYSTEM' : u.sam }, extra || {}));
    add('app', 'Microsoft Outlook', 'olk.exe', 0.4, 318);
    add('app', 'Microsoft Teams', 'ms-teams.exe', 1.3, 546);
    if (c.id === 'c-lt001') add('app', 'Google Chrome (46)', 'chrome.exe', 21.5, 6480, { x: 'tmg.proc.high' }); else add('app', 'Microsoft Edge (9)', 'msedge.exe', 2.2, 884);
    if (fin) add('app', 'Microsoft Excel', 'EXCEL.EXE', c.id === 'c-lt008' ? 0 : 0.6, c.id === 'c-lt008' ? 1940 : 412, c.id === 'c-lt008' ? { hung: true, x: 'tmg.proc.notresponding' } : {}); else add('app', 'Microsoft Word', 'WINWORD.EXE', 0.2, 236);
    if (c.id === S.MYPC) { add('app', 'Windows PowerShell', 'powershell.exe', 0.1, 74); add('app', 'Quick Assist', 'QuickAssist.exe', 0.3, 122); }
    add('bg', 'Antimalware Service Executable', 'MsMpEng.exe', 0.9, 243, { x: 'tmg.proc.defender' });
    add('bg', 'Microsoft OneDrive', 'OneDrive.exe', 0.1, 96);
    add('bg', 'Dell SupportAssist Agent', 'SupportAssistAgent.exe', 0.2, 131);
    add('bg', 'Microsoft Intune Management Extension', 'Microsoft.Management.Services.IntuneWindowsAgent.exe', 0.1, 72);
    add('bg', 'Microsoft Windows Search Indexer', 'SearchIndexer.exe', 0.1, 61);
    if (!c.issues.spooler) add('bg', 'Spooler SubSystem App', 'spoolsv.exe', 0, 12, { x: 'tmg.proc.spooler', spool: true });
    if (p.updates === 'due') add('bg', 'Windows Modules Installer Worker', 'TiWorker.exe', 24.6, 318, { x: 'tmg.proc.tiworker' });
    if (c.id === 'c-lt001' && !(p.appsGone || []).includes('WebCompanion')) add('bg', 'WebCompanion', 'WebCompanion.exe', 6.8, 410, { x: 'tmg.proc.high' });
    add('win', 'System', 'System', 0.4, 0.1, { crit: true }); add('win', 'Windows Explorer', 'explorer.exe', 0.6, 142, { shell: true, x: 'tmg.proc.explorer' });
    add('win', 'Desktop Window Manager', 'dwm.exe', 1.1, 108, { crit: true }); add('win', 'Local Security Authority Process', 'lsass.exe', 0, 18, { crit: true });
    add('win', 'Client Server Runtime Process', 'csrss.exe', 0.1, 6, { crit: true }); add('win', 'Service Host: DHCP Client', 'svchost.exe', 0, 9, { crit: true }); add('win', 'Service Host: DNS Client', 'svchost.exe', 0, 11, { crit: true }); add('win', 'Windows Logon Application', 'winlogon.exe', 0, 4, { crit: true });
    return L.filter(x => !p.killed.includes(x.name)).map(x => Object.assign(x, { pid: 1000 + hash(c.id + x.name) % 18000 }));
  }
  const totals = L => { const cpu = Math.min(100, L.reduce((n, x) => n + x.cpu, 0) + 2), mem = Math.min(99, Math.round((L.reduce((n, x) => n + x.mem, 0) + 4300) / 160)); return { cpu: Math.round(cpu), mem }; };
  const jit = v => v <= 0 ? 0 : Math.max(0, +(v * (0.75 + Math.random() * 0.5)).toFixed(1));
  const memTxt = v => v >= 100 ? v.toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + ' MB' : v.toFixed(1) + ' MB';
  const upTime = c => { const p = S.pcx(c.id), s = Math.floor((Date.now() - t0) / 1000) + (p.restart ? 23 * 86400 + 15000 : c.id === 'c-lt001' ? 9 * 86400 : 6 * 3600) + hash(c.id) % 3000; return `${Math.floor(s / 86400)}:${String(Math.floor(s % 86400 / 3600)).padStart(2, '0')}:${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
  const t0 = Date.now();
  // The moving numbers. Only the text of the cells is changed, so a click is never lost to a redraw.
  function tick() {
    const el = document.querySelector('[data-win=taskmgr] .tmg');
    if (!S.isOpen('taskmgr')) { clearInterval(timer); timer = null; return; }
    if (!el) return;
    const c = S.host('taskmgr'), L = procs(c), T = totals(L), hs = M.hist[c.id] = M.hist[c.id] || { cpu: [], mem: [], disk: [], net: [] };
    const now = { cpu: Math.max(1, Math.min(100, Math.round(T.cpu * (0.8 + Math.random() * 0.4)))), mem: T.mem, disk: Math.round(Math.random() * 8), net: noNet(c) ? 0 : Math.round(Math.random() * 6) };
    Object.keys(hs).forEach(k => { hs[k].push(now[k]); if (hs[k].length > 60) hs[k].shift(); });
    $$('[data-cpu]', el).forEach(td => { td.textContent = jit(+td.dataset.cpu) + '%'; });
    const hc = $('[data-tot=cpu]', el), hm = $('[data-tot=mem]', el), up = $('[data-up]', el), ln = $('.tmg-graph polyline', el), big = $('[data-now]', el);
    if (hc) hc.textContent = now.cpu + '%'; if (hm) hm.textContent = now.mem + '%'; if (up) up.textContent = upTime(c);
    if (ln) ln.setAttribute('points', graph(hs[M.perf])); if (big) big.textContent = now[M.perf] + (M.perf === 'disk' ? '%' : M.perf === 'net' ? ' Mbps' : '%');
    $$('[data-mini]', el).forEach(s => { s.textContent = now[s.dataset.mini] + (s.dataset.mini === 'net' ? ' Mbps' : '%'); });
  }
  const graph = a => { const pts = Array(60 - a.length).fill(0).concat(a), max = M.perf === 'net' ? 10 : 100; return pts.map((v, i) => `${(i / 59 * 600).toFixed(0)},${(200 - Math.min(max, v) / max * 196).toFixed(0)}`).join(' '); };

  function endTask(x) {
    const c = S.host('taskmgr'), p = S.pcx(c.id);
    if (!x) return;
    if (x.crit) { S.explain('tmg.proc.critical', true); return S.modal({ title: 'Task Manager', cls: 'msgbox', width: 430, body: `<div class="msg"><div class="msg-ico">${S.ic('warn', 32)}</div><div><b>Do you want to end '${h(x.name)}'?</b><br><br>Ending this process will cause Windows to become unusable or shut down, causing you to lose any data that hasn't been saved. Are you sure you want to continue?<br><br><label><input type="checkbox" disabled> Abandon unsaved data and shut down.</label></div></div>`, buttons: [{ label: 'Shut down', onClick: () => false }, { label: 'Cancel', primary: true }] }); }
    if (x.shell) return restartShell();
    p.killed.push(x.name); M.sel = null;
    if (x.spool) c.issues.spooler = true;
    S.did(`Ended "${x.name}" on ${c.name}`, x.hung ? `<p><gl-i class=ok></gl-i> The program had stopped answering Windows ("Not responding") and was holding ${memTxt(x.mem)} of memory. <b>End task</b> removes it immediately — without asking it to save.</p><p>Unsaved changes are lost, so try waiting a minute first. When the user reopens Excel, <b>Document Recovery</b> usually offers the last AutoSave copy.</p>`
      : x.spool ? `<p><gl-i class=warn></gl-i> That was the <b>Print Spooler</b> service's process. Ending it stops the service: this PC's printers have just disappeared. Start the service again in Services, or run <code>Start-Service Spooler</code>.</p><p>To restart a service, use Services, never End task.</p>`
        : `<p>The process was stopped at once and its ${memTxt(x.mem)} of memory was freed. Anything it had not saved is gone.</p>${x.cpu > 5 ? '<p><gl-i class=ok></gl-i> It was one of the heaviest things on this PC. If it comes back after the next sign-in, disable it under <b>Start-up apps</b> or uninstall it.</p>' : ''}`);
    S.commit();
  }
  function restartShell() { const c = S.host('taskmgr'); S.did(`Restarted Windows Explorer on ${c.name}`, '<p><b>Windows Explorer</b> is not only the file browser: the same process draws the taskbar, the Start menu and the desktop icons. For that one process Task Manager offers <b>Restart</b> instead of End task.</p><p>Restarting it is the fix for a frozen taskbar or a Start menu that will not open — and it does not close the user\'s programs.</p>'); S.toast('Windows Explorer restarted.', 'ok', 'Task Manager'); }
  function runNew() {
    const c = S.host('taskmgr'), v = S.hostVia('taskmgr');
    S.modal({
      title: 'Create new task', width: 400,
      body: `<div class="frm" data-x="tmg.runnew"><p>Type the name of a program, folder, document or Internet resource, and Windows will open it for you.</p><label>Open:<input type="text" id="rn" placeholder="services.msc"></label><label class="ck"><input type="checkbox" checked><span>Create this task with administrative privileges.</span></label></div>`,
      buttons: [{
        label: 'OK', primary: true, onClick: api => {
          const t = api.$('#rn').value.trim(), app = S.appFor(t);
          if (!app) { S.alert(t || 'Create new task', `Windows cannot find '<b>${h(t)}</b>'. Make sure you typed the name correctly, and then try again.`, null, 'error'); return false; }
          if (v && S.RSAT.includes(app)) { S.alert(t, `Windows cannot find '<b>${h(t)}</b>'. The server administration tools (RSAT) are only installed on your IT workstation, not on ${h(c.name)}.`, null, 'error'); return false; }
          if (v && S.PC_TOOLS.includes(app)) S.openOn(app, c.id, v); else if (v && app === 'term') S.termAt(c.id); else S.go(app);
        }
      }, { label: 'Cancel' }]
    });
  }
  const mActs = {
    tab(d) { M.tab = d.id; M.sel = null; S.render('taskmgr'); }, perf(d) { M.perf = d.id; S.render('taskmgr'); },
    end() { endTask(procs(S.host('taskmgr')).find(x => x.name === M.sel)); }, run() { runNew(); },
    info(d) { S.explain(d.x, true); },
    startup(d) { const c = S.host('taskmgr'), a = startupOf(c).find(x => x.name === d.id); setStartup(c, a.name, !a.on); },
    services() { const c = S.host('taskmgr'); S.openOn('services', c.id, S.hostVia('taskmgr')); },
    signoff() { const u = userAt(S.host('taskmgr')); S.alert('Task Manager', `Signing ${h(u.display)} off closes all their programs without saving.<br><br>Use it for a session that is stuck — for example a user who is still "signed in" on a shared PC and locking files. Ask the user first whenever you can.`, null, 'warn'); }
  };
  function procMenu(e, x) {
    S.ctx(e, [{ label: x.shell ? 'Restart' : 'End task', bold: true, x: 'tmg.endtask', onClick: () => endTask(x) }, { label: 'Efficiency mode', x: 'tmg.efficiency', disabled: x.kind === 'win', onClick: () => S.explain('tmg.efficiency', true) }, { sep: 1 }, { label: 'Create memory dump file', disabled: true }, { label: 'Go to details', x: 'tmg.rail.details', onClick: () => { M.tab = 'details'; S.render('taskmgr'); } }, { label: 'Open file location', disabled: true }, { label: 'Search online', disabled: true }, { label: 'Properties', disabled: true }]);
  }

  S.views.taskmgr = {
    render(root) {
      const c = S.host('taskmgr'), u = userAt(c), p = S.pcx(c.id), L = procs(c), T = totals(L);
      if (M.host !== c.id) Object.assign(M, { host: c.id, sel: null });
      const hs = M.hist[c.id] = M.hist[c.id] || { cpu: Array.from({ length: 60 }, () => Math.max(1, Math.round(T.cpu * (0.7 + Math.random() * 0.6)))), mem: Array(60).fill(T.mem), disk: Array.from({ length: 60 }, () => Math.round(Math.random() * 8)), net: Array.from({ length: 60 }, () => Math.round(Math.random() * 6)) };
      const selX = L.find(x => x.name === M.sel);
      const RAIL = [['processes', 'grid', 'Processes', 'tmg.rail.processes'], ['performance', 'heart', 'Performance', 'tmg.rail.performance'], ['startup', 'play', 'Start-up apps', 'tmg.rail.startup'], ['users', 'people', 'Users', 'tmg.rail.users'], ['details', 'menu', 'Details', 'tmg.rail.details'], ['services', 'gear', 'Services', 'tmg.rail.services']];
      let main;
      if (M.tab === 'processes') {
        const grp = (k, label, x) => { const l = L.filter(i => i.kind === k); return `<tr class="tmg-g" data-x="${x}"><td colspan="5">${label} (${l.length})</td></tr>` + l.map(i => `<tr class="${M.sel === i.name ? 'sel' : ''} ${i.hung ? 'hung' : ''}" data-sel="${h(i.name)}" data-x="${i.x || (i.crit ? 'tmg.proc.critical' : 'tmg.proc')}"><td>${S.fi(k === 'app' ? 'apps' : k === 'bg' ? 'gear' : 'device', 15)}${h(i.name)}</td><td>${i.hung ? '<span class="bad">Not responding</span>' : ''}</td><td class="n ${i.cpu > 15 ? 'hot' : ''}" data-cpu="${i.cpu}">${i.cpu}%</td><td class="n ${i.mem > 1500 ? 'hot' : ''}">${memTxt(i.mem)}</td><td class="n">${k === 'app' && !i.hung && !noNet(c) ? '0.1 Mbps' : '0 Mbps'}</td></tr>`).join(''); };
        main = `<div class="tmg-bar"><b>Processes</b><span class="grow"></span><button data-act="run" data-x="tmg.runnew">${S.fi('add', 15)}<span>Run new task</span></button><button data-act="end" data-x="tmg.endtask" ${selX ? '' : 'disabled'}>${S.fi('block', 15)}<span>${selX && selX.shell ? 'Restart task' : 'End task'}</span></button><button data-act="info" data-x="tmg.efficiency" ${selX ? '' : 'disabled'}>${S.fi('heart', 15)}<span>Efficiency mode</span></button></div>
          <div class="tmg-list" data-scroll="tmgproc"><table><thead><tr><th data-x="tmg.col.name">Name</th><th data-x="tmg.col.status">Status</th><th class="n ${T.cpu > 80 ? 'hot' : ''}" data-x="tmg.col.cpu"><b data-tot="cpu">${T.cpu}%</b>CPU</th><th class="n ${T.mem > 85 ? 'hot' : ''}" data-x="tmg.col.mem"><b data-tot="mem">${T.mem}%</b>Memory</th><th class="n" data-x="tmg.col.net"><b>0%</b>Network</th></tr></thead><tbody>${grp('app', 'Apps', 'tmg.grp.apps')}${grp('bg', 'Background processes', 'tmg.grp.bg')}${grp('win', 'Windows processes', 'tmg.grp.win')}</tbody></table></div>`;
      } else if (M.tab === 'performance') {
        const info = { cpu: ['CPU', '13th Gen Intel(R) Core(TM) i5-1345U', '% Utilisation'], mem: ['Memory', '16.0 GB', 'Memory usage'], disk: ['Disk 0 (C:)', 'SSD (NVMe) · 237 GB', 'Active time'], net: ['Ethernet', 'Intel(R) Ethernet Connection (16) I219-LM', 'Throughput'] }[M.perf];
        const last = k => hs[k][hs[k].length - 1];
        const stats = M.perf === 'cpu' ? [['Utilisation', last('cpu') + '%'], ['Speed', '2.31 GHz'], ['Processes', L.length + 168], ['Threads', 2400 + hash(c.id) % 900], ['Handles', 98000 + hash(c.id) % 30000], ['Up time', `<span data-up>${upTime(c)}</span>`]]
          : M.perf === 'mem' ? [['In use', (T.mem * 0.16).toFixed(1) + ' GB'], ['Available', (16 - T.mem * 0.16).toFixed(1) + ' GB'], ['Committed', (T.mem * 0.19).toFixed(1) + '/24.0 GB'], ['Cached', '3.1 GB'], ['Speed', '4800 MHz'], ['Slots used', '2 of 2']]
            : M.perf === 'disk' ? [['Active time', last('disk') + '%'], ['Capacity', '237 GB'], ['Free', disk(c).free + ' GB'], ['System disk', 'Yes'], ['Type', 'SSD (NVMe)'], ['BitLocker', p.bitlocker ? 'On' : 'Off']]
              : [['Send', '24 Kbps'], ['Receive', noNet(c) ? '0 Kbps' : '112 Kbps'], ['Adapter name', 'Ethernet'], ['Connection type', 'Ethernet'], ['IPv4 address', p.nicOff ? '—' : c.issues.dhcp ? '169.254.41.77' : c.ip], ['DNS name', noNet(c) ? '—' : S.DOMAIN]];
        main = `<div class="tmg-bar"><b>Performance</b><span class="grow"></span><button data-act="run" data-x="tmg.runnew">${S.fi('add', 15)}<span>Run new task</span></button></div>
          <div class="tmg-perf"><div class="tmg-pl">${[['cpu', 'CPU', 'tmg.perf.cpu'], ['mem', 'Memory', 'tmg.perf.mem'], ['disk', 'Disk 0 (C:)', 'tmg.perf.disk'], ['net', 'Ethernet', 'tmg.perf.net']].map(k => `<button class="${M.perf === k[0] ? 'on' : ''}" data-act="perf" data-id="${k[0]}" data-x="${k[2]}"><b>${k[1]}</b><em data-mini="${k[0]}">${last(k[0])}${k[0] === 'net' ? ' Mbps' : '%'}</em></button>`).join('')}</div>
          <div class="tmg-pd" data-x="tmg.perf.${M.perf}"><div class="tmg-ph"><h3>${info[0]}</h3><span>${info[1]}</span></div><div class="muted">${info[2]} &nbsp; <b data-now>${last(M.perf)}${M.perf === 'net' ? ' Mbps' : '%'}</b></div>
            <svg class="tmg-graph ${M.perf}" viewBox="0 0 600 200" preserveAspectRatio="none"><path d="M0 50h600M0 100h600M0 150h600M150 0v200M300 0v200M450 0v200" /><polyline points="${graph(hs[M.perf])}"/></svg>
            <div class="tmg-stats">${stats.map(s => `<div data-x="${s[0] === 'Up time' ? 'tmg.perf.uptime' : 'tmg.perf.' + M.perf}"><span>${s[0]}</span><b>${s[1]}</b></div>`).join('')}</div></div></div>`;
      } else if (M.tab === 'startup') {
        main = `<div class="tmg-bar"><b>Start-up apps</b><span class="grow"></span><span class="muted" data-x="tmg.startup.bios">Last BIOS time: &nbsp;<b>${(8 + hash(c.id) % 90 / 10).toFixed(1)} seconds</b></span></div><div class="tmg-list" data-scroll="tmgstart"><table><thead><tr><th>Name</th><th>Publisher</th><th data-x="tmg.startup.row">Status</th><th data-x="tmg.startup.impact">Start-up impact</th><th></th></tr></thead><tbody>${startupOf(c).map(a => `<tr data-x="tmg.startup.row"><td>${S.fi('apps', 15)}${h(a.name)}</td><td>${h(a.pub)}</td><td>${a.on ? 'Enabled' : 'Disabled'}</td><td class="${a.impact === 'High' && a.on ? 'hot' : ''}">${a.on ? a.impact : 'None'}</td><td><button class="btn" data-act="startup" data-id="${h(a.name)}">${a.on ? 'Disable' : 'Enable'}</button></td></tr>`).join('')}</tbody></table></div>`;
      } else if (M.tab === 'users') {
        main = `<div class="tmg-bar"><b>Users</b><span class="grow"></span><button data-act="signoff" data-x="tmg.users.row">${S.fi('signout', 15)}<span>Sign off</span></button></div><div class="tmg-list"><table><thead><tr><th>User</th><th>Status</th><th class="n">CPU</th><th class="n">Memory</th></tr></thead><tbody><tr data-x="tmg.users.row"><td>${S.fi('person', 15)}${h(u.display)} (${L.filter(i => i.user === u.sam).length})</td><td>${c.id === S.MYPC || S.hostVia('taskmgr') === 'desk' ? 'Active' : 'Active (Quick Assist session)'}</td><td class="n">${T.cpu}%</td><td class="n">${memTxt(L.filter(i => i.user === u.sam).reduce((n, i) => n + i.mem, 0))}</td></tr></tbody></table></div>`;
      } else if (M.tab === 'details') {
        main = `<div class="tmg-bar"><b>Details</b><span class="grow"></span><button data-act="run" data-x="tmg.runnew">${S.fi('add', 15)}<span>Run new task</span></button><button data-act="end" data-x="tmg.endtask" ${selX ? '' : 'disabled'}>${S.fi('block', 15)}<span>End task</span></button></div><div class="tmg-list" data-scroll="tmgdet"><table><thead><tr><th>Name</th><th data-x="tmg.details.pid">PID</th><th>Status</th><th data-x="tmg.details.user">User name</th><th class="n">CPU</th><th class="n">Memory</th><th>Architecture</th></tr></thead><tbody>${L.slice().sort((a, b) => a.exe.localeCompare(b.exe)).map(i => `<tr class="${M.sel === i.name ? 'sel' : ''}" data-sel="${h(i.name)}" data-x="tmg.details.pid"><td>${h(i.exe)}</td><td>${i.pid}</td><td>${i.hung ? 'Not responding' : 'Running'}</td><td>${h(i.user)}</td><td class="n">${String(Math.round(i.cpu)).padStart(2, '0')}</td><td class="n">${Math.round(i.mem * 1024).toLocaleString()} K</td><td>x64</td></tr>`).join('')}</tbody></table></div>`;
      } else {
        const sv = [['Dhcp', 'DHCP Client', 'Running'], ['Dnscache', 'DNS Client', 'Running'], ['Spooler', 'Print Spooler', c.issues.spooler ? 'Stopped' : 'Running'], ['W32Time', 'Windows Time', 'Running'], ['WinRM', 'Windows Remote Management (WS-Management)', 'Running'], ['wuauserv', 'Windows Update', p.updates === 'due' ? 'Running' : 'Stopped']];
        main = `<div class="tmg-bar"><b>Services</b><span class="grow"></span><button data-act="services" data-x="tmg.svc.open">${S.fi('gear', 15)}<span>Open Services</span></button></div><div class="tmg-list"><table><thead><tr><th>Name</th><th>PID</th><th>Description</th><th>Status</th></tr></thead><tbody>${sv.map(s => `<tr data-x="tmg.svc.row"><td>${S.fi('gear', 15)}${s[0]}</td><td>${s[2] === 'Running' ? 900 + hash(c.id + s[0]) % 9000 : ''}</td><td>${s[1]}</td><td class="${s[2] === 'Stopped' && s[0] === 'Spooler' ? 'hot' : ''}">${s[2]}</td></tr>`).join('')}</tbody></table><p class="muted" style="padding:10px 12px" data-x="tmg.svc.open">This tab is a quick look. To change a service's start-up type or recovery options, use <b>Open Services</b>.</p></div>`;
      }
      root.innerHTML = S.frame.win({ icon: S.app('taskmgr', 16), title: 'Task Manager', x: 'tmg.window', body: shell('taskmgr', 'tmg', `<div class="tmg-rail">${RAIL.map(r => `<button class="${M.tab === r[0] ? 'on' : ''}" data-act="tab" data-id="${r[0]}" data-x="${r[3]}" title="${r[2]}">${S.fi(r[1], 18)}<span>${r[2]}</span></button>`).join('')}</div><div class="tmg-main">${main}</div>`) });
      const acts = act(root, mActs);
      root.onclick = e => { if (e.target.closest('[data-act]')) return acts(e); const s = e.target.closest('tr[data-sel]'); if (s) { M.sel = s.dataset.sel; S.render('taskmgr'); } };
      root.oncontextmenu = e => { const s = e.target.closest('tr[data-sel]'); if (s) { M.sel = s.dataset.sel; S.render('taskmgr'); procMenu(e, L.find(x => x.name === M.sel)); } };
      if (!timer) timer = setInterval(tick, 2000);
    },
    closed() { clearInterval(timer); timer = null; }
  };
})();
