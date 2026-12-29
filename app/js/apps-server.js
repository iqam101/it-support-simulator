// =============================================================================
// apps-server.js — the three server consoles a second-line technician works in.
//
//   Group Policy Management (gpmc.msc)   which settings are pushed to which PCs and users
//   DNS (dnsmgmt.msc)                    the phone book that turns names into IP addresses
//   DHCP (dhcpmgmt.msc)                  the service that hands every device its IP address
//
// All three run on your PC (BW-IT-01) through the Remote Server Administration
// Tools and talk to the domain controller BW-DC01 — nobody logs on to the server
// itself for everyday work.
//
// They read the same company as every other tool: the OUs, groups and computers
// come from Sim.state, so a computer you move in Active Directory moves here too.
// What only these consoles own is kept in Sim.ext('gpo' | 'dns' | 'dhcp').
//
// Exports for the other tools:
//   Sim.dnsExtra(name)   IP address of a manually created DNS record (or null)
//   Sim.dhcpUp(computer) is a DHCP scope able to give this computer an address?
// =============================================================================
(function () {
  const S = Sim, h = S.h;
  const DAY = 86400000, HOUR = 3600000;
  const ago = d => new Date(Date.now() - d * DAY).toISOString(), now = () => new Date().toISOString();
  const dom = S.DOMAIN, DC = 'BW-DC01.' + dom;
  const fq = n => String(n).toLowerCase() + '.' + dom;
  const byName = (a, b) => a.name.localeCompare(b.name);
  const hash = s => { let n = 7; for (const ch of String(s)) n = (n * 31 + ch.charCodeAt(0)) % 100003; return n; };   // a stable "random" number made from a name
  const ipOk = s => /^\d{1,3}(\.\d{1,3}){3}$/.test(s) && s.split('.').every(n => +n <= 255);
  const ipN = s => s.split('.').reduce((a, n) => a * 256 + +n, 0);
  const ipS = n => [Math.floor(n / 16777216) % 256, Math.floor(n / 65536) % 256, Math.floor(n / 256) % 256, n % 256].join('.');
  const stop = (title, html) => { S.alert(title, html, undefined, 'error'); return false; };

  // ---------------------------------------------------------------------------
  // Small icons used only by these consoles (the rest come from icons.js)
  // ---------------------------------------------------------------------------
  const svg = b => `<svg class="ic" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">${b}</svg>`;
  const over = (icon, extra) => icon.replace('</svg>', extra + '</svg>');          // draw a badge on top of an icon
  const SCROLL = '<path d="M3.5 2h8.5c.8 0 1.5.7 1.5 1.5V12c0 1.1-.9 2-2 2H5c-.8 0-1.5-.7-1.5-1.5z" fill="#fff7d6" stroke="#8a7a3d" stroke-width=".7"/><path d="M5.6 5h5.6M5.6 7.4h5.6M5.6 9.8h3.4" stroke="#8a7a3d" stroke-width=".9"/>';
  const B = {
    shortcut: '<rect x=".8" y="9.2" width="6" height="6" fill="#fff" stroke="#666" stroke-width=".6"/><path d="M2.3 13.8l3-3M3.1 10.6h2.3V13" fill="none" stroke="#1f5f9e" stroke-width="1"/>',
    lock: '<rect x="9" y="10.4" width="6" height="4.8" rx=".6" fill="#e0a526" stroke="#8a6410" stroke-width=".5"/><path d="M10.4 10.4V9.2a1.6 1.6 0 013.2 0v1.2" fill="none" stroke="#8a6410" stroke-width=".9"/>',
    info: '<circle cx="12" cy="12" r="3.6" fill="#1a73d9" stroke="#fff" stroke-width=".6"/><path d="M12 9.9v2.5" stroke="#fff" stroke-width="1.2" stroke-linecap="round"/><circle cx="12" cy="13.9" r=".65" fill="#fff"/>',
    down: '<circle cx="12" cy="12" r="3.7" fill="#fff" stroke="#b22222" stroke-width=".7"/><path d="M12 9.9v3.6M10.5 12l1.5 1.7 1.5-1.7" fill="none" stroke="#c62828" stroke-width="1.1"/>',
    up: '<circle cx="12" cy="12" r="3.7" fill="#fff" stroke="#1d8a3a" stroke-width=".7"/><path d="M12 14.1v-3.6M10.5 12l1.5-1.7 1.5 1.7" fill="none" stroke="#1d8a3a" stroke-width="1.1"/>'
  };
  const SERVER = '<rect x="3" y="1.5" width="10" height="13" rx="1" fill="#dfe6ee" stroke="#5f6b7a" stroke-width=".7"/><path d="M5 4.5h6M5 7h6" stroke="#5f6b7a" stroke-width=".9"/><circle cx="5.6" cy="11.5" r="1" fill="#1d8a3a"/>';
  const GLOBE = '<circle cx="11" cy="10.6" r="3.7" fill="#6fa8e6" stroke="#27589a" stroke-width=".6"/><path d="M7.3 10.6h7.4M11 6.9c1.5 1.6 1.5 5.8 0 7.4M11 6.9c-1.5 1.6-1.5 5.8 0 7.4" fill="none" stroke="#27589a" stroke-width=".5"/>';
  const SCOPE = '<rect x="1.5" y="3" width="13" height="10" rx="1" fill="#dfe6ee" stroke="#5f6b7a" stroke-width=".7"/><path d="M4 6.2h8M4 8.2h8M4 10.2h5" stroke="#3f7fd0" stroke-width=".9"/>';
  const I = {
    gpo: svg(SCROLL), link: svg(SCROLL + B.shortcut), linkenf: svg(SCROLL + B.shortcut + B.lock),
    forest: svg('<path d="M8 1l5 6h-2.6l3.6 5H2l3.6-5H3z" fill="#3c9a4b" stroke="#256b33" stroke-width=".6"/><rect x="7" y="12" width="2" height="3" fill="#7a5a2e"/>'),
    report: svg('<rect x="2.5" y="1.5" width="11" height="13" rx="1" fill="#fff" stroke="#5f6b7a" stroke-width=".8"/><path d="M4.6 11.5V8M7.2 11.5V5M9.8 11.5V7" stroke="#3f7fd0" stroke-width="1.5"/>'),
    oublock: over(S.ic('ou'), B.info),
    server: svg(SERVER), serverUp: svg(SERVER + B.up), serverDown: svg(SERVER + B.down),
    zone: over(S.ic('folder'), GLOBE),
    rec: svg('<rect x="3" y="2" width="10" height="12" rx="1" fill="#fff" stroke="#5f6b7a" stroke-width=".8"/><path d="M5 5.5h6M5 8h6M5 10.5h4" stroke="#8d99a8" stroke-width=".9"/>'),
    scope: svg(SCOPE), scopeWarn: svg(SCOPE + B.info), scopeDown: svg(SCOPE + B.down),
    opt: svg('<circle cx="8" cy="8" r="4.3" fill="#9aa8bc" stroke="#5f6b7a" stroke-width="2" stroke-dasharray="2 1.37"/><circle cx="8" cy="8" r="1.7" fill="#fff"/>'),
    res: over(S.ic('computer'), B.lock), lease: S.ic('computer'), folder: S.ic('folder')
  };

  // ---------------------------------------------------------------------------
  // The window every MMC console shares: menu bar, icon toolbar, tree on the
  // left, a list or a page on the right, and a status bar.
  // ---------------------------------------------------------------------------
  function mmc(o) {
    return S.frame.win({
      icon: S.app(o.app, 16), title: o.title, x: o.p + '.window', body: `
      <div class="mmc ${o.p === 'dhcp' ? 'dh' : o.p}-mmc">
        <div class="mmc-menu">${['File', 'Action', 'View', 'Help'].map(n => `<button data-act="m-${n.toLowerCase()}" data-x="${o.p}.menu.${n.toLowerCase()}">${n}</button>`).join('')}</div>
        <div class="mmc-tools">${o.tools}</div>
        <div class="mmc-main"><div class="mmc-tree" data-scroll="${o.app}tree">${o.tree}</div>${o.right}</div>
        <div class="mmc-status" data-x="${o.p}.status">${o.status}</div>
      </div>` });
  }
  const tb = (act, icon, title, x, off) => `<button data-act="${act}" data-x="${x}" title="${title}" ${off ? 'disabled' : ''}>${icon[0] === '<' ? icon : S.ic(icon)}</button>`;
  // One line of a console tree. "ui" is that console's own state (what is selected, which folders are open).
  const node = (ui, id, depth, icon, label, x, kids, cls) => `<div class="tn ${ui.sel === id ? 'sel' : ''} ${cls || ''}" style="padding-left:${6 + depth * 16}px" data-act="sel" data-id="${h(id)}" data-x="${x}"><span class="tw ${ui.open[id] ? 'open' : ''}" ${kids ? `data-act="tog" data-id="${h(id)}"` : ''}>${kids ? (ui.open[id] ? '◢' : '▷') : ''}</span><span class="ti">${icon}</span>${h(label)}</div>`;
  const table = (heads, rows, empty) => `<table><thead><tr>${heads.map(c => `<th data-x="${c[1]}">${c[0]}</th>`).join('')}</tr></thead><tbody>${rows.join('') || `<tr class="empty"><td colspan="${heads.length}">${empty || 'There are no items to show in this view.'}</td></tr>`}</tbody></table>`;
  const list = (app, heads, rows, empty) => `<div class="mmc-list" data-scroll="${app}list">${table(heads, rows, empty)}</div>`;
  const tr = (ui, id, x, icon, cells, cls) => `<tr data-id="${h(id)}" data-x="${x}" class="${ui.pick === id ? 'sel' : ''} ${cls || ''}"><td><span class="ti">${icon}</span>${cells[0]}</td>${cells.slice(1).map(c => `<td>${c}</td>`).join('')}</tr>`;
  const gk = id => { const i = String(id).indexOf(':'); return i < 0 ? [id, ''] : [id.slice(0, i), id.slice(i + 1)]; };   // "c:bw-staff" -> ['c', 'bw-staff']
  // Moving around a tree, remembering where we were for the Back arrow.
  const go = (ui, id) => { if (id && id !== ui.sel) { ui.back.push(ui.sel); ui.fwd = []; ui.sel = id; } ui.pick = null; };
  const step = (ui, from, to) => { const t = from.pop(); if (t) { to.push(ui.sel); ui.sel = t; ui.pick = null; } };
  const pickRow = (ui, root, e) => { const r = e.target.closest('tr[data-id]'); if (!r) return null; ui.pick = r.dataset.id; S.$$('tr.sel', r.closest('table')).forEach(x => x.classList.remove('sel')); r.classList.add('sel'); return r; };
  // File, View and Help are the same in every console. Greyed-out entries exist in the real one but are not simulated.
  function stdMenu(name, e, el, o) {
    if (name === 'm-file') S.ctx(e, [{ label: 'Options…', disabled: true }, { sep: 1 }, { label: 'Exit', onClick: () => S.closeWin(o.app) }], el);
    else if (name === 'm-view') S.ctx(e, [{ label: 'Add/Remove Columns…', disabled: true }, { sep: 1 }, { label: 'Large Icons', disabled: true }, { label: 'Small Icons', disabled: true }, { label: 'List', disabled: true }, { label: 'Detail', checked: true, disabled: true }, { sep: 1 }, { label: 'Customize…', disabled: true }], el);
    else if (name === 'm-help') S.ctx(e, [{ label: 'Help Topics', onClick: () => S.explain(o.p + '.window', true) }, { sep: 1 }, { label: 'About ' + o.name + '…', onClick: () => S.alert('About ' + o.name, `<b>${h(o.name)}</b><br>Simulated console · IT Support Simulator<br><br>Connected to: ${h(DC)}`) }], el);
    else return false;
    return true;
  }
  // A Properties dialog with tabs. tabs = [[label, coachKey, () => html]]. Inputs marked data-f edit the
  // draft object o.d; nothing is saved until OK — just like the real dialogs.
  function tabDlg(title, tabs, o) {
    let tab = 0;
    const m = S.modal({ title, width: o.width || 430, body: '', buttons: o.apply ? [{ label: 'OK', primary: true, onClick: () => o.apply(m) }, { label: 'Cancel' }] : [{ label: 'OK', primary: true }, { label: 'Cancel' }] });
    m.draw = () => {
      m.body.innerHTML = `<div class="tabs">${tabs.map((t, i) => `<button class="${i === tab ? 'on' : ''}" data-tab="${i}" data-x="${t[1]}">${t[0]}</button>`).join('')}</div><div class="tabpane frm ${o.cls || ''}">${tabs[tab][2]()}</div>`;
      m.$$('[data-tab]').forEach(b => b.onclick = () => { tab = +b.dataset.tab; m.draw(); });
      m.$$('[data-f]').forEach(i => i.oninput = i.onchange = () => { o.d[i.dataset.f] = i.type === 'checkbox' ? i.checked : i.value; });
      if (o.wire) o.wire(m);
    };
    m.draw();
    return m;
  }
  const fld = (label, f, val, x, attrs) => `<label data-x="${x}">${label}<input type="text" data-f="${f}" value="${h(val)}" ${attrs || ''}></label>`;
  const chk = (label, f, val, x, attrs) => `<label class="ck" data-x="${x}"><input type="checkbox" data-f="${f}" ${val ? 'checked' : ''} ${attrs || ''}><span>${label}</span></label>`;
  const ro = (label, val, x) => `<label data-x="${x}">${label}<input type="text" value="${h(val)}" disabled></label>`;
  const val = (m, f) => (m.$(`[data-f="${f}"]`).value || '').trim();
  // The other console files (apps-srv*.js) build their windows from the same pieces.
  S.mmcKit = { mmc, tb, node, table, list, tr, gk, go, step, pickRow, stdMenu, tabDlg, fld, chk, ro, val, svg, over, I, B, stop };

  // ===========================================================================
  // 1. GROUP POLICY MANAGEMENT
  // ===========================================================================
  // What each GPO contains. A setting lives at a path in the editor's tree, exactly as in the real editor.
  const POL = 'Policies/', SEC = POL + 'Windows Settings/Security Settings/', ADMT = POL + 'Administrative Templates/', PREF = 'Preferences/';
  // [path, coach key, [[policy, value], …]] — the settings each built-in GPO was created with (shown, not editable)
  const FIXED = {
    ddp: {
      comp: [
        [SEC + 'Account Policies/Password Policy', 'gp.set.password', [['Enforce password history', '24 passwords remembered'], ['Maximum password age', '90 days'], ['Minimum password age', '1 days'], ['Minimum password length', '8 characters'], ['Password must meet complexity requirements', 'Enabled'], ['Store passwords using reversible encryption', 'Disabled']]],
        [SEC + 'Account Policies/Account Lockout Policy', 'gp.set.lockout', [['Account lockout duration', '30 minutes'], ['Account lockout threshold', '5 invalid logon attempts'], ['Reset account lockout counter after', '30 minutes']]],
        [SEC + 'Account Policies/Kerberos Policy', 'gp.set.kerberos', [['Enforce user logon restrictions', 'Enabled'], ['Maximum lifetime for user ticket', '10 hours'], ['Maximum lifetime for service ticket', '600 minutes'], ['Maximum tolerance for computer clock synchronization', '5 minutes']]]
      ], user: []
    },
    ddcp: {
      comp: [
        [SEC + 'Local Policies/User Rights Assignment', 'gp.set.rights', [['Access this computer from the network', 'Everyone, Administrators, Authenticated Users, ENTERPRISE DOMAIN CONTROLLERS'], ['Add workstations to domain', 'Authenticated Users'], ['Allow log on locally', 'Administrators, Backup Operators, Server Operators, Account Operators'], ['Shut down the system', 'Administrators, Backup Operators, Server Operators']]],
        [SEC + 'Local Policies/Audit Policy', 'gp.set.audit', [['Audit account logon events', 'Success, Failure'], ['Audit account management', 'Success, Failure'], ['Audit logon events', 'Success, Failure']]]
      ], user: []
    },
    base: {
      comp: [
        [SEC + 'Local Policies/Security Options', 'gp.set.secopts', [['Interactive logon: Machine inactivity limit', '600 seconds'], ['Interactive logon: Don\'t display last signed-in', 'Enabled'], ['Accounts: Rename administrator account', 'bw-localadmin']]],
        [SEC + 'Restricted Groups', 'gp.set.restricted', [['BUILTIN\\Administrators (Members)', 'BRIGHTWAVE\\Domain Admins, BRIGHTWAVE\\Helpdesk-Operators']]],
        [SEC + 'Windows Defender Firewall with Advanced Security', 'gp.set.firewall', [['Domain Profile: Firewall state', 'On (recommended)'], ['Domain Profile: Inbound connections', 'Block (default)'], ['Domain Profile: Outbound connections', 'Allow (default)']]],
        [ADMT + 'Windows Components/BitLocker Drive Encryption', 'gp.set.bitlocker', [['Choose drive encryption method and cipher strength', 'Enabled — XTS-AES 256-bit'], ['Store BitLocker recovery information in Active Directory Domain Services', 'Enabled']]]
      ], user: []
    },
    wu: { comp: [[ADMT + 'Windows Components/Windows Update', 'gp.set.wu', [['Select when Quality Updates are received', 'Enabled — deferred 7 days'], ['Select when Preview Builds and Feature Updates are received', 'Enabled — deferred 60 days'], ['Specify deadlines for automatic updates and restarts', 'Enabled — 3 days, then 2 days grace']]]], user: [] },
    maps: { comp: [], user: [[PREF + 'Windows Settings/Drive Maps', 'gp.set.drivemaps', [['F:  \\\\BW-FS01\\Finance', 'Update · targeted at members of Finance-Share-RW or Finance-Share-RO'], ['H:  \\\\BW-FS01\\Home$\\%USERNAME%', 'Update · everyone'], ['S:  \\\\BW-FS01\\Sales', 'Update · targeted at members of Sales Team']]]] },
    prn: { comp: [], user: [[PREF + 'Control Panel Settings/Printers', 'gp.set.printers', [['\\\\BW-PRINT01\\Floor2-HP-M507', 'Shared printer · Update · set as default printer']]]] },
    desk: { comp: [], user: [[PREF + 'Windows Settings/Shortcuts', 'gp.set.shortcuts', [['Intranet (Desktop)', 'URL shortcut → https://intranet.' + dom]]]] }
  };
  // Administrative Template settings: these can be opened in the editor and set to Not Configured / Enabled / Disabled.
  const ADM = [
    { id: 'c.usb', side: 'comp', path: ADMT + 'System/Removable Storage Access', name: 'All Removable Storage classes: Deny all access', help: 'Configure access to all removable storage classes. If you enable this policy setting, no access is allowed to any removable storage class: USB sticks, external drives, phones in file-transfer mode and memory cards all stop working. If you disable or do not configure this policy setting, write and read accesses are allowed to all removable storage classes.' },
    { id: 'c.waitnet', side: 'comp', path: ADMT + 'System/Logon', name: 'Always wait for the network at computer startup and logon', help: 'Determines whether Group Policy processing is synchronous: the computer waits for the network to be fully initialised before the user can sign in. If you enable this setting, drive maps, software installs and folder redirection apply at the very first sign-in instead of needing a second one. Sign-in takes a few seconds longer.' },
    { id: 'c.norefresh', side: 'comp', path: ADMT + 'System/Group Policy', name: 'Turn off background refresh of Group Policy', help: 'Prevents Group Policy from being updated while the computer is in use. If you enable this setting, the system waits until the current user signs out before updating the computer and user settings. If you disable or do not configure it, policy refreshes in the background about every 90 minutes.' },
    { id: 'c.au', side: 'comp', path: ADMT + 'Windows Components/Windows Update', name: 'Configure Automatic Updates', opt: 'Configure automatic updating: 4 - Auto download and schedule the install · Every day · 03:00', help: 'Specifies whether this computer receives security updates and other important downloads through the Windows automatic updating service. Enabled with option 4 means updates are downloaded automatically and installed at the scheduled time.' },
    { id: 'c.norestart', side: 'comp', path: ADMT + 'Windows Components/Windows Update', name: 'No auto-restart with logged on users for scheduled automatic updates installations', help: 'Specifies that to complete a scheduled installation, Automatic Updates will wait for the computer to be restarted by any user who is signed in, instead of causing the computer to restart automatically.' },
    { id: 'c.bitlocker', side: 'comp', path: ADMT + 'Windows Components/BitLocker Drive Encryption/Operating System Drives', name: 'Require additional authentication at startup', opt: 'Allow BitLocker without a compatible TPM: off · Configure TPM startup: Allow TPM', help: 'Allows you to configure whether BitLocker requires additional authentication each time the computer starts and whether you are using BitLocker with or without a Trusted Platform Module (TPM).' },
    { id: 'c.rdp', side: 'comp', path: ADMT + 'Windows Components/Remote Desktop Services/Remote Desktop Session Host/Connections', name: 'Allow users to connect remotely by using Remote Desktop Services', help: 'If you enable this policy setting, users who are members of the Remote Desktop Users group on the target computer can connect remotely to it by using Remote Desktop Services. If you disable it, users cannot connect remotely.' },
    { id: 'u.cpl', side: 'user', path: ADMT + 'Control Panel', name: 'Prohibit access to Control Panel and PC settings', help: 'Disables all Control Panel programs and the PC settings app. If you enable this setting, the Control Panel and Settings cannot be started: users see a message that the action is prevented by a setting.' },
    { id: 'u.ssactive', side: 'user', path: ADMT + 'Control Panel/Personalization', name: 'Enable screen saver', help: 'Enables desktop screen savers. If you enable this setting, a screen saver runs, provided a timeout is also set.' },
    { id: 'u.sssecure', side: 'user', path: ADMT + 'Control Panel/Personalization', name: 'Password protect the screen saver', help: 'Determines whether screen savers used on the computer are password protected. If you enable this setting, all screen savers are password protected: the user must sign in again to get back to the desktop.' },
    { id: 'u.sstimeout', side: 'user', path: ADMT + 'Control Panel/Personalization', name: 'Screen saver timeout', opt: 'Seconds: 600', help: 'Specifies how much user idle time must elapse before the screen saver is launched. Together with "Password protect the screen saver" this is what locks an unattended PC.' },
    { id: 'u.wallpaper', side: 'user', path: ADMT + 'Desktop/Desktop', name: 'Desktop Wallpaper', opt: 'Wallpaper Name: \\\\' + dom + '\\NETLOGON\\wallpaper.jpg · Wallpaper Style: Fill', help: 'Specifies the desktop background ("wallpaper") displayed on all users\' desktops. Users cannot change it.' },
    { id: 'u.cmd', side: 'user', path: ADMT + 'System', name: 'Prevent access to the command prompt', help: 'Prevents users from running the interactive command prompt, Cmd.exe. This setting also determines whether batch files (.cmd and .bat) can run on the computer.' },
    { id: 'u.regedit', side: 'user', path: ADMT + 'System', name: 'Prevent access to registry editing tools', help: 'Disables the Windows registry editor Regedit.exe. If you enable this setting and the user tries to start Regedit.exe, a message appears explaining that a policy setting prevents the action.' },
    { id: 'u.run', side: 'user', path: ADMT + 'Start Menu and Taskbar', name: 'Remove Run menu from Start Menu', help: 'Allows you to remove the Run command from the Start menu, Internet Explorer, and Task Manager. Also prevents Win+R.' }
  ];
  const STATUS = ['Enabled', 'User configuration settings disabled', 'Computer configuration settings disabled', 'All settings disabled'];

  // gpos  = every Group Policy Object · links = where each one is linked (their order in the array IS the link order)
  // block = OUs with Block Inheritance · results = saved Group Policy Results reports
  S.extSeed.gpo = function () {
    const G = (id, name, guid, created, modified, cv, uv, extra) => Object.assign({ id, name, guid, created: ago(created), modified: ago(modified), cv, uv, status: STATUS[0], filter: ['auth'], set: {}, comment: '' }, extra || {});
    const L = (id, gp, target, extra) => Object.assign({ id, gpo: gp, target, enabled: true, enforced: false }, extra || {});
    return {
      seq: 1, block: {}, results: [],
      gpos: [
        G('ddp', 'Default Domain Policy', '31B2F340-016D-11D2-945F-00C04FB984F9', 420, 96, 12, 0, { builtin: true }),
        G('ddcp', 'Default Domain Controllers Policy', '6AC1786C-016F-11D2-945F-00C04FB984F9', 420, 300, 4, 0, { builtin: true }),
        G('base', 'BW-Workstation-Baseline', 'A4C2E7F1-5B0D-4E6A-9C31-7D2F8B14E0A6', 380, 40, 9, 0, { set: { 'c.waitnet': 'Enabled', 'c.bitlocker': 'Enabled' }, comment: 'Security baseline for every staff PC.' }),
        G('wu', 'BW-Windows-Update', '0E91D3B8-27C4-4F5A-B6A2-3C5E9D7F1B42', 380, 21, 6, 0, { set: { 'c.au': 'Enabled', 'c.norestart': 'Enabled' } }),
        G('maps', 'BW-Drive-Maps', '7B3F9A12-C8D4-4E27-A5B1-9E6D0C4F2A83', 350, 3, 0, 7, { comment: 'Network drives by group membership (item-level targeting).' }),
        G('prn', 'BW-Printers', 'D5A8C3E6-1F47-4B92-8E0D-6A3B7C9F2E15', 350, 55, 0, 3, { filter: ['g-print2'] }),
        G('desk', 'BW-Desktop-Settings', '3C6E8F0A-9D21-4A7B-B4C5-1E2F3A4B5C6D', 340, 120, 0, 5, { set: { 'u.ssactive': 'Enabled', 'u.sssecure': 'Enabled', 'u.sstimeout': 'Enabled', 'u.wallpaper': 'Enabled' } }),
        G('usb', 'BW-Disable-USB-Storage', '9F2B4D6A-8C13-4E5F-A7B9-0D1C2E3F4A5B', 12, 12, 1, 0, { set: { 'c.usb': 'Enabled' }, comment: 'Pilot for Finance. Link disabled until the Finance Manager signs it off.' })
      ],
      links: [L('l1', 'ddp', 'root'), L('l2', 'ddcp', 'dc'), L('l3', 'base', 'bw-ws'), L('l4', 'wu', 'bw-ws'), L('l5', 'wu', 'bw-servers'), L('l6', 'maps', 'bw-staff'), L('l7', 'prn', 'bw-staff'), L('l8', 'desk', 'bw-staff'), L('l9', 'usb', 'bw-finance', { enabled: false })]
    };
  };
  const GS = () => S.ext('gpo');
  const gpo = id => GS().gpos.find(g => g.id === id), glink = id => GS().links.find(l => l.id === id);
  const linksOf = cid => GS().links.filter(l => l.target === cid && gpo(l.gpo));
  const fixed = (g, side) => (FIXED[g.id] || { comp: [], user: [] })[side];
  const hasSide = (g, side) => fixed(g, side).length > 0 || ADM.some(a => a.side === side && g.set[a.id]);
  const sideOn = (g, side) => g.status === STATUS[0] || g.status === (side === 'comp' ? STATUS[1] : STATUS[2]);
  const fname = f => f === 'auth' ? 'Authenticated Users' : S.nameOf(S.obj(f));
  const inFilter = (g, o) => g.filter.some(f => f === 'auth' || f === o.id || (f === 'g-du' && o.type === 'user') || (f === 'g-dcomp' && o.type === 'computer') || ((S.obj(f) || {}).members || []).includes(o.id));
  const touch = (g, side) => { g.modified = now(); if (side === 'comp') g.cv++; else if (side === 'user') g.uv++; };
  const guid = () => 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16)).toUpperCase();
  const GPM = 'Group Policy Management';

  // Which GPOs reach a container, strongest first — the "Group Policy Inheritance" tab.
  // Rules: the closest OU wins; Block Inheritance stops everything from above; Enforced beats both.
  function precedence(cid) {
    const chain = [], norm = [], enf = [], off = [];
    for (let c = S.container(cid); c; c = S.container(c.parent)) chain.push(c.id);         // this OU first, the domain last
    let blocked = false;
    chain.forEach(id => {
      linksOf(id).forEach(l => { const e = { l, g: gpo(l.gpo), at: id }; if (!l.enabled) off.push(e); else if (l.enforced) enf.push(e); else if (!blocked) norm.push(e); });
      if (GS().block[id]) blocked = true;
    });
    enf.sort((a, b) => chain.indexOf(b.at) - chain.indexOf(a.at));                      // among enforced links the HIGHEST level wins
    return { list: enf.concat(norm), off };
  }
  // What a computer or user really gets, and what is refused and why — the Group Policy Results report.
  function evalFor(o, side) {
    const p = precedence(o.parent), applied = [], denied = p.off.map(e => Object.assign({ why: 'Disabled Link' }, e));
    p.list.forEach(e => {
      const why = !sideOn(e.g, side) ? 'Disabled GPO' : !inFilter(e.g, o) ? 'Access Denied (Security Filtering)' : !hasSide(e.g, side) ? 'Empty' : null;
      if (why) denied.push(Object.assign({ why }, e)); else applied.push(e);
    });
    return { applied, denied };
  }

  const gui = { sel: 'c:root', open: { forest: 1, domains: 1, 'c:root': 1, 'c:bw': 1 }, gtab: 'scope', ctab: 'linked', pick: null, fsel: null, warned: false, back: [], fwd: [] };
  const gpValid = id => { const [k, v] = gk(id); return k === 'l' ? !!(glink(v) && gpo(glink(v).gpo)) : k === 'g' ? !!gpo(v) : k === 'c' ? !!S.container(v) : k === 'r' ? GS().results.some(r => r.id === v) : true; };
  const gpParent = id => { const [k, v] = gk(id); return k === 'l' ? 'c:' + glink(v).target : k === 'g' ? 'gpos' : k === 'c' ? (v === 'root' ? 'domains' : 'c:' + S.container(v).parent) : k === 'r' ? 'results' : ['gpos', 'wmi', 'starter'].includes(k) ? 'c:root' : k === 'forest' ? null : 'forest'; };
  const curGpo = () => { const [k, v] = gk(gui.sel); return k === 'g' ? gpo(v) : k === 'l' ? gpo(glink(v).gpo) : null; };
  const linkIcon = l => l.enforced ? I.linkenf : I.link;

  function gpTree() {
    const G = GS(), n = (id, d, icon, label, x, kids, cls) => node(gui, id, d, icon, label, x, kids, cls);
    const cont = (c, d) => {
      const id = 'c:' + c.id, ks = S.state.containers.filter(k => k.parent === c.id && k.kind === 'ou').sort(byName), ls = linksOf(c.id), isDom = c.kind === 'domain';
      return n(id, d, isDom ? S.ic('domain') : G.block[c.id] ? I.oublock : S.ic('ou'), c.name, isDom ? 'gp.domain' : G.block[c.id] ? 'gp.block' : 'gp.ou', isDom || ls.length || ks.length) + (!gui.open[id] ? '' :
        ls.map(l => n('l:' + l.id, d + 1, linkIcon(l), gpo(l.gpo).name, l.enabled ? 'gp.link' : 'gp.link.disabled', false, l.enabled ? '' : 'gp-off')).join('') + ks.map(k => cont(k, d + 1)).join('') +
        (!isDom ? '' : n('gpos', d + 1, I.folder, 'Group Policy Objects', 'gp.gpos', true) + (gui.open.gpos ? G.gpos.slice().sort(byName).map(g => n('g:' + g.id, d + 2, I.gpo, g.name, 'gp.gpo')).join('') : '') +
          n('wmi', d + 1, I.folder, 'WMI Filters', 'gp.wmi') + n('starter', d + 1, I.folder, 'Starter GPOs', 'gp.starter')));
    };
    return `<div class="tn top" data-x="gp.window"><span class="tw"></span><span class="ti">${S.app('gpmc', 16)}</span>Group Policy Management</div>` +
      n('forest', 1, I.forest, 'Forest: ' + dom, 'gp.forest', true) + (!gui.open.forest ? '' :
        n('domains', 2, I.folder, 'Domains', 'gp.domains', true) + (gui.open.domains ? cont(S.container('root'), 3) : '') +
        n('sites', 2, I.folder, 'Sites', 'gp.sites') + n('modeling', 2, I.report, 'Group Policy Modeling', 'gp.modeling') +
        n('results', 2, I.report, 'Group Policy Results', 'gp.results', G.results.length > 0) + (gui.open.results ? G.results.map(r => n('r:' + r.id, 3, I.report, repName(r), 'gp.results.report')).join('') : ''));
  }
  const repName = r => { const c = S.obj(r.comp), u = r.user && S.obj(r.user); return (u ? u.sam + ' on ' : '') + (c ? c.name : '(deleted computer)'); };
  const grid = (heads, rows, cls, empty) => `<div class="gp-grid ${cls || ''}">${table(heads, rows, empty)}</div>`;
  const tabsHtml = (tabs, cur, kind) => `<div class="tabs gp-tabs">${tabs.map(t => `<button class="${cur === t[0] ? 'on' : ''}" data-act="tab" data-kind="${kind}" data-id="${t[0]}" data-x="${t[2]}">${t[1]}</button>`).join('')}</div>`;
  const yes = v => v ? 'Yes' : 'No';
  const deleg = rows => grid([['Name', 'gp.deleg.row'], ['Allowed Permissions', 'gp.deleg.row'], ['Inherited', 'gp.deleg.row']], rows.map(r => `<tr data-x="gp.deleg.row"><td><span class="ti">${S.ic('group')}</span>${h(r[0])}</td><td>${h(r[1])}</td><td>${r[2] || 'No'}</td></tr>`), 'tall');

  // The readable settings report of one GPO, laid out like the real "Settings" tab.
  function report(g) {
    const sideHtml = (side, title) => {
      const groups = fixed(g, side).map(p => ({ path: p[0], x: p[1], rows: p[2] }));
      ADM.filter(a => a.side === side && g.set[a.id]).forEach(a => { let gr = groups.find(x => x.path === a.path); if (!gr) groups.push(gr = { path: a.path, x: 'gp.set.adm', rows: [] }); gr.rows = gr.rows.concat([[a.name, g.set[a.id] + (a.opt && g.set[a.id] === 'Enabled' ? ' — ' + a.opt : '')]]); });
      return `<div class="gp-rsec" data-x="gp.set.${side}"><b>${title} (${sideOn(g, side) ? 'Enabled' : 'Disabled'})</b></div>` + (groups.length ? groups.map(gr => `<div class="gp-rgroup" data-x="${gr.x}"><div class="gp-rpath">${h(gr.path.split('/').join(' › '))}</div><table><thead><tr><th>Policy</th><th>Setting</th></tr></thead><tbody>${gr.rows.map(r => `<tr><td>${h(r[0])}</td><td>${h(r[1])}</td></tr>`).join('')}</tbody></table></div>`).join('') : '<p class="gp-none">No settings defined.</p>');
    };
    return `<div class="gp-rep"><div class="gp-rep-h"><b>${h(g.name)}</b><span>Data collected on: ${S.fmtDate(now())}</span></div>${sideHtml('comp', 'Computer Configuration')}${sideHtml('user', 'User Configuration')}</div>`;
  }

  function gpoPane(g, l) {
    const links = GS().links.filter(x => x.gpo === g.id);
    let body;
    if (gui.gtab === 'scope') body = `
      <fieldset class="gp-box" data-x="gp.scope.links"><legend>Links</legend>
        <p>Display links in this location: <select disabled><option>${h(dom)}</option></select></p><p>The following sites, domains, and OUs are linked to this GPO:</p>
        ${grid([['Location', 'gp.col.location'], ['Enforced', 'gp.col.enforced'], ['Link Enabled', 'gp.col.linkenabled'], ['Path', 'gp.col.path']], links.map(x => tr(gui, 'l:' + x.id, x.enabled ? 'gp.link' : 'gp.link.disabled', S.container(x.target).kind === 'domain' ? S.ic('domain') : S.ic('ou'), [h(S.container(x.target).name), yes(x.enforced), yes(x.enabled), h(S.pathOf(x.target))])), '', 'This GPO is not linked anywhere, so it applies to nobody.')}
      </fieldset>
      <fieldset class="gp-box" data-x="gp.scope.filter"><legend>Security Filtering</legend>
        <p>The settings in this GPO can only apply to the following groups, users, and computers:</p>
        <div class="gp-grid short"><table><thead><tr><th>Name</th></tr></thead><tbody>${g.filter.filter(f => f === 'auth' || S.obj(f)).map(f => `<tr data-fs="${h(f)}" class="${gui.fsel === f ? 'sel' : ''}" data-x="${f === 'auth' ? 'gp.filter.auth' : 'gp.filter.group'}"><td><span class="ti">${S.ic('group')}</span>${h(fname(f))}${f === 'auth' ? '' : ` (${h(S.NETBIOS)}\\${h(fname(f))})`}</td></tr>`).join('') || '<tr class="empty"><td>Nobody — this GPO cannot apply to anyone.</td></tr>'}</tbody></table></div>
        <div class="btnrow"><button class="btn" data-act="f-add" data-x="gp.filter.add">Add…</button><button class="btn" data-act="f-rem" data-x="gp.filter.remove">Remove</button><button class="btn" disabled>Properties</button></div>
      </fieldset>
      <fieldset class="gp-box" data-x="gp.scope.wmi"><legend>WMI Filtering</legend><p>This GPO is linked to the following WMI filter:</p><span class="inline"><select disabled><option>&lt;none&gt;</option></select><button class="btn" disabled>Open</button></span></fieldset>`;
    else if (gui.gtab === 'details') body = `<div class="gp-det">
      <div data-x="gp.det.domain"><span>Domain:</span><b>${h(dom)}</b></div><div data-x="gp.det.owner"><span>Owner:</span><b>${h(S.NETBIOS)}\\Domain Admins</b></div>
      <div data-x="gp.det.created"><span>Created:</span><b>${S.fmtDate(g.created)}</b></div><div data-x="gp.det.created"><span>Modified:</span><b>${S.fmtDate(g.modified)}</b></div>
      <div data-x="gp.det.version"><span>User version:</span><b>${g.uv} (AD), ${g.uv} (SYSVOL)</b></div><div data-x="gp.det.version"><span>Computer version:</span><b>${g.cv} (AD), ${g.cv} (SYSVOL)</b></div>
      <div data-x="gp.det.id"><span>Unique ID:</span><b>{${h(g.guid)}}</b></div>
      <div data-x="gp.det.status"><span>GPO Status:</span><select data-chg="status">${STATUS.map(s => `<option ${g.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
      <div data-x="gp.det.comment"><span>Comment:</span><b class="gp-comment">${h(g.comment) || '&nbsp;'}</b></div></div>`;
    else if (gui.gtab === 'settings') body = report(g);
    else body = `<p class="gp-lead">These groups and users have the specified permission for this GPO</p>` + deleg(g.filter.filter(f => f === 'auth' || S.obj(f)).map(f => [fname(f), 'Read (from Security Filtering)']).concat([['Domain Admins', 'Edit settings, delete, modify security'], ['Enterprise Admins', 'Edit settings, delete, modify security'], ['ENTERPRISE DOMAIN CONTROLLERS', 'Read'], ['SYSTEM', 'Edit settings, delete, modify security']]));
    return `<div class="gp-pane"><div class="gp-head" data-x="${l ? 'gp.link' : 'gp.gpo'}">${I.gpo}<b>${h(g.name)}</b>${l ? `<span>link on ${h(S.container(l.target).name)}${l.enabled ? '' : ' — link disabled'}${l.enforced ? ' — enforced' : ''}</span>` : ''}</div>
      ${tabsHtml([['scope', 'Scope', 'gp.tab.scope'], ['details', 'Details', 'gp.tab.details'], ['settings', 'Settings', 'gp.tab.settings'], ['delegation', 'Delegation', 'gp.tab.delegation']], gui.gtab, 'g')}<div class="gp-body" data-scroll="gpbody">${body}</div></div>`;
  }

  function contPane(c) {
    const G = GS(), ls = linksOf(c.id);
    let body;
    if (gui.ctab === 'linked') body = `<div class="gp-linked"><div class="gp-arrows" data-x="gp.order"><button data-act="l-top" title="Move link to top">⤒</button><button data-act="l-up" title="Move link up">▲</button><button data-act="l-down" title="Move link down">▼</button><button data-act="l-bottom" title="Move link to bottom">⤓</button></div>
      ${grid([['Link Order', 'gp.col.order'], ['GPO', 'gp.col.gponame'], ['Enforced', 'gp.col.enforced'], ['Link Enabled', 'gp.col.linkenabled'], ['GPO Status', 'gp.col.status'], ['WMI Filter', 'gp.col.wmi'], ['Modified', 'gp.col.modified'], ['Domain', 'gp.det.domain']],
        ls.map((l, i) => { const g = gpo(l.gpo); return `<tr data-id="l:${l.id}" data-x="${l.enabled ? 'gp.link' : 'gp.link.disabled'}" class="${gui.pick === 'l:' + l.id ? 'sel' : ''} ${l.enabled ? '' : 'off'}"><td>${i + 1}</td><td><span class="ti">${linkIcon(l)}</span>${h(g.name)}</td><td>${yes(l.enforced)}</td><td>${yes(l.enabled)}</td><td>${h(g.status)}</td><td>None</td><td>${S.fmtDate(g.modified)}</td><td>${h(dom)}</td></tr>`; }), 'tall', 'No GPOs are linked directly to this container. It still receives the ones inherited from above — see the Group Policy Inheritance tab.')}</div>`;
    else if (gui.ctab === 'inherit') body = `<p class="gp-lead">This list does not include any GPOs linked to sites. For more details, see Help.</p>${G.block[c.id] ? `<div class="gp-note" data-x="gp.block">${S.ic('info', 16)}<span><b>Block Inheritance is on.</b> GPOs linked above this container are ignored here, except links marked Enforced.</span></div>` : ''}
      ${grid([['Precedence', 'gp.col.precedence'], ['GPO', 'gp.col.gponame'], ['Location', 'gp.col.location'], ['GPO Status', 'gp.col.status'], ['WMI Filter', 'gp.col.wmi']], precedence(c.id).list.map((e, i) => `<tr data-id="l:${e.l.id}" data-x="gp.link"><td>${i + 1}${e.l.enforced ? ' (Enforced)' : ''}</td><td><span class="ti">${linkIcon(e.l)}</span>${h(e.g.name)}</td><td>${h(S.container(e.at).name)}</td><td>${h(e.g.status)}</td><td>None</td></tr>`), 'tall', 'No GPOs apply to this container.')}`;
    else body = `<p class="gp-lead">Permission: <select disabled><option>Link GPOs</option></select> &nbsp;The following groups and users have the selected permission for this ${c.kind === 'domain' ? 'domain' : 'organizational unit'}</p>` + deleg([['Domain Admins', 'This container only', 'No'], ['Enterprise Admins', 'This container and all child containers', c.kind === 'domain' ? 'No' : 'Yes'], ['SYSTEM', 'This container only', 'No']]);
    return `<div class="gp-pane"><div class="gp-head" data-x="${c.kind === 'domain' ? 'gp.domain' : 'gp.ou'}">${c.kind === 'domain' ? S.ic('domain') : G.block[c.id] ? I.oublock : S.ic('ou')}<b>${h(c.name)}</b>${G.block[c.id] ? '<span>inheritance blocked</span>' : ''}</div>
      ${tabsHtml([['linked', 'Linked Group Policy Objects', 'gp.tab.linked'], ['inherit', 'Group Policy Inheritance', 'gp.tab.inherit'], ['delegation', 'Delegation', 'gp.tab.delegation']], gui.ctab, 'c')}<div class="gp-body" data-scroll="gpbody">${body}</div></div>`;
  }

  // The report a Group Policy Results query produces for one computer (and one user on it).
  function resultPane(r) {
    const c = S.obj(r.comp), u = r.user && S.obj(r.user);
    if (!c) return `<div class="gp-pane"><div class="gp-info"><h3>Group Policy Results</h3><p>The computer this report was collected from no longer exists in the domain.</p></div></div>`;
    const stale = c.issues && c.issues.gpo, last = new Date(Date.now() - (stale ? 9 * DAY : 14 * 60000)).toISOString();
    const part = (o, side, title, who, groups) => {
      const e = evalFor(o, side);
      return `<h4>${title}</h4><table class="gp-kv"><tr><th>${side === 'comp' ? 'Computer name' : 'User name'}</th><td>${h(S.NETBIOS)}\\${h(who)}</td></tr><tr><th>Domain</th><td>${h(dom)}</td></tr>${side === 'comp' ? '<tr><th>Site</th><td>Default-First-Site-Name</td></tr>' : ''}<tr><th>Organizational Unit</th><td>${h(S.pathOf(o.parent))}</td></tr><tr data-x="gp.rep.groups"><th>Security Group Membership</th><td>${h(groups.join(', '))}</td></tr></table>
        <h5 data-x="gp.rep.component">Component Status</h5><table class="gp-kv"><tr data-x="gp.rep.component"><th>Group Policy Infrastructure</th><td>${stale ? '<span class="bad">Warning</span> — the last refresh failed; settings shown are from the last successful one' : 'Success'}</td></tr><tr data-x="gp.rep.stale"><th>Last time Group Policy was processed</th><td>${S.fmtDate(last)}</td></tr><tr><th>Group Policy was applied from</th><td>${h(DC)}</td></tr></table>
        <h5 data-x="gp.rep.applied">Applied GPOs</h5>${grid([['Name', 'gp.col.gponame'], ['Link Location', 'gp.col.location'], ['Revision', 'gp.col.revision']], e.applied.map(x => `<tr data-x="gp.rep.applied"><td><span class="ti">${I.gpo}</span>${h(x.g.name)}</td><td>${h(S.pathOf(x.at))}</td><td>AD (${side === 'comp' ? x.g.cv : x.g.uv}), SYSVOL (${side === 'comp' ? x.g.cv : x.g.uv})</td></tr>`), '', 'None')}
        <h5 data-x="gp.rep.denied">Denied GPOs</h5>${grid([['Name', 'gp.col.gponame'], ['Link Location', 'gp.col.location'], ['Reason Denied', 'gp.col.reason']], e.denied.map(x => `<tr data-x="gp.rep.denied"><td><span class="ti">${I.gpo}</span>${h(x.g.name)}</td><td>${h(S.pathOf(x.at))}</td><td>${x.why}</td></tr>`), '', 'None')}`;
    };
    const names = o => S.groupsOf(o.id).map(g => g.name);
    return `<div class="gp-pane"><div class="gp-head" data-x="gp.results.report">${I.report}<b>${h(repName(r))}</b></div><div class="tabs gp-tabs"><button class="on" data-x="gp.results.report">Summary</button><button disabled>Details</button><button disabled>Policy Events</button></div>
      <div class="gp-body" data-scroll="gpbody"><div class="gp-rep"><div class="gp-rep-h"><b>${u ? h(S.NETBIOS + '\\' + u.sam) + ' on ' : ''}${h(S.NETBIOS)}\\${h(c.name)}</b><span>Data collected on: ${S.fmtDate(r.at)}</span></div>
      ${stale ? `<div class="gp-note warn" data-x="gp.rep.stale">${S.ic('warn', 16)}<span><b>This computer has not refreshed Group Policy for 9 days.</b> Newer versions of its GPOs exist on the domain controller. Run <code>gpupdate /force</code> on it, or right-click its OU here and choose Group Policy Update…</span></div>` : ''}
      ${part(c, 'comp', 'Computer Details', c.name, ['Domain Computers'].concat(names(c)))}${u && u.parent ? part(u, 'user', 'User Details', u.sam, ['Domain Users'].concat(names(u))) : '<h4>User Details</h4><p class="gp-none">User policy settings were not requested for this report.</p>'}</div></div></div>`;
  }

  function gpRight() {
    const [k, v] = gk(gui.sel), G = GS();
    if (k === 'l') return gpoPane(gpo(glink(v).gpo), glink(v));
    if (k === 'g') return gpoPane(gpo(v), null);
    if (k === 'c') return contPane(S.container(v));
    if (k === 'r') return resultPane(G.results.find(r => r.id === v));
    if (k === 'gpos') return `<div class="gp-pane"><div class="gp-head" data-x="gp.gpos">${I.folder}<b>Group Policy Objects in ${h(dom)}</b></div><div class="tabs gp-tabs"><button class="on" data-x="gp.gpos">Contents</button><button disabled>Delegation</button></div><div class="gp-body" data-scroll="gpbody">
      ${grid([['Name', 'gp.col.gponame'], ['GPO Status', 'gp.col.status'], ['WMI Filter', 'gp.col.wmi'], ['Modified', 'gp.col.modified'], ['Owner', 'gp.det.owner']], G.gpos.slice().sort(byName).map(g => tr(gui, 'g:' + g.id, 'gp.gpo', I.gpo, [h(g.name), h(g.status), 'None', S.fmtDate(g.modified), h(S.NETBIOS) + '\\Domain Admins'])), 'tall')}</div></div>`;
    if (k === 'results') return `<div class="gp-pane"><div class="gp-info" data-x="gp.results"><h3>Group Policy Results</h3><p>Group Policy Results asks a real computer which policy settings it actually applied for a user — the graphical version of <code>gpresult</code>. Use it when a setting "is not working" on one PC.</p><p><button class="btn" data-act="wizard" data-x="gp.m.wizard">Group Policy Results Wizard…</button></p>
      ${grid([['Name', 'gp.results.report'], ['Collected', 'gp.results.report']], G.results.map(r => tr(gui, 'r:' + r.id, 'gp.results.report', I.report, [h(repName(r)), S.fmtDate(r.at)])), '', 'No reports yet. Run the wizard to create one.')}</div></div>`;
    const INFO = {
      forest: ['Forest: ' + dom, 'A forest is the top of an Active Directory. Brightwave has one forest containing one domain. Expand <b>Domains</b> to work with Group Policy.', 'gp.forest'],
      domains: ['Domains', 'The domains in this forest. Group Policy Objects are stored per domain and linked to the domain itself or to its organizational units.', 'gp.domains'],
      sites: ['Sites', 'GPOs can also be linked to an Active Directory site (a physical location). Brightwave has a single site and links nothing to it — almost nobody does.', 'gp.sites'],
      modeling: ['Group Policy Modeling', 'Modeling simulates what <i>would</i> apply if you moved a user or computer, or changed group membership — a "what if" planner. It needs no contact with the PC. Not part of this simulation; use Group Policy Results to see what really applied.', 'gp.modeling'],
      wmi: ['WMI Filters', 'A WMI filter is a query the PC must answer "yes" to before a GPO applies — for example "only laptops" or "only Windows 11". There are no WMI filters in this domain.', 'gp.wmi'],
      starter: ['Starter GPOs', 'Templates of Administrative Template settings that new GPOs can be created from. The Starter GPOs folder has not been created in this domain.', 'gp.starter']
    }[k] || ['Group Policy Management', '', 'gp.window'];
    return `<div class="gp-pane"><div class="gp-info" data-x="${INFO[2]}"><h3>${h(INFO[0])}</h3><p>${INFO[1]}</p></div></div>`;
  }

  S.views.gpmc = {
    render(root) {
      if (!gpValid(gui.sel)) { gui.sel = 'c:root'; gui.pick = null; }
      const here = gk(gui.sel)[0] === 'c' ? S.pathOf(gk(gui.sel)[1]) : gui.sel === 'gpos' ? GS().gpos.length + ' Group Policy objects' : '';
      root.innerHTML = mmc({
        app: 'gpmc', p: 'gp', title: GPM, tree: gpTree(), right: gpRight(),
        tools: tb('back', 'back', 'Back', 'gp.tb.back', !gui.back.length) + tb('fwd', 'fwd', 'Forward', 'gp.tb.back', !gui.fwd.length) + tb('up', 'up', 'Up one level', 'gp.tb.up', !gpParent(gui.sel)) + '<span class="tsep"></span>' + tb('del', 'del', 'Delete', 'gp.tb.delete') + tb('refresh', 'refresh', 'Refresh', 'gp.tb.refresh') + tb('help', 'help', 'Help', 'gp.window'),
        status: `<span>${h(here)}</span><span>Domain controller: ${h(DC)}</span><span>Tip: right-click an OU, a link or a GPO for its actions</span>`
      });
      root.onclick = e => {
        const a = e.target.closest('[data-act]');
        if (a) return gpAct(a.dataset.act, a.dataset.id, e, a);
        const fs = e.target.closest('tr[data-fs]');
        if (fs) { gui.fsel = fs.dataset.fs; S.$$('tr.sel', fs.closest('table')).forEach(x => x.classList.remove('sel')); fs.classList.add('sel'); }
        else pickRow(gui, root, e);
      };
      root.ondblclick = e => { const r = e.target.closest('tr[data-id]'); if (r && gpValid(r.dataset.id)) { go(gui, r.dataset.id); gui.open[gpParent(r.dataset.id)] = 1; S.render('gpmc'); } };
      root.oncontextmenu = e => {
        const r = pickRow(gui, root, e), tn = e.target.closest('.tn[data-id]');
        if (r) S.ctx(e, gpMenu(r.dataset.id)); else if (tn) S.ctx(e, gpMenu(tn.dataset.id)); else if (e.target.closest('.gp-pane')) S.ctx(e, gpMenu(gui.sel));
      };
      root.onchange = e => { const s = e.target.closest('[data-chg="status"]'), g = curGpo(); if (s && g) setStatus(g, s.value); };
    }
  };

  function gpAct(name, id, e, el) {
    if (stdMenu(name, e, el, { app: 'gpmc', p: 'gp', name: GPM })) return;
    if (name === 'm-action') return S.ctx(e, gpMenu(gui.pick && gpValid(gui.pick) ? gui.pick : gui.sel), el);
    if (name === 'help') return S.explain('gp.window', true);
    if (name === 'f-add') return filterAdd(curGpo());
    if (name === 'f-rem') return filterRemove(curGpo());
    if (name === 'wizard') return resultsWizard();
    if (name.startsWith('l-')) return moveLink(name.slice(2));
    if (name === 'del') { const t = gui.pick && gpValid(gui.pick) ? gui.pick : gui.sel, [k, v] = gk(t); return k === 'l' ? delLink(glink(v)) : k === 'g' ? delGpo(gpo(v)) : S.alert(GPM, 'Select a GPO or a GPO link first.'); }
    if (name === 'sel') {
      // The real console warns you the first time you click a link: you are about to look at the GPO itself.
      if (id.startsWith('l:') && !gui.warned) { gui.warned = true; S.explain('gp.link', true); S.alert('Group Policy Management Console', 'You have selected a link to a Group Policy Object (GPO). Except for changes to link properties, changes you make here are global to the GPO, and will impact all other locations where this GPO is linked.'); }
      go(gui, id); gui.open[id] = 1; gui.fsel = null;
    }
    else if (name === 'tog') gui.open[id] = !gui.open[id];
    else if (name === 'back') step(gui, gui.back, gui.fwd);
    else if (name === 'fwd') step(gui, gui.fwd, gui.back);
    else if (name === 'up') go(gui, gpParent(gui.sel));
    else if (name === 'tab') { if (el.dataset.kind === 'c') gui.ctab = id; else gui.gtab = id; }
    else if (name === 'refresh') S.toast('Policy data re-read from ' + h(DC) + '.', '', GPM);
    S.render('gpmc');
  }

  // Right-click menus — the same entries the real console shows.
  function gpMenu(id) {
    const [k, v] = gk(id), G = GS(), refresh = { label: 'Refresh', x: 'gp.tb.refresh', onClick: () => S.render('gpmc') };
    if (k === 'c') {
      const c = S.container(v);
      return [
        { label: 'Create a GPO in this domain, and Link it here…', x: 'gp.m.create', onClick: () => newGpo(v) },
        { label: 'Link an Existing GPO…', x: 'gp.m.linkexisting', onClick: () => linkExisting(c) },
        { label: 'Block Inheritance', x: 'gp.m.block', checked: !!G.block[v], disabled: c.kind === 'domain', onClick: () => toggleBlock(c) },
        { label: 'Group Policy Update…', x: 'gp.m.update', disabled: c.kind !== 'ou', onClick: () => gpUpdate(c) },
        { sep: 1 }, { label: 'Group Policy Modeling Wizard…', disabled: true }, { label: 'New Organizational Unit', disabled: true }, { sep: 1 }, refresh, { label: 'Properties', disabled: true }];
    }
    if (k === 'l') {
      const l = glink(v), g = gpo(l.gpo);
      return [
        { label: 'Edit…', x: 'gp.m.edit', onClick: () => editor(g) },
        { label: 'Enforced', x: 'gp.m.enforced', checked: l.enforced, onClick: () => setLink(l, 'enforced') },
        { label: 'Link Enabled', x: 'gp.m.linkenabled', checked: l.enabled, onClick: () => setLink(l, 'enabled') },
        { label: 'Save Report…', disabled: true }, { sep: 1 },
        { label: 'Delete', x: 'gp.m.deletelink', onClick: () => delLink(l) }, { label: 'Rename', x: 'gp.m.rename', onClick: () => rename(g) }, refresh];
    }
    if (k === 'g') {
      const g = gpo(v);
      return [
        { label: 'Edit…', x: 'gp.m.edit', onClick: () => editor(g) },
        { label: 'GPO Status', x: 'gp.m.status', sub: STATUS.map(s => ({ label: s, checked: g.status === s, x: 'gp.m.status', onClick: () => setStatus(g, s) })) },
        { sep: 1 }, { label: 'Back Up…', x: 'gp.m.backup', onClick: () => backup([g]) }, { label: 'Restore from Backup…', disabled: true }, { label: 'Import Settings…', disabled: true }, { label: 'Save Report…', disabled: true }, { sep: 1 },
        { label: 'Copy', disabled: true }, { label: 'Delete', x: 'gp.m.deletegpo', onClick: () => delGpo(g) }, { label: 'Rename', x: 'gp.m.rename', onClick: () => rename(g) }, refresh];
    }
    if (k === 'gpos') return [{ label: 'New', x: 'gp.m.new', onClick: () => newGpo(null) }, { label: 'Back Up All…', x: 'gp.m.backup', onClick: () => backup(G.gpos) }, { label: 'Manage Backups…', disabled: true }, { sep: 1 }, refresh];
    if (k === 'results') return [{ label: 'Group Policy Results Wizard…', x: 'gp.m.wizard', onClick: resultsWizard }, { sep: 1 }, refresh];
    if (k === 'r') return [{ label: 'Rerun Query', x: 'gp.m.wizard', onClick: () => { G.results.find(r => r.id === v).at = now(); S.save(); S.render('gpmc'); } }, { label: 'Save Report…', disabled: true }, { sep: 1 }, { label: 'Delete', onClick: () => { G.results = G.results.filter(r => r.id !== v); S.save(); S.render('gpmc'); } }];
    return [refresh, { label: 'Help', onClick: () => S.explain('gp.window', true) }];
  }

  // ---- changes ------------------------------------------------------------------
  function newGpo(target) {
    S.modal({
      title: 'New GPO', width: 380, body: `<div class="frm"><label data-x="gp.new.name">Name:<input type="text" data-f="name" value="New Group Policy Object"></label><label data-x="gp.new.starter">Source Starter GPO:<select disabled><option>(none)</option></select></label></div>`,
      buttons: [{
        label: 'OK', primary: true, onClick: m => {
          const G = GS(), name = val(m, 'name');
          if (!name) return stop('New GPO', 'Type a name for the new Group Policy Object.');
          if (G.gpos.some(g => g.name.toLowerCase() === name.toLowerCase())) return stop('New GPO', `A Group Policy Object named <b>${h(name)}</b> already exists in this domain. Choose a different name so the two cannot be confused.`);
          const g = { id: 'n' + G.seq++, name, guid: guid(), created: now(), modified: now(), cv: 0, uv: 0, status: STATUS[0], filter: ['auth'], set: {}, comment: '' };
          G.gpos.push(g);
          let l = null;
          if (target) { l = { id: 'k' + G.seq++, gpo: g.id, target, enabled: true, enforced: false }; G.links.push(l); gui.open['c:' + target] = 1; go(gui, 'l:' + l.id); gui.warned = true; } else { gui.open.gpos = 1; go(gui, 'g:' + g.id); }
          S.did(`Created GPO ${name}`, `<p>A new, <b>empty</b> Group Policy Object was created: an object in Active Directory plus a folder named <code>{${g.guid}}</code> in the SYSVOL share of every domain controller.</p>${l ? `<p>It was also <b>linked</b> to <code>${h(S.pathOf(target))}</code>. A GPO does nothing until it is linked; from now on every user and computer in that container (and below) reads it at their next policy refresh.</p>` : '<p>It is <b>not linked</b> anywhere yet, so it applies to nobody. Link it to an OU when its settings are ready.</p>'}<p>It contains no settings yet — right-click it and choose <b>Edit…</b>.</p>`);
          S.commit();
        }
      }, { label: 'Cancel' }]
    });
  }
  function linkExisting(c) {
    const here = linksOf(c.id).map(l => l.gpo), items = GS().gpos.filter(g => !here.includes(g.id)).sort(byName).map(g => ({ id: g.id, label: g.name, sub: g.status, icon: I.gpo }));
    if (!items.length) return S.alert('Select GPO', 'Every Group Policy Object in this domain is already linked to this container.');
    S.pick({
      title: 'Select GPO', theme: 'win', prompt: `Look in this domain: ${dom} — Group Policy objects:`, items, x: 'gp.m.linkexisting', onPick: ids => {
        const G = GS();
        ids.forEach(id => G.links.push({ id: 'k' + G.seq++, gpo: id, target: c.id, enabled: true, enforced: false }));
        gui.open['c:' + c.id] = 1;
        S.did(`Linked ${ids.map(id => gpo(id).name).join(', ')} to ${c.name}`, `<p>The link was added to the <code>gPLink</code> attribute of <code>${h(S.pathOf(c.id))}</code>. Nothing was copied: the same GPO can be linked in many places, and editing it changes all of them at once.</p><p>New links go to the <b>bottom</b> of the link order (lowest priority in this container). Computers and users below pick it up at their next refresh — within about 90 minutes, or immediately with <code>gpupdate /force</code>.</p>`);
        S.commit();
      }
    });
  }
  function toggleBlock(c) {
    const G = GS(), on = !G.block[c.id];
    if (on) G.block[c.id] = true; else delete G.block[c.id];
    S.did(`${on ? 'Blocked' : 'Unblocked'} inheritance on ${c.name}`, on
      ? `<p><code>gPOptions</code> on the OU was set to 1. GPOs linked to the domain and to parent OUs no longer reach <b>${h(c.name)}</b> — only the GPOs linked to it (and below) apply.</p><p>The exception is any link marked <b>Enforced</b>: enforced always wins over Block Inheritance. Note that this also cuts off the Default Domain Policy's non-password settings.</p>`
      : `<p>${h(c.name)} receives the GPOs linked above it again.</p>`);
    S.commit();
  }
  function setLink(l, prop) {
    const g = gpo(l.gpo), at = S.container(l.target);
    l[prop] = !l[prop];
    S.did(`${prop === 'enforced' ? (l.enforced ? 'Enforced' : 'Stopped enforcing') : (l.enabled ? 'Enabled' : 'Disabled')} the link of ${g.name} on ${at.name}`, prop === 'enforced'
      ? (l.enforced ? `<p>This link is now <b>Enforced</b> (the old name is "No Override"). Its settings win over every GPO linked lower down, and Block Inheritance cannot keep it out.</p><p>Use it sparingly — for settings security insists on. A domain full of enforced links is very hard to troubleshoot.</p>` : '<p>The link follows the normal rules again: GPOs linked closer to the user or computer win, and Block Inheritance can stop it.</p>')
      : (l.enabled ? `<p>The link is active again. Users and computers in <code>${h(S.pathOf(l.target))}</code> apply <b>${h(g.name)}</b> at their next refresh.</p>` : `<p>The link stays in place but is ignored, so <b>${h(g.name)}</b> stops applying to <code>${h(S.pathOf(l.target))}</code>. Other containers that link the same GPO are not affected.</p><p>Disabling a link is the safe way to test "is this GPO causing the problem?" — nothing is deleted and one click brings it back. Policy settings are removed from PCs at their next refresh; some preferences (like mapped drives) stay until removed.</p>`));
    S.commit();
  }
  function delLink(l) {
    const g = gpo(l.gpo), at = S.container(l.target);
    S.confirm(GPM, 'Do you want to delete this link?<br>This will not delete the GPO itself.', () => {
      GS().links = GS().links.filter(x => x.id !== l.id);
      if (gui.sel === 'l:' + l.id) gui.sel = 'c:' + l.target;
      S.did(`Removed the link of ${g.name} from ${at.name}`, `<p>Only the link was removed. The GPO <b>${h(g.name)}</b> still exists under <i>Group Policy Objects</i> and keeps working wherever else it is linked.</p><p>Users and computers in <code>${h(S.pathOf(l.target))}</code> lose its settings at their next refresh.</p>`);
      S.commit();
    });
  }
  function delGpo(g) {
    if (g.builtin) return stop(GPM, `<b>${h(g.name)}</b> is one of the two default GPOs every domain depends on. It cannot be deleted.<br><br>If its settings are wrong, edit it — or better, leave it alone and put your settings in a GPO of your own.`);
    S.confirm(GPM, `Do you want to delete this GPO and all links to it in this domain? This will not delete links in other domains.<br><br><b>${h(g.name)}</b>`, () => {
      const G = GS(), n = G.links.filter(l => l.gpo === g.id).length;
      G.links = G.links.filter(l => l.gpo !== g.id); G.gpos = G.gpos.filter(x => x.id !== g.id);
      gui.sel = 'gpos'; gui.pick = null;
      S.did(`Deleted GPO ${g.name}`, `<p>The GPO, its folder in SYSVOL and its ${n} link${n === 1 ? '' : 's'} were deleted. There is no recycle bin for GPOs: the only way back is a <b>backup</b> made beforehand (right-click › Back Up…).</p>`);
      S.commit();
    });
  }
  function rename(g) {
    S.modal({
      title: 'Rename GPO', width: 380, body: `<div class="frm"><label data-x="gp.m.rename">Name:<input type="text" data-f="name" value="${h(g.name)}"></label></div>`,
      buttons: [{
        label: 'OK', primary: true, onClick: m => {
          const name = val(m, 'name'), old = g.name;
          if (!name) return stop('Rename GPO', 'The name cannot be empty.');
          if (GS().gpos.some(x => x !== g && x.name.toLowerCase() === name.toLowerCase())) return stop('Rename GPO', `A Group Policy Object named <b>${h(name)}</b> already exists.`);
          if (name === old) return;
          g.name = name; g.modified = now();
          S.did(`Renamed GPO ${old} to ${name}`, `<p>Only the display name changed. Computers identify a GPO by its unique ID <code>{${h(g.guid)}}</code>, so every link keeps working. The name is global: it changed everywhere this GPO is linked.</p>`);
          S.commit();
        }
      }, { label: 'Cancel' }]
    });
  }
  function setStatus(g, s) {
    if (g.status === s) return;
    S.confirm(GPM, `Do you want to change the status for this GPO to: <b>${s}</b>?`, () => {
      g.status = s; g.modified = now();
      S.did(`GPO status of ${g.name}: ${s}`, s === STATUS[0] ? '<p>Both halves of the GPO — Computer Configuration and User Configuration — are processed again.</p>' : s === STATUS[3] ? '<p>The whole GPO is switched off <b>everywhere it is linked</b>. Compare with disabling a link, which only switches it off for one container.</p>' : `<p>Clients now skip that half of the GPO completely. Admins do this to a GPO that only has settings in the other half: it saves a little processing at every sign-in.</p><p><gl-i class=warn></gl-i> If the disabled half does contain settings, they silently stop applying — a classic cause of "the policy shows as applied but nothing happens".</p>`);
      S.commit();
    });
    S.render('gpmc');   // puts the drop-down back if the answer is No
  }
  function moveLink(dir) {
    const [k, cid] = gk(gui.sel), l = gui.pick && gui.pick.startsWith('l:') ? glink(gui.pick.slice(2)) : null;
    if (k !== 'c' || !l || l.target !== cid) return S.alert(GPM, 'Select a link in the list first, then use the arrows to change its link order.');
    const arr = linksOf(cid), i = arr.indexOf(l), j = dir === 'top' ? 0 : dir === 'bottom' ? arr.length - 1 : dir === 'up' ? i - 1 : i + 1;
    if (j < 0 || j >= arr.length || j === i) return;
    arr.splice(i, 1); arr.splice(j, 0, l);
    GS().links = GS().links.filter(x => x.target !== cid || !gpo(x.gpo)).concat(arr);
    S.did(`Changed link order on ${S.container(cid).name}`, `<p><b>${h(gpo(l.gpo).name)}</b> is now link order ${j + 1}. When two GPOs linked to the same container set the same setting differently, the one with the <b>lowest</b> link order number wins (it is processed last).</p>`);
    S.commit();
  }
  function filterAdd(g) {
    const items = (g.filter.includes('auth') ? [] : [{ id: 'auth', label: 'Authenticated Users', sub: 'Everyone signed in to the domain — users and computers', icon: S.ic('group') }]).concat(S.all('group').filter(x => !g.filter.includes(x.id)).sort(byName).map(x => ({ id: x.id, label: x.name, sub: x.desc, icon: S.ic('group') })));
    S.pick({
      title: 'Select User, Computer, or Group', types: 'User, Group, or Built-in security principal', x: 'gp.filter.add', items, onPick: ids => {
        ids.forEach(id => g.filter.push(id)); touch(g);
        S.did(`Security filtering of ${g.name}: added ${ids.map(fname).join(', ')}`, `<p>${ids.map(i => '<b>' + h(fname(i)) + '</b>').join(', ')} now ${ids.length > 1 ? 'have' : 'has'} the <i>Read</i> and <i>Apply group policy</i> permissions on the GPO. A user or computer must be inside the linked OU <b>and</b> pass this filter to get the settings.</p>${g.filter.includes('auth') && ids.some(i => i !== 'auth') ? '<p><gl-i class=warn></gl-i> <b>Authenticated Users</b> is still in the list, so the GPO still applies to everyone. To limit it to the group, remove Authenticated Users.</p>' : ''}`);
        S.commit();
      }
    });
  }
  function filterRemove(g) {
    const f = gui.fsel;
    if (!f || !g.filter.includes(f)) return S.alert(GPM, 'Select a name in the Security Filtering list first.');
    S.confirm(GPM, 'Do you want to remove this delegation privilege?', () => {
      g.filter = g.filter.filter(x => x !== f); gui.fsel = null; touch(g);
      S.did(`Security filtering of ${g.name}: removed ${fname(f)}`, `<p><b>${h(fname(f))}</b> can no longer apply this GPO.</p>${g.filter.length ? `<p>It now applies only to: ${g.filter.map(x => h(fname(x))).join(', ')} — and only to those of them inside the linked OUs.</p>` : '<p><gl-i class=warn></gl-i> The list is empty: the GPO now applies to <b>nobody</b>.</p>'}`);
      S.commit();
      if (f === 'auth') S.alert(GPM, 'You removed <b>Authenticated Users</b> from Security Filtering.<br><br>Computers must still be able to <i>read</i> a GPO to deliver its user settings. In a real domain, add <b>Domain Computers</b> with Read permission on the Delegation tab, or the GPO will silently stop applying.', undefined, 'warn');
    });
  }
  function backup(gs) {
    S.modal({
      title: 'Back Up Group Policy Object', width: 440, body: `<div class="frm"><p class="note">Enter the name of the folder in which you want to store backup versions of ${gs.length === 1 ? 'this Group Policy Object (GPO)' : 'all ' + gs.length + ' Group Policy Objects'}.</p><label data-x="gp.m.backup">Location:<input type="text" data-f="loc" value="\\\\BW-FS01\\IT$\\GPO-Backups"></label><label data-x="gp.m.backup">Description:<input type="text" data-f="desc" value="Before change — ${new Date().toLocaleDateString()}"></label></div>`,
      buttons: [{
        label: 'Back Up', primary: true, onClick: m => {
          const loc = val(m, 'loc');
          if (!loc) return stop('Back Up Group Policy Object', 'Enter a location for the backup.');
          S.did(`Backed up ${gs.length === 1 ? gs[0].name : gs.length + ' GPOs'}`, `<p>A copy of the settings, the security filtering and a report of ${gs.length === 1 ? 'the GPO' : 'each GPO'} was written to <code>${h(loc)}</code>.</p><p>A backup does <b>not</b> include the links. Take one before every change: restoring it is the only undo Group Policy has.</p>`);
          S.alert('Backup', `<b>Backup progress: Completed</b><br><br>${gs.map(g => 'GPO: ' + h(g.name) + ' … Succeeded').join('<br>')}<br><br>${gs.length} GPO${gs.length === 1 ? ' was' : 's were'} successfully backed up.<br>0 GPOs were not backed up.`);
        }
      }, { label: 'Cancel' }]
    });
  }
  // Right-click an OU › Group Policy Update: makes every computer in it run gpupdate /force now.
  function gpUpdate(c) {
    const pcs = S.all('computer').filter(x => S.isUnder(x.parent, c.id)).sort(byName);
    if (!pcs.length) return S.alert('Force Group Policy update', `There are no computer objects in <b>${h(c.name)}</b> or the containers below it, so there is nothing to update.<br><br>This command works on <i>computers</i>. An OU that only holds users has none.`);
    S.confirm('Force Group Policy update', `You have selected to force a Group Policy update on all computers within the <b>${h(c.name)}</b> OU and all subcontainers.<br><br>Computer policy and user policy settings will be refreshed on the following number of computers: <b>${pcs.length}</b><br><br>Are you sure you want to update policy for these computers?`, () => {
      const res = pcs.map(p => ({ p, err: p.id !== S.MYPC && !S.reachable(p) ? ['800706ba', 'The RPC server is unavailable.'] : p.trustBroken ? ['80070005', 'Access is denied.'] : null }));
      const ok = res.filter(r => !r.err), fixed2 = ok.filter(r => r.p.issues.gpo);
      ok.forEach(r => { r.p.issues.gpo = false; });
      S.did(`Forced a Group Policy update on ${c.name}`, `<p>The console created a scheduled task on each computer that runs <code>gpupdate /force</code> within 10 minutes (instantly in this simulator). <b>${ok.length}</b> of ${pcs.length} computers accepted it.</p>${fixed2.length ? `<p><gl-i class=ok></gl-i> ${fixed2.map(r => '<b>' + h(r.p.name) + '</b>').join(', ')} had not refreshed for days and ${fixed2.length > 1 ? 'have' : 'has'} now applied the current policies.</p>` : ''}${res.length > ok.length ? '<p>The failures are computers the console could not reach: switched off, off the network, or no longer trusted by the domain. They will catch up by themselves at their next start-up — if they can talk to a domain controller.</p>' : ''}`);
      S.commit();
      S.modal({
        title: 'Remote Group Policy update results', width: 560, body: `<p class="gp-lead" data-x="gp.upd.result">Succeeded: <b>${ok.length}</b> &nbsp; Failed: <b>${res.length - ok.length}</b></p>${grid([['Computer Name', 'gp.upd.result'], ['Error Code', 'gp.upd.result'], ['Error Description', 'gp.upd.result']], res.map(r => `<tr data-x="gp.upd.result"><td><span class="ti">${S.ic('computer')}</span>${h(fq(r.p.name))}</td><td>${r.err ? r.err[0] : ''}</td><td>${r.err ? '<span class="bad">' + r.err[1] + '</span>' : 'Succeeded'}</td></tr>`), 'tall')}`,
        buttons: [{ label: 'Close', primary: true }]
      });
    });
  }

  // ---- Group Policy Management Editor --------------------------------------------
  function editor(g) {
    const eo = { 'comp|': 1, 'user|': 1 };                        // which folders are open
    let es = 'comp|', cur = [];                                    // the selected folder ("comp|Policies/…") and the rows it shows
    const RANK = ['Software Settings', 'Windows Settings', 'Administrative Templates'];
    const cmp = (a, b) => { const i = RANK.indexOf(a), j = RANK.indexOf(b); return i >= 0 && j >= 0 ? i - j : a.localeCompare(b); };
    const paths = side => { const set = new Set([POL + 'Software Settings', POL + 'Windows Settings/Scripts', PREF + 'Windows Settings', PREF + 'Control Panel Settings']); Object.values(FIXED).forEach(f => f[side].forEach(p => set.add(p[0]))); ADM.forEach(a => { if (a.side === side) set.add(a.path); }); return [...set]; };
    const kidsOf = (side, path) => { const pre = path ? path + '/' : ''; return [...new Set(paths(side).filter(p => p.startsWith(pre)).map(p => p.slice(pre.length).split('/')[0]))].sort(cmp); };
    const rowsFor = (side, path) => {
      const names = new Map(), rows = [];
      // Security settings list every policy of that kind; the ones this GPO leaves alone show "Not Defined".
      Object.keys(FIXED).forEach(id => FIXED[id][side].forEach(p => { if (p[0] !== path || (id !== g.id && !path.startsWith(SEC))) return; p[2].forEach(r => { const c = names.get(r[0]) || { x: p[1] }; if (id === g.id) c.v = r[1]; names.set(r[0], c); }); }));
      names.forEach((o, n) => rows.push({ name: n, val: o.v || 'Not Defined', x: o.x }));
      ADM.filter(a => a.side === side && a.path === path).forEach(a => rows.push({ name: a.name, val: g.set[a.id] || 'Not configured', x: 'gp.set.adm', adm: a }));
      return rows;
    };
    const branch = (side, path, depth) => kidsOf(side, path).map(n => { const p = (path ? path + '/' : '') + n, id = side + '|' + p, ks = kidsOf(side, p).length; return `<div class="tn ${es === id ? 'sel' : ''}" style="padding-left:${6 + depth * 14}px" data-ed="${h(id)}" data-x="gp.ed.folder"><span class="tw ${eo[id] ? 'open' : ''}" ${ks ? `data-tog="${h(id)}"` : ''}>${ks ? (eo[id] ? '◢' : '▷') : ''}</span><span class="ti">${I.folder}</span>${h(n)}</div>` + (eo[id] ? branch(side, p, depth + 1) : ''); }).join('');
    const top = (side, label) => `<div class="tn ${es === side + '|' ? 'sel' : ''}" style="padding-left:20px" data-ed="${side}|" data-x="gp.set.${side}"><span class="tw ${eo[side + '|'] ? 'open' : ''}" data-tog="${side}|">${eo[side + '|'] ? '◢' : '▷'}</span><span class="ti">${S.ic(side === 'comp' ? 'computer' : 'user')}</span>${label}</div>` + (eo[side + '|'] ? branch(side, '', 2) : '');
    const m = S.modal({ title: 'Group Policy Management Editor', width: 860, cls: 'gp-edwin', body: '', buttons: [{ label: 'Close', primary: true }] });
    function draw() {
      const i = es.indexOf('|'), side = es.slice(0, i), path = es.slice(i + 1), sub = kidsOf(side, path);
      cur = path ? rowsFor(side, path) : [];
      const adm = cur.some(r => r.adm) || path.startsWith(ADMT);
      m.body.innerHTML = `<div class="gp-ed" data-x="gp.ed.window"><div class="mmc-tree gp-ed-tree"><div class="tn top" data-x="gp.ed.window"><span class="tw"></span><span class="ti">${I.gpo}</span>${h(g.name)} [${h(DC.toUpperCase())}] Policy</div>${top('comp', 'Computer Configuration')}${top('user', 'User Configuration')}</div>
        <div class="mmc-list gp-ed-list">${cur.length ? table(adm ? [['Setting', 'gp.set.adm'], ['State', 'gp.ed.state']] : [['Policy', 'gp.ed.folder'], ['Policy Setting', 'gp.ed.state']], cur.map((r, n) => `<tr data-i="${n}" data-x="${r.x}"><td><span class="ti">${S.ic('props')}</span>${h(r.name)}</td><td>${h(r.val)}</td></tr>`))
          : table([['Name', 'gp.ed.folder']], sub.map(n => `<tr data-ed="${h(side + '|' + (path ? path + '/' : '') + n)}" data-x="gp.ed.folder"><td><span class="ti">${I.folder}</span>${h(n)}</td></tr>`), 'There are no items to show in this view.')}</div></div>
        <p class="note">Double-click an Administrative Templates setting to change it. Changes are saved to the GPO immediately — the editor has no Save button and no Undo.</p>`;
    }
    m.body.onclick = e => { const t = e.target.closest('[data-tog]'), n = e.target.closest('.tn[data-ed]'); if (t) eo[t.dataset.tog] = !eo[t.dataset.tog]; else if (n) { es = n.dataset.ed; eo[es] = 1; } else return; draw(); };
    m.body.ondblclick = e => {
      const f = e.target.closest('tr[data-ed]'), r = e.target.closest('tr[data-i]');
      if (f) { eo[es] = 1; es = f.dataset.ed; eo[es] = 1; return draw(); }
      if (!r) return;
      const row = cur[+r.dataset.i], a = row.adm;
      if (!a) return S.alert('Group Policy Management Editor', `<b>${h(row.name)}</b><br><br>This policy is shown so you can see how the GPO is built. Changing it is not part of this simulation — the Administrative Templates settings are.`);
      const was = g.set[a.id] || 'Not Configured';
      S.modal({
        title: a.name, width: 580, body: `<div class="frm"><div class="ps-big">${S.ic('props', 32)}<b>${h(a.name)}</b></div>
          <div class="gp-setdlg"><div data-x="gp.ed.state">${['Not Configured', 'Enabled', 'Disabled'].map(v => `<label class="ck"><input type="radio" name="gpst" value="${v}" ${was === v ? 'checked' : ''}><span>${v}</span></label>`).join('')}</div>
          <div><label>Supported on:<input type="text" disabled value="At least Windows 10 or Windows Server 2016"></label>${a.opt ? `<label data-x="gp.ed.options">Options:<input type="text" disabled value="${h(a.opt)}"></label>` : ''}</div></div>
          <label data-x="gp.ed.help">Help:</label><div class="summary" data-x="gp.ed.help">${h(a.help)}</div></div>`,
        buttons: [{
          label: 'OK', primary: true, onClick: d => {
            const v = d.$('input[name=gpst]:checked').value;
            if (v === was) return;
            if (v === 'Not Configured') delete g.set[a.id]; else g.set[a.id] = v;
            touch(g, a.side);
            S.did(`${g.name}: "${a.name}" set to ${v}`, `<p>The setting was written into the GPO's ${a.side === 'comp' ? 'Computer' : 'User'} Configuration and the GPO's version number went up by one — that is how PCs know there is something new to download.</p><ul><li><b>Enabled</b> switches the policy on.</li><li><b>Disabled</b> actively switches it off — and overrides a lower-priority GPO that enabled it.</li><li><b>Not Configured</b> means this GPO has no opinion; another GPO or the Windows default decides.</li></ul><p>It reaches ${a.side === 'comp' ? 'computers' : 'users'} in the linked OUs at their next refresh (about 90 minutes, or <code>gpupdate /force</code>).</p>`);
            S.commit(); draw();
          }
        }, { label: 'Cancel' }]
      });
    };
    draw();
    S.explain('gp.ed.window', true);
  }

  // ---- Group Policy Results Wizard ------------------------------------------------
  function resultsWizard() {
    let n = 0;
    const d = { comp: S.MYPC, user: S.ME, nouser: false }, pcs = S.all('computer').sort(byName);
    const who = () => { const c = S.obj(d.comp); return [...new Set([c.user, S.ME, 'u-priya'].filter(id => id && S.obj(id) && S.obj(id).parent))]; };
    const m = S.modal({
      title: 'Group Policy Results Wizard', width: 500, body: '', buttons: [
        { label: '< Back', onClick: () => { if (n) { n--; draw(); } return false; } },
        { label: 'Next >', primary: true, onClick: () => { if (n < 2) { n++; draw(); return false; } return finish(); } },
        { label: 'Cancel' }]
    });
    function draw() {
      const c = S.obj(d.comp), us = who();
      if (!us.includes(d.user)) d.user = us[0];
      m.body.innerHTML = '<div class="frm gp-wiz">' + [
        `<h4>Computer Selection</h4><p class="note">You can view policy settings for this computer or for another computer on this network.</p><label data-x="gp.wiz.computer">Select the computer for which you want to display policy settings:<select data-f="comp">${pcs.map(p => `<option value="${p.id}" ${p.id === d.comp ? 'selected' : ''}>${h(p.name)}${p.id === S.MYPC ? ' (this computer)' : ''}</option>`).join('')}</select></label><label class="ck"><input type="checkbox" disabled><span>Do not display policy settings for the selected computer in the results (display user policy settings only)</span></label>`,
        `<h4>User Selection</h4><p class="note">You can view policy settings for users of the selected computer. Only users who have signed in to <b>${h(c.name)}</b> are listed.</p><label data-x="gp.wiz.user">Display policy settings for:<select data-f="user" ${d.nouser ? 'disabled' : ''}>${us.map(id => `<option value="${id}" ${id === d.user ? 'selected' : ''}>${h(S.NETBIOS)}\\${h(S.obj(id).sam)}</option>`).join('')}</select></label>${chk('Do not display user policy settings in the results (display computer policy settings only)', 'nouser', d.nouser, 'gp.wiz.user')}`,
        `<h4>Summary of Selections</h4><p class="note">To make changes, click Back. To gather the policy settings, click Finish.</p><div class="summary" data-x="gp.wiz.summary">Computer name: ${h(S.NETBIOS)}\\${h(c.name)}<br>User name: ${d.nouser ? '(none)' : h(S.NETBIOS) + '\\' + h(S.obj(d.user).sam)}<br>Display user policy settings: ${d.nouser ? 'No' : 'Yes'}<br>Display computer policy settings: Yes</div>`
      ][n] + '</div>';
      m.$$('[data-f]').forEach(i => i.onchange = () => { d[i.dataset.f] = i.type === 'checkbox' ? i.checked : i.value; if (i.type === 'checkbox') draw(); });
      const b = m.$$('.modal-foot .btn'); b[0].disabled = !n; b[1].textContent = n === 2 ? 'Finish' : 'Next >';
    }
    function finish() {
      const c = S.obj(d.comp), G = GS();
      // The wizard has to reach the PC over the network (WMI) and be trusted by it.
      if (c.id !== S.MYPC && !S.reachable(c)) { S.explain('gp.m.wizard', true); return stop('Group Policy Results Wizard', `<b>The RPC server is unavailable.</b> (Exception from HRESULT: 0x800706BA)<br><br>The wizard could not connect to <b>${h(c.name)}</b>. The computer may be switched off, not connected to the network, or blocking remote administration.`); }
      if (c.trustBroken) { S.explain('gp.m.wizard', true); return stop('Group Policy Results Wizard', `<b>Access is denied.</b> (Exception from HRESULT: 0x80070005 (E_ACCESSDENIED))<br><br><b>${h(c.name)}</b> rejected your domain credentials. Its trust relationship with the domain is broken, so it cannot verify who you are.`); }
      const r = { id: 'r' + G.seq++, comp: c.id, user: d.nouser ? null : d.user, at: now() };
      G.results.push(r); gui.open.results = 1; go(gui, 'r:' + r.id);
      S.save(); S.render('gpmc');
    }
    draw();
  }

  // ===========================================================================
  // 2. DNS MANAGER
  // ===========================================================================
  // records = host and alias records somebody created by hand, plus two stale leftovers.
  //   A computer's own Host (A) record is NOT stored here: every domain PC registers itself, so those
  //   are worked out from the computers in Active Directory. "gone" lists the ones you deleted.
  S.extSeed.dns = () => ({
    seq: 1, gone: [], forwarders: ['8.8.8.8', '1.1.1.1'], rootHints: true, autoScavenge: false, recursionOff: false,
    zones: { fwd: { dyn: 'Secure only', aging: false, serial: 412, xfer: false }, msdcs: { dyn: 'Secure only', aging: false, serial: 38, xfer: false }, rev: { dyn: 'Secure only', aging: false, serial: 97, xfer: false } },
    records: [
      { id: 'intranet', zone: 'fwd', name: 'intranet', type: 'A', data: '10.10.0.30', ttl: 3600, ts: null },
      { id: 'fileserver', zone: 'fwd', name: 'fileserver', type: 'CNAME', data: 'bw-fs01.' + dom + '.', ttl: 3600, ts: null },
      { id: 'print', zone: 'fwd', name: 'print', type: 'CNAME', data: 'bw-print01.' + dom + '.', ttl: 3600, ts: null },
      { id: 'lt010', zone: 'fwd', name: 'bw-lt-010', type: 'A', data: '10.10.20.110', ttl: 1200, ts: ago(64) },      // a laptop that was retired two months ago
      { id: 'kiosk', zone: 'fwd', name: 'bw-kiosk-01', type: 'A', data: '10.10.20.131', ttl: 1200, ts: ago(41) },
      { id: 'plt010', zone: 'rev', name: '10.10.20.110', type: 'PTR', data: 'bw-lt-010.' + dom + '.', ttl: 1200, ts: ago(64) }
    ]
  });
  const DS = () => S.ext('dns');
  const ZONES = { msdcs: '_msdcs.' + dom, fwd: dom, rev: '10.10.in-addr.arpa' };
  const TYPES = { A: 'Host (A)', CNAME: 'Alias (CNAME)', PTR: 'Pointer (PTR)', SOA: 'Start of Authority (SOA)', NS: 'Name Server (NS)', SRV: 'Service Location (SRV)' };
  const RX = { A: 'dns.rec.a', CNAME: 'dns.rec.cname', PTR: 'dns.rec.ptr', SOA: 'dns.rec.soa', NS: 'dns.rec.ns', SRV: 'dns.rec.srv' };
  const SAME = '(same as parent folder)';
  const dcs = () => S.all('computer').filter(c => c.parent === 'dc').sort(byName);
  const regTime = c => new Date(Math.floor(Date.now() / HOUR) * HOUR - (2 + hash(c.id) % 120) * HOUR).toISOString();   // PCs re-register about once a day
  const serial = z => { DS().zones[z].serial++; };
  const stale = r => r.ts && Date.now() - new Date(r.ts).getTime() > 14 * DAY;
  const DNSM = 'DNS';

  // Used by the terminal: the IP address behind a name somebody added by hand (following aliases), or null.
  S.dnsExtra = function (name) {
    const strip = s => { s = String(s || '').toLowerCase().replace(/\.$/, ''); return s.endsWith('.' + dom) ? s.slice(0, -dom.length - 1) : s; };
    let n = strip(name);
    for (let i = 0; i < 6; i++) {
      const r = DS().records.find(x => x.zone === 'fwd' && x.name === n && (x.type === 'A' || x.type === 'CNAME'));
      if (!r) { const pc = i ? S.findComputer(n) : null; return pc ? pc.ip : null; }     // an alias may point at a computer's own record
      if (r.type === 'A') return r.data;
      n = strip(r.data);
    }
    return null;
  };

  const dui = { sel: 'z:fwd', open: { srv: 1, flz: 1 }, pick: null, back: [], fwd: [] };
  const DFOLD = ['_msdcs', '_sites', '_tcp', '_udp', 'DomainDnsZones', 'ForestDnsZones'];
  const dnsParent = id => { const [k, v] = gk(id); return id === 'dns' ? null : id === 'srv' ? 'dns' : k === 'z' ? (v === 'rev' ? 'rlz' : 'flz') : k === 'f' ? 'z:fwd' : 'srv'; };

  // Everything shown in the record list of a zone or folder.
  function dnsRows(sel) {
    const [k, v] = gk(sel), D = DS(), rows = [], dc = dcs();
    const fixedRow = (name, type, data, ts) => rows.push({ id: 'x:' + rows.length, name, type, data, ts: ts || 'static', x: RX[type], fixedRec: true });
    const base = z => { fixedRow(SAME, 'SOA', `[${D.zones[z].serial}], bw-dc01.${dom}., hostmaster.${dom}.`); dc.forEach(c => fixedRow(SAME, 'NS', fq(c.name) + '.')); };
    if (k === 'f') {
      const srv = (n, port) => dc.forEach(c => fixedRow(n, 'SRV', `[0][100][${port}] ${fq(c.name)}.`, S.fmtDate(regTime(c))));
      if (v === '_tcp') { srv('_gc', 3268); srv('_kerberos', 88); srv('_kpasswd', 464); srv('_ldap', 389); }
      else if (v === '_udp') { srv('_kerberos', 88); srv('_kpasswd', 464); }
      else if (v === '_msdcs') dc.slice(0, 1).forEach(c => fixedRow(SAME, 'NS', fq(c.name) + '.'));
      else if (v === '_sites') rows.push({ id: 'x:0', name: 'Default-First-Site-Name', folder: true, x: 'dns.folder' });
      else dc.forEach(c => fixedRow(SAME, 'A', c.ip, S.fmtDate(regTime(c))));
      return rows;
    }
    if (v === 'fwd') {
      DFOLD.forEach(f => rows.push({ id: 'f:' + f, name: f, folder: true, x: f === '_tcp' || f === '_udp' ? 'dns.folder.tcp' : 'dns.folder' }));
      base('fwd'); dc.forEach(c => fixedRow(SAME, 'A', c.ip, S.fmtDate(regTime(c))));
      S.all('computer').filter(c => !D.gone.includes(c.id)).forEach(c => rows.push({ id: 'd:' + c.id, name: c.name.toLowerCase(), type: 'A', data: c.ip, ts: S.fmtDate(regTime(c)), x: 'dns.rec.dyn' }));
    } else if (v === 'msdcs') {
      ['dc', 'domains', 'gc', 'pdc'].forEach(f => rows.push({ id: 'x:' + rows.length, name: f, folder: true, x: 'dns.folder' }));
      base('msdcs'); dc.forEach((c, i) => fixedRow(['4f1c2b7e-9a3d-4c58-b6e1-0d2a7f3c9b15', 'a83e5d20-6b4f-4e19-8c7a-2f1d9e0b4c36'][i] || c.id, 'CNAME', fq(c.name) + '.'));
    } else {
      base('rev');
      S.all('computer').filter(c => !D.gone.includes(c.id)).forEach(c => rows.push({ id: 'q:' + c.id, name: c.ip, type: 'PTR', data: fq(c.name) + '.', ts: S.fmtDate(regTime(c)), x: 'dns.rec.ptr' }));
    }
    D.records.filter(r => r.zone === v).forEach(r => rows.push({ id: 'r:' + r.id, name: r.name || SAME, type: r.type, data: r.data, ts: r.ts ? S.fmtDate(r.ts) : 'static', x: stale(r) ? 'dns.rec.stale' : RX[r.type], cls: stale(r) ? 'dns-stale' : '' }));
    const rank = r => r.folder ? 0 : r.name === SAME ? 1 : 2;
    return rows.sort((a, b) => rank(a) - rank(b) || (v === 'rev' && rank(a) === 2 ? ipN(a.name) - ipN(b.name) : a.name.localeCompare(b.name)));
  }

  function dnsTree() {
    const n = (id, d, icon, label, x, kids) => node(dui, id, d, icon, label, x, kids);
    return `<div class="tn top ${dui.sel === 'dns' ? 'sel' : ''}" data-act="sel" data-id="dns" data-x="dns.root"><span class="tw"></span><span class="ti">${S.app('dns', 16)}</span>DNS</div>` +
      n('srv', 1, I.serverUp, 'BW-DC01', 'dns.server', true) + (!dui.open.srv ? '' :
        n('flz', 2, I.folder, 'Forward Lookup Zones', 'dns.flz', true) + (!dui.open.flz ? '' : n('z:msdcs', 3, I.zone, ZONES.msdcs, 'dns.zone.msdcs') + n('z:fwd', 3, I.zone, ZONES.fwd, 'dns.zone', true) + (dui.open['z:fwd'] ? DFOLD.map(f => n('f:' + f, 4, I.folder, f, f === '_tcp' || f === '_udp' ? 'dns.folder.tcp' : 'dns.folder')).join('') : '')) +
        n('rlz', 2, I.folder, 'Reverse Lookup Zones', 'dns.rlz', true) + (dui.open.rlz ? n('z:rev', 3, I.zone, ZONES.rev, 'dns.zone.rev') : '') +
        n('trust', 2, I.folder, 'Trust Points', 'dns.trust') + n('cf', 2, I.folder, 'Conditional Forwarders', 'dns.cf'));
  }
  function dnsRight() {
    const [k, v] = gk(dui.sel), D = DS();
    const nodeRow = (id, icon, label, x, more) => tr(dui, id, x, icon, [h(label)].concat(more || []));
    const zoneRow = z => nodeRow('z:' + z, I.zone, ZONES[z], z === 'rev' ? 'dns.zone.rev' : z === 'msdcs' ? 'dns.zone.msdcs' : 'dns.zone', ['Active Directory-Integrated Primary', 'Running', 'Not Signed', '']);
    const ZH = [['Name', 'dns.col.name'], ['Type', 'dns.col.zonetype'], ['Status', 'dns.col.zonestatus'], ['DNSSEC Status', 'dns.col.dnssec'], ['Key Master', 'dns.col.dnssec']];
    if (dui.sel === 'dns') return list('dns', [['Name', 'dns.col.name']], [nodeRow('srv', I.serverUp, 'BW-DC01', 'dns.server')]);
    if (dui.sel === 'srv') return list('dns', [['Name', 'dns.col.name']], [nodeRow('flz', I.folder, 'Forward Lookup Zones', 'dns.flz'), nodeRow('rlz', I.folder, 'Reverse Lookup Zones', 'dns.rlz'), nodeRow('trust', I.folder, 'Trust Points', 'dns.trust'), nodeRow('cf', I.folder, 'Conditional Forwarders', 'dns.cf'), nodeRow('hints', I.rec, 'Root Hints', 'dns.sp.roothints'), nodeRow('fwdrs', I.rec, 'Forwarders', 'dns.sp.forwarders')]);
    if (dui.sel === 'flz') return list('dns', ZH, [zoneRow('msdcs'), zoneRow('fwd')]);
    if (dui.sel === 'rlz') return list('dns', ZH, [zoneRow('rev')]);
    if (k !== 'z' && k !== 'f') return list('dns', [['Name', 'dns.col.name']], [], dui.sel === 'cf' ? 'There are no conditional forwarders. A conditional forwarder sends questions about ONE named domain to a specific DNS server.' : undefined);
    return list('dns', [['Name', 'dns.col.name'], ['Type', 'dns.col.type'], ['Data', 'dns.col.data'], ['Timestamp', 'dns.col.ts']], dnsRows(dui.sel).map(r => r.folder ? tr(dui, r.id, r.x, I.folder, [h(r.name), '', '', '']) : tr(dui, r.id, r.x, I.rec, [h(r.name), TYPES[r.type], h(r.data), r.ts], r.cls)));
  }

  S.views.dns = {
    render(root) {
      const [k] = gk(dui.sel), n = k === 'z' || k === 'f' ? dnsRows(dui.sel).length : 0;
      root.innerHTML = mmc({
        app: 'dns', p: 'dns', title: 'DNS Manager', tree: dnsTree(), right: dnsRight(),
        tools: tb('back', 'back', 'Back', 'dns.tb.back', !dui.back.length) + tb('fwd', 'fwd', 'Forward', 'dns.tb.back', !dui.fwd.length) + tb('up', 'up', 'Up one level', 'dns.tb.up', !dnsParent(dui.sel)) + '<span class="tsep"></span>' +
          tb('props', 'props', 'Properties', 'dns.m.props') + tb('del', 'del', 'Delete', 'dns.m.delete') + tb('refresh', 'refresh', 'Refresh', 'dns.tb.refresh') + tb('help', 'help', 'Help', 'dns.window') + '<span class="tsep"></span>' +
          tb('newhost', over(I.rec, '<path d="M12 9.5v5M9.5 12h5" stroke="#1d8a3a" stroke-width="1.8" stroke-linecap="round"/>'), 'New Host (A or AAAA)…', 'dns.m.newhost', k !== 'z') + tb('nslookup', 'ps', 'Launch nslookup', 'dns.m.nslookup'),
        status: `<span>${h(k === 'z' ? ZONES[gk(dui.sel)[1]] : k === 'f' ? gk(dui.sel)[1] + '.' + dom : 'BW-DC01')}</span><span>${n ? n + ' record' + (n === 1 ? '' : 's') : ''}</span><span>Tip: right-click a zone for New Host · double-click a record for its Properties</span>`
      });
      root.onclick = e => { const a = e.target.closest('[data-act]'); if (a) return dnsAct(a.dataset.act, a.dataset.id, e, a); pickRow(dui, root, e); };
      root.ondblclick = e => { const r = e.target.closest('tr[data-id]'); if (r) dnsOpen(r.dataset.id); };
      root.oncontextmenu = e => {
        const r = pickRow(dui, root, e), tn = e.target.closest('.tn[data-id]');
        if (r) S.ctx(e, dnsMenu(r.dataset.id)); else if (tn) S.ctx(e, dnsMenu(tn.dataset.id)); else if (e.target.closest('.mmc-list')) S.ctx(e, dnsMenu(dui.sel));
      };
    }
  };
  const isRec = id => ['r', 'd', 'q', 'x'].includes(gk(id)[0]);
  function dnsOpen(id) {
    if (id === 'hints' || id === 'fwdrs') return serverProps(id === 'hints' ? 3 : 1);
    if (isRec(id)) return recProps(id);
    go(dui, id); dui.open[id] = 1; dui.open[dnsParent(id)] = 1; S.render('dns');
  }
  function dnsAct(name, id, e, el) {
    if (stdMenu(name, e, el, { app: 'dns', p: 'dns', name: 'DNS Manager' })) return;
    const t = dui.pick || dui.sel;
    if (name === 'm-action') return S.ctx(e, dnsMenu(t), el);
    if (name === 'help') return S.explain('dns.window', true);
    if (name === 'nslookup') return nslookup();
    if (name === 'newhost') return newHost(gk(dui.sel)[1]);
    if (name === 'props') return isRec(t) ? recProps(t) : gk(t)[0] === 'z' ? zoneProps(gk(t)[1]) : t === 'srv' ? serverProps(0) : S.alert(DNSM, 'Select the server, a zone or a record first, then choose Properties.');
    if (name === 'del') return isRec(t) ? delRec(t) : S.alert(DNSM, 'Select a record in the list first.');
    if (name === 'sel') { go(dui, id); dui.open[id] = 1; }
    else if (name === 'tog') dui.open[id] = !dui.open[id];
    else if (name === 'back') step(dui, dui.back, dui.fwd);
    else if (name === 'fwd') step(dui, dui.fwd, dui.back);
    else if (name === 'up') go(dui, dnsParent(dui.sel));
    else if (name === 'refresh') S.toast('Zone data re-read from ' + h(DC) + '.', '', 'DNS Manager');
    S.render('dns');
  }
  function nslookup() { S.go('term'); S.toast('Type <code>nslookup intranet</code> to ask the DNS server a question.', '', 'DNS Manager'); }
  function dnsMenu(id) {
    const [k, v] = gk(id), refresh = { label: 'Refresh', x: 'dns.tb.refresh', onClick: () => S.render('dns') };
    if (id === 'srv') return [
      { label: 'Configure a DNS Server…', disabled: true }, { label: 'New Zone…', disabled: true },
      { label: 'Set Aging/Scavenging for All Zones…', x: 'dns.m.aging', onClick: () => aging(null) },
      { label: 'Scavenge Stale Resource Records', x: 'dns.m.scavenge', onClick: scavenge },
      { label: 'Update Server Data Files', disabled: true }, { label: 'Clear Cache', x: 'dns.m.clearcache', onClick: clearCache }, { label: 'Launch nslookup', x: 'dns.m.nslookup', onClick: nslookup }, { sep: 1 },
      { label: 'All Tasks', x: 'dns.m.restart', sub: [{ label: 'Start', disabled: true }, { label: 'Stop', disabled: true }, { label: 'Pause', disabled: true }, { label: 'Resume', disabled: true }, { label: 'Restart', x: 'dns.m.restart', onClick: () => { S.did('Restarted the DNS Server service on BW-DC01', '<p>The service stopped and started again in a few seconds, re-reading every zone from Active Directory. Its <b>cache</b> of internet names was emptied as a side effect.</p><p>While it was down, PCs simply asked the second DNS server, BW-DC02 — which is exactly why every PC is given two.</p>'); S.toast('The DNS service on BW-DC01 was restarted.', 'ok', 'DNS Manager'); S.commit(); } }] },
      { sep: 1 }, refresh, { label: 'Properties', bold: true, x: 'dns.m.props', onClick: () => serverProps(0) }];
    if (k === 'z') return [
      { label: 'Update Server Data File', disabled: true }, { label: 'Reload', x: 'dns.m.reload', onClick: () => S.confirm(DNSM, 'Do you want to reload this zone from the Active Directory?', () => { S.did(`Reloaded zone ${ZONES[v]}`, '<p>The DNS server threw away its in-memory copy of the zone and read it again from Active Directory. Nothing changes for clients; it is used when a record edited elsewhere has not shown up yet.</p>'); S.commit(); }) },
      { label: 'New Host (A or AAAA)…', x: 'dns.m.newhost', disabled: v === 'rev', onClick: () => newHost(v) }, { label: 'New Alias (CNAME)…', x: 'dns.m.newalias', disabled: v === 'rev', onClick: () => newAlias(v) },
      { label: 'New Mail Exchanger (MX)…', disabled: true }, { label: 'New Domain…', disabled: true }, { label: 'New Delegation…', disabled: true }, { label: 'Other New Records…', disabled: true }, { label: 'DNSSEC', disabled: true }, { sep: 1 },
      { label: 'Delete', disabled: true }, refresh, { sep: 1 }, { label: 'Properties', bold: true, x: 'dns.m.props', onClick: () => zoneProps(v) }];
    if (isRec(id)) return (findRow(id) || { folder: 1 }).folder ? [refresh] : [{ label: 'Delete', x: 'dns.m.delete', onClick: () => delRec(id) }, { sep: 1 }, { label: 'Properties', bold: true, x: 'dns.m.props', onClick: () => recProps(id) }];
    if (k === 'f') return [{ label: 'New Host (A or AAAA)…', disabled: true }, { label: 'Other New Records…', disabled: true }, { sep: 1 }, refresh];
    return [refresh, { label: 'Help', onClick: () => S.explain('dns.window', true) }];
  }

  function newHost(z) {
    if (z !== 'fwd' && z !== 'msdcs') return S.alert(DNSM, 'Select a forward lookup zone first. Host records live in forward zones; a reverse zone holds pointer (PTR) records.');
    const m = S.modal({
      title: 'New Host', width: 400, body: `<div class="frm">${fld('Name (uses parent domain name if blank):', 'name', '', 'dns.nh.name')}${ro('Fully qualified domain name (FQDN):', ZONES[z] + '.', 'dns.nh.fqdn')}${fld('IP address:', 'ip', '', 'dns.nh.ip')}
        <label class="ck" data-x="dns.nh.ptr"><input type="checkbox" data-f="ptr" checked><span>Create associated pointer (PTR) record</span></label><label class="ck" data-x="dns.nh.auth"><input type="checkbox" disabled><span>Allow any authenticated user to update DNS records with the same owner name</span></label></div>`,
      buttons: [{
        label: 'Add Host', primary: true, onClick: () => {
          const D = DS(), name = val(m, 'name').toLowerCase(), ip = val(m, 'ip'), ptr = m.$('[data-f=ptr]').checked, full = (name ? name + '.' : '') + ZONES[z];
          if (name && !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(name)) return stop('DNS', `The host name <b>${h(name)}</b> contains characters that are not valid in a DNS name. Use letters, digits and hyphens only.`);
          if (!ipOk(ip)) return stop('DNS', 'The IP address is not valid. Enter four numbers from 0 to 255 separated by dots, for example 10.10.0.40.');
          if (D.records.some(r => r.zone === z && r.name === name && r.type === 'CNAME')) return stop('DNS', `The host (A) record cannot be created.<br><br>An alias (CNAME) record named <b>${h(name)}</b> already exists. A name cannot be an alias and a host at the same time — delete the alias first.`);
          if (D.records.some(r => r.zone === z && r.name === name && r.type === 'A' && r.data === ip) || (z === 'fwd' && S.all('computer').some(c => c.name.toLowerCase() === name && c.ip === ip && !D.gone.includes(c.id)))) return stop('DNS', `The host record <b>${h(full)}</b> already exists with that address.`);
          const dup = D.records.some(r => r.zone === z && r.name === name && r.type === 'A') || (z === 'fwd' && S.findComputer(name) && !D.gone.includes(S.findComputer(name).id));
          D.records.push({ id: 'n' + D.seq++, zone: z, name, type: 'A', data: ip, ttl: 3600, ts: null }); serial(z);
          let ptrNote = '';
          if (ptr) {
            if (ip.startsWith('10.10.')) { D.records.push({ id: 'n' + D.seq++, zone: 'rev', name: ip, type: 'PTR', data: full + '.', ttl: 3600, ts: null }); serial('rev'); ptrNote = `<p>A matching <b>PTR</b> record was created in <code>${ZONES.rev}</code>, so the address ${ip} can be turned back into the name.</p>`; }
            else { ptrNote = '<p>No PTR record was created: this server has no reverse lookup zone for that address range.</p>'; S.alert('DNS', 'Warning: The associated pointer (PTR) record cannot be created, probably because the referenced reverse lookup zone cannot be found.', undefined, 'warn'); }
          }
          S.did(`Created host record ${full}`, `<p>A <b>static</b> Host (A) record now maps <code>${h(full)}</code> to <code>${ip}</code>. Because the zone is stored in Active Directory, BW-DC02 has it within seconds too.</p>${dup ? '<p><gl-i class=warn></gl-i> Another host record with this name already exists, so DNS now answers with <b>both</b> addresses in turn (round robin). If that was not intended, delete the wrong one.</p>' : ''}${ptrNote}<p>PCs that asked for this name recently may remember the old answer until its TTL runs out — or until <code>ipconfig /flushdns</code>.</p>`);
          S.commit();
          S.alert('DNS', `The host record ${h(full)} was successfully created.`);
          m.$('[data-f=name]').value = ''; m.$('[data-f=ip]').value = ''; m.$('[data-f=name]').focus();
          return false;                                            // the real dialog stays open so you can add another
        }
      }, { label: 'Done' }]
    });
    const nm = m.$('[data-f=name]'); nm.oninput = () => { m.$('label[data-x="dns.nh.fqdn"] input').value = (nm.value.trim() ? nm.value.trim().toLowerCase() + '.' : '') + ZONES[z] + '.'; };
  }
  function newAlias(z) {
    const m = S.modal({
      title: 'New Resource Record', width: 420, body: `<div class="frm"><div class="tabs"><button class="on" data-x="dns.rec.cname">Alias (CNAME)</button></div><div class="tabpane dns-dlg">${fld('Alias name (uses parent domain if left blank):', 'name', '', 'dns.na.alias')}${ro('Fully qualified domain name (FQDN):', ZONES[z] + '.', 'dns.nh.fqdn')}
        <label data-x="dns.na.target">Fully qualified domain name (FQDN) for target host:<span class="inline"><input type="text" data-f="target" value=""><button class="btn" disabled>Browse…</button></span></label></div></div>`,
      buttons: [{
        label: 'OK', primary: true, onClick: () => {
          const D = DS(), name = val(m, 'name').toLowerCase(), full = (name ? name + '.' : '') + ZONES[z];
          let target = val(m, 'target').toLowerCase();
          if (!name || !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(name)) return stop('DNS', 'Type a valid alias name: letters, digits and hyphens only.');
          if (!target) return stop('DNS', 'Type the fully qualified domain name of the host this alias points to, for example bw-web01.' + dom);
          if (D.records.some(r => r.zone === z && r.name === name) || (z === 'fwd' && S.findComputer(name) && !D.gone.includes(S.findComputer(name).id))) return stop('DNS', `The alias (CNAME) record cannot be created.<br><br>A record named <b>${h(name)}</b> already exists. An alias cannot share its name with any other record.`);
          if (!target.includes('.')) target += '.' + dom;
          if (!target.endsWith('.')) target += '.';
          D.records.push({ id: 'n' + D.seq++, zone: z, name, type: 'CNAME', data: target, ttl: 3600, ts: null }); serial(z);
          S.did(`Created alias ${full}`, `<p><code>${h(full)}</code> is now a second name for <code>${h(target)}</code>. A client that asks for the alias is told "look up that other name instead", and then gets its address.</p><p>The point of an alias: when the service moves to another server you change <b>one</b> record, and nobody's shortcut, mapped drive or bookmark has to change.</p>${S.dnsExtra(name) ? '' : '<p><gl-i class=warn></gl-i> The target name does not currently resolve to an address in this zone, so the alias leads nowhere yet.</p>'}`);
          S.commit();
        }
      }, { label: 'Cancel' }]
    });
    const nm = m.$('[data-f=name]'); nm.oninput = () => { m.$('label[data-x="dns.nh.fqdn"] input').value = (nm.value.trim() ? nm.value.trim().toLowerCase() + '.' : '') + ZONES[z] + '.'; };
  }
  function findRow(id) { const [k, v] = gk(id); if (k === 'r') { const r = DS().records.find(x => x.id === v); return r ? { id, rec: r, name: r.name || SAME, type: r.type, data: r.data, ts: r.ts ? S.fmtDate(r.ts) : 'static' } : null; } return dnsRows(dui.sel).find(r => r.id === id) || null; }
  function recProps(id) {
    const row = findRow(id);
    if (!row || row.folder) return;
    const r = row.rec, zone = r ? r.zone : gk(dui.sel)[0] === 'z' ? gk(dui.sel)[1] : 'fwd', full = (row.name === SAME ? '' : row.name + '.') + (row.type === 'PTR' ? '' : ZONES[zone]);
    const d = { data: row.data, ttl: r ? r.ttl : row.type === 'A' ? 1200 : 3600 };
    const why = r ? '' : `<p class="simtip">${id[0] === 'x' ? 'This record is maintained by Active Directory itself. Changing it by hand is how domains get broken, so it is read-only here.' : 'This record was registered by the computer itself (dynamic update). An edit made here would be overwritten the next time the PC registers — fix the PC\'s address instead.'}</p>`;
    tabDlg(`${row.name === SAME ? ZONES[zone] : row.name} Properties`, [[TYPES[row.type], RX[row.type], () =>
      (row.type === 'PTR' ? ro('Host IP Address:', row.name, 'dns.rec.ptr') : ro(row.type === 'CNAME' ? 'Alias name (uses parent domain if left blank):' : 'Host (uses parent domain if left blank):', row.name, 'dns.nh.name') + ro('Fully qualified domain name (FQDN):', full, 'dns.nh.fqdn')) +
      fld(row.type === 'A' ? 'IP address:' : row.type === 'CNAME' ? 'Fully qualified domain name (FQDN) for target host:' : row.type === 'PTR' ? 'Host name:' : 'Data:', 'data', d.data, row.type === 'A' ? 'dns.nh.ip' : row.type === 'CNAME' ? 'dns.na.target' : RX[row.type], r && (r.type === 'A' || r.type === 'CNAME') ? '' : 'disabled') +
      fld('Time to live (TTL), in seconds:', 'ttl', d.ttl, 'dns.rp.ttl', r ? '' : 'disabled') + ro('Record time stamp:', row.ts === 'static' ? '(static — never scavenged)' : row.ts, 'dns.rp.ts') + why],
    ['Security', 'dns.rp.security', () => `<p class="note">Group or user names with permissions on this record:</p><div class="pick-list">${['Authenticated Users — Read', 'Domain Admins — Full control', 'DnsAdmins — Full control', (id[0] === 'd' || id[0] === 'q' ? (id[0] === 'd' ? row.name : row.data.split('.')[0]).toUpperCase() + '$ (the computer itself) — Write' : 'SYSTEM — Full control')].map(x => `<div class="pick-row"><span>${S.ic('group')}${h(x)}</span></div>`).join('')}</div><p class="note">With "Secure only" dynamic updates, only the computer that created a record may change it.</p>`]], {
      d, width: 400, cls: 'dns-dlg', apply: r ? () => {
        const data = String(d.data).trim(), ttl = +d.ttl;
        if (r.type === 'A' && !ipOk(data)) return stop('DNS', 'The IP address is not valid.');
        if (!data) return stop('DNS', 'The record data cannot be empty.');
        if (!(ttl >= 0) || String(d.ttl).trim() === '') return stop('DNS', 'The TTL must be a number of seconds.');
        if (data === r.data && ttl === r.ttl) return;
        const old = r.data; r.data = r.type === 'CNAME' && !data.endsWith('.') ? data + '.' : data; r.ttl = ttl; serial(r.zone);
        S.did(`Changed DNS record ${r.name || ZONES[r.zone]}`, `<p>${old !== r.data ? `The record now points to <code>${h(r.data)}</code> instead of <code>${h(old)}</code>. ` : ''}TTL: ${ttl} seconds.</p><p>The <b>TTL</b> is how long other machines may remember the answer. Anyone who looked the name up in the last ${Math.round(r.ttl / 60)} minutes still has the old address cached; <code>ipconfig /flushdns</code> on their PC clears it.</p>`);
        S.commit();
      } : null
    });
  }
  function delRec(id) {
    const row = findRow(id), [k, v] = gk(id);
    if (!row || row.folder) return;
    if (k === 'x') return stop(DNSM, row.type === 'SOA' ? 'The Start of Authority (SOA) record cannot be deleted. Every zone must have exactly one.' : `This ${TYPES[row.type]} record is created and maintained by Active Directory. Deleting it would stop computers finding a domain controller, so it is protected in this simulation.`);
    S.confirm(DNSM, `Do you want to delete the record <b>${h(row.name)}</b> from the server?`, () => {
      const D = DS();
      if (k === 'r') { const r = row.rec; D.records = D.records.filter(x => x !== r); serial(r.zone); S.did(`Deleted DNS record ${r.name}`, `<p>The ${TYPES[r.type]} record <code>${h(r.name)}</code> → <code>${h(r.data)}</code> is gone from the zone on both DNS servers.</p><p>From now on the name does not resolve: users get <i>"can't reach this page"</i> or <i>"could not find host"</i> — although PCs that looked it up recently keep working until their cached answer expires, which makes this kind of mistake show up slowly and unevenly.</p>${r.type === 'A' && D.records.some(x => x.type === 'CNAME' && x.data.replace(/\.$/, '') === (r.name + '.' + ZONES[r.zone])) ? '<p><gl-i class=warn></gl-i> An alias (CNAME) still points at this name and is now broken too.</p>' : ''}`); }
      else { const c = S.obj(v); if (!D.gone.includes(v)) D.gone.push(v); serial('fwd'); serial('rev'); S.did(`Deleted the DNS record of ${c.name}`, `<p>${h(c.name)} is no longer in DNS, so other machines cannot find it <b>by name</b> (remote tools, <code>ping ${h(c.name.toLowerCase())}</code>). Its network connection itself is fine.</p><p>The record was the computer's own dynamic registration. It comes back when the PC next registers: at start-up, at a DHCP renewal, or straight away with <code>ipconfig /registerdns</code> on that PC.</p>`); }
      dui.pick = null;
      S.commit();
    });
  }
  function aging(z) {
    const D = DS(), cur = z ? D.zones[z].aging : Object.values(D.zones).every(x => x.aging);
    S.modal({
      title: z ? 'Zone Aging/Scavenging Properties' : 'Server Aging/Scavenging Properties', width: 400,
      body: `<div class="frm"><label class="ck" data-x="dns.zp.aging"><input type="checkbox" data-f="on" ${cur ? 'checked' : ''}><span>Scavenge stale resource records</span></label><fieldset data-x="dns.zp.aging"><legend>No-refresh interval</legend><p class="note">The time between the most recent refresh of a record timestamp and the moment when the timestamp may be refreshed again.</p><label>No-refresh interval:<input type="text" value="7 days" disabled></label></fieldset><fieldset data-x="dns.zp.aging"><legend>Refresh interval</legend><p class="note">The time between the earliest moment when a record timestamp can be refreshed and the earliest moment when the record can be scavenged.</p><label>Refresh interval:<input type="text" value="7 days" disabled></label></fieldset></div>`,
      buttons: [{
        label: 'OK', primary: true, onClick: m => {
          const on = m.$('[data-f=on]').checked;
          (z ? [z] : Object.keys(D.zones)).forEach(k => { D.zones[k].aging = on; });
          S.did(`${on ? 'Enabled' : 'Disabled'} aging on ${z ? ZONES[z] : 'all zones'}`, on ? '<p>Dynamic records now carry a meaningful age. A record whose owner has not refreshed it for <b>14 days</b> (7 no-refresh + 7 refresh) counts as stale and may be removed by scavenging.</p><p>Static records (timestamp "static") are never touched.</p>' : '<p>Records are no longer aged, so scavenging will never remove anything from the zone.</p>');
          S.commit();
        }
      }, { label: 'Cancel' }]
    });
  }
  function scavenge() {
    S.confirm(DNSM, 'Do you want to scavenge all stale resource records on the server?', () => {
      const D = DS(), gone = D.records.filter(r => stale(r) && D.zones[r.zone].aging);
      D.records = D.records.filter(r => !gone.includes(r));
      if (gone.length) { serial('fwd'); serial('rev'); }
      S.did('Scavenged stale DNS records', gone.length
        ? `<p>${gone.length} record${gone.length === 1 ? ' was' : 's were'} removed: ${gone.map(r => '<code>' + h(r.name) + '</code>').join(', ')}. Their owners had not refreshed them for more than 14 days — computers that were retired or renamed without anyone tidying up DNS.</p><p>Stale records matter: the old address gets leased to another device, and suddenly a name leads to the wrong machine.</p>`
        : `<p>Nothing was removed.${D.records.some(stale) ? ' There <b>are</b> old dynamic records in the zone, but <b>aging is not enabled</b> on it, so the server does not consider any record stale. Open the zone\'s Properties › General › Aging… and tick "Scavenge stale resource records" first.' : ' There are no stale records.'}</p>`);
      S.commit();
    });
  }
  function clearCache() {
    S.did('Cleared the DNS server cache on BW-DC01', '<p>The server forgot every answer it had cached from the internet (google.com, office365.com…). Its own zones are untouched. The next request for each outside name is looked up afresh through the forwarders.</p><p>Use it when an external site moved and the server keeps handing out the old address. It is the server-side cousin of <code>ipconfig /flushdns</code>, which clears one PC\'s cache.</p>');
    S.toast('The DNS server cache was cleared.', 'ok', 'DNS Manager'); S.commit();
  }
  function zoneProps(z) {
    const D = DS(), Z = D.zones[z], d = { dyn: Z.dyn, xfer: Z.xfer };
    tabDlg(ZONES[z] + ' Properties', [
      ['General', 'dns.zp.general', () => `<label data-x="dns.zp.general">Status: Running<span class="inline"><input type="text" value="Running" disabled><button class="btn" disabled>Pause</button></span></label>
        <label data-x="dns.zp.type">Type:<span class="inline"><input type="text" value="Active Directory-Integrated" disabled><button class="btn" disabled>Change…</button></span></label>
        <label data-x="dns.zp.type">Replication:<span class="inline"><input type="text" value="All DNS servers in this domain" disabled><button class="btn" disabled>Change…</button></span></label>
        <label data-x="dns.zp.dynamic">Dynamic updates:<select data-f="dyn">${['None', 'Nonsecure and secure', 'Secure only'].map(o => `<option ${d.dyn === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label>
        <p class="note">Allowing nonsecure dynamic updates is a significant security vulnerability because updates can be accepted from untrusted sources.</p>
        <p data-x="dns.zp.aging">To set aging/scavenging properties, click Aging. &nbsp;<button class="btn" data-go="aging">Aging…</button> <span class="muted">(${Z.aging ? 'on' : 'off'})</span></p>`],
      ['Start of Authority (SOA)', 'dns.zp.soa', () => ro('Serial number:', Z.serial, 'dns.zp.serial') + ro('Primary server:', 'bw-dc01.' + dom + '.', 'dns.zp.soa') + ro('Responsible person:', 'hostmaster.' + dom + '.', 'dns.zp.soa') + `<div class="row2">${ro('Refresh interval:', '15 minutes', 'dns.zp.soa')}${ro('Retry interval:', '10 minutes', 'dns.zp.soa')}${ro('Expires after:', '1 day', 'dns.zp.soa')}${ro('Minimum (default) TTL:', '1 hour', 'dns.rp.ttl')}</div>`],
      ['Name Servers', 'dns.zp.ns', () => `<p class="note">To add name servers to the list, click Add.</p><div class="dns-grid">${table([['Server Fully Qualified Domain Name (FQDN)', 'dns.zp.ns'], ['IP Address', 'dns.zp.ns']], dcs().map(c => `<tr data-x="dns.zp.ns"><td>${h(fq(c.name))}.</td><td>[${c.ip}]</td></tr>`))}</div><div class="btnrow" style="margin-top:8px"><button class="btn" disabled>Add…</button><button class="btn" disabled>Edit…</button><button class="btn" disabled>Remove</button></div>`],
      ['Zone Transfers', 'dns.zp.transfers', () => `<p class="note">A zone transfer sends a copy of the zone to requesting servers.</p>${chk('Allow zone transfers:', 'xfer', d.xfer, 'dns.zp.transfers')}<label class="ck"><input type="radio" disabled><span>To any server</span></label><label class="ck"><input type="radio" disabled checked><span>Only to servers listed on the Name Servers tab</span></label>`]
    ], {
      d, width: 440, cls: 'dns-dlg', wire: m => { const b = m.$('[data-go=aging]'); if (b) b.onclick = () => aging(z); },
      apply: () => {
        if (d.dyn === Z.dyn && !!d.xfer === Z.xfer) return;
        const dynChanged = d.dyn !== Z.dyn;
        Z.dyn = d.dyn; Z.xfer = !!d.xfer; serial(z);
        S.did(`Changed zone settings of ${ZONES[z]}`, (dynChanged ? `<p>Dynamic updates: <b>${h(Z.dyn)}</b>.</p><ul><li><b>Secure only</b> — only domain-joined computers may register, and only the owner may change a record. The right choice for an AD zone.</li><li><b>Nonsecure and secure</b> — any device can create or overwrite a record. An attacker can hijack the name "intranet".</li><li><b>None</b> — PCs can no longer register themselves; every record must be typed by hand and names of laptops quickly go out of date.</li></ul>` : '') + (Z.xfer ? '<p>Zone transfers are allowed to the listed name servers. Never allow transfers "to any server": it hands a complete map of your network to whoever asks.</p>' : ''));
        S.commit();
      }
    });
  }
  function serverProps(start) {
    const D = DS(), d = { fw: D.forwarders.join('\n'), rootHints: D.rootHints, autoScavenge: D.autoScavenge, recursionOff: D.recursionOff };
    let tested = null;
    const m = tabDlg('BW-DC01 Properties', [
      ['Interfaces', 'dns.sp.interfaces', () => `<p class="note">Select the IP addresses that will serve DNS requests. The server can listen for DNS queries on all IP addresses defined for this computer, or you can limit it to selected IP addresses.</p><label class="ck"><input type="radio" checked disabled><span>All IP addresses</span></label><label class="ck"><input type="radio" disabled><span>Only the following IP addresses:</span></label><div class="pick-list" data-x="dns.sp.interfaces"><div class="pick-row"><span><input type="checkbox" checked disabled> 10.10.0.10</span></div></div>`],
      ['Forwarders', 'dns.sp.forwarders', () => `<p class="note">Forwarders are DNS servers that this server can use to resolve DNS queries for records that this server cannot resolve.</p><label data-x="dns.sp.forwarders">IP addresses of forwarding servers (one per line):<textarea data-f="fw" rows="4">${h(d.fw)}</textarea></label>${chk('Use root hints if no forwarders are available', 'rootHints', d.rootHints, 'dns.sp.roothints')}`],
      ['Advanced', 'dns.sp.advanced', () => `<p class="note">Server version number: 10.0.20348 (0x4f7c)</p><fieldset><legend>Server options</legend>${chk('Disable recursion (also disables forwarders)', 'recursionOff', d.recursionOff, 'dns.sp.recursion')}<label class="ck"><input type="checkbox" disabled><span>Enable BIND secondaries</span></label><label class="ck"><input type="checkbox" checked disabled><span>Enable round robin</span></label><label class="ck"><input type="checkbox" checked disabled><span>Enable netmask ordering</span></label><label class="ck"><input type="checkbox" checked disabled><span>Secure cache against pollution</span></label></fieldset>${chk('Enable automatic scavenging of stale records', 'autoScavenge', d.autoScavenge, 'dns.sp.scavenge')}<label data-x="dns.sp.scavenge">Scavenging period:<input type="text" value="7 days" disabled></label>`],
      ['Root Hints', 'dns.sp.roothints', () => `<p class="note">Root hints resolve queries for zones that do not exist on the local DNS server. They are only used if forwarders are not configured or fail to respond.</p><div class="pick-list tall" data-x="dns.sp.roothints">${'abcdefghijklm'.split('').map((l, i) => `<div class="pick-row"><span>${l}.root-servers.net.</span><em>[${['198.41.0.4', '170.247.170.2', '192.33.4.12', '199.7.91.13', '192.203.230.10', '192.5.5.241', '192.112.36.4', '198.97.190.53', '192.36.148.17', '192.58.128.30', '193.0.14.129', '199.7.83.42', '202.12.27.33'][i]}]</em></div>`).join('')}</div>`],
      ['Monitoring', 'dns.sp.monitoring', () => `<p class="note">To verify the configuration of the server, you can perform manual or automatic testing.</p><label class="ck"><input type="checkbox" checked disabled><span>A simple query against this DNS server</span></label><label class="ck"><input type="checkbox" checked disabled><span>A recursive query to other DNS servers</span></label><p><button class="btn" data-go="test" data-x="dns.sp.test">Test Now</button></p><div class="dns-grid">${table([['Date', 'dns.sp.test'], ['Time', 'dns.sp.test'], ['Simple Query', 'dns.sp.test'], ['Recursive Q…', 'dns.sp.test']], tested ? [`<tr data-x="dns.sp.test"><td>${new Date().toLocaleDateString()}</td><td>${new Date().toLocaleTimeString()}</td><td>Pass</td><td>${tested}</td></tr>`] : [], 'Click Test Now.')}</div>`]
    ], {
      d, width: 460, cls: 'dns-dlg', wire: mm => { const b = mm.$('[data-go=test]'); if (b) b.onclick = () => { const fw = d.fw.split(/\s+/).filter(Boolean); tested = d.recursionOff || (!fw.length && !d.rootHints) ? '<span class="bad">Fail</span>' : 'Pass'; S.explain('dns.sp.test', true); mm.draw(); }; },
      apply: () => {
        const fw = d.fw.split(/[\s,;]+/).filter(Boolean), badIp = fw.find(x => !ipOk(x));
        if (badIp) return stop('DNS', `<b>${h(badIp)}</b> is not a valid IP address. List one forwarder address per line.`);
        if (fw.join() === D.forwarders.join() && !!d.rootHints === D.rootHints && !!d.autoScavenge === D.autoScavenge && !!d.recursionOff === D.recursionOff) return;
        D.forwarders = fw; D.rootHints = !!d.rootHints; D.autoScavenge = !!d.autoScavenge; D.recursionOff = !!d.recursionOff;
        S.did('Changed DNS server settings on BW-DC01', `<p><b>Forwarders:</b> ${fw.length ? fw.map(h).join(', ') : 'none'}. When a PC asks for a name this server does not own (anything on the internet), the server passes the question to these addresses and caches the answer.</p>${!fw.length ? (D.rootHints ? '<p>With no forwarders the server asks the internet\'s <b>root servers</b> directly. That works, but is slower.</p>' : '<p><gl-i class=warn></gl-i> No forwarders <b>and</b> no root hints: this server can no longer resolve any internet name. Staff would see "no internet" although the connection is fine.</p>') : ''}${D.recursionOff ? '<p><gl-i class=warn></gl-i> <b>Recursion is disabled</b>, which also disables the forwarders: the server now answers only for its own zones, and every internet name fails.</p>' : ''}${D.autoScavenge ? '<p>Automatic scavenging is on: every 7 days the server removes stale records from zones that have aging enabled.</p>' : ''}`);
        S.commit();
      }
    });
    if (start) { const b = m.$(`[data-tab="${start}"]`); if (b) b.click(); }
  }

  // ===========================================================================
  // 3. DHCP
  // ===========================================================================
  // One entry per scope (= one network). res = reservations, excl = excluded ranges, opts = scope options,
  // extra = leased devices that are not domain computers, gone = leases you deleted (the device asks again a little later).
  // lease = lease duration in hours.
  S.extSeed.dhcp = () => ({
    seq: 1, authorized: true, serverOpts: { '006': ['10.10.0.10', '10.10.0.11'], '015': [dom] },
    scopes: [
      {
        id: 's20', net: '10.10.20.0', name: 'Workstations', desc: 'Office PCs, laptops and printers', start: '10.10.20.50', end: '10.10.20.250', mask: '255.255.255.0', lease: 192, active: true, ddns: true,
        excl: [['10.10.20.240', '10.10.20.250']], opts: { '003': ['10.10.20.1'] }, gone: {},
        res: [
          { id: 'p1', ip: '10.10.20.211', name: 'PRN-FLOOR1-HP', mac: '3c52823a10b1', desc: 'HP LaserJet M507 — Floor 1' },
          { id: 'p2', ip: '10.10.20.212', name: 'PRN-FLOOR2-HP', mac: '3c52823a10c7', desc: 'HP LaserJet M507 — Floor 2 (shared as Floor2-HP-M507)' },
          { id: 'p3', ip: '10.10.20.213', name: 'PRN-WAREHOUSE-ZEBRA', mac: '00074d9b21e4', desc: 'Zebra label printer — warehouse', off: true }
        ],
        extra: [{ ip: '10.10.20.121', name: 'MeetingRoom-TV', mac: 'f4f5d8a1c220' }, { ip: '10.10.20.122', name: 'Priyas-iPad', mac: 'a4d18c3e77b9' }, { ip: '10.10.20.123', name: 'Daniels-iPhone', mac: 'f0989d51a6e2' }]
      },
      { id: 's30', net: '10.10.30.0', name: 'Guest Wi-Fi', desc: 'Visitors — internet only, isolated from the office network', start: '10.10.30.10', end: '10.10.30.250', mask: '255.255.255.0', lease: 192, active: true, ddns: false, excl: [], opts: { '003': ['10.10.30.1'], '006': ['1.1.1.1', '8.8.8.8'] }, gone: {}, res: [], extra: [] },
      { id: 's40', net: '10.10.40.0', name: 'Phones', desc: 'Desk phones (voice VLAN)', start: '10.10.40.20', end: '10.10.40.120', mask: '255.255.255.0', lease: 192, active: true, ddns: false, excl: [], opts: { '003': ['10.10.40.1'], '042': ['10.10.0.10'] }, gone: {}, res: [], extra: [] }
    ]
  });
  const HS = () => S.ext('dhcp');
  const scope = id => HS().scopes.find(s => s.id === id);
  const OPTS = { '003': ['Router', 'ip', 'dhcp.opt.router'], '006': ['DNS Servers', 'ip', 'dhcp.opt.dns'], '015': ['DNS Domain Name', 'str', 'dhcp.opt.domain'], '042': ['NTP Servers', 'ip', 'dhcp.opt.other'], '066': ['Boot Server Host Name', 'str', 'dhcp.opt.other'], '067': ['Bootfile Name', 'str', 'dhcp.opt.other'] };
  const macU = c => S.macOf(c).replace(/-/g, '').toLowerCase();
  const macOk = s => /^[0-9a-f]{12}$/.test(String(s).toLowerCase().replace(/[-:.\s]/g, ''));
  const macN = s => String(s).toLowerCase().replace(/[-:.\s]/g, '');
  const inNet = (s, ip) => ip.split('.').slice(0, 3).join('.') === s.net.split('.').slice(0, 3).join('.') && +ip.split('.')[3] > 0 && +ip.split('.')[3] < 255;
  const isExcl = (s, n) => s.excl.some(e => n >= ipN(e[0]) && n <= ipN(e[1]));
  const goneNow = (s, id) => Date.now() - (s.gone[id] || 0) < 120000;                    // a deleted lease stays away for two minutes, then the device renews
  const dur = hrs => hrs % 24 === 0 ? hrs / 24 + ' day' + (hrs === 24 ? '' : 's') : hrs + ' hour' + (hrs === 1 ? '' : 's');
  const GUEST = ['iPhone', 'Galaxy-S23', 'Pixel-8', 'iPad', 'android-4f2a', 'DESKTOP-7QK2', 'MacBook-Air', 'OnePlus-12', 'LAPTOP-V9M3', 'Galaxy-Tab-S9', 'HUAWEI-P40', 'iPhone-15'];
  const DHCPN = 'DHCP';

  // The address leases of a scope. Workstations: every domain PC on that network that is switched on and
  // was able to reach the DHCP server — a PC with the DHCP fault has NO lease (it gave itself a 169.254 address).
  function leases(s) {
    const out = [], t0 = Math.floor(Date.now() / HOUR) * HOUR, resIp = s.res.map(r => r.ip);
    const exp = k => S.fmtDate(new Date(t0 + (1 + hash(k) % Math.max(1, s.lease - 1)) * HOUR).toISOString());
    const add = (id, ip, name, mac) => { if (!resIp.includes(ip) && !goneNow(s, id)) out.push({ id, ip, name, exp: exp(id), mac, x: 'dhcp.lease' }); };
    if (s.id === 's20') S.all('computer').filter(c => inNet(s, c.ip) && c.online && !c.issues.dhcp).forEach(c => add('c:' + c.id, c.ip, fq(c.name), macU(c)));
    s.extra.forEach(e => add('x:' + e.ip, e.ip, e.name, e.mac));
    // Guest Wi-Fi and Phones are filled with made-up devices. On the guest network a long lease means hundreds
    // of visitors' phones each hold an address for days after they have left the building.
    const n = s.id === 's30' ? (s.lease > 24 ? 227 : 38) : s.id === 's40' ? 9 : 0;
    for (let i = 0, a = ipN(s.start); i < n && a <= ipN(s.end); a++) {
      if (isExcl(s, a)) continue;
      const m = (hash('a' + s.id + i).toString(16).padStart(6, '0') + hash('b' + s.id + i).toString(16).padStart(6, '0')).slice(-12);
      add('g:' + i, ipS(a), s.id === 's40' ? 'SEP' + m.toUpperCase() : GUEST[hash(s.id + i) % GUEST.length], m); i++;
    }
    s.res.forEach(r => { const pc = S.all('computer').find(c => c.ip === r.ip), live = pc ? pc.online && !pc.issues.dhcp : !r.off; out.push({ id: 'r:' + r.id, ip: r.ip, name: r.name, exp: live ? 'Reservation (active)' : 'Reservation (inactive)', mac: r.mac, desc: r.desc, res: r, live, x: 'dhcp.lease.res' }); });
    return out.sort((a, b) => ipN(a.ip) - ipN(b.ip));
  }
  function stats(s) {
    let total = 0;
    for (let a = ipN(s.start); a <= ipN(s.end); a++) if (!isExcl(s, a)) total++;
    const used = Math.min(total, leases(s).filter(l => !l.res || l.live).length);
    return { total, used, free: total - used, pct: total ? Math.round(used / total * 100) : 0 };
  }
  const scopeUp = s => HS().authorized && s.active;
  const scopeIcon = s => !scopeUp(s) ? I.scopeDown : stats(s).pct >= 80 ? I.scopeWarn : I.scope;
  const scopeX = s => !scopeUp(s) ? 'dhcp.scope.inactive' : stats(s).pct >= 80 ? 'dhcp.scope.full' : 'dhcp.scope';
  const scopeLabel = s => `Scope [${s.net}] ${s.name}`;
  // Used by other tools: can this computer get (or renew) an address? Servers have fixed addresses and never ask.
  S.dhcpUp = function (c) {
    if (!c || S.isServer(c)) return true;
    const s = HS().scopes.find(x => inNet(x, c.ip));
    return !s || scopeUp(s);
  };

  const hui = { sel: 'sc:s20', open: { srv: 1, v4: 1, 'sc:s20': 1 }, pick: null, back: [], fwd: [] };
  const SUB = [['al', 'Address Leases', 'dhcp.leases'], ['ap', 'Address Pool', 'dhcp.pool'], ['rs', 'Reservations', 'dhcp.reservations'], ['op', 'Scope Options', 'dhcp.scopeoptions'], ['po', 'Policies', 'dhcp.policies']];
  const dhParent = id => { const [k, v] = gk(id); return id === 'dhcp' ? null : id === 'srv' ? 'dhcp' : id === 'v4' || id === 'v6' ? 'srv' : k === 'sc' || !v ? 'v4' : 'sc:' + v; };
  const dhValid = id => { const [k, v] = gk(id); return !v || !!scope(v) || !['sc', 'al', 'ap', 'rs', 'op', 'po'].includes(k); };

  function dhTree() {
    const D = HS(), n = (id, d, icon, label, x, kids) => node(hui, id, d, icon, label, x, kids);
    return `<div class="tn top ${hui.sel === 'dhcp' ? 'sel' : ''}" data-act="sel" data-id="dhcp" data-x="dhcp.root"><span class="tw"></span><span class="ti">${S.app('dhcp', 16)}</span>DHCP</div>` +
      n('srv', 1, D.authorized ? I.serverUp : I.serverDown, 'bw-dc01.' + dom, 'dhcp.server', true) + (!hui.open.srv ? '' :
        n('v4', 2, D.authorized ? I.serverUp : I.serverDown, 'IPv4', 'dhcp.v4', true) + (!hui.open.v4 ? '' :
          n('so', 3, I.opt, 'Server Options', 'dhcp.serveroptions') +
          D.scopes.map(s => n('sc:' + s.id, 3, scopeIcon(s), scopeLabel(s), scopeX(s), true) + (hui.open['sc:' + s.id] ? SUB.map(b => n(b[0] + ':' + s.id, 4, b[0] === 'op' ? I.opt : I.folder, b[1], b[2])).join('') : '')).join('') +
          n('policies', 3, I.folder, 'Policies', 'dhcp.policies') + n('filters', 3, I.folder, 'Filters', 'dhcp.filters')) +
        n('v6', 2, I.server, 'IPv6', 'dhcp.v6'));
  }
  function optRows(s) {
    const D = HS(), own = s ? s.opts : D.serverOpts, rows = [];
    Object.keys(own).sort().forEach(c => rows.push({ code: c, v: own[c], level: s ? 'Scope' : 'Server' }));
    if (s) Object.keys(D.serverOpts).sort().forEach(c => { if (!own[c]) rows.push({ code: c, v: D.serverOpts[c], level: 'Server' }); });   // inherited from the server unless the scope overrides it
    return rows.sort((a, b) => a.code.localeCompare(b.code)).map(r => tr(hui, 'opt:' + r.code, OPTS[r.code][2], I.opt, [`${r.code} ${OPTS[r.code][0]}`, 'Standard', h(r.v.join(', ')), 'None', r.level + ' option']));
  }
  function dhRight() {
    const D = HS(), [k, v] = gk(hui.sel), s = v ? scope(v) : null;
    const nodeRow = (id, icon, label, x, more) => tr(hui, id, x, icon, [h(label)].concat(more || []));
    if (hui.sel === 'dhcp') return list('dhcp', [['Name', 'dhcp.col.name'], ['Status', 'dhcp.col.status']], [nodeRow('srv', D.authorized ? I.serverUp : I.serverDown, 'bw-dc01.' + dom, 'dhcp.server', [D.authorized ? 'Running' : 'Not authorized'])]);
    if (hui.sel === 'srv') return list('dhcp', [['Name', 'dhcp.col.name']], [nodeRow('v4', I.serverUp, 'IPv4', 'dhcp.v4'), nodeRow('v6', I.server, 'IPv6', 'dhcp.v6')]);
    if (hui.sel === 'v4') return list('dhcp', [['Contents of DHCP Server', 'dhcp.col.name'], ['Status', 'dhcp.col.status'], ['Description', 'dhcp.col.desc']], [nodeRow('so', I.opt, 'Server Options', 'dhcp.serveroptions', ['', ''])].concat(D.scopes.map(x => nodeRow('sc:' + x.id, scopeIcon(x), scopeLabel(x), scopeX(x), [scopeUp(x) ? '** Active **' : '<span class="bad">** Inactive **</span>', h(x.desc)])), [nodeRow('policies', I.folder, 'Policies', 'dhcp.policies', ['', '']), nodeRow('filters', I.folder, 'Filters', 'dhcp.filters', ['', ''])]));
    if (hui.sel === 'so') return list('dhcp', [['Option Name', 'dhcp.col.optname'], ['Vendor', 'dhcp.col.vendor'], ['Value', 'dhcp.col.value'], ['Policy Name', 'dhcp.col.vendor'], ['Defined at', 'dhcp.col.vendor']], optRows(null));
    if (hui.sel === 'filters') return list('dhcp', [['Name', 'dhcp.col.name'], ['Status', 'dhcp.col.status']], [`<tr data-x="dhcp.filters"><td><span class="ti">${I.folder}</span>Allow</td><td>Disabled</td></tr>`, `<tr data-x="dhcp.filters"><td><span class="ti">${I.folder}</span>Deny</td><td>Disabled</td></tr>`]);
    if (!s) return list('dhcp', [['Name', 'dhcp.col.name']], [], hui.sel === 'v6' ? 'No IPv6 scopes are configured. Brightwave only uses IPv4 inside the office.' : undefined);
    if (k === 'sc') return list('dhcp', [['Contents of Scope', 'dhcp.col.name']], SUB.map(b => nodeRow(b[0] + ':' + s.id, b[0] === 'op' ? I.opt : I.folder, b[1], b[2])));
    if (k === 'ap') return list('dhcp', [['Start IP Address', 'dhcp.col.start'], ['End IP Address', 'dhcp.col.end'], ['Description', 'dhcp.col.desc']], [tr(hui, 'range', 'dhcp.range', I.scope, [s.start, s.end, 'Address range for distribution'])].concat(s.excl.map((e, i) => tr(hui, 'ex:' + i, 'dhcp.excl', over(I.scope, B.down), [e[0], e[1], 'IP Addresses excluded from distribution']))));
    if (k === 'al') return list('dhcp', [['Client IP Address', 'dhcp.col.ip'], ['Name', 'dhcp.col.name'], ['Lease Expiration', 'dhcp.col.exp'], ['Type', 'dhcp.col.type'], ['Unique ID', 'dhcp.col.uid'], ['Description', 'dhcp.col.desc']], leases(s).map(l => tr(hui, 'le:' + l.id, l.x, l.res ? I.res : I.lease, [l.ip, h(l.name), l.exp, 'DHCP', h(l.mac), h(l.desc || '')], l.res && !l.live ? 'off' : '')), 'No devices currently hold a lease from this scope.');
    if (k === 'rs') return list('dhcp', [['Reservation', 'dhcp.col.name'], ['Unique ID', 'dhcp.col.uid'], ['Description', 'dhcp.col.desc']], s.res.slice().sort((a, b) => ipN(a.ip) - ipN(b.ip)).map(r => tr(hui, 're:' + r.id, 'dhcp.res', I.res, [`[${r.ip}] ${h(r.name)}`, h(r.mac), h(r.desc || '')])), 'There are no reservations in this scope.');
    if (k === 'op') return list('dhcp', [['Option Name', 'dhcp.col.optname'], ['Vendor', 'dhcp.col.vendor'], ['Value', 'dhcp.col.value'], ['Policy Name', 'dhcp.col.vendor'], ['Defined at', 'dhcp.col.vendor']], optRows(s));
    return list('dhcp', [['Policy Name', 'dhcp.policies']], [], 'No policies are defined. A policy gives different settings to some devices in the scope, for example a shorter lease for phones.');
  }

  S.views.dhcp = {
    render(root) {
      if (!dhValid(hui.sel)) { hui.sel = 'v4'; hui.pick = null; }
      const D = HS(), [k, v] = gk(hui.sel), s = v ? scope(v) : null, st = s ? stats(s) : null;
      root.innerHTML = mmc({
        app: 'dhcp', p: 'dhcp', title: 'DHCP', tree: dhTree(), right: dhRight(),
        tools: tb('back', 'back', 'Back', 'dhcp.tb.back', !hui.back.length) + tb('fwd', 'fwd', 'Forward', 'dhcp.tb.back', !hui.fwd.length) + tb('up', 'up', 'Up one level', 'dhcp.tb.up', !dhParent(hui.sel)) + '<span class="tsep"></span>' +
          tb('props', 'props', 'Properties', 'dhcp.m.props') + tb('del', 'del', 'Delete', 'dhcp.tb.delete') + tb('refresh', 'refresh', 'Refresh', 'dhcp.tb.refresh') + tb('help', 'help', 'Help', 'dhcp.window') + '<span class="tsep"></span>' +
          tb('stats', I.report, 'Display Statistics…', 'dhcp.m.stats') + tb('newres', over(I.lease, '<path d="M12.5 9.5v5M10 12h5" stroke="#1d8a3a" stroke-width="1.8" stroke-linecap="round"/>'), 'New Reservation…', 'dhcp.m.newres', !s),
        status: `<span>${h(s ? scopeLabel(s) : 'bw-dc01.' + dom)}</span><span>${s ? `${st.used} of ${st.total} addresses in use (${st.pct}%)` : D.authorized ? 'Authorized in Active Directory' : 'NOT authorized'}</span><span>Tip: right-click a scope, a lease or a reservation for its actions</span>`
      });
      root.onclick = e => { const a = e.target.closest('[data-act]'); if (a) return dhAct(a.dataset.act, a.dataset.id, e, a); pickRow(hui, root, e); };
      root.ondblclick = e => { const r = e.target.closest('tr[data-id]'); if (r) dhOpen(r.dataset.id); };
      root.oncontextmenu = e => {
        const r = pickRow(hui, root, e), tn = e.target.closest('.tn[data-id]');
        if (r) S.ctx(e, dhMenu(r.dataset.id)); else if (tn) S.ctx(e, dhMenu(tn.dataset.id)); else if (e.target.closest('.mmc-list')) S.ctx(e, dhMenu(hui.sel));
      };
    }
  };
  const isItem = id => ['le', 're', 'ex', 'opt'].includes(gk(id)[0]) || id === 'range';
  const curScope = () => { const v = gk(hui.sel)[1]; return v ? scope(v) : null; };
  function dhOpen(id) {
    const [k, v] = gk(id), s = curScope();
    if (k === 're') return resDlg(s, s.res.find(r => r.id === v));
    if (k === 'le') { const l = leases(s).find(x => x.id === v); return l && l.res ? resDlg(s, l.res) : S.explain('dhcp.lease', true); }
    if (k === 'opt') return optionsDlg(s);
    if (id === 'range') return scopeProps(s);
    if (isItem(id)) return;
    go(hui, id); hui.open[id] = 1; hui.open[dhParent(id)] = 1; S.render('dhcp');
  }
  function dhAct(name, id, e, el) {
    if (stdMenu(name, e, el, { app: 'dhcp', p: 'dhcp', name: 'DHCP' })) return;
    const t = hui.pick || hui.sel, s = curScope(), [tk, tv] = gk(t);
    if (name === 'm-action') return S.ctx(e, dhMenu(t), el);
    if (name === 'help') return S.explain('dhcp.window', true);
    if (name === 'stats') return s ? scopeStats(s) : serverStats();
    if (name === 'newres') return s ? resDlg(s, null) : null;
    if (name === 'props') return tk === 're' ? resDlg(s, s.res.find(r => r.id === tv)) : s ? scopeProps(s) : S.alert(DHCPN, 'Select a scope or a reservation first, then choose Properties.');
    if (name === 'del') return tk === 'le' ? delLease(s, tv) : tk === 're' ? delRes(s, tv) : tk === 'ex' ? delExcl(s, +tv) : S.alert(DHCPN, 'Select a lease, a reservation or an exclusion range in the list first.');
    if (name === 'sel') { go(hui, id); hui.open[id] = 1; }
    else if (name === 'tog') hui.open[id] = !hui.open[id];
    else if (name === 'back') step(hui, hui.back, hui.fwd);
    else if (name === 'fwd') step(hui, hui.fwd, hui.back);
    else if (name === 'up') go(hui, dhParent(hui.sel));
    else if (name === 'refresh') S.toast('Lease data re-read from bw-dc01.', '', 'DHCP');
    S.render('dhcp');
  }
  function dhMenu(id) {
    const D = HS(), [k, v] = gk(id), s = ['sc', 'al', 'ap', 'rs', 'op', 'po'].includes(k) ? scope(v) : curScope(), refresh = { label: 'Refresh', x: 'dhcp.tb.refresh', onClick: () => S.render('dhcp') };
    if (id === 'srv') return [
      { label: 'Add/Remove Bindings…', disabled: true }, { label: D.authorized ? 'Unauthorize' : 'Authorize', x: 'dhcp.m.authorize', onClick: authorize }, { label: 'Backup…', disabled: true }, { label: 'Restore…', disabled: true }, { sep: 1 },
      { label: 'All Tasks', x: 'dhcp.m.restart', sub: [{ label: 'Start', disabled: true }, { label: 'Stop', disabled: true }, { label: 'Pause', disabled: true }, { label: 'Resume', disabled: true }, { label: 'Restart', x: 'dhcp.m.restart', onClick: () => { S.did('Restarted the DHCP Server service', '<p>The service was down for a few seconds. Nobody noticed: a device only talks to the DHCP server when it joins the network and again halfway through its lease. Existing leases are kept in the database and survive a restart.</p>'); S.toast('The DHCP Server service was restarted.', 'ok', 'DHCP'); S.commit(); } }] },
      { sep: 1 }, refresh, { label: 'Properties', disabled: true }];
    if (id === 'v4') return [{ label: 'Display Statistics…', x: 'dhcp.m.stats', onClick: serverStats }, { label: 'New Scope…', disabled: true }, { label: 'New Superscope…', disabled: true }, { label: 'Configure Failover…', disabled: true }, { label: 'Reconcile All Scopes…', x: 'dhcp.m.reconcile', onClick: () => reconcile(null) }, { sep: 1 }, refresh, { label: 'Properties', disabled: true }];
    if (id === 'so') return [{ label: 'Configure Options…', x: 'dhcp.m.options', bold: true, onClick: () => optionsDlg(null) }, { sep: 1 }, refresh];
    if (k === 'sc') return [
      { label: 'Display Statistics…', x: 'dhcp.m.stats', onClick: () => scopeStats(s) }, { label: 'Advanced', disabled: true }, { label: 'Reconcile…', x: 'dhcp.m.reconcile', onClick: () => reconcile(s) },
      { label: s.active ? 'Deactivate' : 'Activate', x: 'dhcp.m.deactivate', onClick: () => activate(s) }, { sep: 1 }, { label: 'Delete', disabled: true }, refresh, { sep: 1 }, { label: 'Properties', bold: true, x: 'dhcp.m.props', onClick: () => scopeProps(s) }];
    if (k === 'ap') return [{ label: 'New Exclusion Range…', x: 'dhcp.m.newexcl', onClick: () => newExcl(s) }, { sep: 1 }, refresh];
    if (k === 'rs') return [{ label: 'New Reservation…', x: 'dhcp.m.newres', onClick: () => resDlg(s, null) }, { sep: 1 }, refresh];
    if (k === 'op') return [{ label: 'Configure Options…', x: 'dhcp.m.options', bold: true, onClick: () => optionsDlg(s) }, { sep: 1 }, refresh];
    if (k === 'le') { const l = leases(s).find(x => x.id === v); return !l ? [refresh] : [{ label: 'Add to Reservation', x: 'dhcp.m.addres', disabled: !!l.res, onClick: () => addRes(s, l) }, { label: 'Add to Filter', disabled: true }, { sep: 1 }, { label: 'Delete', x: 'dhcp.m.dellease', disabled: !!l.res, onClick: () => delLease(s, v) }]; }
    if (k === 're') return [{ label: 'Delete', x: 'dhcp.m.delres', onClick: () => delRes(s, v) }, { sep: 1 }, { label: 'Properties', bold: true, x: 'dhcp.m.props', onClick: () => resDlg(s, s.res.find(r => r.id === v)) }];
    if (k === 'ex') return [{ label: 'Delete', x: 'dhcp.m.newexcl', onClick: () => delExcl(s, +v) }];
    if (k === 'opt') return [{ label: 'Properties', bold: true, x: 'dhcp.m.options', onClick: () => optionsDlg(s) }];
    if (id === 'range') return [{ label: 'Properties', bold: true, x: 'dhcp.m.props', onClick: () => scopeProps(s) }];
    return [refresh, { label: 'Help', onClick: () => S.explain('dhcp.window', true) }];
  }

  function authorize() {
    const D = HS(), go2 = () => {
      D.authorized = !D.authorized;
      S.did(`${D.authorized ? 'Authorized' : 'Unauthorized'} the DHCP server bw-dc01`, D.authorized
        ? '<p>The server is listed in Active Directory as an approved DHCP server again and answers requests. Devices that could not get an address pick one up at their next attempt (within about 5 minutes).</p>'
        : '<p>The server was removed from the list of approved DHCP servers in Active Directory. A Windows DHCP server that finds itself not on that list <b>refuses to hand out addresses</b> — a safety net against someone plugging in a rogue server.</p><p><gl-i class=warn></gl-i> Nothing breaks immediately: every device keeps its current lease. Then, as leases come up for renewal and new devices join, they get no answer and fall back to useless <b>169.254.x.x</b> addresses — an outage that creeps in over hours or days.</p>');
      S.commit();
    };
    if (D.authorized) S.confirm(DHCPN, 'Are you sure you want to unauthorize this DHCP server? It will stop servicing all clients.', go2); else go2();
  }
  function activate(s) {
    const go2 = () => {
      s.active = !s.active;
      S.did(`${s.active ? 'Activated' : 'Deactivated'} scope ${s.name}`, s.active
        ? `<p>The server hands out addresses from <code>${s.start} – ${s.end}</code> again.</p>`
        : `<p>The server no longer offers or renews addresses on the <b>${h(s.name)}</b> network (${s.net}). Devices keep working on the lease they have — until it reaches renewal time. Then each one is refused, and when the lease finally expires it gives itself a <b>169.254.x.x</b> address and drops off the network.</p><p><gl-i class=warn></gl-i> So the damage arrives gradually: a new or restarted PC fails straight away (<code>ipconfig /renew</code> reports that the DHCP server cannot be contacted), everyone else over the next ${dur(s.lease)}. Deactivate is meant for retiring a scope — not for "pausing" one.</p>`);
      S.commit();
    };
    if (s.active) S.confirm(DHCPN, 'Are you sure you want to deactivate this scope? Clients will no longer be able to obtain or renew a lease from it.', go2); else go2();
  }
  function reconcile(s) {
    const m = S.modal({
      title: 'Reconcile' + (s ? '' : ' All Scopes'), width: 440, body: `<div class="frm" data-x="dhcp.m.reconcile"><p class="note">To verify that the scope information in the database is consistent with the registry, click Verify.</p><div class="dh-grid"><table><thead><tr><th>IP Address</th><th>Scope</th></tr></thead><tbody><tr class="empty"><td colspan="2">&nbsp;</td></tr></tbody></table></div></div>`,
      buttons: [{ label: 'Verify', primary: true, onClick: () => { S.explain('dhcp.m.reconcile', true); S.alert(DHCPN, 'The database is consistent.'); return false; } }, { label: 'Cancel' }]
    });
    return m;
  }
  const statDlg = (title, rows) => S.modal({ title, width: 400, body: `<div class="dh-grid tall">${table([['Description', 'dhcp.m.stats'], ['Details', 'dhcp.m.stats']], rows.map(r => `<tr data-x="${r[2] || 'dhcp.m.stats'}"><td>${r[0]}</td><td>${r[1]}</td></tr>`))}</div>`, buttons: [{ label: 'Refresh', onClick: () => false }, { label: 'Close', primary: true }] });
  function scopeStats(s) {
    const t = stats(s);
    S.explain(t.pct >= 80 ? 'dhcp.scope.full' : 'dhcp.m.stats', true);
    statDlg(`Scope [${s.net}] Statistics`, [['Total Addresses', t.total, 'dhcp.st.total'], ['In Use', `${t.used} (${t.pct}%)`, 'dhcp.st.inuse'], ['Available', `${t.free} (${100 - t.pct}%)`, 'dhcp.st.available']]);
  }
  function serverStats() {
    const D = HS(), all = D.scopes.map(stats), tot = all.reduce((a, t) => a + t.total, 0), used = all.reduce((a, t) => a + t.used, 0), pct = Math.round(used / tot * 100);
    statDlg('Server bw-dc01.' + dom + ' Statistics', [['Start Time', S.fmtDate(ago(37))], ['Up Time', '888 Hours, 14 Minutes, 9 Seconds'], ['Discovers', 4127], ['Offers', 4126], ['Requests', 9860], ['Acks', 9854], ['Nacks', 6], ['Declines', 0], ['Releases', 213], ['Total Scopes', D.scopes.length], ['Total Addresses', tot, 'dhcp.st.total'], ['In Use', `${used} (${pct}%)`, 'dhcp.st.inuse'], ['Available', `${tot - used} (${100 - pct}%)`, 'dhcp.st.available']]);
  }
  function scopeProps(s) {
    const d = { name: s.name, desc: s.desc, start: s.start, end: s.end, days: Math.floor(s.lease / 24), hours: s.lease % 24, ddns: s.ddns };
    tabDlg(`Scope [${s.net}] ${s.name} Properties`, [
      ['General', 'dhcp.sp.name', () => fld('Scope name:', 'name', d.name, 'dhcp.sp.name') + `<div class="row2">${fld('Start IP address:', 'start', d.start, 'dhcp.sp.range')}${fld('End IP address:', 'end', d.end, 'dhcp.sp.range')}</div>` + ro('Subnet mask:', s.mask + '   Length: 24', 'dhcp.sp.mask') +
        `<fieldset data-x="dhcp.sp.lease"><legend>Lease duration for DHCP clients</legend><label class="ck"><input type="radio" checked disabled><span>Limited to:</span></label><div class="row2">${fld('Days:', 'days', d.days, 'dhcp.sp.lease')}${fld('Hours:', 'hours', d.hours, 'dhcp.sp.lease')}</div><label class="ck"><input type="radio" disabled><span>Unlimited</span></label></fieldset>` + fld('Description:', 'desc', d.desc, 'dhcp.col.desc')],
      ['DNS', 'dhcp.sp.dns', () => `<p class="note">You can setup the DHCP server to automatically update authoritative DNS servers with the host (A) and pointer (PTR) records of DHCP clients.</p>${chk('Enable DNS dynamic updates according to the settings below:', 'ddns', d.ddns, 'dhcp.sp.dns')}<label class="ck"><input type="radio" checked disabled><span>Dynamically update DNS records only if requested by the DHCP clients</span></label><label class="ck"><input type="radio" disabled><span>Always dynamically update DNS records</span></label><label class="ck"><input type="checkbox" checked disabled><span>Discard A and PTR records when lease is deleted</span></label>`],
      ['Advanced', 'dhcp.sp.advanced', () => `<p class="note">Assign IP addresses dynamically to clients of:</p><label class="ck"><input type="radio" checked disabled><span>DHCP</span></label><label class="ck"><input type="radio" disabled><span>BOOTP</span></label><label class="ck"><input type="radio" disabled><span>Both</span></label><label data-x="dhcp.sp.advanced">Delay configuration — subnet delay in milliseconds:<input type="text" value="0" disabled></label>`]
    ], {
      d, width: 430, cls: 'dh-dlg', apply: () => {
        const name = String(d.name).trim(), start = String(d.start).trim(), end = String(d.end).trim(), lease = (+d.days || 0) * 24 + (+d.hours || 0);
        if (!name) return stop(DHCPN, 'The scope name cannot be empty.');
        if (!ipOk(start) || !ipOk(end) || !inNet(s, start) || !inNet(s, end) || ipN(start) > ipN(end)) return stop(DHCPN, `The specified range either overlaps an existing range or is not valid.<br><br>Both addresses must be inside the scope's own network ${s.net} / 24, and the start must not be higher than the end.`);
        if (!(lease >= 1) || +d.days < 0 || +d.hours < 0) return stop(DHCPN, 'The lease duration must be at least 1 hour.');
        const before = stats(s).pct, was = s.lease;
        Object.assign(s, { name, desc: String(d.desc).trim(), start, end, lease, ddns: !!d.ddns });
        const after = stats(s).pct;
        S.did(`Changed scope ${s.name}`, `<p>Range <code>${start} – ${end}</code>, lease duration <b>${dur(lease)}</b>.</p>${lease !== was ? `<p>The lease duration is how long a device may keep its address without checking in. <b>Long</b> (8 days) suits office PCs that are here every day. <b>Short</b> (a few hours) suits guest Wi-Fi, where visitors come and go and a long lease leaves hundreds of addresses reserved for phones that left the building days ago.</p><p>Existing leases keep their old expiry; the new duration applies as each device renews.</p>` : ''}${before !== after ? `<p>${after < before ? '<gl-i class=ok></gl-i>' : '<gl-i class=warn></gl-i>'} Addresses in use: ${before}% → <b>${after}%</b>.</p>` : ''}`);
        S.commit();
      }
    });
  }
  function newExcl(s) {
    S.modal({
      title: 'Add Exclusion', width: 380, body: `<div class="frm"><p class="note">Type the IP address range that you want to exclude. If you want to exclude a single address, type an address in Start IP address only.</p>${fld('Start IP address:', 'a', s.net.replace(/\d+$/, ''), 'dhcp.ex.range')}${fld('End IP address:', 'b', '', 'dhcp.ex.range')}</div>`,
      buttons: [{
        label: 'Add', primary: true, onClick: m => {
          const a = val(m, 'a'), b = val(m, 'b') || a;
          if (!ipOk(a) || !ipOk(b) || ipN(a) > ipN(b) || ipN(a) < ipN(s.start) || ipN(b) > ipN(s.end)) return stop(DHCPN, `The specified exclusion range is not valid. It must lie inside the scope's address range (${s.start} – ${s.end}).`);
          if (s.excl.some(e => ipN(a) <= ipN(e[1]) && ipN(b) >= ipN(e[0]))) return stop(DHCPN, 'The specified range overlaps an existing exclusion range.');
          const hit = leases(s).filter(l => ipN(l.ip) >= ipN(a) && ipN(l.ip) <= ipN(b));
          s.excl.push([a, b]);
          S.did(`Excluded ${a === b ? a : a + ' – ' + b} from scope ${s.name}`, `<p>The server will never hand out ${a === b ? 'this address' : 'these addresses'}. Exclusions protect addresses that are typed into a device by hand (switches, a firewall, an old printer) so DHCP cannot give the same address to a laptop and cause an <b>IP address conflict</b>.</p>${hit.length ? `<p><gl-i class=warn></gl-i> ${hit.length} device${hit.length === 1 ? '' : 's'} currently hold${hit.length === 1 ? 's' : ''} an address in that range (${hit.slice(0, 3).map(l => h(l.name)).join(', ')}${hit.length > 3 ? '…' : ''}). They keep it until renewal, then are moved to another address.</p>` : ''}`);
          S.commit();
        }
      }, { label: 'Close' }]
    });
  }
  function delExcl(s, i) {
    const e = s.excl[i];
    if (!e) return;
    S.confirm(DHCPN, `Are you sure you want to delete the exclusion range ${e[0]} – ${e[1]}?`, () => { s.excl.splice(i, 1); hui.pick = null; S.did(`Removed exclusion ${e[0]} – ${e[1]} from scope ${s.name}`, '<p>Those addresses are available for leasing again. Make sure nothing still uses one of them as a fixed address, or two devices will end up with the same IP.</p>'); S.commit(); });
  }
  // New Reservation… and a reservation's Properties share one dialog.
  function resDlg(s, r) {
    S.modal({
      title: r ? `Reservation [${r.ip}] ${r.name} Properties` : 'New Reservation', width: 400,
      body: `<div class="frm"><p class="note">${r ? 'A reservation always gives this device the same IP address.' : 'Provide information for a reserved client.'}</p>${fld('Reservation name:', 'name', r ? r.name : '', 'dhcp.nr.name')}${fld('IP address:', 'ip', r ? r.ip : s.net.replace(/\d+$/, ''), 'dhcp.nr.ip', r ? 'disabled' : '')}${fld('MAC address:', 'mac', r ? r.mac : '', 'dhcp.nr.mac')}${fld('Description:', 'desc', r ? r.desc || '' : '', 'dhcp.nr.desc')}
        <fieldset data-x="dhcp.nr.type"><legend>Supported types</legend><label class="ck"><input type="radio" checked disabled><span>Both</span></label><label class="ck"><input type="radio" disabled><span>DHCP</span></label><label class="ck"><input type="radio" disabled><span>BOOTP</span></label></fieldset></div>`,
      buttons: [{
        label: r ? 'OK' : 'Add', primary: true, onClick: m => {
          const D = HS(), name = val(m, 'name'), ip = r ? r.ip : val(m, 'ip'), mac = macN(val(m, 'mac')), desc = val(m, 'desc');
          if (!name) return stop(DHCPN, 'Type a name for the reservation.');
          if (!ipOk(ip) || !inNet(s, ip)) return stop(DHCPN, `The specified IP address is not valid for this scope.<br><br>A reservation in this scope must be an address on the network ${s.net} / 24.`);
          if (!macOk(mac)) return stop(DHCPN, 'The unique identifier you have entered is not valid.<br><br>A MAC address is 12 hexadecimal characters (0-9, A-F), for example 8C-04-BA-14-65-0A.');
          const clash = s.res.some(x => x !== r && (x.ip === ip || x.mac === mac)) || (!r && leases(s).some(l => !l.res && l.ip === ip && l.mac !== mac));
          if (clash) return stop(DHCPN, 'The specified IP address or hardware address is being used by another client.');
          if (r) { Object.assign(r, { name, mac, desc }); S.did(`Changed reservation ${name}`, `<p>The reservation for <code>${ip}</code> now belongs to the network card <code>${h(mac)}</code>. If the device was replaced, the new one gets the old address the next time it asks.</p>`); }
          else {
            s.res.push({ id: 'n' + D.seq++, ip, name, mac, desc, off: !leases(s).some(l => l.mac === mac) && !S.all('computer').some(c => c.ip === ip) });
            S.did(`Reserved ${ip} for ${name}`, `<p>Whenever the device with MAC address <code>${h(mac)}</code> asks for an address, the server gives it <code>${ip}</code> — always the same one, and nobody else can have it.</p><p>The device still uses DHCP, so it still receives the gateway and DNS settings centrally. That is why a reservation beats typing a static address into a printer. It shows as <i>inactive</i> until that device next asks for its address.</p>`);
          }
          S.commit();
        }
      }, { label: r ? 'Cancel' : 'Close' }]
    });
  }
  function addRes(s, l) {
    const D = HS();
    s.res.push({ id: 'n' + D.seq++, ip: l.ip, name: l.name.endsWith('.' + dom) ? l.name.slice(0, -dom.length - 1).toUpperCase() : l.name, mac: l.mac, desc: '' });
    S.did(`Converted the lease of ${l.name} to a reservation`, `<p><code>${l.ip}</code> is now permanently reserved for the network card <code>${h(l.mac)}</code>. The device does not notice anything: it simply always gets this address from now on.</p><p>This is the quick way to pin a printer or a PC that other systems reach by IP address — no typing of MAC addresses.</p>`);
    S.commit();
    S.alert(DHCPN, 'The lease(s) were successfully converted to a reservation.');
  }
  function delLease(s, id) {
    const l = leases(s).find(x => x.id === id);
    if (!l) return;
    if (l.res) return stop(DHCPN, 'This entry is a reservation. To remove it, delete the reservation in the Reservations folder.');
    S.confirm(DHCPN, `Are you sure you want to delete this lease?<br><br><b>${l.ip}</b> — ${h(l.name)}`, () => {
      s.gone[id] = Date.now(); hui.pick = null;
      S.did(`Deleted the lease of ${l.name}`, `<p>The server forgot that <code>${l.ip}</code> belongs to ${h(l.name)}. The <b>device</b> was not told: it keeps using the address until its next renewal, so nothing is disconnected.</p><p>Meanwhile the server may offer the same address to someone else — which is how deleting leases to "free up space" causes IP conflicts. If the device is still on the network it simply asks again and reappears in this list (in this simulator: after a couple of minutes).</p><p>The right fix for a full scope is a shorter lease or a bigger range, not deleting leases.</p>`);
      S.commit();
    });
  }
  function delRes(s, id) {
    const r = s.res.find(x => x.id === id);
    if (!r) return;
    S.confirm(DHCPN, `Are you sure you want to delete this reservation?<br><br><b>[${r.ip}] ${h(r.name)}</b>`, () => {
      s.res = s.res.filter(x => x !== r); hui.pick = null;
      S.did(`Deleted reservation ${r.name}`, `<p><code>${r.ip}</code> is no longer tied to ${h(r.name)}. At its next renewal the device gets whatever address is free — probably a different one.</p><p><gl-i class=warn></gl-i> Anything that reaches it <b>by IP address</b> (a printer port on the print server, a firewall rule, a scan-to-folder setting) stops working when the address changes.</p>`);
      S.commit();
    });
  }
  // Configure Options…: tick an option, select it, and type its value below.
  function optionsDlg(s) {
    const D = HS(), own = s ? s.opts : D.serverOpts, d = {};
    Object.keys(OPTS).forEach(c => { d[c] = { on: !!own[c], v: (own[c] || (s && D.serverOpts[c]) || []).join('\n') }; });
    let cur = Object.keys(own)[0] || '003';
    const m = S.modal({
      title: s ? 'Scope Options' : 'Server Options', width: 440, body: '',
      buttons: [{
        label: 'OK', primary: true, onClick: () => {
          const next = {};
          for (const c of Object.keys(OPTS)) {
            if (!d[c].on) continue;
            const vals = d[c].v.split(OPTS[c][1] === 'ip' ? /[\s,;]+/ : /\n+/).map(x => x.trim()).filter(Boolean);
            if (!vals.length) return stop(DHCPN, `Option ${c} ${OPTS[c][0]} is ticked but has no value. Type a value or untick it.`);
            if (OPTS[c][1] === 'ip' && vals.some(x => !ipOk(x))) return stop(DHCPN, `Option ${c} ${OPTS[c][0]}: <b>${h(vals.find(x => !ipOk(x)))}</b> is not a valid IP address.`);
            next[c] = OPTS[c][1] === 'ip' ? vals : [vals[0]];
          }
          if (JSON.stringify(next) === JSON.stringify(own)) return;
          if (s) s.opts = next; else D.serverOpts = next;
          const eff = Object.assign({}, D.serverOpts, s ? s.opts : {}), bad = (s ? [s] : D.scopes).filter(x => !Object.assign({}, D.serverOpts, x.opts)['003'] || !Object.assign({}, D.serverOpts, x.opts)['006']);
          S.did(`Changed ${s ? 'scope options of ' + s.name : 'DHCP server options'}`, `<p>Options are the extra settings delivered <b>with</b> the IP address. Now in effect${s ? ' for this scope' : ' server-wide'}:</p><ul>${Object.keys(eff).sort().map(c => `<li><b>${c} ${OPTS[c][0]}</b>: ${eff[c].map(h).join(', ')}</li>`).join('')}</ul><p>${s ? 'A scope option overrides the server option with the same number.' : 'Server options apply to every scope that does not set its own value.'} Devices receive the change at their next renewal — or at once with <code>ipconfig /renew</code>.</p>${bad.length ? `<p><gl-i class=warn></gl-i> ${bad.map(x => h(x.name)).join(', ')}: without <b>003 Router</b> devices cannot leave their own network (no internet, no servers); without <b>006 DNS Servers</b> they cannot resolve any name. Either way users report "the network is down".</p>` : ''}`);
          S.commit();
        }
      }, { label: 'Cancel' }]
    });
    function draw() {
      const o = OPTS[cur];
      m.body.innerHTML = `<div class="frm"><div class="tabs"><button class="on" data-x="dhcp.m.options">General</button><button disabled>Advanced</button></div><div class="tabpane dh-dlg"><p class="note">Available Options</p>
        <div class="pick-list">${Object.keys(OPTS).map(c => `<div class="pick-row ${c === cur ? 'sel' : ''}" data-opt="${c}" data-x="${OPTS[c][2]}"><input type="checkbox" data-on="${c}" ${d[c].on ? 'checked' : ''}><span>${c} ${OPTS[c][0]}</span><em>${s && !d[c].on && D.serverOpts[c] ? 'inherited from server' : ''}</em></div>`).join('')}</div>
        <fieldset data-x="${o[2]}"><legend>Data entry — ${cur} ${o[0]}</legend><label>${o[1] === 'ip' ? 'IP addresses (one per line, in order of preference):' : 'String value:'}${o[1] === 'ip' ? `<textarea data-v rows="3" ${d[cur].on ? '' : 'disabled'}>${h(d[cur].v)}</textarea>` : `<input type="text" data-v value="${h(d[cur].v)}" ${d[cur].on ? '' : 'disabled'}>`}</label></fieldset></div></div>`;
      m.$$('[data-opt]').forEach(el => el.onclick = e => { const c = el.dataset.opt; if (e.target.matches('input')) d[c].on = e.target.checked; cur = c; draw(); });
      const v = m.$('[data-v]'); v.oninput = () => { d[cur].v = v.value; };
    }
    draw();
  }
})();
