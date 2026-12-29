// =============================================================================
// apps-admin.js — three classic Windows consoles that look at ONE computer:
//
//   Services        (services.msc)  the background programs of a PC: start, stop, restart
//   Event Viewer    (eventvwr.msc)  the PC's own diary of errors, warnings and sign-ins
//   Device Manager  (devmgmt.msc)   the hardware and its drivers
//
// Each one normally shows YOUR PC. Action › "Connect to another computer…" points
// it at somebody else's (Sim.openOn), and a Quick Assist session opens it on the
// user's PC. Whatever they show is worked out from the same company state as every
// other tool: stop the Print Spooler here and the printers vanish in the terminal,
// the errors appear in Event Viewer, and the print queues leave Device Manager.
//
//   Sim.svc.state(c, 'Spooler')    is a service running on computer c?
//   Sim.dev.off(c, 'cam')          is a device disabled / missing on computer c?
// =============================================================================
(function () {
  const S = Sim, h = S.h, $$ = (s, r) => S.$$(s, r);
  const MIN = 60000, HOUR = 3600000, DAY = 86400000;
  const fq = c => c.name + '.' + S.DOMAIN;
  const laptop = c => /^BW-LT-/.test(c.name);
  const sv16 = b => `<svg class="ic" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">${b}</svg>`;
  // Hands-on = your own PC, a Quick Assist session, or sitting at the user's desk. Only a console
  // that was merely connected over the network ("Connect to another computer") is not hands-on.
  const handsOn = app => S.handsOn ? S.handsOn(app) : S.hostVia(app) !== 'mmc';

  // ---------------------------------------------------------------------------
  // Shared plumbing
  // ---------------------------------------------------------------------------
  // A tabbed Properties dialog. tabs = [[id, label, coachKey]], pane(id) returns the HTML of one tab.
  function tabbed(o) {
    let tab = o.tabs[0][0];
    const m = S.modal({ title: o.title, width: o.width || 420, body: '', buttons: o.buttons });
    m.draw = () => {
      m.body.innerHTML = `<div class="tabs">${o.tabs.map(t => `<button class="${t[0] === tab ? 'on' : ''}" data-tab="${t[0]}" data-x="${t[2]}">${t[1]}</button>`).join('')}</div><div class="tabpane adm-pane">${o.pane(tab)}</div>`;
      m.$$('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; m.draw(); });
      if (o.wire) o.wire(m, tab);
    };
    m.draw();
    return m;
  }

  // Action › Connect to another computer… — the small dialog every one of these consoles has.
  // fail(c, why) returns the error text the real console shows when it cannot connect.
  // check(c) may return one more reason to refuse; done(c) runs after a successful connection.
  function connect(app, key, fail, check, done) {
    const cur = S.host(app), remote = cur.id !== S.MYPC;
    const m = S.modal({
      title: 'Select Computer', width: 440,
      body: `<div class="frm" data-x="${key}"><p class="note">Select the computer you want this snap-in to manage.</p><fieldset><legend>This snap-in will always manage:</legend>
        <label class="ck"><input type="radio" name="cc" value="local" ${remote ? '' : 'checked'}><span>Local computer: (the computer this console is running on)</span></label>
        <label class="ck"><input type="radio" name="cc" value="other" ${remote ? 'checked' : ''}><span>Another computer:</span></label>
        <span class="inline"><input type="text" id="cc-name" value="${remote ? h(cur.name) : ''}" spellcheck="false"><button class="btn" id="cc-browse">Browse…</button></span></fieldset></div>`,
      buttons: [{
        label: 'OK', primary: true, onClick: () => {
          if (m.$('[name=cc]:checked').value === 'local') { S.openOn(app, S.MYPC); return; }
          const name = m.$('#cc-name').value.trim().replace(/^\\\\/, ''), c = S.findComputer(name);
          const title = S.APPS[app].name;
          if (!name) return false;
          if (!c) { S.alert(title, fail({ name: name.toUpperCase() }, 'name'), null, 'error'); return false; }
          if (c.id === S.MYPC) { S.openOn(app, S.MYPC); return; }
          if (!S.reachable(c)) { S.alert(title, fail(c, 'net'), null, 'error'); S.explain(key, true); return false; }
          if (c.trustBroken) { S.alert(title, fail(c, 'trust'), null, 'error'); S.explain(key, true); return false; }
          const why = check && check(c);
          if (why) { S.alert(title, fail(c, why), null, 'error'); S.explain(key, true); return false; }
          S.openOn(app, c.id, 'mmc');
          if (done) done(c);
        }
      }, { label: 'Cancel' }]
    });
    m.$('#cc-name').onfocus = () => { m.$('[value=other]').checked = true; };
    m.$('#cc-browse').onclick = () => S.pick({
      title: 'Select Computer', types: 'Computer', multi: false, prompt: 'Enter the object name to select:',
      items: S.all('computer').map(c => ({ id: c.id, label: c.name, sub: c.desc || c.os, icon: S.ic('computer') })),
      onPick: ids => { m.$('#cc-name').value = S.obj(ids[0]).name; m.$('[value=other]').checked = true; }
    });
  }
  // "(Local)" on your own PC, the computer's name on anyone else's — as the real tree nodes show it.
  const where = app => S.host(app).id === S.MYPC ? 'Local' : S.host(app).name;
  const stamp = t => new Date(t).toLocaleString([], { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });

  // Event Viewer keeps what the other consoles did (a service stopped, a log cleared) here.
  S.extSeed.evlog = () => ({});
  const evx = c => { const all = S.ext('evlog'); return all[c.id] || (all[c.id] = { extra: [], cleared: {}, seen: null, since: {} }); };
  function logEvent(c, e) { const x = evx(c); x.extra.unshift(Object.assign({ at: Date.now() }, e)); if (x.extra.length > 40) x.extra.length = 40; }

  // ===========================================================================
  // 1. SERVICES
  // ===========================================================================
  // n = service name (what PowerShell uses) · d = display name · t = startup type · a = Log On As
  // on = running by default · deps = services it needs · lock = Windows will not let you stop it
  // pause = can be paused · only = 'pc' (workstations), 'dc' (domain controllers) or 'dc1' (BW-DC01)
  const LS = 'Local System', LSV = 'Local Service', NS = 'Network Service';
  const SVC = [
    { n: 'AudioSrv', d: 'Windows Audio', t: 'Automatic', a: LSV, on: 1, deps: ['AudioEndpointBuilder', 'RpcSs'], only: 'pc', desc: 'Manages audio for Windows-based programs. If this service is stopped, audio devices and effects will not function properly.' },
    { n: 'AudioEndpointBuilder', d: 'Windows Audio Endpoint Builder', t: 'Automatic', a: LS, on: 1, only: 'pc', desc: 'Manages audio devices for the Windows Audio service. If this service is stopped, audio devices and effects will not function properly.' },
    { n: 'BITS', d: 'Background Intelligent Transfer Service', t: 'Automatic (Delayed Start)', a: LS, on: 1, deps: ['RpcSs'], desc: 'Transfers files in the background using idle network bandwidth. If the service is disabled, then any applications that depend on BITS, such as Windows Update, will be unable to automatically download programs and other information.' },
    { n: 'BFE', d: 'Base Filtering Engine', t: 'Automatic', a: LSV, on: 1, deps: ['RpcSs'], lock: 1, desc: 'The Base Filtering Engine (BFE) is a service that manages firewall and Internet Protocol security (IPsec) policies and implements user mode filtering. Stopping or disabling the BFE service will significantly reduce the security of the system.' },
    { n: 'BDESVC', d: 'BitLocker Drive Encryption Service', t: 'Manual', a: LS, on: 0, only: 'pc', desc: 'BDESVC hosts the BitLocker Drive Encryption service. BitLocker Drive Encryption provides secure startup for the operating system, as well as full volume encryption for OS, fixed or removable volumes.' },
    { n: 'bthserv', d: 'Bluetooth Support Service', t: 'Manual', a: LSV, on: 1, only: 'pc', desc: 'The Bluetooth service supports discovery and association of remote Bluetooth devices. Stopping or disabling this service may cause already installed Bluetooth devices to fail to operate properly and prevent new devices from being discovered or associated.' },
    { n: 'ClickToRunSvc', d: 'Microsoft Office Click-to-Run Service', t: 'Automatic', a: LS, on: 1, only: 'pc', desc: 'Manages resource coordination, background streaming, and system integration of Microsoft Office products and their related updates. This service is required to run during the use of any Microsoft Office program.' },
    { n: 'CryptSvc', d: 'Cryptographic Services', t: 'Automatic', a: NS, on: 1, deps: ['RpcSs'], desc: 'Provides three management services: Catalog Database Service, which confirms the signatures of Windows files and allows new programs to be installed; Protected Root Service; and Automatic Root Certificate Update Service.' },
    { n: 'DcomLaunch', d: 'DCOM Server Process Launcher', t: 'Automatic', a: LS, on: 1, lock: 1, desc: 'The DCOMLAUNCH service launches COM and DCOM servers in response to object activation requests. If this service is stopped or disabled, programs using COM or DCOM will not function properly. It is strongly recommended that you have the DCOMLAUNCH service running.' },
    { n: 'Dhcp', d: 'DHCP Client', t: 'Automatic', a: LSV, on: 1, desc: 'Registers and updates IP addresses and DNS records for this computer. If this service is stopped, this computer will not receive dynamic IP addresses and DNS updates.' },
    { n: 'Dnscache', d: 'DNS Client', t: 'Automatic', a: NS, on: 1, desc: 'The DNS Client service (dnscache) caches Domain Name System (DNS) names and registers the full computer name for this computer. If the service is stopped, DNS names will continue to be resolved. However, the results of DNS name queries will not be cached and the computer\'s name will not be registered.' },
    { n: 'EventLog', d: 'Windows Event Log', t: 'Automatic', a: LSV, on: 1, lock: 1, desc: 'This service manages events and event logs. It supports logging events, querying events, subscribing to events, archiving event logs, and managing event metadata. Stopping this service may compromise security and reliability of the system.' },
    { n: 'gpsvc', d: 'Group Policy Client', t: 'Automatic', a: LS, on: 1, deps: ['RpcSs'], lock: 1, desc: 'The service is responsible for applying settings configured by administrators for the computer and users through the Group Policy component. If the service is disabled, the settings will not be applied and applications and components will not be manageable through Group Policy.' },
    { n: 'IntuneManagementExtension', d: 'Microsoft Intune Management Extension', t: 'Automatic', a: LS, on: 1, only: 'pc', desc: 'Microsoft Intune Management Extension. Installs the apps and runs the scripts that Intune assigns to this device.' },
    { n: 'LanmanServer', d: 'Server', t: 'Automatic', a: LS, on: 1, pause: 1, desc: 'Supports file, print, and named-pipe sharing over the network for this computer. If this service is stopped, these functions will be unavailable.' },
    { n: 'LanmanWorkstation', d: 'Workstation', t: 'Automatic', a: NS, on: 1, pause: 1, desc: 'Creates and maintains client network connections to remote servers using the SMB protocol. If this service is stopped, these connections will be unavailable.' },
    { n: 'mpssvc', d: 'Windows Defender Firewall', t: 'Automatic', a: LSV, on: 1, deps: ['BFE'], lock: 1, desc: 'Windows Defender Firewall helps protect your computer by preventing unauthorized users from gaining access to your computer through the Internet or a network.' },
    { n: 'Netlogon', d: 'Netlogon', t: 'Automatic', a: LS, on: 1, deps: ['LanmanWorkstation'], pause: 1, desc: 'Maintains a secure channel between this computer and the domain controller for authenticating users and services. If this service is stopped, the computer may not authenticate users and services and the domain controller cannot register DNS records.' },
    { n: 'Spooler', d: 'Print Spooler', t: 'Automatic', a: LS, on: 1, deps: ['RpcSs', 'HTTP'], desc: 'This service spools print jobs and handles interaction with the printer. If you turn off this service, you won\'t be able to print or see your printers.' },
    { n: 'RemoteRegistry', d: 'Remote Registry', t: 'Disabled', a: LSV, on: 0, deps: ['RpcSs'], desc: 'Enables remote users to modify registry settings on this computer. If this service is stopped, the registry can be modified only by users on this computer.' },
    { n: 'RpcEptMapper', d: 'RPC Endpoint Mapper', t: 'Automatic', a: NS, on: 1, lock: 1, desc: 'Resolves RPC interfaces identifiers to transport endpoints. If this service is stopped or disabled, programs using Remote Procedure Call (RPC) services will not function properly.' },
    { n: 'RpcSs', d: 'Remote Procedure Call (RPC)', t: 'Automatic', a: NS, on: 1, deps: ['DcomLaunch', 'RpcEptMapper'], lock: 1, desc: 'The RPCSS service is the Service Control Manager for COM and DCOM servers. It performs object activations requests, object exporter resolutions and distributed garbage collection for COM and DCOM servers. It is strongly recommended that you have the RPCSS service running.' },
    { n: 'Schedule', d: 'Task Scheduler', t: 'Automatic', a: LS, on: 1, deps: ['RpcSs'], lock: 1, desc: 'Enables a user to configure and schedule automated tasks on this computer. The service also hosts multiple Windows system-critical tasks.' },
    { n: 'SysMain', d: 'SysMain', t: 'Automatic', a: LS, on: 1, only: 'pc', desc: 'Maintains and improves system performance over time.' },
    { n: 'TermService', d: 'Remote Desktop Services', t: 'Manual', a: NS, on: 1, deps: ['RpcSs'], desc: 'Allows users to connect interactively to a remote computer. Remote Desktop and Remote Desktop Session Host Server depend on this service.' },
    { n: 'W32Time', d: 'Windows Time', t: 'Automatic', a: LSV, on: 1, desc: 'Maintains date and time synchronization on all clients and servers in the network. If this service is stopped, date and time synchronization will be unavailable.' },
    { n: 'WinDefend', d: 'Microsoft Defender Antivirus Service', t: 'Automatic', a: LS, on: 1, deps: ['RpcSs'], lock: 1, desc: 'Helps protect users from malware and other potentially unwanted software.' },
    { n: 'WinRM', d: 'Windows Remote Management (WS-Management)', t: 'Automatic', a: NS, on: 1, deps: ['RpcSs', 'HTTP'], desc: 'Windows Remote Management (WinRM) service implements the WS-Management protocol for remote management. The WinRM service listens on the network for WS-Management requests and processes them — it is what PowerShell remoting (Enter-PSSession) connects to.' },
    { n: 'WlanSvc', d: 'WLAN AutoConfig', t: 'Automatic', a: LS, on: 1, only: 'pc', desc: 'The WLANSVC service provides the logic required to configure, discover, connect to, and disconnect from a wireless local area network (WLAN). Stopping or disabling the WLANSVC service will make all WLAN adapters on your computer inaccessible from the Windows networking UI.' },
    { n: 'WSearch', d: 'Windows Search', t: 'Automatic (Delayed Start)', a: LS, on: 1, deps: ['RpcSs'], desc: 'Provides content indexing, property caching, and search results for files, e-mail, and other content.' },
    { n: 'wuauserv', d: 'Windows Update', t: 'Manual', a: LS, on: 0, deps: ['RpcSs'], desc: 'Enables the detection, download, and installation of updates for Windows and other programs. If this service is disabled, users of this computer will not be able to use Windows Update or its automatic updating feature.' },
    { n: 'DNS', d: 'DNS Server', t: 'Automatic', a: LS, on: 1, only: 'dc', desc: 'Enables DNS clients to resolve DNS names by answering DNS queries and dynamic DNS update requests. If this service is stopped, DNS updates will not occur.' },
    { n: 'NTDS', d: 'Active Directory Domain Services', t: 'Automatic', a: LS, on: 1, only: 'dc', lock: 1, desc: 'AD DS Domain Controller service. If this service is stopped, users will be unable to log on to the network.' },
    { n: 'DHCPServer', d: 'DHCP Server', t: 'Automatic', a: NS, on: 1, only: 'dc1', desc: 'Performs TCP/IP configuration for DHCP clients, including dynamic assignments of IP addresses, specification of the WINS and DNS servers, and connection-specific DNS names. If this service is stopped, the DHCP server will not perform TCP/IP configuration for clients.' }
  ];
  // Services that only exist where a server role or feature is installed (role = its name in Sim.SRV.CATALOG, server-core.js)
  SVC.push(
    { n: 'ADWS', d: 'Active Directory Web Services', t: 'Automatic', a: LS, on: 1, only: 'dc', desc: 'This service provides a Web Service interface to instances of the directory service (AD DS and AD LDS) that are running locally on this server. If this service is stopped or disabled, client applications, such as Active Directory PowerShell, will not be able to access or manage any directory service instances that are running locally on this server.' },
    { n: 'Kdc', d: 'Kerberos Key Distribution Center', t: 'Automatic', a: LS, on: 1, only: 'dc', desc: 'On domain controllers this service enables users to log on to the network using the Kerberos authentication protocol. If this service is stopped on a domain controller, users will be unable to log on to the network.' },
    { n: 'IsmServ', d: 'Intersite Messaging', t: 'Automatic', a: LS, on: 1, only: 'dc', desc: 'Enables messages to be exchanged between computers running Windows Server sites. If this service is stopped, messages will not be exchanged, nor will site routing information be calculated for other services.' },
    { n: 'DFSR', d: 'DFS Replication', t: 'Automatic', a: LS, on: 1, only: 'dc', desc: 'Enables you to synchronize folders on multiple servers across local or wide area network (WAN) network connections. On a domain controller this service replicates SYSVOL — the logon scripts and Group Policy files — to the other domain controllers.' },
    { n: 'Dfs', d: 'DFS Namespace', t: 'Automatic', a: LS, on: 1, role: 'FS-DFS-Namespace', desc: 'Enables you to group shared folders located on different servers into one or more logically structured namespaces. Each namespace appears to users as a single shared folder with a series of subfolders.' },
    { n: 'SrmSvc', d: 'File Server Resource Manager', t: 'Automatic', a: LS, on: 1, role: 'FS-Resource-Manager', desc: 'Provides services for quota and file screen management.' },
    { n: 'SrmReports', d: 'File Server Storage Reports Manager', t: 'Manual', a: LS, on: 0, role: 'FS-Resource-Manager', desc: 'Provides services for configuration, scheduling, and generation of storage reports.' },
    { n: 'wbengine', d: 'Block Level Backup Engine Service', t: 'Manual', a: LS, on: 0, role: 'Windows-Server-Backup', desc: 'The WBENGINE service is used by Windows Backup to perform backup and recovery operations. If this service is stopped by a user, it may cause the currently running backup or recovery operation to fail.' },
    { n: 'W3SVC', d: 'World Wide Web Publishing Service', t: 'Automatic', a: LS, on: 1, deps: ['WAS', 'HTTP'], role: 'Web-Server', desc: 'Provides Web connectivity and administration through the Internet Information Services Manager. If this service is stopped, every website on this server stops answering.' },
    { n: 'WAS', d: 'Windows Process Activation Service', t: 'Manual', a: LS, on: 1, deps: ['RpcSs'], role: 'Web-Server', desc: 'The Windows Process Activation Service (WAS) provides process activation, resource management and health management services for message-activated applications. It starts and watches the IIS application pools.' },
    { n: 'VSS', d: 'Volume Shadow Copy', t: 'Manual', a: LS, on: 0, deps: ['RpcSs'], only: 'srv', desc: 'Manages and implements Volume Shadow Copies used for backup and other purposes. If this service is stopped, shadow copies will be unavailable for backup and the backup may fail.' },
    { n: 'vds', d: 'Virtual Disk', t: 'Manual', a: LS, on: 0, deps: ['RpcSs'], only: 'srv', desc: 'Provides management services for disks, volumes, file systems, and storage arrays. Disk Management talks to this service.' },
    { n: 'TrustedInstaller', d: 'Windows Modules Installer', t: 'Manual', a: LS, on: 0, only: 'srv', desc: 'Enables installation, modification, and removal of Windows updates and optional components. If this service is disabled, install or uninstall of Windows updates might fail for this computer.' },
    { n: 'SessionEnv', d: 'Remote Desktop Configuration', t: 'Manual', a: LS, on: 1, deps: ['RpcSs', 'LanmanWorkstation'], only: 'srv', desc: 'Remote Desktop Configuration service (RDCS) is responsible for all Remote Desktop Services and Remote Desktop related configuration and session maintenance activities that require SYSTEM context.' });
  SVC.sort((a, b) => a.d.localeCompare(b.d));
  const svcBy = n => SVC.find(s => s.n === n);
  const svcList = c => SVC.filter(s => (!s.role || (S.srvHas && S.srvHas(c, s.role))) && (!s.only || (s.only === 'pc' ? !S.isServer(c) : s.only === 'srv' ? S.isServer(c) : s.only === 'dc' ? c.parent === 'dc' : c.id === 'c-dc01')));
  const svcO = (c, n) => S.pcx(c.id).svc[n] || {};
  const svcSet = (c, n, o) => { const p = S.pcx(c.id); p.svc[n] = Object.assign(p.svc[n] || {}, o); };
  const startOf = (c, s) => svcO(c, s.n).start || (s.n === 'RemoteRegistry' && S.isServer(c) ? 'Automatic' : s.t);
  // The Print Spooler's state IS the ticket fault flag, so every tool agrees about it.
  // Returns 'Running', 'Paused' or '' (the real console leaves the Status column empty for a stopped service).
  function stateOf(c, s) {
    if (s.n === 'Spooler') return c.issues.spooler ? '' : 'Running';
    const o = svcO(c, s.n);
    if (o.state != null) return o.state;
    if (s.n === 'BDESVC') return S.pcx(c.id).bitlocker ? 'Running' : '';
    if (s.n === 'RemoteRegistry') return S.isServer(c) ? 'Running' : '';
    return s.on ? 'Running' : '';
  }
  const SVCX = { Spooler: 'svc.row.spooler', Dnscache: 'svc.row.dns', Dhcp: 'svc.row.dhcp', wuauserv: 'svc.row.wu', WinRM: 'svc.row.winrm', W32Time: 'svc.row.time', Netlogon: 'svc.row.netlogon', gpsvc: 'svc.row.gp' };
  const svcX = s => SVCX[s.n] || (s.lock ? 'svc.row.critical' : 'svc.row');
  const dependents = (c, s) => svcList(c).filter(x => (x.deps || []).includes(s.n));
  // set(c, name, { state: 'Running' | '' }) — used by the other tools to stop or start a service
  S.svc = { state: (c, n) => { const s = svcBy(n); return s ? stateOf(c, s) || 'Stopped' : null; }, list: svcList, set: (c, n, o) => { if (n === 'Spooler' && o && 'state' in o) c.issues.spooler = !o.state; else svcSet(c, n, o); } };

  // What a start / stop really does, said in the Coach's words.
  const WHY = {
    Spooler: on => on ? '<p>The <b>Print Spooler</b> queues every print job and talks to the printers. It is running again, so the printers are back in the list and anything waiting in the queue will print.</p><p>If it stops again by itself, a corrupt job or a bad printer driver is crashing it — look in Event Viewer › System for Service Control Manager errors 7031 and 7034.</p>' : '<p>With the spooler stopped, this PC shows <b>no printers at all</b> and nothing can print. Stopping it on purpose is the first step of the classic fix: stop the spooler, delete the stuck files in <code>C:\\Windows\\System32\\spool\\PRINTERS</code>, start it again.</p>',
    Dnscache: on => on ? '<p>Starting the DNS Client begins with an <b>empty cache</b>, so the next lookup of every name asks the DNS server for a fresh answer — the same effect as <code>ipconfig /flushdns</code>.</p>' : '<p>Names still resolve with the DNS Client stopped, but every lookup goes to the DNS server and nothing is remembered.</p>',
    Dhcp: on => on ? '<p>When the DHCP Client starts it broadcasts for a DHCP server and asks for an address lease — the same as <code>ipconfig /renew</code>.</p>' : '<p>With the DHCP Client stopped the PC keeps its current address only until the lease runs out, and it stops registering its name in DNS.</p>',
    wuauserv: on => on ? '<p>Windows Update is a <b>trigger-start</b> service: it normally starts itself when it has something to check or install and stops again afterwards, so "Stopped" is its healthy resting state.</p>' : '<p>Stopping Windows Update (then clearing <code>C:\\Windows\\SoftwareDistribution</code> and starting it again) is the standard fix for updates stuck at "Downloading 0%".</p>',
    WinRM: on => on ? '<p>WinRM is listening again on TCP 5985, so PowerShell remoting to this PC works.</p>' : '<p>Nothing is listening for remote management now: <code>Enter-PSSession</code> and <code>Invoke-Command</code> against this PC will fail until WinRM is started.</p>',
    W32Time: on => on ? '<p>The PC is synchronising its clock with the domain again. Kerberos refuses sign-ins when the clock is more than 5 minutes out.</p>' : '<p>The clock will now slowly drift. Once it is more than 5 minutes away from the domain controller\'s time, domain sign-ins start failing.</p>'
  };

  // Change a service's state and write the event Windows would log (System log, Service Control Manager 7036).
  function setSvc(c, s, state) {
    const was = stateOf(c, s), on = state === 'Running';
    if (s.n === 'Spooler') c.issues.spooler = !on; else svcSet(c, s.n, { state: on ? 'Running' : state });
    if (on && !was) {                       // a fresh start, not a resume
      if (s.n === 'Dnscache') c.issues.dns = false;
      if (s.n === 'Dhcp' && (!S.dhcpUp || S.dhcpUp(c))) c.issues.dhcp = false;   // only if a DHCP server answers
    }
    logEvent(c, { log: 'System', lvl: 'Information', src: 'Service Control Manager', id: 7036, cat: 'None', msg: `The ${s.d} service entered the ${on ? 'running' : state === 'Paused' ? 'paused' : 'stopped'} state.`, x: 'ev.id.7036' });
  }

  const sui = { sel: null, sort: 'd', dir: 1, tab: 'ext', host: null };
  const onWhat = () => S.host('services').id === S.MYPC ? 'Local Computer' : S.host('services').name;
  const GEAR = sv16('<circle cx="8" cy="8" r="4.2" fill="none" stroke="#6b7a90" stroke-width="3" stroke-dasharray="2.2 1.1"/><circle cx="8" cy="8" r="3.2" fill="#9aa8bc"/><circle cx="8" cy="8" r="1.4" fill="#fff"/>');
  const GLYPH = {
    start: sv16('<path d="M5 3.5v9l7-4.5z" fill="#222"/>'), stop: sv16('<rect x="4" y="4" width="8" height="8" fill="#222"/>'),
    pause: sv16('<rect x="4" y="3.5" width="3" height="9" fill="#222"/><rect x="9" y="3.5" width="3" height="9" fill="#222"/>'),
    restart: sv16('<rect x="3" y="3.5" width="2.6" height="9" fill="#222"/><path d="M7.5 3.5v9l6-4.5z" fill="#222"/>')
  };

  // The little "Service Control" box with the progress bar that appears while Windows waits for the service to answer.
  function progress(s, verb, done) {
    const m = S.modal({ title: 'Service Control', width: 400, body: `<div data-x="svc.progress"><p>Windows is attempting to ${verb} the following service on ${h(onWhat())}...</p><p style="margin:8px 0">${h(s.d)}</p><div class="svc-prog"><i></i></div></div>`, buttons: [{ label: 'Close' }] });
    setTimeout(() => { m.close(); done(); }, 850);
  }
  const generic = (s, on) => on ? `<p>The Service Control Manager launched <b>${h(s.d)}</b> (service name <code>${h(s.n)}</code>) and it reported that it is running.</p>` : `<p>The Service Control Manager told <b>${h(s.d)}</b> to shut down, and it did. It stays stopped until something starts it — you, a program that needs it, or the next restart if its startup type is Automatic.</p>`;

  function svcStart(c, s, after) {
    if (startOf(c, s) === 'Disabled') {
      S.explain('svc.err.1058', true);
      return S.alert('Services', `Windows could not start the ${h(s.d)} service on ${h(onWhat())}.<br><br>Error 1058: The service cannot be started, either because it is disabled or because it has no enabled devices associated with it.`, null, 'error');
    }
    progress(s, 'start', () => {
      const had = { dns: c.issues.dns, dhcp: c.issues.dhcp, spooler: c.issues.spooler };
      const need = (s.deps || []).map(svcBy).filter(d => d && svcList(c).includes(d) && !stateOf(c, d));   // Windows starts what it depends on first
      need.forEach(d => setSvc(c, d, 'Running'));
      setSvc(c, s, 'Running');
      S.did(`Started ${s.d} on ${c.name}`, (WHY[s.n] ? WHY[s.n](true) : generic(s, true)) +
        (need.length ? `<p>It depends on ${need.map(d => '<b>' + h(d.d) + '</b>').join(' and ')}, so Windows started ${need.length > 1 ? 'those' : 'that'} first.</p>` : '') +
        (s.n === 'Spooler' && had.spooler ? '<p><gl-i class=ok></gl-i> It was stopped on this PC — that is why the printers had disappeared.</p>' : '') +
        (s.n === 'Dnscache' && had.dns ? '<p><gl-i class=ok></gl-i> This PC was holding a <b>stale address</b> for the intranet in its cache. The cache is empty now, so the intranet opens again.</p>' : '') +
        (s.n === 'Dhcp' && had.dhcp ? `<p><gl-i class=ok></gl-i> This PC had no address from the network (it had given itself a 169.254.x.x one). It has now been leased <code>${h(c.ip)}</code>.</p>` : ''));
      S.commit(); if (after) after();
    });
  }
  // Stopping (or restarting) a service that others depend on: Windows lists them and asks first.
  function svcStop(c, s, after, restart) {
    const deps = dependents(c, s).filter(d => stateOf(c, d));
    const go = () => progress(s, restart ? 'stop' : 'stop', () => {
      deps.forEach(d => setSvc(c, d, ''));
      setSvc(c, s, '');
      if (restart) { const had = { dns: c.issues.dns, dhcp: c.issues.dhcp }; setSvc(c, s, 'Running'); deps.forEach(d => setSvc(c, d, 'Running'));
        S.did(`Restarted ${s.d} on ${c.name}`, `<p>A restart is a stop followed by a start: the service's process ends, everything it held in memory is thrown away, and a fresh copy starts.</p>` + (WHY[s.n] ? WHY[s.n](true) : '') + (s.n === 'Dnscache' && had.dns ? '<p><gl-i class=ok></gl-i> The stale intranet address this PC had cached is gone.</p>' : '') + (s.n === 'Dhcp' && had.dhcp ? `<p><gl-i class=ok></gl-i> The PC now has the address <code>${h(c.ip)}</code> from the DHCP server.</p>` : '') + (deps.length ? `<p>${deps.map(d => h(d.d)).join(', ')} depend${deps.length > 1 ? '' : 's'} on it and ${deps.length > 1 ? 'were' : 'was'} restarted too.</p>` : ''));
      } else S.did(`Stopped ${s.d} on ${c.name}`, (WHY[s.n] ? WHY[s.n](false) : generic(s, false)) + (deps.length ? `<p>These services need it, so Windows stopped them as well: ${deps.map(d => '<b>' + h(d.d) + '</b>').join(', ')}.</p>` : ''));
      S.commit(); if (after) after();
    });
    if (!deps.length) return go();
    S.modal({
      title: restart ? 'Restart Other Services' : 'Stop Other Services', width: 400, cls: 'msgbox',
      body: `<div class="msg" data-x="svc.f.dependents"><div class="msg-ico">${S.ic('warn', 32)}</div><div>When ${h(s.d)} ${restart ? 'restarts' : 'stops'}, these other services will also ${restart ? 'restart' : 'stop'}.<div class="svc-deps">${deps.map(d => GEAR + ' ' + h(d.d)).join('<br>')}</div>Do you want to ${restart ? 'restart' : 'stop'} these services?</div></div>`,
      buttons: [{ label: 'Yes', primary: true, onClick: go }, { label: 'No' }]
    });
  }
  function svcPause(c, s, resume) {
    setSvc(c, s, resume ? 'Running' : 'Paused');
    S.did(`${resume ? 'Resumed' : 'Paused'} ${s.d} on ${c.name}`, resume ? '<p>The service accepts new work again.</p>' : '<p>A paused service keeps running and finishes what it is already doing, but refuses <b>new</b> connections. Only a few services support it — Server, Workstation and Netlogon among them. It is a gentler way to take a server out of use than stopping it.</p>');
    S.commit();
  }
  const svcDo = (c, s, what, after) => what === 'start' ? svcStart(c, s, after) : what === 'stop' ? svcStop(c, s, after) : what === 'restart' ? svcStop(c, s, after, true) : svcPause(c, s, what === 'resume');
  // Which of the five actions make sense for a service right now
  const can = (c, s) => { const st = stateOf(c, s); return { start: !st, stop: !!st && !s.lock, pause: st === 'Running' && !!s.pause, resume: st === 'Paused', restart: st === 'Running' && !s.lock }; };

  function svcMenu(c, s) {
    const k = can(c, s);
    const five = [['start', 'Start', 'svc.m.start'], ['stop', 'Stop', 'svc.m.stop'], ['pause', 'Pause', 'svc.m.pause'], ['resume', 'Resume', 'svc.m.pause'], ['restart', 'Restart', 'svc.m.restart']].map(a => ({ label: a[1], x: a[2], disabled: !k[a[0]], onClick: () => svcDo(c, s, a[0]) }));
    return five.concat([{ sep: 1 }, { label: 'All Tasks', x: 'svc.m.alltasks', sub: five }, { sep: 1 }, { label: 'Refresh', onClick: () => S.render('services') }, { sep: 1 }, { label: 'Properties', bold: true, x: 'svc.m.props', onClick: () => svcProps(c, s) }, { sep: 1 }, { label: 'Help', onClick: () => S.explain(svcX(s), true) }]);
  }

  const exeOf = s => ({ Spooler: 'C:\\WINDOWS\\System32\\spoolsv.exe', WSearch: 'C:\\WINDOWS\\system32\\SearchIndexer.exe /Embedding', NTDS: 'C:\\Windows\\System32\\lsass.exe', DNS: 'C:\\Windows\\system32\\dns.exe', WinDefend: '"C:\\ProgramData\\Microsoft\\Windows Defender\\Platform\\4.18.24090.11-0\\MsMpEng.exe"', ClickToRunSvc: '"C:\\Program Files\\Common Files\\Microsoft Shared\\ClickToRun\\OfficeClickToRun.exe" /service', IntuneManagementExtension: '"C:\\Program Files (x86)\\Microsoft Intune Management Extension\\Microsoft.Management.Services.IntuneWindowsAgent.exe"' }[s.n] || `C:\\WINDOWS\\system32\\svchost.exe -k ${s.a === LS ? 'netsvcs' : s.a === LSV ? 'LocalService' : 'NetworkService'} -p`);
  const FAIL = ['Take No Action', 'Restart the Service', 'Run a Program', 'Restart the Computer'];
  const recOf = (c, s) => svcO(c, s.n).rec || (s.n === 'Spooler' ? ['Restart the Service', 'Restart the Service', 'Take No Action'] : s.lock ? ['Restart the Service', 'Restart the Service', 'Restart the Service'] : ['Take No Action', 'Take No Action', 'Take No Action']);

  // Properties: nothing is saved until OK or Apply, except the Start / Stop buttons, which act at once (as in Windows).
  function svcProps(c, s) {
    const d = { start: startOf(c, s), rec: recOf(c, s).slice() };
    const apply = () => {
      const o = {}, bits = [];
      if (d.start !== startOf(c, s)) { o.start = d.start; bits.push(`<p>Startup type is now <b>${h(d.start)}</b>. ${d.start === 'Disabled' ? 'Nothing — not you, not another program, not a restart — can start this service until the type is changed back. A service that is running right now keeps running until it is stopped.' : d.start === 'Manual' ? 'It no longer starts with Windows; it starts only when a program or a person asks for it.' : d.start === 'Automatic' ? 'It starts by itself every time Windows boots.' : 'It starts by itself about two minutes after Windows has booted, so it does not slow down the sign-in screen.'}</p><p>Changing the startup type does <b>not</b> start or stop the service now.</p>`); }
      if (d.rec.join() !== recOf(c, s).join()) { o.rec = d.rec.slice(); bits.push(`<p>Recovery actions: first failure → <b>${h(d.rec[0])}</b>, second → <b>${h(d.rec[1])}</b>, later failures → <b>${h(d.rec[2])}</b>. This is what Windows does by itself the next time the service crashes.</p>`); }
      if (!bits.length) return;
      svcSet(c, s.n, o);
      S.did(`Changed ${s.d} settings on ${c.name}`, bits.join(''));
      S.commit();
    };
    const dn = n => n === 'HTTP' ? 'HTTP Service' : (svcBy(n) || { d: n }).d;
    const m = tabbed({
      title: `${s.d} Properties (${onWhat()})`, width: 420,
      tabs: [['general', 'General', 'svc.p.general'], ['logon', 'Log On', 'svc.p.logon'], ['recovery', 'Recovery', 'svc.p.recovery'], ['deps', 'Dependencies', 'svc.p.deps']],
      buttons: [{ label: 'OK', primary: true, onClick: apply }, { label: 'Cancel' }, { label: 'Apply', x: 'svc.apply', onClick: () => { apply(); return false; } }],
      pane(tab) {
        const k = can(c, s), st = stateOf(c, s) || 'Stopped';
        if (tab === 'general') return `<div class="frm svc-p">
          <div class="adm-kv" data-x="svc.f.name"><span>Service name:</span><b>${h(s.n)}</b></div>
          <div class="adm-kv" data-x="svc.f.display"><span>Display name:</span><input type="text" value="${h(s.d)}" disabled></div>
          <div class="adm-kv" data-x="svc.col.desc"><span>Description:</span><textarea rows="3" disabled>${h(s.desc)}</textarea></div>
          <div data-x="svc.f.path">Path to executable:<br><span class="svc-path">${h(exeOf(s))}</span></div>
          <div class="adm-kv" data-x="svc.f.starttype"><span>Startup type:</span><select id="sp-start">${['Automatic (Delayed Start)', 'Automatic', 'Manual', 'Disabled'].map(t => `<option ${t === d.start ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
          <hr>
          <div class="adm-kv" data-x="svc.f.state"><span>Service status:</span><b>${st}</b></div>
          <div class="btnrow svc-btns">${[['start', 'Start', 'svc.m.start'], ['stop', 'Stop', 'svc.m.stop'], ['pause', 'Pause', 'svc.m.pause'], ['resume', 'Resume', 'svc.m.pause']].map(b => `<button class="btn" data-do="${b[0]}" data-x="${b[2]}" ${k[b[0]] ? '' : 'disabled'}>${b[1]}</button>`).join('')}</div>
          <p class="note">You can specify the start parameters that apply when you start the service from here.</p>
          <div class="adm-kv" data-x="svc.f.params"><span>Start parameters:</span><input type="text" disabled></div></div>`;
        if (tab === 'logon') return `<div class="frm" data-x="svc.f.logonas"><p>Log on as:</p>
          <label class="ck"><input type="radio" disabled ${s.a === LS ? 'checked' : ''}><span>Local System account</span></label>
          <label class="ck" style="padding-left:22px"><input type="checkbox" disabled><span>Allow service to interact with desktop</span></label>
          <label class="ck"><input type="radio" disabled ${s.a === LS ? '' : 'checked'}><span>This account:</span></label>
          <div class="adm-kv"><span></span><input type="text" value="${s.a === LS ? '' : 'NT AUTHORITY\\' + s.a.replace(' ', '')}" disabled></div>
          <div class="adm-kv"><span>Password:</span><input type="password" value="${s.a === LS ? '' : '••••••••••••'}" disabled></div>
          <div class="adm-kv"><span>Confirm password:</span><input type="password" value="${s.a === LS ? '' : '••••••••••••'}" disabled></div>
          <p class="simtip">Built-in Windows services keep the account Microsoft gave them. The Coach explains when you would put a <b>service account</b> such as svc-backup here.</p></div>`;
        if (tab === 'recovery') return `<div class="frm"><p class="note">Select the computer's response if this service fails.</p>
          ${['First failure:', 'Second failure:', 'Subsequent failures:'].map((l, i) => `<div class="adm-kv" data-x="svc.f.failure"><span>${l}</span><select data-rec="${i}">${FAIL.map(f => `<option ${f === d.rec[i] ? 'selected' : ''}>${f}</option>`).join('')}</select></div>`).join('')}
          <div class="adm-kv" data-x="svc.f.reset"><span>Reset fail count after:</span><span class="inline"><input type="text" value="1" disabled style="width:50px"> days</span></div>
          <div class="adm-kv" data-x="svc.f.reset"><span>Restart service after:</span><span class="inline"><input type="text" value="1" disabled style="width:50px"> minutes</span></div>
          <label class="ck"><input type="checkbox" disabled><span>Enable actions for stops with errors.</span></label></div>`;
        const mine = (s.deps || []), theirs = dependents(c, s);
        return `<div class="frm"><p class="note">Some services depend on other services, system drivers or load order groups. If a system component is stopped, or is not running properly, dependent services can be affected.</p>
          <div data-x="svc.f.depends">This service depends on the following system components:<div class="svc-depbox">${mine.map(n => `<div>${GEAR} ${h(dn(n))}</div>`).join('') || '<div class="muted">&lt;No Dependencies&gt;</div>'}</div></div>
          <div data-x="svc.f.dependents">The following system components depend on this service:<div class="svc-depbox">${theirs.map(x => `<div>${GEAR} ${h(x.d)}</div>`).join('') || '<div class="muted">&lt;No Dependencies&gt;</div>'}</div></div></div>`;
      },
      wire(m) {
        const sel = m.$('#sp-start'); if (sel) sel.onchange = () => { d.start = sel.value; };
        m.$$('[data-rec]').forEach(x => x.onchange = () => { d.rec[+x.dataset.rec] = x.value; });
        m.$$('[data-do]').forEach(b => b.onclick = () => svcDo(c, s, b.dataset.do, () => { if (m.root.isConnected) m.draw(); }));
      }
    });
    return m;
  }

  const svcFail = (c, why) => `Unable to open service control manager database on \\\\${h(c.name)}.<br><br>${why === 'trust' ? 'Error 5: Access is denied.' : 'Error 1722: The RPC server is unavailable.'}`;

  S.views.services = {
    render(root) {
      const c = S.host('services'), w = where('services');
      if (sui.host !== c.id) { sui.host = c.id; sui.sel = null; }
      const get = { d: s => s.d, desc: s => s.desc, st: s => stateOf(c, s), t: s => startOf(c, s), a: s => s.a }[sui.sort];
      const list = svcList(c).slice().sort((a, b) => String(get(a)).localeCompare(String(get(b))) * sui.dir || a.d.localeCompare(b.d));
      const sel = list.find(s => s.n === sui.sel), k = sel ? can(c, sel) : {};
      const tb = (act, ico, title, x, off) => `<button data-act="${act}" data-x="${x}" title="${title}" ${off ? 'disabled' : ''}>${ico}</button>`;
      const th = (id, label, x) => `<th data-act="sort" data-id="${id}" data-x="${x}">${label}${sui.sort === id ? `<i class="svc-arr">${sui.dir > 0 ? '▲' : '▼'}</i>` : ''}</th>`;
      const lnk = (act, word) => `<p><button class="lnk" data-act="x-${act}" data-x="svc.ext.link">${word}</button> the service</p>`;
      root.innerHTML = S.frame.win({
        icon: S.app('services', 16), title: 'Services', x: 'svc.window', body: `<div class="adm-wrap">${S.remoteBar('services')}
      <div class="mmc svc">
        <div class="mmc-menu"><button data-act="m-file" data-x="svc.menu.file">File</button><button data-act="m-action" data-x="svc.menu.action">Action</button><button data-act="m-view" data-x="svc.menu.view">View</button><button data-act="m-help" data-x="svc.menu.help">Help</button></div>
        <div class="mmc-tools">
          ${tb('nav', S.ic('back'), 'Back', 'svc.tb.nav', 1)}${tb('nav', S.ic('fwd'), 'Forward', 'svc.tb.nav', 1)}<span class="tsep"></span>
          ${tb('props', S.ic('props'), 'Properties', 'svc.tb.props', !sel)}${tb('refresh', S.ic('refresh'), 'Refresh', 'svc.tb.refresh')}${tb('export', S.ic('exportlist'), 'Export List', 'svc.tb.export')}${tb('help', S.ic('help'), 'Help', 'svc.menu.help')}<span class="tsep"></span>
          ${tb('start', GLYPH.start, 'Start Service', 'svc.tb.start', !k.start)}${tb('stop', GLYPH.stop, 'Stop Service', 'svc.tb.stop', !k.stop)}${tb('pause', GLYPH.pause, 'Pause Service', 'svc.tb.pause', !k.pause)}${tb('restart', GLYPH.restart, 'Restart Service', 'svc.tb.restart', !k.restart)}
        </div>
        <div class="mmc-main svc-main">
          <div class="mmc-tree"><div class="tn sel" data-x="svc.tree.root"><span class="tw"></span><span class="ti">${GEAR}</span>Services (${h(w)})</div></div>
          <div class="svc-right">
            <div class="svc-head">${GEAR} Services (${h(w)})</div>
            <div class="svc-body">
              ${sui.tab === 'ext' ? `<div class="svc-ext" data-x="svc.ext.panel" data-scroll="svcext">${sel ? `<h4>${h(sel.d)}</h4>${k.stop ? lnk('stop', 'Stop') : ''}${k.pause ? lnk('pause', 'Pause') : ''}${k.resume ? lnk('resume', 'Resume') : ''}${k.restart ? lnk('restart', 'Restart') : ''}${k.start ? lnk('start', 'Start') : ''}<p class="svc-dl">Description:</p><p>${h(sel.desc)}</p>` : '<p>Select an item to view its description.</p>'}</div>` : ''}
              <div class="mmc-list svc-list" data-scroll="svclist"><table><thead><tr>${th('d', 'Name', 'svc.col.name')}${th('desc', 'Description', 'svc.col.desc')}${th('st', 'Status', 'svc.col.status')}${th('t', 'Startup Type', 'svc.col.start')}${th('a', 'Log On As', 'svc.col.logon')}</tr></thead>
              <tbody>${list.map(s => `<tr data-id="${s.n}" class="${s.n === sui.sel ? 'sel' : ''}" data-x="${svcX(s)}"><td><span class="ti">${GEAR}</span>${h(s.d)}</td><td class="svc-d">${h(s.desc)}</td><td>${stateOf(c, s)}</td><td>${h(startOf(c, s))}</td><td>${h(s.a)}</td></tr>`).join('')}</tbody></table></div>
            </div>
            <div class="svc-tabs"><button class="${sui.tab === 'ext' ? 'on' : ''}" data-act="tab" data-id="ext" data-x="svc.tab.extended">Extended</button><button class="${sui.tab === 'std' ? 'on' : ''}" data-act="tab" data-id="std" data-x="svc.tab.standard">Standard</button></div>
          </div>
        </div>
        <div class="mmc-status" data-x="svc.status"><span>${h(c.id === S.MYPC ? 'Local Computer' : '\\\\' + c.name)}</span><span>${list.length} services · ${list.filter(s => stateOf(c, s) === 'Running').length} running</span><span>Tip: right-click a service for its actions · double-click for Properties</span></div>
      </div></div>` });

      const pick = tr => { sui.sel = tr.dataset.id; };
      root.onclick = e => {
        const a = e.target.closest('[data-act]'), tr = e.target.closest('tr[data-id]');
        if (a) return svcAct(a.dataset.act, a.dataset.id, e, a);
        if (tr && sui.sel !== tr.dataset.id) { pick(tr); S.render('services'); }
      };
      root.ondblclick = e => { const s = e.target.closest('.svc-list') && svcBy(sui.sel); if (s) svcProps(S.host('services'), s); };
      root.oncontextmenu = e => {
        const tr = e.target.closest('tr[data-id]');
        if (tr) { pick(tr); $$('.svc-list tr.sel', root).forEach(x => x.classList.remove('sel')); tr.classList.add('sel'); S.ctx(e, svcMenu(S.host('services'), svcBy(sui.sel))); }
        else if (e.target.closest('.mmc-tree')) S.ctx(e, rootMenu());
      };
    }
  };
  const rootMenu = () => [{ label: 'Connect to another computer…', x: 'svc.connect', onClick: () => connect('services', 'svc.connect', svcFail) }, { sep: 1 }, { label: 'Refresh', onClick: () => S.render('services') }, { label: 'Export List…', x: 'svc.tb.export', onClick: () => svcAct('export') }];
  function svcAct(name, id, e, el) {
    const c = S.host('services'), s = svcBy(sui.sel);
    if (name === 'sort') { if (sui.sort === id) sui.dir = -sui.dir; else { sui.sort = id; sui.dir = 1; } S.render('services'); }
    else if (name === 'tab') { sui.tab = id; S.render('services'); }
    else if (name === 'refresh') { S.render('services'); S.toast('Service list refreshed from ' + h(c.name) + '.', '', 'Services'); }
    else if (name === 'export') S.alert('Export List', 'Saves the list you are looking at as a text or CSV file — handy for comparing the services of a broken PC with a working one.<br><br>Nothing is written to disk in the simulator.');
    else if (name === 'help') S.explain('svc.window', true);
    else if (name === 'props') { if (s) svcProps(c, s); }
    else if (['start', 'stop', 'pause', 'restart'].includes(name)) { if (s) svcDo(c, s, name); }
    else if (name.startsWith('x-')) { if (s) svcDo(c, s, name.slice(2)); }
    else if (name === 'm-file') S.ctx(e, [{ label: 'Options…', disabled: true }, { sep: 1 }, { label: 'Exit', onClick: () => S.closeWin('services') }], el);
    else if (name === 'm-action') S.ctx(e, rootMenu().concat(s ? [{ sep: 1 }].concat(svcMenu(c, s)) : []), el);
    else if (name === 'm-view') S.ctx(e, [{ label: 'Add/Remove Columns…', disabled: true }, { sep: 1 }, { label: 'Large Icons', disabled: true }, { label: 'Small Icons', disabled: true }, { label: 'List', disabled: true }, { label: 'Detail', checked: true, disabled: true }, { sep: 1 }, { label: 'Customize…', disabled: true }], el);
    else if (name === 'm-help') S.ctx(e, [{ label: 'Help Topics', onClick: () => S.explain('svc.window', true) }, { sep: 1 }, { label: 'About Services…', onClick: () => S.alert('About Services', `<b>Services</b><br>Simulated console · IT Support Simulator<br><br>Connected to: ${h(c.name)}<br>${h(c.os)}`) }], el);
  }

  // ===========================================================================
  // 2. EVENT VIEWER
  // ===========================================================================
  // Nothing here is a canned list: the events are written from the state of the PC
  // you are looking at, so the logs tell the truth. A stopped spooler has crash
  // events, a locked-out user has failed sign-ins on the domain controller, and
  // when a fault is fixed the newest events show the recovery.
  const T0 = Date.now();                      // background events are timed back from when the simulator started
  const SEEDED = { 'c-lt003': 'dns', 'c-lt004': 'spooler', 'c-lt005': 'dhcp', 'c-lt006': 'gpo', 'c-lt007': 'trust' };   // the faults the company starts with
  const netHex = c => '0x' + S.macOf(c).replace(/-/g, '');
  const tabs = rows => rows.map(r => r.length ? '\t' + r[0] + ':\t' + (r[0].length < 14 ? '\t' : '') + r[1] : '').join('\n');
  const RECOVER = {
    spoolerOff: () => ({ log: 'System', lvl: 'Information', src: 'Service Control Manager', id: 7036, cat: 'None', msg: 'The Print Spooler service entered the stopped state.', x: 'ev.id.7036' }),
    spoolerOn: () => ({ log: 'System', lvl: 'Information', src: 'Service Control Manager', id: 7036, cat: 'None', msg: 'The Print Spooler service entered the running state.', x: 'ev.id.7036' }),
    dhcpOff: c => ({ log: 'System', lvl: 'Warning', src: 'Dhcp-Client', id: 1007, cat: 'None', msg: `Your computer has automatically configured the IP address for the Network Card with network address ${netHex(c)}. The IP address being used is 169.254.41.77.`, x: 'ev.id.dhcp' }),
    dhcpOn: c => ({ log: 'System', lvl: 'Information', src: 'NetworkProfile', id: 10000, cat: 'None', msg: `Network Connected\n\n\tName: ${S.DOMAIN}\n\tDesc: ${S.DOMAIN}\n\tType: Managed\n\tState: Connected\n\tCategory: Domain Authenticated\n\n(The DHCP server 10.10.0.10 leased this computer the address ${c.ip}.)`, x: 'ev.id.dhcp' }),
    gpoOn: () => ({ log: 'System', lvl: 'Information', src: 'GroupPolicy (Microsoft-Windows-GroupPolicy)', id: 1502, cat: 'None', msg: 'The Group Policy settings for the computer were processed successfully. New settings from 4 Group Policy objects were detected and applied.', x: 'ev.id.gp' }),
    trustOn: c => ({ log: 'System', lvl: 'Information', src: 'Time-Service', id: 37, cat: 'None', msg: `The time provider NtpClient is currently receiving valid time data from BW-DC01.${S.DOMAIN} (ntp.d|0.0.0.0:123->10.10.0.10:123).\n\n(This computer can talk to the domain controller again: its secure channel has been repaired.)`, x: 'ev.id.netlogon' })
  };
  // Notice when one of a PC's faults has changed since Event Viewer last looked, and log what Windows would have logged.
  function track(c) {
    const x = evx(c), f = { spooler: !!c.issues.spooler, dns: !!c.issues.dns, dhcp: !!c.issues.dhcp, gpo: !!c.issues.gpo, trust: !!c.trustBroken };
    if (!x.orig) { x.orig = Object.assign({}, f); if (SEEDED[c.id]) x.orig[SEEDED[c.id]] = true; x.seen = Object.assign({}, x.orig); x.since = x.since || {}; }
    Object.keys(f).forEach(k => {
      if (x.seen[k] === f[k]) return;
      x.seen[k] = f[k]; x.since[k] = Date.now();
      const just = x.extra[0] && Date.now() - x.extra[0].at < 4000 && /Print Spooler/.test(x.extra[0].msg);   // the Services console has already logged it
      const r = RECOVER[k + (f[k] ? 'Off' : 'On')];
      if (r && !(k === 'spooler' && just)) logEvent(c, r(c));
    });
    return x;
  }

  function eventsOf(c) {
    const x = track(c), p = S.pcx(c.id), u = S.obj(c.user), srv = S.isServer(c), dc = c.parent === 'dc', out = [];
    const acct = u ? S.NETBIOS + '\\' + u.sam : '';
    // E(log, level, source, id, task category, minutes ago, message, {x: coach key, user})
    const E = (log, lvl, src, id, cat, ago, msg, o) => out.push(Object.assign({ log, lvl, src, id, cat, at: T0 - ago * MIN, msg }, o));
    const boot = srv ? 23 * 1440 + 95 : p.restart ? 9 * 1440 + 210 : 312;
    const SCM = 'Service Control Manager', GP = 'GroupPolicy (Microsoft-Windows-GroupPolicy)', WU = 'WindowsUpdateClient', SEC = 'Microsoft Windows security auditing.';
    const orig = x.orig, now = { spooler: c.issues.spooler, dns: c.issues.dns, dhcp: c.issues.dhcp, gpo: c.issues.gpo, trust: c.trustBroken };

    // ---- System: start-up and the normal background chatter of a healthy PC
    E('System', 'Information', 'Kernel-General', 12, '(1)', boot, `The operating system started at system time ${new Date(T0 - boot * MIN).toISOString()}.`);
    E('System', 'Information', 'EventLog', 6009, 'None', boot - .1, `Microsoft (R) Windows (R) 10.00. ${S.osBuild(c).split('.')[2]} Multiprocessor Free.`);
    E('System', 'Information', 'EventLog', 6005, 'None', boot - .1, 'The Event log service was started.');
    E('System', 'Information', 'Time-Service', 37, 'None', boot - 4, `The time provider NtpClient is currently receiving valid time data from BW-DC01.${S.DOMAIN} (ntp.d|0.0.0.0:123->10.10.0.10:123).`);
    if (u) E('System', 'Information', 'Winlogon', 7001, '(1101)', boot - 3, 'User Logon Notification for Customer Experience Improvement Program', { user: acct });
    [[171, 'Windows Update', 'running'], [169, 'Background Intelligent Transfer Service', 'running'], [158, 'Windows Update', 'stopped'], [44, 'Windows Update', 'running'], [31, 'Windows Update', 'stopped']].forEach(r => E('System', 'Information', SCM, 7036, 'None', r[0], `The ${r[1]} service entered the ${r[2]} state.`, { x: 'ev.id.7036' }));
    E('System', 'Information', WU, 19, 'Windows Update Agent', 1500, 'Installation Successful: Windows successfully installed the following update: Security Intelligence Update for Microsoft Defender Antivirus - KB2267602 (Version 1.421.612.0) - Current Channel (Broad)', { x: 'ev.id.wu' });
    if (c.id === 'c-lt001') E('System', 'Critical', 'Kernel-Power', 41, '(63)', 3 * 1440 + 20, 'The system has rebooted without cleanly shutting down first. This error could be caused if the system stopped responding, crashed, or lost power unexpectedly.', { x: 'ev.lvl.critical' });
    if (p.updates === 'due') {
      E('System', 'Error', WU, 20, 'Windows Update Agent', 700, 'Installation Failure: Windows failed to install the following update with error 0x80070020: Cumulative Update for Windows 11 Version 23H2 for x64-based Systems (KB5051989).', { x: 'ev.id.wu' });
      E('Setup', 'Error', 'Servicing', 3, '(1)', 700, 'Package KB5051989 failed to be changed to the Installed state. Status: 0x80070020.', { x: 'ev.id.wu' });
    } else if (!srv) E('Setup', 'Information', 'Servicing', 2, '(1)', p.restart ? 380 : 2 * 1440, `Package KB5051989 was successfully changed to the ${p.restart ? 'Install Pending' : 'Installed'} state.`, { x: 'ev.id.wu' });
    if (p.restart) E('System', 'Information', WU, 21, 'Windows Update Agent', 375, 'Restart Required: To complete the installation of the following updates, the computer must be restarted. Until this computer has been restarted, Windows cannot search for or download new updates: Cumulative Update for Windows 11 Version 23H2 for x64-based Systems (KB5051989)', { x: 'ev.id.wu' });

    // ---- The faults. "orig" = the PC had it when the simulation started; "now" = it still has it.
    if (orig.spooler) {
      const drv = 'hpcpn160.dll';
      E('Application', 'Error', 'Application Error', 1000, '(100)', 100.2, `Faulting application name: spoolsv.exe, version: 10.0.22621.4249, time stamp: 0x6d4f2b11\nFaulting module name: ${drv}, version: 61.160.1.20062, time stamp: 0x5c8a1f06\nException code: 0xc0000005\nFault offset: 0x000000000004a2c1\nFaulting process id: 0xc54\nFaulting application path: C:\\WINDOWS\\System32\\spoolsv.exe\nFaulting module path: C:\\WINDOWS\\system32\\spool\\DRIVERS\\x64\\3\\${drv}`, { x: 'ev.id.1000' });
      [[100, 1, 'Restart the service'], [99.6, 2, 'Restart the service']].forEach(r => E('System', 'Error', SCM, 7031, 'None', r[0], `The Print Spooler service terminated unexpectedly.  It has done this ${r[1]} time(s).  The following corrective action will be taken in 5000 milliseconds: ${r[2]}.`, { x: 'ev.id.7031' }));
      E('System', 'Error', SCM, 7034, 'None', 99.2, 'The Print Spooler service terminated unexpectedly.  It has done this 3 time(s).', { x: 'ev.id.7031' });
      E('PrintService', 'Error', 'PrintService', 372, 'Printing a document', 100.3, `The document Print Document, owned by ${u ? u.sam : 'user'}, failed to print on printer BW-Floor2-HP. Try to print the document again, or restart the print spooler. \nData type: RAW. Size of the spool file in bytes: 4194304. Number of bytes printed: 0. Total number of pages in the document: 12. Number of pages printed: 0. Client computer: \\\\${c.name}. Win32 error code returned by the print processor: 6. The handle is invalid.`, { x: 'ev.id.7031', user: acct });
    }
    if (!srv && !orig.spooler) E('PrintService', 'Information', 'PrintService', 307, 'Printing a document', 1300, `Document 14, Print Document owned by ${u ? u.sam : 'amorgan'} on \\\\${c.name} was printed on BW-Floor1-HP through port 10.10.0.21.  Size in bytes: 211968. Pages printed: 2. No user action is required.`, { user: acct });
    if (orig.dns) [150, 96].concat(now.dns ? [23, 6] : []).forEach(a => E('System', 'Warning', 'DNS Client Events', 1014, '(1014)', a, `Name resolution for the name intranet.${S.DOMAIN} timed out after none of the configured DNS servers responded.`, { x: 'ev.id.1014' }));
    if (orig.dhcp) {
      E('System', 'Error', 'Dhcp-Client', 1002, 'None', 62, `The IP address lease ${c.ip} for the Network Card with network address ${netHex(c)} has been denied by the DHCP server 10.10.0.10 (The DHCP Server sent a DHCPNACK message).`, { x: 'ev.id.dhcp' });
      [61].concat(now.dhcp ? [21, 5] : []).forEach(a => E('System', 'Error', 'Dhcp-Client', 1001, 'None', a, `Your computer was not assigned an address from the network (by the DHCP Server) for the Network Card with network address ${netHex(c)}.  The following error occurred: 0x79. Your computer will continue to try and obtain an address on its own from the network address (DHCP) server.`, { x: 'ev.id.dhcp' }));
      E('System', 'Warning', 'Dhcp-Client', 1007, 'None', 60.5, RECOVER.dhcpOff(c).msg, { x: 'ev.id.dhcp' });
      E('System', 'Error', 'NETLOGON', 5719, 'None', 58, `This computer was not able to set up a secure session with a domain controller in domain ${S.NETBIOS} due to the following: \nWe can't sign you in with this credential because your domain isn't available. Make sure your device is connected to your organization's network and try again. \nThis may lead to authentication problems. Make sure that this computer is connected to the network. If the problem persists, please contact your domain administrator.`, { x: 'ev.id.netlogon' });
    }
    const gpFail = `The processing of Group Policy failed. Windows attempted to read the file \\\\${S.DOMAIN}\\SysVol\\${S.DOMAIN}\\Policies\\{6AC1786C-016F-11D2-945F-00C04fB984F9}\\gpt.ini from a domain controller and was not successful. Group Policy settings may not be applied until this event is resolved. This issue may be transient and could be caused by one or more of the following: \na) Name Resolution/Network Connectivity to the current domain controller. \nb) File Replication Service Latency (a file created on another domain controller has not replicated to the current domain controller). \nc) The Distributed File System (DFS) client has been disabled.`;
    if (orig.gpo) {
      [9 * 1440, 6 * 1440 + 90, 3 * 1440 + 40, 1440 + 15].concat(now.gpo ? [97] : []).forEach(a => { E('System', 'Error', GP, 1058, 'None', a, gpFail, { x: 'ev.id.gp' }); E('GroupPolicy', 'Error', 'GroupPolicy', 7017, 'None', a, 'The system calls to access specified file completed. \n\\\\' + S.DOMAIN + '\\SysVol\\' + S.DOMAIN + '\\Policies\\{6AC1786C-016F-11D2-945F-00C04fB984F9}\\gpt.ini \nThe call failed after 21060 milliseconds.', { x: 'ev.id.gp' }); });
    } else if (!dc) [85].forEach(a => { E('System', 'Information', GP, 1500, 'None', a, 'The Group Policy settings for the computer were processed successfully. There were no changes detected since the last successful processing of Group Policy.', { x: 'ev.id.gp' }); E('GroupPolicy', 'Information', 'GroupPolicy', 8004, 'None', a, `Completed periodic policy processing for computer ${S.NETBIOS}\\${c.name}$ in 2 seconds.`, { x: 'ev.id.gp' }); });
    if (u && !orig.gpo) E('GroupPolicy', 'Information', 'GroupPolicy', 8001, 'None', boot - 3.2, `Completed user logon policy processing for ${acct} in 3 seconds.`, { x: 'ev.id.gp', user: acct });
    if (orig.trust) {
      const m3210 = `This computer could not authenticate with \\\\BW-DC01.${S.DOMAIN}, a Windows domain controller for domain ${S.NETBIOS}, and therefore this computer might deny logon requests. This inability to authenticate might be caused by another computer on the same network using the same name or the password for this computer account is not recognized. If this message appears again, contact your system administrator.`;
      [14 * 1440, 6 * 1440, 1440 + 300].concat(now.trust ? [boot - 2, 40] : []).forEach(a => E('System', 'Error', 'NETLOGON', 3210, 'None', a, m3210, { x: 'ev.id.netlogon' }));
      if (now.trust) E('System', 'Error', GP, 1129, 'None', boot - 5, 'The processing of Group Policy failed because of lack of network connectivity to a domain controller. This may be a transient condition. A success message would be generated once the machine gets connected to the domain controller and Group Policy has successfully processed.', { x: 'ev.id.gp' });
    }

    // ---- Application
    E('Application', 'Information', 'Security-SPP', 16384, 'None', boot - 9, 'Successfully scheduled Software Protection service for re-start at ' + new Date(T0 + 5 * DAY).toISOString() + '. Reason: RulesEngine.');
    E('Application', 'Information', 'MsiInstaller', 1033, 'None', 2 * 1440 + 30, 'Windows Installer installed the product. Product Name: Microsoft Edge Update. Product Version: 1.3.195.43. Product Language: 1033. Manufacturer: Microsoft Corporation. Installation success or error status: 0.', { user: 'SYSTEM' });
    if (u) E('Application', 'Information', 'User Profile Service', 1531, 'None', boot - 3.5, 'The User Profile Service has started successfully.', { user: 'SYSTEM' });
    if (!srv) E('Application', 'Information', 'Desktop Window Manager', 9027, 'None', boot - 3, 'The Desktop Window Manager has registered the session port.');
    if (c.id === 'c-lt008') E('Application', 'Error', 'Application Hang', 1002, '(101)', 34, 'The program EXCEL.EXE version 16.0.17928.20156 stopped interacting with Windows and was closed. To see if more information about the problem is available, check the problem history in the Security and Maintenance control panel.\n Process ID: 3f8c\n Start Time: 01db2a41c7d5e0aa\n Termination Time: 60000\n Application Path: C:\\Program Files\\Microsoft Office\\root\\Office16\\EXCEL.EXE', { x: 'ev.id.1000' });

    // ---- Security: sign-ins on this PC
    const logon = (ok, ago, type, why) => E('Security', ok ? 'Audit Success' : 'Audit Failure', SEC, ok ? 4624 : 4625, 'Logon', ago, (ok ? 'An account was successfully logged on.' : 'An account failed to log on.') + '\n\nSubject:\n' + tabs([['Security ID', 'SYSTEM'], ['Account Name', c.name + '$'], ['Account Domain', S.NETBIOS]]) + `\n\nLogon Type:\t\t\t${type}\n\n` + (ok ? 'New Logon:\n' : 'Account For Which Logon Failed:\n') + tabs([['Account Name', u.sam], ['Account Domain', S.NETBIOS]]) + (ok ? '' : '\n\nFailure Information:\n' + tabs([['Failure Reason', why[0]], ['Status', why[1]], ['Sub Status', why[2]]])) + '\n\nNetwork Information:\n' + tabs([['Workstation Name', c.name], ['Source Network Address', '127.0.0.1']]), { x: ok ? 'ev.id.4624' : 'ev.id.4625' });
    if (u && !srv) {
      if (now.trust) logon(false, boot - 2, 2, ['An Error occured during Logon.', '0xC000018D', '0x0']);     // "trust relationship failed"
      else if (u.locked) { [9, 8.6, 8.1].forEach(a => logon(false, a + 50, 2, ['Unknown user name or bad password.', '0xC000006D', '0xC000006A'])); logon(false, 52, 2, ['Account locked out.', '0xC0000234', '0x0']); }
      else {
        logon(true, boot - 3, 2);
        E('Security', 'Audit Success', SEC, 4672, 'Special Logon', boot - 3, 'Special privileges assigned to new logon.\n\nSubject:\n' + tabs([['Account Name', 'SYSTEM'], ['Account Domain', 'NT AUTHORITY']]) + '\n\nPrivileges:\t\tSeTcbPrivilege\n\t\t\tSeBackupPrivilege\n\t\t\tSeDebugPrivilege');
        E('Security', 'Audit Success', SEC, 4800, 'Other Logon/Logoff Events', 131, 'The workstation was locked.\n\nSubject:\n' + tabs([['Account Name', u.sam], ['Account Domain', S.NETBIOS], ['Session ID', '1']]));
        E('Security', 'Audit Success', SEC, 4801, 'Other Logon/Logoff Events', 112, 'The workstation was unlocked.\n\nSubject:\n' + tabs([['Account Name', u.sam], ['Account Domain', S.NETBIOS], ['Session ID', '1']]));
        logon(true, 112, 7);
      }
      E('Security', 'Audit Success', SEC, 4634, 'Logoff', boot + 870, 'An account was logged off.\n\nSubject:\n' + tabs([['Account Name', u.sam], ['Account Domain', S.NETBIOS]]) + '\n\nLogon Type:\t\t\t2');
      E('RDP', 'Information', 'TerminalServices-LocalSessionManager', 21, 'None', boot - 3, `Remote Desktop Services: Session logon succeeded:\n\nUser: ${acct}\nSession ID: 1\nSource Network Address: LOCAL`, { user: 'SYSTEM' });
    }

    // ---- Security on a domain controller: the whole company's sign-ins are judged here
    if (dc) {
      const me = S.obj(S.ME), subj = 'Subject:\n' + tabs([['Account Name', me.sam], ['Account Domain', S.NETBIOS]]);
      S.all('user').forEach((v, i) => {
        const pc = S.all('computer').find(k => k.user === v.id), from = pc ? pc.name : v.first.toUpperCase() + '-IPHONE', ip = pc ? pc.ip : '10.10.30.' + (40 + i);
        if (v.locked) {
          [61, 60.4, 59.1, 57.8, 55].forEach(a => E('Security', 'Audit Failure', SEC, 4771, 'Kerberos Authentication Service', a, 'Kerberos pre-authentication failed.\n\nAccount Information:\n' + tabs([['Security ID', S.NETBIOS + '\\' + v.sam], ['Account Name', v.sam]]) + '\n\nNetwork Information:\n' + tabs([['Client Address', '::ffff:' + ip], ['Client Port', String(49670 + i)]]) + '\n\nAdditional Information:\n' + tabs([['Failure Code', '0x18'], ['Pre-Authentication Type', '2']]), { x: 'ev.id.4625' }));
          E('Security', 'Audit Success', SEC, 4740, 'User Account Management', 54.9, 'A user account was locked out.\n\nSubject:\n' + tabs([['Security ID', 'SYSTEM'], ['Account Name', c.name + '$'], ['Account Domain', S.NETBIOS]]) + '\n\nAccount That Was Locked Out:\n' + tabs([['Security ID', S.NETBIOS + '\\' + v.sam], ['Account Name', v.sam]]) + '\n\nAdditional Information:\n' + tabs([['Caller Computer Name', from]]), { x: 'ev.id.4740' });
        }
        const acted = (id, cat, ago, text) => E('Security', 'Audit Success', SEC, id, cat, ago, text + '\n\n' + subj + '\n\nTarget Account:\n' + tabs([['Account Name', v.sam], ['Account Domain', S.NETBIOS]]), { x: 'ev.id.audit' });
        if (v.pwdResets > 0) acted(4724, 'User Account Management', Math.max(1, (T0 - new Date(v.pwdLastSet || T0 - 4 * MIN).getTime()) / MIN), 'An attempt was made to reset an account\'s password.');
        if (!v.enabled && v.parent && v.parent.startsWith('bw-')) acted(4725, 'User Account Management', 12, 'A user account was disabled.');
        if (v.parent && T0 - new Date(v.created).getTime() < 2 * DAY) acted(4720, 'User Account Management', Math.max(2, (T0 - new Date(v.created).getTime()) / MIN), 'A user account was created.');
      });
      E('Security', 'Audit Success', SEC, 4768, 'Kerberos Authentication Service', 18, 'A Kerberos authentication ticket (TGT) was requested.\n\nAccount Information:\n' + tabs([['Account Name', me.sam], ['Supplied Realm Name', S.DOMAIN.toUpperCase()]]) + '\n\nNetwork Information:\n' + tabs([['Client Address', '::ffff:' + S.obj(S.MYPC).ip]]) + '\n\nAdditional Information:\n' + tabs([['Ticket Options', '0x40810010'], ['Result Code', '0x0'], ['Ticket Encryption Type', '0x12']]), { x: 'ev.id.4624' });
      E('Security', 'Audit Success', SEC, 4624, 'Logon', 2, 'An account was successfully logged on.\n\nLogon Type:\t\t\t3\n\nNew Logon:\n' + tabs([['Account Name', me.sam], ['Account Domain', S.NETBIOS]]) + '\n\nNetwork Information:\n' + tabs([['Workstation Name', 'BW-IT-01'], ['Source Network Address', S.obj(S.MYPC).ip]]), { x: 'ev.id.4624' });
    }

    // Everything the consoles logged while you worked, then drop what was cleared, newest first.
    x.extra.forEach(e => out.push(e));
    return out.filter(e => !(x.cleared[e.log] && e.at <= x.cleared[e.log])).sort((a, b) => b.at - a.at);
  }

  // The console: tree on the left, the events of the chosen log in the middle (list above, preview below), Actions on the right.
  const eui = { node: 'root', open: { winlogs: 1 }, sel: null, ptab: 'general', filter: null, host: null, noTree: false, noAct: false };
  // log id -> [label in the tree, full log name, Coach key]
  const ELOG = {
    admin: ['Administrative Events', 'Administrative Events', 'ev.tree.admin'],
    Application: ['Application', 'Application', 'ev.tree.app'], Security: ['Security', 'Security', 'ev.tree.sec'], Setup: ['Setup', 'Setup', 'ev.tree.setup'], System: ['System', 'System', 'ev.tree.sys'], Forwarded: ['Forwarded Events', 'ForwardedEvents', 'ev.tree.fwd'],
    GroupPolicy: ['GroupPolicy › Operational', 'Microsoft-Windows-GroupPolicy/Operational', 'ev.tree.gp'], PrintService: ['PrintService › Admin', 'Microsoft-Windows-PrintService/Admin', 'ev.tree.print'], RDP: ['TerminalServices-LocalSessionManager › Operational', 'Microsoft-Windows-TerminalServices-LocalSessionManager/Operational', 'ev.tree.rdp']
  };
  const ETREE = [
    { id: 'custom', label: 'Custom Views', x: 'ev.tree.custom', kids: ['admin'] },
    { id: 'winlogs', label: 'Windows Logs', x: 'ev.tree.winlogs', kids: ['Application', 'Security', 'Setup', 'System', 'Forwarded'] },
    { id: 'appsvc', label: 'Applications and Services Logs', x: 'ev.tree.appsvc', kids: [{ id: 'ms', label: 'Microsoft', x: 'ev.tree.appsvc', kids: [{ id: 'mswin', label: 'Windows', x: 'ev.tree.appsvc', kids: ['GroupPolicy', 'PrintService', 'RDP'] }] }] },
    { id: 'subs', label: 'Subscriptions', x: 'ev.tree.subs' }
  ];
  const efolder = (id, list) => { for (const n of list || ETREE) { if (typeof n === 'string') continue; if (n.id === id) return n; const f = n.kids && efolder(id, n.kids); if (f) return f; } return null; };
  const leaves = n => (n.kids || []).reduce((a, k) => a.concat(typeof k === 'string' ? [k] : leaves(k)), []);
  const LOGI = sv16('<rect x="2.5" y="1.5" width="11" height="13" rx="1" fill="#fff" stroke="#5f6b7a" stroke-width=".8"/><path d="M4.6 5h6.8M4.6 7.6h6.8M4.6 10.2h4.2" stroke="#3f7fd0" stroke-width="1"/><rect x="2.5" y="1.5" width="2" height="13" fill="#c9a227"/>');
  const LVI = {
    Critical: S.ic('error', 16), Warning: S.ic('warn', 16), Information: S.ic('info', 16), 'Audit Success': S.ic('key'),
    Error: sv16('<circle cx="8" cy="8" r="7" fill="#e03131"/><rect x="7.1" y="3.6" width="1.8" height="5.6" rx=".8" fill="#fff"/><circle cx="8" cy="11.6" r="1.1" fill="#fff"/>'),
    'Audit Failure': sv16('<rect x="3" y="7" width="10" height="7.4" rx="1" fill="#9aa3ae" stroke="#59616b" stroke-width=".6"/><path d="M5.2 7V5a2.8 2.8 0 015.6 0v2" fill="none" stroke="#59616b" stroke-width="1.3"/>')
  };
  const LVX = { Critical: 'ev.lvl.critical', Error: 'ev.lvl.error', Warning: 'ev.lvl.warning', Information: 'ev.lvl.info', 'Audit Success': 'ev.lvl.audit.ok', 'Audit Failure': 'ev.lvl.audit.fail' };
  const audit = e => e.lvl.startsWith('Audit');
  const baseLvl = e => audit(e) ? 'Information' : e.lvl;       // audit events are level "Information" with an Audit keyword
  const ekey = e => Math.round(e.at) + ':' + e.id + ':' + e.log;
  const ex = e => e.x || LVX[e.lvl];

  function elist(c) {
    const all = eventsOf(c), n = eui.node, f = eui.filter;
    let l = n === 'admin' ? all.filter(e => ['Critical', 'Error', 'Warning'].includes(e.lvl)) : all.filter(e => e.log === n);
    if (f) l = l.filter(e => (!Object.values(f.lv).some(Boolean) || f.lv[baseLvl(e)]) && (!f.inc.length || f.inc.some(r => e.id >= r[0] && e.id <= r[1])) && !f.exc.includes(e.id) &&
      (!f.src || e.src.toLowerCase().includes(f.src.toLowerCase())) && (!f.kw || (e.msg + ' ' + e.lvl + ' ' + e.cat).toLowerCase().includes(f.kw.toLowerCase())));
    return l;
  }
  const efields = (e, c) => [['Log Name:', ELOG[e.log][1], 'ev.f.logname'], ['Source:', e.src, 'ev.col.source'], ['Event ID:', e.id, 'ev.col.id'], ['Level:', baseLvl(e), 'ev.col.level'], ['User:', e.user || 'N/A', 'ev.f.user'], ['OpCode:', 'Info', 'ev.f.logname'],
    ['Logged:', stamp(e.at), 'ev.col.date'], ['Task Category:', e.cat, 'ev.col.cat'], ['Keywords:', audit(e) ? e.lvl : /Service Control|EventLog|NETLOGON|Dhcp|Application/.test(e.src) ? 'Classic' : '', 'ev.f.keywords'], ['Computer:', fq(c), 'ev.f.computer']];
  const egeneral = (e, c) => `<div class="ev-msg" data-x="${ex(e)}">${h(e.msg)}</div><div class="ev-props">${efields(e, c).map(f => `<div data-x="${f[2]}"><span>${f[0]}</span><b>${h(f[1])}</b></div>`).join('')}</div>`;
  function edetails(e, c) {
    const lv = { Critical: 1, Error: 2, Warning: 3, Information: 4 }[e.lvl] || 0, kv = e.msg.split('\n').filter(l => /:\t/.test(l)).map(l => '    ' + l.trim().replace(/:\t+/, '  ').replace(/\s+/g, ' ').replace(' ', '  '));
    return `<pre class="ev-xml" data-x="ev.prev.details">- System\n    Provider [ Name]  ${h(e.src)}\n    EventID  ${e.id}\n    Level  ${lv}\n    Task  0\n    Keywords  ${e.lvl === 'Audit Success' ? '0x8020000000000000' : e.lvl === 'Audit Failure' ? '0x8010000000000000' : '0x8080000000000000'}\n    TimeCreated [ SystemTime]  ${new Date(e.at).toISOString()}\n    EventRecordID  ${Math.abs(Math.round(e.at / 1000)) % 90000 + 10000}\n    Channel  ${h(ELOG[e.log][1])}\n    Computer  ${h(fq(c))}\n\n- EventData\n${h(kv.length ? kv.join('\n') : '    param1  ' + e.msg.split('\n')[0].slice(0, 110))}</pre>`;
  }

  function enode(n, depth) {
    const pad = `style="padding-left:${6 + depth * 16}px"`;
    if (typeof n === 'string') return `<div class="tn ${eui.node === n ? 'sel' : ''}" ${pad} data-act="node" data-id="${n}" data-x="${ELOG[n][2]}"><span class="tw"></span><span class="ti">${n === 'admin' ? S.ic('filter') : LOGI}</span>${ELOG[n][0]}</div>`;
    const open = eui.open[n.id];
    return `<div class="tn ${eui.node === n.id ? 'sel' : ''}" ${pad} data-act="node" data-id="${n.id}" data-x="${n.x}"><span class="tw ${open ? 'open' : ''}" data-act="tog" data-id="${n.id}">${n.kids ? (open ? '◢' : '▷') : ''}</span><span class="ti">${S.ic('folder')}</span>${n.label}</div>` + (open && n.kids ? n.kids.map(k => enode(k, depth + 1)).join('') : '');
  }

  // The page you see with the top of the tree selected: how many events of each kind, and how big each log is.
  function overview(c) {
    const all = eventsOf(c), now = Date.now(), n = (lv, ms) => all.filter(e => e.lvl === lv && now - e.at <= ms).length;
    return `<div class="ev-over" data-scroll="evover"><div class="ev-head"><b>Event Viewer (${h(where('eventvwr'))})</b></div>
      <div class="ev-sec" data-x="ev.sum"><h4>Overview and Summary</h4><p>To view events that have occurred on your computer, select the appropriate source, log or custom view node in the console tree. The Administrative Events custom view contains all the administrative events, regardless of source. An aggregate view of all the logs is shown below.</p></div>
      <div class="ev-sec" data-x="ev.sum"><h4>Summary of Administrative Events</h4><table class="ev-t"><thead><tr><th>Event Type</th><th>Last hour</th><th>24 hours</th><th>7 days</th></tr></thead><tbody>
        ${Object.keys(LVX).map(lv => `<tr data-x="${LVX[lv]}" ${audit({ lvl: lv }) || lv === 'Information' ? '' : 'data-act="node" data-id="admin"'}><td><span class="ti">${LVI[lv]}</span>${lv}</td><td>${n(lv, HOUR)}</td><td>${n(lv, DAY)}</td><td>${n(lv, 7 * DAY)}</td></tr>`).join('')}</tbody></table></div>
      <div class="ev-sec" data-x="ev.sum.logs"><h4>Log Summary</h4><table class="ev-t"><thead><tr><th>Log Name</th><th>Size (Current/Maximum)</th><th>Events</th><th>Enabled</th><th>Retention Policy</th></tr></thead><tbody>
        ${Object.keys(ELOG).filter(k => k !== 'admin').map(k => { const cnt = all.filter(e => e.log === k).length; return `<tr data-act="node" data-id="${k}" data-x="${ELOG[k][2]}"><td><span class="ti">${LOGI}</span>${ELOG[k][1]}</td><td>${k === 'Forwarded' ? '0 Bytes/20.00 MB' : (68 + cnt * 4) + ' KB/20.00 MB'}</td><td>${cnt}</td><td>Enabled</td><td>Overwrite events as needed (oldest events first)</td></tr>`; }).join('')}</tbody></table></div></div>`;
  }

  const ab = (act, label, x, off) => `<button data-act="${act}" data-x="${x}" ${off ? 'disabled' : ''}>${label}</button>`;
  function nodeActions(isLog) {
    const n = eui.node, noClear = n === 'admin' || n === 'Forwarded';
    return ab('open', 'Open Saved Log…', 'ev.a.open') + ab('custom', 'Create Custom View…', 'ev.a.custom') +
      (isLog ? ab('clear', 'Clear Log…', 'ev.a.clear', noClear) + ab('filter', 'Filter Current Log…', 'ev.a.filter') + (eui.filter ? ab('clearfilter', 'Clear Filter', 'ev.a.filter') : '') + ab('find', 'Find…', 'ev.a.find') + ab('save', 'Save All Events As…', 'ev.a.save') + ab('attach', 'Attach a Task To this Log…', 'ev.a.attach')
        : ab('connect', 'Connect to Another Computer…', 'ev.connect')) + ab('refresh', 'Refresh', 'ev.a.refresh') + ab('help', 'Help', 'ev.menu.help');
  }

  let shown = [];                                          // the events currently listed (for Find and the Properties arrows)
  S.views.eventvwr = {
    render(root) {
      const c = S.host('eventvwr'), w = where('eventvwr'), n = eui.node;
      if (eui.host !== c.id) { eui.host = c.id; eui.sel = null; eui.filter = null; }
      const isLog = !!ELOG[n], list = shown = isLog ? elist(c) : [], sel = list.find(e => ekey(e) === eui.sel) || null, fold = efolder(n);
      const sec = n === 'Security', f = eui.filter;
      const tb = (act, ico, title, x, off) => `<button data-act="${act}" data-x="${x}" title="${title}" ${off ? 'disabled' : ''}>${ico}</button>`;
      const middle = n === 'root' ? overview(c) : isLog ? `
          <div class="ev-head"><b>${h(ELOG[n][0])}</b> &nbsp; Number of events: ${list.length}${n === 'admin' ? ' &nbsp;(Critical, Error and Warning events from every log)' : ''}</div>
          ${f ? `<div class="ev-filt" data-x="ev.a.filter">${S.ic('filter')}<span>Filtered: Log: ${h(ELOG[n][1])}; ${h(f.text)}. Number of events: ${list.length}</span></div>` : ''}
          <div class="mmc-list ev-list" data-scroll="evlist"><table><thead><tr><th data-x="ev.col.level">${sec ? 'Keywords' : 'Level'}</th><th data-x="ev.col.date">Date and Time</th><th data-x="ev.col.source">Source</th><th data-x="ev.col.id">Event ID</th><th data-x="ev.col.cat">Task Category</th></tr></thead>
          <tbody>${list.map(e => `<tr data-id="${ekey(e)}" class="${ekey(e) === eui.sel ? 'sel' : ''}" data-x="${ex(e)}"><td><span class="ti">${LVI[e.lvl]}</span>${e.lvl}</td><td>${stamp(e.at)}</td><td>${h(e.src)}</td><td>${e.id}</td><td>${h(e.cat)}</td></tr>`).join('') || `<tr class="empty"><td colspan="5">${f ? 'No events match the filter.' : n === 'Forwarded' ? 'No events. Nothing is forwarded to this computer: no subscriptions are set up.' : 'There are no events in this log.'}</td></tr>`}</tbody></table></div>
          <div class="ev-prev" data-x="ev.prev">${sel ? `<div class="ev-ptitle">Event ${sel.id}, ${h(sel.src)}</div><div class="tabs"><button class="${eui.ptab === 'general' ? 'on' : ''}" data-act="ptab" data-id="general" data-x="ev.prev.general">General</button><button class="${eui.ptab === 'details' ? 'on' : ''}" data-act="ptab" data-id="details" data-x="ev.prev.details">Details</button></div><div class="ev-pbody" data-scroll="evprev">${eui.ptab === 'general' ? egeneral(sel, c) : edetails(sel, c)}</div>` : '<div class="ev-pnone">Select an event to see what it says. Double-click it to open it in its own window.</div>'}</div>`
        : n === 'subs' ? `<div class="ev-over"><div class="ev-head"><b>Subscriptions</b></div><div class="ev-sec" data-x="ev.tree.subs"><p>There are no subscriptions. A subscription makes this computer <b>collect</b> chosen events from other computers into Forwarded Events.</p></div></div>`
          : `<div class="ev-over"><div class="ev-head"><b>${h(fold.label)}</b></div><div class="ev-sec" data-x="${fold.x}"><table class="ev-t"><thead><tr><th>Name</th><th>Type</th><th>Number of Events</th></tr></thead><tbody>${leaves(fold).map(k => `<tr data-act="node" data-id="${k}" data-x="${ELOG[k][2]}"><td><span class="ti">${k === 'admin' ? S.ic('filter') : LOGI}</span>${ELOG[k][0]}</td><td>${k === 'admin' ? 'Custom view' : /Operational/.test(ELOG[k][1]) ? 'Operational' : 'Administrative'}</td><td>${(eui.node = k, elist(c).length)}</td></tr>`).join('')}</tbody></table></div></div>`;
      eui.node = n;                                        // (the folder page counted each child log by borrowing eui.node)
      root.innerHTML = S.frame.win({
        icon: S.app('eventvwr', 16), title: 'Event Viewer', x: 'ev.window', body: `<div class="adm-wrap">${S.remoteBar('eventvwr')}
      <div class="mmc ev">
        <div class="mmc-menu"><button data-act="m-file" data-x="ev.menu.file">File</button><button data-act="m-action" data-x="ev.menu.action">Action</button><button data-act="m-view" data-x="ev.menu.view">View</button><button data-act="m-help" data-x="ev.menu.help">Help</button></div>
        <div class="mmc-tools">${tb('nav', S.ic('back'), 'Back', 'ev.tb.nav', 1)}${tb('nav', S.ic('fwd'), 'Forward', 'ev.tb.nav', 1)}<span class="tsep"></span>${tb('showtree', S.ic('props'), 'Show/Hide Console Tree', 'ev.tb.pane')}${tb('help', S.ic('help'), 'Help', 'ev.menu.help')}${tb('showact', S.ic('exportlist'), 'Show/Hide Action Pane', 'ev.tb.pane')}</div>
        <div class="mmc-main ev-main${eui.noTree ? ' notree' : ''}${eui.noAct ? ' noact' : ''}">
          <div class="mmc-tree" data-scroll="evtree"><div class="tn ${n === 'root' ? 'sel' : ''}" data-act="node" data-id="root" data-x="ev.tree.root"><span class="tw"></span><span class="ti">${S.app('eventvwr', 16)}</span>Event Viewer (${h(w)})</div>${ETREE.map(t => enode(t, 1)).join('')}</div>
          <div class="ev-mid">${middle}</div>
          <div class="ev-actions" data-x="ev.a.pane" data-scroll="evact"><div class="ev-ah">Actions</div><div class="ev-at">${h(n === 'root' ? 'Event Viewer (' + w + ')' : isLog ? ELOG[n][0] : fold ? fold.label : '')}</div>${nodeActions(isLog)}
            ${sel ? `<div class="ev-at">Event ${sel.id}, ${h(sel.src)}</div>${ab('props', 'Event Properties', 'ev.a.props')}${ab('attach', 'Attach Task To This Event…', 'ev.a.attach')}${ab('copy', 'Copy', 'ev.a.copy')}${ab('save', 'Save Selected Events…', 'ev.a.save')}` : ''}</div>
        </div>
        <div class="mmc-status" data-x="ev.status"><span>${h(c.id === S.MYPC ? 'Local computer' : fq(c))}</span><span>${isLog ? list.length + ' event' + (list.length === 1 ? '' : 's') : ''}</span><span>Tip: Windows Logs › System is where most PC faults leave their trace</span></div>
      </div></div>` });

      root.onclick = e => {
        const a = e.target.closest('[data-act]'), tr = e.target.closest('.ev-list tr[data-id]');
        if (a) return evAct(a.dataset.act, a.dataset.id, e, a);
        if (tr && eui.sel !== tr.dataset.id) { eui.sel = tr.dataset.id; S.render('eventvwr'); }
      };
      root.ondblclick = e => { if (e.target.closest('.ev-list') && eui.sel) evAct('props'); };
      root.oncontextmenu = e => {
        const tr = e.target.closest('.ev-list tr[data-id]'), tn = e.target.closest('.tn[data-id]');
        if (tr) { eui.sel = tr.dataset.id; $$('.ev-list tr.sel', root).forEach(x => x.classList.remove('sel')); tr.classList.add('sel'); S.ctx(e, [{ label: 'Event Properties', bold: true, x: 'ev.a.props', onClick: () => evAct('props') }, { label: 'Attach Task To This Event…', x: 'ev.a.attach', onClick: () => evAct('attach') }, { label: 'Copy', x: 'ev.a.copy', onClick: () => evAct('copy') }, { label: 'Save Selected Events…', x: 'ev.a.save', onClick: () => evAct('save') }, { sep: 1 }, { label: 'Refresh', onClick: () => S.render('eventvwr') }]); }
        else if (tn) { evAct('node', tn.dataset.id); S.ctx(e, actionMenu()); }
      };
    }
  };
  // The Action menu (and a tree node's right-click menu) offers the same things as the Actions pane.
  function actionMenu() {
    const isLog = !!ELOG[eui.node], it = (label, act, x, off) => ({ label, x, disabled: off, onClick: () => evAct(act) });
    return [it('Open Saved Log…', 'open', 'ev.a.open'), it('Create Custom View…', 'custom', 'ev.a.custom'), it('Connect to Another Computer…', 'connect', 'ev.connect'), { sep: 1 }]
      .concat(isLog ? [it('Clear Log…', 'clear', 'ev.a.clear', eui.node === 'admin' || eui.node === 'Forwarded'), it('Filter Current Log…', 'filter', 'ev.a.filter'), it('Clear Filter', 'clearfilter', 'ev.a.filter', !eui.filter), it('Find…', 'find', 'ev.a.find'), it('Save All Events As…', 'save', 'ev.a.save'), it('Attach a Task To this Log…', 'attach', 'ev.a.attach'), { sep: 1 }] : [])
      .concat([it('Refresh', 'refresh', 'ev.a.refresh'), it('Help', 'help', 'ev.menu.help')]);
  }

  const evFail = (c, why) => why === 'trust' ? `Event Viewer cannot open the event log or custom view on computer '${h(c.name)}'.<br><br>Access is denied. (5)`
    : `Computer '${h(c.name)}' cannot be connected. Verify that the network path is correct, the computer is available on the network, and that the appropriate Windows Firewall rules are enabled on the target computer.<br><br>To enable the appropriate Windows Firewall rules on the remote computer, open the Windows Firewall with Advanced Security snap-in and enable the following inbound rules:<br>&nbsp;&nbsp;COM+ Network Access (DCOM-In)<br>&nbsp;&nbsp;All rules in the Remote Event Log Management group<br><br>The RPC server is unavailable. (1722)`;
  // Open every folder above a node, so jumping to a log from a summary table also shows it in the tree.
  const openTo = (id, list, trail) => (list || ETREE).some(n => typeof n === 'string' ? n === id && ((trail || []).forEach(t => eui.open[t] = 1), true) : n.id === id ? ((trail || []).concat(n.id).forEach(t => eui.open[t] = 1), true) : openTo(id, n.kids || [], (trail || []).concat(n.id)));

  function evAct(name, id, e, el) {
    const c = S.host('eventvwr'), sel = shown.find(x => ekey(x) === eui.sel), draw = () => S.render('eventvwr');
    const note = (title, html, x) => { S.explain(x, true); S.alert(title, html); };
    if (name === 'node') { if (eui.node !== id) { eui.node = id; eui.sel = null; eui.filter = null; } openTo(id); draw(); }
    else if (name === 'tog') { eui.open[id] = !eui.open[id]; draw(); }
    else if (name === 'ptab') { eui.ptab = id; draw(); }
    else if (name === 'showtree') { eui.noTree = !eui.noTree; draw(); }
    else if (name === 'showact') { eui.noAct = !eui.noAct; draw(); }
    else if (name === 'refresh') { draw(); S.toast('Events re-read from ' + h(c.name) + '.', '', 'Event Viewer'); }
    else if (name === 'help') S.explain('ev.window', true);
    else if (name === 'connect') connect('eventvwr', 'ev.connect', evFail);
    else if (name === 'open') note('Open Saved Log', 'Opens an <b>.evtx</b> file that was saved on another computer, so you can read a user\'s logs on your own PC.<br><br>There are no saved log files in the simulator.', 'ev.a.open');
    else if (name === 'custom') note('Create Custom View', 'A custom view is a saved filter across several logs — for example "every Error from Service Control Manager in the last 7 days".<br><br>The built-in <b>Administrative Events</b> view under Custom Views is one, and it is the only one in the simulator.', 'ev.a.custom');
    else if (name === 'save') note('Save Events', 'Saves the events as an <b>.evtx</b> file (or CSV / text) that you can attach to a ticket or send to a vendor.<br><br>Nothing is written to disk in the simulator.', 'ev.a.save');
    else if (name === 'attach') note('Create Basic Task Wizard', 'Creates a scheduled task that runs a program or script every time this event is logged — for example, email the service desk whenever event 4740 (account locked out) appears.<br><br>Not part of the simulator.', 'ev.a.attach');
    else if (name === 'clearfilter') { eui.filter = null; eui.sel = null; draw(); }
    else if (name === 'filter' || name === 'find' || name === 'clear') { if (ELOG[eui.node]) (name === 'filter' ? filterDlg : name === 'find' ? findDlg : clearLog)(c); }   // these three only make sense with a log open
    else if (name === 'props') eventProps(c);
    else if (name === 'copy') { if (sel) copyEvent(sel, c); }
    else if (name === 'm-file') S.ctx(e, [{ label: 'Options…', disabled: true }, { sep: 1 }, { label: 'Exit', onClick: () => S.closeWin('eventvwr') }], el);
    else if (name === 'm-action') S.ctx(e, actionMenu().concat(sel ? [{ sep: 1 }, { label: 'Event Properties', x: 'ev.a.props', onClick: () => evAct('props') }, { label: 'Copy', x: 'ev.a.copy', onClick: () => evAct('copy') }] : []), el);
    else if (name === 'm-view') S.ctx(e, [{ label: 'Show Analytic and Debug Logs', disabled: true }, { label: 'Preview Pane', checked: true, disabled: true }, { sep: 1 }, { label: 'Console Tree', checked: !eui.noTree, x: 'ev.tb.pane', onClick: () => evAct('showtree') }, { label: 'Action Pane', checked: !eui.noAct, x: 'ev.tb.pane', onClick: () => evAct('showact') }, { sep: 1 }, { label: 'Customize…', disabled: true }], el);
    else if (name === 'm-help') S.ctx(e, [{ label: 'Help Topics', onClick: () => S.explain('ev.window', true) }, { sep: 1 }, { label: 'About Event Viewer…', onClick: () => S.alert('About Event Viewer', `<b>Event Viewer</b><br>Simulated console · IT Support Simulator<br><br>Connected to: ${h(c.name)}`) }], el);
  }

  // Filter Current Log… — the levels, event IDs, source and keywords you want to see. Empty = everything.
  function filterDlg() {
    const f = eui.filter || { lv: {}, idText: '', src: '', kw: '' };
    const m = S.modal({
      title: 'Filter Current Log', width: 480,
      body: `<div class="frm ev-fd">
        <div class="adm-kv" data-x="ev.filter.logged"><span>Logged:</span><select disabled><option>Any time</option></select></div>
        <div class="adm-kv" data-x="ev.filter.levels"><span>Event level:</span><span class="ev-lv">${['Critical', 'Warning', 'Error', 'Information'].map(l => `<label class="ck"><input type="checkbox" data-lv="${l}" ${f.lv[l] ? 'checked' : ''}><span>${l}</span></label>`).join('')}<label class="ck"><input type="checkbox" disabled><span>Verbose</span></label></span></div>
        <div class="adm-kv"><span>Event logs:</span><input type="text" value="${h(ELOG[eui.node][1])}" disabled></div>
        <div class="adm-kv" data-x="ev.filter.source"><span>Event sources:</span><input type="text" id="ef-src" value="${h(f.src)}" placeholder="for example: Service Control Manager"></div>
        <p class="note">Includes/Excludes Event IDs: Enter ID numbers and/or ID ranges separated by commas. To exclude criteria, type a minus sign first. For example 1,3,5-99,-76</p>
        <div data-x="ev.filter.ids"><input type="text" id="ef-ids" value="${h(f.idText)}" placeholder="&lt;All Event IDs&gt;"></div>
        <div class="adm-kv" data-x="ev.filter.keywords" style="margin-top:8px"><span>Keywords:</span><input type="text" id="ef-kw" value="${h(f.kw)}" placeholder="a word from the event text"></div>
        <div class="adm-kv"><span>User:</span><input type="text" value="&lt;All Users&gt;" disabled></div>
        <div class="adm-kv"><span>Computer(s):</span><input type="text" value="&lt;All Computers&gt;" disabled></div></div>`,
      buttons: [{
        label: 'OK', primary: true, onClick: () => {
          const lv = {}, inc = [], exc = [], idText = m.$('#ef-ids').value.trim(), src = m.$('#ef-src').value.trim(), kw = m.$('#ef-kw').value.trim();
          m.$$('[data-lv]').forEach(b => lv[b.dataset.lv] = b.checked);
          for (const part of idText.split(',').map(s => s.trim()).filter(Boolean)) {
            const r = /^(-)?(\d+)(?:-(\d+))?$/.exec(part);
            if (!r) { S.alert('Event Viewer', 'The Event ID filter is not valid. Use numbers and ranges separated by commas, for example <b>4740,4771</b> or <b>7000-7045</b>.', null, 'error'); return false; }
            if (r[1]) exc.push(+r[2]); else inc.push([+r[2], +(r[3] || r[2])]);
          }
          const on = Object.keys(lv).filter(k => lv[k]);
          eui.filter = !on.length && !idText && !src && !kw ? null : { lv, idText, inc, exc, src, kw, text: [on.length ? 'Level: ' + on.join(', ') : '', idText ? 'Event ID: ' + idText : '', src ? 'Source: ' + src : '', kw ? 'Keywords: ' + kw : ''].filter(Boolean).join('; ') };
          eui.sel = null; S.render('eventvwr');
        }
      }, { label: 'Cancel' }, { label: 'Clear', onClick: () => { m.$$('[data-lv]').forEach(b => b.checked = false); ['#ef-ids', '#ef-src', '#ef-kw'].forEach(s => m.$(s).value = ''); return false; } }]
    });
  }
  function findDlg() {
    const m = S.modal({
      title: 'Find', width: 380, body: '<div class="frm" data-x="ev.a.find"><label>Find what:<input type="text" id="ev-find"></label></div>',
      buttons: [{
        label: 'Find Next', primary: true, onClick: () => {
          const q = m.$('#ev-find').value.trim().toLowerCase(), i = shown.findIndex(x => ekey(x) === eui.sel);
          if (!q) return false;
          const hit = shown.slice(i + 1).concat(shown.slice(0, i + 1)).find(x => (x.msg + ' ' + x.src + ' ' + x.id + ' ' + x.cat).toLowerCase().includes(q));
          if (!hit) { S.alert('Event Viewer', `Cannot find the string "${h(q)}" in this log.`); return false; }
          eui.sel = ekey(hit); S.render('eventvwr');
          const tr = document.querySelector('.ev-list tr.sel'); if (tr) tr.scrollIntoView({ block: 'nearest' });
          return false;
        }
      }, { label: 'Cancel' }]
    });
  }
  function clearLog(c) {
    const n = eui.node, name = ELOG[n][1], me = S.obj(S.ME).sam;
    const go = saved => {
      const x = evx(c), t = Date.now();
      x.cleared[n] = t;
      // Clearing a log is itself logged, and that one event cannot be removed: 1102 in Security, 104 in System.
      x.extra.unshift(n === 'Security' ? { at: t + 1, log: 'Security', lvl: 'Audit Success', src: 'Eventlog', id: 1102, cat: 'Log clear', msg: 'The audit log was cleared.\nSubject:\n' + tabs([['Security ID', S.NETBIOS + '\\' + me], ['Account Name', me], ['Domain Name', S.NETBIOS], ['Logon ID', '0x3E1A9F']]), x: 'ev.id.1102' }
        : { at: t + 1, log: 'System', lvl: 'Information', src: 'Eventlog', id: 104, cat: 'Log clear', msg: `The ${name} log file was cleared.`, user: S.NETBIOS + '\\' + me, x: 'ev.id.1102' });
      eui.sel = null;
      S.did(`Cleared the ${name} log on ${c.name}`, `<p>Every event in the log was deleted${saved ? ' after a copy was saved as an .evtx file' : ' — <b>without</b> saving a copy'}.</p><p>Windows always records who did it: ${n === 'Security' ? 'event <b>1102</b> "The audit log was cleared" is now the first entry of the Security log' : 'event <b>104</b> in the System log names the log and your account'}.</p><p>Clearing is useful just before you reproduce a fault, so only the new events are left. It also destroys evidence, which is why security teams alert on 1102.</p>`);
      S.commit();
    };
    S.modal({
      title: 'Event Viewer', width: 440, cls: 'msgbox', body: `<div class="msg" data-x="ev.a.clear"><div class="msg-ico">${S.ic('question', 32)}</div><div>You can save the contents of this log before clearing it.</div></div>`,
      buttons: [{ label: 'Save and Clear', onClick: () => go(true) }, { label: 'Clear', onClick: () => go(false) }, { label: 'Cancel', primary: true }]
    });
  }
  function copyEvent(e, c) {
    const text = efields(e, c).map(f => f[0].padEnd(15) + f[1]).join('\n') + '\nDescription:\n' + e.msg;
    try { if (navigator.clipboard) navigator.clipboard.writeText(text).catch(() => { }); } catch (err) { /* no clipboard in this browser */ }
    S.toast('Event copied to the clipboard as text — ready to paste into the ticket.', '', 'Event Viewer');
  }
  // Double-click an event: its own window, with arrows to walk up and down the log.
  function eventProps(c) {
    let i = shown.findIndex(x => ekey(x) === eui.sel), tab = 'general';
    if (i < 0) return;
    const m = S.modal({ title: 'Event Properties', width: 620, body: '', buttons: [{ label: 'Copy', x: 'ev.a.copy', onClick: () => { copyEvent(shown[i], c); return false; } }, { label: 'Close', primary: true }] });
    const draw = () => {
      const e = shown[i];
      m.$('.modal-title span').textContent = `Event Properties - Event ${e.id}, ${e.src}`;
      m.body.innerHTML = `<div class="ev-pd"><div class="ev-pdmain"><div class="tabs"><button class="${tab === 'general' ? 'on' : ''}" data-tab="general" data-x="ev.prev.general">General</button><button class="${tab === 'details' ? 'on' : ''}" data-tab="details" data-x="ev.prev.details">Details</button></div><div class="tabpane ev-pdpane">${tab === 'general' ? egeneral(e, c) : edetails(e, c)}</div></div>
        <div class="ev-pdnav" data-x="ev.a.step"><button class="btn" data-step="-1" title="Previous event (newer)" ${i <= 0 ? 'disabled' : ''}>▲</button><button class="btn" data-step="1" title="Next event (older)" ${i >= shown.length - 1 ? 'disabled' : ''}>▼</button></div></div>`;
      m.$$('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; draw(); });
      m.$$('[data-step]').forEach(b => b.onclick = () => { i += +b.dataset.step; eui.sel = ekey(shown[i]); S.render('eventvwr'); draw(); });
    };
    draw();
  }

  // ===========================================================================
  // 3. DEVICE MANAGER
  // ===========================================================================
  // Every piece of hardware Windows has found, grouped by type, with the driver
  // that runs it. A device that has a problem gets a yellow warning sign, a
  // disabled one a small down arrow, and its group opens by itself.
  const DCAT = [
    ['audio', 'Audio inputs and outputs', 'dm.cat.audio', 'spk'], ['bat', 'Batteries', 'dm.cat.bat', 'bat'], ['bt', 'Bluetooth', 'dm.cat.bt', 'bt'], ['cam', 'Cameras', 'dm.cat.cam', 'cam'], ['comp', 'Computer', 'dm.cat', 'pc'],
    ['disk', 'Disk drives', 'dm.cat.disk', 'disk'], ['gpu', 'Display adapters', 'dm.cat.display', 'mon'], ['fw', 'Firmware', 'dm.cat', 'chip'], ['hid', 'Human Interface Devices', 'dm.cat', 'mouse'], ['kbd', 'Keyboards', 'dm.cat', 'kbd'],
    ['mouse', 'Mice and other pointing devices', 'dm.cat', 'mouse'], ['mon', 'Monitors', 'dm.cat.display', 'mon'], ['net', 'Network adapters', 'dm.cat.net', 'net'], ['other', 'Other devices', 'dm.cat.other', 'q'], ['pq', 'Print queues', 'dm.cat.print', 'prn'],
    ['prn', 'Printers', 'dm.cat.print', 'prn'], ['cpu', 'Processors', 'dm.cat.cpu', 'chip'], ['sec', 'Security devices', 'dm.cat.sec', 'key'], ['sw', 'Software devices', 'dm.cat', 'chip'], ['snd', 'Sound, video and game controllers', 'dm.cat.audio', 'spk'],
    ['stor', 'Storage controllers', 'dm.cat.disk', 'disk'], ['sys', 'System devices', 'dm.cat.sys', 'pc'], ['usb', 'Universal Serial Bus controllers', 'dm.cat.usb', 'usb']
  ];
  const DI = {
    chip: '<rect x="3.5" y="3.5" width="9" height="9" rx="1" fill="#2e8b57" stroke="#1b5e3a" stroke-width=".6"/><path d="M5.5 3.5V1.8M8 3.5V1.8M10.5 3.5V1.8M5.5 14.2v-1.7M8 14.2v-1.7M10.5 14.2v-1.7M3.5 5.5H1.8M3.5 8H1.8M3.5 10.5H1.8M14.2 5.5h-1.7M14.2 8h-1.7M14.2 10.5h-1.7" stroke="#8d99a8" stroke-width=".9"/>',
    spk: '<path d="M2 6v4h2.6L8 13V3L4.6 6z" fill="#6b7a90" stroke="#3d4a5c" stroke-width=".5"/><path d="M10 5.6a3.4 3.4 0 010 4.8M11.8 3.8a6 6 0 010 8.4" fill="none" stroke="#3f7fd0" stroke-width="1.1" stroke-linecap="round"/>',
    bat: '<rect x="2" y="5" width="11" height="6.4" rx="1" fill="#fff" stroke="#3d4a5c" stroke-width=".8"/><rect x="13" y="6.8" width="1.6" height="2.8" fill="#3d4a5c"/><rect x="3.2" y="6.2" width="6.4" height="4" fill="#3aa655"/>',
    bt: '<rect x="3.5" y="1" width="9" height="14" rx="4.5" fill="#1a73d9"/><path d="M5.8 5.6 10 10l-2.2 2V4l2.2 2-4.2 4.4" fill="none" stroke="#fff" stroke-width="1"/>',
    cam: '<rect x="1.5" y="4.5" width="9.5" height="7" rx="1.2" fill="#5f6b7a" stroke="#3d4a5c" stroke-width=".5"/><path d="M11 7l3.5-2v6L11 9z" fill="#8d99a8" stroke="#3d4a5c" stroke-width=".5"/><circle cx="6.2" cy="8" r="2" fill="#bfe1ff"/>',
    pc: '<rect x="1.5" y="2" width="13" height="9" rx="1" fill="#dfe6ee" stroke="#5f6b7a" stroke-width=".7"/><rect x="3" y="3.4" width="10" height="6.2" fill="#2f86d6"/><path d="M6 11h4l.6 2.4H5.4z" fill="#8d99a8"/><rect x="4" y="13.4" width="8" height="1.1" fill="#5f6b7a"/>',
    mon: '<rect x="1.5" y="2.5" width="13" height="8.6" rx="1" fill="#3d4a5c"/><rect x="2.7" y="3.7" width="10.6" height="6.2" fill="#6fc3f7"/><rect x="6.4" y="11.1" width="3.2" height="2" fill="#8d99a8"/><rect x="4.4" y="13" width="7.2" height="1.1" fill="#5f6b7a"/>',
    disk: '<rect x="2" y="4" width="12" height="8" rx="1.2" fill="#c9d1db" stroke="#5f6b7a" stroke-width=".7"/><circle cx="11.4" cy="9.6" r=".9" fill="#3aa655"/><path d="M3.6 9.6h5" stroke="#5f6b7a" stroke-width=".9"/>',
    kbd: '<rect x="1" y="4.5" width="14" height="7" rx="1" fill="#e3e8ee" stroke="#5f6b7a" stroke-width=".7"/><path d="M3 6.6h10M3 8.2h10M4.6 9.9h6.8" stroke="#5f6b7a" stroke-width=".9" stroke-dasharray="1.2 .7"/>',
    mouse: '<rect x="4.5" y="2" width="7" height="12" rx="3.5" fill="#e3e8ee" stroke="#5f6b7a" stroke-width=".7"/><path d="M8 2v4.4M4.5 6.4h7" stroke="#5f6b7a" stroke-width=".7"/>',
    net: '<rect x="1.5" y="6" width="13" height="6" rx=".8" fill="#2e8b57" stroke="#1b5e3a" stroke-width=".6"/><rect x="3" y="3.2" width="5" height="3.4" fill="#c9d1db" stroke="#5f6b7a" stroke-width=".6"/><path d="M10 8h3M10 10h3" stroke="#e8c14a" stroke-width=".9"/>',
    q: '<rect x="2.5" y="1.5" width="11" height="13" rx="1" fill="#fff" stroke="#8d99a8" stroke-width=".8"/><text x="8" y="12" text-anchor="middle" font-size="10" font-weight="700" fill="#e0a526" font-family="Segoe UI,Arial">?</text>',
    prn: '<rect x="4" y="1.8" width="8" height="4" fill="#fff" stroke="#5f6b7a" stroke-width=".7"/><rect x="1.5" y="5.6" width="13" height="5.6" rx="1" fill="#c9d1db" stroke="#5f6b7a" stroke-width=".7"/><rect x="4" y="9.4" width="8" height="4.6" fill="#fff" stroke="#5f6b7a" stroke-width=".7"/><circle cx="12.4" cy="7.4" r=".7" fill="#3aa655"/>',
    key: '<circle cx="5" cy="11" r="3.2" fill="#f4c64f" stroke="#8a6410" stroke-width=".7"/><path d="M7.4 8.6 14 2M11.4 4.6l2 2M9.6 6.4l1.5 1.5" fill="none" stroke="#8a6410" stroke-width="1.5" stroke-linecap="round"/>',
    usb: '<path d="M8 1.5v10M8 1.5 6.4 3.6h3.2zM8 9 4.4 7.2V5.6M8 10.2l3.6-1.8V6.6" fill="none" stroke="#3d4a5c" stroke-width="1.1" stroke-linejoin="round"/><circle cx="8" cy="13" r="1.7" fill="#3d4a5c"/><rect x="10.7" y="5" width="1.8" height="1.8" fill="#3d4a5c"/><circle cx="4.4" cy="5.2" r="1" fill="#3d4a5c"/>'
  };
  const OV = {
    warn: '<path d="M4.8 7.6 9.4 15.4H.2z" fill="#fcd116" stroke="#8a6a00" stroke-width=".6" stroke-linejoin="round"/><path d="M4.8 10.2v2.6" stroke="#222" stroke-width="1.1"/><circle cx="4.8" cy="14" r=".6" fill="#222"/>',
    off: '<circle cx="4.4" cy="11.6" r="4" fill="#fff" stroke="#444" stroke-width=".7"/><path d="M4.4 9.4v4M2.6 11.8l1.8 1.9 1.8-1.9" fill="none" stroke="#222" stroke-width="1.1"/>'
  };
  const dicon = (name, ov, size) => `<svg class="ic" width="${size || 16}" height="${size || 16}" viewBox="0 0 16 16" aria-hidden="true">${DI[name] || DI.chip}${ov ? OV[ov] : ''}</svg>`;

  // The faults some PCs start with, so there is something real to find.
  const DEVDEF = { 'c-lt002': { cam: { off: true } } };                     // Daniel: "my camera does not work in Teams"
  const INTEL = { mfr: 'Intel Corporation', prov: 'Intel' }, SIGN = 'Microsoft Windows Hardware Compatibility Publisher';
  // [category, id, name, {mfr, prov, date, ver, hw, code, ghost, fixed (name once the driver is found), power, keep (cannot be disabled)}]
  function devAll(c) {
    const srv = S.isServer(c), lap = laptop(c), u = S.obj(c.user), L = [];
    const D = (cat, id, name, o) => L.push(Object.assign({ cat, id, name, mfr: 'Microsoft', prov: 'Microsoft', date: '21/06/2006', ver: S.osBuild(c) }, o));
    const noPrint = c.issues.spooler;                                       // no spooler, no printers: Windows cannot even list them
    if (srv) {
      D('comp', 'comp', 'ACPI x64-based PC', { keep: 1 }); D('disk', 'disk', 'Microsoft Virtual Disk', { keep: 1, hw: 'SCSI\\DiskMsft____Virtual_Disk____1.0_' });
      D('gpu', 'gpu', 'Microsoft Hyper-V Video', { hw: 'VMBUS\\{da0a7802-e377-4aac-8e77-0558eb1073f8}' }); D('kbd', 'kbd', 'Microsoft Hyper-V Virtual Keyboard'); D('mouse', 'mouse', 'Microsoft Hyper-V Virtual Mouse'); D('mon', 'mon', 'Generic Non-PnP Monitor');
      D('net', 'net.eth', 'Microsoft Hyper-V Network Adapter', { hw: 'VMBUS\\{f8615163-df3e-46c5-913f-f2d2f965ed0e}', power: 1 });
      [0, 1, 2, 3].forEach(i => D('cpu', 'cpu.' + i, 'Intel(R) Xeon(R) Silver 4314 CPU @ 2.40GHz', Object.assign({ keep: 1, hw: 'ACPI\\GenuineIntel_-_Intel64_Family_6_Model_106' }, INTEL)));
      D('stor', 'stor', 'Microsoft Hyper-V SCSI Controller', { keep: 1 }); D('sys', 'sys.vmbus', 'Microsoft Hyper-V Virtual Machine Bus', { keep: 1 }); D('sys', 'sys.gen', 'Microsoft Hyper-V Generation Counter'); D('sys', 'sys.hb', 'Microsoft Hyper-V Heartbeat'); D('sys', 'sys.time', 'Microsoft Hyper-V Time Synchronization');
      if (!noPrint) { D('pq', 'pq.pdf', 'Microsoft Print to PDF'); if (c.id === 'c-print01') { D('pq', 'pq.f1', 'BW-Floor1-HP'); D('pq', 'pq.f2', 'BW-Floor2-HP'); } D('pq', 'pq.root', 'Root Print Queue', { keep: 1 }); }
      D('sw', 'sw.dev', 'Microsoft Device Association Root Enumerator');
      return L;
    }
    D('audio', 'audio.mic', 'Microphone Array (Intel® Smart Sound Technology for Digital Microphones)', Object.assign({ date: '14/03/2024', ver: '10.29.0.9677' }, INTEL));
    D('audio', 'audio.spk', 'Speakers (Realtek(R) Audio)', { mfr: 'Realtek', prov: 'Realtek Semiconductor Corp.', date: '09/01/2024', ver: '6.0.9618.1' });
    if (lap) { D('bat', 'bat.ac', 'Microsoft AC Adapter'); D('bat', 'bat.batt', 'Microsoft ACPI-Compliant Control Method Battery'); D('bt', 'bt', 'Intel(R) Wireless Bluetooth(R)', Object.assign({ date: '22/04/2024', ver: '23.60.0.1', hw: 'USB\\VID_8087&PID_0033', power: 1 }, INTEL)); }
    D('cam', 'cam', lap ? 'Integrated Webcam' : 'Logitech BRIO', { mfr: lap ? 'Realtek' : 'Logitech', hw: lap ? 'USB\\VID_0C45&PID_6732&MI_00' : 'USB\\VID_046D&PID_085E&MI_00', ver: '10.0.22621.3672' });
    D('comp', 'comp', 'ACPI x64-based PC', { keep: 1 });
    D('disk', 'disk', lap ? 'NVMe KIOXIA KBG50ZNS512G' : 'NVMe Samsung PM9A1 512GB', { keep: 1, hw: 'SCSI\\DiskNVMe____' + (lap ? 'KBG50ZNS512G' : 'PM9A1_MZVL2512') });
    D('gpu', 'gpu', 'Intel(R) Iris(R) Xe Graphics', Object.assign({ date: '18/01/2024', ver: '31.0.101.5186', hw: 'PCI\\VEN_8086&DEV_A7A1&SUBSYS_0C051028' }, INTEL));
    D('fw', 'fw', 'Dell Inc. System Firmware', { mfr: 'Dell Inc.', prov: 'Dell Inc.', date: '12/08/2024', ver: '1.18.0', keep: 1 });
    D('hid', 'hid.cc', 'HID-compliant consumer control device'); if (lap) D('hid', 'hid.tp', 'HID-compliant touch pad'); D('hid', 'hid.usb', 'USB Input Device', { power: 1 });
    D('kbd', 'kbd', lap ? 'Standard PS/2 Keyboard' : 'HID Keyboard Device'); D('mouse', 'mouse', 'HID-compliant mouse'); if (lap) D('mouse', 'tpad', 'Dell Touchpad', { mfr: 'Dell Inc.', prov: 'Dell Inc.', date: '03/11/2023', ver: '10.3201.101.215' });
    D('mon', 'mon', lap ? 'Generic PnP Monitor' : 'Dell P2422H (DP)');
    D('net', 'net.eth', 'Intel(R) Ethernet Connection (16) I219-LM', Object.assign({ date: '05/12/2023', ver: '12.19.2.56', hw: 'PCI\\VEN_8086&DEV_1A1E&SUBSYS_0C051028', power: 1 }, INTEL));
    if (lap) D('net', 'net.wifi', 'Intel(R) Wi-Fi 6E AX211 160MHz', Object.assign({ date: '22/04/2024', ver: '23.60.1.2', hw: 'PCI\\VEN_8086&DEV_51F1&SUBSYS_00948086', power: 1 }, INTEL));
    D('net', 'net.wan', 'WAN Miniport (IKEv2)', { ghost: 1 }); if (lap) D('net', 'net.wfd', 'Microsoft Wi-Fi Direct Virtual Adapter', { ghost: 1 });
    if (c.id === 'c-lt001') D('other', 'unk', 'Unknown device', { code: 28, mfr: 'Unknown', prov: '', date: '', ver: '', hw: 'ACPI\\VEN_INTC&DEV_1041', fixed: 'Intel(R) Innovation Platform Framework Processor Participant', fixcat: 'sys' });
    if (!noPrint) {
      D('pq', 'pq.f1', 'BW-Floor1-HP on BW-PRINT01'); if (u && S.obj('g-print2') && S.obj('g-print2').members.includes(u.id)) D('pq', 'pq.f2', 'BW-Floor2-HP on BW-PRINT01');
      D('pq', 'pq.pdf', 'Microsoft Print to PDF'); D('pq', 'pq.one', 'OneNote (Desktop)'); D('pq', 'pq.root', 'Root Print Queue', { keep: 1 });
      D('prn', 'prn.f1', 'HP LaserJet Pro M404dn', { mfr: 'HP', prov: 'HP', date: '27/09/2023', ver: '61.160.1.20062', hw: 'WSDPRINT\\HPHP_LaserJet_Pro_M4E5B1' });
    }
    [0, 1, 2, 3].forEach(i => D('cpu', 'cpu.' + i, '13th Gen Intel(R) Core(TM) i5-1345U', Object.assign({ keep: 1, hw: 'ACPI\\GenuineIntel_-_Intel64_Family_6_Model_186' }, INTEL)));
    D('sec', 'tpm', 'Trusted Platform Module 2.0', { keep: 1, hw: 'ACPI\\MSFT0101' });
    D('sw', 'sw.dev', 'Microsoft Device Association Root Enumerator'); D('sw', 'sw.radio', 'Microsoft Radio Device Enumeration Bus');
    D('snd', 'snd.disp', 'Intel(R) Display Audio', Object.assign({ date: '18/01/2024', ver: '11.1.0.20' }, INTEL)); D('snd', 'snd.rtk', 'Realtek(R) Audio', { mfr: 'Realtek', prov: 'Realtek Semiconductor Corp.', date: '09/01/2024', ver: '6.0.9618.1', hw: 'INTELAUDIO\\FUNC_01&VEN_10EC&DEV_0236' });
    D('stor', 'stor', 'Standard NVM Express Controller', { keep: 1 });
    D('sys', 'sys.acpi', 'ACPI Fixed Feature Button', { keep: 1 }); D('sys', 'sys.hpet', 'High precision event timer', { keep: 1 }); D('sys', 'sys.me', 'Intel(R) Management Engine Interface #1', Object.assign({ date: '07/02/2024', ver: '2406.5.5.0' }, INTEL)); D('sys', 'sys.pci', 'PCI Express Root Complex', { keep: 1 });
    D('usb', 'usb.xhci', 'Intel(R) USB 3.20 eXtensible Host Controller - 1.20 (Microsoft)', { keep: 1 }); D('usb', 'usb.comp', 'USB Composite Device'); D('usb', 'usb.hub', 'USB Root Hub (USB 3.0)', { power: 1 });
    if (c.id === 'c-lt008') D('usb', 'usb43', 'Unknown USB Device (Device Descriptor Request Failed)', { code: 43, mfr: '(Standard USB Host Controller)', hw: 'USB\\DEVICE_DESCRIPTOR_FAILURE', fixed: 'USB Composite Device' });
    return L;
  }
  // st = the device's saved state: { off, gone, fixed, power, rolled }. Defaults first, then what was changed in Device Manager (p.dev).
  const dst = (c, id) => Object.assign({}, (DEVDEF[c.id] || {})[id], S.pcx(c.id).dev[id]);
  const devSet = (c, id, o) => { const p = S.pcx(c.id); p.dev[id] = Object.assign(dst(c, id), o); };
  // The devices as Device Manager lists them: uninstalled ones are left out, repaired ones show their proper name and place.
  function devs(c, hidden) {
    return devAll(c).map(d => { const st = dst(c, d.id); return Object.assign({}, d, { st }, st.fixed && d.fixed ? { name: d.fixed, cat: d.fixcat || d.cat, code: 0, mfr: d.cat === 'other' ? 'Intel Corporation' : d.mfr, prov: d.cat === 'other' ? 'Intel' : d.prov, date: d.date || '11/10/2023', ver: d.ver || '1.0.11404.39881' } : {}); })
      .filter(d => !d.st.gone && (hidden || !d.ghost));
  }
  const dcode = d => d.ghost ? 45 : d.st.off ? 22 : d.code || 0;
  const DEVX = { cam: 'dm.dev.cam', net: 'dm.dev.net', pq: 'dm.dev.pq', prn: 'dm.dev.pq', sec: 'dm.dev.tpm' };
  const devX = d => d.ghost ? 'dm.dev.hidden' : d.id === 'unk' && d.code ? 'dm.dev.unknown' : d.code ? 'dm.dev.warn' : d.st.off ? 'dm.dev.off' : DEVX[d.cat] || 'dm.dev';
  const dcat = id => DCAT.find(k => k[0] === id);
  // Sim.dev.off(c, 'cam') — true when that device cannot be used on computer c (disabled, uninstalled, or it does not exist there)
  S.dev = { off: (c, id) => { const d = devs(c).find(x => x.id === id); return !d || !!d.st.off || !!d.code; }, list: c => devs(c) };

  const dui = { open: {}, sel: null, hidden: false, host: null };
  const DM = 'Device Manager';
  // Over the network Device Manager can only LOOK, exactly as in real Windows. Hands-on (your PC, Quick Assist, at the desk) it can change things.
  const READONLY = 'Device Manager is running in read-only mode because you are running it on a remote computer. To uninstall devices or to change device properties or drivers, you must run Device Manager on the computer where you wish to make changes.';
  const ro = () => { if (handsOn('devmgmt')) return false; S.explain('dm.readonly', true); S.alert(DM, READONLY, null, 'warn'); return true; };
  const big = d => dicon(dcat(d.cat)[3], '', 32);

  // Update driver: the two-choice wizard, then a short search, then the verdict.
  function devUpdate(c, d) {
    if (ro()) return;
    const m = S.modal({ title: 'Update Drivers - ' + d.name, width: 520, body: '', buttons: [{ label: 'Cancel' }] });
    const search = how => {
      m.body.innerHTML = `<div class="dm-wiz"><h3>${how === 'auto' ? 'Searching online for drivers…' : 'Searching C:\\Drivers and subfolders for drivers…'}</h3><div class="svc-prog"><i></i></div></div>`;
      setTimeout(() => {
        if (!m.root.isConnected) return;
        const fresh = d.code === 28 && d.fixed && !d.st.fixed;
        m.body.innerHTML = fresh
          ? `<div class="dm-wiz" data-x="dm.upd.result"><h3>Windows has successfully updated your drivers</h3><p>Windows has finished installing the drivers for this device:</p><p class="dm-wizdev">${dicon('chip', '', 32)}<b>${h(d.fixed)}</b></p></div>`
          : `<div class="dm-wiz" data-x="dm.upd.result"><h3>The best drivers for your device are already installed</h3><p>Windows has determined that the best driver for this device is already installed. There may be better drivers on Windows Update or on the device manufacturer's website.</p><p class="dm-wizdev">${big(d)}<b>${h(d.name)}</b></p>${d.code === 43 ? '<p class="simtip">Code 43 is not a missing driver, so a driver search cannot fix it. Uninstall the device, then use <b>Scan for hardware changes</b> so Windows detects it afresh.</p>' : ''}</div>`;
        m.$('.modal-foot .btn').textContent = 'Close';
        if (fresh) {
          devSet(c, d.id, { fixed: true });
          S.did(`Installed a driver for the unknown device on ${c.name}`, `<p>Windows read the device's <b>hardware ID</b> (<code>${h(d.hw)}</code>), found a matching driver package and installed it. The device is now listed under System devices as <b>${h(d.fixed)}</b>.</p><p>An "Unknown device" is simply hardware Windows has no driver for — very common after a PC has been re-imaged. When the automatic search finds nothing, copy the hardware ID from the Details tab and look it up on the manufacturer's support site (for a Dell, the driver pack for that exact model).</p>`);
          S.commit();
        }
      }, 1000);
    };
    m.body.innerHTML = `<div class="dm-wiz"><h3>How do you want to search for drivers?</h3>
      <button class="dm-opt" data-how="auto" data-x="dm.upd.auto"><b>→ Search automatically for drivers</b><span>Windows will search your computer for the best available driver and install it on your device.</span></button>
      <button class="dm-opt" data-how="browse" data-x="dm.upd.browse"><b>→ Browse my computer for drivers</b><span>Locate and install a driver manually.</span></button></div>`;
    m.$$('[data-how]').forEach(b => b.onclick = () => search(b.dataset.how));
  }
  function devToggle(c, d, after) {
    if (ro()) return;
    const on = !!d.st.off;                                   // currently disabled → enable it
    const go = () => {
      devSet(c, d.id, { off: !on });
      S.did(`${on ? 'Enabled' : 'Disabled'} ${d.name} on ${c.name}`, on
        ? `<p>Windows loaded the device's driver again and started it. Programs can use it straight away — no restart needed.</p>${d.cat === 'cam' ? '<p><gl-i class=ok></gl-i> The camera had been <b>disabled</b> on this PC. That is why Teams said "No camera found": to a program, a disabled device does not exist.</p>' : ''}`
        : `<p>Windows stopped the device and unloaded its driver. It stays in the list with a small down arrow, and it stays disabled across restarts until someone enables it again. Nothing is uninstalled.</p><p>Disabling then enabling a device is a quick way to "unplug and replug" something that cannot be unplugged, such as a built-in Wi-Fi adapter or webcam.</p>`);
      S.commit(); if (after) after();
    };
    if (on) return go();
    S.modal({ title: d.name, width: 430, cls: 'msgbox', body: `<div class="msg" data-x="dm.m.disable"><div class="msg-ico">${S.ic('warn', 32)}</div><div>Disabling this device will cause it to stop functioning. Do you really want to disable it?</div></div>`, buttons: [{ label: 'Yes', primary: true, onClick: go }, { label: 'No' }] });
  }
  function devUninstall(c, d) {
    if (ro()) return;
    const m = S.modal({
      title: 'Uninstall Device', width: 420,
      body: `<div class="frm"><div class="ps-big">${big(d)}<b>${h(d.name)}</b></div><p>Warning: You are about to uninstall this device from your system.</p><label class="ck" data-x="dm.un.remove" style="margin-top:10px"><input type="checkbox" id="dm-rm"><span>Attempt to remove the driver for this device.</span></label></div>`,
      buttons: [{
        label: 'Uninstall', primary: true, x: 'dm.m.uninstall', onClick: () => {
          const rm = m.$('#dm-rm').checked;
          devSet(c, d.id, { gone: true }); dui.sel = null;
          S.did(`Uninstalled ${d.name} on ${c.name}`, `<p>Windows removed the device from its list of installed hardware${rm ? ' and deleted its driver package from the driver store' : '; the driver files stay on the disk'}.</p><p>The hardware itself is still there, of course. The next time Windows looks — at a restart, or right now with <b>Action › Scan for hardware changes</b> — it finds the device again and installs it from scratch. That "forget it and detect it again" is a standard fix for a device that is misbehaving.</p>`);
          S.commit();
        }
      }, { label: 'Cancel' }]
    });
  }
  function devScan(c) {
    if (ro()) return;
    const m = S.modal({ title: DM, width: 360, body: '<div data-x="dm.m.scan"><p>Scanning Plug and Play compliant hardware...</p><div class="svc-prog"><i></i></div></div>', buttons: [{ label: 'Cancel' }] });
    setTimeout(() => {
      if (!m.root.isConnected) return;
      m.close();
      const back = devAll(c).filter(d => dst(c, d.id).gone);
      back.forEach(d => devSet(c, d.id, { gone: false, fixed: dst(c, d.id).fixed || d.code === 43 }));
      if (!back.length) { S.render('devmgmt'); return S.toast('Scan finished. No new hardware was found.', '', DM); }
      S.did(`Scanned for hardware changes on ${c.name}`, `<p>Windows asked every bus (USB, PCI, ACPI…) what is connected and found <b>${back.map(d => h(d.fixed && d.code === 43 ? d.fixed : d.name)).join(', ')}</b>, which had been uninstalled. It installed the driver again and started the device.</p>${back.some(d => d.code === 43) ? '<p><gl-i class=ok></gl-i> The USB device that had stopped with <b>Code 43</b> was detected cleanly this time and is working.</p>' : ''}`);
      S.commit();
    }, 900);
  }

  function devMenu(c, d) {
    return [{ label: 'Update driver', x: 'dm.m.update', disabled: !!d.ghost, onClick: () => devUpdate(c, d) }]
      .concat(d.keep || d.ghost ? [] : [{ label: d.st.off ? 'Enable device' : 'Disable device', x: d.st.off ? 'dm.m.enable' : 'dm.m.disable', onClick: () => devToggle(c, d) }])
      .concat([{ label: 'Uninstall device', x: 'dm.m.uninstall', disabled: !!d.keep, onClick: () => devUninstall(c, d) }, { sep: 1 }, { label: 'Scan for hardware changes', x: 'dm.m.scan', onClick: () => devScan(c) }, { sep: 1 }, { label: 'Properties', bold: true, x: 'dm.m.props', onClick: () => devProps(c, d.id) }]);
  }

  const STATUS = {
    0: ['This device is working properly.', 'dm.f.status'],
    22: ['This device is disabled. (Code 22)\n\nClick Enable Device to enable this device.', 'dm.code.22'],
    28: ['The drivers for this device are not installed. (Code 28)\n\nThere are no compatible drivers for this device.\n\nTo find a driver for this device, click Update Driver.', 'dm.code.28'],
    43: ['Windows has stopped this device because it has reported problems. (Code 43)\n\nA request for the USB device descriptor failed.', 'dm.code.43'],
    45: ['Currently, this hardware device is not connected to the computer. (Code 45)\n\nTo fix this problem, reconnect this hardware device to the computer.', 'dm.dev.hidden']
  };
  const SYS = { net: 'e1d68x64.sys', cam: 'usbvideo.sys', gpu: 'igdkmdn64.sys', audio: 'IntcDMic.sys', snd: 'RTKVHD64.sys', usb: 'USBXHCI.SYS', disk: 'disk.sys', stor: 'stornvme.sys', bt: 'ibtusb.sys', kbd: 'i8042prt.sys', mouse: 'mouhid.sys', sec: 'tpm.sys', bat: 'CmBatt.sys', hid: 'hidusb.sys', mon: 'monitor.sys' };
  const CLASS = { net: ['Net', '{4d36e972-e325-11ce-bfc1-08002be10318}'], cam: ['Camera', '{ca3e7ab9-b4c3-4ae6-8251-579ef933890f}'], gpu: ['Display', '{4d36e968-e325-11ce-bfc1-08002be10318}'], usb: ['USB', '{36fc9e60-c465-11cf-8056-444553540000}'], pq: ['PrintQueue', '{1ed2bbf9-11f0-4084-b21f-ad83a8e6dcdc}'], disk: ['DiskDrive', '{4d36e967-e325-11ce-bfc1-08002be10318}'], sec: ['SecurityDevices', '{d94ee5d8-d189-4994-83d2-f68d7d41b0e6}'] };

  function devProps(c, id) {
    const get = () => devs(c, true).find(x => x.id === id);
    let d = get(), prop = 'Hardware Ids';
    if (!d) return;
    const draft = { power: d.st.power !== false, wake: d.st.wake !== false };
    const m = tabbed({
      title: d.name + ' Properties', width: 430,
      tabs: [['general', 'General', 'dm.tab.general'], ['driver', 'Driver', 'dm.tab.driver'], ['details', 'Details', 'dm.tab.details'], ['events', 'Events', 'dm.tab.events']].concat(d.power ? [['power', 'Power Management', 'dm.tab.power']] : []),
      buttons: [{
        label: 'OK', primary: true, onClick: () => {
          if (!d.power || (draft.power === (d.st.power !== false) && draft.wake === (d.st.wake !== false))) return;
          if (ro()) return false;
          devSet(c, id, { power: draft.power, wake: draft.wake });
          S.did(`Changed power management of ${d.name} on ${c.name}`, draft.power ? '<p>Windows may again switch this device off to save battery when it thinks the device is idle.</p>' : '<p>Windows will <b>no longer switch this device off</b> to save power. On laptops this setting is a classic cause of Wi-Fi or USB devices that "drop out" after the PC has been idle or asleep — unticking it is a quick, safe fix. The price is slightly shorter battery life.</p>');
          S.commit();
        }
      }, { label: 'Cancel' }],
      pane(tab) {
        d = get() || d;
        const code = dcode(d), st = STATUS[code], hw = d.hw || 'ROOT\\' + d.cat.toUpperCase() + '\\0000', cl = CLASS[d.cat] || ['System', '{4d36e97d-e325-11ce-bfc1-08002be10318}'];
        const head = `<div class="ps-big">${big(d)}<b>${h(d.name)}</b></div>`;
        if (tab === 'general') return `<div class="frm">${head}
          <div class="adm-kv" data-x="dm.f.type"><span>Device type:</span><b>${h(dcat(d.cat)[1])}</b></div><div class="adm-kv" data-x="dm.f.mfr"><span>Manufacturer:</span><b>${h(d.mfr)}</b></div><div class="adm-kv" data-x="dm.f.location"><span>Location:</span><b>${d.cat === 'usb' || d.cat === 'cam' ? 'Port_#0006.Hub_#0001' : d.cat === 'net' || d.cat === 'gpu' ? 'PCI bus 0, device 31, function 6' : 'on ' + h(dcat(d.cat)[1])}</b></div>
          <fieldset><legend>Device status</legend><div class="dm-status" data-x="${st[1]}">${h(st[0])}</div>${code === 22 ? '<div class="btnrow" style="justify-content:flex-end"><button class="btn" data-do="toggle" data-x="dm.m.enable">Enable Device</button></div>' : code === 28 ? '<div class="btnrow" style="justify-content:flex-end"><button class="btn" data-do="update" data-x="dm.m.update">Update Driver…</button></div>' : ''}</fieldset></div>`;
        if (tab === 'driver') return `<div class="frm">${head}
          <div class="adm-kv" data-x="dm.f.provider"><span>Driver Provider:</span><b>${h(d.prov || 'Unknown')}</b></div><div class="adm-kv" data-x="dm.f.date"><span>Driver Date:</span><b>${h(d.date || 'Not available')}</b></div><div class="adm-kv" data-x="dm.f.version"><span>Driver Version:</span><b>${h(d.ver || 'Not available')}</b></div><div class="adm-kv" data-x="dm.f.signer"><span>Digital Signer:</span><b>${d.prov === 'Microsoft' ? 'Microsoft Windows' : d.prov ? SIGN : 'Not digitally signed'}</b></div>
          <div class="dm-drv">${[['details', 'Driver Details', 'View details about the installed driver files.', 'dm.b.details', code === 28], ['update', 'Update Driver', 'Update the driver for this device.', 'dm.m.update', !!d.ghost], ['roll', 'Roll Back Driver', 'If the device fails after updating the driver, roll back to the previously installed driver.', 'dm.b.rollback', true], ['toggle', d.st.off ? 'Enable Device' : 'Disable Device', d.st.off ? 'Enable the device.' : 'Disable the device.', d.st.off ? 'dm.m.enable' : 'dm.m.disable', !!d.keep || !!d.ghost], ['uninstall', 'Uninstall Device', 'Uninstall the device from the system (Advanced).', 'dm.m.uninstall', !!d.keep]].map(b => `<button class="btn" data-do="${b[0]}" data-x="${b[3]}" ${b[4] ? 'disabled' : ''}>${b[1]}</button><span>${b[2]}</span>`).join('')}</div></div>`;
        if (tab === 'details') {
          const vals = { 'Device description': d.name, 'Hardware Ids': hw + '\n' + hw.replace(/&SUBSYS.*$|&MI_.*$/, ''), 'Compatible Ids': d.cat === 'cam' ? 'USB\\Class_0E&SubClass_03&Prot_00\nUSB\\Class_0E' : d.cat === 'net' ? 'PCI\\VEN_8086&CC_020000\nPCI\\CC_0200' : 'GenericDevice', 'Device instance path': hw + '\\5&2C7A9F1&0&' + (d.id.length + 1), 'Class': cl[0], 'Class Guid': cl[1], 'Problem code': ('0000000' + code.toString(16).toUpperCase()).slice(-8), 'Driver version': d.ver || '<not available>' };
          return `<div class="frm">${head}<label data-x="dm.f.property">Property<select id="dm-prop">${Object.keys(vals).map(k => `<option ${k === prop ? 'selected' : ''}>${k}</option>`).join('')}</select></label><label data-x="dm.f.property">Value<div class="dm-val">${h(vals[prop])}</div></label></div>`;
        }
        if (tab === 'events') return `<div class="frm" data-x="dm.tab.events">${head}<div class="attr-box" style="height:170px"><table class="attred"><thead><tr><th>Timestamp</th><th>Description</th></tr></thead><tbody>${(code === 28 ? [['Device not migrated', 300], ['Device configured (null)', 299]] : [['Device installed (' + (SYS[d.cat] || 'machine.inf').replace('.sys', '.inf') + ')', 43000], ['Device configured (' + (SYS[d.cat] || 'machine.inf').replace('.sys', '.inf') + ')', 43000], [code === 43 ? 'Device not started (USBHUB3)' : d.st.off ? 'Device disabled' : 'Device started (' + (SYS[d.cat] || 'machine').replace('.sys', '') + ')', code === 43 ? 140 : 312]]).map(r => `<tr><td>${stamp(T0 - r[1] * MIN)}</td><td>${h(r[0])}</td></tr>`).join('')}</tbody></table></div><p class="note">The same events are in Event Viewer under Microsoft › Windows › Kernel-PnP › Configuration.</p></div>`;
        return `<div class="frm">${head}<label class="ck" data-x="dm.f.power"><input type="checkbox" data-pw="power" ${draft.power ? 'checked' : ''}><span>Allow the computer to turn off this device to save power</span></label><label class="ck" data-x="dm.f.wake"><input type="checkbox" data-pw="wake" ${draft.wake ? 'checked' : ''}><span>Allow this device to wake the computer</span></label></div>`;
      },
      wire(m) {
        const sel = m.$('#dm-prop'); if (sel) sel.onchange = () => { prop = sel.value; m.draw(); };
        m.$$('[data-pw]').forEach(b => b.onchange = () => { draft[b.dataset.pw] = b.checked; });
        m.$$('[data-do]').forEach(b => b.onclick = () => {
          const a = b.dataset.do;
          if (a === 'details') return S.alert('Driver File Details', `<b>${h(d.name)}</b><br><br>Driver files:<br><code>C:\\WINDOWS\\system32\\DRIVERS\\${SYS[d.cat] || 'none — no driver files are required or have been loaded for this device'}</code><br><br>Provider: ${h(d.prov || 'Unknown')}<br>File version: ${h(d.ver || '—')}<br>Digital Signer: ${d.prov === 'Microsoft' ? 'Microsoft Windows' : SIGN}`);
          if (a === 'toggle' && d.st.off) return devToggle(c, d, () => { if (m.root.isConnected) m.draw(); });
          if (!handsOn('devmgmt')) return ro();
          m.close();                                           // the wizard / confirmation takes over, as in Windows
          if (a === 'update') devUpdate(c, d); else if (a === 'toggle') devToggle(c, d); else devUninstall(c, d);
        });
      }
    });
  }

  const dmFail = (c, why) => `Unable to access the computer ${h(c.name)}<br>Make sure that this computer is on the network, has remote administration enabled, and is running the "Plug and Play" and "Remote Registry" services.<br><br>The error was: ${why === 'trust' ? 'Access is denied.' : 'The network path was not found.'}` +
    (why === 'reg' ? `<p class="simtip">${h(c.name)} is on the network, but its <b>Remote Registry</b> service is not running — on workstations it is Disabled by default. Connect the <b>Services</b> console to ${h(c.name)}, set Remote Registry to Manual and start it, then try again.</p>` : '');
  const TBI = {
    scan: sv16(DI.pc + '<circle cx="11" cy="11" r="3" fill="#dff0ff" stroke="#3f6f9e" stroke-width="1.1"/><path d="M13.2 13.2l2 2" stroke="#6b4a1e" stroke-width="1.6" stroke-linecap="round"/>'),
    update: sv16(DI.pc + '<path d="M12 15.4V10M9.6 12.2 12 9.6l2.4 2.6" fill="none" stroke="#1d8a3a" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'),
    uninstall: sv16(DI.pc + '<path d="M9.4 10l5 5M14.4 10l-5 5" stroke="#d92c2c" stroke-width="1.8" stroke-linecap="round"/>'),
    disable: sv16(DI.pc + '<circle cx="11.6" cy="11.6" r="4" fill="#fff" stroke="#444" stroke-width=".7"/><path d="M11.6 9.4v4M9.8 11.8l1.8 1.9 1.8-1.9" fill="none" stroke="#222" stroke-width="1.1"/>'),
    enable: sv16(DI.pc + '<circle cx="11.6" cy="11.6" r="4" fill="#fff" stroke="#1d8a3a" stroke-width=".7"/><path d="M11.6 13.8v-4M9.8 11.4l1.8-1.9 1.8 1.9" fill="none" stroke="#1d8a3a" stroke-width="1.1"/>')
  };

  S.views.devmgmt = {
    render(root) {
      const c = S.host('devmgmt'), write = handsOn('devmgmt');
      if (dui.host !== c.id) { dui.host = c.id; dui.sel = null; dui.open = {}; }
      const list = devs(c, dui.hidden), sel = list.find(d => d.id === dui.sel);
      // A group opens by itself when one of its devices has a problem or is disabled — that is how you spot trouble at a glance.
      const isOpen = k => dui.open[k] != null ? dui.open[k] : list.some(d => d.cat === k && !d.ghost && (d.code || d.st.off));
      const tb = (act, ico, title, x, off) => `<button data-act="${act}" data-x="${x}" title="${title}" ${off ? 'disabled' : ''}>${ico}</button>`;
      const tree = DCAT.filter(k => list.some(d => d.cat === k[0])).map(k => {
        const open = isOpen(k[0]);
        return `<div class="tn ${dui.sel === 'cat:' + k[0] ? 'sel' : ''}" style="padding-left:22px" data-act="cat" data-id="${k[0]}" data-x="${k[2]}"><span class="tw ${open ? 'open' : ''}" data-act="tog" data-id="${k[0]}">${open ? '◢' : '▷'}</span><span class="ti">${dicon(k[3])}</span>${k[1]}</div>` +
          (open ? list.filter(d => d.cat === k[0]).map(d => `<div class="tn ${d.id === dui.sel ? 'sel' : ''} ${d.ghost ? 'dm-ghost' : ''}" style="padding-left:54px" data-act="dev" data-id="${d.id}" data-x="${devX(d)}"><span class="ti">${dicon(k[3], d.code ? 'warn' : d.st.off ? 'off' : '')}</span>${h(d.name)}</div>`).join('') : '');
      }).join('');
      const bad = list.filter(d => !d.ghost && (d.code || d.st.off)).length;
      root.innerHTML = S.frame.win({
        icon: S.app('devmgmt', 16), title: c.id === S.MYPC || write ? DM : DM + ' on ' + c.name, x: 'dm.window', body: `<div class="adm-wrap">${S.remoteBar('devmgmt')}
      <div class="mmc dm">
        <div class="mmc-menu"><button data-act="m-file" data-x="dm.menu.file">File</button><button data-act="m-action" data-x="dm.menu.action">Action</button><button data-act="m-view" data-x="dm.menu.view">View</button><button data-act="m-help" data-x="dm.menu.help">Help</button></div>
        <div class="mmc-tools">${tb('nav', S.ic('back'), 'Back', 'dm.tb.nav', 1)}${tb('nav', S.ic('fwd'), 'Forward', 'dm.tb.nav', 1)}<span class="tsep"></span>${tb('props', S.ic('props'), 'Properties', 'dm.m.props', !sel)}${tb('help', S.ic('help'), 'Help', 'dm.menu.help')}<span class="tsep"></span>${tb('scan', TBI.scan, 'Scan for hardware changes', 'dm.m.scan')}
          ${sel ? tb('update', TBI.update, 'Update device driver', 'dm.m.update', !!sel.ghost) + tb('uninstall', TBI.uninstall, 'Uninstall device', 'dm.m.uninstall', !!sel.keep) + (sel.keep || sel.ghost ? '' : tb('toggle', sel.st.off ? TBI.enable : TBI.disable, sel.st.off ? 'Enable device' : 'Disable device', sel.st.off ? 'dm.m.enable' : 'dm.m.disable')) : ''}</div>
        ${write ? '' : `<div class="dm-ro" data-x="dm.readonly">${S.ic('warn', 16)}<span>Read-only: you are looking at <b>${h(c.name)}</b> over the network. To change anything, use Device Manager on that PC itself (Quick Assist, or at its keyboard).</span></div>`}
        <div class="dm-tree" data-scroll="dmtree"><div class="tn ${dui.sel === 'root' ? 'sel' : ''}" data-act="root" data-x="dm.root"><span class="tw open">◢</span><span class="ti">${dicon('pc')}</span>${h(c.name)}</div>${tree}</div>
        <div class="mmc-status" data-x="dm.status"><span>${list.filter(d => !d.ghost).length} devices</span><span>${bad ? bad + ' need' + (bad === 1 ? 's' : '') + ' attention' : 'No problems found'}</span><span>Tip: right-click a device for its actions · double-click for Properties</span></div>
      </div></div>` });

      root.onclick = e => {
        const a = e.target.closest('[data-act]');
        if (a) dmAct(a.dataset.act, a.dataset.id, e, a);
      };
      root.ondblclick = e => {
        const t = e.target.closest('.tn[data-act]');
        if (!t) return;
        if (t.dataset.act === 'dev') devProps(S.host('devmgmt'), t.dataset.id);
        else if (t.dataset.act === 'cat') dmAct('tog', t.dataset.id);
      };
      root.oncontextmenu = e => {
        const t = e.target.closest('.tn[data-act]'), c2 = S.host('devmgmt');
        if (!t) return;
        $$('.dm-tree .tn.sel', root).forEach(x => x.classList.remove('sel')); t.classList.add('sel');
        if (t.dataset.act === 'dev') { dui.sel = t.dataset.id; S.ctx(e, devMenu(c2, devs(c2, true).find(d => d.id === dui.sel))); }
        else { dui.sel = t.dataset.act === 'root' ? 'root' : 'cat:' + t.dataset.id; S.ctx(e, [{ label: 'Scan for hardware changes', x: 'dm.m.scan', onClick: () => devScan(c2) }, { sep: 1 }, { label: 'Properties', disabled: true }]); }
      };
    }
  };
  function dmAct(name, id, e, el) {
    const c = S.host('devmgmt'), d = devs(c, true).find(x => x.id === dui.sel), draw = () => S.render('devmgmt');
    if (name === 'tog') { const open = dui.open[id] != null ? dui.open[id] : devs(c, dui.hidden).some(x => x.cat === id && !x.ghost && (x.code || x.st.off)); dui.open[id] = !open; draw(); }
    else if (name === 'cat') { dui.sel = 'cat:' + id; draw(); }
    else if (name === 'root') { dui.sel = 'root'; draw(); }
    else if (name === 'dev') { if (dui.sel !== id) { dui.sel = id; draw(); } }
    else if (name === 'help') S.explain('dm.window', true);
    else if (name === 'scan') devScan(c);
    else if (name === 'props') { if (d) devProps(c, d.id); }
    else if (name === 'update') { if (d) devUpdate(c, d); }
    else if (name === 'uninstall') { if (d) devUninstall(c, d); }
    else if (name === 'toggle') { if (d) devToggle(c, d); }
    else if (name === 'm-file') S.ctx(e, [{ label: 'Options…', disabled: true }, { sep: 1 }, { label: 'Exit', onClick: () => S.closeWin('devmgmt') }], el);
    else if (name === 'm-action') S.ctx(e, (d ? devMenu(c, d).concat([{ sep: 1 }]) : [{ label: 'Scan for hardware changes', x: 'dm.m.scan', onClick: () => devScan(c) }, { label: 'Add drivers', disabled: true }, { label: 'Add legacy hardware', disabled: true }, { sep: 1 }])
      .concat([{ label: 'Connect to another computer…', x: 'dm.connect', onClick: () => connect('devmgmt', 'dm.connect', dmFail, k => S.svc.state(k, 'RemoteRegistry') !== 'Running' ? 'reg' : null, () => { S.explain('dm.readonly', true); S.alert(DM, READONLY, null, 'warn'); }) }, { label: 'Help', onClick: () => S.explain('dm.window', true) }]), el);
    else if (name === 'm-view') S.ctx(e, [{ label: 'Devices by type', checked: true, x: 'dm.view.bytype' }, { label: 'Devices by connection', disabled: true }, { label: 'Devices by container', disabled: true }, { label: 'Resources by type', disabled: true }, { sep: 1 },
      { label: 'Show hidden devices', checked: dui.hidden, x: 'dm.view.hidden', onClick: () => { dui.hidden = !dui.hidden; draw(); S.explain('dm.view.hidden', true); } }, { sep: 1 }, { label: 'Customize…', disabled: true }], el);
    else if (name === 'm-help') S.ctx(e, [{ label: 'Help Topics', onClick: () => S.explain('dm.window', true) }, { sep: 1 }, { label: 'About Device Manager…', onClick: () => S.alert('About Device Manager', `<b>Device Manager</b><br>Simulated console · IT Support Simulator<br><br>Computer: ${h(c.name)}<br>${h(c.os)}`) }], el);
  }
})();
