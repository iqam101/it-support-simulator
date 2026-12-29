// =============================================================================
// desktop.js — the simulated Windows desktop of your work PC (BW-IT-01).
//
// Every tool is a program that opens in its own window, the way it does on a
// real PC. Windows can be moved, resized, minimised, maximised and closed, and
// several can be open side by side.
//
//   * Sim.APPS            the programs installed on the PC
//   * Sim.go(app)         open a program (or bring its window to the front)
//   * Sim.render([app])   redraw one window, or every open window
//   * Sim.closeWin / Sim.minWin / Sim.maxWin
//   * Sim.frame.win / Sim.frame.browser   the window chrome each tool draws itself in
//   * the desktop icons, the taskbar and the Start menu
// =============================================================================
(function () {
  const S = Sim, h = S.h, $ = S.$, $$ = S.$$;

  // name = what Windows calls it · keys = extra words the Start menu search understands
  // pin = pinned to the taskbar · max = opens maximised (the web portals need the room)
  S.APPS = {
    home: { name: 'Welcome', icon: 'welcome', x: 'rail.home', keys: 'getting started dashboard help intranet' },
    tickets: { name: 'Service Desk', icon: 'desk', x: 'rail.tickets', keys: 'tickets helpdesk queue incidents requests', pin: true, max: true },
    ad: { name: 'Active Directory Users and Computers', icon: 'ad', x: 'rail.ad', keys: 'aduc dsa.msc domain accounts', pin: true },
    m365: { name: 'Microsoft 365 admin center', icon: 'm365', x: 'rail.m365', keys: 'office entra cloud admin.microsoft.com browser', pin: true, max: true },
    term: { name: 'Windows PowerShell', icon: 'term', x: 'rail.term', keys: 'terminal command prompt cmd console shell', pin: true },
    kb: { name: 'Knowledge Base', icon: 'kb', x: 'rail.kb', keys: 'playbook procedures intranet documentation', pin: true },
    training: { name: 'Training', icon: 'training', x: 'rail.training', keys: 'start training shift practice scenarios tasks checklist ai coach cases', pin: true, max: true },
    notes: { name: 'PowerShell cheat sheet.txt', icon: 'notes', x: 't.cheat', keys: 'notepad commands text file' },

    // ---- The rest of a support technician's toolbox -------------------------------
    // group = its heading in the Start menu · size = the window's starting width and height
    // desk: false = no desktop shortcut (find it in the Start menu, as on a real PC)
    // Everyday first-line tools
    outlook: { name: 'Outlook', icon: 'outlook', x: 'rail.outlook', keys: 'email mail inbox calendar shared mailbox phishing', pin: true, max: true, group: 'Everyday' },
    teams: { name: 'Microsoft Teams', icon: 'teams', x: 'rail.teams', keys: 'chat call meeting channel escalate ms-teams', pin: true, size: [1040, 640], group: 'Everyday' },
    qa: { name: 'Quick Assist', icon: 'qa', x: 'rail.qa', keys: 'remote support screen share control quickassist remote desktop', size: [860, 620], group: 'Everyday' },
    // Tools that look at one PC — yours, or a user's PC during a Quick Assist session
    explorer: { name: 'File Explorer', icon: 'explorer', x: 'rail.explorer', keys: 'files folders shares drives permissions explorer.exe network', size: [920, 580], group: 'This PC' },
    settings: { name: 'Settings', icon: 'settings', x: 'rail.settings', keys: 'network wifi printers windows update accounts apps ms-settings control panel', size: [940, 620], group: 'This PC' },
    cpl: { name: 'Control Panel', icon: 'cpl', x: 'rail.cpl', keys: 'control.exe ncpa.cpl appwiz.cpl firewall.cpl sysdm.cpl network connections programs and features credential manager power options devices and printers internet options', size: [980, 620], group: 'This PC', desk: false },
    taskmgr: { name: 'Task Manager', icon: 'taskmgr', x: 'rail.taskmgr', keys: 'processes performance cpu memory end task startup taskmgr', size: [780, 560], group: 'This PC', desk: false },
    services: { name: 'Services', icon: 'services', x: 'rail.services', keys: 'services.msc print spooler start stop restart', size: [920, 560], group: 'This PC', desk: false },
    eventvwr: { name: 'Event Viewer', icon: 'eventvwr', x: 'rail.eventvwr', keys: 'eventvwr.msc logs errors warnings system application security', size: [1000, 600], group: 'This PC', desk: false },
    devmgmt: { name: 'Device Manager', icon: 'devmgmt', x: 'rail.devmgmt', keys: 'devmgmt.msc drivers hardware devices', size: [660, 580], group: 'This PC', desk: false },
    // Cloud admin portals (websites)
    entra: { name: 'Microsoft Entra admin center', icon: 'entra', x: 'rail.entra', keys: 'azure ad identity mfa sign-in logs conditional access entra.microsoft.com', max: true, group: 'Cloud admin portals', desk: false },
    exchange: { name: 'Exchange admin center', icon: 'exchange', x: 'rail.exchange', keys: 'mailboxes message trace quarantine mail flow admin.exchange.microsoft.com', max: true, group: 'Cloud admin portals', desk: false },
    intune: { name: 'Microsoft Intune admin center', icon: 'intune', x: 'rail.intune', keys: 'devices compliance wipe mdm endpoint manager bitlocker intune.microsoft.com', max: true, group: 'Cloud admin portals', desk: false },
    // Server consoles (second line)
    gpmc: { name: 'Group Policy Management', icon: 'gpmc', x: 'rail.gpmc', keys: 'gpmc.msc gpo policies', size: [1020, 620], group: 'Server consoles', desk: false },
    dns: { name: 'DNS', icon: 'dns', x: 'rail.dns', keys: 'dnsmgmt.msc dns manager records zones', size: [920, 560], group: 'Server consoles', desk: false },
    dhcp: { name: 'DHCP', icon: 'dhcp', x: 'rail.dhcp', keys: 'dhcpmgmt.msc scopes leases reservations ip addresses', size: [920, 560], group: 'Server consoles', desk: false },
    dssite: { name: 'Active Directory Sites and Services', icon: 'dssite', x: 'rail.dssite', keys: 'dssite.msc replication sites subnets global catalog', size: [960, 580], group: 'Server consoles', desk: false },
    domain: { name: 'Active Directory Domains and Trusts', icon: 'domain', x: 'rail.domain', keys: 'domain.msc trusts functional level upn suffix fsmo', size: [860, 520], group: 'Server consoles', desk: false },
    adac: { name: 'Active Directory Administrative Center', icon: 'adac', x: 'rail.adac', keys: 'dsac.exe recycle bin fine-grained password policy powershell history', size: [1100, 660], group: 'Server consoles', desk: false },
    adsi: { name: 'ADSI Edit', icon: 'adsi', x: 'rail.adsi', keys: 'adsiedit.msc attributes ldap distinguished name', size: [980, 600], group: 'Server consoles', desk: false },
    // Windows Server 2022: signing in to a server, Server Manager, and the consoles on its Tools menu.
    // On your own PC they show your PC (or connect to a server); inside a Remote Desktop session they show that server.
    mstsc: { name: 'Remote Desktop Connection', icon: 'mstsc', x: 'rail.mstsc', keys: 'mstsc rdp remote desktop server sign in log on', pin: true, size: [1180, 720], group: 'Windows Server' },
    srvmgr: { name: 'Server Manager', icon: 'srvmgr', x: 'rail.srvmgr', keys: 'servermanager roles features dashboard local server all servers add roles', size: [1160, 700], group: 'Windows Server' },
    compmgmt: { name: 'Computer Management', icon: 'compmgmt', x: 'rail.compmgmt', keys: 'compmgmt.msc shared folders sessions open files local users disk management', size: [1040, 620], group: 'Windows Server', desk: false },
    diskmgmt: { name: 'Disk Management', icon: 'diskmgmt', x: 'rail.diskmgmt', keys: 'diskmgmt.msc volumes partitions extend shrink initialise disk drive letter', size: [1000, 620], group: 'Windows Server', desk: false },
    fsrm: { name: 'File Server Resource Manager', icon: 'fsrm', x: 'rail.fsrm', keys: 'fsrm.msc quotas file screens storage reports', size: [1040, 620], group: 'Windows Server', desk: false },
    wbadmin: { name: 'Windows Server Backup', icon: 'wbadmin', x: 'rail.wbadmin', keys: 'wbadmin.msc backup restore recover schedule', size: [1040, 620], group: 'Windows Server', desk: false },
    printmgmt: { name: 'Print Management', icon: 'printmgmt', x: 'rail.printmgmt', keys: 'printmanagement.msc print server printers drivers ports queue deploy', size: [1040, 620], group: 'Windows Server', desk: false },
    iis: { name: 'Internet Information Services (IIS) Manager', icon: 'iis', x: 'rail.iis', keys: 'inetmgr web server sites application pools bindings certificates intranet', size: [1100, 660], group: 'Windows Server', desk: false },
    secpol: { name: 'Local Security Policy', icon: 'secpol', x: 'rail.secpol', keys: 'secpol.msc password policy audit user rights security options', size: [1000, 600], group: 'Windows Server', desk: false },
    wfas: { name: 'Windows Defender Firewall with Advanced Security', icon: 'wfas', x: 'rail.wfas', keys: 'wf.msc inbound outbound rules ports firewall', size: [1100, 640], group: 'Windows Server', desk: false },
    lusrmgr: { name: 'Local Users and Groups', icon: 'lusrmgr', x: 'rail.lusrmgr', keys: 'lusrmgr.msc local administrator accounts groups', size: [900, 560], group: 'Windows Server', desk: false },
    certlm: { name: 'Certificates - Local Computer', icon: 'certlm', x: 'rail.certlm', keys: 'certlm.msc certmgr.msc certificates personal trusted root expiry', size: [980, 580], group: 'Windows Server', desk: false },
    taskschd: { name: 'Task Scheduler', icon: 'taskschd', x: 'rail.taskschd', keys: 'taskschd.msc scheduled tasks triggers actions history', size: [1080, 640], group: 'Windows Server', desk: false },
    perfmon: { name: 'Performance Monitor', icon: 'perfmon', x: 'rail.perfmon', keys: 'perfmon.msc counters data collector sets cpu memory disk', size: [1040, 620], group: 'Windows Server', desk: false },
    resmon: { name: 'Resource Monitor', icon: 'resmon', x: 'rail.resmon', keys: 'resmon cpu memory disk network handles processes', size: [1040, 640], group: 'Windows Server', desk: false },
    regedit: { name: 'Registry Editor', icon: 'regedit', x: 'rail.regedit', keys: 'regedit registry hklm hkcu keys values', size: [980, 600], group: 'Windows Server', desk: false },
    msconfig: { name: 'System Configuration', icon: 'msconfig', x: 'rail.msconfig', keys: 'msconfig boot safe mode startup services', size: [600, 440], group: 'Windows Server', desk: false },
    msinfo: { name: 'System Information', icon: 'msinfo', x: 'rail.msinfo', keys: 'msinfo32 hardware system summary bios components', size: [960, 600], group: 'Windows Server', desk: false },
    // For your break: the mini game (craft.js)
    craft: { name: 'CorporateCraft', icon: 'craft', x: 'rail.craft', keys: 'game mini game play blocks build office sandbox craft break fun', size: [1180, 720], group: 'Games' }
  };
  const ALL = Object.keys(S.APPS);
  const have = () => ALL.filter(v => S.views[v]);        // the programs that are actually installed
  const GROUPS = ['Everyday', 'This PC', 'Cloud admin portals', 'Server consoles', 'Windows Server', 'Games'];
  const ico = (v, size) => S.app(S.APPS[v].icon, size);

  // ---------------------------------------------------------------------------
  // Where every window is. Remembered between sessions, like Windows does.
  //   D.w[app] = { x, y, w, h, max, min, open }   D.z = open windows, back to front
  // ---------------------------------------------------------------------------
  const KEY = 'itsim.desk';
  let D = { w: {}, z: [], noCheat: false };
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.w && Array.isArray(s.z)) D = s; } catch (e) { /* first run */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch (e) { /* ignore */ } };
  const els = {};                       // app -> its window element
  S.view = null;                        // the window in front (the "active" window)

  const size = () => { const r = $('#stage').getBoundingClientRect(); return { W: r.width, H: r.height, left: r.left, top: r.top }; };
  // A program with its own starting size opens a little down and right of the previous one, like Windows cascades them.
  function sized(v, W, H) {
    const a = S.APPS[v], i = ALL.indexOf(v) % 5;
    return a.size ? { w: Math.min(a.size[0], W - 30), h: Math.min(a.size[1], H - 24), x: 118 + i * 28, y: 14 + i * 20 } : null;
  }
  function defaults(v) {
    const { W, H } = size();
    const g = {
      ad: { w: Math.min(960, W - 60), h: Math.min(600, H - 50), x: 96, y: 22 },
      term: { w: Math.max(420, W - 420), h: Math.min(560, H - 40), x: 14, y: 16 },
      notes: { w: 380, h: Math.min(560, H - 40), x: W - 394, y: 16 },
      kb: { w: Math.min(1000, W - 130), h: H - 50, x: 100, y: 20 }
    }[v] || sized(v, W, H) || { w: W - 116, h: H - 28, x: 102, y: 12 };      // leaves the column of desktop icons visible
    return Object.assign(g, { max: !!S.APPS[v].max || (W < 900 && v !== 'notes'), min: false, open: false });
  }
  function clamp(w) {
    const { W, H } = size();
    w.w = Math.max(Math.min(380, W), Math.min(w.w, W)); w.h = Math.max(Math.min(240, H), Math.min(w.h, H));
    w.x = Math.round(Math.max(120 - w.w, Math.min(w.x, W - 120))); w.y = Math.round(Math.max(0, Math.min(w.y, H - 34)));
  }
  // Used when a window opens or the app itself is resized: pull it fully back onto the desktop if it fits.
  function fit(w) { clamp(w); const { W, H } = size(); w.x = Math.max(0, Math.min(w.x, W - w.w)); w.y = Math.max(0, Math.min(w.y, H - w.h)); }
  function place(v) {
    const el = els[v], w = D.w[v];
    if (!el) return;
    el.style.cssText = `left:${w.x}px;top:${w.y}px;width:${w.w}px;height:${w.h}px;z-index:${10 + D.z.indexOf(v)}`;
    el.classList.toggle('max', !!w.max); el.classList.toggle('min', !!w.min); el.classList.toggle('active', S.view === v);
  }
  function placeAll() { D.z.forEach(place); drawTaskbar(); if (S.fitPanels) S.fitPanels(); }
  const top = () => { for (let i = D.z.length - 1; i >= 0; i--) if (!D.w[D.z[i]].min) return D.z[i]; return null; };
  function raise(v) { D.z = D.z.filter(x => x !== v); D.z.push(v); S.view = v; }
  function ensure(v) {
    if (els[v]) return;
    const el = document.createElement('section');
    el.className = 'dw'; el.dataset.win = v;
    el.innerHTML = '<div class="dw-root"></div>' + ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map(d => `<i class="rs rs-${d}" data-rs="${d}"></i>`).join('');
    $('#stage').appendChild(el); els[v] = el;
  }

  // Redraw one window. Scroll positions of elements marked data-scroll are kept.
  function renderWin(v) {
    const el = els[v], w = D.w[v];
    if (!el || !w || !w.open || w.min) return;
    const root = el.firstChild, scroll = {};
    $$('[data-scroll]', root).forEach(e => scroll[e.dataset.scroll] = e.scrollTop);
    S.views[v].render(root);
    $$('[data-scroll]', root).forEach(e => { if (scroll[e.dataset.scroll]) e.scrollTop = scroll[e.dataset.scroll]; });
  }
  // Sim.render() redraws every open window: they all show the same company, so a change
  // made in one (say, disabling a user in Active Directory) must show up in the others.
  S.render = function (v) {
    (v ? [v] : D.z.slice()).forEach(renderWin);
    S.renderTop();
  };

  // Open a program, or bring it to the front if it is already running.
  S.go = function (v) {
    if (!S.views[v] || !S.APPS[v]) return;
    closeStart();
    const w = D.w[v] || (D.w[v] = defaults(v)), fresh = !w.open;
    w.open = true; w.min = false; if (fresh) fit(w); else clamp(w);
    ensure(v); raise(v);
    if (fresh) { els[v].classList.add('opening'); setTimeout(() => els[v] && els[v].classList.remove('opening'), 220); }
    placeAll(); renderWin(v); S.renderTop(); save();
    // PowerShell brings its cheat sheet along, until you close the cheat sheet yourself.
    if (fresh && v === 'term' && !D.noCheat && !(D.w.notes && D.w.notes.open)) { S.go('notes'); S.go('term'); }
  };
  S.isOpen = v => !!(D.w[v] && D.w[v].open);
  S.minWin = function (v) { if (!S.isOpen(v)) return; D.w[v].min = true; S.view = top(); placeAll(); save(); };
  S.maxWin = function (v) { if (!S.isOpen(v)) return; D.w[v].max = !D.w[v].max; placeAll(); save(); };
  S.closeWin = function (v) {
    if (!S.isOpen(v)) return;
    D.w[v].open = false; D.w[v].min = false; D.z = D.z.filter(x => x !== v);
    if (els[v]) { els[v].remove(); delete els[v]; }
    if (v === 'notes') D.noCheat = true;
    if (S.dropHost) S.dropHost(v);                    // a tool that was showing another PC opens on your own PC next time
    if (S.views[v].closed) S.views[v].closed();      // e.g. PowerShell forgets its session, as a real one would
    S.view = top(); placeAll(); save();
  };
  function focusWin(v) { if (S.view === v) return; raise(v); placeAll(); save(); }

  // ---------------------------------------------------------------------------
  // Window chrome. A desktop program gets a title bar; a website gets a browser
  // window with a tab and an address bar, so you can see where the page lives.
  // ---------------------------------------------------------------------------
  const caps = '<span class="win-caps" data-x="shell.caption"><button data-cap="min" title="Minimize"><i class="cap-min"></i></button><button data-cap="max" title="Maximize / Restore"><i class="cap-max"></i></button><button data-cap="close" class="cap-close" title="Close"><i class="cap-x"></i></button></span>';
  const simTag = '<em class="sim-tag" data-x="shell.simtag">simulation</em>';
  S.frame = {
    // S.frame.win({icon, title, x, body})
    win: o => `<div class="wnd ${o.cls || ''}"><div class="win-title" data-x="${o.x}"><span class="win-ico">${o.icon || ''}</span><span class="win-name">${h(o.title)}</span>${simTag}<span class="grow"></span>${caps}</div><div class="win-body">${o.body}</div></div>`,
    // S.frame.browser({tab, host, path, x, fav, body})
    browser: o => `<div class="wnd brw ${o.cls || ''}">
      <div class="brw-strip"><div class="brw-tab" data-x="${o.x}"><span class="brw-fav">${o.fav || S.fi('globe', 14)}</span><span class="brw-tt">${h(o.tab)}</span><i data-cap="close" title="Close tab">✕</i></div><span class="brw-plus">+</span>${simTag}<span class="grow"></span>${caps}</div>
      <div class="brw-bar" data-x="shell.address"><span class="brw-nav"><i class="off">${S.fi('back', 16)}</i><i class="off">${S.fi('fwd', 16)}</i><i data-cap="refresh" title="Refresh">${S.fi('refresh', 16)}</i></span><div class="brw-url">${S.fi('lock', 13)}<span>https://<b>${h(o.host)}</b>${h(o.path || '')}</span></div><span class="brw-nav">${S.fi('star', 16)}${S.fi('more', 16)}</span></div>
      <div class="win-body">${o.body}</div></div>`
  };

  // Moving and resizing with the mouse. mode is 'move' or a compass edge such as 'se'.
  function drag(e, v, mode) {
    const w = D.w[v], sx = e.clientX, sy = e.clientY, o = { x: w.x, y: w.y, w: w.w, h: w.h };
    if (mode !== 'move' && w.max) return;
    let moved = false;
    e.preventDefault();
    const mv = ev => {
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 5) return;
      if (!moved) {
        document.body.classList.add('dragging');
        // dragging a maximised window by its title bar pulls it back to normal size under the mouse
        if (w.max) { const s = size(); w.max = false; o.x = (sx - s.left) * (1 - w.w / s.W); o.y = 0; }
      }
      moved = true;
      if (mode === 'move') { w.x = o.x + dx; w.y = o.y + dy; }
      else {
        if (/e/.test(mode)) w.w = o.w + dx;
        if (/s/.test(mode)) w.h = o.h + dy;
        if (/w/.test(mode)) { w.w = Math.max(380, o.w - dx); w.x = o.x + o.w - w.w; }
        if (/n/.test(mode)) { w.h = Math.max(240, o.h - dy); w.y = Math.max(0, o.y + o.h - w.h); w.h = o.y + o.h - w.y; }
      }
      clamp(w); place(v);
    };
    const up = ev => {
      removeEventListener('mousemove', mv); removeEventListener('mouseup', up);
      document.body.classList.remove('dragging');
      if (!moved) return;
      if (mode === 'move') {
        // Snap: drop on the top edge to maximise, on the left or right edge to fill that half
        const s = size(), x = ev.clientX - s.left, y = ev.clientY - s.top;
        if (y <= 3) { w.x = o.x; w.y = o.y; w.max = true; }
        else if (x <= 3) Object.assign(w, { x: 0, y: 0, w: s.W / 2, h: s.H });
        else if (x >= s.W - 3) Object.assign(w, { x: s.W / 2, y: 0, w: s.W / 2, h: s.H });
      }
      clamp(w); placeAll(); save();
    };
    addEventListener('mousemove', mv); addEventListener('mouseup', up);
  }

  // ---------------------------------------------------------------------------
  // The desktop: wallpaper, icons, and the mouse handling shared by every window
  // ---------------------------------------------------------------------------
  function initDesktop() {
    const st = $('#stage');
    st.innerHTML = `<div id="wallpaper" data-x="shell.desktop"><div id="desk-icons">${have().filter(v => S.APPS[v].desk !== false).map(v => `<button class="di" data-open="${v}" data-x="${S.APPS[v].x}">${ico(v, 36)}<span>${h(S.APPS[v].name)}</span></button>`).join('')}<button class="di" data-open="bin" data-x="shell.bin">${S.app('bin', 36)}<span>Recycle Bin</span></button></div></div>`;
    const open = v => v === 'bin' ? S.alert('Recycle Bin', 'The Recycle Bin is empty.') : S.go(v);
    $$('.di', st).forEach(b => {
      b.onclick = () => { $$('.di.sel', st).forEach(x => x.classList.remove('sel')); b.classList.add('sel'); };
      b.ondblclick = () => open(b.dataset.open);
      b.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); open(b.dataset.open); } };
      b.oncontextmenu = e => { e.stopPropagation(); b.onclick(); S.explain(b.dataset.x, true); S.ctx(e, [{ label: 'Open', bold: true, onClick: () => open(b.dataset.open) }, { sep: 1 }, { label: 'Pin to taskbar', disabled: true }, { label: 'Create shortcut', disabled: true }, { sep: 1 }, { label: 'Properties', disabled: true }]); };
    });

    // Clicking a window brings it to the front; its title bar moves it and its edges resize it.
    st.addEventListener('mousedown', e => {
      const dw = e.target.closest('.dw');
      if (!dw) {                                        // clicked the bare desktop: no window is active
        if (!e.target.closest('.di')) $$('.di.sel', st).forEach(x => x.classList.remove('sel'));
        if (S.view) { S.view = null; placeAll(); }
        return;
      }
      const v = dw.dataset.win;
      focusWin(v);
      if (e.button !== 0) return;
      const rs = e.target.closest('[data-rs]');
      if (rs) return drag(e, v, rs.dataset.rs);
      if (e.target.closest('.win-title, .brw-strip') && !e.target.closest('button, select, input, [data-cap]')) drag(e, v, 'move');
    }, true);
    st.addEventListener('click', e => {
      const c = e.target.closest('[data-cap]'), dw = e.target.closest('.dw');
      if (!c || !dw) return;
      const v = dw.dataset.win, a = c.dataset.cap;
      if (a === 'min') S.minWin(v); else if (a === 'max') S.maxWin(v); else if (a === 'refresh') S.render(v); else S.closeWin(v);
    });
    st.addEventListener('dblclick', e => {              // double-click a title bar to maximise / restore
      const dw = e.target.closest('.dw');
      if (dw && e.target.closest('.win-title, .brw-strip') && !e.target.closest('button, select, input, [data-cap]')) S.maxWin(dw.dataset.win);
    });
    st.addEventListener('contextmenu', e => {
      const dw = e.target.closest('.dw');
      if (dw && e.target.closest('.win-title, .brw-strip')) {   // the window's own "system menu"
        const v = dw.dataset.win, w = D.w[v];
        S.ctx(e, [{ label: 'Restore', disabled: !w.max, onClick: () => S.maxWin(v) }, { label: 'Move', disabled: true }, { label: 'Size', disabled: true }, { label: 'Minimize', onClick: () => S.minWin(v) }, { label: 'Maximize', disabled: !!w.max, onClick: () => S.maxWin(v) }, { sep: 1 }, { label: 'Close', bold: true, onClick: () => S.closeWin(v) }]);
      } else if (!dw) {
        S.ctx(e, [{ label: 'View', sub: [{ label: 'Large icons', disabled: true }, { label: 'Medium icons', checked: true }, { label: 'Small icons', disabled: true }] }, { label: 'Sort by', disabled: true }, { label: 'Refresh', onClick: () => S.render() }, { sep: 1 }, { label: 'New', disabled: true }, { sep: 1 }, { label: 'Open in Terminal', x: 'rail.term', onClick: () => S.go('term') }, { sep: 1 }, { label: 'Display settings', disabled: true }, { label: 'Personalize', disabled: true }]);
      }
    });
    addEventListener('resize', () => { D.z.forEach(v => fit(D.w[v])); placeAll(); const m = $('#startmenu'); if (m) m.style.left = (size().left + 8) + 'px'; });
  }

  // ---------------------------------------------------------------------------
  // The taskbar: Start, search, the pinned and running programs, the clock
  // ---------------------------------------------------------------------------
  function initTaskbar() {
    const order = have().filter(v => S.APPS[v].pin).concat(have().filter(v => !S.APPS[v].pin));
    $('#taskbar').innerHTML = `<button class="tb-start" data-x="shell.start" title="Start">${S.app('start', 20)}</button>
      <button class="tb-search" data-x="shell.startsearch">${S.fi('search', 15)}<span>Search</span></button>` +
      order.map(v => `<button class="tb-app${S.APPS[v].pin ? '' : ' unpinned'}" data-view="${v}" data-x="${S.APPS[v].x}" title="${h(S.APPS[v].name)}">${ico(v, 24)}${v === 'tickets' ? '<b id="badge-tickets"></b>' : ''}</button>`).join('') +
      `<span class="grow"></span><span class="tb-tray" data-x="shell.tray">${S.fi('wifi', 16)}${S.fi('volume', 16)}<span id="tb-clock"></span>${S.fi('bell', 16)}</span>`;
    $('.tb-start').onclick = $('.tb-search').onclick = toggleStart;
    $$('#taskbar .tb-app').forEach(b => {
      const v = b.dataset.view;
      // click: open it · click the active window's button: minimise it · otherwise bring it to the front
      b.onclick = () => { if (S.isOpen(v) && S.view === v && !D.w[v].min) S.minWin(v); else S.go(v); };
      b.oncontextmenu = e => S.ctx(e, [{ label: S.APPS[v].name, bold: true, onClick: () => S.go(v) }, { sep: 1 }, { label: S.APPS[v].pin ? 'Unpin from taskbar' : 'Pin to taskbar', disabled: true }, { label: 'Close window', disabled: !S.isOpen(v), onClick: () => S.closeWin(v) }]);
    });
    const tick = () => { const d = new Date(); $('#tb-clock').innerHTML = `${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}<br>${d.toLocaleDateString()}`; };
    tick(); setInterval(tick, 20000);
  }
  function drawTaskbar() {
    $$('#taskbar .tb-app').forEach(b => {
      const w = D.w[b.dataset.view], open = !!(w && w.open);
      b.classList.toggle('run', open);
      b.classList.toggle('on', open && !w.min && S.view === b.dataset.view);
    });
  }

  // ---------------------------------------------------------------------------
  // The Start menu: pinned programs, a search box, and the power button
  // ---------------------------------------------------------------------------
  function closeStart() { const m = $('#startmenu'); if (m) m.remove(); const b = $('.tb-start'); if (b) b.classList.remove('on'); }
  function toggleStart() {
    if ($('#startmenu')) return closeStart();
    const m = document.createElement('div');
    m.id = 'startmenu'; m.dataset.x = 'shell.start';
    m.style.left = (size().left + 8) + 'px';
    m.innerHTML = `<label class="sm-search" data-x="shell.startsearch">${S.fi('search', 16)}<input id="sm-q" type="text" placeholder="Search for apps, settings, and documents" spellcheck="false" autocomplete="off"></label>
      <div class="sm-h" id="sm-h">Pinned</div><div class="sm-grid" id="sm-grid"></div>
      <div class="sm-h">Recommended</div><div class="sm-rec" id="sm-rec"></div>
      <div class="sm-foot"><span class="ava sm me">AM</span><span>Alex Morgan</span><span class="grow"></span><button id="sm-power" data-x="shell.power" title="Power">${S.fi('power', 18)}</button></div>`;
    document.body.appendChild(m);
    $('.tb-start').classList.add('on');
    const q = $('#sm-q');
    const match = () => { const t = q.value.trim().toLowerCase(); return have().filter(v => !t || (S.APPS[v].name + ' ' + S.APPS[v].keys).toLowerCase().includes(t)); };
    const tile = v => `<button data-open="${v}" data-x="${S.APPS[v].x}">${ico(v, 30)}<span>${h(S.APPS[v].name)}</span></button>`;
    const draw = () => {
      const list = match(), all = !q.value.trim();
      $('#sm-h').textContent = all ? 'Pinned' : 'Best match';
      // With nothing typed: the original tools first, then the rest of the toolbox under its headings
      $('#sm-grid').innerHTML = !list.length ? `<p class="sm-none">No results for “${h(q.value.trim())}”.</p>`
        : !all ? list.map(tile).join('')
          : list.filter(v => !S.APPS[v].group).map(tile).join('') + GROUPS.map(g => { const l = list.filter(v => S.APPS[v].group === g); return l.length ? `<h5>${g}</h5>` + l.map(tile).join('') : ''; }).join('');
      $$('#sm-grid button').forEach(b => b.onclick = () => S.go(b.dataset.open));
    };
    q.oninput = draw;
    q.onkeydown = e => { if (e.key === 'Enter') { const l = match(); if (l.length) S.go(l[0]); } else if (e.key === 'Escape') closeStart(); };
    draw();
    // Recommended: what you were last working on
    const at = S.TICKETS && S.state.game.active ? S.TICKETS.find(t => t.id === S.state.game.active) : null;
    const rec = [];
    if (at && S.ticketStatus(at) !== 'resolved') rec.push([S.app('desk', 26), at.id + ' — ' + at.title, 'The ticket you are working on', () => S.openTicket(at.id), 'shell.active']);
    else rec.push([S.app('desk', 26), 'Ticket queue', 'See who is waiting for help', () => S.go('tickets'), 'rail.tickets']);
    rec.push([S.app('notes', 26), 'PowerShell cheat sheet.txt', 'Documents', () => S.go('notes'), 't.cheat']);
    $('#sm-rec').innerHTML = rec.map((r, i) => `<button data-i="${i}" data-x="${r[4]}">${r[0]}<span><b>${h(r[1])}</b><em>${h(r[2])}</em></span></button>`).join('');
    $$('#sm-rec button').forEach(b => b.onclick = () => { closeStart(); rec[+b.dataset.i][3](); });
    $('#sm-power').onclick = e => S.ctx(e, [{ label: 'Lock', disabled: true }, { label: 'Sleep', disabled: true }, { label: 'Shut down', disabled: true }, { label: 'Restart', x: 'shell.power', onClick: restart }], $('#sm-power'));
    q.focus();
  }
  document.addEventListener('mousedown', e => { if ($('#startmenu') && !(e.target.closest && e.target.closest('#startmenu, .tb-start, .tb-search, .ctx'))) closeStart(); });

  // Restart: every program closes and you come back to a clean desktop.
  function restart() {
    closeStart();
    if (S.sysOnRestart && S.obj(S.MYPC)) S.sysOnRestart(S.obj(S.MYPC));   // a System Configuration choice waiting for this restart
    const keep = D.noCheat;
    D.z.slice().forEach(v => S.closeWin(v));
    D.noCheat = keep;
    const o = document.createElement('div');
    o.id = 'restart'; o.innerHTML = '<i></i><span>Restarting</span>';
    $('#stage').appendChild(o);
    setTimeout(() => { o.remove(); S.go('home'); }, 1500);
  }
  S.restartPC = restart;      // Settings › Windows Update › Restart now uses this too

  // Called once at start-up: put back the windows that were open last time.
  S.desktop = function () {
    initDesktop(); initTaskbar();
    D.z = D.z.filter(v => S.views[v] && S.APPS[v] && D.w[v] && D.w[v].open);
    D.z.forEach(v => { ensure(v); fit(D.w[v]); });
    S.view = top();
    placeAll(); S.render();
    if (!D.z.length) S.go('home');
  };
})();
