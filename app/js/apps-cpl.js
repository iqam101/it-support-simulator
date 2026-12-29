// =============================================================================
// apps-cpl.js — the Control Panel (control.exe).
//
// The classic Windows settings program. Windows 11 moved many pages to the
// Settings app, but support technicians still open the Control Panel every day
// for the things that never moved: Network Connections (ncpa.cpl), Programs and
// Features (appwiz.cpl), Devices and Printers, Credential Manager, System
// Properties (sysdm.cpl), Windows Defender Firewall, Power Options, Mail…
//
// Like Settings, it shows ONE PC: yours, or a user's PC when you opened it
// through Quick Assist or at their desk (Sim.host('cpl')).
//
// Everything that another tool also shows is read from, and written to, the
// same place that tool uses, so the two can never disagree:
//   Sim.pcx(id)  nicOff · printers · printersGone · defPrinter · appsGone ·
//                bitlocker · updates · restart · timeSync · vpn   (shared with Settings)
//   computer.issues.dhcp / .spooler, computer.trustBroken         (shared with everything)
// Settings that only the Control Panel has are kept per PC in Sim.ext('cpl')[pcId].
//
//   Sim.cplShow('ncpa')   open the Control Panel on one applet (ids are in AP below)
//   Sim.cplWant           set by Sim.appFor() when you type "ncpa.cpl", "control printers"…
// =============================================================================
(function () {
  const S = Sim, h = S.h, $ = S.$, $$ = S.$$;
  const APP = 'cpl';
  const me = () => S.obj(S.ME);
  const userAt = c => (c.id !== S.MYPC && S.obj(c.user)) || me();            // who is signed in on that PC
  const inGrp = (gid, u) => { const g = S.obj(gid); return !!g && g.members.includes(u.id); };
  const hash = s => { let n = 7; for (const ch of String(s)) n = (n * 31 + ch.charCodeAt(0)) >>> 0; return n; };
  const noNet = c => c.issues.dhcp || S.pcx(c.id).nicOff;
  const dhcpOk = c => !S.dhcpUp || S.dhcpUp(c);                              // is the DHCP server answering? (DHCP console)
  const host = () => S.host(APP);
  const laptop = c => /^BW-LT-/.test(c.name);
  const draw = () => S.render(APP);
  const daysAgo = d => S.fmtDate(new Date(Date.now() - d * 86400000).toISOString());
  const dateOnly = d => new Date(Date.now() - d * 86400000).toLocaleDateString('en-GB');

  // ---------------------------------------------------------------------------
  // What only the Control Panel knows about a PC. Filled in with defaults on first use.
  // ---------------------------------------------------------------------------
  S.extSeed.cpl = () => ({});
  const DEF = () => ({
    fw: { domain: true, private: true, public: true },   // Windows Defender Firewall, one switch per network profile
    fwApps: {},                                   // 'File and Printer Sharing' -> [domain, private, public], only for rules you changed
    nics: {},                                     // wifi / bt: true = disabled in Network Connections (Ethernet is Sim.pcx().nicOff)
    ip4: null,                                    // { ip, dns }: true = typed by hand (static). Servers are static from the start
    jobs: [],                                     // documents waiting in a print queue: [printer, document, time]
    feats: {},                                    // Windows features you turned on or off
    power: { plan: 'bal', fast: true, btn: 'Shut down', lid: 'Sleep', disp: '10 minutes', sleep: '30 minutes' },
    rdp: false, nla: true, ra: true,              // System Properties › Remote
    sp: true, rps: [],                            // System Protection, restore points you made
    credGone: [], credEdit: {},                   // Credential Manager
    uacLvl: 3,
    region: 'en-GB',
    snd: {}, sndDef: { play: 'spk', rec: 'mic' }, comms: 2,
    mouse: { swap: false, dbl: 6, speed: 10, precise: true, wheel: 3 },
    kbd: { delay: 2, rate: 28, blink: 6 },
    fxo: { open: 'Home', hidden: false, ext: true, sys: true, single: false },
    inet: { home: 'https://intranet.' + S.DOMAIN + '/', detect: true, trusted: ['https://*.' + S.MAIL], level: 'Medium-high' },
    index: null,                                  // when the search index was last rebuilt
    profiles: ['Outlook'], profDef: 'Outlook', profAsk: false,
    env: { TEMP: '%USERPROFILE%\\AppData\\Local\\Temp', TMP: '%USERPROFILE%\\AppData\\Local\\Temp' },
    userProfGone: [], blPaused: false, jobsGone: false, autoplay: true,
    ease: {}, tb: { search: true, widgets: true, align: 'Centre', hide: false }, offline: false, tz: '(UTC+00:00) Dublin, Edinburgh, Lisbon, London'
  });
  function X(c) {
    const all = S.ext('cpl'), d = DEF(), x = all[c.id] || (all[c.id] = {});
    Object.keys(d).forEach(k => { if (!(k in x)) x[k] = d[k]; });
    return x;
  }

  // ---------------------------------------------------------------------------
  // Administrator rights. On your own PC you are an administrator. On a user's PC
  // they are a standard user, so Windows asks for an admin account (UAC) the first
  // time a change needs one.
  // ---------------------------------------------------------------------------
  let uacFor = null;
  function admin(what, fn) {
    const c = host(), via = S.hostVia(APP);
    if (via && !S.handsOn(APP)) return S.alert('Control Panel', 'You are only looking at this PC over the network. To change its settings, connect with Quick Assist or sit at the PC.', null, '⚠️');
    if (!via || uacFor === c.id) return fn();
    S.explain('cp.uac', true);
    S.modal({
      title: 'User Account Control', width: 440, cls: 'uac',
      body: `<div class="uac-h">Do you want to allow this app to make changes to your device?</div><div class="uac-b"><p><b>${h(what || 'Control Panel')}</b><br>Verified publisher: Microsoft Windows</p><p>To continue, enter an admin user name and password.</p><div class="frm"><label>User name<input type="text" value="${h(S.NETBIOS)}\\amorgan" disabled></label><label>Password<input type="text" value="••••••••••  (typed by you — simulated)" disabled></label></div></div>`,
      buttons: [{ label: 'Yes', primary: true, x: 'cp.uac', onClick: () => { uacFor = c.id; fn(); } }, { label: 'No' }]
    });
  }
  const SHIELD = '<svg class="cp-shield" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1l6 2v4.5c0 3.600-2.500 6.300-6 7.500-3.500-1.200-6-3.900-6-7.500V3z" fill="#f5b700"/><path d="M8 1v14c3.500-1.200 6-3.900 6-7.500V3z" fill="#2f86d6"/><path d="M2 7.500h12" stroke="#fff" stroke-width=".8"/><path d="M8 1v14" stroke="#fff" stroke-width=".8"/></svg>';

  // A Windows dialog with tabs.  tabs: [[id, label, coachKey, html(), wire(api, redraw)]]
  function tabsDlg(title, tabs, width, start, buttons) {
    let cur = tabs.find(k => k[0] === start) ? start : tabs[0][0];
    const m = S.modal({ title, width: width || 420, cls: 'cp-dlg', body: '<div class="tabs"></div><div class="tabpane"></div>', buttons: buttons || [{ label: 'OK', primary: true }, { label: 'Cancel' }] });
    const redraw = () => {
      const t = tabs.find(k => k[0] === cur);
      m.$('.tabs').innerHTML = tabs.map(k => `<button class="${k[0] === cur ? 'on' : ''}" data-t="${k[0]}" data-x="${k[2]}">${k[1]}</button>`).join('');
      m.$('.tabpane').innerHTML = t[3]();
      m.$$('.tabs button').forEach(b => b.onclick = () => { cur = b.dataset.t; redraw(); });
      if (t[4]) t[4](m, redraw);
    };
    redraw();
    return m;
  }
  // The classic "working…" box with a green bar, then what happened.
  function progress(title, text, ms, done) {
    const m = S.modal({ title, width: 400, body: `<div class="cp-prog"><p>${text}</p><div class="cp-pbar"><i></i></div></div>`, buttons: [{ label: 'Cancel' }] });
    setTimeout(() => { const open = m.root.isConnected; m.close(); if (open) done(); }, ms || 1500);
  }
  const say = (title, html, icon) => S.alert(title, html, null, icon);
  const opt = (list, cur) => list.map(o => `<option ${o === cur ? 'selected' : ''}>${h(o)}</option>`).join('');
  const ck = (id, label, on, x, off) => `<label class="ck" ${x ? `data-x="${x}"` : ''}><input type="checkbox" id="${id}" ${on ? 'checked' : ''} ${off ? 'disabled' : ''}><span>${label}</span></label>`;
  const rd = (name, val, label, on, x, off) => `<label class="ck" ${x ? `data-x="${x}"` : ''}><input type="radio" name="${name}" value="${val}" ${on ? 'checked' : ''} ${off ? 'disabled' : ''}><span>${label}</span></label>`;
  const slider = (id, min, max, val, lo, hi, x) => `<div class="cp-slide" ${x ? `data-x="${x}"` : ''}><span>${lo}</span><input type="range" id="${id}" min="${min}" max="${max}" value="${val}"><span>${hi}</span></div>`;
  const kv = rows => `<table class="attrs cp-kv">${rows.map(r => `<tr ${r[2] ? `data-x="${r[2]}"` : ''}><th>${r[0]}</th><td>${r[1]}</td></tr>`).join('')}</table>`;

  // ---------------------------------------------------------------------------
  // Icons. The Control Panel has its own colourful 32-pixel pictures; they are
  // drawn here so the program needs no image files.
  // ---------------------------------------------------------------------------
  const MON = '<rect x="3" y="5" width="22" height="15" rx="1.5" fill="#dfe6ee" stroke="#5f6b7a"/><rect x="5.500" y="7.500" width="17" height="10" fill="#2f86d6"/><path d="M10 20h8l1 4H9z" fill="#8d99a8"/>';
  const DRV = '<rect x="3" y="14" width="22" height="11" rx="2" fill="#b9c3d1" stroke="#5f6b7a"/><circle cx="21" cy="19.500" r="1.400" fill="#57c26a"/>';
  const FOLD = '<path d="M3 9c0-1.100.9-2 2-2h7l3 3h12c1.100 0 2 .9 2 2v12c0 1.100-.9 2-2 2H5c-1.100 0-2-.9-2-2z" fill="#e9b53a" stroke="#b98a1c"/>';
  const GLOBE = '<circle cx="16" cy="16" r="12" fill="#5aa9e6" stroke="#27589a"/><path d="M4 16h24M16 4c-6 6-6 18 0 24M16 4c6 6 6 18 0 24M6.500 10h19M6.500 22h19" fill="none" stroke="#fff" stroke-width="1.100"/>';
  const TICK = (cx, cy) => `<circle cx="${cx}" cy="${cy}" r="6" fill="#2f9e58"/><path d="M${cx - 2.7} ${cy}l2 2 3.500-4" fill="none" stroke="#fff" stroke-width="1.800"/>`;
  const I = {
    net: '<rect x="3" y="5" width="15" height="11" rx="1" fill="#dfe6ee" stroke="#5f6b7a"/><rect x="5" y="7" width="11" height="7" fill="#2f86d6"/><rect x="14" y="15" width="15" height="11" rx="1" fill="#dfe6ee" stroke="#5f6b7a"/><rect x="16" y="17" width="11" height="7" fill="#3aa35a"/><path d="M8 16v5h6" fill="none" stroke="#5f6b7a" stroke-width="1.400"/>',
    fw: '<rect x="3" y="9" width="19" height="17" fill="#c8553d"/><path d="M3 14.700h19M3 20.300h19M9.500 9v5.700M16 14.700v5.600M8 20.300V26M14.500 20.300V26" stroke="#f3d2c7" stroke-width="1.100"/><path d="M22 5l7 2.500v6c0 4.500-3 8-7 9.500-4-1.500-7-5-7-9.500v-6z" fill="#2f9e58" stroke="#fff"/>',
    prog: '<rect x="4" y="8" width="20" height="16" rx="1.500" fill="#e8d5a8" stroke="#9a7b3a"/><path d="M4 13h20" stroke="#9a7b3a"/><circle cx="22" cy="21" r="7" fill="#dfe6ee" stroke="#5f6b7a"/><circle cx="22" cy="21" r="2" fill="#fff" stroke="#5f6b7a"/>',
    prn: '<rect x="8" y="4" width="16" height="9" fill="#fff" stroke="#5f6b7a"/><rect x="3" y="12" width="26" height="11" rx="2" fill="#8d99a8" stroke="#5f6b7a"/><rect x="8" y="19" width="16" height="9" fill="#fff" stroke="#5f6b7a"/><circle cx="25" cy="16" r="1.300" fill="#7fe08f"/>',
    cred: '<rect x="5" y="6" width="22" height="20" rx="2" fill="#7b8ba3" stroke="#44546b"/><rect x="8" y="9" width="16" height="14" rx="1" fill="#a9b6c9"/><circle cx="16" cy="16" r="3.500" fill="none" stroke="#44546b" stroke-width="1.600"/><path d="M16 12.500v-2M7 26v2M25 26v2" stroke="#44546b" stroke-width="1.600"/>',
    sys: MON + TICK(23, 22),
    power: '<rect x="5" y="9" width="12" height="19" rx="1.500" fill="#fff" stroke="#3b7d3b" stroke-width="1.400"/><rect x="8" y="6" width="6" height="3" fill="#3b7d3b"/><rect x="7" y="16" width="8" height="10" fill="#57c26a"/><path d="M24 6v6M20 12h8v3a4 4 0 01-8 0zM24 19v8" fill="#e8b93a" stroke="#8a6410" stroke-width="1.300"/>',
    clock: '<circle cx="16" cy="16" r="12" fill="#fff" stroke="#27589a" stroke-width="2.400"/><path d="M16 8.500V16l5 3" fill="none" stroke="#27589a" stroke-width="2" stroke-linecap="round"/>',
    region: GLOBE + '<circle cx="23" cy="23" r="6.500" fill="#fff" stroke="#27589a" stroke-width="1.500"/><path d="M23 19.500V23l2.500 1.500" fill="none" stroke="#27589a" stroke-width="1.400"/>',
    sound: '<path d="M5 12h6l8-6v20l-8-6H5z" fill="#8d99a8" stroke="#44546b"/><path d="M22 11c2.500 2.500 2.500 7.500 0 10M25 8c4.500 4.500 4.500 11.500 0 16" fill="none" stroke="#2f86d6" stroke-width="1.800" stroke-linecap="round"/>',
    mouse: '<rect x="10" y="5" width="12" height="22" rx="6" fill="#eef1f5" stroke="#5f6b7a" stroke-width="1.400"/><path d="M16 5v8M10 13h12" stroke="#5f6b7a" stroke-width="1.200"/>',
    kbd: '<rect x="3" y="10" width="26" height="13" rx="2" fill="#eef1f5" stroke="#5f6b7a" stroke-width="1.300"/><path d="M7 14h2M11 14h2M15 14h2M19 14h2M23 14h2M7 17.500h2M11 17.500h2M15 17.500h2M19 17.500h2M23 17.500h2M10 20.500h12" stroke="#5f6b7a" stroke-width="1.600"/>',
    inet: GLOBE + '<rect x="17" y="15" width="12" height="14" rx="1" fill="#fff" stroke="#5f6b7a"/><path d="M19.500 19l1.500 1.500 3-3M19.500 24l1.500 1.500 3-3" fill="none" stroke="#2f9e58" stroke-width="1.500"/>',
    bitlocker: DRV + '<rect x="16" y="9" width="13" height="10" rx="1.500" fill="#e0a526" stroke="#8a6410"/><path d="M19 9V7a3.500 3.500 0 017 0v2" fill="none" stroke="#8a6410" stroke-width="1.800"/>',
    flag: '<path d="M8 4v25" stroke="#5f6b7a" stroke-width="2.200" stroke-linecap="round"/><path d="M9 5c5-2.500 8 2.500 14 0v11c-6 2.500-9-2.500-14 0z" fill="#2f86d6" stroke="#1f5f9e"/>',
    wrench: MON + '<path d="M29 14l-9 9-3 1 1-3 9-9z" fill="#e8b93a" stroke="#8a6410"/>',
    recovery: MON + '<circle cx="23" cy="22" r="6.500" fill="#fff"/><path d="M27 22a4 4 0 11-1.300-3" fill="none" stroke="#2f9e58" stroke-width="2"/><path d="M27.500 16.500v3.500H24z" fill="#2f9e58"/>',
    history: FOLD + '<circle cx="22" cy="21" r="7" fill="#fff" stroke="#27589a" stroke-width="1.600"/><path d="M22 17v4l3 2" fill="none" stroke="#27589a" stroke-width="1.500"/>',
    backup: DRV + '<path d="M24 12V3M20 7l4-4 4 4" fill="none" stroke="#2f9e58" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"/>',
    index: '<rect x="4" y="5" width="17" height="22" rx="1" fill="#fff" stroke="#5f6b7a"/><path d="M7 10h11M7 14h11M7 18h6" stroke="#9aa8bc" stroke-width="1.400"/><circle cx="20" cy="19" r="5.500" fill="#dff0ff" stroke="#3f6f9e" stroke-width="1.800"/><path d="M24 23l5 5" stroke="#6b4a1e" stroke-width="2.800" stroke-linecap="round"/>',
    mail: '<rect x="6" y="6" width="23" height="16" rx="1.500" fill="#fff" stroke="#27589a" stroke-width="1.400"/><path d="M6.500 7l11 8 11-8" fill="none" stroke="#27589a" stroke-width="1.400"/><rect x="2" y="14" width="13" height="13" rx="1.500" fill="#0f6cbd"/><circle cx="8.500" cy="20.500" r="3.200" fill="none" stroke="#fff" stroke-width="1.700"/>',
    defaults: '<rect x="3" y="6" width="26" height="20" rx="2" fill="#fff" stroke="#5f6b7a"/><rect x="3" y="6" width="26" height="5" rx="2" fill="#2f86d6"/>' + TICK(16, 19),
    fxopts: FOLD + '<rect x="15" y="14" width="13" height="13" rx="1" fill="#fff" stroke="#5f6b7a"/><path d="M17.500 19l1.500 1.500 3-3M17.500 23.500h8" fill="none" stroke="#2f86d6" stroke-width="1.500"/>',
    font: '<rect x="4" y="4" width="24" height="24" rx="2" fill="#fff" stroke="#5f6b7a"/><text x="16" y="23" text-anchor="middle" font-size="19" font-weight="700" fill="#27589a" font-family="Georgia,serif">A</text>',
    ease: '<circle cx="16" cy="16" r="13" fill="#2f86d6"/><circle cx="16" cy="16" r="9.500" fill="none" stroke="#fff" stroke-width="1.600" stroke-dasharray="11 4"/><path d="M16 9.500V16l4 3" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/>',
    tools: '<circle cx="13" cy="14" r="7" fill="none" stroke="#6b7a90" stroke-width="5" stroke-dasharray="3.600 1.900"/><circle cx="13" cy="14" r="5.500" fill="#9aa8bc"/><circle cx="13" cy="14" r="2.200" fill="#fff"/><path d="M29 19l-8 8-3 1 1-3 8-8z" fill="#e8b93a" stroke="#8a6410"/>',
    autoplay: '<circle cx="14" cy="15" r="11" fill="#dfe6ee" stroke="#5f6b7a"/><circle cx="14" cy="15" r="3" fill="#fff" stroke="#5f6b7a"/><circle cx="23" cy="23" r="7" fill="#2f9e58"/><path d="M21 19.500v7l6-3.500z" fill="#fff"/>',
    color: '<path d="M16 16V4a12 12 0 0110.400 6z" fill="#e03131"/><path d="M16 16l10.400-6a12 12 0 010 12z" fill="#f5b700"/><path d="M16 16l10.400 6A12 12 0 0116 28z" fill="#2f9e58"/><path d="M16 16v12a12 12 0 01-10.400-6z" fill="#2f86d6"/><path d="M16 16L5.600 22a12 12 0 010-12z" fill="#7b4fd6"/><path d="M16 16L5.600 10A12 12 0 0116 4z" fill="#e8590c"/>',
    phone: '<rect x="5" y="14" width="22" height="13" rx="2" fill="#7b8ba3" stroke="#44546b"/><path d="M4 12c0-5 24-5 24 0v3h-6v-3H10v3H4z" fill="#44546b"/><circle cx="16" cy="21" r="3.500" fill="#dfe6ee"/>',
    remote: MON + '<path d="M16 23h11M23 19l4 4-4 4" fill="none" stroke="#e8590c" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/>',
    speech: '<rect x="12" y="4" width="8" height="15" rx="4" fill="#8d99a8" stroke="#44546b"/><path d="M8 15a8 8 0 0016 0M16 23v5M11 28h10" fill="none" stroke="#44546b" stroke-width="1.800" stroke-linecap="round"/>',
    storage: [5, 13, 21].map(y => `<rect x="5" y="${y}" width="22" height="6" rx="1.500" fill="#b9c3d1" stroke="#5f6b7a"/><circle cx="23" cy="${y + 3}" r="1.200" fill="#57c26a"/>`).join(''),
    sync: '<circle cx="16" cy="16" r="13" fill="#2f9e58"/><path d="M22 13a7 7 0 00-12-1M10 19a7 7 0 0012 1" fill="none" stroke="#fff" stroke-width="2.200" stroke-linecap="round"/><path d="M23.500 8.500v5h-5zM8.500 23.500v-5h5z" fill="#fff"/>',
    taskbar: '<rect x="3" y="6" width="26" height="19" rx="1.500" fill="#2f86d6" stroke="#1f5f9e"/><rect x="3" y="20" width="26" height="5" fill="#16213a"/><rect x="6" y="21.500" width="3" height="2" fill="#7fc4ff"/><rect x="11" y="21.500" width="3" height="2" fill="#fff"/><rect x="15.500" y="21.500" width="3" height="2" fill="#fff"/>',
    mobility: '<rect x="6" y="7" width="20" height="13" rx="1.500" fill="#dfe6ee" stroke="#5f6b7a"/><rect x="8" y="9" width="16" height="9" fill="#2f86d6"/><path d="M3 24h26l-2-4H5z" fill="#8d99a8" stroke="#5f6b7a"/>',
    work: FOLD + '<rect x="14" y="16" width="14" height="10" rx="1.500" fill="#27589a"/><path d="M18 16v-2h6v2" fill="none" stroke="#27589a" stroke-width="1.600"/><path d="M14 20.500h14" stroke="#fff"/>',
    look: MON + '<path d="M19 27c0-4 3-9 9-12 1 6-2 11-6 12z" fill="#e8590c" stroke="#fff" stroke-width=".8"/>',
    gen: '<circle cx="16" cy="16" r="9" fill="none" stroke="#6b7a90" stroke-width="6" stroke-dasharray="4.600 2.470"/><circle cx="16" cy="16" r="7.500" fill="#9aa8bc"/><circle cx="16" cy="16" r="3" fill="#fff"/>',
    cmd: '<rect x="3" y="6" width="26" height="20" rx="2" fill="#1c1c1c"/><path d="M8 12l4 3.500-4 3.500M14 20h6" fill="none" stroke="#fff" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round"/>',
    reg: '<rect x="4" y="4" width="10" height="10" fill="#5aa9e6" stroke="#27589a"/><rect x="16" y="6" width="10" height="10" fill="#7fc4ff" stroke="#27589a"/><rect x="7" y="17" width="10" height="10" fill="#2f86d6" stroke="#27589a"/><rect x="19" y="18" width="9" height="9" fill="#9fd3ff" stroke="#27589a"/>',
    chart: '<rect x="3" y="5" width="26" height="22" rx="2" fill="#fff" stroke="#5f6b7a"/><path d="M6 22l5-6 4 3 5-9 6 7" fill="none" stroke="#2f9e58" stroke-width="1.800" stroke-linejoin="round"/>',
    wifi: '<path d="M4 13c7-7 17-7 24 0M8 17.500c5-5 11-5 16 0M12 22c2.500-2.500 5.500-2.500 8 0" fill="none" stroke="#2f86d6" stroke-width="2.600" stroke-linecap="round"/><circle cx="16" cy="26" r="2" fill="#2f86d6"/>',
    bt: '<rect x="8" y="3" width="16" height="26" rx="8" fill="#2f6fd6"/><path d="M12 11l8 8-4 4V9l4 4-8 8" fill="none" stroke="#fff" stroke-width="1.800" stroke-linejoin="round" stroke-linecap="round"/>',
    vpn: MON + '<rect x="17" y="16" width="12" height="10" rx="1.500" fill="#e0a526" stroke="#8a6410"/><path d="M20 16v-2a3 3 0 016 0v2" fill="none" stroke="#8a6410" stroke-width="1.700"/>'
  };
  // '@app:x' = borrow a program icon, '@ic:x' = borrow a small Windows icon
  const svg32 = (body, size) => `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 32 32" aria-hidden="true">${body}</svg>`;
  const pic = (k, size) => k.startsWith('@app:') ? S.app(k.slice(5), size) : k.startsWith('@ic:') ? S.ic(k.slice(4), size) : svg32(I[k] || I.gen, size);

  // ---------------------------------------------------------------------------
  // The applets ("All Control Panel Items").  id: [name, category, kind, icon, search words]
  //   kind  page = a page inside this window · dlg = opens a dialog box · go = hands over to another program
  // ---------------------------------------------------------------------------
  const AP = {
    tools: ['Windows Tools', 'sec', 'page', 'tools', 'administrative tools services event viewer computer management registry'],
    autoplay: ['AutoPlay', 'hw', 'page', 'autoplay', 'usb dvd media removable'],
    backup: ['Backup and Restore (Windows 7)', 'sec', 'page', 'backup', 'system image repair disc'],
    bitlocker: ['BitLocker Drive Encryption', 'sec', 'page', 'bitlocker', 'encryption recovery key tpm'],
    color: ['Color Management', 'hw', 'dlg', 'color', 'colour profile icc display calibrate'],
    cred: ['Credential Manager', 'usr', 'page', 'cred', 'saved passwords stored credentials vault lockout keymgr'],
    datetime: ['Date and Time', 'clock', 'dlg', 'clock', 'time zone clock sync timedate.cpl'],
    defaults: ['Default Programs', 'prog', 'page', 'defaults', 'default apps file types associations'],
    devmgr: ['Device Manager', 'hw', 'go', '@app:devmgmt', 'drivers hardware devmgmt.msc'],
    printers: ['Devices and Printers', 'hw', 'page', 'prn', 'printer queue scanner add a printer default'],
    ease: ['Ease of Access Center', 'ease', 'page', 'ease', 'accessibility magnifier narrator high contrast on-screen keyboard'],
    fxopts: ['File Explorer Options', 'look', 'dlg', 'fxopts', 'folder options hidden files extensions'],
    filehist: ['File History', 'sec', 'page', 'history', 'backup restore previous versions'],
    fonts: ['Fonts', 'look', 'page', 'font', 'typeface cleartype'],
    index: ['Indexing Options', 'sec', 'dlg', 'index', 'search index rebuild outlook search'],
    inet: ['Internet Options', 'net', 'dlg', 'inet', 'proxy trusted sites inetcpl.cpl browser homepage certificates'],
    kbd: ['Keyboard', 'hw', 'dlg', 'kbd', 'repeat rate cursor blink'],
    mail: ['Mail (Microsoft Outlook)', 'usr', 'dlg', 'mail', 'outlook profile email accounts data files ost'],
    mouse: ['Mouse', 'hw', 'dlg', 'mouse', 'pointer speed double-click buttons main.cpl'],
    nsc: ['Network and Sharing Center', 'net', 'page', 'net', 'network status adapter sharing connection'],
    ncpa: ['Network Connections', 'net', 'page', 'net', 'ncpa.cpl adapters ethernet wi-fi ipv4 ip address dns', 1],
    phone: ['Phone and Modem', 'hw', 'dlg', 'phone', 'dialing rules modem'],
    power: ['Power Options', 'hw', 'page', 'power', 'sleep battery power plan fast startup lid powercfg.cpl'],
    appwiz: ['Programs and Features', 'prog', 'page', 'prog', 'uninstall repair change installed programs updates windows features appwiz.cpl'],
    recovery: ['Recovery', 'sec', 'page', 'recovery', 'system restore recovery drive reset'],
    region: ['Region', 'clock', 'dlg', 'region', 'date format number format locale intl.cpl'],
    remoteapp: ['RemoteApp and Desktop Connections', 'sec', 'page', 'remote', 'remote desktop rds workspace'],
    secmaint: ['Security and Maintenance', 'sec', 'page', 'flag', 'action center uac reliability status'],
    sound: ['Sound', 'hw', 'dlg', 'sound', 'speakers microphone playback recording volume mmsys.cpl'],
    speech: ['Speech Recognition', 'ease', 'page', 'speech', 'microphone dictation voice'],
    storage: ['Storage Spaces', 'sec', 'page', 'storage', 'pool drives mirror'],
    sync: ['Sync Center', 'sec', 'page', 'sync', 'offline files sync partnerships'],
    sys: ['System', 'sec', 'go', 'sys', 'computer name domain ram processor about sysdm.cpl remote'],
    taskbar: ['Taskbar and Navigation', 'look', 'dlg', 'taskbar', 'taskbar start menu notification area'],
    trouble: ['Troubleshooting', 'sec', 'page', 'wrench', 'troubleshooter fix problems'],
    users: ['User Accounts', 'usr', 'page', '@ic:group', 'account type password uac netplwiz local administrators'],
    fw: ['Windows Defender Firewall', 'sec', 'page', 'fw', 'firewall allow an app ports firewall.cpl wf.msc'],
    mobility: ['Windows Mobility Center', 'hw', 'dlg', 'mobility', 'brightness battery presentation'],
    work: ['Work Folders', 'sec', 'page', 'work', 'work folders sync files']
  };
  const apIds = Object.keys(AP).filter(id => !AP[id][5]).sort((a, b) => AP[a][0].localeCompare(AP[b][0]));
  const ico = (id, size) => pic(AP[id] ? AP[id][3] : id, size);
  // The second level of the breadcrumb for pages that hang under another page.
  const SUBN = { 'fw:allow': 'Allowed apps', 'fw:onoff': 'Customize Settings', 'appwiz:updates': 'Installed Updates', 'power:buttons': 'System Settings', 'power:plan': 'Edit Plan Settings', 'users:manage': 'Manage Accounts', 'nsc:sharing': 'Advanced sharing settings' };

  // The eight categories of the home page: [id, name, icon, links under the name, [applet, its task links]]
  // A link is [text, target]. A target is an applet id, 'applet:subpage', or '!something' for a special action.
  const CATS = [
    ['sec', 'System and Security', 'flag', [["Review your computer's status", 'secmaint'], ['Save backup copies of your files with File History', 'filehist'], ['Backup and Restore (Windows 7)', 'backup']], [
      ['secmaint', [["Review your computer's status and resolve issues", 'secmaint'], ['Change User Account Control settings', '!uac'], ['Troubleshoot common computer problems', 'trouble']]],
      ['fw', [['Check firewall status', 'fw'], ['Allow an app through Windows Firewall', 'fw:allow']]],
      ['sys', [['View amount of RAM and processor speed', 'sys'], ['Allow remote access', '!sysdm:remote'], ['Launch remote assistance', '!msra'], ['See the name of this computer', '!sysdm:name']]],
      ['power', [['Change what the power buttons do', 'power:buttons'], ['Change when the computer sleeps', 'power:plan']]],
      ['filehist', [['Save backup copies of your files with File History', 'filehist'], ['Restore your files with File History', 'filehist']]],
      ['backup', [['Backup and Restore (Windows 7)', 'backup'], ['Restore files from backup', 'backup']]],
      ['bitlocker', [['Manage BitLocker', 'bitlocker']]],
      ['storage', [['Manage Storage Spaces', 'storage']]],
      ['work', [['Manage Work Folders', 'work']]],
      ['tools', [['Free up disk space', '!tool:Disk Clean-up'], ['Defragment and optimise your drives', '!tool:Defragment and Optimise Drives'], ['View event logs', '!tool:Event Viewer'], ['Schedule tasks', '!tool:Task Scheduler']]]]],
    ['net', 'Network and Internet', 'net', [['View network status and tasks', 'nsc']], [
      ['nsc', [['View network status and tasks', 'nsc'], ['Connect to a network', 'ncpa'], ['View network computers and devices', '!netview']]],
      ['inet', [['Change your homepage', 'inet'], ['Manage browser add-ons', 'inet:programs'], ['Delete browsing history and cookies', '!inetdel']]]]],
    ['hw', 'Hardware and Sound', 'prn', [['View devices and printers', 'printers'], ['Add a device', '!addprinter'], ['Adjust commonly used mobility settings', 'mobility']], [
      ['printers', [['Add a device', '!addprinter'], ['Advanced printer setup', '!addprinter'], ['Mouse', 'mouse'], ['Device Manager', 'devmgr']]],
      ['autoplay', [['Change default settings for media or devices', 'autoplay'], ['Play CDs or other media automatically', 'autoplay']]],
      ['sound', [['Adjust system volume', 'mobility'], ['Change system sounds', 'sound:sounds'], ['Manage audio devices', 'sound']]],
      ['power', [['Change battery settings', 'power'], ['Change what the power buttons do', 'power:buttons'], ['Change when the computer sleeps', 'power:plan'], ['Choose a power plan', 'power']]],
      ['mobility', [['Adjust commonly used mobility settings', 'mobility']]]]],
    ['prog', 'Programs', 'prog', [['Uninstall a program', 'appwiz']], [
      ['appwiz', [['Uninstall a program', 'appwiz'], ['Turn Windows features on or off', '!features'], ['View installed updates', 'appwiz:updates'], ['Run programs made for previous versions of Windows', '!ts:compat']]],
      ['defaults', [['Change default settings for media or devices', 'autoplay']]]]],
    ['usr', 'User Accounts', '@ic:group', [['Change account type', 'users:manage']], [
      ['users', [['Change account type', 'users:manage'], ['Remove user accounts', 'users:manage']]],
      ['cred', [['Manage Web Credentials', 'cred:web'], ['Manage Windows Credentials', 'cred:win']]],
      ['mail', []]]],
    ['look', 'Appearance and Personalisation', 'look', [], [
      ['taskbar', [['Navigation properties', 'taskbar']]],
      ['ease', [['Accommodate low vision', 'ease'], ['Use screen reader', 'ease'], ['Turn on easy access keys', 'ease'], ['Turn High Contrast on or off', 'ease']]],
      ['fxopts', [['Specify single- or double-click to open', 'fxopts'], ['Show hidden files and folders', 'fxopts:view']]],
      ['fonts', [['Preview, delete or show and hide fonts', 'fonts'], ['Change Font Settings', 'fonts']]]]],
    ['clock', 'Clock and Region', 'region', [['Change date, time or number formats', 'region']], [
      ['datetime', [['Set the time and date', 'datetime'], ['Change the time zone', 'datetime'], ['Add clocks for different time zones', 'datetime:clocks']]],
      ['region', [['Change date, time or number formats', 'region']]]]],
    ['ease', 'Ease of Access', 'ease', [['Let Windows suggest settings', 'ease'], ['Optimise visual display', 'ease']], [
      ['ease', [['Let Windows suggest settings', 'ease'], ['Optimise visual display', 'ease'], ['Replace sounds with visual cues', 'ease'], ['Change how your mouse works', 'mouse'], ['Change how your keyboard works', 'kbd']]],
      ['speech', [['Start speech recognition', 'speech'], ['Set up a microphone', 'speech']]]]]
  ];
  const catOf = id => CATS.find(k => k[0] === id);

  // ---------------------------------------------------------------------------
  // Where you are in the window.  at = 'home' | 'cat:<id>' | '<applet>' | '<applet>:<sub>'
  // ---------------------------------------------------------------------------
  const V = { view: 'cat', at: 'home', back: [], fwd: [], q: '', sel: null, host: null, cred: {}, tab: {} };
  function go(at, keep) {
    V.q = '';
    if (at === V.at) return draw();
    if (!keep) { V.back.push(V.at); V.fwd = []; }
    V.at = at; V.sel = null; draw();
  }
  // Follow a link: a page, a dialog box, another program, or a special action.
  function open(t) {
    t = String(t);
    if (t[0] === '!') { const i = t.indexOf(':'), k = i < 0 ? t.slice(1) : t.slice(1, i); return SPECIAL[k] && SPECIAL[k](i < 0 ? null : t.slice(i + 1)); }
    if (t === 'home' || t.startsWith('cat:')) return go(t);
    const i = t.indexOf(':'), id = i < 0 ? t : t.slice(0, i), sub = i < 0 ? null : t.slice(i + 1), a = AP[id];
    if (!a) return;
    if (a[2] !== 'page') return DLG[id](sub);
    if (sub && !SUBN[t]) { V.tab[id] = sub; return go(id); }           // e.g. cred:win = Credential Manager, on Windows Credentials
    go(t);
  }
  function crumbs() {
    const out = [['Control Panel', 'home']];
    const all = () => out.push(['All Control Panel Items', 'home']);
    if (V.at === 'home') { if (V.view !== 'cat') all(); return out; }
    if (V.at.startsWith('cat:')) { out.push([catOf(V.at.slice(4))[1], V.at]); return out; }
    const id = V.at.split(':')[0], a = AP[id];
    if (V.view === 'cat') out.push([catOf(a[1])[1], 'cat:' + a[1]]); else all();
    out.push([a[0], id]);
    if (SUBN[V.at]) out.push([SUBN[V.at], V.at]);
    return out;
  }
  // What "control printers", "ncpa.cpl", "wf.msc"… mean (Sim.appFor leaves the typed text in Sim.cplWant).
  const WANT = [
    [/ncpa\.cpl|netconnections/, 'ncpa'], [/appwiz\.cpl|programs/, 'appwiz'], [/firewall\.cpl|wf\.msc/, 'fw'], [/sysdm\.cpl/, '!sysdm:name'], [/systempropertiesadvanced/, '!sysdm:advanced'],
    [/inetcpl\.cpl/, 'inet'], [/powercfg\.cpl/, 'power'], [/timedate\.cpl/, 'datetime'], [/intl\.cpl/, 'region'], [/mmsys\.cpl|sndvol/, 'sound'], [/main\.cpl|mouse/, 'mouse'],
    [/desk\.cpl|desktop/, '!display'], [/printers/, 'printers'], [/userpasswords2|netplwiz|lusrmgr/, '!netplwiz'], [/userpasswords/, 'users'], [/keymgr|credential/, 'cred'],
    [/msinfo32/, '!msinfo'], [/optionalfeatures/, '!features'], [/certmgr/, '!certs'], [/compmgmt/, '!tool:Computer Management'], [/wscui\.cpl/, 'secmaint'], [/hdwwiz\.cpl/, 'devmgr'],
    [/bthprops\.cpl/, 'printers'], [/keyboard/, 'kbd'], [/folders/, 'fxopts'], [/fonts/, 'fonts'], [/admintools/, 'tools'], [/telephon\.cpl/, 'phone'], [/update/, '!wu']
  ];
  const wanted = t => { const s = String(t || '').replace(/^control(\.exe)?\s*/, '').replace(/^\/name\s+microsoft\./, '').trim(); if (!s) return 'home'; const hit = WANT.find(w => w[0].test(s)); return hit ? hit[1] : 'home'; };

  const lnk = (label, target, x, cls) => `<button class="cp-lnk ${cls || ''}" data-act="go" data-id="${h(target)}" data-x="${x}">${label}</button>`;
  const alnk = (label, act, x, id) => `<button class="cp-lnk" data-act="${act}" ${id ? `data-id="${h(id)}"` : ''} data-x="${x}">${SHIELD}${label}</button>`;
  // The usual layout of an applet page: blue links down the left, the content on the right.
  const page = (side, main, also) => `<div class="cp-side" data-scroll="cpside">${lnk('Control Panel Home', 'home', 'cp.home', 'b')}${side || ''}${also ? `<div class="cp-also"><em>See also</em>${also}</div>` : ''}</div><div class="cp-main" data-scroll="cpmain">${main}</div>`;
  const viewBy = () => `<span class="cp-view" data-x="cp.viewby">View by: <button class="cp-lnk" data-act="viewby">${{ cat: 'Category', large: 'Large icons', small: 'Small icons' }[V.view]} ▾</button></span>`;

  function homeCat() {
    return `<div class="cp-home"><div class="cp-hh"><h2>Adjust your computer's settings</h2>${viewBy()}</div><div class="cp-cats">${CATS.map(k => `<div class="cp-cat">${pic(k[2], 44)}<div><button class="cp-ch" data-act="go" data-id="cat:${k[0]}" data-x="cp.cat.${k[0]}">${k[1]}</button>${k[3].map(l => lnk(l[0], l[1], 'cp.cat.' + k[0])).join('')}</div></div>`).join('')}</div></div>`;
  }
  function homeIcons() {
    return `<div class="cp-home"><div class="cp-hh"><h2>Adjust your computer's settings</h2>${viewBy()}</div><div class="cp-icons ${V.view}">${apIds.map(id => `<button data-act="go" data-id="${id}" data-x="cp.a.${id}">${ico(id, V.view === 'large' ? 32 : 16)}<span>${h(AP[id][0])}</span></button>`).join('')}</div></div>`;
  }
  function catPage(id) {
    const k = catOf(id);
    return page(CATS.map(o => lnk(o[1], 'cat:' + o[0], 'cp.cat.' + o[0], o[0] === id ? 'on' : '')).join(''),
      k[4].map(it => `<div class="cp-item">${ico(it[0], 32)}<div><button class="cp-ch" data-act="go" data-id="${it[0]}" data-x="cp.a.${it[0]}">${h(AP[it[0]][0])}</button><p>${it[1].map(l => lnk(l[0], l[1], 'cp.a.' + it[0])).join('<i>|</i>')}</p></div></div>`).join(''));
  }
  function searchHtml() {
    const q = V.q.toLowerCase(), hits = [];
    Object.keys(AP).forEach(id => {
      const a = AP[id], tasks = [];
      CATS.forEach(k => k[4].forEach(it => { if (it[0] === id) it[1].forEach(l => { if (l[0].toLowerCase().includes(q) && !tasks.find(t => t[0] === l[0])) tasks.push(l); }); }));
      if ((a[0] + ' ' + a[4]).toLowerCase().includes(q) || tasks.length) hits.push([id, tasks]);
    });
    return `<div class="cp-home">${hits.length ? hits.map(x => `<div class="cp-item">${ico(x[0], 32)}<div><button class="cp-ch" data-act="go" data-id="${x[0]}" data-x="cp.a.${x[0]}">${h(AP[x[0]][0])}</button><p>${x[1].map(l => lnk(l[0], l[1], 'cp.a.' + x[0])).join('<i>|</i>')}</p></div></div>`).join('') : `<p class="cp-none" data-x="cp.search">No items match your search.</p>`}</div>`;
  }

  const PG = {}, DLG = {}, SPECIAL = {}, ACTS = {};

  // Hand over to another program, keeping the PC you are looking at.
  function toSettings(pg, sub) { const c = host(), via = S.hostVia(APP); if (via) S.openOn('settings', c.id, via); S.settingsShow(pg, sub); S.render('settings'); }
  function toProg(app) {
    const c = host(), via = S.hostVia(APP);
    if (!S.views[app]) return;
    if (via && S.PC_TOOLS.includes(app)) return S.openOn(app, c.id, via);
    if (via && app === 'term' && S.termAt) return S.termAt(c.id);
    if (via) return say('Windows Tools', `<b>${h(S.APPS[app].name)}</b> is not installed on ${h(c.name)}. The administration consoles (RSAT) are only on the IT PC, <b>${h(S.obj(S.MYPC).name)}</b>.`, '⚠️');
    S.go(app);
  }
  const changed = (title, html) => { S.did(title, html); S.commit(); };

  // ===========================================================================
  // NETWORK — Network and Sharing Center, Network Connections (ncpa.cpl)
  // ===========================================================================
  const DNS = ['10.10.0.10', '10.10.0.11'], APIPA = '169.254.41.77';
  const gwOf = c => S.isServer(c) ? '10.10.0.1' : '10.10.20.1';
  const ip4 = c => { const x = X(c); return x.ip4 || (x.ip4 = { ip: S.isServer(c), dns: S.isServer(c) }); };
  const devOff = (c, id) => !!(S.dev && S.dev.off(c, id));
  function nics(c) {
    const p = S.pcx(c.id), x = X(c), srv = S.isServer(c);
    const L = [{ id: 'eth', dev: 'net.eth', name: 'Ethernet', hw: srv ? 'Microsoft Hyper-V Network Adapter' : 'Intel(R) Ethernet Connection (16) I219-LM', off: !!p.nicOff || devOff(c, 'net.eth'), pic: 'net' }];
    if (laptop(c)) L.push({ id: 'wifi', dev: 'net.wifi', name: 'Wi-Fi', hw: 'Intel(R) Wi-Fi 6E AX211 160MHz', off: !!x.nics.wifi || devOff(c, 'net.wifi'), pic: 'wifi' }, { id: 'bt', dev: 'bt', name: 'Bluetooth Network Connection', hw: 'Bluetooth Device (Personal Area Network)', off: !!x.nics.bt || devOff(c, 'bt'), pic: 'bt' });
    L.forEach(n => { n.up = !n.off && n.id === 'eth'; n.state = n.off ? 'Disabled' : n.id !== 'eth' ? 'Not connected' : c.issues.dhcp ? 'Unidentified network' : S.DOMAIN; });
    return L;
  }
  const nic = (c, id) => nics(c).find(n => n.id === id) || nics(c)[0];

  PG.nsc = (c, sub) => {
    if (sub === 'sharing') return sharingPage(c);
    const e = nic(c, 'eth'), apipa = c.issues.dhcp;
    const active = e.off ? '<p class="cp-none">You are currently not connected to any networks.</p>'
      : `<div class="cp-netrow" data-x="cp.nsc.active"><div><b>${apipa ? 'Unidentified network' : h(S.DOMAIN)}</b><span>${apipa ? 'Public network' : 'Domain network'}</span></div><table><tr><th>Access type:</th><td>${apipa ? 'No network access' : 'Internet'}</td></tr><tr><th>Connections:</th><td>${pic('net', 16)} <button class="cp-lnk" data-act="nicstatus" data-id="eth" data-x="cp.nic.status">Ethernet</button></td></tr></table></div>`;
    return page(lnk('Change adapter settings', 'ncpa', 'cp.nsc.adapters') + lnk('Change advanced sharing settings', 'nsc:sharing', 'cp.nsc.sharing') + lnk('Media streaming options', '!media', 'cp.nsc.media'),
      `<h2 class="cp-h">View your basic network information and set up connections</h2>
       <div class="cp-sec">View your active networks</div>${active}
       <div class="cp-sec">Change your networking settings</div>
       <div class="cp-task" data-x="cp.nsc.new">${pic('net', 24)}<div>${lnk('Set up a new connection or network', '!newconn', 'cp.nsc.new')}<p>Set up a broadband, dial-up or VPN connection, or set up a router or access point.</p></div></div>
       <div class="cp-task" data-x="cp.nsc.trouble">${pic('wrench', 24)}<div><button class="cp-lnk" data-act="nicdiag" data-id="eth" data-x="cp.nsc.trouble">Troubleshoot problems</button><p>Diagnose and repair network problems or get troubleshooting information.</p></div></div>`,
      lnk('Internet Options', 'inet', 'cp.a.inet') + lnk('Windows Defender Firewall', 'fw', 'cp.a.fw'));
  };
  PG.ncpa = c => {
    const L = nics(c), s = L.find(n => n.id === V.sel);
    const bar = s ? `<button data-act="nictoggle" data-id="${s.id}" data-x="cp.nic.disable">${s.off ? 'Enable' : 'Disable'} this network device</button><button data-act="nicdiag" data-id="${s.id}" data-x="cp.nic.diag">Diagnose this connection</button><button data-act="nicrename" data-x="cp.nic.rename">Rename this connection</button>${s.off ? '' : `<button data-act="nicstatus" data-id="${s.id}" data-x="cp.nic.status">View status of this connection</button>`}<button data-act="nicprops" data-id="${s.id}" data-x="cp.nic.props">Change settings of this connection</button>` : '';
    return `<div class="cp-full"><div class="cp-bar" data-x="cp.ncpa.bar"><button data-act="organise" data-x="cp.organise">Organise ▾</button>${bar}</div>
      <div class="cp-tiles" data-scroll="cpmain" data-x="cp.ncpa">${L.map(n => `<button class="cp-nic ${n.off ? 'off' : ''} ${V.sel === n.id ? 'sel' : ''}" data-sel="${n.id}" data-dbl="${n.off ? 'nictoggle' : 'nicstatus'}" data-ctx="nic" data-id="${n.id}" data-x="cp.nic.${n.id}">${pic(n.pic, 40)}<span><b>${n.name}</b><em>${h(n.state)}</em><em>${h(n.hw)}</em></span></button>`).join('')}</div>
      <div class="cp-status">${L.length} items${s ? ' &nbsp; 1 item selected' : ''}</div></div>`;
  };
  function setNic(n, off) {
    const c = host(), p = S.pcx(c.id), x = X(c), via = S.hostVia(APP);
    if (n.id === 'eth' && off) {
      if (via === 'qa') return say('Network Connections', `You are connected to ${h(c.name)} through Quick Assist, and Quick Assist travels over this adapter. Disabling it would cut your own session, and nobody at the PC could turn it back on for you.<br><br>Do this at the PC, or talk the user through it.`, '⚠️');
      if (!via) return say('Network Connections', `This is your own PC. Disabling its only connected adapter would take you off the network in the middle of your work, so the simulator leaves it on.`, '⚠️');
    }
    admin('Network Connections', () => {
      if (n.id === 'eth') {
        p.nicOff = off;
        if (p.dev && p.dev[n.dev]) p.dev[n.dev].off = off;
        if (!off) c.issues.dhcp = !dhcpOk(c);       // a fresh start asks DHCP for an address again
      } else { x.nics[n.id] = off; if (!off && p.dev && p.dev[n.dev]) p.dev[n.dev].off = false; }
      changed(`${off ? 'Disabled' : 'Enabled'} the ${n.name} adapter on ${c.name}`, off
        ? '<p>A disabled adapter is switched off in Windows: no address, no traffic, and it shows grey with the word <b>Disabled</b>. Nothing is uninstalled.</p><p>Disable, wait a few seconds, Enable is the software version of pulling the cable out and pushing it back in.</p>'
        : `<p>Enabling an adapter starts it from nothing: it detects the cable or the Wi-Fi network and asks DHCP for an address again.</p>${n.id !== 'eth' ? '' : c.issues.dhcp ? '<p>⚠️ No DHCP server answered, so Windows gave itself a <b>169.254.x.x</b> address. Look at the DHCP server next (the DHCP console on the IT PC).</p>' : '<p>✅ The DHCP server answered and the PC has a normal address again.</p>'}`);
    });
  }
  ACTS.nictoggle = d => { const n = nic(host(), d.id); setNic(n, !n.off); };
  ACTS.nicrename = () => say('Network Connections', 'Renaming a connection only changes the label you see here (for example "Ethernet" to "Office LAN"). Scripts and documentation at Brightwave use the standard names, so the simulator keeps them.');
  ACTS.organise = (d, e, el) => S.ctx(e, [{ label: 'Layout', disabled: true }, { label: 'Select all', disabled: true }, { sep: true }, { label: 'Folder and search options', x: 'cp.a.fxopts', onClick: () => open('fxopts') }, { sep: true }, { label: 'Close', onClick: () => S.closeWin(APP) }], el);
  ACTS.nicstatus = d => nicStatus(d.id);
  ACTS.nicprops = d => nicProps(d.id);
  ACTS.nicdiag = d => nicDiag(d.id);

  function nicDetails(c, n) {
    const a = c.issues.dhcp, st = ip4(c), dhcp = !st.ip, rows = [['Connection-specific DNS Suffix', a ? '' : S.DOMAIN, 'cp.det.suffix'], ['Description', h(n.hw), 'cp.det.desc'], ['Physical Address', h(S.macOf(c)), 'cp.det.mac'], ['DHCP Enabled', dhcp ? 'Yes' : 'No', 'cp.det.dhcp']];
    if (a) rows.push(['Autoconfiguration IPv4 Address', `<b class="bad">${APIPA}</b>`, 'cp.det.apipa'], ['IPv4 Subnet Mask', '255.255.0.0', 'cp.det.mask'], ['IPv4 Default Gateway', '', 'cp.det.gw'], ['IPv4 DNS Servers', DNS.join('<br>'), 'cp.det.dns']);
    else {
      rows.push(['IPv4 Address', h(c.ip), 'cp.det.ip'], ['IPv4 Subnet Mask', '255.255.255.0', 'cp.det.mask']);
      if (dhcp) rows.push(['Lease Obtained', daysAgo(0.3), 'cp.det.lease'], ['Lease Expires', daysAgo(-7.7), 'cp.det.lease']);
      rows.push(['IPv4 Default Gateway', gwOf(c), 'cp.det.gw']);
      if (dhcp) rows.push(['IPv4 DHCP Server', DNS[0], 'cp.det.dhcpsrv']);
      rows.push(['IPv4 DNS Servers', DNS.join('<br>'), 'cp.det.dns']);
    }
    rows.push(['IPv4 WINS Server', '', 'cp.det.wins'], ['NetBIOS over Tcpip Enabled', 'Yes', 'cp.det.wins'], ['Link-local IPv6 Address', 'fe80::' + (hash(c.id) % 65536).toString(16) + ':' + (hash(c.name) % 65536).toString(16) + ':9c1e:4d2a%12', 'cp.det.ipv6']);
    S.explain('cp.nic.details', true);
    S.modal({ title: 'Network Connection Details', width: 420, cls: 'cp-dlg', body: `<p>Network Connection Details:</p><table class="cp-grid"><tr><th>Property</th><th>Value</th></tr>${rows.map(r => `<tr data-x="${r[2]}"><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table>`, buttons: [{ label: 'Close', primary: true }] });
  }
  function nicStatus(id) {
    const c = host(), n = nic(c, id);
    if (n.off) return say('Network Connections', `<b>${n.name}</b> is disabled. Enable it first (right-click › Enable).`, '⚠️');
    if (!n.up) return say(n.name + ' Status', `<b>${n.name}</b> is not connected to a network, so there is no status to show. On this PC the wired <b>Ethernet</b> adapter carries the traffic.`);
    const a = c.issues.dhcp, sent = 20 + hash(c.id) % 60, got = 150 + hash(c.name) % 400;
    const m = S.modal({
      title: n.name + ' Status', width: 380, cls: 'cp-dlg',
      body: `<div class="tabs"><button class="on" data-x="cp.nic.status">General</button></div><div class="tabpane"><fieldset class="cp-fs"><legend>Connection</legend>${kv([['IPv4 Connectivity:', a ? '<b class="bad">No network access</b>' : 'Internet', 'cp.st.conn'], ['IPv6 Connectivity:', 'No network access', 'cp.st.conn'], ['Media State:', 'Enabled', 'cp.st.media'], ['Duration:', '0' + (1 + hash(c.id) % 8) + ':' + (10 + hash(c.name) % 49) + ':07', 'cp.st.media'], ['Speed:', '1.0 Gbps', 'cp.st.speed']])}<button class="btn" data-a="det" data-x="cp.nic.details">Details...</button></fieldset>
        <fieldset class="cp-fs" data-x="cp.st.activity"><legend>Activity</legend><div class="cp-activity"><span>Sent<br><b>${(sent * 1048576 + 51233).toLocaleString('en-GB')}</b></span>${pic('net', 40)}<span>Received<br><b>${a ? '0' : (got * 1048576 + 90412).toLocaleString('en-GB')}</b></span></div><em>Bytes</em></fieldset>
        <div class="cp-btns"><button class="btn" data-a="props" data-x="cp.nic.props">${SHIELD}Properties</button><button class="btn" data-a="off" data-x="cp.nic.disable">${SHIELD}Disable</button><button class="btn" data-a="diag" data-x="cp.nic.diag">Diagnose</button></div></div>`,
      buttons: [{ label: 'Close', primary: true }]
    });
    m.$('[data-a=det]').onclick = () => nicDetails(c, n);
    m.$('[data-a=props]').onclick = () => { m.close(); nicProps(id); };
    m.$('[data-a=off]').onclick = () => { m.close(); setNic(n, true); };
    m.$('[data-a=diag]').onclick = () => { m.close(); nicDiag(id); };
  }
  const NICITEMS = [['Client for Microsoft Networks', 1, 'Allows your computer to access resources on a Microsoft network.', 1], ['File and Printer Sharing for Microsoft Networks', 1, 'Allows other computers to access resources on your computer using a Microsoft network.'], ['QoS Packet Scheduler', 1, 'Quality of Service Packet Scheduler. This component provides network traffic control, including rate-of-flow and prioritisation services.'],
    ['Internet Protocol Version 4 (TCP/IPv4)', 1, 'Transmission Control Protocol/Internet Protocol. The default wide area network protocol that provides communication across diverse interconnected networks.', 1], ['Microsoft Network Adapter Multiplexor Protocol', 0, 'Used for network adapter load balancing and failover (NIC teaming).'], ['Microsoft LLDP Protocol Driver', 1, 'Used to discover the network switch this adapter is plugged into.'],
    ['Internet Protocol Version 6 (TCP/IPv6)', 1, 'TCP/IP version 6. The latest version of the internet protocol that provides communication across diverse interconnected networks.'], ['Link-Layer Topology Discovery Responder', 1, 'Allows this PC to be discovered and located on the network.'], ['Link-Layer Topology Discovery Mapper I/O Driver', 1, 'Used to discover and locate other PCs, devices and network infrastructure components on the network.']];
  function nicProps(id) {
    admin('Network Connections', () => {
      const c = host(), n = nic(c, id); let sel = 3;
      const m = S.modal({
        title: n.name + ' Properties', width: 420, cls: 'cp-dlg',
        body: `<div class="tabs"><button class="on" data-x="cp.np.tab">Networking</button></div><div class="tabpane"><p>Connect using:</p><div class="cp-using" data-x="cp.np.adapter">${pic(n.pic, 16)}<span>${h(n.hw)}</span><button class="btn" data-a="conf" data-x="cp.np.configure">Configure...</button></div><p>This connection uses the following items:</p><div class="cp-list" data-x="cp.np.items"></div><div class="cp-btns"><button class="btn" data-a="inst" data-x="cp.np.install">Install...</button><button class="btn" disabled>Uninstall</button><button class="btn" data-a="pr" data-x="cp.np.ipv4">Properties</button></div><fieldset class="cp-fs"><legend>Description</legend><p class="cp-desc"></p></fieldset></div>`,
        buttons: [{ label: 'OK', primary: true, onClick: api => { const bad = NICITEMS.filter((it, i) => it[3] && !api.$('#ni' + i).checked); if (bad.length) { say(n.name + ' Properties', `Without <b>${bad[0][0]}</b> this PC could not reach the domain, the file server or the internet. The simulator did not remove it.<br><br>If a network problem ever traces back to this list, the usual culprit is security or VPN software that added its own filter driver here.`, '⚠️'); return false; } } }, { label: 'Cancel' }]
      });
      const list = () => {
        m.$('.cp-list').innerHTML = NICITEMS.map((it, i) => `<label class="${i === sel ? 'sel' : ''}" data-i="${i}"><input type="checkbox" id="ni${i}" ${(m.$('#ni' + i) ? m.$('#ni' + i).checked : it[1]) ? 'checked' : ''}>${pic(i === 3 || i === 6 ? 'net' : 'gen', 16)}<span>${it[0]}</span></label>`).join('');
        m.$('.cp-desc').textContent = NICITEMS[sel][2];
        m.$$('.cp-list label').forEach(l => { l.onclick = e => { if (e.target.tagName === 'INPUT') return; e.preventDefault(); sel = +l.dataset.i; list(); if (e.detail === 2) props(); }; });
      };
      const props = () => sel === 3 ? ipv4Dlg(c, n) : sel === 6 ? say('Internet Protocol Version 6 (TCP/IPv6) Properties', 'IPv6 is set to <b>Obtain an IPv6 address automatically</b>. Brightwave\'s network runs on IPv4; leave IPv6 enabled and automatic, as Microsoft recommends — parts of Windows expect it to be there.') : say(n.name + ' Properties', 'This item has no settings of its own.');
      list();
      m.$('[data-a=pr]').onclick = props;
      m.$('[data-a=conf]').onclick = () => { m.close(); toProg('devmgmt'); };
      m.$('[data-a=inst]').onclick = () => say('Select Network Feature Type', 'Here you could add a <b>Client</b>, a <b>Service</b> or a <b>Protocol</b> from a driver disk. Modern Windows already includes everything a business network needs; nothing needs adding at Brightwave.');
    });
  }
  const isIp = s => /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(s) && s.split('.').every(o => +o <= 255);
  function ipv4Dlg(c, n) {
    const st = ip4(c), wired = n.id === 'eth', live = wired && !c.issues.dhcp;
    const T = 'Internet Protocol Version 4 (TCP/IPv4) Properties';
    const m = S.modal({
      title: T, width: 430, cls: 'cp-dlg',
      body: `<div class="tabs"><button class="on" data-x="cp.ip.tab">General</button></div><div class="tabpane"><p>You can get IP settings assigned automatically if your network supports this capability. Otherwise, you need to ask your network administrator for the appropriate IP settings.</p>
        ${rd('ipm', 'auto', 'Obtain an IP address automatically', !st.ip || !wired, 'cp.ip.auto')}${rd('ipm', 'man', 'Use the following IP address:', st.ip && wired, 'cp.ip.manual')}
        <div class="cp-ipf" data-x="cp.ip.manual"><label>IP address:<input id="ip-a" value="${st.ip && live ? h(c.ip) : ''}"></label><label>Subnet mask:<input id="ip-m" value="${st.ip && live ? '255.255.255.0' : ''}"></label><label>Default gateway:<input id="ip-g" value="${st.ip && live ? gwOf(c) : ''}"></label></div>
        ${rd('dnm', 'auto', 'Obtain DNS server address automatically', !st.dns || !wired, 'cp.ip.dnsauto')}${rd('dnm', 'man', 'Use the following DNS server addresses:', st.dns && wired, 'cp.ip.dnsman')}
        <div class="cp-ipf" data-x="cp.ip.dnsman"><label>Preferred DNS server:<input id="ip-d1" value="${st.dns && wired ? DNS[0] : ''}"></label><label>Alternative DNS server:<input id="ip-d2" value="${st.dns && wired ? DNS[1] : ''}"></label></div>
        <div class="cp-row">${ck('ip-val', 'Validate settings upon exit', false, 'cp.ip.validate')}<span class="grow"></span><button class="btn" data-a="adv" data-x="cp.ip.advanced">Advanced...</button></div></div>`,
      buttons: [{ label: 'OK', primary: true, x: 'cp.ip.ok', onClick: api => save(api) }, { label: 'Cancel' }]
    });
    const v = id => m.$('#' + id).value.trim(), mode = name => m.$(`input[name=${name}]:checked`).value;
    const sync = () => {
      const im = mode('ipm') === 'man', dm = mode('dnm') === 'man';
      if (im && !dm) { m.$('input[name=dnm][value=man]').checked = true; }               // a manual address always needs manual DNS, as in Windows
      m.$('input[name=dnm][value=auto]').disabled = im;
      ['ip-a', 'ip-m', 'ip-g'].forEach(i => m.$('#' + i).disabled = !im);
      ['ip-d1', 'ip-d2'].forEach(i => m.$('#' + i).disabled = mode('dnm') !== 'man');
    };
    m.$$('input[type=radio]').forEach(r => r.onchange = sync); sync();
    m.$('#ip-a').onblur = () => { if (isIp(v('ip-a')) && !v('ip-m')) m.$('#ip-m').value = +v('ip-a').split('.')[0] < 128 ? '255.0.0.0' : +v('ip-a').split('.')[0] < 192 ? '255.255.0.0' : '255.255.255.0'; };
    m.$('[data-a=adv]').onclick = () => tabsDlg('Advanced TCP/IP Settings', [
      ['ip', 'IP Settings', 'cp.ip.advanced', () => `<fieldset class="cp-fs"><legend>IP addresses</legend><table class="cp-grid"><tr><th>IP address</th><th>Subnet mask</th></tr><tr><td>${st.ip ? h(c.ip) : 'DHCP Enabled'}</td><td>${st.ip ? '255.255.255.0' : ''}</td></tr></table></fieldset><fieldset class="cp-fs"><legend>Default gateways</legend><table class="cp-grid"><tr><th>Gateway</th><th>Metric</th></tr>${st.ip ? `<tr><td>${gwOf(c)}</td><td>Automatic</td></tr>` : ''}</table></fieldset>${ck('adv-m', 'Automatic metric', true, 'cp.ip.advanced')}`],
      ['dns', 'DNS', 'cp.ip.advdns', () => `<p>DNS server addresses, in order of use:</p><div class="cp-list plain">${st.dns ? DNS.map(d => `<label>${d}</label>`).join('') : ''}</div>${rd('adv-s', 'p', 'Append primary and connection specific DNS suffixes', true, 'cp.ip.advdns')}${ck('adv-pp', 'Append parent suffixes of the primary DNS suffix', true)}${rd('adv-s', 'l', 'Append these DNS suffixes (in order):', false, 'cp.ip.advdns')}<label class="cp-in">DNS suffix for this connection:<input value=""></label>${ck('adv-r', "Register this connection's addresses in DNS", true, 'cp.ip.advreg')}`],
      ['wins', 'WINS', 'cp.det.wins', () => `<p>WINS addresses, in order of use:</p><div class="cp-list plain"></div>${ck('adv-lm', 'Enable LMHOSTS lookup', true)}<fieldset class="cp-fs"><legend>NetBIOS setting</legend>${rd('adv-nb', 'd', 'Default: use NetBIOS setting from the DHCP server', true)}${rd('adv-nb', 'e', 'Enable NetBIOS over TCP/IP', false)}${rd('adv-nb', 'x', 'Disable NetBIOS over TCP/IP', false)}</fieldset>`]
    ], 420);
    function save() {
      const im = mode('ipm') === 'man', dm = mode('dnm') === 'man', warn = html => { say('Microsoft TCP/IP', html, '⚠️'); return false; };
      if (!wired) { if (im || dm) return warn(`<b>${n.name}</b> is not connected to anything, so the simulator keeps it on automatic. The adapter in use on this PC is <b>Ethernet</b>.`); return; }
      if (im) {
        if (!v('ip-a')) return warn('The adapter requires at least one IP address. Please enter one.');
        if (!isIp(v('ip-a'))) return warn('Invalid IP address.');
        if (!isIp(v('ip-m'))) return warn('The adapter requires a valid subnet mask.');
        if (v('ip-g') && !isIp(v('ip-g'))) return warn('Invalid IP address.');
        if (v('ip-g') && v('ip-g').split('.').slice(0, 3).join('.') !== v('ip-a').split('.').slice(0, 3).join('.') && v('ip-m') === '255.255.255.0') return warn('Warning - The default gateway is not on the same network segment (subnet) that is defined by the IP address and subnet mask.');
      }
      if (dm && (!v('ip-d1') || !isIp(v('ip-d1')) || (v('ip-d2') && !isIp(v('ip-d2'))))) return warn(v('ip-d1') ? 'Invalid IP address.' : 'You have selected "Use the following DNS server addresses" but have not entered a preferred DNS server.');
      const sim = why => warn(`${why}<div class="simtip">Simulator: the setting was <b>not saved</b>, so this PC keeps working and every other tool still agrees about its address. Windows itself would have accepted it without complaint — that is exactly how this fault gets created on real PCs.</div>`);
      if (dm && [v('ip-d1'), v('ip-d2')].filter(Boolean).some(d => !DNS.includes(d))) return sim(`<b>${h([v('ip-d1'), v('ip-d2')].filter(d => d && !DNS.includes(d))[0])}</b> is not one of Brightwave's DNS servers (${DNS.join(' and ')}, the domain controllers).<br><br>A domain PC that asks a public DNS server such as 8.8.8.8 can still open websites, but it cannot find <b>${h(S.DOMAIN)}</b>: sign-in becomes slow, drive mappings and Group Policy fail, and "the intranet is down" for that one user.`);
      if (im && c.issues.dhcp) return sim(`This PC has no address because <b>DHCP did not answer</b>. Typing an address by hand would hide that fault instead of fixing it, and the hand-typed address would later collide with the one DHCP gives to somebody else.<br><br>Find out why DHCP is not answering: <b>Diagnose</b>, <code>ipconfig /renew</code>, then the DHCP console.`);
      if (im && (v('ip-a') !== c.ip || v('ip-m') !== '255.255.255.0' || v('ip-g') !== gwOf(c))) return sim(`For ${h(c.name)} the network team has reserved <b>${h(c.ip)}</b>, mask <b>255.255.255.0</b>, gateway <b>${gwOf(c)}</b>. Any other combination would either collide with another device or leave the PC unable to reach other networks.`);
      if (st.ip === im && st.dns === dm) return;
      admin('Network Connections', () => {
        st.ip = im; st.dns = dm;
        changed(`Changed the IPv4 settings of ${c.name}`, im
          ? `<p>The adapter now has a <b>static</b> configuration: the address, gateway and DNS servers are typed in and no longer come from DHCP. That is normal for servers and printers, which must never change address.</p><p>On a workstation it is a liability: move the PC to another network or change the DNS servers centrally, and this PC is left behind with the old values.</p>`
          : `<p>The adapter is back on <b>automatic</b>: it asks the DHCP server for its address, gateway and DNS servers${dm ? ', except that the DNS servers are still typed in by hand' : ''}. This is how every workstation at Brightwave should be set.</p>`);
      });
    }
  }
  function nicDiag(id) {
    const c = host(), n = nic(c, id), T = 'Windows Network Diagnostics';
    S.explain('cp.nic.diag', true);
    progress(T, 'Detecting problems…', 1700, () => {
      const res = (found, fixed, extra) => S.modal({ title: T, width: 460, cls: 'cp-dlg', body: `<h3 class="cp-th">${found ? 'Troubleshooting has completed' : "Troubleshooting couldn't identify the problem"}</h3>${found ? `<p>The troubleshooter made some changes to your system. Problems found:</p><table class="cp-grid"><tr><td>${found}</td><td class="${fixed ? 'cp-ok' : 'bad'}">${fixed ? '✔ Fixed' : '✖ Not fixed'}</td></tr></table>` : '<p>You can try exploring other options that might be helpful.</p>'}${extra || ''}`, buttons: [{ label: 'Close the troubleshooter', primary: true }] });
      if (n.off) return S.modal({ title: T, width: 460, cls: 'cp-dlg', body: `<h3 class="cp-th">The "${n.name}" network adapter is disabled</h3><p>Enable the network adapter to connect to a network.</p>`, buttons: [{ label: 'Apply this fix', primary: true, x: 'cp.nic.disable', onClick: () => setNic(n, false) }, { label: 'Skip this step' }] });
      if (!n.up) return res(`"${n.name}" is not connected`, false, '<p class="muted">Nothing is wrong: this PC is on the wired network, so this adapter has nothing to connect to.</p>');
      if (c.issues.dhcp && !dhcpOk(c)) return res('"Ethernet" doesn\'t have a valid IP configuration', false, `<p class="muted">Windows asked for an address again and still got no answer. The fault is not on this PC: look at the <b>DHCP server</b> (is the scope active, are there addresses left?).</p>`);
      if (c.issues.dhcp) return admin(T, () => { c.issues.dhcp = false; changed(`Network troubleshooter repaired ${c.name}`, '<p>The troubleshooter reset the adapter and asked DHCP for an address again — the same as <code>ipconfig /release</code> followed by <code>ipconfig /renew</code>. This time the server answered.</p><p>It can only repair faults on the PC itself. When the DHCP server is down, the result says "Not fixed" and you have to look at the server.</p>'); res('"Ethernet" doesn\'t have a valid IP configuration', true); });
      res(null, false, c.issues.dns ? '<p class="muted">The connection itself is healthy: address, gateway and DNS servers are all correct. A name that resolves to the wrong address is not something this troubleshooter checks — compare <code>ping</code> and <code>nslookup</code> in PowerShell.</p>' : '');
    });
  }
  function sharingPage(c) {
    const cur = c.issues.dhcp ? 'pub' : 'dom', r = k => fwRule(c, k);
    const prof = (id, name, i) => `<details class="cp-exp" ${cur === id ? 'open' : ''} data-x="cp.share.profile"><summary>${name}${cur === id ? ' (current profile)' : ''}</summary><div class="cp-sec2">Network discovery</div><p>When network discovery is on, this computer can see other network computers and devices and is visible to other network computers.</p>${rd('nd' + i, '1', 'Turn on network discovery', r('Network Discovery')[i], 'cp.share.nd')}${rd('nd' + i, '0', 'Turn off network discovery', !r('Network Discovery')[i], 'cp.share.nd')}<div class="cp-sec2">File and printer sharing</div><p>When file and printer sharing is on, files and printers that you have shared from this computer can be accessed by people on the network.</p>${rd('fp' + i, '1', 'Turn on file and printer sharing', r('File and Printer Sharing')[i], 'cp.share.fps')}${rd('fp' + i, '0', 'Turn off file and printer sharing', !r('File and Printer Sharing')[i], 'cp.share.fps')}</details>`;
    return `<div class="cp-full"><div class="cp-main" data-scroll="cpmain"><h2 class="cp-h">Change sharing options for different network profiles</h2><p>Windows creates a separate network profile for each network you use. You can choose specific options for each profile.</p>${prof('priv', 'Private', 1)}${prof('pub', 'Guest or Public', 2)}${prof('dom', 'Domain', 0)}</div><div class="cp-foot"><button class="btn primary" data-act="sharesave" data-x="cp.share.save">${SHIELD}Save changes</button><button class="btn" data-act="go" data-id="nsc" data-x="cp.share.save">Cancel</button></div></div>`;
  }
  ACTS.sharesave = () => {
    const c = host(), root = $('.cp-full'), x = X(c), nd = fwRule(c, 'Network Discovery').slice(), fp = fwRule(c, 'File and Printer Sharing').slice();
    [0, 1, 2].forEach(i => { nd[i] = +root.querySelector(`input[name=nd${i}]:checked`).value; fp[i] = +root.querySelector(`input[name=fp${i}]:checked`).value; });
    admin('Advanced sharing settings', () => {
      x.fwApps['Network Discovery'] = nd; x.fwApps['File and Printer Sharing'] = fp;
      changed(`Changed the sharing options of ${c.name}`, '<p>These switches are really groups of <b>firewall rules</b>. "File and printer sharing" opens the SMB port (TCP 445) so other computers can reach shared folders and the hidden admin share <code>\\\\PC\\C$</code>; "Network discovery" lets the PC appear under Network in File Explorer.</p><p>You will find the same two entries, ticked or unticked, under Windows Defender Firewall › Allowed apps.</p>');
      go('nsc');
    });
  };

  // ===========================================================================
  // WINDOWS DEFENDER FIREWALL
  // ===========================================================================
  // [name, [domain, private, public], managed by Group Policy]
  const FWRULES = [['Core Networking', [1, 1, 1], 1], ['Delivery Optimization', [1, 1, 1]], ['File and Printer Sharing', [1, 0, 0]], ['Microsoft Edge', [1, 1, 1]], ['Microsoft Teams', [1, 1, 0]], ['Network Discovery', [1, 1, 0]], ['Remote Assistance', [1, 1, 0]], ['Remote Desktop', null], ['Remote Event Log Management', [1, 0, 0], 1], ['Remote Service Management', [1, 0, 0], 1], ['Wi-Fi Direct Network Discovery', [0, 0, 1]], ['Windows Defender Firewall Remote Management', [0, 0, 0]], ['Windows Management Instrumentation (WMI)', [1, 0, 0], 1], ['Windows Remote Management', [1, 0, 0], 1]];
  function fwRule(c, name) {
    const x = X(c), r = FWRULES.find(k => k[0] === name);
    if (x.fwApps[name]) return x.fwApps[name];
    return r[1] || [x.rdp ? 1 : 0, x.rdp ? 1 : 0, 0];        // Remote Desktop follows System Properties › Remote
  }
  const PROFS = [['domain', 'Domain networks', 'Networks at a workplace that are attached to a domain'], ['private', 'Private networks', 'Networks at home or work where you know and trust the people and devices on the network'], ['public', 'Guest or public networks', 'Networks in public places such as airports or cafés']];
  PG.fw = (c, sub) => {
    const x = X(c), e = nic(c, 'eth'), cur = e.off ? null : c.issues.dhcp ? 'public' : 'domain', allOn = PROFS.every(p => x.fw[p[0]]);
    if (sub === 'allow') return fwAllow(c);
    if (sub === 'onoff') return `<div class="cp-full"><div class="cp-main" data-scroll="cpmain"><h2 class="cp-h">Customise settings for each type of network</h2><p>You can modify the firewall settings for each type of network that you use.</p>${PROFS.map(p => `<div class="cp-sec">${p[1].replace(' networks', ' network settings')}</div><div class="cp-fwopt" data-x="cp.fw.onoff"><span class="cp-dot ok"></span><div>${rd('fw-' + p[0], '1', 'Turn on Windows Defender Firewall', x.fw[p[0]], 'cp.fw.onoff')}<div class="cp-ind">${ck('fwb-' + p[0], 'Block all incoming connections, including those in the list of allowed apps', false, 'cp.fw.blockall')}${ck('fwn-' + p[0], 'Notify me when Windows Defender Firewall blocks a new app', true, 'cp.fw.notify')}</div></div></div><div class="cp-fwopt" data-x="cp.fw.off"><span class="cp-dot bad"></span><div>${rd('fw-' + p[0], '0', 'Turn off Windows Defender Firewall (not recommended)', !x.fw[p[0]], 'cp.fw.off')}</div></div>`).join('')}</div><div class="cp-foot"><button class="btn primary" data-act="fwsave" data-x="cp.fw.onoff">OK</button><button class="btn" data-act="go" data-id="fw">Cancel</button></div></div>`;
    return page(lnk('Allow an app or feature through Windows Defender Firewall', 'fw:allow', 'cp.fw.allow') + alnk('Change notification settings', 'fwcust', 'cp.fw.notify') + alnk('Turn Windows Defender Firewall on or off', 'fwcust', 'cp.fw.onoff') + alnk('Restore defaults', 'fwreset', 'cp.fw.restore') + alnk('Advanced settings', 'fwadv', 'cp.fw.advanced') + `<button class="cp-lnk" data-act="nicdiag" data-id="eth" data-x="cp.nsc.trouble">Troubleshoot my network</button>`,
      `<h2 class="cp-h">Help protect your PC with Windows Defender Firewall</h2><p>Windows Defender Firewall can help to prevent hackers or malicious software from gaining access to your PC through the Internet or a network.</p>
      ${allOn ? '' : `<div class="cp-alert" data-x="cp.fw.off"><b>Update your Firewall settings</b><span>Windows Defender Firewall is not using the recommended settings to protect your computer.</span><button class="btn" data-act="fwrec" data-x="cp.fw.restore">${SHIELD}Use recommended settings</button></div>`}
      ${PROFS.map(p => `<div class="cp-fw ${x.fw[p[0]] ? 'on' : 'offp'}" data-x="cp.fw.${p[0]}"><div class="cp-fwh"><span class="cp-dot ${x.fw[p[0]] ? 'ok' : 'bad'}"></span><b>${p[1]}</b><em>${cur === p[0] ? 'Connected' : 'Not connected'}</em></div>${cur === p[0] || !x.fw[p[0]] ? `<p>${p[2]}</p>${kv([['Windows Defender Firewall state:', x.fw[p[0]] ? 'On' : '<b class="bad">Off</b>'], ['Incoming connections:', x.fw[p[0]] ? 'Block all connections to apps that are not on the list of allowed apps' : 'Allow all connections'], [`Active ${p[0]} networks:`, cur === p[0] ? (p[0] === 'domain' ? h(S.DOMAIN) : 'Unidentified network') : 'None'], ['Notification state:', 'Notify me when Windows Defender Firewall blocks a new app']])}` : ''}</div>`).join('')}`,
      lnk('Security and Maintenance', 'secmaint', 'cp.a.secmaint') + lnk('Network and Sharing Center', 'nsc', 'cp.a.nsc'));
  };
  ACTS.fwcust = () => admin('Windows Defender Firewall', () => go('fw:onoff'));
  ACTS.fwsave = () => {
    const c = host(), x = X(c), root = $('.cp-full'), nw = {};
    PROFS.forEach(p => nw[p[0]] = root.querySelector(`input[name=fw-${p[0]}]:checked`).value === '1');
    const off = PROFS.filter(p => x.fw[p[0]] && !nw[p[0]]), on = PROFS.filter(p => !x.fw[p[0]] && nw[p[0]]);
    if (!off.length && !on.length) return go('fw');
    admin('Windows Defender Firewall', () => {
      x.fw = nw;
      changed(`${off.length ? 'Turned off' : 'Turned on'} Windows Defender Firewall on ${c.name} (${(off.length ? off : on).map(p => p[1].toLowerCase()).join(', ')})`, off.length
        ? '<p>With the firewall off, every program on this PC that listens on the network can be reached by every other device on that network. On the office network that is a risk; on hotel or café Wi-Fi (the <b>public</b> profile) it is how laptops get infected.</p><p>Turning it off is acceptable for a two-minute test ("does it work without the firewall?"). If it does, turn it back on and <b>allow the one app or port</b> instead.</p>'
        : '<p>The firewall is on again: incoming connections are blocked unless a rule allows them. Outgoing connections (browsing, email, Teams) were never restricted.</p>');
      go('fw');
    });
  };
  const fwDefaults = (c, why) => admin('Windows Defender Firewall', () => { const x = X(c); x.fw = { domain: true, private: true, public: true }; x.fwApps = {}; changed(`Restored the firewall defaults on ${c.name}`, `<p>${why}</p><p>Rules that arrive through <b>Group Policy</b> are not affected: they come back at the next policy refresh whatever is set locally, which is why IT manages firewall rules centrally rather than PC by PC.</p>`); go('fw'); });
  ACTS.fwrec = () => fwDefaults(host(), 'All three network profiles are on again and the list of allowed apps is back to what Windows ships with.');
  ACTS.fwreset = () => S.confirm('Restore Defaults Confirmation', 'Restoring the default settings will delete all settings of Windows Defender Firewall that you have made since Windows was installed. This may cause some apps to stop working.<br><br>Do you want to continue?', () => fwDefaults(host(), 'Every local change was thrown away: profiles on, the list of allowed apps as Windows ships it. Apps that had been allowed by hand will ask again the next time they need an incoming connection.'));
  ACTS.fwadv = () => admin('Windows Defender Firewall with Advanced Security', () => {
    const c = host(), x = X(c), rules = [];
    FWRULES.forEach(r => { const v = fwRule(c, r[0]); if (v.some(Boolean)) rules.push([r[0], ['Domain', 'Private', 'Public'].filter((n, i) => v[i]).join(', '), r[2]]); });
    S.explain('cp.fw.advanced', true);
    tabsDlg('Windows Defender Firewall with Advanced Security on ' + c.name, [
      ['ov', 'Overview', 'cp.fw.advanced', () => PROFS.map(p => `<div class="cp-sec2">${p[1].replace(' networks', '')} Profile${p[0] === 'domain' && !c.issues.dhcp ? ' is Active' : ''}</div><p>${x.fw[p[0]] ? '✔ Windows Defender Firewall is on.' : '<b class="bad">✖ Windows Defender Firewall is off.</b>'}<br>🚫 Inbound connections that do not match a rule are blocked.<br>✔ Outbound connections that do not match a rule are allowed.</p>`).join('')],
      ['in', 'Inbound Rules', 'cp.fw.inbound', () => `<table class="cp-grid"><tr><th>Name</th><th>Profile</th><th>Enabled</th><th>Action</th></tr>${rules.map(r => `<tr><td>${r[2] ? '🔒 ' : ''}${r[0]}</td><td>${r[1]}</td><td>Yes</td><td>Allow</td></tr>`).join('')}</table><p class="muted">🔒 = delivered by Group Policy; cannot be changed on the PC.</p>`],
      ['out', 'Outbound Rules', 'cp.fw.outbound', () => '<p>Outbound connections are allowed unless a rule blocks them.</p><table class="cp-grid"><tr><th>Name</th><th>Profile</th><th>Enabled</th><th>Action</th></tr><tr><td>Core Networking - DNS (UDP-Out)</td><td>All</td><td>Yes</td><td>Allow</td></tr><tr><td>Core Networking - Dynamic Host Configuration Protocol (DHCP-Out)</td><td>All</td><td>Yes</td><td>Allow</td></tr><tr><td>Core Networking - Group Policy (TCP-Out)</td><td>Domain</td><td>Yes</td><td>Allow</td></tr></table>'],
      ['mon', 'Monitoring', 'cp.fw.advanced', () => kv([['Active profile', c.issues.dhcp ? 'Public' : 'Domain'], ['Firewall state', x.fw[c.issues.dhcp ? 'public' : 'domain'] ? 'On' : 'Off'], ['Log file', '%systemroot%\\system32\\LogFiles\\Firewall\\pfirewall.log'], ['Log dropped packets', 'No'], ['Log successful connections', 'No']])]
    ], 620, null, [{ label: 'Close', primary: true }]);
  });
  function fwAllow(c) {
    const x = X(c), ed = V.fwEdit === c.id;
    return `<div class="cp-full"><div class="cp-main" data-scroll="cpmain"><h2 class="cp-h">Allow apps to communicate through Windows Defender Firewall</h2><p>To add, change or remove allowed apps and ports, click Change settings.</p><div class="cp-row"><button class="cp-lnk" data-act="fwrisk" data-x="cp.fw.risk">What are the risks of allowing an app to communicate?</button><span class="grow"></span><button class="btn" data-act="fwedit" data-x="cp.fw.change" ${ed ? 'disabled' : ''}>${SHIELD}Change settings</button></div>
      <div class="cp-fs2" data-x="cp.fw.list"><em>Allowed apps and features:</em><div class="cp-tblwrap"><table class="cp-grid cp-fwt"><tr><th>Name</th><th>Domain</th><th>Private</th><th>Public</th></tr>${FWRULES.map((r, n) => { const v = fwRule(c, r[0]); return `<tr class="${V.sel === r[0] ? 'sel' : ''}" data-sel="${r[0]}" data-x="${r[2] ? 'cp.fw.gpo' : 'cp.fw.rule'}"><td><label><input type="checkbox" data-fw="${n}" data-i="-1" ${v.some(Boolean) ? 'checked' : ''} ${ed && !r[2] ? '' : 'disabled'}> ${r[0]}${r[2] ? ' <span class="muted">(Group Policy)</span>' : ''}</label></td>${[0, 1, 2].map(i => `<td><input type="checkbox" data-fw="${n}" data-i="${i}" ${v[i] ? 'checked' : ''} ${ed && !r[2] ? '' : 'disabled'}></td>`).join('')}</tr>`; }).join('')}</table></div><div class="cp-btns"><button class="btn" data-act="fwdet" data-x="cp.fw.details">Details...</button><button class="btn" disabled>Remove</button></div></div>
      <div class="cp-btns"><button class="btn" data-act="fwother" data-x="cp.fw.another" ${ed ? '' : 'disabled'}>Allow another app...</button></div></div><div class="cp-foot"><button class="btn primary" data-act="go" data-id="fw" data-x="cp.fw.allow">OK</button><button class="btn" data-act="go" data-id="fw">Cancel</button></div></div>`;
  }
  ACTS.fwedit = () => admin('Windows Defender Firewall', () => { V.fwEdit = host().id; draw(); });
  ACTS.fwrisk = () => S.explain('cp.fw.risk', true);
  ACTS.fwother = () => say('Add an app', 'Here you would browse to a program (an .exe file) to let it accept incoming connections.<br><br>At Brightwave new firewall rules are requested from second line and rolled out through Group Policy or Intune, so that every PC gets the same rule and it is documented.');
  ACTS.fwdet = () => {
    const c = host(), r = FWRULES.find(k => k[0] === V.sel);
    if (!r) return say('Windows Defender Firewall', 'Select an app or feature in the list first.');
    const D = { 'Remote Desktop': 'This feature is used for accessing the desktop from a remote system (TCP 3389).', 'File and Printer Sharing': 'This feature is used for sharing local files and printers with other users on the network (SMB, TCP 445).', 'Windows Remote Management': 'This feature allows remote management of the system via WS-Management (TCP 5985) — what Enter-PSSession and Invoke-Command use.', 'Network Discovery': 'This feature allows this computer to discover other devices and be discovered by other devices on the network.', 'Remote Assistance': 'This feature allows users of this computer to request remote assistance from other users on the network.' };
    say(r[0] + ' Properties', `<b>Name:</b> ${r[0]}<br><br><b>Description:</b> ${D[r[0]] || 'A built-in group of Windows Firewall rules.'}${r[2] ? '<br><br><span class="muted">For your security, this setting is managed by your system administrator (Group Policy: BW-Remote-Administration).</span>' : ''}<br><br><b>Allowed on:</b> ${['Domain', 'Private', 'Public'].filter((n, i) => fwRule(c, r[0])[i]).join(', ') || 'no network'}`);
  };
  function fwTick(el) {
    const c = host(), x = X(c), r = FWRULES[+el.dataset.fw], i = +el.dataset.i, v = fwRule(c, r[0]).slice();
    if (i < 0) { const on = el.checked; v[0] = on ? 1 : 0; if (!on) v[1] = v[2] = 0; } else v[i] = el.checked ? 1 : 0;
    x.fwApps[r[0]] = v;
    const on = el.checked, pub = i === 2 && on;
    changed(`${on ? 'Allowed' : 'Blocked'} "${r[0]}" through the firewall on ${c.name}`, `<p>${on ? 'Other computers on the ticked network types can now start a connection to this feature on the PC.' : 'Incoming connections to this feature are refused again.'} ${r[0] === 'Remote Desktop' ? 'Remote Desktop also has to be <b>allowed in System Properties › Remote</b>; the firewall rule alone does not switch it on.' : r[0] === 'File and Printer Sharing' ? 'This is the rule behind <code>\\\\' + h(c.name) + '\\C$</code> and behind "the PC does not answer ping".' : ''}</p>${pub ? '<p>⚠️ You ticked <b>Public</b>. That opens the feature on hotel, café and airport Wi-Fi, where the other devices are strangers. Company features belong on <b>Domain</b> only.</p>' : ''}`);
  }

  // ===========================================================================
  // PROGRAMS AND FEATURES (appwiz.cpl) — the same list, and the same "uninstalled"
  // memory (pcx.appsGone), as Settings › Apps › Installed apps.
  // ===========================================================================
  const appsOf = c => [['Microsoft 365 Apps for business - en-gb', 'Microsoft Corporation', '16.0.18429', '1.9 GB', 'repair'], ['Microsoft Teams', 'Microsoft', '25017.203', '380 MB'], ['Microsoft Edge', 'Microsoft Corporation', '132.0.2957', '710 MB', 'core'], ['Company Portal', 'Microsoft Corporation', '11.2.1002', '95 MB'], ['Dell Command | Update', 'Dell Inc.', '5.4.0', '160 MB'], ['7-Zip 24.08 (x64)', 'Igor Pavlov', '24.08', '5.6 MB'], ['Adobe Acrobat Reader', 'Adobe', '24.005', '590 MB']]
    .concat(c.id === 'c-lt001' ? [['WebCompanion', 'Lavasoft', '8.9.0', '44 MB', 'unwanted'], ['Free PDF Converter Pro', 'Unknown publisher', '3.1', '120 MB', 'unwanted']] : []).concat(c.id === S.MYPC ? [['Remote Server Administration Tools', 'Microsoft Corporation', '10.0.22621', '210 MB', 'core']] : []).filter(a => !(S.pcx(c.id).appsGone || []).includes(a[0]));
  const instDay = (c, a) => dateOnly(a[4] === 'unwanted' ? 3 + hash(a[0]) % 4 : 30 + hash(c.id + a[0]) % 300);
  const UPDATES = [['Security Update for Microsoft Windows (KB5046633)', 'Microsoft Windows', 26], ['Update for Microsoft Windows (KB5045935)', 'Microsoft Windows', 26], ['Servicing Stack 10.0.22621.4455', 'Microsoft Windows', 26], ['Security Update for Microsoft Windows (KB5044285)', 'Microsoft Windows', 54], ['Feature Update to Windows 11 23H2 via Enablement Package (KB5027397)', 'Microsoft Windows', 210]];
  PG.appwiz = (c, sub) => {
    const p = S.pcx(c.id), side = (sub === 'updates' ? lnk('Uninstall a program', 'appwiz', 'cp.app.list') : lnk('View installed updates', 'appwiz:updates', 'cp.app.updates')) + alnk('Turn Windows features on or off', 'features', 'cp.app.features') + lnk('Install a program from the network', '!netinstall', 'cp.app.network');
    if (sub === 'updates') {
      const L = (p.updates === 'due' ? [] : [['Security Update for Microsoft Windows (KB5050021)', 'Microsoft Windows', 0]]).concat(UPDATES), s = L.find(u => u[0] === V.sel);
      return page(side, `<h2 class="cp-h">Uninstall an update</h2><p>To uninstall an update, select it from the list and then click Uninstall or Change.</p><div class="cp-bar"><button data-act="organise" data-x="cp.organise">Organise ▾</button>${s ? `<button data-act="updun" data-x="cp.app.upduninstall">Uninstall</button>` : ''}</div>
        <table class="cp-grid cp-rows" data-x="cp.app.updates"><tr><th>Name</th><th>Program</th><th>Version</th><th>Publisher</th><th>Installed On</th></tr><tr class="cp-grp"><td colspan="5">Microsoft Windows (${L.length})</td></tr>${L.map(u => `<tr class="${V.sel === u[0] ? 'sel' : ''}" data-sel="${h(u[0])}" data-x="cp.app.update"><td>${u[0]}</td><td>${u[1]}</td><td></td><td>Microsoft Corporation</td><td>${dateOnly(u[2])}</td></tr>`).join('')}</table>${p.updates === 'due' ? '<p class="muted">The newest cumulative update is not in this list: it is still waiting in Windows Update.</p>' : ''}`);
    }
    const L = appsOf(c), s = L.find(a => a[0] === V.sel);
    return page(side, `<h2 class="cp-h">Uninstall or change a program</h2><p>To uninstall a program, select it from the list and then click Uninstall, Change or Repair.</p>
      <div class="cp-bar"><button data-act="organise" data-x="cp.organise">Organise ▾</button>${s ? `<button data-act="appun" data-x="cp.app.uninstall">Uninstall</button>${s[4] === 'repair' ? '<button data-act="appchg" data-x="cp.app.change">Change</button>' : ''}${s[4] === 'repair' || /Teams|Acrobat/.test(s[0]) ? '<button data-act="apprep" data-x="cp.app.repair">Repair</button>' : ''}` : ''}</div>
      <table class="cp-grid cp-rows" data-x="cp.app.list"><tr><th>Name</th><th>Publisher</th><th>Installed On</th><th>Size</th><th>Version</th></tr>${L.map(a => `<tr class="${V.sel === a[0] ? 'sel' : ''}" data-sel="${h(a[0])}" data-dbl="appun" data-ctx="app" data-id="${h(a[0])}" data-x="${a[4] === 'unwanted' ? 'cp.app.unwanted' : 'cp.app.row'}"><td>${pic(a[4] === 'unwanted' ? 'gen' : 'prog', 16)} ${h(a[0])}</td><td>${h(a[1])}</td><td>${instDay(c, a)}</td><td>${a[3]}</td><td>${a[2]}</td></tr>`).join('')}</table>
      <div class="cp-det" data-x="cp.app.list">${pic('prog', 32)}<div>${s ? `<b>${h(s[1])}</b> &nbsp; Product version: ${s[2]}<br><span class="muted">Size: ${s[3]}</span>` : `<b>Currently installed programs</b> &nbsp; Total size: 3.8 GB<br><span class="muted">${L.length} programs installed</span>`}</div></div>`);
  };
  const selApp = () => appsOf(host()).find(a => a[0] === V.sel);
  ACTS.appun = () => {
    const c = host(), a = selApp(); if (!a) return;
    if (a[4] === 'core') return say('Programs and Features', a[0].startsWith('Remote') ? 'The administration tools are a <b>Windows feature</b> on this PC, not a program. Remove them under Settings › System › Optional features — but you need them for your job.' : `<b>${h(a[0])}</b> is part of Windows and cannot be uninstalled here.`, '⚠️');
    S.confirm('Programs and Features', `Are you sure you want to uninstall <b>${h(a[0])}</b>?`, () => admin(a[0] + ' — uninstall', () => progress(a[0], 'Please wait while Windows configures ' + h(a[0]) + '<br><span class="muted">Gathering required information…</span>', 1600, () => {
      const p = S.pcx(c.id); (p.appsGone = p.appsGone || []).push(a[0]); V.sel = null;
      changed(`Uninstalled ${a[0]} from ${c.name}`, a[4] === 'unwanted' ? '<p>✅ That was unwanted software: the kind that arrives bundled with a "free" download, starts with Windows, shows adverts and slows the PC down. Removing it is the right call; then ask how it got there.</p><p>Standard users cannot normally install software, which is exactly why companies do not make everyone a local administrator.</p>' : '<p>The program was removed from this PC. If it is one the company deploys through Intune, it will be reinstalled automatically at the next device sync.</p><p>Programs and Features and Settings › Installed apps show the same list: remove it in one and it is gone from the other.</p>');
    })));
  };
  ACTS.appchg = () => officeRepair();
  ACTS.apprep = () => { const a = selApp(); if (!a) return; if (a[4] === 'repair') return officeRepair(); admin(a[0] + ' — repair', () => progress(a[0], 'Repairing ' + h(a[0]) + '…', 1800, () => { changed(`Repaired ${a[0]} on ${host().name}`, '<p>A repair runs the program\'s own installer again: missing or damaged program files and registry entries are put back, your settings and documents stay.</p><p>It is quicker than uninstalling and reinstalling, and worth trying first when one program misbehaves on one PC.</p>'); say(a[0], 'The repair completed successfully.'); })); };
  function officeRepair() {
    admin('Microsoft Office Click-to-Run', () => S.modal({
      title: 'Microsoft', width: 470, cls: 'cp-dlg',
      body: `<h3 class="cp-th">How would you like to repair your Office programs?</h3><div class="ffrm" data-x="cp.app.repair"><label class="ck"><input type="radio" name="rp" value="q" checked><span><b>Quick Repair</b><br><span class="muted">Fixes most issues quickly without the need for an internet connection.</span></span></label><label class="ck"><input type="radio" name="rp" value="o"><span><b>Online Repair</b><br><span class="muted">Fixes all issues, but takes a little longer and requires an internet connection throughout. Reinstalls Office.</span></span></label></div>`,
      buttons: [{ label: 'Repair', primary: true, x: 'cp.app.repair', onClick: api => {
        const c = host(), online = api.$('input[name=rp]:checked').value === 'o';
        if (online && noNet(c)) { say('Microsoft Office', 'Something went wrong. We couldn\'t start the repair: check your network connection and try again.<br><br><span class="muted">Error code: 30088-26</span>', '⛔'); return false; }
        progress('Microsoft Office', online ? 'Downloading Office…<br><span class="muted">We\'ll be done in just a moment. You can keep using your PC, but not the Office programs.</span>' : 'Repairing…', online ? 2600 : 1500, () => {
          changed(`Ran an Office ${online ? 'Online' : 'Quick'} Repair on ${c.name}`, online ? '<p><b>Online Repair</b> removes Office and downloads a fresh copy (about 3 GB). It fixes everything a reinstall would, takes 15–40 minutes, and afterwards the user signs in to Office again and add-ins may need re-enabling.</p>' : '<p><b>Quick Repair</b> checks Office\'s files against its own copy on the disk and replaces the damaged ones. Two to five minutes, no download, nothing lost.</p><p>Order of attack for "Outlook/Excel/Word crashes": start in safe mode (<code>outlook.exe /safe</code>) to rule out add-ins → Quick Repair → Online Repair → new Outlook profile.</p>');
          say('Microsoft Office', 'Done repairing!<br><br>Your Office programs are ready to use.');
        });
      } }, { label: 'Cancel' }]
    }));
  }
  ACTS.updun = () => { const u = V.sel; S.confirm('Uninstall an update', 'Are you sure you want to uninstall this update?', () => say('Uninstall an update', `Not removed. <b>${h(u)}</b> closes security holes, and at Brightwave updates are approved and rolled back centrally (Intune update rings) so that all PCs stay on the same level.<br><br>If one update really breaks one PC, note the KB number and escalate to second line.`, '⚠️')); };

  // ---- Turn Windows features on or off (optionalfeatures.exe) -----------------
  // [id, name, on by default, parent, warning kind, needs restart]
  const FEATS = [['net35', '.NET Framework 3.5 (includes .NET 2.0 and 3.0)', 0], ['net48', '.NET Framework 4.8 Advanced Services', 1], ['hyperv', 'Hyper-V', 0, null, null, 1], ['hv-tools', 'Hyper-V Management Tools', 0, 'hyperv'], ['hv-plat', 'Hyper-V Platform', 0, 'hyperv'], ['ie', 'Internet Explorer mode', 1], ['iis', 'Internet Information Services', 0], ['media', 'Media Features', 1], ['wmp', 'Windows Media Player Legacy', 1, 'media'], ['pdf', 'Microsoft Print to PDF', 1], ['xps', 'Microsoft XPS Document Writer', 0], ['print', 'Print and Document Services', 1], ['print-ip', 'Internet Printing Client', 1, 'print'], ['print-lpd', 'LPD Print Service', 0, 'print'], ['rdc', 'Remote Differential Compression API Support', 1],
    ['smb1', 'SMB 1.0/CIFS File Sharing Support', 0, null, 'smb1', 1], ['smb1-c', 'SMB 1.0/CIFS Client', 0, 'smb1', 'smb1', 1], ['smb1-s', 'SMB 1.0/CIFS Server', 0, 'smb1', 'smb1', 1], ['smbd', 'SMB Direct', 1], ['telnet', 'Telnet Client', 0], ['tftp', 'TFTP Client', 0], ['vmp', 'Virtual Machine Platform', 0, null, null, 1], ['sandbox', 'Windows Sandbox', 0, null, null, 1], ['ps2', 'Windows PowerShell 2.0', 1], ['wsl', 'Windows Subsystem for Linux', 0, null, null, 1], ['wf', 'Work Folders Client', 1]];
  const featOn = (x, f) => f[0] in x.feats ? x.feats[f[0]] : !!f[2];
  SPECIAL.features = () => admin('Windows Features', () => {
    const c = host(), x = X(c), now = {}; FEATS.forEach(f => now[f[0]] = featOn(x, f));
    const open = { hyperv: false, media: false, print: false, smb1: false };
    S.explain('cp.app.features', true);
    const m = S.modal({ title: 'Windows Features', width: 440, cls: 'cp-dlg', body: `<h3 class="cp-th">Turn Windows features on or off</h3><p>To turn a feature on, select its tick box. To turn a feature off, clear its tick box. A filled box means that only part of the feature is turned on.</p><div class="cp-tree" data-x="cp.app.features"></div>`,
      buttons: [{ label: 'OK', primary: true, x: 'cp.app.features', onClick: () => { apply(); } }, { label: 'Cancel' }] });
    const kids = id => FEATS.filter(f => f[3] === id);
    const drawTree = () => {
      m.$('.cp-tree').innerHTML = FEATS.filter(f => !f[3] || open[f[3]]).map(f => { const k = kids(f[0]), part = k.length && k.some(q => now[q[0]]) && !k.every(q => now[q[0]]); return `<div class="${f[3] ? 'kid' : ''}" data-x="${f[4] === 'smb1' ? 'cp.feat.smb1' : 'cp.feat.' + (['net35', 'hyperv', 'telnet', 'wsl'].includes(f[0]) ? f[0] : 'other')}">${k.length ? `<button class="tw" data-tw="${f[0]}">${open[f[0]] ? '−' : '+'}</button>` : '<i class="tw"></i>'}<label><input type="checkbox" data-f="${f[0]}" ${now[f[0]] || part ? 'checked' : ''} class="${part ? 'part' : ''}">${pic('@ic:folder', 16)}<span>${f[1]}</span></label></div>`; }).join('');
      m.$$('[data-tw]').forEach(b => b.onclick = () => { open[b.dataset.tw] = !open[b.dataset.tw]; drawTree(); });
      m.$$('[data-f]').forEach(i => i.onchange = () => { const id = i.dataset.f, f = FEATS.find(q => q[0] === id); now[id] = i.checked; kids(id).forEach(q => now[q[0]] = i.checked); if (f[3]) now[f[3]] = kids(f[3]).some(q => now[q[0]]); if (kids(id).length) open[id] = true; drawTree(); });
    };
    drawTree();
    function apply() {
      const diff = FEATS.filter(f => now[f[0]] !== featOn(x, f)); if (!diff.length) return;
      const smb = diff.some(f => f[4] === 'smb1' && now[f[0]]), run = () => progress('Windows Features', 'Searching for required files…<br><span class="muted">Applying changes</span>', 1900, () => {
        if (diff.some(f => f[0] === 'net35' && now.net35) && noNet(c)) return say('Windows Features', 'Windows couldn\'t complete the requested changes.<br><br>Windows couldn\'t connect to the Internet to download the necessary files. Make sure that you\'re connected to the Internet and click "Retry" to try again.<br><br><span class="muted">Error code: 0x800F0954</span>', '⛔');
        diff.forEach(f => x.feats[f[0]] = now[f[0]]);
        const rb = diff.some(f => f[5]);
        changed(`Changed Windows features on ${c.name}: ${diff.filter(f => !f[3] || !diff.find(q => q[0] === f[3])).map(f => (now[f[0]] ? '+ ' : '− ') + f[1]).join(', ')}`, `<p>Windows features are parts of Windows that ship with every PC but are switched off until needed. Turning one on copies it into place from the component store (or downloads it, as with .NET Framework 3.5).</p>${smb ? '<p>⚠️ You turned on <b>SMB 1.0</b>. It is the 1980s version of Windows file sharing, has no protection against tampering, and is how the WannaCry ransomware spread in 2017. Only an old scanner or NAS that cannot be replaced justifies it — with a ticket, a risk sign-off and a date to turn it off again.</p>' : ''}`);
        S.modal({ title: 'Windows Features', width: 420, cls: 'cp-dlg', body: `<h3 class="cp-th">Windows completed the requested changes.</h3>${rb ? '<p>Windows needs to reboot your PC to finish installing the requested changes.</p>' : ''}`, buttons: rb ? [{ label: 'Restart now', primary: true, x: 'cp.feat.restart', onClick: () => { if (c.id === S.MYPC && S.restartPC) S.restartPC(); else say('Windows Features', `Agree a time with the user first: a restart closes everything they have open. The feature becomes active when ${h(c.name)} next restarts.`); } }, { label: "Don't restart" }] : [{ label: 'Close', primary: true }] });
      });
      if (smb) return S.confirm('Windows Features', '<b>SMB 1.0 is an insecure, deprecated protocol.</b><br><br>Turning it on exposes this PC to attacks that spread from computer to computer without any user action. Microsoft removed it from Windows by default in 2017.<br><br>Turn it on anyway?', run);
      run();
    }
  });
  ACTS.features = () => SPECIAL.features();
  SPECIAL.netinstall = () => say('Get Programs', '<b>There are no programs available to install from the network.</b><br><br>Contact your network administrator for assistance.<br><br><span class="muted">Brightwave publishes its software in the <b>Company Portal</b> app (Intune), not here. Point users there for self-service installs.</span>');

  // ===========================================================================
  // DEVICES AND PRINTERS — the same printers as Settings › Printers & scanners
  // (pcx.printers / printersGone / defPrinter, and nothing at all while the Print
  // Spooler service is down).
  // ===========================================================================
  const PRINTERS = [['Floor1-Mono', 'HP LaserJet M507 — Floor 1 print room', '10.10.40.21', 'HP Universal Printing PCL 6'], ['Floor2-Colour', 'Canon iR-ADV C3826 — Floor 2', '10.10.40.22', 'Canon Generic Plus UFR II']];
  function printersOf(c, u) {
    if (c.issues.spooler) return [];
    const p = S.pcx(c.id), L = [['Floor1-Mono on BW-PRINT01', 'net']];
    if (inGrp('g-print2', u) || (p.printers || []).includes('Floor2-Colour')) L.push(['Floor2-Colour on BW-PRINT01', 'net']);
    L.push(['Microsoft Print to PDF', 'local'], ['OneNote (Desktop)', 'local']);
    return L.filter(x => !(p.printersGone || []).includes(x[0]));
  }
  const defPrinter = (c, L) => { const d = S.pcx(c.id).defPrinter; return L.find(x => x[0] === d) ? d : (L[0] || [])[0]; };
  const prInfo = name => PRINTERS.find(p => name.startsWith(p[0]));
  const SPOOLERR = 'Operation could not be completed (error 0x000006ba). The local Print Spooler service is not running. Please restart the spooler or restart the machine.';
  PG.printers = c => {
    const u = userAt(c), L = printersOf(c, u), def = defPrinter(c, L), lap = laptop(c), srv = S.isServer(c);
    const devs = [['pc', c.name, '@ic:computer']].concat(srv ? [] : lap ? [['d-hs', 'Jabra Evolve2 40', 'sound'], ['d-mouse', 'USB Optical Mouse', 'mouse']] : [['d-mon', 'DELL P2422H', 'look'], ['d-kbd', 'Dell KB216 Wired Keyboard', 'kbd'], ['d-mouse', 'USB Optical Mouse', 'mouse'], ['d-cam', 'Logitech BRIO', 'speech']]);
    const sp = L.find(x => x[0] === V.sel), sd = devs.find(d => d[0] === V.sel);
    const bar = `<button data-act="devadd" data-x="cp.pr.adddev">Add a device</button><button data-act="pradd" data-x="cp.pr.add">Add a printer</button>${sp ? `<button data-act="prqueue" data-x="cp.pr.queue">See what's printing</button><button data-act="prserver" data-x="cp.pr.server">Print server properties</button><button data-act="prremove" data-x="cp.pr.remove">Remove device</button>` : sd && sd[0] !== 'pc' ? '<button data-act="devremove" data-x="cp.pr.devremove">Remove device</button>' : ''}`;
    const tile = (id, name, icon, x, ctx, dbl, tick) => `<button class="cp-dev ${V.sel === id ? 'sel' : ''}" data-sel="${h(id)}" data-ctx="${ctx}" data-id="${h(id)}" data-dbl="${dbl}" data-x="${x}"><span class="cp-devi">${pic(icon, 44)}${tick ? '<i class="cp-def" title="Default printer">✔</i>' : ''}</span><span>${h(name)}</span></button>`;
    return `<div class="cp-full"><div class="cp-bar" data-x="cp.pr.bar">${bar}</div><div class="cp-main cp-devs" data-scroll="cpmain">
      <div class="cp-grp2" data-x="cp.pr.devices">Devices (${devs.length})</div><div class="cp-devrow">${devs.map(d => tile(d[0], d[1], d[2], d[0] === 'pc' ? 'cp.pr.pc' : 'cp.pr.device', 'dev', 'devprops')).join('')}</div>
      <div class="cp-grp2" data-x="cp.pr.printers">Printers (${L.length})</div>${L.length ? `<div class="cp-devrow">${L.map(x => tile(x[0], x[0], 'prn', x[1] === 'net' ? 'cp.pr.net' : 'cp.pr.local', 'printer', 'prqueue', x[0] === def)).join('')}</div>` : `<p class="cp-none" data-x="cp.pr.spooler">${c.issues.spooler ? 'No printers are shown. Windows cannot list printers while the Print Spooler service is not running.' : 'There are no printers installed.'}</p>`}
      </div><div class="cp-det" data-x="cp.pr.bar">${sp ? `${pic('prn', 32)}<div><b>${h(sp[0])}</b> &nbsp; State: ${sp[0] === def ? '✔ Default' : 'Ready'} &nbsp; Status: ${X(c).jobs.filter(j => j[0] === sp[0]).length} document(s) in queue<br><span class="muted">Model: ${h(prInfo(sp[0]) ? prInfo(sp[0])[3] : sp[0])} &nbsp; Category: Printer</span></div>` : `${pic('prn', 32)}<div><b>${devs.length + L.length} items</b></div>`}</div></div>`;
  };
  const selPrinter = () => { const c = host(); return printersOf(c, userAt(c)).find(x => x[0] === V.sel); };
  ACTS.devadd = () => progress('Add a device', 'Searching for devices…<br><span class="muted">Make sure that your device is turned on and discoverable.</span>', 1800, () => say('Add a device', 'No devices found.<br><br><span class="muted">This wizard looks for Bluetooth and network devices that announce themselves. For a printer, use <b>Add a printer</b>; for Bluetooth headsets and mice, Settings › Bluetooth &amp; devices is quicker.</span>'));
  ACTS.devremove = () => say('Devices and Printers', 'Removing a device here uninstalls its driver. It comes straight back the next time it is plugged in, which is exactly what you want when a USB device behaves strangely: remove it, unplug, plug in again.');
  ACTS.devprops = d => { const c = host(); if ((d.id || V.sel) === 'pc') return SPECIAL.sysdm('name'); toProg('devmgmt'); };
  ACTS.prserver = () => admin('Print Server Properties', () => tabsDlg('Print Server Properties', [
    ['forms', 'Forms', 'cp.pr.server', () => `<p>Forms on: ${h(host().name)}</p><div class="cp-list plain">${['A3', 'A4', 'A5', 'Envelope C5', 'Envelope DL', 'Letter'].map(f => `<label>${f}</label>`).join('')}</div>`],
    ['ports', 'Ports', 'cp.pr.ports', () => `<p>Ports on this server</p><table class="cp-grid"><tr><th>Port</th><th>Description</th><th>Printer</th></tr><tr><td>PORTPROMPT:</td><td>Local Port</td><td>Microsoft Print to PDF</td></tr><tr><td>nul:</td><td>Local Port</td><td>OneNote (Desktop)</td></tr><tr><td>LPT1:</td><td>Printer Port</td><td></td></tr></table>`],
    ['drivers', 'Drivers', 'cp.pr.drivers', () => `<p>Installed printer drivers:</p><table class="cp-grid"><tr><th>Name</th><th>Processor</th><th>Type</th></tr>${PRINTERS.map(p => `<tr><td>${p[3]}</td><td>x64</td><td>Type 4 - User Mode</td></tr>`).join('')}<tr><td>Microsoft Print To PDF</td><td>x64</td><td>Type 4 - User Mode</td></tr></table><p class="muted">A corrupt driver in this list is the second classic cause of a crashing Print Spooler. Second line removes it here.</p>`],
    ['adv', 'Advanced', 'cp.pr.spoolfolder', () => `<label class="cp-in">Spool folder:<input value="C:\\Windows\\system32\\spool\\PRINTERS" disabled></label>${ck('ps1', 'Show informational notifications for local printers', false)}${ck('ps2', 'Show informational notifications for network printers', false)}`]
  ], 440));
  ACTS.prdefault = () => { const c = host(), s = selPrinter(); if (!s) return; S.pcx(c.id).defPrinter = s[0]; changed(`Set ${s[0]} as the default printer on ${c.name}`, '<p>The default printer is the one a program uses when the user just presses Print. Windows 11 also has a setting "Let Windows manage my default printer" which silently makes the <b>last used</b> printer the default — the usual reason behind "my printing keeps going to the wrong floor".</p>'); };
  ACTS.prremove = () => {
    const c = host(), s = selPrinter(); if (!s) return;
    S.confirm('Remove Device', `Are you sure you want to remove this device?<br><br><b>${h(s[0])}</b>`, () => {
      const p = S.pcx(c.id); (p.printersGone = p.printersGone || []).push(s[0]); p.printers = (p.printers || []).filter(n => !s[0].startsWith(n)); if (p.defPrinter === s[0]) delete p.defPrinter; V.sel = null;
      changed(`Removed the printer ${s[0]} from ${c.name}`, '<p>The connection to the printer was removed from this user\'s profile; the printer itself and its queue on the print server are untouched.</p><p>"Remove it and add it again" clears a damaged connection or an outdated driver. A printer deployed by Group Policy returns by itself at the next sign-in.</p>');
    });
  };
  function addPrinter(name) {
    const c = host(), u = userAt(c), p = S.pcx(c.id), it = PRINTERS.find(k => k[0].toLowerCase() === String(name).toLowerCase());
    if (c.issues.spooler) return say('Printers', SPOOLERR, '⛔'), false;
    if (!it) return say('Add Printer', 'Windows cannot connect to the printer. Check the printer name and try again. If this is a network printer, make sure that the printer is turned on, and that the printer address is correct.<br><br><span class="muted">Operation failed with error 0x00000709.</span>', '⛔'), false;
    if (it[0] === 'Floor2-Colour' && !inGrp('g-print2', u) && !inGrp('g-it', u)) return say('Windows Printer Installation', `Windows cannot connect to the printer. Access is denied.<br><br><span class="muted">${h(u.display)} is not in the group <b>Printer-Floor2</b>.</span>`, '⛔'), false;
    const full = it[0] + ' on BW-PRINT01';
    if (printersOf(c, u).find(x => x[0] === full)) return say('Add Printer', `<b>${h(full)}</b> is already installed on this PC.`), false;
    p.printersGone = (p.printersGone || []).filter(n => !n.startsWith(it[0]));
    p.printers = p.printers || []; if (!p.printers.includes(it[0])) p.printers.push(it[0]);
    changed(`Connected ${c.name} to \\\\BW-PRINT01\\${it[0]}`, '<p>Adding a shared printer downloads its driver from the print server and adds the printer to this user\'s profile. The print server holds the queue, the driver and the settings, so every PC prints the same way.</p><p>Printers that everyone needs are deployed automatically by Group Policy; connecting by hand like this is for one-offs.</p>');
    S.toast(`<b>${h(it[0])}</b> on BW-PRINT01 was added.`, 'ok', 'Printers');
    return true;
  }
  ACTS.pradd = () => {
    const c = host(), u = userAt(c);
    if (c.issues.spooler) return say('Add Printer', "Windows can't open Add Printer. The local Print Spooler service is not running. Please restart the spooler or restart the machine.", '⛔');
    S.explain('cp.pr.add', true);
    const have = printersOf(c, u).map(x => x[0]); let pick = null;
    const m = S.modal({ title: 'Add a device', width: 480, cls: 'cp-dlg', body: `<h3 class="cp-th">Choose a device or printer to add to this PC</h3><div class="cp-list tall" data-x="cp.pr.found"><p class="muted"><span class="qa-spin"></span> Searching for devices…</p></div><button class="cp-lnk" data-a="manual" data-x="cp.pr.notlisted">The printer that I want isn't listed</button>`,
      buttons: [{ label: 'Next', primary: true, x: 'cp.pr.add', onClick: () => { if (!pick) { say('Add a device', 'Select a printer in the list first.'); return false; } return addPrinter(pick) !== false; } }, { label: 'Cancel' }] });
    setTimeout(() => {
      if (!m.root.isConnected) return;
      const L = noNet(c) ? [] : PRINTERS.filter(p => !have.includes(p[0] + ' on BW-PRINT01'));
      const box = m.$('.cp-list');
      box.innerHTML = L.length ? L.map(p => `<label data-n="${p[0]}">${pic('prn', 24)}<span><b>${p[0]}</b> on BW-PRINT01<br><em>${h(p[1])}</em></span></label>`).join('') : '<p class="muted">No devices found.</p>';
      box.querySelectorAll('label').forEach(l => l.onclick = () => { pick = l.dataset.n; box.querySelectorAll('label').forEach(k => k.classList.toggle('sel', k === l)); });
    }, 1300);
    m.$('[data-a=manual]').onclick = () => { m.close(); S.modal({ title: 'Add Printer', width: 480, cls: 'cp-dlg', body: `<h3 class="cp-th">Find a printer by other options</h3>${rd('ap', 'share', 'Select a shared printer by name', true, 'cp.pr.byname')}<div class="cp-ipf wide" data-x="cp.pr.byname"><label><input id="ap-n" value="\\\\BW-PRINT01\\" spellcheck="false"></label><span class="muted">Example: \\\\computername\\printername</span></div>${rd('ap', 'ip', 'Add a printer using an IP address or hostname', false, 'cp.pr.byip')}${rd('ap', 'bt', 'Add a Bluetooth, wireless or network discoverable printer', false, 'cp.pr.byip')}${rd('ap', 'local', 'Add a local printer or network printer with manual settings', false, 'cp.pr.byip')}`,
      buttons: [{ label: 'Next', primary: true, x: 'cp.pr.byname', onClick: api => { if (api.$('input[name=ap]:checked').value !== 'share') { say('Add Printer', 'At Brightwave every office printer is shared from the print server <b>BW-PRINT01</b>, so that drivers and settings are the same on every PC. Connecting a PC straight to a printer\'s IP address bypasses the server (no central queue, no usage log) and is not done here.<br><br>Choose <b>Select a shared printer by name</b>.'); return false; } const t = api.$('#ap-n').value.trim(), mt = /^\\\\bw-print01(?:\.brightwave\.local)?\\(.+)$/i.exec(t); if (!mt) { say('Add Printer', 'Windows cannot connect to the printer. Check the printer name and try again.<br><br><span class="muted">The name must look like \\\\BW-PRINT01\\Floor1-Mono.</span>', '⛔'); return false; } return addPrinter(mt[1]) !== false; } }, { label: 'Cancel' }] }); };
  };
  ACTS.prqueue = () => {
    const c = host(), s = selPrinter(); if (!s) return;
    const x = X(c), rows = () => x.jobs.filter(j => j[0] === s[0]);
    const m = S.modal({ title: s[0], width: 620, cls: 'cp-dlg', body: `<div class="cp-menu"><button data-a="pm" data-x="cp.q.printer">Printer</button><button data-a="dm" data-x="cp.q.document">Document</button><button data-a="vm" data-x="cp.q.view">View</button></div><div class="cp-q" data-x="cp.pr.queue"></div><div class="cp-status"></div>`, buttons: [{ label: 'Close', primary: true }] });
    const dq = () => { const r = rows(); m.$('.cp-q').innerHTML = `<table class="cp-grid"><tr><th>Document Name</th><th>Status</th><th>Owner</th><th>Pages</th><th>Size</th><th>Submitted</th></tr>${r.map(j => `<tr><td>${h(j[1])}</td><td>Printing</td><td>${h(userAt(c).sam || 'user')}</td><td>1</td><td>86.4 KB</td><td>${h(j[2])}</td></tr>`).join('')}</table>`; m.$('.cp-status').textContent = r.length + ' document(s) in queue'; };
    dq();
    const cancel = () => { if (!rows().length) return say(s[0], 'There are no documents in the queue.'); S.confirm('Printers', `Are you sure you want to cancel all documents for '${h(s[0])}'?`, () => { x.jobs = x.jobs.filter(j => j[0] !== s[0]); S.save(); dq(); }); };
    m.$('[data-a=pm]').onclick = e => S.ctx(e, [{ label: 'Set As Default Printer', checked: defPrinter(c, printersOf(c, userAt(c))) === s[0], x: 'cp.pr.default', onClick: () => ACTS.prdefault() }, { label: 'Printing Preferences...', x: 'cp.pr.prefs', onClick: () => ACTS.prprefs() }, { sep: true }, { label: 'Pause Printing', x: 'cp.q.pause', onClick: () => say(s[0], 'Pausing holds every document in the queue until you resume. A queue that was paused and forgotten is a surprisingly common "the printer does nothing" ticket — look for the word <b>Paused</b> in the title bar.') }, { label: 'Cancel All Documents', x: 'cp.q.cancel', onClick: cancel }, { sep: true }, { label: 'Properties', x: 'cp.pr.props', onClick: () => ACTS.prprops() }], e.currentTarget);
    m.$('[data-a=dm]').onclick = e => S.ctx(e, [{ label: 'Pause', disabled: !rows().length }, { label: 'Resume', disabled: true }, { label: 'Restart', disabled: !rows().length }, { sep: true }, { label: 'Cancel', disabled: !rows().length, x: 'cp.q.cancel', onClick: cancel }], e.currentTarget);
    m.$('[data-a=vm]').onclick = e => S.ctx(e, [{ label: 'Refresh', x: 'cp.q.view', onClick: dq }, { label: 'Status Bar', checked: true }], e.currentTarget);
  };
  ACTS.prprefs = () => { const s = selPrinter(); if (!s) return; S.modal({ title: s[0] + ' Printing Preferences', width: 400, cls: 'cp-dlg', body: `<div class="tabs"><button class="on" data-x="cp.pr.prefs">Layout</button></div><div class="tabpane"><div class="cp-form"><label>Orientation:<select>${opt(['Portrait', 'Landscape'], 'Portrait')}</select></label><label>Print on Both Sides:<select>${opt(['None', 'Flip on Long Edge', 'Flip on Short Edge'], 'Flip on Long Edge')}</select></label><label>Colour:<select>${opt(/Colour/.test(s[0]) ? ['Black &amp; White', 'Colour'] : ['Black &amp; White'], 'Black &amp; White')}</select></label><label>Paper size:<select>${opt(['A4', 'A3', 'Letter'], 'A4')}</select></label></div><p class="muted">Preferences belong to this user on this PC. The defaults everybody starts with (double-sided, black and white) are set once on the print server.</p></div>`, buttons: [{ label: 'OK', primary: true }, { label: 'Cancel' }] }); };
  ACTS.prprops = () => {
    const c = host(), s = selPrinter(); if (!s) return;
    const i = prInfo(s[0]), net = !!i, x = X(c);
    tabsDlg(s[0] + ' Properties', [
      ['gen', 'General', 'cp.pr.props', () => `<div class="cp-using">${pic('prn', 32)}<input value="${h(s[0])}" disabled></div><div class="cp-form"><label>Location:<input value="${net ? h(i[1].split(' — ')[1]) : ''}" disabled></label><label>Comment:<input value="${net ? 'Shared from BW-PRINT01' : ''}" disabled></label></div><p>Model: &nbsp; ${net ? h(i[3]) : h(s[0])}</p><fieldset class="cp-fs"><legend>Features</legend><p>Colour: ${/Colour/.test(s[0]) ? 'Yes' : 'No'} &nbsp;·&nbsp; Double-sided: ${net ? 'Yes' : 'No'} &nbsp;·&nbsp; Staple: ${/Colour/.test(s[0]) ? 'Yes' : 'No'}<br>Speed: ${net ? '45 ppm' : 'Unknown'} &nbsp;·&nbsp; Maximum resolution: ${net ? '1200 dpi' : '600 dpi'}</p></fieldset><div class="cp-btns"><button class="btn" data-a="prefs" data-x="cp.pr.prefs">Preferences...</button><button class="btn" data-a="test" data-x="cp.pr.test">Print Test Page</button></div>`,
        m => { m.$('[data-a=prefs]').onclick = () => ACTS.prprefs(); m.$('[data-a=test]').onclick = () => { if (!net) return say(s[0], 'A test page sent to this printer opens a "Save as" window instead of printing: it is a virtual printer that writes a file.'); if (noNet(c)) return say(s[0], 'Test page failed to print. The printer could not be reached: this PC has no network connection.', '⛔'); const job = [s[0], 'Test Page', new Date().toLocaleTimeString('en-GB')]; x.jobs.push(job); S.save(); setTimeout(() => { x.jobs = x.jobs.filter(j => j !== job && !(j[0] === job[0] && j[2] === job[2])); S.save(); if (S.isOpen(APP)) draw(); }, 5000); say(s[0], `A test page has been sent to your printer. This page briefly demonstrates the printer's ability to print graphics and text, and it provides technical information about the printer.<br><br><span class="muted">Ask the user to walk to ${h(i[1].split(' — ')[1])} and confirm a page with the Windows logo came out. A test page that prints proves PC, network, server, driver and printer in one go — then the problem is in the program they print from.</span>`); }; }],
      ['share', 'Sharing', 'cp.pr.sharing', () => net ? `<p>This printer is shared from the print server.</p>${kv([['Share name', `\\\\BW-PRINT01\\${i[0]}`], ['Server', 'BW-PRINT01.' + S.DOMAIN], ['Driver', 'Downloaded from the server']])}<p class="muted">Sharing is configured on BW-PRINT01, not on this PC.</p>` : `${ck('psh', 'Share this printer', false, 'cp.pr.sharing', true)}<p class="muted">Sharing a printer from a workstation turns that PC into a tiny print server that must be switched on for others to print. Printers are shared from BW-PRINT01 instead.</p>`],
      ['ports', 'Ports', 'cp.pr.ports', () => `<p>Print to the following port(s). Documents will print to the first free checked port.</p><table class="cp-grid"><tr><th>Port</th><th>Description</th><th>Printer</th></tr><tr><td>☑ ${net ? `\\\\BW-PRINT01\\${i[0]}` : s[0].includes('PDF') ? 'PORTPROMPT:' : 'nul:'}</td><td>${net ? 'Client Side Rendering Provider' : 'Local Port'}</td><td>${h(s[0])}</td></tr></table>${net ? `<p class="muted">On the server this queue points at the printer itself: Standard TCP/IP Port <b>${i[2]}</b>.</p>` : ''}`],
      ['adv', 'Advanced', 'cp.pr.advanced', () => `${rd('pav', 'a', 'Always available', true)}<div class="cp-form"><label>Priority:<input value="1" disabled></label><label>Driver:<select disabled><option>${net ? h(i[3]) : 'Microsoft Print To PDF'}</option></select></label></div>${rd('psp', 's', 'Spool print documents so program finishes printing faster', true, 'cp.pr.advanced')}<div class="cp-ind">${rd('pst', 'i', 'Start printing immediately', true)}</div>${rd('psp', 'd', 'Print directly to the printer', false, 'cp.pr.advanced')}${ck('pk', 'Keep printed documents', false)}${ck('pe', 'Enable advanced printing features', true)}`],
      ['sec', 'Security', 'cp.pr.security', () => `<p>Group or user names:</p><div class="cp-list plain"><label>${S.ic('group', 16)} Everyone</label>${/Colour/.test(s[0]) ? `<label>${S.ic('group', 16)} Printer-Floor2 (${h(S.NETBIOS)}\\Printer-Floor2)</label>` : ''}<label>${S.ic('group', 16)} Administrators (BW-PRINT01\\Administrators)</label><label>${S.ic('user', 16)} CREATOR OWNER</label></div><p class="muted">${/Colour/.test(s[0]) ? 'Only members of <b>Printer-Floor2</b> may print to the colour printer. "Access is denied" when adding it means: add the user to that group (with their manager\'s approval).' : '"Everyone – Print" means every signed-in employee may use this printer; a user can only cancel their own documents.'}</p>`]
    ], 460, null, [{ label: 'Close', primary: true }]);
  };

  // ===========================================================================
  // CREDENTIAL MANAGER — passwords Windows has saved for this user
  // ===========================================================================
  // [id, vault (web|win), kind, address, user name, days since modified, stale]
  function creds(c) {
    const u = userAt(c), x = X(c), upn = S.upn(u), dom = S.NETBIOS + '\\';
    const L = [['w-intra', 'web', 'web', 'https://intranet.' + S.DOMAIN + '/', upn, 41], ['w-sp', 'web', 'web', 'https://brightwave.sharepoint.com/', upn, 12],
      ['g-office', 'win', 'Generic', 'MicrosoftOffice16_Data:SSPI:' + upn, upn, 2], ['g-od', 'win', 'Generic', 'OneDrive Cached Credential', 'Personal: ' + upn, 5], ['g-sso', 'win', 'Generic', 'MicrosoftAccount:target=SSO_POP_Device', '02' + (hash(c.id) % 1e10).toString(36), 30], ['g-va', 'win', 'Generic', 'virtualapp/didlogical', '02' + (hash(c.name) % 1e10).toString(36), 90]];
    if (c.id === 'c-lt002') L.push(['s-liam', 'win', 'Windows', 'BW-FS01', dom + ((S.obj('u-liam') || {}).sam || 'lchen'), 96, 1]);
    if (c.id === S.MYPC) L.push(['s-print', 'win', 'Windows', 'BW-PRINT01', dom + (me().sam || 'amorgan'), 20]);
    (x.credAdd || []).forEach((a, i) => L.push(['a-' + i, 'win', 'Windows', a[0], a[1], 0]));
    return L.filter(k => !x.credGone.includes(k[0])).map(k => { const e = x.credEdit[k[0]]; return e ? [k[0], k[1], k[2], k[3], e, 0, 0] : k; });
  }
  PG.cred = c => {
    const tab = V.tab.cred === 'win' ? 'win' : 'web', L = creds(c).filter(k => k[1] === tab), x = X(c);
    const row = k => { const o = V.cred[k[0]]; return `<div class="cp-cred ${o ? 'open' : ''} ${k[6] ? 'stale' : ''}" data-x="${k[6] ? 'cp.cred.stale' : 'cp.cred.entry'}"><button class="cp-credh" data-act="credopen" data-id="${k[0]}"><b>${h(k[3])}</b><em>Modified: ${dateOnly(k[5])}</em><i>${o ? '⌃' : '⌄'}</i></button>${o ? `<div class="cp-credb">${tab === 'web' ? `Website address (URL): ${h(k[3])}<br>` : `Internet or network address: ${h(k[3])}<br>`}User name: <b>${h(k[4])}</b><br>Password: ●●●●●●●●${tab === 'web' ? ' <button class="cp-lnk" data-act="credshow" data-x="cp.cred.show">Show</button>' : ''}<br>${tab === 'web' ? 'Saved by: Microsoft Edge' : 'Persistence: ' + (k[2] === 'Generic' ? 'Local computer' : 'Enterprise')}<br><br>${tab === 'web' ? '' : `<button class="cp-lnk" data-act="crededit" data-id="${k[0]}" data-x="cp.cred.edit">Edit</button> `}<button class="cp-lnk" data-act="credremove" data-id="${k[0]}" data-x="cp.cred.remove">Remove</button></div>` : ''}</div>`; };
    const sect = (title, kind, add) => { const R = L.filter(k => k[2] === kind); return `<div class="cp-credsec"><b>${title}</b>${add || ''}</div>${R.length ? R.map(row).join('') : '<p class="cp-none">No ' + title.toLowerCase().replace('credentials', 'credentials.').replace('certificates.', 'certificates.') + '</p>'}`; };
    return page('', `<h2 class="cp-h">Manage your credentials</h2><p>View and delete your saved log-on information for websites, connected applications and networks.</p>
      <div class="cp-vaults"><button class="${tab === 'web' ? 'on' : ''}" data-act="credtab" data-id="web" data-x="cp.cred.web">${pic('inet', 32)}<span>Web Credentials</span></button><button class="${tab === 'win' ? 'on' : ''}" data-act="credtab" data-id="win" data-x="cp.cred.win">${pic('cred', 32)}<span>Windows Credentials</span></button></div>
      ${tab === 'web' ? `<div class="cp-credsec"><b>Web Passwords</b></div>${L.length ? L.map(row).join('') : '<p class="cp-none">No web passwords.</p>'}`
        : `<div class="cp-row"><button class="cp-lnk" data-act="credbackup" data-x="cp.cred.backup">Back up Credentials</button> <button class="cp-lnk" data-act="credbackup" data-x="cp.cred.backup">Restore Credentials</button></div>${sect('Windows Credentials', 'Windows', `<button class="cp-lnk" data-act="credadd" data-x="cp.cred.add">Add a Windows credential</button>`)}<div class="cp-credsec"><b>Certificate-Based Credentials</b><button class="cp-lnk" data-act="credcert" data-x="cp.cred.cert">Add a certificate-based credential</button></div><p class="cp-none">No certificates.</p>${sect('Generic Credentials', 'Generic', `<button class="cp-lnk" data-act="credgen" data-x="cp.cred.generic">Add a generic credential</button>`)}`}`,
      lnk('User Accounts', 'users', 'cp.a.users'));
  };
  ACTS.credtab = d => { V.tab.cred = d.id; draw(); };
  ACTS.credopen = d => { V.cred[d.id] = !V.cred[d.id]; draw(); };
  ACTS.credshow = () => S.modal({ title: 'Windows Security', width: 420, cls: 'uac', body: `<div class="uac-h">Making sure it's you</div><div class="uac-b"><p>To show a saved password, Windows asks for the <b>user's own</b> PIN or password — not an administrator's.</p><p class="muted">You do not know it, and you should never ask for it. If the user wants to see their saved password, they do this step themselves.</p></div>`, buttons: [{ label: 'Cancel', primary: true, x: 'cp.cred.show' }] });
  ACTS.credbackup = () => say('Stored User Names and Passwords', 'Backs up, or restores, this user\'s Windows credentials to a password-protected <b>.crd</b> file — after you press Ctrl+Alt+Delete on the secure desktop.<br><br><span class="muted">Rarely used in companies: when a PC is replaced, users simply sign in again and the entries are re-created.</span>');
  ACTS.credcert = () => say('Add a Certificate-Based Credential', 'Used with smart cards and certificate sign-in. Brightwave signs in with passwords and Microsoft Authenticator, so there is nothing to add here.');
  ACTS.credgen = () => say('Add a Generic Credential', 'Generic credentials are created by programs (Office, OneDrive, Teams, Git…) to remember their own sign-in tokens. You rarely add one by hand; you <b>remove</b> them, to make a program forget a broken sign-in and ask again.');
  ACTS.credremove = d => {
    const c = host(), k = creds(c).find(q => q[0] === d.id); if (!k) return;
    S.confirm('Delete ' + (k[2] === 'Generic' ? 'Generic' : k[1] === 'web' ? 'Web' : 'Windows') + ' Credential', `Are you sure you want to permanently delete this ${k[1] === 'web' ? 'web' : k[2] === 'Generic' ? 'generic' : 'Windows'} credential?<br><br><b>${h(k[3])}</b>`, () => {
      const x = X(c), liam = S.obj('u-liam'); x.credGone.push(k[0]); delete V.cred[k[0]];
      changed(`Removed the saved credential "${k[3]}" from ${c.name}`, k[6]
        ? `<p>✅ That was the cause of the repeat lockouts. Months ago ${h(liam ? liam.first : 'a colleague')} opened the Sales share from this PC and ticked <b>Remember my credentials</b>. Since the password change, this PC has kept offering the <b>old</b> password to BW-FS01 every time it reconnects the drive — five wrong attempts, account locked, again and again, however often it is unlocked.</p><p>Unlocking treats the symptom; finding the device that still holds the old password is the cure. The lockout event (4740 on the domain controller) names the PC the bad attempts come from.</p>${liam && liam.locked ? `<p>${h(liam.first)}'s account is still locked right now: unlock it in Active Directory.</p>` : ''}`
        : k[2] === 'Generic' ? '<p>The program that owned this entry has forgotten its saved sign-in and will ask the user to sign in again. That is the standard fix for Office or OneDrive stuck in a "sign in" loop after a password change.</p>' : '<p>Windows will ask for a user name and password the next time this address is opened, instead of silently sending the saved ones.</p>');
    });
  };
  const credForm = (addr, user, lockAddr) => `<div class="cp-form wide"><label>Internet or network address:<input id="cr-a" value="${h(addr)}" ${lockAddr ? 'disabled' : ''} spellcheck="false"></label><label>User name:<input id="cr-u" value="${h(user)}" spellcheck="false"></label><label>Password:<input id="cr-p" type="password" autocomplete="off"></label></div><p class="muted">The password is not kept by the simulator. Never type a real password here.</p>`;
  ACTS.crededit = d => {
    const c = host(), k = creds(c).find(q => q[0] === d.id); if (!k) return;
    S.modal({ title: 'Edit ' + (k[2] === 'Generic' ? 'Generic' : 'Windows') + ' Credential', width: 460, cls: 'cp-dlg', body: credForm(k[3], k[4], true), buttons: [{ label: 'Save', primary: true, x: 'cp.cred.edit', onClick: api => {
      const u = api.$('#cr-u').value.trim().slice(0, 80); if (!u) { say('Credential Manager', 'Type a user name.', '⚠️'); return false; }
      if (k[6]) { say('Credential Manager', 'You could only replace this entry with the user\'s <b>current</b> password, which you do not know and must not ask for. The clean fix is to <b>Remove</b> it: Windows then asks the person at the keyboard the next time.', '⚠️'); return false; }
      X(c).credEdit[k[0]] = u; changed(`Edited the saved credential "${k[3]}" on ${c.name}`, '<p>The saved user name and password for this address were replaced. Windows will now send the new ones automatically.</p>');
    } }, { label: 'Cancel' }] });
  };
  ACTS.credadd = () => {
    const c = host();
    S.modal({ title: 'Add a Windows Credential', width: 460, cls: 'cp-dlg', body: `<p>Type the address of the website or network location and your credentials. Make sure that the user name and password that you type can be used to access the location.</p>${credForm('', '')}`, buttons: [{ label: 'OK', primary: true, x: 'cp.cred.add', onClick: api => {
      const a = api.$('#cr-a').value.trim().slice(0, 80), u = api.$('#cr-u').value.trim().slice(0, 80); if (!a || !u) { say('Credential Manager', 'Type an address and a user name.', '⚠️'); return false; }
      const x = X(c); (x.credAdd = x.credAdd || []).push([a, u]); V.tab.cred = 'win';
      changed(`Saved a Windows credential for "${a}" on ${c.name}`, '<p>From now on Windows sends this user name and password by itself whenever that server is opened. Convenient — and the seed of the next lockout: when the password changes, this entry still holds the old one.</p>');
    } }, { label: 'Cancel' }] });
  };

  // ===========================================================================
  // USER ACCOUNTS
  // ===========================================================================
  const isAdminOf = (c, u) => c.id === S.MYPC || inGrp('g-it', u);
  PG.users = (c, sub) => {
    const u = userAt(c), adm = isAdminOf(c, u);
    if (sub === 'manage') {
      const L = [[u.display, S.NETBIOS + '\\' + (u.sam || ''), adm ? 'Administrator' : 'Standard', 'Password protected', 'user'], ['BWAdmin', 'Local Account', 'Administrator', 'Password protected (LAPS)', 'user'], ['Guest', 'Guest account is off', '', '', 'off']];
      return page('', `<h2 class="cp-h">Choose the user you would like to change</h2><div class="cp-accts">${L.map((a, i) => `<button data-act="acct" data-id="${i}" data-x="${i === 1 ? 'cp.usr.laps' : i === 2 ? 'cp.usr.guest' : 'cp.usr.account'}">${S.ic(a[4], 16)}<span><b>${h(a[0])}</b><em>${h(a[1])}</em><em>${a[2]}</em><em>${a[3]}</em></span></button>`).join('')}</div><p><button class="cp-lnk" data-act="acctadd" data-x="cp.usr.add">Add a user account</button></p>`);
    }
    return page(lnk('Manage your credentials', 'cred', 'cp.a.cred') + lnk('Create a password reset disk', '!resetdisk', 'cp.usr.resetdisk') + lnk('Manage your file encryption certificates', '!certs', 'cp.usr.certs') + lnk('Configure advanced user profile properties', '!profiles', 'cp.sys.profiles') + lnk('Change my environment variables', '!env', 'cp.sys.env'),
      `<h2 class="cp-h">Make changes to your user account</h2><div class="cp-user"><div class="cp-ulinks"><button class="cp-lnk" data-act="acctpc" data-x="cp.usr.pcsettings">Make changes to my account in PC settings</button>${alnk('Change your account type', 'accttype', 'cp.usr.type')}${alnk('Manage another account', 'acctmanage', 'cp.usr.manage')}${alnk('Change User Account Control settings', 'uacdlg', 'cp.usr.uac')}</div><div class="cp-ucard" data-x="cp.usr.account"><span class="cp-ava">${h((u.first || u.display || '?')[0])}${h((u.last || '')[0] || '')}</span><div><b>${h(u.display)}</b><em>${h(S.NETBIOS)}\\${h(u.sam || '')}</em><em>${adm ? 'Administrator' : 'Standard user'}</em><em>Password protected</em></div></div></div>`,
      lnk('Credential Manager', 'cred', 'cp.a.cred'));
  };
  ACTS.acctpc = () => toSettings('accounts');
  ACTS.acctmanage = () => admin('User Accounts', () => go('users:manage'));
  ACTS.accttype = () => admin('User Accounts', () => say('Change Account Type', `<b>${h(userAt(host()).display)}</b> signs in with a <b>domain account</b>. Whether a domain user is an administrator of this PC is decided by membership of the local <b>Administrators</b> group, which Brightwave controls centrally (Group Policy / Intune), not here.<br><br>Making a user a local administrator "so the pop-ups stop" is how unwanted software and ransomware get installed. If someone needs admin rights for a task, IT does that task with its own account (the UAC prompt).`));
  ACTS.acct = d => say('Change an Account', ['Domain accounts are managed in <b>Active Directory Users and Computers</b>, not on the PC: password resets, unlocking, disabling and group membership all happen there.', '<b>BWAdmin</b> is the built-in local administrator, renamed. Its password is different on every PC and changes automatically (<b>Windows LAPS</b>); you look it up on the device in Entra or Intune when you need to get into a PC that has lost its connection to the domain.', 'The Guest account is off on every PC, as it should be. Visitors use the guest Wi-Fi with their own devices.'][+d.id]);
  ACTS.acctadd = () => say('User Accounts', 'Local accounts are not created on Brightwave PCs: an account that exists only on one PC is invisible to Active Directory, never expires, and survives the person leaving the company.<br><br>A new colleague gets a <b>domain account</b> (the onboarding process) and can then sign in on any PC.');
  ACTS.uacdlg = () => SPECIAL.uac();
  const UACLV = [['Never notify me when:', 'Apps try to install software or make changes to my computer<br>I make changes to Windows settings', '⚠ Not recommended.'], ['Notify me only when apps try to make changes to my computer (do not dim my desktop)', "Don't notify me when I make changes to Windows settings", 'Not recommended. Choose this only if it takes a long time to dim the desktop on your computer.'], ['Notify me only when apps try to make changes to my computer (default)', "Don't notify me when I make changes to Windows settings", 'Recommended if you use familiar apps and visit familiar websites.'], ['Always notify me when:', 'Apps try to install software or make changes to my computer<br>I make changes to Windows settings', 'Recommended if you routinely install new software and visit unfamiliar websites.']];
  SPECIAL.uac = () => admin('UserAccountControlSettings', () => {
    const c = host(), x = X(c);
    S.explain('cp.usr.uac', true);
    const m = S.modal({ title: 'User Account Control Settings', width: 540, cls: 'cp-dlg', body: `<h3 class="cp-th">Choose when to be notified about changes to your computer</h3><p>User Account Control helps prevent potentially harmful programs from making changes to your computer.</p><div class="cp-uac" data-x="cp.usr.uac"><div class="cp-uacs"><span>Always notify</span><input type="range" id="uac-l" min="0" max="3" value="${x.uacLvl}" orient="vertical"><span>Never notify</span></div><div class="cp-uact"></div></div>`,
      buttons: [{ label: 'OK', primary: true, x: 'cp.usr.uac', onClick: api => { const v = +api.$('#uac-l').value; if (v === x.uacLvl) return; const set = () => { x.uacLvl = v; changed(`Changed User Account Control on ${c.name} to "${['Never notify', 'Notify without dimming', 'Default', 'Always notify'][v]}"`, v === 0 ? '<p>⚠️ With UAC at <b>Never notify</b>, any program started by an administrator gets full rights without asking. One wrong double-click on an attachment is then enough to change system files. Company policy keeps UAC on; expect Group Policy to put it back.</p>' : '<p>UAC is the prompt that appears when something wants administrator rights. For a standard user it asks for an administrator\'s name and password; for an administrator it asks Yes/No. It exists so that changing the system is always a deliberate act.</p>'); }; if (v === 0) { S.confirm('User Account Control Settings', '<b>Turning off notifications is not recommended.</b><br><br>Programs will be able to make changes to this computer without anyone being asked. Continue?', set); } else set(); } }, { label: 'Cancel' }] });
    const t = () => { const l = UACLV[+m.$('#uac-l').value]; m.$('.cp-uact').innerHTML = `<b>${l[0]}</b><p>${l[1]}</p><p class="cp-uacn">${l[2]}</p>`; };
    m.$('#uac-l').oninput = t; t();
  });
  SPECIAL.netplwiz = () => admin('User Accounts (netplwiz)', () => {
    const c = host(), u = userAt(c), adm = isAdminOf(c, u);
    S.explain('cp.usr.netplwiz', true);
    tabsDlg('User Accounts', [
      ['users', 'Users', 'cp.usr.netplwiz', () => `<p>Use the list below to grant or deny users access to your computer, and to change passwords and other settings.</p>${ck('np-req', 'Users must enter a user name and password to use this computer.', true, 'cp.usr.netplwiz', true)}<p>Users for this computer:</p><table class="cp-grid" data-x="cp.usr.localadmins"><tr><th>User Name</th><th>Domain</th><th>Group</th></tr><tr><td>${S.ic('user', 16)} BWAdmin</td><td>${h(c.name)}</td><td>Administrators</td></tr><tr><td>${S.ic('group', 16)} Domain Admins</td><td>${h(S.NETBIOS)}</td><td>Administrators</td></tr><tr><td>${S.ic('group', 16)} IT Team</td><td>${h(S.NETBIOS)}</td><td>Administrators</td></tr><tr><td>${S.ic('user', 16)} ${h(u.sam || '')}</td><td>${h(S.NETBIOS)}</td><td>${adm ? 'Administrators' : 'Users'}</td></tr></table><div class="cp-btns"><button class="btn" data-a="add" data-x="cp.usr.add">Add...</button><button class="btn" disabled>Remove</button><button class="btn" data-a="props" data-x="cp.usr.type">Properties</button></div><fieldset class="cp-fs"><legend>Password for ${h(u.sam || 'user')}</legend><p>To change the password, press Ctrl-Alt-Del and select Change Password.</p><button class="btn" disabled>Reset Password...</button></fieldset>`,
        m => { m.$('[data-a=add]').onclick = () => ACTS.acctadd(); m.$('[data-a=props]').onclick = () => ACTS.accttype(); }],
      ['adv', 'Advanced', 'cp.usr.netplwiz', () => `<fieldset class="cp-fs"><legend>Passwords</legend><p>You can manage the passwords you have stored on this computer.</p><button class="btn" data-a="pw" data-x="cp.a.cred">Manage Passwords</button></fieldset><fieldset class="cp-fs"><legend>Advanced user management</legend><p>Local Users and Groups can be used to perform advanced user management tasks.</p><button class="btn" data-a="lu" data-x="cp.usr.lusrmgr">Advanced</button></fieldset><fieldset class="cp-fs"><legend>Secure sign-in</legend><p>For added security, you can require users to press Ctrl+Alt+Delete before signing in.</p>${ck('np-cad', 'Require users to press Ctrl+Alt+Delete', false, 'cp.usr.cad', true)}</fieldset>`,
        m => { m.$('[data-a=pw]').onclick = () => { m.close(); open('cred:win'); }; m.$('[data-a=lu]').onclick = () => SPECIAL.lusrmgr(); }]
    ], 440);
  });
  SPECIAL.lusrmgr = () => { const c = host(); S.explain('cp.usr.lusrmgr', true); S.modal({ title: 'lusrmgr - [Local Users and Groups (Local)\\Groups]', width: 560, cls: 'cp-dlg', body: `<table class="cp-grid" data-x="cp.usr.localadmins"><tr><th>Name</th><th>Members</th></tr><tr><td>${S.ic('group', 16)} Administrators</td><td>BWAdmin, ${h(S.NETBIOS)}\\Domain Admins, ${h(S.NETBIOS)}\\IT Team</td></tr><tr><td>${S.ic('group', 16)} Remote Desktop Users</td><td>${X(c).rdp ? h(S.NETBIOS) + '\\IT Team' : ''}</td></tr><tr><td>${S.ic('group', 16)} Users</td><td>NT AUTHORITY\\Authenticated Users, ${h(S.NETBIOS)}\\Domain Users</td></tr><tr><td>${S.ic('group', 16)} Guests</td><td>Guest</td></tr></table><p class="muted">Read-only here. Who is in a PC's Administrators group is set for all PCs at once by Group Policy (Restricted Groups) or Intune.</p>`, buttons: [{ label: 'Close', primary: true }] }); };
  SPECIAL.resetdisk = () => say('Forgotten Password Wizard', 'A password reset disk only works for <b>local</b> accounts. This PC signs in with domain accounts, so the wizard has nothing to save.<br><br>A domain user who forgets their password calls the helpdesk (after an identity check) or uses self-service password reset.');
  SPECIAL.certs = () => { const c = host(), u = userAt(c); S.explain('cp.usr.certs', true); S.modal({ title: 'certmgr - [Certificates - Current User\\Personal\\Certificates]', width: 620, cls: 'cp-dlg', body: `<table class="cp-grid" data-x="cp.usr.certs"><tr><th>Issued To</th><th>Issued By</th><th>Expiry Date</th><th>Intended Purposes</th></tr><tr><td>${h(S.upn(u))}</td><td>MS-Organization-Access</td><td>${dateOnly(-200)}</td><td>Client Authentication</td></tr><tr><td>${h(u.display)}</td><td>Brightwave Issuing CA 1</td><td>${dateOnly(-310)}</td><td>Encrypting File System, Secure Email</td></tr></table><p class="muted">Certificates are identity cards for computers and users. The first one proves to Microsoft 365 that this device is registered; an <b>expired</b> certificate is a classic cause of Wi-Fi or VPN that stops working overnight.</p>`, buttons: [{ label: 'Close', primary: true }] }); };

  // ===========================================================================
  // SYSTEM — System Properties (sysdm.cpl). The figures match Settings › System › About.
  // ===========================================================================
  const SPEC = c => ({ model: S.isServer(c) ? 'PowerEdge R450' : 'Latitude 5440', cpu: '13th Gen Intel(R) Core(TM) i5-1345U   1.60 GHz', ram: '16.0 GB (15.7 GB usable)', type: '64-bit operating system, x64-based processor', build: S.osBuild(c).replace('10.0.', '') });
  DLG.sys = () => toSettings('system', 'about');        // Windows 11 shows "System" in the Settings app
  DLG.devmgr = () => toProg('devmgmt');
  SPECIAL.sysdm = tab => {
    const c = host(), x = X(c), pend = { rdp: x.rdp, nla: x.nla, ra: x.ra };
    S.explain('cp.sys.window', true);
    const save = () => {
      if (pend.rdp === x.rdp && pend.nla === x.nla && pend.ra === x.ra) return;
      admin('SystemPropertiesRemote', () => {
        const rdpCh = pend.rdp !== x.rdp; Object.assign(x, pend); if (rdpCh) delete x.fwApps['Remote Desktop'];
        changed(`Changed the remote settings of ${c.name}`, rdpCh ? (x.rdp ? '<p><b>Remote Desktop</b> is now allowed: an administrator can sign in to this PC from another computer with <code>mstsc</code> and gets their <b>own</b> session — the signed-in user is locked out while they work. Windows switched the matching firewall rule on as well (Domain and Private networks).</p><p>That is the difference from Quick Assist, where you and the user look at the same screen. Remote Desktop is for servers and unattended PCs; for helping a person, use Quick Assist.</p>' : '<p>Remote Desktop is off again and its firewall rule is disabled. The PC can still be managed with PowerShell remoting and Quick Assist.</p>') : '<p>Remote Assistance is the older invitation-based way of sharing a screen (msra.exe). Quick Assist has replaced it; leaving the box ticked does no harm.</p>');
      });
    };
    const m = tabsDlg('System Properties', [
      ['name', 'Computer Name', 'cp.sys.name', () => `<p>${pic('@ic:computer', 16)} Windows uses the following information to identify your computer on the network.</p><div class="cp-form"><label>Computer description:<input value="${h(c.desc || '')}" disabled></label></div>${kv([['Full computer name:', h(c.name) + '.' + h(S.DOMAIN), 'cp.sys.name'], ['Domain:', h(S.DOMAIN), 'cp.sys.domain']])}<div class="cp-rowb"><span>To use a wizard to join a domain or workgroup, click Network ID.</span><button class="btn" data-a="nid" data-x="cp.sys.netid">Network ID...</button></div><div class="cp-rowb"><span>To rename this computer or change its domain or workgroup, click Change.</span><button class="btn" data-a="chg" data-x="cp.sys.change">${SHIELD}Change...</button></div>`,
        api => { api.$('[data-a=nid]').onclick = () => say('Join a Domain or Workgroup', 'A wizard that asks "is this computer part of a business network?" and then does the same as the <b>Change…</b> button. Technicians use Change… directly.'); api.$('[data-a=chg]').onclick = () => domainDlg(); }],
      ['hw', 'Hardware', 'cp.sys.hardware', () => `<fieldset class="cp-fs"><legend>Device Manager</legend><div class="cp-rowb"><span>The Device Manager lists all the hardware devices installed on your computer. Use the Device Manager to change the properties of any device.</span><button class="btn" data-a="dm" data-x="cp.a.devmgr">Device Manager</button></div></fieldset><fieldset class="cp-fs"><legend>Device Installation Settings</legend><div class="cp-rowb"><span>Choose whether Windows downloads manufacturers' apps and custom icons available for your devices.</span><button class="btn" data-a="dis" data-x="cp.sys.devinst">Device Installation Settings</button></div></fieldset>`,
        api => { api.$('[data-a=dm]').onclick = () => { api.close(); toProg('devmgmt'); }; api.$('[data-a=dis]').onclick = () => say('Device installation settings', 'Do you want to automatically download manufacturers\' apps and custom icons available for your devices?<br><br>● Yes (recommended)<br>○ No (your device might not work as expected)<br><br><span class="muted">Left on Yes: Windows Update then delivers drivers for docks, printers and webcams by itself.</span>'); }],
      ['advanced', 'Advanced', 'cp.sys.advanced', () => `<p>You must be logged on as an Administrator to make most of these changes.</p><fieldset class="cp-fs"><legend>Performance</legend><div class="cp-rowb"><span>Visual effects, processor scheduling, memory usage and virtual memory</span><button class="btn" data-a="perf" data-x="cp.sys.perf">Settings...</button></div></fieldset><fieldset class="cp-fs"><legend>User Profiles</legend><div class="cp-rowb"><span>Desktop settings related to your sign-in</span><button class="btn" data-a="prof" data-x="cp.sys.profiles">Settings...</button></div></fieldset><fieldset class="cp-fs"><legend>Start-up and Recovery</legend><div class="cp-rowb"><span>System start-up, system failure and debugging information</span><button class="btn" data-a="start" data-x="cp.sys.startup">Settings...</button></div></fieldset><div class="cp-btns r"><button class="btn" data-a="env" data-x="cp.sys.env">Environment Variables...</button></div>`,
        api => { api.$('[data-a=perf]').onclick = perfDlg; api.$('[data-a=prof]').onclick = () => SPECIAL.profiles(); api.$('[data-a=start]').onclick = startupDlg; api.$('[data-a=env]').onclick = () => SPECIAL.env(); }],
      ['protection', 'System Protection', 'cp.sys.protection', () => `<p>Use system protection to undo unwanted system changes.</p><fieldset class="cp-fs"><legend>System Restore</legend><div class="cp-rowb"><span>You can undo system changes by reverting your computer to a previous restore point.</span><button class="btn" data-a="sr" data-x="cp.sys.restore">System Restore...</button></div></fieldset><fieldset class="cp-fs"><legend>Protection Settings</legend><table class="cp-grid" data-x="cp.sys.protection"><tr><th>Available Drives</th><th>Protection</th></tr><tr><td>${pic('bitlocker', 16)} Windows (C:) (System)</td><td>${x.sp ? 'On' : 'Off'}</td></tr></table><div class="cp-rowb"><span>Configure restore settings, manage disk space and delete restore points.</span><button class="btn" data-a="cfg" data-x="cp.sys.spconfig">Configure...</button></div><div class="cp-rowb"><span>Create a restore point right now for the drives that have system protection turned on.</span><button class="btn" data-a="mk" data-x="cp.sys.spcreate" ${x.sp ? '' : 'disabled'}>Create...</button></div></fieldset>`,
        (api, redraw) => { api.$('[data-a=sr]').onclick = () => SPECIAL.rstrui(); api.$('[data-a=cfg]').onclick = () => admin('System Protection', () => S.modal({ title: 'System Protection for Windows (C:)', width: 420, cls: 'cp-dlg', body: `<fieldset class="cp-fs"><legend>Restore Settings</legend><p>By enabling system protection, you can undo undesired changes by reverting your computer to a previous point in time.</p>${rd('sp', '1', 'Turn on system protection', x.sp, 'cp.sys.spconfig')}${rd('sp', '0', 'Disable system protection', !x.sp, 'cp.sys.spconfig')}</fieldset><fieldset class="cp-fs"><legend>Disk Space Usage</legend><p>Current Usage: ${x.sp ? '3.12 GB' : '0 bytes'}</p>${slider('sp-max', 1, 20, 5, 'Min', 'Max Usage: 5% (11.9 GB)', 'cp.sys.spconfig')}</fieldset>`, buttons: [{ label: 'OK', primary: true, onClick: a => { const on = a.$('input[name=sp]:checked').value === '1'; if (on === x.sp) return; x.sp = on; if (!on) x.rps = []; changed(`Turned system protection ${on ? 'on' : 'off'} on ${c.name}`, on ? '<p>Windows now saves a <b>restore point</b> — a snapshot of system files, drivers and the registry — before updates and driver installs. Documents are not included.</p>' : '<p>System protection is off and the existing restore points were deleted. That frees a few gigabytes and removes the easiest way back after a bad driver or update.</p>'); redraw(); } }, { label: 'Cancel' }] }));
          api.$('[data-a=mk]').onclick = () => admin('System Protection', () => S.modal({ title: 'System Protection', width: 400, cls: 'cp-dlg', body: `<h3 class="cp-th">Create a restore point</h3><p>Type a description to help you identify the restore point. The current date and time are added automatically.</p><div class="cp-form wide"><label><input id="rp-n" maxlength="60" placeholder="Before installing the scanner driver"></label></div>`, buttons: [{ label: 'Create', primary: true, x: 'cp.sys.spcreate', onClick: a => { const n = a.$('#rp-n').value.trim().slice(0, 60); if (!n) return false; progress('System Protection', 'Creating a restore point…', 1500, () => { x.rps.unshift([n, new Date().toISOString()]); changed(`Created the restore point "${n}" on ${c.name}`, '<p>A restore point before a risky change (a driver, an old program, a registry edit) costs ten seconds and gives you a way back that does not involve reinstalling Windows.</p>'); say('System Protection', 'The restore point was created successfully.'); }); } }, { label: 'Cancel' }] })); }],
      ['remote', 'Remote', 'cp.sys.remote', () => `<fieldset class="cp-fs"><legend>Remote Assistance</legend>${ck('sr-ra', 'Allow Remote Assistance connections to this computer', pend.ra, 'cp.sys.ra')}</fieldset><fieldset class="cp-fs"><legend>Remote Desktop</legend><p>Choose an option, and then specify who can connect.</p>${rd('sr-rdp', '0', "Don't allow remote connections to this computer", !pend.rdp, 'cp.sys.rdp')}${rd('sr-rdp', '1', 'Allow remote connections to this computer', pend.rdp, 'cp.sys.rdp')}<div class="cp-ind">${ck('sr-nla', 'Allow connections only from computers running Remote Desktop with Network Level Authentication (recommended)', pend.nla, 'cp.sys.nla', !pend.rdp)}</div>${pend.rdp && x.rdp && !fwRule(c, 'Remote Desktop')[0] ? '<p class="bad">Remote Desktop is allowed here but its firewall rule is switched off, so connections will be refused.</p>' : ''}<div class="cp-btns r"><button class="btn" data-a="su" data-x="cp.sys.rdpusers" ${pend.rdp ? '' : 'disabled'}>Select Users...</button></div></fieldset>`,
        (api, redraw) => { api.$('#sr-ra').onchange = e => pend.ra = e.target.checked; api.$('#sr-nla').onchange = e => pend.nla = e.target.checked; api.$$('input[name=sr-rdp]').forEach(r => r.onchange = () => { pend.rdp = r.value === '1'; redraw(); }); api.$('[data-a=su]').onclick = () => say('Remote Desktop Users', `The users listed below can connect to this computer, and any members of the Administrators group can connect even if they are not listed.<br><br><div class="cp-list plain"><label>${h(S.NETBIOS)}\\IT Team</label></div><br><span class="muted">${h(userAt(c).display)} already has access.</span>`); }]
    ], 440, tab, [{ label: 'OK', primary: true, x: 'cp.sys.window', onClick: save }, { label: 'Cancel' }]);
    return m;
  };
  function domainDlg() {
    admin('Computer Name/Domain Changes', () => {
      const c = host(), via = S.hostVia(APP), T = 'Computer Name/Domain Changes';
      S.explain('cp.sys.change', true);
      S.modal({ title: T, width: 380, cls: 'cp-dlg', body: `<p>You can change the name and the membership of this computer. Changes might affect access to network resources.</p><div class="cp-form wide"><label>Computer name:<input id="dn-n" value="${h(c.name)}" maxlength="15" spellcheck="false"></label></div><p>Full computer name:<br>${h(c.name)}.${h(S.DOMAIN)}</p><fieldset class="cp-fs"><legend>Member of</legend>${rd('dn-m', 'd', 'Domain:', true, 'cp.sys.domain')}<div class="cp-ipf wide"><label><input id="dn-d" value="${h(S.DOMAIN)}" spellcheck="false"></label></div>${rd('dn-m', 'w', 'Workgroup:', false, 'cp.sys.workgroup')}<div class="cp-ipf wide"><label><input value="" disabled></label></div></fieldset>`,
        buttons: [{ label: 'OK', primary: true, x: 'cp.sys.change', onClick: api => {
          const n = api.$('#dn-n').value.trim(), wg = api.$('input[name=dn-m]:checked').value === 'w', d = api.$('#dn-d').value.trim().toLowerCase();
          if (wg) { say(T, `Leaving the domain turns ${h(c.name)} into a stand-alone PC: nobody can sign in with a company account any more, only with a local one. The simulator did not do it.<br><br>For a broken trust relationship you do not need to leave and rejoin: keep <b>Domain</b> selected and press OK, or run <code>Test-ComputerSecureChannel -Repair</code>.`, '⚠️'); return false; }
          if (n.toUpperCase() !== c.name.toUpperCase()) { say(T, `Computer names follow Brightwave's naming scheme and are also the name of the computer account in Active Directory, the device in Intune and the label on the laptop. Renaming one PC by hand breaks that link, so the simulator keeps <b>${h(c.name)}</b>.`, '⚠️'); return false; }
          if (d !== S.DOMAIN) { say(T, `An Active Directory Domain Controller (AD DC) for the domain "${h(d)}" could not be contacted.<br><br>Ensure that the domain name is typed correctly.`, '⛔'); return false; }
          if (!c.trustBroken) { say(T, `${h(c.name)} is already a healthy member of <b>${h(S.DOMAIN)}</b>. Nothing was changed.`); return; }
          if (via === 'qa') { say(T, 'Rejoining the domain needs a sign-in with a <b>local</b> administrator and a restart — and during both, Quick Assist is disconnected. Do this at the PC, or repair the trust from PowerShell instead: <code>Test-ComputerSecureChannel -Repair</code>.', '⚠️'); return false; }
          S.confirm(T, `Rejoin <b>${h(c.name)}</b> to the domain <b>${h(S.DOMAIN)}</b>?<br><br>You will be asked for an account with permission to join computers, and the PC must restart.`, () => { S.act.resetComputer(c); changed(`Rejoined ${c.name} to the domain`, '<p>Every domain computer has its own account and password in Active Directory, which the PC changes by itself every 30 days. When the two copies stop matching — after a restore from an old image, or months switched off — users see <b>"The trust relationship between this workstation and the primary domain failed"</b>.</p><p>Rejoining writes a new password on both sides. The quicker way, without a restart, is <code>Test-ComputerSecureChannel -Repair</code>.</p>'); say(T, `Welcome to the ${h(S.DOMAIN)} domain.<br><br>You must restart your computer to apply these changes.`); });
        } }, { label: 'Cancel' }] });
    });
  }
  function perfDlg() {
    tabsDlg('Performance Options', [
      ['fx', 'Visual Effects', 'cp.sys.perf', () => `<p>Select the settings you want to use for the appearance and performance of Windows on this computer.</p>${rd('pf', 'a', 'Let Windows choose what\'s best for my computer', true, 'cp.sys.perf')}${rd('pf', 'b', 'Adjust for best appearance', false, 'cp.sys.perf')}${rd('pf', 'c', 'Adjust for best performance', false, 'cp.sys.perf')}${rd('pf', 'd', 'Custom:', false, 'cp.sys.perf')}<div class="cp-list plain">${['Animate controls and elements inside windows', 'Animate windows when minimising and maximising', 'Show shadows under windows', 'Show thumbnails instead of icons', 'Show window contents while dragging', 'Smooth edges of screen fonts'].map(t => `<label><input type="checkbox" checked> ${t}</label>`).join('')}</div>`],
      ['adv', 'Advanced', 'cp.sys.pagefile', () => `<fieldset class="cp-fs"><legend>Processor scheduling</legend><p>Adjust for best performance of:</p>${rd('ps', 'p', 'Programs', !S.isServer(host()))}${rd('ps', 'b', 'Background services', S.isServer(host()))}</fieldset><fieldset class="cp-fs" data-x="cp.sys.pagefile"><legend>Virtual memory</legend><p>A paging file is an area on the hard disk that Windows uses as if it were RAM.</p><div class="cp-rowb"><span>Total paging file size for all drives: &nbsp; 2432 MB</span><button class="btn" data-a="vm" data-x="cp.sys.pagefile">Change...</button></div></fieldset>`, api => { api.$('[data-a=vm]').onclick = () => say('Virtual Memory', '☑ Automatically manage paging file size for all drives<br><br><b>C:</b> &nbsp; System managed<br>Recommended: 2905 MB &nbsp;·&nbsp; Currently allocated: 2432 MB<br><br><span class="muted">Leave this on automatic. "Set the page file by hand to make the PC faster" is internet folklore; a PC that runs out of memory needs fewer programs open or more RAM.</span>'); }],
      ['dep', 'Data Execution Prevention', 'cp.sys.dep', () => `<p>Data Execution Prevention (DEP) helps protect against damage from viruses and other security threats.</p>${rd('dep', 'a', 'Turn on DEP for essential Windows programs and services only', true)}${rd('dep', 'b', 'Turn on DEP for all programs and services except those I select:', false)}<p class="muted">Your computer's processor supports hardware-based DEP.</p>`]
    ], 400);
  }
  function startupDlg() {
    const c = host();
    S.modal({ title: 'Start-up and Recovery', width: 420, cls: 'cp-dlg', body: `<fieldset class="cp-fs"><legend>System start-up</legend><div class="cp-form wide"><label>Default operating system:<select><option>${h(c.os)}</option></select></label></div>${ck('st1', 'Time to display list of operating systems: 30 seconds', true)}</fieldset><fieldset class="cp-fs" data-x="cp.sys.startup"><legend>System failure</legend>${ck('st2', 'Write an event to the system log', true, 'cp.sys.startup')}${ck('st3', 'Automatically restart', true, 'cp.sys.autorestart')}<div class="cp-form wide"><label>Write debugging information:<select>${opt(['(none)', 'Small memory dump (256 KB)', 'Kernel memory dump', 'Complete memory dump', 'Automatic memory dump'], 'Automatic memory dump')}</select></label><label>Dump file:<input value="%SystemRoot%\\MEMORY.DMP" disabled></label></div>${ck('st4', 'Overwrite any existing file', true)}</fieldset>`, buttons: [{ label: 'OK', primary: true }, { label: 'Cancel' }] });
  }
  SPECIAL.profiles = () => {
    const c = host(), u = userAt(c), x = X(c), old = !S.isServer(c) && c.id !== S.MYPC && hash(c.id) % 2 === 0;
    const L = [[S.NETBIOS + '\\' + (u.sam || 'user'), '2.94 GB', 'Local', 'Local', 0, 0]].concat(old ? [['Account Unknown', '11.4 GB', 'Local', 'Local', 212, 'old']] : []).concat([['Default Profile', '3.91 MB', 'Local', 'Local', 400, 'def']]).filter(p => !x.userProfGone.includes(p[5]));
    let sel = 0;
    S.explain('cp.sys.profiles', true);
    const m = S.modal({ title: 'User Profiles', width: 520, cls: 'cp-dlg', body: `<p>${S.ic('user', 16)} User profiles store settings for your desktop and other information related to your user account.</p><p>Profiles stored on this computer:</p><div class="cp-q" data-x="cp.sys.profiles"></div><div class="cp-btns r"><button class="btn" disabled>Change Type</button><button class="btn" data-a="del" data-x="cp.sys.profdel">${SHIELD}Delete</button><button class="btn" disabled>Copy To</button></div>`, buttons: [{ label: 'OK', primary: true }, { label: 'Cancel' }] });
    const dr = () => { m.$('.cp-q').innerHTML = `<table class="cp-grid cp-rows"><tr><th>Name</th><th>Size</th><th>Type</th><th>Status</th><th>Modified</th></tr>${L.map((p, i) => `<tr class="${i === sel ? 'sel' : ''}" data-i="${i}" data-x="${p[5] === 'old' ? 'cp.sys.profold' : 'cp.sys.profiles'}"><td>${h(p[0])}</td><td>${p[1]}</td><td>${p[2]}</td><td>${p[3]}</td><td>${dateOnly(p[4])}</td></tr>`).join('')}</table>`; m.$$('tr[data-i]').forEach(r => r.onclick = () => { sel = +r.dataset.i; dr(); }); };
    dr();
    m.$('[data-a=del]').onclick = () => {
      const p = L[sel]; if (!p) return;
      if (p[5] === 0) return say('User Profiles', 'The profile of the user who is signed in cannot be deleted: its files are in use. Sign that user out, sign in as an administrator, and try again.', '⚠️');
      if (p[5] === 'def') return say('User Profiles', 'The Default Profile is the template that every new user\'s profile is copied from. Windows does not let you delete it.', '⚠️');
      admin('User Profiles', () => S.confirm('Confirm Delete', `Are you sure you want to delete the profile of <b>${h(p[0])}</b>?`, () => { x.userProfGone.push(p[5]); L.splice(sel, 1); sel = 0; dr(); changed(`Deleted an old user profile from ${c.name}`, '<p><b>Account Unknown</b> is the profile of somebody whose account no longer exists: a leaver who once used this PC. Their documents, Outlook cache and Teams data were still occupying 11 GB.</p><p>Deleting a profile <b>here</b> removes the folder under <code>C:\\Users</code> and its registry entry together. Deleting only the folder in File Explorer leaves the registry half behind, and the next sign-in of that user gets a temporary profile.</p>'); }));
    };
  };
  SPECIAL.env = () => {
    const c = host(), u = userAt(c), x = X(c); let sel = null;
    S.explain('cp.sys.env', true);
    const sys = [['ComSpec', 'C:\\Windows\\system32\\cmd.exe'], ['NUMBER_OF_PROCESSORS', '12'], ['OS', 'Windows_NT'], ['Path', 'C:\\Windows\\system32;C:\\Windows;C:\\Windows\\System32\\Wbem;C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\;…'], ['PATHEXT', '.COM;.EXE;.BAT;.CMD;.VBS;.JS;.MSC'], ['PROCESSOR_ARCHITECTURE', 'AMD64'], ['TEMP', 'C:\\Windows\\TEMP'], ['windir', 'C:\\Windows']];
    const m = S.modal({ title: 'Environment Variables', width: 560, cls: 'cp-dlg', body: `<fieldset class="cp-fs" data-x="cp.env.user"><legend>User variables for ${h(u.sam || 'user')}</legend><div class="cp-q" id="ev-u"></div><div class="cp-btns r"><button class="btn" data-a="new" data-x="cp.env.new">New...</button><button class="btn" data-a="edit" data-x="cp.env.new">Edit...</button><button class="btn" data-a="del" data-x="cp.env.new">Delete</button></div></fieldset><fieldset class="cp-fs" data-x="cp.env.system"><legend>System variables</legend><div class="cp-q"><table class="cp-grid"><tr><th>Variable</th><th>Value</th></tr>${sys.map(v => `<tr data-x="${v[0] === 'Path' ? 'cp.env.path' : 'cp.env.system'}"><td>${v[0]}</td><td>${h(v[1])}</td></tr>`).join('')}</table></div><div class="cp-btns r"><button class="btn" data-a="snew" data-x="cp.env.system">${SHIELD}New...</button><button class="btn" data-a="snew" data-x="cp.env.system">${SHIELD}Edit...</button></div></fieldset>`, buttons: [{ label: 'OK', primary: true }, { label: 'Cancel' }] });
    const fixed = [['OneDrive', 'C:\\Users\\' + (u.sam || 'user') + '\\OneDrive - ' + S.COMPANY], ['Path', 'C:\\Users\\' + (u.sam || 'user') + '\\AppData\\Local\\Microsoft\\WindowsApps;']];
    const dr = () => { const L = fixed.concat(Object.keys(x.env).map(k => [k, x.env[k], 1])); m.$('#ev-u').innerHTML = `<table class="cp-grid cp-rows"><tr><th>Variable</th><th>Value</th></tr>${L.map(v => `<tr class="${sel === v[0] ? 'sel' : ''}" data-k="${h(v[0])}" data-x="${v[0] === 'Path' ? 'cp.env.path' : 'cp.env.user'}"><td>${h(v[0])}</td><td>${h(v[1])}</td></tr>`).join('')}</table>`; m.$$('tr[data-k]').forEach(r => r.onclick = () => { sel = r.dataset.k; dr(); }); };
    dr();
    const edit = k => S.modal({ title: k ? 'Edit User Variable' : 'New User Variable', width: 460, cls: 'cp-dlg', body: `<div class="cp-form wide"><label>Variable name:<input id="ev-n" value="${h(k || '')}" maxlength="40" ${k ? 'disabled' : ''} spellcheck="false"></label><label>Variable value:<input id="ev-v" value="${h(k ? x.env[k] : '')}" maxlength="200" spellcheck="false"></label></div>`, buttons: [{ label: 'OK', primary: true, x: 'cp.env.new', onClick: a => { const n = (k || a.$('#ev-n').value.trim()).slice(0, 40), v = a.$('#ev-v').value.trim().slice(0, 200); if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(n)) { say('Environment Variables', 'A variable name may contain letters, digits and underscores only.', '⚠️'); return false; } x.env[n] = v; S.save(); sel = n; dr(); S.did(`Set the user variable ${n} on ${c.name}`, '<p>Environment variables are named values that every program can read: <code>%TEMP%</code>, <code>%USERPROFILE%</code>, <code>%PATH%</code>. A <b>user</b> variable applies to this user only and needs no admin rights; programs see the change when they are next started.</p>'); } }, { label: 'Cancel' }] });
    m.$('[data-a=new]').onclick = () => edit(null);
    m.$('[data-a=edit]').onclick = () => sel in x.env ? edit(sel) : say('Environment Variables', sel ? `<b>${h(sel)}</b> is maintained by Windows or OneDrive. Editing it by hand is how "nothing starts any more" tickets are made, so the simulator leaves it alone.` : 'Select a variable first.');
    m.$('[data-a=del]').onclick = () => { if (!(sel in x.env)) return say('Environment Variables', sel ? `<b>${h(sel)}</b> is needed by Windows.` : 'Select a variable first.'); delete x.env[sel]; S.save(); sel = null; dr(); };
    m.$$('[data-a=snew]').forEach(b => b.onclick = () => admin('Environment Variables', () => say('Environment Variables', 'System variables apply to <b>every</b> user and service on the PC. The one that matters in support is <b>Path</b>: the list of folders Windows searches when you type a command. "<i>\'python\' is not recognised as an internal or external command</i>" means the program\'s folder is missing from Path.<br><br>Software installers add their own entries; at Brightwave nobody edits the system Path by hand.')));
  };
  SPECIAL.rstrui = () => admin('System Restore', () => {
    const c = host(), x = X(c);
    if (!x.sp) return say('System Restore', 'System protection is turned off on this drive, so no restore points exist.<br><br>To turn it on, open System Protection and press Configure.', '⚠️');
    const L = x.rps.map(r => [S.fmtDate(r[1]), r[0], 'Manual']).concat([[daysAgo(3), 'Windows Modules Installer', 'Install'], [daysAgo(11), 'Automatic Restore Point', 'System']]);
    S.explain('cp.sys.restore', true);
    S.modal({ title: 'System Restore', width: 560, cls: 'cp-dlg', body: `<h3 class="cp-th">Restore your computer to the state it was in before the selected event</h3><table class="cp-grid cp-rows" data-x="cp.sys.restore"><tr><th>Date and Time</th><th>Description</th><th>Type</th></tr>${L.map((r, i) => `<tr class="${i ? '' : 'sel'}"><td>${h(r[0])}</td><td>${h(r[1])}</td><td>${r[2]}</td></tr>`).join('')}</table><p class="muted">System Restore does not affect any of your documents, pictures or other personal data. Recently installed programs and drivers might be uninstalled.</p>`,
      buttons: [{ label: 'Next >', primary: true, x: 'cp.sys.restore', onClick: () => { say('System Restore', `Once started, System Restore cannot be interrupted, and ${h(c.name)} restarts — about 20 minutes during which the user cannot work.<div class="simtip">Simulator: the restore was not started, so the state of this PC stays as you see it in the other tools. In a real case you would first write down which program or driver was installed just before the trouble began, then agree the downtime with the user.</div>`, '⚠️'); } }, { label: 'Cancel' }] });
  });
  SPECIAL.msinfo = () => {
    const c = host(), s = SPEC(c), p = S.pcx(c.id);
    S.explain('cp.sys.msinfo', true);
    S.modal({ title: 'System Information', width: 600, cls: 'cp-dlg', body: `<table class="cp-grid" data-x="cp.sys.msinfo"><tr><th>Item</th><th>Value</th></tr>${[['OS Name', 'Microsoft ' + c.os], ['Version', S.osBuild(c) + ' Build ' + s.build.split('.')[0]], ['System Name', c.name], ['System Manufacturer', 'Dell Inc.'], ['System Model', s.model], ['System Type', 'x64-based PC'], ['Processor', s.cpu + ', 10 Core(s), 12 Logical Processor(s)'], ['BIOS Version/Date', 'Dell Inc. 1.18.0, 12/08/2024'], ['BIOS Mode', 'UEFI'], ['Secure Boot State', 'On'], ['Installed Physical Memory (RAM)', '16.0 GB'], ['Total Physical Memory', '15.7 GB'], ['Windows Directory', 'C:\\Windows'], ['Boot Device', '\\Device\\HarddiskVolume1'], ['User Name', S.NETBIOS + '\\' + (userAt(c).sam || '')], ['Time Zone', 'GMT Standard Time'], ['Device Encryption Support', p.bitlocker ? 'Meets prerequisites' : 'Reasons for failed automatic device encryption: Un-allowed DMA capable bus/device(s) detected']].map(r => `<tr><td>${r[0]}</td><td>${h(r[1])}</td></tr>`).join('')}</table>`, buttons: [{ label: 'Close', primary: true }] });
  };
  SPECIAL.msra = () => say('Windows Remote Assistance', '<b>Do you want to ask for or offer help?</b><br><br>→ Invite someone you trust to help you<br>→ Help someone who has invited you<br><br><span class="muted">Remote Assistance (msra.exe) is the predecessor of <b>Quick Assist</b>. It works with invitation files and needs a direct network path between the two PCs. At Brightwave, use Quick Assist: it works from anywhere and asks the user for permission on screen.</span>');
  SPECIAL.display = () => toSettings('system');
  SPECIAL.wu = () => toSettings('update');

  // ===========================================================================
  // POWER OPTIONS (powercfg.cpl)
  // ===========================================================================
  const PLANS = [['bal', 'Balanced (recommended)', 'Automatically balances performance with energy consumption on capable hardware.'], ['save', 'Power saver', "Saves energy by reducing your computer's performance where possible."], ['high', 'High performance', 'Favours performance, but may use more energy.']];
  const TIMES = ['1 minute', '2 minutes', '5 minutes', '10 minutes', '15 minutes', '30 minutes', '1 hour', '2 hours', 'Never'], BTN = ['Do nothing', 'Sleep', 'Hibernate', 'Shut down'];
  PG.power = (c, sub) => {
    const x = X(c), pw = x.power, lap = laptop(c);
    const side = lnk('Choose what the power buttons do', 'power:buttons', 'cp.pw.buttons') + (lap ? lnk('Choose what closing the lid does', 'power:buttons', 'cp.pw.lid') : '') + `<button class="cp-lnk" data-act="pwcreate" data-x="cp.pw.create">Create a power plan</button>` + lnk('Choose when to turn off the display', 'power:plan', 'cp.pw.display') + lnk('Change when the computer sleeps', 'power:plan', 'cp.pw.sleep');
    if (sub === 'buttons') {
      const ed = V.pwEdit === c.id;
      return `<div class="cp-full"><div class="cp-main" data-scroll="cpmain"><h2 class="cp-h">Define power buttons and turn on password protection</h2><p>Choose the power settings that you want for your computer. The changes that you make to the settings on this page apply to all of your power plans.</p>${ed ? '' : `<p>${alnk('Change settings that are currently unavailable', 'pwunlock', 'cp.pw.unlock')}</p>`}
        <div class="cp-sec">Power and sleep buttons${lap ? ' and lid' : ''} settings</div><div class="cp-form"><label data-x="cp.pw.buttons">When I press the power button:<select id="pw-btn">${opt(BTN, pw.btn)}</select></label>${lap ? `<label data-x="cp.pw.lid">When I close the lid:<select id="pw-lid">${opt(BTN, pw.lid)}</select></label>` : ''}</div>
        <div class="cp-sec">Shut-down settings</div>${ck('pw-fast', '<b>Turn on fast start-up (recommended)</b><br><span class="muted">This helps start your PC faster after shut-down. Restart isn\'t affected.</span>', pw.fast, 'cp.pw.fast', !ed)}${ck('pw-sl', '<b>Sleep</b><br><span class="muted">Show in Power menu.</span>', true, 'cp.pw.menu', !ed)}${ck('pw-hib', '<b>Hibernate</b><br><span class="muted">Show in Power menu.</span>', false, 'cp.pw.menu', !ed)}${ck('pw-lock', '<b>Lock</b><br><span class="muted">Show in account picture menu.</span>', true, 'cp.pw.menu', !ed)}</div>
        <div class="cp-foot"><button class="btn primary" data-act="pwsave" data-x="cp.pw.save">Save changes</button><button class="btn" data-act="go" data-id="power">Cancel</button></div></div>`;
    }
    if (sub === 'plan') return `<div class="cp-full"><div class="cp-main" data-scroll="cpmain"><h2 class="cp-h">Change settings for the plan: ${PLANS.find(p => p[0] === pw.plan)[1].replace(' (recommended)', '')}</h2><p>Choose the sleep and display settings that you want your computer to use.</p><div class="cp-form"><label data-x="cp.pw.display">${pic('look', 16)} Turn off the display:<select id="pw-disp">${opt(TIMES, pw.disp)}</select></label><label data-x="cp.pw.sleep">${pic('power', 16)} Put the computer to sleep:<select id="pw-sleep">${opt(TIMES, pw.sleep)}</select></label></div><p><button class="cp-lnk" data-act="pwadv" data-x="cp.pw.advanced">Change advanced power settings</button></p><p><button class="cp-lnk" data-act="pwdef" data-x="cp.pw.defaults">Restore default settings for this plan</button></p></div><div class="cp-foot"><button class="btn primary" data-act="pwplansave" data-x="cp.pw.save">Save changes</button><button class="btn" data-act="go" data-id="power">Cancel</button></div></div>`;
    return page(side, `<h2 class="cp-h">Choose or customise a power plan</h2><p>A power plan is a collection of hardware and system settings (like display brightness, sleep, etc.) that manages how your computer uses power.</p>
      <div class="cp-sec">Plans shown on the battery meter</div>${PLANS.slice(0, 2).map(p => planRow(p, pw)).join('')}<div class="cp-sec">Hide additional plans</div>${planRow(PLANS[2], pw)}`,
      lnk('Windows Mobility Center', 'mobility', 'cp.a.mobility') + lnk('User Accounts', 'users', 'cp.a.users'));
  };
  const planRow = (p, pw) => `<div class="cp-plan" data-x="cp.pw.plan.${p[0]}"><label class="ck"><input type="radio" name="plan" data-plan="${p[0]}" ${pw.plan === p[0] ? 'checked' : ''}><span><b>${p[1]}</b><br><span class="muted">${p[2]}</span></span></label>${lnk('Change plan settings', 'power:plan', 'cp.pw.plansettings')}</div>`;
  ACTS.pwcreate = () => say('Create a Power Plan', 'Start with an existing plan and give it a name: you would get a fourth plan with your own display and sleep times.<br><br><span class="muted">Not needed at Brightwave: power settings for laptops come from Intune so that every device locks and sleeps the same way.</span>');
  ACTS.pwunlock = () => admin('Power Options', () => { V.pwEdit = host().id; draw(); });
  ACTS.pwsave = () => {
    const c = host(), x = X(c), pw = x.power, r = $('.cp-full'), q = id => r.querySelector('#' + id), was = JSON.stringify(pw);
    pw.btn = q('pw-btn').value; if (q('pw-lid')) pw.lid = q('pw-lid').value; const fastWas = pw.fast; pw.fast = q('pw-fast').checked;
    if (JSON.stringify(pw) === was) return go('power');
    changed(`Changed the power button settings on ${c.name}`, fastWas !== pw.fast ? (pw.fast ? '<p><b>Fast start-up</b> is on again: "Shut down" saves the Windows kernel to disk and reloads it at the next start. Faster by a few seconds on old disks, barely noticeable on an SSD.</p>' : '<p>You turned <b>fast start-up off</b>. From now on "Shut down" really shuts Windows down, and the next start is a clean one.</p><p>With it on, a PC that is shut down every evening can show an up time of weeks, and problems that "a restart would fix" stay. It also gets in the way of Wake-on-LAN, dual boot and some updates. Many IT departments switch it off for all PCs.</p>') : '<p>These choices apply to every power plan. A laptop lid set to "Do nothing" keeps running in the bag — hot laptop, empty battery — so leave the lid on Sleep.</p>');
    go('power');
  };
  ACTS.pwplansave = () => { const c = host(), pw = X(c).power, r = $('.cp-full'), d = r.querySelector('#pw-disp').value, s = r.querySelector('#pw-sleep').value; if (d === pw.disp && s === pw.sleep) return go('power'); pw.disp = d; pw.sleep = s; changed(`Changed the sleep settings on ${c.name}`, `<p>The display now turns off after <b>${d.toLowerCase()}</b> and the PC sleeps after <b>${s.toLowerCase()}</b>.</p><p>"Never" is the right setting for a PC that must stay reachable (a meeting-room PC, a machine you manage remotely at night) and the wrong one for a laptop on battery.</p>`); go('power'); };
  ACTS.pwdef = () => { const c = host(), pw = X(c).power; pw.disp = '10 minutes'; pw.sleep = '30 minutes'; changed(`Restored the default power plan settings on ${c.name}`, '<p>Display off after 10 minutes, sleep after 30: the values Brightwave ships its PCs with.</p>'); };
  ACTS.pwadv = () => S.modal({ title: 'Power Options', width: 400, cls: 'cp-dlg', body: `<div class="tabs"><button class="on" data-x="cp.pw.advanced">Advanced settings</button></div><div class="tabpane"><p>Select the power plan that you want to customise, and then choose settings that reflect how you want your computer to manage power.</p><div class="cp-tree" data-x="cp.pw.advanced">${['Hard disk › Turn off hard disk after: 20 minutes', 'Wireless Adapter Settings › Power Saving Mode: Maximum Performance', 'Sleep › Allow hybrid sleep: Off', 'Sleep › Allow wake timers: Important Wake Timers Only', 'USB settings › USB selective suspend setting: Enabled', 'Power buttons and lid › Lid close action: Sleep', 'PCI Express › Link State Power Management: Moderate power savings', 'Processor power management › Maximum processor state: 100%', 'Display › Turn off display after: ' + X(host()).power.disp, 'Battery › Critical battery action: Hibernate'].map(t => `<div><i class="tw"></i><span>${t}</span></div>`).join('')}</div><p class="muted">"USB selective suspend" is the entry to remember: when a USB headset or dock keeps disconnecting, disabling it here is a standard test.</p></div>`, buttons: [{ label: 'OK', primary: true }, { label: 'Cancel' }] });

  // ===========================================================================
  // DATE AND TIME (timedate.cpl) · REGION (intl.cpl)
  // ===========================================================================
  const ZONES = ['(UTC-08:00) Pacific Time (US & Canada)', '(UTC-05:00) Eastern Time (US & Canada)', '(UTC+00:00) Dublin, Edinburgh, Lisbon, London', '(UTC+01:00) Amsterdam, Berlin, Bern, Rome, Stockholm, Vienna', '(UTC+01:00) Brussels, Copenhagen, Madrid, Paris', '(UTC+02:00) Athens, Bucharest', '(UTC+04:00) Abu Dhabi, Muscat', '(UTC+05:30) Chennai, Kolkata, Mumbai, New Delhi', '(UTC+08:00) Beijing, Chongqing, Hong Kong, Urumqi', '(UTC+10:00) Canberra, Melbourne, Sydney'];
  const syncText = c => { const p = S.pcx(c.id); return p.timeSync ? S.fmtDate(p.timeSync) : 'today 06:02'; };
  DLG.datetime = sub => {
    const c = host(), x = X(c), now = new Date();
    tabsDlg('Date and Time', [
      ['dt', 'Date and Time', 'cp.dt.tab', () => `<div class="cp-clock" data-x="cp.dt.tab">${pic('clock', 56)}<div>Date:<br><b>${now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</b><br><br>Time:<br><b>${now.toLocaleTimeString('en-GB')}</b></div></div><div class="cp-btns r"><button class="btn" data-a="set" data-x="cp.dt.change">${SHIELD}Change date and time...</button></div><fieldset class="cp-fs" data-x="cp.dt.zone"><legend>Time zone</legend><p>${h(x.tz)}</p><div class="cp-btns r"><button class="btn" data-a="tz" data-x="cp.dt.zone">Change time zone...</button></div><p class="muted">Daylight Saving Time adjusts the clock automatically.</p></fieldset>`,
        (api, redraw) => {
          api.$('[data-a=set]').onclick = () => admin('Date and Time', () => say('Date and Time Settings', `The clock of a domain PC is not set by hand: ${h(c.name)} takes its time from the domain controller, and the domain controller from an internet time source.<br><br>If the clock is wrong, find out why the <b>synchronisation</b> fails (Internet Time tab, or <code>w32tm /resync</code>). A clock more than <b>5 minutes</b> off makes Kerberos refuse the sign-in — "the password is right but I cannot log on".`, '⚠️'));
          api.$('[data-a=tz]').onclick = () => S.modal({ title: 'Time Zone Settings', width: 460, cls: 'cp-dlg', body: `<p>Set the time zone:</p><div class="cp-form wide"><label>Time zone:<select id="tz-s">${opt(ZONES, x.tz)}</select></label></div>${ck('tz-dst', 'Automatically adjust clock for Daylight Saving Time', true, 'cp.dt.zone')}`, buttons: [{ label: 'OK', primary: true, x: 'cp.dt.zone', onClick: a => { const z = a.$('#tz-s').value; if (z === x.tz || !ZONES.includes(z)) return; x.tz = z; changed(`Changed the time zone of ${c.name}`, '<p>The time zone only changes how the time is <b>displayed</b>. Underneath, every Windows PC keeps UTC, which is why a wrong time zone does not break sign-in — but it does shift every meeting in Outlook by the difference.</p><p>"All my meetings are an hour out" after a business trip or the clock change is a time-zone ticket, not a calendar ticket.</p>'); redraw(); } }, { label: 'Cancel' }] });
        }],
      ['clocks', 'Additional Clocks', 'cp.dt.clocks', () => `<p>Additional clocks can display the time in other time zones. You can view them by clicking on or hovering over the taskbar clock.</p>${ck('ac1', 'Show this clock', false, 'cp.dt.clocks')}<div class="cp-form wide"><label>Select time zone:<select disabled>${opt(ZONES, ZONES[1])}</select></label><label>Enter display name:<input value="Clock 1" disabled></label></div>${ck('ac2', 'Show this clock', false, 'cp.dt.clocks')}<div class="cp-form wide"><label>Select time zone:<select disabled>${opt(ZONES, ZONES[8])}</select></label><label>Enter display name:<input value="Clock 2" disabled></label></div>`],
      ['inet', 'Internet Time', 'cp.dt.inet', () => `<p data-x="cp.dt.inet">This computer is set to automatically synchronise with 'BW-DC01.${h(S.DOMAIN)}'.</p><p>Last successful synchronisation: <b>${h(syncText(c))}</b></p><div class="cp-btns r"><button class="btn" data-a="its" data-x="cp.dt.sync">${SHIELD}Change settings...</button></div>`,
        (api, redraw) => { api.$('[data-a=its]').onclick = () => admin('Date and Time', () => { const m = S.modal({ title: 'Internet Time Settings', width: 440, cls: 'cp-dlg', body: `<p>Configure Internet time settings:</p>${ck('it-on', 'Synchronise with an Internet time server', true, 'cp.dt.sync', true)}<div class="cp-form wide"><label>Server:<select disabled><option>BW-DC01.${h(S.DOMAIN)}</option></select></label></div><div class="cp-btns r"><button class="btn" data-a="now" data-x="cp.dt.sync">Update now</button></div><p class="it-res muted">The source is fixed by the domain: every member PC follows its domain controller.</p>`, buttons: [{ label: 'OK', primary: true }, { label: 'Cancel' }] });
          m.$('[data-a=now]').onclick = () => { const res = m.$('.it-res'); res.innerHTML = '<span class="qa-spin"></span> Please wait while Windows synchronises with BW-DC01…'; setTimeout(() => { if (!m.root.isConnected) return; if (noNet(c) || c.trustBroken) { res.className = 'it-res bad'; res.textContent = c.trustBroken ? 'An error occurred while Windows was synchronising with BW-DC01.' + S.DOMAIN + '. The computer did not resync because no time data was available.' : 'An error occurred while Windows was synchronising with BW-DC01.' + S.DOMAIN + '. The peer is unreachable.'; return; } S.pcx(c.id).timeSync = new Date().toISOString(); res.className = 'it-res'; res.textContent = 'The clock was successfully synchronised with BW-DC01.' + S.DOMAIN + ' on ' + syncText(c) + '.'; changed(`Synchronised the clock of ${c.name}`, '<p>The PC asked its domain controller for the time and corrected its own clock — the same as <code>w32tm /resync</code>.</p><p>It fails when the PC cannot reach the domain controller (no network) or the domain no longer trusts the PC (broken trust relationship). In both cases the clock is a symptom; fix the connection first.</p>'); redraw(); }, 1300); }; }); }]
    ], 420, sub === 'clocks' ? 'clocks' : sub);
  };
  const LOCALES = { 'en-GB': ['English (United Kingdom)', 'dd/MM/yyyy', 'dd MMMM yyyy', 'HH:mm', 'Monday', '123,456,789.00', '£'], 'en-US': ['English (United States)', 'M/d/yyyy', 'dddd, MMMM d, yyyy', 'h:mm tt', 'Sunday', '123,456,789.00', '$'], 'de-DE': ['German (Germany)', 'dd.MM.yyyy', 'dddd, d. MMMM yyyy', 'HH:mm', 'Monday', '123.456.789,00', '€'], 'fr-FR': ['French (France)', 'dd/MM/yyyy', 'dddd d MMMM yyyy', 'HH:mm', 'Monday', '123 456 789,00', '€'] };
  DLG.region = () => {
    const c = host(), x = X(c); let cur = x.region;
    tabsDlg('Region', [
      ['fmt', 'Formats', 'cp.rg.formats', () => { const L = LOCALES[cur], d = new Date(); return `<div class="cp-form wide"><label>Format:<select id="rg-f">${Object.keys(LOCALES).map(k => `<option value="${k}" ${k === cur ? 'selected' : ''}>${LOCALES[k][0]}</option>`).join('')}</select></label></div><p><button class="cp-lnk" data-a="lang" data-x="cp.rg.language">Language preferences</button></p><fieldset class="cp-fs" data-x="cp.rg.formats"><legend>Date and time formats</legend>${kv([['Short date:', L[1]], ['Long date:', L[2]], ['Short time:', L[3]], ['First day of week:', L[4]]])}</fieldset><fieldset class="cp-fs" data-x="cp.rg.examples"><legend>Examples</legend>${kv([['Short date:', d.toLocaleDateString(cur)], ['Long date:', d.toLocaleDateString(cur, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })], ['Short time:', d.toLocaleTimeString(cur, { hour: '2-digit', minute: '2-digit' })], ['Number:', L[5]], ['Currency:', L[6] + ' 1,234.50'.replace(/[,.]/g, m => cur === 'de-DE' || cur === 'fr-FR' ? (m === ',' ? '.' : ',') : m)]])}</fieldset><div class="cp-btns r"><button class="btn" data-a="add" data-x="cp.rg.additional">Additional settings...</button></div>`; },
        (api, redraw) => { api.$('#rg-f').onchange = e => { cur = e.target.value; redraw(); }; api.$('[data-a=lang]').onclick = () => { api.close(); toSettings('time'); }; api.$('[data-a=add]').onclick = () => say('Customise Format', `<b>Decimal symbol:</b> ${LOCALES[cur][5].slice(-3, -2)}<br><b>Digit grouping symbol:</b> ${h(LOCALES[cur][5][3])}<br><b>List separator:</b> ${cur === 'en-GB' || cur === 'en-US' ? ',' : ';'}<br><b>Measurement system:</b> ${cur === 'en-US' ? 'U.S.' : 'Metric'}<br><br><span class="muted">The <b>list separator</b> decides what Excel puts between columns in a CSV file. "My CSV opens all in one column" is nearly always this setting differing between the PC that made the file and the PC that opens it.</span>`); }],
      ['admin', 'Administrative', 'cp.rg.admin', () => `<fieldset class="cp-fs"><legend>Welcome screen and new user accounts</legend><p>View and copy your international settings to the welcome screen, system accounts and new user accounts.</p><div class="cp-btns r"><button class="btn" data-a="copy" data-x="cp.rg.admin">${SHIELD}Copy settings...</button></div></fieldset><fieldset class="cp-fs"><legend>Language for non-Unicode programs</legend><p>Current language for non-Unicode programs:<br>&nbsp; English (United Kingdom)</p><div class="cp-btns r"><button class="btn" data-a="loc" data-x="cp.rg.locale">${SHIELD}Change system locale...</button></div></fieldset>`,
        api => { api.$('[data-a=copy]').onclick = () => admin('Region', () => say('Welcome screen and new user accounts settings', 'Copies the display language, keyboard layout and formats of the current user to the sign-in screen and to every user who signs in for the first time later.<br><br><span class="muted">The fix for "the keyboard is English at the password prompt but German after I sign in".</span>')); api.$('[data-a=loc]').onclick = () => admin('Region', () => say('Region Settings', 'The system locale only matters for old programs that do not use Unicode: with the wrong one, their menus show ??? or strange characters. Changing it needs a restart and affects every user of the PC.')); }]
    ], 440, null, [{ label: 'OK', primary: true, x: 'cp.rg.formats', onClick: () => { if (cur === x.region) return; x.region = cur; changed(`Changed the regional format of ${c.name} to ${LOCALES[cur][0]}`, '<p>The <b>format</b> decides how dates, times, numbers and currency are written — not the language of Windows. 03/04/2025 is 3 April in the United Kingdom and March 4 in the United States; a PC set up with the US format is behind many "the dates in my spreadsheet are wrong" tickets.</p><p>It is a per-user setting: no admin rights needed, and programs pick it up when they are next started.</p>'); } }, { label: 'Cancel' }]);
  };

  // ===========================================================================
  // SOUND (mmsys.cpl) · MOUSE (main.cpl) · KEYBOARD
  // ===========================================================================
  function sndDevs(c) {
    if (S.isServer(c)) return { play: [], rec: [] };
    const lap = laptop(c);
    return { play: [['spk', 'Speakers', 'Realtek(R) Audio', 'audio.spk']].concat(lap ? [['hs', 'Headphones', 'Jabra Evolve2 40']] : [['mon', 'DELL P2422H', 'Intel(R) Display Audio']]),
      rec: [['mic', lap ? 'Microphone Array' : 'Microphone', lap ? 'Intel® Smart Sound Technology for Digital Microphones' : 'Realtek(R) Audio', 'audio.mic']].concat(lap ? [['hsm', 'Headset Microphone', 'Jabra Evolve2 40']] : []) };
  }
  DLG.sound = sub => {
    const c = host(), x = X(c), D = sndDevs(c), sel = { play: null, rec: null };
    const off = d => !!x.snd[d[0]] || (d[3] && devOff(c, d[3]));
    const def = k => { const L = D[k].filter(d => !off(d)); return (L.find(d => d[0] === x.sndDef[k]) || L[0] || [])[0]; };
    const listTab = (k, label, x1) => [k, label, x1, () => `<p>Select a ${k === 'play' ? 'playback' : 'recording'} device below to modify its settings:</p><div class="cp-list tall snd" data-x="${x1}">${D[k].length ? D[k].map(d => `<label class="${sel[k] === d[0] ? 'sel' : ''} ${off(d) ? 'dis' : ''}" data-d="${d[0]}" data-x="${off(d) ? 'cp.snd.disabled' : def(k) === d[0] ? 'cp.snd.default' : 'cp.snd.device'}">${pic(k === 'play' ? 'sound' : 'speech', 32)}<span><b>${h(d[1])}</b><br><em>${h(d[2])}</em><br><em>${off(d) ? 'Disabled' : def(k) === d[0] ? '✔ Default Device' : 'Ready'}</em></span>${off(d) ? '' : `<i class="cp-vu ${def(k) === d[0] ? 'live' : ''}"></i>`}</label>`).join('') : '<p class="muted">No audio devices are installed.</p>'}</div><div class="cp-btns"><button class="btn" data-a="cfg" data-x="cp.snd.configure">Configure</button><span class="grow"></span><button class="btn" data-a="def" data-x="cp.snd.setdefault">Set Default</button><button class="btn" data-a="prop" data-x="cp.snd.props">Properties</button></div>`,
      (api, redraw) => {
        const cur = () => D[k].find(d => d[0] === sel[k]);
        const setDef = () => { const d = cur(); if (!d) return say('Sound', 'Select a device in the list first.'); if (off(d)) return say('Sound', 'A disabled device cannot be the default. Right-click it and choose Enable first.', '⚠️'); if (def(k) === d[0]) return; x.sndDef[k] = d[0]; changed(`Set ${d[1]} (${d[2]}) as the default ${k === 'play' ? 'playback' : 'recording'} device on ${c.name}`, '<p>Windows sends sound to (or records from) the <b>default device</b> unless a program says otherwise. Plugging in a headset or a dock often changes the default silently — "no sound" and "they can\'t hear me in Teams" are, nine times out of ten, the wrong default device.</p><p>Teams has its own device choice as well (Settings › Devices). Check both.</p>'); redraw(); };
        const toggle = () => { const d = cur(); if (!d) return; const on = off(d), p = S.pcx(c.id); if (on) { delete x.snd[d[0]]; if (d[3] && p.dev && p.dev[d[3]]) p.dev[d[3]].off = false; } else x.snd[d[0]] = true; changed(`${on ? 'Enabled' : 'Disabled'} the audio device ${d[1]} on ${c.name}`, on ? '<p>The device is available again and programs can use it.</p>' : '<p>A disabled audio device disappears from every program\'s list and from this list too, unless "Show Disabled Devices" is ticked — which is why a missing microphone is worth a right-click here before anything else.</p>'); redraw(); };
        const test = () => { const d = cur(); if (!d) return; if (off(d)) return say('Sound', 'The device is disabled.', '⚠️'); S.toast(k === 'play' ? `🔊 Test tone played on <b>${h(d[1])}</b>: left… right.` : `🎙 Listening on <b>${h(d[1])}</b>: the green bar moves when someone speaks.`, 'ok', 'Sound'); S.explain('cp.snd.test', true); };
        const props = () => { const d = cur(); if (!d) return say('Sound', 'Select a device in the list first.'); tabsDlg(d[1] + ' Properties', [['g', 'General', 'cp.snd.props', () => `<div class="cp-using">${pic('sound', 32)}<input value="${h(d[1])}" disabled></div><fieldset class="cp-fs"><legend>Controller Information</legend><div class="cp-rowb"><span>${h(d[2])}</span><button class="btn" data-a="dm" data-x="cp.a.devmgr">Properties</button></div></fieldset><div class="cp-form wide"><label>Device usage:<select disabled><option>${off(d) ? "Don't use this device (disable)" : 'Use this device (enable)'}</option></select></label></div>`, a => { a.$('[data-a=dm]').onclick = () => toProg('devmgmt'); }], ['l', 'Levels', 'cp.snd.levels', () => `<p>${h(d[1])}</p>${slider('sl-v', 0, 100, k === 'play' ? 68 : 84, '🔈', '🔊', 'cp.snd.levels')}<p class="muted">A level of 0, or the little speaker icon with a red mark (mute), is the quiet cause of many "no sound" calls.</p>`], ['a', 'Advanced', 'cp.snd.exclusive', () => `<fieldset class="cp-fs"><legend>Default Format</legend><div class="cp-form wide"><label><select>${opt(['16 bit, 44100 Hz (CD Quality)', '16 bit, 48000 Hz (DVD Quality)', '24 bit, 48000 Hz (Studio Quality)'], '16 bit, 48000 Hz (DVD Quality)')}</select></label></div></fieldset><fieldset class="cp-fs"><legend>Exclusive Mode</legend>${ck('ex1', 'Allow applications to take exclusive control of this device', true, 'cp.snd.exclusive')}${ck('ex2', 'Give exclusive mode applications priority', true, 'cp.snd.exclusive')}</fieldset>`]], 400); };
        api.$$('.snd label').forEach(l => { l.onclick = e => { sel[k] = l.dataset.d; if (e.detail === 2) return props(); redraw(); }; l.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); sel[k] = l.dataset.d; const d = cur(); redraw(); S.ctx(e, [{ label: 'Test', x: 'cp.snd.test', onClick: test, disabled: off(d) }, { label: off(d) ? 'Enable' : 'Disable', x: 'cp.snd.disabled', onClick: toggle }, { label: 'Set as Default Device', x: 'cp.snd.setdefault', onClick: setDef, disabled: off(d) }, { sep: true }, { label: 'Show Disabled Devices', checked: true }, { label: 'Show Disconnected Devices', checked: true }, { sep: true }, { label: 'Properties', bold: true, x: 'cp.snd.props', onClick: props }]); }; });
        api.$('[data-a=def]').onclick = setDef; api.$('[data-a=prop]').onclick = props;
        api.$('[data-a=cfg]').onclick = () => { const d = cur(); if (!d) return say('Sound', 'Select a device in the list first.'); if (k === 'play') test(); else say('Speech Recognition', 'Opens the microphone set-up wizard: read a sentence aloud and Windows adjusts the recording level.'); };
      }];
    tabsDlg('Sound', [listTab('play', 'Playback', 'cp.snd.playback'), listTab('rec', 'Recording', 'cp.snd.recording'),
      ['sounds', 'Sounds', 'cp.snd.sounds', () => `<p>A sound theme is a set of sounds applied to events in Windows and programs.</p><div class="cp-form wide"><label>Sound Scheme:<select>${opt(['Windows Default', 'No Sounds'], 'Windows Default')}</select></label></div><p>Program Events:</p><div class="cp-list plain">${['Asterisk', 'Calendar Reminder', 'Critical Battery Alarm', 'Critical Stop', 'Default Beep', 'Desktop Mail Notification', 'Device Connect', 'Device Disconnect', 'Exclamation', 'Instant Message Notification', 'New Mail Notification', 'Notification'].map(s => `<label>🔈 ${s}</label>`).join('')}</div>${ck('ss1', 'Play Windows Start-up sound', true)}`],
      ['comms', 'Communications', 'cp.snd.comms', () => `<p>Windows can automatically adjust the volume of different sounds when you are using your PC to place or receive telephone calls.</p><p>When Windows detects communications activity:</p>${['Mute all other sounds', 'Reduce the volume of other sounds by 80%', 'Reduce the volume of other sounds by 50%', 'Do nothing'].map((t, i) => rd('cm', i, t, x.comms === i, 'cp.snd.comms')).join('')}`, api => { api.$$('input[name=cm]').forEach(r => r.onchange = () => { x.comms = +r.value; S.save(); }); }]
    ], 440, sub === 'sounds' ? 'sounds' : sub === 'rec' ? 'rec' : null);
  };
  // A dialog whose OK button stores a few values in X(c)[key] and logs the change once.
  function propDlg(title, key, tabs, width, did, start) {
    const c = host(), x = X(c), was = JSON.stringify(x[key]), tmp = JSON.parse(was);
    const bind = api => { api.$$('[data-k]').forEach(i => { const ev = () => { tmp[i.dataset.k] = i.type === 'checkbox' ? i.checked : i.type === 'range' || i.type === 'number' ? +i.value : i.value; }; i.oninput = ev; i.onchange = ev; }); };
    return tabsDlg(title, tabs(tmp).map(t => [t[0], t[1], t[2], t[3], (api, redraw) => { bind(api); if (t[4]) t[4](api, redraw); }]), width, start,
      [{ label: 'OK', primary: true, onClick: () => { if (JSON.stringify(tmp) === was) return; x[key] = tmp; changed(did[0] + ' on ' + c.name, did[1]); } }, { label: 'Cancel' }]);
  }
  const kck = (k, label, on, x1) => `<label class="ck" data-x="${x1}"><input type="checkbox" data-k="${k}" ${on ? 'checked' : ''}><span>${label}</span></label>`;
  const ksl = (k, min, max, val, lo, hi, x1) => `<div class="cp-slide" data-x="${x1}"><span>${lo}</span><input type="range" data-k="${k}" min="${min}" max="${max}" value="${val}"><span>${hi}</span></div>`;
  const hwTab = (c, ids, x1) => ['hw', 'Hardware', x1, () => `<p>Devices:</p><table class="cp-grid"><tr><th>Name</th><th>Type</th></tr>${(S.dev ? S.dev.list(c) : []).filter(d => ids.includes(d.id)).map(d => `<tr><td>${h(d.name)}</td><td>${d.id === 'kbd' ? 'Keyboards' : 'Mice and other pointing devices'}</td></tr>`).join('')}</table><fieldset class="cp-fs"><legend>Device Properties</legend><p>Manufacturer: (Standard devices)<br>Location: on USB Input Device<br>Device status: This device is working properly.</p><div class="cp-btns r"><button class="btn" data-a="dm" data-x="cp.a.devmgr">Properties</button></div></fieldset>`, api => { api.$('[data-a=dm]').onclick = () => { api.close(); toProg('devmgmt'); }; }];
  DLG.mouse = () => propDlg('Mouse Properties', 'mouse', t => [
    ['btn', 'Buttons', 'cp.ms.buttons', () => `<fieldset class="cp-fs"><legend>Button configuration</legend>${kck('swap', 'Switch primary and secondary buttons', t.swap, 'cp.ms.swap')}<p class="muted">Select this tick box to make the button on the right the one you use for primary functions such as selecting and dragging.</p></fieldset><fieldset class="cp-fs"><legend>Double-click speed</legend><p>Double-click the folder to test your setting. If the folder does not open or close, try using a slower setting.</p><div class="cp-rowb">${ksl('dbl', 1, 11, t.dbl, 'Slow', 'Fast', 'cp.ms.dbl')}<button class="cp-testf" data-a="tf" data-x="cp.ms.dbl">${S.ic('folder', 16)}</button></div></fieldset><fieldset class="cp-fs"><legend>ClickLock</legend>${ck('ms-cl', 'Turn on ClickLock', false, 'cp.ms.buttons')}</fieldset>`, api => { api.$('[data-a=tf]').ondblclick = e => e.currentTarget.classList.toggle('open'); }],
    ['ptr', 'Pointers', 'cp.ms.pointers', () => `<div class="cp-form wide"><label>Scheme:<select>${opt(['(None)', 'Windows Default (system scheme)', 'Windows Black (extra large)', 'Windows Inverted (large)'], 'Windows Default (system scheme)')}</select></label></div><p>Customise:</p><div class="cp-list plain">${['Normal Select', 'Help Select', 'Working In Background', 'Busy', 'Precision Select', 'Text Select', 'Unavailable', 'Link Select'].map(s => `<label>${s}</label>`).join('')}</div>${ck('ms-sh', 'Enable pointer shadow', false)}`],
    ['opt', 'Pointer Options', 'cp.ms.speed', () => `<fieldset class="cp-fs"><legend>Motion</legend><p>Select a pointer speed:</p>${ksl('speed', 1, 20, t.speed, 'Slow', 'Fast', 'cp.ms.speed')}${kck('precise', 'Enhance pointer precision', t.precise, 'cp.ms.precise')}</fieldset><fieldset class="cp-fs"><legend>Snap To</legend>${ck('ms-snap', 'Automatically move pointer to the default button in a dialog box', false)}</fieldset><fieldset class="cp-fs"><legend>Visibility</legend>${ck('ms-tr', 'Display pointer trails', false)}${ck('ms-hide', 'Hide pointer while typing', true)}${ck('ms-ctrl', 'Show location of pointer when I press the CTRL key', false, 'cp.ms.ctrl')}</fieldset>`],
    ['wheel', 'Wheel', 'cp.ms.wheel', () => `<fieldset class="cp-fs"><legend>Vertical Scrolling</legend><p>Roll the wheel one notch to scroll:</p>${rd('ms-w', 'l', 'The following number of lines at a time:', true)}<div class="cp-ipf"><label><input type="number" data-k="wheel" min="1" max="100" value="${+t.wheel || 3}"></label></div>${rd('ms-w', 's', 'One screen at a time', false)}</fieldset>`],
    hwTab(host(), ['mouse', 'tpad'], 'cp.ms.hardware')
  ], 420, ['Changed the mouse settings', '<p>Mouse settings belong to the user and need no admin rights. The two that generate tickets: <b>Switch primary and secondary buttons</b> ("my left click opens menus" — someone left-handed used the PC, or it was ticked by accident) and <b>double-click speed</b> set so fast that a slower user can no longer open anything.</p>']);
  DLG.kbd = () => propDlg('Keyboard Properties', 'kbd', t => [
    ['speed', 'Speed', 'cp.kb.speed', () => `<fieldset class="cp-fs"><legend>Character repeat</legend><p>Repeat delay:</p>${ksl('delay', 0, 3, t.delay, 'Long', 'Short', 'cp.kb.speed')}<p>Repeat rate:</p>${ksl('rate', 0, 31, t.rate, 'Slow', 'Fast', 'cp.kb.speed')}<div class="cp-form wide"><label>Click here and hold down a key to test repeat rate:<input spellcheck="false"></label></div></fieldset><fieldset class="cp-fs"><legend>Cursor blink rate</legend>${ksl('blink', 0, 12, t.blink, 'None', 'Fast', 'cp.kb.blink')}</fieldset>`],
    hwTab(host(), ['kbd'], 'cp.kb.hardware')
  ], 420, ['Changed the keyboard settings', '<p>Repeat delay and rate decide what happens when a key is held down. They are per-user comfort settings.</p><p>The keyboard tickets that matter are about the <b>layout</b> (@ and " swapped: UK layout versus US layout), and that is set under Settings › Time &amp; language › Language &amp; region, not here.</p>']);

  // ===========================================================================
  // INTERNET OPTIONS (inetcpl.cpl)
  // ===========================================================================
  const ZONEINFO = { 'Internet': ['This zone is for Internet websites, except those listed in trusted and restricted zones.', 'Medium-high'], 'Local intranet': ['This zone is for all websites that are found on your intranet.', 'Medium-low'], 'Trusted sites': ['This zone contains websites that you trust not to damage your computer or your files.', 'Medium'], 'Restricted sites': ['This zone is for websites that might damage your computer or your files.', 'High'] };
  DLG.inet = sub => {
    const c = host(), x = X(c), T = 'Internet Properties'; let zone = 'Internet';
    const lan = () => { const px = x.inet.proxy || { on: false, addr: '', port: '' }; S.explain('cp.in.lan', true); S.modal({ title: 'Local Area Network (LAN) Settings', width: 440, cls: 'cp-dlg', body: `<fieldset class="cp-fs"><legend>Automatic configuration</legend><p>Automatic configuration may override manual settings. To ensure the use of manual settings, disable automatic configuration.</p>${ck('ln-auto', 'Automatically detect settings', x.inet.detect, 'cp.in.autodetect')}${ck('ln-pac', 'Use automatic configuration script', false, 'cp.in.pac')}<div class="cp-form wide"><label>Address:<input disabled></label></div></fieldset><fieldset class="cp-fs" data-x="cp.in.proxy"><legend>Proxy server</legend>${ck('ln-px', 'Use a proxy server for your LAN (These settings will not apply to dial-up or VPN connections).', px.on, 'cp.in.proxy')}<div class="cp-row"><label class="cp-in">Address:<input id="ln-a" value="${h(px.addr)}" maxlength="60" spellcheck="false"></label><label class="cp-in s">Port:<input id="ln-p" value="${h(px.port)}" maxlength="5"></label></div>${ck('ln-by', 'Bypass proxy server for local addresses', true, 'cp.in.proxy')}</fieldset>`,
      buttons: [{ label: 'OK', primary: true, x: 'cp.in.lan', onClick: a => { const on = a.$('#ln-px').checked, addr = a.$('#ln-a').value.trim().slice(0, 60), port = a.$('#ln-p').value.trim().slice(0, 5), det = a.$('#ln-auto').checked; if (on && (!addr || !/^[\w.-]+$/.test(addr) || !/^\d{2,5}$/.test(port))) { say('Local Area Network (LAN) Settings', 'Type the name or address of the proxy server and its port number (for example 8080).', '⚠️'); return false; } if (on === px.on && addr === px.addr && port === px.port && det === x.inet.detect) return; if (on) { say('Local Area Network (LAN) Settings', `Brightwave has no proxy server: PCs reach the internet directly through the firewall. With <b>${h(addr)}:${h(port)}</b> ticked, every browser on this PC would answer "ERR_PROXY_CONNECTION_FAILED" while <code>ping</code> still works.<div class="simtip">Simulator: not saved. On a real PC a ticked proxy box that nobody remembers setting is a classic sign of adware or malware — untick it, then find out what set it.</div>`, '⚠️'); return false; } x.inet.proxy = { on: false, addr: '', port: '' }; x.inet.detect = det; changed(`Changed the proxy settings of ${c.name}`, '<p>No proxy, automatic detection as chosen: the browser connects directly. This is the correct state for every Brightwave PC.</p><p>"The internet does not work but Teams and ping do" → look here first. These settings are per user and are used by Edge, Chrome, Office and most other programs.</p>'); } }, { label: 'Cancel' }] }); };
    const sites = () => { const m = S.modal({ title: 'Trusted sites', width: 440, cls: 'cp-dlg', body: `<p>You can add and remove websites from this zone. All websites in this zone will use the zone's security settings.</p><div class="cp-row"><label class="cp-in">Add this website to the zone:<input id="ts-a" maxlength="80" placeholder="https://" spellcheck="false"></label><button class="btn" data-a="add" data-x="cp.in.trusted">Add</button></div><p>Websites:</p><div class="cp-list plain ts" data-x="cp.in.trusted"></div><div class="cp-btns r"><button class="btn" data-a="rm" data-x="cp.in.trusted">Remove</button></div>${ck('ts-https', 'Require server verification (https:) for all sites in this zone', true, 'cp.in.trusted')}`, buttons: [{ label: 'Close', primary: true }] }); let s = null;
      const dr = () => { m.$('.ts').innerHTML = x.inet.trusted.map((u, i) => `<label class="${s === i ? 'sel' : ''}" data-i="${i}">${h(u)}</label>`).join(''); m.$$('.ts label').forEach(l => l.onclick = () => { s = +l.dataset.i; dr(); }); }; dr();
      m.$('[data-a=add]').onclick = () => { const u = m.$('#ts-a').value.trim().slice(0, 80); if (!/^https:\/\/[\w*.-]+\.[a-z]{2,}\/?$/i.test(u)) return say('Trusted sites', 'Sites added to this zone must use the https:// prefix. This prefix assures a secure connection.', '⚠️'); if (x.inet.trusted.includes(u)) return; x.inet.trusted.push(u); m.$('#ts-a').value = ''; dr(); changed(`Added a site to Trusted sites on ${c.name}`, '<p>Sites in the <b>Trusted sites</b> zone run with fewer warnings: sign-in can happen automatically and older web applications are allowed more. That is why only company systems belong here — and why at Brightwave the list comes from Group Policy rather than from individual PCs.</p>'); };
      m.$('[data-a=rm]').onclick = () => { if (s == null) return; if (s === 0) return say('Trusted sites', 'This entry is set by Group Policy (BW-Browser-Settings) and returns at the next policy refresh.', '⚠️'); x.inet.trusted.splice(s, 1); s = null; S.save(); dr(); }; };
    tabsDlg(T, [
      ['general', 'General', 'cp.in.general', () => `<fieldset class="cp-fs" data-x="cp.in.home"><legend>Home page</legend><p>To create home page tabs, type each address on its own line.</p><div class="cp-form wide"><label><textarea rows="2" disabled>${h(x.inet.home)}</textarea></label></div><p class="muted">Set by Group Policy.</p></fieldset><fieldset class="cp-fs"><legend>Start-up</legend>${rd('in-s', 'a', 'Start with tabs from the last session', false)}${rd('in-s', 'b', 'Start with home page', true)}</fieldset><fieldset class="cp-fs" data-x="cp.in.history"><legend>Browsing history</legend><p>Delete temporary files, history, cookies, saved passwords and web form information.</p><div class="cp-btns r"><button class="btn" data-a="del" data-x="cp.in.history">Delete...</button><button class="btn" data-a="hs" data-x="cp.in.history">Settings</button></div></fieldset>`,
        api => { api.$('[data-a=del]').onclick = () => SPECIAL.inetdel(); api.$('[data-a=hs]').onclick = () => say('Website Data Settings', 'Temporary Internet Files: check for newer versions of stored pages <b>Automatically</b>; disk space to use: 330 MB.<br>History: keep pages for 20 days.'); }],
      ['security', 'Security', 'cp.in.security', () => `<p>Select a zone to view or change security settings.</p><div class="cp-zones" data-x="cp.in.zones">${Object.keys(ZONEINFO).map(z => `<button class="${z === zone ? 'on' : ''}" data-z="${z}">${pic(z === 'Internet' ? 'inet' : z === 'Local intranet' ? 'net' : z === 'Trusted sites' ? 'defaults' : 'fw', 28)}<span>${z}</span></button>`).join('')}</div><fieldset class="cp-fs"><legend>${zone}</legend><div class="cp-rowb"><span>${ZONEINFO[zone][0]}</span>${zone === 'Internet' ? '' : `<button class="btn" data-a="sites" data-x="cp.in.trusted">Sites</button>`}</div></fieldset><fieldset class="cp-fs" data-x="cp.in.level"><legend>Security level for this zone</legend><p><b>${ZONEINFO[zone][1]}</b></p><div class="cp-btns r"><button class="btn" data-a="cust" data-x="cp.in.level">Custom level...</button><button class="btn" disabled>Default level</button></div></fieldset>`,
        (api, redraw) => { api.$$('[data-z]').forEach(b => b.onclick = () => { zone = b.dataset.z; redraw(); }); const sb = api.$('[data-a=sites]'); if (sb) sb.onclick = () => zone === 'Trusted sites' ? sites() : say(zone, zone === 'Local intranet' ? '☑ Automatically detect intranet network<br><br><span class="muted">Addresses without dots (<code>http://intranet</code>) and sites listed by Group Policy count as intranet. In this zone Windows signs the user in automatically with their domain account — the reason the intranet never asks for a password.</span>' : 'No websites are listed in this zone.'); api.$('[data-a=cust]').onclick = () => say('Security Settings - ' + zone + ' Zone', 'A list of about a hundred individual switches (ActiveX, downloads, scripting, automatic logon…). They are managed centrally and locked on company PCs; changing them one by one on a single PC makes that PC behave differently from all the others.'); }],
      ['privacy', 'Privacy', 'cp.in.privacy', () => `<fieldset class="cp-fs"><legend>Settings</legend><div class="cp-btns r"><button class="btn" data-a="s" data-x="cp.in.privacy">Sites</button><button class="btn" data-a="a" data-x="cp.in.privacy">Advanced</button></div></fieldset><fieldset class="cp-fs"><legend>Pop-up Blocker</legend>${ck('in-pop', 'Turn on Pop-up Blocker', true, 'cp.in.popup')}</fieldset>`, api => { api.$('[data-a=s]').onclick = () => say('Per Site Privacy Actions', 'No sites are managed individually.'); api.$('[data-a=a]').onclick = () => say('Advanced Privacy Settings', 'First-party cookies: <b>Accept</b><br>Third-party cookies: <b>Accept</b><br>☑ Always allow session cookies'); }],
      ['content', 'Content', 'cp.in.content', () => `<fieldset class="cp-fs"><legend>Certificates</legend><p>Use certificates for encrypted connections and identification.</p><div class="cp-btns r"><button class="btn" data-a="ssl" data-x="cp.in.ssl">Clear SSL state</button><button class="btn" data-a="cert" data-x="cp.usr.certs">Certificates</button></div></fieldset><fieldset class="cp-fs"><legend>AutoComplete</legend><p>AutoComplete stores previous entries on web pages and suggests matches for you.</p></fieldset>`, api => { api.$('[data-a=ssl]').onclick = () => say('SSL Cache Cleared Successfully', 'The SSL cache was successfully cleared.'); api.$('[data-a=cert]').onclick = () => SPECIAL.certs(); }],
      ['connections', 'Connections', 'cp.in.connections', () => `<div class="cp-rowb"><span>To set up an Internet connection, click Setup.</span><button class="btn" data-a="setup" data-x="cp.nsc.new">Setup</button></div><fieldset class="cp-fs"><legend>Dial-up and Virtual Private Network settings</legend><div class="cp-list plain"><label>${pic('vpn', 16)} Brightwave VPN</label></div></fieldset><fieldset class="cp-fs" data-x="cp.in.lan"><legend>Local Area Network (LAN) settings</legend><div class="cp-rowb"><span>LAN Settings do not apply to dial-up connections. Choose Settings above for dial-up settings.</span><button class="btn" data-a="lan" data-x="cp.in.lan">LAN settings</button></div></fieldset>`, api => { api.$('[data-a=lan]').onclick = lan; api.$('[data-a=setup]').onclick = () => SPECIAL.newconn(); }],
      ['programs', 'Programs', 'cp.in.programs', () => `<fieldset class="cp-fs"><legend>Manage add-ons</legend><div class="cp-rowb"><span>Enable or disable browser add-ons installed in your system.</span><button class="btn" data-a="addon" data-x="cp.in.programs">Manage add-ons</button></div></fieldset><fieldset class="cp-fs"><legend>Internet programs</legend><div class="cp-rowb"><span>Choose the programs you want to use for other Internet services, such as email.</span><button class="btn" data-a="sp" data-x="cp.a.defaults">Set programs</button></div></fieldset>`, api => { api.$('[data-a=addon]').onclick = () => say('Manage Add-ons', 'These are add-ons of the old Internet Explorer engine, which Edge only uses in <b>IE mode</b> for a few legacy sites. Extensions of Edge itself are managed inside Edge (edge://extensions) and, at Brightwave, by policy.'); api.$('[data-a=sp]').onclick = () => { api.close(); open('defaults'); }; }],
      ['advanced', 'Advanced', 'cp.in.advanced', () => `<p>Settings</p><div class="cp-list plain" data-x="cp.in.tls">${['Accelerated graphics › Use software rendering instead of GPU rendering', 'Browsing › Disable script debugging', 'Security › Check for publisher\'s certificate revocation', 'Security › Check for server certificate revocation', 'Security › Use TLS 1.2', 'Security › Use TLS 1.3', 'Security › Warn about certificate address mismatch'].map((t, i) => `<label><input type="checkbox" ${i ? 'checked' : ''} disabled> ${t}</label>`).join('')}<label><input type="checkbox" disabled> Security › Use TLS 1.0</label><label><input type="checkbox" disabled> Security › Use TLS 1.1</label></div><div class="cp-btns r"><button class="btn" disabled>Restore advanced settings</button></div><fieldset class="cp-fs" data-x="cp.in.reset"><legend>Reset Internet Explorer settings</legend><div class="cp-rowb"><span>Resets Internet Explorer's settings to their default condition. You should only use this if your browser is in an unusable state.</span><button class="btn" data-a="reset" data-x="cp.in.reset">Reset...</button></div></fieldset>`,
        api => { api.$('[data-a=reset]').onclick = () => S.modal({ title: 'Reset Internet Explorer Settings', width: 420, cls: 'cp-dlg', body: `<h3 class="cp-th">Are you sure you want to reset all Internet Explorer settings?</h3><p>Resetting includes: disabling toolbars and add-ons, default web browser settings, privacy settings, security settings, advanced options, tabbed browsing settings, pop-up settings.</p>${ck('rs-p', '<b>Delete personal settings</b><br><span class="muted">Resets home pages, search providers and Accelerators to default settings. Deletes temporary Internet files, history, cookies, web form information and passwords.</span>', false, 'cp.in.reset')}`, buttons: [{ label: 'Reset', primary: true, x: 'cp.in.reset', onClick: () => { const d = DEF().inet; x.inet = d; changed(`Reset the Internet options of ${c.name}`, '<p>Zones, privacy, proxy and advanced settings are back to their defaults, and add-ons are disabled. Settings that come from Group Policy are untouched and stay as the company set them.</p><p>Use it when a legacy site in IE mode, or an Office sign-in window (which uses the same engine), behaves oddly on one PC only.</p>'); say('Reset Internet Explorer Settings', '✔ Resetting browser add-ons<br>✔ Applying default settings<br><br>You must restart your computer for these changes to take effect.'); } }, { label: 'Cancel' }] }); }]
    ], 460, sub);
  };
  SPECIAL.inetdel = () => S.modal({ title: 'Delete Browsing History', width: 440, cls: 'cp-dlg', body: `<div data-x="cp.in.history">${ck('dh1', '<b>Preserve Favourites website data</b>', true)}${ck('dh2', '<b>Temporary Internet files and website files</b><br><span class="muted">Copies of web pages, images and media that are saved for faster viewing.</span>', true)}${ck('dh3', '<b>Cookies and website data</b><br><span class="muted">Files or databases stored on your computer by websites to save preferences or improve website performance.</span>', true)}${ck('dh4', '<b>History</b>', true)}${ck('dh5', '<b>Form data</b>', false)}${ck('dh6', '<b>Passwords</b>', false)}</div>`, buttons: [{ label: 'Delete', primary: true, x: 'cp.in.history', onClick: () => { changed(`Deleted the browsing history on ${host().name}`, '<p>Cached copies of pages and cookies are gone; sites will ask the user to sign in again. "Clear the cache" fixes a web page that shows old content or loops at sign-in.</p><p>This clears the Internet Explorer engine\'s data. For Edge and Chrome press <b>Ctrl+Shift+Delete</b> inside the browser — and ask before deleting <b>passwords</b>.</p>'); S.toast('Windows has finished deleting the selected browsing history.', 'ok', 'Internet Options'); } }, { label: 'Cancel' }] });
  SPECIAL.newconn = () => S.modal({ title: 'Set Up a Connection or Network', width: 480, cls: 'cp-dlg', body: `<h3 class="cp-th">Choose a connection option</h3><div class="cp-list tall" data-x="cp.nsc.new">${[['Connect to the Internet', 'Set up a broadband or dial-up connection to the Internet.', 'i'], ['Set up a new network', 'Set up a new router or access point.', 'n'], ['Manually connect to a wireless network', 'Connect to a hidden network or create a new wireless profile.', 'w'], ['Connect to a workplace', 'Set up a dial-up or VPN connection to your workplace.', 'v']].map((o, i) => `<label data-o="${o[2]}" class="${i === 3 ? 'sel' : ''}">${pic(i === 3 ? 'vpn' : i === 2 ? 'wifi' : 'net', 24)}<span><b>${o[0]}</b><br><em>${o[1]}</em></span></label>`).join('')}</div>`, buttons: [{ label: 'Next', primary: true, x: 'cp.nsc.new', onClick: api => { const l = api.$('label.sel'), o = l ? l.dataset.o : ''; if (o === 'v') return toSettings('network', 'vpn'); say('Set Up a Connection or Network', o === 'i' ? 'You are already connected to the Internet.' : o === 'w' ? 'Brightwave\'s Wi-Fi profile (BW-Corp) is installed on every laptop by Intune, with a certificate instead of a password. Nothing to set up by hand.' : 'This is for setting up a home router. The office network is managed by the network team.'); return false; } }, { label: 'Cancel' }] }).$$('label[data-o]').forEach((l, i, all) => l.onclick = () => all.forEach(k => k.classList.toggle('sel', k === l)));
  SPECIAL.media = () => say('Media streaming options', '<b>Media streaming is not turned on.</b><br><br>Media streaming lets this PC send music, pictures and videos to other devices on the network. It is a home feature and stays off on company PCs.');
  SPECIAL.netview = () => toProg('explorer');
  SPECIAL.addprinter = () => ACTS.pradd();

  // ===========================================================================
  // BITLOCKER · SECURITY AND MAINTENANCE · TROUBLESHOOTING · RECOVERY · BACKUP
  // ===========================================================================
  PG.bitlocker = c => {
    const p = S.pcx(c.id), x = X(c), on = !!p.bitlocker;
    return page(alnk('TPM Administration', 'bltpm', 'cp.bl.tpm') + alnk('Disk Management', 'bldisk', 'cp.bl.disk'), `<h2 class="cp-h">BitLocker Drive Encryption</h2><p>Help protect your files and folders from unauthorised access by protecting your drives with BitLocker.</p>
      <div class="cp-sec">Operating system drive</div><div class="cp-bl" data-x="cp.bl.status"><div class="cp-blh">${pic('bitlocker', 40)}<b>Windows (C:) BitLocker ${on ? (x.blPaused ? 'suspended' : 'on') : 'off'}</b></div><div class="cp-bll">${on ? `${alnk(x.blPaused ? 'Resume protection' : 'Suspend protection', 'blsuspend', 'cp.bl.suspend')}<button class="cp-lnk" data-act="blbackup" data-x="cp.bl.backup">Back up your recovery key</button>${alnk('Turn off BitLocker', 'bloff', 'cp.bl.off')}` : alnk('Turn on BitLocker', 'blon', 'cp.bl.on')}</div></div>
      <div class="cp-sec">Fixed data drives</div><p class="cp-none">This PC has no other fixed drives.</p>
      <div class="cp-sec">Removable data drives - BitLocker To Go</div><p class="cp-none" data-x="cp.bl.togo">Insert a removable USB flash drive to use BitLocker To Go.</p>`,
      lnk('Security and Maintenance', 'secmaint', 'cp.a.secmaint'));
  };
  ACTS.bltpm = () => admin('TPM Management', () => say('Trusted Platform Module (TPM) Management on Local Computer', '<b>Status:</b> The TPM is ready for use.<br><b>Manufacturer:</b> STM &nbsp; <b>Specification version:</b> 2.0<br><br><span class="muted">The TPM is a chip on the mainboard that holds the BitLocker key and releases it only to an unmodified Windows start-up. Replace the mainboard, or update the firmware without suspending BitLocker first, and the PC asks for the 48-digit recovery key.</span>'));
  ACTS.bldisk = () => admin('Disk Management', () => SPECIAL.tool('Computer Management'));
  ACTS.blon = () => admin('BitLocker Drive Encryption', () => S.confirm('BitLocker Drive Encryption (C:)', `Turn on BitLocker for <b>Windows (C:)</b>?<br><br>The recovery key is saved to this device's record in Microsoft Entra ID automatically. Encryption runs in the background while the PC is used.`, () => { const c = host(); S.pcx(c.id).bitlocker = true; X(c).blPaused = false; changed(`Turned on BitLocker on ${c.name}`, '<p>The drive is being encrypted. A lost or stolen laptop is now a hardware loss only: without the user\'s sign-in or the recovery key, the disk is unreadable.</p><p>Intune checks this: an unencrypted laptop is "Not compliant" and can be blocked from company email. Press <b>Sync</b> on the device in Intune to re-evaluate it.</p>'); }));
  ACTS.bloff = () => admin('BitLocker Drive Encryption', () => S.confirm('BitLocker Drive Encryption', '<b>Turn off BitLocker</b><br><br>Your drive will be decrypted. This might take a long time, but you can keep using your PC during the decryption process.', () => { const c = host(); S.pcx(c.id).bitlocker = false; X(c).blPaused = false; changed(`Turned off BitLocker on ${c.name}`, '<p>⚠️ The drive is being decrypted. Everything on it can now be read by anyone who removes the disk or starts the PC from a USB stick.</p><p>Company policy requires encryption: Intune will mark this device <b>Not compliant</b> at its next check. Turning BitLocker off is almost never the right fix — to get past a firmware update or hardware change, <b>suspend</b> it instead.</p>'); }));
  ACTS.blsuspend = () => admin('BitLocker Drive Encryption', () => { const c = host(), x = X(c), was = x.blPaused; const go2 = () => { x.blPaused = !was; changed(`${was ? 'Resumed' : 'Suspended'} BitLocker protection on ${c.name}`, was ? '<p>Protection is active again: the key is sealed in the TPM and released only to an unmodified start-up.</p>' : '<p>Suspending leaves the data encrypted but stores the key in the clear until the next restart, so that a BIOS/firmware update or a mainboard repair does not trigger the recovery-key prompt. Protection resumes by itself after one restart.</p><p>Suspend before firmware work — not "turn off", which decrypts the whole disk.</p>'); }; was ? go2() : S.confirm('BitLocker Drive Encryption', 'Do you want to suspend BitLocker protection?<br><br>If you suspend BitLocker your data will not be protected. You might temporarily suspend BitLocker if you need to update your PC\'s firmware, hardware or operating system.', go2); });
  ACTS.blbackup = () => { S.explain('cp.bl.backup', true); S.modal({ title: 'BitLocker Drive Encryption (C:)', width: 460, cls: 'cp-dlg', body: `<h3 class="cp-th">How do you want to back up your recovery key?</h3><div class="cp-list tall" data-x="cp.bl.backup"><label data-o="e">→ <span><b>Save to your Microsoft Entra ID account</b></span></label><label data-o="f">→ <span><b>Save to a file</b></span></label><label data-o="p">→ <span><b>Print the recovery key</b></span></label></div>`, buttons: [{ label: 'Cancel' }] }).$$('label[data-o]').forEach(l => l.onclick = () => say('BitLocker Drive Encryption', l.dataset.o === 'e' ? `Your recovery key has been saved.<br><br><span class="muted">It is already escrowed: you find it on the device <b>${h(host().name)}</b> in Entra or Intune under <b>Recovery keys</b>. When a user phones with a blue BitLocker screen, verify who they are, match the <b>Key ID</b> on their screen, then read out the 48 digits.</span>` : 'At Brightwave the recovery key is kept in Entra ID only. A key printed on paper in the laptop bag, or saved on the same disk it unlocks, protects nothing.')); };

  PG.secmaint = c => {
    const p = S.pcx(c.id), x = X(c), prof = c.issues.dhcp ? 'public' : 'domain', fwOn = x.fw[prof], msgs = [];
    if (!fwOn) msgs.push(['bad', 'Network firewall (Important)', 'Windows Defender Firewall is turned off or set up incorrectly.', 'Turn on now', 'fwrec', 'cp.sm.firewall']);
    if (x.uacLvl === 0) msgs.push(['bad', 'User Account Control (Important)', 'UAC is turned off.', 'Change settings', 'uacdlg', 'cp.usr.uac']);
    if (p.updates === 'due') msgs.push(['warn', 'Windows Update', 'Updates are available for this PC.', 'Open Windows Update', 'smwu', 'cp.sm.update']);
    if (p.restart) msgs.push(['warn', 'Windows Update', 'A restart is required to finish installing updates.', 'Open Windows Update', 'smwu', 'cp.sm.update']);
    if (!p.bitlocker && laptop(c)) msgs.push(['warn', 'Device encryption', 'BitLocker is off on this laptop.', 'Manage BitLocker', 'smbl', 'cp.a.bitlocker']);
    const row = (k, v, x1, cls) => `<tr data-x="${x1}"><th>${k}</th><td class="${cls || ''}">${v}</td></tr>`;
    return page(`<button class="cp-lnk" data-act="smsettings" data-x="cp.sm.settings">Change Security and Maintenance settings</button>` + alnk('Change User Account Control settings', 'uacdlg', 'cp.usr.uac') + `<button class="cp-lnk" data-act="smarchive" data-x="cp.sm.settings">View archived messages</button>`,
      `<h2 class="cp-h">Review recent messages and resolve problems</h2><p>${msgs.length ? 'Security and Maintenance has detected one or more issues for you to review.' : 'No issues have been detected by Security and Maintenance.'}</p>
      ${msgs.map(m => `<div class="cp-msg ${m[0]}" data-x="${m[5]}"><div><b>${m[1]}</b><span>${m[2]}</span></div><button class="btn" data-act="${m[4]}">${m[3]}</button></div>`).join('')}
      <details class="cp-exp" open data-x="cp.sm.security"><summary>Security</summary><table class="cp-kv2">${row('Network firewall', fwOn ? 'On' : 'Off', 'cp.sm.firewall', fwOn ? '' : 'bad')}${row('Virus protection', 'On — Microsoft Defender Antivirus', 'cp.sm.virus')}${row('Internet security settings', 'OK', 'cp.sm.security')}${row('User Account Control', ['Off', 'On (desktop not dimmed)', 'On', 'On (always notify)'][x.uacLvl], 'cp.usr.uac', x.uacLvl ? '' : 'bad')}</table></details>
      <details class="cp-exp" open data-x="cp.sm.maintenance"><summary>Maintenance</summary><table class="cp-kv2">${row('Report problems', 'On', 'cp.sm.maintenance')}${row('Automatic Maintenance', `No action needed<br><span class="muted">Last run date: ${daysAgo(0.6)}</span><br><button class="cp-lnk" data-act="smmaint" data-x="cp.sm.automaint">Start maintenance</button>`, 'cp.sm.automaint')}${row('File History', 'Off', 'cp.a.filehist')}${row('Drive status', 'OK — All drives are working properly.', 'cp.sm.drive')}${row('Device software', 'No action needed', 'cp.sm.maintenance')}</table><p><button class="cp-lnk" data-act="smrel" data-x="cp.sm.reliability">View reliability history</button></p></details>
      <div class="cp-row gap">${lnk('Troubleshooting', 'trouble', 'cp.a.trouble')}${lnk('Recovery', 'recovery', 'cp.a.recovery')}</div>`,
      lnk('File History', 'filehist', 'cp.a.filehist') + `<button class="cp-lnk" data-act="ts" data-id="compat" data-x="cp.ts.compat">Windows Program Compatibility Troubleshooter</button>`);
  };
  ACTS.smwu = () => toSettings('update'); ACTS.smbl = () => go('bitlocker');
  ACTS.smsettings = () => say('Change Security and Maintenance settings', 'Tick boxes for which messages this page may show: Windows Update, Internet security settings, Network firewall, Spyware and unwanted software protection, User Account Control, Virus protection, Windows Backup, Automatic Maintenance, Drive status…<br><br><span class="muted">All ticked. Switching a message off does not fix what it reports.</span>');
  ACTS.smarchive = () => say('Archived Messages', 'There are no archived messages.');
  ACTS.smmaint = () => admin('Automatic Maintenance', () => progress('Automatic Maintenance', 'Maintenance in progress…<br><span class="muted">Software updates, security scanning and system diagnostics.</span>', 2000, () => S.toast('Automatic Maintenance finished: no action needed.', 'ok', 'Security and Maintenance')));
  ACTS.smrel = () => {
    const c = host(), p = S.pcx(c.id), ev = [];
    if (c.issues.spooler) ev.push(['✖', 'Spooler SubSystem App', 'Stopped working', 0]);
    if (c.id === 'c-lt001' && !(p.appsGone || []).includes('WebCompanion')) ev.push(['✖', 'WebCompanion.exe', 'Stopped working', 1], ['ℹ', 'WebCompanion', 'Successful application installation', 4]);
    if (c.trustBroken) ev.push(['⚠', 'Netlogon', 'This computer could not authenticate with the domain', 0]);
    ev.push(['ℹ', 'Security Intelligence Update for Microsoft Defender Antivirus', 'Successful Windows Update', 1], ['ℹ', '2024-11 Cumulative Update for Windows 11 (KB5046633)', 'Successful Windows Update', 26], ['✖', 'Microsoft Teams', 'Stopped responding and was closed', 9]);
    S.explain('cp.sm.reliability', true);
    S.modal({ title: 'Reliability Monitor', width: 620, cls: 'cp-dlg', body: `<h3 class="cp-th">Review your computer's reliability and problem history</h3><p>The stability index assesses your system's overall stability on a scale from 1 to 10.</p><div class="cp-rel" data-x="cp.sm.reliability">${[8.9, 9.1, 9.3, 8.2, 8.6, 9.0, 9.2, 9.4, 9.5, 7.8, 8.4, 8.9, ev[0][0] === 'ℹ' ? 9.2 : 6.1].map(v => `<i style="height:${v * 9}%" class="${v < 7 ? 'bad' : ''}"></i>`).join('')}</div><table class="cp-grid"><tr><th></th><th>Source</th><th>Summary</th><th>Date</th></tr>${ev.sort((a, b) => a[3] - b[3]).map(e => `<tr><td>${e[0]}</td><td>${h(e[1])}</td><td>${e[2]}</td><td>${dateOnly(e[3])}</td></tr>`).join('')}</table>`, buttons: [{ label: 'OK', primary: true }] });
  };
  const TSLIST = [['Programs', 'prog', [['compat', 'Run programs made for previous versions of Windows', 'cp.ts.compat']]], ['Hardware and Sound', 'prn', [['printer', 'Use a printer', 'cp.ts.printer'], ['audio', 'Troubleshoot audio playback', 'cp.ts.audio'], ['rec', 'Troubleshoot audio recording', 'cp.ts.audio']]], ['Network and Internet', 'net', [['net', 'Connect to the Internet', 'cp.ts.net'], ['share', 'Access shared files and folders on other computers', 'cp.ts.net']]], ['System and Security', 'flag', [['update', 'Fix problems with Windows Update', 'cp.ts.update'], ['maint', 'Run maintenance tasks', 'cp.ts.maint'], ['power', 'Improve power usage', 'cp.ts.maint']]]];
  PG.trouble = () => page(`<button class="cp-lnk" data-act="tsall" data-x="cp.ts.all">View all</button><button class="cp-lnk" data-act="tshist" data-x="cp.ts.history">View history</button><button class="cp-lnk" data-act="tsset" data-x="cp.ts.all">Change settings</button><button class="cp-lnk" data-act="tsmsra" data-x="cp.ts.friend">Get help from a friend</button>`,
    `<h2 class="cp-h">Troubleshoot computer problems</h2><p>Click on a task to automatically troubleshoot and fix common computer problems. To view more troubleshooters, click on a category or use the Search box.</p>${TSLIST.map(g => `<div class="cp-item">${pic(g[1], 32)}<div><b class="cp-ch2">${g[0]}</b><p>${g[2].map(t => `<button class="cp-lnk" data-act="ts" data-id="${t[0]}" data-x="${t[2]}">${t[1]}</button>`).join('<i>|</i>')}</p></div></div>`).join('')}`,
    lnk('Security and Maintenance', 'secmaint', 'cp.a.secmaint') + lnk('Recovery', 'recovery', 'cp.a.recovery'));
  ACTS.tsall = () => S.explain('cp.ts.all', true);
  ACTS.tsset = () => say('Change troubleshooting settings', 'Computer Maintenance: <b>On</b> — Windows checks for routine maintenance issues and reminds you when the troubleshooter can help.<br>☑ Allow troubleshooting to begin immediately when started');
  ACTS.tshist = () => say('Troubleshooting History', 'No troubleshooters have been run on this PC recently.');
  ACTS.tsmsra = () => SPECIAL.msra();
  ACTS.ts = d => SPECIAL.ts(d.id);
  SPECIAL.ts = kind => {
    const c = host(), p = S.pcx(c.id);
    if (kind === 'net' || kind === 'share') return nicDiag('eth');
    const T = { compat: 'Program Compatibility Troubleshooter', printer: 'Printer', audio: 'Playing Audio', rec: 'Recording Audio', update: 'Windows Update', maint: 'System Maintenance', power: 'Power' }[kind] || 'Troubleshooter';
    progress(T, 'Detecting problems…', 1700, () => {
      const res = (found, fixed, tip) => S.modal({ title: T, width: 460, cls: 'cp-dlg', body: `<h3 class="cp-th">${found ? 'Troubleshooting has completed' : "Troubleshooting couldn't identify the problem"}</h3>${found ? `<p>Problems found:</p><table class="cp-grid"><tr><td>${found}</td><td class="${fixed ? 'cp-ok' : 'bad'}">${fixed ? '✔ Fixed' : '✖ Not fixed'}</td></tr></table>` : '<p>You can try exploring other options that might be helpful.</p>'}${tip ? `<p class="muted">${tip}</p>` : ''}`, buttons: [{ label: 'Close the troubleshooter', primary: true }] });
      if (kind === 'printer' && c.issues.spooler) return admin(T, () => { c.issues.spooler = false; changed(`The printer troubleshooter restarted the Print Spooler on ${c.name}`, '<p>The troubleshooter found the <b>Print Spooler</b> service stopped and started it. The printers are back and waiting jobs will print.</p><p>A troubleshooter only tries the obvious things. If the spooler stops again, look for the cause: Event Viewer › System, a corrupt job in <code>C:\\Windows\\System32\\spool\\PRINTERS</code>, or a bad driver.</p>'); res("Print Spooler service isn't running", true); });
      if (kind === 'update' && p.updates === 'due') return res('Pending updates are waiting to be installed', false, 'Install the updates from the Windows Update page in Settings.');
      const sd = sndDevs(c)[kind === 'rec' ? 'rec' : 'play'][0];
      if ((kind === 'audio' || kind === 'rec') && sd && (X(c).snd[sd[0]] || devOff(c, sd[3]))) return res(`Audio device is disabled: ${h(sd[1])}`, false, 'Enable the device in Sound (right-click › Enable) or in Device Manager.');
      res(null, false, kind === 'compat' ? 'No program was selected. Compatibility mode is set on one program at a time: right-click its .exe › Properties › Compatibility.' : '');
    });
  };
  PG.recovery = () => page('', `<h2 class="cp-h">Advanced recovery tools</h2>
    <div class="cp-task" data-x="cp.rc.drive">${pic('backup', 24)}<div>${alnk('Create a recovery drive', 'rcdrive', 'cp.rc.drive')}<p>Create a recovery drive to troubleshoot problems when your PC can't start.</p></div></div>
    <div class="cp-task" data-x="cp.sys.restore">${pic('recovery', 24)}<div>${alnk('Open System Restore', 'rcrestore', 'cp.sys.restore')}<p>Undo recent system changes, but leave files such as documents, pictures and music unchanged.</p></div></div>
    <div class="cp-task" data-x="cp.sys.protection">${pic('sys', 24)}<div>${alnk('Configure System Restore', 'rcconfig', 'cp.sys.protection')}<p>Change restore settings, manage disk space and create or delete restore points.</p></div></div>
    <p><button class="cp-lnk" data-act="rcreset" data-x="cp.rc.reset">If you're having problems with your PC, go to Settings and try resetting it</button></p>`, lnk('File History', 'filehist', 'cp.a.filehist'));
  ACTS.rcdrive = () => admin('Recovery Media Creator', () => say('Recovery Drive', '<b>Connect a USB flash drive</b><br><br>The drive must be able to hold at least 16 GB, and everything on the drive will be deleted.<br><br><span class="muted">No USB drive is connected. IT keeps one bootable recovery stick per Windows version in the workshop; there is no need to make one per PC.</span>'));
  ACTS.rcrestore = () => SPECIAL.rstrui(); ACTS.rcconfig = () => SPECIAL.sysdm('protection');
  ACTS.rcreset = () => say('Reset this PC', 'Settings › System › Recovery › <b>Reset this PC</b> reinstalls Windows, keeping or removing the user\'s files.<br><br><span class="muted">At Brightwave a PC that needs reinstalling is wiped and set up again from Intune (<b>Autopilot reset</b>), so that it comes back with the company apps and policies. That is a second-line task, after the user\'s data is confirmed to be in OneDrive.</span>', '⚠️');
  PG.filehist = () => page(`<button class="cp-lnk" data-act="fhinfo" data-x="cp.fh.restore">Restore personal files</button><button class="cp-lnk" data-act="fhinfo" data-x="cp.fh.drive">Select drive</button><button class="cp-lnk" data-act="fhinfo" data-x="cp.fh.drive">Exclude folders</button><button class="cp-lnk" data-act="fhinfo" data-x="cp.fh.drive">Advanced settings</button>`,
    `<h2 class="cp-h">Keep a history of your files</h2><p>File History saves copies of your files so you can get them back if they're lost or damaged.</p><div class="cp-fhbox" data-x="cp.fh.off"><b>File History is off</b><table class="cp-kv2"><tr><th>Copy files from:</th><td>Libraries, Desktop, Contacts and Favourites</td></tr><tr><th>Copy files to:</th><td><span class="bad">No usable drive was found.</span><br>We recommend that you use an external drive for File History. Connect a drive and refresh this page, or use a network location.</td></tr></table><div class="cp-btns r"><button class="btn" disabled>Turn on</button></div></div>`,
    lnk('Recovery', 'recovery', 'cp.a.recovery') + lnk('Backup and Restore (Windows 7)', 'backup', 'cp.a.backup'));
  ACTS.fhinfo = () => S.explain('cp.fh.off', true);
  PG.backup = () => page(alnk('Create a system image', 'bkimage', 'cp.bk.image') + alnk('Create a system repair disc', 'bkimage', 'cp.bk.image'), `<h2 class="cp-h">Back up or restore your files</h2><div class="cp-sec">Back-up</div><div class="cp-rowb" data-x="cp.bk.setup"><span>Windows Backup has not been set up.</span>${alnk('Set up back-up', 'bksetup', 'cp.bk.setup')}</div><div class="cp-sec">Restore</div><p data-x="cp.bk.setup">Windows could not find a backup for this computer.</p><p><button class="cp-lnk" data-act="bksetup" data-x="cp.bk.setup">Select another backup to restore files from</button></p>`, lnk('Security and Maintenance', 'secmaint', 'cp.a.secmaint') + lnk('File History', 'filehist', 'cp.a.filehist'));
  ACTS.bksetup = () => say('Windows Backup', 'This is the backup program from Windows 7, kept for restoring old backups. It is not used at Brightwave.<br><br><span class="muted">Where is the user\'s data, then? Documents, Desktop and Pictures are redirected to <b>OneDrive</b> (Known Folder Move), and department files live on <b>\\\\BW-FS01</b>, which is backed up every night. A laptop can be replaced without restoring anything.</span>');
  ACTS.bkimage = () => admin('Windows Backup', () => say('Create a system image', 'A system image is a copy of the whole drive, to an external disk or DVDs. Microsoft has deprecated it. Company PCs are rebuilt from Intune instead of restored from images.'));

  // ===========================================================================
  // INDEXING OPTIONS · MAIL (MICROSOFT OUTLOOK) · DEFAULT PROGRAMS
  // ===========================================================================
  DLG.index = () => {
    const c = host(), x = X(c), busy = () => x.index && Date.now() - new Date(x.index).getTime() < 180000;
    S.explain('cp.ix.window', true);
    const m = S.modal({ title: 'Indexing Options', width: 460, cls: 'cp-dlg', body: `<div class="cp-ixs" data-x="cp.ix.status"></div><p>Index these locations:</p><table class="cp-grid" data-x="cp.ix.locations"><tr><th>Included Locations</th><th>Exclude</th></tr><tr><td>${pic('mail', 16)} Microsoft Outlook</td><td></td></tr><tr><td>${S.ic('folder', 16)} Start Menu</td><td></td></tr><tr><td>${S.ic('folder', 16)} Users</td><td>AppData; AppData</td></tr></table><div class="cp-btns"><button class="btn" data-a="mod" data-x="cp.ix.locations">Modify</button><button class="btn" data-a="adv" data-x="cp.ix.advanced">${SHIELD}Advanced</button><button class="btn" disabled>Pause</button></div><p><button class="cp-lnk" data-a="ts" data-x="cp.ix.rebuild">Troubleshoot search and indexing</button></p>`, buttons: [{ label: 'Close', primary: true }] });
    const st = () => { m.$('.cp-ixs').innerHTML = busy() ? `<b>${(1200 + Math.floor((Date.now() - new Date(x.index).getTime()) / 40)).toLocaleString('en-GB')} items indexed</b><br>Indexing speed is reduced due to user activity.` : '<b>48,213 items indexed</b><br>Indexing complete.'; };
    st();
    const rebuild = () => S.confirm('Rebuild Index', 'Rebuilding the index might take a long time to complete. Some views and search results might be incomplete until rebuilding is finished.', () => { x.index = new Date().toISOString(); changed(`Rebuilt the search index on ${c.name}`, '<p>Windows Search keeps a catalogue of file names, file contents and every Outlook message. Outlook\'s search box does not search the mailbox — it asks this catalogue. When the catalogue is damaged, Outlook says <b>"No results"</b> or finds only old mail.</p><p>Rebuilding deletes the catalogue and reads everything again: an hour or more for a large mailbox, and search stays incomplete until it finishes. In Outlook, <i>Search › Search Tools › Indexing Status</i> shows how many items are left.</p>'); st(); });
    m.$('[data-a=mod]').onclick = () => say('Indexed Locations', 'Change selected locations:<br>☑ Microsoft Outlook<br>☑ Start Menu<br>☑ Users<br>☐ Windows (C:)<br><br><span class="muted">If <b>Microsoft Outlook</b> is not ticked here, Outlook search can never work. It is the first thing to check.</span>');
    m.$('[data-a=ts]').onclick = () => say('Search and Indexing', 'What problems do you notice?<br>☐ Files don\'t appear in search results<br>☐ Email doesn\'t appear in search results<br>☐ Search or indexing is slowing down the computer<br><br><span class="muted">The troubleshooter checks that the Windows Search service is running and the index folder is writable. When it finds nothing, the next step is Advanced › <b>Rebuild</b>.</span>');
    m.$('[data-a=adv]').onclick = () => admin('Indexing Options', () => tabsDlg('Advanced Options', [
      ['set', 'Index Settings', 'cp.ix.advanced', () => `<fieldset class="cp-fs"><legend>File Settings</legend>${ck('ix1', 'Index encrypted files', false)}${ck('ix2', 'Treat similar words with diacritics as different words', false)}</fieldset><fieldset class="cp-fs" data-x="cp.ix.rebuild"><legend>Troubleshooting</legend><div class="cp-rowb"><span>Delete and rebuild index</span><button class="btn" data-a="rb" data-x="cp.ix.rebuild">Rebuild</button></div></fieldset><fieldset class="cp-fs"><legend>Index location</legend><p>Current location:<br>C:\\ProgramData\\Microsoft</p></fieldset>`, a => { a.$('[data-a=rb]').onclick = rebuild; }],
      ['types', 'File Types', 'cp.ix.types', () => `<table class="cp-grid"><tr><th>Extension</th><th>Filter Description</th></tr>${[['docx', 'Office Open XML Format Word Filter'], ['msg', 'Office Outlook MSG IFilter'], ['pdf', 'Reader Search Handler'], ['txt', 'Plain Text Filter'], ['xlsx', 'Office Open XML Format Excel Filter']].map(t => `<tr><td>☑ ${t[0]}</td><td>${t[1]}</td></tr>`).join('')}</table>${rd('ixt', 'p', 'Index Properties Only', false)}${rd('ixt', 'c', 'Index Properties and File Contents', true)}`]
    ], 420));
  };
  DLG.mail = () => {
    const c = host(), u = userAt(c), x = X(c);
    if (S.isServer(c)) return say('Mail', 'Microsoft Outlook is not installed on this server.');
    S.explain('cp.ml.window', true);
    const m = S.modal({ title: 'Mail Setup - ' + x.profDef, width: 420, cls: 'cp-dlg', body: `<fieldset class="cp-fs"><legend>Email Accounts</legend><div class="cp-rowb">${pic('mail', 24)}<span>Set up email accounts and directories.</span><button class="btn" data-a="acc" data-x="cp.ml.accounts">Email Accounts...</button></div></fieldset><fieldset class="cp-fs"><legend>Data Files</legend><div class="cp-rowb">${S.ic('folder', 16)}<span>Change settings for the files Outlook uses to store email messages and documents.</span><button class="btn" data-a="dat" data-x="cp.ml.data">Data Files...</button></div></fieldset><fieldset class="cp-fs"><legend>Profiles</legend><div class="cp-rowb">${S.ic('user', 16)}<span>Set up multiple profiles of email accounts and data files. Typically, you only need one.</span><button class="btn" data-a="prof" data-x="cp.ml.profiles">Show Profiles...</button></div></fieldset>`, buttons: [{ label: 'Close', primary: true }] });
    const ost = `C:\\Users\\${u.sam || 'user'}\\AppData\\Local\\Microsoft\\Outlook\\${S.upn(u)}.ost`;
    m.$('[data-a=acc]').onclick = () => say('Account Settings', `<table class="cp-grid"><tr><th>Name</th><th>Type</th></tr><tr><td>✔ ${h(S.upn(u))}</td><td>Microsoft Exchange (send from this account by default)</td></tr></table><br><span class="muted">One Exchange Online account. Shared mailboxes the user has Full Access to appear by themselves (automapping) and are not listed here.</span>`);
    m.$('[data-a=dat]').onclick = () => say('Account Settings - Data Files', `<table class="cp-grid"><tr><th>Name</th><th>Location</th></tr><tr><td>✔ ${h(S.upn(u))}</td><td>${h(ost)}</td></tr></table><br><span class="muted">The <b>.ost</b> file is only a local copy of the mailbox in Exchange Online. It can be deleted without losing mail — Outlook downloads everything again — which makes "rename the OST" a safe fix for a mailbox that will not synchronise.</span>`);
    m.$('[data-a=prof]').onclick = () => {
      let sel = x.profDef;
      const pm = S.modal({ title: 'Mail', width: 400, cls: 'cp-dlg', body: `<div class="tabs"><button class="on" data-x="cp.ml.profiles">General</button></div><div class="tabpane"><p>${pic('mail', 16)} The following profiles are set up on this computer:</p><div class="cp-list plain pl" data-x="cp.ml.profiles"></div><div class="cp-btns"><button class="btn" data-a="add" data-x="cp.ml.add">Add...</button><button class="btn" data-a="rm" data-x="cp.ml.remove">Remove</button><button class="btn" data-a="pr" data-x="cp.ml.accounts">Properties</button><button class="btn" disabled>Copy...</button></div><p>When starting Microsoft Outlook, use this profile:</p>${rd('mp', 'ask', 'Prompt for a profile to be used', x.profAsk, 'cp.ml.prompt')}${rd('mp', 'fix', 'Always use this profile', !x.profAsk, 'cp.ml.default')}<div class="cp-form wide"><label><select id="mp-d"></select></label></div></div>`,
        buttons: [{ label: 'OK', primary: true, x: 'cp.ml.default', onClick: a => { const ask = a.$('input[name=mp]:checked').value === 'ask', d = a.$('#mp-d').value; if (ask === x.profAsk && d === x.profDef) return; x.profAsk = ask; if (x.profiles.includes(d)) x.profDef = d; changed(`Changed the default Outlook profile on ${c.name}`, `<p>Outlook now starts with ${ask ? 'a question: which profile?' : 'the profile <b>' + h(x.profDef) + '</b>'}. The old profile is still there, untouched, in case something turns out to be missing.</p><p>Once the user confirms the new profile works for a few days, remove the old one.</p>`); } }, { label: 'Cancel' }] });
      const dr = () => { pm.$('.pl').innerHTML = x.profiles.map(p => `<label class="${p === sel ? 'sel' : ''}" data-p="${h(p)}">${h(p)}</label>`).join(''); pm.$('#mp-d').innerHTML = x.profiles.map(p => `<option ${p === x.profDef ? 'selected' : ''}>${h(p)}</option>`).join(''); pm.$$('.pl label').forEach(l => l.onclick = () => { sel = l.dataset.p; dr(); }); };
      dr();
      pm.$('[data-a=pr]').onclick = () => say('Mail Setup - ' + sel, `Profile <b>${h(sel)}</b>: one Exchange account, ${h(S.upn(u))}.`);
      pm.$('[data-a=add]').onclick = () => S.modal({ title: 'New Profile', width: 340, cls: 'cp-dlg', body: `<p>${pic('mail', 16)} Create New Profile</p><div class="cp-form wide"><label>Profile Name:<input id="np-n" maxlength="30" spellcheck="false"></label></div>`, buttons: [{ label: 'OK', primary: true, x: 'cp.ml.add', onClick: a => { const n = a.$('#np-n').value.trim().slice(0, 30); if (!/^[\w .-]+$/.test(n)) { say('Mail', 'Type a name for the profile (letters, digits and spaces).', '⚠️'); return false; } if (x.profiles.some(p => p.toLowerCase() === n.toLowerCase())) { say('Mail', 'A profile with this name already exists. Please enter a different name.', '⚠️'); return false; } x.profiles.push(n); sel = n; dr(); changed(`Created the Outlook profile "${n}" on ${c.name}`, `<p>The Add Account wizard found the mailbox by itself (Autodiscover) from <b>${h(S.upn(u))}</b>, and Outlook will download a fresh copy of the mailbox into a new .ost file.</p><p>A <b>new profile</b> is the fix when Outlook will not start ("Cannot start Microsoft Outlook. The set of folders cannot be opened"), keeps asking for the password, or hangs on "Loading profile". Nothing is lost: mail lives in Exchange Online. What the user must redo: signatures are kept, but account-specific view settings are not.</p><p>Now select it under <b>Always use this profile</b>.</p>`); } }, { label: 'Cancel' }] });
      pm.$('[data-a=rm]').onclick = () => { if (x.profiles.length < 2) return say('Mail', 'This is the only profile. Create the new profile first, make it the default, and remove the old one afterwards.', '⚠️'); S.confirm('Microsoft Outlook', `Careful, if you remove this profile, offline cached content for its accounts will be deleted.<br><br>Do you want to continue and remove <b>${h(sel)}</b>?`, () => { x.profiles = x.profiles.filter(p => p !== sel); if (x.profDef === sel) x.profDef = x.profiles[0]; const gone = sel; sel = x.profDef; dr(); changed(`Removed the Outlook profile "${gone}" from ${c.name}`, '<p>The profile and its local cache (.ost) are gone. The mailbox itself is in Exchange Online and is not affected.</p>'); }); };
    };
  };
  PG.defaults = () => page('', `<h2 class="cp-h">Choose the programs that Windows uses by default</h2>
    <div class="cp-task" data-x="cp.df.set">${pic('defaults', 24)}<div><button class="cp-lnk" data-act="dfset" data-x="cp.df.set">Set your default programs</button><p>Make a program the default for all file types and protocols it can open.</p></div></div>
    <div class="cp-task" data-x="cp.df.assoc">${pic('fxopts', 24)}<div><button class="cp-lnk" data-act="dfset" data-x="cp.df.assoc">Associate a file type or protocol with a program</button><p>Make a file type or protocol (such as .pdf or mailto:) always open in a specific program.</p></div></div>
    <div class="cp-task" data-x="cp.a.autoplay">${pic('autoplay', 24)}<div>${lnk('Change AutoPlay settings', 'autoplay', 'cp.a.autoplay')}<p>Play CDs or other media automatically.</p></div></div>
    <div class="cp-task" data-x="cp.df.access">${pic('prog', 24)}<div><button class="cp-lnk" data-act="dfaccess" data-x="cp.df.access">Set program access and computer defaults</button><p>Control access to certain programs and set defaults for this computer.</p></div></div>`);
  ACTS.dfset = () => toSettings('apps');
  ACTS.dfaccess = () => admin('Set Program Access and Computer Defaults', () => say('Set Program Access and Computer Defaults', 'A leftover from Windows XP: choose between "Microsoft Windows", "Non-Microsoft" and "Custom" default programs for the whole computer. Has no effect on Windows 11, where defaults are per user and set in Settings › Apps › Default apps.'));

  // ===========================================================================
  // FILE EXPLORER OPTIONS · FONTS · EASE OF ACCESS · TASKBAR · MOBILITY CENTER
  // ===========================================================================
  DLG.fxopts = sub => propDlg('File Explorer Options', 'fxo', t => [
    ['general', 'General', 'cp.fo.general', () => `<div class="cp-form wide"><label data-x="cp.fo.open">Open File Explorer to:<select data-k="open">${opt(['Home', 'This PC'], t.open)}</select></label></div><fieldset class="cp-fs"><legend>Browse folders</legend>${rd('fo-b', 's', 'Open each folder in the same window', true)}${rd('fo-b', 'n', 'Open each folder in its own window', false)}</fieldset><fieldset class="cp-fs" data-x="cp.fo.click"><legend>Click items as follows</legend>${kck('single', 'Single-click to open an item (point to select)', t.single, 'cp.fo.click')}</fieldset><fieldset class="cp-fs" data-x="cp.fo.privacy"><legend>Privacy</legend>${ck('fo-p1', 'Show recently used files', true)}${ck('fo-p2', 'Show frequently used folders', true)}<div class="cp-rowb"><span>Clear File Explorer history</span><button class="btn" data-a="clr" data-x="cp.fo.privacy">Clear</button></div></fieldset>`, api => { api.$('[data-a=clr]').onclick = () => S.toast('File Explorer history was cleared.', 'ok', 'File Explorer Options'); }],
    ['view', 'View', 'cp.fo.view', () => `<fieldset class="cp-fs"><legend>Folder views</legend><div class="cp-rowb"><span>You can apply this view (such as Details or Icons) to all folders of this type.</span><button class="btn" disabled>Apply to Folders</button></div></fieldset><p>Advanced settings:</p><div class="cp-list plain">${kck('hidden', 'Show hidden files, folders and drives', t.hidden, 'cp.fo.hidden')}${kck('ext', 'Hide extensions for known file types', t.ext, 'cp.fo.ext')}${kck('sys', 'Hide protected operating system files (Recommended)', t.sys, 'cp.fo.system')}<label><input type="checkbox" checked> Show status bar</label><label><input type="checkbox"> Display the full path in the title bar</label><label><input type="checkbox" checked> Use Sharing Wizard (Recommended)</label><label><input type="checkbox"> Launch folder windows in a separate process</label></div><div class="cp-btns r"><button class="btn" data-a="def" data-x="cp.fo.view">Restore Defaults</button></div>`, (api, redraw) => { api.$('[data-a=def]').onclick = () => { Object.assign(t, DEF().fxo); redraw(); }; }],
    ['search', 'Search', 'cp.fo.search', () => `<fieldset class="cp-fs"><legend>How to search</legend>${ck('fo-s1', "Don't use the index when searching in file folders for system files (searches might take longer)", false, 'cp.fo.search')}</fieldset><fieldset class="cp-fs"><legend>When searching non-indexed locations</legend>${ck('fo-s2', 'Include system directories', true)}${ck('fo-s3', 'Include compressed files (ZIP, CAB...)', false)}${ck('fo-s4', 'Always search file names and contents (this might take several minutes)', false)}</fieldset>`]
  ], 420, ['Changed the File Explorer options', '<p>The three settings a technician changes here: <b>show hidden files</b> (to reach <code>AppData</code>, where programs keep their per-user settings and caches), <b>show file extensions</b> (so that <i>invoice.pdf.exe</i> is recognisable as a program, not a PDF), and — rarely, and only for the duration of a repair — showing protected system files.</p><p>They are per user. Remember to put them back on a user\'s PC when you are done.</p>'], sub);
  const FONTS = ['Arial', 'Bahnschrift', 'Calibri', 'Cambria', 'Candara', 'Comic Sans MS', 'Consolas', 'Corbel', 'Courier New', 'Georgia', 'Impact', 'Segoe UI', 'Segoe UI Variable', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana'];
  PG.fonts = () => page(`<button class="cp-lnk" data-act="fontset" data-x="cp.ft.settings">Font settings</button><button class="cp-lnk" data-act="fontct" data-x="cp.ft.cleartype">Adjust ClearType text</button><button class="cp-lnk" data-act="fontchar" data-x="cp.ft.settings">Find a character</button><button class="cp-lnk" data-act="fontdl" data-x="cp.ft.settings">Download fonts for all languages</button>`,
    `<h2 class="cp-h">Preview, delete or show and hide the fonts installed on your computer</h2><div class="cp-bar"><button data-act="organise" data-x="cp.organise">Organise ▾</button>${V.sel ? `<button data-act="fontprev" data-x="cp.ft.font">Preview</button><button data-act="fontdel" data-x="cp.ft.delete">Delete</button><button data-act="fonthide" data-x="cp.ft.delete">Hide</button>` : ''}</div><div class="cp-fonts" data-x="cp.ft.list">${FONTS.map(f => `<button class="${V.sel === f ? 'sel' : ''}" data-sel="${f}" data-dbl="fontprev" data-x="cp.ft.font"><span class="cp-fonti" style="font-family:'${f}',sans-serif">Abg</span><span>${f}</span></button>`).join('')}</div><div class="cp-status">${FONTS.length} items</div>`,
    `<button class="cp-lnk" data-act="fontset" data-x="cp.ft.settings">Text Services and Input Language</button>`);
  ACTS.fontprev = () => { const f = FONTS.includes(V.sel) ? V.sel : null; if (!f) return; S.modal({ title: f + ' (OpenType)', width: 560, cls: 'cp-dlg', body: `<p>Font name: ${f}<br>Version: 7.00<br>OpenType Layout, TrueType Outlines</p><div class="cp-fontp" style="font-family:'${f}',sans-serif" data-x="cp.ft.font"><p>abcdefghijklmnopqrstuvwxyz ABCDEFGHIJKLMNOPQRSTUVWXYZ<br>1234567890.:,; ' " (!?) +-*/=</p>${[12, 18, 24, 36].map(s => `<p style="font-size:${s}px">The quick brown fox jumps over the lazy dog. 1234567890</p>`).join('')}</div>`, buttons: [{ label: 'Close', primary: true }] }); };
  ACTS.fontdel = () => admin('Fonts', () => say('Delete Font', `<b>${h(V.sel)}</b> is a protected system font and cannot be deleted.<br><br><span class="muted">Fonts that a design department adds are installed per PC through Intune. A document that "looks different on my colleague's PC" is usually using a font that only one of the two PCs has.</span>`, '⚠️'));
  ACTS.fonthide = () => say('Fonts', 'A hidden font stays installed but no longer appears in the font list of programs such as Word.');
  ACTS.fontset = () => say('Font settings', '☑ Hide fonts based on language settings<br>☐ Allow fonts to be installed using a shortcut (advanced)');
  ACTS.fontct = () => say('ClearType Text Tuner', '☑ Turn on ClearType<br><br>ClearType smooths the edges of text on LCD screens. The tuner shows five pairs of text samples and asks which looks best — worth two minutes when a user says the text on a new monitor looks "fuzzy" (after checking the monitor runs at its native resolution).');
  ACTS.fontchar = () => say('Character Map', 'Shows every character of a font, to copy symbols that are not on the keyboard: © € ½ → ✓');
  ACTS.fontdl = () => say('Fonts', 'Downloading fonts for all languages takes about 800 MB and is not needed: Windows fetches a language\'s fonts by itself when that language is added.');
  const EASE = [['mag', 'Start Magnifier', 'cp.ea.magnifier', 'Magnifier is on: the screen is enlarged around the pointer. <b>Win + Esc</b> turns it off, <b>Win + Plus</b> starts it.'], ['nar', 'Start Narrator', 'cp.ea.narrator', 'Narrator is on and reads the screen aloud. <b>Ctrl + Win + Enter</b> turns it on and off.'], ['osk', 'Start On-Screen Keyboard', 'cp.ea.osk', 'The On-Screen Keyboard is shown: a keyboard you click with the mouse.'], ['hc', 'Set up High Contrast', 'cp.ea.contrast', 'High contrast is on: black background, bright text. <b>Left Alt + Left Shift + Print Screen</b> switches it.']];
  PG.ease = c => {
    const x = X(c);
    return page(`<button class="cp-lnk" data-act="easesign" data-x="cp.ea.signin">Change sign-in settings</button>`,
      `<h2 class="cp-h">Make your computer easier to use</h2><div class="cp-easeq" data-x="cp.ea.quick"><b>Quick access to common tools</b><p>You can use the tools in this section to help you get started.</p><div class="cp-easeg">${EASE.map(e => `<button class="${x.ease[e[0]] ? 'on' : ''}" data-act="easetool" data-id="${e[0]}" data-x="${e[2]}">${pic('ease', 24)}<span>${x.ease[e[0]] ? e[1].replace(/^Start|^Set up/, 'Turn off') : e[1]}</span></button>`).join('')}</div></div>
      <p>Not sure where to start? <button class="cp-lnk" data-act="easeq" data-x="cp.ea.quick">Get recommendations to make your computer easier to use</button></p><div class="cp-sec">Explore all settings</div>
      ${[['Use the computer without a display', 'Optimise for blindness', 'd'], ['Make the computer easier to see', 'Optimise visual display', 's'], ['Use the computer without a mouse or keyboard', 'Set up alternative input devices', 'a'], ['Make the mouse easier to use', 'Adjust settings for the mouse or other pointing devices', 'm'], ['Make the keyboard easier to use', 'Adjust settings for the keyboard', 'k'], ['Use text or visual alternatives for sounds', 'Set up alternatives for sounds', 't'], ['Make it easier to focus on tasks', 'Adjust settings for reading and typing', 'f']].map(l => `<div class="cp-task" data-x="${l[2] === 'k' ? 'cp.ea.keyboard' : 'cp.ea.explore'}">${pic('ease', 24)}<div><button class="cp-lnk" data-act="easeopen" data-id="${l[2]}" data-x="${l[2] === 'k' ? 'cp.ea.keyboard' : 'cp.ea.explore'}">${l[0]}</button><p>${l[1]}</p></div></div>`).join('')}`);
  };
  ACTS.easetool = d => { const c = host(), x = X(c), e = EASE.find(k => k[0] === d.id); x.ease[d.id] = !x.ease[d.id]; S.save(); draw(); S.toast(x.ease[d.id] ? e[3] : e[1].replace(/^Start |^Set up /, '') + ' is off.', 'ok', 'Ease of Access'); S.explain(e[2], true); };
  ACTS.easesign = () => say('Change sign-in settings', 'Choose which assistive tools start automatically <b>at sign-in</b> and <b>after sign-in</b>: Narrator, Magnifier, On-Screen Keyboard, Sticky Keys, Filter Keys…<br><br><span class="muted">"Narrator starts talking every time I log on" is set — and unset — here.</span>');
  ACTS.easeq = () => say('Get recommendations', 'A five-page questionnaire (eyesight, dexterity, hearing, speech, reasoning) that ends with a list of suggested settings. Useful when a colleague asks for help but is not sure what would make the PC easier for them.');
  ACTS.easeopen = d => {
    if (d.id === 'm') return open('mouse');
    if (d.id !== 'k') return say('Ease of Access Center', { d: 'Turn on Narrator and Audio Description, and turn off unnecessary animations.', s: 'High Contrast themes, Narrator, Magnifier, thicker focus rectangle and cursor.', a: 'On-Screen Keyboard and Speech Recognition.', t: 'Flash the title bar or the whole screen instead of playing a warning sound; text captions for spoken dialogue.', f: 'Narrator, Sticky Keys, Filter Keys, turning off animations, how long notifications stay open.' }[d.id]);
    const c = host(), x = X(c), was = JSON.stringify(x.ease);
    S.modal({ title: 'Make the keyboard easier to use', width: 500, cls: 'cp-dlg', body: `<fieldset class="cp-fs"><legend>Control the mouse with the keyboard</legend>${ck('ek-mk', 'Turn on Mouse Keys', !!x.ease.mk, 'cp.ea.keyboard')}</fieldset><fieldset class="cp-fs"><legend>Make it easier to type</legend>${ck('ek-sk', '<b>Turn on Sticky Keys</b><br><span class="muted">Press keyboard shortcuts (such as CTRL+ALT+DEL) one key at a time.</span>', !!x.ease.sk, 'cp.ea.sticky')}${ck('ek-tk', '<b>Turn on Toggle Keys</b><br><span class="muted">Hear a tone when you press CAPS LOCK, NUM LOCK or SCROLL LOCK.</span>', !!x.ease.tk, 'cp.ea.keyboard')}${ck('ek-fk', '<b>Turn on Filter Keys</b><br><span class="muted">Ignore or slow down brief or repeated keystrokes and adjust keyboard repeat rates.</span>', !!x.ease.fk, 'cp.ea.filter')}</fieldset>`,
      buttons: [{ label: 'OK', primary: true, x: 'cp.ea.keyboard', onClick: a => { ['mk', 'sk', 'tk', 'fk'].forEach(k => x.ease[k] = a.$('#ek-' + k).checked); if (JSON.stringify(x.ease) === was) return; changed(`Changed the keyboard accessibility settings on ${c.name}`, '<p><b>Sticky Keys</b> switches on when Shift is pressed five times, <b>Filter Keys</b> when the right Shift key is held for eight seconds — both easy to do by accident. The result is a keyboard that "types nothing" or "only works if I hold the key down".</p><p>The ticket "my keyboard is broken" is worth 30 seconds here before you carry a new keyboard to the desk.</p>'); } }, { label: 'Cancel' }] });
  };
  DLG.taskbar = () => propDlg('Taskbar and Navigation properties', 'tb', t => [
    ['tb', 'Taskbar', 'cp.tb.taskbar', () => `<p class="muted">On Windows 11 this item opens Settings › Personalisation › Taskbar. These are the same switches.</p><div class="cp-form wide"><label data-x="cp.tb.align">Taskbar alignment:<select data-k="align">${opt(['Centre', 'Left'], t.align)}</select></label></div>${kck('hide', 'Automatically hide the taskbar', t.hide, 'cp.tb.hide')}${kck('search', 'Show the Search box', t.search, 'cp.tb.taskbar')}${kck('widgets', 'Show Widgets', t.widgets, 'cp.tb.taskbar')}`]
  ], 420, ['Changed the taskbar settings', '<p>Taskbar layout is a personal preference and needs no admin rights. "My taskbar has disappeared" is nearly always <b>Automatically hide the taskbar</b>, or a second monitor that was unplugged while it held the taskbar.</p>']);
  DLG.mobility = () => {
    const c = host();
    if (!laptop(c)) return say('Windows Mobility Center', 'Windows Mobility Center is available only on laptops.');
    S.explain('cp.mb.window', true);
    S.modal({ title: 'Windows Mobility Center', width: 560, cls: 'cp-dlg', body: `<div class="cp-mob" data-x="cp.mb.window">${[['Display brightness', slider('mb-b', 0, 100, 70, '🔅', '🔆'), 'Brightness'], ['Volume', slider('mb-v', 0, 100, 68, '🔈', '🔊') + ck('mb-m', 'Mute', false), 'Volume'], ['Battery status', '<b>87% available</b> (plugged in, charging)<select>' + opt(PLANS.map(p => p[1].replace(' (recommended)', '')), 'Balanced') + '</select>', 'Battery Status'], ['External display', 'No display connected<br><button class="btn" data-a="proj" data-x="cp.mb.project">Connect display</button>', 'External Display'], ['Sync Center', 'No sync partnerships<br><button class="btn" data-a="sync" data-x="cp.a.sync">Sync settings</button>', 'Sync Center'], ['Presentation settings', 'Not presenting<br><button class="btn" data-a="pres" data-x="cp.mb.present">Turn on</button>', 'Presentation Settings']].map(t => `<div><div>${t[1]}</div><em>${t[2]}</em></div>`).join('')}</div>`, buttons: [{ label: 'Close', primary: true }] }).$$('[data-a]').forEach(b => b.onclick = () => b.dataset.a === 'sync' ? open('sync') : say('Windows Mobility Center', b.dataset.a === 'proj' ? '<b>Win + P</b> opens the same choice anywhere: PC screen only · Duplicate · Extend · Second screen only. "The projector shows nothing" is usually this set to <i>PC screen only</i>.' : 'Presentation mode keeps the laptop awake, turns off notifications and the screen saver, and can set a fixed volume — for the duration of a presentation.'));
  };

  // ===========================================================================
  // WINDOWS TOOLS (formerly Administrative Tools)
  // ===========================================================================
  // [name, icon, program to open (or null), what it is]
  const TOOLS = [['Character Map', 'font', null, 'Copy special characters that are not on the keyboard.'], ['Command Prompt', 'cmd', 'term', ''], ['Component Services', 'gen', null, 'Configures COM+ applications and DCOM. A developer and server tool; not used in desktop support.'], ['Computer Management', '@ic:computer', '!cm', ''], ['Control Panel', '@app:cpl', '!home', ''],
    ['Defragment and Optimise Drives', 'storage', null, 'Optimises drives on a weekly schedule. SSDs are not defragmented but "trimmed"; there is nothing to do by hand.'], ['Disk Clean-up', 'bitlocker', null, 'Deletes temporary files, old Windows Update files and the Recycle Bin. On Windows 11 the same job is done by Settings › System › Storage and by Storage Sense.'], ['Event Viewer', '@app:eventvwr', 'eventvwr', ''], ['iSCSI Initiator', 'storage', null, 'Connects a server to network storage. Server administrators only.'], ['Local Security Policy', 'cred', null, 'The security settings of this one PC (password rules, user rights, audit). On domain PCs these values come from Group Policy and are greyed out here.'],
    ['ODBC Data Sources (64-bit)', 'reg', null, 'Named connections to databases. Old finance and warehouse programs need an entry here; "the report cannot connect to the database" on one PC often means this entry is missing.'], ['Performance Monitor', 'chart', null, 'Records counters (processor, memory, disk, network) over hours or days. Used when a slow-PC problem only happens at certain times.'], ['Print Management', 'prn', '!pm', ''], ['Recovery Drive', 'backup', '!rd', ''], ['Registry Editor', 'reg', null, 'Windows\' settings database. Powerful, without an undo button: export the key before changing anything, and change only what a trusted article names exactly.'],
    ['Remote Desktop Connection', 'remote', null, 'mstsc.exe: sign in to another computer (normally a server) and work in your own session there. Type the computer name, connect, sign in with your admin account.'], ['Resource Monitor', 'chart', 'taskmgr', ''], ['Services', '@app:services', 'services', ''], ['System Configuration', 'gen', null, 'msconfig: start Windows with a minimum of drivers and services (a "clean boot") to find out whether third-party software causes a problem.'], ['System Information', 'sys', '!msinfo', ''], ['Task Manager', '@app:taskmgr', 'taskmgr', ''],
    ['Task Scheduler', 'clock', null, 'Runs programs at a time or on an event. Also where unwanted software hides so that it comes back after you remove it — worth a look after an adware clean-up.'], ['Windows Defender Firewall with Advanced Security', 'fw', '!fwadv', ''], ['Windows Memory Diagnostic', 'gen', null, 'Restarts the PC and tests the RAM. Run it when a PC shows random blue screens with different error codes each time.'], ['Windows PowerShell', '@ic:ps', 'term', '']];
  const RSAT_TOOLS = [['Active Directory Users and Computers', 'ad'], ['DHCP', 'dhcp'], ['DNS', 'dns'], ['Group Policy Management', 'gpmc']];
  PG.tools = c => {
    const L = TOOLS.map(t => [t[0], t[1], 0]).concat(c.id === S.MYPC ? RSAT_TOOLS.filter(t => S.APPS[t[1]]).map(t => [t[0], '@app:' + t[1], 1]) : []).sort((a, b) => a[0].localeCompare(b[0]));
    return `<div class="cp-full"><div class="cp-bar"><button data-act="organise" data-x="cp.organise">Organise ▾</button>${V.sel ? '<button data-act="toolopen" data-x="cp.wt.open">Open</button>' : ''}</div><div class="cp-main" data-scroll="cpmain"><div class="cp-icons large tools" data-x="cp.wt.list">${L.map(t => `<button class="${V.sel === t[0] ? 'sel' : ''}" data-sel="${h(t[0])}" data-dbl="toolopen" data-x="${t[2] ? 'cp.wt.rsat' : 'cp.wt.tool'}">${pic(t[1], 32)}<span>${h(t[0])}</span></button>`).join('')}</div></div><div class="cp-status">${L.length} items${c.id === S.MYPC ? '' : ' &nbsp;·&nbsp; the Active Directory, DNS, DHCP and Group Policy consoles (RSAT) are installed on the IT PC only'}</div></div>`;
  };
  ACTS.toolopen = d => SPECIAL.tool(d.sel || V.sel);
  SPECIAL.tool = name => {
    const c = host(), r = RSAT_TOOLS.find(t => t[0] === name), t = TOOLS.find(k => k[0] === name);
    if (r) return c.id === S.MYPC ? S.go(r[1]) : say('Windows Tools', 'The administration consoles (RSAT) are only installed on the IT PC.', '⚠️');
    if (!t) return;
    if (t[2] === '!home') return go('home');
    if (t[2] === '!msinfo') return SPECIAL.msinfo();
    if (t[2] === '!fwadv') return ACTS.fwadv();
    if (t[2] === '!pm') return ACTS.prserver();
    if (t[2] === '!rd') return ACTS.rcdrive();
    if (t[2] === '!cm') { S.explain('cp.wt.compmgmt', true); return S.modal({ title: 'Computer Management', width: 480, cls: 'cp-dlg', body: `<p>Computer Management (Local) — one console that gathers the tools below. <code>compmgmt.msc</code></p><div class="cp-list tall" data-x="cp.wt.compmgmt">${[['System Tools › Task Scheduler', 'Task Scheduler'], ['System Tools › Event Viewer', 'Event Viewer'], ['System Tools › Local Users and Groups', '!lusr'], ['System Tools › Device Manager', '!dev'], ['Storage › Disk Management', '!disk'], ['Services and Applications › Services', 'Services']].map(k => `<label data-t="${k[1]}">${pic('gen', 16)}<span>${k[0]}</span></label>`).join('')}</div>`, buttons: [{ label: 'Close', primary: true }] }).$$('label[data-t]').forEach(l => l.onclick = () => { const k = l.dataset.t; k === '!lusr' ? SPECIAL.lusrmgr() : k === '!dev' ? toProg('devmgmt') : k === '!disk' ? say('Disk Management', `<table class="cp-grid"><tr><th>Volume</th><th>Layout</th><th>File System</th><th>Status</th><th>Capacity</th></tr><tr><td>(Disk 0 partition 1)</td><td>Simple</td><td></td><td>Healthy (EFI System Partition)</td><td>260 MB</td></tr><tr><td>Windows (C:)</td><td>Simple</td><td>NTFS${S.pcx(c.id).bitlocker ? ' (BitLocker Encrypted)' : ''}</td><td>Healthy (Boot, Page File, Crash Dump)</td><td>475.6 GB</td></tr><tr><td>(Disk 0 partition 4)</td><td>Simple</td><td></td><td>Healthy (Recovery Partition)</td><td>990 MB</td></tr></table><br><span class="muted">Used to initialise a new disk, give a USB drive a letter when it "does not show up", or extend C: after a disk upgrade.</span>`) : SPECIAL.tool(k); }); }
    if (t[2]) return toProg(t[2]);
    say(t[0], t[3]);
  };

  // ===========================================================================
  // THE SMALLER ITEMS — each opens a compact version of the real page
  // ===========================================================================
  PG.autoplay = c => { const x = X(c), sel = (l, cur, x1) => `<label data-x="${x1}">${l}<select>${opt(['Choose a default', 'Open folder to view files (File Explorer)', 'Take no action', 'Ask me every time'], cur)}</select></label>`; return `<div class="cp-full"><div class="cp-main" data-scroll="cpmain"><h2 class="cp-h">Choose what happens when you insert each type of media or device</h2>${ck('ap-on', 'Use AutoPlay for all media and devices', x.autoplay, 'cp.ap.on')}<div class="cp-sec">Removable drives</div><div class="cp-form">${sel('Removable drive', 'Ask me every time', 'cp.ap.removable')}</div><div class="cp-sec">Camera storage</div><div class="cp-form">${sel('Memory card', 'Ask me every time', 'cp.ap.removable')}</div><div class="cp-sec">DVDs / CDs</div><div class="cp-form">${sel('DVD movie', 'Choose a default', 'cp.ap.removable')}${sel('Software and games', 'Ask me every time', 'cp.ap.software')}</div></div><div class="cp-foot"><button class="btn primary" data-act="apsave" data-x="cp.ap.on">Save</button><button class="btn" data-act="go" data-id="home">Cancel</button></div></div>`; };
  ACTS.apsave = () => { const c = host(), x = X(c), on = $('#ap-on').checked; if (on === x.autoplay) return S.toast('AutoPlay settings saved.', 'ok', 'AutoPlay'); x.autoplay = on; changed(`Turned AutoPlay ${on ? 'on' : 'off'} on ${c.name}`, on ? '<p>Windows asks what to do when a USB stick or memory card is plugged in. It never <b>runs</b> a program from the stick by itself (that was AutoRun, removed years ago after it spread worms).</p>' : '<p>Nothing happens when a drive is plugged in; the user opens it in File Explorer. Many companies set this by policy as one small defence against "found a USB stick in the car park".</p>'); };
  DLG.color = () => tabsDlg('Colour Management', [
    ['dev', 'Devices', 'cp.cm.devices', () => `<div class="cp-form wide"><label>Device:<select><option>Display: ${laptop(host()) ? 'Generic PnP Monitor' : 'Dell P2422H (DP)'} - Intel(R) Iris(R) Xe Graphics</option></select></label></div>${ck('cm-my', 'Use my settings for this device', false, 'cp.cm.devices')}<p>Profiles associated with this device:</p><table class="cp-grid"><tr><th>Name</th><th>File name</th></tr><tr><td>ICC Profiles</td><td></td></tr></table><div class="cp-btns"><button class="btn" disabled>Add...</button><button class="btn" disabled>Remove</button><button class="btn" disabled>Set as Default Profile</button></div>`],
    ['all', 'All Profiles', 'cp.cm.profiles', () => `<p>Colour profiles installed on this system:</p><table class="cp-grid"><tr><th>Name</th><th>File name</th><th>Class</th></tr><tr><td>sRGB IEC61966-2.1</td><td>sRGB Color Space Profile.icm</td><td>Display</td></tr><tr><td>Agfa : Swop Standard</td><td>RSWOP.icm</td><td>Printer</td></tr></table>`],
    ['adv', 'Advanced', 'cp.cm.calibrate', () => `<fieldset class="cp-fs"><legend>Windows Colour System Defaults</legend>${kv([['Device profile:', 'System default (sRGB IEC61966-2.1)'], ['Rendering intent:', 'System default (Perceptual)']])}</fieldset><fieldset class="cp-fs"><legend>Display Calibration</legend><div class="cp-btns"><button class="btn" data-a="cal" data-x="cp.cm.calibrate">${SHIELD}Calibrate display</button></div></fieldset>`, api => { api.$('[data-a=cal]').onclick = () => say('Display Colour Calibration', 'A wizard for gamma, brightness, contrast and colour balance, judged by eye.<br><br><span class="muted">Only the design team\'s monitors are calibrated, and with a measuring device. For everyone else "the colours look wrong" is a cable, the monitor\'s own menu, or Night light being switched on.</span>'); }]
  ], 480, null, [{ label: 'Close', primary: true }]);
  DLG.phone = () => tabsDlg('Phone and Modem', [
    ['rules', 'Dialling Rules', 'cp.ph.rules', () => `<p>The list below displays the locations you have specified. Select the location from which you are dialling.</p><table class="cp-grid"><tr><th>Location</th><th>Area Code</th></tr><tr><td>◉ My Location</td><td>20</td></tr></table><div class="cp-btns"><button class="btn" disabled>New...</button><button class="btn" disabled>Edit...</button><button class="btn" disabled>Delete</button></div>`],
    ['modems', 'Modems', 'cp.ph.modems', () => `<p>The following modems are installed:</p><table class="cp-grid"><tr><th>Modem</th><th>Attached To</th></tr><tr><td colspan="2" class="muted">(none)</td></tr></table>`],
    ['adv', 'Advanced', 'cp.ph.modems', () => `<p>The following telephony providers are installed on this computer:</p><div class="cp-list plain"><label>Microsoft HID Phone TSP</label><label>Unimodem 5 Service Provider</label><label>NDIS Proxy TAPI Service Provider</label></div>`]
  ], 420, null, [{ label: 'Close', primary: true }]);
  PG.remoteapp = () => page(`<button class="cp-lnk" data-act="rafeed" data-x="cp.ra.feed">Access RemoteApp and desktops</button>`, `<h2 class="cp-h">Connect to desktops and programs at your workplace</h2><p class="cp-none" data-x="cp.ra.none">There are currently no connections available on this computer.</p>`);
  ACTS.rafeed = () => S.modal({ title: 'Access RemoteApp and desktops', width: 460, cls: 'cp-dlg', body: `<h3 class="cp-th">Enter your email address or connection URL</h3><div class="cp-form wide"><label>Email address or connection URL:<input id="ra-u" maxlength="80" spellcheck="false"></label></div><p class="muted">Examples: https://contoso.com/RDWeb/Feed/webfeed.aspx &nbsp;·&nbsp; alice@contoso.com</p>`, buttons: [{ label: 'Next', primary: true, x: 'cp.ra.feed', onClick: () => { say('Access RemoteApp and desktops', `An error occurred. No workspace was found for this address.<br><br><span class="muted">${h(S.COMPANY)} does not publish programs through Remote Desktop Services. Companies that do give users a web address here, and the published programs then appear in the Start menu as if they were installed.</span>`, '⛔'); return false; } }, { label: 'Cancel' }] });
  PG.speech = () => page(`<button class="cp-lnk" data-act="sptts" data-x="cp.sp.tts">Text to Speech</button>`, `<h2 class="cp-h">Configure your Speech Recognition experience</h2>${[['Start Speech Recognition', 'Start using your voice to control your computer.', 'start'], ['Set up microphone', 'Set up your computer to work properly with Speech Recognition.', 'mic'], ['Take Speech Tutorial', 'Learn to use your computer with speech.', 'tut'], ['Train your computer to better understand you', 'Read text to your computer to improve its ability to understand your voice.', 'train'], ['Open the Speech Reference Card', 'View and print a list of commonly used commands.', 'card']].map(l => `<div class="cp-task" data-x="cp.sp.${l[2] === 'mic' ? 'mic' : 'start'}">${pic('speech', 24)}<div><button class="cp-lnk" data-act="spdo" data-id="${l[2]}" data-x="cp.sp.${l[2] === 'mic' ? 'mic' : 'start'}">${l[0]}</button><p>${l[1]}</p></div></div>`).join('')}`, lnk('Ease of Access Center', 'ease', 'cp.a.ease'));
  ACTS.spdo = d => d.id === 'mic' ? open('sound:rec') : say('Speech Recognition', 'Windows Speech Recognition is the old dictation engine, being replaced by <b>Voice access</b> (Settings › Accessibility › Speech) and by dictation with <b>Win + H</b>. Whichever is used, it stands or falls with the microphone: check the default recording device first.');
  ACTS.sptts = () => say('Speech Properties', '<b>Voice selection:</b> Microsoft Hazel Desktop - English (Great Britain)<br><b>Voice speed:</b> Normal<br><br>Used by Narrator and by "Read aloud" in Edge and Word.');
  PG.storage = () => page(alnk('Create a new pool and storage space', 'stnew', 'cp.ss.new'), `<h2 class="cp-h">Manage Storage Spaces</h2><p>Use Storage Spaces to save files to two or more drives to help protect you from a drive failure. Storage Spaces also lets you easily add more drives if you run low on capacity.</p><p class="cp-none" data-x="cp.ss.new">If you don't see task links, click Change settings.</p>`, lnk('File History', 'filehist', 'cp.a.filehist') + lnk('BitLocker Drive Encryption', 'bitlocker', 'cp.a.bitlocker'));
  ACTS.stnew = () => admin('Storage Spaces', () => say('Create a storage pool', '<b>No drives that work with Storage Spaces are available.</b> Make sure that the drives that you want to use are connected.<br><br><span class="muted">Storage Spaces combines several extra disks into one mirrored volume. This PC has a single internal SSD; redundancy for company data is the file server\'s and the cloud\'s job.</span>'));
  PG.sync = c => page(`<button class="cp-lnk on" data-act="syinfo" data-x="cp.sy.partnerships">View sync partnerships</button><button class="cp-lnk" data-act="syinfo" data-x="cp.sy.partnerships">View sync conflicts</button><button class="cp-lnk" data-act="syinfo" data-x="cp.sy.partnerships">View sync results</button><button class="cp-lnk" data-act="syinfo" data-x="cp.sy.partnerships">Set up new sync partnerships</button><button class="cp-lnk" data-act="syoff" data-x="cp.sy.offline">Manage offline files</button>`, `<h2 class="cp-h">Keep your information in sync</h2><p>View recent sync activity, sync now or change your sync settings.</p><div class="cp-sec">Folders</div><p class="cp-none" data-x="cp.sy.partnerships">You have no sync partnerships set up on this computer.</p>`);
  ACTS.syinfo = () => S.explain('cp.sy.partnerships', true);
  ACTS.syoff = () => { const c = host(), x = X(c); S.explain('cp.sy.offline', true); tabsDlg('Offline Files', [['g', 'General', 'cp.sy.offline', () => `<p>${pic('sync', 24)} Use offline files to work with files stored on the network when you are not connected to the network, or a server is unavailable.</p><div class="cp-btns"><button class="btn" data-a="t" data-x="cp.sy.offline">${SHIELD}${x.offline ? 'Disable' : 'Enable'} offline files</button></div><p>Offline files is currently <b>${x.offline ? 'enabled' : 'disabled'}</b>.</p><div class="cp-btns"><button class="btn" disabled>Open Sync Center</button><button class="btn" disabled>View your offline files</button></div>`, (api, redraw) => { api.$('[data-a=t]').onclick = () => admin('Offline Files', () => { x.offline = !x.offline; changed(`${x.offline ? 'Enabled' : 'Disabled'} Offline Files on ${c.name}`, x.offline ? '<p>⚠️ Offline Files keeps a hidden local copy of network folders and synchronises it in the background. When that sync breaks, users work on a stale copy without noticing, and conflicts appear weeks later. Brightwave uses <b>OneDrive</b> for working offline and keeps this off.</p>' : '<p>Offline Files is off: a mapped drive shows what is on the server, and nothing else. After a restart the local cache is no longer used.</p>'); redraw(); }); }], ['d', 'Disk Usage', 'cp.sy.offline', () => `<p>See how much disk space is currently used and available for storing offline files.</p>${kv([['All offline files:', x.offline ? '0 bytes in use of 95.0 GB' : 'Not available']])}`]], 420, null, [{ label: 'Close', primary: true }]); };
  PG.work = () => page('', `<h2 class="cp-h">Manage Work Folders</h2><p>Use Work Folders to make your work files available on all devices you use, even when offline.</p><p><button class="cp-lnk" data-act="wfsetup" data-x="cp.wf.setup">Set up Work Folders</button></p>`);
  ACTS.wfsetup = () => S.modal({ title: 'Work Folders', width: 440, cls: 'cp-dlg', body: `<h3 class="cp-th">Enter your work email address</h3><div class="cp-form wide"><label>Work email address:<input id="wf-e" value="${h(S.upn(userAt(host())))}" maxlength="80" spellcheck="false"></label></div>`, buttons: [{ label: 'Next', primary: true, x: 'cp.wf.setup', onClick: () => { say('Work Folders', `There was a problem finding your Work Folders server. Make sure you entered your email address correctly.<br><br><span class="muted">Work Folders needs a company file server set up for it. ${h(S.COMPANY)} uses <b>OneDrive</b> for this job instead.</span>`, '⛔'); return false; } }, { label: 'Cancel' }] });

  // ===========================================================================
  // RIGHT-CLICK MENUS
  // ===========================================================================
  const CTX = {
    nic(e, d) { const n = nic(host(), d.id); S.ctx(e, [{ label: n.off ? 'Enable' : 'Disable', x: 'cp.nic.disable', onClick: () => setNic(n, !n.off) }, { label: 'Status', bold: true, disabled: n.off, x: 'cp.nic.status', onClick: () => nicStatus(n.id) }, { label: 'Diagnose', x: 'cp.nic.diag', onClick: () => nicDiag(n.id) }, { sep: true }, { label: 'Bridge Connections', disabled: true }, { sep: true }, { label: 'Create Shortcut', disabled: true }, { label: 'Delete', disabled: true }, { label: 'Rename', x: 'cp.nic.rename', onClick: ACTS.nicrename }, { sep: true }, { label: 'Properties', x: 'cp.nic.props', onClick: () => nicProps(n.id) }]); },
    app(e) { const a = selApp(); if (!a) return; S.ctx(e, [{ label: 'Uninstall', x: 'cp.app.uninstall', onClick: ACTS.appun }].concat(a[4] === 'repair' ? [{ label: 'Change', x: 'cp.app.change', onClick: ACTS.appchg }, { label: 'Repair', x: 'cp.app.repair', onClick: ACTS.apprep }] : [])); },
    printer(e) { const c = host(), s = selPrinter(); if (!s) return; S.ctx(e, [{ label: "See what's printing", bold: true, x: 'cp.pr.queue', onClick: ACTS.prqueue }, { label: 'Set as default printer', checked: defPrinter(c, printersOf(c, userAt(c))) === s[0], x: 'cp.pr.default', onClick: ACTS.prdefault }, { label: 'Printing preferences', x: 'cp.pr.prefs', onClick: ACTS.prprefs }, { label: 'Printer properties', x: 'cp.pr.props', onClick: ACTS.prprops }, { sep: true }, { label: 'Create shortcut', disabled: true }, { sep: true }, { label: 'Remove device', x: 'cp.pr.remove', onClick: ACTS.prremove }, { label: 'Troubleshoot', x: 'cp.ts.printer', onClick: () => SPECIAL.ts('printer') }, { sep: true }, { label: 'Properties', x: 'cp.pr.props', onClick: ACTS.prprops }]); },
    dev(e, d) { if (d.id !== 'pc') return S.ctx(e, [{ label: 'Troubleshoot', x: 'cp.ts.all', onClick: () => open('trouble') }, { label: 'Remove device', x: 'cp.pr.devremove', onClick: ACTS.devremove }, { sep: true }, { label: 'Properties', bold: true, x: 'cp.a.devmgr', onClick: () => toProg('devmgmt') }]);
      S.ctx(e, [{ label: 'Browse files', x: 'cp.pr.pc', onClick: () => toProg('explorer') }, { sep: true }, { label: 'Network settings', x: 'cp.a.ncpa', onClick: () => open('ncpa') }, { label: 'Sound settings', x: 'cp.a.sound', onClick: () => open('sound') }, { label: 'Mouse settings', x: 'cp.a.mouse', onClick: () => open('mouse') }, { label: 'Keyboard settings', x: 'cp.a.kbd', onClick: () => open('kbd') }, { label: 'Region and language', x: 'cp.a.region', onClick: () => open('region') }, { label: 'System properties', x: 'cp.a.sys', onClick: () => SPECIAL.sysdm('name') }, { label: 'Power options', x: 'cp.a.power', onClick: () => open('power') }, { label: 'Windows Update', x: 'cp.sm.update', onClick: () => toSettings('update') }, { sep: true }, { label: 'Troubleshoot', x: 'cp.ts.all', onClick: () => open('trouble') }, { sep: true }, { label: 'Properties', bold: true, x: 'cp.a.sys', onClick: () => SPECIAL.sysdm('name') }]); }
  };

  // ===========================================================================
  // THE WINDOW
  // ===========================================================================
  ACTS.go = d => open(d.id);
  ACTS.back = () => { if (!V.back.length) return; V.fwd.push(V.at); V.at = V.back.pop(); V.sel = null; V.q = ''; draw(); };
  ACTS.fwd = () => { if (!V.fwd.length) return; V.back.push(V.at); V.at = V.fwd.pop(); V.sel = null; V.q = ''; draw(); };
  ACTS.up = () => { const k = crumbs(); if (k.length > 1) go(k[k.length - 2][1]); };
  ACTS.refresh = () => { V.q = ''; draw(); };
  ACTS.viewby = (d, e, el) => S.ctx(e, [['cat', 'Category'], ['large', 'Large icons'], ['small', 'Small icons']].map(v => ({ label: v[1], checked: V.view === v[0], x: 'cp.viewby', onClick: () => { V.view = v[0]; V.at = 'home'; draw(); } })), el);
  function setPlan(id) { const c = host(), pw = X(c).power, p = PLANS.find(k => k[0] === id); if (!p || pw.plan === id) return; pw.plan = id; changed(`Switched ${c.name} to the power plan "${p[1].replace(' (recommended)', '')}"`, id === 'high' ? '<p><b>High performance</b> keeps the processor at full speed and never slows the disk or the USB ports. On a desktop that is fine. On a laptop it means a hot machine, a loud fan and a battery that lasts half as long — check this when a user complains about exactly those things.</p>' : id === 'save' ? '<p><b>Power saver</b> dims the screen and throttles the processor. Good for a long train journey, and a known cause of "my laptop is suddenly slow" when it stays on by accident.</p>' : '<p><b>Balanced</b> gives full speed when a program asks for it and saves energy when it does not. It is the right plan for nearly everyone.</p>'); }

  function resolve(t) {                                   // where a link leads, if it leads to a page of this window
    t = String(t);
    if (t === 'home' || (t.startsWith('cat:') && catOf(t.slice(4)))) return t;
    if (t[0] === '!') return null;
    const i = t.indexOf(':'), id = i < 0 ? t : t.slice(0, i), a = AP[id];
    if (!a || a[2] !== 'page') return null;
    if (i > 0 && !SUBN[t]) { V.tab[id] = t.slice(i + 1); return id; }
    return t;
  }
  function body(c) {
    if (V.q) return searchHtml();
    if (V.at === 'home') return V.view === 'cat' ? homeCat() : homeIcons();
    if (V.at.startsWith('cat:')) return `<div class="cp-two">${catPage(V.at.slice(4))}</div>`;
    const p = V.at.split(':'), html = PG[p[0]](c, p[1]).trim();
    return html.startsWith('<div class="cp-full"') ? html : `<div class="cp-two">${html}</div>`;
  }
  S.views.cpl = {
    render(root) {
      const c = host();
      if (V.host !== c.id) { if (V.host) { V.at = 'home'; V.back = []; V.fwd = []; } V.host = c.id; V.sel = null; V.fwEdit = V.pwEdit = null; }
      const want = V.want != null ? V.want : S.cplWant != null ? wanted(S.cplWant) : null;
      V.want = null; S.cplWant = null;
      if (want != null) {
        const at = resolve(want);
        if (at) { if (at !== V.at) { V.back.push(V.at); V.fwd = []; V.at = at; V.sel = null; } V.q = ''; }
        else setTimeout(() => open(want), 0);
      }
      if (!V.at.startsWith('cat:') && V.at !== 'home' && !PG[V.at.split(':')[0]]) V.at = 'home';
      const k = crumbs(), title = V.at === 'home' ? (V.view === 'cat' ? 'Control Panel' : 'All Control Panel Items') : k[k.length - 1][0];
      root.innerHTML = S.frame.win({
        icon: S.app('cpl', 16), title, x: 'cp.window',
        body: `<div class="pcw">${S.remoteBar(APP)}<div class="cp"><div class="cp-addr"><button data-act="back" data-x="cp.nav.back" title="Back" ${V.back.length ? '' : 'disabled'}>${S.ic('back', 16)}</button><button data-act="fwd" data-x="cp.nav.back" title="Forward" ${V.fwd.length ? '' : 'disabled'}>${S.ic('fwd', 16)}</button><button data-act="up" data-x="cp.nav.up" title="Up" ${k.length > 1 ? '' : 'disabled'}>${S.ic('up', 16)}</button>
          <div class="cp-path" data-x="cp.address">${S.app('cpl', 16)}${k.map(b => `<i>›</i><button data-act="go" data-id="${b[1]}" data-x="cp.address">${h(b[0])}</button>`).join('')}</div><button data-act="refresh" data-x="cp.nav.refresh" title="Refresh">${S.ic('refresh', 16)}</button>
          <label class="cp-search" data-x="cp.search"><input id="cp-q" placeholder="Search Control Panel" value="${h(V.q)}" spellcheck="false" autocomplete="off">${S.ic('find', 16)}</label></div><div class="cp-body">${body(c)}</div></div></div>`
      });
      const run = (name, d, e, el) => { if (ACTS[name]) ACTS[name](d, e, el); };
      root.onclick = e => {
        const a = e.target.closest('[data-act]');
        if (a && !a.disabled && root.contains(a)) return run(a.dataset.act, a.dataset, e, a);
        const s = e.target.closest('[data-sel]');
        if (!s || e.target.closest('input')) return;
        const d = Object.assign({}, s.dataset), dbl = e.detail >= 2 && d.dbl;
        V.sel = d.sel; draw();
        if (dbl) run(dbl, d, e, s);
      };
      root.oncontextmenu = e => { const t = e.target.closest('[data-ctx]'); if (!t) return; e.preventDefault(); e.stopPropagation(); const d = Object.assign({}, t.dataset); V.sel = d.sel; draw(); CTX[d.ctx](e, d); };   // stopPropagation: draw() replaces the clicked element, and the desktop would then take the click for one on the wallpaper
      root.onchange = e => { const t = e.target; if (t.dataset.fw != null) return fwTick(t); if (t.dataset.plan) return setPlan(t.dataset.plan); };
      const q = $('#cp-q', root);
      q.oninput = () => { V.q = q.value.trim().slice(0, 40); const b = $('.cp-body', root); if (b) b.innerHTML = body(host()); };
      q.onkeydown = e => { if (e.key === 'Escape') { q.value = ''; q.oninput(); } };
    },
    closed() { Object.assign(V, { at: 'home', back: [], fwd: [], q: '', sel: null, host: null, cred: {}, tab: {}, fwEdit: null, pwEdit: null, want: null }); uacFor = null; }
  };
  // Open the Control Panel on one applet: Sim.cplShow('ncpa'), Sim.cplShow('fw:allow'), Sim.cplShow('!sysdm:remote').
  // With nothing, it opens on its home page. The applet ids are the keys of AP at the top of this file.
  S.cplShow = function (applet) { V.want = applet || 'home'; S.go(APP); S.render(APP); };
})();
