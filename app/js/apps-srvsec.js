// =============================================================================
// apps-srvsec.js — the four security consoles of a Windows computer:
//
//   Local Security Policy (secpol.msc)                    password, audit, rights, security options
//   Windows Defender Firewall with Advanced Security      the firewall's rule list (wf.msc)
//   Local Users and Groups (lusrmgr.msc)                  the accounts that live on ONE computer
//   Certificates - Local Computer (certlm.msc)            the computer's certificate stores
//
// Each one looks at ONE computer: Sim.host(app). That is your own PC, a server
// you are signed in to with Remote Desktop, or (Action › Connect to another
// computer…) a computer reached over the network.
//
// What only these consoles know is kept in Sim.ext('sec')[computerId].
// The firewall's three on/off switches are the same ones the Control Panel uses
// (Sim.ext('cpl')[id].fw), and the web server's certificates are the same list
// IIS Manager shows (Sim.srv('c-web01').iis.certs).
//
// Exports for the other tools:
//   Sim.fwAllows(c, port, proto)   would the firewall of computer c let an inbound connection to that port in?
//   Sim.localGroup(c, group)       members of a local group: AD object ids and local account names
//   Sim.secRight(c, right)         who holds a user right (e.g. 'Allow log on through Remote Desktop Services')
//   Sim.secPol(c, name)            the effective value of a security option or account policy
// =============================================================================
(function () {
  const S = Sim, h = S.h, K = S.mmcKit;
  const { tb, node, list, tr, gk, go, step, pickRow, tabDlg, fld, chk, ro, val, svg, over, I, B, stop } = K;
  const DAY = 86400000, NB = S.NETBIOS;
  const hash = s => { let n = 7; for (const ch of String(s)) n = (n * 31 + ch.charCodeAt(0)) % 100003; return n; };   // a stable "random" number made from a name
  const isDC = c => c.parent === 'dc', isWs = c => !S.isServer(c);
  const fq = c => c.name.toLowerCase() + '.' + S.DOMAIN;
  const iso = ms => new Date(ms).toISOString();
  const day = t => new Date(t).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');

  // ---------------------------------------------------------------------------
  // Saved state of these consoles, one block per computer, created on first use.
  // ---------------------------------------------------------------------------
  S.extSeed.sec = () => ({});
  function X(c) {
    const all = S.ext('sec'), x = all[c.id] || (all[c.id] = {});
    ['pol', 'rights', 'adv', 'misc'].forEach(k => { if (!x[k] || typeof x[k] !== 'object') x[k] = {}; });
    if (!x.fw) x.fw = { set: {}, added: [], gone: [], prof: {}, seq: 1 };       // firewall: changed rules, rules you made, rules you deleted, per-profile settings
    if (!x.crt) x.crt = { gone: [], added: [], exp: {}, seq: 1 };               // certificates: deleted, added (requested or imported), renewed
    return x;
  }

  // ---------------------------------------------------------------------------
  // The window every console here shares: remote bar, menu bar, toolbar, tree,
  // list or page, an optional Actions pane (the firewall console has one) and a status bar.
  // ---------------------------------------------------------------------------
  function frame(o) {
    const menus = ['File', 'Action', 'View', 'Help'].map(n => `<button data-act="m-${n.toLowerCase()}" data-x="${o.p}.menu.${n.toLowerCase()}">${n}</button>`).join('');
    return S.frame.win({
      icon: S.app(o.app, 16), title: o.title, x: o.p + '.window', body: `<div class="adm-wrap">${S.remoteBar(o.app)}
      <div class="mmc sec-mmc ${o.p}-mmc${o.actions ? ' sec-3' : ''}">
        <div class="mmc-menu">${menus}</div><div class="mmc-tools">${o.tools}</div>
        <div class="mmc-main"><div class="mmc-tree" data-scroll="${o.app}tree">${o.tree}</div>${o.right}${o.actions ? `<div class="sec-acts" data-scroll="${o.app}acts">${o.actions}</div>` : ''}</div>
        <div class="mmc-status" data-x="${o.p}.status">${o.status}</div>
      </div></div>` });
  }
  // File, View and Help are the same in every console. Greyed-out entries exist in the real one but are not simulated.
  function std(name, e, el, o) {
    if (name === 'm-file') S.ctx(e, [{ label: 'Options…', disabled: true }, { sep: 1 }, { label: 'Exit', onClick: () => S.closeWin(o.app) }], el);
    else if (name === 'm-view') S.ctx(e, [{ label: 'Add/Remove Columns…', disabled: true }, { sep: 1 }, { label: 'Large Icons', disabled: true }, { label: 'Small Icons', disabled: true }, { label: 'List', disabled: true }, { label: 'Detail', checked: true, disabled: true }, { sep: 1 }, { label: 'Customize…', disabled: true }], el);
    else if (name === 'm-help') S.ctx(e, [{ label: 'Help Topics', onClick: () => S.explain(o.p + '.window', true) }, { sep: 1 }, { label: 'About ' + o.name + '…', onClick: () => S.alert('About ' + o.name, `<b>${h(o.name)}</b><br>Microsoft Management Console snap-in · simulated<br><br>Managing: ${h(S.host(o.app).name)}`) }], el);
    else return false;
    return true;
  }
  const where = app => S.host(app).id === S.MYPC || S.handsOn(app) ? 'Local' : S.host(app).name;
  const page = (app, html, x) => `<div class="sec-page" data-scroll="${app}page" ${x ? `data-x="${x}"` : ''}>${html}</div>`;
  const readOnly = (app, title) => { S.alert(title, 'This console is connected to <b>' + h(S.host(app).name) + '</b> over the network. This change can only be made at the computer itself — sign in to it (Remote Desktop for a server, Quick Assist for a user\'s PC) and open the console there.', undefined, 'warn'); return false; };

  // Action › Connect to another computer… check(c) returns the real error text when the target refuses, or nothing.
  function connect(app, key, check) {
    const cur = S.host(app), remote = cur.id !== S.MYPC, title = S.APPS[app].name;
    if (S.hostVia(app) && S.hostVia(app) !== 'mmc') return S.alert(title, 'This console was opened on <b>' + h(cur.name) + '</b> itself. To manage a different computer, open the console on your own PC and connect from there.');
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
          if (!name) return false;
          if (!c) return stop(title, `The computer <b>${h(name.toUpperCase())}</b> cannot be managed. The network path was not found.<br><br>Check the spelling of the name.`);
          if (c.id === S.MYPC) { S.openOn(app, S.MYPC); return; }
          if (!S.reachable(c)) { S.explain(key, true); return stop(title, `The computer <b>${h(c.name)}</b> cannot be managed. The network path was not found.<br><br>The computer is switched off or not on the network.`); }
          if (c.trustBroken) { S.explain(key, true); return stop(title, `The computer <b>${h(c.name)}</b> cannot be managed.<br><br>The trust relationship between this workstation and the primary domain failed.`); }
          const why = check && check(c);
          if (why) { S.explain(key, true); return stop(title, why); }
          S.openOn(app, c.id, 'mmc');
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

  // A security principal is stored as an AD object id ('g-da'), or as plain text for local accounts and
  // the built-in identities ('Administrators', 'NETWORK SERVICE'). This turns either into what Windows displays.
  const pname = p => { const o = S.obj(p); return o && (o.type === 'user' || o.type === 'group') ? NB + '\\' + (o.type === 'user' ? o.sam : o.name) : String(p); };
  const WELL = ['Everyone', 'Authenticated Users', 'INTERACTIVE', 'NETWORK', 'SERVICE', 'LOCAL SERVICE', 'NETWORK SERVICE', 'SYSTEM', 'ANONYMOUS LOGON'];
  // The "Select Users or Groups" picker. o = { title, locals: [names], wellKnown, onPick(principals) }
  function pickWho(c, o) {
    const items = [];
    (o.locals || []).forEach(n => items.push({ id: 'L:' + n, label: n, sub: c.name + ' (local)', icon: S.ic(o.localIcon || 'user') }));
    if (o.wellKnown) WELL.forEach(n => items.push({ id: 'L:' + n, label: n, sub: 'Built-in security principal', icon: S.ic('group') }));
    S.all('group').forEach(g => items.push({ id: g.id, label: NB + '\\' + g.name, sub: g.desc || 'Domain group', icon: S.ic('group') }));
    S.all('user').filter(u => u.parent).forEach(u => items.push({ id: u.id, label: NB + '\\' + u.sam, sub: u.display + (u.title ? ' — ' + u.title : ''), icon: S.ic('user') }));
    S.pick({ title: o.title || 'Select Users, Computers, Service Accounts, or Groups', types: 'Users, Service Accounts, or Groups', prompt: 'Enter the object names to select:', x: o.x, items, onPick: ids => o.onPick(ids.map(id => id.startsWith('L:') ? id.slice(2) : id)) });
  }

  // ===========================================================================
  // 1. LOCAL SECURITY POLICY (secpol.msc)
  // ===========================================================================
  const SP = 'secpol', SPN = 'Local Security Policy';
  const DDP = 'Default Domain Policy', DDCP = 'Default Domain Controllers Policy', BASE = 'BW-Workstation-Baseline';
  // One policy: n name · t type (E enabled/disabled, N number, T text, M several lines, L pick from a list, A audit) · d default · u unit or the list
  // x Coach key · v = { dc, ws } a different default on a domain controller / a workstation · lock(c) = the GPO that sets it, if any
  const P = (n, t, d, u, x, v, lock) => ({ n, t, d, u, x, v, lock });
  const byDDP = () => DDP, onDC = g => c => isDC(c) ? g : null, onWs = c => isWs(c) ? BASE : null;
  const PW = [
    P('Enforce password history', 'N', 24, 'passwords remembered', 'sp.pw.history', null, byDDP),
    P('Maximum password age', 'N', 90, 'days', 'sp.pw.maxage', null, byDDP),
    P('Minimum password age', 'N', 1, 'days', 'sp.pw.minage', null, byDDP),
    P('Minimum password length', 'N', 8, 'characters', 'sp.pw.minlen', null, byDDP),
    P('Minimum password length audit', 'N', null, 'characters', 'sp.pw.audit'),
    P('Password must meet complexity requirements', 'E', 'Enabled', '', 'sp.pw.complex', null, byDDP),
    P('Relax minimum password length limits', 'E', null, '', 'sp.pw.audit'),
    P('Store passwords using reversible encryption', 'E', 'Disabled', '', 'sp.pw.reversible', null, byDDP)];
  const LOCK = [
    P('Account lockout duration', 'N', 30, 'minutes', 'sp.lock.duration', null, byDDP),
    P('Account lockout threshold', 'N', 5, 'invalid logon attempts', 'sp.lock.threshold', null, byDDP),
    P('Allow Administrator account lockout', 'E', 'Enabled', '', 'sp.lock.admin'),
    P('Reset account lockout counter after', 'N', 30, 'minutes', 'sp.lock.reset', null, byDDP)];
  const KRB = [
    P('Enforce user logon restrictions', 'E', 'Enabled', '', 'sp.krb', null, byDDP),
    P('Maximum lifetime for service ticket', 'N', 600, 'minutes', 'sp.krb', null, byDDP),
    P('Maximum lifetime for user ticket', 'N', 10, 'hours', 'sp.krb', null, byDDP),
    P('Maximum lifetime for user ticket renewal', 'N', 7, 'days', 'sp.krb', null, byDDP),
    P('Maximum tolerance for computer clock synchronization', 'N', 5, 'minutes', 'sp.krb.clock', null, byDDP)];
  const SF = 'Success, Failure', NOA = 'No auditing';
  const AUD = [
    P('Audit account logon events', 'A', NOA, '', 'sp.audit.acctlogon', { dc: SF }, onDC(DDCP)),
    P('Audit account management', 'A', NOA, '', 'sp.audit.acctmgmt', { dc: SF }, onDC(DDCP)),
    P('Audit directory service access', 'A', NOA, '', 'sp.audit'),
    P('Audit logon events', 'A', NOA, '', 'sp.audit.logon', { dc: SF }, onDC(DDCP)),
    P('Audit object access', 'A', NOA, '', 'sp.audit.object'),
    P('Audit policy change', 'A', NOA, '', 'sp.audit'),
    P('Audit privilege use', 'A', NOA, '', 'sp.audit'),
    P('Audit process tracking', 'A', NOA, '', 'sp.audit'),
    P('Audit system events', 'A', NOA, '', 'sp.audit')];

  // ---- User Rights Assignment: [right, holders on a member server, { dc, ws } where different, Coach key] ----
  const A = 'Administrators', U = 'Users', BO = 'Backup Operators', EV = 'Everyone', LS = 'LOCAL SERVICE', NS = 'NETWORK SERVICE', SV = 'SERVICE', AU = 'Authenticated Users', SO = 'Server Operators', AO = 'Account Operators', PO = 'Print Operators', EDC = 'ENTERPRISE DOMAIN CONTROLLERS', P2K = 'Pre-Windows 2000 Compatible Access', RDU = 'Remote Desktop Users';
  const RIGHTS = [
    ['Access Credential Manager as a trusted caller', [], null, 'sp.right'],
    ['Access this computer from the network', [EV, A, U, BO], { dc: [EV, A, AU, EDC] }, 'sp.right.network'],
    ['Act as part of the operating system', [], null, 'sp.right.tcb'],
    ['Add workstations to domain', [], { dc: [AU] }, 'sp.right.addws'],
    ['Adjust memory quotas for a process', [LS, NS, A], null, 'sp.right'],
    ['Allow log on locally', [A, U, BO], { dc: [A, BO, SO, AO], ws: ['Guest', A, U, BO] }, 'sp.right.local'],
    ['Allow log on through Remote Desktop Services', [A, RDU], { dc: [A] }, 'sp.right.rdp'],
    ['Back up files and directories', [A, BO], { dc: [A, BO, SO] }, 'sp.right.backup'],
    ['Bypass traverse checking', [EV, LS, NS, A, U, BO], { dc: [EV, LS, NS, A, AU, P2K] }, 'sp.right'],
    ['Change the system time', [LS, A], { dc: [LS, A, SO] }, 'sp.right.time'],
    ['Change the time zone', [LS, A], { dc: [LS, A, SO], ws: [LS, A, U] }, 'sp.right.time'],
    ['Create a pagefile', [A], null, 'sp.right'],
    ['Create a token object', [], null, 'sp.right.tcb'],
    ['Create global objects', [LS, NS, A, SV], null, 'sp.right'],
    ['Create permanent shared objects', [], null, 'sp.right'],
    ['Create symbolic links', [A], null, 'sp.right'],
    ['Debug programs', [A], null, 'sp.right.debug'],
    ['Deny access to this computer from the network', [], { ws: ['Guest'] }, 'sp.right.deny'],
    ['Deny log on as a batch job', [], null, 'sp.right.deny'],
    ['Deny log on as a service', [], null, 'sp.right.deny'],
    ['Deny log on locally', [], { ws: ['Guest'] }, 'sp.right.deny'],
    ['Deny log on through Remote Desktop Services', [], null, 'sp.right.denyrdp'],
    ['Enable computer and user accounts to be trusted for delegation', [], { dc: [A] }, 'sp.right'],
    ['Force shutdown from a remote system', [A], { dc: [A, SO] }, 'sp.right.shutdown'],
    ['Generate security audits', [LS, NS], null, 'sp.right'],
    ['Impersonate a client after authentication', [LS, NS, A, SV], null, 'sp.right'],
    ['Increase a process working set', [U], null, 'sp.right'],
    ['Increase scheduling priority', [A, 'Window Manager\\Window Manager Group'], null, 'sp.right'],
    ['Load and unload device drivers', [A], { dc: [A, PO] }, 'sp.right.drivers'],
    ['Lock pages in memory', [], null, 'sp.right'],
    ['Log on as a batch job', [A, BO, 'Performance Log Users'], null, 'sp.right.batch'],
    ['Log on as a service', ['NT SERVICE\\ALL SERVICES'], null, 'sp.right.service'],
    ['Manage auditing and security log', [A], null, 'sp.right.seclog'],
    ['Modify an object label', [], null, 'sp.right'],
    ['Modify firmware environment values', [A], null, 'sp.right'],
    ['Obtain an impersonation token for another user in the same session', [A], null, 'sp.right'],
    ['Perform volume maintenance tasks', [A], null, 'sp.right'],
    ['Profile single process', [A], null, 'sp.right'],
    ['Profile system performance', [A, 'NT SERVICE\\WdiServiceHost'], null, 'sp.right'],
    ['Remove computer from docking station', [A], { ws: [A, U] }, 'sp.right'],
    ['Replace a process level token', [LS, NS], null, 'sp.right'],
    ['Restore files and directories', [A, BO], { dc: [A, BO, SO] }, 'sp.right.backup'],
    ['Shut down the system', [A, BO], { dc: [A, BO, SO], ws: [A, U, BO] }, 'sp.right.shutdown'],
    ['Synchronize directory service data', [], null, 'sp.right'],
    ['Take ownership of files or other objects', [A], null, 'sp.right.owner']
  ];
  const DDCP_RIGHTS = ['Access this computer from the network', 'Add workstations to domain', 'Allow log on locally', 'Shut down the system'];   // set by the Default Domain Controllers Policy
  function rightDef(c, r) {
    let d = (r[2] && (isDC(c) ? r[2].dc : isWs(c) ? r[2].ws : null)) || r[1];
    d = d.slice();
    // What the roles of this particular server added when they were installed
    if (r[0] === 'Log on as a service' || r[0] === 'Log on as a batch job') {
      if (c.id === 'c-fs01' && S.obj('u-svcbackup')) d.push('u-svcbackup');
      if (S.srvHas(c, 'Web-Server') && r[0] === 'Log on as a batch job') d.push('IIS_IUSRS');
      if (S.srvHas(c, 'Web-Server') && r[0] === 'Log on as a service') d.push('IIS APPPOOL\\DefaultAppPool', 'IIS APPPOOL\\Intranet');
    }
    if (r[0] === 'Impersonate a client after authentication' && S.srvHas(c, 'Web-Server')) d.push('IIS_IUSRS');
    return d;
  }
  const rightLock = (c, r) => isDC(c) && DDCP_RIGHTS.includes(r[0]) ? DDCP : null;
  const rightVal = (c, r) => (!rightLock(c, r) && X(c).rights[r[0]]) || rightDef(c, r);

  // ---- Security Options ----
  const LM = ['Send LM & NTLM responses', 'Send LM & NTLM - use NTLMv2 session security if negotiated', 'Send NTLM response only', 'Send NTLMv2 response only', 'Send NTLMv2 response only. Refuse LM', 'Send NTLMv2 response only. Refuse LM & NTLM'];
  const NTLMSEC = ['No minimum', 'Require NTLMv2 session security', 'Require 128-bit encryption', 'Require NTLMv2 session security, Require 128-bit encryption'];
  const UACADM = ['Elevate without prompting', 'Prompt for credentials on the secure desktop', 'Prompt for consent on the secure desktop', 'Prompt for credentials', 'Prompt for consent', 'Prompt for consent for non-Windows binaries'];
  const OPTX = {
    'Accounts: Administrator account status': 'sp.opt.adminstatus', 'Accounts: Guest account status': 'sp.opt.guest', 'Accounts: Rename administrator account': 'sp.opt.rename',
    'Accounts: Limit local account use of blank passwords to console logon only': 'sp.opt.blank', 'Interactive logon: Don\'t display last signed-in': 'sp.opt.lastuser',
    'Interactive logon: Machine inactivity limit': 'sp.opt.inactivity', 'Interactive logon: Message text for users attempting to log on': 'sp.opt.banner', 'Interactive logon: Message title for users attempting to log on': 'sp.opt.banner',
    'Interactive logon: Number of previous logons to cache (in case domain controller is not available)': 'sp.opt.cached', 'Interactive logon: Do not require CTRL+ALT+DEL': 'sp.opt.cad',
    'Interactive logon: Prompt user to change password before expiration': 'sp.opt.pwprompt', 'Network security: LAN Manager authentication level': 'sp.opt.lm', 'Network security: Do not store LAN Manager hash value on next password change': 'sp.opt.lm',
    'Microsoft network server: Digitally sign communications (always)': 'sp.opt.smbsign', 'Microsoft network client: Digitally sign communications (always)': 'sp.opt.smbsign',
    'Domain member: Maximum machine account password age': 'sp.opt.machinepw', 'Domain member: Disable machine account password changes': 'sp.opt.machinepw', 'Domain controller: LDAP server signing requirements': 'sp.opt.ldap',
    'User Account Control: Run all administrators in Admin Approval Mode': 'sp.opt.uacadmin', 'User Account Control: Behavior of the elevation prompt for standard users': 'sp.opt.uacuser',
    'User Account Control: Behavior of the elevation prompt for administrators in Admin Approval Mode': 'sp.opt.uacadmin', 'Shutdown: Allow system to be shut down without having to log on': 'sp.opt.shutdown', 'Devices: Prevent users from installing printer drivers': 'sp.opt.printdrv'
  };
  const OPTG = { Accounts: 'sp.opt.accounts', Audit: 'sp.opt.audit', Devices: 'sp.opt.devices', 'Domain controller': 'sp.opt.dc', 'Domain member': 'sp.opt.member', 'Interactive logon': 'sp.opt.logon', 'Microsoft network client': 'sp.opt.smb', 'Microsoft network server': 'sp.opt.smb', 'Network access': 'sp.opt.netaccess', 'Network security': 'sp.opt.netsec', Shutdown: 'sp.opt.shutdown', 'User Account Control': 'sp.opt.uac' };
  const O = (n, t, d, u, v, lock) => P(n, t, d, u, OPTX[n] || OPTG[n.split(':')[0]] || 'sp.opt.other', v, lock);
  const OPTS = [
    O('Accounts: Administrator account status', 'E', 'Enabled', '', { ws: 'Disabled' }),
    O('Accounts: Block Microsoft accounts', 'L', null, ['This policy is disabled', 'Users can\'t add Microsoft accounts', 'Users can\'t add or log on with Microsoft accounts']),
    O('Accounts: Guest account status', 'E', 'Disabled'),
    O('Accounts: Limit local account use of blank passwords to console logon only', 'E', 'Enabled'),
    O('Accounts: Rename administrator account', 'T', 'Administrator', '', { ws: 'bw-localadmin' }, onWs),
    O('Accounts: Rename guest account', 'T', 'Guest'),
    O('Audit: Audit the access of global system objects', 'E', 'Disabled'),
    O('Audit: Audit the use of Backup and Restore privilege', 'E', 'Disabled'),
    O('Audit: Force audit policy subcategory settings (Windows Vista or later) to override audit policy category settings', 'E', null),
    O('Audit: Shut down system immediately if unable to log security audits', 'E', 'Disabled'),
    O('DCOM: Machine Access Restrictions in Security Descriptor Definition Language (SDDL) syntax', 'T', null),
    O('DCOM: Machine Launch Restrictions in Security Descriptor Definition Language (SDDL) syntax', 'T', null),
    O('Devices: Allow undock without having to log on', 'E', 'Enabled'),
    O('Devices: Allowed to format and eject removable media', 'L', null, ['Administrators', 'Administrators and Power Users', 'Administrators and Interactive Users']),
    O('Devices: Prevent users from installing printer drivers', 'E', 'Enabled', '', { ws: 'Disabled' }),
    O('Devices: Restrict CD-ROM access to locally logged-on user only', 'E', null),
    O('Devices: Restrict floppy access to locally logged-on user only', 'E', null),
    O('Domain controller: Allow server operators to schedule tasks', 'E', null),
    O('Domain controller: Allow vulnerable Netlogon secure channel connections', 'T', null),
    O('Domain controller: LDAP server channel binding token requirements', 'L', null, ['Never', 'When supported', 'Always'], { dc: 'When supported' }),
    O('Domain controller: LDAP server signing requirements', 'L', null, ['None', 'Require signing'], { dc: 'None' }),
    O('Domain controller: Refuse machine account password changes', 'E', null),
    O('Domain member: Digitally encrypt or sign secure channel data (always)', 'E', 'Enabled'),
    O('Domain member: Digitally encrypt secure channel data (when possible)', 'E', 'Enabled'),
    O('Domain member: Digitally sign secure channel data (when possible)', 'E', 'Enabled'),
    O('Domain member: Disable machine account password changes', 'E', 'Disabled'),
    O('Domain member: Maximum machine account password age', 'N', 30, 'days'),
    O('Domain member: Require strong (Windows 2000 or later) session key', 'E', 'Enabled'),
    O('Interactive logon: Display user information when the session is locked', 'L', null, ['User display name, domain and user names', 'User display name only', 'Do not display user information', 'Domain and user names only']),
    O('Interactive logon: Do not require CTRL+ALT+DEL', 'E', 'Disabled', '', { ws: null }),
    O('Interactive logon: Don\'t display last signed-in', 'E', 'Disabled', '', { ws: 'Enabled' }, onWs),
    O('Interactive logon: Don\'t display username at sign-in', 'E', null),
    O('Interactive logon: Machine account lockout threshold', 'N', null, 'invalid logon attempts'),
    O('Interactive logon: Machine inactivity limit', 'N', null, 'seconds', { ws: 600 }, onWs),
    O('Interactive logon: Message text for users attempting to log on', 'M', ''),
    O('Interactive logon: Message title for users attempting to log on', 'T', ''),
    O('Interactive logon: Number of previous logons to cache (in case domain controller is not available)', 'N', 10, 'logons'),
    O('Interactive logon: Prompt user to change password before expiration', 'N', 5, 'days'),
    O('Interactive logon: Require Domain Controller authentication to unlock workstation', 'E', 'Disabled'),
    O('Interactive logon: Require Windows Hello for Business or smart card', 'E', 'Disabled'),
    O('Interactive logon: Smart card removal behavior', 'L', 'No Action', ['No Action', 'Lock Workstation', 'Force Logoff', 'Disconnect if a Remote Desktop Services session']),
    O('Microsoft network client: Digitally sign communications (always)', 'E', 'Disabled'),
    O('Microsoft network client: Digitally sign communications (if server agrees)', 'E', 'Enabled'),
    O('Microsoft network client: Send unencrypted password to third-party SMB servers', 'E', 'Disabled'),
    O('Microsoft network server: Amount of idle time required before suspending session', 'N', 15, 'minutes'),
    O('Microsoft network server: Attempt S4U2Self to obtain claim information', 'L', null, ['Default', 'Enabled', 'Disabled']),
    O('Microsoft network server: Digitally sign communications (always)', 'E', 'Disabled', '', { dc: 'Enabled' }),
    O('Microsoft network server: Digitally sign communications (if client agrees)', 'E', 'Disabled', '', { dc: 'Enabled' }),
    O('Microsoft network server: Disconnect clients when logon hours expire', 'E', 'Enabled'),
    O('Microsoft network server: Server SPN target name validation level', 'L', null, ['Off', 'Accept if provided by client', 'Required from client']),
    O('Network access: Allow anonymous SID/Name translation', 'E', 'Disabled'),
    O('Network access: Do not allow anonymous enumeration of SAM accounts', 'E', 'Enabled'),
    O('Network access: Do not allow anonymous enumeration of SAM accounts and shares', 'E', 'Disabled'),
    O('Network access: Do not allow storage of passwords and credentials for network authentication', 'E', 'Disabled'),
    O('Network access: Let Everyone permissions apply to anonymous users', 'E', 'Disabled'),
    O('Network access: Named Pipes that can be accessed anonymously', 'M', '', '', { dc: 'netlogon\nsamr\nlsarpc' }),
    O('Network access: Remotely accessible registry paths', 'M', 'System\\CurrentControlSet\\Control\\ProductOptions\nSystem\\CurrentControlSet\\Control\\Server Applications\nSoftware\\Microsoft\\Windows NT\\CurrentVersion'),
    O('Network access: Remotely accessible registry paths and sub-paths', 'M', 'System\\CurrentControlSet\\Control\\Print\\Printers\nSystem\\CurrentControlSet\\Services\\Eventlog\nSoftware\\Microsoft\\OLAP Server\nSoftware\\Microsoft\\Windows NT\\CurrentVersion\\Print\nSoftware\\Microsoft\\Windows NT\\CurrentVersion\\Windows\nSystem\\CurrentControlSet\\Control\\ContentIndex\nSystem\\CurrentControlSet\\Control\\Terminal Server\nSystem\\CurrentControlSet\\Control\\Terminal Server\\UserConfig\nSystem\\CurrentControlSet\\Control\\Terminal Server\\DefaultUserConfiguration\nSoftware\\Microsoft\\Windows NT\\CurrentVersion\\Perflib\nSystem\\CurrentControlSet\\Services\\SysmonLog'),
    O('Network access: Restrict anonymous access to Named Pipes and Shares', 'E', 'Enabled'),
    O('Network access: Restrict clients allowed to make remote calls to SAM', 'T', null),
    O('Network access: Shares that can be accessed anonymously', 'M', null),
    O('Network access: Sharing and security model for local accounts', 'L', 'Classic - local users authenticate as themselves', ['Classic - local users authenticate as themselves', 'Guest only - local users authenticate as Guest']),
    O('Network security: Allow Local System to use computer identity for NTLM', 'E', null),
    O('Network security: Allow LocalSystem NULL session fallback', 'E', null),
    O('Network security: Configure encryption types allowed for Kerberos', 'T', null),
    O('Network security: Do not store LAN Manager hash value on next password change', 'E', 'Enabled'),
    O('Network security: Force logoff when logon hours expire', 'E', 'Disabled'),
    O('Network security: LAN Manager authentication level', 'L', null, LM),
    O('Network security: LDAP client signing requirements', 'L', 'Negotiate signing', ['None', 'Negotiate signing', 'Require signing']),
    O('Network security: Minimum session security for NTLM SSP based (including secure RPC) clients', 'L', 'Require 128-bit encryption', NTLMSEC),
    O('Network security: Minimum session security for NTLM SSP based (including secure RPC) servers', 'L', 'Require 128-bit encryption', NTLMSEC),
    O('Network security: Restrict NTLM: Audit Incoming NTLM Traffic', 'L', null, ['Disable', 'Enable auditing for domain accounts', 'Enable auditing for all accounts']),
    O('Network security: Restrict NTLM: Incoming NTLM traffic', 'L', null, ['Allow all', 'Deny all domain accounts', 'Deny all accounts']),
    O('Recovery console: Allow automatic administrative logon', 'E', 'Disabled'),
    O('Recovery console: Allow floppy copy and access to all drives and all folders', 'E', 'Disabled'),
    O('Shutdown: Allow system to be shut down without having to log on', 'E', 'Disabled', '', { ws: 'Enabled' }),
    O('Shutdown: Clear virtual memory pagefile', 'E', 'Disabled'),
    O('System cryptography: Force strong key protection for user keys stored on the computer', 'L', null, ['User input is not required when new keys are stored and used', 'User is prompted when the key is first used', 'User must enter a password each time they use a key']),
    O('System cryptography: Use FIPS compliant algorithms for encryption, hashing, and signing', 'E', 'Disabled'),
    O('System objects: Require case insensitivity for non-Windows subsystems', 'E', 'Enabled'),
    O('System objects: Strengthen default permissions of internal system objects (e.g. Symbolic Links)', 'E', 'Enabled'),
    O('System settings: Optional subsystems', 'M', ''),
    O('System settings: Use Certificate Rules on Windows Executables for Software Restriction Policies', 'E', 'Disabled'),
    O('User Account Control: Admin Approval Mode for the Built-in Administrator account', 'E', null),
    O('User Account Control: Allow UIAccess applications to prompt for elevation without using the secure desktop', 'E', 'Disabled'),
    O('User Account Control: Behavior of the elevation prompt for administrators in Admin Approval Mode', 'L', 'Prompt for consent for non-Windows binaries', UACADM),
    O('User Account Control: Behavior of the elevation prompt for standard users', 'L', 'Prompt for credentials', ['Automatically deny elevation requests', 'Prompt for credentials on the secure desktop', 'Prompt for credentials']),
    O('User Account Control: Detect application installations and prompt for elevation', 'E', 'Disabled', '', { ws: 'Enabled' }),
    O('User Account Control: Only elevate executables that are signed and validated', 'E', 'Disabled'),
    O('User Account Control: Only elevate UIAccess applications that are installed in secure locations', 'E', 'Enabled'),
    O('User Account Control: Run all administrators in Admin Approval Mode', 'E', 'Enabled'),
    O('User Account Control: Switch to the secure desktop when prompting for elevation', 'E', 'Enabled'),
    O('User Account Control: Virtualize file and registry write failures to per-user locations', 'E', 'Enabled')
  ];
  // Three options are really facts about the built-in local accounts, so Local Users and Groups and this console must agree.
  const LINKED = {
    'Accounts: Administrator account status': { get: c => isDC(c) ? 'Enabled' : luBuiltin(c, 'admin').disabled ? 'Disabled' : 'Enabled', set: (c, v) => { luBuiltin(c, 'admin').disabled = v === 'Disabled'; } },
    'Accounts: Guest account status': { get: c => isDC(c) ? 'Disabled' : luBuiltin(c, 'guest').disabled ? 'Disabled' : 'Enabled', set: (c, v) => { luBuiltin(c, 'guest').disabled = v === 'Disabled'; } },
    'Accounts: Rename administrator account': { get: c => isDC(c) ? 'Administrator' : luBuiltin(c, 'admin').name, set: (c, v) => { luRename(c, luBuiltin(c, 'admin'), v); } },
    'Accounts: Rename guest account': { get: c => isDC(c) ? 'Guest' : luBuiltin(c, 'guest').name, set: (c, v) => { luRename(c, luBuiltin(c, 'guest'), v); } }
  };
  const polDef = (c, p) => p.v && isDC(c) && 'dc' in p.v ? p.v.dc : p.v && isWs(c) && 'ws' in p.v ? p.v.ws : p.d;
  const polLock = (c, p) => (p.lock && p.lock(c)) || (isDC(c) && LINKED[p.n] ? 'the domain (these are domain accounts on a domain controller)' : null);
  function polVal(c, p) {
    if (LINKED[p.n] && !(p.lock && p.lock(c))) return LINKED[p.n].get(c);
    const x = X(c).pol;
    return !polLock(c, p) && p.n in x ? x[p.n] : polDef(c, p);
  }
  function polShow(p, v) {
    if (v == null) return 'Not Defined';
    if (p.t === 'N') return v + ' ' + (v === 1 && /s$/.test(p.u) && !/attempts|passwords/.test(p.u) ? p.u.replace(/s$/, '') : p.u) + (v === 0 && /lockout threshold/.test(p.n) ? ' (the account never locks)' : '');
    if (p.t === 'M') return String(v).split('\n').filter(Boolean).join(',');
    return String(v);
  }
  const ALLPOL = PW.concat(LOCK, KRB, AUD, OPTS);
  S.secPol = (c, name) => { const p = ALLPOL.find(k => k.n === name); return p ? polVal(c, p) : undefined; };
  S.secRight = (c, name) => { const r = RIGHTS.find(k => k[0] === name); return r ? rightVal(c, r).slice() : []; };

  // ---- Advanced Audit Policy Configuration: the ten categories and their subcategories ----
  const ADV = [
    ['Account Logon', ['Audit Credential Validation', 'Audit Kerberos Authentication Service', 'Audit Kerberos Service Ticket Operations', 'Audit Other Account Logon Events']],
    ['Account Management', ['Audit Application Group Management', 'Audit Computer Account Management', 'Audit Distribution Group Management', 'Audit Other Account Management Events', 'Audit Security Group Management', 'Audit User Account Management']],
    ['Detailed Tracking', ['Audit DPAPI Activity', 'Audit PNP Activity', 'Audit Process Creation', 'Audit Process Termination', 'Audit RPC Events', 'Audit Token Right Adjusted']],
    ['DS Access', ['Audit Detailed Directory Service Replication', 'Audit Directory Service Access', 'Audit Directory Service Changes', 'Audit Directory Service Replication']],
    ['Logon/Logoff', ['Audit Account Lockout', 'Audit User / Device Claims', 'Audit Group Membership', 'Audit IPsec Extended Mode', 'Audit IPsec Main Mode', 'Audit IPsec Quick Mode', 'Audit Logoff', 'Audit Logon', 'Audit Network Policy Server', 'Audit Other Logon/Logoff Events', 'Audit Special Logon']],
    ['Object Access', ['Audit Application Generated', 'Audit Certification Services', 'Audit Detailed File Share', 'Audit File Share', 'Audit File System', 'Audit Filtering Platform Connection', 'Audit Filtering Platform Packet Drop', 'Audit Handle Manipulation', 'Audit Kernel Object', 'Audit Other Object Access Events', 'Audit Registry', 'Audit Removable Storage', 'Audit SAM', 'Audit Central Access Policy Staging']],
    ['Policy Change', ['Audit Audit Policy Change', 'Audit Authentication Policy Change', 'Audit Authorization Policy Change', 'Audit Filtering Platform Policy Change', 'Audit MPSSVC Rule-Level Policy Change', 'Audit Other Policy Change Events']],
    ['Privilege Use', ['Audit Non Sensitive Privilege Use', 'Audit Other Privilege Use Events', 'Audit Sensitive Privilege Use']],
    ['System', ['Audit IPsec Driver', 'Audit Other System Events', 'Audit Security State Change', 'Audit Security System Extension', 'Audit System Integrity']],
    ['Global Object Access Auditing', ['File system', 'Registry']]
  ];
  const ALRULES = {
    exe: [['Allow', 'Everyone', '(Default Rule) All files located in the Program Files folder', 'Path'], ['Allow', 'Everyone', '(Default Rule) All files located in the Windows folder', 'Path'], ['Allow', 'BUILTIN\\Administrators', '(Default Rule) All files', 'Path']],
    msi: [['Allow', 'Everyone', '(Default Rule) All digitally signed Windows Installer files', 'Publisher'], ['Allow', 'Everyone', '(Default Rule) All Windows Installer files in %systemdrive%\\Windows\\Installer', 'Path'], ['Allow', 'BUILTIN\\Administrators', '(Default Rule) All Windows Installer files', 'Path']],
    script: [['Allow', 'Everyone', '(Default Rule) All scripts located in the Program Files folder', 'Path'], ['Allow', 'Everyone', '(Default Rule) All scripts located in the Windows folder', 'Path'], ['Allow', 'BUILTIN\\Administrators', '(Default Rule) All scripts', 'Path']],
    appx: [['Allow', 'Everyone', '(Default Rule) All signed packaged apps', 'Publisher']]
  };
  const ALNAME = { exe: 'Executable Rules', msi: 'Windows Installer Rules', script: 'Script Rules', appx: 'Packaged app Rules' };

  // ---- the tree ----
  const sui = { sel: 'pw', open: { root: 1, acct: 1, local: 1 }, pick: null, back: [], fwd: [] };
  const SPPAR = { acct: 'root', pw: 'acct', lock: 'acct', krb: 'acct', local: 'root', audit: 'local', rights: 'local', opts: 'local', wf: 'root', wflgpo: 'wf', nlm: 'root', pk: 'root', srp: 'root', acp: 'root', al: 'acp', ipsec: 'root', aa: 'root', aasys: 'aa' };
  const spParent = id => { const [k, v] = gk(id); return id === 'root' ? null : v ? (k === 'pk' ? 'pk' : k === 'srp' ? 'srp' : k === 'al' ? 'al' : 'aasys') : SPPAR[id] || 'root'; };
  const LOCKED = over(I.rec, B.lock), ICSEC = S.app('secpol', 16);
  function spTree(c) {
    const x = X(c), n = (id, d, icon, label, key, kids) => node(sui, id, d, icon, label, key, kids);
    return `<div class="tn top ${sui.sel === 'root' ? 'sel' : ''}" data-act="sel" data-id="root" data-x="sp.root"><span class="tw"></span><span class="ti">${ICSEC}</span>Security Settings</div>` +
      n('acct', 1, I.folder, 'Account Policies', 'sp.acct', true) + (!sui.open.acct ? '' : n('pw', 2, I.folder, 'Password Policy', 'sp.pw') + n('lock', 2, I.folder, 'Account Lockout Policy', 'sp.lock') + (isDC(c) ? n('krb', 2, I.folder, 'Kerberos Policy', 'sp.krb') : '')) +
      n('local', 1, I.folder, 'Local Policies', 'sp.local', true) + (!sui.open.local ? '' : n('audit', 2, I.folder, 'Audit Policy', 'sp.audit') + n('rights', 2, I.folder, 'User Rights Assignment', 'sp.rights') + n('opts', 2, I.folder, 'Security Options', 'sp.opts')) +
      n('wf', 1, I.folder, 'Windows Defender Firewall with Advanced Security', 'sp.wf', true) + (!sui.open.wf ? '' : n('wflgpo', 2, S.app('wfas', 16), 'Windows Defender Firewall with Advanced Security - Local Group Policy Object', 'sp.wf')) +
      n('nlm', 1, I.folder, 'Network List Manager Policies', 'sp.nlm') +
      n('pk', 1, I.folder, 'Public Key Policies', 'sp.pk', true) + (!sui.open.pk ? '' : n('pk:efs', 2, I.folder, 'Encrypting File System', 'sp.pk') + n('pk:dp', 2, I.folder, 'Data Protection', 'sp.pk') + n('pk:bl', 2, I.folder, 'BitLocker Drive Encryption', 'sp.pk')) +
      n('srp', 1, I.folder, 'Software Restriction Policies', 'sp.srp', !!x.misc.srp) + (!sui.open.srp || !x.misc.srp ? '' : n('srp:levels', 2, I.folder, 'Security Levels', 'sp.srp') + n('srp:rules', 2, I.folder, 'Additional Rules', 'sp.srp')) +
      n('acp', 1, I.folder, 'Application Control Policies', 'sp.applocker', true) + (!sui.open.acp ? '' : n('al', 2, I.folder, 'AppLocker', 'sp.applocker', true) + (!sui.open.al ? '' : Object.keys(ALNAME).map(k => n('al:' + k, 3, I.rec, ALNAME[k], 'sp.applocker.rules')).join(''))) +
      n('ipsec', 1, I.folder, 'IP Security Policies on Local Computer', 'sp.ipsec') +
      n('aa', 1, I.folder, 'Advanced Audit Policy Configuration', 'sp.adv', true) + (!sui.open.aa ? '' : n('aasys', 2, I.folder, 'System Audit Policies - Local Group Policy Object', 'sp.adv', true) + (!sui.open.aasys ? '' : ADV.map((a, i) => n('aa:' + i, 3, I.folder, a[0], 'sp.adv.cat')).join('')));
  }
  const spPolicies = (c, sel) => sel === 'pw' ? PW : sel === 'lock' ? LOCK : sel === 'krb' && isDC(c) ? KRB : sel === 'audit' ? AUD : sel === 'opts' ? OPTS : null;
  const PH = [['Policy', 'sp.col.policy'], ['Security Setting', 'sp.col.setting']];
  const NLM = [['brightwave.local', 'The office network: the domain was found on it', 'sp.nlm'], ['Unidentified Networks', 'Networks Windows could not identify', 'sp.nlm'], ['Identifying Networks', 'Networks Windows is still trying to identify', 'sp.nlm'], ['All Networks', 'Settings for every network this computer connects to', 'sp.nlm']];
  const PKOBJ = [['Certificate Services Client - Certificate Enrollment Policy', 'sp.pk'], ['Certificate Path Validation Settings', 'sp.pk'], ['Certificate Services Client - Auto-Enrollment', 'sp.pk.autoenroll']];
  function spRight(c) {
    const x = X(c), sel = sui.sel, [k, v] = gk(sel), row = (id, icon, label, key, more) => tr(sui, id, key, icon, [h(label)].concat(more || []));
    const ND = [['Name', 'sp.col.policy'], ['Description', 'sp.col.setting']];
    const pols = spPolicies(c, sel);
    if (pols) return list(SP, PH, pols.map((p, i) => tr(sui, 'p:' + i, p.x, polLock(c, p) ? LOCKED : I.rec, [h(p.n), h(polShow(p, polVal(c, p)))], polLock(c, p) ? 'sp-gpo' : '')));
    if (sel === 'rights') return list(SP, PH, RIGHTS.map((r, i) => tr(sui, 'r:' + i, r[3], rightLock(c, r) ? LOCKED : I.rec, [h(r[0]), h(rightVal(c, r).map(pname).join(', '))], rightLock(c, r) ? 'sp-gpo' : '')));
    if (sel === 'root') return list(SP, ND, [row('acct', I.folder, 'Account Policies', 'sp.acct', ['Password and account lockout policies']), row('local', I.folder, 'Local Policies', 'sp.local', ['Auditing, user rights and security options policies']), row('wf', I.folder, 'Windows Defender Firewall with Advanced Security', 'sp.wf', ['Windows Defender Firewall with Advanced Security']), row('nlm', I.folder, 'Network List Manager Policies', 'sp.nlm', ['Network name, icon and location group policies.']), row('pk', I.folder, 'Public Key Policies', 'sp.pk', ['']), row('srp', I.folder, 'Software Restriction Policies', 'sp.srp', ['']), row('acp', I.folder, 'Application Control Policies', 'sp.applocker', ['Application Control Policies']), row('ipsec', I.folder, 'IP Security Policies on Local Computer', 'sp.ipsec', ['Internet Protocol Security (IPsec) Administration. Manage IPsec policies for secure communication with other computers.']), row('aa', I.folder, 'Advanced Audit Policy Configuration', 'sp.adv', ['Advanced Audit Policy Configuration'])]);
    if (sel === 'acct') return list(SP, ND, [row('pw', I.folder, 'Password Policy', 'sp.pw', ['Password Policy']), row('lock', I.folder, 'Account Lockout Policy', 'sp.lock', ['Account Lockout Policy'])].concat(isDC(c) ? [row('krb', I.folder, 'Kerberos Policy', 'sp.krb', ['Kerberos Policy'])] : []));
    if (sel === 'local') return list(SP, ND, [row('audit', I.folder, 'Audit Policy', 'sp.audit', ['Audit Policy']), row('rights', I.folder, 'User Rights Assignment', 'sp.rights', ['User Rights Assignment']), row('opts', I.folder, 'Security Options', 'sp.opts', ['Security Options'])]);
    if (sel === 'wf' || sel === 'wflgpo') return page(SP, `<h3>Windows Defender Firewall with Advanced Security</h3><p>Windows Defender Firewall with Advanced Security provides network security for Windows computers. The rules shown here are the ones stored in this computer's <b>local Group Policy object</b>; the full list of rules that are actually in force is in the firewall console itself.</p><p><button class="btn" data-act="openwf" data-x="sp.wf">Open Windows Defender Firewall with Advanced Security</button></p><p class="muted">No firewall rules are defined in the local Group Policy object of ${h(c.name)}.</p>`, 'sp.wf');
    if (sel === 'nlm') return list(SP, [['Network Name', 'sp.nlm'], ['Description', 'sp.nlm']], NLM.map((r, i) => row('n:' + i, I.rec, r[0], r[2], [h(r[1])])));
    if (sel === 'pk') return list(SP, [['Object Type', 'sp.pk']], [row('pk:efs', I.folder, 'Encrypting File System', 'sp.pk'), row('pk:dp', I.folder, 'Data Protection', 'sp.pk'), row('pk:bl', I.folder, 'BitLocker Drive Encryption', 'sp.pk')].concat(PKOBJ.map((o, i) => row('k:' + i, I.rec, o[0], o[1]))));
    if (k === 'pk') return list(SP, [['Issued To', 'sp.pk'], ['Issued By', 'sp.pk'], ['Expiration Date', 'sp.pk'], ['Intended Purposes', 'sp.pk']], [], v === 'bl' ? 'There are no BitLocker data recovery agents defined on this computer.' : 'There are no items to show in this view.');
    if (sel === 'srp') return x.misc.srp ? list(SP, [['Object Type', 'sp.srp']], [row('srp:levels', I.folder, 'Security Levels', 'sp.srp'), row('srp:rules', I.folder, 'Additional Rules', 'sp.srp'), row('s:0', I.rec, 'Enforcement', 'sp.srp'), row('s:1', I.rec, 'Designated File Types', 'sp.srp'), row('s:2', I.rec, 'Trusted Publishers', 'sp.srp')]) : page(SP, '<h3>No Software Restriction Policies Defined</h3><p>Software restriction policies are not defined in this Group Policy Object. If you define software restriction policies in this Group Policy Object, they will override inherited policy settings from other Group Policy Objects.</p><p>To define software restriction policies, in the <b>Action</b> menu, click <b>New Software Restriction Policies</b>.</p>', 'sp.srp');
    if (sel === 'srp:levels') return list(SP, [['Name', 'sp.srp'], ['Description', 'sp.srp']], [['Disallowed', 'Software will not run, regardless of the access rights of the user.'], ['Basic User', 'Allows programs to execute as a user that does not have Administrator access rights, but can still access resources accessible by normal users.'], ['Unrestricted', 'Software access rights are determined by the access rights of the user. (Default)']].map((r, i) => row('s:l' + i, I.rec, r[0], 'sp.srp', [h(r[1])])));
    if (sel === 'srp:rules') return list(SP, [['Name', 'sp.srp'], ['Type', 'sp.srp'], ['Security Level', 'sp.srp']], [['%HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\SystemRoot%', 'Path', 'Unrestricted'], ['%HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\ProgramFilesDir%', 'Path', 'Unrestricted']].map((r, i) => row('s:r' + i, I.rec, r[0], 'sp.srp', [r[1], r[2]])));
    if (sel === 'acp') return list(SP, ND, [row('al', I.folder, 'AppLocker', 'sp.applocker', ['Application control: which programs, installers, scripts and apps are allowed to run'])]);
    if (sel === 'al') return list(SP, [['Name', 'sp.applocker.rules'], ['Enforcement', 'sp.applocker.rules'], ['Rules', 'sp.applocker.rules']], Object.keys(ALNAME).map(a => row('al:' + a, I.rec, ALNAME[a], 'sp.applocker.rules', ['Not configured', String((x.misc['al.' + a] || []).length)])), '');
    if (k === 'al') return list(SP, [['Action', 'sp.applocker.rules'], ['User', 'sp.applocker.rules'], ['Name', 'sp.applocker.rules'], ['Condition', 'sp.applocker.rules'], ['Exceptions', 'sp.applocker.rules']], (x.misc['al.' + v] || []).map((r, i) => tr(sui, 'ar:' + i, 'sp.applocker.rules', I.rec, [r[0], h(r[1]), h(r[2]), r[3], ''])), 'There are no items to show in this view. Right-click here and choose Create Default Rules before you ever enforce AppLocker.');
    if (sel === 'ipsec') return list(SP, [['Name', 'sp.ipsec'], ['Description', 'sp.ipsec'], ['Policy Assigned', 'sp.ipsec']], []);
    if (sel === 'aa') return list(SP, ND, [row('aasys', I.folder, 'System Audit Policies - Local Group Policy Object', 'sp.adv', [''])]);
    if (sel === 'aasys') return list(SP, [['Name', 'sp.adv.cat']], ADV.map((a, i) => row('aa:' + i, I.folder, a[0], 'sp.adv.cat')));
    if (k === 'aa') return list(SP, [['Subcategory', 'sp.adv.sub'], ['Audit Events', 'sp.adv.sub']], ADV[+v][1].map((s, i) => tr(sui, 'as:' + v + '.' + i, 'sp.adv.sub', I.rec, [h(s), h(x.adv[s] || 'Not Configured')])));
    return list(SP, ND, []);
  }

  S.views.secpol = {
    render(root) {
      const c = S.host(SP);
      if (sui.sel === 'krb' && !isDC(c)) sui.sel = 'pw';
      const pols = spPolicies(c, sui.sel), n = pols ? pols.length : sui.sel === 'rights' ? RIGHTS.length : 0;
      root.innerHTML = frame({
        app: SP, p: 'sp', title: SPN, tree: spTree(c), right: spRight(c),
        tools: tb('back', 'back', 'Back', 'sp.tb.back', !sui.back.length) + tb('fwd', 'fwd', 'Forward', 'sp.tb.back', !sui.fwd.length) + tb('up', 'up', 'Up one level', 'sp.tb.up', !spParent(sui.sel)) + '<span class="tsep"></span>' +
          tb('props', 'props', 'Properties', 'sp.m.props') + tb('export', 'exportlist', 'Export List…', 'sp.tb.export') + tb('help', 'help', 'Help', 'sp.window'),
        status: `<span>${h(c.name)}${isDC(c) ? ' (domain controller)' : ''}</span><span>${n ? n + ' policies' : ''}</span><span>Tip: double-click a policy · the Explain tab says what it does · a padlock = set by Group Policy</span>`
      });
      root.onclick = e => { const a = e.target.closest('[data-act]'); if (a) return spAct(a.dataset.act, a.dataset.id, e, a); pickRow(sui, root, e); };
      root.ondblclick = e => { const r = e.target.closest('tr[data-id]'); if (r) spOpen(r.dataset.id); };
      root.oncontextmenu = e => {
        e.stopPropagation();
        const r = pickRow(sui, root, e), tn = e.target.closest('.tn[data-id]');
        if (r) S.ctx(e, spMenu(r.dataset.id)); else if (tn) S.ctx(e, spMenu(tn.dataset.id)); else if (e.target.closest('.mmc-list, .sec-page')) S.ctx(e, spMenu(sui.sel));
        else e.preventDefault();
      };
    }
  };
  const spIsRow = id => ['p', 'r', 'n', 'k', 's', 'ar', 'as'].includes(gk(id)[0]) && gk(id)[1] !== '';
  function spOpen(id) {
    const c = S.host(SP), [k, v] = gk(id);
    if (k === 'p' && v !== '') return polDlg(c, spPolicies(c, sui.sel)[+v]);
    if (k === 'r' && v !== '') return rightDlg(c, RIGHTS[+v]);
    if (k === 'as') { const [a, b] = v.split('.'); return advDlg(c, ADV[+a][1][+b]); }
    if (k === 'n') return nlmDlg(c, NLM[+v]);
    if (k === 'k') return +v === 2 ? autoEnrollDlg(c) : S.alert(PKOBJ[+v][0] + ' Properties', '<b>Configuration Model:</b> Not Configured<br><br>This setting is managed for the whole company by Group Policy from the domain, not on each computer. Nothing is defined in the local policy of ' + h(c.name) + '.');
    if (k === 's' || k === 'ar') return S.explain(k === 's' ? 'sp.srp' : 'sp.applocker.rules', true);
    go(sui, id); sui.open[id] = 1; const up = spParent(id); if (up) sui.open[up] = 1; S.render(SP);
  }
  function spAct(name, id, e, el) {
    if (std(name, e, el, { app: SP, p: 'sp', name: SPN })) return;
    const t = sui.pick || sui.sel;
    if (name === 'm-action') return S.ctx(e, spMenu(t), el);
    if (name === 'help') return S.explain('sp.window', true);
    if (name === 'openwf') return S.views.wfas ? S.openLike('wfas', SP) : S.alert(SPN, 'Windows Defender Firewall with Advanced Security is not available.');
    if (name === 'props') return spIsRow(t) ? spOpen(t) : S.alert(SPN, 'Select a policy in the list first, then choose Properties.');
    if (name === 'export') return S.toast('The list was exported to a text file — handy for comparing two servers or attaching to a change record.', '', SPN);
    if (name === 'sel') { go(sui, id); sui.open[id] = 1; }
    else if (name === 'tog') sui.open[id] = !sui.open[id];
    else if (name === 'back') step(sui, sui.back, sui.fwd);
    else if (name === 'fwd') step(sui, sui.fwd, sui.back);
    else if (name === 'up') go(sui, spParent(sui.sel));
    S.render(SP);
  }
  function spMenu(id) {
    const c = S.host(SP), x = X(c), [k, v] = gk(id), help = { label: 'Help', onClick: () => S.explain('sp.window', true) }, refresh = { label: 'Refresh', onClick: () => S.render(SP) };
    if (spIsRow(id)) return [{ label: 'Properties', bold: true, x: 'sp.m.props', onClick: () => spOpen(id) }, { sep: 1 }, help];
    if (id === 'root') return [{ label: 'Import Policy…', disabled: true }, { label: 'Export Policy…', x: 'sp.m.exportpol', onClick: () => { S.did(`Exported the security policy of ${c.name}`, '<p>The local security settings were written to an <b>.inf</b> security template. The same file can be imported on another server, or compared against it with <code>secedit /analyze</code> — a quick way to find the one setting that differs between two servers that "should be identical".</p>'); S.alert(SPN, 'The security policy was exported to <b>C:\\Temp\\' + h(c.name) + '-secpol.inf</b>.'); } }, { label: 'Reload', onClick: () => S.render(SP) }, { sep: 1 }, help];
    if (id === 'srp') return [{ label: 'New Software Restriction Policies', x: 'sp.srp', disabled: !!x.misc.srp, onClick: () => { if (!S.handsOn(SP)) return readOnly(SP, SPN); x.misc.srp = true; sui.open.srp = 1; S.did(`Created Software Restriction Policies on ${c.name}`, '<p>The default security level is <b>Unrestricted</b>, so nothing is blocked yet. Software Restriction Policies are the old way of controlling which programs may run; new deployments use <b>AppLocker</b> or Windows Defender Application Control instead.</p>'); S.commit(); } }, { label: 'Delete Software Restriction Policies', disabled: !x.misc.srp, onClick: () => { x.misc.srp = false; if (gk(sui.sel)[0] === 'srp') sui.sel = 'srp'; S.commit(); } }, { sep: 1 }, refresh, help];
    if (k === 'al' && v) return [{ label: 'Create New Rule…', disabled: true }, { label: 'Automatically Generate Rules…', disabled: true }, { label: 'Create Default Rules', x: 'sp.applocker.default', disabled: (x.misc['al.' + v] || []).length > 0, onClick: () => { if (!S.handsOn(SP)) return readOnly(SP, SPN); x.misc['al.' + v] = ALRULES[v]; S.did(`Created the default AppLocker ${ALNAME[v].toLowerCase()} on ${c.name}`, '<p>The default rules allow everything in <b>Windows</b> and <b>Program Files</b> for everyone, and anything at all for administrators. They exist so that turning AppLocker on does not lock Windows itself out.</p><p>Nothing is blocked yet: enforcement is still "Not configured", and the <b>Application Identity</b> service must be running before AppLocker does anything.</p>'); S.commit(); } }, { sep: 1 }, { label: 'Clear Policy', disabled: !(x.misc['al.' + v] || []).length, onClick: () => { delete x.misc['al.' + v]; S.commit(); } }, refresh, help];
    if (id === 'al') return [{ label: 'Configure Rule Enforcement', disabled: true }, { label: 'Import Policy…', disabled: true }, { label: 'Export Policy…', disabled: true }, { label: 'Clear Policy', disabled: true }, { sep: 1 }, refresh, help];
    if (id === 'ipsec') return [{ label: 'Create IP Security Policy…', disabled: true }, { label: 'Manage IP filter lists and filter actions…', disabled: true }, { sep: 1 }, refresh, help];
    if (id === 'wf' || id === 'wflgpo') return [{ label: 'Open the firewall console', x: 'sp.wf', onClick: () => spAct('openwf') }, { sep: 1 }, help];
    return [{ label: 'Open', onClick: () => spOpen(id) }, { sep: 1 }, { label: 'Export List…', x: 'sp.tb.export', onClick: () => spAct('export') }, refresh, help];
  }

  // The Explain tab shows what the Coach knows about that policy.
  const explainTab = (title, key) => { const e = (S.X || {})[key] || {}; return `<div class="sp-explain"><b>${h(title)}</b>${e.d || ''}${e.real ? '<p><b>In a real company:</b> ' + e.real + '</p>' : ''}${e.warn ? '<p><b>Careful:</b> ' + e.warn + '</p>' : ''}</div>`; };
  const gpoNote = by => `<div class="sp-note" data-x="sp.gpo">${S.ic('lock')}<span>This setting is defined by domain-level policy (<b>${h(by)}</b>) and cannot be changed here. A local change would be overwritten at the next Group Policy refresh, so Windows does not allow one.</span></div>`;
  const NUMLBL = { 'Enforce password history': 'Keep password history for:', 'Maximum password age': 'Password will expire in:', 'Minimum password age': 'Password can be changed after:', 'Minimum password length': 'Password must be at least:', 'Account lockout duration': 'Account is locked out for:', 'Account lockout threshold': 'Account will lock out after:', 'Reset account lockout counter after': 'Reset account lockout counter after:', 'Interactive logon: Machine inactivity limit': 'Machine will be locked after:' };
  function polDlg(c, p) {
    const by = polLock(c, p), v0 = polVal(c, p), dis = by ? 'disabled' : '';
    const d = { v: v0 == null ? (p.t === 'N' ? 0 : p.t === 'E' ? '' : p.t === 'L' ? '' : '') : v0, s: /Success/.test(v0 || ''), f: /Failure/.test(v0 || '') };
    const editor = () => {
      const head = `<div class="sp-head">${by ? LOCKED : I.rec}<b>${h(p.n)}</b></div>`;
      let body;
      if (p.t === 'E') body = ['Enabled', 'Disabled'].map(o => `<label class="ck"><input type="radio" name="spv" data-f="v" value="${o}" ${d.v === o ? 'checked' : ''} ${dis}><span>${o}</span></label>`).join('');
      else if (p.t === 'A') body = `<p>Audit these attempts:</p><label class="ck"><input type="checkbox" data-f="s" ${d.s ? 'checked' : ''} ${dis}><span>Success</span></label><label class="ck"><input type="checkbox" data-f="f" ${d.f ? 'checked' : ''} ${dis}><span>Failure</span></label>`;
      else if (p.t === 'N') body = `<label>${h(NUMLBL[p.n] || 'Value:')}<span class="inline sp-num"><input type="number" data-f="v" min="0" max="99999" value="${h(d.v)}" ${dis}><span>${h(p.u)}</span></span></label>`;
      else if (p.t === 'L') body = `<label>Setting:<select data-f="v" ${dis}>${v0 == null ? '<option value="">Not Defined</option>' : ''}${p.u.map(o => `<option ${d.v === o ? 'selected' : ''}>${h(o)}</option>`).join('')}</select></label>`;
      else if (p.t === 'M') body = `<label>One entry per line:<textarea data-f="v" rows="6" ${dis}>${h(d.v)}</textarea></label>`;
      else body = `<label>Value:<input type="text" data-f="v" value="${h(d.v)}" ${dis}></label>`;
      return head + `<div data-x="${p.x}">${body}</div>` + (by ? gpoNote(by) : v0 == null ? '<p class="muted">This policy is currently <b>Not Defined</b>: Windows uses its built-in behaviour.</p>' : '');
    };
    tabDlg(p.n + ' Properties', [['Local Security Setting', p.x, editor], ['Explain', p.x, () => explainTab(p.n, p.x)]], {
      d, width: 440, cls: 'sp-dlg', apply: by ? null : () => {
        if (!S.handsOn(SP)) return readOnly(SP, SPN);
        let v = d.v;
        if (p.t === 'A') v = d.s && d.f ? SF : d.s ? 'Success' : d.f ? 'Failure' : NOA;
        else if (p.t === 'N') { v = Math.round(+v); if (!(v >= 0) || v > 99999) return stop(SPN, 'The value entered is not valid. Enter a number between 0 and 99999.'); }
        else if (p.t === 'E' || p.t === 'L') { if (!v) return; }
        else if (p.t === 'T') { v = String(v).trim(); if (LINKED[p.n] && !/^[^\\/"\[\]:;|=,+*?<>@]{1,20}$/.test(v)) return stop(SPN, 'The account name is not valid. A user name cannot be longer than 20 characters or contain any of the following characters:<br><code>" / \\ [ ] : ; | = , + * ? &lt; &gt; @</code>'); }
        if (v === v0) return;
        if (LINKED[p.n]) LINKED[p.n].set(c, v); else X(c).pol[p.n] = v;
        S.did(`Changed a security setting on ${c.name}`, `<p><b>${h(p.n)}</b> is now <b>${h(polShow(p, v))}</b> (it was ${h(polShow(p, v0))}).</p><p>A local security setting applies to this one computer, takes effect at once or at the next sign-in, and loses against any <b>Group Policy</b> that sets the same thing. That is why in a company these are set once in a GPO for every server, not machine by machine — a hand-changed setting on one server is exactly the kind of difference that is impossible to find six months later.</p>`);
        S.commit();
      }
    });
  }
  function rightDlg(c, r) {
    const by = rightLock(c, r), d = { list: rightVal(c, r).slice(), sel: null };
    const editor = () => `<div class="sp-head">${by ? LOCKED : I.rec}<b>${h(r[0])}</b></div><div class="pick-list sp-who" data-x="${r[3]}">${d.list.map((p, i) => `<div class="sp-whor ${d.sel === i ? 'sel' : ''}" data-i="${i}">${S.ic(S.obj(p) && S.obj(p).type === 'user' ? 'user' : 'group')}${h(pname(p))}</div>`).join('') || '<div class="pick-none">Nobody holds this right.</div>'}</div>
      <div class="btnrow"><button class="btn" data-w="add" data-x="sp.right.add" ${by ? 'disabled' : ''}>Add User or Group…</button><button class="btn" data-w="rem" data-x="sp.right.remove" ${by || d.sel == null ? 'disabled' : ''}>Remove</button></div>${by ? gpoNote(by) : ''}`;
    const m = tabDlg(r[0] + ' Properties', [['Local Security Setting', r[3], editor], ['Explain', r[3], () => explainTab(r[0], r[3])]], {
      d, width: 440, cls: 'sp-dlg',
      wire: mm => {
        mm.$$('.sp-whor').forEach(el => el.onclick = () => { d.sel = +el.dataset.i; mm.draw(); });
        const add = mm.$('[data-w=add]'), rem = mm.$('[data-w=rem]');
        if (add) add.onclick = () => pickWho(c, { locals: isDC(c) ? [] : luState(c).users.map(u => u.name).concat(luState(c).groups.map(g => g.name)), localIcon: 'group', wellKnown: true, x: 'sp.right.add', onPick: ps => { ps.forEach(p => { if (!d.list.includes(p)) d.list.push(p); }); mm.draw(); } });
        if (rem) rem.onclick = () => { d.list.splice(d.sel, 1); d.sel = null; mm.draw(); };
      },
      apply: by ? null : () => {
        if (!S.handsOn(SP)) return readOnly(SP, SPN);
        const old = rightVal(c, r);
        if (old.join('|') === d.list.join('|')) return;
        if (r[0] === 'Allow log on locally' && !d.list.includes(A)) return stop(SPN, 'The Administrators group must be granted the <b>Allow log on locally</b> right. Without it, nobody could sign in at this computer to repair it.');
        X(c).rights[r[0]] = d.list.slice();
        const added = d.list.filter(p => !old.includes(p)), gone = old.filter(p => !d.list.includes(p));
        S.did(`Changed who holds "${r[0]}" on ${c.name}`, `<p>${added.length ? 'Added: <b>' + added.map(p => h(pname(p))).join(', ') + '</b>. ' : ''}${gone.length ? 'Removed: <b>' + gone.map(p => h(pname(p))).join(', ') + '</b>.' : ''}</p><p>A <b>user right</b> says what an account may <i>do to the computer itself</i> — sign in, shut it down, run as a service — which is different from a permission on a file. Always give a right to a <b>group</b>, then manage the people through the group.</p>${/Deny/.test(r[0]) ? '<p><gl-i class=warn></gl-i> A <b>Deny</b> right beats the matching Allow right. Putting a group you are a member of in here locks you out too.</p>' : ''}<p>It takes effect the next time those accounts sign in.</p>`);
        S.commit();
      }
    });
    return m;
  }
  function advDlg(c, sub) {
    const x = X(c), cur = x.adv[sub] || '', d = { on: !!cur, s: /Success/.test(cur), f: /Failure/.test(cur) };
    tabDlg(sub + ' Properties', [['Policy', 'sp.adv.sub', () => `<div class="sp-head">${I.rec}<b>${h(sub)}</b></div><label class="ck"><input type="checkbox" data-f="on" ${d.on ? 'checked' : ''}><span>Configure the following audit events:</span></label><div class="sp-ind"><label class="ck"><input type="checkbox" data-f="s" ${d.s ? 'checked' : ''}><span>Success</span></label><label class="ck"><input type="checkbox" data-f="f" ${d.f ? 'checked' : ''}><span>Failure</span></label></div>`], ['Explain', 'sp.adv.sub', () => explainTab(sub, 'sp.adv.sub')]], {
      d, width: 420, cls: 'sp-dlg', apply: () => {
        if (!S.handsOn(SP)) return readOnly(SP, SPN);
        const v = !d.on ? '' : d.s && d.f ? 'Success and Failure' : d.s ? 'Success' : d.f ? 'Failure' : 'No Auditing';
        if (v === cur) return;
        if (v) x.adv[sub] = v; else delete x.adv[sub];
        S.did(`Set "${sub}" to ${v || 'Not Configured'} on ${c.name}`, '<p>The <b>advanced</b> audit policy splits the nine old audit categories into more than fifty subcategories, so you can record exactly what you need — for example account lockouts without every single logon.</p><p>What is audited ends up in the <b>Security</b> log in Event Viewer. More auditing means a fuller log, so decide what you will actually read.</p>');
        S.commit();
      }
    });
  }
  function nlmDlg(c, r) {
    const x = X(c), key = 'nlm.' + r[0], d = { loc: x.misc[key] || 'Not configured' };
    tabDlg(r[0] + ' Properties', [['Network Location', 'sp.nlm', () => `<fieldset><legend>Location type</legend>${['Not configured', 'Private', 'Public'].map(o => `<label class="ck"><input type="radio" name="nl" data-f="loc" value="${o}" ${d.loc === o ? 'checked' : ''} ${r[0] === S.DOMAIN ? 'disabled' : ''}><span>${o}</span></label>`).join('')}</fieldset><fieldset><legend>User permissions</legend><label class="ck"><input type="radio" checked disabled><span>Not configured</span></label><label class="ck"><input type="radio" disabled><span>User can change location</span></label><label class="ck"><input type="radio" disabled><span>User cannot change location</span></label></fieldset>${r[0] === S.DOMAIN ? '<p class="muted">A network on which the domain was found always uses the <b>Domain</b> profile. That cannot be changed.</p>' : ''}`]], {
      d, width: 400, cls: 'sp-dlg', apply: () => {
        if (d.loc === (x.misc[key] || 'Not configured')) return;
        if (!S.handsOn(SP)) return readOnly(SP, SPN);
        x.misc[key] = d.loc;
        S.did(`Network location for "${r[0]}" on ${c.name}: ${d.loc}`, '<p>The location decides which <b>firewall profile</b> a network gets. A server whose network adapter loses sight of the domain controllers falls back to "Unidentified network" — <b>Public</b> by default — and the stricter public firewall rules then block file sharing and remote management. That is a classic cause of "the server is up but nothing can reach it".</p>');
        S.commit();
      }
    });
  }
  function autoEnrollDlg(c) {
    const x = X(c), d = { m: x.misc.autoenroll || 'Not configured' };
    tabDlg('Certificate Services Client - Auto-Enrollment Properties', [['Enrollment Policy Configuration', 'sp.pk.autoenroll', () => `<p>Enroll user and computer certificates automatically</p><label>Configuration Model:<select data-f="m">${['Not configured', 'Enabled', 'Disabled'].map(o => `<option ${d.m === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label><label class="ck"><input type="checkbox" disabled ${d.m === 'Enabled' ? 'checked' : ''}><span>Renew expired certificates, update pending certificates, and remove revoked certificates</span></label><label class="ck"><input type="checkbox" disabled ${d.m === 'Enabled' ? 'checked' : ''}><span>Update certificates that use certificate templates</span></label>`]], {
      d, width: 440, cls: 'sp-dlg', apply: () => {
        if (d.m === (x.misc.autoenroll || 'Not configured')) return;
        if (!S.handsOn(SP)) return readOnly(SP, SPN);
        x.misc.autoenroll = d.m;
        S.did(`Certificate auto-enrollment on ${c.name}: ${d.m}`, '<p>With auto-enrollment <b>enabled</b>, the computer asks the company\'s certification authority for its certificates by itself and renews them before they expire. It is the difference between "certificates just work" and a calendar reminder that somebody forgets.</p><p>Companies switch this on for everyone in a domain GPO rather than on single machines.</p>');
        S.commit();
      }
    });
  }

  // A wizard: a dialog with the list of steps on the left and Back / Next / Cancel below.
  // o = { title, names: {id: label}, steps() -> [ids], page(id) -> html, wire(id, m), read(id, m) -> false to stay, finish(m), last }
  function wizard(o) {
    let i = 0;
    const m = S.modal({
      title: o.title, width: o.width || 580, cls: 'sec-wiz', body: '', buttons: [
        { label: '< Back', onClick: () => { if (i > 0) { i--; draw(); } return false; } },
        { label: 'Next >', primary: true, onClick: () => { const st = o.steps(); if (o.read && o.read(st[i], m) === false) return false; if (i < st.length - 1) { i++; draw(); return false; } return o.finish(m); } },
        { label: 'Cancel' }]
    });
    const btns = m.$$('.modal-foot .btn');
    function draw() {
      const st = o.steps();
      m.body.innerHTML = `<div class="sec-wz"><div class="sec-wz-steps"><b>Steps:</b>${st.map((s, k) => `<div class="${k === i ? 'on' : ''}">${h(o.names[s])}</div>`).join('')}</div><div class="sec-wz-page frm">${o.page(st[i], m)}</div></div>`;
      btns[0].disabled = i === 0; btns[1].textContent = i === st.length - 1 ? (o.last || 'Finish') : 'Next >';
      if (o.wire) o.wire(st[i], m);
    }
    m.redraw = draw;
    draw();
    return m;
  }

  // ===========================================================================
  // 2. WINDOWS DEFENDER FIREWALL WITH ADVANCED SECURITY (wf.msc)
  // ===========================================================================
  const WF = 'wfas', WFN = 'Windows Defender Firewall with Advanced Security';
  const ANY = 'Any', SVCHOST = '%SystemRoot%\\system32\\svchost.exe', SYS = 'System', RPCD = 'RPC Dynamic Ports', RPCE = 'RPC Endpoint Mapper';
  const PROFN = { domain: 'Domain', private: 'Private', public: 'Public' }, PROFK = ['domain', 'private', 'public'];
  // The Control Panel's part of this computer's state (apps-cpl.js). Remote Desktop is switched on for every server (server-core.js).
  const cplOf = c => { if (S.isServer(c) && S.srv) S.srv(c.id); const all = S.ext('cpl'); return all[c.id] || (all[c.id] = {}); };
  // The three on/off switches — the very same object the Control Panel reads and writes.
  function fwSw(c) { const x = cplOf(c); if (!x.fw || typeof x.fw !== 'object') x.fw = { domain: true, private: true, public: true }; return x.fw; }
  const activeProf = c => c.issues && c.issues.dhcp ? 'public' : 'domain';    // a computer that cannot see the domain falls back to the Public profile
  // "Allow an app through the firewall" in the Control Panel ticks whole GROUPS of rules: [domain, private, public]. Same defaults as there.
  const CPG = { 'Core Networking': [1, 1, 1], 'Delivery Optimization': [1, 1, 1], 'File and Printer Sharing': [1, 0, 0], 'Network Discovery': [1, 1, 0], 'Remote Assistance': [1, 1, 0], 'Remote Event Log Management': [1, 0, 0], 'Remote Service Management': [1, 0, 0], 'Windows Defender Firewall Remote Management': [0, 0, 0], 'Windows Management Instrumentation (WMI)': [1, 0, 0], 'Windows Remote Management': [1, 0, 0] };
  function cpGroup(c, g) {
    const x = cplOf(c);
    if (x.fwApps && x.fwApps[g]) return x.fwApps[g];
    if (g === 'Remote Desktop') { const on = S.isServer(c) ? x.rdp !== false : !!x.rdp; return [on ? 1 : 0, on ? 1 : 0, 0]; }   // follows System Properties › Remote
    return CPG[g] || null;
  }
  const profStr = a => a.every(Boolean) ? 'All' : PROFK.filter((k, i) => a[i]).map(k => PROFN[k]).join(', ');
  const inProf = (r, p) => r.profile === 'All' || r.profile.split(', ').includes(PROFN[p]);

  // Every rule Windows ships with, plus the ones each installed role added. id is stable, so a change you make can be remembered.
  function baseRules(c) {
    const out = [], srv = S.isServer(c), dc = isDC(c), has = n => S.srvHas(c, n);
    const add = (dir, id, name, group, proto, lport, o) => out.push(Object.assign({ id: dir + ':' + id, dir, name, group, proto, lport: lport == null ? ANY : String(lport), rport: ANY, prog: ANY, laddr: ANY, raddr: ANY, profile: 'All', enabled: true, action: 'Allow', builtin: true, desc: '' }, o));
    const IN = (id, name, group, proto, lport, o) => add('in', id, name, group, proto, lport, o), OUT = (id, name, group, proto, rport, o) => add('out', id, name, group, proto, null, Object.assign({ rport: rport == null ? ANY : String(rport) }, o));
    const off = { enabled: false }, dom = { profile: 'Domain' };
    // ---- inbound: on every Windows computer ----
    const CN = 'Core Networking';
    [['du', 'Destination Unreachable (ICMPv6-In)', 'ICMPv6'], ['frag', 'Destination Unreachable Fragmentation Needed (ICMPv4-In)', 'ICMPv4'], ['igmp', 'Internet Group Management Protocol (IGMP-In)', 'IGMP'], ['ipv6', 'IPv6 (IPv6-In)', 'IPv6'], ['mlq', 'Multicast Listener Query (ICMPv6-In)', 'ICMPv6'], ['nda', 'Neighbor Discovery Advertisement (ICMPv6-In)', 'ICMPv6'], ['nds', 'Neighbor Discovery Solicitation (ICMPv6-In)', 'ICMPv6'], ['ptb', 'Packet Too Big (ICMPv6-In)', 'ICMPv6'], ['pp', 'Parameter Problem (ICMPv6-In)', 'ICMPv6'], ['ra', 'Router Advertisement (ICMPv6-In)', 'ICMPv6'], ['te', 'Time Exceeded (ICMPv6-In)', 'ICMPv6']].forEach(r => IN('cn-' + r[0], CN + ' - ' + r[1], CN, r[2], null, { prog: SYS }));
    IN('cn-dhcp', CN + ' - Dynamic Host Configuration Protocol (DHCP-In)', CN, 'UDP', 68, { rport: '67', prog: SVCHOST });
    IN('cn-dhcp6', CN + ' - Dynamic Host Configuration Protocol for IPv6(DHCPV6-In)', CN, 'UDP', 546, { rport: '547', prog: SVCHOST });
    IN('cn-iphttps', CN + ' - IPHTTPS (TCP-In)', CN, 'TCP', 'IPHTTPS', { prog: SYS });
    IN('cn-teredo', CN + ' - Teredo (UDP-In)', CN, 'UDP', 'Edge Traversal', { prog: SVCHOST });
    IN('cnd-echo4', 'Core Networking Diagnostics - ICMP Echo Request (ICMPv4-In)', 'Core Networking Diagnostics', 'ICMPv4', null, { enabled: false, profile: 'Domain', prog: SYS });
    IN('cnd-echo6', 'Core Networking Diagnostics - ICMP Echo Request (ICMPv6-In)', 'Core Networking Diagnostics', 'ICMPv6', null, { enabled: false, profile: 'Domain', prog: SYS });
    const FP = 'File and Printer Sharing';
    IN('fps-echo4', FP + ' (Echo Request - ICMPv4-In)', FP, 'ICMPv4', null, { prog: SYS, desc: 'Echo Request messages are sent as ping requests to other nodes.' });
    IN('fps-echo6', FP + ' (Echo Request - ICMPv6-In)', FP, 'ICMPv6', null, { prog: SYS });
    IN('fps-llmnr', FP + ' (LLMNR-UDP-In)', FP, 'UDP', 5355, { prog: SVCHOST, raddr: 'Local subnet' });
    IN('fps-nbd', FP + ' (NB-Datagram-In)', FP, 'UDP', 138, { prog: SYS });
    IN('fps-nbn', FP + ' (NB-Name-In)', FP, 'UDP', 137, { prog: SYS });
    IN('fps-nbs', FP + ' (NB-Session-In)', FP, 'TCP', 139, { prog: SYS });
    IN('fps-smb', FP + ' (SMB-In)', FP, 'TCP', 445, { prog: SYS, desc: 'Inbound rule for File and Printer Sharing to allow Server Message Block transmission and reception via Named Pipes. [TCP 445]' });
    IN('fps-spool', FP + ' (Spooler Service - RPC)', FP, 'TCP', RPCD, { prog: '%SystemRoot%\\system32\\spoolsv.exe' });
    IN('fps-spoolep', FP + ' (Spooler Service - RPC-EPMAP)', FP, 'TCP', RPCE, { prog: SVCHOST });
    const RD = 'Remote Desktop';
    IN('rd-shadow', RD + ' - Shadow (TCP-In)', RD, 'TCP', null, { prog: '%SystemRoot%\\system32\\RdpSa.exe' });
    IN('rd-tcp', RD + ' - User Mode (TCP-In)', RD, 'TCP', 3389, { prog: SVCHOST, desc: 'Inbound rule for the Remote Desktop service to allow RDP traffic. [TCP 3389]' });
    IN('rd-udp', RD + ' - User Mode (UDP-In)', RD, 'UDP', 3389, { prog: SVCHOST, desc: 'Inbound rule for the Remote Desktop service to allow RDP traffic. [UDP 3389]' });
    IN('wrm-http', 'Windows Remote Management (HTTP-In)', 'Windows Remote Management', 'TCP', 5985, { prog: SYS, desc: 'Inbound rule for Windows Remote Management via WS-Management. [TCP 5985]' });
    IN('wrmc-http', 'Windows Remote Management - Compatibility Mode (HTTP-In)', 'Windows Remote Management - Compatibility Mode', 'TCP', 80, { prog: SYS, enabled: false });
    [['Remote Event Log Management', 'relm'], ['Remote Service Management', 'rsm']].forEach(g => { IN(g[1] + '-np', g[0] + ' (NP-In)', g[0], 'TCP', 445, { prog: SYS }); IN(g[1] + '-rpc', g[0] + ' (RPC)', g[0], 'TCP', RPCD, { prog: g[1] === 'rsm' ? '%SystemRoot%\\system32\\services.exe' : SVCHOST }); IN(g[1] + '-ep', g[0] + ' (RPC-EPMAP)', g[0], 'TCP', RPCE, { prog: SVCHOST }); });
    const WMI = 'Windows Management Instrumentation (WMI)';
    IN('wmi-dcom', 'Windows Management Instrumentation (DCOM-In)', WMI, 'TCP', 135, { prog: SVCHOST });
    IN('wmi-in', 'Windows Management Instrumentation (WMI-In)', WMI, 'TCP', null, { prog: SVCHOST });
    IN('wmi-async', 'Windows Management Instrumentation (ASync-In)', WMI, 'TCP', null, { prog: '%SystemRoot%\\system32\\wbem\\unsecapp.exe' });
    const FRM = 'Windows Defender Firewall Remote Management';
    IN('fwrm-rpc', FRM + ' (RPC)', FRM, 'TCP', RPCD, { prog: SVCHOST }); IN('fwrm-ep', FRM + ' (RPC-EPMAP)', FRM, 'TCP', RPCE, { prog: SVCHOST });
    const ND = 'Network Discovery';
    [['llmnr', 'LLMNR-UDP-In', 'UDP', 5355], ['nbd', 'NB-Datagram-In', 'UDP', 138], ['nbn', 'NB-Name-In', 'UDP', 137], ['pub', 'Pub-WSD-In', 'UDP', 3702], ['ssdp', 'SSDP-In', 'UDP', 1900], ['upnp', 'UPnP-In', 'TCP', 2869], ['wsde', 'WSD Events-In', 'TCP', 5357], ['wsd', 'WSD-In', 'UDP', 3702]].forEach(r => IN('nd-' + r[0], ND + ' (' + r[1] + ')', ND, r[2], r[3], { prog: r[2] === 'TCP' ? SYS : SVCHOST }));
    IN('do-tcp', 'Delivery Optimization (TCP-In)', 'Delivery Optimization', 'TCP', 7680, { prog: SVCHOST }); IN('do-udp', 'Delivery Optimization (UDP-In)', 'Delivery Optimization', 'UDP', 7680, { prog: SVCHOST });
    IN('mdns', 'mDNS (UDP-In)', 'mDNS', 'UDP', 5353, { prog: SVCHOST });
    [['Remote Scheduled Tasks Management', 'rstm'], ['Performance Logs and Alerts', 'pla']].forEach(g => { IN(g[1] + '-rpc', g[0] + (g[1] === 'pla' ? ' (TCP-In)' : ' (RPC)'), g[0], 'TCP', g[1] === 'pla' ? null : RPCD, { prog: g[1] === 'pla' ? '%SystemRoot%\\system32\\plasrv.exe' : SVCHOST, enabled: false }); IN(g[1] + '-ep', g[0] + (g[1] === 'pla' ? ' (DCOM-In)' : ' (RPC-EPMAP)'), g[0], 'TCP', g[1] === 'pla' ? 135 : RPCE, { prog: SVCHOST, enabled: false }); });
    IN('shut-tcp', 'Inbound Rule for Remote Shutdown (TCP-In)', 'Remote Shutdown', 'TCP', RPCD, { prog: '%SystemRoot%\\system32\\wininit.exe', enabled: false });
    IN('shut-ep', 'Inbound Rule for Remote Shutdown (RPC-EP-In)', 'Remote Shutdown', 'TCP', RPCE, { prog: SVCHOST, enabled: false });
    IN('sstp', 'Secure Socket Tunneling Protocol (SSTP-In)', 'Secure Socket Tunneling Protocol', 'TCP', 443, { prog: SYS, enabled: false });
    IN('snmptrap', 'SNMP Trap Service (UDP In)', 'SNMP Trap', 'UDP', 162, { prog: '%SystemRoot%\\system32\\snmptrap.exe', enabled: false });
    IN('iscsi', 'iSCSI Service (TCP-In)', 'iSCSI Service', 'TCP', null, { prog: SVCHOST, enabled: false });
    IN('dtc', 'Distributed Transaction Coordinator (TCP-In)', 'Distributed Transaction Coordinator', 'TCP', null, { prog: '%SystemRoot%\\system32\\msdtc.exe', enabled: false });
    IN('complus', 'COM+ Network Access (DCOM-In)', 'COM+ Network Access', 'TCP', 135, { prog: SVCHOST, enabled: false });
    IN('kms', 'Key Management Service (TCP-In)', 'Key Management Service', 'TCP', 1688, { prog: '%SystemRoot%\\system32\\sppextcomobj.exe', enabled: false });
    IN('rras-pptp', 'Routing and Remote Access (PPTP-In)', 'Routing and Remote Access', 'TCP', 1723, { prog: SYS, enabled: false });
    IN('rras-l2tp', 'Routing and Remote Access (L2TP-In)', 'Routing and Remote Access', 'UDP', 1701, { prog: SYS, enabled: false });
    IN('nl-np', 'Netlogon Service (NP-In)', 'Netlogon Service', 'TCP', 445, { prog: SYS, enabled: dc });
    IN('nl-rpc', 'Netlogon Service Authz (RPC)', 'Netlogon Service', 'TCP', RPCD, { prog: '%SystemRoot%\\system32\\lsass.exe', enabled: dc });
    if (!srv) {
      IN('ra-dcom', 'Remote Assistance (DCOM-In)', 'Remote Assistance', 'TCP', 135, { prog: SVCHOST, profile: 'Domain' });
      IN('ra-tcp', 'Remote Assistance (RA Server TCP-In)', 'Remote Assistance', 'TCP', null, { prog: '%SystemRoot%\\system32\\raserver.exe', profile: 'Domain' });
      IN('teams-tcp', 'Microsoft Teams', 'Microsoft Teams', 'TCP', null, { prog: '%LocalAppData%\\Microsoft\\Teams\\current\\Teams.exe', profile: 'Domain, Private' });
      IN('teams-udp', 'Microsoft Teams', 'Microsoft Teams', 'UDP', null, { prog: '%LocalAppData%\\Microsoft\\Teams\\current\\Teams.exe', profile: 'Domain, Private' });
      IN('edge-mdns', 'Microsoft Edge (mDNS-In)', 'Microsoft Edge', 'UDP', 5353, { prog: '%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe' });
      IN('cast', 'Cast to Device streaming server (HTTP-Streaming-In)', 'Cast to Device functionality', 'TCP', 10246, { prog: SYS, profile: 'Domain' });
    } else {
      // ---- inbound: on every server, then per installed role ----
      const FSRM = 'File Server Remote Management';
      IN('fsrm-dcom', FSRM + ' (DCOM-In)', FSRM, 'TCP', 135, { prog: SVCHOST }); IN('fsrm-smb', FSRM + ' (SMB-In)', FSRM, 'TCP', 445, { prog: SYS }); IN('fsrm-wmi', FSRM + ' (WMI-In)', FSRM, 'TCP', RPCD, { prog: SVCHOST });
      [['Remote Volume Management', 'rvm']].forEach(g => { IN(g[1] + '-vds', g[0] + ' - Virtual Disk Service (RPC)', g[0], 'TCP', RPCD, { prog: '%SystemRoot%\\system32\\vds.exe', enabled: false }); IN(g[1] + '-ldr', g[0] + ' - Virtual Disk Service Loader (RPC)', g[0], 'TCP', RPCD, { prog: '%SystemRoot%\\system32\\vdsldr.exe', enabled: false }); IN(g[1] + '-ep', g[0] + ' (RPC-EPMAP)', g[0], 'TCP', RPCE, { prog: SVCHOST, enabled: false }); });
      if (dc) {
        const AD = 'Active Directory Domain Services', LSASS = '%systemroot%\\System32\\lsass.exe', ADC = 'Active Directory Domain Controller';
        IN('ad-echo', ADC + ' - Echo Request (ICMPv4-In)', AD, 'ICMPv4', null, { prog: SYS });
        IN('ad-ldap', ADC + ' - LDAP (TCP-In)', AD, 'TCP', 389, { prog: LSASS, desc: 'Inbound rule for the Active Directory Domain Controller service to allow remote LDAP traffic. [TCP 389]' });
        IN('ad-ldapu', ADC + ' - LDAP (UDP-In)', AD, 'UDP', 389, { prog: LSASS });
        IN('ad-gc', ADC + ' - LDAP for Global Catalog (TCP-In)', AD, 'TCP', 3268, { prog: LSASS });
        IN('ad-ldaps', ADC + ' - Secure LDAP (TCP-In)', AD, 'TCP', 636, { prog: LSASS });
        IN('ad-gcs', ADC + ' - Secure LDAP for Global Catalog (TCP-In)', AD, 'TCP', 3269, { prog: LSASS });
        IN('ad-nb', ADC + ' - NetBIOS name resolution (UDP-In)', AD, 'UDP', 138, { prog: SYS });
        IN('ad-sam', ADC + ' - SAM/LSA (NP-TCP-In)', AD, 'TCP', 445, { prog: SYS });
        IN('ad-samu', ADC + ' - SAM/LSA (NP-UDP-In)', AD, 'UDP', 445, { prog: SYS });
        IN('ad-ntp', ADC + ' - W32Time (NTP-UDP-In)', AD, 'UDP', 123, { prog: SVCHOST });
        IN('ad-rpc', ADC + ' (RPC)', AD, 'TCP', RPCD, { prog: LSASS });
        IN('ad-ep', ADC + ' (RPC-EPMAP)', AD, 'TCP', RPCE, { prog: SVCHOST });
        const KDC = 'Kerberos Key Distribution Center';
        IN('kdc-tcp', KDC + ' (TCP-In)', KDC, 'TCP', 88, { prog: LSASS, desc: 'Inbound rule for the Kerberos Key Distribution Center service. [TCP 88]' }); IN('kdc-udp', KDC + ' (UDP-In)', KDC, 'UDP', 88, { prog: LSASS });
        IN('kdc-pcrt', KDC + ' - PCR (TCP-In)', KDC, 'TCP', 464, { prog: LSASS }); IN('kdc-pcru', KDC + ' - PCR (UDP-In)', KDC, 'UDP', 464, { prog: LSASS });
        IN('adws', 'Active Directory Web Services (TCP-In)', 'Active Directory Web Services', 'TCP', 9389, { prog: '%systemroot%\\ADWS\\Microsoft.ActiveDirectory.WebServices.exe' });
        IN('dfsr-rpc', 'DFS Replication (RPC-In)', 'DFS Replication', 'TCP', RPCD, { prog: '%SystemRoot%\\system32\\dfsrs.exe' }); IN('dfsr-ep', 'DFS Replication (RPC-EPMAP)', 'DFS Replication', 'TCP', RPCE, { prog: SVCHOST });
      }
      if (has('DNS')) { const D = 'DNS Service', exe = '%systemroot%\\System32\\dns.exe'; IN('dns-tcp', 'DNS (TCP, Incoming)', D, 'TCP', 53, { prog: exe }); IN('dns-udp', 'DNS (UDP, Incoming)', D, 'UDP', 53, { prog: exe }); IN('dns-rpc', 'RPC (TCP, Incoming)', D, 'TCP', RPCD, { prog: exe }); IN('dns-ep', 'RPC Endpoint Mapper (TCP, Incoming)', D, 'TCP', RPCE, { prog: SVCHOST }); }
      if (has('DHCP')) { const D = 'DHCP Server', M = 'DHCP Server Management'; IN('dhcp-67', 'DHCP Server v4 (UDP-In)', D, 'UDP', 67, { prog: SVCHOST }); IN('dhcp-68', 'DHCP Server v4 (UDP-In)', D, 'UDP', 68, { prog: SVCHOST }); IN('dhcp-547', 'DHCP Server v6 (UDP-In)', D, 'UDP', 547, { prog: SVCHOST }); IN('dhcp-rpc', 'DHCP Server (RPC-In)', M, 'TCP', RPCD, { prog: SVCHOST }); IN('dhcp-ep', 'DHCP Server (RPCSS-In)', M, 'TCP', RPCE, { prog: SVCHOST }); IN('dhcp-fo', 'DHCP Server Failover (TCP-In)', M, 'TCP', 647, { prog: SVCHOST }); }
      if (has('FS-Resource-Manager')) { const G = 'Remote File Server Resource Manager Management'; IN('srm-svc', G + ' - FSRM Service (RPC-In)', G, 'TCP', RPCD, { prog: SVCHOST }); IN('srm-rep', G + ' - FSRM Reports Service (RPC-In)', G, 'TCP', RPCD, { prog: '%systemroot%\\system32\\srmhost.exe' }); IN('srm-ep', G + ' (RPC-EPMAP)', G, 'TCP', RPCE, { prog: SVCHOST }); }
      if (has('FS-DFS-Namespace')) { const G = 'DFS Management'; IN('dfsm-dcom', G + ' (DCOM-In)', G, 'TCP', 135, { prog: SVCHOST }); IN('dfsm-smb', G + ' (SMB-In)', G, 'TCP', 445, { prog: SYS }); IN('dfsm-tcp', G + ' (TCP-In)', G, 'TCP', RPCD, { prog: '%systemroot%\\system32\\dfsfrsHost.exe' }); IN('dfsm-wmi', G + ' (WMI-In)', G, 'TCP', RPCD, { prog: SVCHOST }); }
      if (has('Web-Server')) {
        IN('www-http', 'World Wide Web Services (HTTP Traffic-In)', 'World Wide Web Services (HTTP)', 'TCP', 80, { prog: SYS, desc: 'An inbound rule to allow HTTP traffic for Internet Information Services (IIS) [TCP 80]' });
        IN('www-https', 'World Wide Web Services (HTTPS Traffic-In)', 'Secure World Wide Web Services (HTTPS)', 'TCP', 443, { prog: SYS, desc: 'An inbound rule to allow HTTPS traffic for Internet Information Services (IIS) [TCP 443]' });
        IN('www-quic', 'World Wide Web Services (QUIC Traffic-In)', 'Secure World Wide Web Services (QUIC)', 'UDP', 443, { prog: SYS });
      }
      if (has('Windows-Server-Backup')) IN('wsb', 'Windows Backup (RPC)', 'Windows Backup', 'TCP', RPCD, { prog: '%SystemRoot%\\system32\\wbengine.exe', enabled: false });
    }
    // ---- outbound (outbound traffic is allowed by default, so these matter only if somebody changes that default) ----
    [['du', 'Destination Unreachable (ICMPv6-Out)', 'ICMPv6'], ['igmp', 'Internet Group Management Protocol (IGMP-Out)', 'IGMP'], ['ipv6', 'IPv6 (IPv6-Out)', 'IPv6'], ['nda', 'Neighbor Discovery Advertisement (ICMPv6-Out)', 'ICMPv6'], ['nds', 'Neighbor Discovery Solicitation (ICMPv6-Out)', 'ICMPv6'], ['ptb', 'Packet Too Big (ICMPv6-Out)', 'ICMPv6'], ['rs', 'Router Solicitation (ICMPv6-Out)', 'ICMPv6'], ['te', 'Time Exceeded (ICMPv6-Out)', 'ICMPv6']].forEach(r => OUT('cn-' + r[0], CN + ' - ' + r[1], CN, r[2], null, { prog: SYS }));
    OUT('cn-dns', CN + ' - DNS (UDP-Out)', CN, 'UDP', 53, { prog: SVCHOST, desc: 'Outbound rule to allow DNS requests. DNS responses based on requests that matched this rule will be permitted regardless of source address.' });
    OUT('cn-dhcp', CN + ' - Dynamic Host Configuration Protocol (DHCP-Out)', CN, 'UDP', 67, { lport: '68', prog: SVCHOST });
    OUT('cn-gpl', CN + ' - Group Policy (LSASS-Out)', CN, 'TCP', null, { prog: '%SystemRoot%\\system32\\lsass.exe', profile: 'Domain' });
    OUT('cn-gpn', CN + ' - Group Policy (NP-Out)', CN, 'TCP', 445, { prog: SYS, profile: 'Domain' });
    OUT('cn-gpt', CN + ' - Group Policy (TCP-Out)', CN, 'TCP', null, { prog: SVCHOST, profile: 'Domain' });
    OUT('cn-iphttps', CN + ' - IPHTTPS (TCP-Out)', CN, 'TCP', 'IPHTTPS', { prog: SVCHOST });
    OUT('cn-teredo', CN + ' - Teredo (UDP-Out)', CN, 'UDP', null, { prog: SVCHOST });
    OUT('cnd-echo4', 'Core Networking Diagnostics - ICMP Echo Request (ICMPv4-Out)', 'Core Networking Diagnostics', 'ICMPv4', null, { prog: SYS, enabled: false, profile: 'Domain' });
    OUT('fps-echo4', FP + ' (Echo Request - ICMPv4-Out)', FP, 'ICMPv4', null, { prog: SYS, profile: 'Domain' });
    OUT('fps-nbd', FP + ' (NB-Datagram-Out)', FP, 'UDP', 138, { prog: SYS, profile: 'Domain' }); OUT('fps-nbn', FP + ' (NB-Name-Out)', FP, 'UDP', 137, { prog: SYS, profile: 'Domain' });
    OUT('fps-nbs', FP + ' (NB-Session-Out)', FP, 'TCP', 139, { prog: SYS, profile: 'Domain' }); OUT('fps-smb', FP + ' (SMB-Out)', FP, 'TCP', 445, { prog: SYS, profile: 'Domain' });
    OUT('nd-llmnr', ND + ' (LLMNR-UDP-Out)', ND, 'UDP', 5355, { prog: SVCHOST, profile: 'Domain, Private' }); OUT('nd-ssdp', ND + ' (SSDP-Out)', ND, 'UDP', 1900, { prog: SVCHOST, profile: 'Domain, Private' }); OUT('nd-wsd', ND + ' (WSD-Out)', ND, 'UDP', 3702, { prog: SVCHOST, profile: 'Domain, Private' });
    OUT('mdns', 'mDNS (UDP-Out)', 'mDNS', 'UDP', 5353, { prog: SVCHOST });
    OUT('do-tcp', 'Delivery Optimization (TCP-Out)', 'Delivery Optimization', 'TCP', 7680, { prog: SVCHOST });
    if (dc) { const AD = 'Active Directory Domain Services'; OUT('ad-tcp', 'Active Directory Domain Controller (TCP-Out)', AD, 'TCP', null, { prog: '%systemroot%\\System32\\lsass.exe' }); OUT('ad-udp', 'Active Directory Domain Controller (UDP-Out)', AD, 'UDP', null, { prog: '%systemroot%\\System32\\lsass.exe' }); OUT('ad-echo', 'Active Directory Domain Controller - Echo Request (ICMPv4-Out)', AD, 'ICMPv4', null, { prog: SYS }); }
    if (has('DNS')) { OUT('dns-tcp', 'All Outgoing (TCP)', 'DNS Service', 'TCP', null, { prog: '%systemroot%\\System32\\dns.exe' }); OUT('dns-udp', 'All Outgoing (UDP)', 'DNS Service', 'UDP', null, { prog: '%systemroot%\\System32\\dns.exe' }); }
    if (!srv) { OUT('ra-tcp', 'Remote Assistance (TCP-Out)', 'Remote Assistance', 'TCP', null, { prog: '%SystemRoot%\\system32\\msra.exe', profile: 'Domain' }); OUT('edge', 'Microsoft Edge', 'Microsoft Edge', ANY, null, { prog: '%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe' }); OUT('teams', 'Microsoft Teams', 'Microsoft Teams', ANY, null, { prog: '%LocalAppData%\\Microsoft\\Teams\\current\\Teams.exe' }); }
    // Inbound groups the Control Panel's "Allowed apps" list knows are switched on and off there, per network profile.
    out.forEach(r => { if (r.dir !== 'in') return; const v = cpGroup(c, r.group); if (!v) return; r.enabled = v.some(Boolean); if (r.enabled) r.profile = profStr(v); else if (r.profile === 'All') r.profile = r.group === RD ? 'Domain, Private' : 'Domain'; });
    return out;
  }
  // The rules as they stand now: the shipped ones with your changes on top, minus the ones you deleted, plus the ones you made.
  function fwRules(c) {
    const x = X(c).fw;
    return baseRules(c).filter(r => !x.gone.includes(r.id)).map(r => {
      const o = x.set[r.id]; if (!o) return r;
      // A rule you switched here follows that choice until the Control Panel changes the whole group afterwards: then the newer action wins.
      if ('was' in o && o.was !== r.enabled) { delete o.enabled; delete o.profile; delete o.was; if (!Object.keys(o).length) delete x.set[r.id]; }
      return Object.assign(r, o, { was: undefined });
    }).concat(x.added.map(r => Object.assign({}, r)));
  }
  const fwBase = (c, id) => baseRules(c).find(r => r.id === id);
  function fwPatch(c, r, patch) {
    const x = X(c).fw;
    if (!r.builtin) { const a = x.added.find(k => k.id === r.id); if (a) Object.assign(a, patch); return; }
    const o = x.set[r.id] || (x.set[r.id] = {});
    if ('enabled' in patch || 'profile' in patch) o.was = fwBase(c, r.id).enabled;
    Object.assign(o, patch);
  }
  const FWDEF = c => ({ inb: 'Block (default)', outb: 'Allow (default)', notify: S.isServer(c) ? 'No' : 'Yes', log: '%systemroot%\\system32\\LogFiles\\Firewall\\pfirewall.log', logSize: 4096, logDrop: 'No (default)', logOk: 'No (default)' });
  const fwProf = (c, p) => Object.assign(FWDEF(c), X(c).fw.prof[p]);
  function portHit(r, port) {
    const lp = r.lport;
    if (lp === ANY) return r.prog === ANY;                      // "any port" only means any port when the rule is not tied to one program
    if (lp === RPCE) return port === 135;
    if (lp === RPCD) return port >= 49152;
    return String(lp).split(',').some(s => { const m = /^\s*(\d+)(?:\s*-\s*(\d+))?\s*$/.exec(s); return m && (m[2] ? port >= +m[1] && port <= +m[2] : port === +m[1]); });
  }
  const fwHits = (c, port, proto) => { const ap = activeProf(c); proto = String(proto || 'TCP').toUpperCase(); return fwRules(c).filter(r => r.dir === 'in' && r.enabled && inProf(r, ap) && (r.proto === ANY || r.proto.toUpperCase() === proto) && portHit(r, +port)); };
  // Would an inbound connection to this port be let in? (Firewall off = yes. A Block rule beats an Allow rule. No rule = the profile's default, normally Block.)
  S.fwAllows = function (c, port, proto) {
    if (!c) return false;
    const ap = activeProf(c);
    if (!fwSw(c)[ap]) return true;
    const cfg = fwProf(c, ap);
    if (/^Block all/.test(cfg.inb)) return false;
    const hit = fwHits(c, port, proto);
    if (hit.some(r => r.action === 'Block')) return false;
    if (hit.some(r => r.action === 'Allow')) return true;
    return /^Allow/.test(cfg.inb);
  };
  // For tickets and practice faults: the names of the enabled rules that open a port, and a quiet way to switch a rule by its name.
  S.fwRulesFor = (c, port, proto) => fwHits(c, port, proto).filter(r => r.action === 'Allow').map(r => r.name);
  S.fwSet = function (c, name, enabled) { const rs = fwRules(c).filter(r => r.name === name && r.dir === 'in'); rs.forEach(r => fwPatch(c, r, { enabled: !!enabled })); return rs.length > 0; };

  // ---- the console ----
  const wui = { sel: 'root', open: { root: 1 }, pick: null, back: [], fwd: [], f: { profile: '', state: '', group: '' } };
  const WFPAR = { in: 'root', out: 'root', csr: 'root', mon: 'root', monfw: 'mon', moncsr: 'mon', monsa: 'mon', mm: 'monsa', qm: 'monsa' };
  const RGX = { 'Remote Desktop': 'wf.r.rdp', 'File and Printer Sharing': 'wf.r.smb', 'Windows Remote Management': 'wf.r.winrm', 'Core Networking': 'wf.r.core', 'Active Directory Domain Services': 'wf.r.adds', 'Kerberos Key Distribution Center': 'wf.r.adds', 'DNS Service': 'wf.r.dns', 'DHCP Server': 'wf.r.dhcp', 'World Wide Web Services (HTTP)': 'wf.r.web', 'Secure World Wide Web Services (HTTPS)': 'wf.r.web', 'Remote Event Log Management': 'wf.r.remote', 'Remote Service Management': 'wf.r.remote', 'Windows Management Instrumentation (WMI)': 'wf.r.remote', 'File Server Remote Management': 'wf.r.remote', 'Windows Defender Firewall Remote Management': 'wf.r.fwremote', 'Network Discovery': 'wf.r.discovery' };
  const ruleX = r => !r.builtin ? 'wf.r.custom' : !r.enabled ? (RGX[r.group] || 'wf.r.disabled') : RGX[r.group] || 'wf.r';
  const dot = (fill, stroke, inner) => svg(`<circle cx="8" cy="8" r="6.4" fill="${fill}" stroke="${stroke}" stroke-width=".8"/>${inner}`);
  const RI = { allow: dot('#35a84b', '#1d7a30', '<path d="M4.8 8.2l2.2 2.2 4.2-4.6" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'), block: dot('#d13438', '#8a1f22', '<path d="M4.6 8h6.8" stroke="#fff" stroke-width="2" stroke-linecap="round"/>'), off: dot('#e2e2e2', '#9a9a9a', ''), offBlock: dot('#e2e2e2', '#9a9a9a', '<path d="M4.6 8h6.8" stroke="#9a9a9a" stroke-width="1.6" stroke-linecap="round"/>') };
  const ruleIcon = r => r.enabled ? (r.action === 'Block' ? RI.block : RI.allow) : r.action === 'Block' ? RI.offBlock : RI.off;
  const SHIELD = S.app('wfas', 16);
  function wfTree(c) {
    const n = (id, d, icon, label, key, kids) => node(wui, id, d, icon, label, key, kids);
    return `<div class="tn top ${wui.sel === 'root' ? 'sel' : ''}" data-act="sel" data-id="root" data-x="wf.root"><span class="tw"></span><span class="ti">${SHIELD}</span>Windows Defender Firewall with Advanced Security on ${where(WF) === 'Local' ? 'Local Computer' : h(c.name)}</div>` +
      n('in', 1, I.rec, 'Inbound Rules', 'wf.in') + n('out', 1, I.rec, 'Outbound Rules', 'wf.out') + n('csr', 1, I.rec, 'Connection Security Rules', 'wf.csr') +
      n('mon', 1, I.report, 'Monitoring', 'wf.mon', true) + (!wui.open.mon ? '' : n('monfw', 2, I.rec, 'Firewall', 'wf.mon.fw') + n('moncsr', 2, I.rec, 'Connection Security Rules', 'wf.csr') + n('monsa', 2, I.folder, 'Security Associations', 'wf.mon.sa', true) + (!wui.open.monsa ? '' : n('mm', 3, I.rec, 'Main Mode', 'wf.mon.sa') + n('qm', 3, I.rec, 'Quick Mode', 'wf.mon.sa')));
  }
  const RH = [['Name', 'wf.col.name'], ['Group', 'wf.col.group'], ['Profile', 'wf.col.profile'], ['Enabled', 'wf.col.enabled'], ['Action', 'wf.col.action'], ['Override', 'wf.col.override'], ['Program', 'wf.col.program'], ['Local Address', 'wf.col.address'], ['Remote Address', 'wf.col.address'], ['Protocol', 'wf.col.protocol'], ['Local Port', 'wf.col.port'], ['Remote Port', 'wf.col.port']];
  function wfShown(c) {
    const f = wui.f;
    return fwRules(c).filter(r => r.dir === wui.sel && (!f.profile || inProf(r, f.profile)) && (!f.state || (f.state === 'on') === r.enabled) && (!f.group || (f.group === '-' ? !r.group : r.group === f.group)))
      .sort((a, b) => (a.builtin ? 1 : 0) - (b.builtin ? 1 : 0) || a.name.localeCompare(b.name));
  }
  function profBox(c, p) {
    const on = fwSw(c)[p], cfg = fwProf(c, p), act = activeProf(c) === p;
    return `<div class="wf-prof" data-x="wf.prof.${p}"><b>${PROFN[p]} Profile${act ? ' is Active' : ''}</b>
      <div class="wf-line">${on ? RI.allow : RI.block}<span>Windows Defender Firewall is ${on ? 'on' : '<b class="bad">off</b>'}.</span></div>
      ${on ? `<div class="wf-line">${/^Allow/.test(cfg.inb) ? RI.allow : RI.block}<span>Inbound connections that do not match a rule are ${/^Allow/.test(cfg.inb) ? 'allowed' : /all/.test(cfg.inb) ? 'blocked — and so are the ones that do match a rule' : 'blocked'}.</span></div>
      <div class="wf-line">${/^Allow/.test(cfg.outb) ? RI.allow : RI.block}<span>Outbound connections that do not match a rule are ${/^Allow/.test(cfg.outb) ? 'allowed' : 'blocked'}.</span></div>` : ''}</div>`;
  }
  function wfRight(c) {
    const sel = wui.sel;
    if (sel === 'in' || sel === 'out') return list(WF, RH, wfShown(c).map(r => tr(wui, 'f:' + r.id, ruleX(r), ruleIcon(r), [h(r.name), h(r.group), r.profile, r.enabled ? 'Yes' : 'No', r.action, 'No', h(r.prog), h(r.laddr), h(r.raddr), r.proto, h(r.lport), h(r.rport)], r.enabled ? '' : 'off')), 'No rules match the current filter. Clear the filter in the Actions pane.');
    if (sel === 'root') return page(WF, `<div class="wf-banner">${SHIELD}<span>Windows Defender Firewall with Advanced Security provides network security for Windows computers.</span></div>
      <h4 class="wf-h">Overview</h4>${PROFK.map(p => profBox(c, p)).join('')}<p><button class="lnk" data-act="fwprops" data-x="wf.props">Windows Defender Firewall Properties</button></p>
      <h4 class="wf-h">Getting Started</h4>
      <div class="wf-gs" data-x="wf.csr"><b>Authenticate communications between computers</b><p>Create connection security rules to specify how and when connections between computers are authenticated and protected by using Internet Protocol security (IPsec).</p><button class="lnk" data-act="sel" data-id="csr">Connection Security Rules</button></div>
      <div class="wf-gs" data-x="wf.in"><b>View and create firewall rules</b><p>Create firewall rules to allow or block connections to specified programs or ports. You can also allow a connection only if it is authenticated, or if it comes from an authorized user, group, or computer. By default, inbound connections are blocked unless they match a rule that allows them, and outbound connections are allowed unless they match a rule that blocks them.</p><button class="lnk" data-act="sel" data-id="in">Inbound Rules</button><button class="lnk" data-act="sel" data-id="out">Outbound Rules</button></div>
      <div class="wf-gs" data-x="wf.mon"><b>View current firewall and IPsec policy and activity</b><p>View information about currently applied firewall and connection security rules and security associations for active network connections.</p><button class="lnk" data-act="sel" data-id="mon">Monitoring</button></div>`);
    if (sel === 'mon') { const ap = activeProf(c), cfg = fwProf(c, ap), on = fwSw(c)[ap]; return page(WF, `<div class="wf-banner">${SHIELD}<span>Monitoring shows the policy that is in force right now on ${h(c.name)}.</span></div>
      <h4 class="wf-h">${PROFN[ap]} Profile is Active</h4><div class="wf-kv" data-x="wf.mon"><b>Active Networks</b><span>${ap === 'domain' ? h(S.DOMAIN) : 'Unidentified network'}</span>
      <b>Firewall State</b><span></span><i>${on ? RI.allow : RI.block} Windows Defender Firewall is ${on ? 'on' : 'off'}.</i><i>${RI.block} Inbound connections that do not match a rule are ${/^Allow/.test(cfg.inb) || !on ? 'allowed' : 'blocked'}.</i><i>${RI.allow} Outbound connections that do not match a rule are ${/^Block/.test(cfg.outb) && on ? 'blocked' : 'allowed'}.</i>
      <b>General Settings</b><span></span><i>Display a notification when a program is blocked: ${cfg.notify}</i><i>Apply local firewall rules: Yes</i><i>Apply local connection security rules: Yes</i>
      <b>Logging Settings</b><span></span><i>File name: ${h(cfg.log)}</i><i>File maximum size (KB): ${cfg.logSize}</i><i>Log dropped packets: ${cfg.logDrop.replace(' (default)', '')}</i><i>Log successful connections: ${cfg.logOk.replace(' (default)', '')}</i></div>
      <p><button class="lnk" data-act="sel" data-id="monfw" data-x="wf.mon.fw">View active firewall rules</button></p>`, 'wf.mon'); }
    if (sel === 'monfw') { const ap = activeProf(c); return list(WF, [['Name', 'wf.col.name'], ['Group', 'wf.col.group'], ['Action', 'wf.col.action'], ['Direction', 'wf.mon.fw'], ['Profile', 'wf.col.profile'], ['Protocol', 'wf.col.protocol'], ['Local Port', 'wf.col.port']], !fwSw(c)[ap] ? [] : fwRules(c).filter(r => r.enabled && inProf(r, ap)).sort((a, b) => a.name.localeCompare(b.name)).map(r => `<tr data-x="${ruleX(r)}"><td><span class="ti">${ruleIcon(r)}</span>${h(r.name)}</td><td>${h(r.group)}</td><td>${r.action}</td><td>${r.dir === 'in' ? 'Inbound' : 'Outbound'}</td><td>${PROFN[ap]}</td><td>${r.proto}</td><td>${h(r.lport)}</td></tr>`), 'The firewall is off for the active profile, so no rules are being applied.'); }
    if (sel === 'csr' || sel === 'moncsr') return list(WF, [['Name', 'wf.csr'], ['Enabled', 'wf.csr'], ['Endpoint 1', 'wf.csr'], ['Endpoint 2', 'wf.csr'], ['Authentication Mode', 'wf.csr'], ['Profile', 'wf.csr']], []);
    if (sel === 'monsa') return list(WF, [['Name', 'wf.mon.sa']], [tr(wui, 'mm', 'wf.mon.sa', I.rec, ['Main Mode']), tr(wui, 'qm', 'wf.mon.sa', I.rec, ['Quick Mode'])]);
    return list(WF, [['Local Address', 'wf.mon.sa'], ['Remote Address', 'wf.mon.sa'], ['1st Authentication Method', 'wf.mon.sa'], ['Encryption', 'wf.mon.sa'], ['Integrity', 'wf.mon.sa']], []);
  }
  function wfActions(c) {
    const sel = wui.sel, f = wui.f, rules = sel === 'in' || sel === 'out', r = rules && wui.pick ? fwRules(c).find(k => 'f:' + k.id === wui.pick) : null;
    const b = (act, label, key, dis, cls) => `<button data-act="${act}" data-x="${key}" class="${cls || ''}" ${dis ? 'disabled' : ''}>${label}</button>`;
    const title = sel === 'in' ? 'Inbound Rules' : sel === 'out' ? 'Outbound Rules' : sel === 'root' ? 'Windows Defender Firewall with Advanced Security' : sel === 'csr' ? 'Connection Security Rules' : 'Monitoring';
    let html = `<div class="sec-ah">Actions</div><div class="sec-at">${title}</div>`;
    if (rules) html += b('newrule', 'New Rule…', 'wf.a.new') + b('f-profile', `Filter by Profile${f.profile ? ' ✓' : ''} ▸`, 'wf.a.filter') + b('f-state', `Filter by State${f.state ? ' ✓' : ''} ▸`, 'wf.a.filter') + b('f-group', `Filter by Group${f.group ? ' ✓' : ''} ▸`, 'wf.a.filter') + (f.profile || f.state || f.group ? b('f-clear', 'Clear All Filters', 'wf.a.filter') : '');
    else if (sel === 'root') html += b('import', 'Import Policy…', 'wf.a.policy', true) + b('exportpol', 'Export Policy…', 'wf.a.policy') + b('restore', 'Restore Default Policy', 'wf.a.restore') + b('diag', 'Diagnose / Repair', 'wf.a.policy', true);
    else if (sel === 'csr') html += b('newcsr', 'New Rule…', 'wf.csr', true);
    html += b('refresh', 'Refresh', 'wf.a.refresh') + (rules ? b('export', 'Export List…', 'wf.a.refresh') : '') + (sel === 'root' ? b('fwprops', 'Properties', 'wf.props') : '') + b('help', 'Help', 'wf.window');
    if (r) html += `<div class="sec-at">${h(r.name)}</div>` + b('toggle', r.enabled ? 'Disable Rule' : 'Enable Rule', 'wf.a.toggle') + b('cut', 'Cut', 'wf.a.delete', true) + b('copy', 'Copy', 'wf.a.delete', true) + b('delrule', 'Delete', 'wf.a.delete') + b('ruleprops', 'Properties', 'wf.a.props') + b('help', 'Help', 'wf.window');
    return html;
  }

  S.views.wfas = {
    render(root) {
      const c = S.host(WF), sel = wui.sel, n = sel === 'in' || sel === 'out' ? wfShown(c).length : 0;
      root.innerHTML = frame({
        app: WF, p: 'wf', title: WFN, tree: wfTree(c), right: wfRight(c), actions: wfActions(c),
        tools: tb('back', 'back', 'Back', 'wf.tb.back', !wui.back.length) + tb('fwd', 'fwd', 'Forward', 'wf.tb.back', !wui.fwd.length) + tb('up', 'up', 'Up one level', 'wf.tb.back', !WFPAR[sel]) + '<span class="tsep"></span>' +
          tb('ruleprops', 'props', 'Properties', 'wf.a.props') + tb('refresh', 'refresh', 'Refresh', 'wf.a.refresh') + tb('export', 'exportlist', 'Export List…', 'wf.a.refresh') + tb('help', 'help', 'Help', 'wf.window'),
        status: `<span>${h(c.name)} — ${PROFN[activeProf(c)]} profile is active, firewall ${fwSw(c)[activeProf(c)] ? 'on' : 'OFF'}</span><span>${n ? n + ' rules' : ''}</span><span>Tip: right-click a rule to enable or disable it · double-click for its Properties</span>`
      });
      root.onclick = e => {
        const a = e.target.closest('[data-act]'); if (a) return wfAct(a.dataset.act, a.dataset.id, e, a);
        const was = wui.pick, r = pickRow(wui, root, e);
        if (r && wui.pick !== was) { const acts = S.$('.sec-acts', root); if (acts) acts.innerHTML = wfActions(c); }
      };
      root.ondblclick = e => { const r = e.target.closest('tr[data-id]'); if (!r) return; const [k] = gk(r.dataset.id); if (k === 'f') ruleDlg(c, r.dataset.id.slice(2)); else wfAct('sel', r.dataset.id); };
      root.oncontextmenu = e => {
        e.stopPropagation();
        const r = pickRow(wui, root, e), tn = e.target.closest('.tn[data-id]');
        if (r && gk(r.dataset.id)[0] === 'f') { const acts = S.$('.sec-acts', root); if (acts) acts.innerHTML = wfActions(c); return S.ctx(e, wfMenu(c, r.dataset.id)); }
        if (tn) return S.ctx(e, wfMenu(c, tn.dataset.id));
        if (e.target.closest('.mmc-list, .sec-page')) return S.ctx(e, wfMenu(c, wui.sel));
        e.preventDefault();
      };
    }
  };
  function wfMenu(c, id) {
    const help = { label: 'Help', onClick: () => S.explain('wf.window', true) }, refresh = { label: 'Refresh', x: 'wf.a.refresh', onClick: () => S.render(WF) };
    if (gk(id)[0] === 'f') { const r = fwRules(c).find(k => k.id === id.slice(2)); if (!r) return [refresh]; return [{ label: r.enabled ? 'Disable Rule' : 'Enable Rule', x: 'wf.a.toggle', onClick: () => toggleRule(c, r) }, { sep: 1 }, { label: 'Cut', disabled: true }, { label: 'Copy', disabled: true }, { label: 'Delete', x: 'wf.a.delete', onClick: () => delRule(c, r) }, { sep: 1 }, { label: 'Properties', bold: true, x: 'wf.a.props', onClick: () => ruleDlg(c, r.id) }, { sep: 1 }, help]; }
    if (id === 'in' || id === 'out') return [{ label: 'New Rule…', x: 'wf.a.new', onClick: () => { wui.sel = id; newRule(c, id); } }, { sep: 1 }, { label: 'Filter by Profile', x: 'wf.a.filter', sub: filtItems('profile', c) }, { label: 'Filter by State', x: 'wf.a.filter', sub: filtItems('state', c) }, { label: 'Filter by Group', x: 'wf.a.filter', sub: filtItems('group', c) }, { sep: 1 }, refresh, { label: 'Export List…', onClick: () => wfAct('export') }, { sep: 1 }, help];
    if (id === 'root') return [{ label: 'Connect to another computer…', x: 'wf.connect', onClick: () => connect(WF, 'wf.connect', wfRemoteCheck) }, { sep: 1 }, { label: 'Import Policy…', disabled: true }, { label: 'Export Policy…', x: 'wf.a.policy', onClick: () => wfAct('exportpol') }, { label: 'Restore Default Policy', x: 'wf.a.restore', onClick: () => wfAct('restore') }, { label: 'Diagnose / Repair', disabled: true }, { sep: 1 }, refresh, { label: 'Properties', bold: true, x: 'wf.props', onClick: () => fwPropsDlg(c) }, { sep: 1 }, help];
    if (id === 'csr') return [{ label: 'New Rule…', disabled: true }, { sep: 1 }, refresh, help];
    return [refresh, help];
  }
  // wf.msc can only manage another computer if that computer's own firewall lets the management connection in.
  const wfRemoteCheck = k => fwSw(k)[activeProf(k)] && !fwRules(k).some(r => r.group === 'Windows Defender Firewall Remote Management' && r.dir === 'in' && r.enabled && inProf(r, activeProf(k)))
    ? `There was an error opening the Windows Defender Firewall with Advanced Security snap-in<br><br>The specified computer could not be remotely managed. Ensure that you are attempting to connect to a correct computer name and that the computer is a supported version of Windows. In addition, the computer you are attempting to connect to must have the <b>Windows Defender Firewall Remote Management</b> exception enabled.<br><br>Error code: 0x6D9<br><br><span class="muted">That rule group is off by default on ${h(k.name)}. Sign in to it (Remote Desktop) and enable the two rules in Inbound Rules, or just manage its firewall from there.</span>` : null;
  function filtItems(kind, c) {
    const f = wui.f, set = v => () => { f[kind] = v; wui.pick = null; S.render(WF); };
    if (kind === 'profile') return [{ label: 'Show All', checked: !f.profile, onClick: set('') }, { sep: 1 }].concat(PROFK.map(p => ({ label: `Filter by ${PROFN[p]} Profile`, checked: f.profile === p, onClick: set(p) })));
    if (kind === 'state') return [{ label: 'Show All', checked: !f.state, onClick: set('') }, { sep: 1 }, { label: 'Filter by Enabled', checked: f.state === 'on', onClick: set('on') }, { label: 'Filter by Disabled', checked: f.state === 'off', onClick: set('off') }];
    const groups = Array.from(new Set(fwRules(c).filter(r => r.dir === wui.sel).map(r => r.group))).filter(Boolean).sort();
    return [{ label: 'Show All', checked: !f.group, onClick: set('') }, { sep: 1 }].concat(groups.map(g => ({ label: 'Filter by ' + g, checked: f.group === g, onClick: set(g) })), [{ label: 'Rules without a group', checked: f.group === '-', onClick: set('-') }]);
  }
  function wfAct(name, id, e, el) {
    const c = S.host(WF);
    if (name === 'm-file') return S.ctx(e, [{ label: 'Options…', disabled: true }, { sep: 1 }, { label: 'Exit', onClick: () => S.closeWin(WF) }], el);
    if (std(name, e, el, { app: WF, p: 'wf', name: WFN })) return;
    const picked = wui.pick && gk(wui.pick)[0] === 'f' ? fwRules(c).find(k => 'f:' + k.id === wui.pick) : null;
    if (name === 'm-action') return S.ctx(e, wfMenu(c, picked ? wui.pick : wui.sel), el);
    if (name === 'help') return S.explain('wf.window', true);
    if (name === 'newrule') return newRule(c, wui.sel);
    if (name === 'fwprops') return fwPropsDlg(c);
    if (name === 'f-profile' || name === 'f-state' || name === 'f-group') return S.ctx(e, filtItems(name.slice(2), c), el);
    if (name === 'f-clear') { wui.f = { profile: '', state: '', group: '' }; return S.render(WF); }
    if (name === 'toggle') return picked && toggleRule(c, picked);
    if (name === 'delrule') return picked && delRule(c, picked);
    if (name === 'ruleprops') return picked ? ruleDlg(c, picked.id) : wui.sel === 'root' ? fwPropsDlg(c) : S.alert(WFN, 'Select a rule in the list first, then choose Properties.');
    if (name === 'export') return S.toast('The rule list was exported to a text file — useful for comparing the rules of two servers.', '', WFN);
    if (name === 'exportpol') { S.did(`Exported the firewall policy of ${c.name}`, '<p>The whole firewall configuration — every rule and the settings of the three profiles — was saved to a <b>.wfw</b> file. Take one before you start changing rules on a server: importing it puts everything back exactly as it was.</p>'); return S.alert(WFN, 'The policy was exported to <b>C:\\Temp\\' + h(c.name) + '-firewall.wfw</b>.'); }
    if (name === 'restore') return S.confirm(WFN, 'Restoring the default policy will reset all Windows Defender Firewall settings that were changed since Windows was installed. This may cause some programs to stop working.<br><br>In addition, if you are managing this computer remotely, the connection will be lost when you restore the default policy.<br><br>Do you want to continue?', () => {
      const x = X(c); x.fw = { set: {}, added: [], gone: [], prof: {}, seq: x.fw.seq }; const sw = fwSw(c); sw.domain = sw.private = sw.public = true; wui.pick = null;
      S.did(`Restored the default firewall policy on ${c.name}`, '<p>Every rule you created is gone, every shipped rule is back in its original state and all three profiles are on.</p><p><gl-i class=warn></gl-i> On a real server this also removes the rules that <b>applications</b> added when they were installed (a database, a backup agent, monitoring). Export the policy first; on a remote server you may cut off your own connection.</p>'); S.commit();
    });
    if (name === 'sel') { go(wui, id); wui.open[id] = 1; }
    else if (name === 'tog') wui.open[id] = !wui.open[id];
    else if (name === 'back') step(wui, wui.back, wui.fwd);
    else if (name === 'fwd') step(wui, wui.fwd, wui.back);
    else if (name === 'up') go(wui, WFPAR[wui.sel]);
    S.render(WF);
  }
  // What switching a well-known rule really means for the people using this computer.
  function ruleEffect(c, r) {
    const on = r.enabled, p = r.lport, n = c.name;
    if (r.dir !== 'in') return '<p>Outbound connections are allowed by default, so an outbound rule only matters once somebody sets a profile\'s outbound default to Block.</p>';
    if (r.group === 'Remote Desktop') return on ? `<p>TCP/UDP <b>3389</b> is open again: Remote Desktop connections to ${h(n)} can get through (Remote Desktop must also be switched on in System Properties › Remote).</p>` : `<p>Port <b>3389</b> is now closed on ${h(n)}. Remote Desktop is still switched on, the service is still running — and every connection attempt will simply time out. "RDP stopped working after someone tidied up the firewall" is a real ticket.</p>`;
    if (p === '445') return on ? `<p>This rule lets SMB (TCP <b>445</b>) in: file shares, the admin shares (<code>\\\\${h(n)}\\C$</code>) and remote consoles that travel over named pipes.</p>` : `<p>One of the rules that opens SMB (TCP <b>445</b>) is off. Several rules open that port (File and Printer Sharing, the remote-management groups, on a domain controller the AD rules) — the port stays reachable as long as <b>one</b> of them is enabled.</p>`;
    if (p === '5985') return on ? `<p>WinRM (TCP <b>5985</b>) is open: <code>Enter-PSSession ${h(n)}</code>, Server Manager and Windows Admin Center can manage this computer remotely.</p>` : `<p>WinRM (TCP <b>5985</b>) is closed: PowerShell remoting to ${h(n)} and Server Manager's remote management will fail with "WinRM cannot complete the operation".</p>`;
    if (p === '80' || p === '443') return on ? `<p>Port <b>${p}</b> is open: browsers can reach the websites on ${h(n)}.</p>` : `<p>Port <b>${p}</b> is closed: the web server keeps running, but browsers get no answer — "the site is down" while IIS Manager shows everything started.</p>`;
    if (p === '53') return on ? '<p>DNS queries (port <b>53</b>) can reach this DNS server.</p>' : '<p>Port <b>53</b> is closed: PCs that ask this server for names get no answer and fall back to the second DNS server — slowly.</p>';
    return on ? '<p>The rule is active for the profiles in its <b>Profile</b> column.</p>' : '<p>A disabled rule stays in the list but does nothing. Disabling is safer than deleting: you can switch it back on.</p>';
  }
  function toggleRule(c, r) {
    fwPatch(c, r, { enabled: !r.enabled });
    const now = Object.assign({}, r, { enabled: !r.enabled });
    S.did(`${now.enabled ? 'Enabled' : 'Disabled'} the firewall rule "${r.name}" on ${c.name}`, ruleEffect(c, now) + '<p>The firewall works by <b>exception</b>: inbound traffic is blocked unless an enabled rule for the active profile allows it.</p>');
    S.commit();
  }
  function delRule(c, r) {
    S.confirm(WFN, `Are you sure you want to delete this rule?<br><br><b>${h(r.name)}</b>`, () => {
      const x = X(c).fw;
      if (r.builtin) { x.gone.push(r.id); delete x.set[r.id]; } else x.added = x.added.filter(k => k.id !== r.id);
      wui.pick = null;
      S.did(`Deleted the firewall rule "${r.name}" on ${c.name}`, `<p>The rule is gone for good${r.builtin ? ' — and this was one Windows shipped with. Only <b>Restore Default Policy</b> brings it back, together with every other default' : ''}.</p><p>Prefer <b>Disable Rule</b>: it has the same effect and can be undone with one click.</p>`);
      S.commit();
    });
  }
  const PROTOS = [ANY, 'TCP', 'UDP', 'ICMPv4', 'ICMPv6', 'IGMP', 'IPv6', 'GRE'];
  const portOk = s => s === ANY || s === RPCD || s === RPCE || /^\s*\d{1,5}(\s*-\s*\d{1,5})?(\s*,\s*\d{1,5}(\s*-\s*\d{1,5})?)*\s*$/.test(s);
  function ruleDlg(c, id) {
    const r = fwRules(c).find(k => k.id === id); if (!r) return;
    const d = { name: r.name, desc: r.desc || '', enabled: r.enabled, action: r.action, prog: r.prog, proto: r.proto, lport: r.lport, rport: r.rport, laddr: r.laddr, raddr: r.raddr, pd: inProf(r, 'domain'), pv: inProf(r, 'private'), pu: inProf(r, 'public') };
    const fix = r.builtin ? 'disabled' : '', pre = r.builtin ? `<div class="sp-note" data-x="wf.p.predefined">${S.ic('info')}<span>This is a predefined rule and some of its properties cannot be modified.</span></div>` : '';
    const rd = (f, v, label, x, dis) => `<label class="ck" data-x="${x}"><input type="radio" name="wf${f}" data-f="${f}" value="${v}" ${d[f] === v ? 'checked' : ''} ${dis || ''}><span>${label}</span></label>`;
    tabDlg(r.name + ' Properties', [
      ['General', 'wf.p.general', () => pre + `<fieldset><legend>General</legend>${fld('Name:', 'name', d.name, 'wf.p.general', fix)}<label data-x="wf.p.general">Description:<textarea data-f="desc" rows="2" ${fix}>${h(d.desc)}</textarea></label>${chk('Enabled', 'enabled', d.enabled, 'wf.a.toggle')}</fieldset>
        <fieldset><legend>Action</legend>${rd('action', 'Allow', 'Allow the connection', 'wf.p.action')}<label class="ck"><input type="radio" disabled><span>Allow the connection if it is secure</span></label>${rd('action', 'Block', 'Block the connection', 'wf.p.action')}</fieldset>`],
      ['Programs and Services', 'wf.p.program', () => pre + `<fieldset><legend>Programs</legend><label class="ck" data-x="wf.p.program"><input type="radio" name="wfpm" ${d.prog === ANY ? 'checked' : ''} data-pm="any" ${fix}><span>All programs that meet the specified conditions</span></label><label class="ck" data-x="wf.p.program"><input type="radio" name="wfpm" ${d.prog !== ANY ? 'checked' : ''} data-pm="one" ${fix}><span>This program:</span></label><input type="text" data-f="prog" value="${d.prog === ANY ? '' : h(d.prog)}" ${fix} placeholder="%ProgramFiles%\\App\\app.exe"></fieldset><fieldset><legend>Application Packages</legend><button class="btn" disabled>Settings…</button></fieldset><fieldset><legend>Services</legend><button class="btn" disabled>Settings…</button></fieldset>`],
      ['Remote Computers', 'wf.p.secure', () => '<fieldset><legend>Authorized computers</legend><label class="ck"><input type="checkbox" disabled><span>Only allow connections from these computers:</span></label><div class="pick-list sp-who"></div></fieldset><fieldset><legend>Exceptions</legend><label class="ck"><input type="checkbox" disabled><span>Skip this rule for connections from these computers:</span></label></fieldset><p class="muted">These options need the action "Allow the connection if it is secure" (IPsec), which is not simulated.</p>'],
      ['Protocols and Ports', 'wf.p.ports', () => pre + `<label data-x="wf.col.protocol">Protocol type:<select data-f="proto" ${fix}>${PROTOS.map(p => `<option ${d.proto === p ? 'selected' : ''}>${p}</option>`).join('')}</select></label>${fld('Local port:', 'lport', d.lport, 'wf.col.port', fix)}<p class="muted">Example: 80, 443, 5000-5010 — or Any</p>${fld('Remote port:', 'rport', d.rport, 'wf.col.port', fix)}<p><button class="btn" disabled>Internet Control Message Protocol (ICMP) settings: Customize…</button></p>`],
      ['Scope', 'wf.p.scope', () => `${fld('Local IP address (Any, or a list of addresses and subnets):', 'laddr', d.laddr, 'wf.p.scope')}${fld('Remote IP address (Any, Local subnet, or a list such as 10.10.20.0/24):', 'raddr', d.raddr, 'wf.p.scope')}<p class="muted">Scope narrows a rule to certain senders. "Allow RDP, but only from the IT subnet" is done here.</p>`],
      ['Advanced', 'wf.p.advanced', () => `<fieldset><legend>Profiles</legend><p>Specify profiles to which this rule applies.</p>${chk('Domain', 'pd', d.pd, 'wf.prof.domain')}${chk('Private', 'pv', d.pv, 'wf.prof.private')}${chk('Public', 'pu', d.pu, 'wf.prof.public')}</fieldset><fieldset><legend>Interface types</legend><button class="btn" disabled>Customize…</button></fieldset><fieldset><legend>Edge traversal</legend><select disabled><option>Block edge traversal</option></select></fieldset>`],
      ['Local Principals', 'wf.p.secure', () => '<fieldset><legend>Authorized users</legend><label class="ck"><input type="checkbox" disabled><span>Only allow connections from these users:</span></label><div class="pick-list sp-who"></div></fieldset><fieldset><legend>Exceptions</legend><label class="ck"><input type="checkbox" disabled><span>Skip this rule for connections from these users:</span></label></fieldset>'],
      ['Remote Users', 'wf.p.secure', () => '<fieldset><legend>Authorized users</legend><label class="ck"><input type="checkbox" disabled><span>Only allow connections from these users:</span></label><div class="pick-list sp-who"></div></fieldset><p class="muted">Needs the action "Allow the connection if it is secure".</p>']
    ], {
      d, width: 520, cls: 'sp-dlg wf-dlg',
      wire: m => m.$$('[data-pm]').forEach(i => i.onchange = () => { if (i.dataset.pm === 'any') { d.prog = ANY; m.draw(); } else if (d.prog === ANY) d.prog = ''; }),
      apply: () => {
        const p = {};
        if (!d.pd && !d.pv && !d.pu) return stop(WFN, 'The rule must apply to at least one profile.');
        if (!r.builtin) {
          if (!String(d.name).trim()) return stop(WFN, 'You must specify a name for the rule.');
          d.lport = String(d.lport).trim() || ANY; d.rport = String(d.rport).trim() || ANY;
          if (!portOk(d.lport) || !portOk(d.rport)) return stop(WFN, 'The port is not valid. Enter a port number from 0 to 65535, a range (5000-5010), a comma-separated list, or Any.');
          if (d.lport !== ANY && d.proto !== 'TCP' && d.proto !== 'UDP') return stop(WFN, 'Ports can only be specified when the protocol type is TCP or UDP.');
          ['name', 'desc', 'proto', 'lport', 'rport'].forEach(k => { if (d[k] !== r[k]) p[k] = String(d[k]).trim(); });
          const prog = String(d.prog).trim() || ANY; if (prog !== r.prog) p.prog = prog;
        }
        ['action', 'laddr', 'raddr'].forEach(k => { const v = String(d[k]).trim() || ANY; if (v !== r[k]) p[k] = v; });
        if (!!d.enabled !== r.enabled) p.enabled = !!d.enabled;
        const prof = profStr([d.pd, d.pv, d.pu]); if (prof !== r.profile) p.profile = prof;
        if (!Object.keys(p).length) return;
        fwPatch(c, r, p);
        const now = Object.assign({}, r, p);
        S.did(`Changed the firewall rule "${now.name}" on ${c.name}`, `<p>Changed: <b>${Object.keys(p).map(k => ({ enabled: 'Enabled', action: 'Action', profile: 'Profiles', laddr: 'Local address', raddr: 'Remote address', lport: 'Local port', rport: 'Remote port', proto: 'Protocol', prog: 'Program', name: 'Name', desc: 'Description' }[k])).join(', ')}</b>.</p>${'action' in p && now.action === 'Block' ? '<p><gl-i class=warn></gl-i> A <b>Block</b> rule wins over every Allow rule for the same traffic.</p>' : ''}${'enabled' in p ? ruleEffect(c, now) : ''}${'profile' in p ? '<p>A rule only applies while the network is in one of its profiles. Servers in the office are on the <b>Domain</b> profile; a rule limited to Private or Public does nothing there.</p>' : ''}`);
        S.commit();
      }
    });
  }
  function newRule(c, dir) {
    if (dir !== 'in' && dir !== 'out') dir = 'in';
    const groups = Array.from(new Set(fwRules(c).filter(r => r.dir === dir && r.builtin).map(r => r.group))).sort();
    const d = { type: 'port', progMode: 'any', prog: '', proto: 'TCP', portMode: 'some', ports: '', group: groups.includes('Remote Desktop') ? 'Remote Desktop' : groups[0], raddr: ANY, action: dir === 'in' ? 'Allow' : 'Block', pd: true, pv: true, pu: true, name: '', desc: '' };
    const rd = (f, v, label, sub, x) => `<label class="ck sec-opt" data-x="${x}"><input type="radio" name="nr${f}" data-f="${f}" value="${v}" ${d[f] === v ? 'checked' : ''}><span><b>${label}</b>${sub ? '<br><i>' + sub + '</i>' : ''}</span></label>`;
    wizard({
      title: `New ${dir === 'in' ? 'Inbound' : 'Outbound'} Rule Wizard`, width: 640, last: 'Finish',
      names: { type: 'Rule Type', program: 'Program', ports: 'Protocol and Ports', predef: 'Predefined Rules', scope: 'Scope', action: 'Action', profile: 'Profile', name: 'Name' },
      steps: () => d.type === 'program' ? ['type', 'program', 'action', 'profile', 'name'] : d.type === 'port' ? ['type', 'ports', 'action', 'profile', 'name'] : d.type === 'predef' ? ['type', 'predef', 'action'] : ['type', 'program', 'ports', 'scope', 'action', 'profile', 'name'],
      page: s => {
        if (s === 'type') return `<h4>Rule Type</h4><p>Select the type of firewall rule to create.</p><p>What type of rule would you like to create?</p>${rd('type', 'program', 'Program', 'Rule that controls connections for a program.', 'wf.n.type')}${rd('type', 'port', 'Port', 'Rule that controls connections for a TCP or UDP port.', 'wf.n.type')}${rd('type', 'predef', 'Predefined:', 'Rule that controls connections for a Windows experience.', 'wf.n.predef')}<select data-f="group" class="sec-ind">${groups.map(g => `<option ${d.group === g ? 'selected' : ''}>${h(g)}</option>`).join('')}</select>${rd('type', 'custom', 'Custom', 'Custom rule.', 'wf.n.type')}`;
        if (s === 'program') return `<h4>Program</h4><p>Specify the full program path and executable name of the program that this rule matches.</p><p>Does this rule apply to all programs or a specific program?</p>${rd('progMode', 'any', 'All programs', 'Rule applies to all connections on the computer that match other rule properties.', 'wf.p.program')}${rd('progMode', 'one', 'This program path:', '', 'wf.p.program')}<input type="text" data-f="prog" class="sec-ind" value="${h(d.prog)}" placeholder="%ProgramFiles%\\Vendor\\app.exe"><p class="muted">Example: C:\\Program Files\\Backup Agent\\agent.exe</p>`;
        if (s === 'ports') return `<h4>Protocol and Ports</h4><p>Specify the protocols and ports to which this rule applies.</p><p>Does this rule apply to TCP or UDP?</p>${rd('proto', 'TCP', 'TCP', '', 'wf.col.protocol')}${rd('proto', 'UDP', 'UDP', '', 'wf.col.protocol')}<p>Does this rule apply to all ${dir === 'in' ? 'local' : 'remote'} ports or specific ${dir === 'in' ? 'local' : 'remote'} ports?</p>${rd('portMode', 'all', `All ${dir === 'in' ? 'local' : 'remote'} ports`, '', 'wf.col.port')}${rd('portMode', 'some', `Specific ${dir === 'in' ? 'local' : 'remote'} ports:`, '', 'wf.col.port')}<input type="text" data-f="ports" class="sec-ind" value="${h(d.ports)}"><p class="muted">Example: 80, 443, 5000-5010</p>`;
        if (s === 'predef') { const rs = fwRules(c).filter(r => r.dir === dir && r.group === d.group); return `<h4>Predefined Rules</h4><p>Select the rules to be created for this experience.</p><p>Which rules would you like to create?</p><p class="muted">The following rules define network connectivity requirements for the selected predefined group. Rules that are checked will be created. If a rule already exists and is checked, the contents of the existing rule will be overwritten.</p><div class="pick-list tall" data-x="wf.n.predef">${rs.map(r => `<label class="pick-row"><input type="checkbox" checked disabled><span>${h(r.name)}</span><em>${r.enabled ? 'Rule exists · enabled' : 'Rule exists · disabled'} · ${r.profile}</em></label>`).join('')}</div>`; }
        if (s === 'scope') return `<h4>Scope</h4><p>Specify the local and remote IP addresses to which this rule applies.</p><label data-x="wf.p.scope">Which remote IP addresses does this rule apply to? (Any, Local subnet, or for example 10.10.20.0/24)<input type="text" data-f="raddr" value="${h(d.raddr)}"></label>`;
        if (s === 'action') return `<h4>Action</h4><p>Specify the action to be taken when a connection matches the conditions specified in the rule.</p><p>What action should be taken when a connection matches the specified conditions?</p>${rd('action', 'Allow', 'Allow the connection', 'This includes connections that are protected with IPsec as well as those are not.', 'wf.p.action')}<label class="ck sec-opt"><input type="radio" disabled><span><b>Allow the connection if it is secure</b><br><i>This includes only connections that have been authenticated by using IPsec.</i></span></label>${rd('action', 'Block', 'Block the connection', '', 'wf.p.action')}`;
        if (s === 'profile') return `<h4>Profile</h4><p>Specify the profiles for which this rule applies.</p><p>When does this rule apply?</p><label class="ck sec-opt" data-x="wf.prof.domain"><input type="checkbox" data-f="pd" ${d.pd ? 'checked' : ''}><span><b>Domain</b><br><i>Applies when a computer is connected to its corporate domain.</i></span></label><label class="ck sec-opt" data-x="wf.prof.private"><input type="checkbox" data-f="pv" ${d.pv ? 'checked' : ''}><span><b>Private</b><br><i>Applies when a computer is connected to a private network location, such as a home or work place.</i></span></label><label class="ck sec-opt" data-x="wf.prof.public"><input type="checkbox" data-f="pu" ${d.pu ? 'checked' : ''}><span><b>Public</b><br><i>Applies when a computer is connected to a public network location.</i></span></label>`;
        return `<h4>Name</h4><p>Specify the name and description of this rule.</p><label data-x="wf.p.general">Name:<input type="text" data-f="name" value="${h(d.name)}"></label><label data-x="wf.p.general">Description (optional):<textarea data-f="desc" rows="4">${h(d.desc)}</textarea></label>`;
      },
      wire: (s, m) => m.$$('[data-f]').forEach(i => i.oninput = i.onchange = () => { d[i.dataset.f] = i.type === 'checkbox' ? i.checked : i.value; if (i.dataset.f === 'prog') d.progMode = 'one'; if (i.dataset.f === 'ports') d.portMode = 'some'; if (i.dataset.f === 'group') d.type = 'predef'; if (i.dataset.f === 'type') m.redraw(); }),
      read: s => {
        if (s === 'program' && d.progMode === 'one' && !/\.exe$/i.test(d.prog.trim())) return stop(WFN, 'Enter the full path of a program, ending in <b>.exe</b>.');
        if (s === 'program' && d.type === 'program' && d.progMode === 'any') return stop(WFN, 'A program rule for <b>all programs</b> on every port would open the whole computer. Choose a specific program path — or use a Port rule.');
        if (s === 'ports' && d.portMode === 'some' && (!d.ports.trim() || !portOk(d.ports) || d.ports.trim() === ANY)) return stop(WFN, 'The port is not valid. Enter a port number from 0 to 65535, a range (5000-5010) or a comma-separated list.');
        if (s === 'profile' && !d.pd && !d.pv && !d.pu) return stop(WFN, 'Select at least one profile.');
        if (s === 'name' && !d.name.trim()) return stop(WFN, 'You must specify a name for the rule.');
      },
      finish: () => {
        const x = X(c).fw;
        if (d.type === 'predef') {
          const rs = fwRules(c).filter(r => r.dir === dir && r.group === d.group);
          rs.forEach(r => fwPatch(c, r, { enabled: true, action: d.action }));
          S.did(`${d.action === 'Allow' ? 'Enabled' : 'Set to Block'} the "${d.group}" rules on ${c.name}`, `<p>${plural(rs.length, 'predefined rule')} of the group <b>${h(d.group)}</b> ${rs.length === 1 ? 'is' : 'are'} now enabled with the action <b>${d.action}</b>.</p><p>Using the predefined group is the right way to open a Windows feature: Microsoft's rules are tied to the correct program and service, which is safer than a bare "allow port 3389" rule you write yourself.</p>`);
        } else {
          const ports = d.type === 'program' ? ANY : d.portMode === 'all' ? ANY : d.ports.replace(/\s+/g, '').replace(/,/g, ', ');
          const r = { id: 'u' + x.seq++, dir, name: d.name.trim(), desc: d.desc.trim(), group: '', proto: d.type === 'program' ? ANY : d.proto, lport: dir === 'in' ? ports : ANY, rport: dir === 'out' ? ports : ANY, prog: d.type !== 'port' && d.progMode === 'one' ? d.prog.trim() : ANY, laddr: ANY, raddr: (d.type === 'custom' && d.raddr.trim()) || ANY, profile: profStr([d.pd, d.pv, d.pu]), enabled: true, action: d.action, builtin: false };
          x.added.push(r);
          wui.sel = dir; wui.pick = 'f:' + r.id;
          S.did(`Created the ${dir === 'in' ? 'inbound' : 'outbound'} firewall rule "${r.name}" on ${c.name}`, `<p><b>${r.action}</b> ${r.proto === ANY ? 'all protocols' : r.proto}${ports !== ANY ? ' port <b>' + h(ports) + '</b>' : ''}${r.prog !== ANY ? ' for <code>' + h(r.prog) + '</code>' : ''}, profiles: ${r.profile}${r.raddr !== ANY ? ', only from ' + h(r.raddr) : ''}.</p><p>Open as little as possible: the exact port, the profile the server is really on (Domain), and where you can, only the addresses that need it (Scope). ${r.profile === 'All' ? 'This rule applies on <b>Public</b> networks too — for a server in the office, Domain alone would have been enough.' : ''}</p>${r.action === 'Block' ? '<p><gl-i class=warn></gl-i> A Block rule beats every Allow rule for the same traffic.</p>' : ''}`);
        }
        S.commit();
      }
    });
  }
  function fwPropsDlg(c) {
    const sw = fwSw(c), d = {};
    PROFK.forEach(p => { const f = fwProf(c, p); d['st_' + p] = sw[p] ? 'On (recommended)' : 'Off'; ['inb', 'outb', 'notify', 'logSize', 'logDrop', 'logOk'].forEach(k => { d[k + '_' + p] = f[k]; }); });
    const sl = (f, opts, x) => `<select data-f="${f}" data-x="${x}">${opts.map(o => `<option ${String(d[f]) === o ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
    const tab = p => () => `<p>Specify behavior for when a computer is connected to ${p === 'domain' ? 'its corporate domain' : p === 'private' ? 'a private network location' : 'a public network location'}.</p>
      <fieldset><legend>State</legend><div class="wf-grid"><span>Firewall state:</span>${sl('st_' + p, ['On (recommended)', 'Off'], 'wf.props.state')}<span>Inbound connections:</span>${sl('inb_' + p, ['Block (default)', 'Block all connections', 'Allow'], 'wf.props.inbound')}<span>Outbound connections:</span>${sl('outb_' + p, ['Allow (default)', 'Block'], 'wf.props.outbound')}</div><p>Protected network connections: <button class="btn" disabled>Customize…</button></p></fieldset>
      <fieldset><legend>Settings</legend><div class="wf-grid"><span>Display a notification:</span>${sl('notify_' + p, ['Yes', 'No'], 'wf.props.notify')}</div></fieldset>
      <fieldset><legend>Logging</legend><div class="wf-grid"><span>Name:</span><input type="text" value="${h(fwProf(c, p).log)}" disabled><span>Size limit (KB):</span><input type="number" data-f="logSize_${p}" min="1" max="32767" value="${h(d['logSize_' + p])}" data-x="wf.props.log"><span>Log dropped packets:</span>${sl('logDrop_' + p, ['No (default)', 'Yes'], 'wf.props.log')}<span>Log successful connections:</span>${sl('logOk_' + p, ['No (default)', 'Yes'], 'wf.props.log')}</div></fieldset>`;
    tabDlg(WFN + ' on ' + (where(WF) === 'Local' ? 'Local Computer' : c.name), [['Domain Profile', 'wf.prof.domain', tab('domain')], ['Private Profile', 'wf.prof.private', tab('private')], ['Public Profile', 'wf.prof.public', tab('public')],
    ['IPsec Settings', 'wf.csr', () => '<fieldset><legend>IPsec defaults</legend><p>Specify settings used by IPsec to establish secured connections.</p><button class="btn" disabled>Customize…</button></fieldset><fieldset><legend>IPsec exemptions</legend><p>Exempt ICMP from IPsec: <select disabled><option>No (default)</option></select></p></fieldset><fieldset><legend>IPsec tunnel authorization</legend><label class="ck"><input type="radio" checked disabled><span>None</span></label><label class="ck"><input type="radio" disabled><span>Advanced</span></label></fieldset>']], {
      d, width: 470, cls: 'sp-dlg wf-dlg', apply: () => {
        const x = X(c).fw, notes = [];
        PROFK.forEach(p => {
          const on = d['st_' + p] !== 'Off', old = fwProf(c, p), nw = { inb: d['inb_' + p], outb: d['outb_' + p], notify: d['notify_' + p], logSize: Math.max(1, Math.min(32767, Math.round(+d['logSize_' + p]) || 4096)), logDrop: d['logDrop_' + p], logOk: d['logOk_' + p] };
          if (on !== !!sw[p]) { sw[p] = on; notes.push(`<p>${PROFN[p]} profile: firewall <b>${on ? 'on' : 'OFF'}</b>. ${on ? '' : 'Every program that listens on the network is now reachable from that kind of network. Acceptable for a two-minute test ("does it work without the firewall?") — then switch it back on and allow the one port instead.'}</p>`); }
          const ch = Object.keys(nw).filter(k => String(nw[k]) !== String(old[k]));
          if (ch.length) {
            x.prof[p] = Object.assign(x.prof[p] || {}, nw);
            if (ch.includes('inb')) notes.push(`<p>${PROFN[p]} profile, inbound: <b>${nw.inb}</b>. ${/^Allow/.test(nw.inb) ? '<gl-i class=warn></gl-i> That lets in everything no rule blocks — the firewall is on in name only.' : /all/.test(nw.inb) ? '<gl-i class=warn></gl-i> "Block all connections" ignores every Allow rule: file sharing, Remote Desktop and remote management all stop.' : ''}</p>`);
            if (ch.includes('outb')) notes.push(`<p>${PROFN[p]} profile, outbound: <b>${nw.outb}</b>. ${/^Block/.test(nw.outb) ? '<gl-i class=warn></gl-i> Now only traffic with an outbound Allow rule may leave: expect Windows Update, DNS lookups to unusual servers and many applications to break until rules are added.' : ''}</p>`);
            if (ch.includes('logDrop') || ch.includes('logOk')) notes.push(`<p>${PROFN[p]} profile logging: dropped packets ${nw.logDrop.replace(' (default)', '')}, successful connections ${nw.logOk.replace(' (default)', '')}. With "Log dropped packets" on, <code>pfirewall.log</code> shows every blocked connection with its port — the quickest proof that it is (or is not) the firewall.</p>`);
          }
        });
        if (!notes.length) return;
        S.did(`Changed the firewall settings of ${c.name}`, notes.join(''));
        S.commit();
      }
    });
  }

  // ===========================================================================
  // 3. LOCAL USERS AND GROUPS (lusrmgr.msc)
  // ===========================================================================
  const LU = 'lusrmgr', LUN = 'Local Users and Groups';
  const NTA = 'NT AUTHORITY\\';
  // [name, description, servers only?]
  const LGROUPS = [
    ['Access Control Assistance Operators', 'Members of this group can remotely query authorization attributes and permissions for resources on this computer.'],
    ['Administrators', 'Administrators have complete and unrestricted access to the computer/domain'],
    ['Backup Operators', 'Backup Operators can override security restrictions for the sole purpose of backing up or restoring files'],
    ['Certificate Service DCOM Access', 'Members of this group are allowed to connect to Certification Authorities in the enterprise', 1],
    ['Cryptographic Operators', 'Members are authorized to perform cryptographic operations.'],
    ['Device Owners', 'Members of this group can change system-wide settings.'],
    ['Distributed COM Users', 'Members are allowed to launch, activate and use Distributed COM objects on this machine.'],
    ['Event Log Readers', 'Members of this group can read event logs from local machine'],
    ['Guests', 'Guests have the same access as members of the Users group by default, except for the Guest account which is further restricted'],
    ['Hyper-V Administrators', 'Members of this group have complete and unrestricted access to all features of Hyper-V.'],
    ['IIS_IUSRS', 'Built-in group used by Internet Information Services.', 2],
    ['Network Configuration Operators', 'Members in this group can have some administrative privileges to manage configuration of networking features'],
    ['Performance Log Users', 'Members of this group may schedule logging of performance counters, enable trace providers, and collect event traces both locally and via remote access to this computer'],
    ['Performance Monitor Users', 'Members of this group can access performance counter data locally and remotely'],
    ['Power Users', 'Power Users are included for backwards compatibility and possess limited administrative powers'],
    ['Print Operators', 'Members can administer printers installed on domain controllers', 1],
    ['RDS Endpoint Servers', 'Servers in this group run virtual machines and host sessions where users RemoteApp programs and personal virtual desktops run. This group needs to be populated on servers running RD Connection Broker.', 1],
    ['RDS Management Servers', 'Servers in this group can perform routine administrative actions on servers running Remote Desktop Services.', 1],
    ['RDS Remote Access Servers', 'Servers in this group enable users of RemoteApp programs and personal virtual desktops access to these resources.', 1],
    ['Remote Desktop Users', 'Members in this group are granted the right to logon remotely'],
    ['Remote Management Users', 'Members of this group can access WMI resources over management protocols (such as WS-Management via the Windows Remote Management service). This applies only to WMI namespaces that grant access to the user.'],
    ['Replicator', 'Supports file replication in a domain'],
    ['Storage Replica Administrators', 'Members of this group have complete and unrestricted access to all features of Storage Replica.', 1],
    ['System Managed Accounts Group', 'Members of this group are managed by the system.'],
    ['Users', 'Users are prevented from making accidental or intentional system-wide changes and can run most applications']
  ];
  const GPO_ADMINS = ['g-da', 'g-helpdesk'];     // BW-Workstation-Baseline › Restricted Groups › BUILTIN\Administrators
  function luState(c) {
    const x = X(c);
    if (x.lu) return x.lu;
    const ws = isWs(c), U0 = (name, full, desc, o) => Object.assign({ name, full, desc, disabled: false, locked: false, mustChange: false, cantChange: false, neverExpires: false, pwSet: iso(Date.now() - (200 + hash(c.id + name) % 500) * DAY), profile: '', script: '', home: '' }, o);
    const users = [
      U0(ws ? 'bw-localadmin' : 'Administrator', '', 'Built-in account for administering the computer/domain', { builtin: 'admin', disabled: ws, neverExpires: true }),
      U0('DefaultAccount', '', 'A user account managed by the system.', { builtin: 'default', disabled: true, neverExpires: true, pwSet: null }),
      U0('Guest', '', 'Built-in account for guest access to the computer/domain', { builtin: 'guest', disabled: true, cantChange: true, neverExpires: true, pwSet: null }),
      U0('WDAGUtilityAccount', '', 'A user account managed and used by the system for Windows Defender Application Guard scenarios.', { builtin: 'wdag', disabled: true })];
    if (c.id === 'c-print01') users.push(U0('scan-local', 'Scanner (local account)', 'Used by the two old copiers that cannot sign in with a domain account', { cantChange: true, neverExpires: true }));
    if (c.id === 'c-web01') users.push(U0('webdeploy', 'Web Deploy', 'Used by the web agency to publish the intranet site (local, no domain rights)', { neverExpires: true }));
    if (c.id === 'c-fs01') users.push(U0('breakglass', 'Emergency access', 'Local account for restores if the domain is unavailable. Password is in the IT safe.', { disabled: true, neverExpires: true }));
    if (ws) users.push(U0('setup', 'Setup', 'Account created by the imaging process', { disabled: true }));
    const admin = users[0].name;
    const mem = {
      Administrators: [admin, 'g-da'].concat(ws ? ['g-helpdesk'] : c.id === 'c-web01' ? ['webdeploy'] : []),
      Guests: ['Guest'], Users: [NTA + 'Authenticated Users', NTA + 'INTERACTIVE', 'g-du'], 'System Managed Accounts Group': ['DefaultAccount'],
      IIS_IUSRS: [NTA + 'IUSR'], 'Remote Desktop Users': ws ? [] : ['g-helpdesk'], 'Remote Management Users': ws ? [] : ['g-helpdesk'],
      'Backup Operators': c.id === 'c-fs01' && S.obj('u-svcbackup') ? ['u-svcbackup'] : [], 'Print Operators': c.id === 'c-print01' ? ['g-helpdesk'] : [],
      'Event Log Readers': ws ? [] : ['g-helpdesk'], 'Performance Monitor Users': [], 'Power Users': c.id === 'c-print01' ? ['scan-local'] : []
    };
    const groups = LGROUPS.filter(g => g[2] === 2 ? S.srvHas(c, 'Web-Server') : !(g[2] === 1 && ws)).map(g => ({ name: g[0], desc: g[1], builtin: true, members: (mem[g[0]] || []).filter(m => !/^[ug]-/.test(m) || S.obj(m)) }));
    return x.lu = { users, groups };
  }
  const luBuiltin = (c, kind) => luState(c).users.find(u => u.builtin === kind);
  // A local account is known by its NAME wherever it is used, so a rename has to follow it into the groups and user rights.
  function luRename(c, u, name) {
    const old = u.name, x = X(c);
    luState(c).groups.forEach(g => { g.members = g.members.map(m => m === old ? name : m); });
    Object.keys(x.rights).forEach(r => { x.rights[r] = x.rights[r].map(m => m === old ? name : m); });
    u.name = name;
  }
  const luGroup = (c, name) => luState(c).groups.find(g => g.name.toLowerCase() === String(name).toLowerCase());
  // Members of a local group: AD object ids ('g-da', 'u-amorgan') for domain accounts, plain names for local accounts and built-in identities.
  // A domain controller has no local groups: there the question is answered by the domain's own Builtin group of that name.
  S.localGroup = function (c, name) {
    if (!c) return [];
    if (isDC(c)) { const g = S.all('group').find(k => k.parent === 'builtin' && k.name.toLowerCase() === String(name).toLowerCase()); return g ? g.members.slice() : []; }
    const g = luGroup(c, name);
    return g ? g.members.slice() : [];
  };
  const luMember = m => S.obj(m) ? pname(m) : m;
  const luMemberIcon = m => S.ic(S.obj(m) ? S.obj(m).type === 'user' ? 'user' : 'group' : /^NT AUTHORITY/.test(m) ? 'group' : 'user');
  const NAMEBAD = /["\/\\\[\]:;|=,+*?<>@]/;
  const nameErr = (c, n, what, self) => !n ? 'You must type a name.' : n.length > (what === 'user' ? 20 : 256) || NAMEBAD.test(n) || /^[. ]+$/.test(n)
    ? `The following error occurred while attempting to ${self ? 'rename' : 'create'} the ${what} ${h(n)} on computer ${h(c.name)}:<br><br>The ${what} name is not valid. A ${what} name cannot ${what === 'user' ? 'be longer than 20 characters, ' : ''}consist only of periods or spaces, or contain these characters:<br><code>" / \\ [ ] : ; | = , + * ? &lt; &gt; @</code>`
    : luState(c).users.concat(luState(c).groups).some(k => k !== self && k.name.toLowerCase() === n.toLowerCase())
      ? `The following error occurred while attempting to ${self ? 'rename' : 'create'} the ${what} ${h(n)} on computer ${h(c.name)}:<br><br>The ${what === 'user' ? 'account' : 'specified local group'} already exists.` : null;
  // Local accounts on a domain member follow the same password policy as everyone else. The text is checked and then thrown away:
  // the simulator never keeps a password, only the time one was set.
  function pwErr(c, name, a, b, action) {
    if (a !== b) return 'The passwords you typed do not match. Type the new password in both text boxes.';
    const min = +S.secPol(c, 'Minimum password length') || 0, cx = S.secPol(c, 'Password must meet complexity requirements') === 'Enabled';
    const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(r => r.test(a)).length;
    if (a.length < min || (cx && (kinds < 3 || (name.length > 2 && a.toLowerCase().includes(name.toLowerCase())))))
      return `The following error occurred while attempting to ${action} the user ${h(name)} on computer ${h(c.name)}:<br><br>The password does not meet the password policy requirements. Check the minimum password length, password complexity and password history requirements.<br><br><span class="muted">Here: at least ${min} characters${cx ? ', three of the four kinds (capital, small letter, digit, symbol) and not containing the account name' : ''}. Local accounts follow the domain's password policy too.</span>`;
    return null;
  }

  const lui = { sel: 'users', open: { root: 1 }, pick: null, back: [], fwd: [] };
  const UDIS = over(S.ic('user'), B.down);
  S.views.lusrmgr = {
    render(root) {
      const c = S.host(LU), dc = isDC(c), st = dc ? null : luState(c), loc = where(LU) === 'Local' ? 'Local' : c.name;
      const tree = `<div class="tn top ${lui.sel === 'root' ? 'sel' : ''}" data-act="sel" data-id="root" data-x="lu.root"><span class="tw"></span><span class="ti">${dc ? over(S.app(LU, 16), svg('<circle cx="11.5" cy="11.5" r="4.2" fill="#d13438"/><path d="M9.8 9.8l3.4 3.4M13.2 9.8l-3.4 3.4" stroke="#fff" stroke-width="1.3"/>')) : S.app(LU, 16)}</span>Local Users and Groups (${h(loc)})</div>` +
        (dc ? '' : node(lui, 'users', 1, I.folder, 'Users', 'lu.users') + node(lui, 'groups', 1, I.folder, 'Groups', 'lu.groups'));
      let right, n = 0;
      if (dc) right = page(LU, `<div class="lu-dc" data-x="lu.dc">${S.ic('error', 32)}<div>The computer ${h(c.name)} is a domain controller. This snap-in cannot be used on a domain controller. Domain accounts are managed with the Active Directory Users and Computers snap-in.${S.views.ad ? '<p><button class="btn" data-act="openad" data-x="lu.dc">Open Active Directory Users and Computers</button></p>' : ''}</div></div>`);
      else if (lui.sel === 'groups') { n = st.groups.length; right = list(LU, [['Name', 'lu.col.name'], ['Description', 'lu.col.desc']], st.groups.map((g, i) => tr(lui, 'g:' + i, luGroupX(g), S.ic('group'), [h(g.name), h(g.desc)]))); }
      else if (lui.sel === 'users') { n = st.users.length; right = list(LU, [['Name', 'lu.col.name'], ['Full Name', 'lu.col.full'], ['Description', 'lu.col.desc']], st.users.map((u, i) => tr(lui, 'u:' + i, luUserX(u), u.disabled ? UDIS : S.ic('user'), [h(u.name), h(u.full), h(u.desc)], u.disabled ? 'off' : ''))); }
      else right = list(LU, [['Name', 'lu.col.name']], [tr(lui, 'users', 'lu.users', I.folder, ['Users']), tr(lui, 'groups', 'lu.groups', I.folder, ['Groups'])]);
      root.innerHTML = frame({
        app: LU, p: 'lu', title: LUN, tree, right,
        tools: tb('back', 'back', 'Back', 'lu.tb.back', !lui.back.length) + tb('fwd', 'fwd', 'Forward', 'lu.tb.back', !lui.fwd.length) + tb('up', 'up', 'Up one level', 'lu.tb.back', lui.sel === 'root') + '<span class="tsep"></span>' +
          tb('new', 'plus', lui.sel === 'groups' ? 'New Group…' : 'New User…', 'lu.tb.new', dc || lui.sel === 'root') + tb('del', 'del', 'Delete', 'lu.m.delete', dc) + tb('props', 'props', 'Properties', 'lu.m.props', dc) + tb('refresh', 'refresh', 'Refresh', 'lu.tb.refresh') + tb('export', 'exportlist', 'Export List…', 'lu.tb.refresh', dc) + tb('help', 'help', 'Help', 'lu.window'),
        status: `<span>${h(c.name)}</span><span>${n ? n + (lui.sel === 'groups' ? ' groups' : ' users') : ''}</span><span>${dc ? 'A domain controller has no local accounts' : 'Tip: right-click a user for Set Password… · double-click a group to see who is in it'}</span>`
      });
      root.onclick = e => { const a = e.target.closest('[data-act]'); if (a) return luAct(a.dataset.act, a.dataset.id, e, a); pickRow(lui, root, e); };
      root.ondblclick = e => { const r = e.target.closest('tr[data-id]'); if (r) luOpen(c, r.dataset.id); };
      root.oncontextmenu = e => {
        e.stopPropagation();
        const r = pickRow(lui, root, e), tn = e.target.closest('.tn[data-id]');
        if (r) S.ctx(e, luMenu(c, r.dataset.id)); else if (tn) S.ctx(e, luMenu(c, tn.dataset.id)); else if (e.target.closest('.mmc-list')) S.ctx(e, luMenu(c, lui.sel));
        else e.preventDefault();
      };
    }
  };
  const luUserX = u => u.builtin === 'admin' ? 'lu.u.admin' : u.builtin === 'guest' ? 'lu.u.guest' : u.builtin ? 'lu.u.system' : 'lu.u.local';
  const luGroupX = g => ({ Administrators: 'lu.g.admins', 'Remote Desktop Users': 'lu.g.rdp', Users: 'lu.g.users', 'Backup Operators': 'lu.g.backup', 'Remote Management Users': 'lu.g.rm', 'Event Log Readers': 'lu.g.evt', Guests: 'lu.g.guests', IIS_IUSRS: 'lu.g.iis', 'Power Users': 'lu.g.power', 'Print Operators': 'lu.g.print' }[g.name] || (g.builtin ? 'lu.g.other' : 'lu.g.custom'));
  function luOpen(c, id) {
    const [k, v] = gk(id);
    if (k === 'u' && v !== '') return userDlg(c, luState(c).users[+v]);
    if (k === 'g' && v !== '') return groupDlg(c, luState(c).groups[+v]);
    go(lui, id); S.render(LU);
  }
  function luMenu(c, id) {
    const [k, v] = gk(id), help = { label: 'Help', onClick: () => S.explain('lu.window', true) }, refresh = { label: 'Refresh', x: 'lu.tb.refresh', onClick: () => S.render(LU) };
    const conn = { label: 'Connect to another computer…', x: 'lu.connect', onClick: () => connect(LU, 'lu.connect', luRemoteCheck) };
    if (isDC(c)) return [conn, { sep: 1 }, refresh, help];
    const st = luState(c);
    if (k === 'u' && v !== '') { const u = st.users[+v]; return [{ label: 'Set Password…', x: 'lu.m.setpw', onClick: () => setPw(c, u) }, { sep: 1 }, { label: 'All Tasks', sub: [{ label: 'Set Password…', x: 'lu.m.setpw', onClick: () => setPw(c, u) }] }, { sep: 1 }, { label: 'Delete', x: 'lu.m.delete', onClick: () => delUser(c, u) }, { label: 'Rename', x: 'lu.m.rename', onClick: () => renameDlg(c, u, 'user') }, { sep: 1 }, { label: 'Properties', bold: true, x: 'lu.m.props', onClick: () => userDlg(c, u) }, { sep: 1 }, help]; }
    if (k === 'g' && v !== '') { const g = st.groups[+v]; return [{ label: 'Add to Group…', x: 'lu.m.addto', onClick: () => groupDlg(c, g) }, { sep: 1 }, { label: 'All Tasks', sub: [{ label: 'Add to Group…', x: 'lu.m.addto', onClick: () => groupDlg(c, g) }] }, { sep: 1 }, { label: 'Delete', x: 'lu.m.delete', onClick: () => delGroup(c, g) }, { label: 'Rename', x: 'lu.m.rename', onClick: () => renameDlg(c, g, 'group') }, { sep: 1 }, { label: 'Properties', bold: true, x: 'lu.m.props', onClick: () => groupDlg(c, g) }, { sep: 1 }, help]; }
    if (id === 'users') return [{ label: 'New User…', x: 'lu.m.newuser', onClick: () => newUser(c) }, { sep: 1 }, refresh, { label: 'Export List…', onClick: () => luAct('export') }, { sep: 1 }, help];
    if (id === 'groups') return [{ label: 'New Group…', x: 'lu.m.newgroup', onClick: () => newGroup(c) }, { sep: 1 }, refresh, { label: 'Export List…', onClick: () => luAct('export') }, { sep: 1 }, help];
    return [conn, { sep: 1 }, refresh, help];
  }
  // Reading another computer's accounts travels over SMB (TCP 445) to its Remote Registry / SAM interfaces.
  const luRemoteCheck = k => !S.fwAllows(k, 445, 'TCP') ? `The following error occurred while attempting to read the list of users on ${h(k.name)}:<br><br>The network path was not found.<br><br><span class="muted">The firewall of ${h(k.name)} is not letting file-sharing traffic (TCP 445) in.</span>` : null;
  function luAct(name, id, e, el) {
    const c = S.host(LU);
    if (std(name, e, el, { app: LU, p: 'lu', name: LUN })) return;
    const t = lui.pick || lui.sel, [k, v] = gk(t), row = (k === 'u' || k === 'g') && v !== '';
    if (name === 'm-action') return S.ctx(e, luMenu(c, t), el);
    if (name === 'help') return S.explain('lu.window', true);
    if (name === 'openad') return S.openLike('ad', LU);
    if (name === 'export') return S.toast('The list was exported to a text file.', '', LUN);
    if (name === 'new') return lui.sel === 'groups' ? newGroup(c) : newUser(c);
    if (name === 'props') return row ? luOpen(c, t) : S.alert(LUN, 'Select a user or a group in the list first.');
    if (name === 'del') return !row ? S.alert(LUN, 'Select a user or a group in the list first.') : k === 'u' ? delUser(c, luState(c).users[+v]) : delGroup(c, luState(c).groups[+v]);
    if (name === 'sel') go(lui, id);
    else if (name === 'back') step(lui, lui.back, lui.fwd);
    else if (name === 'fwd') step(lui, lui.fwd, lui.back);
    else if (name === 'up') go(lui, 'root');
    S.render(LU);
  }
  const pwFlags = (d, x) => `<label class="ck" data-x="lu.f.mustchange"><input type="checkbox" data-f="mustChange" ${d.mustChange ? 'checked' : ''}><span>User must change password at next logon</span></label>
    <label class="ck" data-x="lu.f.cantchange"><input type="checkbox" data-f="cantChange" ${d.cantChange ? 'checked' : ''} ${d.mustChange ? 'disabled' : ''}><span>User cannot change password</span></label>
    <label class="ck" data-x="lu.f.neverexpires"><input type="checkbox" data-f="neverExpires" ${d.neverExpires ? 'checked' : ''} ${d.mustChange ? 'disabled' : ''}><span>Password never expires</span></label>
    <label class="ck" data-x="lu.f.disabled"><input type="checkbox" data-f="disabled" ${d.disabled ? 'checked' : ''}><span>Account is disabled</span></label>${x || ''}`;
  function newUser(c) {
    const d = { name: '', full: '', desc: '', mustChange: true, cantChange: false, neverExpires: false, disabled: false };
    const m = S.modal({
      title: 'New User', width: 400, body: '', buttons: [{
        label: 'Create', primary: true, x: 'lu.m.newuser', onClick: () => {
          const name = d.name.trim(), a = m.$('#lu-p1').value, b = m.$('#lu-p2').value;
          const bad = nameErr(c, name, 'user') || pwErr(c, name, a, b, 'create');
          if (bad) return stop(LUN, bad);
          const st = luState(c);
          st.users.push({ name, full: d.full.trim(), desc: d.desc.trim(), disabled: !!d.disabled, locked: false, mustChange: !!d.mustChange, cantChange: !d.mustChange && !!d.cantChange, neverExpires: !d.mustChange && !!d.neverExpires, pwSet: iso(Date.now()), profile: '', script: '', home: '' });
          luGroup(c, 'Users').members.push(name);
          S.did(`Created the local user ${name} on ${c.name}`, `<p>A <b>local</b> account exists only on ${h(c.name)}: it can sign in here as <code>${h(c.name)}\\${h(name)}</code> (or <code>.\\${h(name)}</code>) and nowhere else, and Active Directory knows nothing about it. It was added to the local <b>Users</b> group automatically.</p><p>In a domain, local accounts are the exception — a service that cannot use a domain account, or an emergency sign-in. Every one of them is a password somebody has to remember to change, on every computer separately.</p>`);
          S.save(); S.render(LU);
          Object.assign(d, { name: '', full: '', desc: '' }); draw();      // like the real dialog: it stays open, ready for the next account
          return false;
        }
      }, { label: 'Close' }]
    });
    function draw() {
      m.body.innerHTML = `<div class="frm lu-new">${fld('User name:', 'name', d.name, 'lu.f.name', 'maxlength="20" spellcheck="false"')}${fld('Full name:', 'full', d.full, 'lu.f.full')}${fld('Description:', 'desc', d.desc, 'lu.f.desc')}
        <label data-x="lu.f.password">Password:<input type="password" id="lu-p1" autocomplete="new-password"></label><label data-x="lu.f.password">Confirm password:<input type="password" id="lu-p2" autocomplete="new-password"></label>${pwFlags(d)}</div>`;
      m.$$('[data-f]').forEach(i => i.oninput = i.onchange = () => { d[i.dataset.f] = i.type === 'checkbox' ? i.checked : i.value; if (i.dataset.f === 'mustChange') { const keep = [m.$('#lu-p1').value, m.$('#lu-p2').value]; if (d.mustChange) d.cantChange = d.neverExpires = false; draw(); m.$('#lu-p1').value = keep[0]; m.$('#lu-p2').value = keep[1]; } });
      m.$('[data-f=name]').focus();
    }
    draw();
  }
  function setPw(c, u) {
    S.modal({
      title: 'Set Password for ' + u.name, width: 470, cls: 'msgbox',
      body: `<div class="msg" data-x="lu.m.setpw"><div class="msg-ico">${S.ic('warn', 32)}</div><div>Resetting this password might cause irreversible loss of information for this user account. For security reasons, Windows protects certain information by making it impossible to access if the user's password is reset.<br><br>This data loss will occur the next time the user logs off.<br><br>You should use this command only if a user has forgotten his or her password and does not have a password reset disk. If this user has created a password reset disk, he or she should use that disk to set the password.<br><br>If the user knows the password and wants to change it, he or she should log in, then press CTRL+ALT+DELETE and click Change Password.<br><br>For additional information, click Help.</div></div>`,
      buttons: [{
        label: 'Proceed', primary: true, onClick: () => {
          const m = S.modal({
            title: 'Set Password for ' + u.name, width: 400,
            body: `<div class="frm" data-x="lu.f.password"><label>New password:<input type="password" id="lu-p1" autocomplete="new-password"></label><label>Confirm password:<input type="password" id="lu-p2" autocomplete="new-password"></label>
              <div class="sp-note">${S.ic('warn')}<span>If you click OK, the following will occur:<br>This user account will immediately lose access to all of its encrypted files, stored passwords, and personal security certificates.<br><br>If you click Cancel, the password will not be changed and no data loss will occur.</span></div></div>`,
            buttons: [{
              label: 'OK', primary: true, onClick: () => {
                const bad = pwErr(c, u.name, m.$('#lu-p1').value, m.$('#lu-p2').value, 'set the password for');
                if (bad) return stop(LUN, bad);
                u.pwSet = iso(Date.now()); u.locked = false;
                S.did(`Set a new password for the local account ${u.name} on ${c.name}`, `<p>The password of <code>${h(c.name)}\\${h(u.name)}</code> was replaced. The simulator does not keep what you typed — only that a password was set now.</p><p>Unlike a domain reset, this changes <b>one computer</b>. Anything that signs in with this account — a service, a scheduled task, a copier that scans to a folder — still has the old password stored and will start failing until it is updated there too.</p><p>What the warning meant: files the account encrypted with EFS and the passwords it saved in Credential Manager are locked with the <i>old</i> password and are lost after a forced reset.</p>`);
                S.commit();
                S.alert(LUN, 'The password has been set.');
              }
            }, { label: 'Cancel' }]
          });
        }
      }, { label: 'Cancel' }, { label: 'Help', onClick: () => { S.explain('lu.m.setpw', true); return false; } }]
    });
  }
  function delUser(c, u) {
    if (u.builtin) return stop(LUN, `The following error occurred while attempting to delete the user ${h(u.name)}:<br><br>Cannot perform this operation on built-in accounts.`);
    S.confirm(LUN, `Each user account has a unique identifier in addition to their user name. Deleting a user account deletes this identifier and it cannot be restored, even if you create a new account with an identical user name. This can prevent the user from accessing resources they currently have permission to access.<br><br>Are you sure you want to delete the user ${h(u.name)}?`, () => {
      const st = luState(c), x = X(c);
      st.users.splice(st.users.indexOf(u), 1);
      st.groups.forEach(g => { g.members = g.members.filter(m => m !== u.name); });
      Object.keys(x.rights).forEach(r => { x.rights[r] = x.rights[r].filter(m => m !== u.name); });
      lui.pick = null;
      S.did(`Deleted the local user ${u.name} from ${c.name}`, '<p>The account and its security identifier (SID) are gone; it was also taken out of every local group. Permissions that named it now show a bare <code>S-1-5-21-…</code> number, and a new account with the same name would <b>not</b> get them back.</p><p>When unsure, <b>disable</b> the account for a few weeks first: if something breaks, you can switch it back on.</p>');
      S.commit();
    });
  }
  function delGroup(c, g) {
    if (g.builtin) return stop(LUN, `The following error occurred while attempting to delete the group ${h(g.name)}:<br><br>Cannot perform this operation on built-in accounts.`);
    S.confirm(LUN, `Each group is represented by a unique identifier which is independent of the group name. Once a group is deleted, even creating an identically named group in the future will not restore access to resources which currently name this group in the access control list.<br><br>Are you sure you want to delete the group ${h(g.name)}?`, () => {
      const st = luState(c); st.groups.splice(st.groups.indexOf(g), 1); lui.pick = null;
      S.did(`Deleted the local group ${g.name} from ${c.name}`, '<p>The group is gone. Its members are untouched, but they lose whatever the group gave them on this computer.</p>');
      S.commit();
    });
  }
  function renameDlg(c, o, what) {
    const m = S.modal({
      title: 'Rename ' + what, width: 360, body: `<div class="frm" data-x="lu.m.rename"><label>New name for ${h(o.name)}:<input type="text" id="lu-rn" value="${h(o.name)}" spellcheck="false"></label></div>`,
      buttons: [{
        label: 'OK', primary: true, onClick: () => {
          const n = m.$('#lu-rn').value.trim(), old = o.name;
          if (n === old) return;
          if (what === 'user' && o.builtin === 'admin' && isWs(c)) return stop(LUN, `The built-in Administrator account on ${h(c.name)} is renamed by Group Policy (<b>${BASE}</b> › Accounts: Rename administrator account). A local rename would be undone at the next policy refresh.`);
          const bad = nameErr(c, n, what, o); if (bad) return stop(LUN, bad);
          if (what === 'user') luRename(c, o, n); else o.name = n;
          S.did(`Renamed the local ${what} ${old} to ${n} on ${c.name}`, `<p>Only the name changed. The ${what} keeps its security identifier (SID), so its group memberships and every permission that names it keep working.</p>${what === 'user' ? '<p>The profile folder under <code>C:\\Users</code> keeps the old name — that is normal. Services and scheduled tasks that were configured with the old name must be updated by hand.</p>' : ''}`);
          S.commit();
        }
      }, { label: 'Cancel' }]
    });
    m.$('#lu-rn').select();
  }
  function userDlg(c, u) {
    const st = luState(c), memberOf = st.groups.filter(g => g.members.includes(u.name)).map(g => g.name);
    const d = { full: u.full, desc: u.desc, mustChange: u.mustChange, cantChange: u.cantChange, neverExpires: u.neverExpires, disabled: u.disabled, locked: u.locked, profile: u.profile, script: u.script, home: u.home, groups: memberOf.slice(), sel: null };
    const m = tabDlg(u.name + ' Properties', [
      ['General', 'lu.p.general', () => `<div class="sp-head">${S.ic('user')}<b>${h(u.name)}</b></div>${fld('Full name:', 'full', d.full, 'lu.f.full')}${fld('Description:', 'desc', d.desc, 'lu.f.desc')}${pwFlags(d, `<label class="ck" data-x="lu.f.locked"><input type="checkbox" data-f="locked" ${d.locked ? 'checked' : ''} ${u.locked ? '' : 'disabled'}><span>Account is locked out</span></label>`)}<p class="muted">Password last set: ${u.pwSet ? S.fmtDate(u.pwSet) : 'never'}</p>`],
      ['Member Of', 'lu.p.memberof', () => `<p>Member of:</p><div class="pick-list sp-who">${d.groups.map((g, i) => `<div class="sp-whor ${d.sel === i ? 'sel' : ''}" data-i="${i}">${S.ic('group')}${h(g)}</div>`).join('')}</div><div class="btnrow"><button class="btn" data-w="add" data-x="lu.p.memberof">Add…</button><button class="btn" data-w="rem" data-x="lu.p.memberof" ${d.sel == null ? 'disabled' : ''}>Remove</button></div><p class="muted">Changes to a user's group membership are not effective until the next time the user logs on.</p>`],
      ['Profile', 'lu.p.profile', () => `<fieldset><legend>User profile</legend>${fld('Profile path:', 'profile', d.profile, 'lu.p.profile')}${fld('Logon script:', 'script', d.script, 'lu.p.profile')}</fieldset><fieldset><legend>Home folder</legend>${fld('Local path:', 'home', d.home, 'lu.p.profile')}<label class="ck"><input type="radio" disabled><span>Connect: Z: To:</span></label></fieldset>`]
    ], {
      d, width: 420, cls: 'sp-dlg',
      wire: mm => {
        const mc = mm.$('[data-f=mustChange]'); if (mc) mc.addEventListener('change', () => { if (d.mustChange) d.cantChange = d.neverExpires = false; mm.draw(); });
        mm.$$('.sp-whor').forEach(el => el.onclick = () => { d.sel = +el.dataset.i; mm.draw(); });
        const add = mm.$('[data-w=add]'), rem = mm.$('[data-w=rem]');
        if (add) add.onclick = () => S.pick({ title: 'Select Groups', types: 'Groups', prompt: 'Enter the object names to select:', x: 'lu.p.memberof', items: st.groups.filter(g => !d.groups.includes(g.name)).map(g => ({ id: g.name, label: g.name, sub: g.desc, icon: S.ic('group') })), onPick: ids => { ids.forEach(id => d.groups.push(id)); mm.draw(); } });
        if (rem) rem.onclick = () => { d.groups.splice(d.sel, 1); d.sel = null; mm.draw(); };
      },
      apply: () => {
        const notes = [];
        if (d.mustChange && d.neverExpires) d.neverExpires = false;
        if (u.builtin === 'admin' && d.disabled && !u.disabled && !st.users.some(k => k !== u && !k.disabled && luGroup(c, 'Administrators').members.includes(k.name)) && !luGroup(c, 'Administrators').members.some(mm => S.obj(mm))) return stop(LUN, 'You cannot disable the last account that can administer this computer.');
        if (d.disabled !== u.disabled) notes.push(d.disabled ? `<p>The account is <b>disabled</b>: nobody can sign in with it, and anything running under it (services, tasks) fails at its next start with "logon failure: account currently disabled".</p>` : `<p>The account is <b>enabled</b> again and can sign in.${u.builtin === 'guest' ? ' <gl-i class=warn></gl-i> An enabled Guest account lets anyone in without a password of their own — auditors look for exactly this.' : ''}</p>`);
        if (u.locked && !d.locked) notes.push('<p>The account was <b>unlocked</b>. If it locks again within minutes, something is still trying an old password: a mapped drive, a service, a phone.</p>');
        if (d.neverExpires !== u.neverExpires) notes.push(d.neverExpires ? '<p><b>Password never expires</b> is on — normal for a service account (give it a long random password), wrong for a person.</p>' : '<p>The password now expires like everyone else\'s.</p>');
        if (d.mustChange !== u.mustChange && d.mustChange) notes.push('<p>The user must pick a new password at the next sign-in. Do not set this on an account a <b>service</b> uses: a service cannot answer that prompt and simply fails to start.</p>');
        const addG = d.groups.filter(g => !memberOf.includes(g)), remG = memberOf.filter(g => !d.groups.includes(g));
        if (addG.length || remG.length) notes.push(`<p>${addG.length ? 'Added to: <b>' + addG.map(h).join(', ') + '</b>. ' : ''}${remG.length ? 'Removed from: <b>' + remG.map(h).join(', ') + '</b>.' : ''} Group changes count from the account's next sign-in.${addG.includes('Administrators') ? ' <gl-i class=warn></gl-i> A member of <b>Administrators</b> can do anything on this computer, including reading every file and creating more administrators.' : ''}</p>`);
        const textCh = ['full', 'desc', 'profile', 'script', 'home'].some(k => String(d[k]).trim() !== u[k]);
        if (!notes.length && !textCh && d.cantChange === u.cantChange && d.mustChange === u.mustChange) return;
        Object.assign(u, { full: d.full.trim(), desc: d.desc.trim(), profile: d.profile.trim(), script: d.script.trim(), home: d.home.trim(), mustChange: !!d.mustChange, cantChange: !!d.cantChange, neverExpires: !!d.neverExpires, disabled: !!d.disabled, locked: !!d.locked });
        addG.forEach(g => luGroup(c, g).members.push(u.name)); remG.forEach(g => { const G2 = luGroup(c, g); G2.members = G2.members.filter(k => k !== u.name); });
        S.did(`Changed the local account ${u.name} on ${c.name}`, notes.join('') || '<p>The account\'s details were updated.</p>');
        luEnforce(c);
        S.commit();
      }
    });
    return m;
  }
  // Restricted Groups: on the company's PCs a GPO decides who is in the local Administrators group, and it resets the list at every refresh.
  function luEnforce(c) {
    if (!isWs(c)) return;
    const g = luGroup(c, 'Administrators'), admin = luBuiltin(c, 'admin').name, want = [admin].concat(GPO_ADMINS.filter(id => S.obj(id)));
    const extra = g.members.filter(m => !want.includes(m)), missing = want.filter(m => !g.members.includes(m));
    if (!extra.length && !missing.length) return;
    g.members = want;
    S.did(`Group Policy reset the Administrators group on ${c.name}`, `<p>${extra.length ? 'Removed again: <b>' + extra.map(m => h(luMember(m))).join(', ') + '</b>. ' : ''}${missing.length ? 'Put back: <b>' + missing.map(m => h(luMember(m))).join(', ') + '</b>.' : ''}</p><p>The GPO <b>${BASE}</b> has a <b>Restricted Groups</b> setting for <code>BUILTIN\\Administrators</code>: exactly ${GPO_ADMINS.map(id => h(pname(id))).join(' and ')} (plus the built-in account). At every policy refresh Windows makes the group match that list — that is how the company stops "temporary" local admins from becoming permanent. (The simulator fast-forwards to the next refresh; really it takes up to 90 minutes or a <code>gpupdate</code>.)</p><p>To give someone admin rights on a PC properly, add them to the right <b>domain group</b> or change the GPO.</p>`);
  }
  function groupDlg(c, g) {
    const st = luState(c), d = { desc: g.desc, list: g.members.slice(), sel: null };
    tabDlg(g.name + ' Properties', [['General', 'lu.p.members', () => `<div class="sp-head">${S.ic('group')}<b>${h(g.name)}</b></div>${fld('Description:', 'desc', d.desc, 'lu.f.desc')}<p>Members:</p><div class="pick-list sp-who" data-x="lu.p.members">${d.list.map((mb, i) => `<div class="sp-whor ${d.sel === i ? 'sel' : ''}" data-i="${i}">${luMemberIcon(mb)}${h(luMember(mb))}</div>`).join('')}</div>
      <div class="btnrow"><button class="btn" data-w="add" data-x="lu.p.add">Add…</button><button class="btn" data-w="rem" data-x="lu.p.remove" ${d.sel == null ? 'disabled' : ''}>Remove</button></div><p class="muted">Changes to a user's group membership are not effective until the next time the user logs on.</p>`]], {
      d, width: 420, cls: 'sp-dlg',
      wire: mm => {
        mm.$$('.sp-whor').forEach(el => el.onclick = () => { d.sel = +el.dataset.i; mm.draw(); });
        mm.$('[data-w=add]').onclick = () => pickWho(c, { title: 'Select Users, Computers, Service Accounts, or Groups', locals: st.users.map(u => u.name), x: 'lu.p.add', onPick: ps => { ps.forEach(p => { if (!d.list.includes(p)) d.list.push(p); }); mm.draw(); } });
        mm.$('[data-w=rem]').onclick = () => { d.list.splice(d.sel, 1); d.sel = null; mm.draw(); };
      },
      apply: () => {
        const add = d.list.filter(m => !g.members.includes(m)), rem = g.members.filter(m => !d.list.includes(m));
        if (!add.length && !rem.length && d.desc.trim() === g.desc) return;
        if (g.name === 'Administrators' && !d.list.length) return stop(LUN, 'The Administrators group must keep at least one member, otherwise nobody could manage this computer.');
        g.desc = d.desc.trim(); g.members = d.list.slice();
        const what = { Administrators: 'Members have <b>complete control</b> of this computer. Keep this list short and made of groups, not people.', 'Remote Desktop Users': 'Members may sign in with <b>Remote Desktop</b> — without being administrators. This is the right way to let someone work on a server remotely.', 'Backup Operators': 'Members can read and overwrite <b>every file</b> regardless of its permissions (for backup and restore) — nearly as powerful as an administrator.', 'Remote Management Users': 'Members can connect with PowerShell remoting (WinRM) without being administrators.', 'Event Log Readers': 'Members can read the event logs, also remotely — handy for helpdesk and monitoring without admin rights.', Users: 'Ordinary users: they can run programs and use printers, but not change the system.' }[g.name];
        if (add.length || rem.length) S.did(`Changed the members of the local group ${g.name} on ${c.name}`, `<p>${add.length ? 'Added: <b>' + add.map(m => h(luMember(m))).join(', ') + '</b>. ' : ''}${rem.length ? 'Removed: <b>' + rem.map(m => h(luMember(m))).join(', ') + '</b>.' : ''}</p>${what ? '<p>' + what + '</p>' : ''}<p>This is the usual pattern: a <b>domain group</b> goes into a <b>local group</b> on the server. Staff changes are then made once, in Active Directory, and never on the server again. It takes effect at the person's next sign-in.</p>`);
        luEnforce(c);
        S.commit();
      }
    });
  }
  function newGroup(c) {
    const d = { name: '', desc: '', list: [], sel: null };
    const m = S.modal({
      title: 'New Group', width: 400, body: '', buttons: [{
        label: 'Create', primary: true, x: 'lu.m.newgroup', onClick: () => {
          const name = d.name.trim(), bad = nameErr(c, name, 'group'); if (bad) return stop(LUN, bad);
          luState(c).groups.push({ name, desc: d.desc.trim(), builtin: false, members: d.list.slice() });
          S.did(`Created the local group ${name} on ${c.name}`, `<p>A local group can only be used on ${h(c.name)} itself — in the permissions of its folders, printers or user rights. It can contain local accounts <b>and</b> domain users and groups.</p><p>Most of the time a domain group is the better choice, because it works on every server. Local groups make sense for the built-in roles (Administrators, Remote Desktop Users…).</p>`);
          S.commit();
        }
      }, { label: 'Close' }]
    });
    function draw() {
      m.body.innerHTML = `<div class="frm">${fld('Group name:', 'name', d.name, 'lu.f.name', 'spellcheck="false"')}${fld('Description:', 'desc', d.desc, 'lu.f.desc')}<p>Members:</p><div class="pick-list sp-who" data-x="lu.p.members">${d.list.map((mb, i) => `<div class="sp-whor ${d.sel === i ? 'sel' : ''}" data-i="${i}">${luMemberIcon(mb)}${h(luMember(mb))}</div>`).join('')}</div><div class="btnrow"><button class="btn" data-w="add" data-x="lu.p.add">Add…</button><button class="btn" data-w="rem" data-x="lu.p.remove" ${d.sel == null ? 'disabled' : ''}>Remove</button></div></div>`;
      m.$$('[data-f]').forEach(i => i.oninput = () => { d[i.dataset.f] = i.value; });
      m.$$('.sp-whor').forEach(el => el.onclick = () => { d.sel = +el.dataset.i; draw(); });
      m.$('[data-w=add]').onclick = () => pickWho(c, { locals: luState(c).users.map(u => u.name), x: 'lu.p.add', onPick: ps => { ps.forEach(p => { if (!d.list.includes(p)) d.list.push(p); }); draw(); } });
      m.$('[data-w=rem]').onclick = () => { d.list.splice(d.sel, 1); d.sel = null; draw(); };
    }
    draw();
  }

  // ===========================================================================
  // 4. CERTIFICATES - LOCAL COMPUTER (certlm.msc)
  // ===========================================================================
  const CM = 'certlm', CMN = 'Certificates - Local Computer';
  const BWROOT = 'Brightwave Root CA', BWISS = 'Brightwave Issuing CA', ALLP = '<All>', TLS = 'Server Authentication', CLT = 'Client Authentication';
  const STORES = [['my', 'Personal', 'crt.store.personal'], ['root', 'Trusted Root Certification Authorities', 'crt.store.root'], ['trust', 'Enterprise Trust', 'crt.store.other'], ['ca', 'Intermediate Certification Authorities', 'crt.store.ca'],
    ['pub', 'Trusted Publishers', 'crt.store.publishers'], ['dis', 'Untrusted Certificates', 'crt.store.untrusted'], ['authroot', 'Third-Party Root Certification Authorities', 'crt.store.thirdparty'], ['people', 'Trusted People', 'crt.store.other'],
    ['clientauth', 'Client Authentication Issuers', 'crt.store.other'], ['preview', 'Preview Build Roots', 'crt.store.other'], ['testroots', 'Test Roots', 'crt.store.other'], ['rd', 'Remote Desktop', 'crt.store.rdp'],
    ['req', 'Certificate Enrollment Requests', 'crt.store.other'], ['sc', 'Smart Card Trusted Roots', 'crt.store.other'], ['tpa', 'Trusted Packaged App Installation Authorities', 'crt.store.other'], ['td', 'Trusted Devices', 'crt.store.other'],
    ['webhost', 'Web Hosting', 'crt.store.webhosting'], ['wlid', 'Windows Live ID Token Issuer', 'crt.store.other']];
  const storeName = id => (STORES.find(s => s[0] === id) || ['', id])[1];
  // Microsoft's own roots. Several expired long ago and are STILL in every Windows: old signed files are checked against them.
  const MSROOTS = [['Microsoft Root Certificate Authority 2010', '2010-06-23', '2035-06-23', 'Microsoft Root Certificate Authority 2010'], ['Microsoft Root Certificate Authority 2011', '2011-03-22', '2036-03-22', 'Microsoft Root Certificate Authority 2011'],
    ['Microsoft Root Certificate Authority', '2001-05-09', '2021-05-09', 'Microsoft Root Certificate Authority'], ['Microsoft Root Authority', '1997-01-10', '2020-12-31', 'Microsoft Root Authority'], ['Microsoft Authenticode(tm) Root Authority', '1995-01-01', '1999-12-31', 'Microsoft Authenticode(tm) Root'],
    ['Copyright (c) 1997 Microsoft Corp.', '1997-10-01', '1999-12-30', 'Microsoft Timestamp Root'], ['Microsoft ECC Product Root Certificate Authority 2018', '2018-02-27', '2043-02-27', 'Microsoft ECC Product Root Certificate Authority 2018'],
    ['Microsoft Time Stamp Root Certificate Authority 2014', '2014-10-22', '2039-10-22', 'Microsoft Time Stamp Root Certificate Authority 2014'], ['NO LIABILITY ACCEPTED, (c)97 VeriSign, Inc.', '1997-05-12', '2004-01-07', 'VeriSign Time Stamping CA'],
    ['Thawte Timestamping CA', '1997-01-01', '2020-12-31', 'Thawte Timestamping CA'], ['Symantec Enterprise Mobile Root for Microsoft', '2012-03-15', '2032-03-14', '']];
  const PUBROOTS = [['DigiCert Global Root CA', '2006-11-10', '2031-11-10', 'DigiCert'], ['DigiCert Global Root G2', '2013-08-01', '2038-01-15', 'DigiCert Global Root G2'], ['DigiCert High Assurance EV Root CA', '2006-11-10', '2031-11-10', 'DigiCert'],
    ['DigiCert Assured ID Root CA', '2006-11-10', '2031-11-10', 'DigiCert'], ['Baltimore CyberTrust Root', '2000-05-12', '2025-05-12', 'DigiCert Baltimore Root'], ['GlobalSign Root CA', '1998-09-01', '2028-01-28', 'GlobalSign Root CA - R1'], ['GlobalSign', '2009-03-18', '2029-03-18', 'GlobalSign Root CA - R3'],
    ['ISRG Root X1', '2015-06-04', '2035-06-04', 'ISRG Root X1'], ['USERTrust RSA Certification Authority', '2010-02-01', '2038-01-18', 'Sectigo'], ['AAA Certificate Services', '2004-01-01', '2028-12-31', 'Sectigo (AAA)'],
    ['Entrust Root Certification Authority - G2', '2009-07-07', '2030-12-07', 'Entrust.net'], ['Go Daddy Root Certificate Authority - G2', '2009-09-01', '2037-12-31', 'Go Daddy Root Certificate Authority – G2'], ['Starfield Class 2 Certification Authority', '2004-06-29', '2034-06-29', 'Starfield Class 2 Certification Authority'],
    ['VeriSign Class 3 Public Primary Certification Authority - G5', '2006-11-08', '2036-07-16', 'VeriSign']];
  const PUBP = 'Client Authentication, Code Signing, Secure Email, Server Authentication, Time Stamping';
  // A certificate that Windows renews by itself: issued every "every" days, valid for "life" days. Made from the clock, so it is never stored.
  function rolling(seed, every, life) { const off = hash(seed) % every, n = Math.floor(Date.now() / DAY), from = (Math.floor((n - off) / every) * every + off) * DAY; return [iso(from), iso(from + life * DAY)]; }
  function baseCerts(c, store) {
    const K2 = (id, to, by, from, exp, purposes, friendly, o) => Object.assign({ id: store + '-' + id, to, by, from: from.length === 10 ? from + 'T00:00:00Z' : from, exp: exp.length === 10 ? exp + 'T23:59:59Z' : exp, purposes, friendly: friendly || '', tpl: '', key: false }, o);
    const self = (r, i, p) => K2('r' + i + '-' + hash(r[0]), r[0], r[0], r[1], r[2], p, r[3], { ca: true });
    const bwRoot = K2('bwroot', BWROOT, BWROOT, '2020-03-14', '2040-03-14', ALLP, '', { ca: true, gpo: true }), fqdn = fq(c);
    if (store === 'root') return MSROOTS.map((r, i) => self(r, i, ALLP)).concat(PUBROOTS.map((r, i) => self(r, 'p' + i, PUBP)), [bwRoot]);
    if (store === 'authroot') return PUBROOTS.map((r, i) => self(r, 'p' + i, PUBP));
    if (store === 'ca') return [K2('bwiss', BWISS, BWROOT, '2021-04-02', '2031-04-02', ALLP, '', { ca: true, gpo: true, tpl: 'Subordinate Certification Authority' }),
      K2('whql', 'Microsoft Windows Hardware Compatibility', 'Microsoft Root Authority', '1997-10-01', '2002-12-31', 'Code Signing, Windows Hardware Driver Verification', '', { ca: true }), K2('agency', 'Root Agency', 'Root Agency', '1996-05-28', '2039-12-31', ALLP, '', { ca: true }),
      K2('vs97', 'www.verisign.com/CPS Incorp.by Ref. LIABILITY LTD.(c)97 VeriSign', 'Class 3 Public Primary Certification Authority', '1997-04-17', '2016-10-24', TLS + ', ' + CLT, '', { ca: true })];
    if (store === 'dis') return [K2('diginotar', 'DigiNotar Root CA', 'DigiNotar Root CA', '2007-05-16', '2025-03-31', ALLP, 'Untrusted', { ca: true }), K2('fraud1', 'login.live.com', 'UTN-USERFirst-Hardware', '2011-03-15', '2014-03-14', TLS, 'Fraudulent, NOT Microsoft'),
      K2('fraud2', 'www.google.com', 'UTN-USERFirst-Hardware', '2011-03-15', '2014-03-14', TLS, 'Fraudulent'), K2('mselic', 'Microsoft Enforced Licensing Intermediate PCA', 'Microsoft Root Authority', '2009-02-26', '2017-02-26', 'Code Signing, License Server Verification', 'Untrusted', { ca: true })];
    if (store === 'pub') return [K2('bwsign', 'Brightwave IT Code Signing', BWISS, '2025-09-01', '2028-09-01', 'Code Signing', 'Signs the IT team\'s PowerShell scripts', { gpo: true, tpl: 'Code Signing' })];
    if (store === 'wlid') return [K2('tok', 'Token Signing Public Key', 'Token Signing Public Key', '2019-05-31', '2029-05-28', ALLP, '')];
    if (store === 'rd') { const d = rolling('rd' + c.id, 183, 183); return [K2('rdp', fqdn, fqdn, d[0], d[1], TLS, '', { key: true, noexport: true, auto: 'rdp' })]; }
    if (store === 'my') {
      const d = rolling('m' + c.id, 292, 365), out = [K2('machine', fqdn, BWISS, d[0], d[1], CLT + ', ' + TLS, '', { key: true, noexport: true, tpl: isWs(c) ? 'Workstation Authentication' : 'Computer', auto: 'enroll', san: [fqdn] })];
      if (isDC(c)) { const e = rolling('dc' + c.id, 292, 365); out.push(K2('dcauth', fqdn, BWISS, e[0], e[1], 'KDC Authentication, Smart Card Logon, ' + TLS + ', ' + CLT, '', { key: true, noexport: true, tpl: 'Kerberos Authentication', auto: 'enroll', san: [fqdn, S.DOMAIN, NB] })); }
      if (c.id === 'c-web01') out.push(K2('oldweb', 'intranet.' + S.DOMAIN, BWISS, '2025-06-28', '2026-06-28', TLS, 'intranet (old - replaced)', { key: true, tpl: 'Web Server', san: ['intranet.' + S.DOMAIN] }));
      return out;
    }
    return [];
  }
  // The web server's certificates live in ONE list that IIS Manager uses too: Sim.srv('c-web01').iis.certs = [{ name, issuer, exp }]
  const iisCerts = c => { if (c.id !== 'c-web01' || !S.srv) return null; const s = S.srv(c.id); return s && s.iis && Array.isArray(s.iis.certs) ? s.iis.certs : null; };
  function certsOf(c, store) {
    const x = X(c).crt, out = baseCerts(c, store).filter(k => !x.gone.includes(k.id));
    out.forEach(k => { if (x.exp[k.id]) { k.exp = x.exp[k.id].exp; k.from = x.exp[k.id].from; k.gen = x.exp[k.id].gen; } });
    const shared = store === 'my' && iisCerts(c);
    if (shared) shared.forEach((r, i) => out.push({ id: 'iis:' + i, to: r.name, by: r.issuer, from: r.from || iso(new Date(r.exp).getTime() - 365 * DAY), exp: r.exp, purposes: TLS, friendly: r.friendly || r.name, tpl: r.issuer === BWISS ? 'Web Server' : '', key: true, san: [r.name], shared: r, gen: r.gen }));
    x.added.filter(k => k.store === store).forEach(k => out.push(Object.assign({}, k)));
    out.forEach(k => { if (x.fn && k.id in x.fn && !k.shared) k.friendly = x.fn[k.id]; });
    return out;
  }
  const daysLeft = k => Math.floor((new Date(k.exp).getTime() - Date.now()) / DAY);
  const crtState = k => { const n = daysLeft(k); return n < 0 ? 'exp' : n < 30 ? 'soon' : ''; };
  const hex = (seed, n) => { let out = '', v = hash(seed); while (out.length < n) { v = (v * 7919 + 104729) % 2147483647; out += ('0000000' + v.toString(16)).slice(-8); } return out.slice(0, n); };
  const thumb = k => hex('t' + k.id + k.to + (k.gen || 0), 40);
  // Is the chain up to a trusted root complete on THIS computer?
  function chain(c, k, store) {
    const roots = certsOf(c, 'root'), cas = certsOf(c, 'ca'), find = (l, n) => l.find(r => r.to === n);
    let path, bad = '';
    if (k.to === k.by) { path = [k.to]; if (!find(roots, k.to) && store !== 'dis') bad = 'This CA Root certificate is not trusted because it is not in the Trusted Root Certification Authorities store.'; }
    else if (k.by === BWISS) { path = [BWROOT, BWISS, k.to]; const i = find(cas, BWISS), r = find(roots, BWROOT); if (!i) bad = 'The issuer of this certificate could not be found.'; else if (!r) bad = 'This certificate cannot be verified up to a trusted certification authority.'; else if (crtState(i) === 'exp' || crtState(r) === 'exp') bad = 'A certificate in the chain has expired or is not yet valid.'; }
    else { const top = find(roots, k.by); path = [k.by, k.to]; if (!top && store !== 'dis') bad = find(cas, k.by) ? '' : 'Windows does not have enough information to verify this certificate.'; }
    if (store === 'dis') bad = 'This certificate has been explicitly distrusted on this computer.';
    else if (crtState(k) === 'exp') bad = 'This certificate has expired or is not yet valid.';
    return { path, bad };
  }
  const CERTSVG = '<rect x="1.5" y="2.5" width="13" height="9.5" rx=".8" fill="#fffdf3" stroke="#8a7a45" stroke-width=".8"/><path d="M3.6 5.2h6.4M3.6 7.2h4.4" stroke="#6b7a8f" stroke-width=".9"/><circle cx="11.2" cy="9.6" r="2.3" fill="#e0a526" stroke="#8a6410" stroke-width=".6"/><path d="M10 11.4v3.2l1.2-.9 1.2.9v-3.2" fill="#d13438"/>';
  const CIC = svg(CERTSVG), CKEY = svg(CERTSVG + '<circle cx="3.4" cy="12.6" r="1.6" fill="#f4c64f" stroke="#8a6410" stroke-width=".6"/><path d="M4.6 11.6 7.6 9" stroke="#8a6410" stroke-width="1"/>'), CBAD = svg(CERTSVG + '<circle cx="4" cy="11.8" r="3.3" fill="#d13438"/><path d="M2.6 10.4l2.8 2.8M5.4 10.4l-2.8 2.8" stroke="#fff" stroke-width="1.2"/>'), CWARN = svg(CERTSVG + '<path d="M4 8 7.6 14.6H.4z" fill="#fcd116" stroke="#b58900" stroke-width=".6"/><path d="M4 10.2v2.2" stroke="#222" stroke-width="1"/>');
  const crtIcon = k => crtState(k) === 'exp' ? CBAD : crtState(k) === 'soon' ? CWARN : k.key ? CKEY : CIC;
  const crtX = (k, store) => k.shared ? 'crt.c.web' : k.id === 'my-oldweb' ? 'crt.c.expired' : k.to === BWROOT ? 'crt.c.bwroot' : k.to === BWISS ? 'crt.c.bwissuing' : store === 'rd' ? 'crt.c.rdp' : store === 'dis' ? 'crt.c.untrusted'
    : k.id === 'my-machine' ? 'crt.c.machine' : k.id === 'my-dcauth' ? 'crt.c.dc' : (store === 'root' || store === 'authroot') ? (crtState(k) === 'exp' ? 'crt.c.oldroot' : 'crt.c.root') : store === 'my' ? 'crt.c.personal' : 'crt.c.other';
  const crtStatus = k => { const n = daysLeft(k); return n < 0 ? 'Expired' : n < 30 ? `Expires in ${plural(n, 'day')}` : ''; };

  const cui = { sel: 's:my', open: { 's:my': 1 }, pick: null, back: [], fwd: [] };
  const CH = [['Issued To', 'crt.col.to'], ['Issued By', 'crt.col.by'], ['Expiration Date', 'crt.col.exp'], ['Intended Purposes', 'crt.col.purposes'], ['Friendly Name', 'crt.col.friendly'], ['Status', 'crt.col.status'], ['Certificate Template', 'crt.col.template']];
  S.views.certlm = {
    render(root) {
      const c = S.host(CM), [k, v] = gk(cui.sel), loc = where(CM) === 'Local' ? 'Local Computer' : c.name;
      const tree = `<div class="tn top ${cui.sel === 'root' ? 'sel' : ''}" data-act="sel" data-id="root" data-x="crt.root"><span class="tw"></span><span class="ti">${S.app(CM, 16)}</span>Certificates (${h(loc)})</div>` +
        STORES.map(s => { const has = certsOf(c, s[0]).length > 0; return node(cui, 's:' + s[0], 1, I.folder, s[1], s[2], has) + (has && cui.open['s:' + s[0]] ? node(cui, 'c:' + s[0], 2, I.folder, 'Certificates', s[2]) : ''); }).join('');
      let right, n = 0, warn = 0;
      if (k === 'c') { const l = certsOf(c, v); n = l.length; warn = l.filter(crtState).length; right = list(CM, CH, l.map(ct => tr(cui, 'k:' + ct.id, crtX(ct, v), crtIcon(ct), [h(ct.to), h(ct.by), day(ct.exp), h(ct.purposes), h(ct.friendly), crtStatus(ct), h(ct.tpl)], crtState(ct) ? 'crt-' + crtState(ct) : ''))); }
      else if (k === 's') right = list(CM, [['Object Type', 'crt.col.to']], certsOf(c, v).length ? [tr(cui, 'c:' + v, (STORES.find(s => s[0] === v) || [])[2] || 'crt.store.other', I.folder, ['Certificates'])] : []);
      else right = list(CM, [['Logical Store Name', 'crt.col.to']], STORES.map(s => tr(cui, 's:' + s[0], s[2], I.folder, [h(s[1])])));
      root.innerHTML = frame({
        app: CM, p: 'crt', title: `certlm - [Certificates - ${loc}${k === 'root' ? '' : '\\' + storeName(v) + (k === 'c' ? '\\Certificates' : '')}]`, tree, right,
        tools: tb('back', 'back', 'Back', 'crt.tb.back', !cui.back.length) + tb('fwd', 'fwd', 'Forward', 'crt.tb.back', !cui.fwd.length) + tb('up', 'up', 'Up one level', 'crt.tb.back', cui.sel === 'root') + '<span class="tsep"></span>' +
          tb('del', 'del', 'Delete', 'crt.m.delete') + tb('props', 'props', 'Properties', 'crt.m.props') + tb('refresh', 'refresh', 'Refresh', 'crt.tb.refresh') + tb('export', 'exportlist', 'Export List…', 'crt.tb.refresh') + tb('help', 'help', 'Help', 'crt.window'),
        status: `<span>${k === 'root' ? h(c.name) : h(storeName(v)) + ' store' + (k === 'c' ? ` contains ${plural(n, 'certificate')}` : '')}</span><span>${warn ? '<gl-i class=warn></gl-i> ' + warn + ' expired or expiring soon' : ''}</span><span>Tip: double-click a certificate · right-click › All Tasks for Request, Renew, Import, Export</span>`
      });
      root.onclick = e => { const a = e.target.closest('[data-act]'); if (a) return cmAct(a.dataset.act, a.dataset.id, e, a); pickRow(cui, root, e); };
      root.ondblclick = e => { const r = e.target.closest('tr[data-id]'); if (r) cmOpen(c, r.dataset.id); };
      root.oncontextmenu = e => {
        e.stopPropagation();
        const r = pickRow(cui, root, e), tn = e.target.closest('.tn[data-id]');
        if (r) S.ctx(e, cmMenu(c, r.dataset.id)); else if (tn) S.ctx(e, cmMenu(c, tn.dataset.id)); else if (e.target.closest('.mmc-list')) S.ctx(e, cmMenu(c, cui.sel));
        else e.preventDefault();
      };
    }
  };
  const curStore = () => gk(cui.sel)[0] === 'root' ? 'my' : gk(cui.sel)[1];
  const cmFind = (c, id) => certsOf(c, curStore()).find(k => k.id === id);
  function cmOpen(c, id) {
    const [k, v] = gk(id);
    if (k === 'k') { const ct = cmFind(c, v); return ct && certDlg(c, ct, curStore()); }
    go(cui, id); if (k === 'c') cui.open['s:' + v] = 1; else cui.open[id] = 1;
    S.render(CM);
  }
  function cmMenu(c, id) {
    const [k, v] = gk(id), help = { label: 'Help', onClick: () => S.explain('crt.window', true) }, refresh = { label: 'Refresh', x: 'crt.tb.refresh', onClick: () => S.render(CM) }, hands = S.handsOn(CM);
    if (k === 'k') {
      const ct = cmFind(c, v), store = curStore(); if (!ct) return [refresh];
      const open = { label: 'Open', bold: true, x: 'crt.m.open', onClick: () => certDlg(c, ct, store) };
      return [open, { sep: 1 }, { label: 'All Tasks', sub: [{ label: 'Open', onClick: () => certDlg(c, ct, store) }, { sep: 1 }, { label: 'Request Certificate with New Key…', disabled: true }, { label: 'Renew Certificate with New Key…', x: 'crt.m.renew', disabled: store !== 'my' || !hands, onClick: () => renewCert(c, ct) }, { sep: 1 }, { label: 'Advanced Operations', disabled: true }, { sep: 1 }, { label: 'Export…', x: 'crt.m.export', onClick: () => exportCert(c, ct) }] },
      { sep: 1 }, { label: 'Cut', disabled: true }, { label: 'Copy', disabled: true }, { label: 'Delete', x: 'crt.m.delete', onClick: () => delCert(c, ct, store) }, { sep: 1 }, { label: 'Properties', x: 'crt.m.props', onClick: () => certProps(c, ct) }, { sep: 1 }, help];
    }
    if (k === 's' || k === 'c') return [{ label: 'Find Certificates…', x: 'crt.m.find', onClick: () => findCerts(c) }, { sep: 1 }, { label: 'All Tasks', sub: [{ label: 'Find Certificates…', x: 'crt.m.find', onClick: () => findCerts(c) }, { sep: 1 }, { label: 'Request New Certificate…', x: 'crt.m.request', disabled: v !== 'my' || !hands, onClick: () => requestCert(c) }, { label: 'Import…', x: 'crt.m.import', onClick: () => importCert(c, v) }, { sep: 1 }, { label: 'Advanced Operations', disabled: true }] }, { sep: 1 }, refresh, { label: 'Export List…', onClick: () => cmAct('export') }, { sep: 1 }, help];
    return [{ label: 'Find Certificates…', x: 'crt.m.find', onClick: () => findCerts(c) }, { label: 'Connect to another computer…', x: 'crt.connect', onClick: () => connect(CM, 'crt.connect', cmRemoteCheck) }, { sep: 1 }, { label: 'All Tasks', sub: [{ label: 'Find Certificates…', x: 'crt.m.find', onClick: () => findCerts(c) }] }, { sep: 1 }, refresh, help];
  }
  // Another computer's certificate stores are read through its Remote Registry service — running on servers, switched off on PCs.
  const cmRemoteCheck = k => S.svc && S.svc.state(k, 'RemoteRegistry') !== 'Running' ? `The certificate stores on ${h(k.name)} could not be opened.<br><br>The network path was not found.<br><br><span class="muted">Reading another computer's certificates needs its <b>Remote Registry</b> service. It runs on the servers; on staff PCs it is disabled. Use Quick Assist and open certlm.msc on the PC itself.</span>` : null;
  function cmAct(name, id, e, el) {
    const c = S.host(CM);
    if (std(name, e, el, { app: CM, p: 'crt', name: 'Certificates' })) return;
    const t = cui.pick || cui.sel, ct = gk(t)[0] === 'k' ? cmFind(c, gk(t)[1]) : null;
    if (name === 'm-action') return S.ctx(e, cmMenu(c, t), el);
    if (name === 'help') return S.explain('crt.window', true);
    if (name === 'export') return S.toast('The list was exported to a text file — with the expiry dates, a ready-made renewal calendar.', '', 'Certificates');
    if (name === 'props') return ct ? certDlg(c, ct, curStore()) : S.alert('Certificates', 'Select a certificate in the list first.');
    if (name === 'del') return ct ? delCert(c, ct, curStore()) : S.alert('Certificates', 'Select a certificate in the list first.');
    if (name === 'sel') { go(cui, id); if (gk(id)[0] === 's') cui.open[id] = 1; }
    else if (name === 'tog') cui.open[id] = !cui.open[id];
    else if (name === 'back') step(cui, cui.back, cui.fwd);
    else if (name === 'fwd') step(cui, cui.fwd, cui.back);
    else if (name === 'up') { const [k, v] = gk(cui.sel); go(cui, k === 'c' ? 's:' + v : 'root'); }
    S.render(CM);
  }
  const longDate = t => new Date(t).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  function certDlg(c, k, store) {
    const ch = chain(c, k, store), st = crtState(k), d = { f: 0 };
    const purposes = k.purposes === ALLP ? ['All issuance policies', 'All application policies'] : k.purposes.split(', ').map(p => ({ 'Server Authentication': 'Ensures the identity of a remote computer', 'Client Authentication': 'Proves your identity to a remote computer', 'Code Signing': 'Ensures software came from software publisher', 'Secure Email': 'Protects e-mail messages', 'Time Stamping': 'Allows data to be signed with the current time' }[p] || p));
    const dn = n => /\./.test(n) && !/ /.test(n) ? 'CN = ' + n : 'CN = ' + n + (n.startsWith('Brightwave') ? '\nDC = ' + S.DOMAIN.split('.').join('\nDC = ') : '');
    const fields = [['Version', 'V3'], ['Serial number', hex('s' + k.id + (k.gen || 0), 32)], ['Signature algorithm', 'sha256RSA'], ['Signature hash algorithm', 'sha256'], ['Issuer', dn(k.by)], ['Valid from', longDate(k.from)], ['Valid to', longDate(k.exp)], ['Subject', dn(k.to)], ['Public key', k.ca ? 'RSA (4096 Bits)' : 'RSA (2048 Bits)'], ['Public key parameters', '05 00']]
      .concat(k.purposes !== ALLP ? [['Enhanced Key Usage', k.purposes.split(', ').join('\n')]] : [], k.san ? [['Subject Alternative Name', k.san.map(s => 'DNS Name=' + s).join('\n')]] : [], k.tpl ? [['Certificate Template Name', k.tpl.replace(/ /g, '')]] : [],
        [['Key Usage', k.ca ? 'Digital Signature, Certificate Signing, Off-line CRL Signing, CRL Signing (86)' : 'Digital Signature, Key Encipherment (a0)'], ['Basic Constraints', k.ca ? 'Subject Type=CA\nPath Length Constraint=None' : 'Subject Type=End Entity\nPath Length Constraint=None'], ['Thumbprint', thumb(k)]]);
    tabDlg('Certificate', [
      ['General', 'crt.d.general', () => `<div class="crt-gen ${ch.bad ? 'bad' : ''}"><div class="crt-genh">${ch.bad ? S.ic(st === 'exp' || store === 'dis' ? 'error' : 'warn', 32) : `<span class="crt-big">${CIC}</span>`}<b>Certificate Information</b></div>
        ${ch.bad ? `<p class="crt-why">${h(ch.bad)}</p>` : `<p><b>This certificate is intended for the following purpose(s):</b></p><ul>${purposes.map(p => `<li>${h(p)}</li>`).join('')}</ul>`}
        <hr><p><b>Issued to:</b> ${h(k.to)}</p><p><b>Issued by:</b> ${h(k.by)}</p><p><b>Valid from</b> ${day(k.from)} <b>to</b> ${day(k.exp)}${st === 'soon' ? ` <span class="crt-soonb">expires in ${plural(daysLeft(k), 'day')}</span>` : ''}</p>
        ${k.key ? `<p class="crt-key">${S.ic('key')} You have a private key that corresponds to this certificate.</p>` : ''}</div>`],
      ['Details', 'crt.d.details', () => `<label>Show: <select disabled><option>&lt;All&gt;</option></select></label><div class="pick-list crt-fields" data-x="crt.d.details">${fields.map((f, i) => `<div class="crt-f ${d.f === i ? 'sel' : ''}" data-i="${i}" ${f[0] === 'Thumbprint' ? 'data-x="crt.d.thumbprint"' : ''}><span>${f[0]}</span><span>${h(f[1].split('\n')[0])}</span></div>`).join('')}</div><pre class="crt-val" data-x="${fields[d.f][0] === 'Thumbprint' ? 'crt.d.thumbprint' : 'crt.d.details'}">${h(fields[d.f][1])}</pre><div class="btnrow"><button class="btn" disabled>Edit Properties…</button><button class="btn" data-w="copy" data-x="crt.m.export">Copy to File…</button></div>`],
      ['Certification Path', 'crt.d.path', () => `<fieldset><legend>Certification path</legend><div class="crt-path" data-x="crt.d.path">${ch.path.map((p, i) => `<div style="padding-left:${6 + i * 18}px">${i === ch.path.length - 1 && ch.bad ? CBAD : CIC}${h(p)}</div>`).join('')}</div></fieldset><label>Certificate status:<textarea rows="2" readonly data-x="crt.d.path">${h(ch.bad || 'This certificate is OK.')}</textarea></label>`]
    ], {
      d, width: 430, cls: 'sp-dlg crt-dlg', wire: m => {
        m.$$('.crt-f').forEach(el => el.onclick = () => { d.f = +el.dataset.i; m.draw(); });
        const cp = m.$('[data-w=copy]'); if (cp) cp.onclick = () => exportCert(c, k);
      }
    });
  }
  function certProps(c, k) {
    const d = { fn: k.friendly };
    tabDlg(k.to + ' Properties', [['General', 'crt.m.props', () => `${fld('Friendly name:', 'fn', d.fn, 'crt.col.friendly', k.shared ? 'disabled' : '')}<label>Description:<input type="text" disabled></label><fieldset><legend>Certificate purposes</legend><label class="ck"><input type="radio" checked disabled><span>Enable all purposes for this certificate</span></label><label class="ck"><input type="radio" disabled><span>Disable all purposes for this certificate</span></label><label class="ck"><input type="radio" disabled><span>Enable only the following purposes</span></label></fieldset>${k.shared ? '<p class="muted">This certificate is used by IIS; its friendly name is the name IIS Manager lists it under.</p>' : ''}`]], {
      d, width: 400, cls: 'sp-dlg', apply: k.shared ? null : () => {
        const v = String(d.fn).trim(); if (v === k.friendly) return;
        const x = X(c).crt, a = x.added.find(r => r.id === k.id);
        if (a) a.friendly = v; else (x.fn || (x.fn = {}))[k.id] = v;
        S.did(`Gave the certificate "${k.to}" the friendly name "${v}"`, '<p>The friendly name is a label on <b>this computer only</b> — it is not part of the certificate. Good labels ("intranet 2027, expires March") make the right certificate easy to pick in IIS and other lists, where several certificates for the same name look identical.</p>');
        S.commit();
      }
    });
  }
  function findCerts(c) {
    const m = S.modal({
      title: 'Find Certificates', width: 560, body: `<div class="frm" data-x="crt.m.find"><label>Find in: <select disabled><option>All certificate stores</option></select></label><span class="inline"><input type="text" id="cf-q" placeholder="Contains (name, issuer or thumbprint)"><button class="btn primary" id="cf-go">Find Now</button></span><div class="pick-list tall" id="cf-out"><div class="pick-none">Type part of a name and choose Find Now.</div></div></div>`,
      buttons: [{ label: 'Close' }]
    });
    const run = () => {
      const q = m.$('#cf-q').value.trim().toLowerCase().replace(/\s+/g, ' '); if (!q) return;
      const hits = []; STORES.forEach(s => certsOf(c, s[0]).forEach(k => { if ([k.to, k.by, k.friendly, thumb(k)].some(t => String(t).toLowerCase().includes(q.replace(/ /g, '')) || String(t).toLowerCase().includes(q))) hits.push([s, k]); }));
      m.$('#cf-out').innerHTML = hits.map((r, i) => `<div class="pick-row" data-i="${i}">${crtIcon(r[1])}<span>${h(r[1].to)}</span><em>${h(r[0][1])} · expires ${day(r[1].exp)}</em></div>`).join('') || '<div class="pick-none">No certificates were found.</div>';
      m.$$('#cf-out .pick-row').forEach(el => el.ondblclick = () => { const r = hits[+el.dataset.i]; m.close(); cui.sel = 'c:' + r[0][0]; cui.open['s:' + r[0][0]] = 1; cui.pick = 'k:' + r[1].id; S.render(CM); certDlg(c, r[1], r[0][0]); });
    };
    m.$('#cf-go').onclick = run;
    m.$('#cf-q').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); run(); } };
  }
  const bound = (c, name) => { const s = S.srv && S.srv(c.id); return !!(s && s.iis && (s.iis.sites || []).some(site => (site.bind || []).some(b => b[0] === 'https' && b[3] === name))); };
  function delCert(c, k, store) {
    const x = X(c).crt, list2 = iisCerts(c);
    if (k.shared && bound(c, k.to) && list2.filter(r => r.name === k.to).length < 2) return stop('Certificates', `<b>${h(k.to)}</b> is the certificate of an <b>https</b> binding in IIS on ${h(c.name)}. Deleting it would leave the website with no certificate: every browser would get a connection error.<br><br>Install the replacement first (All Tasks › Import… or Request New Certificate…), or remove the https binding in IIS Manager. <span class="muted">(Real Windows would let you delete it — and the site would break at once.)</span>`);
    const msg = (store === 'root' || store === 'authroot') ? 'Deleting system root certificates might prevent some Windows components from working properly. If Update Root Certificates is installed, any deleted third-party root certificates will be restored automatically, but the system root certificates will not.<br><br>Do you want to delete the selected certificate(s)?'
      : store === 'ca' ? 'If you delete a certification authority certificate, certificates issued by it can no longer be verified on this computer.<br><br>Do you want to delete this certificate?'
        : k.key ? 'You will not be able to decrypt data encrypted using this certificate. Do you want to delete this certificate?' : 'Are you sure you want to permanently delete this certificate?';
    S.confirm('Certificates', msg, () => {
      if (k.shared) list2.splice(list2.indexOf(k.shared), 1); else if (x.added.some(r => r.id === k.id)) x.added = x.added.filter(r => r.id !== k.id); else x.gone.push(k.id);
      cui.pick = null;
      const why = k.to === BWROOT ? `<p><gl-i class=warn></gl-i> ${h(c.name)} no longer trusts the company's own certification authority. Every certificate it issued — the intranet site, the domain controllers' LDAPS, signed scripts — now shows as <b>not trusted</b> on this computer. Group Policy puts the root back at its next refresh on a real network; here, use All Tasks › Import… (<code>BrightwaveRootCA.cer</code>).</p>`
        : k.to === BWISS ? '<p><gl-i class=warn></gl-i> The link between the company root and the certificates it issued is missing on this computer: their Certification Path now ends in "The issuer of this certificate could not be found".</p>'
          : store === 'rd' ? '<p>The Remote Desktop service creates a new self-signed certificate by itself the next time it starts — which is also the standard fix when this certificate is damaged.</p>'
            : crtState(k) === 'exp' ? '<p>Clearing out <b>expired</b> certificates you have replaced is good housekeeping: it stops somebody from binding the old one by mistake.</p>'
              : k.key ? '<p>The <b>private key</b> was deleted with it. Without a backup (.pfx export) the certificate cannot be brought back — it has to be issued again.</p>' : '<p>Only this computer\'s copy was removed.</p>';
      S.did(`Deleted the certificate "${k.to}" from ${storeName(store)} on ${c.name}`, why);
      S.commit();
    });
  }
  function renewCert(c, k) {
    const T = 'Certificate Enrollment';
    if (!S.handsOn(CM)) return readOnly(CM, T);
    if (k.auto === 'rdp') return S.alert(T, 'This is the self-signed certificate of the Remote Desktop service. It is not issued by a certification authority, so there is nothing to renew: Windows replaces it by itself shortly before it expires.');
    if (k.by !== BWISS) { S.explain('crt.m.renew', true); return S.alert(T, `<b>STATUS: Unavailable</b><br><br>${h(k.to)} was issued by <b>${h(k.by)}</b>, which is not a certification authority of this domain, so this computer cannot renew it by itself.<br><br>A certificate from a public CA is renewed with that company: create a new request (CSR), have it validated and paid for, then bring the new certificate in with All Tasks › Import….`, undefined, 'warn'); }
    const ch = chain(c, k, 'my');
    if (ch.bad && crtState(k) !== 'exp') return stop(T, `<b>STATUS: Failed</b><br><br>The certification authority's certificate chain could not be verified on this computer.<br>${h(ch.bad)}<br><br>Put ${BWROOT} back in Trusted Root Certification Authorities and ${BWISS} in Intermediate Certification Authorities first.`);
    wizard({
      title: T, width: 600, last: 'Finish', names: { begin: 'Before You Begin', req: 'Request Certificates', done: 'Certificate Installation Results' },
      steps: () => ['begin', 'req', 'done'],
      page: s => s === 'begin' ? '<h4>Before You Begin</h4><p>The following steps will help you install certificates, which are digital credentials used to connect to wireless networks, protect content, establish identity, and do other security-related tasks.</p><p>Before requesting a certificate, verify the following:</p><p>Your computer is connected to the network<br>You have credentials that can be used to verify your right to obtain the certificate</p>'
        : s === 'req' ? `<h4>Request Certificates</h4><p>Click Enroll to renew the following certificate with a <b>new key</b>.</p><div class="sec-box" data-x="crt.m.renew"><label class="ck"><input type="checkbox" checked disabled><span><b>${h(k.tpl || 'Web Server')}</b> — ${h(k.to)}</span></label><p>STATUS: <b>Available</b><br>Key usage: Digital signature, Key encipherment<br>Application policies: ${h(k.purposes)}<br>Validity period (days): 365<br>Issued by: ${BWISS} (Active Directory Enrollment Policy)</p></div>`
          : `<h4>Certificate Installation Results</h4><p>The following certificates have been enrolled and installed on this computer.</p><div class="sec-box"><b>Active Directory Enrollment Policy</b><p>${RI.allow} <b>${h(k.tpl || 'Web Server')}</b> — ${h(k.to)}<br>STATUS: <b>Succeeded</b></p></div>`,
      read: s => { if (s === 'req') doRenew(); },
      finish: () => { S.commit(); }
    });
    let done = false;
    function doRenew() {
      if (done) return; done = true;
      const from = iso(Date.now()), exp = iso(Date.now() + 365 * DAY), x = X(c).crt;
      if (k.shared) { k.shared.exp = exp; k.shared.from = from; k.shared.gen = (k.shared.gen || 0) + 1; }
      else { const a = x.added.find(r => r.id === k.id); if (a) Object.assign(a, { exp, from, gen: (a.gen || 0) + 1 }); else x.exp[k.id] = { exp, from, gen: ((x.exp[k.id] || {}).gen || 0) + 1 }; }
      S.did(`Renewed the certificate "${k.to}" on ${c.name}`, `<p>${BWISS} issued a new certificate, valid until <b>${day(exp)}</b>. "With New Key" means a fresh private key was made too, so the <b>thumbprint changed</b>.</p>${k.shared ? '<p>This is the certificate the <b>Intranet</b> website uses — IIS Manager shows the same new date under Server Certificates. In real life a site\'s https binding points at one exact thumbprint: after a renewal you check the binding (IIS Manager › Bindings… › https › Edit) and pick the new certificate, otherwise the site keeps serving the old one until it expires. The simulator follows the renewal automatically.</p>' : ''}<p>The internal CA can do this in seconds because the computer proves who it is with its domain account. Do it <b>before</b> the expiry date: an expired certificate means browser warnings and failed connections for everyone, all at once.</p>`);
      S.save(); S.render(CM);
    }
  }
  function requestCert(c) {
    const T = 'Certificate Enrollment';
    if (!S.handsOn(CM)) return readOnly(CM, T);
    const ch = chain(c, { to: 'x', by: BWISS, exp: iso(Date.now() + DAY) }, 'my');
    const tpls = [[isWs(c) ? 'Workstation Authentication' : 'Computer', CLT + ', ' + TLS, 0]].concat(isDC(c) ? [['Kerberos Authentication', 'KDC Authentication, Smart Card Logon, ' + TLS + ', ' + CLT, 0]] : [], S.isServer(c) ? [['Web Server', TLS, 1]] : []);
    const d = { pick: {}, cn: c.id === 'c-web01' ? 'intranet.' + S.DOMAIN : fq(c), fn: '' };
    let made = null;
    wizard({
      title: T, width: 620, last: 'Finish', names: { begin: 'Before You Begin', policy: 'Select Certificate Enrollment Policy', req: 'Request Certificates', done: 'Certificate Installation Results' },
      steps: () => ['begin', 'policy', 'req', 'done'],
      page: s => s === 'begin' ? '<h4>Before You Begin</h4><p>The following steps will help you install certificates, which are digital credentials used to connect to wireless networks, protect content, establish identity, and do other security-related tasks.</p><p>Before requesting a certificate, verify the following:</p><p>Your computer is connected to the network<br>You have credentials that can be used to verify your right to obtain the certificate</p>'
        : s === 'policy' ? `<h4>Select Certificate Enrollment Policy</h4><p>Certificate enrollment policy enables enrollment for certificates based on predefined certificate templates. Certificate enrollment policy may already be configured for you.</p><div class="sec-box" data-x="crt.w.policy"><b>Configured by your administrator</b><label class="ck"><input type="radio" checked><span>Active Directory Enrollment Policy</span></label></div><div class="sec-box"><b>Configured by you</b><button class="btn" disabled>Add New</button></div>`
          : s === 'req' ? `<h4>Request Certificates</h4><p>You can request the following types of certificates. Select the certificates you want to request, and then click Enroll.</p><div class="sec-box" data-x="crt.w.templates"><b>Active Directory Enrollment Policy</b>${tpls.map((t, i) => `<label class="ck sec-opt"><input type="checkbox" data-t="${i}" ${d.pick[i] ? 'checked' : ''}><span><b>${t[0]}</b> &nbsp; STATUS: Available<br><i>Application policies: ${t[1]}</i></span></label>${t[2] && d.pick[i] ? `<div class="sp-note" data-x="crt.w.subject">${S.ic('warn')}<span>More information is required to enroll for this certificate. Enter the name the certificate is for:</span></div><label class="sec-ind" data-x="crt.w.subject">Subject name › Common name, and Alternative name › DNS:<input type="text" data-f="cn" value="${h(d.cn)}" spellcheck="false"></label><label class="sec-ind" data-x="crt.col.friendly">Friendly name (optional):<input type="text" data-f="fn" value="${h(d.fn)}"></label>` : ''}`).join('')}</div><label class="ck"><input type="checkbox" disabled><span>Show all templates</span></label>`
            : `<h4>Certificate Installation Results</h4><p>The following certificates have been enrolled and installed on this computer.</p><div class="sec-box"><b>Active Directory Enrollment Policy</b>${(made || []).map(t => `<p>${RI.allow} <b>${h(t)}</b><br>STATUS: <b>Succeeded</b></p>`).join('')}</div>`,
      wire: (s, m) => { m.$$('[data-t]').forEach(i => i.onchange = () => { d.pick[i.dataset.t] = i.checked; m.redraw(); }); m.$$('[data-f]').forEach(i => i.oninput = () => { d[i.dataset.f] = i.value; }); },
      read: s => {
        if (s === 'policy' && ch.bad) return stop(T, `<b>Certificate types are not available.</b><br><br>You cannot request a certificate at this time because no certificate types are available. The enrollment policy server's certificate chain could not be verified on this computer:<br>${h(ch.bad)}`);
        if (s !== 'req' || made) return;
        const sel = tpls.filter((t, i) => d.pick[i]);
        if (!sel.length) return stop(T, 'Select at least one certificate to request.');
        const cn = d.cn.trim().toLowerCase();
        if (sel.some(t => t[2]) && !/^(\*\.)?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(cn)) return stop(T, 'More information is required to enroll for this certificate.<br><br>Enter the full DNS name people will type to reach the server, for example <b>intranet.' + h(S.DOMAIN) + '</b>. The name in the certificate must match the name in the address bar exactly.');
        const x = X(c).crt, from = iso(Date.now()), exp = iso(Date.now() + 365 * DAY), shared = iisCerts(c);
        made = sel.map(t => {
          if (t[2] && shared) shared.push(Object.assign({ name: cn, issuer: BWISS, exp, from }, d.fn.trim() ? { friendly: d.fn.trim() } : {}));
          else x.added.push({ id: 'a' + x.seq++, store: 'my', to: t[2] ? cn : fq(c), by: BWISS, from, exp, purposes: t[1], friendly: t[2] ? d.fn.trim() : '', tpl: t[0], key: true, noexport: !t[2], san: [t[2] ? cn : fq(c)] });
          return t[0] + (t[2] ? ' — ' + cn : '');
        });
        S.did(`Enrolled ${plural(made.length, 'certificate')} on ${c.name}`, `<p><b>${made.map(h).join('</b>, <b>')}</b> — issued by ${BWISS}, valid for one year, private key created and kept on ${h(c.name)}.</p>${sel.some(t => t[2]) ? `<p>A <b>Web Server</b> certificate must carry the exact name users type (<code>${h(cn)}</code>) — as the subject and as a DNS alternative name. A certificate for the server's own computer name does not cover an alias like <i>intranet</i>.${shared ? ' It now also appears in IIS Manager › Server Certificates, ready to be chosen in an https binding.' : ''}</p>` : ''}<p>Certificates from the <b>internal</b> CA are trusted by company computers only (they have ${BWROOT} in their trusted roots). A site the public must reach needs a certificate from a public CA.</p>`);
        S.save(); S.render(CM);
      },
      finish: () => { cui.sel = 'c:my'; cui.open['s:my'] = 1; S.commit(); }
    });
  }
  // The files "on disk" that the import wizard can open. None of them is a real file.
  const IMPFILES = () => [
    { f: 'C:\\Temp\\intranet-2027.pfx', to: 'intranet.' + S.DOMAIN, by: BWISS, key: true, purposes: TLS, days: 700, tpl: 'Web Server' },
    { f: 'C:\\Temp\\portal.brightwave.example.pfx', to: 'portal.brightwave.example', by: 'Sectigo RSA Domain Validation Secure Server CA', key: true, purposes: TLS + ', ' + CLT, days: 380 },
    { f: 'C:\\Temp\\BrightwaveRootCA.cer', to: BWROOT, by: BWROOT, ca: true, purposes: ALLP, fixed: ['2020-03-14T00:00:00Z', '2040-03-14T23:59:59Z'] },
    { f: 'C:\\Temp\\BrightwaveIssuingCA.cer', to: BWISS, by: BWROOT, ca: true, purposes: ALLP, fixed: ['2021-04-02T00:00:00Z', '2031-04-02T23:59:59Z'], tpl: 'Subordinate Certification Authority' },
    { f: 'C:\\Temp\\Northwind-CodeSigning.cer', to: 'Northwind Software Ltd', by: 'DigiCert Trusted G4 Code Signing RSA4096 SHA384 2021 CA1', purposes: 'Code Signing', days: 500 },
    { f: 'C:\\Temp\\partner-root.cer', to: 'Fabrikam Partner Root CA', by: 'Fabrikam Partner Root CA', ca: true, purposes: ALLP, days: 3000 }];
  function importCert(c, store0) {
    const T = 'Certificate Import Wizard', files = IMPFILES(), d = { file: '', store: store0 || 'my', exportable: false };
    const pick = () => files.find(f => f.f.toLowerCase() === d.file.trim().toLowerCase());
    wizard({
      title: T, width: 600, last: 'Finish', names: { begin: 'Welcome', file: 'File to Import', pw: 'Private key protection', store: 'Certificate Store', done: 'Completing the Certificate Import Wizard' },
      steps: () => ['begin', 'file'].concat(pick() && pick().key ? ['pw'] : [], ['store', 'done']),
      page: s => s === 'begin' ? `<h4>Welcome to the Certificate Import Wizard</h4><p>This wizard helps you copy certificates, certificate trust lists, and certificate revocation lists from your disk to a certificate store.</p><p>A certificate, which is issued by a certification authority, is a confirmation of your identity and contains information used to protect data or to establish secure network connections. A certificate store is the system area where certificates are kept.</p><fieldset><legend>Store Location</legend><label class="ck"><input type="radio" disabled><span>Current User</span></label><label class="ck"><input type="radio" checked disabled><span>Local Machine</span></label></fieldset>`
        : s === 'file' ? `<h4>File to Import</h4><p>Specify the file you want to import.</p><label data-x="crt.w.file">File name:<span class="inline"><input type="text" data-f="file" value="${h(d.file)}" spellcheck="false"><button class="btn" data-w="browse">Browse…</button></span></label><p class="muted">Note: More than one certificate can be stored in a single file in the following formats:<br>Personal Information Exchange- PKCS #12 (.PFX,.P12)<br>Cryptographic Message Syntax Standard- PKCS #7 Certificates (.P7B)<br>Microsoft Serialized Certificate Store (.SST)</p>`
          : s === 'pw' ? `<h4>Private key protection</h4><p>To maintain security, the private key was protected with a password.</p><label data-x="crt.w.pfx">Type the password for the private key.<input type="password" id="ci-pw" autocomplete="off"></label><fieldset><legend>Import options</legend><label class="ck"><input type="checkbox" disabled><span>Enable strong private key protection.</span></label><label class="ck" data-x="crt.w.exportable"><input type="checkbox" data-f="exportable" ${d.exportable ? 'checked' : ''}><span>Mark this key as exportable. This will allow you to back up or transport your keys at a later time.</span></label><label class="ck"><input type="checkbox" checked disabled><span>Include all extended properties.</span></label></fieldset>`
            : s === 'store' ? `<h4>Certificate Store</h4><p>Certificate stores are system areas where certificates are kept.</p><p>Windows can automatically select a certificate store, or you can specify a location for the certificate.</p><label class="ck"><input type="radio" disabled><span>Automatically select the certificate store based on the type of certificate</span></label><label class="ck"><input type="radio" checked><span>Place all certificates in the following store</span></label><label class="sec-ind" data-x="crt.w.store">Certificate store:<select data-f="store">${STORES.map(st => `<option value="${st[0]}" ${d.store === st[0] ? 'selected' : ''}>${st[1]}</option>`).join('')}</select></label>`
              : `<h4>Completing the Certificate Import Wizard</h4><p>The certificate will be imported after you click Finish.</p><p>You have specified the following settings:</p><div class="sec-box"><div class="wf-grid"><span>Certificate Store Selected by User</span><b>${h(storeName(d.store))}</b><span>Content</span><b>${pick() && pick().key ? 'PFX' : 'Certificate'}</b><span>File Name</span><b>${h(d.file)}</b></div></div>`,
      wire: (s, m) => {
        m.$$('[data-f]').forEach(i => i.oninput = i.onchange = () => { d[i.dataset.f] = i.type === 'checkbox' ? i.checked : i.value; });
        const b = m.$('[data-w=browse]'); if (b) b.onclick = () => S.pick({ title: 'Open', types: 'X.509 Certificate (*.cer;*.crt), Personal Information Exchange (*.pfx;*.p12)', multi: false, prompt: 'File name:', x: 'crt.w.file', items: files.map(f => ({ id: f.f, label: f.f.split('\\').pop(), sub: f.key ? 'Certificate with its private key' : 'Certificate only', icon: f.key ? CKEY : CIC })), onPick: ids => { d.file = ids[0]; m.redraw(); } });
      },
      read: (s, m) => {
        if (s === 'file' && !d.file.trim()) return stop(T, 'The file name you specified is not valid. Enter the path and file name of a certificate file, or choose Browse….');
        if (s === 'file' && !pick()) return stop(T, 'The system cannot find the file specified.<br><br><span class="muted">In the simulator, choose one of the practice files with Browse….</span>');
        if (s === 'pw' && !m.$('#ci-pw').value) return stop(T, 'The password you entered is incorrect.<br><br><span class="muted">A .pfx file is always protected by a password — the person who exported it has to tell you (never in the same e-mail as the file). The simulator accepts any text and does not keep it.</span>');
      },
      finish: () => {
        const f = pick(), x = X(c).crt, from = f.fixed ? f.fixed[0] : iso(Date.now() - 20 * DAY), exp = f.fixed ? f.fixed[1] : iso(Date.now() + f.days * DAY), shared = d.store === 'my' && f.key && iisCerts(c);
        if (certsOf(c, d.store).some(k => k.to === f.to && k.by === f.by && day(k.exp) === day(exp))) { S.alert(T, 'The import was successful.'); return; }      // already there: Windows just replaces it
        if (shared) shared.push({ name: f.to, issuer: f.by, exp, from });
        else x.added.push({ id: 'a' + x.seq++, store: d.store, to: f.to, by: f.by, from, exp, purposes: f.purposes, friendly: '', tpl: f.tpl || '', key: !!f.key, noexport: !!f.key && !d.exportable, ca: !!f.ca, san: f.key ? [f.to] : undefined });
        const wrong = (f.ca && f.to === f.by && d.store !== 'root') || (f.ca && f.to !== f.by && d.store !== 'ca') || (f.key && d.store !== 'my' && d.store !== 'webhost') || (!f.ca && !f.key && d.store !== 'pub' && d.store !== 'people');
        S.did(`Imported the certificate "${f.to}" into ${storeName(d.store)} on ${c.name}`, `<p>${f.key ? 'The .pfx file carried the certificate <b>and its private key</b>' + (d.exportable ? ', and the key was marked exportable — convenient for a backup, but it also means any administrator can copy it off this server.' : '; the key was not marked exportable, so it cannot be copied off this server again.') : 'A .cer file holds only the public certificate — nothing secret.'}</p>${d.store === 'root' ? `<p><gl-i class=warn></gl-i> Everything in <b>Trusted Root Certification Authorities</b> is trusted completely: ${h(c.name)} will now accept <i>any</i> certificate signed by "${h(f.to)}" — websites, software, sign-ins. Only ever put a root here that you have verified (compare the thumbprint over the phone).</p>` : ''}${shared ? '<p>The certificate is now also listed in IIS Manager › Server Certificates and can be chosen in an https binding.</p>' : ''}${wrong ? `<p><gl-i class=warn></gl-i> This is an unusual store for this kind of certificate. Roots belong in <b>Trusted Root</b>, other CA certificates in <b>Intermediate</b>, a server's own certificate (with key) in <b>Personal</b>, a software publisher's in <b>Trusted Publishers</b>. In the wrong store it is simply ignored.</p>` : ''}`);
        cui.sel = 'c:' + d.store; cui.open['s:' + d.store] = 1;
        S.commit();
        S.alert(T, 'The import was successful.');
      }
    });
  }
  function exportCert(c, k) {
    const T = 'Certificate Export Wizard', canKey = k.key && !k.noexport, d = { key: 'no', fmt: 'der', file: 'C:\\Temp\\' + k.to.replace(/[^A-Za-z0-9.-]+/g, '-').replace(/^\*\./, 'wildcard.') };
    wizard({
      title: T, width: 600, last: 'Finish', names: { begin: 'Welcome', key: 'Export Private Key', fmt: 'Export File Format', pw: 'Security', file: 'File to Export', done: 'Completing the Certificate Export Wizard' },
      steps: () => ['begin'].concat(k.key ? ['key'] : [], ['fmt'], d.key === 'yes' ? ['pw'] : [], ['file', 'done']),
      page: s => s === 'begin' ? '<h4>Welcome to the Certificate Export Wizard</h4><p>This wizard helps you copy certificates, certificate trust lists and certificate revocation lists from a certificate store to your disk.</p><p>A certificate, which is issued by a certification authority, is a confirmation of your identity and contains information used to protect data or to establish secure network connections. A certificate store is the system area where certificates are kept.</p>'
        : s === 'key' ? `<h4>Export Private Key</h4><p>You can choose to export the private key with the certificate.</p><p>Private keys are password protected. If you want to export the private key with the certificate, you must type a password on a later page.</p><p>Do you want to export the private key with the certificate?</p><label class="ck" data-x="crt.w.key"><input type="radio" name="ek" data-f="key" value="yes" ${d.key === 'yes' ? 'checked' : ''} ${canKey ? '' : 'disabled'}><span>Yes, export the private key</span></label><label class="ck" data-x="crt.w.key"><input type="radio" name="ek" data-f="key" value="no" ${d.key === 'no' ? 'checked' : ''}><span>No, do not export the private key</span></label>${canKey ? '' : '<p class="muted">Note: The associated private key is marked as not exportable. Only the certificate can be exported.</p>'}`
          : s === 'fmt' ? `<h4>Export File Format</h4><p>Certificates can be exported in a variety of file formats.</p><p>Select the format you want to use:</p><div data-x="crt.w.format">${d.key === 'yes' ? '<label class="ck"><input type="radio" checked><span>Personal Information Exchange - PKCS #12 (.PFX)</span></label><label class="ck sec-ind"><input type="checkbox" checked disabled><span>Include all certificates in the certification path if possible</span></label><label class="ck sec-ind"><input type="checkbox" disabled><span>Delete the private key if the export is successful</span></label><label class="ck sec-ind"><input type="checkbox" checked disabled><span>Enable certificate privacy</span></label>' : [['der', 'DER encoded binary X.509 (.CER)'], ['b64', 'Base-64 encoded X.509 (.CER)'], ['p7b', 'Cryptographic Message Syntax Standard - PKCS #7 Certificates (.P7B)']].map(f => `<label class="ck"><input type="radio" name="ef" data-f="fmt" value="${f[0]}" ${d.fmt === f[0] ? 'checked' : ''}><span>${f[1]}</span></label>`).join('') + '<label class="ck"><input type="radio" disabled><span>Personal Information Exchange - PKCS #12 (.PFX)</span></label>'}</div>`
            : s === 'pw' ? `<h4>Security</h4><p>To maintain security, you must protect the private key to a security principal or by using a password.</p><label class="ck"><input type="checkbox" disabled><span>Group or user names (recommended)</span></label><label class="ck"><input type="checkbox" checked disabled><span>Password:</span></label><label data-x="crt.w.pfx"><input type="password" id="ce-p1" autocomplete="new-password"></label><label data-x="crt.w.pfx">Confirm password:<input type="password" id="ce-p2" autocomplete="new-password"></label><label>Encryption: <select disabled><option>AES256-SHA256</option></select></label>`
              : s === 'file' ? `<h4>File to Export</h4><p>Specify the name of the file you want to export</p><label data-x="crt.w.file">File name:<input type="text" data-f="file" value="${h(d.file)}" spellcheck="false"></label>`
                : `<h4>Completing the Certificate Export Wizard</h4><p>You have successfully completed the Certificate Export wizard.</p><p>You have specified the following settings:</p><div class="sec-box"><div class="wf-grid"><span>File Name</span><b>${h(d.file)}${ext()}</b><span>Export Keys</span><b>${d.key === 'yes' ? 'Yes' : 'No'}</b><span>Include all certificates in the certification path</span><b>${d.key === 'yes' || d.fmt === 'p7b' ? 'Yes' : 'No'}</b><span>File Format</span><b>${d.key === 'yes' ? 'Personal Information Exchange (*.pfx)' : d.fmt === 'p7b' ? 'Cryptographic Message Syntax Standard (*.p7b)' : d.fmt === 'b64' ? 'Base64 Encoded X.509 (*.cer)' : 'DER Encoded Binary X.509 (*.cer)'}</b></div></div>`,
      wire: (s, m) => m.$$('[data-f]').forEach(i => i.oninput = i.onchange = () => { d[i.dataset.f] = i.value; }),
      read: (s, m) => {
        if (s === 'pw') { const a = m.$('#ce-p1').value, b = m.$('#ce-p2').value; if (!a) return stop(T, 'You must type a password to protect the private key.'); if (a !== b) return stop(T, 'The passwords you typed do not match. Type the new password in both text boxes.'); }
        if (s === 'file' && !d.file.trim()) return stop(T, 'You must specify a file name.');
      },
      finish: () => {
        S.did(`Exported the certificate "${k.to}" from ${c.name}`, d.key === 'yes' ? `<p>You made a <b>.pfx</b>: the certificate <b>together with its private key</b>, protected by the password you chose (the simulator did not keep it). This file <i>is</i> the server's identity — whoever has it and the password can impersonate <code>${h(k.to)}</code>.</p><p>Use it to move a certificate to another server or as a backup; store it somewhere safe, send the password by a different route, and delete the copy in <code>C:\\Temp</code> afterwards.</p>` : `<p>You exported the <b>public</b> certificate only (${d.fmt === 'p7b' ? '.p7b — with the certificates of its chain' : d.fmt === 'b64' ? '.cer in Base-64 text — the format Linux devices, firewalls and printers usually ask for ("PEM")' : '.cer, binary'}). It contains nothing secret and can be handed to anyone who needs to <b>trust</b> or check this certificate.</p>${k.key && !canKey ? '<p>The private key of this certificate is marked <b>not exportable</b>: it can never leave this computer, which is exactly what you want for a machine certificate.</p>' : ''}`);
        S.alert(T, 'The export was successful.');
      }
    });
    function ext() { const e = d.key === 'yes' ? '.pfx' : d.fmt === 'p7b' ? '.p7b' : '.cer'; return new RegExp('\\' + e + '$', 'i').test(d.file.trim()) ? '' : e; }
  }
})();
