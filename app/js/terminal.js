// =============================================================================
// terminal.js — a simulated PowerShell window.
//
// The commands are the real ones a support technician types every day
// (ipconfig, ping, nslookup, gpupdate, net user, the ActiveDirectory module...).
// They act on the same simulated company as the graphical tools, so
//   Unlock-ADAccount lchen     ==   right-click > Properties > Unlock account.
//
// "Sitting at" chooses which PC's keyboard you are at (your own, or a user's
// laptop someone brought to your desk). Enter-PSSession opens a REMOTE session
// to another PC, exactly like the real cmdlet.
// =============================================================================
(function () {
  const S = Sim, h = S.h;
  const T = { host: S.MYPC, remote: null, lines: [], hist: [], hidx: 0, pending: null };

  const H = () => S.obj(T.remote || T.host);                 // the PC commands run on
  const prompt = () => T.remote ? `[${S.obj(T.remote).name}]: PS C:\\Users\\amorgan\\Documents>` : 'PS C:\\Users\\amorgan>';
  const out = (text, cls) => T.lines.push(`<div class="tl ${cls || ''}">${h(text) || '&nbsp;'}</div>`);
  const err = text => out(text, 'err');
  const dim = text => out(text, 'dim');
  const pad = (s, n) => String(s).padEnd(n);
  const kv = rows => { const w = Math.max(...rows.map(r => r[0].length)) + 1; rows.forEach(r => out(pad(r[0], w) + ': ' + r[1])); };
  const hasAD = () => { const c = H(); return c.id === S.MYPC || c.parent === 'dc' || c.parent === 'bw-servers'; };
  let curCmd = '';   // the command being run (used in error messages)
  const SWITCHES = ['reset', 'lockedout', 'accountdisabled', 'repair', 'force', 't', 'confirm'];

  function parse(tokens) {
    const pos = [], named = {};
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (/^-[A-Za-z]/.test(t)) {
        const k = t.slice(1).toLowerCase().replace(/:.*$/, ''), n = tokens[i + 1];
        if (!SWITCHES.includes(k) && n !== undefined && !/^-[A-Za-z]/.test(n)) { named[k] = n; i++; } else named[k] = true;
      } else pos.push(t);
    }
    return { pos, named };
  }

  // ---- starting another program from the command line ----------------------
  // Where it opens depends on where this PowerShell is running: on your own PC, on a
  // user's PC (opened through Quick Assist) or inside a remote session, which has no screen.
  function launch(app, typed) {
    const here = H(), name = S.APPS[app].name;
    if (T.remote) { err(`${typed} : This is a remote PowerShell session on ${here.name}. It has no desktop, so a program with a window cannot be shown.`); dim(`# Type "exit" first to run it on ${S.obj(T.host).name}, or use commands here (Get-Service, Restart-Service, gpupdate …).`); return; }
    if (T.host !== S.MYPC) {
      const srv = S.isServer(here), domainTool = S.RSAT.includes(app) || (S.DOMAIN_TOOLS || []).includes(app);
      // In a Remote Desktop session on a domain controller the domain consoles are installed there too.
      if (domainTool && srv && here.parent !== 'dc') return err(`${typed} : The term '${typed}' is not recognized. The Active Directory, DNS and DHCP tools are not installed on ${here.name} — run them on a domain controller or on your IT workstation.`);
      if (domainTool && !srv) return err(`${typed} : The term '${typed}' is not recognized. The server administration tools (RSAT) are only installed on your IT workstation, not on ${here.name}.`);
      if (S.PC_TOOLS.includes(app) || (S.SRV_TOOLS || []).includes(app)) { const q = S.qaSession && S.qaSession(); dim(`# Opening ${name} on ${here.name}…`); return S.openOn(app, here.id, srv ? 'rdp' : q && q.desk ? 'desk' : 'qa'); }
    }
    dim(`# Opening ${name}…`); S.go(app);
  }

  // ---- name resolution and reachability ------------------------------------
  function resolve(name) {
    const c = H(), n = String(name).toLowerCase();
    if (/^\d+\.\d+\.\d+\.\d+$/.test(n)) return { ip: n, fqdn: n };
    if (c.issues.dhcp) return null;                                       // no network = no DNS
    const short = n.replace('.' + S.DOMAIN, '');
    if (c.issues.dns && short === 'intranet') return { ip: '10.10.0.99', fqdn: 'intranet.' + S.DOMAIN, stale: true };   // stale cached record
    const pc = S.findComputer(short), dns = S.state.ext && S.state.ext.dns;
    if (pc && !(dns && dns.gone && dns.gone.includes(pc.id))) return { ip: pc.ip, fqdn: pc.name.toLowerCase() + '.' + S.DOMAIN };
    const rec = S.dnsExtra && S.dnsExtra(short);                           // records added or changed in DNS Manager
    if (rec) return { ip: rec, fqdn: short.includes('.') ? short : short + '.' + S.DOMAIN };
    if (S.HOSTS[n]) return { ip: S.HOSTS[n], fqdn: short === 'intranet' ? 'intranet.' + S.DOMAIN : n };
    return null;
  }
  function reachable(ip) {
    if (H().issues.dhcp) return false;
    if (ip === '10.10.0.99') return false;
    const pc = S.all('computer').find(c => c.ip === ip);
    if (pc) return pc.online && !pc.issues.dhcp;
    return !ip.startsWith('10.') || ip.endsWith('.1');
  }
  const internal = ip => ip.startsWith('10.');

  function ipconfig(all) {
    const c = H(), server = c.ip.startsWith('10.10.0.');
    out('');
    out('Windows IP Configuration');
    out('');
    if (all) { out('   Host Name . . . . . . . . . . . . : ' + c.name); out('   Primary Dns Suffix  . . . . . . . : ' + S.DOMAIN); out(''); }
    out('Ethernet adapter Ethernet:');
    out('');
    if (c.issues.dhcp) {
      out('   Connection-specific DNS Suffix  . :');
      if (all) out('   DHCP Enabled. . . . . . . . . . . : Yes');
      out('   Autoconfiguration IPv4 Address. . : 169.254.41.77');
      out('   Subnet Mask . . . . . . . . . . . : 255.255.0.0');
      out('   Default Gateway . . . . . . . . . :');
    } else {
      out('   Connection-specific DNS Suffix  . : ' + S.DOMAIN);
      if (all) { out('   Physical Address. . . . . . . . . : 8C-04-BA-' + c.ip.split('.').slice(1).map(n => (+n).toString(16).toUpperCase().padStart(2, '0')).join('-')); out('   DHCP Enabled. . . . . . . . . . . : ' + (server ? 'No' : 'Yes')); }
      out('   IPv4 Address. . . . . . . . . . . : ' + c.ip);
      out('   Subnet Mask . . . . . . . . . . . : 255.255.255.0');
      out('   Default Gateway . . . . . . . . . : ' + (server ? '10.10.0.1' : '10.10.20.1'));
      if (all) { if (!server) out('   DHCP Server . . . . . . . . . . . : 10.10.0.10'); out('   DNS Servers . . . . . . . . . . . : 10.10.0.10'); out('                                       10.10.0.11'); }
    }
    out('');
  }

  const needAD = () => { if (hasAD()) return true; err(`${curCmd} : The term '${curCmd}' is not recognized as the name of a cmdlet, function, script file, or operable program.`); dim(`# The ActiveDirectory PowerShell module (RSAT) is only installed on your IT workstation and the servers, not on ${H().name}.`); S.explain('t.noad', true); return false; };
  const user = (a, cmd) => { const id = a.named.identity || a.pos[0]; const u = id && S.findUser(id); if (!u || (!u.parent && !u.cloudOnly) || u.cloudOnly) { err(`${cmd} : Cannot find an object with identity: '${id || ''}' under: 'DC=brightwave,DC=local'.`); return null; } return u; };
  const group = (a, cmd) => { const id = a.named.identity || a.pos[0]; const g = id && S.findGroup(id); if (!g) err(`${cmd} : Cannot find an object with identity: '${id || ''}' under: 'DC=brightwave,DC=local'.`); return g; };
  const changed = () => { S.save(); S.checkTickets(); S.renderTop(); };
  const table = (heads, rows) => { const w = heads.map((hd, i) => Math.max(hd.length, ...rows.map(r => String(r[i]).length)) + 2); out(''); out(heads.map((hd, i) => pad(hd, w[i])).join('')); out(heads.map((hd, i) => pad('-'.repeat(hd.length), w[i])).join('')); rows.forEach(r => out(r.map((v, i) => pad(v, w[i])).join(''))); out(''); };

  // ---------------------------------------------------------------------------
  // Commands. Each entry: x = Coach explanation key, run(args, tokens)
  // ---------------------------------------------------------------------------
  const C = {
    help: {
      x: 't.c.help', run() {
        out('');
        [['NETWORK', 'ipconfig [/all | /release | /renew | /flushdns | /displaydns]', 'ping <host>', 'nslookup <name>', 'Test-NetConnection <host> [-Port n]'],
        ['THIS PC', 'hostname', 'whoami', 'gpupdate /force', 'gpresult /r', 'Get-Service [name]', 'Restart-Service <name>', 'Test-ComputerSecureChannel [-Repair]'],
        ['REMOTE', 'Enter-PSSession <computer>', 'exit'],
        ['ACCOUNTS', 'net user [<name> /domain]', 'net accounts', 'Get-ADUser <name> [-Properties *]', 'Get-ADUser -Filter *', 'Search-ADAccount -LockedOut', 'Unlock-ADAccount <name>', 'Set-ADAccountPassword <name> -Reset', 'Set-ADUser <name> -ChangePasswordAtLogon $true', 'Disable-ADAccount <name>', 'Enable-ADAccount <name>'],
        ['GROUPS & COMPUTERS', 'Get-ADGroupMember "<group>"', 'Add-ADGroupMember "<group>" -Members <name>', 'Remove-ADGroupMember "<group>" -Members <name>', 'Get-ADPrincipalGroupMembership <name>', 'Get-ADComputer <name>', 'Get-ADComputer -Filter *'],
        ['OPEN A PROGRAM', 'dsa.msc · gpmc.msc · dnsmgmt.msc · dhcpmgmt.msc', 'services.msc · eventvwr.msc · devmgmt.msc · taskmgr · explorer · ms-settings:', 'notepad', 'start <address>      e.g.  start https://admin.microsoft.com'],
        ['OTHER', 'cls', 'help', 'exit      (closes this window)']].forEach(g => { out(g[0], 'head'); g.slice(1).forEach(c => out('  ' + c)); out(''); });
        dim('# Tip: click any command in the cheat sheet (the Notepad window) to type it for you. Up-arrow recalls earlier commands.');
      }
    },
    cls: { x: 't.c.help', run() { T.lines = []; } },
    whoami: { x: 't.c.whoami', run() { out('brightwave\\amorgan'); } },
    hostname: { x: 't.c.hostname', run() { out(H().name); } },

    ipconfig: {
      x: 't.c.ipconfig', run(a) {
        const sw = (a.pos[0] || '').toLowerCase(), c = H();
        if (!sw || sw === '/all') return ipconfig(!!sw);
        if (sw === '/flushdns') { const was = c.issues.dns; c.issues.dns = false; out(''); out('Windows IP Configuration'); out(''); out('Successfully flushed the DNS Resolver Cache.'); S.explain('t.c.flushdns', true); S.did(`Flushed DNS cache on ${c.name}`, `<p>Windows remembers (caches) name-to-IP answers so it does not have to ask the DNS server every time. <code>/flushdns</code> throws that memory away, so the next lookup asks the DNS server for a fresh answer.</p>${was ? '<p><gl-i class=ok></gl-i> This PC had a <b>stale record</b> for the intranet (the server moved to a new IP address). It will now find the correct address.</p>' : '<p>There was nothing wrong with this PC\'s cache, so nothing visible changes — but it is a harmless first step.</p>'}`); changed(); return 'done'; }
        if (sw === '/displaydns') { out(''); out('Windows IP Configuration'); out(''); [['intranet.' + S.DOMAIN, c.issues.dns ? '10.10.0.99' : '10.10.0.30'], ['bw-fs01.' + S.DOMAIN, '10.10.0.20'], ['outlook.office365.com', '52.97.133.194']].forEach(r => { out('    ' + r[0]); out('    ----------------------------------------'); out('    Record Name . . . . . : ' + r[0]); out('    Record Type . . . . . : 1'); out('    A (Host) Record . . . : ' + r[1]); out(''); }); S.explain('t.c.flushdns', true); return 'done'; }
        if (sw === '/release') { c.issues.dhcp = true; ipconfig(false); S.explain('t.c.renew', true); if (T.remote) { T.remote = null; err('The remote session was lost: the remote PC no longer has an IP address.'); dim('# You released the address of the PC you were connected to. Sit at that PC and run ipconfig /renew.'); } changed(); return 'done'; }
        if (sw === '/renew' && S.dhcpUp && !S.dhcpUp(c)) {    // the scope was deactivated, or the server unauthorized, in the DHCP console
          c.issues.dhcp = true; out(''); out('Windows IP Configuration'); out(''); err('An error occurred while renewing interface Ethernet : unable to contact your DHCP server. Request has timed out.');
          dim('# No DHCP server answered. Check the DHCP console on BW-DC01: is the server authorized, and is the scope for this network active?'); S.explain('t.c.renew', true); changed(); return 'done';
        }
        if (sw === '/renew') { const was = c.issues.dhcp; c.issues.dhcp = false; ipconfig(false); S.explain('t.c.renew', true); S.did(`Renewed IP address on ${c.name}`, `<p>The PC broadcast a DHCP request and the DHCP server (BW-DC01) leased it the address <code>${c.ip}</code> along with the gateway and DNS server addresses.</p>${was ? '<p><gl-i class=ok></gl-i> Before this, the PC had a <b>169.254.x.x</b> address (APIPA) — the address Windows gives itself when it cannot reach a DHCP server. With a 169.254 address a PC can talk to nothing useful.</p>' : ''}<p>If /renew had failed, the next things to check are: cable or Wi-Fi connected? right network/VLAN? is the DHCP server up and does it have free addresses?</p>`); changed(); return 'done'; }
        err('Error: unrecognized or incomplete command line.');
      }
    },

    ping: {
      x: 't.c.ping', run(a) {
        const t = a.pos[0];
        if (!t) return err('Usage: ping <hostname or IP address>');
        if (H().issues.dhcp && /^\d+\./.test(t)) { out(''); out(`Pinging ${t} with 32 bytes of data:`); for (let i = 0; i < 4; i++) out('PING: transmit failed. General failure.'); out(''); return; }
        const r = resolve(t);
        if (!r) return out(`Ping request could not find host ${t}. Please check the name and try again.`);
        const ok = reachable(r.ip);
        out('');
        out(`Pinging ${r.fqdn}${r.fqdn !== r.ip ? ' [' + r.ip + ']' : ''} with 32 bytes of data:`);
        for (let i = 0; i < 4; i++) out(ok ? `Reply from ${r.ip}: bytes=32 time${internal(r.ip) ? '<1ms' : '=' + (11 + Math.floor(Math.random() * 6)) + 'ms'} TTL=${internal(r.ip) ? 128 : 117}` : 'Request timed out.');
        out('');
        out(`Ping statistics for ${r.ip}:`);
        out(`    Packets: Sent = 4, Received = ${ok ? 4 : 0}, Lost = ${ok ? 0 : 4} (${ok ? 0 : 100}% loss),`);
        if (r.stale) dim('# Notice the IP address in [brackets]. Compare it with what "nslookup intranet" says...');
      }
    },

    nslookup: {
      x: 't.c.nslookup', run(a) {
        const t = a.pos[0];
        if (!t) return err('Usage: nslookup <name>');
        if (H().issues.dhcp) { out('DNS request timed out.'); out('    timeout was 2 seconds.'); return out("*** Can't find server name for address 10.10.0.10: Timed out"); }
        out('Server:  bw-dc01.' + S.DOMAIN); out('Address:  10.10.0.10'); out('');
        const n = t.toLowerCase(), short = n.replace('.' + S.DOMAIN, ''), dns = S.state.ext && S.state.ext.dns;
        let pc = S.findComputer(short);
        if (pc && dns && dns.gone && dns.gone.includes(pc.id)) pc = null;          // its record was deleted in DNS Manager
        const extra = !pc && S.dnsExtra && S.dnsExtra(short);                     // a record added in DNS Manager
        const ip = pc ? pc.ip : extra || S.HOSTS[n];   // nslookup asks the DNS server directly — it ignores the local cache
        if (!ip) return out(`*** bw-dc01.${S.DOMAIN} can't find ${t}: Non-existent domain`);
        if (!internal(ip)) out('Non-authoritative answer:');
        out('Name:    ' + (pc ? pc.name.toLowerCase() + '.' + S.DOMAIN : extra || short === 'intranet' ? short + '.' + S.DOMAIN : n)); out('Address:  ' + ip); out('');
      }
    },

    'test-netconnection': {
      x: 't.c.testnet', run(a) {
        const t = a.named.computername || a.pos[0]; if (!t) return err('Usage: Test-NetConnection <host> [-Port <number>]');
        const r = resolve(t), ok = r && reachable(r.ip);
        if (!r) { out(`WARNING: Name resolution of ${t} failed`, 'warn'); }
        out(''); kv([['ComputerName', t], ['RemoteAddress', r ? r.ip : ''], ...(a.named.port ? [['RemotePort', a.named.port], ['TcpTestSucceeded', ok ? 'True' : 'False']] : [['PingSucceeded', ok ? 'True' : 'False']])]); out('');
      }
    },

    net: {
      x: 't.c.netuser', run(a) {
        const sub = (a.pos[0] || '').toLowerCase();
        if (sub === 'accounts') { S.explain('t.c.netaccounts', true); out('Force user logoff how long after time expires?:       Never'); out('Minimum password age (days):                          1'); out('Maximum password age (days):                          90'); out('Minimum password length:                              8'); out('Length of password history maintained:                24'); out('Lockout threshold:                                    5'); out('Lockout duration (minutes):                           30'); out('Lockout observation window (minutes):                 30'); out('Computer role:                                        WORKSTATION'); out('The command completed successfully.'); return 'done'; }
        if (sub !== 'user') return err('The syntax of this command is: NET [ ACCOUNTS | USER ]');
        const name = a.pos.slice(1).find(p => !p.startsWith('/'));
        if (!name) { out(''); out('User accounts for \\\\BW-DC01'); out('-'.repeat(79)); const n = S.all('user').filter(u => u.parent).map(u => u.sam); for (let i = 0; i < n.length; i += 3) out(n.slice(i, i + 3).map(x => pad(x, 25)).join('')); return out('The command completed successfully.'); }
        const u = S.findUser(name);
        if (!u || !u.parent) { out('The user name could not be found.'); out(''); return out('More help is available by typing NET HELPMSG 2221.'); }
        [['User name', u.sam], ['Full Name', u.display], ['Comment', u.desc], ['Account active', u.locked ? 'Locked' : u.enabled ? 'Yes' : 'No'], ['Account expires', 'Never'], ['', ''], ['Password last set', u.pwdLastSet ? S.fmtDate(u.pwdLastSet) : 'Never (must change at next logon)'], ['Password expires', u.pwdNeverExpires ? 'Never' : u.pwdLastSet ? S.fmtDate(new Date(new Date(u.pwdLastSet).getTime() + 90 * 86400000).toISOString()) : 'At next logon'], ['User may change password', u.cannotChange ? 'No' : 'Yes'], ['', ''], ['Last logon', S.fmtDate(u.lastLogon)], ['', ''], ['Global Group memberships', '*Domain Users  ' + S.groupsOf(u.id).map(g => '*' + g.name).join('  ')]].forEach(r => out(r[0] ? pad(r[0], 29) + r[1] : ''));
        out('The command completed successfully.');
      }
    },

    gpupdate: {
      x: 't.c.gpupdate', run() {
        const c = H(), was = c.issues.gpo; c.issues.gpo = false;
        out('Updating policy...'); out(''); out('Computer Policy update has completed successfully.'); out('User Policy update has completed successfully.'); out('');
        S.did(`Refreshed Group Policy on ${c.name}`, `<p>The PC contacted a domain controller, downloaded every Group Policy Object that applies to it and to the signed-in user, and re-applied them — drive mappings, printers, security settings, software.</p>${was ? '<p><gl-i class=ok></gl-i> This PC had not picked up a recent change. The mapped drive policy has now been applied.</p>' : ''}<p>Windows does this by itself every 90 minutes or so; <code>gpupdate /force</code> just does it <i>now</i>. Some settings (new group memberships, software installs) still need a sign-out or restart.</p>`);
        changed();
      }
    },
    gpresult: {
      x: 't.c.gpresult', run() {
        const c = H(), u = S.obj(c.user) || S.obj(S.ME);
        out(''); out('RSOP data for BRIGHTWAVE\\' + u.sam + ' on ' + c.name + ' : Logging Mode'); out('-'.repeat(60)); out('');
        out('COMPUTER SETTINGS'); out('    Last time Group Policy was applied: ' + S.fmtDate(new Date(Date.now() - (c.issues.gpo ? 9 * 86400000 : 600000)).toISOString())); out('    Group Policy was applied from:      BW-DC01.' + S.DOMAIN); out('    Applied Group Policy Objects'); ['Default Domain Policy', 'BW-Workstation-Baseline', 'BW-Windows-Update'].forEach(g => out('        ' + g)); out('');
        out('USER SETTINGS'); out('    Applied Group Policy Objects'); ['BW-Drive-Maps', 'BW-Printers', 'BW-Desktop-Settings'].forEach(g => out('        ' + g)); out('    The user is a part of the following security groups'); out('        Domain Users'); S.groupsOf(u.id).forEach(g => out('        ' + g.name)); out('');
        if (c.issues.gpo) dim('# Look at "Last time Group Policy was applied" — that is days ago. This PC is behind.');
      }
    },

    'get-service': {
      x: 't.c.service', run(a) {
        const c = H(), list = [['Dhcp', 'DHCP Client', 'Running'], ['Dnscache', 'DNS Client', 'Running'], ['Spooler', 'Print Spooler', c.issues.spooler ? 'Stopped' : 'Running'], ['W32Time', 'Windows Time', 'Running'], ['WinRM', 'Windows Remote Management', 'Running'], ['wuauserv', 'Windows Update', 'Stopped']];
        const n = (a.named.name || a.pos[0] || '').toLowerCase(), rows = list.filter(s => !n || s[0].toLowerCase() === n);
        if (!rows.length) return err(`Get-Service : Cannot find any service with service name '${n}'.`);
        table(['Status', 'Name', 'DisplayName'], rows.map(s => [s[2], s[0], s[1]]));
      }
    },
    'restart-service': {
      x: 't.c.service', run(a, tok) {
        const c = H(), n = (a.named.name || a.pos[0] || '').toLowerCase(), stop = tok[0].toLowerCase() === 'stop-service';
        if (!n) return err('Supply a service name, e.g. Restart-Service Spooler');
        if (!['spooler', 'dnscache', 'dhcp', 'w32time', 'winrm', 'wuauserv'].includes(n)) return err(`Cannot find any service with service name '${n}'.`);
        if (n !== 'spooler') return dim('# (no output = success)');
        const was = c.issues.spooler; c.issues.spooler = stop;
        dim('# (no output = success)');
        S.did(`${stop ? 'Stopped' : 'Restarted'} Print Spooler on ${c.name}`, stop ? '<p>With the spooler stopped, no printers are listed and nothing can print on this PC.</p>' : `<p>The <b>Print Spooler</b> is the Windows service that queues print jobs and talks to printers. When it stops or hangs, printers vanish from the list and jobs sit in the queue forever.</p>${was ? '<p><gl-i class=ok></gl-i> It was stopped on this PC. It is running again, the printers are back, and queued jobs will print.</p>' : ''}<p>If it keeps crashing, a corrupt job or a bad printer driver is usually to blame.</p>`);
        changed();
      }
    },

    'test-computersecurechannel': {
      x: 't.c.securechannel', run(a) {
        const c = H();
        if (a.named.repair) { const was = c.trustBroken; S.act.resetComputer(c); out('True'); if (was) dim('# The secure channel to the domain has been repaired.'); changed(); }
        else out(c.trustBroken ? 'False' : 'True');
      }
    },

    'enter-pssession': {
      x: 't.c.pssession', run(a) {
        const n = a.named.computername || a.pos[0], c = n && S.findComputer(n);
        if (!c) return err(`Enter-PSSession : Connecting to remote server ${n || ''} failed: The WinRM client cannot process the request because the server name cannot be resolved.`);
        if (c.id === H().id) return err('You are already on ' + c.name + '.');
        if (H().issues.dhcp || c.issues.dhcp || !c.online) { err(`Enter-PSSession : Connecting to remote server ${c.name} failed with the following error message : WinRM cannot complete the operation. Verify that the specified computer name is valid, that the computer is accessible over the network.`); return dim(`# ${c.name} is not reachable over the network, so you cannot remote into it. Use "Sitting at" (top right) to work at its keyboard instead.`); }
        if (c.trustBroken) { err(`Enter-PSSession : Connecting to remote server ${c.name} failed: The trust relationship between this workstation and the primary domain failed.`); return dim('# Domain logons to this PC are broken, so remoting with your domain account fails too. Sit at the PC (local admin) or reset its account in AD.'); }
        T.remote = c.id;
        const u = S.obj(c.user);
        dim(`# Remote session opened on ${c.name}${u ? ' (' + u.display + "'s PC)" : ''}. Commands now run THERE. Type "exit" to come back.`);
      }
    },
    // exit leaves a remote session; with none open it closes the PowerShell window, as it really does
    exit: { x: 't.c.pssession', run() { if (T.remote) { dim(`# Closed remote session to ${S.obj(T.remote).name}.`); T.remote = null; } else { S.closeWin('term'); return 'done'; } } },

    // ---- Starting other programs from the command line ---------------------------
    'dsa.msc': { x: 't.c.launch', run() { launch('ad', 'dsa.msc'); } },
    notepad: { x: 't.c.launch', run() { dim('# Opening Notepad…'); S.go('notes'); } },
    start: {
      x: 't.c.launch', run(a, tok) {
        const t = tok.slice(1).join(' '), app = S.appFor(t);
        if (!t) return err('start : Say what to open, e.g.  start https://admin.microsoft.com');
        if (!app) return err(`start : The simulator cannot open '${t}'. Try: services.msc · taskmgr · gpmc.msc · https://admin.microsoft.com · https://entra.microsoft.com · https://servicedesk.${S.MAIL}`);
        launch(app, t);
      }
    },

    // ---- ActiveDirectory module ------------------------------------------------
    'get-aduser': {
      x: 't.c.getaduser', run(a) {
        if (!needAD()) return;
        if (a.named.filter) return table(['Name', 'SamAccountName', 'Enabled'], S.all('user').filter(u => u.parent).map(u => [u.display, u.sam, u.enabled ? 'True' : 'False']));
        const u = user(a, 'Get-ADUser'); if (!u) return;
        out('');
        kv([['DistinguishedName', S.dnOf(u)], ['Enabled', u.enabled ? 'True' : 'False'], ['GivenName', u.first], ['Name', u.display], ['SamAccountName', u.sam], ['Surname', u.last], ['UserPrincipalName', S.upn(u)]].concat(!a.named.properties ? [] : [['Title', u.title], ['Department', u.dept], ['LockedOut', u.locked ? 'True' : 'False'], ['BadLogonCount', u.badPwd], ['PasswordLastSet', u.pwdLastSet ? S.fmtDate(u.pwdLastSet) : ''], ['PasswordNeverExpires', u.pwdNeverExpires ? 'True' : 'False'], ['LastLogonDate', S.fmtDate(u.lastLogon)], ['MemberOf', '{' + S.groupsOf(u.id).map(g => g.name).join(', ') + '}']]));
        out('');
      }
    },
    'search-adaccount': {
      x: 't.c.search', run(a) {
        if (!needAD()) return;
        const list = S.all('user').filter(u => u.parent && (a.named.lockedout ? u.locked : a.named.accountdisabled ? !u.enabled : false));
        if (!a.named.lockedout && !a.named.accountdisabled) return err('Search-ADAccount : Specify what to search for, e.g. -LockedOut or -AccountDisabled');
        if (!list.length) return dim('# (no results — no accounts match)');
        table(['Name', 'SamAccountName', 'Enabled', 'LockedOut'], list.map(u => [u.display, u.sam, u.enabled ? 'True' : 'False', u.locked ? 'True' : 'False']));
      }
    },
    'unlock-adaccount': {
      x: 't.c.unlock', run(a) {
        if (!needAD()) return; const u = user(a, 'Unlock-ADAccount'); if (!u) return;
        S.act.unlock(u); dim('# (no output = success)'); changed();
      }
    },
    'enable-adaccount': {
      x: 't.c.enable', run(a, tok) {
        if (!needAD()) return; const u = user(a, tok[0]); if (!u) return;
        S.act.setEnabled(u, tok[0].toLowerCase() === 'enable-adaccount'); dim('# (no output = success)'); changed();
      }
    },
    'set-adaccountpassword': {
      x: 't.c.setpw', run(a) {
        if (!needAD()) return; const u = user(a, 'Set-ADAccountPassword'); if (!u) return;
        if (!a.named.reset) return err('Set-ADAccountPassword : To set a new password as an administrator, add the -Reset switch.');
        out(`Please enter the desired password for '${S.dnOf(u)}'`);
        T.pending = {
          label: 'Password: ', mask: true, cb(p1) {
            T.pending = {
              label: 'Repeat Password: ', mask: true, cb(p2) {
                if (p1 !== p2) return err('Set-ADAccountPassword : The passwords do not match.');
                if (!S.pwOk(p1, u.sam)) return err('Set-ADAccountPassword : The password does not meet the length, complexity, or history requirement of the domain.');
                S.act.resetPassword(u, false, false);
                dim(`# Password changed. Unlike the graphical dialog, this cmdlet does NOT force a change at next logon. Follow up with:  Set-ADUser ${u.sam} -ChangePasswordAtLogon $true`);
                changed();
              }
            };
          }
        };
      }
    },
    'set-aduser': {
      x: 't.c.setaduser', run(a) {
        if (!needAD()) return; const u = user(a, 'Set-ADUser'); if (!u) return;
        const notes = [];
        if ('changepasswordatlogon' in a.named) { const on = /true|1/i.test(String(a.named.changepasswordatlogon)); if (on && u.pwdNeverExpires) return err('Set-ADUser : The password of this account never expires, so it cannot be flagged for change at logon.'); u.mustChange = on; if (on) u.pwdLastSet = null; notes.push(on ? 'The user must choose a new password at their next logon (pwdLastSet = 0).' : 'The "must change password" flag was cleared.'); }
        ['title', 'department', 'description'].forEach(k => { if (typeof a.named[k] === 'string') { u[k === 'department' ? 'dept' : k === 'description' ? 'desc' : 'title'] = a.named[k]; notes.push(`${k} set to "${h(a.named[k])}".`); } });
        if (!notes.length) return err('Set-ADUser : Nothing to change. Example:  Set-ADUser smartin -ChangePasswordAtLogon $true');
        S.did(`Set-ADUser ${u.sam}`, `<ul>${notes.map(n => `<li>${n}</li>`).join('')}</ul>`);
        dim('# (no output = success)'); changed();
      }
    },
    'get-adgroupmember': {
      x: 't.c.groupmember', run(a) {
        if (!needAD()) return; const g = group(a, 'Get-ADGroupMember'); if (!g) return;
        const rows = g.members.map(id => S.obj(id)).filter(Boolean).map(o => [S.nameOf(o), o.sam || o.name, o.type]);
        if (!rows.length) return dim('# (the group has no members)');
        table(['name', 'SamAccountName', 'objectClass'], rows);
      }
    },
    'add-adgroupmember': {
      x: 't.c.groupmember', run(a, tok) {
        if (!needAD()) return; const g = group(a, tok[0]); if (!g) return;
        const names = String(a.named.members || a.pos[1] || '').split(',').map(s => s.trim()).filter(Boolean);
        if (!names.length) return err(`${tok[0]} : Supply the user(s) with -Members, e.g.  ${tok[0]} "${g.name}" -Members hlee`);
        const add = tok[0].toLowerCase() === 'add-adgroupmember';
        let done = 0;
        for (const n of names) { const u = S.findUser(n); if (!u || !u.parent) { err(`${tok[0]} : Cannot find an object with identity: '${n}' under: 'DC=brightwave,DC=local'. (Use the logon name, e.g. hlee)`); continue; } add ? S.act.addToGroup(u, g) : S.act.removeFromGroup(u, g); done++; }
        if (done) dim('# (no output = success)');
        changed();
      }
    },
    'get-adprincipalgroupmembership': {
      x: 't.c.principal', run(a) {
        if (!needAD()) return; const u = user(a, 'Get-ADPrincipalGroupMembership'); if (!u) return;
        table(['name', 'GroupScope', 'GroupCategory'], [['Domain Users', 'Global', 'Security']].concat(S.groupsOf(u.id).map(g => [g.name, g.scope.replace(' ', ''), g.gtype])));
      }
    },
    'get-adcomputer': {
      x: 't.c.getadcomputer', run(a) {
        if (!needAD()) return;
        if (a.named.filter) return table(['Name', 'Enabled', 'OperatingSystem', 'IPv4Address'], S.all('computer').map(c => [c.name, c.enabled ? 'True' : 'False', c.os, c.ip]));
        const n = a.named.identity || a.pos[0], c = n && S.findComputer(n);
        if (!c) return err(`Get-ADComputer : Cannot find an object with identity: '${n || ''}' under: 'DC=brightwave,DC=local'.`);
        const u = S.obj(c.user);
        out(''); kv([['DistinguishedName', S.dnOf(c)], ['DNSHostName', c.name.toLowerCase() + '.' + S.DOMAIN], ['Enabled', c.enabled ? 'True' : 'False'], ['Name', c.name], ['OperatingSystem', c.os], ['IPv4Address', c.ip], ['Description', c.desc], ['ManagedBy', u ? u.display : ''], ['LastLogonDate', S.fmtDate(c.lastLogon)]]); out('');
      }
    }
  };
  // Aliases
  C.clear = C['clear-host'] = C.cls; C['get-help'] = C['?'] = C.help; C['exit-pssession'] = C.exit;
  C['start-process'] = C.saps = C.start; C.dsa = C['dsa.msc'];
  C['resolve-dnsname'] = C.nslookup; C.tnc = C['test-netconnection'];
  C['start-service'] = C['stop-service'] = C['restart-service'];
  C['disable-adaccount'] = C['enable-adaccount']; C['remove-adgroupmember'] = C['add-adgroupmember'];

  // ---------------------------------------------------------------------------
  // Running a line of input
  // ---------------------------------------------------------------------------
  function run(line) {
    if (T.pending) {                       // answering a prompt (e.g. a password)
      const p = T.pending; T.pending = null;
      T.lines.push(`<div class="tl">${h(p.label)}${p.mask ? '*'.repeat(line.length) : h(line)}</div>`);
      p.cb(line);
      return;
    }
    T.lines.push(`<div class="tl"><span class="pr">${h(prompt())}</span> ${h(line)}</div>`);
    line = line.trim();
    if (!line) return;
    T.hist.push(line); T.hidx = T.hist.length;
    const tokens = (line.match(/"[^"]*"|'[^']*'|\S+/g) || []).map(t => t.replace(/^["']|["']$/g, ''));
    const name = tokens[0].toLowerCase().replace(/\.exe$/, ''), cmd = C[name];
    // A program name typed on its own (services.msc, taskmgr, explorer …) starts that program, as on a real PC.
    // "control" may be followed by the page to open: control printers, control userpasswords2 …
    const prog = tokens.length === 1 || name === 'control' ? tokens.join(' ') : '';
    if (!cmd && prog && S.appFor(prog) && S.appFor(prog) !== 'term') { curCmd = tokens[0]; launch(S.appFor(prog), prog); S.explain('t.c.launch', true); return; }
    if (!cmd) { err(`${tokens[0]} : The term '${tokens[0]}' is not recognized as the name of a cmdlet, function, script file, or operable program.`); dim('# Type "help" to see the commands this simulator understands.'); return; }
    curCmd = tokens[0];
    const res = cmd.run(parse(tokens.slice(1)), tokens);
    if (res !== 'done') S.explain(cmd.x, true);
    // Small reward the first time each command is used
    const g = S.state.game; g.cmds = g.cmds || {};
    const key = Object.keys(C).find(k => C[k] === cmd);
    if (S.onAct) { S.onAct('cmd:' + key, H().id); if (name !== key) S.onAct('cmd:' + name, H().id); }   // training mode notes which commands you ran, and on which PC
    if (!g.cmds[key] && key !== 'cls' && key !== 'help' && key !== 'exit') { g.cmds[key] = 1; S.addXp(5, `— new command learned: ${tokens[0]}`); }
  }

  // ---------------------------------------------------------------------------
  // View
  // ---------------------------------------------------------------------------
  const CHEAT = [
    ['Is the network working?', [['ipconfig /all', 'This PC\'s IP address, gateway and DNS', 't.c.ipconfig'], ['ping bw-dc01', 'Can I reach another machine?', 't.c.ping'], ['nslookup intranet', 'Ask the DNS server for an address', 't.c.nslookup'], ['ipconfig /flushdns', 'Forget cached DNS answers', 't.c.flushdns'], ['ipconfig /renew', 'Ask DHCP for a fresh IP address', 't.c.renew'], ['Test-NetConnection bw-fs01 -Port 445', 'Is a specific port open?', 't.c.testnet']]],
    ['Fix this PC', [['gpupdate /force', 'Re-apply Group Policy now', 't.c.gpupdate'], ['gpresult /r', 'Which policies and groups apply?', 't.c.gpresult'], ['Get-Service Spooler', 'Is the print service running?', 't.c.service'], ['Restart-Service Spooler', 'Restart the print service', 't.c.service'], ['Test-ComputerSecureChannel', 'Is domain trust healthy?', 't.c.securechannel'], ['Test-ComputerSecureChannel -Repair', 'Repair broken domain trust', 't.c.securechannel']]],
    ['Work on another PC', [['Enter-PSSession BW-LT-003', 'Open a remote session', 't.c.pssession'], ['exit', 'Close the remote session', 't.c.pssession'], ['hostname', 'Which PC am I on?', 't.c.hostname'], ['whoami', 'Which account am I using?', 't.c.whoami']]],
    ['User accounts', [['Search-ADAccount -LockedOut', 'Who is locked out right now?', 't.c.search'], ['Get-ADUser lchen -Properties *', 'Everything about one user', 't.c.getaduser'], ['net user lchen /domain', 'Quick account summary', 't.c.netuser'], ['Unlock-ADAccount lchen', 'Unlock an account', 't.c.unlock'], ['Set-ADAccountPassword smartin -Reset', 'Reset a password', 't.c.setpw'], ['Set-ADUser smartin -ChangePasswordAtLogon $true', 'Force a password change', 't.c.setaduser'], ['Disable-ADAccount ebrooks', 'Disable an account', 't.c.enable'], ['net accounts', 'Show the password & lockout policy', 't.c.netaccounts']]],
    ['Groups and computers', [['Get-ADGroupMember "Finance-Share-RW"', 'Who is in a group?', 't.c.groupmember'], ['Add-ADGroupMember "Finance-Share-RW" -Members hlee', 'Add someone to a group', 't.c.groupmember'], ['Get-ADPrincipalGroupMembership hlee', 'Which groups is a user in?', 't.c.principal'], ['Get-ADComputer -Filter *', 'List every domain computer', 't.c.getadcomputer']]],
    ['Open other programs', [['dsa.msc', 'Active Directory Users and Computers', 't.c.launch'], ['gpmc.msc', 'Group Policy Management', 't.c.launch'], ['dnsmgmt.msc', 'DNS Manager', 't.c.launch'], ['dhcpmgmt.msc', 'DHCP', 't.c.launch'], ['services.msc', 'Services on this PC', 't.c.launch'], ['eventvwr.msc', 'Event Viewer on this PC', 't.c.launch'], ['devmgmt.msc', 'Device Manager on this PC', 't.c.launch'], ['taskmgr', 'Task Manager', 't.c.launch'], ['ms-settings:', 'Windows Settings', 't.c.launch'], ['start https://admin.microsoft.com', 'Microsoft 365 admin center in the browser', 't.c.launch'], ['start https://entra.microsoft.com', 'Entra admin center (sign-in logs, MFA)', 't.c.launch'], ['cls', 'Clear the screen', 't.c.help']]]
  ];

  S.views.term = {
    render(root) {
      const pcs = S.all('computer').filter(c => c.parent === 'bw-ws' || c.id === S.MYPC);
      // A server is only on the list while you are signed in to it with Remote Desktop: nobody walks into the server room for this.
      const rd = S.rdpSession && S.rdpSession();
      if (rd) pcs.push(S.obj(rd.id)); else if (S.isServer(S.obj(T.host))) { T.host = S.MYPC; T.remote = null; }
      const typed = (S.$('#term-input') || {}).value || '';   // keep a half-typed command when the window is redrawn
      root.innerHTML = S.frame.win({
        icon: S.ic('ps'), title: 'Administrator: Windows PowerShell', x: 't.window', cls: 'ps', body: `<div class="term">
          <div class="term-bar"><label data-x="t.session">Sitting at: <select id="term-host">${pcs.map(c => { const u = S.obj(c.user); return `<option value="${c.id}" ${T.host === c.id ? 'selected' : ''}>${h(c.name)}${c.id === S.MYPC ? ' — your PC' : S.isServer(c) ? ' — Remote Desktop session' : u ? ' — ' + h(u.display) : ''}</option>`; }).join('')}</select></label><span class="grow"></span>
            <button id="term-notes" data-x="t.cheat">Cheat sheet</button><button id="term-clear" data-x="t.c.help">Clear</button></div>
          <div class="term-out" id="term-out"></div>
        </div>` });
      if (!T.lines.length) { out('Windows PowerShell'); out('Copyright (C) Microsoft Corporation. All rights reserved.'); out(''); dim('# Simulated: nothing here can damage a real computer. Type "help" for the commands, or click one in the cheat sheet.'); out(''); }
      draw();
      if (typed) S.$('#term-input').value = typed;
      S.$('#term-notes').onclick = () => S.go('notes');
      S.$('#term-out').onclick = () => { if (!getSelection().toString()) focus(); };
      S.$('#term-clear').onclick = () => { T.lines = []; draw(); };
      S.$('#term-host').onchange = e => {
        T.host = e.target.value; T.remote = null; T.pending = null;
        const c = H(), u = S.obj(c.user);
        out(''); dim(`— You are now at the keyboard of ${c.name}${c.id === S.MYPC ? ' (your own IT workstation)' : S.isServer(c) ? ' (through your Remote Desktop session)' : u ?' (' + u.display + "'s PC, logged on with your admin account)" : ''} —`);
        draw();
      };
    },
    // Closing the window ends the session: the next PowerShell starts with an empty screen.
    closed() { T.lines = []; T.remote = null; T.pending = null; }
  };

  // The cheat sheet is a text file open in Notepad. Click a line to type it into PowerShell.
  S.views.notes = {
    render(root) {
      root.innerHTML = S.frame.win({
        icon: S.app('notes', 16), title: 'PowerShell cheat sheet.txt - Notepad', x: 't.cheat', body: `<div class="npad">
          <div class="npad-menu"><span>File</span><span>Edit</span><span>Format</span><span>View</span><span>Help</span></div>
          <div class="npad-body" data-scroll="cheat"><p># Click a command to type it into PowerShell, then press Enter.</p><p># Point at one to learn what it does.</p>
            ${CHEAT.map(g => `<h4># ---- ${h(g[0])} ----</h4>${g[1].map(c => `<button data-cmd="${h(c[0])}" data-x="${c[2]}"><code>${h(c[0])}</code><span># ${h(c[1])}</span></button>`).join('')}`).join('')}</div>
          <div class="npad-status"><span>Ln 1, Col 1</span><span>100%</span><span>Windows (CRLF)</span><span>UTF-8</span></div></div>` });
      S.$$('.npad-body button', root).forEach(b => b.onclick = () => { S.go('term'); const i = S.$('#term-input'); if (i) { i.value = b.dataset.cmd; i.focus(); } });
    }
  };

  function focus() { const i = S.$('#term-input'); if (i) i.focus(); }
  function draw() {
    const o = S.$('#term-out'); if (!o) return;
    o.innerHTML = T.lines.join('') + `<div class="tl in"><span class="pr">${h(T.pending ? T.pending.label : prompt())}</span><input id="term-input" type="${T.pending && T.pending.mask ? 'password' : 'text'}" spellcheck="false" autocomplete="off" autocapitalize="off"></div>`;
    const i = S.$('#term-input');
    i.onkeydown = e => {
      if (e.key === 'Enter') { run(i.value); draw(); }
      else if (e.key === 'ArrowUp' && T.hist.length) { e.preventDefault(); T.hidx = Math.max(0, T.hidx - 1); i.value = T.hist[T.hidx]; }
      else if (e.key === 'ArrowDown') { e.preventDefault(); T.hidx = Math.min(T.hist.length, T.hidx + 1); i.value = T.hist[T.hidx] || ''; }
      else if (e.key === 'Tab') { e.preventDefault(); const m = Object.keys(C).filter(k => k.startsWith(i.value.toLowerCase())); if (i.value && m.length === 1) i.value = m[0] + ' '; }
    };
    o.scrollTop = o.scrollHeight;
    if (S.view === 'term') i.focus();     // only take the keyboard when PowerShell is the window in front
  }

  // Used by tickets: open the terminal already "sitting at" a given PC.
  S.termAt = function (id) { T.host = id; T.remote = null; S.go('term'); };
  // terminal-server.js adds the Windows Server commands with these.
  S.termKit = { C, T, H, CHEAT, out, err, dim, pad, kv, table, parse, needAD, changed, launch, resolve, reachable };
})();
