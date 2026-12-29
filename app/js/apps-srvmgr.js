// =============================================================================
// apps-srvmgr.js — getting onto a server, and the first window you see there.
//
//   Remote Desktop Connection (mstsc)   signs you in to a server's own desktop
//   Server Manager                      the console that opens at every logon on
//                                       Windows Server 2022: Dashboard, Local Server,
//                                       All Servers, one page per role, File and
//                                       Storage Services, and the Manage / Tools menus
//
// Nobody walks into the server room for everyday work. You either connect a
// console on your own PC to the server (RSAT), or you sign in to the server with
// Remote Desktop and work on its desktop. Both ways are here:
//   * Server Manager opened from YOUR Start menu is the RSAT one: it has no
//     "Local Server" page and manages all five servers over the network.
//   * Inside a Remote Desktop session every tool you start runs ON that server.
//     Its window carries a blue "Remote Desktop" strip so you always know.
//
// The facts about the servers come from server-core.js; the wizards (Add Roles
// and Features, New Share, New Volume …) are in apps-srvwiz.js.
// =============================================================================
(function () {
  const S = Sim, h = S.h, $ = S.$, $$ = S.$$;
  const MST = 'mstsc', APP = 'srvmgr', dom = S.DOMAIN, K = S.SRV;
  const hash = s => { let n = 7; for (const ch of String(s)) n = (n * 31 + ch.charCodeAt(0)) % 100003; return n; };
  const stop = (title, html) => { S.alert(title, html, undefined, 'error'); return false; };
  const cplOf = c => { S.srv(c.id); const all = S.ext('cpl'); return all[c.id] || (all[c.id] = {}); };

  // ---------------------------------------------------------------------------
  // The tools a server offers (Server Manager's Tools menu and the Start menu's
  // "Windows Administrative Tools" folder show the same list).
  // [label, simulator program or null (exists in Windows, not simulated), installed when one of these is installed]
  // ---------------------------------------------------------------------------
  const ADT = ['RSAT-ADDS-Tools'];
  const TOOLS = [
    ['Active Directory Administrative Center', 'adac', ['RSAT-AD-AdminCenter']], ['Active Directory Domains and Trusts', 'domain', ADT], ['Active Directory Module for Windows PowerShell', 'term', ['RSAT-AD-PowerShell']],
    ['Active Directory Sites and Services', 'dssite', ADT], ['Active Directory Users and Computers', 'ad', ADT], ['ADSI Edit', 'adsi', ADT],
    ['Component Services', null], ['Computer Management', 'compmgmt'], ['Defragment and Optimize Drives', null], ['DFS Management', null, ['RSAT-DFS-Mgmt-Con']],
    ['DHCP', 'dhcp', ['RSAT-DHCP']], ['Disk Cleanup', null], ['DNS', 'dns', ['RSAT-DNS-Server']], ['Event Viewer', 'eventvwr'],
    ['File Server Resource Manager', 'fsrm', ['RSAT-FSRM-Mgmt']], ['Group Policy Management', 'gpmc', ['GPMC']], ['Internet Information Services (IIS) Manager', 'iis', ['Web-Mgmt-Console']],
    ['iSCSI Initiator', null], ['Local Security Policy', 'secpol'], ['Microsoft Azure Services', null], ['ODBC Data Sources (64-bit)', null], ['Performance Monitor', 'perfmon'],
    ['Print Management', 'printmgmt', ['RSAT-Print-Services']], ['Recovery Drive', null], ['Registry Editor', 'regedit'], ['Resource Monitor', 'resmon'], ['Services', 'services'],
    ['System Configuration', 'msconfig'], ['System Information', 'msinfo'], ['Task Scheduler', 'taskschd'], ['Windows Defender Firewall with Advanced Security', 'wfas'],
    ['Windows Memory Diagnostic', null], ['Windows PowerShell', 'term'], ['Windows PowerShell ISE', null, ['PowerShell-ISE']], ['Windows Server Backup', 'wbadmin', ['Windows-Server-Backup']]
  ];
  const RSATPC = ['adac', 'domain', 'dssite', 'ad', 'adsi', 'dhcp', 'dns', 'fsrm', 'gpmc', 'printmgmt'];      // what RSAT puts on your Windows 11 PC
  S.srvTools = function (c) {
    const mine = c.id === S.MYPC;
    return TOOLS.filter(t => !t[2] || (mine ? RSATPC.includes(t[1]) || (t[1] === 'term' && t[0] !== 'Windows PowerShell') : t[2].some(n => S.srvHas(c, n))))
      .filter(t => !(mine && ['iis', 'wbadmin'].includes(t[1]))).map(t => ({ label: t[0], app: t[1], off: !t[1] || !S.views[t[1]] }));
  };
  // Start a tool for computer c. via = how you are there ('rdp' in a Remote Desktop session; nothing = your own PC).
  function openTool(app, c, via) {
    if (!app || !S.views[app]) return S.alert('Not simulated', 'This tool exists on a real server but is not part of the simulator.');
    if (app === 'term') return c.id === S.MYPC ? S.go('term') : S.termAt(c.id);
    if (app === MST) return S.go(MST);
    if ((S.DOMAIN_TOOLS || []).includes(app)) return S.go(app);          // they manage the domain, wherever they run
    S.openOn(app, c.id, c.id === S.MYPC ? undefined : via || 'rdp');
  }

  // ===========================================================================
  // 1. REMOTE DESKTOP CONNECTION
  // ===========================================================================
  const R = {
    step: 'dialog', id: null, name: '', opts: false, tab: 0, start: false, folder: false, byIp: false, timer: null,
    o: { save: false, size: 'Full Screen', colour: 'Highest Quality (32 bit)', bar: true, audio: 'Play on this computer', keys: 'Only when using the full screen', printers: true, clip: true, speed: 'Detect connection quality automatically', cache: true, reconnect: true, auth: 'Warn me' }
  };
  S.rdpSession = () => R.step === 'live' && S.obj(R.id) ? { id: R.id } : null;
  S.rdpTo = function (name) { if (R.step !== 'live') { R.name = name || ''; R.step = 'dialog'; } S.go(MST); S.render(MST); };

  const RT = 'Remote Desktop Connection';
  const cantConnect = () => stop(RT, `<b>Remote Desktop can't connect to the remote computer for one of these reasons:</b><br><br>1) Remote access to the server is not enabled<br>2) The remote computer is turned off<br>3) The remote computer is not available on the network<br><br>Make sure the remote computer is turned on and connected to the network, and that remote access is enabled.`);
  function rdTarget(text) {
    const t = String(text || '').trim().toLowerCase().replace(/:3389$/, ''), ip = /^\d+(\.\d+){3}$/.test(t);
    const c = !t ? null : ip ? S.all('computer').find(x => x.ip === t) : S.findComputer(t.replace('.' + dom, ''));
    return c && c.type === 'computer' ? { c, ip } : null;
  }
  function rdConnect() {
    const f = $('#rd-name'); if (f) R.name = f.value.trim();
    if (!R.name) return;
    const t = rdTarget(R.name), me = S.obj(S.MYPC);
    if (!t) return stop(RT, `Remote Desktop can't find the computer "<b>${h(R.name)}</b>". This might mean that "${h(R.name)}" does not belong to the specified network. Verify the computer name and domain that you are trying to connect to.`);
    const c = t.c;
    if (c.id === S.MYPC) return stop(RT, 'Your computer could not connect to another console session on the remote computer because you already have a console session in progress.');
    const cp = S.isServer(c) ? cplOf(c) : (S.ext('cpl')[c.id] || {});
    const rdpOn = S.isServer(c) ? cp.rdp !== false : cp.rdp === true;
    if (me.issues.dhcp || !c.online || c.issues.dhcp || !rdpOn || (S.fwAllows && !S.fwAllows(c, 3389, 'TCP')) || (S.svc && S.svc.state(c, 'TermService') !== 'Running')) return cantConnect();
    if (!S.isServer(c)) return S.modal({ title: RT, width: 460, cls: 'msgbox', body: `<div class="msg"><div class="msg-ico">${S.ic('warn', 32)}</div><div>Remote Desktop is switched on for <b>${h(c.name)}</b>, but signing in would <b>lock ${h((S.obj(c.user) || {}).display || 'the user')}'s screen</b> and they could not see what you do.<br><br>For helping a person at their PC the company uses <b>Quick Assist</b>. Remote Desktop is for servers.</div></div>`, buttons: [{ label: 'Open Quick Assist', primary: true, onClick: () => S.go('qa') }, { label: 'Cancel' }] });
    R.byIp = t.ip;
    rdCreds(c);
  }
  // "Windows Security": who are you? (Network Level Authentication asks BEFORE the server shows its desktop.)
  function rdCreds(c) {
    const m = S.modal({
      title: 'Windows Security', width: 400, cls: 'rd-sec',
      body: `<div class="rd-cred" data-x="rdp.cred"><h3>Enter your credentials</h3><p>These credentials will be used to connect to ${h(R.byIp ? c.ip : c.name)}.</p>
        <input type="text" id="rd-user" value="${h(S.NETBIOS)}\\amorgan" spellcheck="false" autocomplete="off">
        <input type="password" id="rd-pw" placeholder="Password" autocomplete="off">
        <div class="rd-err" id="rd-err"></div>
        <label class="ck"><input type="checkbox"><span>Remember me</span></label>
        <p class="rd-note">Simulation: type any practice text as the password. Never type a real password into a training tool.</p></div>`,
      buttons: [{
        label: 'OK', primary: true, onClick() {
          const who = m.$('#rd-user').value.trim().toLowerCase().replace(/^.*\\/, '').replace(/@.*$/, ''), pw = m.$('#rd-pw').value, u = S.findUser(who);
          const fail = t => { m.$('#rd-err').textContent = t; m.$('#rd-pw').value = ''; m.$('#rd-pw').focus(); return false; };
          if (!pw) return fail('The logon attempt failed. Type a password.');
          if (who !== 'amorgan') return fail(u && u.sam !== 'administrator' ? 'The connection was denied because the user account is not authorized for remote login.' : 'Your credentials did not work. The credentials that were used to connect to ' + c.name + ' did not work. Please enter new credentials.');
          setTimeout(() => (R.byIp ? rdCert(c) : rdGo(c)), 0);
        }
      }, { label: 'Cancel' }]
    });
  }
  // Connecting by IP address: the server's certificate carries its NAME, so the names do not match.
  function rdCert(c) {
    S.modal({
      title: RT, width: 470, cls: 'rd-sec',
      body: `<div class="rd-certw" data-x="rdp.cert"><div class="rd-certh">${S.ic('warn', 32)}<b>The identity of the remote computer cannot be verified. Do you want to connect anyway?</b></div>
        <p>The remote computer could not be authenticated due to problems with its security certificate. It may be unsafe to proceed.</p>
        <fieldset><legend>Name mismatch</legend><div class="rd-kv"><span>Requested remote computer:</span><b>${h(c.ip)}</b><span>Name in the certificate from the remote computer:</span><b>${h(c.name)}.${h(dom)}</b></div></fieldset>
        <fieldset><legend>Certificate errors</legend><p>The following errors were encountered while validating the remote computer's certificate:</p><p><gl-i class=warn></gl-i> The server name on the certificate is incorrect.</p></fieldset>
        <p>Do you want to connect despite these certificate errors?</p><label class="ck"><input type="checkbox"><span>Don't ask me again for connections to this computer</span></label></div>`,
      buttons: [{ label: 'Yes', primary: true, onClick: () => { setTimeout(() => rdGo(c), 0); } }, { label: 'No' }]
    });
  }
  function rdGo(c) {
    R.step = 'connecting'; R.id = c.id; S.render(MST);
    clearTimeout(R.timer);
    R.timer = setTimeout(() => {
      if (R.step !== 'connecting') return;
      R.step = 'live'; R.start = false; S.srv(c.id);
      if (S.onAct) S.onAct('rdp', c.id);
      S.did(`Signed in to ${c.name} with Remote Desktop`, `<p>Your screen, keyboard and mouse are now connected to a <b>session on the server</b> (TCP port 3389). Everything you start in it runs on ${h(c.name)}, with the server's own disks, services and network position.</p><p>Windows Server lets <b>two administrators</b> be signed in at once. Use Remote Desktop when a job cannot be done from your own PC; for everyday checks a console on your PC (RSAT) or <code>Enter-PSSession</code> leaves the server alone.</p>`);
      S.render(MST); S.renderTop();
      if (!S.ext('sm').noAuto) R.timer = setTimeout(() => { if (S.rdpSession()) S.openOn(APP, c.id, 'rdp'); }, 900);   // Server Manager starts by itself at every logon
    }, 1100);
  }
  // kind: 'disconnect' (programs keep running on the server) · 'signout' · 'restart' · 'close'
  function rdEnd(kind) {
    const c = S.obj(R.id); clearTimeout(R.timer);
    R.step = 'dialog'; R.id = null; R.start = false;
    S.releaseHosts('rdp');
    if (c && kind !== 'close') S.did(kind === 'signout' ? `Signed out of ${c.name}` : kind === 'restart' ? `Your session on ${c.name} ended` : `Disconnected from ${c.name}`, kind === 'disconnect' ? '<p><b>Disconnecting</b> only takes your screen away: the session and every program in it keep running on the server and use its memory. Forgotten disconnected sessions are a classic cause of "the server is slow" and of locked files.</p><p><b>Sign out</b> when you are finished, so nothing is left behind.</p>' : kind === 'signout' ? '<p>Signing out closes your programs on the server and frees the session. This is the tidy way to leave.</p>' : '<p>The server is restarting, so every session on it ended.</p>');
  }

  const RDTABS = [['General', 'rdp.tab.general'], ['Display', 'rdp.tab.display'], ['Local Resources', 'rdp.tab.local'], ['Experience', 'rdp.tab.experience'], ['Advanced', 'rdp.tab.advanced']];
  function rdDialog() {
    const o = R.o, sel = (f, list) => `<select data-o="${f}">${list.map(v => `<option ${o[f] === v ? 'selected' : ''}>${v}</option>`).join('')}</select>`, ck = (f, label) => `<label class="ck"><input type="checkbox" data-o="${f}" ${o[f] ? 'checked' : ''}><span>${label}</span></label>`;
    const name = `<label class="rd-row" data-x="rdp.computer"><span>Computer:</span><input id="rd-name" list="rd-list" value="${h(R.name)}" placeholder="Example: computer.fabrikam.com" spellcheck="false" autocomplete="off"><datalist id="rd-list">${S.srvList().map(c => `<option value="${h(c.name)}">`).join('')}</datalist></label>`;
    const user = `<div class="rd-row" data-x="rdp.user"><span>User name:</span><b>${R.o.save ? h(S.NETBIOS) + '\\amorgan' : 'None specified'}</b></div>`;
    const panes = [
      `<fieldset><legend>Logon settings</legend><p>Enter the name of the remote computer.</p>${name}${user}<p>You will be asked for credentials when you connect.</p>${ck('save', 'Allow me to save credentials')}</fieldset><fieldset><legend>Connection settings</legend><p>Save the current connection settings to an RDP file or open a saved connection.</p><div class="rd-btns"><button class="btn" disabled>Save</button><button class="btn" disabled>Save As…</button><button class="btn" disabled>Open…</button></div></fieldset>`,
      `<fieldset><legend>Display configuration</legend><p>Choose the size of your remote desktop. Drag the slider all the way to the right to use the full screen.</p>${sel('size', ['1280 by 720 pixels', '1440 by 900 pixels', '1920 by 1080 pixels', 'Full Screen'])}<label class="ck"><input type="checkbox" disabled><span>Use all my monitors for the remote session</span></label></fieldset><fieldset><legend>Colors</legend><p>Choose the color depth of the remote session.</p>${sel('colour', ['High Color (15 bit)', 'High Color (16 bit)', 'True Color (24 bit)', 'Highest Quality (32 bit)'])}</fieldset>${ck('bar', 'Display the connection bar when I use the full screen')}`,
      `<fieldset><legend>Remote audio</legend><p>Configure remote audio settings.</p>${sel('audio', ['Play on this computer', 'Do not play', 'Play on remote computer'])}</fieldset><fieldset><legend>Keyboard</legend><p>Apply Windows key combinations:</p>${sel('keys', ['On this computer', 'On the remote computer', 'Only when using the full screen'])}<p>Example: ALT+TAB</p></fieldset><fieldset><legend>Local devices and resources</legend><p>Choose the devices and resources that you want to use in your remote session.</p>${ck('printers', 'Printers')}${ck('clip', 'Clipboard')}<div class="rd-btns"><button class="btn" disabled>More…</button></div></fieldset>`,
      `<fieldset><legend>Performance</legend><p>Choose your connection speed to optimize performance.</p>${sel('speed', ['Modem (56 kbps)', 'Low-speed broadband (256 kbps - 2 Mbps)', 'WAN (10 Mbps or higher with high latency)', 'LAN (10 Mbps or higher)', 'Detect connection quality automatically'])}<p>Connection quality-dependent features:</p><p class="rd-dim">Desktop background · Font smoothing · Desktop composition · Show window contents while dragging · Menu and window animation · Visual styles</p></fieldset>${ck('cache', 'Persistent bitmap caching')}${ck('reconnect', 'Reconnect if the connection is dropped')}`,
      `<fieldset><legend>Server authentication</legend><p>Server authentication verifies that you are connecting to the intended remote computer. The strength of the verification required to connect is determined by your system security policy.</p><p>If server authentication fails:</p>${sel('auth', ['Connect and don\'t warn me', 'Warn me', 'Do not connect'])}</fieldset><fieldset><legend>Connect from anywhere</legend><p>Configure settings to connect through Remote Desktop Gateway when I am working remotely.</p><div class="rd-btns"><button class="btn" disabled>Settings…</button></div></fieldset>`
    ];
    return `<div class="rd-back"><div class="rd-dlg ${R.opts ? 'wide' : ''}">
      <div class="rd-banner" data-x="rdp.window">${S.app(MST, 44)}<div><span>Remote Desktop</span><b>Connection</b></div></div>
      <div class="rd-body frm">${R.opts ? `<div class="tabs">${RDTABS.map((t, i) => `<button class="${i === R.tab ? 'on' : ''}" data-act="rd-tab" data-id="${i}" data-x="${t[1]}">${t[0]}</button>`).join('')}</div><div class="tabpane" data-x="${RDTABS[R.tab][1]}">${panes[R.tab]}</div>` : name + user + '<p class="rd-hint">You will be asked for credentials when you connect.</p>'}</div>
      <div class="rd-foot"><button class="rd-more" data-act="rd-opts" data-x="rdp.options">${R.opts ? '▲ Hide Options' : '▼ Show Options'}</button><span class="grow"></span><button class="btn primary" data-act="rd-connect" data-x="rdp.connect">Connect</button><button class="btn" data-act="rd-help" data-x="rdp.window">Help</button></div>
    </div></div>`;
  }
  // The server's own desktop, seen through the session.
  const DESK = [['srvmgr', 'Server Manager'], ['term', 'Windows PowerShell'], ['explorer', 'File Explorer']];
  const TILES = [['srvmgr', 'Server Manager'], ['term', 'Windows PowerShell'], [null, 'Windows PowerShell ISE'], ['*admin', 'Windows Administrative Tools'], ['taskmgr', 'Task Manager'], ['cpl', 'Control Panel'], [null, 'Remote Desktop Connection'], ['eventvwr', 'Event Viewer'], ['explorer', 'File Explorer']];
  const inSession = () => S.PC_TOOLS.concat(S.SRV_TOOLS).filter(a => a !== MST && S.isOpen(a) && S.hostVia(a) === 'rdp');
  function rdLive() {
    const c = S.obj(R.id), f = S.srvFact(c), s = S.srv(c.id), old = /2019/.test(c.os), now = new Date();
    const ico = (app, size) => app && app[0] !== '*' ? S.app(S.APPS[app] ? S.APPS[app].icon : app, size) : S.app('cpl', size);
    const admin = S.srvTools(c);
    const startMenu = !R.start ? '' : `<div class="rd-start" data-x="rdp.start">
      <div class="rd-rail"><button data-act="rd-user" title="Alex Morgan" data-x="rdp.signout"><gl-i class=person></gl-i></button><span class="grow"></span><button data-act="rd-tool" data-id="settings" title="Settings" data-x="rdp.tool"><gl-i class=gear></gl-i></button><button data-act="rd-power" title="Power" data-x="rdp.power">⏻</button></div>
      <div class="rd-apps" data-scroll="rdapps">${R.folder ? `<button class="rd-fold" data-act="rd-folder">‹ Windows Administrative Tools</button>${admin.map(t => `<button data-act="rd-tool" data-id="${t.app || ''}" ${t.off ? 'disabled' : ''} data-x="rdp.tool">${ico(t.app, 18)}<span>${h(t.label)}</span></button>`).join('')}`
          : `<h6>S</h6><button data-act="rd-tool" data-id="srvmgr" data-x="rdp.tool">${ico('srvmgr', 18)}<span>Server Manager</span></button><button data-act="rd-tool" data-id="settings" data-x="rdp.tool">${ico('settings', 18)}<span>Settings</span></button>
             <h6>W</h6><button disabled>${ico('explorer', 18)}<span>Windows Accessories</span></button><button data-act="rd-folder" data-x="rdp.tool">${ico('*admin', 18)}<span>Windows Administrative Tools ›</span></button><button data-act="rd-tool" data-id="term" data-x="rdp.tool">${ico('term', 18)}<span>Windows PowerShell</span></button><button disabled>${ico('secpol', 18)}<span>Windows Security</span></button><button data-act="rd-tool" data-id="taskmgr" data-x="rdp.tool">${ico('taskmgr', 18)}<span>Windows System › Task Manager</span></button>`}</div>
      <div class="rd-tiles"><h6>Windows Server</h6><div>${TILES.map(t => `<button data-act="${t[0] === '*admin' ? 'rd-folder' : 'rd-tool'}" data-id="${t[0] || ''}" ${t[0] ? '' : 'disabled'} data-x="rdp.tool">${ico(t[0] || 'mstsc', 30)}<span>${t[1]}</span></button>`).join('')}</div></div></div>`;
    return `<div class="rd-live ${old ? 's2019' : ''}" data-x="rdp.desktop">
      <div class="rd-cbar" data-x="rdp.cbar"><i title="Pin"><gl-i class=pin></gl-i></i><i title="Connection quality: excellent"><gl-i class=signal></gl-i></i><b>${h(R.byIp ? c.ip : c.name)}</b><button data-act="rd-min" title="Minimize">–</button><button data-act="rd-x" title="Close (disconnect)" data-x="rdp.disconnect">✕</button></div>
      <div class="rd-desk" data-act="rd-desk">
        <div class="rd-icons"><button data-x="rdp.recycle"><gl-i class=trash></gl-i><span>Recycle Bin</span></button></div>
        <div class="rd-bginfo" data-x="rdp.bginfo"><b>${h(c.name)}</b><span>Host Name:</span><i>${h(c.name)}</i><span>Domain:</span><i>${h(S.NETBIOS)}</i><span>IP Address:</span><i>${h(c.ip)}</i><span>OS Version:</span><i>${h(c.os)}</i><span>Boot Time:</span><i>${h(S.fmtDate(s.loc.boot))}</i><span>Logon User:</span><i>amorgan</i><span>Role:</span><i>${h(c.desc)}</i></div>
        <div class="rd-mark">${h(c.os.replace('Windows ', 'Windows\u00a0'))}<br>Build ${h(f.build.replace('10.0.', ''))}</div>
        ${S.pcx(c.id).restart ? '<div class="rd-pend" data-x="sm.event.restart"><gl-i class=warn></gl-i> A restart is pending on this server</div>' : ''}
      </div>${startMenu}
      <div class="rd-task" data-x="rdp.taskbar"><button class="rd-win ${R.start ? 'on' : ''}" data-act="rd-start" data-x="rdp.start" title="Start">${S.app('start', 18)}</button><div class="rd-search" data-x="rdp.search"><gl-i class=search></gl-i> Type here to search</div>
        ${DESK.map(d => `<button data-act="rd-tool" data-id="${d[0]}" title="${d[1]}" data-x="rdp.tool">${ico(d[0], 20)}</button>`).join('')}
        ${inSession().filter(a => !DESK.some(d => d[0] === a)).map(a => `<button class="run" data-act="rd-show" data-id="${a}" title="${h(S.APPS[a].name)}" data-x="rdp.tool">${ico(a, 20)}</button>`).join('')}
        <span class="grow"></span><div class="rd-clock" data-x="rdp.clock">${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}<br>${now.toLocaleDateString()}</div></div>
    </div>`;
  }
  // Windows Server asks WHY before every shutdown or restart, and writes the answer to the event log.
  function shutdownTracker(c, restart, after) {
    const m = S.modal({
      title: 'Shut Down Windows', width: 430, body: `<div class="frm" data-x="sm.dlg.shutdown"><p>Choose a reason that best describes why you want to ${restart ? 'restart' : 'shut down'} this computer.</p><label>${restart ? 'Restart' : 'Shut down'}: <b>${h(c.name)}</b></label>
        <label>Option:<select id="sd-why"><option>Other (Planned)</option><option>Hardware: Maintenance (Planned)</option><option>Operating System: Reconfiguration (Planned)</option><option>Operating System: Recovery (Planned)</option><option>Application: Maintenance (Planned)</option><option>Application: Installation (Planned)</option><option>Other (Unplanned)</option><option>Operating System: Upgrade (Planned)</option></select></label>
        <label>Comment:<input type="text" id="sd-note" placeholder="e.g. finish feature installation"></label></div>`,
      buttons: [{
        label: 'Continue', primary: true, onClick() {
          if (!restart) { setTimeout(() => S.alert('Shut Down Windows', `A server that is <b>shut down</b> cannot be switched on again over the network — somebody has to go to the virtualisation host (or the server room). The simulator therefore keeps ${h(c.name)} running.<br><br>If the aim is to finish an installation or clear a fault, choose <b>Restart</b>.`, undefined, 'warn'), 0); return; }
          setTimeout(() => { S.srvAct.restart(c); if (after) after(); }, 0);
        }
      }, { label: 'Cancel' }]
    });
    return m;
  }
  S.srvShutdown = shutdownTracker;

  S.views[MST] = {
    render(root) {
      if (R.step !== 'dialog' && !S.obj(R.id)) { R.step = 'dialog'; R.id = null; }
      const c = S.obj(R.id);
      root.innerHTML = S.frame.win({
        icon: S.app(MST, 16), title: R.step === 'dialog' ? RT : `${R.byIp ? c.ip : c.name} - ${RT}`, x: 'rdp.window', cls: 'rdw',
        body: R.step === 'dialog' ? rdDialog() : R.step === 'connecting' ? `<div class="rd-back"><div class="rd-wait" data-x="rdp.connecting">${S.app(MST, 40)}<div><b>Connecting to:</b><br>${h(R.byIp ? c.ip : c.name)}<div class="rd-prog"><i></i></div><span>Securing remote connection…</span></div></div></div>` : rdLive()
      });
      const tool = id => { R.start = false; R.folder = false; openTool(id, S.obj(R.id), 'rdp'); if (S.isOpen(MST)) S.render(MST); };
      root.onclick = e => {
        const b = e.target.closest('[data-act]'); if (!b) return;
        const a = b.dataset.act, id = b.dataset.id;
        if (a === 'rd-opts') { const f = $('#rd-name'); if (f) R.name = f.value; R.opts = !R.opts; S.render(MST); }
        else if (a === 'rd-tab') { const f = $('#rd-name'); if (f) R.name = f.value; R.tab = +id; S.render(MST); }
        else if (a === 'rd-connect') rdConnect();
        else if (a === 'rd-help') S.explain('rdp.window', true);
        else if (a === 'rd-start') { R.start = !R.start; R.folder = false; S.render(MST); }
        else if (a === 'rd-folder') { R.start = true; R.folder = !R.folder; S.render(MST); }
        else if (a === 'rd-tool') tool(id);
        else if (a === 'rd-show') S.go(id);
        else if (a === 'rd-min') S.minWin(MST);
        else if (a === 'rd-x') S.modal({ title: RT, width: 440, cls: 'msgbox', body: `<div class="msg"><div class="msg-ico">${S.ic('info', 32)}</div><div><b>Your remote session will be disconnected</b><br><br>Programs on the remote computer will continue to run after you have disconnected. You can reconnect to this remote session later by logging on again.</div></div>`, buttons: [{ label: 'OK', primary: true, onClick: () => { setTimeout(() => rdEnd('disconnect'), 0); } }, { label: 'Cancel' }] });
        else if (a === 'rd-user') S.ctx(e, [{ label: 'Change account settings', disabled: true }, { label: 'Lock', disabled: true }, { label: 'Sign out', x: 'rdp.signout', onClick: () => rdEnd('signout') }], b);
        else if (a === 'rd-power') S.ctx(e, [{ label: 'Disconnect', x: 'rdp.disconnect', onClick: () => rdEnd('disconnect') }, { sep: 1 }, { label: 'Shut down', x: 'rdp.power', onClick: () => shutdownTracker(S.obj(R.id), false) }, { label: 'Restart', x: 'rdp.power', onClick: () => shutdownTracker(S.obj(R.id), true, () => rdEnd('restart')) }], b);
        else if (a === 'rd-desk' && R.start && !e.target.closest('.rd-start')) { R.start = false; S.render(MST); }
      };
      root.onchange = e => { const f = e.target.dataset.o; if (f) R.o[f] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; };
      root.onkeydown = e => { if (e.key === 'Enter' && e.target.id === 'rd-name') rdConnect(); };
      root.oncontextmenu = e => { if (e.target.closest('.rd-live')) { e.preventDefault(); e.stopPropagation(); } };
    },
    closed() { if (R.step !== 'dialog') { const live = R.step === 'live'; if (live) rdEnd('disconnect'); else { clearTimeout(R.timer); R.step = 'dialog'; R.id = null; } } }
  };

  // ===========================================================================
  // 2. SERVER MANAGER
  // ===========================================================================
  S.extSeed.sm = () => ({ pools: {}, perf: {}, groups: [], hideWelcome: false, noAuto: false, refresh: 10 });
  const E = () => S.ext('sm');
  const M = { page: 'dash', sel: null, pick: null, back: [], fwd: [], q: '', zoom: 100 };
  const SHORT = { 'AD-Certificate': 'AD CS', 'AD-Domain-Services': 'AD DS', 'ADFS-Federation': 'AD FS', ADLDS: 'AD LDS', ADRMS: 'AD RMS', DeviceHealthAttestationService: 'Device Health Attestation', DHCP: 'DHCP', DNS: 'DNS', Fax: 'Fax', 'FileAndStorage-Services': 'File and Storage Services', HostGuardianServiceRole: 'Host Guardian Service', 'Hyper-V': 'Hyper-V', NetworkController: 'Network Controller', NPAS: 'NPAS', 'Print-Services': 'Print Services', RemoteAccess: 'Remote Access', 'Remote-Desktop-Services': 'Remote Desktop Services', VolumeActivation: 'Volume Activation Services', 'Web-Server': 'IIS', WDS: 'WDS', UpdateServices: 'WSUS' };
  const RX = { 'AD-Certificate': 'adcs', 'AD-Domain-Services': 'adds', 'ADFS-Federation': 'adfs', ADLDS: 'adlds', ADRMS: 'adrms', DeviceHealthAttestationService: 'dha', DHCP: 'dhcp', DNS: 'dns', Fax: 'fax', 'FileAndStorage-Services': 'fs', HostGuardianServiceRole: 'hgs', 'Hyper-V': 'hyperv', NetworkController: 'nc', NPAS: 'npas', 'Print-Services': 'print', RemoteAccess: 'ra', 'Remote-Desktop-Services': 'rds', VolumeActivation: 'va', 'Web-Server': 'iis', WDS: 'wds', UpdateServices: 'wsus' };
  const FX = { 'NET-Framework-Features': 'net35', RSAT: 'rsat', 'FS-SMB1': 'smb1', 'Windows-Server-Backup': 'wsb', 'Telnet-Client': 'telnet', GPMC: 'gpmc', 'Windows-Defender': 'defender', BitLocker: 'bitlocker', 'Failover-Clustering': 'failover' };
  const roleX = n => RX[n] ? 'sm.role.' + RX[n] : FX[n] ? 'sm.feature.' + FX[n] : K.FLAT[n] && K.FLAT[n].k === 'feat' ? 'sm.feature' : 'sm.rolesvc';
  // Which role a service belongs to (so a stopped DNS service turns the DNS tile red, not just the server's).
  const SVCROLE = { DNS: 'DNS', DHCPServer: 'DHCP', NTDS: 'AD-Domain-Services', Kdc: 'AD-Domain-Services', Netlogon: 'AD-Domain-Services', ADWS: 'AD-Domain-Services', DFSR: 'AD-Domain-Services', IsmServ: 'AD-Domain-Services', W3SVC: 'Web-Server', WAS: 'Web-Server', Spooler: 'Print-Services', LanmanServer: 'FileAndStorage-Services', SrmSvc: 'FileAndStorage-Services', Dfs: 'FileAndStorage-Services' };
  const EVROLE = { 'sm.event.disk': 'FileAndStorage-Services', 'sm.event.backup': 'FileAndStorage-Services', 'sm.event.pool': 'Web-Server', 'sm.event.print': 'Print-Services' };

  const host = () => S.host(APP);
  const rsat = c => c.id === S.MYPC;                                   // the console on your own PC: no Local Server page
  const pool = c => { const e = E(); return (e.pools[c.id] || (e.pools[c.id] = rsat(c) ? S.srvList().map(x => x.id) : [c.id])).map(S.obj).filter(x => x && S.isServer(x)); };
  // Can the console on computer c manage server s right now? Returns '' or the real "Manageability" text.
  function trouble(s, c) {
    if (s.id === c.id) return '';
    if (!s.online || s.issues.dhcp || c.issues.dhcp) return 'Target computer not accessible';
    if (!S.srv(s.id).loc.rmgmt || (S.svc && S.svc.state(s, 'WinRM') !== 'Running')) return 'Online - Verify WinRM 3.0 service is installed, running, and required firewall ports are open';
    return '';
  }
  const startType = (s, v) => (S.pcx(s.id).svc[v.n] || {}).start || v.t;
  // Everything the tiles show about one server.
  function facts(s, c) {
    const bad = trouble(s, c), up = !bad;
    const ev = !up ? [] : S.srvEvents(s).concat(
      { lvl: 'Warning', id: 10016, src: 'Microsoft-Windows-DistributedCOM', log: 'System', text: 'The application-specific permission settings do not grant Local Activation permission for the COM Server application with CLSID {D63B10C5-BB46-4990-A94F-E40B9D520160} to the user NT AUTHORITY\\LOCAL SERVICE.', x: 'sm.event.dcom' },
      s.parent === 'dc' ? [{ lvl: 'Warning', id: 2886, src: 'ActiveDirectory_DomainService', log: 'Directory Service', text: 'The security of this directory server can be significantly enhanced by configuring the server to reject SASL (Negotiate, Kerberos, NTLM, or Digest) LDAP binds that do not request signing.', x: 'sm.event.ldap' }] : []);
    ev.forEach((e, i) => { e.server = s; e.at = new Date(Date.now() - ((hash(s.id + e.id) % 50) + 4 + i * 13) * 60000).toISOString(); e.role = EVROLE[e.x] || (e.x === 'sm.event.service' ? SVCROLE[(S.svc.list(s).find(v => e.text.includes(v.d)) || {}).n] : null); });
    const svc = !up || !S.svc ? [] : S.svc.list(s).map(v => ({ v, server: s, state: S.svc.state(s, v.n), start: startType(s, v), role: SVCROLE[v.n] }));
    const bpa = (S.srv(s.id).bpa || []).map(b => Object.assign({ server: s }, b));
    return { s, bad, up, ev, svc, bpa, down: svc.filter(x => /^Automatic/.test(x.start) && x.state === 'Stopped') };
  }
  const errs = f => f.ev.filter(e => e.lvl === 'Error');
  const manageText = (f) => f.bad || (E().perf[f.s.id] ? 'Online' : 'Online - Performance counters not started');

  // ---- Best Practices Analyzer: the checklist Microsoft wrote for each role ----
  function bpaScan(s) {
    const st = S.srv(s.id), out = [], add = (sev, title, cat, role) => out.push({ sev, title, cat, role });
    add('Warning', 'Short file name creation should be disabled', 'Performance', 'FileAndStorage-Services');
    add('Warning', 'Srv.sys should be set to start on demand', 'Configuration', 'FileAndStorage-Services');
    add(st.inst['FS-SMB1'] ? 'Error' : 'Information', st.inst['FS-SMB1'] ? 'The SMB 1.0 file sharing protocol should be disabled' : 'The SMB 1.0 file sharing protocol is disabled (compliant)', 'Security', 'FileAndStorage-Services');
    if (st.inst.DNS) { add('Warning', 'DNS: The DNS server should have scavenging enabled', 'Configuration', 'DNS'); add('Warning', 'DNS: Ethernet should be configured to use both a preferred and an alternate DNS server', 'Configuration', 'DNS'); add('Information', 'DNS: Root hint servers must be reachable (compliant)', 'Operation', 'DNS'); }
    if (st.inst['AD-Domain-Services']) {
      if (s.id === 'c-dc01') add('Warning', 'The PDC emulator master ' + s.name + '.' + dom + ' in this forest should be configured to correctly synchronize time from a valid time source', 'Configuration', 'AD-Domain-Services');
      add('Warning', 'All OUs in this domain should be protected from accidental deletion', 'Configuration', 'AD-Domain-Services');
      if (!st.bak) add('Warning', 'The directory partition DC=' + dom.split('.').join(',DC=') + ' on this domain controller should have been backed up within the last 8 days', 'Operation', 'AD-Domain-Services');
      add('Information', 'The domain controller must advertise as a global catalog server (compliant)', 'Operation', 'AD-Domain-Services');
    }
    if (st.inst.DHCP) add('Warning', 'DHCP: Credentials for DNS update should be configured if secure dynamic DNS update is enabled and the domain controller is on the same host as the DHCP server', 'Security', 'DHCP');
    if (st.inst['Web-Server']) { add('Warning', 'The IIS log files should be stored on a volume other than the system volume', 'Configuration', 'Web-Server'); add(st.iis && st.iis.certs.some(x => new Date(x.exp) - Date.now() < 30 * 86400000) ? 'Error' : 'Information', 'Server certificates should not expire within 30 days', 'Security', 'Web-Server'); }
    if (st.inst['Print-Services']) add('Information', 'The Print Spooler service is set to start automatically (compliant)', 'Operation', 'Print-Services');
    Object.keys(st.vols).forEach(l => { if (S.srvLow(st.vols[l])) add('Error', `Volume ${l}: should have more than 10% free space`, 'Operation', 'FileAndStorage-Services'); });
    st.bpa = out; S.save();
    return out;
  }

  // ---- small building blocks -------------------------------------------------
  const grid = (cols, rows, empty) => `<div class="sm-grid"><table><thead><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.join('') || `<tr class="none"><td colspan="${cols.length}">${empty || 'No matches found.'}</td></tr>`}</tbody></table></div>`;
  const row = (kind, id, x, cells, cls) => `<tr data-row="${kind}" data-id="${h(id)}" data-x="${x}" class="${M.pick === kind + '|' + id ? 'sel' : ''} ${cls || ''}">${cells.map(c => `<td>${c}</td>`).join('')}</tr>`;
  const tile = (key, title, sub, x, body, tasks) => `<section class="sm-tile" data-x="${x}"><header><div><h4>${title}</h4><span>${sub || ''}</span></div>${tasks === false ? '' : `<button class="sm-tasks" data-act="tasks" data-id="${key}" data-x="sm.tasks">TASKS ▾</button>`}</header>${body}</section>`;
  const sev = l => `<span class="sm-sev ${l.toLowerCase()}">${l === 'Error' ? '<gl-i class=stop></gl-i>' : l === 'Warning' ? '<gl-i class=warn></gl-i>' : '<gl-i class=info></gl-i>'}</span> ${l}`;
  const link = (act, text, x) => `<a data-act="${act}" data-x="${x}">${h(text)}</a>`;

  function evTile(list, scope) { return tile('events', 'EVENTS', `${scope} | ${list.length} total`, 'sm.events', grid(['Server Name', 'ID', 'Severity', 'Source', 'Log', 'Date and Time'], list.map(e => row('ev', e.server.id + '|' + e.id, e.x, [h(e.server.name), e.id, sev(e.lvl), h(e.src), h(e.log), h(S.fmtDate(e.at))])), 'No events found.')); }
  function svcTile(list, scope) { return tile('services', 'SERVICES', `${scope} | ${list.length} total`, 'sm.services', grid(['Server Name', 'Display Name', 'Service Name', 'Status', 'Start Type'], list.map(x => row('svc', x.server.id + '|' + x.v.n, 'sm.service.row', [h(x.server.name), h(x.v.d), h(x.v.n), x.state === 'Stopped' && /^Automatic/.test(x.start) ? '<b class="sm-red">Stopped</b>' : x.state, h(x.start)])))); }
  function bpaTile(list, scope, scanned) { return tile('bpa', 'BEST PRACTICES ANALYZER', `Warnings or Errors | ${list.filter(b => b.sev !== 'Information').length} of ${list.length} total`, 'sm.bpa', grid(['Server Name', 'Severity', 'Title', 'Category'], list.map((b, i) => row('bpa', b.server.id + '|' + i, 'sm.bpa.row', [h(b.server.name), sev(b.sev), h(b.title), h(b.cat)])), scanned ? 'No results.' : 'No BPA results. Choose TASKS › Start BPA Scan.')); }
  function perfTile(list) { return tile('perf', 'PERFORMANCE', `Performance counter alerts | ${list.length} total`, 'sm.perf', grid(['Server Name', 'Counter Status', 'CPU Alert Count', 'Memory Alert Count', 'First Occurrence', 'Last Occurrence'], list.map(f => row('perf', f.s.id, 'sm.perf.row', [h(f.s.name), !f.up ? '-' : E().perf[f.s.id] ? 'On' : 'Off', E().perf[f.s.id] ? 0 : '-', E().perf[f.s.id] ? 0 : '-', '-', '-'])))); }
  function rfTile(servers) {
    const rows = [];
    servers.forEach(s => { const st = S.srv(s.id); (function walk(list, path) { list.forEach(e => { if (st.inst[e.n]) { rows.push(row('rf', s.id + '|' + e.n, roleX(e.n), [h(s.name), h(e.d), e.k === 'role' ? 'Role' : e.k === 'svc' ? 'Role Service' : 'Feature', h(path + e.d)])); walk(e.kids, path + e.d + '\\'); } }); })(K.ROLES.concat(K.FEATS), ''); });
    return tile('rf', 'ROLES AND FEATURES', `All roles and features | ${rows.length} total`, 'sm.rf', grid(['Server Name', 'Name', 'Type', 'Path'], rows));
  }
  // The five tiles under a server list, for the given servers.
  function detail(fs, scope) {
    const up = fs.filter(f => f.up), ev = [].concat(...up.map(f => f.ev)), svc = [].concat(...up.map(f => f.svc)), bpa = [].concat(...up.map(f => f.bpa));
    return evTile(ev.sort((a, b) => b.at.localeCompare(a.at)), scope) + svcTile(svc, scope) + bpaTile(bpa, scope, up.some(f => S.srv(f.s.id).bpa)) + perfTile(fs) + rfTile(up.map(f => f.s));
  }
  function serversTile(fs, title, sub) {
    return tile('servers', title, sub, 'sm.servers', `<div class="sm-filter"><input id="sm-q" placeholder="Filter" value="${h(M.q)}"><span><gl-i class=search></gl-i></span></div>` + grid(['Server Name', 'IPv4 Address', 'Manageability', 'Last Update', 'Windows Activation'],
      fs.filter(f => !M.q || f.s.name.toLowerCase().includes(M.q.toLowerCase())).map(f => row('server', f.s.id, f.up ? 'sm.server.row' : 'sm.server.down', [h(f.s.name), h(f.s.ip), f.up ? manageText(f) : `<b class="sm-red">${f.bad}</b>`, h(S.fmtDate(new Date().toISOString())), f.up ? h(S.srvFact(f.s).pid) + ' (Activated)' : '-'], M.sel === f.s.id ? 'sel' : ''))));
  }

  // ---- pages -------------------------------------------------------------------
  function dashTile(title, count, fs, x, act, id, role) {
    const ev = [].concat(...fs.map(f => errs(f).filter(e => !role || e.role === role))), down = [].concat(...fs.map(f => f.down.filter(d => !role || d.role === role))), unman = fs.filter(f => !f.up), bpa = [].concat(...fs.map(f => f.bpa.filter(b => b.sev === 'Error' && (!role || b.role === role))));
    const bad = ev.length + down.length + unman.length + bpa.length;
    const line = (n, label, key, kind) => `<li class="${n ? 'bad' : ''}" data-act="detail" data-id="${kind}|${id}" data-x="${key}">${n ? `<em>${n}</em>` : ''}<span>${label}</span></li>`;
    return `<div class="sm-dt ${bad ? 'red' : 'ok'}" data-x="${x}"><header data-act="${act}" data-id="${id}"><b>${h(title)}</b><em>${count}</em></header><ul>
      <li class="${unman.length ? 'bad' : 'good'}" data-act="detail" data-id="man|${id}" data-x="sm.row.manage">${unman.length ? `<em>${unman.length}</em>` : '<i><gl-i class=check></gl-i></i>'}<span>Manageability</span></li>
      ${line(ev.length, 'Events', 'sm.row.events', 'ev')}${line(down.length, 'Services', 'sm.row.services', 'svc')}${line(0, 'Performance', 'sm.row.perf', 'perf')}${line(bpa.length, 'BPA results', 'sm.row.bpa', 'bpa')}</ul><footer>${h(S.fmtDate(new Date().toISOString()))}</footer></div>`;
  }
  function pageDash(c, all) {
    const roles = K.ROLES.filter(r => all.some(f => S.srvHas(f.s, r.n)));
    const local = !rsat(c) && all.find(f => f.s.id === c.id);
    return `${E().hideWelcome ? '' : `<section class="sm-welcome" data-x="sm.welcome"><h3>WELCOME TO SERVER MANAGER</h3><div class="sm-wbody"><div class="sm-wside"><b>QUICK START</b><b>WHAT'S NEW</b><b>LEARN MORE</b></div><ol data-x="sm.quick">
        <li class="big">${rsat(c) ? link('go:all', 'Manage the servers in this pool', 'sm.quick') : link('go:local', 'Configure this local server', 'sm.quick')}</li><li>${link('wiz-add', 'Add roles and features', 'sm.quick')}</li><li>${link('addservers', 'Add other servers to manage', 'sm.quick')}</li><li>${link('group', 'Create a server group', 'sm.quick')}</li><li><a class="off">Connect this server to cloud services</a></li></ol><button class="sm-hide" data-act="hidewelcome">Hide</button></div></section>`}
      <div class="sm-sub" data-x="sm.groups"><b>ROLES AND SERVER GROUPS</b><span>Roles: ${roles.length} | Server groups: ${1 + E().groups.length} | Servers total: ${all.length}</span></div>
      <div class="sm-dts">${roles.map(r => { const fs = all.filter(f => S.srvHas(f.s, r.n)); return dashTile(SHORT[r.n] || r.d, fs.length, fs, 'sm.tile.role', 'go', r.n === 'FileAndStorage-Services' ? 'fs:servers' : 'role:' + r.n, r.n); }).join('')}
        ${local ? dashTile('Local Server', 1, [local], 'sm.tile.local', 'go', 'local') : ''}${dashTile('All Servers', all.length, all, 'sm.tile.all', 'go', 'all')}
        ${E().groups.map((g, i) => dashTile(g.name, g.ids.length, all.filter(f => g.ids.includes(f.s.id)), 'sm.tile.all', 'go', 'all')).join('')}</div>`;
  }
  function pageLocal(c, f) {
    const s = S.srv(c.id), fa = S.srvFact(c), p = S.pcx(c.id), cp = cplOf(c), fw = cp.fw || { domain: true, private: true, public: true };
    const prop = (label, val, act, x, warn) => `<div class="sm-pk">${label}</div><div class="sm-pv">${act ? `<a data-act="p:${act}" data-x="${x}" class="${warn ? 'warn' : ''}">${val}</a>` : `<span data-x="${x}">${val}</span>`}</div>`;
    const disk = s.disks.reduce((n, d) => n + d.size, 0);
    return tile('props', 'PROPERTIES', 'For ' + h(c.name), 'sm.props', `<div class="sm-props"><div class="sm-pcol">
        ${prop('Computer name', h(c.name), 'name', 'sm.p.name')}${prop('Domain', h(dom), 'name', 'sm.p.domain')}<div class="sm-gap"></div>
        ${prop('Windows Defender Firewall', fw.domain ? 'Domain: On' : 'Domain: Off', 'fw', 'sm.p.fw', !fw.domain)}${prop('Remote management', s.loc.rmgmt ? 'Enabled' : 'Disabled', 'rmgmt', 'sm.p.rmgmt', !s.loc.rmgmt)}${prop('Remote Desktop', cp.rdp !== false ? 'Enabled' : 'Disabled', 'rdp', 'sm.p.rdp')}${prop('NIC Teaming', 'Disabled', 'team', 'sm.p.team')}${prop('Ethernet', h(c.ip) + ', IPv6 enabled', 'eth', 'sm.p.eth')}<div class="sm-gap"></div>
        ${prop('Operating system version', h(fa.os) + ' (' + h(fa.build) + ')', '', 'sm.p.os')}${prop('Hardware information', h(fa.maker + ' ' + fa.model), '', 'sm.p.hw')}</div><div class="sm-pcol">
        ${prop('Last installed updates', h(S.fmtDate(s.loc.lastUpd)), 'wu', 'sm.p.lastupd')}${prop('Windows Update', p.updates === 'due' ? 'Updates are available' : { download: 'Download updates only, using Windows Update', auto: 'Install updates automatically using Windows Update', never: 'Never check for updates' }[s.loc.wu], 'wu', 'sm.p.wu', p.updates === 'due')}${prop('Last checked for updates', h(S.fmtDate(s.loc.lastChk)), 'wu', 'sm.p.lastchk')}<div class="sm-gap"></div>
        ${prop('Microsoft Defender Antivirus', 'Real-Time Protection: ' + (s.loc.defRT ? 'On' : 'Off'), 'defender', 'sm.p.defender', !s.loc.defRT)}${prop('Feedback &amp; Diagnostics', 'Settings', 'feedback', 'sm.p.feedback')}${prop('IE Enhanced Security Configuration', s.loc.ieAdm && s.loc.ieUsr ? 'On' : !s.loc.ieAdm && !s.loc.ieUsr ? 'Off' : 'On for ' + (s.loc.ieAdm ? 'Administrators' : 'Users'), 'ieesc', 'sm.p.ieesc')}${prop('Time zone', h(cp.tz || s.loc.tz), 'tz', 'sm.p.tz')}${prop('Product ID', h(fa.pid) + ' (activated)', 'pid', 'sm.p.pid')}<div class="sm-gap"></div>
        ${prop('Processors', h(fa.cpuName) + (fa.cpu > 1 ? ` (${fa.cpu} virtual processors)` : ''), '', 'sm.p.cpu')}${prop('Installed memory (RAM)', fa.ram + ' GB', '', 'sm.p.ram')}${prop('Total disk space', K.gb(disk), '', 'sm.p.disk')}</div></div>${p.restart ? '<div class="sm-banner" data-x="sm.event.restart"><gl-i class=warn></gl-i> A restart is pending on this server. <a data-act="restart" data-id="' + c.id + '">Restart now…</a></div>' : ''}`) + detail([f], 'All events');
  }
  function pageServers(c, fs, title, sub) {
    if (!fs.some(f => f.s.id === M.sel)) M.sel = fs[0] ? fs[0].s.id : null;
    const cur = fs.filter(f => f.s.id === M.sel);
    return serversTile(fs, title, sub) + (cur.length ? detail(cur, 'All events') : '');
  }
  // ---- File and Storage Services ----
  const FSNAV = [['servers', 'Servers'], ['volumes', 'Volumes'], ['disks', 'Disks'], ['pools', 'Storage Pools'], ['shares', 'Shares'], ['iscsi', 'iSCSI'], ['work', 'Work Folders']];
  const bar = v => `<div class="sm-bar ${S.srvLow(v) ? 'low' : ''}" title="${K.pct(v)}% used"><i style="width:${K.pct(v)}%"></i></div>`;
  function pageFS(c, fs, sub) {
    const up = fs.filter(f => f.up);
    if (sub === 'servers') return pageServers(c, fs, 'SERVERS', `All servers | ${fs.length} total`);
    if (sub === 'volumes') {
      const rows = [];
      up.forEach(f => { const st = S.srv(f.s.id); rows.push(`<tr class="grp"><td colspan="8">▲ ${h(f.s.name)} (${Object.keys(st.vols).length})</td></tr>`); Object.keys(st.vols).sort().forEach(l => { const v = st.vols[l]; rows.push(row('vol', f.s.id + '|' + l, 'sm.fs.volume.row', [l + ':', 'Fixed', h(v.label || (v.boot ? '' : '')), 'Fixed', K.gb(v.size), S.srvLow(v) ? `<b class="sm-red">${K.gb(K.free(v))}</b>` : K.gb(K.free(v)), bar(v), K.pct(v) + '% used'])); }); });
      const pk = M.pick && M.pick.startsWith('vol|') ? M.pick.split('|') : null, ps = pk && S.obj(pk[1]), pv = ps && S.srv(ps.id).vols[pk[2]];
      return tile('volumes', 'VOLUMES', `All volumes | ${rows.filter(r => !r.includes('class="grp"')).length} total`, 'sm.fs.volumes', grid(['Volume', 'Status', 'File System Label', 'Provisioning', 'Capacity', 'Free Space', 'Percent Used', ''], rows)) +
        `<div class="sm-two">${tile('volshares', 'SHARES', pv ? `${h(ps.name)} ${pk[2]}:` : 'No volume is selected.', 'sm.fs.shares', pv ? grid(['Share', 'Local Path', 'Protocol'], S.srv(ps.id).shares.filter(x => x.path.toUpperCase().startsWith(pk[2] + ':')).map(x => row('share', ps.id + '|' + x.name, 'sm.fs.share.row', [h(x.name), h(x.path), 'SMB'])), 'No shares exist.') : '<p class="sm-empty">Select a volume to display its related shares.</p>', pv ? undefined : false)}
         ${tile('voldisk', 'DISK', pv ? `${pk[2]}: on ${h(ps.name)}` : 'No volume is selected.', 'sm.fs.disks', pv ? `<div class="sm-kv"><b>Microsoft Virtual Disk</b><span>Capacity:</span><i>${K.gb(S.srv(ps.id).disks[pv.disk].size)}</i><span>Unallocated:</span><i>${K.gb(K.unalloc(S.srv(ps.id), S.srv(ps.id).disks[pv.disk]))}</i><span>Status:</span><i>Online</i><span>Bus Type:</span><i>SAS</i><span>Partition:</span><i>GPT</i></div>` : '<p class="sm-empty">Select a volume to display its related disk.</p>', false)}</div>`;
    }
    if (sub === 'disks') {
      const rows = [];
      up.forEach(f => { const st = S.srv(f.s.id); rows.push(`<tr class="grp"><td colspan="9">▲ ${h(f.s.name)} (${st.disks.length})</td></tr>`); st.disks.forEach(d => rows.push(row('disk', f.s.id + '|' + d.n, d.online && d.style ? 'sm.fs.disk.row' : 'sm.fs.disk.offline', [d.n, '', d.online ? 'Online' : '<b class="sm-red">Offline</b>', K.gb(d.size), K.gb(K.unalloc(st, d)), d.style || 'Unknown', d.online ? '' : '<gl-i class=check></gl-i>', 'SAS', 'Microsoft Virtual Disk']))); });
      const pk = M.pick && M.pick.startsWith('disk|') ? M.pick.split('|') : null, ps = pk && S.obj(pk[1]), pd = ps && S.srv(ps.id).disks[+pk[2]];
      return tile('disks', 'DISKS', `All disks | ${rows.filter(r => !r.includes('class="grp"')).length} total`, 'sm.fs.disks', grid(['Number', 'Virtual Disk', 'Status', 'Capacity', 'Unallocated', 'Partition', 'Read Only', 'Bus Type', 'Name'], rows)) +
        `<div class="sm-two">${tile('diskvols', 'VOLUMES', pd ? `Related Volumes | ${pd.parts.filter(p => p.kind === 'vol').length} total` : 'No disk is selected.', 'sm.fs.volumes', pd ? (pd.parts.some(p => p.kind === 'vol') ? grid(['Volume', 'Capacity', 'Free Space', 'Percent Used'], pd.parts.filter(p => p.kind === 'vol').map(p => { const v = S.srv(ps.id).vols[p.vol]; return row('vol', ps.id + '|' + p.vol, 'sm.fs.volume.row', [p.vol + ':', K.gb(v.size), K.gb(K.free(v)), bar(v)]); })) : `<p class="sm-empty">No volumes exist.<br>${link('newvol', 'To create a volume, start the New Volume Wizard.', 'sm.vol.disk')}</p>`) : '<p class="sm-empty">Select a disk to display its related volumes.</p>')}
         ${tile('diskpool', 'STORAGE POOL', pd ? `Microsoft Virtual Disk on ${h(ps.name)}` : 'No disk is selected.', 'sm.fs.pools', '<p class="sm-empty">No related storage pool exists.</p>', false)}</div>`;
    }
    if (sub === 'pools') {
      const rows = up.map(f => row('pool', f.s.id, 'sm.fs.pools', ['Primordial', 'Available Disks', h(f.s.name), h(f.s.name), 'Windows Storage', S.srv(f.s.id).disks.filter(d => !d.style).length ? K.gb(S.srv(f.s.id).disks.filter(d => !d.style).reduce((n, d) => n + d.size, 0)) : '-']));
      return tile('pools', 'STORAGE POOLS', `All storage pools | ${rows.length} total`, 'sm.fs.pools', grid(['Name', 'Type', 'Managed by', 'Available to', 'Subsystem', 'Free Space'], rows)) + `<div class="sm-two">${tile('vdisks', 'VIRTUAL DISKS', 'No related data is available.', 'sm.fs.pools', '<p class="sm-empty">No related virtual disks exist.<br><a class="off">To create a virtual disk, start the New Virtual Disk Wizard.</a></p>', false)}${tile('pdisks', 'PHYSICAL DISKS', 'Disks not yet in a pool', 'sm.fs.pools', grid(['Slot', 'Name', 'Status', 'Capacity', 'Bus', 'Usage'], [].concat(...up.map(f => S.srv(f.s.id).disks.filter(d => !d.style).map(d => row('pdisk', f.s.id + '|' + d.n, 'sm.fs.disk.offline', ['', `Msft Virtual Disk (${h(f.s.name)})`, '', K.gb(d.size), 'SAS', 'Automatic'])))), 'No physical disks are available.'), false)}</div>`;
    }
    if (sub === 'shares') {
      const rows = [];
      up.forEach(f => { const st = S.srv(f.s.id); if (!st.shares.length) return; rows.push(`<tr class="grp"><td colspan="4">▲ ${h(f.s.name)} (${st.shares.length})</td></tr>`); st.shares.forEach(x => rows.push(row('share', f.s.id + '|' + x.name, 'sm.fs.share.row', [h(x.name), h(x.path), 'SMB', 'Not Clustered']))); });
      const pk = M.pick && M.pick.startsWith('share|') ? M.pick.split('|') : null, ps = pk && S.obj(pk[1]), sh = ps && S.srv(ps.id).shares.find(x => x.name === pk[2]), pv = sh && S.srv(ps.id).vols[sh.path[0].toUpperCase()];
      const fsrm = ps && S.srvHas(ps, 'FS-Resource-Manager');
      return tile('shares', 'SHARES', `All shares | ${rows.filter(r => !r.includes('class="grp"')).length} total`, 'sm.fs.shares', grid(['Share', 'Local Path', 'Protocol', 'Availability Type'], rows, 'No shares exist.')) +
        `<div class="sm-two">${tile('sharevol', 'VOLUME', sh ? `${h(sh.name)} on ${h(ps.name)}` : 'No share is selected.', 'sm.fs.volumes', pv ? `<div class="sm-kv"><b>(${sh.path[0].toUpperCase()}:)</b><span>Capacity:</span><i>${K.gb(pv.size)}</i><span></span><i>${bar(pv)}</i><span>${K.pct(pv)}% Used</span><i>${K.gb(pv.used)} Used Space</i><span></span><i>${K.gb(K.free(pv))} Free Space</i></div>${link('go:fs:volumes', 'Go to Volumes Overview >', 'sm.fs.volumes')}` : '<p class="sm-empty">Select a share to display its related volume.</p>', false)}
         ${tile('sharequota', 'QUOTA', sh ? `${h(sh.name)} on ${h(ps.name)}` : 'No share is selected.', 'sm.fs.quota', !sh ? '<p class="sm-empty">Select a share to display its related quota.</p>' : fsrm ? `<p class="sm-empty">Quotas for this folder are managed in File Server Resource Manager.<br>${link('tool:fsrm:' + ps.id, 'Open File Server Resource Manager', 'sm.fs.quota')}</p>` : `<p class="sm-empty">To use quotas, File Server Resource Manager must be installed.<br>${link('wiz-add', 'To install File Server Resource Manager, start the Add Roles and Features Wizard.', 'sm.fs.quota')}</p>`, false)}</div>`;
    }
    const what = sub === 'iscsi' ? ['iSCSI VIRTUAL DISKS', 'iSCSI Target Server', 'sm.fs.iscsi'] : ['WORK FOLDERS', 'Work Folders', 'sm.fs.work'];
    return tile(sub, what[0], 'All ' + what[0].toLowerCase() + ' | 0 total', what[2], `<p class="sm-empty">${what[1]} is not installed on any server in the pool.<br>${link('wiz-add', `To install ${what[1]}, start the Add Roles and Features Wizard.`, what[2])}</p>`, false);
  }

  // ---- dialogs ---------------------------------------------------------------
  const pickedServer = () => S.obj(M.sel) || host();
  function dlgDetail(kind, title, fs, role) {
    const cols = { ev: ['Server', 'ID', 'Severity', 'Source', 'Log', 'Message'], svc: ['Server', 'Display Name', 'Status', 'Start Type'], man: ['Server', 'Manageability'], bpa: ['Server', 'Severity', 'Title'], perf: ['Server', 'Counter Status'] }[kind];
    const rows = kind === 'ev' ? [].concat(...fs.map(f => errs(f).filter(e => !role || e.role === role).map(e => `<tr data-x="${e.x}"><td>${h(e.server.name)}</td><td>${e.id}</td><td>${sev(e.lvl)}</td><td>${h(e.src)}</td><td>${h(e.log)}</td><td>${h(e.text)}</td></tr>`)))
      : kind === 'svc' ? [].concat(...fs.map(f => f.down.filter(d => !role || d.role === role).map(d => `<tr data-x="sm.service.row"><td>${h(d.server.name)}</td><td>${h(d.v.d)}</td><td><b class="sm-red">Stopped</b></td><td>${h(d.start)}</td></tr>`)))
        : kind === 'man' ? fs.map(f => `<tr data-x="${f.up ? 'sm.server.row' : 'sm.server.down'}"><td>${h(f.s.name)}</td><td>${f.up ? manageText(f) : `<b class="sm-red">${f.bad}</b>`}</td></tr>`)
          : kind === 'bpa' ? [].concat(...fs.map(f => f.bpa.filter(b => b.sev === 'Error' && (!role || b.role === role)).map(b => `<tr data-x="sm.bpa.row"><td>${h(f.s.name)}</td><td>${sev(b.sev)}</td><td>${h(b.title)}</td></tr>`)))
            : fs.map(f => `<tr data-x="sm.perf.row"><td>${h(f.s.name)}</td><td>${E().perf[f.s.id] ? 'On' : 'Off — performance counters not started'}</td></tr>`);
    S.modal({ title: `${title} - ${{ ev: 'Events', svc: 'Services', man: 'Manageability', bpa: 'BPA Results', perf: 'Performance' }[kind]} Detail View`, width: 760, body: `<div class="sm-dlg" data-x="sm.dlg.detail"><p>${{ ev: 'Critical and Error events from the last 24 hours.', svc: 'Services that are set to start automatically but are stopped.', man: 'Can Server Manager reach and manage each server?', bpa: 'Best Practices Analyzer results with severity Error.', perf: 'Performance counter alerts.' }[kind]}</p>${grid(cols, rows, 'Nothing to show — this is what a healthy row looks like.')}</div>`, buttons: [{ label: 'OK', primary: true }] });
  }
  function dlgRmgmt(c) {
    const s = S.srv(c.id);
    const m = S.modal({ title: 'Configure Remote Management', width: 440, body: `<div class="frm" data-x="sm.dlg.rmgmt"><p>Allow this server to be managed remotely by using Server Manager or Windows PowerShell on another computer.</p><label class="ck"><input type="checkbox" id="rm-on" ${s.loc.rmgmt ? 'checked' : ''}><span>Enable remote management of this server from other computers</span></label></div>`, buttons: [{ label: 'OK', primary: true, onClick() { const on = m.$('#rm-on').checked; if (on === s.loc.rmgmt) return; s.loc.rmgmt = on; S.did(`${on ? 'Enabled' : 'Disabled'} remote management on ${c.name}`, on ? '<p>Server Manager and PowerShell on other computers can manage this server again (through the WinRM service, TCP 5985).</p>' : `<p><gl-i class=warn></gl-i> Server Manager on your PC now shows <b>${h(c.name)}</b> as not manageable, and <code>Enter-PSSession</code> to it stops being the easy way in. Remote Desktop still works — that is a different service.</p>`); S.commit(); } }, { label: 'Cancel' }] });
  }
  function dlgIE(c) {
    const s = S.srv(c.id), rad = (n, on) => `<label class="ck"><input type="radio" name="${n}" value="1" ${on ? 'checked' : ''}><span><gl-i class=shield></gl-i> On (Recommended)</span></label><label class="ck"><input type="radio" name="${n}" value="0" ${on ? '' : 'checked'}><span><gl-i class=warn></gl-i> Off</span></label>`;
    const m = S.modal({ title: 'Internet Explorer Enhanced Security Configuration', width: 470, body: `<div class="frm" data-x="sm.dlg.ieesc"><p>Internet Explorer Enhanced Security Configuration (IE ESC) reduces the exposure of your server to potential attacks from Web-based content.</p><p>Internet Explorer Enhanced Security Configuration is enabled by default for Administrators and Users groups.</p><fieldset><legend>Administrators:</legend>${rad('ie-a', s.loc.ieAdm)}</fieldset><fieldset><legend>Users:</legend>${rad('ie-u', s.loc.ieUsr)}</fieldset></div>`, buttons: [{ label: 'OK', primary: true, onClick() { s.loc.ieAdm = m.$('[name=ie-a]:checked').value === '1'; s.loc.ieUsr = m.$('[name=ie-u]:checked').value === '1'; S.did(`IE Enhanced Security Configuration on ${c.name}: ${s.loc.ieAdm ? 'On' : 'Off'} for Administrators`, '<p>With IE ESC on, the browser on a server blocks almost every website. That is deliberate: <b>a server is not for browsing</b>. Download what you need on your PC and copy it over, instead of switching this off.</p>'); S.commit(); } }, { label: 'Cancel' }] });
  }
  function dlgTeam(c) { S.modal({ title: 'NIC Teaming', width: 620, body: `<div class="sm-dlg" data-x="sm.dlg.team"><h5>SERVERS</h5>${grid(['Name', 'Status', 'Server Type', 'Operating System Version', 'Teams'], [`<tr><td>${h(c.name)}</td><td><gl-i class=check></gl-i> Online</td><td>Virtual</td><td>${h(c.os)}</td><td>0</td></tr>`])}<div class="sm-two"><div><h5>TEAMS</h5>${grid(['Team', 'Status', 'Teaming Mode', 'Load Balancing', 'Adapters'], [], 'No teams exist.')}</div><div><h5>ADAPTERS AND INTERFACES</h5>${grid(['Adapter', 'Speed', 'State', 'Reason'], ['<tr><td>Ethernet</td><td>10 Gbps</td><td>Active</td><td></td></tr>'])}</div></div><p class="sm-empty">A team needs at least two network adapters. This virtual server has one, so <b>New Team</b> is unavailable.</p></div>`, buttons: [{ label: 'Close', primary: true }] }); }
  function dlgDefender(c) {
    const s = S.srv(c.id);
    S.modal({ title: 'Microsoft Defender Antivirus', width: 440, cls: 'msgbox', body: `<div class="msg" data-x="sm.dlg.defender"><div class="msg-ico">${S.ic(s.loc.defRT ? 'info' : 'warn', 32)}</div><div>Real-time protection is <b>${s.loc.defRT ? 'On' : 'Off'}</b> on ${h(c.name)}.<br><br>${s.loc.defRT ? 'It scans files as they are opened or written.' : 'This server is not being protected against malware.'}</div></div>`, buttons: [{ label: s.loc.defRT ? 'Turn off' : 'Turn on', primary: !s.loc.defRT, onClick() { s.loc.defRT = !s.loc.defRT; S.did(`Real-time protection ${s.loc.defRT ? 'on' : 'off'} on ${c.name}`, s.loc.defRT ? '<p>The server is protected again.</p>' : '<p><gl-i class=warn></gl-i> Switching antivirus off "to test something" and forgetting it is how servers get infected. If software needs it, add an <b>exclusion</b> for its folder instead.</p>'); S.commit(); } }, { label: 'Close' }] });
  }
  function dlgAddServers(c) {
    const have = pool(c).map(x => x.id), pickd = new Set();
    const m = S.modal({ title: 'Add Servers', width: 640, body: `<div class="sm-dlg" data-x="sm.dlg.addservers"><div class="tabs"><button class="on">Active Directory</button><button disabled>DNS</button><button disabled>Import</button></div><div class="tabpane"><p>Location: <b>${h(dom)}</b> ▸ &nbsp; Operating System: <b>All</b> &nbsp; <button class="btn" id="as-find">Find Now</button></p><div id="as-list">${grid(['Name', 'Operating System'], [], 'Choose Find Now to list the servers in Active Directory.')}</div><p id="as-sel">0 Computer(s) selected</p></div></div>`, buttons: [{ label: 'OK', primary: true, onClick() { if (!pickd.size) return; E().pools[c.id] = have.concat([...pickd]); S.did(`Added ${pickd.size} server${pickd.size === 1 ? '' : 's'} to Server Manager on ${c.name}`, '<p>The <b>server pool</b> is simply the list of servers this Server Manager watches. Adding a server installs nothing on it; it only needs remote management (WinRM) switched on and your account to be an administrator there.</p>'); S.commit(); } }, { label: 'Cancel' }] });
    m.$('#as-find').onclick = () => {
      m.$('#as-list').innerHTML = grid(['Name', 'Operating System', ''], S.srvList().map(x => `<tr data-id="${x.id}" class="${have.includes(x.id) ? 'off' : ''}"><td>${h(x.name)}</td><td>${h(x.os)}</td><td>${have.includes(x.id) ? 'already in the pool' : ''}</td></tr>`));
      m.$$('#as-list tr[data-id]').forEach(tr => tr.onclick = () => { if (have.includes(tr.dataset.id)) return; tr.classList.toggle('sel'); if (!pickd.delete(tr.dataset.id)) pickd.add(tr.dataset.id); m.$('#as-sel').textContent = pickd.size + ' Computer(s) selected'; });
    };
  }
  function dlgGroup(c) {
    const m = S.modal({ title: 'Create Server Group', width: 480, body: `<div class="frm" data-x="sm.dlg.group"><label>Server group name<input type="text" id="sg-name" placeholder="e.g. File and print servers"></label><p>Select the servers from the pool:</p>${pool(c).map(x => `<label class="ck"><input type="checkbox" data-sid="${x.id}"><span>${h(x.name)} — ${h(x.desc)}</span></label>`).join('')}</div>`, buttons: [{ label: 'OK', primary: true, onClick() { const name = m.$('#sg-name').value.trim(), ids = m.$$('[data-sid]:checked').map(i => i.dataset.sid); if (!name || !ids.length) return false; E().groups.push({ name, ids }); S.did(`Created the server group "${name}"`, '<p>A server group is just a saved selection: it gets its own tile on the Dashboard, so a team can watch only the servers it looks after.</p>'); S.commit(); } }, { label: 'Cancel' }] });
  }
  function dlgProps() {
    const e = E();
    const m = S.modal({ title: 'Server Manager Properties', width: 420, body: `<div class="frm" data-x="sm.dlg.props"><label>Specify the Server Manager data refresh period (in minutes):<input type="text" id="sp-min" value="${e.refresh}"></label><label class="ck"><input type="checkbox" id="sp-auto" ${e.noAuto ? 'checked' : ''}><span>Do not start Server Manager automatically at logon</span></label></div>`, buttons: [{ label: 'OK', primary: true, onClick() { e.refresh = Math.max(1, +m.$('#sp-min').value || 10); e.noAuto = m.$('#sp-auto').checked; S.save(); } }, { label: 'Cancel' }] });
  }
  function dlgPerf() { S.modal({ title: 'Configure Performance Alerts', width: 420, body: `<div class="frm" data-x="sm.dlg.perfalerts"><p>Set performance alert thresholds</p><label>CPU (% usage)<input type="text" value="85"></label><label>Memory (MB available)<input type="text" value="2"></label><p>Set the performance graph display period</p><label>Graph display period (days)<input type="text" value="1"></label></div>`, buttons: [{ label: 'Save', primary: true }, { label: 'Cancel' }] }); }
  function svcDo(s, name, what) {
    const v = S.svc.list(s).find(x => x.n === name); if (!v) return;
    if (what !== 'start' && v.lock) return stop('Server Manager', `Windows could not stop the <b>${h(v.d)}</b> service on ${h(s.name)}.<br><br>Error 1051: A stop control has been sent to a service that other running services are dependent on.`);
    if (what === 'stop') S.svc.set(s, name, { state: '' }); else S.svc.set(s, name, { state: 'Running' });
    S.did(`${what === 'stop' ? 'Stopped' : what === 'start' ? 'Started' : 'Restarted'} the ${v.d} service on ${s.name}`, what === 'stop' ? `<p>Whatever <b>${h(v.d)}</b> does for the network has stopped. Server Manager turns the tile red because the service is set to start automatically and is not running.</p>` : `<p><b>${h(v.d)}</b> is running. A service that stopped by itself usually wrote the reason to the System event log just before — look there, or it will stop again.</p>`);
    S.commit();
  }
  function shareProps(s, name) {
    const x = S.srv(s.id).shares.find(v => v.name === name); if (!x) return;
    const ntfs = (S.fsShares && S.fsShares[x.key || x.name] ? S.fsShares[x.key || x.name].acl : x.acl) || [];
    const lv = { R: 'Read', M: 'Modify', C: 'Change', F: 'Full Control' };
    const m = S.modal({
      title: `${x.name} Properties`, width: 560, body: `<div class="frm" data-x="sm.fs.share.row"><fieldset><legend>General</legend><label>Share name<input type="text" value="${h(x.name)}" disabled></label><label>Share description<input type="text" id="sh-desc" value="${h(x.desc)}"></label><label>Folder path<input type="text" value="${h(x.path)}" disabled></label><label>Protocol<input type="text" value="SMB" disabled></label></fieldset>
        <fieldset data-x="sm.share.perms"><legend>Permissions</legend><p>Permissions to access the files on a share are set using a combination of folder permissions, share permissions, and, optionally, a central access policy.</p><p><b>Share permissions:</b> ${x.perms.map(p => h(K.who(p[0])) + ' — ' + lv[p[1]]).join('; ')}</p><p><b>Folder (NTFS) permissions:</b></p>${grid(['Type', 'Principal', 'Access', 'Applies to'], [`<tr><td>Allow</td><td>BUILTIN\\Administrators</td><td>Full Control</td><td>This folder, subfolders, and files</td></tr>`, `<tr><td>Allow</td><td>NT AUTHORITY\\SYSTEM</td><td>Full Control</td><td>This folder, subfolders, and files</td></tr>`].concat(ntfs.map(a => `<tr><td>Allow</td><td>${h(K.who(a[0]))}</td><td>${lv[a[1]]}</td><td>This folder, subfolders, and files</td></tr>`)))}</fieldset>
        <fieldset data-x="sm.share.settings"><legend>Settings</legend><label class="ck"><input type="checkbox" id="sh-abe" ${x.abe ? 'checked' : ''} ${x.sys ? 'disabled' : ''}><span>Enable access-based enumeration</span></label><label class="ck"><input type="checkbox" id="sh-cache" ${x.cache !== 'none' ? 'checked' : ''}><span>Allow caching of share</span></label><label class="ck"><input type="checkbox" id="sh-enc" ${x.enc ? 'checked' : ''}><span>Encrypt data access</span></label></fieldset></div>`,
      buttons: [{ label: 'OK', primary: true, onClick() { const was = JSON.stringify([x.desc, x.abe, x.cache, x.enc]); const p = { desc: m.$('#sh-desc').value.trim(), abe: m.$('#sh-abe').checked, cache: m.$('#sh-cache').checked ? 'manual' : 'none', enc: m.$('#sh-enc').checked }; if (JSON.stringify([p.desc, p.abe, p.cache, p.enc]) !== was) { S.srvAct.shareSet(s, name, p); S.did(`Changed the settings of \\\\${s.name}\\${name}`, '<p><b>Access-based enumeration</b> hides the folders a person has no permission to open, so nobody is tempted by a folder called "Redundancies". <b>Encrypt data access</b> protects the files on the wire (SMB encryption). <b>Caching</b> allows "Always available offline" on laptops.</p>'); } } }, { label: 'Cancel' }]
    });
  }
  function dlgExtend(s, letter) {
    const st = S.srv(s.id), v = st.vols[letter], max = K.unalloc(st, st.disks[v.disk]);
    if (!(max > 0)) return stop('Extend Volume', `The volume cannot be extended: there is no unallocated space after <b>${letter}:</b> on disk ${v.disk}.<br><br>On a virtual server, ask the infrastructure team to make the virtual disk larger first; then the new space appears here as <b>Unallocated</b>.`);
    const m = S.modal({ title: 'Extend Volume', width: 420, body: `<div class="frm" data-x="sm.vol.extend"><p>Extend volume <b>${letter}:</b> on <b>${h(s.name)}</b></p>${grid(['Disk', 'Size', 'Unallocated'], [`<tr><td>Disk ${v.disk}</td><td>${K.gb(st.disks[v.disk].size)}</td><td>${K.gb(max)}</td></tr>`])}<label>New size (GB) — current size ${K.gb(v.size)}, maximum size ${K.gb(v.size + max)}<input type="text" id="ex-size" value="${Math.round((v.size + max) * 10) / 10}"></label></div>`, buttons: [{ label: 'OK', primary: true, onClick() { const n = +m.$('#ex-size').value, r = n > v.size ? S.srvAct.volExtend(s, letter, n - v.size) : 'The new size must be larger than the current size.'; if (r) { setTimeout(() => stop('Extend Volume', h(r)), 0); } } }, { label: 'Cancel' }] });
  }

  // ---- menus ------------------------------------------------------------------
  const act = r => { if (typeof r === 'string') stop('Server Manager', h(r)); };
  function menuFor(kind, id, e, c) {
    const [sid, key] = String(id).split('|'), s = S.obj(sid), wiz = S.srvWizard || (() => S.alert('Server Manager', 'The wizard is not available.'));
    const via = S.hostVia(APP);
    if (kind === 'server') return S.ctx(e, [{ label: 'Add Roles and Features', x: 'sm.wiz.window', onClick: () => wiz(c, 'add', s) }, { label: 'Restart Server', x: 'sm.dlg.shutdown', onClick: () => S.confirm('Server Manager', `Are you sure you want to restart <b>${h(s.name)}</b>?<br><br>Everyone using it is disconnected while it restarts.`, () => { S.srvAct.restart(s); if (S.rdpSession() && S.rdpSession().id === s.id) rdEnd('restart'); }) }, { label: 'Computer Management', onClick: () => S.views.compmgmt ? S.openOn('compmgmt', s.id, s.id === c.id ? via : 'mmc') : S.alert('Server Manager', 'Computer Management is not available.') },
      { label: 'Remote Desktop Connection', x: 'rail.mstsc', onClick: () => S.rdpTo(s.name) }, { label: 'Windows PowerShell', x: 'rail.term', onClick: () => { S.go('term'); const i = $('#term-input'); if (i && s.id !== S.host('term').id) i.value = 'Enter-PSSession ' + s.name; } }, { label: 'Configure NIC Teaming', x: 'sm.dlg.team', onClick: () => dlgTeam(s) }, { sep: 1 }, { label: 'Manage As…', disabled: true },
      { label: E().perf[s.id] ? 'Stop Performance Counters' : 'Start Performance Counters', x: 'sm.perf', onClick: () => { E().perf[s.id] = !E().perf[s.id]; S.save(); S.render(APP); } }, { label: 'Refresh', onClick: () => S.render(APP) }, { label: 'Remove Server', disabled: s.id === c.id, onClick: () => { E().pools[c.id] = pool(c).map(x => x.id).filter(x => x !== s.id); S.commit(); } }, { label: 'Copy', disabled: true }]);
    if (kind === 'svc') { const st = S.svc.state(s, key); return S.ctx(e, [{ label: 'Start Services', disabled: st !== 'Stopped', onClick: () => svcDo(s, key, 'start') }, { label: 'Stop Services', disabled: st === 'Stopped', onClick: () => svcDo(s, key, 'stop') }, { label: 'Restart Services', disabled: st === 'Stopped', onClick: () => svcDo(s, key, 'restart') }, { label: 'Pause Services', disabled: true }, { label: 'Resume Services', disabled: true }, { sep: 1 }, { label: 'Copy', disabled: true }]); }
    if (kind === 'rf') return S.ctx(e, [{ label: 'Remove Role or Feature', x: 'sm.wiz.remove', onClick: () => wiz(c, 'remove', s) }, { label: 'Add Roles and Features', x: 'sm.wiz.window', onClick: () => wiz(c, 'add', s) }]);
    if (kind === 'bpa') return S.ctx(e, [{ label: 'Exclude Result', disabled: true }, { label: 'Copy Result Properties', disabled: true }, { label: 'Start BPA Scan', x: 'sm.bpa', onClick: () => { bpaScan(s); S.render(APP); } }]);
    if (kind === 'vol') { const st = S.srv(s.id), v = st.vols[key]; return S.ctx(e, [{ label: 'New Share…', x: 'sm.share.profile', onClick: () => S.smNewShare && S.smNewShare(s, key) }, { label: 'New iSCSI Virtual Disk…', disabled: true }, { sep: 1 }, { label: 'Scan File System for Errors', onClick: () => S.alert('Scan File System', `Windows scanned <b>${key}:</b> on ${h(s.name)} and found no errors.<br><br>(The command-line equivalent is <code>Repair-Volume -DriveLetter ${key} -Scan</code>; the old one is <code>chkdsk ${key}:</code>.)`) }, { label: 'Repair File System Errors', disabled: true }, { sep: 1 }, { label: 'Manage Drive Letter and Access Paths…', disabled: true }, { label: 'Format…', disabled: true }, { label: 'Extend Volume…', x: 'sm.vol.extend', onClick: () => dlgExtend(s, key) }, { label: 'Delete Volume', disabled: !!v.boot, onClick: () => S.confirm('Delete Volume', `Deleting volume <b>${key}:</b> erases all data on it. Do you want to continue?`, () => act(S.srvAct.volDelete(s, key))) }, { label: 'Configure Data Deduplication…', disabled: true }, { sep: 1 }, { label: 'Properties', disabled: true }]); }
    if (kind === 'disk') { const d = S.srv(s.id).disks[+key]; return S.ctx(e, [{ label: 'New Volume…', x: 'sm.vol.disk', disabled: !(K.unalloc(S.srv(s.id), d) > 0.5), onClick: () => S.smNewVolume && S.smNewVolume(s, +key) }, { label: 'Bring Online', x: 'sm.fs.disk.offline', disabled: d.online, onClick: () => S.confirm('Bring Disk Online', 'If this disk is already online on another server, bringing it online on this server might cause data loss. Do you want to continue?', () => act(S.srvAct.diskOnline(s, +key, true))) }, { label: 'Take Offline', disabled: !d.online || d.n === 0, onClick: () => act(S.srvAct.diskOnline(s, +key, false)) }, { label: 'Initialize', x: 'sm.fs.disk.offline', disabled: !d.online || !!d.style, onClick: () => S.confirm('Initialize Disk', 'The disk will be initialized as a <b>GPT</b> disk. Any data on it will be erased. Do you want to continue?', () => act(S.srvAct.diskInit(s, +key, 'GPT'))) }, { label: 'Reset Disk', disabled: true }]); }
    if (kind === 'share') { const x = S.srv(s.id).shares.find(v => v.name === key); return S.ctx(e, [{ label: 'Stop Sharing', disabled: !!x.sys, onClick: () => S.confirm('Stop Sharing', `Are you sure you want to stop sharing <b>${h(key)}</b>?<br><br>Users who are connected to it will be disconnected.`, () => act(S.srvAct.shareDel(s, key))) }, { label: 'Open Share', disabled: s.id !== 'c-fs01' || !S.fxShow, onClick: () => S.fxShow('\\\\' + s.name + '\\' + key) }, { label: 'Configure Quota…', disabled: !S.srvHas(s, 'FS-Resource-Manager') || !S.views.fsrm, onClick: () => S.openOn('fsrm', s.id, s.id === c.id ? via : 'mmc') }, { sep: 1 }, { label: 'Properties', x: 'sm.fs.share.row', onClick: () => shareProps(s, key) }]); }
  }
  function tasksMenu(key, e, el, c) {
    const s = pickedServer(), wiz = S.srvWizard || (() => { });
    const items = {
      props: [{ label: 'Refresh', onClick: () => S.render(APP) }, { sep: 1 }, { label: 'Shut Down Local Server', x: 'sm.dlg.shutdown', onClick: () => shutdownTracker(c, true, () => { if (S.rdpSession() && S.rdpSession().id === c.id) rdEnd('restart'); }) }, { label: 'Computer Management', onClick: () => openTool('compmgmt', c, S.hostVia(APP)) }, { label: 'Windows PowerShell', onClick: () => openTool('term', c, S.hostVia(APP)) }],
      servers: [{ label: 'Add Servers', x: 'sm.dlg.addservers', onClick: () => dlgAddServers(c) }, { label: 'Create Server Group', x: 'sm.dlg.group', onClick: () => dlgGroup(c) }, { label: 'Refresh', onClick: () => S.render(APP) }],
      events: [{ label: 'Configure Event Data', disabled: true }, { label: 'Open Event Viewer', onClick: () => S.openOn('eventvwr', s.id, s.id === c.id ? S.hostVia(APP) : 'mmc') }, { label: 'Refresh', onClick: () => S.render(APP) }],
      services: [{ label: 'Open Services', onClick: () => S.openOn('services', s.id, s.id === c.id ? S.hostVia(APP) : 'mmc') }, { label: 'Refresh', onClick: () => S.render(APP) }],
      bpa: [{ label: 'Start BPA Scan', x: 'sm.bpa', onClick: () => { const n = bpaScan(s); S.did(`Best Practices Analyzer scan of ${s.name}`, `<p>The scan compared ${h(s.name)} with Microsoft's checklist for each installed role and found <b>${n.filter(b => b.sev !== 'Information').length}</b> warnings or errors out of ${n.length} rules.</p><p>BPA results are <b>advice</b>, not faults: read each one, decide whether it matters here, and change production servers only with approval.</p>`); S.render(APP); } }, { label: 'Refresh', onClick: () => S.render(APP) }],
      perf: [{ label: 'Configure Performance Alerts', x: 'sm.dlg.perfalerts', onClick: dlgPerf }, { label: E().perf[s.id] ? 'Stop Performance Counters' : 'Start Performance Counters', onClick: () => { E().perf[s.id] = !E().perf[s.id]; S.save(); S.render(APP); } }, { label: 'Refresh', onClick: () => S.render(APP) }],
      rf: [{ label: 'Add Roles and Features', x: 'sm.wiz.window', onClick: () => wiz(c, 'add', s) }, { label: 'Remove Roles and Features', x: 'sm.wiz.remove', onClick: () => wiz(c, 'remove', s) }, { label: 'Refresh', onClick: () => S.render(APP) }],
      volumes: [{ label: 'New Volume…', x: 'sm.vol.disk', onClick: () => S.smNewVolume && S.smNewVolume(null, null, c) }, { label: 'Rescan Storage', onClick: () => S.render(APP) }, { label: 'Refresh', onClick: () => S.render(APP) }],
      disks: [{ label: 'New Volume…', x: 'sm.vol.disk', onClick: () => S.smNewVolume && S.smNewVolume(null, null, c) }, { label: 'Rescan Storage', onClick: () => S.render(APP) }, { label: 'Refresh', onClick: () => S.render(APP) }],
      diskvols: [{ label: 'New Volume…', x: 'sm.vol.disk', onClick: () => { const p = (M.pick || '').split('|'); if (S.smNewVolume) S.smNewVolume(S.obj(p[1]), +p[2], c); } }],
      pools: [{ label: 'New Storage Pool…', disabled: true }, { label: 'Rescan Storage', onClick: () => S.render(APP) }, { label: 'Refresh', onClick: () => S.render(APP) }],
      shares: [{ label: 'New Share…', x: 'sm.share.profile', onClick: () => S.smNewShare && S.smNewShare(null, null, c) }, { label: 'Refresh', onClick: () => S.render(APP) }],
      volshares: [{ label: 'New Share…', x: 'sm.share.profile', onClick: () => { const p = (M.pick || '').split('|'); if (S.smNewShare) S.smNewShare(S.obj(p[1]), p[2], c); } }]
    }[key] || [{ label: 'Refresh', onClick: () => S.render(APP) }];
    S.ctx(e, items, el);
  }
  function notes(c, all) {
    const out = [];
    all.forEach(f => {
      if (!f.up) return;
      const st = S.srv(f.s.id);
      if (S.pcx(f.s.id).restart) out.push({ warn: 1, t: 'Restart Pending', d: `${f.s.name}: a restart is required to finish installing updates or features.`, act: 'restart', id: f.s.id, x: 'sm.event.restart' });
      (st.pending || []).forEach(k => out.push({ warn: 1, t: 'Post-deployment Configuration', d: `Configuration required for ${k === 'dhcp' ? 'DHCP Server' : 'Active Directory Domain Services'} at ${f.s.name}`, act: 'post', id: f.s.id + '|' + k, link: k === 'dhcp' ? 'Complete DHCP configuration' : 'Promote this server to a domain controller', x: 'sm.post.' + k }));
      st.notes.slice(0, 3).forEach(n => out.push({ t: 'Task Details', d: `${f.s.name}: ${n.text} (${S.fmtDate(n.at)})`, x: 'sm.flag' }));
    });
    return out;
  }
  function go(page) { if (page === M.page) return; M.back.push(M.page); M.fwd = []; M.page = page; M.pick = null; M.q = ''; }

  S.views[APP] = {
    render(root) {
      const c = host();
      if (!S.isServer(c) && !rsat(c)) {
        root.innerHTML = S.frame.win({ icon: S.app(APP, 16), title: 'Server Manager', x: 'sm.window', body: S.remoteBar(APP) + `<div class="sm-none" data-x="sm.notrsat">${S.app(APP, 48)}<h3>Server Manager is not installed on ${h(c.name)}</h3><p>It is part of Windows Server, and of the Remote Server Administration Tools (RSAT) that only IT workstations have. Close this window and open Server Manager on your own PC.</p></div>` });
        return;
      }
      const all = pool(c).map(s => facts(s, c)), local = !rsat(c);
      if (M.page === 'local' && !local) M.page = 'dash';
      const roles = K.ROLES.filter(r => all.some(f => S.srvHas(f.s, r.n)));
      if (M.page.startsWith('role:') && !roles.some(r => 'role:' + r.n === M.page)) M.page = 'dash';
      const fsPage = M.page.startsWith('fs:') ? M.page.slice(3) : null;
      const note = notes(c, all), title = M.page === 'dash' ? 'Dashboard' : M.page === 'local' ? 'Local Server' : M.page === 'all' ? 'All Servers' : fsPage ? 'File and Storage Services ▸ ' + (FSNAV.find(n => n[0] === fsPage) || [0, ''])[1] : SHORT[M.page.slice(5)] || K.name(M.page.slice(5));
      const navItem = (id, label, x, icon) => `<button class="${M.page === id ? 'on' : ''}" data-act="go" data-id="${id}" data-x="${x}"><i>${icon}</i>${h(label)}</button>`;
      const nav = fsPage ? `<button class="sm-backnav" data-act="go" data-id="dash" data-x="sm.nav.dash">‹</button>` + FSNAV.map(n => navItem('fs:' + n[0], n[1], 'sm.nav.fs', '')).join('')
        : navItem('dash', 'Dashboard', 'sm.nav.dash', '▦') + (local ? navItem('local', 'Local Server', 'sm.nav.local', '▮') : '') + navItem('all', 'All Servers', 'sm.nav.all', '▤') + roles.map(r => r.n === 'FileAndStorage-Services' ? `<button data-act="go" data-id="fs:servers" data-x="sm.nav.fs"><i>▥</i>File and Storage Services<em>▸</em></button>` : navItem('role:' + r.n, SHORT[r.n] || r.d, 'sm.nav.role', '▣')).join('');
      let page;
      if (M.page === 'dash') page = pageDash(c, all);
      else if (M.page === 'local') page = pageLocal(c, all.find(f => f.s.id === c.id) || facts(c, c));
      else if (M.page === 'all') page = pageServers(c, all, 'SERVERS', `All servers | ${all.length} total`);
      else if (fsPage) page = pageFS(c, all.filter(f => !f.up || S.srvHas(f.s, 'FileAndStorage-Services')), fsPage);
      else { const fs = all.filter(f => f.up && S.srvHas(f.s, M.page.slice(5))); page = pageServers(c, fs, 'SERVERS', `All servers | ${fs.length} total`); }
      root.innerHTML = S.frame.win({
        icon: S.app(APP, 16), title: 'Server Manager', x: 'sm.window', cls: 'smw', body: S.remoteBar(APP) + `<div class="sm ${fsPage ? 'fsmode' : ''}">
          <div class="sm-head" data-x="sm.header"><button class="sm-arrow" data-act="back" ${M.back.length ? '' : 'disabled'}>🡠</button><button class="sm-arrow" data-act="fwd" ${M.fwd.length ? '' : 'disabled'}>🡢</button><div class="sm-crumb">Server Manager <i>▸</i> <b>${h(title)}</b></div><span class="grow"></span>
            <button class="sm-ic" data-act="refresh" data-x="sm.refresh" title="Refresh">⟳</button><button class="sm-ic sm-flag ${note.some(n => n.warn) ? 'warn' : ''}" data-act="flag" data-x="sm.flag" title="Notifications"><gl-i class=flag></gl-i>${note.some(n => n.warn) ? '<em>!</em>' : ''}</button>
            ${['Manage', 'Tools', 'View', 'Help'].map(n => `<button class="sm-menu" data-act="m-${n.toLowerCase()}" data-x="sm.menu.${n.toLowerCase()}">${n}</button>`).join('')}</div>
          <div class="sm-main"><nav class="sm-nav">${nav}</nav><div class="sm-page" data-scroll="smpage" style="zoom:${M.zoom / 100}">${page}</div></div></div>` });

      const q = $('#sm-q', root); if (q) q.oninput = () => { M.q = q.value; const pos = q.selectionStart; S.render(APP); const n = $('#sm-q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } };
      const wiz = (mode, s) => S.srvWizard ? S.srvWizard(c, mode, s) : S.alert('Server Manager', 'The wizard is not available.');
      const prop = k => {
        const via = S.hostVia(APP), cpl = t => { if (!S.views.cpl) return; S.openOn('cpl', c.id, via); S.cplShow(t); }, set = p => { if (!S.views.settings) return; S.openOn('settings', c.id, via); S.settingsShow(p); };
        if (k === 'name') cpl('!sysdm:name'); else if (k === 'fw') cpl('fw'); else if (k === 'rdp') cpl('!sysdm:remote'); else if (k === 'eth') cpl('ncpa'); else if (k === 'tz') cpl('datetime');
        else if (k === 'wu') set('update'); else if (k === 'feedback') set('privacy');
        else if (k === 'rmgmt') dlgRmgmt(c); else if (k === 'team') dlgTeam(c); else if (k === 'ieesc') dlgIE(c); else if (k === 'defender') dlgDefender(c);
        else if (k === 'pid') S.modal({ title: 'Windows Activation', width: 420, cls: 'msgbox', body: `<div class="msg" data-x="sm.dlg.activation"><div class="msg-ico">${S.ic('info', 32)}</div><div><b>Windows is activated</b><br><br>Edition: ${h(c.os)}<br>Product ID: ${h(S.srvFact(c).pid)}<br>Activation: Volume licence, activated by the company's Key Management Service (KMS).</div></div>` });
      };
      root.onclick = e => {
        const b = e.target.closest('[data-act]'), tr = e.target.closest('tr[data-row]');
        if (tr && !b) { const k = tr.dataset.row, id = tr.dataset.id; if (k === 'server') M.sel = id; else if (k === 'svc' || k === 'ev' || k === 'bpa' || k === 'rf' || k === 'perf') M.sel = id.split('|')[0]; M.pick = k + '|' + id; S.render(APP); return; }
        if (!b) return;
        const a = b.dataset.act, id = b.dataset.id;
        if (a === 'go') { go(id); S.render(APP); }
        else if (a.startsWith('go:')) { go(a.slice(3)); S.render(APP); }
        else if (a === 'back' && M.back.length) { M.fwd.push(M.page); M.page = M.back.pop(); S.render(APP); }
        else if (a === 'fwd' && M.fwd.length) { M.back.push(M.page); M.page = M.fwd.pop(); S.render(APP); }
        else if (a === 'refresh') { S.render(APP); S.toast('Server Manager refreshed its data from the servers in the pool.', '', 'Server Manager'); }
        else if (a === 'hidewelcome') { E().hideWelcome = true; S.save(); S.render(APP); }
        else if (a === 'wiz-add') wiz('add');
        else if (a === 'addservers') dlgAddServers(c);
        else if (a === 'group') dlgGroup(c);
        else if (a === 'newvol') { const p = (M.pick || '').split('|'); if (S.smNewVolume) S.smNewVolume(S.obj(p[1]), +p[2], c); }
        else if (a.startsWith('tool:')) { const p = a.split(':'); S.openOn(p[1], p[2], p[2] === c.id ? S.hostVia(APP) : 'mmc'); }
        else if (a.startsWith('p:')) prop(a.slice(2));
        else if (a === 'restart') { const s = S.obj(id); shutdownTracker(s, true, () => { if (S.rdpSession() && S.rdpSession().id === s.id) rdEnd('restart'); }); }
        else if (a === 'tasks') tasksMenu(id, e, b, c);
        else if (a === 'detail') { const [kind, pid] = id.split('|'), role = pid.startsWith('role:') ? pid.slice(5) : pid === 'fs:servers' ? 'FileAndStorage-Services' : null; const fs = pid === 'local' ? all.filter(f => f.s.id === c.id) : role ? all.filter(f => f.up && S.srvHas(f.s, role)) : all; dlgDetail(kind, role ? SHORT[role] || role : pid === 'local' ? 'Local Server' : 'All Servers', fs, role); }
        else if (a === 'flag') S.ctx(e, note.length ? note.map(n => ({ label: (n.warn ? 'Warning: ' : '') + n.t + ' — ' + n.d + (n.link ? '  ▸ ' + n.link : ''), x: n.x, onClick: () => { if (n.act === 'restart') { const s = S.obj(n.id); shutdownTracker(s, true, () => { if (S.rdpSession() && S.rdpSession().id === s.id) rdEnd('restart'); }); } else if (n.act === 'post' && S.smPostDeploy) { const p = n.id.split('|'); S.smPostDeploy(S.obj(p[0]), p[1]); } } })) : [{ label: 'There are no notifications.', disabled: true }], b, 'sm-notes');
        else if (a === 'm-manage') S.ctx(e, [{ label: 'Add Roles and Features', x: 'sm.wiz.window', onClick: () => wiz('add') }, { label: 'Remove Roles and Features', x: 'sm.wiz.remove', onClick: () => wiz('remove') }, { sep: 1 }, { label: 'Add Servers', x: 'sm.dlg.addservers', onClick: () => dlgAddServers(c) }, { label: 'Create Server Group', x: 'sm.dlg.group', onClick: () => dlgGroup(c) }, { sep: 1 }, { label: 'Server Manager Properties', x: 'sm.dlg.props', onClick: dlgProps }], b);
        else if (a === 'm-tools') S.ctx(e, S.srvTools(c).map(t => ({ label: t.label, disabled: t.off, onClick: () => openTool(t.app, c, S.hostVia(APP)) })), b, 'sm-toolmenu');
        else if (a === 'm-view') S.ctx(e, [75, 100, 125, 150].map(z => ({ label: z + '%', checked: M.zoom === z, onClick: () => { M.zoom = z; S.render(APP); } })).concat({ sep: 1 }, { label: E().hideWelcome ? 'Show Welcome Tile' : 'Hide Welcome Tile', onClick: () => { E().hideWelcome = !E().hideWelcome; S.save(); S.render(APP); } }), b);
        else if (a === 'm-help') S.ctx(e, [{ label: 'Server Manager Help', onClick: () => S.explain('sm.window', true) }, { label: 'Windows Server Marketplace', disabled: true }, { label: 'Windows Server TechCenter', disabled: true }, { sep: 1 }, { label: 'About Server Manager', onClick: () => S.alert('About Server Manager', `<b>Server Manager</b><br>${h(S.isServer(c) ? c.os : 'Remote Server Administration Tools for Windows 11')}<br>Simulated console · IT Support Simulator`) }], b);
      };
      root.oncontextmenu = e => {
        const tr = e.target.closest('tr[data-row]'); e.preventDefault(); e.stopPropagation();
        if (!tr) return;
        const k = tr.dataset.row, id = tr.dataset.id;
        M.pick = k + '|' + id; if (k === 'server') M.sel = id;
        $$('tr.sel', root).forEach(x => x.classList.remove('sel')); tr.classList.add('sel');
        menuFor(k, id, e, c);
      };
      root.ondblclick = e => { const tr = e.target.closest('tr[data-row="share"]'); if (tr) { const p = tr.dataset.id.split('|'); shareProps(S.obj(p[0]), p[1]); } };
    },
    closed() { M.page = 'dash'; M.back = []; M.fwd = []; M.pick = null; M.sel = null; }
  };

  // For apps-srvwiz.js and the other consoles
  S.smKit = { grid, K, M, pool, facts, roleX, SHORT, stop, rdEnd, host, APP };
  S.smShow = function (page) { go(page); S.go(APP); S.render(APP); };
})();
