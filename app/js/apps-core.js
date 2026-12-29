// =============================================================================
// apps-core.js — what the extra first- and second-line tools share.
//
// The tools themselves are in apps-office.js (Outlook, Teams, Quick Assist),
// apps-pc.js (File Explorer, Settings, Task Manager), apps-admin.js (Services,
// Event Viewer, Device Manager), apps-cloud.js (Entra, Exchange, Intune) and
// apps-server.js (Group Policy, DNS, DHCP). Their explanations are in explain-*.js.
//
//   Sim.ext(key)          extra saved state for these tools, created on first use
//   Sim.pcx(computerId)   facts about one PC that several tools agree on
//   Sim.host(app)         the PC a tool is looking at (yours, or a remote one)
//   Sim.openOn(app, id)   open a tool against another PC
// =============================================================================
(function () {
  const S = Sim, h = S.h;

  // ---------------------------------------------------------------------------
  // Extra saved state. Each tool registers how its own part starts:
  //   Sim.extSeed.dns = () => ({ records: [...] });   …   Sim.ext('dns').records
  // It lives inside Sim.state, so it is saved with everything else and
  // "Reset simulation" clears it.
  // ---------------------------------------------------------------------------
  S.extSeed = {};
  S.ext = function (key) {
    const e = S.state.ext || (S.state.ext = {});
    return e[key] || (e[key] = S.extSeed[key] ? S.extSeed[key]() : {});
  };

  // ---------------------------------------------------------------------------
  // Facts about a PC that more than one tool shows. (The four faults a ticket can
  // ask you to fix — dns, spooler, dhcp, gpo — stay on the computer object itself.)
  //   updates    'due' = Windows updates are waiting (Settings installs them; Intune marks the PC non-compliant until then)
  //   restart    true  = a restart is pending
  //   bitlocker  is the disk encrypted? (Intune compliance, File Explorer)
  //   killed     processes ended in Task Manager · svc: service states changed in Services · dev: device states changed in Device Manager
  // ---------------------------------------------------------------------------
  S.extSeed.pc = () => ({
    'c-lt002': { updates: 'due' },                    // Daniel's laptop is behind on Windows updates
    'c-lt008': { restart: true },                     // Grace's laptop installed updates and wants a restart
    'c-lt009': { bitlocker: false, updates: 'due' }   // the new, not yet set up laptop
  });
  const PCDEF = { updates: 'ok', restart: false, bitlocker: true };
  S.pcx = function (id) {
    const all = S.ext('pc'), p = all[id] || (all[id] = {});
    Object.keys(PCDEF).forEach(k => { if (!(k in p)) p[k] = PCDEF[k]; });
    ['killed'].forEach(k => { if (!Array.isArray(p[k])) p[k] = []; });
    ['svc', 'dev'].forEach(k => { if (!p[k] || typeof p[k] !== 'object') p[k] = {}; });
    return p;
  };
  S.isServer = c => c.parent === 'dc' || c.parent === 'bw-servers';
  S.macOf = c => '8C-04-BA-' + c.ip.split('.').slice(1).map(n => (+n).toString(16).toUpperCase().padStart(2, '0')).join('-');   // the same address ipconfig /all prints
  // Windows 11 23H2. A PC with updates waiting is one monthly build behind.
  S.osBuild = c => S.isServer(c) ? (/2019/.test(c.os) ? '10.0.17763.6893' : '10.0.20348.3207') : (S.pcx(c.id).updates === 'due' ? '10.0.22631.4460' : '10.0.22631.4890');
  // Can a remote tool on your PC reach this computer over the network?
  S.reachable = c => !!c && c.online && !c.issues.dhcp && !S.obj(S.MYPC).issues.dhcp;

  // ---------------------------------------------------------------------------
  // Which PC is a tool looking at?
  // Task Manager, Settings, File Explorer, Services, Event Viewer and Device Manager
  // normally show YOUR PC (BW-IT-01). They show another PC when
  //   * you opened them inside a Quick Assist session (via 'qa'), or
  //   * you used the console's "Connect to another computer…" (via 'mmc').
  // ---------------------------------------------------------------------------
  const hosts = {};                                   // app -> { id, via }
  const cur = app => { const t = hosts[app]; return t && t.id !== S.MYPC && S.obj(t.id) ? t : null; };
  S.host = app => S.obj((cur(app) || {}).id || S.MYPC);
  S.hostVia = app => (cur(app) || {}).via || null;
  S.openOn = function (app, id, via) {
    if (!S.views[app]) return;
    if (id && id !== S.MYPC) hosts[app] = { id, via: via || 'mmc' }; else delete hosts[app];
    S.go(app); S.render(app);
  };
  S.dropHost = app => { delete hosts[app]; };          // called when the tool's window is closed
  // When a Quick Assist session (or a desk visit) ends, the windows that belonged to the user's PC
  // disappear from your screen with it. Opened again, the tool shows your own PC.
  S.releaseHosts = function (via) {
    Object.keys(hosts).forEach(a => { if (hosts[a].via === via) { delete hosts[a]; if (S.isOpen(a)) S.closeWin(a); } });
    S.render();
  };
  // A strip across the top of a tool that is showing somebody else's PC.
  //   'qa'   you are controlling it through Quick Assist
  //   'desk' you walked over and are sitting at it
  //   'mmc'  the console on your PC is connected to it over the network
  S.remoteBar = function (app) {
    const via = S.hostVia(app), c = S.host(app), u = S.obj(c.user);
    if (!via) return '';
    const txt = { qa: 'Quick Assist — you are controlling', desk: 'At the desk — you are sitting at', mmc: 'Connected to', rdp: 'Remote Desktop — this window is running on' }[via];
    return `<div class="rbar ${via}" data-x="${via === 'qa' ? 'qa.bar' : via === 'desk' ? 'qa.desk' : via === 'rdp' ? 'rdp.bar' : 'shell.remote'}">${S.app(via === 'mmc' ? 'devmgmt' : via === 'rdp' ? 'mstsc' : 'qa', 16)}<span>${txt} <b>${h(c.name)}</b>${u ? ' (' + h(u.display) + '’s PC)' : via === 'rdp' ? ' (' + h(c.ip) + ')' : ''}</span></div>`;
  };
  // Is this tool being used hands-on (at the keyboard, through Quick Assist or in a Remote Desktop session), not just connected over the network?
  S.handsOn = app => S.hostVia(app) !== 'mmc';

  // ---------------------------------------------------------------------------
  // Run box names. Typing these into PowerShell, the Start menu or Task Manager's
  // "Run new task" opens the program, as the same names do on a real PC.
  // ---------------------------------------------------------------------------
  const RUN = [
    [/^dsa\.msc$/, 'ad'], [/^gpmc\.msc$/, 'gpmc'], [/^dnsmgmt\.msc$/, 'dns'], [/^dhcpmgmt\.msc$/, 'dhcp'],
    [/^services\.msc$/, 'services'], [/^eventvwr(\.msc|\.exe)?$/, 'eventvwr'], [/^devmgmt\.msc$/, 'devmgmt'], [/^taskmgr(\.exe)?$/, 'taskmgr'],
    // Windows Server: Remote Desktop, Server Manager and the consoles on its Tools menu (apps-srv*.js)
    [/^mstsc(\.exe)?( .*)?$/, 'mstsc'], [/^servermanager(\.exe)?$/, 'srvmgr'],
    [/^compmgmt\.msc$/, 'compmgmt'], [/^diskmgmt\.msc$/, 'diskmgmt'], [/^fsrm\.msc$/, 'fsrm'], [/^wbadmin\.msc$/, 'wbadmin'], [/^printmanagement\.msc$/, 'printmgmt'],
    [/^secpol\.msc$/, 'secpol'], [/^wf\.msc$/, 'wfas'], [/^lusrmgr\.msc$/, 'lusrmgr'], [/^(certlm|certmgr)\.msc$/, 'certlm'],
    [/^taskschd\.msc$/, 'taskschd'], [/^perfmon(\.msc|\.exe)?$/, 'perfmon'], [/^(resmon|perfmon \/res)(\.exe)?$/, 'resmon'], [/^regedit(\.exe)?$/, 'regedit'], [/^msconfig(\.exe)?$/, 'msconfig'], [/^msinfo32(\.exe)?$/, 'msinfo'],
    [/^dssite\.msc$/, 'dssite'], [/^domain\.msc$/, 'domain'], [/^dsac(\.exe)?$/, 'adac'], [/^adsiedit\.msc$/, 'adsi'], [/^inetmgr(\.exe)?$/, 'iis'],
    // "control", "control printers" and every *.cpl name open the Control Panel (on the page that name stands for)
    [/^control(\.exe)?( .+)?$|^control panel$|^[a-z]+\.cpl$|^(wf|certmgr|lusrmgr|compmgmt)\.msc$|^(netplwiz|msinfo32|optionalfeatures|systempropertiesadvanced|sndvol)(\.exe)?$/, 'cpl'],
    [/^explorer(\.exe)?$|^\\\\/, 'explorer'], [/^ms-settings:/, 'settings'],
    [/^outlook(\.exe)?$/, 'outlook'], [/^(ms-teams|teams)(\.exe)?$/, 'teams'], [/^quickassist(\.exe)?$/, 'qa'],
    [/^(powershell|pwsh|cmd|wt)(\.exe)?$/, 'term'], [/^notepad(\.exe)?$|\.txt$/, 'notes'],
    [/entra\.microsoft\.com|portal\.azure\.com|aad\.portal/, 'entra'], [/admin\.exchange\.microsoft\.com|outlook\.office365\.com\/ecp/, 'exchange'], [/intune\.microsoft\.com|endpoint\.microsoft\.com/, 'intune'],
    [/outlook\.office\.com/, 'outlook'], [/teams\.microsoft\.com/, 'teams'],
    [/admin\.microsoft|portal\.office|^msedge(\.exe)?$/, 'm365'], [/servicedesk/, 'tickets'], [/intranet.*kb|intranet/, 'kb']
  ];
  S.appFor = function (text) {
    const t = String(text || '').trim().toLowerCase().replace(/^start\s+/, '').replace(/^https?:\/\//, '').replace(/^"|"$/g, '');
    const hit = t && (RUN.find(r => r[0].test(t) && S.views[r[1]]) || RUN.find(r => r[0].test(t)));   // the first program of that name that is installed
    if (hit && hit[1] === 'cpl' && !S.views.cpl && /^control|ncpa|appwiz/.test(t)) return S.views.settings ? 'settings' : null;
    if (hit && hit[1] === 'cpl') S.cplWant = t;        // the Control Panel reads this to open the right applet (apps-cpl.js)
    return hit && S.views[hit[1]] ? hit[1] : null;
  };
  S.PC_TOOLS = ['explorer', 'settings', 'cpl', 'taskmgr', 'services', 'eventvwr', 'devmgmt'];   // tools that look at one PC
  S.RSAT = ['ad', 'gpmc', 'dns', 'dhcp'];                                                // only installed on the IT workstation

  // Double-click on a row that redraws itself when selected: the first click replaces the row, so the
  // browser sends "dblclick" to an element that is no longer on the page and the window never hears it.
  // When that happens, pass the double-click on to whatever is under the pointer now.
  document.addEventListener('click', e => {
    if (e.detail !== 2 || !e.isTrusted || e.target.isConnected) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (el) el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, view: window, detail: 2, clientX: e.clientX, clientY: e.clientY }));
  });
})();
