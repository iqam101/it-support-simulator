// =============================================================================
// terminal-server.js — the Windows Server commands of the simulated PowerShell.
//
// terminal.js holds the everyday commands; this file adds the ones a server
// administrator uses: roles and features, disks and volumes, shares, backup,
// print queues, IIS, domain health, and restarting.
//
// Where a command runs:
//   · "Sitting at" a server (your Remote Desktop session) or inside Enter-PSSession → that server
//   · on your own PC with  -ComputerName BW-FS01  → that server, through remote management (WinRM)
// Everything changes the same state as the graphical tools (Sim.srv / Sim.srvAct in server-core.js).
// =============================================================================
(function () {
  const S = Sim, k = S.termKit, C = k.C, T = k.T, H = k.H, out = k.out, err = k.err, dim = k.dim, pad = k.pad, kv = k.kv, table = k.table, K = S.SRV, dom = S.DOMAIN;

  // ---- arguments --------------------------------------------------------------
  // PowerShell switches that take no value (the general parser would swallow the next word).
  const SW = ['includemanagementtools', 'includeallsubfeature', 'restart', 'force', 'max', 'all', 'quiet', 'usemaximumsize', 'confirm', 'whatif'];
  function args(tok) {
    const pos = [], n = {};
    for (let i = 1; i < tok.length; i++) {
      const t = tok[i];
      if (/^-[A-Za-z]/.test(t)) { const [key, inl] = t.slice(1).toLowerCase().split(':'), nx = tok[i + 1]; if (inl !== undefined) n[key] = inl; else if (!SW.includes(key) && nx !== undefined && !/^-[A-Za-z]/.test(nx)) { n[key] = nx; i++; } else n[key] = true; }
      else pos.push(t);
    }
    return { pos, n };
  }
  const gbOf = v => { const m = /^([\d.]+)\s*(tb|gb|mb)?$/i.exec(String(v || '')); return m ? +m[1] * ({ tb: 1024, mb: 1 / 1024 }[(m[2] || 'gb').toLowerCase()] || 1) : NaN; };
  const isFalse = v => /^\$?false$|^0$/i.test(String(v));
  const date = iso => S.fmtDate(iso);

  // ---- which server? --------------------------------------------------------------
  // Returns the server a command is aimed at, or null after printing the error Windows would.
  // How each cmdlet reaches another computer in real Windows PowerShell:
  //   CIM      — storage, SMB and firewall cmdlets: -CimSession <server>, and no -ComputerName
  //   LOCALONLY — the IIS cmdlets: no remote parameter at all; run them there (Invoke-Command / Enter-PSSession)
  //   the rest — -ComputerName (Get-WindowsFeature, Get-Printer, Get-WinEvent, Get-HotFix, Restart-Computer …)
  const CIM = ['get-disk', 'set-disk', 'initialize-disk', 'get-volume', 'new-volume', 'get-partition', 'get-partitionsupportedsize', 'resize-partition', 'get-smbshare', 'get-smbshareaccess', 'new-smbshare', 'remove-smbshare', 'get-netfirewallprofile'];
  const LOCALONLY = ['get-website', 'get-iissite', 'get-iisapppool', 'get-webapppoolstate', 'start-website', 'stop-website', 'start-webapppool', 'stop-webapppool', 'restart-webapppool'];
  const aimAt = (cmd, srv) => CIM.includes(cmd.toLowerCase()) ? `${cmd} -CimSession ${srv}` : LOCALONLY.includes(cmd.toLowerCase()) ? `Invoke-Command -ComputerName ${srv} { ${cmd} }` : `${cmd} -ComputerName ${srv}`;
  function target(a, cmd, opt) {
    const low = cmd.toLowerCase(), wrong = a.n.computername !== undefined && (CIM.includes(low) || LOCALONLY.includes(low)) ? 'ComputerName' : a.n.cimsession !== undefined && !CIM.includes(low) ? 'CimSession' : '';
    if (wrong) {
      const srv = typeof a.n[wrong.toLowerCase()] === 'string' ? a.n[wrong.toLowerCase()] : 'BW-FS01';
      err(`${cmd} : A parameter cannot be found that matches parameter name '${wrong}'.`);
      dim(CIM.includes(low) ? `# ${cmd} reaches another computer with -CimSession, not -ComputerName:  ${cmd} -CimSession ${srv}` : LOCALONLY.includes(low) ? `# ${cmd} has no remote parameter. Run it on the server:  Invoke-Command -ComputerName ${srv} { ${cmd} }` : `# ${cmd} reaches another computer with -ComputerName:  ${cmd} -ComputerName ${srv}`);
      S.explain('t.s.remote', true); return null;
    }
    const here = H(), name = a.n.computername || a.n.cimsession || a.n.server;
    if (typeof name === 'string') {
      const c = S.findComputer(name.replace('.' + dom, ''));
      if (!c) { err(`${cmd} : WinRM cannot process the request. The server name ${name} cannot be resolved.`); return null; }
      if (c.id === here.id) return check(c, cmd, opt);
      const s = S.isServer(c) && S.srv(c.id);
      if (here.issues.dhcp || !c.online || c.issues.dhcp || (s && !s.loc.rmgmt) || (S.fwAllows && !S.fwAllows(c, 5985, 'TCP'))) { err(`${cmd} : Connecting to remote server ${c.name} failed with the following error message : WinRM cannot complete the operation. Verify that the specified computer name is valid, that the computer is accessible over the network, and that a firewall exception for the WinRM service is enabled.`); dim(`# ${c.name} did not answer on the remote-management port (5985). Is it on? Is remote management enabled on it?`); S.explain('t.s.remote', true); return null; }
      return check(c, cmd, opt);
    }
    return check(here, cmd, opt);
  }
  function check(c, cmd, opt) {
    if (!S.isServer(c)) {
      err(`${cmd} : The term '${cmd}' is not recognized as the name of a cmdlet, function, script file, or operable program.`);
      dim(c.id === S.MYPC ? `# This is a Windows Server command. Aim it at a server:  ${aimAt(cmd, 'BW-FS01')}   — or open a session first:  Enter-PSSession BW-FS01` : `# This is a Windows Server command; ${c.name} is a Windows 11 PC.`);
      S.explain('t.s.remote', true); return null;
    }
    if (opt && opt.dc && c.parent !== 'dc') { err(`${cmd} : This command must be run on a domain controller. ${c.name} is a member server.`); return null; }
    if (opt && opt.has && !S.srvHas(c, opt.has)) { err(`${cmd} : The term '${cmd}' is not recognized as the name of a cmdlet, function, script file, or operable program.`); dim(`# ${opt.why || 'The role this command belongs to'} is not installed on ${c.name}.`); return null; }
    return c;
  }
  const ok = () => dim('# (no output = success)');
  const fail = (cmd, msg) => err(`${cmd} : ${msg}`);
  const cmd = (names, x, run) => names.forEach(n => { C[n.toLowerCase()] = { x, run: (a, tok) => run(args(tok), tok[0], tok) }; });

  // ===========================================================================
  // ROLES AND FEATURES
  // ===========================================================================
  const findFeat = n => { const key = Object.keys(K.FLAT).find(x => x.toLowerCase() === String(n).toLowerCase()); return key && K.FLAT[key]; };
  cmd(['Get-WindowsFeature'], 't.s.feature', (a, c0) => {
    const c = target(a, c0); if (!c) return;
    const s = S.srv(c.id), pat = a.n.name || a.pos[0], rx = pat ? new RegExp('^' + String(pat).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i') : null, rows = [];
    (function walk(list, d) { list.forEach(e => { if (!rx || rx.test(e.n)) rows.push([' '.repeat(d * 4) + (s.inst[e.n] ? '[X] ' : '[ ] ') + e.d, e.n, s.inst[e.n] ? 'Installed' : e.src ? 'Removed' : 'Available']); walk(e.kids, rx ? 0 : d + 1); }); })(K.ROLES.concat(K.FEATS), 0);
    if (!rows.length) return fail(c0, `ArgumentNotValid: The role, role service, or feature name is not valid: '${pat}'. The name was not found.`);
    table(['Display Name', 'Name', 'Install State'], rows);
    if (!rx) dim('# Long list. Narrow it down:  Get-WindowsFeature Web-*     or see only what is installed in Server Manager › Local Server › Roles and Features.');
  });
  cmd(['Install-WindowsFeature', 'Add-WindowsFeature'], 't.s.feature', (a, c0) => {
    const c = target(a, c0); if (!c) return;
    const want = String(a.n.name || a.pos[0] || '').split(',').map(x => x.trim()).filter(Boolean);
    if (!want.length) return fail(c0, 'Supply the name of a role or feature, e.g.  Install-WindowsFeature Web-Server -IncludeManagementTools');
    const feats = want.map(findFeat); if (feats.includes(undefined)) return fail(c0, `ArgumentNotValid: The role, role service, or feature name is not valid: '${want[feats.indexOf(undefined)]}'. The name was not found.`);
    const s = S.srv(c.id), names = [];
    feats.forEach(e => { let up = e; const chain = []; while (up) { chain.unshift(up.n); up = K.FLAT[up.up]; } chain.forEach(n => { if (!s.inst[n] && !names.includes(n)) names.push(n); }); if (a.n.includemanagementtools) (K.NEEDS[e.n] || []).forEach(n => K.missing(c, n).concat(n).forEach(m => { if (!s.inst[m] && !names.includes(m)) names.push(m); })); if (a.n.includeallsubfeature) (function kids(x) { x.kids.forEach(q => { if (!s.inst[q.n] && !names.includes(q.n)) names.push(q.n); kids(q); }); })(e); });
    if (!names.length) { table(['Success', 'Restart Needed', 'Exit Code', 'Feature Result'], [['True', 'No', 'NoChangeNeeded', '{}']]); return; }
    if (names.some(n => K.FLAT[n].src || (K.FLAT[K.FLAT[n].up] || {}).src) && typeof a.n.source !== 'string') { fail(c0, 'The request to add or remove features on the specified server failed. Installation of one or more roles, role services, or features failed. The source files could not be found. Use the "Source" option to specify the location of the files that are required to restore the feature. Error: 0x800f081f'); dim('# .NET Framework 3.5 is not kept on the disk. Add:  -Source D:\\Sources\\SxS   (the Windows Server installation media)'); return; }
    const r = S.srvAct.install(c, names); if (r) return fail(c0, r);
    const st = S.srv(c.id); if (names.includes('DHCP')) st.pending.push('dhcp'); if (names.includes('AD-Domain-Services')) st.pending.push('adds');
    const restart = S.pcx(c.id).restart;
    table(['Success', 'Restart Needed', 'Exit Code', 'Feature Result'], [['True', restart ? 'Yes' : 'No', restart ? 'SuccessRestartRequired' : 'Success', '{' + names.map(K.name).join(', ').slice(0, 70) + (names.map(K.name).join(', ').length > 70 ? '…' : '') + '}']]);
    if (restart) { out('WARNING: You must restart this server to finish the installation process.', 'warn'); if (a.n.restart) { S.srvAct.restart(c); dim(`# -Restart was given: ${c.name} restarted.`); lostIfSelf(c); } }
    if (!a.n.includemanagementtools && feats.some(e => (K.NEEDS[e.n] || []).some(n => !st.inst[n]))) dim('# The management console was not installed. Add -IncludeManagementTools to get it.');
    k.changed();
  });
  cmd(['Uninstall-WindowsFeature', 'Remove-WindowsFeature'], 't.s.feature', (a, c0) => {
    const c = target(a, c0); if (!c) return;
    const want = String(a.n.name || a.pos[0] || '').split(',').map(x => x.trim()).filter(Boolean), feats = want.map(findFeat);
    if (!want.length || feats.includes(undefined)) return fail(c0, `ArgumentNotValid: The role, role service, or feature name is not valid: '${want[feats.indexOf(undefined)] || ''}'. The name was not found.`);
    const s = S.srv(c.id), names = [];
    feats.forEach(e => { if (s.inst[e.n]) K.dependents(c, e.n).concat(e.n).forEach(n => { if (!names.includes(n)) names.push(n); }); });
    if (!names.length) { table(['Success', 'Restart Needed', 'Exit Code', 'Feature Result'], [['True', 'No', 'NoChangeNeeded', '{}']]); return; }
    if (names.some(n => K.FLAT[n].always)) return fail(c0, 'The specified feature cannot be removed: it is required by Windows Server.');
    const r = S.srvAct.remove(c, names); if (r) return fail(c0, r);
    table(['Success', 'Restart Needed', 'Exit Code', 'Feature Result'], [['True', 'Yes', 'SuccessRestartRequired', '{' + names.map(K.name).join(', ').slice(0, 70) + '}']]);
    out('WARNING: You must restart this server to finish the removal process.', 'warn'); k.changed();
  });

  // ===========================================================================
  // DISKS AND VOLUMES
  // ===========================================================================
  cmd(['Get-Disk'], 't.s.disk', (a, c0) => {
    const c = target(a, c0); if (!c) return; const s = S.srv(c.id);
    table(['Number', 'Friendly Name', 'HealthStatus', 'OperationalStatus', 'Total Size', 'Partition Style'], s.disks.map(d => [d.n, 'Msft Virtual Disk', 'Healthy', d.online ? 'Online' : 'Offline', K.gb(d.size), d.style || 'RAW']));
    if (s.disks.some(d => !d.online || !d.style)) dim('# RAW / Offline = a new disk nobody has prepared yet:  Set-Disk <n> -IsOffline $false ;  Initialize-Disk <n> ;  New-Volume -DiskNumber <n> …');
  });
  cmd(['Get-Volume'], 't.s.volume', (a, c0) => {
    const c = target(a, c0); if (!c) return; const s = S.srv(c.id);
    table(['DriveLetter', 'FriendlyName', 'FileSystemType', 'DriveType', 'HealthStatus', 'SizeRemaining', 'Size'], Object.keys(s.vols).sort().map(l => [l, s.vols[l].label, s.vols[l].fs, 'Fixed', 'Healthy', K.gb(K.free(s.vols[l])), K.gb(s.vols[l].size)]));
    Object.keys(s.vols).forEach(l => { if (S.srvLow(s.vols[l])) dim(`# ${l}: has under 10% free. Is there unallocated space behind it?  Get-PartitionSupportedSize -DriveLetter ${l}`); });
  });
  cmd(['Get-Partition'], 't.s.volume', (a, c0) => {
    const c = target(a, c0); if (!c) return; const s = S.srv(c.id), rows = [];
    s.disks.forEach(d => { let n = 1; d.parts.forEach(p => rows.push([d.n, n++, p.vol || '', p.vol ? K.gb(s.vols[p.vol].size) : K.gb(p.size), p.kind === 'efi' ? 'System' : p.kind === 'rec' ? 'Recovery' : 'Basic'])); });
    table(['DiskNumber', 'PartitionNumber', 'DriveLetter', 'Size', 'Type'], rows);
  });
  cmd(['Get-PartitionSupportedSize'], 't.s.volume', (a, c0) => {
    const c = target(a, c0); if (!c) return; const s = S.srv(c.id), l = String(a.n.driveletter || a.pos[0] || '').toUpperCase().replace(':', ''), v = s.vols[l];
    if (!v) return fail(c0, `No MSFT_Partition objects found with property 'DriveLetter' equal to '${l}'.`);
    table(['SizeMin', 'SizeMax'], [[K.gb(v.used + 0.5), K.gb(v.size + K.unalloc(s, s.disks[v.disk]))]]);
    dim(K.unalloc(s, s.disks[v.disk]) > 0.5 ? `# SizeMax is bigger than the volume (${K.gb(v.size)}): there is unallocated space to extend into.  Resize-Partition -DriveLetter ${l} -Size ${Math.floor(v.size + K.unalloc(s, s.disks[v.disk]))}GB` : '# SizeMax equals the current size: the disk is fully used. The (virtual) disk itself must be enlarged first.');
  });
  cmd(['Resize-Partition'], 't.s.volume', (a, c0, tok) => {
    const c = target(a, c0); if (!c) return; const s = S.srv(c.id), l = String(a.n.driveletter || '').toUpperCase().replace(':', ''), v = s.vols[l];
    if (!v) return fail(c0, `No MSFT_Partition objects found with property 'DriveLetter' equal to '${l}'. Example:  Resize-Partition -DriveLetter D -Size 500GB`);
    const max = v.size + K.unalloc(s, s.disks[v.disk]), want = /sizemax/i.test(tok.join(' ')) || a.n.max || /^max$/i.test(String(a.n.size)) ? max : gbOf(a.n.size);
    if (!(want > 0)) return fail(c0, 'Supply the new total size, e.g.  -Size 500GB   (or  -Size max)');
    if (Math.abs(want - v.size) < 0.01) return fail(c0, 'The size of the partition is already the requested size.');
    const r = want > v.size ? S.srvAct.volExtend(c, l, want - v.size) : S.srvAct.volShrink(c, l, v.size - want);
    if (r) return fail(c0, r === 'There is not enough space available on the disk(s) to complete this operation.' || /no unallocated/.test(r) ? 'Not enough available capacity. Size Not Supported. ' + r : r);
    ok(); k.changed();
  });
  cmd(['Set-Disk'], 't.s.disk', (a, c0) => {
    const c = target(a, c0); if (!c) return; const n = +(a.n.number !== undefined ? a.n.number : a.pos[0]);
    if (!('isoffline' in a.n)) return fail(c0, 'Example:  Set-Disk 3 -IsOffline $false');
    const r = S.srvAct.diskOnline(c, n, isFalse(a.n.isoffline)); if (r) return fail(c0, r); ok(); k.changed();
  });
  cmd(['Initialize-Disk'], 't.s.disk', (a, c0) => {
    const c = target(a, c0); if (!c) return; const n = +(a.n.number !== undefined ? a.n.number : a.pos[0]);
    const r = S.srvAct.diskInit(c, n, /mbr/i.test(a.n.partitionstyle) ? 'MBR' : 'GPT'); if (r) return fail(c0, r); ok(); k.changed();
  });
  cmd(['New-Volume'], 't.s.volume', (a, c0) => {
    const c = target(a, c0); if (!c) return; const s = S.srv(c.id), n = +a.n.disknumber, d = s.disks[n];
    if (!d) return fail(c0, 'Example:  New-Volume -DiskNumber 3 -FriendlyName Archive -FileSystem NTFS -DriveLetter F');
    const letter = String(a.n.driveletter || K.letters(s)[0]).toUpperCase().replace(':', ''), size = a.n.size ? gbOf(a.n.size) : K.unalloc(s, d);
    const r = S.srvAct.volNew(c, n, size, letter, typeof a.n.friendlyname === 'string' ? a.n.friendlyname : 'New Volume', /refs/i.test(a.n.filesystem) ? 'ReFS' : 'NTFS'); if (r) return fail(c0, r);
    const v = S.srv(c.id).vols[letter]; table(['DriveLetter', 'FriendlyName', 'FileSystemType', 'HealthStatus', 'SizeRemaining', 'Size'], [[letter, v.label, v.fs, 'Healthy', K.gb(K.free(v)), K.gb(v.size)]]); k.changed();
  });
  cmd(['vssadmin'], 't.s.vss', (a, c0, tok) => {
    const c = target(a, c0); if (!c) return; const s = S.srv(c.id), line = tok.slice(1).join(' ').toLowerCase();
    out('vssadmin 1.1 - Volume Shadow Copy Service administrative command-line tool'); out('(C) Copyright 2001-2013 Microsoft Corp.'); out('');
    const withShadow = Object.keys(s.vols).filter(l => s.vols[l].shadow);
    if (/^list (shadowstorage|shadows)/.test(line)) {
      if (!withShadow.length) return out('No items found that satisfy the query.');
      withShadow.forEach(l => { const sh = s.vols[l].shadow; out(`Shadow Copy Storage association`); out(`   For volume: (${l}:)`); out(`   Shadow Copy Storage volume: (${l}:)`); out(`   Used Shadow Copy Storage space: ${K.gb(sh.used)} (${Math.round(sh.used / s.vols[l].size * 100)}%)`); out(`   Maximum Shadow Copy Storage space: ${K.gb(sh.max)} (${Math.round(sh.max / s.vols[l].size * 100)}%)`); out(''); });
      return;
    }
    const m = /^delete shadows \/for=([a-z]):?\s*(\/oldest|\/all)?/.exec(line);
    if (m) { const l = m[1].toUpperCase(), r = S.srvAct.volClean(c, l, 'shadow'); if (r) return out(s.vols[l] ? 'No items found that satisfy the query.' : 'Error: Invalid option value.'); out(`Successfully deleted the shadow copies on ${l}:.`); k.changed(); return; }
    out('---- Commands Supported ----'); out(''); out('List ShadowStorage    - List volume shadow copy storage associations'); out('Delete Shadows        - Delete volume shadow copies     e.g.  vssadmin delete shadows /for=D: /oldest');
  });

  // ===========================================================================
  // SHARES
  // ===========================================================================
  const sharesOf = c => S.srv(c.id).shares.concat(K.adminShares(c));
  cmd(['Get-SmbShare'], 't.s.share', (a, c0) => {
    const c = target(a, c0); if (!c) return; const n = a.n.name || a.pos[0], rows = sharesOf(c).filter(x => !n || x.name.toLowerCase() === String(n).toLowerCase());
    if (!rows.length) return fail(c0, `No MSFT_SMBShare objects found with property 'Name' equal to '${n}'.`);
    table(['Name', 'ScopeName', 'Path', 'Description'], rows.sort((p, q) => p.name.localeCompare(q.name)).map(x => [x.name, '*', x.path || '', x.desc || '']));
  });
  cmd(['Get-SmbShareAccess'], 't.s.share', (a, c0) => {
    const c = target(a, c0); if (!c) return; const n = String(a.n.name || a.pos[0] || ''), x = sharesOf(c).find(v => v.name.toLowerCase() === n.toLowerCase());
    if (!x) return fail(c0, `No MSFT_SMBShare objects found with property 'Name' equal to '${n}'.`);
    table(['Name', 'ScopeName', 'AccountName', 'AccessControlType', 'AccessRight'], (x.perms || [[K.ADMINS, 'F']]).map(p => [x.name, '*', K.who(p[0]), 'Allow', { F: 'Full', C: 'Change', R: 'Read' }[p[1]] || p[1]]));
    dim('# These are the SHARE permissions only. Who really gets in is decided by the NTFS permissions on the folder (Properties › Security, or icacls).');
  });
  cmd(['New-SmbShare'], 't.s.share', (a, c0) => {
    const c = target(a, c0, { has: 'FS-FileServer', why: 'The File Server role service' }); if (!c) return;
    if (typeof a.n.name !== 'string' || typeof a.n.path !== 'string') return fail(c0, 'Example:  New-SmbShare -Name Projects -Path D:\\Shares\\Projects -FullAccess Everyone');
    const g = ['fullaccess', 'changeaccess', 'readaccess'].map(key => typeof a.n[key] === 'string' ? [a.n[key], key[0].toUpperCase()] : null).filter(Boolean), acl = [];
    for (const p of g) { if (/^everyone$/i.test(p[0])) continue; const grp = S.findGroup(p[0].replace(/^.*\\/, '')); if (!grp) return fail(c0, `No mapping between account names and security IDs was done. ('${p[0]}' is not a group in the domain.)`); acl.push([grp.id, p[1] === 'R' ? 'R' : p[1] === 'C' ? 'M' : 'F']); }
    const r = S.srvAct.shareAdd(c, { name: a.n.name, path: a.n.path, desc: typeof a.n.description === 'string' ? a.n.description : '', abe: false, acl: acl.length ? acl : [['g-all', 'R']] }); if (r) return fail(c0, r);
    table(['Name', 'ScopeName', 'Path', 'Description'], [[a.n.name, '*', a.n.path, typeof a.n.description === 'string' ? a.n.description : '']]); k.changed();
  });
  cmd(['Remove-SmbShare'], 't.s.share', (a, c0) => {
    const c = target(a, c0); if (!c) return; const n = String(a.n.name || a.pos[0] || ''), x = S.srv(c.id).shares.find(v => v.name.toLowerCase() === n.toLowerCase());
    if (!x) return fail(c0, `No MSFT_SMBShare objects found with property 'Name' equal to '${n}'.`);
    const r = S.srvAct.shareDel(c, x.name); if (r) return fail(c0, r); ok(); k.changed();
  });

  // ===========================================================================
  // BACKUP
  // ===========================================================================
  cmd(['wbadmin'], 't.s.backup', (a, c0, tok) => {
    const c = target(a, c0); if (!c) return; const s = S.srv(c.id), line = tok.slice(1).join(' ').toLowerCase();
    out('wbadmin 1.0 - Backup command-line tool'); out('(C) Copyright Microsoft Corporation. All rights reserved.'); out('');
    if (!s.inst['Windows-Server-Backup'] || !s.bak) { err('ERROR - The Windows Server Backup feature is not installed on this computer.'); return dim('# Install-WindowsFeature Windows-Server-Backup'); }
    if (/^get versions/.test(line)) { const good = s.bak.runs.filter(r => r.ok); if (!good.length) return out('There are no backups on this computer.'); good.forEach(r => { out('Backup time: ' + date(r.at)); out('Backup target: ' + (/^[A-Z]:$/.test(s.bak.sched.target) ? '1394/USB Disk labeled Backup(' + s.bak.sched.target + ')' : 'Network Share labeled ' + s.bak.sched.target)); out('Version identifier: ' + new Date(r.at).toISOString().slice(0, 16).replace('T', '-').replace(/-(\d\d)-(\d\d)-/, '/$1/$2-').replace(/^(\d{4})\/(\d\d)\/(\d\d)/, '$2/$3/$1')); out('Can recover: Volume(s), File(s), Application(s), Bare Metal Recovery, System State'); out(''); }); const last = s.bak.runs[0]; if (last && !last.ok) dim('# Note: the most recent backup run FAILED and is therefore not in this list:  wbadmin get status'); return; }
    if (/^get status/.test(line)) { const r = s.bak.runs[0]; if (!r) return out('No backup has run on this computer.'); out('The last backup operation ' + (r.ok ? 'completed successfully' : 'FAILED') + ' at ' + date(r.at) + '.'); if (!r.ok) { err('Error: ' + r.err); dim('# Free space on the backup destination (wbadmin delete backup -keepVersions:3) or fix the destination, then:  wbadmin start backup'); } return; }
    if (/^start backup/.test(line)) { out('Retrieving volume information...'); out(`This will back up ${s.bak.sched.items.join(', ')} to ${s.bak.sched.target}.`); out('The backup operation is starting.'); out('Creating a shadow copy of the volumes specified for backup...'); const r = S.srvAct.backupNow(c); if (r) { err('The backup operation stopped before completing.'); err('Detailed error: ' + r); } else { out('The backup operation successfully completed.'); out('Summary of the backup operation:'); out('------------------'); out('The backup of volume(s) completed successfully.'); } k.changed(); return; }
    const m = /^delete backup\s+-?\/?keepversions:(\d+)/.exec(line);
    if (m) { const r = S.srvAct.backupPrune(c, +m[1]); if (r) return err('ERROR - ' + r); out(`Enumerating the backups...`); out(`Deleting the older backups and keeping the newest ${m[1]}.`); out('The delete backup operation completed.'); k.changed(); return; }
    out('---- Commands Supported ----'); out(''); out('GET VERSIONS          -- Lists the backups you can recover from'); out('GET STATUS            -- Reports the result of the last backup'); out('START BACKUP          -- Runs a one-time backup with the scheduled settings'); out('DELETE BACKUP         -- Deletes old backups       e.g.  wbadmin delete backup -keepVersions:3');
  });

  // ===========================================================================
  // PRINT SERVER
  // ===========================================================================
  const prOpt = { has: 'Print-Server', why: 'The Print Server role service' };
  cmd(['Get-Printer'], 't.s.print', (a, c0) => {
    const c = target(a, c0, prOpt); if (!c) return; const s = S.srv(c.id);
    table(['Name', 'ComputerName', 'Type', 'DriverName', 'PortName', 'Shared', 'JobCount', 'PrinterStatus'], (s.printers || []).map(p => [p.name, c.name, 'Local', p.driver, p.port, p.shared ? 'True' : 'False', p.jobs.length, p.paused ? 'Paused' : p.jobs.some(j => j.err) ? 'Error' : 'Normal']));
  });
  const printer = (c, a, c0) => { const n = String(a.n.printername || a.n.name || a.pos[0] || ''), p = (S.srv(c.id).printers || []).find(x => x.name.toLowerCase() === n.toLowerCase()); if (!p) fail(c0, `No MSFT_Printer objects found with property 'Name' equal to '${n}'. Example:  ${c0} -PrinterName Floor1-Mono`); return p; };
  cmd(['Get-PrintJob'], 't.s.print', (a, c0) => {
    const c = target(a, c0, prOpt); if (!c) return; const p = printer(c, a, c0); if (!p) return;
    if (!p.jobs.length) return dim('# (the queue is empty)');
    const blocked = p.jobs[0] && p.jobs[0].err;
    table(['Id', 'ComputerName', 'PrinterName', 'DocumentName', 'UserName', 'TotalPages', 'JobStatus'], p.jobs.map((j, i) => [j.id, c.name, p.name, j.doc, j.owner, j.pages || 1, j.err ? 'Error, Printing' : i === 0 && !p.paused ? 'Printing' : blocked || p.paused ? 'Normal (waiting)' : 'Spooling']));
    if (blocked) dim(`# Job ${p.jobs[0].id} is in Error at the head of the queue and blocks the rest:  Remove-PrintJob -PrinterName ${p.name} -ID ${p.jobs[0].id}`);
  });
  cmd(['Remove-PrintJob'], 't.s.print', (a, c0) => {
    const c = target(a, c0, prOpt); if (!c) return; const p = printer(c, a, c0); if (!p) return; const id = +a.n.id;
    if (!p.jobs.some(j => j.id === id)) return fail(c0, `The specified job was not found. Example:  Remove-PrintJob -PrinterName ${p.name} -ID ${p.jobs[0] ? p.jobs[0].id : 1}`);
    S.srvAct.jobCancel(c, p.name, id); ok(); k.changed();
  });

  // ===========================================================================
  // WEB SERVER (IIS)
  // ===========================================================================
  const webOpt = { has: 'Web-Server', why: 'The Web Server (IIS) role' };
  cmd(['Get-Website', 'Get-IISSite'], 't.s.web', (a, c0) => {
    const c = target(a, c0, webOpt); if (!c) return; const i = S.srv(c.id).iis; if (!i) return dim('# (no sites)');
    table(['Name', 'ID', 'State', 'Physical Path', 'Bindings'], i.sites.map(x => [x.name, x.id, x.state, x.path, x.bind.map(b => `${b[0]} ${b[1]}:${b[2]}:${b[3]}`).join('; ')]));
  });
  cmd(['Get-IISAppPool', 'Get-WebAppPoolState'], 't.s.web', (a, c0) => {
    const c = target(a, c0, webOpt); if (!c) return; const i = S.srv(c.id).iis, n = a.n.name || a.pos[0], rows = (i ? i.pools : []).filter(p => !n || p.name.toLowerCase() === String(n).toLowerCase());
    if (!rows.length) return fail(c0, `The application pool '${n}' does not exist.`);
    table(['Name', 'Status', 'CLR Ver', 'Pipeline Mode', 'Start Mode'], rows.map(p => [p.name, p.state, p.clr, p.mode, 'OnDemand']));
    rows.forEach(p => { if (p.state === 'Stopped' && i.sites.some(x => x.pool === p.name && x.state === 'Started')) dim(`# ${p.name} is stopped while its site is started: visitors get "503 Service Unavailable".  Start-WebAppPool ${p.name}`); });
  });
  const webSet = (kind, on) => (a, c0) => {
    const c = target(a, c0, webOpt); if (!c) return; const n = String(a.n.name || a.pos[0] || ''), i = S.srv(c.id).iis, list = i ? (kind === 'site' ? i.sites : i.pools) : [], x = list.find(v => v.name.toLowerCase() === n.toLowerCase());
    if (!x) return fail(c0, `Cannot find ${kind === 'site' ? 'the web site' : 'the application pool'} '${n}'. Example:  ${c0} Intranet`);
    const r = kind === 'site' ? S.srvAct.siteState(c, x.name, on) : S.srvAct.poolState(c, x.name, on); if (r) return fail(c0, r); ok(); k.changed();
  };
  cmd(['Start-Website'], 't.s.web', webSet('site', true)); cmd(['Stop-Website'], 't.s.web', webSet('site', false));
  cmd(['Start-WebAppPool'], 't.s.web', webSet('pool', true)); cmd(['Stop-WebAppPool'], 't.s.web', webSet('pool', false));
  cmd(['Restart-WebAppPool'], 't.s.web', webSet('pool', true));
  cmd(['iisreset'], 't.s.web', (a, c0) => {
    const c = target(a, c0, webOpt); if (!c) return;
    out(''); out('Attempting stop...'); out('Internet services successfully stopped'); out('Attempting start...');
    ['WAS', 'W3SVC'].forEach(n => S.svc.set(c, n, { state: 'Running' })); const i = S.srv(c.id).iis; if (i) i.pools.forEach(p => { p.state = 'Started'; });
    out('Internet services successfully restarted');
    S.did(`Restarted IIS on ${c.name} (iisreset)`, '<p><code>iisreset</code> stops and starts the whole web server: every site and every application pool on it. It fixes a hung site quickly — and interrupts <b>every</b> site on the server for a few seconds while doing so.</p><p>Restarting only the one application pool is the gentler habit.</p>');
    S.commit(); k.changed();
  });
  cmd(['Invoke-WebRequest', 'iwr', 'curl', 'wget'], 't.s.curl', (a, c0) => {
    const u = String(a.n.uri || a.pos[0] || ''); if (!u) return fail(c0, 'Example:  Invoke-WebRequest http://intranet');
    const host = u.replace(/^https?:\/\//i, '').split(/[/:]/)[0].toLowerCase(), r = k.resolve(host);
    if (!r) return fail(c0, `The remote name could not be resolved: '${host}'`);
    const web = S.obj('c-web01'), isIntra = r.ip === web.ip || /^intranet/.test(host);
    if (!k.reachable(r.ip)) return fail(c0, 'Unable to connect to the remote server');
    if (isIntra) {
      const st = S.webState(), fw = !S.fwAllows || S.fwAllows(web, /^https/i.test(u) ? 443 : 80, 'TCP');
      if (st === 'down' || !fw) { fail(c0, 'Unable to connect to the remote server'); return dim(`# ${web.name} answers ping, but nothing is listening on the web port: the site or the web service (W3SVC) is stopped, or the firewall blocks it.`); }
      if (st === '503') { fail(c0, 'The remote server returned an error: (503) Server Unavailable.'); out(''); out('Service Unavailable'); out('HTTP Error 503. The service is unavailable.'); return dim(`# 503 from IIS almost always means the site's application pool is stopped. On ${web.name}:  Get-IISAppPool`); }
      out(''); kv([['StatusCode', '200'], ['StatusDescription', 'OK'], ['Content', '<!DOCTYPE html><html><head><title>Brightwave Intranet</title>…'], ['RawContentLength', '18342'], ['Headers', '{[Server, Microsoft-IIS/10.0], [X-Powered-By, ASP.NET]}']]); out(''); return;
    }
    out(''); kv([['StatusCode', '200'], ['StatusDescription', 'OK'], ['RawContentLength', String(4000 + host.length * 311)]]); out('');
  });

  // ===========================================================================
  // DOMAIN HEALTH
  // ===========================================================================
  const needDomain = c0 => { const c = H(); if (c.id === S.MYPC || S.isServer(c)) return true; err(`${c0} : The term '${c0}' is not recognized as the name of a cmdlet, function, script file, or operable program.`); dim(`# The domain administration tools are on your IT workstation and on the servers, not on ${c.name}.`); return false; };
  const facts = () => S.adFacts ? S.adFacts() : { forest: dom, domain: dom, netbios: S.NETBIOS, fflMode: 'Windows2016Forest', dflMode: 'Windows2016Domain', fsmo: { schema: 'c-dc01', naming: 'c-dc01', pdc: 'c-dc01', rid: 'c-dc01', infra: 'c-dc01' }, upn: [], recycleBin: false };
  const dcs = () => S.all('computer').filter(c => c.parent === 'dc');
  const fq = id => { const c = typeof id === 'string' ? S.obj(id) || S.findComputer(id) : id; return (c ? c.name : String(id)) + '.' + dom; };
  const dn = 'DC=' + dom.split('.').join(',DC=');
  cmd(['Get-ADDomain'], 't.s.addomain', (a, c0) => {
    if (!needDomain(c0)) return; const f = facts();
    out(''); kv([['DistinguishedName', dn], ['DNSRoot', dom], ['DomainMode', f.dflMode], ['Forest', f.forest], ['InfrastructureMaster', fq(f.fsmo.infra)], ['Name', dom.split('.')[0]], ['NetBIOSName', f.netbios], ['PDCEmulator', fq(f.fsmo.pdc)], ['RIDMaster', fq(f.fsmo.rid)], ['ReplicaDirectoryServers', '{' + dcs().map(fq).join(', ') + '}'], ['UsersContainer', 'CN=Users,' + dn], ['ComputersContainer', 'CN=Computers,' + dn]]); out('');
  });
  cmd(['Get-ADForest'], 't.s.addomain', (a, c0) => {
    if (!needDomain(c0)) return; const f = facts();
    out(''); kv([['Name', f.forest], ['ForestMode', f.fflMode], ['RootDomain', f.forest], ['Domains', '{' + dom + '}'], ['DomainNamingMaster', fq(f.fsmo.naming)], ['SchemaMaster', fq(f.fsmo.schema)], ['GlobalCatalogs', '{' + dcs().map(fq).join(', ') + '}'], ['Sites', '{' + (S.adRepl ? [...new Set(S.adRepl().dcs.map(d => d.site))].join(', ') : 'Default-First-Site-Name') + '}'], ['UPNSuffixes', '{' + (f.upn || []).join(', ') + '}']]); out('');
  });
  cmd(['Get-ADDomainController'], 't.s.addomain', (a, c0) => {
    if (!needDomain(c0)) return; const f = facts(), rp = S.adRepl ? S.adRepl().dcs : [];
    table(['Name', 'IPv4Address', 'Site', 'IsGlobalCatalog', 'OperatingSystem', 'Reachable', 'OperationMasterRoles'], dcs().map(c => { const r = rp.find(x => x.id === c.id) || {}, roles = Object.keys(f.fsmo).filter(key => f.fsmo[key] === c.id || f.fsmo[key] === c.name).length; return [c.name, c.ip, r.site || 'Default-First-Site-Name', r.gc === false ? 'False' : 'True', c.os, c.online ? 'True' : 'False', roles ? roles + ' of 5' : '{}']; }));
  });
  cmd(['netdom'], 't.s.fsmo', (a, c0, tok) => {
    if (!needDomain(c0)) return; if (!/^query fsmo$/i.test(tok.slice(1).join(' '))) return out('The syntax of this command is:  NETDOM QUERY FSMO');
    const f = facts();
    [['Schema master', f.fsmo.schema], ['Domain naming master', f.fsmo.naming], ['PDC', f.fsmo.pdc], ['RID pool manager', f.fsmo.rid], ['Infrastructure master', f.fsmo.infra]].forEach(r => out(pad(r[0], 28) + fq(r[1])));
    out('The command completed successfully.');
  });
  cmd(['repadmin'], 't.s.repl', (a, c0, tok) => {
    if (!needDomain(c0)) return; const sub = (tok[1] || '').toLowerCase(), rp = S.adRepl ? S.adRepl().dcs : dcs().map(c => ({ id: c.id, name: c.name, site: 'Default-First-Site-Name', lastOk: new Date(Date.now() - 6 * 60000).toISOString(), fails: 0 }));
    const age = d => { const c = S.obj(d.id); if (!c.online) return '>60 days'; const m = Math.max(1, Math.round((Date.now() - new Date(d.lastOk || Date.now()).getTime()) / 60000)); return m < 60 ? String(m).padStart(2, '0') + 'm:' + String((m * 7) % 60).padStart(2, '0') + 's' : Math.floor(m / 60) + 'h:' + String(m % 60).padStart(2, '0') + 'm'; };
    if (sub === '/replsummary') {
      out('Replication Summary Start Time: ' + new Date().toISOString().slice(0, 19).replace('T', ' ')); out(''); out('Beginning data collection for replication summary, this may take awhile:'); out('  ' + '.'.repeat(rp.length * 3)); out('');
      ['Source DSA', 'Destination DSA'].forEach(hd => { out(''); out(pad(hd, 20) + pad('largest delta', 16) + pad('fails/total', 13) + pad('%%', 5) + 'error'); rp.forEach(d => { const c = S.obj(d.id), bad = !c.online || d.fails; out(' ' + pad(d.name, 19) + pad(age(d), 16) + pad((bad ? Math.max(1, d.fails) : 0) + ' /  5', 13) + pad(bad ? '20' : '0', 5) + (bad ? '(1722) The RPC server is unavailable.' : '')); }); });
      out(''); if (rp.some(d => !S.obj(d.id).online || d.fails)) dim('# fails > 0 = that domain controller is not replicating. Is it switched on and reachable? Changes made on one DC are not reaching the other.'); else dim('# 0 fails and a delta of minutes = replication is healthy.');
      return;
    }
    if (sub === '/showrepl') {
      const me = S.isServer(H()) && H().parent === 'dc' ? H() : S.obj('c-dc01'), other = dcs().filter(c => c.id !== me.id);
      out(''); out((rp.find(d => d.id === me.id) || {}).site + '\\' + me.name); out('DSA Options: IS_GC'); out('Site Options: (none)'); out(''); out('==== INBOUND NEIGHBORS ======================================'); out('');
      [dn, 'CN=Configuration,' + dn, 'CN=Schema,CN=Configuration,' + dn, 'DC=DomainDnsZones,' + dn, 'DC=ForestDnsZones,' + dn].forEach(nc => { out(nc); other.forEach(o => { const d = rp.find(x => x.id === o.id) || {}; out(`    ${d.site || 'Default-First-Site-Name'}\\${o.name} via RPC`); out(o.online && !d.fails ? `        Last attempt @ ${date(d.lastOk || new Date().toISOString())} was successful.` : `        Last attempt @ ${date(new Date().toISOString())} failed, result 1722 (0x6ba): The RPC server is unavailable.`); }); out(''); });
      return;
    }
    if (sub === '/syncall') { out('CALLBACK MESSAGE: The following replication is in progress:'); dcs().forEach(c => out('    To  : ' + fq(c))); out('CALLBACK MESSAGE: SyncAll Finished.'); out(dcs().every(c => c.online) ? 'SyncAll terminated with no errors.' : 'SyncAll reported the following errors: Error contacting server (network error): 1722 The RPC server is unavailable.'); return; }
    out('Usage:  repadmin /replsummary    repadmin /showrepl    repadmin /syncall');
  });
  cmd(['dcdiag'], 't.s.dcdiag', (a, c0) => {
    if (!needDomain(c0)) return; const me = S.isServer(H()) && H().parent === 'dc' ? H() : S.obj('c-dc01'), site = S.adRepl ? (S.adRepl().dcs.find(d => d.id === me.id) || {}).site : 'Default-First-Site-Name';
    const tests = [['Connectivity', me.online], ['Advertising', S.svc.state(me, 'Netlogon') === 'Running'], ['FrsEvent', true], ['DFSREvent', S.svc.state(me, 'DFSR') !== 'Stopped'], ['SysVolCheck', true], ['KccEvent', true], ['KnowsOfRoleHolders', true], ['MachineAccount', true], ['NCSecDesc', true], ['NetLogons', S.svc.state(me, 'Netlogon') === 'Running'], ['ObjectsReplicated', true], ['Replications', dcs().every(c => c.online)], ['RidManager', true], ['Services', S.svc.list(me).every(v => !/^Automatic/.test(v.t) || S.svc.state(me, v.n) !== 'Stopped' || (S.pcx(me.id).svc[v.n] || {}).start)], ['SystemLog', !S.srvEvents(me).some(e => e.lvl === 'Error')], ['VerifyReferences', true]];
    out(''); out('Directory Server Diagnosis'); out(''); out('Performing initial setup:'); out('   Trying to find home server...'); out('   Home Server = ' + me.name); out('   * Identified AD Forest.'); out('   Done gathering initial info.'); out(''); out('Doing primary tests'); out(''); out(`   Testing server: ${site}\\${me.name}`);
    tests.forEach(t => { out('      Starting test: ' + t[0]); out(`         ......................... ${me.name} ${t[1] ? 'passed' : 'failed'} test ${t[0]}`, t[1] ? '' : 'err'); });
    out(''); out(`   Running enterprise tests on : ${dom}`); out(`         ......................... ${dom} passed test LocatorCheck`); out(`         ......................... ${dom} passed test Intersite`); out('');
    dim(tests.every(t => t[1]) ? '# Every test passed: this domain controller is healthy.' : '# Read only the "failed" lines. Each names the area to look at (Services → services.msc, Replications → repadmin /replsummary, SystemLog → Event Viewer).');
  });
  cmd(['w32tm'], 't.s.time', (a, c0, tok) => {
    const c = H(), line = tok.slice(1).join(' ').toLowerCase(), pdc = S.obj(facts().fsmo.pdc) || S.findComputer(String(facts().fsmo.pdc)) || S.obj('c-dc01'), isPdc = c.id === pdc.id, src = isPdc ? 'time.windows.com,0x9' : (c.parent === 'dc' ? pdc.name : 'BW-DC01') + '.' + dom;
    if (S.svc.state(c, 'W32Time') !== 'Running') return err('The following error occurred: The service has not been started. (0x80070426)');
    if (/^\/query \/source/.test(line)) return out(src);
    if (/^\/query \/status/.test(line)) { kv([['Leap Indicator', '0(no warning)'], ['Stratum', isPdc ? '3 (secondary reference - syncd by (S)NTP)' : c.parent === 'dc' ? '4 (secondary reference - syncd by (S)NTP)' : '5 (secondary reference - syncd by (S)NTP)'], ['Precision', '-23 (119.209ns per tick)'], ['Root Delay', '0.0312500s'], ['Root Dispersion', '0.0425781s'], ['ReferenceId', '0x0A0A000A (source IP:  ' + (isPdc ? '51.105.208.173' : pdc.ip) + ')'], ['Last Successful Sync Time', date(new Date(Date.now() - 23 * 60000).toISOString())], ['Source', src], ['Poll Interval', '10 (1024s)']]); return; }
    if (/^\/resync/.test(line)) { out('Sending resync command to local computer'); return out('The command completed successfully.'); }
    if (/^\/monitor/.test(line)) { dcs().forEach(d => { out(`${fq(d)}${d.id === pdc.id ? ' *** PDC ***' : ''}[${d.ip}:123]:`); out(d.online ? '    ICMP: 0ms delay' : '    ICMP: error ERROR_TIMEOUT - no response in 1000ms'); if (d.online) { out('    NTP: +0.00' + (d.id === pdc.id ? '00000' : '14213') + 's offset from ' + fq(pdc)); out('        RefID: ' + (d.id === pdc.id ? 'time.windows.com [51.105.208.173]' : fq(pdc) + ' [' + pdc.ip + ']')); } }); return; }
    out('Usage:  w32tm /query /status    w32tm /query /source    w32tm /resync    w32tm /monitor');
  });

  // ===========================================================================
  // THE SERVER ITSELF
  // ===========================================================================
  cmd(['systeminfo'], 't.s.sysinfo', (a, c0) => {
    const c = H(), srv = S.isServer(c), f = srv ? S.srvFact(c) : null, s = srv ? S.srv(c.id) : null;
    out(''); kv([['Host Name', c.name], ['OS Name', 'Microsoft ' + c.os], ['OS Version', srv ? f.ver + ' Build ' + String(f.build).split('.')[0] : '10.0.22631 N/A Build 22631'], ['OS Manufacturer', 'Microsoft Corporation'], ['OS Configuration', c.parent === 'dc' ? 'Primary Domain Controller' : srv ? 'Member Server' : 'Member Workstation'], ['Original Install Date', srv ? date(f.installed) : '3/14/2024, 9:12 AM'], ['System Boot Time', srv ? date(s.loc.boot) : date(new Date(Date.now() - 26 * 3600000).toISOString())], ['System Manufacturer', srv ? f.maker : 'Dell Inc.'], ['System Model', srv ? f.model : 'Latitude 5440'], ['System Type', 'x64-based PC'], ['Processor(s)', srv ? f.cpu + ' Processor(s) Installed. ' + f.cpuName : '1 Processor(s) Installed.'], ['Total Physical Memory', srv ? (f.ram * 1024).toLocaleString('en-US') + ' MB' : '16,150 MB'], ['Domain', dom], ['Logon Server', '\\\\BW-DC01'], ['Hotfix(s)', '3 Hotfix(s) Installed.']]); out('');
  });
  cmd(['Get-HotFix'], 't.s.hotfix', (a, c0) => {
    const c = target(a, c0); if (!c) return; const s = S.srv(c.id), last = new Date(s.loc.lastUpd), d = n => new Date(last.getTime() - n * 86400000).toLocaleDateString('en-US');
    table(['Source', 'Description', 'HotFixID', 'InstalledBy', 'InstalledOn'], [[c.name, 'Security Update', 'KB5044281', 'NT AUTHORITY\\SYSTEM', d(0)], [c.name, 'Update', 'KB5043167', 'NT AUTHORITY\\SYSTEM', d(0)], [c.name, 'Security Update', 'KB5042881', 'NT AUTHORITY\\SYSTEM', d(28)]]);
    if (S.pcx(c.id).updates === 'due') dim('# Updates are waiting on this server. They are installed in the monthly maintenance window, followed by a restart.');
  });
  cmd(['Get-WinEvent', 'Get-EventLog'], 't.s.events', (a, c0) => {
    const c = target(a, c0); if (!c) return; const ev = S.srvEvents(c), log = typeof (a.n.logname) === 'string' ? a.n.logname.toLowerCase() : '';
    const rows = ev.filter(e => !log || e.log.toLowerCase() === log).map(e => [date(new Date().toISOString()), e.id, e.lvl, e.src, e.text.length > 78 ? e.text.slice(0, 77) + '…' : e.text]);
    if (!rows.length) return dim(`# No Critical, Error or Warning events on ${c.name}${log ? ' in the ' + a.n.logname + ' log' : ''}. (Information events are left out here; Event Viewer shows everything.)`);
    out(''); out('   ProviderName: (several)'); table(['TimeCreated', 'Id', 'LevelDisplayName', 'Source', 'Message'], rows);
  });
  cmd(['Test-WSMan'], 't.s.wsman', (a, c0) => {
    const n = a.n.computername || a.pos[0]; if (typeof n !== 'string') { out(''); kv([['wsmid', 'http://schemas.dmtf.org/wbem/wsman/identity/1/wsmanidentity.xsd'], ['ProductVendor', 'Microsoft Corporation'], ['ProductVersion', 'OS: 0.0.0 SP: 0.0 Stack: 3.0']]); return out(''); }
    const c = S.findComputer(n.replace('.' + dom, '')), s = c && S.isServer(c) && S.srv(c.id);
    if (!c || H().issues.dhcp || !c.online || c.issues.dhcp || (s && !s.loc.rmgmt) || (S.fwAllows && s && !S.fwAllows(c, 5985, 'TCP'))) { fail(c0, `<f:WSManFault Code="2150859046"><f:Message>WinRM cannot complete the operation. Verify that the specified computer name is valid, that the computer is accessible over the network, and that a firewall exception for the WinRM service is enabled and allows access from this computer.</f:Message></f:WSManFault>`); return dim(c && c.online ? `# ${c.name} is on, but remote management does not answer: it is disabled on the server or blocked by its firewall. Sign in with Remote Desktop and check Server Manager › Local Server › Remote management.` : '# The computer does not answer at all. Is it switched on?'); }
    out(''); kv([['wsmid', 'http://schemas.dmtf.org/wbem/wsman/identity/1/wsmanidentity.xsd'], ['ProtocolVersion', 'http://schemas.dmtf.org/wbem/wsman/1/wsman.xsd'], ['ProductVendor', 'Microsoft Corporation'], ['ProductVersion', 'OS: 0.0.0 SP: 0.0 Stack: 3.0']]); out('');
  });
  cmd(['Get-NetFirewallProfile'], 't.s.fw', (a, c0) => {
    const c = H(), fw = ((S.state.ext.cpl || {})[c.id] || {}).fw || { domain: true, private: true, public: true };
    table(['Name', 'Enabled', 'DefaultInboundAction', 'DefaultOutboundAction'], [['Domain', fw.domain], ['Private', fw.private], ['Public', fw.public]].map(r => [r[0], r[1] ? 'True' : 'False', 'Block', 'Allow']));
    if (!fw.domain) dim('# The Domain profile is OFF: this computer accepts every incoming connection from the office network. Turn it back on (wf.msc).');
  });
  cmd(['quser', 'query'], 't.s.sessions', (a, c0, tok) => {
    if (c0.toLowerCase() === 'query' && !/^(user|session)$/i.test(tok[1] || '')) return out('QUERY { PROCESS | SESSION | TERMSERVER | USER }');
    const c = H(), rd = S.rdpSession && S.rdpSession(), mine = rd && rd.id === c.id && !T.remote;
    if (!S.isServer(c)) { const u = S.obj(c.user); return table(['USERNAME', 'SESSIONNAME', 'ID', 'STATE', 'IDLE TIME', 'LOGON TIME'], [[(c.id === S.MYPC ? '>' : ' ') + (u ? u.sam : 'amorgan'), 'console', 1, 'Active', 'none', date(new Date(Date.now() - 3 * 3600000).toISOString())]]); }
    const rows = []; if (mine) rows.push(['>amorgan', 'rdp-tcp#0', 2, 'Active', '.', date(new Date().toISOString())]);
    if (c.id === 'c-fs01') rows.push([' svc-backup', '', 3, 'Disc', '2+04:11', date(new Date(Date.now() - 52 * 3600000).toISOString())]);
    if (!rows.length) return out('No User exists for *');
    table(['USERNAME', 'SESSIONNAME', 'ID', 'STATE', 'IDLE TIME', 'LOGON TIME'], rows);
    if (rows.some(r => r[3] === 'Disc')) dim('# "Disc" = someone disconnected without signing out. Their session still holds memory and open files. Only two admin sessions fit on a server.');
  });
  function lostIfSelf(c) {
    const rd = S.rdpSession && S.rdpSession();
    if (T.remote === c.id) { T.remote = null; dim(`# The remote session to ${c.name} closed: the server restarted.`); }
    if (rd && rd.id === c.id && S.smKit) { dim(`# Your Remote Desktop session to ${c.name} ended: the server restarted. Connect again in a minute.`); setTimeout(() => S.smKit.rdEnd('restart'), 50); }
  }
  function restart(c, c0, forced) {
    if (!S.isServer(c)) { dim(`# ${c.name} is restarting…`); const p = S.pcx(c.id); p.restart = false; if (S.sysOnRestart) S.sysOnRestart(c); S.did(`Restarted ${c.name}`, '<p>A restart clears hung programs and finishes waiting updates. On a user\'s PC, always ask first: unsaved work is lost.</p>'); return k.changed(); }
    const users = c.id === 'c-fs01' || c.parent === 'dc';
    if (!forced && users && c.id !== H().id) { fail(c0, `Failed to restart the computer ${c.name} with the following error message: The system shutdown cannot be initiated because there are other users logged on to the computer.`); return dim('# Windows protects you from restarting a server people are using. After checking that it is planned and announced, add -Force.'); }
    S.srvAct.restart(c); dim(`# ${c.name} is restarting. It will be back in a few minutes.`); lostIfSelf(c); k.changed();
  }
  cmd(['Restart-Computer'], 't.s.restart', (a, c0) => {
    const name = a.n.computername || a.pos[0];
    if (typeof name === 'string') { const c = S.findComputer(name.replace('.' + dom, '')); if (!c) return fail(c0, `Failed to restart the computer ${name}: The RPC server is unavailable.`); if (!c.online || c.issues.dhcp || H().issues.dhcp) return fail(c0, `Failed to restart the computer ${c.name} with the following error message: The RPC server is unavailable.`); return restart(c, c0, !!a.n.force); }
    if (H().id === S.MYPC) return dim('# That would restart YOUR workstation. The simulator leaves it running — aim the command at a computer:  Restart-Computer -ComputerName BW-WEB01 -Force');
    restart(H(), c0, true);
  });
  cmd(['shutdown'], 't.s.restart', (a, c0, tok) => {
    const line = tok.slice(1).join(' ').toLowerCase(), m = /\/m \\\\(\S+)/.exec(line), c = m ? S.findComputer(m[1]) : H();
    if (!/\/[rs]\b/.test(line)) return out('Usage: shutdown /r /t 0 [/m \\\\computer] [/d p:4:1] [/c "comment"]     (/r = restart, /s = shut down)');
    if (!c) return err(`${m[1]}: The network path was not found.(53)`);
    if (/\/s\b/.test(line) && S.isServer(c)) { err('The simulator refuses: a server that is shut down cannot be started again from your desk.'); return dim('# Somebody would have to go to the server room or use the host\'s console. Use /r to restart instead.'); }
    if (c.id === S.MYPC) return dim('# That would restart YOUR workstation. The simulator leaves it running.');
    restart(c, c0, true);
  });
  cmd(['sconfig'], 't.s.sconfig', (a, c0) => {
    const c = target(a, c0); if (!c) return; const s = S.srv(c.id), x = (S.state.ext.cpl || {})[c.id] || {};
    out(''); out('================================================================================'); out('                         Welcome to Windows Server 2022 Standard'); out('================================================================================'); out('');
    [['1) Domain/workgroup:', 'Domain: ' + dom], ['2) Computer name:', c.name], ['3) Add local administrator', ''], ['4) Remote management:', s.loc.rmgmt ? 'Enabled' : 'Disabled'], ['', ''], ['5) Update setting:', s.loc.wu === 'download' ? 'Download only' : s.loc.wu === 'auto' ? 'Automatic' : 'Manual'], ['6) Install updates', ''], ['7) Remote desktop:', x.rdp === false ? 'Disabled' : 'Enabled (' + (x.nla === false ? 'all clients' : 'more secure clients only') + ')'], ['', ''], ['8) Network settings', ''], ['9) Date and time', ''], ['10) Telemetry setting:', s.loc.feedback || 'Required'], ['11) Windows activation', ''], ['', ''], ['12) Log off user', ''], ['13) Restart server', ''], ['14) Shut down server', ''], ['15) Exit to command line (PowerShell)', '']].forEach(r => out(r[0] ? '    ' + pad(r[0], 38) + r[1] : ''));
    out(''); dim('# sconfig is the text menu of a server WITHOUT a desktop (Server Core). The simulator shows it for reading; change these settings in Server Manager › Local Server.');
  });
  cmd(['mstsc'], 't.s.mstsc', (a, c0, tok) => {
    const m = /\/v:(\S+)/i.exec(tok.slice(1).join(' '));
    if (T.remote || H().id !== S.MYPC) return err('mstsc : Start Remote Desktop Connection from your own workstation, not from inside another session.');
    if (m && S.rdpTo) { dim(`# Opening Remote Desktop Connection to ${m[1]}…`); return S.rdpTo(m[1]); }
    dim('# Opening Remote Desktop Connection…'); S.go('mstsc');
  });
  cmd(['logoff'], 't.s.sessions', (a, c0) => {
    const rd = S.rdpSession && S.rdpSession();
    if (rd && rd.id === H().id && !T.remote && S.smKit) { dim('# Signing out of ' + H().name + '…'); return setTimeout(() => S.smKit.rdEnd('signout'), 50); }
    dim('# Nothing to sign out of here: this PowerShell is on your own desktop.');
  });

  // ===========================================================================
  // Existing commands that must know about servers
  // ===========================================================================
  // Get-Service / Start- / Stop- / Restart-Service: on a server, the real list of that server.
  const gs0 = C['get-service'], rs0 = C['restart-service'];
  const svcFind = (c, n) => S.svc.list(c).find(v => v.n.toLowerCase() === String(n).toLowerCase() || v.d.toLowerCase() === String(n).toLowerCase());
  C['get-service'] = {
    x: gs0.x, run(a, tok) {
      const b = args(tok), name = b.n.computername; let c = H();
      if (typeof name === 'string') { c = target(b, tok[0]); if (!c) return; } else if (!S.isServer(c)) return gs0.run(a, tok);
      const pat = b.n.name || b.n.displayname || b.pos[0], rx = pat ? new RegExp('^' + String(pat).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i') : null;
      const rows = S.svc.list(c).filter(v => !rx || rx.test(v.n) || rx.test(v.d)).map(v => [S.svc.state(c, v.n), v.n, v.d]);
      if (!rows.length) return err(`Get-Service : Cannot find any service with service name '${pat}'.`);
      table(['Status', 'Name', 'DisplayName'], rows);
    }
  };
  const svcRun = {
    x: rs0.x, run(a, tok) {
      const b = args(tok), c = H(), verb = tok[0].toLowerCase().split('-')[0], n = b.n.name || b.pos[0];
      // Real Windows PowerShell: Get-Service takes -ComputerName, but Start-/Stop-/Restart-Service do not.
      if (b.n.computername !== undefined) {
        const cn = typeof b.n.computername === 'string' ? b.n.computername : 'BW-FS01', sv = typeof n === 'string' ? n : 'Spooler';
        err(`${tok[0]} : A parameter cannot be found that matches parameter name 'ComputerName'.`);
        dim(`# ${tok[0]} only works on the computer it runs on. Run it there instead:`);
        dim(`#   Invoke-Command -ComputerName ${cn} { ${tok[0]} ${sv} }      — one command, then back`);
        dim(`#   Enter-PSSession ${cn}                                  — a session; type "exit" to leave`);
        S.explain('t.s.icm', true); return 'done';
      }
      if (!S.isServer(c)) return rs0.run(a, tok);
      if (!n) return err(`Supply a service name, e.g. ${tok[0]} W32Time`);
      const v = svcFind(c, n); if (!v) return err(`${tok[0]} : Cannot find any service with service name '${n}'.`);
      if (verb !== 'start' && v.lock) return err(`${tok[0]} : Service '${v.d} (${v.n})' cannot be stopped due to the following error: Cannot stop ${v.n} service on computer '.'. Access is denied.`);
      const was = S.svc.state(c, v.n), on = verb !== 'stop';
      S.svc.set(c, v.n, { state: on ? 'Running' : '' });      dim('# (no output = success)');
      S.did(`${verb === 'stop' ? 'Stopped' : verb === 'start' ? 'Started' : 'Restarted'} ${v.d} on ${c.name}`, `<p>${S.h(v.desc || v.d)}</p>${on && was !== 'Running' ? '<p><gl-i class=ok></gl-i> It was not running. It is running again — now find out <b>why</b> it stopped (System event log, source Service Control Manager).</p>' : on ? '<p>Restarting a service on a server interrupts whoever is using it for a few seconds.</p>' : '<p><gl-i class=warn></gl-i> Whatever this service did for the network has stopped.</p>'}`);
      S.commit(); k.changed();
    }
  };
  C['restart-service'] = C['start-service'] = C['stop-service'] = svcRun;

  // Invoke-Command -ComputerName BW-FS01 { Restart-Service Spooler }: run ONE command on another computer and come back.
  // The same WinRM connection as Enter-PSSession, without staying there.
  C['invoke-command'] = C.icm = {
    x: 't.s.icm', run(a, tok) {
      const raw = tok.slice(1).join(' '), m = /\{([\s\S]*)\}/.exec(raw), head = (m ? raw.slice(0, m.index) : raw).trim().split(/\s+/).filter(Boolean);
      const i = head.findIndex(t => /^-(computername|cn)$/i.test(t)), name = i >= 0 ? head[i + 1] : head.find(t => !/^-/.test(t));
      const usage = () => dim('# Example:  Invoke-Command -ComputerName BW-PRINT01 { Restart-Service Spooler }');
      if (!name) { err('Invoke-Command : Supply the computer to run the command on (-ComputerName).'); return usage(); }
      if (!m || !m[1].trim()) { err('Invoke-Command : Supply the command to run between braces: { … }  (the -ScriptBlock).'); return usage(); }
      const c = S.findComputer(name.replace('.' + dom, ''));
      if (!c) return err(`[${name}] Connecting to remote server ${name} failed with the following error message : WinRM cannot process the request. The server name cannot be resolved.`);
      const here = H(), s = S.isServer(c) && S.srv(c.id);
      if (c.id !== here.id && (here.issues.dhcp || !c.online || c.issues.dhcp || c.trustBroken || (s && !s.loc.rmgmt) || (S.fwAllows && !S.fwAllows(c, 5985, 'TCP')))) {
        err(`[${c.name}] Connecting to remote server ${c.name} failed with the following error message : WinRM cannot complete the operation. Verify that the specified computer name is valid, that the computer is accessible over the network, and that a firewall exception for the WinRM service is enabled.`);
        return dim(`# ${c.name} did not answer on the remote-management port (5985). Is it on? Is remote management enabled on it?`);
      }
      const t2 = (m[1].trim().match(/"[^"]*"|'[^']*'|\S+/g) || []).map(t => t.replace(/^["']|["']$/g, '')), key = t2[0].toLowerCase().replace(/\.exe$/, ''), inner = C[key];
      if (!inner) return err(`${t2[0]} : The term '${t2[0]}' is not recognized as the name of a cmdlet, function, script file, or operable program.`);
      if (['enter-pssession', 'exit', 'invoke-command', 'icm', 'mstsc', 'cls', 'clear', 'help', 'logoff', 'sconfig'].includes(key) || inner === C['enter-pssession']) return err(`Invoke-Command : ${t2[0]} cannot be used inside a script block here: it needs a window or a session of its own.`);
      const was = T.remote; T.remote = c.id;                       // for the length of this one command, "here" is that computer
      try { inner.run(k.parse(t2.slice(1)), t2); } finally { if (T.remote === c.id) T.remote = was; }
      if (S.onAct) S.onAct('cmd:' + (Object.keys(C).find(n => C[n] === inner) || key), c.id);
    }
  };

  // Test-NetConnection -Port: a port only answers if something is listening and the firewall lets it through.
  const tnc0 = C['test-netconnection'];
  C['test-netconnection'] = C.tnc = {
    x: tnc0.x, run(a, tok) {
      const t = a.named.computername || a.pos[0], port = +a.named.port, r = t && k.resolve(t), c = r && S.all('computer').find(x => x.ip === r.ip);
      if (!port || !c || !S.isServer(c) || !k.reachable(r.ip)) return tnc0.run(a, tok);
      const s = S.srv(c.id), x = (S.state.ext.cpl || {})[c.id] || {}, up = n => S.svc.state(c, n) === 'Running';
      const listening = port === 3389 ? x.rdp !== false && up('TermService') : port === 5985 ? s.loc.rmgmt && up('WinRM') : port === 445 ? up('LanmanServer') : port === 80 || port === 443 ? S.srvHas(c, 'Web-Server') && (c.id !== 'c-web01' || S.webState() !== 'down') && up('W3SVC') : port === 53 ? S.srvHas(c, 'DNS') && up('DNS') : port === 389 || port === 88 || port === 636 || port === 3268 ? c.parent === 'dc' && up('NTDS') : port === 135;
      const open = listening && (!S.fwAllows || S.fwAllows(c, port, 'TCP'));
      if (!open) out(`WARNING: TCP connect to (${r.ip} : ${port}) failed`, 'warn');
      out(''); kv([['ComputerName', t], ['RemoteAddress', r.ip], ['RemotePort', String(port)], ['InterfaceAlias', 'Ethernet'], ['SourceAddress', H().ip], ...(open ? [] : [['PingSucceeded', 'True'], ['PingReplyDetails (RTT)', '0 ms']]), ['TcpTestSucceeded', open ? 'True' : 'False']]); out('');
      if (!open) dim(`# The server answers ping but not on port ${port}: ${listening ? 'its firewall blocks the port.' : 'nothing is listening there — the service behind the port is stopped, disabled or not installed.'}`);
    }
  };

  // ---- help and cheat sheet ----------------------------------------------------------
  const help0 = C.help.run;
  C.help.run = function () {
    help0.apply(this, arguments);
    [['WINDOWS SERVER   (sit at a server, use Enter-PSSession or Invoke-Command, or add -ComputerName / -CimSession <server>)', 'Get-WindowsFeature [name]      Install-WindowsFeature <name> [-IncludeManagementTools] [-Source path]      Uninstall-WindowsFeature <name>', 'Get-Disk      Set-Disk <n> -IsOffline $false      Initialize-Disk <n>      New-Volume -DiskNumber <n> -FriendlyName <label> -DriveLetter <X>', 'Get-Volume      Get-PartitionSupportedSize -DriveLetter <X>      Resize-Partition -DriveLetter <X> -Size <n>GB | max', 'vssadmin list shadowstorage      vssadmin delete shadows /for=D: /oldest', 'Get-SmbShare      Get-SmbShareAccess <share>      New-SmbShare -Name <n> -Path <p> -ChangeAccess <group>      Remove-SmbShare <share>', 'wbadmin get versions | get status | start backup | delete backup -keepVersions:<n>', 'Get-Printer      Get-PrintJob -PrinterName <p>      Remove-PrintJob -PrinterName <p> -ID <n>', 'Get-Website      Get-IISAppPool      Start-WebAppPool <pool>      Start-Website <site>      iisreset      Invoke-WebRequest http://intranet', 'Invoke-Command -ComputerName <server> { <command> }      Get-WinEvent      Get-HotFix      systeminfo      sconfig      quser      Test-WSMan <server>      Get-NetFirewallProfile', 'Restart-Computer -ComputerName <server> [-Force]      shutdown /r /t 0      logoff      mstsc /v:<server>'],
    ['DOMAIN HEALTH', 'Get-ADDomain      Get-ADForest      Get-ADDomainController      netdom query fsmo', 'repadmin /replsummary      repadmin /showrepl      dcdiag      w32tm /query /status      w32tm /monitor'],
    ['SERVER CONSOLES', 'servermanager · compmgmt.msc · diskmgmt.msc · fsrm.msc · wbadmin.msc · printmanagement.msc · inetmgr', 'secpol.msc · wf.msc · lusrmgr.msc · certlm.msc · taskschd.msc · perfmon · resmon · regedit · msconfig · msinfo32', 'dssite.msc · domain.msc · dsac · adsiedit.msc']].forEach(g => { out(g[0], 'head'); g.slice(1).forEach(c => out('  ' + c)); out(''); });
  };
  k.CHEAT.push(
    ['Reach a server', [['mstsc /v:BW-FS01', 'Remote Desktop to a server', 't.s.mstsc'], ['Enter-PSSession BW-FS01', 'A command line on the server', 't.c.pssession'], ['Invoke-Command -ComputerName BW-PRINT01 { Restart-Service Spooler }', 'One command on a server, then back', 't.s.icm'], ['Test-NetConnection BW-FS01 -Port 3389', 'Is Remote Desktop reachable?', 't.c.testnet'], ['Test-WSMan BW-FS01', 'Is remote management answering?', 't.s.wsman'], ['servermanager', 'Server Manager (all servers)', 't.c.launch']]],
    ['Server health', [['Get-WinEvent -ComputerName BW-FS01', 'Errors and warnings on a server', 't.s.events'], ['Get-Service -ComputerName BW-WEB01', 'Services of a server', 't.c.service'], ['Get-Volume -CimSession BW-FS01', 'Free space on every drive', 't.s.volume'], ['Get-Disk -CimSession BW-FS01', 'Disks: online? initialised?', 't.s.disk'], ['Get-HotFix -ComputerName BW-DC01', 'Latest installed updates', 't.s.hotfix'], ['systeminfo', 'OS, boot time, memory', 't.s.sysinfo'], ['Restart-Computer -ComputerName BW-WEB01 -Force', 'Restart a server (planned!)', 't.s.restart']]],
    ['Storage and shares', [['Get-PartitionSupportedSize -DriveLetter D -CimSession BW-FS01', 'Can the drive be extended?', 't.s.volume'], ['Resize-Partition -DriveLetter D -Size max -CimSession BW-FS01', 'Extend into unallocated space', 't.s.volume'], ['vssadmin list shadowstorage', 'Space used by shadow copies (on the server)', 't.s.vss'], ['Get-SmbShare -CimSession BW-FS01', 'Every share of a server', 't.s.share'], ['Get-SmbShareAccess Finance -CimSession BW-FS01', 'Share permissions', 't.s.share'], ['wbadmin get status', 'Did the last backup work? (on the server)', 't.s.backup'], ['wbadmin delete backup -keepVersions:3', 'Delete old backups (on the server)', 't.s.backup'], ['wbadmin start backup', 'Run a backup now (on the server)', 't.s.backup']]],
    ['Roles, print and web', [['Get-WindowsFeature -ComputerName BW-WEB01', 'Roles and features of a server', 't.s.feature'], ['Install-WindowsFeature Telnet-Client -ComputerName BW-WEB01', 'Add a feature', 't.s.feature'], ['Get-Printer -ComputerName BW-PRINT01', 'Printers on the print server', 't.s.print'], ['Get-PrintJob -PrinterName Floor1-Mono -ComputerName BW-PRINT01', 'What is in the queue?', 't.s.print'], ['Invoke-WebRequest http://intranet', 'Does the intranet answer?', 't.s.curl'], ['Invoke-Command -ComputerName BW-WEB01 { Get-IISAppPool }', 'Application pools: started?', 't.s.web'], ['Invoke-Command -ComputerName BW-WEB01 { Start-WebAppPool Intranet }', 'Start a stopped pool', 't.s.web']]],
    ['Domain health', [['Get-ADDomainController', 'The domain controllers', 't.s.addomain'], ['netdom query fsmo', 'Who holds the five master roles?', 't.s.fsmo'], ['repadmin /replsummary', 'Is replication healthy?', 't.s.repl'], ['dcdiag', 'Full health check of a DC', 't.s.dcdiag'], ['w32tm /query /status', 'Where does the time come from?', 't.s.time']]]);
})();
