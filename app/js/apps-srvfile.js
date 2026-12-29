// =============================================================================
// apps-srvfile.js — the storage and file consoles of Windows Server 2022.
//
//   Computer Management (compmgmt.msc)          shared folders, sessions, open files and links to the other tools
//   Disk Management (diskmgmt.msc)              disks, partitions and volumes: bring online, initialise, create, extend, shrink
//   File Server Resource Manager (fsrm.msc)     quotas, file screens and storage reports on the file server
//   Windows Server Backup (wbadmin.msc)         schedule a backup, run one now, recover
//   Print Management (printmanagement.msc)      the print server: printers, queues, drivers, ports
//
// Each one follows Sim.host(app): your own PC, a server you signed in to with
// Remote Desktop, or a computer the console is connected to over the network.
// The facts they change (disks, volumes, shares, backups, print queues) live in
// server-core.js, so Server Manager and PowerShell always agree with them.
// What only these consoles know (FSRM quotas, extra printer ports …) is kept in
// Sim.ext('sfile').
// =============================================================================
(function () {
  const S = Sim, h = S.h;
  const K = S.mmcKit, tb = K.tb, node = K.node, list = K.list, tr = K.tr, gk = K.gk, go = K.go, step = K.step, pickRow = K.pickRow, tabDlg = K.tabDlg, svg = K.svg, over = K.over, I = K.I, B = K.B;
  const DAY = 86400000, MB = 1024;
  const hash = s => { let n = 7; for (const ch of String(s)) n = (n * 31 + ch.charCodeAt(0)) % 100003; return n; };   // a stable "random" number made from a name
  const r1 = n => Math.round(n * 10) / 10;
  const g2 = n => n >= 1 || n === 0 ? n.toFixed(2) + ' GB' : Math.round(n * MB) + ' MB';      // sizes the way Disk Management writes them
  const mbOf = n => Math.round(n * MB);
  const bytes = n => Math.round(n * 1073741824).toLocaleString('en-US') + ' bytes';
  const bad = (title, html) => { S.alert(title, html, null, 'error'); return false; };
  const ok = (title, r) => r ? bad(title, h(r)) : true;            // r = what a Sim.srvAct.* call returned (nothing on success)
  const srvOf = c => S.isServer(c) ? S.srv(c.id) : null;
  const local = app => S.host(app).id === S.MYPC ? 'Local' : S.host(app).name;
  const ipOk = s => /^\d{1,3}(\.\d{1,3}){3}$/.test(s) && s.split('.').every(n => +n <= 255);
  const inGrp = (gid, u, d) => { const g = S.obj(gid); return !!g && (g.members || []).some(m => m === u.id || ((d || 0) < 4 && S.obj(m) && S.obj(m).type === 'group' && inGrp(m, u, (d || 0) + 1))); };
  const LVL = { R: 'Read', M: 'Modify', F: 'Full control', C: 'Change' };

  // ---------------------------------------------------------------------------
  // What only these consoles keep, per computer (saved with the simulation).
  // ---------------------------------------------------------------------------
  S.extSeed.sfile = () => ({});
  const PX = c => { const all = S.ext('sfile'); return all[c.id] || (all[c.id] = {}); };

  // ---------------------------------------------------------------------------
  // Icons used only here
  // ---------------------------------------------------------------------------
  const DRV = '<rect x="1.5" y="5" width="13" height="6.5" rx="1.2" fill="#c9d3df" stroke="#5f6b7a" stroke-width=".7"/><circle cx="12" cy="8.2" r=".9" fill="#1d8a3a"/><path d="M3.5 8.2h5.5" stroke="#5f6b7a" stroke-width=".9"/>';
  const HAND = '<path d="M1 14.5c1.6-2.2 3.4-2.9 5.4-2.3l3.2.9c.9.3.7 1.5-.3 1.5H6.6" fill="#f0c9a4" stroke="#a9744a" stroke-width=".6"/>';
  const PRN = '<rect x="4.5" y="1.5" width="7" height="4" fill="#fff" stroke="#5f6b7a" stroke-width=".7"/><rect x="1.5" y="5" width="13" height="6" rx="1" fill="#8d99a8" stroke="#5f6b7a" stroke-width=".7"/><rect x="4.5" y="9" width="7" height="5" fill="#fff" stroke="#5f6b7a" stroke-width=".7"/>';
  const IC = {
    vol: svg(DRV), disk: svg(DRV), diskDown: svg(DRV + B.down),
    share: over(S.ic('folder'), HAND), user: S.ic('user'), group: S.ic('group'), file: I.rec, tool: I.opt, folder: S.ic('folder'), pc: S.ic('computer'),
    quota: svg('<circle cx="8" cy="8" r="6" fill="#fff" stroke="#5f6b7a" stroke-width=".8"/><path d="M8 8V2a6 6 0 015.7 7.9z" fill="#d13438"/>'), quotaWarn: svg('<circle cx="8" cy="8" r="6" fill="#fff" stroke="#5f6b7a" stroke-width=".8"/><path d="M8 8V2a6 6 0 11-5.2 9z" fill="#e0a526"/>'),
    screen: svg('<rect x="2.5" y="1.5" width="11" height="13" rx="1" fill="#fff" stroke="#5f6b7a" stroke-width=".8"/><circle cx="8" cy="8" r="3.6" fill="none" stroke="#c62828" stroke-width="1.3"/><path d="M5.5 10.5l5-5" stroke="#c62828" stroke-width="1.3"/>'),
    tpl: svg('<rect x="2.5" y="1.5" width="11" height="13" rx="1" fill="#fff7d6" stroke="#8a7a3d" stroke-width=".8"/><path d="M4.6 5h6.800M4.600 7.500h6.800M4.600 10h4" stroke="#8a7a3d" stroke-width=".9"/>'),
    report: I.report, backup: svg('<rect x="2" y="3" width="12" height="4" rx=".8" fill="#dfe6ee" stroke="#5f6b7a" stroke-width=".7"/><rect x="2" y="9" width="12" height="4" rx=".8" fill="#dfe6ee" stroke="#5f6b7a" stroke-width=".7"/><circle cx="4.300" cy="5" r=".8" fill="#1d8a3a"/><circle cx="4.300" cy="11" r=".8" fill="#1d8a3a"/>'),
    okDot: svg('<circle cx="8" cy="8" r="6" fill="#1d8a3a"/><path d="M5 8.200l2.100 2.100L11 6" fill="none" stroke="#fff" stroke-width="1.600" stroke-linecap="round" stroke-linejoin="round"/>'),
    errDot: svg('<circle cx="8" cy="8" r="6" fill="#c62828"/><path d="M5.600 5.600l4.800 4.800M10.400 5.600l-4.800 4.800" stroke="#fff" stroke-width="1.600" stroke-linecap="round"/>'),
    printer: svg(PRN), printerDown: svg(PRN + B.down), printerShared: svg(PRN + HAND), filter: svg('<path d="M2 3h12l-4.600 5.200V13l-2.800-1.400V8.200z" fill="#f4c64f" stroke="#b98a1c" stroke-width=".7"/>'),
    port: svg('<rect x="2" y="5" width="12" height="6" rx="1" fill="#dfe6ee" stroke="#5f6b7a" stroke-width=".8"/><path d="M4.500 7v2M6.800 7v2M9.200 7v2M11.500 7v2" stroke="#5f6b7a" stroke-width="1"/>'),
    form: svg('<rect x="3.500" y="1.500" width="9" height="13" fill="#fff" stroke="#5f6b7a" stroke-width=".8"/>')
  };

  // ---------------------------------------------------------------------------
  // The window all five share: like the MMC frame in apps-server.js, with room
  // for the "remote computer" strip and (for some) the Actions pane on the right.
  // ---------------------------------------------------------------------------
  function con(o) {
    return S.frame.win({
      icon: S.app(o.app, 16), title: o.title, x: o.p + '.window', body: `<div class="adm-wrap">${S.remoteBar(o.app)}<div class="mmc sf-mmc ${o.cls || ''}">
        <div class="mmc-menu">${['File', 'Action', 'View', 'Help'].map(n => `<button data-act="m-${n.toLowerCase()}" data-x="${o.p}.menu.${n.toLowerCase()}">${n}</button>`).join('')}</div>
        <div class="mmc-tools">${o.tools || ''}</div>
        <div class="mmc-main ${o.tree == null ? 'sf-notree' : ''} ${o.actions ? 'sf-acts' : ''}">${o.tree == null ? '' : `<div class="mmc-tree" data-scroll="${o.app}tree">${o.tree}</div>`}${o.right}${o.actions ? `<div class="sf-actions" data-scroll="${o.app}acts" data-x="${o.p}.actions">${o.actions}</div>` : ''}</div>
        <div class="mmc-status" data-x="${o.p}.status">${o.status || '<span></span>'}</div></div></div>` });
  }
  // File, View and Help are the same in every console.
  function stdMenu(name, e, el, o) {
    if (name === 'm-file') S.ctx(e, [{ label: 'Options…', disabled: true }, { sep: 1 }, { label: 'Exit', onClick: () => S.closeWin(o.app) }], el);
    else if (name === 'm-view') S.ctx(e, [{ label: 'Add/Remove Columns…', disabled: true }, { sep: 1 }, { label: 'Large Icons', disabled: true }, { label: 'Small Icons', disabled: true }, { label: 'List', disabled: true }, { label: 'Detail', checked: true, disabled: true }, { sep: 1 }, { label: 'Customize…', disabled: true }], el);
    else if (name === 'm-help') S.ctx(e, [{ label: 'Help Topics', onClick: () => S.explain(o.p + '.window', true) }, { sep: 1 }, { label: 'About ' + S.APPS[o.app].name + '…', onClick: () => S.alert('About ' + S.APPS[o.app].name, `<b>${h(S.APPS[o.app].name)}</b><br>Simulated console · IT Support Simulator<br><br>Managing: ${h(S.host(o.app).name)}`) }], el);
    else return false;
    return true;
  }
  // The Actions pane. Each console remembers the entries it drew so a click can find its handler.
  const acts = {};
  function actionsPane(app, groups) {
    const flat = acts[app] = [];
    return groups.map(g => `<div class="sf-ah">${h(g[0])}</div>` + g[1].filter(it => !it.sep).map(it => { flat.push(it); return `<button class="sf-ai" data-ai="${flat.length - 1}" ${it.disabled ? 'disabled' : ''} ${it.x ? `data-x="${it.x}"` : ''}>${h(it.label)}${it.sub ? ' ▸' : ''}</button>`; }).join('')).join('');
  }
  function actClick(app, e) {
    const b = e.target.closest('[data-ai]'); if (!b) return false;
    const it = (acts[app] || [])[+b.dataset.ai];
    if (it && it.sub) S.ctx(e, it.sub, b); else if (it && it.onClick) it.onClick();
    return true;
  }
  // A page shown instead of the console when the tool cannot work on this computer.
  const blocked = (title, html, x, btns) => `<div class="sf-blocked" data-x="${x}"><div class="sf-blocked-i">${S.ic('warn', 32)}</div><div><h3>${title}</h3>${html}<p class="sf-btns">${btns || ''}</p></div></div>`;
  const colHeads = heads => heads.map(c => [c[0], c[1]]);

  // Action › Connect to another computer… — the same small dialog every MMC console has.
  // o.check(c) may return the error text the real console shows when it cannot manage that computer.
  function connect(app, key, o) {
    o = o || {};
    const cur = S.host(app), via = S.hostVia(app), remote = via === 'mmc', title = S.APPS[app].name;
    const m = S.modal({
      title: 'Select Computer', width: 440,
      body: `<div class="frm" data-x="${key}"><p class="note">Select the computer you want this snap-in to manage.</p><fieldset><legend>This snap-in will always manage:</legend>
        <label class="ck"><input type="radio" name="cc" value="local" ${remote ? '' : 'checked'}><span>Local computer: (the computer this console is running on)</span></label>
        <label class="ck"><input type="radio" name="cc" value="other" ${remote ? 'checked' : ''}><span>Another computer:</span></label>
        <span class="inline"><input type="text" id="cc-name" value="${remote ? h(cur.name) : ''}" spellcheck="false"><button class="btn" id="cc-browse">Browse…</button></span></fieldset></div>`,
      buttons: [{
        label: 'OK', primary: true, onClick: () => {
          if (m.$('[name=cc]:checked').value === 'local') { if (o.onLocal) o.onLocal(); if (via !== 'rdp' && via !== 'qa' && via !== 'desk') S.openOn(app, S.MYPC); return; }
          const name = m.$('#cc-name').value.trim().replace(/^\\\\/, '').replace(new RegExp('\\.' + S.DOMAIN.replace(/\./g, '\\.') + '$', 'i'), ''), c = S.findComputer(name);
          if (!name) return false;
          if (!c) return bad(title, `Computer <b>${h(name.toUpperCase())}</b> cannot be managed. The network path was not found.<br><br>Choose 'Connect to another computer' from the Action menu to manage a different computer.`);
          if (c.id === S.MYPC) { S.openOn(app, S.MYPC); return; }
          if (!S.reachable(c)) { S.explain(key, true); return bad(title, `Computer <b>${h(c.name)}</b> cannot be managed. The network path was not found.<br><br>Check that the computer is switched on and connected to the network, then try again.`); }
          if (c.trustBroken) { S.explain(key, true); return bad(title, `Computer <b>${h(c.name)}</b> cannot be managed. The trust relationship between this workstation and the primary domain failed.`); }
          const why = o.check && o.check(c);
          if (why) { S.explain(key, true); return bad(title, why); }
          S.openOn(app, c.id, 'mmc');
        }
      }, { label: 'Cancel' }]
    });
    m.$('#cc-name').onfocus = () => { m.$('[value=other]').checked = true; };
    m.$('#cc-browse').onclick = () => S.pick({
      title: 'Select Computer', types: 'Computer', multi: false, prompt: 'Enter the object name to select:',
      items: S.all('computer').filter(c => !o.only || o.only(c)).map(c => ({ id: c.id, label: c.name, sub: c.desc || c.os, icon: S.ic('computer') })),
      onPick: ids => { m.$('#cc-name').value = S.obj(ids[0]).name; m.$('[value=other]').checked = true; }
    });
  }

  // A wizard: one dialog whose pages you walk with Back and Next.
  //   pages = [{ title, sub, x, body(d), wire(m, d, redraw), check(d) -> error html (or true to stay silently), skip(d) }]
  //   finish(d, m) runs on the last page; return false to keep the wizard open.
  function wizard(o) {
    let i = 0;
    const d = o.d || {}, P = o.pages, skip = n => !!(P[n].skip && P[n].skip(d));
    const collect = () => m.$$('[data-f]').forEach(el => { if (el.type === 'checkbox') d[el.dataset.f] = el.checked; else if (el.type === 'radio') { if (el.checked) d[el.dataset.f] = el.value; } else d[el.dataset.f] = el.value; });
    const m = S.modal({
      title: o.title, width: o.width || 540, cls: 'sf-wizard', body: '',
      buttons: [
        { label: '< Back', onClick: () => { collect(); let n = i - 1; while (n > 0 && skip(n)) n--; if (n >= 0) { i = n; draw(); } return false; } },
        {
          label: 'Next >', primary: true, onClick: () => {
            collect();
            const err = P[i].check && P[i].check(d, m);
            if (err) { if (err !== true) S.alert(o.title, err, null, 'error'); return false; }
            let n = i + 1; while (n < P.length && skip(n)) n++;
            if (n < P.length) { i = n; draw(); return false; }
            return o.finish(d, m);
          }
        },
        { label: 'Cancel' }]
    });
    const btn = m.$$('.modal-foot .btn');
    function draw() {
      const p = P[i]; let last = true;
      for (let n = i + 1; n < P.length; n++) if (!skip(n)) last = false;
      m.body.innerHTML = `<div class="sf-wz"><div class="sf-wz-head" data-x="${p.x}"><b>${p.title}</b><span>${p.sub || ''}</span></div><div class="sf-wz-body frm">${p.body(d)}</div></div>`;
      btn[0].disabled = i === 0; btn[1].textContent = last ? (p.last || o.last || 'Finish') : 'Next >';
      if (p.wire) p.wire(m, d, () => { collect(); draw(); });
      const f = m.$('.sf-wz-body input[type=text]:not([disabled])'); if (f) f.focus();
    }
    m.redraw = draw;
    draw();
    return m;
  }
  const radio = (f, v, cur, label, x, attrs) => `<label class="ck" ${x ? `data-x="${x}"` : ''}><input type="radio" name="${f}" data-f="${f}" value="${v}" ${cur === v ? 'checked' : ''} ${attrs || ''}><span>${label}</span></label>`;
  const check = (f, cur, label, x, attrs) => `<label class="ck" ${x ? `data-x="${x}"` : ''}><input type="checkbox" data-f="${f}" ${cur ? 'checked' : ''} ${attrs || ''}><span>${label}</span></label>`;
  const text = (f, cur, label, x, attrs) => `<label ${x ? `data-x="${x}"` : ''}>${label}<input type="text" data-f="${f}" value="${h(cur == null ? '' : cur)}" spellcheck="false" ${attrs || ''}></label>`;
  const select = (f, cur, opts, label, x, attrs) => `<label ${x ? `data-x="${x}"` : ''}>${label}<select data-f="${f}" ${attrs || ''}>${opts.map(o => { const v = Array.isArray(o) ? o[0] : o, l = Array.isArray(o) ? o[1] : o; return `<option value="${h(v)}" ${String(cur) === String(v) ? 'selected' : ''}>${h(l)}</option>`; }).join('')}</select></label>`;
  const kvs = rows => `<table class="sf-kv">${rows.map(r => `<tr ${r[2] ? `data-x="${r[2]}"` : ''}><th>${r[0]}</th><td>${r[1]}</td></tr>`).join('')}</table>`;
  const openTool = (app, from) => { if (!S.views[app]) return S.alert(S.APPS[from].name, `${h((S.APPS[app] || { name: app }).name)} is not available in this version of the simulator.`); if ((S.DOMAIN_TOOLS || []).includes(app)) S.go(app); else S.openLike(app, from); };

  // ===========================================================================
  // 1. DISK MANAGEMENT  (also the "Disk Management" page inside Computer Management)
  // ===========================================================================
  // The disks and volumes of any computer. Servers come from server-core.js; a staff PC has
  // one built-in drive that nobody repartitions, so it is made up here and cannot be changed.
  function stor(c) {
    const s = srvOf(c);
    if (s) return { real: true, s, disks: s.disks, vols: s.vols, drive: 'Microsoft Virtual Disk' };
    const size = /^BW-LT-/.test(c.name) ? 476.9 : 953.9, used = r1(size * (0.22 + (hash(c.name) % 30) / 100));
    return { real: false, drive: /^BW-LT-/.test(c.name) ? 'NVMe SAMSUNG MZVL2512HCJQ-00BL7' : 'NVMe WD PC SN740 SDDPNQD-1T00', disks: [{ n: 0, size, online: true, style: 'GPT', parts: [{ kind: 'efi', size: 0.25 }, { kind: 'vol', vol: 'C' }, { kind: 'rec', size: 0.95 }] }], vols: { C: { label: 'Windows', fs: 'NTFS', size: r1(size - 1.2), used, disk: 0, boot: true, bl: S.pcx(c.id).bitlocker } } };
  }
  const unalloc = (st, d) => d.style ? S.SRV.unalloc(st, d) : d.size;
  // Everything on one disk, left to right, including the empty space at the end.
  function partsOf(st, d) {
    if (!d.style) return [{ id: 'u:' + d.n, kind: 'un', size: d.size }];
    const out = d.parts.map((p, i) => p.kind === 'vol' ? { id: 'v:' + p.vol, kind: 'vol', vol: p.vol, size: st.vols[p.vol].size, n: i + 1 } : { id: 'p:' + d.n + ':' + i, kind: p.kind, size: p.size, n: i + 1 });
    const free = unalloc(st, d);
    if (free > 0.05) out.push({ id: 'u:' + d.n, kind: 'un', size: free });
    return out;
  }
  const volName = (st, l) => (st.vols[l].label ? st.vols[l].label + ' ' : '') + '(' + l + ':)';
  const volStatus = v => v.boot ? 'Healthy (Boot, Page File, Crash Dump, Basic Data Partition)' : 'Healthy (Basic Data Partition)';
  const fsName = v => v.fs + (v.bl ? ' (BitLocker Encrypted)' : '');
  const partLabel = (d, p) => p.kind === 'efi' ? 'EFI System Partition' : 'Recovery Partition';
  const dkUI = { pick: null };     // 'v:D' a volume · 'd:1' a disk · 'u:1' the unallocated space on disk 1 · 'p:0:0' a system partition
  const DKT = 'Disk Management';

  function dkView(app, c) {
    const st = stor(c), rows = [];
    st.disks.forEach(d => {
      if (!d.online) return;                                             // an offline disk's volumes are not listed
      partsOf(st, d).forEach(p => {
        if (p.kind === 'vol') { const v = st.vols[p.vol], low = S.srvLow(v); rows.push([p.id, low ? 'dk.vol.low' : v.boot ? 'dk.vol.boot' : 'dk.vol', volName(st, p.vol), fsName(v), volStatus(v), g2(v.size), g2(v.size - v.used), Math.round((1 - v.used / v.size) * 100) + ' %', low ? 'low' : '']); }
        else if (p.kind !== 'un') rows.push([p.id, p.kind === 'efi' ? 'dk.part.efi' : 'dk.part.rec', `(Disk ${d.n} partition ${p.n})`, '', `Healthy (${partLabel(d, p)})`, g2(p.size), g2(p.size), '100 %', '']);
      });
    });
    const heads = [['Volume', 'dk.col.volume'], ['Layout', 'dk.col.layout'], ['Type', 'dk.col.type'], ['File System', 'dk.col.fs'], ['Status', 'dk.col.status'], ['Capacity', 'dk.col.capacity'], ['Free Space', 'dk.col.free'], ['% Free', 'dk.col.pct']];
    const top = `<table><thead><tr>${heads.map(c2 => `<th data-x="${c2[1]}">${c2[0]}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr data-dk="${r[0]}" data-x="${r[1]}" class="${dkUI.pick === r[0] ? 'sel' : ''} ${r[8]}"><td><span class="ti">${IC.vol}</span>${h(r[2])}</td><td>Simple</td><td>Basic</td><td>${h(r[3])}</td><td>${h(r[4])}</td><td>${r[5]}</td><td>${r[6]}</td><td>${r[7]}</td></tr>`).join('')}</tbody></table>`;
    const disk = d => {
      const state = !d.online ? 'Offline' : !d.style ? 'Not Initialized' : 'Online', x = !d.online ? 'dk.disk.offline' : !d.style ? 'dk.disk.noinit' : 'dk.disk';
      const parts = !d.online && !d.style ? `<div class="dk-part un off" style="flex:1" data-dk="d:${d.n}" data-x="dk.disk.offline"><b>${g2(d.size)}</b><span>&nbsp;</span></div>` : partsOf(st, d).map(p => {
        const w = Math.max(p.size, d.size * 0.11), sel = dkUI.pick === p.id ? 'sel' : '';
        if (p.kind === 'un') return `<div class="dk-part un ${sel} ${d.online ? '' : 'off'}" style="flex:${w} 1 0" data-dk="${p.id}" data-x="dk.unalloc"><b>${g2(p.size)}</b><span>Unallocated</span></div>`;
        if (p.kind === 'vol') { const v = st.vols[p.vol]; return `<div class="dk-part pp ${sel} ${d.online ? '' : 'off'} ${S.srvLow(v) ? 'low' : ''}" style="flex:${w} 1 0" data-dk="${p.id}" data-x="${S.srvLow(v) ? 'dk.vol.low' : v.boot ? 'dk.vol.boot' : 'dk.vol'}"><b>${h(volName(st, p.vol))}</b><span>${g2(v.size)} ${h(fsName(v))}</span><span>${d.online ? h(volStatus(v)) : ''}</span></div>`; }
        return `<div class="dk-part pp ${sel}" style="flex:${w} 1 0" data-dk="${p.id}" data-x="${p.kind === 'efi' ? 'dk.part.efi' : 'dk.part.rec'}"><b>&nbsp;</b><span>${g2(p.size)}</span><span>Healthy (${partLabel(d, p)})</span></div>`;
      }).join('');
      return `<div class="dk-disk"><div class="dk-hd ${dkUI.pick === 'd:' + d.n ? 'sel' : ''}" data-dk="d:${d.n}" data-x="${x}"><b>${d.online ? IC.disk : IC.diskDown} Disk ${d.n}</b><span>${d.style || !d.online ? (d.style ? 'Basic' : 'Unknown') : 'Unknown'}</span><span>${g2(d.size)}</span><span class="${state === 'Online' ? '' : 'warn'}">${state}${state === 'Offline' ? ' ⓘ' : ''}</span></div><div class="dk-parts">${parts}</div></div>`;
    };
    return `<div class="dk" data-dkapp="${app}"><div class="mmc-list dk-top" data-scroll="${app}dkl" data-x="dk.list">${top}</div>
      <div class="dk-map" data-scroll="${app}dkm">${st.disks.map(disk).join('')}${st.real ? '' : `<p class="dk-ws" data-x="dk.ws">This is the built-in drive of a staff PC. You can look at it here, but its layout is never changed by the service desk.</p>`}</div>
      <div class="dk-legend" data-x="dk.legend"><i class="un"></i> Unallocated <i class="pp"></i> Primary partition</div></div>`;
  }
  // Clicks inside the disk view. app = the window it is drawn in (Disk Management itself, or Computer Management).
  function dkWire(root, app) {
    const el = S.$('.dk', root); if (!el) return;
    const c = S.host(app);
    el.onclick = e => { const t = e.target.closest('[data-dk]'); if (t && dkUI.pick !== t.dataset.dk) { dkUI.pick = t.dataset.dk; S.render(app); } };
    el.ondblclick = e => { const t = e.target.closest('[data-dk]'); if (!t) return; const [k, v] = gk(t.dataset.dk); if (k === 'v') volProps(app, c, v, 0); else if (k === 'd') diskProps(app, c, +v); };
    el.oncontextmenu = e => {
      e.stopPropagation(); e.preventDefault();
      const t = e.target.closest('[data-dk]'); if (!t) return;
      dkUI.pick = t.dataset.dk;
      S.$$('.sel', el).forEach(x => x.classList.remove('sel')); S.$$(`[data-dk="${t.dataset.dk}"]`, el).forEach(x => x.classList.add('sel'));
      S.ctx(e, dkMenu(app, c, t.dataset.dk));
    };
  }
  function dkMenu(app, c, id) {
    const st = stor(c), [k, v] = gk(id || ''), help = { label: 'Help', onClick: () => S.explain('dk.window', true) };
    const ws = fn => st.real ? fn : () => S.alert(DKT, `<b>${h(c.name)}</b> is a staff PC with one built-in drive. Its partitions are laid out by the Windows installer and protected by BitLocker; the service desk does not change them.<br><br>Practise this on a server: sign in to <b>BW-FS01</b> with Remote Desktop.`, null, 'warn');
    if (k === 'd') {
      const d = st.disks[+v];
      if (!d.online) return [{ label: 'Online', bold: true, x: 'dk.m.online', onClick: () => ok(DKT, S.srvAct.diskOnline(c, d.n, true)) }, { sep: 1 }, { label: 'Properties', x: 'dk.m.props', onClick: () => diskProps(app, c, d.n) }, help];
      return [{ label: 'New Spanned Volume…', disabled: true }, { label: 'New Striped Volume…', disabled: true }, { label: 'New Mirrored Volume…', disabled: true }, { label: 'New RAID-5 Volume…', disabled: true }, { sep: 1 },
        ...(d.style ? [] : [{ label: 'Initialize Disk', bold: true, x: 'dk.m.init', onClick: () => initDisk(c, d.n) }]),
        { label: 'Convert to Dynamic Disk…', x: 'dk.m.dynamic', disabled: true }, { label: d.style === 'MBR' ? 'Convert to GPT Disk' : 'Convert to MBR Disk', x: 'dk.m.convert', disabled: !d.style || d.parts.length > 0, onClick: ws(() => convert(c, d)) }, { sep: 1 },
        { label: 'Offline', x: 'dk.m.offline', disabled: !st.real, onClick: () => d.n === 0 ? ok(DKT, S.srvAct.diskOnline(c, 0, false)) : S.confirm(DKT, `Taking Disk ${d.n} offline makes every volume on it unavailable to Windows and to everyone using its shared folders.<br><br>Do you want to continue?`, () => ok(DKT, S.srvAct.diskOnline(c, d.n, false))) }, { sep: 1 },
        { label: 'Properties', x: 'dk.m.props', onClick: () => diskProps(app, c, d.n) }, help];
    }
    if (k === 'u') {
      const d = st.disks[+v];
      if (!d.online) return [{ label: 'Online', bold: true, x: 'dk.m.online', onClick: () => ok(DKT, S.srvAct.diskOnline(c, d.n, true)) }, help];
      if (!d.style) return [{ label: 'Initialize Disk', bold: true, x: 'dk.m.init', onClick: () => initDisk(c, d.n) }, { sep: 1 }, { label: 'New Simple Volume…', x: 'dk.m.newvol', disabled: true }, help];
      return [{ label: 'New Simple Volume…', bold: true, x: 'dk.m.newvol', onClick: ws(() => newVolume(c, d.n)) }, { label: 'New Spanned Volume…', disabled: true }, { label: 'New Striped Volume…', disabled: true }, { label: 'New Mirrored Volume…', disabled: true }, { label: 'New RAID-5 Volume…', disabled: true }, { sep: 1 }, { label: 'Properties', x: 'dk.m.props', onClick: () => diskProps(app, c, d.n) }, help];
    }
    if (k === 'v') {
      const vol = st.vols[v], d = st.disks[vol.disk], room = st.real && unalloc(st, d) > 0.05;
      if (!d.online) return [{ label: 'Online', bold: true, x: 'dk.m.online', onClick: () => ok(DKT, S.srvAct.diskOnline(c, d.n, true)) }, help];
      return [{ label: 'Open', x: 'dk.m.open', onClick: () => openVol(c, v) }, { label: 'Explore', x: 'dk.m.open', onClick: () => openVol(c, v) }, { sep: 1 },
        { label: 'Mark Partition as Active', x: 'dk.m.active', disabled: true }, { label: 'Change Drive Letter and Paths…', x: 'dk.m.letter', onClick: ws(() => changeLetter(c, v)) }, { label: 'Format…', x: 'dk.m.format', onClick: ws(() => format(c, v)) }, { sep: 1 },
        { label: 'Extend Volume…', x: 'dk.m.extend', disabled: st.real && !room, onClick: ws(() => extendVolume(c, v)) }, { label: 'Shrink Volume…', x: 'dk.m.shrink', onClick: ws(() => shrinkVolume(c, v)) }, { label: 'Add Mirror…', x: 'dk.m.mirror', disabled: true },
        { label: 'Delete Volume…', x: 'dk.m.delete', disabled: !!vol.boot, onClick: ws(() => S.confirm('Delete simple volume', `Deleting this volume will erase all data on it. Back up any data you want to keep before deleting.<br><br>Do you want to continue?`, () => { if (ok(DKT, S.srvAct.volDelete(c, v))) dkUI.pick = null; })) }, { sep: 1 },
        { label: 'Properties', bold: true, x: 'dk.m.props', onClick: () => volProps(app, c, v, 0) }, help];
    }
    if (k === 'p') return [{ label: 'Open', disabled: true }, { label: 'Explore', disabled: true }, { sep: 1 }, { label: 'Change Drive Letter and Paths…', disabled: true }, { label: 'Format…', disabled: true }, { label: 'Extend Volume…', disabled: true }, { label: 'Shrink Volume…', disabled: true }, { label: 'Delete Volume…', disabled: true }, { sep: 1 }, help];
    return [{ label: 'Refresh', x: 'dk.m.refresh', onClick: () => S.render(app) }, { label: 'Rescan Disks', x: 'dk.m.rescan', onClick: () => rescan(app) }, help];
  }
  // Open / Explore: what is at the top of a volume. (File Explorer in the simulator shows your own PC and the network shares.)
  function openVol(c, l) {
    const st = stor(c), v = st.vols[l], top = {};
    if (st.real) st.s.shares.forEach(x => { const m = new RegExp('^' + l + ':\\\\([^\\\\]+)', 'i').exec(x.path); if (m) top[m[1]] = 1; });
    const dirs = v.boot ? ['PerfLogs', 'Program Files', 'Program Files (x86)', 'Users', 'Windows'].concat(Object.keys(top)) : Object.keys(top);
    S.alert(volName(st, l), `<b>${l}:\\</b> on ${h(c.name)}<br><br>${[...new Set(dirs)].sort().map(n => S.ic('folder') + ' ' + h(n)).join('<br>') || '<span class="muted">This folder is empty.</span>'}<br><br>${g2(v.size - v.used)} free of ${g2(v.size)}`);
  }
  function rescan(app) {
    const c = S.host(app), st = stor(c), fresh = st.disks.filter(d => !d.online || !d.style).length;
    S.did(`Rescanned the disks of ${c.name}`, `<p>Windows asked every storage controller which disks it can see. ${fresh ? `<b>${fresh}</b> disk${fresh === 1 ? ' is' : 's are'} not ready for use yet: bring ${fresh === 1 ? 'it' : 'them'} online, initialise, then create a volume.` : 'Nothing new was found.'}</p><p>Use it after the infrastructure team has attached a disk or made a virtual disk bigger: the extra space only shows up after a rescan.</p>`);
    S.toast('Rescan complete.', '', DKT); S.render(app);
  }
  function convert(c, d) {
    S.confirm(DKT, `Convert Disk ${d.n} to ${d.style === 'MBR' ? 'GPT' : 'MBR'}? The disk is empty, so no data is lost.`, () => { d.style = d.style === 'MBR' ? 'GPT' : 'MBR'; S.did(`Converted disk ${d.n} on ${c.name} to ${d.style}`, '<p>The partition table can only be converted while the disk is <b>empty</b>. <b>GPT</b> is the modern format (needed above 2 TB and for UEFI boot); <b>MBR</b> is the old one.</p>'); S.commit(); });
  }
  function initDisk(c, n) {
    const m = S.modal({
      title: 'Initialize Disk', width: 420,
      body: `<div class="frm"><p>You must initialize a disk before Logical Disk Manager can access it.</p><p>Select disks:</p><div class="sf-box"><label class="ck"><input type="checkbox" checked disabled><span>Disk ${n}</span></label></div>
        <p data-x="dk.init.style">Use the following partition style for the selected disks:</p>${radio('style', 'MBR', 'GPT', 'MBR (Master Boot Record)', 'dk.init.style')}${radio('style', 'GPT', 'GPT', 'GPT (GUID Partition Table)', 'dk.init.style')}
        <p class="note">Note: The GPT partition style is not recognized by all previous versions of Windows.</p></div>`,
      buttons: [{ label: 'OK', primary: true, onClick: () => ok(DKT, S.srvAct.diskInit(c, n, m.$('[name=style]:checked').value)) }, { label: 'Cancel' }]
    });
  }
  function newVolume(c, n) {
    const st = stor(c), d = st.disks[n], max = mbOf(unalloc(st, d)), letters = S.SRV.letters(st.s);
    const T = 'New Simple Volume Wizard';
    wizard({
      title: T, d: { size: max, letter: letters[0], fs: 'NTFS', label: 'New Volume', quick: true },
      pages: [
        { title: 'Welcome to the New Simple Volume Wizard', x: 'dk.m.newvol', body: () => `<p>This wizard helps you create a simple volume on a disk.</p><p>A simple volume can only be on a single disk.</p><p>To continue, click Next.</p>` },
        { title: 'Specify Volume Size', sub: 'Choose a volume size that is between the maximum and minimum sizes.', x: 'dk.nv.size', body: d2 => kvs([['Maximum disk space in MB:', max.toLocaleString('en-US')], ['Minimum disk space in MB:', '8']]) + text('size', d2.size, 'Simple volume size in MB:', 'dk.nv.size'), check: d2 => { const v = +d2.size; return v >= 8 && v <= max ? '' : `The size must be between 8 MB and ${max.toLocaleString('en-US')} MB.`; } },
        { title: 'Assign Drive Letter or Path', sub: 'For easier access, you can assign a drive letter or drive path to your partition.', x: 'dk.nv.letter', body: d2 => `${radio('how', 'letter', 'letter', 'Assign the following drive letter:')}<div class="sf-ind">${select('letter', d2.letter, letters, '', 'dk.nv.letter')}</div>${radio('how', 'mount', 'letter', 'Mount in the following empty NTFS folder:', '', 'disabled')}${radio('how', 'none', 'letter', 'Do not assign a drive letter or drive path', '', 'disabled')}` },
        { title: 'Format Partition', sub: 'To store data on this partition, you must format it first.', x: 'dk.nv.format', body: d2 => `${radio('fmt', 'no', 'yes', 'Do not format this volume', '', 'disabled')}${radio('fmt', 'yes', 'yes', 'Format this volume with the following settings:')}<div class="sf-ind">${select('fs', d2.fs, ['NTFS', 'ReFS'], 'File system:', 'dk.nv.format')}${select('au', 'Default', ['Default', '4096', '8192', '16K', '32K', '64K'], 'Allocation unit size:', 'dk.nv.format')}${text('label', d2.label, 'Volume label:', 'dk.nv.format')}${check('quick', d2.quick, 'Perform a quick format', 'dk.nv.format')}<label class="ck"><input type="checkbox" disabled><span>Enable file and folder compression</span></label></div>` },
        { title: 'Completing the New Simple Volume Wizard', x: 'dk.nv.done', body: d2 => `<p>You have successfully completed the New Simple Volume Wizard.</p><p>You selected the following settings:</p><div class="sf-box sf-sum">Volume type: Simple Volume<br>Disk selected: Disk ${n}<br>Volume size: ${(+d2.size).toLocaleString('en-US')} MB<br>Drive letter or path: ${h(d2.letter)}:<br>File system: ${h(d2.fs)}<br>Allocation unit size: Default<br>Volume label: ${h(d2.label)}<br>Quick format: ${d2.quick ? 'Yes' : 'No'}</div><p>To close this wizard, click Finish.</p>` }],
      finish: d2 => { if (!ok(T, S.srvAct.volNew(c, n, Math.min(+d2.size, max) / MB, d2.letter, d2.label, d2.fs))) return false; dkUI.pick = 'v:' + d2.letter; }
    });
  }
  function extendVolume(c, l) {
    const st = stor(c), v = st.vols[l], d = st.disks[v.disk], max = mbOf(unalloc(st, d)), T = 'Extend Volume Wizard';
    if (!(max > 0)) return bad(DKT, 'There is no unallocated space on this disk next to the volume, so it cannot be extended.<br><br>On a virtual server the infrastructure team must first make the virtual disk larger; then choose <b>Action › Rescan Disks</b>.');
    wizard({
      title: T, d: { add: max },
      pages: [
        { title: 'Welcome to the Extend Volume Wizard', x: 'dk.ex.welcome', body: () => `<p>This wizard helps you increase the size of simple and spanned volumes. You can extend a volume by adding space from one or more additional disks.</p><p>To continue, click Next.</p>` },
        { title: 'Select Disks', sub: 'You can use space on one or more disks to extend the volume.', x: 'dk.ex.size', body: d2 => `<div class="sf-two"><div><span>Available:</span><div class="sf-box"></div></div><div><span>Selected:</span><div class="sf-box">Disk ${d.n} &nbsp; ${max.toLocaleString('en-US')} MB</div></div></div>${kvs([['Total volume size in megabytes (MB):', (mbOf(v.size) + (+d2.add || 0)).toLocaleString('en-US')], ['Maximum available space in MB:', max.toLocaleString('en-US')]])}${text('add', d2.add, 'Select the amount of space in MB:', 'dk.ex.size')}`, check: d2 => +d2.add > 0 && +d2.add <= max ? '' : `Enter an amount between 1 MB and ${max.toLocaleString('en-US')} MB.` },
        { title: 'Completing the Extend Volume Wizard', x: 'dk.ex.done', body: d2 => `<p>You have successfully completed the Extend Volume Wizard.</p><p>You selected the following settings:</p><div class="sf-box sf-sum">Disk selected: Disk ${d.n} (${(+d2.add).toLocaleString('en-US')} MB)<br>Volume: ${h(volName(st, l))}<br>New size: ${(mbOf(v.size) + +d2.add).toLocaleString('en-US')} MB</div><p>To close this wizard, click Finish.</p>` }],
      finish: d2 => ok(T, S.srvAct.volExtend(c, l, Math.min(+d2.add, max) / MB))
    });
  }
  function shrinkVolume(c, l) {
    const st = stor(c), v = st.vols[l], avail = Math.max(0, mbOf(v.size - v.used - 0.5)), T = 'Shrink ' + l + ':';
    const m = S.modal({
      title: T, width: 440,
      body: `<div class="frm" data-x="dk.sh.size">${kvs([['Total size before shrink in MB:', mbOf(v.size).toLocaleString('en-US')], ['Size of available shrink space in MB:', avail.toLocaleString('en-US')]])}<label>Enter the amount of space to shrink in MB:<input type="text" id="sh-by" value="${avail}"></label>${kvs([['Total size after shrink in MB:', `<span id="sh-after">${(mbOf(v.size) - avail).toLocaleString('en-US')}</span>`]])}
        <p class="note">You cannot shrink a volume beyond the point where any unmovable files are located. See the "defrag" event in the Application log for detailed information about the operation when it has completed.</p></div>`,
      buttons: [{ label: 'Shrink', primary: true, onClick: () => { const by = +m.$('#sh-by').value; if (!(by > 0) || by > avail) return bad(T, 'The amount of space to shrink must be between 1 MB and the available shrink space.'); return ok(T, S.srvAct.volShrink(c, l, by / MB)); } }, { label: 'Cancel' }]
    });
    m.$('#sh-by').oninput = () => { m.$('#sh-after').textContent = (mbOf(v.size) - (+m.$('#sh-by').value || 0)).toLocaleString('en-US'); };
  }
  const sharesOn = (c, l) => (S.srv(c.id).shares || []).filter(x => x.path.toUpperCase().startsWith(l + ':'));
  function changeLetter(c, l) {
    const st = stor(c), v = st.vols[l], T = `Change Drive Letter and Paths for ${l}: (${v.label || 'Local Disk'})`;
    const m = S.modal({
      title: T, width: 430, body: `<div class="frm" data-x="dk.letter.change"><p>Allow access to this volume by using the following drive letter and paths:</p><div class="sf-box sf-pick">${IC.vol} ${l}:</div><p class="sf-btns"><button class="btn" disabled>Add…</button><button class="btn" id="lt-change">Change…</button><button class="btn" disabled>Remove</button></p></div>`,
      buttons: [{ label: 'OK', primary: true }, { label: 'Cancel' }]
    });
    m.$('#lt-change').onclick = () => {
      if (v.boot) return bad(DKT, 'Windows cannot modify the drive letter of your system volume or boot volume.');
      const used = sharesOn(c, l);
      if (used.length) return bad(DKT, `The drive letter of ${l}: cannot be changed now: ${used.length} shared folder${used.length === 1 ? '' : 's'} (${used.slice(0, 3).map(x => h(x.name)).join(', ')}${used.length > 3 ? ' …' : ''}) point at paths on it. Every one of them would stop working, and so would every mapped drive that uses them.<br><br>Stop sharing them first — or, far better, leave the letter alone.`);
      const d = S.modal({
        title: 'Change Drive Letter or Path', width: 380, body: `<div class="frm">${radio('how', 'letter', 'letter', 'Assign the following drive letter:')}<div class="sf-ind"><select id="lt-new">${S.SRV.letters(st.s).map(x => `<option>${x}</option>`).join('')}</select></div>${radio('how', 'mount', 'letter', 'Mount in the following empty NTFS folder:', '', 'disabled')}</div>`,
        buttons: [{ label: 'OK', primary: true, onClick: () => { const n = d.$('#lt-new').value; S.confirm(DKT, 'Some programs that rely on drive letters might not run correctly. Do you want to continue?', () => { st.s.vols[n] = v; delete st.s.vols[l]; st.s.disks[v.disk].parts.forEach(p => { if (p.vol === l) p.vol = n; }); dkUI.pick = 'v:' + n; S.did(`Changed drive letter ${l}: to ${n}: on ${c.name}`, '<p>A drive letter is only a label Windows gives a volume. Changing it moves nothing — but every path that used the old letter (shares, scripts, scheduled tasks, backup jobs, application settings) now points at nothing.</p><p>That is why the letter of a data volume is chosen once and then left alone.</p>'); m.close(); S.commit(); }); } }, { label: 'Cancel' }]
      });
    };
  }
  function format(c, l) {
    const st = stor(c), v = st.vols[l], T = 'Format ' + l + ':';
    if (v.boot) return bad(DKT, 'You cannot format this volume. It contains the version of Windows that you are using. Formatting this volume could cause your computer to stop working.');
    if (sharesOn(c, l).length) return bad(DKT, `The volume ${l}: is in use: folders on it are shared on the network. Stop sharing them before you format it.`);
    const m = S.modal({
      title: T, width: 380, body: `<div class="frm" data-x="dk.fmt"><label>Volume label:<input type="text" id="fm-label" value="${h(v.label)}"></label><label>File system:<select id="fm-fs"><option ${v.fs === 'NTFS' ? 'selected' : ''}>NTFS</option><option ${v.fs === 'ReFS' ? 'selected' : ''}>ReFS</option></select></label><label>Allocation unit size:<select><option>Default</option></select></label><label class="ck"><input type="checkbox" checked><span>Perform a quick format</span></label><label class="ck"><input type="checkbox" disabled><span>Enable file and folder compression</span></label></div>`,
      buttons: [{ label: 'OK', primary: true, onClick: () => { const label = m.$('#fm-label').value.trim().slice(0, 32), fs = m.$('#fm-fs').value; S.confirm(T, 'Formatting this volume will erase all data on it. Back up any data you want to keep before formatting. Do you want to continue?', () => { v.label = label; v.fs = fs; v.used = r1(v.size * 0.001 + 0.05); delete v.shadow; delete v.cleaned; S.did(`Formatted ${l}: on ${c.name} (${fs})`, '<p><gl-i class=warn></gl-i> Formatting writes a new, empty file system. Everything that was on the volume is gone — a <b>quick</b> format only clears the index, a full one also checks the disk for bad sectors.</p><p>On a real server you format a volume once, when it is new.</p>'); S.commit(); }); } }, { label: 'Cancel' }]
    });
  }
  function diskProps(app, c, n) {
    const st = stor(c), d = st.disks[n], vols = partsOf(st, d).filter(p => p.kind === 'vol');
    tabDlg(`${st.drive}${st.real ? '' : ''} Properties`, [
      ['General', 'dk.m.props', () => `<div class="sf-prop-h">${IC.disk}<b>${h(st.drive)}</b></div>${kvs([['Device type:', 'Disk drives'], ['Manufacturer:', '(Standard disk drives)'], ['Location:', st.real ? `Bus Number 0, Target Id ${d.n}, LUN 0` : 'Bus Number 0, Target Id 0, LUN 0']])}<fieldset><legend>Device status</legend><p>${d.online ? 'This device is working properly.' : 'The disk is offline because of a policy set by an administrator.'}</p></fieldset>`],
      ['Volumes', 'dk.disk', () => kvs([['Disk:', 'Disk ' + d.n], ['Type:', d.style ? 'Basic' : 'Unknown'], ['Status:', !d.online ? 'Offline' : d.style ? 'Online' : 'Not Initialized'], ['Partition style:', d.style === 'GPT' ? 'GUID Partition Table (GPT)' : d.style === 'MBR' ? 'Master Boot Record (MBR)' : 'Not Applicable'], ['Capacity:', mbOf(d.size).toLocaleString('en-US') + ' MB'], ['Unallocated space:', mbOf(unalloc(st, d)).toLocaleString('en-US') + ' MB'], ['Reserved space:', '0 MB']]) + `<p>Volumes:</p><div class="sf-box">${vols.map(p => `${h(volName(st, p.vol))} &nbsp; ${mbOf(st.vols[p.vol].size).toLocaleString('en-US')} MB`).join('<br>') || '&nbsp;'}</div>`],
      ['Driver', 'dk.m.props', () => kvs([['Driver Provider:', 'Microsoft'], ['Driver Date:', '21/06/2006'], ['Driver Version:', S.osBuild(c)], ['Digital Signer:', 'Microsoft Windows']])]
    ], { width: 420 });
  }

  // ---- Volume Properties ----------------------------------------------------
  const PER = 0.4;                                                     // GB one shadow copy takes on average
  const pie = f => { const a = Math.max(0.002, Math.min(0.998, f)) * 2 * Math.PI, x = 50 + 46 * Math.sin(a), y = 30 - 26 * Math.cos(a); return `<svg width="120" height="72" viewBox="0 0 100 60" aria-hidden="true"><ellipse cx="50" cy="30" rx="46" ry="26" fill="#c63fc6"/><path d="M50 30 L50 4 A46 26 0 ${a > Math.PI ? 1 : 0} 1 ${x.toFixed(1)} ${y.toFixed(1)} Z" fill="#2a5fd0"/></svg>`; };
  // The shadow copies of a volume, newest first, made up from how much space they use.
  function copies(v) {
    const sh = v.shadow; if (!sh || !sh.on) return [];
    const n = Math.min(64, Math.max(0, Math.round(sh.used / PER))), times = (sh.times && sh.times.length ? sh.times : ['07:00', '12:00']).slice().sort().reverse(), out = [];
    const day = new Date(); day.setSeconds(0, 0);
    for (let back = 0; out.length < n && back < 400; back++) {
      const dt = new Date(day.getTime() - back * DAY);
      if (dt.getDay() === 0 || dt.getDay() === 6) continue;
      times.forEach(t => { const x = new Date(dt); x.setHours(+t.slice(0, 2), +t.slice(3, 5)); if (x.getTime() <= Date.now() && out.length < n) out.push(x); });
    }
    return out;
  }
  function volProps(app, c, l, tab) {
    const st = stor(c), v = st.vols[l];
    if (!v) return;
    const T = `${v.label || 'Local Disk'} (${l}:) Properties`, d = { label: v.label };
    let sel = [], lastSel = null;
    const tabs = [
      ['General', 'dk.p.general', () => `<div class="sf-prop-h">${IC.vol}<input type="text" data-f="label" value="${h(d.label)}" maxlength="32" ${st.real ? '' : 'disabled'} data-x="dk.p.label"></div>${kvs([['Type:', 'Local Disk'], ['File system:', h(fsName(v)), v.bl ? 'dk.bitlocker' : '']])}
        <table class="sf-use" data-x="dk.p.usage"><tr><td><i class="used"></i> Used space:</td><td>${bytes(v.used)}</td><td>${g2(v.used)}</td></tr><tr><td><i class="free"></i> Free space:</td><td>${bytes(v.size - v.used)}</td><td>${g2(v.size - v.used)}</td></tr><tr class="tot"><td>Capacity:</td><td>${bytes(v.size)}</td><td>${g2(v.size)}</td></tr></table>
        <div class="sf-pie" data-x="dk.p.usage">${pie(v.used / v.size)}<span>Drive ${l}:</span><button class="btn" id="vp-clean" data-x="dk.p.cleanup">Disk Clean-up</button></div>
        <label class="ck"><input type="checkbox" disabled><span>Compress this drive to save disk space</span></label><label class="ck"><input type="checkbox" checked disabled><span>Allow files on this drive to have contents indexed in addition to file properties</span></label>`],
      ['Tools', 'dk.p.tools', () => `<fieldset data-x="dk.p.check"><legend>Error checking</legend><p>This option will check the drive for file system errors.</p><p class="sf-btns"><button class="btn" id="vp-check">Check</button></p></fieldset><fieldset data-x="dk.p.optimize"><legend>Optimise and defragment drive</legend><p>Optimising your computer's drives can help it run more efficiently.</p><p class="sf-btns"><button class="btn" id="vp-opt">Optimise</button></p></fieldset>`],
      ['Hardware', 'dk.p.hardware', () => `<p>All disk drives:</p><div class="sf-box">${st.disks.map(k => `${IC.disk} ${h(st.drive)} &nbsp; <span class="muted">Disk drives</span>`).join('<br>')}</div>${kvs([['Manufacturer:', '(Standard disk drives)'], ['Location:', `Bus Number 0, Target Id ${v.disk}, LUN 0`], ['Device status:', 'This device is working properly.']])}`]
    ];
    if (st.real) {
      tabs.push(['Shadow Copies', 'dk.p.shadow', () => {
        const cp = copies(v);
        return `<p class="note">Shadow copies allow users to view the contents of shared folders as the contents existed at previous points in time.</p><p>Select a volume:</p>
          <div class="sf-grid" data-x="dk.p.shadow"><table><thead><tr><th>Volume</th><th>Next Run Time</th><th>Shares</th><th>Used</th></tr></thead><tbody>${Object.keys(st.vols).sort().map(k => { const o = st.vols[k], sh = o.shadow; return `<tr class="${k === l ? 'sel' : ''}"><td>${k}:\\</td><td>${sh && sh.on ? 'Tomorrow ' + h((sh.times || ['07:00'])[0]) : 'Disabled'}</td><td>${sharesOn(c, k).length}</td><td>${sh && sh.on ? g2(sh.used) + ' on ' + k + ':\\' : ''}</td></tr>`; }).join('')}</tbody></table></div>
          <p class="sf-btns"><button class="btn" id="sc-on" data-x="dk.p.shadow.enable" ${v.shadow && v.shadow.on ? 'disabled' : ''}>Enable</button><button class="btn" id="sc-off" data-x="dk.p.shadow.enable" ${v.shadow && v.shadow.on ? '' : 'disabled'}>Disable</button><button class="btn" id="sc-set" data-x="dk.p.shadow.settings">Settings…</button></p>
          <p>Shadow copies of selected volume (${l}:\\) — ${cp.length} of 64:</p><div class="sf-box sf-copies" data-x="dk.p.shadow.list">${cp.map((t, i) => `<div data-cp="${i}" class="${sel.includes(i) ? 'sel' : ''}">${S.fmtDate(t.toISOString())}</div>`).join('') || '<span class="muted">There are no shadow copies of this volume.</span>'}</div>
          <p class="sf-btns"><button class="btn" id="sc-new" data-x="dk.p.shadow.create" ${v.shadow && v.shadow.on ? '' : 'disabled'}>Create Now</button><button class="btn" id="sc-del" data-x="dk.p.shadow.delete" ${sel.length ? '' : 'disabled'}>Delete Now</button><button class="btn" disabled>Revert…</button><button class="btn" id="sc-all" data-x="dk.p.shadow.delete" ${cp.length > 1 ? '' : 'disabled'}>Select All</button></p>`;
      }]);
      tabs.push(['Quota', 'dk.p.quota', () => `<p>${S.ic('info')} Status: Disk quotas are disabled</p><label class="ck"><input type="checkbox" disabled><span>Enable quota management</span></label><label class="ck"><input type="checkbox" disabled><span>Deny disk space to users exceeding quota limit</span></label><p class="note">These are the old per-volume NTFS quotas. Brightwave limits space per <b>folder</b> instead, with File Server Resource Manager.</p>${S.views.fsrm && S.srvHas(c, 'FS-Resource-Manager') ? '<p class="sf-btns"><button class="btn" id="vp-fsrm">Open File Server Resource Manager</button></p>' : ''}`]);
    }
    const m = tabDlg(T, tabs, {
      width: 440, d, cls: 'sf-props',
      apply: () => { if (st.real && d.label !== v.label) return ok(T, S.srvAct.volLabel(c, l, d.label)); },
      wire: mm => {
        const on = (id, fn) => { const b = mm.$('#' + id); if (b) b.onclick = fn; };
        on('vp-clean', () => cleanup(c, l, mm));
        on('vp-check', () => S.alert('Error Checking (' + l + ':)', '<b>You don\'t need to scan this drive</b><br><br>We haven\'t found any errors on this drive. You can still scan the drive for errors if you want.'));
        on('vp-opt', () => S.alert('Optimise Drives', `${h(volName(st, l))} &nbsp; ${st.real ? 'Thin provisioned drive' : 'Solid state drive'} &nbsp; OK (0% fragmented)<br><br>Scheduled optimisation is <b>on</b>: drives are analysed weekly and optimised as needed.`));
        on('vp-fsrm', () => { mm.close(); openTool('fsrm', app); });
        const sh = v.shadow;
        on('sc-on', () => S.confirm('Enable Shadow Copies', 'If you enable shadow copies, Windows will use the default schedule and settings, and create a shadow copy of the selected volume(s) now.<br><br>Do you want to enable shadow copies?', () => { v.shadow = { on: true, max: r1(v.size * 0.1), used: PER, times: ['07:00', '12:00'] }; v.used = r1(v.used + PER); S.did(`Enabled shadow copies on ${l}: (${c.name})`, '<p><b>Shadow copies</b> are point-in-time snapshots of a volume, taken on a schedule (07:00 and 12:00 on weekdays by default). They are what fills the <b>Previous Versions</b> tab: a user who overwrote a file can get this morning\'s version back without calling you for a restore.</p><p>They live on the same disk, so they are a convenience — <b>not a backup</b>.</p>'); S.commit(); mm.draw(); }));
        on('sc-off', () => S.confirm('Disable Shadow Copies', 'If you disable shadow copies, all existing shadow copies on the selected volume(s) will be permanently deleted. Any shadow copy schedules will also be removed.<br><br>Do you want to disable shadow copies?', () => { if (sh.used > 1) S.srvAct.volClean(c, l, 'shadow'); v.used = r1(Math.max(0.1, v.used - sh.used)); sh.used = 0; sh.on = false; sel = []; S.did(`Disabled shadow copies on ${l}: (${c.name})`, '<p>Every snapshot of the volume was deleted and the schedule removed. The space is free again, and <b>Previous Versions</b> is now empty for every folder on it.</p>'); S.commit(); mm.draw(); }));
        on('sc-set', () => shadowSettings(c, l, mm));
        on('sc-new', () => { sh.used = r1(sh.used + PER); v.used = r1(v.used + PER); if (sh.max && sh.used > sh.max) { v.used = r1(v.used - (sh.used - sh.max)); sh.used = sh.max; } S.did(`Created a shadow copy of ${l}: (${c.name})`, '<p>A snapshot of the volume as it is right now. Take one by hand before a risky change to a share (a bulk rename, a permissions clean-up): if it goes wrong, the old state is one right-click away under <b>Previous Versions</b>.</p>'); sel = []; S.commit(); mm.draw(); });
        on('sc-all', () => { sel = copies(v).map((t, i) => i); mm.draw(); });
        on('sc-del', () => {
          const all = copies(v).length, n = sel.length;
          S.confirm('Shadow Copies', n === 1 ? 'Deleting this shadow copy removes this previous version of every file on the volume. Do you want to delete it?' : `You are about to delete ${n} shadow copies. Users will no longer be able to restore those previous versions. Do you want to continue?`, () => {
            if (n >= all - 1 && sh.used > 1) { S.srvAct.volClean(c, l, 'shadow'); }
            else { const freed = r1(Math.min(sh.used - 0.1, n * PER)); sh.used = r1(sh.used - freed); v.used = r1(v.used - freed); S.did(`Deleted ${n} shadow cop${n === 1 ? 'y' : 'ies'} of ${l}: (${c.name})`, `<p>${g2(freed)} is free again. The newer snapshots are untouched, so recent previous versions still work.</p>`); S.commit(); }
            sel = []; mm.draw();
          });
        });
        mm.$$('[data-cp]').forEach(r => r.onclick = e => {
          const i = +r.dataset.cp;
          if (e.shiftKey && lastSel != null) { sel = []; for (let k = Math.min(i, lastSel); k <= Math.max(i, lastSel); k++) sel.push(k); }
          else if (e.ctrlKey) sel = sel.includes(i) ? sel.filter(k => k !== i) : sel.concat(i);
          else sel = [i];
          lastSel = i; mm.draw();
        });
      }
    });
    if (tab) { const b = m.$$('[data-tab]')[tab]; if (b) b.click(); }
    return m;
  }
  function cleanup(c, l, mm) {
    const st = stor(c), v = st.vols[l], T = 'Disk Clean-up for (' + l + ':)';
    if (!st.real) return S.alert(T, 'Disk Clean-up on a staff PC is run from <b>Settings › System › Storage</b> in this simulator.');
    const amount = v.cleaned ? 0 : v.boot ? 6.2 : r1(v.size * 0.02);
    const items = v.boot ? [['Windows Update Clean-up', 3.9], ['Temporary files', 1.1], ['System error memory dump files', 0.9], ['Delivery Optimisation Files', 0.3]] : [['Temporary files', r1(amount * 0.55)], ['Recycle Bin', r1(amount * 0.35)], ['Thumbnails', r1(amount * 0.1)]];
    S.modal({
      title: T, width: 420, body: `<div class="frm" data-x="dk.p.cleanup"><p>You can use Disk Clean-up to free up to <b>${g2(amount)}</b> of disk space on (${l}:).</p><p>Files to delete:</p><div class="sf-box">${items.map(i => `<label class="ck"><input type="checkbox" checked disabled><span>${i[0]} <em class="muted">${v.cleaned ? '0 bytes' : g2(i[1])}</em></span></label>`).join('')}</div><p>Total amount of disk space you gain: <b>${g2(amount)}</b></p></div>`,
      buttons: [{ label: 'OK', primary: true, onClick: () => { const r = S.srvAct.volClean(c, l, 'temp'); if (r) return bad(T, h(r)); if (mm) mm.draw(); } }, { label: 'Cancel' }]
    });
  }
  function shadowSettings(c, l, mm) {
    const v = S.srv(c.id).vols[l], sh = v.shadow || { on: false, max: r1(v.size * 0.1), used: 0, times: ['07:00', '12:00'] }, T = 'Settings';
    const m = S.modal({
      title: T, width: 400, body: `<div class="frm" data-x="dk.p.shadow.settings">${kvs([['Volume:', l + ':\\']])}<fieldset><legend>Storage area</legend>${kvs([['Located on this volume:', l + ':\\'], ['Used:', g2(sh.used)]])}<p>Maximum size:</p>${radio('lim', 'no', sh.max ? 'yes' : 'no', 'No limit')}${radio('lim', 'yes', sh.max ? 'yes' : 'no', 'Use limit:')}<div class="sf-ind"><span class="inline"><input type="text" id="ss-max" value="${mbOf(sh.max || v.size * 0.1)}"><span>&nbsp;MB</span></span></div><p class="note">Note: You need at least 300 MB free space to create a shadow copy.</p></fieldset><fieldset><legend>Schedule</legend><p>${(sh.times || []).map(h).join(' and ')} on weekdays &nbsp; <button class="btn" disabled>Schedule…</button></p></fieldset></div>`,
      buttons: [{
        label: 'OK', primary: true, onClick: () => {
          const lim = m.$('[name=lim]:checked').value === 'yes', max = lim ? r1(+m.$('#ss-max').value / MB) : 0;
          if (lim && !(max >= 0.3)) return bad(T, 'The maximum size must be at least 300 MB.');
          if (!v.shadow) v.shadow = sh;
          sh.max = max;
          if (max && sh.used > max) { const freed = r1(sh.used - max * 0.9); sh.used = r1(sh.used - freed); v.used = r1(v.used - freed); S.did(`Lowered the shadow copy limit on ${l}: (${c.name})`, `<p>The storage area may now use at most ${g2(max)}. Windows deleted the <b>oldest</b> snapshots until it fitted, which freed ${g2(freed)}.</p><p>This is the gentle way to win space back from shadow copies: the recent previous versions survive, only the old ones go.</p>`); }
          S.commit(); if (mm) mm.draw();
        }
      }, { label: 'Cancel' }]
    });
  }

  S.views.diskmgmt = {
    render(root) {
      const c = S.host('diskmgmt'), st = stor(c);
      root.innerHTML = con({
        app: 'diskmgmt', p: 'dk', title: DKT, tree: null, right: dkView('diskmgmt', c),
        tools: tb('back', 'back', 'Back', 'dk.m.refresh', true) + tb('fwd', 'fwd', 'Forward', 'dk.m.refresh', true) + '<span class="tsep"></span>' + tb('props', 'props', 'Properties', 'dk.m.props') + tb('help', 'help', 'Help', 'dk.window') + '<span class="tsep"></span>' + tb('refresh', 'refresh', 'Refresh', 'dk.m.refresh') + tb('rescan', IC.disk, 'Rescan Disks', 'dk.m.rescan'),
        status: `<span>${h(c.name)}</span><span>${st.disks.length} disk${st.disks.length === 1 ? '' : 's'} · ${Object.keys(st.vols).length} volume${Object.keys(st.vols).length === 1 ? '' : 's'}</span><span>Tip: right-click a disk, a volume or the black unallocated space</span>`
      });
      root.onclick = e => {
        const a = e.target.closest('[data-act]'); if (!a) return;
        const name = a.dataset.act;
        if (stdMenu(name, e, a, { app: 'diskmgmt', p: 'dk' })) return;
        if (name === 'm-action') return S.ctx(e, [{ label: 'Refresh', x: 'dk.m.refresh', onClick: () => S.render('diskmgmt') }, { label: 'Rescan Disks', x: 'dk.m.rescan', onClick: () => rescan('diskmgmt') }, { label: 'Create VHD', disabled: true }, { label: 'Attach VHD', disabled: true }, { sep: 1 }, { label: 'All Tasks', sub: dkMenu('diskmgmt', c, dkUI.pick) }, { sep: 1 }, { label: 'Help', onClick: () => S.explain('dk.window', true) }], a);
        if (name === 'help') return S.explain('dk.window', true);
        if (name === 'refresh') return S.render('diskmgmt');
        if (name === 'rescan') return rescan('diskmgmt');
        if (name === 'props') { const [k, v] = gk(dkUI.pick || ''); return k === 'v' ? volProps('diskmgmt', c, v, 0) : k === 'd' || k === 'u' ? diskProps('diskmgmt', c, +v) : S.alert(DKT, 'Select a disk or a volume first, then choose Properties.'); }
      };
      root.oncontextmenu = e => { e.stopPropagation(); e.preventDefault(); };
      dkWire(root, 'diskmgmt');
    },
    closed() { dkUI.pick = null; }
  };

  // ===========================================================================
  // 2. COMPUTER MANAGEMENT
  // ===========================================================================
  const CM = 'compmgmt', CMT = 'Computer Management', SFT = 'Shared Folders';
  const cmUI = { sel: 'root', open: { root: 1, sys: 1, sf: 1, stor: 1, sa: 1 }, pick: null, back: [], fwd: [] };
  const ai = (app, fallback) => S.APPS[app] ? S.app(app, 16) : fallback;
  // id: [label, icon, coach key, the program a link opens, what the real snap-in is for]
  const CMN = {
    sys: ['System Tools', IC.tool, 'cm.n.sys'], stor: ['Storage', IC.disk, 'cm.n.stor'], sa: ['Services and Applications', IC.tool, 'cm.n.sa'],
    ts: ['Task Scheduler', ai('taskschd', IC.tool), 'cm.n.ts', 'taskschd', 'Create and manage common tasks that this computer will carry out automatically at the times you specify.'],
    ev: ['Event Viewer', ai('eventvwr', IC.tool), 'cm.n.ev', 'eventvwr', 'View the events that Windows and its services have logged: errors, warnings, sign-ins and service starts and stops.'],
    sf: ['Shared Folders', IC.share, 'cm.n.sf'],
    shares: ['Shares', IC.share, 'cm.shares'], sess: ['Sessions', IC.user, 'cm.sessions'], files: ['Open Files', IC.file, 'cm.files'],
    lu: ['Local Users and Groups', IC.group, 'cm.n.lu', 'lusrmgr', 'Manage the user accounts and groups that exist only on this computer (not in the domain).'],
    perf: ['Performance', ai('perfmon', IC.tool), 'cm.n.perf', 'perfmon', 'Watch processor, memory, disk and network counters live, or collect them over time.'],
    dm: ['Device Manager', ai('devmgmt', IC.tool), 'cm.n.dm', 'devmgmt', 'See the hardware of this computer and its drivers.'],
    wsb: ['Windows Server Backup', ai('wbadmin', IC.backup), 'cm.n.wsb', 'wbadmin', 'Schedule backups of this server, run one now, or recover files, volumes and the system state.'],
    dk: ['Disk Management', ai('diskmgmt', IC.disk), 'cm.n.dk'],
    svc: ['Services', ai('services', IC.tool), 'cm.n.svc', 'services', 'Start, stop and configure the Windows services of this computer.'],
    wmi: ['WMI Control', IC.tool, 'cm.n.wmi'],
    dnsl: ['DNS', ai('dns', IC.tool), 'cm.n.dns', 'dns', 'Manage the DNS zones and records this domain controller answers for.'],
    dhcpl: ['DHCP', ai('dhcp', IC.tool), 'cm.n.dhcp', 'dhcp', 'Manage the scopes, leases and reservations this server hands out.'],
    iisl: ['Internet Information Services (IIS) Manager', ai('iis', IC.tool), 'cm.n.iis', 'iis', 'Manage the websites and application pools of this web server.']
  };
  // Which nodes this computer has. A domain controller has no local accounts; only servers have Windows Server Backup.
  function cmKids(c) {
    const srv = S.isServer(c), dc = c.parent === 'dc';
    return { root: ['sys', 'stor', 'sa'], sys: ['ts', 'ev', 'sf'].concat(dc ? [] : ['lu'], ['perf', 'dm']), sf: ['shares', 'sess', 'files'], stor: (srv ? ['wsb'] : []).concat('dk'), sa: (S.srvHas(c, 'Web-Server') ? ['iisl'] : []).concat(['svc', 'wmi'], dc ? ['dnsl'] : [], S.srvHas(c, 'DHCP') ? ['dhcpl'] : []) };
  }
  const cmParent = (c, id) => { const k = cmKids(c); return Object.keys(k).find(p => k[p].includes(id)) || null; };
  const cmHas = (c, id) => id === 'root' || !!cmParent(c, id);

  // ---- shares, sessions and open files ---------------------------------------
  const allShares = c => { const s = srvOf(c); return (s ? s.shares.concat(S.SRV.adminShares(c)) : [{ name: 'ADMIN$', path: 'C:\\Windows', desc: 'Remote Admin', admin: true }, { name: 'C$', path: 'C:\\', desc: 'Default share', admin: true }, { name: 'IPC$', path: '', desc: 'Remote IPC', admin: true }]).slice().sort((a, b) => a.name.localeCompare(b.name)); };
  // The NTFS permissions behind a share: the built-in department shares get theirs from File Explorer's list, a share you made carries its own.
  const aclOf = x => x.key && S.fsShares && S.fsShares[x.key] ? S.fsShares[x.key].acl : (x.acl || []);
  const flatFiles = (t, base) => Object.keys(t || {}).reduce((a, k) => t[k] && typeof t[k] === 'object' ? a.concat(flatFiles(t[k], base + '\\' + k)) : a.concat(base + '\\' + k), []);
  const serverUp = c => !S.svc || S.svc.state(c, 'LanmanServer') === 'Running';
  const closed = {};               // computer id -> the sessions and files you closed (people reconnect by themselves; the list is forgotten when the console closes)
  const cl = c => closed[c.id] || (closed[c.id] = { sess: {}, files: {} });
  const hms = secs => [Math.floor(secs / 3600), Math.floor(secs / 60) % 60, secs % 60].map(n => String(n).padStart(2, '0')).join(':');
  // Who is connected to this server right now, and which files they hold open. Worked out from who is at work
  // (PC switched on and on the network) and which shares their AD groups let them into, so it is the same every time you look.
  function sessions(c) {
    const s = srvOf(c); if (!s || !c.online || !serverUp(c)) return [];
    const gone = cl(c), out = [];
    S.all('computer').filter(p => !S.isServer(p) && p.online && !p.issues.dhcp && p.user).forEach(p => {
      const u = S.obj(p.user); if (!u || !u.enabled || gone.sess[u.sam]) return;
      const files = [];
      s.shares.forEach(x => {
        const key = x.key || x.name, hv = hash(u.sam + '|' + x.name);
        if (x.sys) return;
        if (key === 'Home$') { if (hv % 2) files.push({ path: x.path + '\\' + u.sam + '\\Documents\\Notes.docx', mode: 'Write+Read', share: x.name }); return; }
        const mine = aclOf(x).filter(a => inGrp(a[0], u));
        if (!mine.length || !(hv % 3)) return;
        const pool = flatFiles(((S.fsShares || {})[key] || {}).tree, x.path);
        files.push({ path: pool.length ? pool[hv % pool.length] : x.path + '\\', mode: mine.some(a => a[1] !== 'R') && hv % 2 ? 'Write+Read' : 'Read', share: x.name });
      });
      const open = files.filter(f => !gone.files[u.sam + '|' + f.path]);
      const logon = s.shares.some(x => x.sys) && hash(u.sam + c.name) % 2;                  // a connection to SYSVOL or print$ with nothing held open
      if (!open.length && !files.length && !logon) return;
      out.push({ sam: u.sam, user: u, pc: p, files: open, secs: 240 + hash(u.sam + c.name) % 21000, idle: hash(c.name + u.sam) % 900 });
    });
    return out.sort((a, b) => a.sam.localeCompare(b.sam));
  }
  const openFiles = c => sessions(c).reduce((a, x) => a.concat(x.files.map(f => Object.assign({ sam: x.sam, id: x.sam + '|' + f.path }, f))), []);
  const groupItems = () => S.all('group').map(g => ({ id: g.id, label: g.name, sub: g.desc || '', icon: S.ic('group') })).sort((a, b) => a.label.localeCompare(b.label));
  const aclRows = (acl, edit) => acl.map((a, i) => `<div class="sf-aclrow">${S.obj(a[0]) ? IC.group : IC.user}<span>${h(S.SRV.who(a[0]))}</span>${edit ? `<select data-lv="${i}">${['R', 'M', 'F'].map(k => `<option value="${k}" ${a[1] === k ? 'selected' : ''}>${LVL[k]}</option>`).join('')}</select><button class="btn sf-x" data-rm="${i}" title="Remove">✕</button>` : `<em>${LVL[a[1]]}</em>`}</div>`).join('');

  function newShare(c) {
    const s = srvOf(c), T = 'Create A Shared Folder Wizard', EV = S.SRV.EVERYONE, AD = S.SRV.ADMINS;
    if (!s) return S.alert(SFT, `Publishing folders from a staff PC is against Brightwave policy: files that matter live on the file server, where they are backed up.<br><br>Create shares on <b>BW-FS01</b> — connect this console to it, or sign in with Remote Desktop.`, null, 'warn');
    if (!serverUp(c)) return bad(SFT, 'The Server service is not started.');
    const dvol = s.vols.D ? 'D' : 'C';
    wizard({
      title: T, width: 560, d: { path: '', name: '', desc: '', preset: 'custom', acl: [] },
      pages: [
        { title: 'Welcome to the Create A Shared Folder Wizard', x: 'cm.w.welcome', body: () => `<p>This wizard helps you share a folder so that it can be viewed and accessed by other people on the network.</p><p>The Windows firewall will be configured to allow this folder to be shared with other computers on the network.</p><p>To continue, click Next.</p>` },
        {
          title: 'Folder Path', sub: 'Specify the path to the folder you want to share.', x: 'cm.w.path',
          body: d => `${kvs([['Computer name:', h(c.name)]])}<p>Type the path to the folder you want to share, or click Browse to pick the folder or add a new folder.</p>${text('path', d.path, 'Folder path:', 'cm.w.path', `placeholder="${dvol}:\\Shares\\Marketing"`)}<p class="note">Example: ${dvol}:\\Shares\\Marketing &nbsp; — if the folder does not exist yet, the wizard creates it.</p>`,
          check: d => {
            const p = String(d.path || '').trim().replace(/[\\\s]+$/, '');
            if (!/^[A-Za-z]:\\[^<>:"|?*]+$/.test(p)) return 'The folder path is not valid. Type a full path that starts with a drive letter, for example <b>' + dvol + ':\\Shares\\Marketing</b>.';
            if (!s.vols[p[0].toUpperCase()]) return `The system cannot find the drive specified. <b>${h(c.name)}</b> has no ${h(p[0].toUpperCase())}: volume.`;
            d.path = p[0].toUpperCase() + p.slice(1);
            if (!d.name) d.name = d.path.split('\\').pop();
            return '';
          }
        },
        {
          title: 'Name, Description, and Settings', sub: 'Specify how people see and use this share over the network.', x: 'cm.w.name',
          body: d => `${text('name', d.name, 'Share name:', 'cm.w.name')}${kvs([['Share path:', '\\\\' + h(c.name) + '\\' + h(d.name || '…')]])}${text('desc', d.desc, 'Description:', 'cm.w.name')}<label data-x="cm.w.offline">Offline setting:<span class="inline"><input type="text" value="Selected files and programs available offline" disabled><button class="btn" disabled>Change…</button></span></label>`,
          check: d => { d.name = String(d.name || '').trim(); return d.name ? '' : 'Type a share name.'; }
        },
        {
          title: 'Shared Folder Permissions', sub: 'Permissions let you control who can see the folder and the level of access they have.', x: 'cm.w.perms', last: 'Finish',
          body: d => `<p>Set the kind of permissions you want for the shared folder.</p>${radio('preset', 'ro', d.preset, 'All users have read-only access', 'cm.w.perms')}${radio('preset', 'admro', d.preset, 'Administrators have full access; other users have read-only access', 'cm.w.perms')}${radio('preset', 'admonly', d.preset, 'Administrators have full access; other users have no access', 'cm.w.perms')}${radio('preset', 'custom', d.preset, 'Customize permissions', 'cm.w.perms')}
            <fieldset class="${d.preset === 'custom' ? '' : 'sf-dim'}" data-x="cm.w.ntfs"><legend>Custom: the AD groups that may use the folder</legend><div class="sf-box sf-acl">${aclRows(d.acl, d.preset === 'custom') || '<span class="muted">No group has been given access yet.</span>'}</div><p class="sf-btns"><button class="btn" id="ns-add" ${d.preset === 'custom' ? '' : 'disabled'}>Add…</button></p>
            <p class="note">Share permissions are set to Everyone — Full Control and the groups above get their rights as NTFS permissions on the folder: the Brightwave standard.</p></fieldset>`,
          wire: (m, d, redraw) => {
            m.$$('[name=preset]').forEach(r => r.onchange = redraw);
            m.$('#ns-add').onclick = () => S.pick({ title: 'Select Users, Computers, Service Accounts, or Groups', types: 'Groups', items: groupItems().filter(g => !d.acl.some(a => a[0] === g.id)), onPick: ids => { ids.forEach(id => d.acl.push([id, 'M'])); redraw(); } });
            m.$$('[data-lv]').forEach(x => x.onchange = () => { d.acl[+x.dataset.lv][1] = x.value; });
            m.$$('[data-rm]').forEach(x => x.onclick = () => { d.acl.splice(+x.dataset.rm, 1); redraw(); });
          },
          check: d => d.preset === 'custom' && !d.acl.length ? 'No group has been given access to the folder, so nobody except the administrators could open it.<br><br>Click <b>Add…</b> and pick the AD group this share is for, or choose one of the other options.' : ''
        }],
      finish: d => {
        const P = { ro: [[[EV, 'R']], [['g-all', 'R']]], admro: [[[AD, 'F'], [EV, 'R']], [['g-all', 'R']]], admonly: [[[AD, 'F']], []], custom: [[[EV, 'F']], d.acl] }[d.preset];
        if (!ok(T, S.srvAct.shareAdd(c, { name: d.name, path: d.path, desc: d.desc, perms: P[0], acl: P[1].filter(a => S.obj(a[0])).map(a => a.slice()) }))) return false;
        cmUI.pick = 'sh:' + d.name;
        S.toast(`Sharing was successful: <b>\\\\${h(c.name)}\\${h(d.name)}</b>`, 'ok', SFT);
      }
    });
  }
  function stopShare(c, name) {
    const x = allShares(c).find(v => v.name === name); if (!x) return;
    if (x.admin) return S.alert(SFT, `This share was created for administrative purposes only. The share will reappear when the Server service is stopped and restarted or the computer is rebooted.<br><br><b>${h(name)}</b> was left as it is.`, null, 'warn');
    const n = openFiles(c).filter(f => f.share === name).length;
    S.confirm(SFT, `Are you sure you wish to stop sharing <b>${h(name)}</b>?${n ? `<br><br>There ${n === 1 ? 'is 1 file' : 'are ' + n + ' files'} open by users connected to ${h(name)}. If you stop sharing ${h(name)}, the files will close, which may cause these users to lose data.` : ''}`, () => { if (ok(SFT, S.srvAct.shareDel(c, name))) cmUI.pick = null; });
  }
  function shareProps(c, name) {
    const s = srvOf(c), x = s && s.shares.find(v => v.name === name), T = name + ' Properties';
    if (!x) { const a = allShares(c).find(v => v.name === name); return a && S.modal({ title: T, width: 400, body: `<div class="frm" data-x="cm.share.admin">${kvs([['Share name:', h(a.name)], ['Folder path:', h(a.path)], ['Description:', h(a.desc)]])}<p>${S.ic('info')} This has been shared for administrative purposes. The share permissions and file security cannot be set.</p></div>` }); }
    const d = { desc: x.desc, limit: x.max ? 'n' : 'max', max: x.max || 10, cache: x.cache, abe: !!x.abe, perms: x.perms.map(p => p.slice()), acl: (x.acl || []).map(a => a.slice()) };
    const fixed = !!(x.key || x.sys), ro = x.sys ? 'disabled' : '';
    let pick = 0, touched = false;
    const CACHE = { manual: 'Only the files and programs that users specify are available offline', none: 'No files or programs from the shared folder are available offline', auto: 'All files and programs that users open from the shared folder are automatically available offline' };
    const m = tabDlg(T, [
      ['General', 'cm.p.general', () => `${kvs([['Share name:', h(x.name)], ['Folder path:', h(x.path)]])}<label data-x="cm.p.desc">Description:<input type="text" data-f="desc" value="${h(d.desc)}" ${ro}></label>
        <fieldset data-x="cm.p.limit"><legend>User limit</legend><label class="ck"><input type="radio" name="limit" data-f="limit" value="max" ${d.limit === 'max' ? 'checked' : ''} ${ro}><span>Maximum allowed</span></label><label class="ck"><input type="radio" name="limit" data-f="limit" value="n" ${d.limit === 'n' ? 'checked' : ''} ${ro}><span>Allow this number of users: <input type="text" class="sf-num" data-f="max" value="${h(d.max)}" ${ro}></span></label></fieldset>
        <p data-x="cm.p.offline">To modify how people use the content while offline, click Offline Settings. &nbsp; <button class="btn" id="sp-off" ${ro}>Offline Settings…</button></p>
        <label class="ck" data-x="cm.p.abe"><input type="checkbox" data-f="abe" ${d.abe ? 'checked' : ''} ${ro}><span>Enable access-based enumeration</span></label>`],
      ['Share Permissions', 'cm.p.shareperms', () => {
        const p = d.perms[pick] || d.perms[0], lv = p ? p[1] : '';
        return `<p>Group or user names:</p><div class="sf-box sf-pr">${d.perms.map((q, i) => `<div data-pr="${i}" class="${q === p ? 'sel' : ''}">${S.obj(q[0]) || q[0] !== S.SRV.EVERYONE ? IC.group : IC.user} ${h(S.SRV.who(q[0]))}</div>`).join('') || '&nbsp;'}</div><p class="sf-btns"><button class="btn" id="sp-add" ${ro}>Add…</button><button class="btn" id="sp-rm" ${ro || (p ? '' : 'disabled')}>Remove</button></p>
          <table class="sf-perm"><thead><tr><th>Permissions for ${h(p ? S.SRV.who(p[0]) : '')}</th><th>Allow</th><th>Deny</th></tr></thead><tbody>${[['F', 'Full Control', lv === 'F'], ['C', 'Change', lv === 'F' || lv === 'C'], ['R', 'Read', !!lv]].map(r => `<tr><td>${r[1]}</td><td><input type="checkbox" data-pk="${r[0]}" ${r[2] ? 'checked' : ''} ${ro || (p ? '' : 'disabled')}></td><td><input type="checkbox" disabled></td></tr>`).join('')}</tbody></table>`;
      }],
      ['Security', 'cm.p.security', () => `<p>Object name: &nbsp; ${h(x.path)}</p><p>Group or user names (NTFS permissions on the folder):</p><div class="sf-box sf-acl"><div class="sf-aclrow">${IC.user}<span>SYSTEM</span><em>Full control</em></div><div class="sf-aclrow">${IC.group}<span>Administrators (${h(c.name)}\\Administrators)</span><em>Full control</em></div>${x.key === 'Home$' ? `<div class="sf-aclrow">${IC.user}<span>CREATOR OWNER — each person on their own folder</span><em>Modify</em></div>` : x.sys ? `<div class="sf-aclrow">${IC.group}<span>Authenticated Users</span><em>Read</em></div>` : aclRows(fixed ? aclOf(x) : d.acl, !fixed)}</div>
        ${fixed ? `<p class="note" data-x="cm.p.ntfs.fixed">${x.sys ? 'This folder belongs to Windows. Its permissions are not changed by hand.' : 'Access to this share is given through the AD group' + (aclOf(x).length === 1 ? '' : 's') + ' above. To let somebody in, add them to the group in Active Directory — the folder itself is not touched.'}</p>` : `<p class="sf-btns"><button class="btn" id="sp-gadd">Add…</button></p>`}`]
    ], {
      width: 460, d, cls: 'sf-props',
      apply: () => {
        if (x.sys) return;
        const patch = { desc: String(d.desc || '').trim(), max: d.limit === 'n' ? Math.max(1, Math.round(+d.max) || 1) : 0, cache: d.cache, abe: !!d.abe, perms: d.perms };
        if (!fixed) patch.acl = d.acl;
        if (touched) S.did(`Changed the permissions of \\\\${c.name}\\${name}`, '<p>Two locks protect a share. The <b>share permissions</b> are checked first, the <b>NTFS permissions</b> of the folder second, and the <b>stricter of the two wins</b>. That is why most companies leave the share at Everyone — Full Control and do all the real work with NTFS and AD groups: one place to look when access is wrong.</p>');
        return ok(T, S.srvAct.shareSet(c, name, patch));
      },
      wire: mm => {
        const on = (id, fn) => { const b = mm.$('#' + id); if (b) b.onclick = fn; };
        on('sp-off', () => { const o = S.modal({ title: 'Offline Settings', width: 470, body: `<div class="frm" data-x="cm.p.offline"><p>You can choose which files and programs, if any, are available to users who are offline.</p>${Object.keys(CACHE).map(k => `<label class="ck"><input type="radio" name="oc" value="${k}" ${d.cache === k ? 'checked' : ''}><span>${CACHE[k]}</span></label>`).join('')}</div>`, buttons: [{ label: 'OK', primary: true, onClick: () => { d.cache = o.$('[name=oc]:checked').value; } }, { label: 'Cancel' }] }); });
        mm.$$('[data-pr]').forEach(r => r.onclick = () => { pick = +r.dataset.pr; mm.draw(); });
        on('sp-add', () => S.pick({ title: 'Select Users, Computers, Service Accounts, or Groups', types: 'Users, Groups, or Built-in security principals', items: [{ id: S.SRV.EVERYONE, label: 'Everyone', sub: 'Built-in' }, { id: S.SRV.AUTH, label: 'Authenticated Users', sub: 'Built-in' }, { id: S.SRV.ADMINS, label: 'Administrators', sub: 'Built-in (this server)' }].concat(groupItems()).filter(i => !d.perms.some(p => p[0] === i.id)), onPick: ids => { ids.forEach(id => d.perms.push([id, 'R'])); pick = d.perms.length - 1; touched = true; mm.draw(); } }));
        on('sp-rm', () => { d.perms.splice(pick, 1); pick = 0; touched = true; mm.draw(); });
        mm.$$('[data-pk]').forEach(b => b.onchange = () => { const p = d.perms[pick]; if (!p) return; const k = b.dataset.pk; p[1] = k === 'F' ? (b.checked ? 'F' : 'C') : k === 'C' ? (b.checked ? 'C' : 'R') : 'R'; touched = true; mm.draw(); });
        on('sp-gadd', () => S.pick({ title: 'Select Users, Computers, Service Accounts, or Groups', types: 'Groups', items: groupItems().filter(g => !d.acl.some(a => a[0] === g.id)), onPick: ids => { ids.forEach(id => d.acl.push([id, 'M'])); touched = true; mm.draw(); } }));
        mm.$$('[data-lv]').forEach(b => b.onchange = () => { d.acl[+b.dataset.lv][1] = b.value; touched = true; });
        mm.$$('[data-rm]').forEach(b => b.onclick = () => { d.acl.splice(+b.dataset.rm, 1); touched = true; mm.draw(); });
      }
    });
    return m;
  }
  function closeSession(c, sam) {
    const list2 = sam ? [sam] : sessions(c).map(x => x.sam);
    if (!list2.length) return S.alert(SFT, 'There are no sessions to close.');
    S.confirm(SFT, sam ? 'Are you sure you want to close the session?' : 'Are you sure you wish to close all sessions?', () => {
      list2.forEach(k => { cl(c).sess[k] = 1; });
      S.did(sam ? `Closed the session of ${sam} on ${c.name}` : `Closed all sessions on ${c.name}`, '<p>The connection between that PC and the server was cut and every file it held open was closed. Anything the person had not saved yet may be lost, so phone them first.</p><p>Their PC reconnects by itself the next time it touches the share. You close a session to free a locked file, or to make somebody pick up a <b>new group membership</b> without signing out.</p>');
      cmUI.pick = null; S.render(CM);
    });
  }
  function closeFile(c, id) {
    const all = openFiles(c), list2 = id ? all.filter(f => f.id === id) : all;
    if (!list2.length) return S.alert(SFT, 'There are no open files to close.');
    S.confirm(SFT, id ? 'Are you sure you wish to close the open file?' : 'Are you sure you wish to close all resources?', () => {
      list2.forEach(f => { cl(c).files[f.id] = 1; });
      S.did(id ? `Closed an open file on ${c.name}` : `Closed all open files on ${c.name}`, `<p>The server dropped the lock on ${id ? '<b>' + h(list2[0].path.split('\\').pop()) + '</b>' : 'every open file'}. This is the fix for "the file is locked for editing by another user" when that user has gone home — but whatever they had not saved is gone.</p>`);
      cmUI.pick = null; S.render(CM);
    });
  }
  function wmiProps(c) {
    const f = S.isServer(c) ? S.srvFact(c) : null;
    tabDlg('WMI Control (' + local(CM) + ') Properties', [
      ['General', 'cm.n.wmi', () => `<p>${S.ic('info')} Successfully connected to: &lt;${h(local(CM) === 'Local' ? 'local computer' : c.name)}&gt;</p><div class="sf-box sf-sum">Processor: ${f ? h(f.cpuName) : 'Intel(R) Core(TM) i5-1345U'}<br>Operating system: ${h(f ? f.os : 'Microsoft ' + c.os)}<br>OS Version: ${h(S.osBuild(c))}<br>WMI version: ${h(S.osBuild(c))}<br>WMI location: C:\\Windows\\system32\\wbem</div>`],
      ['Backup/Restore', 'cm.n.wmi', () => `<p>The WMI repository is the database of everything WMI knows about this computer.</p><p class="sf-btns"><button class="btn" disabled>Back Up Now…</button><button class="btn" disabled>Restore Now…</button></p>`],
      ['Security', 'cm.n.wmi', () => `<p>Namespace navigation allows you to set namespace specific security.</p><div class="sf-box sf-sum">Root<br>&nbsp;&nbsp;CIMV2<br>&nbsp;&nbsp;DEFAULT<br>&nbsp;&nbsp;Microsoft<br>&nbsp;&nbsp;SECURITY<br>&nbsp;&nbsp;StandardCimv2<br>&nbsp;&nbsp;WMI</div>`],
      ['Advanced', 'cm.n.wmi', () => kvs([['Default namespace for scripting:', 'root\\cimv2']])]
    ], { width: 420 });
  }

  function cmTree(c) {
    const kids = cmKids(c), out = [`<div class="tn top ${cmUI.sel === 'root' ? 'sel' : ''}" data-act="sel" data-id="root" data-x="cm.root"><span class="tw"></span><span class="ti">${S.app(CM, 16)}</span>Computer Management (${h(local(CM))})</div>`];
    (function walk(id, depth) { (kids[id] || []).forEach(k => { const n = CMN[k]; out.push(node(cmUI, k, depth, n[1], n[0], n[2], !!kids[k])); if (kids[k] && cmUI.open[k]) walk(k, depth + 1); }); })('root', 1);
    return out.join('');
  }
  function cmRight(c) {
    const sel = cmUI.sel, kids = cmKids(c), s = srvOf(c);
    const nrow = k => tr(cmUI, k, CMN[k][2], CMN[k][1], [h(CMN[k][0])]);
    if (kids[sel]) return list(CM, [['Name', 'cm.col.name']], kids[sel].map(nrow));
    const down = S.isServer(c) && !serverUp(c) ? 'The Server service is not started. Start it in Services to see and manage shared folders.' : undefined;
    if (sel === 'shares') {
      const ses = sessions(c), files = openFiles(c);
      return list(CM, [['Share Name', 'cm.col.sharename'], ['Folder Path', 'cm.col.path'], ['Type', 'cm.col.type'], ['# Client Connections', 'cm.col.conn'], ['Description', 'cm.col.desc']],
        down ? [] : allShares(c).map(x => tr(cmUI, 'sh:' + x.name, x.admin ? 'cm.share.admin' : x.sys ? 'cm.share.sys' : x.name.endsWith('$') ? 'cm.share.hidden' : 'cm.share', IC.share, [h(x.name), h(x.path), 'Windows', String(x.sys ? ses.filter(v => !v.files.length).length : x.admin ? 0 : new Set(files.filter(f => f.share === x.name).map(f => f.sam)).size), h(x.desc || '')])), down);
    }
    if (sel === 'sess') return list(CM, [['User', 'cm.col.user'], ['Computer', 'cm.col.computer'], ['Type', 'cm.col.type'], ['# Open Files', 'cm.col.openfiles'], ['Connected Time', 'cm.col.time'], ['Idle Time', 'cm.col.idle'], ['Guest', 'cm.col.guest']],
      sessions(c).map(x => tr(cmUI, 'se:' + x.sam, 'cm.session', IC.user, [h(x.sam), h(x.pc.ip), 'Windows', String(x.files.length), hms(x.secs), hms(x.idle), 'No'])), down || (s ? 'There are no items to show in this view.' : 'Nobody is connected to this computer over the network.'));
    if (sel === 'files') return list(CM, [['Open File', 'cm.col.file'], ['Accessed By', 'cm.col.by'], ['Type', 'cm.col.type'], ['# Locks', 'cm.col.locks'], ['Open Mode', 'cm.col.mode']],
      openFiles(c).map(f => tr(cmUI, 'fi:' + f.id, 'cm.file', IC.file, [h(f.path), h(f.sam), 'Windows', '0', f.mode])), down);
    if (sel === 'dk') return dkView(CM, c);
    if (sel === 'wmi') return `<div class="sf-link" data-x="cm.n.wmi"><div class="sf-link-i">${IC.tool}</div><div><h3>WMI Control (${h(local(CM))})</h3><p>Configures and controls the Windows Management Instrumentation (WMI) service.</p><p class="sf-btns"><button class="btn" data-act="wmi">Properties</button></p></div></div>`;
    const n = CMN[sel];
    return `<div class="sf-link" data-x="${n[2]}"><div class="sf-link-i">${n[1]}</div><div><h3>${h(n[0])}</h3><p>${h(n[4] || '')}</p><p class="note" data-x="cm.link">In the real console this snap-in is shown right here, inside Computer Management. In the simulator it opens in its own window — looking at the same computer.</p><p class="sf-btns"><button class="btn primary" data-act="open" data-id="${sel}" data-x="cm.open">Open ${h(n[0])}</button></p></div></div>`;
  }
  const isLink = id => !!(CMN[id] && CMN[id][3]);
  function cmMenu(c, id) {
    const [k, v] = gk(id || ''), refresh = { label: 'Refresh', onClick: () => S.render(CM) }, exp = { label: 'Export List…', x: 'cm.m.export', onClick: () => S.toast('The list was saved as a text file in your Documents folder.', '', CMT) }, help = { label: 'Help', onClick: () => S.explain('cm.window', true) };
    if (id === 'root') return [{ label: 'Connect to another computer…', x: 'cm.connect', onClick: () => connect(CM, 'cm.connect') }, { label: 'All Tasks', disabled: true }, { sep: 1 }, exp, { sep: 1 }, { label: 'Properties', disabled: true }, help];
    if (id === 'shares' || id === 'sf') return [{ label: 'New Share…', x: 'cm.m.newshare', onClick: () => newShare(c) }, { sep: 1 }, refresh, exp, { sep: 1 }, help];
    if (k === 'sh') { const x = allShares(c).find(z => z.name === v) || {}; return [{ label: 'Open', x: 'cm.m.open', disabled: !!x.admin || !S.fxShow, onClick: () => S.fxShow('\\\\' + c.name + '\\' + v) }, { label: 'Stop Sharing', x: 'cm.m.stop', onClick: () => stopShare(c, v) }, { sep: 1 }, { label: 'All Tasks', disabled: true }, refresh, { sep: 1 }, { label: 'Properties', bold: true, x: 'cm.m.props', onClick: () => shareProps(c, v) }, help]; }
    if (id === 'sess') return [{ label: 'Disconnect All Sessions', x: 'cm.m.closeall', onClick: () => closeSession(c, null) }, { sep: 1 }, refresh, exp, { sep: 1 }, help];
    if (k === 'se') return [{ label: 'Close Session', x: 'cm.m.closesess', onClick: () => closeSession(c, v) }, { sep: 1 }, refresh, help];
    if (id === 'files') return [{ label: 'Disconnect All Open Files', x: 'cm.m.closefiles', onClick: () => closeFile(c, null) }, { sep: 1 }, refresh, exp, { sep: 1 }, help];
    if (k === 'fi') return [{ label: 'Close Open File', x: 'cm.m.closefile', onClick: () => closeFile(c, v) }, { sep: 1 }, refresh, help];
    if (id === 'dk') return [refresh, { label: 'Rescan Disks', x: 'dk.m.rescan', onClick: () => rescan(CM) }, { sep: 1 }, help];
    if (id === 'wmi') return [{ label: 'Properties', bold: true, onClick: () => wmiProps(c) }, help];
    if (isLink(id)) return [{ label: 'Open ' + CMN[id][0], bold: true, x: 'cm.open', onClick: () => openTool(CMN[id][3], CM) }, { sep: 1 }, help];
    return [refresh, help];
  }
  function cmOpen(c, id) {
    const [k, v] = gk(id);
    if (k === 'sh') return shareProps(c, v);
    if (k === 'se' || k === 'fi') return;
    if (id === 'wmi' && cmUI.sel === 'wmi') return wmiProps(c);
    if (!cmHas(c, id)) return;
    if (isLink(id) && cmUI.sel === id) return openTool(CMN[id][3], CM);
    go(cmUI, id); cmUI.open[id] = 1; const p = cmParent(c, id); if (p) cmUI.open[p] = 1; S.render(CM);
  }
  function cmAct(c, name, id, e, el) {
    if (stdMenu(name, e, el, { app: CM, p: 'cm' })) return;
    const t = cmUI.pick || cmUI.sel;
    if (name === 'm-action') return S.ctx(e, cmMenu(c, t), el);
    if (name === 'help') return S.explain('cm.window', true);
    if (name === 'open') return openTool(CMN[id][3], CM);
    if (name === 'wmi') return wmiProps(c);
    if (name === 'newshare') return newShare(c);
    if (name === 'connect') return connect(CM, 'cm.connect');
    if (name === 'props') { const [k, v] = gk(t); return k === 'sh' ? shareProps(c, v) : t === 'wmi' ? wmiProps(c) : t === 'dk' && dkUI.pick && gk(dkUI.pick)[0] === 'v' ? volProps(CM, c, gk(dkUI.pick)[1], 0) : S.alert(CMT, 'Select a share (or a volume in Disk Management) first, then choose Properties.'); }
    if (name === 'sel') { go(cmUI, id); cmUI.open[id] = 1; }
    else if (name === 'tog') cmUI.open[id] = !cmUI.open[id];
    else if (name === 'back') step(cmUI, cmUI.back, cmUI.fwd);
    else if (name === 'fwd') step(cmUI, cmUI.fwd, cmUI.back);
    else if (name === 'up') go(cmUI, cmParent(c, cmUI.sel) || 'root');
    S.render(CM);
  }
  S.views.compmgmt = {
    render(root) {
      const c = S.host(CM);
      if (!cmHas(c, cmUI.sel)) { cmUI.sel = 'root'; cmUI.pick = null; }
      const sel = cmUI.sel, n = sel === 'shares' ? allShares(c).length : sel === 'sess' ? sessions(c).length : sel === 'files' ? openFiles(c).length : 0;
      root.innerHTML = con({
        app: CM, p: 'cm', title: CMT, tree: cmTree(c), right: cmRight(c),
        tools: tb('back', 'back', 'Back', 'cm.tb.back', !cmUI.back.length) + tb('fwd', 'fwd', 'Forward', 'cm.tb.back', !cmUI.fwd.length) + tb('up', 'up', 'Up one level', 'cm.tb.up', sel === 'root') + '<span class="tsep"></span>' +
          tb('props', 'props', 'Properties', 'cm.tb.props') + tb('refresh', 'refresh', 'Refresh', 'cm.tb.refresh') + tb('help', 'help', 'Help', 'cm.window') + '<span class="tsep"></span>' +
          tb('newshare', over(S.ic('folder'), '<path d="M12 9.5v5M9.5 12h5" stroke="#1d8a3a" stroke-width="1.8" stroke-linecap="round"/>'), 'New Share…', 'cm.m.newshare', !['sf', 'shares'].includes(sel)) + tb('connect', 'computer', 'Connect to another computer…', 'cm.connect'),
        status: `<span>${h(c.name)}</span><span>${n ? n + ' item' + (n === 1 ? '' : 's') : ''}</span><span>${sel === 'shares' ? 'Tip: right-click Shares for New Share · double-click a share for its Properties' : sel === 'dk' ? 'Tip: right-click a disk, a volume or the unallocated space' : ''}</span>`
      });
      root.onclick = e => { const a = e.target.closest('[data-act]'); if (a) return cmAct(c, a.dataset.act, a.dataset.id, e, a); pickRow(cmUI, root, e); };
      root.ondblclick = e => { if (e.target.closest('.dk')) return; const r = e.target.closest('tr[data-id]'), tn = e.target.closest('.tn[data-id]'); if (r) cmOpen(c, r.dataset.id); else if (tn && isLink(tn.dataset.id)) openTool(CMN[tn.dataset.id][3], CM); };
      root.oncontextmenu = e => {
        e.stopPropagation(); e.preventDefault();
        const r = pickRow(cmUI, root, e), tn = e.target.closest('.tn[data-id]');
        if (r) S.ctx(e, cmMenu(c, r.dataset.id)); else if (tn) S.ctx(e, cmMenu(c, tn.dataset.id)); else if (e.target.closest('.mmc-list')) S.ctx(e, cmMenu(c, cmUI.sel));
      };
      if (sel === 'dk') dkWire(root, CM);
    },
    closed() { Object.keys(closed).forEach(k => delete closed[k]); cmUI.pick = null; }
  };

  // ===========================================================================
  // 3. FILE SERVER RESOURCE MANAGER
  // ===========================================================================
  const FS = 'fsrm', FST = 'File Server Resource Manager';
  const fsUI = { sel: 'q', open: { root: 1, qm: 1, fsm: 1 }, pick: null, back: [], fwd: [] };
  let fsLocal = false, fsTimer = null;            // fsLocal: you chose "Local computer" yourself, so do not reconnect to the file server
  const lim = n => n >= 1024 ? r1(n / 1024) + ' TB' : n >= 1 ? r1(n) + ' GB' : Math.round(n * MB) + ' MB';
  const ago = d => new Date(Date.now() - d * DAY).toISOString();
  // The templates and file groups FSRM ships with (name, limit in GB, hard?)
  const QTPL = [['100 MB Limit', 0.09765625, 1], ['200 MB Limit Reports to User', 0.1953125, 1], ['200 MB Limit with 50 MB Extension', 0.1953125, 1], ['250 MB Extended Limit', 0.244140625, 1], ['2 GB Limit', 2, 1], ['5 GB Limit', 5, 1], ['10 GB Limit', 10, 1], ['Monitor 200 GB Volume Usage', 200, 0], ['Monitor 500 MB Share', 0.48828125, 0], ['Monitor 3 TB Volume Usage', 3072, 0], ['Monitor 5 TB Volume Usage', 5120, 0], ['Monitor 10 TB Volume Usage', 10240, 0], ['BW Department Share 100 GB', 100, 0]];
  const FGROUPS = [['Audio and Video Files', '*.aac, *.aif, *.asf, *.avi, *.flac, *.m4a, *.m4v, *.mkv, *.mov, *.mp3, *.mp4, *.mpeg, *.wav, *.wma, *.wmv'], ['Backup Files', '*.bak, *.bck, *.bkf, *.old'], ['Compressed Files', '*.7z, *.cab, *.gz, *.iso, *.rar, *.tar, *.zip'], ['E-mail Files', '*.eml, *.msg, *.ost, *.pst'], ['Executable Files', '*.bat, *.cmd, *.com, *.dll, *.exe, *.js, *.msi, *.ps1, *.scr, *.vbs'], ['Image Files', '*.bmp, *.gif, *.jpeg, *.jpg, *.png, *.psd, *.raw, *.tif, *.tiff'], ['Office Files', '*.accdb, *.doc, *.docx, *.dotx, *.one, *.pdf, *.ppt, *.pptx, *.vsd, *.xls, *.xlsx'], ['System Files', '*.acm, *.dll, *.ocx, *.sys, *.vxd'], ['Temporary Files', '*.temp, *.tmp, ~*'], ['Text Files', '*.asc, *.text, *.txt'], ['Web Page Files', '*.asp, *.aspx, *.css, *.htm, *.html, *.php, *.xml']];
  const STPL = [['Block Audio and Video Files', 1, ['Audio and Video Files']], ['Block E-mail Files', 1, ['E-mail Files']], ['Block Executable Files', 1, ['Executable Files']], ['Block Image Files', 1, ['Image Files']], ['Monitor Executable and System Files', 0, ['Executable Files', 'System Files']]];
  const REPORTS = ['Duplicate Files', 'File Screening Audit', 'Files by File Group', 'Files by Owner', 'Files by Property', 'Folders by Property', 'Large Files', 'Least Recently Accessed Files', 'Most Recently Accessed Files', 'Quota Usage'];
  const FUSED = { 'D:\\SHARES\\FINANCE': 88.4, 'D:\\SHARES\\HR-CONFIDENTIAL': 12.1, 'D:\\SHARES\\SALES': 91.7, 'D:\\SHARES\\PUBLIC': 46.3, 'D:\\SHARES\\IT': 31.9, 'D:\\HOME': 34.4 };
  // FSRM's own settings for one server, created the first time the console looks at it.
  function fsr(c) {
    const p = PX(c); if (p.fsrm) return p.fsrm;
    const fs01 = c.id === 'c-fs01';
    return p.fsrm = {
      seq: 20, home: fs01 ? { ohaddad: { used: 4.7 } } : {},      // home: { sam: { limit, used } } — one person's own numbers under D:\Home (Omar's folder is nearly full)
      qtpl: QTPL.map(t => ({ name: t[0], limit: t[1], hard: !!t[2] })),
      quotas: !fs01 ? [] : [{ id: 1, path: 'D:\\Home', auto: true, tpl: '5 GB Limit', limit: 5, hard: true, desc: '' }, { id: 2, path: 'D:\\Shares\\Sales', tpl: 'BW Department Share 100 GB', limit: 100, hard: false, desc: 'Warn Sales and IT at 85%' }, { id: 3, path: 'D:\\Shares\\Finance', tpl: 'Monitor 200 GB Volume Usage', limit: 200, hard: false, desc: '' }, { id: 4, path: 'D:\\Shares\\Public', tpl: 'BW Department Share 100 GB', limit: 100, hard: false, desc: '' }],
      stpl: STPL.map(t => ({ name: t[0], active: !!t[1], groups: t[2].slice() })),
      groups: FGROUPS.map(g => ({ name: g[0], inc: g[1], exc: '' })),
      screens: !fs01 ? [] : [{ id: 5, path: 'D:\\Shares\\Public', tpl: 'Block Audio and Video Files', active: true, groups: ['Audio and Video Files'] }, { id: 6, path: 'D:\\Home', tpl: 'Block Executable Files', active: true, groups: ['Executable Files'] }],
      reports: !fs01 ? [] : [{ id: 7, name: 'Monthly storage review', vols: ['D:\\'], kinds: ['Quota Usage', 'Large Files', 'Files by Owner'], sched: 'Monthly, on day 1 at 06:00', last: ago(11) }],
      opts: { smtp: 'smtp.' + S.MAIL, to: 'it-alerts@' + S.MAIL, from: 'fsrm@' + S.MAIL, audit: true }
    };
  }
  const homeUsers = () => S.all('user').filter(u => u.parent && u.parent.startsWith('bw-') && u.parent !== 'bw-svc').sort((a, b) => a.sam.localeCompare(b.sam));
  function homeOf(c, sam) {
    const f = fsr(c), q = f.quotas.find(x => x.auto && /^D:\\Home$/i.test(x.path)), o = f.home[sam] || {};
    return { limit: o.limit != null ? o.limit : q ? q.limit : 5, used: o.used != null ? o.used : r1(0.3 + (hash(sam + 'home') % 44) / 10), hard: q ? q.hard : true };
  }
  // For the other tools (File Explorer, tickets): how full is somebody's home folder on the file server?
  S.fsrmHome = function (sam) { const c = S.obj('c-fs01'); if (!c || !S.srvHas(c, 'FS-Resource-Manager')) return null; const o = homeOf(c, sam); return { limit: o.limit, used: o.used, pct: Math.round(o.used / o.limit * 100), full: o.hard && o.used >= o.limit }; };
  function usedOf(c, path) {
    const p = path.replace(/\\+$/, '').toUpperCase(), s = srvOf(c);
    if (/^[A-Z]:$/.test(p)) return s && s.vols[p[0]] ? s.vols[p[0]].used : 0;
    if (c.id === 'c-fs01') { if (FUSED[p] != null) return FUSED[p]; const hm = /^D:\\HOME\\([^\\]+)$/.exec(p); if (hm) return homeOf(c, hm[1].toLowerCase()).used; }
    return r1(0.2 + (hash(p) % 60) / 10);
  }
  function quotaRows(c) {
    const f = fsr(c), rows = [], tl = n => (f.qtpl.find(t => t.name === n) || {});
    f.quotas.forEach(q => {
      if (q.auto) {
        rows.push({ id: 'q:' + q.id, q, path: q.path + '\\*', auto: true, limit: q.limit, hard: q.hard, tpl: q.tpl, desc: q.desc, off: q.off, match: true });
        if (c.id === 'c-fs01' && /^D:\\Home$/i.test(q.path)) homeUsers().forEach(u => { const o = homeOf(c, u.sam); rows.push({ id: 'h:' + u.sam, path: q.path + '\\' + u.sam, limit: o.limit, hard: q.hard, tpl: q.tpl, used: o.used, home: u.sam, match: o.limit === q.limit, off: q.off, desc: u.display }); });
      } else rows.push({ id: 'q:' + q.id, q, path: q.path, limit: q.limit, hard: q.hard, tpl: q.tpl, used: usedOf(c, q.path), desc: q.desc, off: q.off, match: tl(q.tpl).limit === q.limit && tl(q.tpl).hard === q.hard });
    });
    rows.forEach(r => { r.pct = r.used == null ? null : Math.round(r.used / r.limit * 100); });
    return rows;
  }
  const pathOk = (c, p) => /^[A-Za-z]:\\/.test(p) && !!(srvOf(c) && srvOf(c).vols[p[0].toUpperCase()]);
  const limFields = (limit, hard, ro) => { const big = limit >= 1024, small = limit < 1; return `<fieldset data-x="fsrm.d.limit"><legend>Space limit</legend><label>Limit:<span class="inline"><input type="text" id="q-lim" value="${big ? r1(limit / 1024) : small ? Math.round(limit * MB) : r1(limit)}" ${ro}><select id="q-unit" ${ro}>${['MB', 'GB', 'TB'].map(u => `<option ${u === (big ? 'TB' : small ? 'MB' : 'GB') ? 'selected' : ''}>${u}</option>`).join('')}</select></span></label><label class="ck" data-x="fsrm.d.hard"><input type="radio" name="q-hard" value="1" ${hard ? 'checked' : ''} ${ro}><span>Hard quota: Do not allow users to exceed limit</span></label><label class="ck" data-x="fsrm.d.hard"><input type="radio" name="q-hard" value="0" ${hard ? '' : 'checked'} ${ro}><span>Soft quota: Allow users to exceed limit (use for monitoring)</span></label></fieldset>`; };
  const limRead = m => { const n = +m.$('#q-lim').value, u = m.$('#q-unit').value; return n > 0 ? (u === 'TB' ? n * 1024 : u === 'MB' ? n / MB : n) : 0; };
  const TH = `<fieldset data-x="fsrm.d.thresholds"><legend>Notification thresholds</legend><div class="sf-grid"><table><thead><tr><th>Threshold</th><th>E-mail</th><th>Event Log</th><th>Command</th><th>Report</th></tr></thead><tbody><tr><td>Warning (85%)</td><td>✓</td><td></td><td></td><td></td></tr><tr><td>Warning (95%)</td><td>✓</td><td>✓</td><td></td><td></td></tr><tr><td>Limit (100%)</td><td>✓</td><td>✓</td><td></td><td></td></tr></tbody></table></div><p class="sf-btns"><button class="btn" disabled>Add…</button><button class="btn" disabled>Edit…</button><button class="btn" disabled>Remove</button></p></fieldset>`;
  function createQuota(c) {
    const f = fsr(c), T = 'Create Quota';
    const m = S.modal({
      title: T, width: 470,
      body: `<div class="frm"><label data-x="fsrm.d.path">Quota path:<span class="inline"><input type="text" id="q-path" placeholder="D:\\Shares\\Marketing" spellcheck="false"><button class="btn" disabled>Browse…</button></span></label>
        <label class="ck" data-x="fsrm.d.mode"><input type="radio" name="q-mode" value="one" checked><span>Create quota on path</span></label><label class="ck" data-x="fsrm.d.mode"><input type="radio" name="q-mode" value="auto"><span>Auto apply template and create quotas on existing and new subfolders</span></label>
        <fieldset><legend>Quota properties</legend><p>You can either use properties from a quota template or define custom quota properties.</p><label class="ck" data-x="fsrm.d.tpl"><input type="radio" checked><span>Derive properties from this quota template (recommended):</span></label><div class="sf-ind"><select id="q-tpl" data-x="fsrm.d.tpl">${f.qtpl.map(t => `<option ${t.name === '5 GB Limit' ? 'selected' : ''}>${h(t.name)}</option>`).join('')}</select></div><label class="ck"><input type="radio" disabled><span>Define custom quota properties</span></label></fieldset>
        <p>Summary of quota properties:</p><div class="sf-box sf-sum" id="q-sum" data-x="fsrm.d.summary"></div></div>`,
      buttons: [{
        label: 'Create', primary: true, onClick: () => {
          const path = m.$('#q-path').value.trim().replace(/\\+$/, ''), t = f.qtpl.find(x => x.name === m.$('#q-tpl').value) || f.qtpl[0], auto = m.$('[name=q-mode]:checked').value === 'auto';
          if (!pathOk(c, path) || path.length < 3) return bad(FST, 'The quota path is not valid. Type the full path of a folder on this server, for example <b>D:\\Shares\\Marketing</b>.');
          if (f.quotas.some(q => q.path.toLowerCase() === path.toLowerCase())) return bad(FST, 'A quota already exists on this path. Edit the existing quota instead.');
          const q = { id: f.seq++, path: path[0].toUpperCase() + path.slice(1), tpl: t.name, limit: t.limit, hard: t.hard, desc: '' }; if (auto) q.auto = true;
          f.quotas.push(q); fsUI.pick = 'q:' + q.id;
          S.did(`Created a ${t.hard ? 'hard' : 'soft'} quota of ${lim(t.limit)} on ${q.path}${auto ? '\\*' : ''}`, `<p>A <b>quota</b> in File Server Resource Manager limits how much a <b>folder</b> may hold, whoever saves the files. A <b>hard</b> quota refuses the save that would go over the limit; a <b>soft</b> quota only warns (e-mail, event log) and is used for monitoring.</p>${auto ? '<p><b>Auto apply</b> gives every existing and every future subfolder its own copy of the quota — exactly what home folders need: one limit per person, with nothing to remember when somebody new starts.</p>' : ''}`);
          S.commit();
        }
      }, { label: 'Cancel' }]
    });
    const sum = () => { const t = f.qtpl.find(x => x.name === m.$('#q-tpl').value) || f.qtpl[0], p = m.$('#q-path').value.trim() || '(path)'; m.$('#q-sum').innerHTML = `Quota: ${h(p)}${m.$('[name=q-mode]:checked').value === 'auto' ? '\\*' : ''}<br>&nbsp;&nbsp;Source template: ${h(t.name)}<br>&nbsp;&nbsp;Limit: ${lim(t.limit)} (${t.hard ? 'Hard' : 'Soft'})<br>&nbsp;&nbsp;Notification: 3<br>&nbsp;&nbsp;&nbsp;&nbsp;Warning(85%): Email<br>&nbsp;&nbsp;&nbsp;&nbsp;Warning(95%): Email, Event log<br>&nbsp;&nbsp;&nbsp;&nbsp;Limit(100%): Email, Event log`; };
    m.$('#q-tpl').onchange = m.$('#q-path').oninput = sum; m.$$('[name=q-mode]').forEach(r => r.onchange = sum); sum();
  }
  function editQuota(c, id) {
    const f = fsr(c), r = quotaRows(c).find(x => x.id === id); if (!r) return;
    const T = 'Quota Properties of ' + r.path;
    const m = S.modal({
      title: T, width: 470,
      body: `<div class="frm">${kvs([['Quota path:', h(r.path)], ['Copy properties from quota template:', h(r.tpl)], ...(r.used == null ? [] : [['Used now:', `${lim(r.used)} of ${lim(r.limit)} (${r.pct}%)`, 'fsrm.col.used']])])}<label>Description (optional):<input type="text" id="q-desc" value="${h(r.home ? '' : r.desc || '')}" ${r.home ? 'disabled' : ''}></label>${limFields(r.limit, r.hard, '')}${TH}<label class="ck" data-x="fsrm.a.disableq"><input type="checkbox" id="q-off" ${r.off ? 'checked' : ''} ${r.home ? 'disabled' : ''}><span>Disable quota</span></label></div>`,
      buttons: [{
        label: 'OK', primary: true, onClick: () => {
          const limit = limRead(m), hard = m.$('[name=q-hard]:checked').value === '1';
          if (!limit) return bad(FST, 'The space limit must be greater than zero.');
          if (r.home) { f.home[r.home] = Object.assign(f.home[r.home] || {}, { limit }); }
          else { Object.assign(r.q, { limit, hard, desc: m.$('#q-desc').value.trim(), off: m.$('#q-off').checked }); }
          const pct = r.used == null ? null : Math.round(r.used / limit * 100);
          S.did(`Changed the quota on ${r.path} to ${lim(limit)}`, `<p>The new limit applies at once: no restart, nobody is disconnected.${pct != null ? ` The folder now stands at <b>${pct}%</b>.` : ''}</p><p>Raising one person's limit is a quick fix. The better question is <i>why</i> the folder is full — a storage report (largest files, duplicates) often shows gigabytes nobody needs.</p>${r.home ? '<p>This quota was created by the auto-apply quota on D:\\Home. It no longer matches its template, which is fine: FSRM shows that in the <b>Match Template</b> column.</p>' : ''}`);
          S.commit();
        }
      }, { label: 'Cancel' }]
    });
  }
  function delQuota(c, id) {
    const f = fsr(c), [k, v] = gk(id);
    if (k === 'h') return bad(FST, 'This quota was created by the auto apply quota on the parent folder. Delete or change the auto apply quota <b>D:\\Home\\*</b> instead, or edit this quota to give this one person a different limit.');
    const q = f.quotas.find(x => x.id === +v); if (!q) return;
    S.confirm(FST, `Do you want to delete the selected quota?${q.auto ? '<br><br>The quotas it created on the existing subfolders are deleted with it.' : ''}`, () => { f.quotas = f.quotas.filter(x => x !== q); fsUI.pick = null; S.did(`Deleted the quota on ${q.path}`, '<p>The folder can now grow until the volume is full. Nothing that is stored in it changed.</p>'); S.commit(); });
  }
  function editQuotaTpl(c, name) {
    const f = fsr(c), t = name ? f.qtpl.find(x => x.name === name) : null, T = t ? 'Quota Template Properties for ' + t.name : 'Create Quota Template';
    const m = S.modal({
      title: T, width: 470, body: `<div class="frm" data-x="fsrm.qt.row"><fieldset><legend>Settings</legend><label>Template name:<input type="text" id="qt-name" value="${h(t ? t.name : '')}" ${t ? 'disabled' : ''}></label><label>Description (optional):<input type="text" value=""></label></fieldset>${limFields(t ? t.limit : 1, t ? t.hard : true, '')}${TH}</div>`,
      buttons: [{
        label: 'OK', primary: true, onClick: () => {
          const nm = m.$('#qt-name').value.trim(), limit = limRead(m), hard = m.$('[name=q-hard]:checked').value === '1';
          if (!nm) return bad(FST, 'Type a name for the template.');
          if (!limit) return bad(FST, 'The space limit must be greater than zero.');
          if (!t && f.qtpl.some(x => x.name.toLowerCase() === nm.toLowerCase())) return bad(FST, 'A quota template with this name already exists.');
          if (t) { Object.assign(t, { limit, hard }); } else f.qtpl.push({ name: nm, limit, hard });
          S.did(`${t ? 'Changed' : 'Created'} the quota template "${nm}"`, '<p>A <b>template</b> is a quota definition you reuse. Create every quota from a template: when the policy changes, you change the template and choose to update every quota that was made from it — instead of editing forty quotas one by one.</p>');
          S.commit();
        }
      }, { label: 'Cancel' }]
    });
  }
  const groupChecks = (f, on, ro) => `<div class="sf-box sf-checks" data-x="fsrm.d.groups">${f.groups.map(g => `<label class="ck"><input type="checkbox" data-g="${h(g.name)}" ${on.includes(g.name) ? 'checked' : ''} ${ro || ''}><span>${h(g.name)}</span></label>`).join('')}</div>`;
  // One dialog for a file screen (kind 's') and a file screen template (kind 't'); id = what to edit, or nothing to create.
  function editScreen(c, kind, id) {
    const f = fsr(c), tplMode = kind === 't', cur = id == null ? null : tplMode ? f.stpl.find(x => x.name === id) : f.screens.find(x => x.id === +id);
    const T = tplMode ? (cur ? 'File Screen Template Properties for ' + cur.name : 'Create File Screen Template') : cur ? 'File Screen Properties on ' + cur.path : 'Create File Screen';
    const draw = () => {
      const src = !cur && !tplMode ? f.stpl.find(x => x.name === (m.$('#s-tpl') || { value: 'Block Audio and Video Files' }).value) : null;
      return src;
    };
    const m = S.modal({
      title: T, width: 480,
      body: `<div class="frm">${tplMode ? `<label>Template name:<input type="text" id="s-name" value="${h(cur ? cur.name : '')}" ${cur ? 'disabled' : ''}></label>` : cur ? kvs([['File screen path:', h(cur.path)], ['Source template:', h(cur.tpl || '(custom)')]]) : `<label data-x="fsrm.d.path">File screen path:<span class="inline"><input type="text" id="s-path" placeholder="D:\\Shares\\Marketing" spellcheck="false"><button class="btn" disabled>Browse…</button></span></label><label data-x="fsrm.d.tpl">Derive properties from this file screen template (recommended):<select id="s-tpl">${f.stpl.map(t => `<option>${h(t.name)}</option>`).join('')}</select></label>`}
        <fieldset data-x="fsrm.d.stype"><legend>Screening type</legend><label class="ck"><input type="radio" name="s-act" value="1" ${!cur || cur.active ? 'checked' : ''}><span>Active screening: Do not allow users to save unauthorized files</span></label><label class="ck"><input type="radio" name="s-act" value="0" ${cur && !cur.active ? 'checked' : ''}><span>Passive screening: Allow users to save files (use for monitoring)</span></label></fieldset>
        <p>File groups — select file groups to block:</p>${groupChecks(f, cur ? cur.groups : ['Audio and Video Files'])}<p class="note">E-mail Message, Event Log, Command and Report notifications are set on the other tabs of the real dialog.</p></div>`,
      buttons: [{
        label: cur ? 'OK' : 'Create', primary: true, onClick: () => {
          const groups = m.$$('[data-g]').filter(b => b.checked).map(b => b.dataset.g), active = m.$('[name=s-act]:checked').value === '1';
          if (!groups.length) return bad(FST, 'Select at least one file group to block.');
          if (tplMode) {
            const nm = m.$('#s-name').value.trim(); if (!nm) return bad(FST, 'Type a name for the template.');
            if (!cur && f.stpl.some(x => x.name.toLowerCase() === nm.toLowerCase())) return bad(FST, 'A file screen template with this name already exists.');
            if (cur) Object.assign(cur, { active, groups }); else f.stpl.push({ name: nm, active, groups });
            S.did(`${cur ? 'Changed' : 'Created'} the file screen template "${nm}"`, '<p>Like quota templates, file screen templates keep the rule in one place so every folder that uses it can be updated together.</p>');
          } else if (cur) { Object.assign(cur, { active, groups }); S.did(`Changed the file screen on ${cur.path}`, `<p>The folder now uses <b>${active ? 'active' : 'passive'}</b> screening for: ${groups.map(h).join(', ')}.</p>`); }
          else {
            const path = m.$('#s-path').value.trim().replace(/\\+$/, ''), t = draw();
            if (!pathOk(c, path) || path.length < 3) return bad(FST, 'The file screen path is not valid. Type the full path of a folder on this server, for example <b>D:\\Shares\\Marketing</b>.');
            if (f.screens.some(x => x.path.toLowerCase() === path.toLowerCase())) return bad(FST, 'A file screen already exists on this path.');
            const same = t && t.active === active && t.groups.join() === groups.join();
            const sc = { id: f.seq++, path: path[0].toUpperCase() + path.slice(1), tpl: same ? t.name : '', active, groups }; f.screens.push(sc); fsUI.pick = 's:' + sc.id;
            S.did(`Created a file screen on ${sc.path}`, `<p>A <b>file screen</b> looks at the <b>name</b> of every file saved into the folder. With <b>active</b> screening a blocked type (${groups.map(h).join(', ')}) is refused with "Access denied"; with <b>passive</b> screening it is allowed but logged.</p><p>It checks the extension only: rename <code>film.mp4</code> to <code>film.txt</code> and it passes. It is a tidiness tool, not a security control.</p>`);
          }
          S.commit();
        }
      }, { label: 'Cancel' }]
    });
    const st = m.$('#s-tpl');
    if (st) st.onchange = () => { const t = f.stpl.find(x => x.name === st.value); m.$$('[data-g]').forEach(b => { b.checked = t.groups.includes(b.dataset.g); }); m.$$('[name=s-act]').forEach(b => { b.checked = (b.value === '1') === t.active; }); };
  }
  function editGroup(c, name) {
    const f = fsr(c), g = name ? f.groups.find(x => x.name === name) : null, T = g ? 'File Group Properties for ' + g.name : 'Create File Group Properties';
    const m = S.modal({
      title: T, width: 460, body: `<div class="frm" data-x="fsrm.fg.row"><label>File group name:<input type="text" id="g-name" value="${h(g ? g.name : '')}" ${g ? 'disabled' : ''}></label><label data-x="fsrm.col.inc">Files to include (patterns separated by commas):<textarea id="g-inc" rows="4" spellcheck="false">${h(g ? g.inc : '')}</textarea></label><label data-x="fsrm.col.exc">Files to exclude:<textarea id="g-exc" rows="2" spellcheck="false">${h(g ? g.exc : '')}</textarea></label></div>`,
      buttons: [{
        label: 'OK', primary: true, onClick: () => {
          const nm = m.$('#g-name').value.trim(), inc = m.$('#g-inc').value.trim(), exc = m.$('#g-exc').value.trim();
          if (!nm) return bad(FST, 'Type a name for the file group.');
          if (!inc) return bad(FST, 'Add at least one file name pattern to include, for example <b>*.mp4</b>.');
          if (!g && f.groups.some(x => x.name.toLowerCase() === nm.toLowerCase())) return bad(FST, 'A file group with this name already exists.');
          if (g) Object.assign(g, { inc, exc }); else f.groups.push({ name: nm, inc, exc });
          S.did(`${g ? 'Changed' : 'Created'} the file group "${nm}"`, '<p>A <b>file group</b> is a named list of file name patterns. File screens and reports refer to the group, so adding <code>*.webm</code> here updates every screen that blocks "Audio and Video Files".</p>');
          S.commit();
        }
      }, { label: 'Cancel' }]
    });
  }
  function fsOptions(c) {
    const f = fsr(c), d = Object.assign({}, f.opts);
    tabDlg('File Server Resource Manager Options', [
      ['Email Notifications', 'fsrm.d.smtp', () => `<p class="note">FSRM mails a warning when a quota threshold is reached or a blocked file is saved. It needs a mail server to send through.</p>${text('smtp', d.smtp, 'SMTP server name or IP address:', 'fsrm.d.smtp')}${text('to', d.to, 'Default administrator recipients:', 'fsrm.d.smtp')}${text('from', d.from, 'Default "From" e-mail address:', 'fsrm.d.smtp')}<p class="sf-btns"><button class="btn" id="fo-test">Send Test E-mail</button></p>`],
      ['Notification Limits', 'fsrm.a.options', () => `<p class="note">To avoid a flood, the same notification is not repeated more often than this:</p>${kvs([['E-mail notification (minutes):', '60'], ['Event log notification (minutes):', '60'], ['Command notification (minutes):', '60'], ['Report notification (minutes):', '60']])}`],
      ['Storage Reports', 'fsrm.n.sr', () => `<p>Default parameters of each report:</p><div class="sf-box sf-sum">${REPORTS.map(h).join('<br>')}</div><p class="sf-btns"><button class="btn" disabled>Edit Parameters…</button><button class="btn" disabled>Review Reports</button></p>`],
      ['Report Locations', 'fsrm.n.sr', () => kvs([['Incident reports folder:', '%systemdrive%\\StorageReports\\Incident'], ['Scheduled reports folder:', '%systemdrive%\\StorageReports\\Scheduled'], ['On-demand reports folder:', '%systemdrive%\\StorageReports\\Interactive']])],
      ['File Screen Audit', 'fsrm.a.options', () => check('audit', d.audit, 'Record file screening activity in auditing database', 'fsrm.a.options')]
    ], {
      width: 470, d, cls: 'sf-props',
      apply: () => { f.opts = d; S.did('Changed the File Server Resource Manager options', '<p>Without a working SMTP server and recipient here, every quota warning is written and then silently dropped. It is the first thing to check when "nobody was told the share was filling up".</p>'); S.commit(); },
      wire: mm => { const b = mm.$('#fo-test'); if (b) b.onclick = () => S.alert(FST, d.smtp ? `The test e-mail was successfully sent to <b>${h(d.to)}</b> through ${h(d.smtp)}. Check the mailbox to make sure it arrived.` : 'Enter an SMTP server first.'); }
    });
  }
  // ---- storage reports -------------------------------------------------------
  function reportDlg(c, kinds, vols, name) {
    const s = srvOf(c), sec = [], when = new Date().toISOString();
    const q = quotaRows(c).filter(r => r.used != null).sort((a, b) => b.pct - a.pct);
    const tbl = (heads, rows) => `<div class="sf-grid"><table><thead><tr>${heads.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(x => `<td>${x}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${heads.length}" class="muted">No files or folders matched this report.</td></tr>`}</tbody></table></div>`;
    const dv = (vols[0] || 'D:\\')[0], vol = s.vols[dv] || s.vols.C, used = vol.used;
    kinds.forEach(k => {
      let body = '';
      if (k === 'Quota Usage') body = tbl(['Folder', 'Quota', 'Used', '% Used', 'Type'], q.slice(0, 12).map(r => [h(r.path), lim(r.limit), lim(r.used), `<b class="${r.pct >= 85 ? 'sf-warn' : ''}">${r.pct}%</b>`, r.hard ? 'Hard' : 'Soft']));
      else if (k === 'Large Files') body = tbl(['File', 'Owner', 'Size', 'Last accessed'], c.id === 'c-fs01' ? [['D:\\Shares\\Sales\\Archive\\Trade show 2024 - raw footage.mov', 'BRIGHTWAVE\\lchen', '18.4 GB', '412 days ago'], ['D:\\Shares\\Sales\\Archive\\Customer DB export (old).bak', 'BRIGHTWAVE\\dokafor', '11.2 GB', '655 days ago'], ['D:\\Shares\\IT\\Installers\\Win11_23H2_English_x64.iso', 'BUILTIN\\Administrators', '6.1 GB', '38 days ago'], ['D:\\Shares\\Finance\\Month-end\\Ledger archive 2019-2023.zip', 'BRIGHTWAVE\\gthompson', '4.8 GB', '301 days ago'], ['D:\\Shares\\Public\\Templates\\All-hands recording.mp4', 'BRIGHTWAVE\\pnair', '2.3 GB', '97 days ago']] : []);
      else if (k === 'Files by Owner') body = tbl(['Owner', 'Files', 'Total size'], [['BUILTIN\\Administrators', (18000 + hash(c.name) % 4000).toLocaleString('en-US'), lim(r1(used * 0.31))]].concat(homeUsers().slice(0, 6).map(u => [h(S.NETBIOS + '\\' + u.sam), (900 + hash(u.sam) % 6000).toLocaleString('en-US'), lim(r1(used * (0.03 + (hash(u.sam) % 9) / 100)))])));
      else if (k === 'Files by File Group') body = tbl(['File group', 'Files', 'Total size'], [['Office Files', 0.44], ['Audio and Video Files', 0.17], ['Compressed Files', 0.12], ['Image Files', 0.11], ['Backup Files', 0.07], ['Executable Files', 0.04], ['All other files', 0.05]].map(g => [g[0], Math.round(used * g[1] * 310).toLocaleString('en-US'), lim(r1(used * g[1]))]));
      else if (k === 'Duplicate Files') body = tbl(['Duplicate group', 'Copies', 'Wasted space'], c.id === 'c-fs01' ? [['Staff handbook.pdf', '14', '28.6 MB'], ['Win11_23H2_English_x64.iso', '2', '6.1 GB'], ['Pricing 2026.xlsx', '9', '1.2 MB']] : []);
      else if (k === 'File Screening Audit') body = tbl(['Time', 'User', 'Blocked file', 'File group'], c.id === 'c-fs01' ? [[S.fmtDate(ago(2.3)), 'BRIGHTWAVE\\lchen', 'D:\\Shares\\Public\\Templates\\summer-party.mp4', 'Audio and Video Files'], [S.fmtDate(ago(5.1)), 'BRIGHTWAVE\\jwilson', 'D:\\Home\\jwilson\\setup.exe', 'Executable Files']] : []);
      else if (k === 'Least Recently Accessed Files') body = tbl(['Folder', 'Files not opened for 1 year', 'Total size'], c.id === 'c-fs01' ? [['D:\\Shares\\Sales\\Archive', '3,912', '41.6 GB'], ['D:\\Shares\\Finance\\Invoices\\2021', '8,204', '9.3 GB'], ['D:\\Shares\\Public\\Old intranet', '1,117', '2.2 GB']] : []);
      else if (k === 'Most Recently Accessed Files') body = tbl(['Folder', 'Files opened in the last 7 days', 'Total size'], c.id === 'c-fs01' ? [['D:\\Shares\\Finance\\Month-end', '214', '1.9 GB'], ['D:\\Shares\\Sales\\Proposals', '187', '0.8 GB'], ['D:\\Home', '1,930', '6.4 GB']] : []);
      else body = '<p class="muted">No classification properties are defined on this server, so this report is empty.</p>';
      sec.push(`<h4 data-x="${k === 'Quota Usage' ? 'fsrm.rep.quota' : k === 'Large Files' ? 'fsrm.rep.large' : k === 'Files by Owner' ? 'fsrm.rep.owner' : 'fsrm.rep.other'}">${h(k)} Report</h4>${body}`);
    });
    S.modal({
      title: 'Storage Report — ' + (name || 'Interactive'), width: 760, cls: 'sf-report',
      body: `<div class="sf-rep" data-x="fsrm.rep.window"><div class="sf-rep-h"><b>${h(name || 'Storage reports')}</b><span>Generated at: ${S.fmtDate(when)} &nbsp;·&nbsp; Machine: ${h(c.name)} &nbsp;·&nbsp; Report folders: ${vols.map(h).join(', ')}</span></div>${kvs([['Volume ' + dv + ':', `${lim(vol.size)} capacity · ${lim(vol.used)} used · <b class="${S.srvLow(vol) ? 'sf-warn' : ''}">${lim(S.SRV.free(vol))} free (${100 - S.SRV.pct(vol)}%)</b>`]])}${sec.join('')}</div>`,
      buttons: [{ label: 'Close', primary: true }]
    });
  }
  function genReports(c, task) {
    const s = srvOf(c), f = fsr(c), T = task ? 'Storage Reports Task Properties' : 'Generate Storage Reports', pick = task ? task.kinds : ['Quota Usage', 'Large Files'];
    const m = S.modal({
      title: T, width: 480,
      body: `<div class="frm">${task === null ? '' : ''}<label>Report name:<input type="text" id="r-name" value="${h(task ? task.name : 'Interactive')}"></label><p data-x="fsrm.d.reports">Select reports to generate:</p><div class="sf-box sf-checks" data-x="fsrm.d.reports">${REPORTS.map(r => `<label class="ck"><input type="checkbox" data-r="${r}" ${pick.includes(r) ? 'checked' : ''}><span>${r}</span></label>`).join('')}</div>
        <p data-x="fsrm.d.vols">Scope — include all folders on these volumes:</p><div class="sf-box" data-x="fsrm.d.vols">${Object.keys(s.vols).sort().map(l => `<label class="ck"><input type="checkbox" data-v="${l}:\\" ${(task ? task.vols : ['D:\\']).includes(l + ':\\') || (!s.vols.D && l === 'C') ? 'checked' : ''}><span>${l}:\\ ${h(s.vols[l].label || '')}</span></label>`).join('')}</div>
        <label>Report formats:<select><option>DHTML</option><option>HTML</option><option>XML</option><option>CSV</option><option>Text</option></select></label>${task === undefined ? '<p class="note">The reports are generated now and shown when they are ready.</p>' : `<label>Schedule:<select id="r-sched">${['Weekly, on Monday at 06:00', 'Monthly, on day 1 at 06:00', 'Daily at 05:00'].map(x => `<option ${task && task.sched === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>`}</div>`,
      buttons: [{
        label: 'OK', primary: true, onClick: () => {
          const kinds = m.$$('[data-r]').filter(b => b.checked).map(b => b.dataset.r), vols = m.$$('[data-v]').filter(b => b.checked).map(b => b.dataset.v), name = m.$('#r-name').value.trim() || 'Interactive';
          if (!kinds.length) return bad(FST, 'Select at least one report to generate.');
          if (!vols.length) return bad(FST, 'Select at least one volume or folder to report on.');
          if (task === undefined) {
            S.did(`Generated storage reports for ${vols.join(', ')} on ${c.name}`, '<p>A <b>storage report</b> scans the folders and answers the questions behind every "the share is full" ticket: who uses the space, which files are huge, what has not been opened for years, what exists five times.</p><p>Run it <b>before</b> buying more disk — the answer is usually an old archive nobody needs.</p>');
            S.save(); m.close(); reportDlg(c, kinds, vols, name); return;
          }
          if (task) Object.assign(task, { name, kinds, vols, sched: m.$('#r-sched').value }); else { const t = { id: f.seq++, name, kinds, vols, sched: m.$('#r-sched').value, last: null }; f.reports.push(t); fsUI.pick = 'r:' + t.id; }
          S.did(`${task ? 'Changed' : 'Scheduled'} the report task "${name}"`, '<p>A scheduled report task runs by itself and mails the result (or saves it under <code>C:\\StorageReports\\Scheduled</code>). A monthly "quota usage + large files" report is the cheapest capacity planning there is.</p>');
          S.commit();
        }
      }, { label: 'Cancel' }]
    });
  }

  const FSP = { qm: 'root', fsm: 'root', sr: 'root', cmg: 'root', ft: 'root', q: 'qm', qt: 'qm', s: 'fsm', st: 'fsm', fg: 'fsm', cp: 'cmg', cr: 'cmg' };
  const FSN = { qm: ['Quota Management', IC.quota, 'fsrm.n.qm'], q: ['Quotas', IC.quota, 'fsrm.n.q'], qt: ['Quota Templates', IC.tpl, 'fsrm.n.qt'], fsm: ['File Screening Management', IC.screen, 'fsrm.n.fsm'], s: ['File Screens', IC.screen, 'fsrm.n.s'], st: ['File Screen Templates', IC.tpl, 'fsrm.n.st'], fg: ['File Groups', IC.folder, 'fsrm.n.fg'], sr: ['Storage Reports Management', IC.report, 'fsrm.n.sr'], cmg: ['Classification Management', IC.tool, 'fsrm.n.cm'], cp: ['Classification Properties', IC.tool, 'fsrm.n.cm'], cr: ['Classification Rules', IC.tool, 'fsrm.n.cm'], ft: ['File Management Tasks', IC.tool, 'fsrm.n.ft'] };
  const fsKids = id => Object.keys(FSP).filter(k => FSP[k] === id);
  // Why the console cannot show anything for this computer ('' = it can).
  function fsWhy(c) {
    const via = S.hostVia(FS);
    if (c.id === S.MYPC) return 'local';
    if (!S.isServer(c) || !S.srvHas(c, 'FS-Resource-Manager')) return 'none';
    if (via === 'mmc' && !S.reachable(c)) return 'net';
    if (S.svc && S.svc.state(c, 'SrmSvc') !== 'Running') return 'svc';
    return '';
  }
  function fsTree(c, why) {
    const root = `<div class="tn top ${fsUI.sel === 'root' ? 'sel' : ''}" data-act="sel" data-id="root" data-x="fsrm.root"><span class="tw"></span><span class="ti">${S.app(FS, 16)}</span>File Server Resource Manager (${h(local(FS))})</div>`;
    if (why) return root;
    const out = [root];
    (function walk(id, depth) { fsKids(id).forEach(k => { const n = FSN[k], kids = fsKids(k).length > 0; out.push(node(fsUI, k, depth, n[1], n[0], n[2], kids)); if (kids && fsUI.open[k]) walk(k, depth + 1); }); })('root', 1);
    return out.join('');
  }
  function fsRight(c) {
    const f = fsr(c), sel = fsUI.sel;
    if (sel === 'root' || fsKids(sel).length) return list(FS, [['Name', 'fsrm.col.name']], fsKids(sel).map(k => tr(fsUI, k, FSN[k][2], FSN[k][1], [h(FSN[k][0])])));
    if (sel === 'q') return list(FS, [['Quota Path', 'fsrm.col.path'], ['% Used', 'fsrm.col.used'], ['Limit', 'fsrm.col.limit'], ['Quota Type', 'fsrm.col.qtype'], ['Source Template', 'fsrm.col.tpl'], ['Match Template', 'fsrm.col.match'], ['Description', 'fsrm.col.desc']],
      quotaRows(c).map(r => tr(fsUI, r.id, r.auto ? 'fsrm.q.auto' : r.pct >= 100 ? 'fsrm.q.full' : r.pct >= 85 ? 'fsrm.q.warn' : r.home ? 'fsrm.q.home' : 'fsrm.q.row', r.pct >= 85 ? IC.quotaWarn : IC.quota, [h(r.path), r.pct == null ? '' : `<span class="sf-bar ${r.pct >= 100 ? 'full' : r.pct >= 85 ? 'warn' : ''}"><i style="width:${Math.min(100, r.pct)}%"></i></span> ${r.pct}%`, lim(r.limit), r.auto ? 'Auto apply · ' + (r.hard ? 'Hard' : 'Soft') : r.hard ? 'Hard' : 'Soft', h(r.tpl), r.match ? 'Yes' : 'No', h(r.off ? '(disabled) ' + (r.desc || '') : r.desc || '')], r.off ? 'off' : '')), 'There are no quotas on this server. Choose Create Quota… in the Actions pane.');
    if (sel === 'qt') return list(FS, [['Quota Template', 'fsrm.col.tpl'], ['Limit', 'fsrm.col.limit'], ['Quota Type', 'fsrm.col.qtype'], ['Description', 'fsrm.col.desc']], f.qtpl.map(t => tr(fsUI, 'qt:' + t.name, 'fsrm.qt.row', IC.tpl, [h(t.name), lim(t.limit), t.hard ? 'Hard' : 'Soft', ''])));
    if (sel === 's') return list(FS, [['File Screen Path', 'fsrm.col.path'], ['Screening Type', 'fsrm.col.stype'], ['File Groups', 'fsrm.col.groups'], ['Source Template', 'fsrm.col.tpl'], ['Match Template', 'fsrm.col.match']], f.screens.map(x => { const t = f.stpl.find(z => z.name === x.tpl); return tr(fsUI, 's:' + x.id, 'fsrm.s.row', IC.screen, [h(x.path), x.active ? 'Active' : 'Passive', 'Block: ' + h(x.groups.join(', ')), h(x.tpl || ''), t && t.active === x.active && t.groups.join() === x.groups.join() ? 'Yes' : 'No']); }), 'There are no file screens on this server.');
    if (sel === 'st') return list(FS, [['File Screen Template', 'fsrm.col.tpl'], ['Screening Type', 'fsrm.col.stype'], ['File Groups', 'fsrm.col.groups']], f.stpl.map(t => tr(fsUI, 'st:' + t.name, 'fsrm.st.row', IC.tpl, [h(t.name), t.active ? 'Active' : 'Passive', (t.active ? 'Block: ' : 'Warn: ') + h(t.groups.join(', '))])));
    if (sel === 'fg') return list(FS, [['File Groups', 'fsrm.col.groups'], ['Include Files', 'fsrm.col.inc'], ['Exclude Files', 'fsrm.col.exc']], f.groups.map(g => tr(fsUI, 'fg:' + g.name, 'fsrm.fg.row', IC.folder, [h(g.name), h(g.inc), h(g.exc)])));
    if (sel === 'sr') return list(FS, [['Report Task', 'fsrm.col.rname'], ['Report Types', 'fsrm.d.reports'], ['Scope', 'fsrm.d.vols'], ['Schedule', 'fsrm.col.rsched'], ['Last Run', 'fsrm.col.rlast']], f.reports.map(t => tr(fsUI, 'r:' + t.id, 'fsrm.sr.row', IC.report, [h(t.name), h(t.kinds.join(', ')), h(t.vols.join(', ')), h(t.sched), t.last ? S.fmtDate(t.last) : 'Never'])), 'There are no scheduled report tasks. Choose Schedule a New Report Task… or Generate Reports Now… in the Actions pane.');
    if (sel === 'cp') return list(FS, [['Name', 'fsrm.col.name'], ['Scope', 'fsrm.n.cm'], ['Usage', 'fsrm.n.cm'], ['Type', 'fsrm.n.cm']], [['Access-Denied Assistance Message', 'Local', 'Folder Management', 'String'], ['Folder Owner Email', 'Local', 'Folder Management', 'String'], ['Folder Usage', 'Local', 'Folder Management', 'Multi-choice']].map((r, i) => tr(fsUI, 'cp:' + i, 'fsrm.n.cm', IC.tool, r)));
    return list(FS, [['Name', 'fsrm.col.name']], [], sel === 'cr' ? 'There are no classification rules. Classification is not used at Brightwave.' : 'There are no file management tasks. A file management task can, for example, move files nobody has opened for two years to an archive folder.');
  }
  function fsMenu(c, id) {
    const f = fsr(c), [k, v] = gk(id || ''), refresh = { label: 'Refresh', x: 'fsrm.a.refresh', onClick: () => S.render(FS) }, help = { label: 'Help', onClick: () => S.explain('fsrm.window', true) };
    const need = fn => () => fn();
    if (id === 'root') return [{ label: 'Connect to Another Computer…', x: 'fsrm.a.connect', onClick: fsConnect }, { label: 'Configure Options…', x: 'fsrm.a.options', onClick: () => fsOptions(c) }, { sep: 1 }, refresh, help];
    if (id === 'q' || id === 'qm') return [{ label: 'Create Quota…', x: 'fsrm.a.createq', onClick: () => createQuota(c) }, { label: 'Refresh', x: 'fsrm.a.refresh', onClick: () => S.render(FS) }, { sep: 1 }, help];
    if (k === 'q' || k === 'h') { const r = quotaRows(c).find(x => x.id === id) || {}; return [{ label: 'Edit Quota Properties…', bold: true, x: 'fsrm.a.editq', onClick: () => editQuota(c, id) }, { label: r.off ? 'Enable Quotas' : 'Disable Quotas', x: 'fsrm.a.disableq', disabled: k === 'h', onClick: need(() => { r.q.off = !r.q.off; S.did(`${r.q.off ? 'Disabled' : 'Enabled'} the quota on ${r.q.path}`, r.q.off ? '<p>A disabled quota keeps its settings but no longer limits or warns. Use it for a planned bulk copy, and remember to enable it again.</p>' : '<p>The quota is watching the folder again.</p>'); S.commit(); }) }, { label: 'Reset Peak Usage', disabled: true }, { label: 'Create Template from Quota…', disabled: true }, { label: 'Delete', x: 'fsrm.a.delq', onClick: () => delQuota(c, id) }, { sep: 1 }, refresh, help]; }
    if (id === 'qt') return [{ label: 'Create Quota Template…', x: 'fsrm.a.createqt', onClick: () => editQuotaTpl(c) }, refresh, { sep: 1 }, help];
    if (k === 'qt') return [{ label: 'Create Quota from Template…', x: 'fsrm.a.createq', onClick: () => createQuota(c) }, { label: 'Edit Template Properties…', bold: true, x: 'fsrm.a.createqt', onClick: () => editQuotaTpl(c, v) }, { label: 'Delete', disabled: f.quotas.some(q => q.tpl === v) || QTPL.some(t => t[0] === v), onClick: () => { f.qtpl = f.qtpl.filter(t => t.name !== v); fsUI.pick = null; S.commit(); } }, { sep: 1 }, help];
    if (id === 's' || id === 'fsm') return [{ label: 'Create File Screen…', x: 'fsrm.a.creates', onClick: () => editScreen(c, 's') }, { label: 'Create File Screen Exception…', disabled: true }, refresh, { sep: 1 }, help];
    if (k === 's') return [{ label: 'Edit File Screen Properties…', bold: true, x: 'fsrm.a.edits', onClick: () => editScreen(c, 's', v) }, { label: 'Create Template from File Screen…', disabled: true }, { label: 'Delete', x: 'fsrm.a.dels', onClick: () => S.confirm(FST, 'Do you want to delete the selected file screen?', () => { const sc = f.screens.find(x => x.id === +v); f.screens = f.screens.filter(x => x !== sc); fsUI.pick = null; S.did(`Deleted the file screen on ${sc.path}`, '<p>Any type of file can be saved into that folder again.</p>'); S.commit(); }) }, { sep: 1 }, refresh, help];
    if (id === 'st') return [{ label: 'Create File Screen Template…', x: 'fsrm.a.creates', onClick: () => editScreen(c, 't') }, refresh, { sep: 1 }, help];
    if (k === 'st') return [{ label: 'Create File Screen from Template…', x: 'fsrm.a.creates', onClick: () => editScreen(c, 's') }, { label: 'Edit Template Properties…', bold: true, x: 'fsrm.a.edits', onClick: () => editScreen(c, 't', v) }, { sep: 1 }, help];
    if (id === 'fg') return [{ label: 'Create File Group…', x: 'fsrm.fg.row', onClick: () => editGroup(c) }, refresh, { sep: 1 }, help];
    if (k === 'fg') return [{ label: 'Edit File Group Properties…', bold: true, x: 'fsrm.fg.row', onClick: () => editGroup(c, v) }, { sep: 1 }, help];
    if (id === 'sr') return [{ label: 'Schedule a New Report Task…', x: 'fsrm.a.report', onClick: () => genReports(c, null) }, { label: 'Generate Reports Now…', x: 'fsrm.a.report', onClick: () => genReports(c) }, refresh, { sep: 1 }, help];
    if (k === 'r') { const t = f.reports.find(x => x.id === +v); return [{ label: 'Run Report Task Now…', bold: true, x: 'fsrm.a.report', onClick: () => { t.last = new Date().toISOString(); S.did(`Ran the report task "${t.name}" on ${c.name}`, '<p>The same reports the schedule produces, generated now.</p>'); S.save(); S.render(FS); reportDlg(c, t.kinds, t.vols, t.name); } }, { label: 'Edit Report Task Properties…', x: 'fsrm.a.report', onClick: () => genReports(c, t) }, { label: 'Delete', onClick: () => { f.reports = f.reports.filter(x => x !== t); fsUI.pick = null; S.commit(); } }, { sep: 1 }, help]; }
    if (id === 'cmg' || id === 'cp' || id === 'cr' || k === 'cp') return [{ label: 'Create Local Property…', disabled: true }, { label: 'Create Classification Rule…', disabled: true }, { label: 'Run Classification With All Rules Now…', disabled: true }, { sep: 1 }, help];
    if (id === 'ft') return [{ label: 'Create File Management Task…', disabled: true }, { sep: 1 }, help];
    return [refresh, help];
  }
  const fsConnect = () => connect(FS, 'fsrm.a.connect', { onLocal: () => { fsLocal = true; }, only: c => S.isServer(c), check: c => !S.isServer(c) || !S.srvHas(c, 'FS-Resource-Manager') ? `The File Server Resource Manager service is not installed on '<b>${h(c.name)}</b>'. Install the File Server Resource Manager role service on that computer, or connect to a different one.` : '' });
  function fsBlocked(c, why) {
    const fs01 = S.obj('c-fs01'), con2 = `<button class="btn primary" data-act="connect" data-x="fsrm.a.connect">Connect to Another Computer…</button>`;
    if (why === 'local') return blocked('File Server Resource Manager is not running on this computer', `<p><b>${h(c.name)}</b> is not a file server. On your IT workstation this console is part of the Remote Server Administration Tools: it is here to manage a file server over the network.</p>${fs01 && !S.reachable(fs01) ? '<p>It could not connect to <b>BW-FS01</b> by itself: the server (or your own network connection) is not reachable right now.</p>' : ''}`, 'fsrm.notinstalled', con2);
    if (why === 'none') return blocked(`File Server Resource Manager is not installed on ${h(c.name)}`, `<p>The File Server Resource Manager service is not installed on '${h(c.name)}'.</p>${S.isServer(c) ? `<p>It is a <b>role service</b>: Server Manager › Manage › Add Roles and Features › File and Storage Services › File and iSCSI Services › <b>File Server Resource Manager</b>.</p><p><code>Install-WindowsFeature FS-Resource-Manager -IncludeManagementTools</code></p>` : '<p>It only exists on Windows Server.</p>'}`, 'fsrm.notinstalled', con2 + (S.isServer(c) && S.views.srvmgr ? ' <button class="btn" data-act="srvmgr">Open Server Manager</button>' : ''));
    if (why === 'net') return blocked(`Cannot connect to ${h(c.name)}`, `<p>File Server Resource Manager cannot reach the computer '${h(c.name)}'. The RPC server is unavailable.</p><p>Check that the server is switched on and that your own PC is on the network.</p>`, 'fsrm.svcdown', con2);
    return blocked('Cannot connect to the File Server Resource Manager service', `<p>The <b>File Server Resource Manager</b> service (SrmSvc) on ${h(c.name)} is not running, so there is nothing for this console to talk to. Quotas and file screens are <b>not being enforced</b> while it is stopped.</p>`, 'fsrm.svcdown', S.views.services ? '<button class="btn primary" data-act="services">Open Services</button>' : '');
  }
  S.views.fsrm = {
    render(root) {
      const c = S.host(FS);
      let why = fsWhy(c);
      const fs01 = S.obj('c-fs01');
      // On your own PC this is the RSAT console: it connects to the company's file server by itself.
      const auto = why === 'local' && !fsLocal && fs01 && S.reachable(fs01) && S.srvHas(fs01, 'FS-Resource-Manager');
      if (auto) { clearTimeout(fsTimer); fsTimer = setTimeout(() => { if (S.isOpen(FS) && S.host(FS).id === S.MYPC && !fsLocal) S.openOn(FS, 'c-fs01', 'mmc'); }, 300); }
      if (!why && !FSN[fsUI.sel] && fsUI.sel !== 'root') fsUI.sel = 'q';
      if (why) fsUI.sel = 'root';
      const sel = fsUI.sel, rows = sel === 'q' && !why ? quotaRows(c) : [];
      const warn = rows.filter(r => r.pct >= 85).length;
      root.innerHTML = con({
        app: FS, p: 'fsrm', title: FST, tree: fsTree(c, why),
        right: auto ? `<div class="sf-blocked" data-x="fsrm.a.connect"><div><h3>Connecting to BW-FS01…</h3><p>File Server Resource Manager on your PC manages the company's file server over the network.</p></div></div>` : why ? fsBlocked(c, why) : fsRight(c),
        actions: why ? actionsPane(FS, [['Actions', [{ label: 'Connect to Another Computer…', x: 'fsrm.a.connect', onClick: fsConnect }]]]) : actionsPane(FS, [[sel === 'root' ? 'File Server Resource Manager' : FSN[sel][0], fsMenu(c, sel).filter(i => i.label !== 'Help')]].concat(fsUI.pick ? [['Selected item', fsMenu(c, fsUI.pick).filter(i => i.label !== 'Help' && i.label !== 'Refresh')]] : [])),
        tools: tb('back', 'back', 'Back', 'fsrm.a.refresh', !fsUI.back.length) + tb('fwd', 'fwd', 'Forward', 'fsrm.a.refresh', !fsUI.fwd.length) + tb('up', 'up', 'Up one level', 'fsrm.a.refresh', sel === 'root') + '<span class="tsep"></span>' + tb('refresh', 'refresh', 'Refresh', 'fsrm.a.refresh') + tb('help', 'help', 'Help', 'fsrm.window'),
        status: `<span>${h(c.name)}</span><span>${sel === 'q' && !why ? rows.length + ' quotas' + (warn ? ' · ' + warn + ' at 85% or more' : '') : ''}</span><span>${why ? '' : 'Tip: select an item, then use the Actions pane or right-click it'}</span>`
      });
      root.onclick = e => {
        if (actClick(FS, e)) return;
        const a = e.target.closest('[data-act]');
        if (!a) { if (pickRow(fsUI, root, e)) S.render(FS); return; }
        const name = a.dataset.act, id = a.dataset.id;
        if (stdMenu(name, e, a, { app: FS, p: 'fsrm' })) return;
        if (name === 'm-action') return S.ctx(e, why ? [{ label: 'Connect to Another Computer…', x: 'fsrm.a.connect', onClick: fsConnect }] : fsMenu(c, fsUI.pick || fsUI.sel), a);
        if (name === 'connect') return fsConnect();
        if (name === 'services') return openTool('services', FS);
        if (name === 'srvmgr') return openTool('srvmgr', FS);
        if (name === 'help') return S.explain('fsrm.window', true);
        if (name === 'sel') { if (!why) { go(fsUI, id); fsUI.open[id] = 1; } }
        else if (name === 'tog') fsUI.open[id] = !fsUI.open[id];
        else if (name === 'back') step(fsUI, fsUI.back, fsUI.fwd);
        else if (name === 'fwd') step(fsUI, fsUI.fwd, fsUI.back);
        else if (name === 'up') go(fsUI, FSP[fsUI.sel] || 'root');
        S.render(FS);
      };
      root.ondblclick = e => {
        const r = e.target.closest('tr[data-id]'); if (!r || why) return;
        const id = r.dataset.id, [k, v] = gk(id);
        if (FSN[id]) { go(fsUI, id); fsUI.open[id] = 1; fsUI.open[FSP[id]] = 1; return S.render(FS); }
        if (k === 'q' || k === 'h') editQuota(c, id); else if (k === 'qt') editQuotaTpl(c, v); else if (k === 's') editScreen(c, 's', v); else if (k === 'st') editScreen(c, 't', v); else if (k === 'fg') editGroup(c, v); else if (k === 'r') genReports(c, fsr(c).reports.find(x => x.id === +v));
      };
      root.oncontextmenu = e => {
        e.stopPropagation(); e.preventDefault(); if (why) return;
        const r = pickRow(fsUI, root, e), tn = e.target.closest('.tn[data-id]');
        if (r) S.ctx(e, fsMenu(c, r.dataset.id)); else if (tn) S.ctx(e, fsMenu(c, tn.dataset.id)); else if (e.target.closest('.mmc-list')) S.ctx(e, fsMenu(c, fsUI.sel));
      };
    },
    closed() { fsLocal = false; clearTimeout(fsTimer); fsUI.pick = null; }
  };

  // ===========================================================================
  // 4. WINDOWS SERVER BACKUP
  // ===========================================================================
  const WB = 'wbadmin', WBT = 'Windows Server Backup';
  const wbUI = { sel: 'local', pick: null };
  const wbTimers = [];
  // The backup state of a server (null: not a server, or the feature is not installed).
  function wbak(c) {
    const s = srvOf(c); if (!s || !s.inst['Windows-Server-Backup']) return null;
    if (!s.bak) s.bak = { sched: { on: false, time: '21:00', target: '', items: [] }, runs: [] };
    return s.bak;
  }
  const isUnc = t => /^\\\\/.test(t || '');
  const wbTarget = (c, t) => { const s = srvOf(c); return !t ? '(none)' : isUnc(t) ? t : s.vols[t[0]] ? volName(stor(c), t[0]) : t; };
  const wbNext = time => { const d = new Date(); d.setHours(+time.slice(0, 2), +time.slice(3, 5), 0, 0); if (d.getTime() <= Date.now()) d.setTime(d.getTime() + DAY); return d; };
  const wbItems = (c, cfg, picked) => { const s = srvOf(c); return cfg === 'full' ? ['Bare metal recovery', 'System state'].concat(Object.keys(s.vols).sort().map(l => l + ':')) : picked; };
  // Is this a place a backup can be written to? Returns the error the wizard shows, or ''.
  function wbCheckTarget(c, t, items) {
    const s = srvOf(c);
    if (!t) return 'Select a destination for the backup.';
    if (isUnc(t)) {
      const m = /^\\\\([^\\]+)\\([^\\]+)/.exec(t); if (!m) return 'The path is not valid. Type it as <b>\\\\server\\share\\folder</b>.';
      const x = S.findComputer(m[1].replace(/\..*$/, '')), xs = x && S.srv(x.id);
      if (!x || !xs || !x.online) return `The network path was not found. Windows Server Backup cannot reach <b>\\\\${h(m[1])}</b>.`;
      if (!xs.shares.some(sh => sh.name.toLowerCase() === m[2].toLowerCase())) return `The network path was not found. <b>\\\\${h(x.name)}</b> has no share named <b>${h(m[2])}</b>.`;
      return '';
    }
    const v = s.vols[t[0]];
    if (!v) return 'The destination volume does not exist.';
    if (v.boot) return `The volume ${h(t)} cannot be used as the backup storage location: it contains the operating system and is itself part of the backup.`;
    if ((items || []).includes(t)) return `The volume ${h(t)} is included in the items to back up, so it cannot also be the place the backup is stored. Remove it from the backup items or choose another destination.`;
    return '';
  }
  const wbCfgPage = x => ({ title: 'Select Backup Configuration', sub: 'What type of configuration do you want to schedule?', x, body: d => `${radio('cfg', 'full', d.cfg, '<b>Full server (recommended)</b><br><span class="muted">I want to back up all my server data, applications and system state.</span>', x)}${radio('cfg', 'custom', d.cfg, '<b>Custom</b><br><span class="muted">I want to choose custom volumes, files for backup.</span>', x)}` });
  const wbItemsPage = (c, x) => ({
    title: 'Select Items for Backup', sub: 'Select the items that you want to back up.', x, skip: d => d.cfg === 'full',
    body: d => { const s = srvOf(c); return `<div class="sf-box sf-checks">${['Bare metal recovery', 'System state'].concat(Object.keys(s.vols).sort().map(l => l + ':')).map(i => `<label class="ck"><input type="checkbox" data-it="${i}" ${d.items.includes(i) ? 'checked' : ''}><span>${/:$/.test(i) ? h(volName(stor(c), i[0])) : i}</span></label>`).join('')}</div><p class="note"><b>Bare metal recovery</b> = everything needed to rebuild the server on new hardware. <b>System state</b> = the registry, boot files and — on a domain controller — the Active Directory database and SYSVOL.</p><p class="sf-btns"><button class="btn" disabled>Add Items</button><button class="btn" disabled>Advanced Settings</button></p>`; },
    wire: (m, d) => m.$$('[data-it]').forEach(b => b.onchange = () => { d.items = m.$$('[data-it]').filter(z => z.checked).map(z => z.dataset.it); }),
    check: d => d.items.length ? '' : 'Select at least one item to back up.'
  });
  const wbDestType = (c, x, once) => ({ title: 'Specify Destination Type', sub: 'Where do you want to store the backups?', x, body: d => `${once ? '' : radio('dt', 'disk', d.dt, '<b>Back up to a hard disk that is dedicated for backups (recommended)</b><br><span class="muted">Choose this option for the safest way to store backups. The hard disk that you use will be formatted and then dedicated to only store backups.</span>', x, 'disabled')}${radio('dt', 'vol', d.dt, once ? '<b>Local drives</b><br><span class="muted">Example: local disk (D:), DVD drive (E:)</span>' : '<b>Back up to a volume</b><br><span class="muted">Choose this option if you cannot dedicate an entire disk for backups. Note that the performance of the volume may be reduced by up to 200 percent while it is used to store backups.</span>', x)}${radio('dt', 'net', d.dt, once ? '<b>Remote shared folder</b><br><span class="muted">Example: \\\\MyFileServer\\SharedFolderName</span>' : '<b>Back up to a shared network folder</b><br><span class="muted">Choose this option if you do not want to store backups locally on the server. Note that you will only have one backup at a time because when you create a new backup it overwrites the previous backup.</span>', x)}${once ? '' : '<p class="note">No spare disk is attached to this server, so the first option is not available.</p>'}` });
  const wbDest = (c, x) => ({
    title: 'Select the Backup Destination', sub: 'Choose where this backup is written.', x,
    body: d => {
      const s = srvOf(c);
      if (d.dt === 'net') return `${text('unc', d.unc, 'Location:', x, 'placeholder="\\\\BW-FS01\\Backup$\\' + c.name + '"')}<p class="note">Example: \\\\MyFileServer\\SharedFolderName</p><fieldset><legend>Access control</legend><label class="ck"><input type="radio" disabled><span>Do not inherit</span></label><label class="ck"><input type="radio" checked disabled><span>Inherit — the backup is accessible to everybody who has access to the specified remote shared folder</span></label></fieldset><p class="note"><gl-i class=warn></gl-i> A backup on a shared folder is not protected by Windows Server Backup: anybody who can read the share can read the backup.</p>`;
      return `<label data-x="${x}">Backup destination:<select data-f="vol">${Object.keys(s.vols).sort().map(l => `<option value="${l}:" ${d.vol === l + ':' ? 'selected' : ''}>${h(volName(stor(c), l))} — ${g2(S.SRV.free(s.vols[l]))} free of ${g2(s.vols[l].size)}</option>`).join('')}</select></label>`;
    },
    check: d => { d.target = d.dt === 'net' ? String(d.unc || '').trim().replace(/\\+$/, '') : d.vol; return wbCheckTarget(c, d.target, wbItems(c, d.cfg, d.items).filter(i => d.cfg !== 'full' || i !== d.target)); }
  });
  function wbSchedule(c) {
    const b = wbak(c), s = srvOf(c), T = 'Backup Schedule Wizard', had = b.sched.on;
    const vols = Object.keys(s.vols).sort(), def = vols.find(l => !s.vols[l].boot && l !== 'D') || vols.find(l => !s.vols[l].boot) || '';
    wizard({
      title: T, width: 600, d: { mode: 'modify', cfg: !had || b.sched.items.includes('Bare metal recovery') ? 'full' : 'custom', items: had ? b.sched.items.slice() : ['System state', 'C:'], time: b.sched.time || '21:00', dt: isUnc(b.sched.target) ? 'net' : def || !had ? (def ? 'vol' : 'net') : 'vol', vol: !isUnc(b.sched.target) && b.sched.target ? b.sched.target : def ? def + ':' : '', unc: isUnc(b.sched.target) ? b.sched.target : '' },
      pages: [
        { title: 'Getting Started', x: 'wsb.s.start', body: d => had ? `<p>A scheduled backup is already configured for this server. You can:</p>${radio('mode', 'modify', d.mode, '<b>Modify backup</b><br><span class="muted">Change the backup items, times or the destination.</span>', 'wsb.s.start')}${radio('mode', 'stop', d.mode, '<b>Stop backup</b><br><span class="muted">Stop the scheduled backup from running. The backups that already exist are kept.</span>', 'wsb.s.start')}` : `<p>You can use this wizard to configure backups to run on a regular schedule.</p><p>To create a backup schedule, you need to decide:</p><ul><li>What to back up (the full server, the system state, selected files, folders or volumes)</li><li>When and how often to back up</li><li>Where to store the backups</li></ul><p>To continue, click Next.</p>` },
        Object.assign(wbCfgPage('wsb.s.config'), { skip: d => d.mode === 'stop' }),
        Object.assign(wbItemsPage(c, 'wsb.s.items'), { skip: d => d.mode === 'stop' || d.cfg === 'full' }),
        { title: 'Specify Backup Time', sub: 'How often and when do you want to run backups?', x: 'wsb.s.time', skip: d => d.mode === 'stop', body: d => `${radio('freq', 'once', 'once', '<b>Once a day</b>', 'wsb.s.time')}<div class="sf-ind">${select('time', d.time, Array.from({ length: 48 }, (z, i) => String(Math.floor(i / 2)).padStart(2, '0') + ':' + (i % 2 ? '30' : '00')), 'Select time of day:', 'wsb.s.time')}</div>${radio('freq', 'more', 'once', '<b>More than once a day</b>', 'wsb.s.time', 'disabled')}<p class="note">Schedule it outside working hours: while a backup runs, the disks are busy and file shares feel slow.</p>` },
        Object.assign(wbDestType(c, 'wsb.s.desttype'), { skip: d => d.mode === 'stop' }),
        Object.assign(wbDest(c, 'wsb.s.dest'), { skip: d => d.mode === 'stop' }),
        { title: 'Confirmation', sub: 'You are about to create the following backup schedule.', x: 'wsb.s.confirm', body: d => d.mode === 'stop' ? `<p>You have chosen to <b>stop</b> the scheduled backup of ${h(c.name)}.</p><p class="note"><gl-i class=warn></gl-i> No backup will run until a new schedule is created. The existing backups are not deleted.</p>` : `<div class="sf-box sf-sum">Backup times: ${h(d.time)}<br>Files excluded: None<br>Advanced option: VSS Copy Backup<br>Backup destinations: ${h(wbTarget(c, d.target))}<br><br>Backup items:<br>${wbItems(c, d.cfg, d.items).filter(i => i !== d.target).map(i => '&nbsp;&nbsp;' + h(/:$/.test(i) ? volName(stor(c), i[0]) : i)).join('<br>')}</div>` }],
      finish: d => {
        if (d.mode === 'stop') { b.sched.on = false; S.did(`Stopped the scheduled backup of ${c.name}`, '<p><gl-i class=warn></gl-i> The server is no longer backed up automatically. Do this only when another backup product has taken over — and say so in the ticket, because "no backup configured" is exactly what an auditor looks for.</p>'); S.commit(); return; }
        b.sched = { on: true, time: d.time, target: d.target, items: wbItems(c, d.cfg, d.items).filter(i => i !== d.target) };
        S.did(`Scheduled a daily backup of ${c.name} at ${d.time}`, `<p>Windows Server Backup now runs every day at <b>${h(d.time)}</b> and writes to <b>${h(wbTarget(c, d.target))}</b>. After the first full backup the next ones only copy the blocks that changed.</p><p>${isUnc(d.target) ? 'A <b>shared network folder</b> keeps only the <b>latest</b> backup: each run overwrites the one before. Fine for a domain controller, poor for a file server where people ask for "the version from last Tuesday".' : 'A backup on a volume of the <b>same server</b> survives a deleted file, but not a fire, a theft or ransomware. Brightwave copies it off-site as well.'}</p>`);
        S.commit();
      }
    });
  }
  function wbProgress(c, target, items) {
    const b = wbak(c), s = srvOf(c), T = 'Backup Once Wizard';
    const steps = ['Creating a shadow copy of the volumes specified for backup…'].concat(items.map(i => 'Backing up ' + (/:$/.test(i) ? volName(stor(c), i[0]) : i) + '…'), ['Verifying the backup…']);
    let n = 0, m = null;
    const show = (status, done2, err) => { if (!m || !document.body.contains(m.root)) return; m.body.innerHTML = `<div class="frm" data-x="wsb.o.progress"><p><b>Backup progress</b></p>${kvs([['Status:', status], ['Backup location:', h(wbTarget(c, target))], ['Data transferred:', done2 == null ? '…' : done2]])}<div class="sf-prog ${err ? 'err' : ''}"><i style="width:${Math.round(Math.min(n, steps.length) / steps.length * 100)}%"></i></div>${err ? `<p class="sf-warn">${h(err)}</p>` : ''}<div class="sf-grid"><table><thead><tr><th>Item</th><th>Status</th></tr></thead><tbody>${items.map((i, k) => `<tr><td>${h(/:$/.test(i) ? volName(stor(c), i[0]) : i)}</td><td>${err ? 'Failed' : n > k + 1 ? 'Completed.' : n === k + 1 ? 'Backup in progress…' : 'Waiting'}</td></tr>`).join('')}</tbody></table></div><p class="note">You can close this wizard and the backup will continue to run in the background.</p></div>`; };
    m = S.modal({ title: T, width: 520, body: '', buttons: [{ label: 'Close', primary: true }] });
    show(h(steps[0]));
    let fin = false;
    const timer = setInterval(() => {
      if (fin) return;
      n++;
      if (n < steps.length) return show(h(steps[n]));
      fin = true; clearInterval(timer);
      let err;
      const unc = isUnc(target) && wbCheckTarget(c, target, []);
      if (unc) { err = 'The network path was not found.'; b.runs.unshift({ at: new Date().toISOString(), ok: false, kind: 'Manual', gb: 0, err }); S.did(`Backup of ${c.name} failed`, '<p>The backup could not reach its destination. A backup to a shared folder depends on the other server being up and the share still existing — check both, then run it again.</p>'); S.commit(); }
      else { const keep = b.sched.target; b.sched.target = target; err = S.srvAct.backupNow(c); b.sched.target = keep; S.save(); S.render(WB); }
      n = steps.length;
      show(err ? '<b class="sf-warn">Failed</b>' : '<b>Completed</b>', err ? '0 KB' : lim(b.runs[0].gb), err);
    }, 550);
    wbTimers.push(timer);
  }
  function wbOnce(c) {
    const b = wbak(c), s = srvOf(c), T = 'Backup Once Wizard', can = b.sched.on && !!b.sched.target;
    const vols = Object.keys(s.vols).sort(), def = vols.find(l => !s.vols[l].boot && l !== 'D') || vols.find(l => !s.vols[l].boot) || '';
    wizard({
      title: T, width: 600, last: 'Backup', d: { opt: can ? 'sched' : 'diff', cfg: 'full', items: ['System state', 'C:'], dt: def ? 'vol' : 'net', vol: def ? def + ':' : '', unc: '' },
      pages: [
        { title: 'Backup Options', sub: 'Create a backup now using:', x: 'wsb.o.options', body: d => `${radio('opt', 'sched', d.opt, '<b>Scheduled backup options</b><br><span class="muted">Choose this option if you have created a scheduled backup and want to use the same settings for this backup.</span>', 'wsb.o.options', can ? '' : 'disabled')}${radio('opt', 'diff', d.opt, '<b>Different options</b><br><span class="muted">Choose this option if you have not created a scheduled backup or to specify a location or items for this backup that are different from the scheduled backup.</span>', 'wsb.o.options')}` },
        Object.assign(wbCfgPage('wsb.s.config'), { skip: d => d.opt === 'sched' }),
        Object.assign(wbItemsPage(c, 'wsb.s.items'), { skip: d => d.opt === 'sched' || d.cfg === 'full' }),
        Object.assign(wbDestType(c, 'wsb.s.desttype', true), { skip: d => d.opt === 'sched' }),
        Object.assign(wbDest(c, 'wsb.s.dest'), { skip: d => d.opt === 'sched' }),
        { title: 'Confirmation', sub: 'A backup of the items below will now be created and saved to the specified destination.', x: 'wsb.s.confirm', body: d => { const t = d.opt === 'sched' ? b.sched.target : d.target, it = d.opt === 'sched' ? b.sched.items : wbItems(c, d.cfg, d.items).filter(i => i !== t); return `<div class="sf-box sf-sum">Backup destination: ${h(wbTarget(c, t))}<br>Files excluded: None<br>Advanced option: VSS Copy Backup<br><br>Backup items:<br>${it.map(i => '&nbsp;&nbsp;' + h(/:$/.test(i) ? volName(stor(c), i[0]) : i)).join('<br>')}</div>`; } }],
      finish: d => { const t = d.opt === 'sched' ? b.sched.target : d.target, it = d.opt === 'sched' ? b.sched.items : wbItems(c, d.cfg, d.items).filter(i => i !== t); setTimeout(() => wbProgress(c, t, it.length ? it : ['C:']), 0); }
    });
  }
  function wbRecover(c) {
    const b = wbak(c), s = srvOf(c), T = 'Recovery Wizard', good = b.runs.filter(r => r.ok);
    if (!good.length) return S.alert(WBT, `There are no backups of <b>${h(c.name)}</b> to recover from.<br><br>Create a backup first (Backup Once… or Backup Schedule…).`, null, 'warn');
    const dvol = s.vols.D ? 'D' : 'C';
    wizard({
      title: T, width: 600, last: 'Recover', d: { where: 'this', run: '0', type: 'files', path: '', vols: [], to: 'orig', alt: '', exist: 'copy', acl: true },
      pages: [
        { title: 'Getting Started', sub: 'You can use this wizard to recover files, applications, volumes, or the system state from a backup that was created earlier.', x: 'wsb.r.start', body: d => `<p>Where is the backup stored that you want to use for the recovery?</p>${radio('where', 'this', d.where, `This server (${h(c.name)})`, 'wsb.r.start')}${radio('where', 'other', d.where, 'A backup stored on another location', 'wsb.r.start', 'disabled')}` },
        { title: 'Select Backup Date', sub: 'Select the date of a backup to use for recovery. Backups are available for dates shown in bold.', x: 'wsb.r.date', body: d => `<p>Oldest available backup: ${S.fmtDate(good[good.length - 1].at)} &nbsp;·&nbsp; Newest available backup: ${S.fmtDate(good[0].at)}</p>${select('run', d.run, good.map((r, i) => [i, S.fmtDate(r.at) + ' — ' + lim(r.gb) + (r.kind ? ' (' + r.kind + ')' : '')]), 'Backup date and time:', 'wsb.r.date')}${kvs([['Location:', h(wbTarget(c, b.sched.target))], ['Status:', 'Available online'], ['Recoverable items:', 'Files, Volumes, System state, Bare metal recovery']])}` },
        { title: 'Select Recovery Type', sub: 'What do you want to recover?', x: 'wsb.r.type', body: d => `${radio('type', 'files', d.type, '<b>Files and folders</b><br><span class="muted">You can browse volumes included in this backup and select files and folders.</span>', 'wsb.r.type')}${radio('type', 'hv', d.type, '<b>Hyper-V</b>', '', 'disabled')}${radio('type', 'vols', d.type, '<b>Volumes</b><br><span class="muted">You can restore an entire volume, such as all data stored on D:.</span>', 'wsb.r.type')}${radio('type', 'apps', d.type, '<b>Applications</b>', '', 'disabled')}${radio('type', 'state', d.type, '<b>System state</b><br><span class="muted">You can restore just the system state.</span>', 'wsb.r.type')}` },
        {
          title: 'Select Items to Recover', sub: 'Choose what to bring back from the backup.', x: 'wsb.r.items',
          body: d => d.type === 'files' ? `${text('path', d.path, 'File or folder to recover (full path):', 'wsb.r.items', `placeholder="${dvol}:\\Shares\\Finance\\Budget 2026.xlsx"`)}<p class="note">In the real wizard you browse the backup like a folder tree. Recover the <b>smallest</b> thing that solves the ticket: one file, not the whole share.</p>` : d.type === 'vols' ? `<p>Select the volumes to recover:</p><div class="sf-box sf-checks">${Object.keys(s.vols).sort().map(l => `<label class="ck"><input type="checkbox" data-rv="${l}" ${d.vols.includes(l) ? 'checked' : ''}><span>${h(volName(stor(c), l))} → destination: ${h(volName(stor(c), l))}</span></label>`).join('')}</div><p class="note"><gl-i class=warn></gl-i> Recovering a volume replaces everything on the destination volume with the content of the backup.</p>` : `<p>The system state of <b>${h(c.name)}</b> will be recovered: the registry, boot files, COM+ database${c.parent === 'dc' ? ', the <b>Active Directory database (NTDS)</b> and <b>SYSVOL</b>' : ''}.</p>${radio('ss', 'orig', 'orig', 'Original location')}${radio('ss', 'alt', 'orig', 'Alternate location', '', 'disabled')}`,
          wire: (m, d) => m.$$('[data-rv]').forEach(x => x.onchange = () => { d.vols = m.$$('[data-rv]').filter(z => z.checked).map(z => z.dataset.rv); }),
          check: d => {
            if (d.type === 'files') { const p = String(d.path || '').trim(); if (!/^[A-Za-z]:\\.+/.test(p)) return 'Type the full path of the file or folder to recover, for example <b>' + dvol + ':\\Shares\\Finance\\Budget 2026.xlsx</b>.'; if (!s.vols[p[0].toUpperCase()]) return `The backup does not contain a volume ${h(p[0].toUpperCase())}:.`; d.path = p; return ''; }
            if (d.type === 'vols') { if (!d.vols.length) return 'Select at least one volume to recover.'; const boot = d.vols.find(l => s.vols[l].boot); return boot ? `The volume ${boot}: contains the running operating system and cannot be recovered from inside Windows.<br><br>To recover the operating system, start the server from the Windows Server installation media and choose <b>Repair your computer › System Image Recovery</b>.` : ''; }
            return c.parent === 'dc' ? `<b>${h(c.name)}</b> is a domain controller. The system state of a domain controller can only be recovered in <b>Directory Services Restore Mode (DSRM)</b>.<br><br>Restart the server, press F8 and choose Directory Services Repair Mode — and never do this without the infrastructure team: restoring an old copy of Active Directory is a major change.` : '';
          }
        },
        { title: 'Specify Recovery Options', x: 'wsb.r.options', skip: d => d.type !== 'files', body: d => `<fieldset><legend>Recovery destination</legend>${radio('to', 'orig', d.to, 'Original location', 'wsb.r.options')}${radio('to', 'alt', d.to, 'Another location', 'wsb.r.options')}<div class="sf-ind">${text('alt', d.alt, '', 'wsb.r.options', `placeholder="${dvol}:\\Restore"`)}</div></fieldset><fieldset><legend>When this wizard finds items in the backup that are already in the recovery destination</legend>${radio('exist', 'copy', d.exist, 'Create copies so that you have both versions', 'wsb.r.options')}${radio('exist', 'over', d.exist, 'Overwrite the existing versions with the recovered versions', 'wsb.r.options')}${radio('exist', 'skip', d.exist, 'Do not recover the items that already exist on the recovery destination', 'wsb.r.options')}</fieldset><fieldset><legend>Security settings</legend>${check('acl', d.acl, 'Restore access control list (ACL) permissions to the file or folder being recovered', 'wsb.r.options')}</fieldset>`, check: d => d.to === 'alt' && !/^[A-Za-z]:\\/.test(String(d.alt || '').trim()) ? 'Type the folder to recover to, for example <b>' + dvol + ':\\Restore</b>.' : '' },
        { title: 'Confirmation', sub: 'Review the items, then click Recover.', x: 'wsb.r.confirm', body: d => `<div class="sf-box sf-sum">Backup: ${S.fmtDate(good[+d.run].at)}<br>Recovery items: ${d.type === 'files' ? h(d.path) : d.type === 'vols' ? d.vols.map(l => h(volName(stor(c), l))).join(', ') : 'System state'}<br>${d.type === 'files' ? `Recovery destination: ${d.to === 'orig' ? 'Original location' : h(d.alt)}<br>If items exist: ${{ copy: 'Create copies', over: 'Overwrite', skip: 'Do not recover' }[d.exist]}<br>Security settings: ${d.acl ? 'Restore' : 'Do not restore'}` : ''}</div>` }],
      finish: d => {
        const what = d.type === 'files' ? d.path : d.type === 'vols' ? d.vols.map(l => l + ':').join(', ') : 'the system state', when = S.fmtDate(good[+d.run].at);
        S.did(`Recovered ${what} on ${c.name} from the backup of ${when}`, `<p>${d.type === 'files' ? (d.to === 'alt' ? 'The item was restored to <b>' + h(d.alt) + '</b>, next to the live data. The safest way: the user compares both and keeps what they need.' : d.exist === 'over' ? '<gl-i class=warn></gl-i> The live version was <b>overwritten</b> with the one from the backup. Everything changed since that backup is gone — always confirm that with the user first.' : 'The item is back in its original folder. Where a file already existed, Windows kept both (the recovered one carries the backup date in its name).') : d.type === 'vols' ? '<gl-i class=warn></gl-i> The whole volume was replaced by its state at the time of the backup. Every change made since is lost.' : 'The registry and system files were rolled back to the backup. The server must restart to finish.'}</p><p>Before a restore from backup, check <b>Previous Versions</b> (shadow copies) on the share: it is quicker and the user can often do it alone.</p>`);
        S.toast(`Recovery of ${h(what)} completed successfully.`, 'ok', WBT); S.render(WB);
      }
    });
  }
  function wbPerf(c) {
    const p = PX(c), cur = p.wsbPerf || 'normal';
    const m = S.modal({
      title: 'Optimize Backup Performance', width: 500,
      body: `<div class="frm" data-x="wsb.a.perf"><p>You can optimize backup and server performance by choosing one of the following settings when backing up full volumes.</p>${radio('pf', 'normal', cur, '<b>Normal backup performance</b><br><span class="muted">The time to create the backup is proportional to the size of the data being backed up.</span>')}${radio('pf', 'fast', cur, '<b>Faster backup performance</b><br><span class="muted">Increases the backup speed by tracking the changes between the last backup and the current backup. This might reduce the disk throughput by up to 200 percent.</span>')}${radio('pf', 'custom', cur, '<b>Custom</b>', '', 'disabled')}</div>`,
      buttons: [{ label: 'OK', primary: true, onClick: () => { p.wsbPerf = m.$('[name=pf]:checked').value; S.did(`Set backup performance on ${c.name} to ${p.wsbPerf === 'fast' ? 'faster (incremental)' : 'normal'}`, '<p><b>Faster</b> makes each backup incremental: Windows keeps track of changed blocks all day, so the nightly backup is short — at the price of slower disk writes during the day. Avoid it on a busy file or database server.</p>'); S.commit(); } }, { label: 'Cancel' }]
    });
  }
  function wbDetails(c, r, title) {
    const b = wbak(c);
    if (!r) return S.alert(WBT, 'No backup has run on this server yet.');
    const end = new Date(new Date(r.at).getTime() + (r.ok ? 60000 * Math.max(4, Math.round(r.gb / 2.6)) : 95000)).toISOString();
    S.modal({ title: title || 'Backup - ' + S.fmtDate(r.at), width: 500, body: `<div class="frm" data-x="${r.ok ? 'wsb.msg.ok' : 'wsb.msg.fail'}">${kvs([['Status:', r.ok ? 'Successful' : '<b class="sf-warn">Failed</b>'], ['Type:', h(r.kind || 'Scheduled')], ['Start time:', S.fmtDate(r.at)], ['End time:', S.fmtDate(end)], ['Backup location:', h(wbTarget(c, b.sched.target))], ['Data transferred:', r.ok ? lim(r.gb) : '0 KB']])}${r.ok ? `<div class="sf-grid"><table><thead><tr><th>Item</th><th>Status</th></tr></thead><tbody>${(b.sched.items.length ? b.sched.items : ['C:']).map(i => `<tr><td>${h(i)}</td><td>Completed.</td></tr>`).join('')}</tbody></table></div>` : `<fieldset><legend>Errors</legend><p class="sf-warn">${h(r.err || 'The backup operation stopped before completing.')}</p></fieldset>`}</div>`, buttons: [{ label: 'OK', primary: true }] });
  }
  function wbAll(c) {
    const b = wbak(c), good = b.runs.filter(r => r.ok);
    S.modal({ title: 'All Backups', width: 520, body: `<div class="frm" data-x="wsb.all">${kvs([['Backup location:', h(wbTarget(c, b.sched.target))], ['Total backups:', isUnc(b.sched.target) ? Math.min(1, good.length) + ' copy' : good.length + ' copies']])}<div class="sf-grid"><table><thead><tr><th>Backup time</th><th>Type</th><th>Size</th><th>Can recover</th></tr></thead><tbody>${good.map(r => `<tr><td>${S.fmtDate(r.at)}</td><td>${h(r.kind || 'Scheduled')}</td><td>${lim(r.gb)}</td><td>Files, Volumes, System state</td></tr>`).join('') || '<tr><td colspan="4" class="muted">There are no backups.</td></tr>'}</tbody></table></div><p class="note">When the backup disk fills up, the next backup fails. Old versions are removed with <b>Delete Old Backups…</b> in the Actions pane (the real console leaves that to <code>wbadmin delete backup -keepVersions:n</code>).</p></div>`, buttons: [{ label: 'OK', primary: true }] });
  }
  // Delete Old Backups…: keep the newest n versions. In real Windows this is the command "wbadmin delete backup -keepVersions:n".
  function wbPrune(c) {
    const b = wbak(c), good = b.runs.filter(r => r.ok), T = 'Delete Old Backups';
    const m = S.modal({
      title: T, width: 460,
      body: `<div class="frm" data-x="wsb.a.prune"><p>Old backups are deleted to free space on the backup storage location. The newest versions are kept.</p>${kvs([['Backup location:', h(wbTarget(c, b.sched.target))], ['Versions available:', String(good.length)], ['Oldest version:', good.length ? S.fmtDate(good[good.length - 1].at) : '—']])}<label>Number of newest versions to keep:<input type="text" class="sf-num" id="wp-keep" value="${Math.max(1, Math.min(3, good.length))}"></label><p class="note"><gl-i class=warn></gl-i> A deleted backup version cannot be brought back. Check the retention policy before you delete anything.</p></div>`,
      buttons: [{ label: 'Delete', primary: true, onClick: () => { const keep = Math.round(+m.$('#wp-keep').value); if (!(keep >= 1)) return bad(T, 'Keep at least one backup version.'); return ok(T, S.srvAct.backupPrune(c, keep)); } }, { label: 'Cancel' }]
    });
  }
  const wbConnect = () => connect(WB, 'wsb.a.connect', { only: c => S.isServer(c), check: c => !S.isServer(c) || !S.srvHas(c, 'Windows-Server-Backup') ? `Windows Server Backup is not installed on <b>${h(c.name)}</b>. Install the Windows Server Backup feature on that server first.` : '' });
  function wbPage(c) {
    const b = wbak(c), s = srvOf(c), last = b.runs[0], good = b.runs.filter(r => r.ok), sc = b.sched, tv = sc.target && !isUnc(sc.target) ? s.vols[sc.target[0]] : null;
    const week = b.runs.filter(r => Date.now() - new Date(r.at).getTime() < 8 * DAY).slice(0, 12);
    return `<div class="wb" data-scroll="wbpage"><div class="wb-h" data-x="wsb.local">${S.app(WB, 32)}<div><b>Local Backup</b><span>You can perform a single backup or schedule a regular backup using this application.</span></div></div>
      ${sc.on ? '' : `<div class="wb-warn" data-x="wsb.nosched">${S.ic('warn')} No backup has been configured for this computer. Use the Backup Schedule Wizard or the Backup Once Wizard to perform a regular or one-time backup.</div>`}
      <h4 data-x="wsb.messages">Messages <span>(Activity from last week, double click on the message to see details)</span></h4>
      <div class="mmc-list wb-msgs"><table><thead><tr><th data-x="wsb.col.time">Time</th><th data-x="wsb.col.message">Message</th><th data-x="wsb.col.desc">Description</th></tr></thead><tbody>${week.map(r => { const i = b.runs.indexOf(r); return `<tr data-id="run:${i}" data-x="${r.ok ? 'wsb.msg.ok' : 'wsb.msg.fail'}" class="${wbUI.pick === 'run:' + i ? 'sel' : ''}"><td><span class="ti">${r.ok ? IC.okDot : IC.errDot}</span>${S.fmtDate(r.at)}</td><td>Backup</td><td>${r.ok ? 'Successful' : 'Failed — ' + h(r.err || '')}</td></tr>`; }).join('') || '<tr><td colspan="3" class="muted">There are no messages from the last week.</td></tr>'}</tbody></table></div>
      <h4>Status</h4><div class="wb-cards">
        <div class="wb-card" data-x="wsb.last"><b>Last Backup</b>${kvs([['Status:', last ? (last.ok ? `${IC.okDot} Successful` : `${IC.errDot} <span class="sf-warn">Failed</span>`) : '—'], ['Time:', last ? S.fmtDate(last.at) : '—']])}<button class="sf-lnk" data-act="d-last" data-x="wsb.a.details">View details</button></div>
        <div class="wb-card" data-x="wsb.next"><b>Next Backup</b>${kvs([['Status:', sc.on ? 'Scheduled' : 'Not scheduled'], ['Time:', sc.on ? S.fmtDate(wbNext(sc.time).toISOString()) : '—']])}<button class="sf-lnk" data-act="d-next" data-x="wsb.a.details">View details</button></div>
        <div class="wb-card" data-x="wsb.all"><b>All Backups</b>${kvs([['Total backups:', (isUnc(sc.target) ? Math.min(1, good.length) : good.length) + ' copies'], ['Latest copy:', good.length ? S.fmtDate(good[0].at) : '—'], ['Oldest copy:', good.length ? S.fmtDate(good[isUnc(sc.target) ? 0 : good.length - 1].at) : '—']])}<button class="sf-lnk" data-act="d-all" data-x="wsb.a.details">View details</button></div></div>
      ${sc.on ? `<h4>Scheduled Backup</h4><div class="wb-cards"><div class="wb-card wide" data-x="wsb.sched"><b>Settings</b>${kvs([['Backup items:', sc.items.map(h).join(', ') || '—'], ['Files excluded:', 'None'], ['Advanced option:', 'VSS Copy Backup'], ['Destination:', h(wbTarget(c, sc.target))], ['Backup time:', 'Every day ' + h(sc.time)]])}</div>
        <div class="wb-card" data-x="wsb.dest"><b>Destination usage</b>${kvs(tv ? [['Name:', h(volName(stor(c), sc.target[0]))], ['Capacity:', g2(tv.size)], ['Used space:', g2(tv.used)], ['Free space:', `<span class="${S.srvLow(tv) ? 'sf-warn' : ''}">${g2(S.SRV.free(tv))}</span>`], ['Backups available:', good.length + ' copies']] : [['Name:', h(sc.target)], ['Capacity:', '—'], ['Backups available:', Math.min(1, good.length) + ' copy']])}${tv ? `<span class="sf-bar ${S.srvLow(tv) ? 'full' : ''}"><i style="width:${S.SRV.pct(tv)}%"></i></span>` : ''}</div></div>` : ''}</div>`;
  }
  S.views.wbadmin = {
    render(root) {
      const c = S.host(WB), b = wbak(c), via = S.hostVia(WB), net = via === 'mmc' && !S.reachable(c);
      const menu = () => [{ label: 'Backup Schedule…', x: 'wsb.a.schedule', onClick: () => wbSchedule(c) }, { label: 'Backup Once…', x: 'wsb.a.once', onClick: () => wbOnce(c) }, { label: 'Recover…', x: 'wsb.a.recover', onClick: () => wbRecover(c) }, { label: 'Configure Performance Settings…', x: 'wsb.a.perf', onClick: () => wbPerf(c) }, { label: 'Delete Old Backups…', x: 'wsb.a.prune', onClick: () => wbPrune(c) }, { label: 'Connect To Another Server…', x: 'wsb.a.connect', onClick: wbConnect }, { sep: 1 }, { label: 'Refresh', onClick: () => S.render(WB) }];
      const none = blocked('Windows Server Backup is not installed on this computer', S.isServer(c) ? `<p>To use Windows Server Backup on <b>${h(c.name)}</b>, install the <b>Windows Server Backup</b> feature: Server Manager › Manage › Add Roles and Features › Features.</p><p><code>Install-WindowsFeature Windows-Server-Backup</code></p>` : `<p><b>${h(c.name)}</b> runs ${h(c.os)}. Windows Server Backup exists only on Windows Server. To look at the backups of a server, connect this console to it or sign in to the server with Remote Desktop.</p>`, 'wsb.notinstalled', `<button class="btn primary" data-act="connect" data-x="wsb.a.connect">Connect To Another Server…</button>${S.isServer(c) && S.views.srvmgr ? ' <button class="btn" data-act="srvmgr">Open Server Manager</button>' : ''}`);
      const right = net ? blocked(`Cannot connect to ${h(c.name)}`, '<p>Windows Server Backup could not connect to the server. The RPC server is unavailable.</p>', 'wsb.notinstalled', '<button class="btn primary" data-act="connect" data-x="wsb.a.connect">Connect To Another Server…</button>') : !b ? none : wbUI.sel === 'root' ? `<div class="sf-link" data-x="wsb.root"><div class="sf-link-i">${S.app(WB, 32)}</div><div><h3>Windows Server Backup (${h(local(WB))})</h3><p>You can use Windows Server Backup to back up and recover this server: the full server, selected volumes, the system state, or individual files and folders.</p><p class="sf-btns"><button class="btn primary" data-act="sel" data-id="local">Local Backup</button></p></div></div>` : wbPage(c);
      const okk = !!b && !net;
      root.innerHTML = con({
        app: WB, p: 'wsb', title: 'wbadmin - [Windows Server Backup (' + local(WB) + ')' + (okk && wbUI.sel === 'local' ? '\\Local Backup]' : ']'),
        tree: `<div class="tn top ${wbUI.sel === 'root' ? 'sel' : ''}" data-act="sel" data-id="root" data-x="wsb.root"><span class="tw"></span><span class="ti">${S.app(WB, 16)}</span>Windows Server Backup (${h(local(WB))})</div>${okk ? `<div class="tn ${wbUI.sel === 'local' ? 'sel' : ''}" data-act="sel" data-id="local" data-x="wsb.local" style="padding-left:26px"><span class="tw"></span><span class="ti">${IC.backup}</span>Local Backup</div>` : ''}`,
        right, actions: actionsPane(WB, [[okk ? 'Local Backup' : 'Windows Server Backup', okk ? menu() : [{ label: 'Connect To Another Server…', x: 'wsb.a.connect', onClick: wbConnect }]]]),
        tools: tb('back', 'back', 'Back', 'wsb.root', true) + tb('fwd', 'fwd', 'Forward', 'wsb.root', true) + '<span class="tsep"></span>' + tb('refresh', 'refresh', 'Refresh', 'wsb.root') + tb('help', 'help', 'Help', 'wsb.window'),
        status: `<span>${h(c.name)}</span><span>${okk ? (b.sched.on ? 'Scheduled daily at ' + h(b.sched.time) : 'No scheduled backup') : ''}</span><span>${okk ? 'Tip: the wizards are in the Actions pane on the right' : ''}</span>`
      });
      root.onclick = e => {
        if (actClick(WB, e)) return;
        const a = e.target.closest('[data-act]');
        if (!a) { const r = e.target.closest('tr[data-id]'); if (r && wbUI.pick !== r.dataset.id) { wbUI.pick = r.dataset.id; S.render(WB); } return; }
        const name = a.dataset.act;
        if (stdMenu(name, e, a, { app: WB, p: 'wsb' })) return;
        if (name === 'm-action') return S.ctx(e, okk ? menu() : [{ label: 'Connect To Another Server…', x: 'wsb.a.connect', onClick: wbConnect }], a);
        if (name === 'connect') return wbConnect();
        if (name === 'srvmgr') return openTool('srvmgr', WB);
        if (name === 'help') return S.explain('wsb.window', true);
        if (name === 'refresh') return S.render(WB);
        if (name === 'd-last') return wbDetails(c, b.runs[0], 'Last Backup');
        if (name === 'd-all') return wbAll(c);
        if (name === 'd-next') return b.sched.on ? S.alert('Next Backup', `Status: Scheduled<br>Time: <b>${S.fmtDate(wbNext(b.sched.time).toISOString())}</b><br>Destination: ${h(wbTarget(c, b.sched.target))}<br>Items: ${b.sched.items.map(h).join(', ')}`) : S.alert('Next Backup', 'No backup is scheduled on this server.', null, 'warn');
        if (name === 'sel') { wbUI.sel = a.dataset.id; S.render(WB); }
      };
      root.ondblclick = e => { const r = e.target.closest('tr[data-id]'); if (r && b) wbDetails(c, b.runs[+gk(r.dataset.id)[1]]); };
      root.oncontextmenu = e => { e.stopPropagation(); e.preventDefault(); if (okk && e.target.closest('.wb, .tn')) S.ctx(e, menu()); };
    },
    closed() { wbTimers.splice(0).forEach(clearInterval); wbUI.pick = null; wbUI.sel = 'local'; }
  };

  // ===========================================================================
  // 5. PRINT MANAGEMENT
  // ===========================================================================
  const PM = 'printmgmt', PMT = 'Print Management';
  const pmUI = { sel: 'prn', open: { root: 1, cf: 1, ps: 1, srv: 1 }, pick: null, back: [], fwd: [] };
  const PMP = { cf: 'root', ps: 'root', dep: 'root', fall: 'cf', fdrv: 'cf', fnr: 'cf', fjobs: 'cf', srv: 'ps', drv: 'srv', forms: 'srv', ports: 'srv', prn: 'srv' };
  const FORMS = [['A3', '297.0mm', '420.0mm'], ['A4', '210.0mm', '297.0mm'], ['A5', '148.0mm', '210.0mm'], ['B4 (JIS)', '257.0mm', '364.0mm'], ['Envelope C5', '162.0mm', '229.0mm'], ['Envelope DL', '110.0mm', '220.0mm'], ['Executive', '184.1mm', '266.7mm'], ['Legal', '215.9mm', '355.6mm'], ['Letter', '215.9mm', '279.4mm'], ['Tabloid', '279.4mm', '431.8mm']];
  const CATALOG = { Brother: ['Brother Universal Printer (BR-Script3)', 'Brother Mono Universal Printer (PCL)'], Canon: ['Canon Generic Plus PCL6', 'Canon Generic Plus UFR II'], Epson: ['EPSON Universal Print Driver'], HP: ['HP Universal Printing PCL 6', 'HP Universal Printing PS'], Kyocera: ['Kyocera Classic Universaldriver KPDL'], Lexmark: ['Lexmark Universal v2 XL'], Microsoft: ['Generic / Text Only', 'Microsoft IPP Class Driver'], Xerox: ['Xerox Global Print Driver PCL6'], Zebra: ['ZDesigner ZD421-203dpi ZPL'] };
  const DVER = n => '6.' + (1 + hash(n) % 8) + '.' + (hash(n + 'v') % 10) + '.' + (20000 + hash(n) % 5000);
  // The print server this console manages: on your own PC it is the RSAT console looking at BW-PRINT01, anywhere else the computer itself.
  const pmServer = c => c.id === S.MYPC ? (S.obj('c-print01') || c) : c;
  function pmData(ps) {
    const s = srvOf(ps);
    if (s && (s.printers || S.srvHas(ps, 'Print-Server'))) { s.printers = s.printers || []; s.drivers = s.drivers || []; return s; }
    return { fake: true, printers: [{ name: 'Microsoft Print to PDF', model: 'Microsoft Print To PDF', driver: 'Microsoft Print To PDF', port: 'PORTPROMPT:', ip: '', loc: '', shared: false, listed: false, paused: false, jobs: [] }], drivers: [['Microsoft Print To PDF', 'x64', 'Type 4 - User Mode', '10.0.22621.1']] };
  }
  // '' = fine · 'none' the console does not exist here · 'net' the server cannot be reached · 'spool' its Print Spooler is stopped
  function pmWhy(c, ps) {
    if (S.isServer(c) && !S.srvHas(c, 'Print-Services') && !S.srvHas(c, 'RSAT-Print-Services') && !S.srvHas(c, 'Print-Server')) return 'none';
    if ((ps.id !== c.id || S.hostVia(PM) === 'mmc') && !S.reachable(ps)) return 'net';
    if (S.svc && S.svc.state(ps, 'Spooler') !== 'Running') return 'spool';
    return '';
  }
  const pmx = ps => { const p = PX(ps); if (!p.ports) p.ports = []; if (!p.deployed) p.deployed = ps.id === 'c-print01' ? [{ printer: 'Floor2-Colour', gpo: 'BW-Printers', per: 'user' }] : []; return p; };
  const pStat = p => p.paused ? 'Paused' : p.jobs.some(j => j.err) ? 'Error' : p.jobs.length ? 'Printing' : 'Ready';
  // What the Status column of the queue says. A document in error at the front holds up everything behind it: those simply wait (blank status).
  const jStat = (p, j, i) => { const stuck = p.jobs.findIndex(x => x.err); return j.err ? 'Error - Printing' : j.hold ? 'Paused' : p.paused || stuck >= 0 ? '' : i === p.jobs.findIndex(x => !x.hold) ? 'Printing' : ''; };
  const kb = n => typeof n === 'number' ? (n >= 1024 ? r1(n / 1024) + ' MB' : Math.round(n) + ' KB') : String(n == null ? '' : n);
  const unc = (ps, p) => '\\\\' + ps.name + '\\' + (p.share || p.name);
  const gpoNames = () => { try { const g = (S.ext('gpo') || {}).gpos; return (Array.isArray(g) ? g : Object.values(g || {})).map(x => x.name).filter(Boolean); } catch (e) { return ['Default Domain Policy']; } };
  function pmPorts(ps) {
    const d = pmData(ps), x = pmx(ps), seen = {}, out = [];
    d.printers.forEach(p => { if (p.port && !seen[p.port]) { seen[p.port] = 1; out.push({ name: p.port, kind: /^IP_|^\d/.test(p.port) ? 'Standard TCP/IP Port' : 'Local Port', ip: p.ip || '' }); } });
    x.ports.forEach(p => { if (!seen[p.name]) { seen[p.name] = 1; out.push({ name: p.name, kind: 'Standard TCP/IP Port', ip: p.ip, added: true }); } });
    ['COM1:', 'FILE:', 'LPT1:', 'PORTPROMPT:'].forEach(n => { if (!seen[n]) out.push({ name: n, kind: n === 'PORTPROMPT:' ? 'Local Port' : n === 'FILE:' ? 'Print to File' : n === 'LPT1:' ? 'Printer Port' : 'Serial Port', ip: '' }); });
    out.forEach(o => { o.used = d.printers.filter(p => p.port === o.name).map(p => p.name); });
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }
  const pmRefuse = (ps, d) => d.fake ? (S.alert(PMT, `<b>${h(ps.name)}</b> is not a print server. Brightwave's printers are installed once, on <b>BW-PRINT01</b>, and every PC connects to them there.<br><br>Open Print Management on your own PC (it manages BW-PRINT01) or sign in to BW-PRINT01 with Remote Desktop.`, null, 'warn'), true) : false;

  // ---- the print queue window --------------------------------------------------
  function queueWin(ps, name) {
    let sel = null;
    const d = pmData(ps), find = () => d.printers.find(x => x.name === name);
    if (!find()) return;
    const m = S.modal({ title: `${name} on ${ps.name}`, width: 760, cls: 'sf-queue', body: '', buttons: [{ label: 'Close', primary: true }] });
    const draw = () => {
      const p = find(); if (!p || !document.body.contains(m.root)) return;
      if (!p.jobs.some(j => String(j.id) === String(sel))) sel = null;
      const j = p.jobs.find(x => String(x.id) === String(sel));
      m.body.innerHTML = `<div class="pq"><div class="pq-bar"><button class="btn" data-q="pause" data-x="pm.q.pauseprinter">${p.paused ? 'Resume Printing' : 'Pause Printing'}</button><button class="btn" data-q="cancelall" data-x="pm.q.cancelall" ${p.jobs.length ? '' : 'disabled'}>Cancel All Documents</button><span class="tsep"></span>
          <button class="btn" data-q="jpause" data-x="pm.q.pause" ${j && !j.hold && !j.err ? '' : 'disabled'}>Pause</button><button class="btn" data-q="jresume" data-x="pm.q.pause" ${j && j.hold ? '' : 'disabled'}>Resume</button><button class="btn" data-q="jrestart" data-x="pm.q.restart" ${j ? '' : 'disabled'}>Restart</button><button class="btn" data-q="jcancel" data-x="pm.q.cancel" ${j ? '' : 'disabled'}>Cancel</button></div>
        <div class="mmc-list pq-list" data-x="pm.q.window"><table><thead><tr><th data-x="pm.q.col.doc">Document Name</th><th data-x="pm.q.col.status">Status</th><th data-x="pm.q.col.owner">Owner</th><th data-x="pm.q.col.pages">Pages</th><th data-x="pm.q.col.size">Size</th><th data-x="pm.q.col.submitted">Submitted</th><th>Port</th></tr></thead><tbody>${p.jobs.map((x, i) => `<tr data-j="${h(x.id)}" data-x="${x.err ? 'pm.q.stuck' : 'pm.q.job'}" class="${String(x.id) === String(sel) ? 'sel' : ''} ${x.err ? 'pq-err' : ''}"><td><span class="ti">${I.rec}</span>${h(x.doc)}</td><td>${jStat(p, x, i)}</td><td>${h(x.owner)}</td><td>${h(x.pages)}</td><td>${h(kb(x.kb != null ? x.kb : x.size))}</td><td>${x.at ? S.fmtDate(x.at) : ''}</td><td>${i === 0 ? h(p.port) : ''}</td></tr>`).join('') || ''}</tbody></table></div>
        <div class="pq-status">${p.jobs.length} document(s) in queue${p.paused ? ' &nbsp;·&nbsp; <b>Paused</b>' : p.jobs.some(x => x.err) ? ' &nbsp;·&nbsp; <b class="sf-warn">Error</b> — the first document will not print and is holding up the rest' : ''}</div></div>`;
      m.$$('[data-j]').forEach(r => { r.onclick = () => { sel = r.dataset.j; draw(); }; r.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); sel = r.dataset.j; draw(); S.ctx(e, [{ label: 'Pause', x: 'pm.q.pause', onClick: () => run('jpause') }, { label: 'Restart', x: 'pm.q.restart', onClick: () => run('jrestart') }, { label: 'Cancel', x: 'pm.q.cancel', onClick: () => run('jcancel') }, { sep: 1 }, { label: 'Properties', disabled: true }]); }; });
      m.$$('[data-q]').forEach(b => b.onclick = () => run(b.dataset.q));
    };
    const run = k => {
      const p = find(), j = p.jobs.find(x => String(x.id) === String(sel));
      if (k === 'pause') { S.did(`${p.paused ? 'Resumed' : 'Paused'} printing on ${name}`, p.paused ? '<p>The printer takes documents from the queue again, in the order they arrived.</p>' : '<p>A paused printer still <b>accepts</b> documents but prints none of them: they wait in the queue. Pause before you change toner or clear a jam, so nothing is lost — and remember to resume, a forgotten pause looks exactly like a broken printer.</p>'); S.srvAct.printerSet(ps, name, { paused: !p.paused }); }
      else if (k === 'cancelall') return S.confirm('Printers', `Are you sure you want to cancel all documents for '${h(name)}'?`, () => { S.srvAct.jobCancel(ps, name, null); draw(); });
      else if (!j) return;
      else if (k === 'jcancel') return S.confirm('Printers', 'Are you sure you want to cancel the document?', () => { S.srvAct.jobCancel(ps, name, j.id); draw(); });
      else if (k === 'jpause') { j.hold = true; S.did(`Paused a document on ${name}`, '<p>Only this document waits; the ones behind it print. Useful to let an urgent job overtake a 400-page report.</p>'); S.commit(); }
      else if (k === 'jresume') { delete j.hold; S.commit(); }
      else if (k === 'jrestart') { if (j.err) { S.did(`Restarted a document on ${name}`, '<p>The spooler sent the document to the printer again from page 1 — and it failed again. The data of this job is damaged; restarting never repairs that.</p><p>The fix is to <b>Cancel</b> it. Everything behind it then prints, and the user simply prints the document again.</p>'); S.toast('The document was restarted, but it went back to "Error - Printing".', 'warn', PMT); S.save(); } else { S.did(`Restarted a document on ${name}`, '<p>The document prints again from the first page — handy after a paper jam swallowed half of it.</p>'); S.save(); } }
      draw();
    };
    draw();
    return m;
  }
  // ---- printer dialogs ----------------------------------------------------------
  function testPage(ps, p) {
    const blockedBy = p.paused ? 'paused' : p.jobs.some(j => j.err) ? 'stuck' : '';
    if (blockedBy) { p.jobs.push({ id: p.jobs.reduce((n, j) => Math.max(n, +j.id || 0), 0) + 1, doc: 'Test Page', owner: (S.obj('u-you') || { sam: 'Administrator' }).sam, pages: 1, kb: 96, at: new Date().toISOString() }); }
    S.did(`Sent a test page to ${p.name}`, blockedBy ? `<p>The test page joined the queue and is waiting: the printer is ${blockedBy === 'paused' ? '<b>paused</b>' : 'held up by a document in <b>Error</b> at the front of the queue'}. A test page that never comes out tells you the problem is on the <b>server side</b>, not the user's PC.</p>` : '<p>The test page printed. That proves the whole chain: driver, spooler, port, network and the device itself. If one user still cannot print, the fault is on <b>their</b> PC or their connection to the shared printer.</p>');
    S.commit();
    S.alert(p.name, 'A test page has been sent to your printer.<br><br>This page briefly demonstrates the printer\'s ability to print graphics and text, and it provides technical information about the printer. Use the printer troubleshooter if the test page does not print correctly.');
  }
  function printerProps(ps, name, tab) {
    const data = pmData(ps), p = data.printers.find(x => x.name === name); if (!p) return;
    const ro = data.fake ? 'disabled' : '', ports = pmPorts(ps);
    const d = { name: p.name, loc: p.loc || '', comment: p.comment || '', shared: !!p.shared, share: p.share || p.name, listed: !!p.listed, port: p.port, driver: p.driver, render: p.render !== false, avail: 'always', prio: p.prio || 1 };
    const colour = /colou?r|C3\d|iR-ADV C/i.test(p.model + p.name);
    const m = tabDlg(p.name + ' Properties', [
      ['General', 'pm.p.general', () => `<div class="sf-prop-h">${IC.printer}<input type="text" data-f="name" value="${h(d.name)}" ${ro}></div><label data-x="pm.p.location">Location:<input type="text" data-f="loc" value="${h(d.loc)}" ${ro}></label><label>Comment:<input type="text" data-f="comment" value="${h(d.comment)}" ${ro}></label>${kvs([['Model:', h(p.model || p.driver)]])}<fieldset><legend>Features</legend>${kvs([['Colour:', colour ? 'Yes' : 'No'], ['Double-sided:', 'Yes'], ['Staple:', colour ? 'Yes' : 'No'], ['Speed:', colour ? '26 ppm' : '45 ppm'], ['Maximum resolution:', '1200 dpi'], ['Paper available:', 'A4' + (colour ? ', A3' : '')]])}</fieldset><p class="sf-btns"><button class="btn" disabled>Preferences…</button><button class="btn" id="pp-test" data-x="pm.m.test">Print Test Page</button></p>`],
      ['Sharing', 'pm.p.sharing', () => `<p class="note">If you share this printer, only users on your network with a username and password for this computer can print to it.</p><label class="ck" data-x="pm.p.share"><input type="checkbox" data-f="shared" ${d.shared ? 'checked' : ''} ${ro}><span>Share this printer</span></label><label data-x="pm.p.share">Share name:<input type="text" data-f="share" value="${h(d.share)}" ${ro}></label><label class="ck" data-x="pm.p.render"><input type="checkbox" data-f="render" ${d.render ? 'checked' : ''} ${ro}><span>Render print jobs on client computers</span></label><label class="ck" data-x="pm.p.listed"><input type="checkbox" data-f="listed" ${d.listed ? 'checked' : ''} ${ro}><span>List in the directory</span></label><fieldset><legend>Drivers</legend><p>If this printer is shared with users running different versions of Windows, you may want to install additional drivers.</p><p class="sf-btns"><button class="btn" disabled>Additional Drivers…</button></p></fieldset>`],
      ['Ports', 'pm.p.ports', () => `<p>Print to the following port(s). Documents will print to the first free checked port.</p><div class="sf-grid" data-x="pm.p.ports"><table><thead><tr><th>Port</th><th>Description</th><th>Printer</th></tr></thead><tbody>${ports.map(o => `<tr><td><label class="ck"><input type="radio" name="pp-port" data-f="port" value="${h(o.name)}" ${d.port === o.name ? 'checked' : ''} ${ro}><span>${h(o.name)}</span></label></td><td>${h(o.kind)}</td><td>${h(o.used.join(', '))}</td></tr>`).join('')}</tbody></table></div><p class="sf-btns"><button class="btn" id="pp-addport" data-x="pm.a.addport" ${ro}>Add Port…</button><button class="btn" disabled>Delete Port</button><button class="btn" id="pp-cfgport" data-x="pm.p.ports">Configure Port…</button></p><label class="ck"><input type="checkbox" checked disabled><span>Enable bidirectional support</span></label><label class="ck"><input type="checkbox" disabled><span>Enable printer pooling</span></label>`],
      ['Advanced', 'pm.p.advanced', () => `<label class="ck"><input type="radio" checked disabled><span>Always available</span></label><label class="ck"><input type="radio" disabled><span>Available from 00:00 to 00:00</span></label><label>Priority:<input type="text" class="sf-num" data-f="prio" value="${h(d.prio)}" ${ro}></label><label data-x="pm.p.driver">Driver:<span class="inline"><select data-f="driver" ${ro}>${data.drivers.map(x => `<option ${x[0] === d.driver ? 'selected' : ''}>${h(x[0])}</option>`).join('')}</select><button class="btn" disabled>New Driver…</button></span></label><fieldset data-x="pm.p.spool"><legend>Spooling</legend><label class="ck"><input type="radio" checked disabled><span>Spool print documents so program finishes printing faster — start printing immediately</span></label><label class="ck"><input type="radio" disabled><span>Print directly to the printer</span></label></fieldset><label class="ck"><input type="checkbox" disabled><span>Hold mismatched documents</span></label><label class="ck"><input type="checkbox" checked disabled><span>Print spooled documents first</span></label><label class="ck"><input type="checkbox" disabled><span>Keep printed documents</span></label><label class="ck"><input type="checkbox" checked disabled><span>Enable advanced printing features</span></label><p class="sf-btns"><button class="btn" id="pp-defaults" data-x="pm.m.defaults" ${ro}>Printing Defaults…</button><button class="btn" disabled>Print Processor…</button><button class="btn" disabled>Separator Page…</button></p>`],
      ['Security', 'pm.p.security', () => `<p>Group or user names:</p><div class="sf-box sf-acl"><div class="sf-aclrow">${IC.group}<span>Everyone</span><em>Print</em></div><div class="sf-aclrow">${IC.user}<span>CREATOR OWNER</span><em>Manage documents</em></div><div class="sf-aclrow">${IC.group}<span>Administrators (${h(ps.name)}\\Administrators)</span><em>Print, Manage this printer, Manage documents</em></div><div class="sf-aclrow">${IC.group}<span>Print Operators (${h(S.NETBIOS)}\\Print Operators)</span><em>Print, Manage this printer, Manage documents</em></div></div><p class="note"><b>Print</b> = send documents and manage your own. <b>Manage documents</b> = pause, restart and cancel anybody's documents. <b>Manage this printer</b> = change these properties.</p><p class="sf-btns"><button class="btn" disabled>Add…</button><button class="btn" disabled>Remove</button><button class="btn" disabled>Advanced</button></p>`],
      ['Device Settings', 'pm.p.device', () => `<div class="sf-box sf-sum"><b>Form To Tray Assignment</b><br>&nbsp;&nbsp;Printer Auto Select: A4<br>&nbsp;&nbsp;Tray 1 (Manual): A4<br>&nbsp;&nbsp;Tray 2: A4<br>${colour ? '&nbsp;&nbsp;Tray 3: A3<br>' : ''}<b>Installable Options</b><br>&nbsp;&nbsp;Duplex Unit (for 2-Sided Printing): Installed<br>&nbsp;&nbsp;Printer Memory: 1024 MB<br>&nbsp;&nbsp;${colour ? 'Finisher / Stapler: Installed' : 'Tray 3: Not Installed'}</div>`]
    ], {
      width: 480, d, cls: 'sf-props',
      apply: () => {
        if (data.fake) return;
        const nm = String(d.name || '').trim(), T = p.name + ' Properties';
        if (!nm) return bad(T, 'The printer name cannot be empty.');
        if (nm !== p.name && data.printers.some(x => x.name.toLowerCase() === nm.toLowerCase())) return bad(T, `A printer named '${h(nm)}' already exists on this print server.`);
        if (d.shared && !String(d.share || '').trim()) return bad(T, 'Type a share name for the printer.');
        const port = ports.find(o => o.name === d.port) || {}, old = p.name;
        const patch = { name: nm, loc: d.loc.trim(), comment: d.comment.trim(), shared: !!d.shared, share: String(d.share || nm).trim(), listed: !!d.shared && !!d.listed, render: !!d.render, port: d.port, ip: port.ip || (d.port === p.port ? p.ip : ''), driver: d.driver, prio: Math.max(1, Math.min(99, Math.round(+d.prio) || 1)) };
        const what = [];
        if (patch.name !== p.name) what.push('<li><b>Renamed</b>: every PC is connected to <code>\\\\' + h(ps.name) + '\\' + h(old) + '</code>. Those connections now point at nothing, so everybody must be connected again (or the GPO that deploys it updated).</li>');
        if (patch.shared !== !!p.shared) what.push(patch.shared ? '<li><b>Shared</b>: users can now connect to it over the network.</li>' : '<li><b>No longer shared</b>: the printer still exists on the server, but no PC can reach it. Every user loses it at once.</li>');
        if (patch.port !== p.port) what.push('<li><b>Port changed</b>: the queue now sends to ' + h(patch.port) + (patch.ip ? ' (' + patch.ip + ')' : '') + '. This is how you redirect a queue to a replacement device when the old one dies — users notice nothing.</li>');
        if (patch.driver !== p.driver) what.push('<li><b>Driver changed</b>: clients download the new driver the next time they connect. A wrong driver prints pages of gibberish.</li>');
        if (patch.listed !== !!p.listed) what.push(patch.listed ? '<li><b>Listed in the directory</b>: users find it with "Add a printer".</li>' : '<li><b>Removed from the directory</b>: it no longer shows up in searches, but existing connections keep working.</li>');
        S.did(`Changed the properties of ${old} on ${ps.name}`, what.length ? '<ul>' + what.join('') + '</ul>' : '<p>Location and comment are what users see when they pick a printer — a clear location ("Floor 2, next to the kitchen") saves tickets.</p>');
        pmx(ps).deployed.forEach(x => { if (x.printer === old) x.printer = nm; });
        if (pmUI.pick === 'p:' + old) pmUI.pick = 'p:' + nm;
        return ok(T, S.srvAct.printerSet(ps, old, patch));
      },
      wire: mm => {
        const on = (id, fn) => { const b = mm.$('#' + id); if (b) b.onclick = fn; };
        on('pp-test', () => testPage(ps, p));
        on('pp-defaults', () => printDefaults(ps, p.name));
        on('pp-addport', () => addPort(ps, () => { mm.close(); printerProps(ps, p.name, 2); }));
        on('pp-cfgport', () => { const o = ports.find(x => x.name === d.port) || {}; S.alert('Configure Standard TCP/IP Port Monitor', o.ip ? `Port name: <b>${h(o.name)}</b><br>Printer name or IP address: <b>${h(o.ip)}</b><br>Protocol: Raw &nbsp;·&nbsp; Port number: 9100<br>SNMP status enabled: Yes (community "public")` : 'This port has no settings to configure.'); });
      }
    });
    if (tab) { const b = m.$$('[data-tab]')[tab]; if (b) b.click(); }
    return m;
  }
  function printDefaults(ps, name) {
    const p = pmData(ps).printers.find(x => x.name === name); if (!p) return;
    const cur = Object.assign({ orient: 'Portrait', duplex: 'None', colour: 'Colour', paper: 'A4' }, p.defaults || {});
    const m = S.modal({
      title: p.name + ' Printing Defaults', width: 420,
      body: `<div class="frm" data-x="pm.m.defaults"><label>Orientation:<select id="pd-orient">${['Portrait', 'Landscape'].map(o => `<option ${cur.orient === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label><label>Print on Both Sides:<select id="pd-duplex">${['None', 'Flip on Long Edge', 'Flip on Short Edge'].map(o => `<option ${cur.duplex === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label><label>Colour:<select id="pd-colour">${['Colour', 'Black & White'].map(o => `<option ${cur.colour === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label><label>Paper size:<select id="pd-paper">${['A4', 'A3', 'Letter'].map(o => `<option ${cur.paper === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label></div>`,
      buttons: [{ label: 'OK', primary: true, onClick: () => { S.did(`Set the printing defaults of ${name}`, '<p><b>Printing defaults</b> on the server are what every <i>new</i> connection starts with. Setting double-sided and black-and-white here is the cheapest way to cut paper and toner — each user can still change it for one print job.</p><p>People who are already connected keep their own preferences.</p>'); return ok(PMT, S.srvAct.printerSet(ps, name, { defaults: { orient: m.$('#pd-orient').value, duplex: m.$('#pd-duplex').value, colour: m.$('#pd-colour').value, paper: m.$('#pd-paper').value } })); } }, { label: 'Cancel' }]
    });
  }
  function deployGpo(ps, name) {
    const x = pmx(ps), p = pmData(ps).printers.find(z => z.name === name), T = 'Deploy with Group Policy'; if (!p) return;
    if (!p.shared) return bad(T, 'A printer must be shared before it can be deployed with Group Policy. Share the printer first (Manage Sharing…).');
    const d = x.deployed.map(z => Object.assign({}, z)), names = gpoNames();
    const m = S.modal({ title: T, width: 560, body: '', buttons: [{ label: 'OK', primary: true, onClick: () => { x.deployed = d; S.did(`Changed the Group Policy deployment of ${name}`, '<p>A <b>deployed printer</b> is installed by Group Policy: <b>per user</b> it follows the person to any PC they sign in to, <b>per machine</b> it belongs to the PC whoever uses it (a reception desk, a meeting room).</p><p>Nobody has to add the printer by hand, and removing the deployment removes the printer again at the next policy refresh (<code>gpupdate</code>).</p>'); S.commit(); } }, { label: 'Cancel' }] });
    const draw = () => {
      m.body.innerHTML = `<div class="frm" data-x="pm.m.deploy">${kvs([['Printer name:', h(unc(ps, p))]])}<fieldset><legend>Group Policy Object</legend><label>GPO name:<select id="dg-gpo">${names.map(n => `<option ${n === 'BW-Printers' ? 'selected' : ''}>${h(n)}</option>`).join('')}</select></label><p>Deploy this printer connection to the following:</p><label class="ck"><input type="checkbox" id="dg-user" checked><span>The users that this GPO applies to (per user)</span></label><label class="ck"><input type="checkbox" id="dg-pc"><span>The computers that this GPO applies to (per machine)</span></label><p class="sf-btns"><button class="btn" id="dg-add">Add</button></p></fieldset>
        <div class="sf-grid"><table><thead><tr><th>Printer Name</th><th>GPO</th><th>Connection Type</th><th></th></tr></thead><tbody>${d.map((z, i) => `<tr><td>\\\\${h(ps.name)}\\${h(z.printer)}</td><td>${h(z.gpo)}</td><td>${z.per === 'user' ? 'Per User' : 'Per Machine'}</td><td><button class="btn sf-x" data-rm="${i}" title="Remove">✕</button></td></tr>`).join('') || '<tr><td colspan="4" class="muted">No printer is deployed with Group Policy.</td></tr>'}</tbody></table></div></div>`;
      m.$('#dg-add').onclick = () => { const gpo = m.$('#dg-gpo').value, pers = [m.$('#dg-user').checked && 'user', m.$('#dg-pc').checked && 'machine'].filter(Boolean); if (!pers.length) return bad(T, 'Select users, computers, or both.'); pers.forEach(per => { if (!d.some(z => z.printer === name && z.gpo === gpo && z.per === per)) d.push({ printer: name, gpo, per }); }); draw(); };
      m.$$('[data-rm]').forEach(b => b.onclick = () => { d.splice(+b.dataset.rm, 1); draw(); });
    };
    draw();
  }
  function renamePrinter(ps, name) {
    const data = pmData(ps), p = data.printers.find(x => x.name === name); if (!p) return;
    const m = S.modal({
      title: 'Rename Printer', width: 380, body: `<div class="frm" data-x="pm.m.rename"><label>Printer name:<input type="text" id="rn-name" value="${h(name)}"></label></div>`,
      buttons: [{ label: 'OK', primary: true, onClick: () => { const nm = m.$('#rn-name').value.trim(); if (!nm || nm === name) return !nm ? false : undefined; if (data.printers.some(x => x.name.toLowerCase() === nm.toLowerCase())) return bad(PMT, `A printer named '${h(nm)}' already exists on this print server.`); S.did(`Renamed the printer ${name} to ${nm}`, `<p><gl-i class=warn></gl-i> The share name changed with it if it was the same. Every PC that was connected to <code>\\\\${h(ps.name)}\\${h(name)}</code> has lost that printer and must connect to the new name. On a live print server you rename a printer only when it is new.</p>`); pmx(ps).deployed.forEach(z => { if (z.printer === name) z.printer = nm; }); pmUI.pick = 'p:' + nm; return ok(PMT, S.srvAct.printerSet(ps, name, { name: nm, share: !p.share || p.share === name ? nm : p.share })); } }, { label: 'Cancel' }]
    });
  }
  function deletePrinter(ps, name) {
    const data = pmData(ps), p = data.printers.find(x => x.name === name); if (!p) return;
    S.confirm(PMT, `Are you sure you want to delete the printer '<b>${h(name)}</b>'?${p.jobs.length ? `<br><br>${p.jobs.length} document(s) waiting in its queue will be lost.` : ''}`, () => {
      data.printers = data.printers.filter(x => x !== p); const x = pmx(ps); x.deployed = x.deployed.filter(z => z.printer !== name); pmUI.pick = null;
      S.did(`Deleted the printer ${name} from ${ps.name}`, '<p>The queue is gone from the print server. Every PC that was connected still shows the printer, but it is now greyed out and every print job to it fails. The driver stays installed on the server (see Drivers).</p>'); S.commit();
    });
  }
  function addPort(ps, after) {
    const x = pmx(ps), T = 'Add Standard TCP/IP Printer Port Wizard';
    const m = S.modal({
      title: T, width: 440, body: `<div class="frm" data-x="pm.a.addport"><p>Enter the printer name or IP address, and a port name for the desired device.</p><label>Printer Name or IP Address:<input type="text" id="ap-ip" placeholder="10.10.30.23" spellcheck="false"></label><label>Port Name:<input type="text" id="ap-name" spellcheck="false"></label></div>`,
      buttons: [{
        label: 'Finish', primary: true, onClick: () => {
          const ip = m.$('#ap-ip').value.trim(), nm = m.$('#ap-name').value.trim() || 'IP_' + ip;
          if (!ipOk(ip)) return bad(T, 'Enter a valid IP address, for example <b>10.10.30.23</b>.');
          if (pmPorts(ps).some(o => o.name.toLowerCase() === nm.toLowerCase())) return bad(T, 'A port with that name already exists. Choose another port name.');
          x.ports.push({ name: nm, ip });
          S.did(`Added the port ${nm} on ${ps.name}`, '<p>A <b>Standard TCP/IP port</b> tells the spooler where a network printer lives: its IP address, normally on TCP port 9100. Give every printer a <b>fixed</b> address (a DHCP reservation) — if the address changes, the queue keeps sending to the old one and everything "prints" into nothing.</p>');
          S.commit(); if (after) after();
        }
      }, { label: 'Cancel' }]
    });
    m.$('#ap-ip').oninput = () => { m.$('#ap-name').value = 'IP_' + m.$('#ap-ip').value.trim(); };
  }
  function addDriver(ps) {
    const data = pmData(ps), T = 'Add Printer Driver Wizard', makers = Object.keys(CATALOG);
    wizard({
      title: T, d: { maker: 'HP', model: CATALOG.HP[1] },
      pages: [
        { title: 'Welcome to the Add Printer Driver Wizard', x: 'pm.a.adddriver', body: () => `<p>This wizard helps you install printer drivers for various platforms on a print server.</p><p>To continue, click Next.</p>` },
        { title: 'Processor Selection', sub: 'Each processor uses its own set of printer drivers.', x: 'pm.d.arch', body: () => `<p>Select the processor of all computers that will be using this driver:</p><div class="sf-box"><label class="ck"><input type="checkbox" disabled><span>ARM64</span></label><label class="ck"><input type="checkbox" checked disabled><span>x64</span></label><label class="ck"><input type="checkbox" disabled><span>x86</span></label></div>` },
        {
          title: 'Printer Driver Selection', sub: 'The manufacturer and model determine which printer driver to use.', x: 'pm.d.model',
          body: d => `<div class="sf-two"><label>Manufacturer<select data-f="maker" size="8" id="ad-maker">${makers.map(k => `<option ${k === d.maker ? 'selected' : ''}>${k}</option>`).join('')}</select></label><label>Printers<select data-f="model" size="8">${CATALOG[d.maker].map(k => `<option ${k === d.model ? 'selected' : ''}>${h(k)}</option>`).join('')}</select></label></div><p class="note">${S.ic('info')} This driver is digitally signed. &nbsp; <button class="btn" disabled>Have Disk…</button> <button class="btn" disabled>Windows Update</button></p>`,
          wire: (m, d) => { m.$('#ad-maker').onchange = () => { d.maker = m.$('#ad-maker').value; d.model = CATALOG[d.maker][0]; m.redraw(); }; },
          check: d => CATALOG[d.maker].includes(d.model) ? (data.drivers.some(x => x[0] === d.model) ? `The driver <b>${h(d.model)}</b> is already installed on this print server.` : '') : 'Select a printer driver.'
        },
        { title: 'Completing the Add Printer Driver Wizard', x: 'pm.a.adddriver', body: d => `<p>You are about to add the following drivers:</p><div class="sf-box sf-sum">${h(d.model)}, x64, Type 3 - User Mode</div><p>To close this wizard and add the driver, click Finish.</p>` }],
      finish: d => { data.drivers.push([d.model, 'x64', 'Type 3 - User Mode', DVER(d.model)]); pmUI.pick = 'd:' + d.model; S.did(`Installed the printer driver "${d.model}" on ${ps.name}`, '<p>The <b>driver</b> translates a document into the language of one printer family. It is installed once on the print server; every PC that connects to a shared printer downloads it from there (the <code>print$</code> share).</p><p>Prefer the manufacturer\'s <b>universal</b> driver: one driver for the whole fleet means one thing to update — and since the PrintNightmare fixes, only administrators may install printer drivers.</p>'); S.commit(); }
    });
  }
  function addPrinter(ps) {
    const data = pmData(ps), T = 'Network Printer Installation Wizard';
    const free = () => pmPorts(ps).filter(o => o.kind === 'Standard TCP/IP Port');
    wizard({
      title: T, width: 580, d: { how: 'ip', ip: '', portname: '', exist: (free()[0] || {}).name || '', driver: (data.drivers[0] || [''])[0], name: '', shared: true, share: '', loc: '', comment: '' },
      pages: [
        { title: 'Printer Installation', sub: 'Pick an installation method.', x: 'pm.w.method', body: d => `${radio('how', 'search', d.how, 'Search the network for printers', '', 'disabled')}${radio('how', 'ipp', d.how, 'Add an IPP, Web Services or other network printer', '', 'disabled')}${radio('how', 'ip', d.how, 'Add a TCP/IP or Web Services Printer by IP address or hostname', 'pm.w.method')}${radio('how', 'exist', d.how, 'Add a new printer using an existing port:', 'pm.w.method', free().length ? '' : 'disabled')}<div class="sf-ind">${select('exist', d.exist, free().map(o => [o.name, o.name + ' (Standard TCP/IP Port)']), '', '')}</div>${radio('how', 'new', d.how, 'Create a new port and add a new printer: Local Port', '', 'disabled')}` },
        {
          title: 'Printer Address', sub: 'You can type the printer\'s network name or IP address.', x: 'pm.w.address', skip: d => d.how !== 'ip',
          body: d => `${select('kind', 'TCP/IP Device', ['Autodetect', 'TCP/IP Device', 'Web Services Printer'], 'Type of Device:', 'pm.w.address')}${text('ip', d.ip, 'Host name or IP address:', 'pm.w.address', 'placeholder="10.10.30.23" id="aw-ip"')}${text('portname', d.portname, 'Port name:', 'pm.w.address', 'id="aw-port"')}<label class="ck"><input type="checkbox" checked disabled><span>Auto detect the printer driver to use</span></label>`,
          wire: m => { m.$('#aw-ip').oninput = () => { m.$('#aw-port').value = m.$('#aw-ip').value.trim(); }; },
          check: d => {
            const ip = String(d.ip || '').trim(); d.ip = ip; d.portname = String(d.portname || '').trim() || ip;
            if (!ipOk(ip)) return 'Enter the IP address of the printer, for example <b>10.10.30.23</b>. (You find it on the configuration page the printer can print about itself.)';
            const dup = pmPorts(ps).find(o => o.ip === ip); if (dup) return `A port for <b>${h(ip)}</b> already exists (${h(dup.name)})${dup.used.length ? ', used by the printer ' + h(dup.used.join(', ')) : ''}. Two queues for the same device are rarely what you want — go back and choose "Add a new printer using an existing port" if you do.`;
            if (pmPorts(ps).some(o => o.name.toLowerCase() === d.portname.toLowerCase())) return 'A port with that name already exists. Choose another port name.';
            return '';
          }
        },
        { title: 'Printer Driver', sub: 'Pick a driver for the new printer.', x: 'pm.w.driver', body: d => `${radio('dm', 'auto', 'exist', 'Use the printer driver that the wizard selected', '', 'disabled')}${radio('dm', 'exist', 'exist', 'Use an existing printer driver on the computer:', 'pm.w.driver')}<div class="sf-ind">${select('driver', d.driver, data.drivers.map(x => x[0]), '', 'pm.w.driver')}</div>${radio('dm', 'new', 'exist', 'Install a new driver', '', 'disabled')}<p class="note">To use a driver that is not in the list yet, cancel and install it first: right-click <b>Drivers</b> › Add Driver…</p>`, check: d => d.driver ? '' : 'Select a printer driver.' },
        {
          title: 'Printer Name and Sharing Settings', sub: 'You can give the printer a friendly name and specify whether other people can use the printer.', x: 'pm.w.name',
          body: d => `${text('name', d.name, 'Printer Name:', 'pm.w.name', 'id="aw-name"')}${check('shared', d.shared, 'Share this printer', 'pm.w.name')}${text('share', d.share, 'Share Name:', 'pm.w.name', 'id="aw-share"')}${text('loc', d.loc, 'Location:', 'pm.w.name', 'placeholder="Floor 3 / Finance"')}${text('comment', d.comment, 'Comment:', 'pm.w.name')}`,
          wire: m => { m.$('#aw-name').oninput = () => { m.$('#aw-share').value = m.$('#aw-name').value.trim(); }; },
          check: d => { d.name = String(d.name || '').trim(); d.share = String(d.share || '').trim() || d.name; if (!d.name) return 'Type a name for the printer.'; if (/[\\,]/.test(d.name)) return 'The printer name cannot contain the characters \\ or ,'; return data.printers.some(x => x.name.toLowerCase() === d.name.toLowerCase()) ? `A printer named '${h(d.name)}' already exists on this print server.` : ''; }
        },
        { title: 'Printer Found', sub: 'The printer is ready to be installed. Please review the printer settings below, and then click Next to install the printer.', x: 'pm.w.done', body: d => { const port = d.how === 'ip' ? d.portname : d.exist; return `<div class="sf-box sf-sum">Name: ${h(d.name)}<br>Share Name: ${d.shared ? h(d.share) : '(not shared)'}<br>Model: ${h(d.driver)}<br>Driver type: Type 3 - User Mode, x64<br>Port Name: ${h(port)}<br>Location: ${h(d.loc)}<br>Comment: ${h(d.comment)}<br>Publish: ${d.shared ? 'Yes' : 'No'}</div>`; } }],
      finish: d => {
        const ex = pmPorts(ps).find(o => o.name === d.exist) || {}, port = d.how === 'ip' ? d.portname : d.exist, ip = d.how === 'ip' ? d.ip : ex.ip || '';
        data.printers.push({ name: d.name, model: d.driver.replace(/ (PCL ?6|PS|UFR II|v2 XL|KPDL)$/i, ''), driver: d.driver, port, ip, loc: String(d.loc || '').trim(), comment: String(d.comment || '').trim(), shared: !!d.shared, share: d.share, listed: !!d.shared, paused: false, jobs: [] });
        pmUI.pick = 'p:' + d.name; go(pmUI, 'prn');
        S.did(`Installed the printer ${d.name} on ${ps.name}`, `<p>A print <b>queue</b> now exists on the print server: a name, a driver and a port (${h(port)}${ip ? ' → ' + ip : ''}). ${d.shared ? 'It is shared as <code>\\\\' + h(ps.name) + '\\' + h(d.share) + '</code> and listed in Active Directory, so users can find it.' : 'It is <b>not shared</b>, so only this server can print to it.'}</p><p>Next: print a test page, then deploy it to the right people with Group Policy instead of asking each of them to add it.</p>`);
        S.commit();
        S.toast(`Driver installation succeeded. Printer installation succeeded: <b>${h(d.name)}</b>`, 'ok', PMT);
      }
    });
  }

  // ---- the console ---------------------------------------------------------------
  function pmRows(ps, filter) {
    const d = pmData(ps), all = d.printers;
    return filter === 'fnr' ? all.filter(p => pStat(p) === 'Paused' || pStat(p) === 'Error') : filter === 'fjobs' ? all.filter(p => p.jobs.length) : all;
  }
  function pmTree(c, ps, why) {
    const d = why ? { printers: [], drivers: [] } : pmData(ps), n = (id, depth, icon, label, x, kids) => node(pmUI, id, depth, icon, label, x, kids);
    const out = [`<div class="tn top ${pmUI.sel === 'root' ? 'sel' : ''}" data-act="sel" data-id="root" data-x="pm.root"><span class="tw"></span><span class="ti">${S.app(PM, 16)}</span>Print Management</div>`];
    if (why === 'none') return out.join('');
    out.push(n('cf', 1, IC.filter, 'Custom Filters', 'pm.n.filters', true));
    if (pmUI.open.cf) out.push(n('fall', 2, IC.filter, `All Printers (${d.printers.length})`, 'pm.n.fall'), n('fdrv', 2, IC.filter, `All Drivers (${d.drivers.length})`, 'pm.n.fdrv'), n('fnr', 2, IC.filter, 'Printers Not Ready', 'pm.n.fnr'), n('fjobs', 2, IC.filter, 'Printers With Jobs', 'pm.n.fjobs'));
    out.push(n('ps', 1, I.server, 'Print Servers', 'pm.n.servers', true));
    if (pmUI.open.ps) {
      out.push(n('srv', 2, why ? I.serverDown : I.server, ps.name + (ps.id === c.id ? ' (local)' : ''), why ? 'pm.n.server.down' : 'pm.n.server', !why));
      if (pmUI.open.srv && !why) out.push(n('drv', 3, IC.tool, 'Drivers', 'pm.n.drivers'), n('forms', 3, IC.form, 'Forms', 'pm.n.forms'), n('ports', 3, IC.port, 'Ports', 'pm.n.ports'), n('prn', 3, IC.printer, 'Printers', 'pm.n.printers'));
    }
    out.push(n('dep', 1, IC.printerShared, 'Deployed Printers', 'pm.n.deployed'));
    return out.join('');
  }
  function pmRight(c, ps, why) {
    const sel = pmUI.sel;
    if (why === 'none') return blocked('Print Management is not installed on this server', `<p>Windows cannot find 'printmanagement.msc'. The Print Management console is part of the <b>Print and Document Services</b> role (or its Remote Server Administration Tools), which is not installed on <b>${h(c.name)}</b>.</p><p>Brightwave's printers are managed on <b>BW-PRINT01</b>. Open Print Management on your own PC, or sign in to BW-PRINT01 with Remote Desktop.</p>`, 'pm.notinstalled', S.views.srvmgr ? '<button class="btn" data-act="srvmgr">Open Server Manager</button>' : '');
    if (why && ['srv', 'drv', 'forms', 'ports', 'prn', 'fall', 'fdrv', 'fnr', 'fjobs'].includes(sel)) return why === 'net'
      ? blocked(`${h(ps.name)} cannot be contacted`, `<p>Print Management cannot connect to the print server <b>${h(ps.name)}</b>. The RPC server is unavailable.</p><p>The server is switched off or not reachable over the network${S.obj(S.MYPC).issues.dhcp ? ' — or your own PC has no network connection' : ''}. While it is down, <b>nobody in the company can print</b> to a shared printer.</p>`, 'pm.srvdown', '')
      : blocked(`The Print Spooler service on ${h(ps.name)} is not running`, `<p>Print Management cannot open the print server. <b>The print spooler service is not running.</b></p><p>The spooler is the Windows service that holds every print queue. While it is stopped, no printer on this server accepts documents and every user sees their printers as offline. Start it again in Services (or <code>Restart-Service Spooler</code>).</p>`, 'pm.spooler', S.views.services ? '<button class="btn primary" data-act="services">Open Services</button>' : '');
    const d = why ? { printers: [], drivers: [] } : pmData(ps), x = pmx(ps);
    const kidsOf = id => Object.keys(PMP).filter(k => PMP[k] === id && !(why && PMP[k] === 'srv'));
    const label = { cf: ['Custom Filters', IC.filter, 'pm.n.filters'], ps: ['Print Servers', I.server, 'pm.n.servers'], dep: ['Deployed Printers', IC.printerShared, 'pm.n.deployed'], fall: ['All Printers', IC.filter, 'pm.n.fall'], fdrv: ['All Drivers', IC.filter, 'pm.n.fdrv'], fnr: ['Printers Not Ready', IC.filter, 'pm.n.fnr'], fjobs: ['Printers With Jobs', IC.filter, 'pm.n.fjobs'], srv: [ps.name, I.server, 'pm.n.server'], drv: ['Drivers', IC.tool, 'pm.n.drivers'], forms: ['Forms', IC.form, 'pm.n.forms'], ports: ['Ports', IC.port, 'pm.n.ports'], prn: ['Printers', IC.printer, 'pm.n.printers'] };
    if (['root', 'cf', 'ps', 'srv'].includes(sel)) return list(PM, [['Name', 'pm.col.name']], kidsOf(sel).map(k => tr(pmUI, k, label[k][2], label[k][1], [h(label[k][0])])));
    if (sel === 'prn' || sel === 'fall' || sel === 'fnr' || sel === 'fjobs') return list(PM, [['Printer Name', 'pm.col.name'], ['Queue Status', 'pm.col.status'], ['Jobs In Queue', 'pm.col.jobs'], ['Server Name', 'pm.col.server'], ['Driver Name', 'pm.col.driver'], ['Driver Version', 'pm.col.version'], ['Driver Type', 'pm.col.type'], ['Location', 'pm.p.location']],
      pmRows(ps, sel).map(p => { const st = pStat(p), drv = d.drivers.find(z => z[0] === p.driver) || []; return tr(pmUI, 'p:' + p.name, st === 'Error' ? 'pm.printer.error' : st === 'Paused' ? 'pm.printer.paused' : 'pm.printer', st === 'Error' || st === 'Paused' ? IC.printerDown : p.shared ? IC.printerShared : IC.printer, [h(p.name), st === 'Error' ? '<b class="sf-warn">Error</b>' : st, String(p.jobs.length), h(ps.name + (ps.id === c.id ? ' (local)' : '')), h(p.driver), h(drv[3] || ''), h(drv[2] || ''), h(p.loc || '')]); }), sel === 'fnr' ? 'All printers are ready.' : sel === 'fjobs' ? 'No printer has documents waiting.' : 'There are no printers on this print server.');
    if (sel === 'drv' || sel === 'fdrv') return list(PM, [['Driver Name', 'pm.col.driver'], ['Environment', 'pm.col.env'], ['Driver Version', 'pm.col.version'], ['Driver Type', 'pm.col.type'], ['Driver Isolation', 'pm.col.isolation'], ['Server Name', 'pm.col.server']], d.drivers.map(z => tr(pmUI, 'd:' + z[0], 'pm.driver', IC.tool, [h(z[0]), 'Windows ' + h(z[1]), h(z[3]), h(z[2]), /Type 4/.test(z[2]) ? 'None' : 'Shared', h(ps.name)])));
    if (sel === 'forms') return list(PM, [['Form Name', 'pm.n.forms'], ['Width', 'pm.n.forms'], ['Height', 'pm.n.forms'], ['Type', 'pm.n.forms']], FORMS.map((f, i) => tr(pmUI, 'f:' + i, 'pm.n.forms', IC.form, [f[0], f[1], f[2], 'Built-in'])));
    if (sel === 'ports') return list(PM, [['Port Name', 'pm.col.port'], ['Port Description', 'pm.col.portdesc'], ['Port Type', 'pm.col.portdesc'], ['Printer Name', 'pm.col.name'], ['IP Address', 'pm.col.ip']], pmPorts(ps).map(o => tr(pmUI, 'o:' + o.name, o.kind === 'Standard TCP/IP Port' ? 'pm.port' : 'pm.port.local', IC.port, [h(o.name), h(o.kind), o.kind === 'Standard TCP/IP Port' ? 'Write' : 'Read, Write', h(o.used.join(', ')), h(o.ip)])));
    if (sel === 'dep') return list(PM, [['Printer Name', 'pm.col.name'], ['Group Policy Object', 'pm.col.gpo'], ['Connection Type', 'pm.col.per'], ['Server Name', 'pm.col.server']], x.deployed.map((z, i) => tr(pmUI, 'g:' + i, 'pm.deployed', IC.printerShared, ['\\\\' + h(ps.name) + '\\' + h(z.printer), h(z.gpo), z.per === 'user' ? 'Per User' : 'Per Machine', h(ps.name)])), 'No printer is deployed with Group Policy. Right-click a printer › Deploy with Group Policy…');
    return '';
  }
  function pmMenu(c, ps, id) {
    const d = pmData(ps), [k, v] = gk(id || ''), refresh = { label: 'Refresh', x: 'pm.a.refresh', onClick: () => S.render(PM) }, help = { label: 'Help', onClick: () => S.explain('pm.window', true) };
    const guard = fn => () => { if (!pmRefuse(ps, d)) fn(); };
    if (k === 'p') {
      const p = d.printers.find(z => z.name === v); if (!p) return [refresh];
      return [{ label: 'Open Printer Queue…', bold: true, x: 'pm.m.queue', onClick: () => queueWin(ps, v) }, { label: p.paused ? 'Resume Printing' : 'Pause Printing', x: 'pm.m.pause', onClick: guard(() => { S.did(`${p.paused ? 'Resumed' : 'Paused'} printing on ${v}`, p.paused ? '<p>The printer takes documents from the queue again.</p>' : '<p>The queue still accepts documents but prints none until you resume. A forgotten pause looks exactly like a broken printer — it is the first thing to check when "nothing comes out".</p>'); S.srvAct.printerSet(ps, v, { paused: !p.paused }); }) },
        { label: p.listed ? 'Remove from Directory' : 'List in Directory', x: 'pm.m.list', disabled: !p.shared, onClick: guard(() => { S.did(`${p.listed ? 'Removed ' + v + ' from' : 'Listed ' + v + ' in'} the directory`, '<p>A printer that is <b>listed in the directory</b> is published in Active Directory. Users find it with <b>Add a printer</b> (and can search by location) instead of having to know the server and share name.</p>'); S.srvAct.printerSet(ps, v, { listed: !p.listed }); }) },
        { label: 'Deploy with Group Policy…', x: 'pm.m.deploy', onClick: guard(() => deployGpo(ps, v)) }, { label: 'Set Printing Defaults…', x: 'pm.m.defaults', onClick: guard(() => printDefaults(ps, v)) }, { label: 'Manage Sharing…', x: 'pm.m.sharing', onClick: () => printerProps(ps, v, 1) }, { label: 'Print Test Page', x: 'pm.m.test', onClick: () => testPage(ps, p) }, { label: 'Enable Branch Office Direct Printing', disabled: true }, { sep: 1 },
        { label: 'Properties…', x: 'pm.m.props', onClick: () => printerProps(ps, v) }, { sep: 1 }, { label: 'Delete', x: 'pm.m.delete', onClick: guard(() => deletePrinter(ps, v)) }, { label: 'Rename', x: 'pm.m.rename', onClick: guard(() => renamePrinter(ps, v)) }, { sep: 1 }, help];
    }
    if (k === 'd') return [{ label: 'Set Driver Isolation', disabled: true }, { label: 'Remove Driver Package…', x: 'pm.m.rmdriver', onClick: guard(() => { const used = d.printers.filter(p => p.driver === v); if (used.length) return bad(PMT, `Failed to remove driver ${h(v)}. The specified printer driver is currently in use (by ${used.map(p => h(p.name)).join(', ')}).`); S.confirm(PMT, `Are you sure you want to remove the driver package '${h(v)}'?`, () => { d.drivers = d.drivers.filter(z => z[0] !== v); pmUI.pick = null; S.did(`Removed the driver "${v}" from ${ps.name}`, '<p>A driver can only be removed when no printer uses it. Clearing out old drivers is good housekeeping: every installed driver is code that runs inside the spooler.</p>'); S.commit(); }); }) }, { label: 'Delete', disabled: true }, { sep: 1 }, { label: 'Properties…', onClick: () => { const z = d.drivers.find(q => q[0] === v) || []; S.alert('Driver Properties', `Name: <b>${h(v)}</b><br>Version: ${h(z[3] || '')}<br>Environment: Windows ${h(z[1] || 'x64')}<br>Type: ${h(z[2] || '')}<br>Driver path: C:\\Windows\\System32\\spool\\drivers\\x64\\3`); } }, help];
    if (k === 'o') { const o = pmPorts(ps).find(z => z.name === v) || {}; return [{ label: 'Configure Port…', x: 'pm.port', disabled: !o.ip, onClick: () => S.alert('Configure Standard TCP/IP Port Monitor', `Port name: <b>${h(o.name)}</b><br>Printer name or IP address: <b>${h(o.ip)}</b><br>Protocol: Raw &nbsp;·&nbsp; Port number: 9100<br>SNMP status enabled: Yes`) }, { label: 'Delete', x: 'pm.port', disabled: !o.added, onClick: () => { if (o.used.length) return bad(PMT, 'The port is in use by a printer and cannot be deleted.'); const x = pmx(ps); x.ports = x.ports.filter(z => z.name !== v); pmUI.pick = null; S.commit(); } }, { sep: 1 }, help]; }
    if (k === 'g') return [{ label: 'Remove', x: 'pm.deployed', onClick: () => { const x = pmx(ps), z = x.deployed[+v]; if (!z) return; S.confirm(PMT, `Stop deploying <b>${h(z.printer)}</b> with the GPO <b>${h(z.gpo)}</b>?`, () => { x.deployed.splice(+v, 1); pmUI.pick = null; S.did(`Stopped deploying ${z.printer} with ${z.gpo}`, '<p>At the next Group Policy refresh the printer connection disappears from the users (or PCs) that received it from this GPO.</p>'); S.commit(); }); } }, { sep: 1 }, help];
    if (id === 'prn' || id === 'srv' || id === 'fall') return [{ label: 'Add Printer…', x: 'pm.a.addprinter', onClick: guard(() => addPrinter(ps)) }, ...(id === 'srv' ? [{ label: 'Export printers to a file…', x: 'pm.a.export', onClick: () => S.alert('Printer Migration', `In the real console this starts the Printer Migration wizard: it saves every queue, driver and port of <b>${h(ps.name)}</b> into one <code>.printerExport</code> file. It is how a print server is moved to a new machine — and a cheap backup before a risky driver update.`) }, { label: 'Import printers from a file…', disabled: true }, { label: 'Set Notifications…', disabled: true }, { label: 'Properties…', disabled: true }] : [{ label: 'Show Extended View', disabled: true }]), { sep: 1 }, refresh, { label: 'Export List…', onClick: () => S.toast('The list was saved as a text file in your Documents folder.', '', PMT) }, { sep: 1 }, help];
    if (id === 'drv' || id === 'fdrv') return [{ label: 'Add Driver…', x: 'pm.a.adddriver', onClick: guard(() => addDriver(ps)) }, { label: 'Manage Drivers…', disabled: true }, { sep: 1 }, refresh, help];
    if (id === 'ports') return [{ label: 'Add Port…', x: 'pm.a.addport', onClick: guard(() => addPort(ps)) }, { label: 'Manage Ports…', disabled: true }, { sep: 1 }, refresh, help];
    if (id === 'forms') return [{ label: 'Manage Forms…', disabled: true }, { sep: 1 }, refresh, help];
    if (id === 'ps') return [{ label: 'Add/Remove Servers…', x: 'pm.a.servers', onClick: () => S.alert('Add/Remove Servers', `Print servers managed by this console:<br><br><b>${h(ps.name)}</b>${ps.id === c.id ? ' (local)' : ''}<br><br>Brightwave has one print server, so there is nothing to add.`) }, { sep: 1 }, refresh, help];
    if (id === 'cf') return [{ label: 'Add New Printer Filter…', disabled: true }, { label: 'Add New Driver Filter…', disabled: true }, { sep: 1 }, help];
    return [refresh, help];
  }
  S.views.printmgmt = {
    render(root) {
      const c = S.host(PM), ps = pmServer(c), why = pmWhy(c, ps);
      if (!PMP[pmUI.sel] && pmUI.sel !== 'root') pmUI.sel = 'prn';
      if (why === 'none') pmUI.sel = 'root';
      const sel = pmUI.sel, d = why ? null : pmData(ps);
      const stuck = d ? d.printers.filter(p => pStat(p) === 'Error').length : 0;
      const title = { root: 'Print Management', cf: 'Custom Filters', ps: 'Print Servers', dep: 'Deployed Printers', fall: 'All Printers', fdrv: 'All Drivers', fnr: 'Printers Not Ready', fjobs: 'Printers With Jobs', srv: ps.name, drv: 'Drivers', forms: 'Forms', ports: 'Ports', prn: 'Printers' }[sel];
      root.innerHTML = con({
        app: PM, p: 'pm', title: PMT, tree: pmTree(c, ps, why), right: pmRight(c, ps, why),
        actions: actionsPane(PM, why ? [[title, [{ label: 'Refresh', x: 'pm.a.refresh', onClick: () => S.render(PM) }]]] : [[title, pmMenu(c, ps, sel).filter(i => i.label !== 'Help')]].concat(pmUI.pick && /^[pdog]:/.test(pmUI.pick) ? [[gk(pmUI.pick)[0] === 'g' ? 'Deployed printer' : gk(pmUI.pick)[1], pmMenu(c, ps, pmUI.pick).filter(i => i.label !== 'Help')]] : [])),
        tools: tb('back', 'back', 'Back', 'pm.a.refresh', !pmUI.back.length) + tb('fwd', 'fwd', 'Forward', 'pm.a.refresh', !pmUI.fwd.length) + tb('up', 'up', 'Up one level', 'pm.a.refresh', sel === 'root') + '<span class="tsep"></span>' + tb('refresh', 'refresh', 'Refresh', 'pm.a.refresh') + tb('help', 'help', 'Help', 'pm.window'),
        status: `<span>${h(ps.name)}</span><span>${why === 'none' ? '' : why ? 'Print server not available' : d.printers.length + ' printer' + (d.printers.length === 1 ? '' : 's') + (stuck ? ' · ' + stuck + ' in error' : '')}</span><span>${why ? '' : 'Tip: double-click a printer to open its queue · right-click for everything else'}</span>`
      });
      root.onclick = e => {
        if (actClick(PM, e)) return;
        const a = e.target.closest('[data-act]');
        if (!a) { if (pickRow(pmUI, root, e)) S.render(PM); return; }
        const name = a.dataset.act, id = a.dataset.id;
        if (stdMenu(name, e, a, { app: PM, p: 'pm' })) return;
        if (name === 'm-action') return S.ctx(e, why ? [{ label: 'Refresh', onClick: () => S.render(PM) }] : pmMenu(c, ps, pmUI.pick || pmUI.sel), a);
        if (name === 'services') return ps.id === c.id ? openTool('services', PM) : (S.views.services ? S.openOn('services', ps.id, 'mmc') : null);
        if (name === 'srvmgr') return openTool('srvmgr', PM);
        if (name === 'help') return S.explain('pm.window', true);
        if (name === 'sel') { go(pmUI, id); pmUI.open[id] = 1; }
        else if (name === 'tog') pmUI.open[id] = !pmUI.open[id];
        else if (name === 'back') step(pmUI, pmUI.back, pmUI.fwd);
        else if (name === 'fwd') step(pmUI, pmUI.fwd, pmUI.back);
        else if (name === 'up') go(pmUI, PMP[pmUI.sel] || 'root');
        S.render(PM);
      };
      root.ondblclick = e => {
        const r = e.target.closest('tr[data-id]'); if (!r || why) return;
        const id = r.dataset.id, [k, v] = gk(id);
        if (PMP[id]) { go(pmUI, id); pmUI.open[id] = 1; pmUI.open[PMP[id]] = 1; return S.render(PM); }
        if (k === 'p') queueWin(ps, v);
      };
      root.oncontextmenu = e => {
        e.stopPropagation(); e.preventDefault(); if (why) return;
        const r = pickRow(pmUI, root, e), tn = e.target.closest('.tn[data-id]');
        if (r) S.ctx(e, pmMenu(c, ps, r.dataset.id)); else if (tn) S.ctx(e, pmMenu(c, ps, tn.dataset.id)); else if (e.target.closest('.mmc-list')) S.ctx(e, pmMenu(c, ps, pmUI.sel));
      };
    },
    closed() { pmUI.pick = null; }
  };
})();
