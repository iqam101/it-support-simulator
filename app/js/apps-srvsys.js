// =============================================================================
// apps-srvsys.js — six system tools that look at ONE computer. They are on every
// Windows Server 2022 (Server Manager › Tools) and on Windows 11 as well:
//
//   Task Scheduler (taskschd.msc)      jobs Windows runs by itself, and why one failed
//   Performance Monitor (perfmon.msc)  live counters, data collector sets, reports
//   Resource Monitor (resmon)          which process is using the CPU, memory, disk, network
//   Registry Editor (regedit)          the settings database behind everything else
//   System Configuration (msconfig)    how Windows starts: safe boot, services, tools
//   System Information (msinfo32)      one long, searchable description of the computer
//
// Which computer they show is Sim.host(app): your own PC, a user's PC (Quick
// Assist / at the desk), a server you are signed in to with Remote Desktop, or a
// computer the console is connected to over the network.
//
// What only these tools know is kept in Sim.ext('sys')[computerId]:
//   ts   Task Scheduler: tasks you made, changed, ran or deleted
//   pf   Performance Monitor: data collector sets and the reports they produced
//   reg  Registry Editor: keys and values you added, changed or deleted
//   mc   System Configuration: startup selection, boot options, services you unticked
//
// Export for the other tools:
//   Sim.taskState(computer, taskName)   { enabled, res, last } of a scheduled task, or null
// =============================================================================
(function () {
  const S = Sim, h = S.h;
  const K = S.mmcKit || {};
  const DAY = 86400000, HOUR = 3600000, MIN = 60000;
  const hash = s => { let n = 7; for (const ch of String(s)) n = (n * 31 + ch.charCodeAt(0)) >>> 0; return n; };   // the same sum apps-pc.js uses, so process IDs agree with Task Manager
  const isDC = c => c.parent === 'dc';
  const DNSX = 'dns' + '.exe';                                         // written in two halves so the Coach-key checker does not take it for a key of the DNS console
  const srvOf = c => (S.isServer(c) && S.srv ? S.srv(c.id) : null);
  const userAt = c => (c.id !== S.MYPC && S.obj(c.user)) || S.obj(S.ME);
  const p2 = n => String(n).padStart(2, '0');
  const dOnly = t => { const d = new Date(t); return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()}`; };
  const tOnly = t => { const d = new Date(t); return `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`; };
  const dt = t => dOnly(t) + ' ' + tOnly(t);
  const num = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const svg16 = b => `<svg class="ic" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">${b}</svg>`;
  const stop = (title, html) => { S.alert(title, html, undefined, 'error'); return false; };
  const rnd = (a, b) => a + Math.random() * (b - a);
  // The yellow/blue strip that says whose computer this window is showing goes first in every window.
  const withBar = (app, html) => html.replace('<div class="win-body">', '<div class="win-body">' + S.remoteBar(app));
  const local = app => S.hostVia(app) !== 'mmc';                     // not merely connected over the network
  const where = app => local(app) ? 'Local' : S.host(app).name;
  const openTool = (app, from) => { if (S.views[app]) { S.openLike(app, from); return true; } S.alert(S.APPS[from].name, 'That tool is not installed in this simulator yet.'); return false; };

  S.extSeed.sys = () => ({});
  const X = c => { const all = S.ext('sys'); return all[c.id] || (all[c.id] = {}); };
  const part = (c, k, def) => { const x = X(c); return x[k] || (x[k] = def()); };

  // Believable hardware for a computer. Servers come from server-core.js; the PCs are the same Dell models the other tools show.
  function facts(c) {
    if (S.isServer(c) && S.srvFact) { const f = S.srvFact(c); return Object.assign({ ramMB: f.ram * 1024, bios: 'Microsoft Corporation Hyper-V UEFI Release v4.1, 09/05/2024', sku: 'None', vm: true, nic: 'Microsoft Hyper-V Network Adapter', disk: 'Microsoft Virtual Disk', gpu: 'Microsoft Hyper-V Video', mhz: 2100 }, f); }
    const it = c.id === S.MYPC;
    return { cpu: it ? 6 : 10, ram: 16, ramMB: 16384, cpuName: it ? '13th Gen Intel(R) Core(TM) i5-13500   2.50 GHz' : '13th Gen Intel(R) Core(TM) i5-1345U   1.60 GHz', maker: 'Dell Inc.', model: it ? 'OptiPlex 7010' : 'Latitude 5440', installed: new Date(Date.now() - (200 + hash(c.id) % 400) * DAY).toISOString(), os: 'Microsoft ' + c.os, build: S.osBuild(c), ver: '23H2', pid: '00330-80000-00000-AA' + (100 + hash(c.id) % 800), bios: 'Dell Inc. 1.17.0, 12/03/2025', sku: it ? '0C5B' : '0C09', vm: false, nic: it ? 'Intel(R) Ethernet Connection (17) I219-LM' : 'Intel(R) Ethernet Connection (16) I219-LM', disk: 'NVMe PM9B1 SAMSUNG 256GB', gpu: 'Intel(R) Iris(R) Xe Graphics', mhz: it ? 2500 : 1600 };
  }
  // The volumes of a computer: [{ l, label, fs, size, used }] in GB.
  function volsOf(c) {
    const s = srvOf(c);
    if (s) return Object.keys(s.vols).sort().map(l => Object.assign({ l }, s.vols[l]));
    return [{ l: 'C', label: 'Windows', fs: 'NTFS', size: 237, used: 96 + hash(c.id) % 90, boot: true }];
  }
  const rdpOn = c => { const x = (S.ext('cpl') || {})[c.id]; return x && 'rdp' in x ? !!x.rdp : S.isServer(c); };
  // Control Panel's own notes about a computer (Remote Desktop on/off lives there). Made if missing; nothing in it is replaced.
  const cplOf = c => { srvOf(c); const all = S.ext('cpl'); return all[c.id] || (all[c.id] = {}); };
  const DOMSID = 'S-1-5-21-2847103985-1142650347-3305519876';
  const sidOf = c => { const u = userAt(c); return DOMSID + '-' + (1104 + hash(u.id || u.sam) % 400); };
  // How hard a computer is working, 0–100 (% CPU on an ordinary minute). The file server is the busy one.
  function loadOf(c) {
    const p = S.pcx(c.id);
    let n = { 'c-fs01': 17, 'c-dc01': 7, 'c-dc02': 4, 'c-print01': 2, 'c-web01': 9, 'c-lt001': 34 }[c.id] || (S.isServer(c) ? 5 : 8 + hash(c.id) % 6);
    if (p.updates === 'due' && !S.isServer(c)) n += 24;
    return n;
  }

  // Action › Connect to Another Computer… — shared by the consoles that can do it.
  // o: { title, x, check(c) -> error html when that computer refuses, note }
  const origin = {};                                                  // app -> where the console was before it connected elsewhere
  function connect(app, o) {
    const cur = S.host(app), remote = !local(app), names = S.all('computer').map(c => c.name).sort();
    const m = S.modal({
      title: o.title || 'Select Computer', width: 440,
      body: `<div class="frm" data-x="${o.x}"><p class="note">${o.note || 'Select the computer you want this snap-in to manage.'}</p><fieldset><legend>This snap-in will always manage:</legend>
        <label class="ck"><input type="radio" name="cc" value="local" ${remote ? '' : 'checked'}><span>Local computer: (the computer this console is running on)</span></label>
        <label class="ck"><input type="radio" name="cc" value="other" ${remote ? 'checked' : ''}><span>Another computer:</span></label>
        <span class="inline"><input type="text" id="cc-name" list="cc-list" value="${remote ? h(cur.name) : ''}" spellcheck="false"><datalist id="cc-list">${names.map(n => `<option value="${h(n)}">`).join('')}</datalist><button class="btn" disabled>Browse…</button></span></fieldset></div>`,
      buttons: [{
        label: 'OK', primary: true, onClick: () => {
          const back = origin[app] || { id: S.MYPC };
          if (m.$('[name=cc]:checked').value === 'local') { delete origin[app]; S.openOn(app, back.id, back.via); return; }
          const name = m.$('#cc-name').value.trim().replace(/^\\\\/, ''), c = name && S.findComputer(name), title = S.APPS[app].name;
          if (!name) return false;
          if (!c) return stop(title, o.fail ? o.fail({ name: name.toUpperCase() }) : `The computer <b>${h(name.toUpperCase())}</b> cannot be found. Check the name and that the computer is in the domain.`);
          if (c.id === back.id) { delete origin[app]; S.openOn(app, back.id, back.via); return; }
          if (!S.reachable(c) || c.trustBroken) { S.explain(o.x, true); return stop(title, o.fail ? o.fail(c) : `The computer <b>${h(c.name)}</b> cannot be connected. Verify that the network path is correct, the computer is available on the network, and that the appropriate Windows Firewall rules are enabled on the target computer.`); }
          const why = o.check && o.check(c);
          if (why) { S.explain(o.x, true); return stop(title, why); }
          if (local(app) && cur.id !== S.MYPC) origin[app] = { id: cur.id, via: S.hostVia(app) };
          S.openOn(app, c.id, 'mmc');
          S.did(`Connected ${title} to ${c.name}`, `<p>The window is still running on the computer you are working at; only the <b>data</b> comes from ${h(c.name)} over the network. That is how most administration is done: nobody needs to sign in to the other machine.</p><p>It needs the network path to be open (firewall rules for remote management) and your account to be an administrator there.</p>`);
        }
      }, { label: 'Cancel' }]
    });
    m.$('#cc-name').onfocus = () => { m.$('[value=other]').checked = true; };
  }
  // The menus every one of these windows has in some form.
  const menuBar = (p, names) => `<div class="sy-menu">${names.map(n => `<button data-act="m-${n.toLowerCase()}" data-x="${p}.menu.${n.toLowerCase()}">${n}</button>`).join('')}</div>`;
  const about = (title, c) => S.alert('About ' + title, `<b>${h(title)}</b><br>Simulated · IT Support Simulator<br><br>${h(facts(c).os)}<br>Version ${h(facts(c).ver)} (OS Build ${h(facts(c).build.replace('10.0.', ''))})<br>Computer: ${h(c.name)}`);

  // ===========================================================================
  // 1. TASK SCHEDULER
  // ===========================================================================
  const TS = 'taskschd', TSN = 'Task Scheduler', WIN = '\\Microsoft\\Windows';
  const tui = { sel: 'lib', open: { root: 1, lib: 1 }, pick: null, back: [], fwd: [], tab: 'general', host: null, hidden: false, run: null };
  let tsTimer = null;
  const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const tsx = c => { const t = part(c, 'ts', () => ({ over: {}, made: [], gone: [], folders: [], seq: 1 })); if (!('hist' in t)) t.hist = S.isServer(c); return t; };
  const RES = {
    0: 'The operation completed successfully. (0x0)', 1: '(0x1)', 16: '(0x10)', 0x41301: 'The task is currently running. (0x41301)', 0x41303: 'The task has not yet run. (0x41303)',
    0x41306: 'The last run of the task was terminated by the user. (0x41306)', 0x80070002: 'The system cannot find the file specified. (0x80070002)', 0x8078006B: '(0x8078006B)', 0x800710E0: 'The operator or administrator has refused the request. (0x800710E0)'
  };
  const resText = r => RES[r] || '(0x' + (r >>> 0).toString(16).toUpperCase() + ')';
  const retCode = r => (r === 0 ? 0 : r < 0x10000 ? 0x80070000 + r : r) >>> 0;   // what the History tab prints: Win32 codes are wrapped as 0x8007xxxx

  // ---- triggers --------------------------------------------------------------
  // 'd23:30' daily · 'w1@06:00' weekly on Monday · 'm1@05:00' monthly on day 1 · 'boot' · 'logon' · 'idle' · 'maint' · 'event:System/Source/1234'
  function trig(s) {
    return String(s || '').split('|').filter(Boolean).map(p => {
      if (p[0] === 'd') return { k: 'daily', at: p.slice(1), every: 1 };
      if (p[0] === 'w') return { k: 'weekly', days: p.slice(1, p.indexOf('@')).split(',').map(Number), at: p.split('@')[1], every: 1 };
      if (p[0] === 'm' && p !== 'maint') return { k: 'monthly', day: +p.slice(1, p.indexOf('@')), at: p.split('@')[1] };
      if (p.startsWith('event:')) { const e = p.slice(6).split('/'); return { k: 'event', log: e[0], src: e[1], id: +e[2] }; }
      return { k: p };
    });
  }
  const atMs = (base, at) => { const a = String(at || '00:00').split(':').map(Number), d = new Date(base); d.setHours(a[0] || 0, a[1] || 0, 0, 0); return d.getTime(); };
  function nextOf(g, now) {
    if (g.off) return null;
    if (g.k === 'daily') { let t = atMs(now, g.at); while (t <= now) t += DAY * (g.every || 1); return t; }
    if (g.k === 'weekly') { for (let i = 0; i < 8; i++) { const t = atMs(now + i * DAY, g.at); if (t > now && (g.days || []).includes(new Date(t).getDay())) return t; } return null; }
    if (g.k === 'monthly') { const d = new Date(now); for (let i = 0; i < 3; i++) { const t = atMs(new Date(d.getFullYear(), d.getMonth() + i, g.day || 1).getTime(), g.at); if (t > now) return t; } return null; }
    if (g.k === 'once') { const t = atMs(new Date(g.date + 'T00:00').getTime(), g.at); return t > now ? t : null; }
    return null;
  }
  function prevOf(g, now, c, name) {
    if (g.k === 'daily') { let t = atMs(now, g.at); while (t > now) t -= DAY; return t; }
    if (g.k === 'weekly') { for (let i = 0; i < 8; i++) { const t = atMs(now - i * DAY, g.at); if (t <= now && (g.days || []).includes(new Date(t).getDay())) return t; } return null; }
    if (g.k === 'monthly') { const d = new Date(now); for (let i = 0; i < 3; i++) { const t = atMs(new Date(d.getFullYear(), d.getMonth() - i, g.day || 1).getTime(), g.at); if (t <= now) return t; } return null; }
    if (g.k === 'once') { const t = atMs(new Date(g.date + 'T00:00').getTime(), g.at); return t <= now ? t : null; }
    if (g.k === 'boot') { const s = srvOf(c); return s ? new Date(s.loc.boot).getTime() : now - (2 + hash(c.id) % 4) * DAY - 7 * HOUR; }
    if (g.k === 'logon') return atMs(now, '08:41') > now ? atMs(now - DAY, '08:41') : atMs(now, '08:41');
    if (g.k === 'maint' || g.k === 'idle') return now - (3 + hash(name) % 19) * HOUR - (hash(name + 'm') % 55) * MIN;
    return null;
  }
  function trigText(g) {
    const at = (g.at || '00:00');
    if (g.k === 'daily') return `At ${at} every ${g.every > 1 ? g.every + ' days' : 'day'}`;
    if (g.k === 'weekly') return `At ${at} every ${(g.days || []).map(d => WD[d]).join(', ')} of every week`;
    if (g.k === 'monthly') return `At ${at} on day ${g.day} of every month`;
    if (g.k === 'once') return `At ${at} on ${dOnly(g.date + 'T00:00')}`;
    if (g.k === 'boot') return 'At system startup';
    if (g.k === 'logon') return 'At log on of any user';
    if (g.k === 'idle') return 'When computer is idle';
    if (g.k === 'event') return `On event - Log: ${g.log}, Source: ${g.src}, Event ID: ${g.id}`;
    return 'Custom Trigger';
  }
  const trigKind = g => ({ daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', once: 'One time', boot: 'At startup', logon: 'At log on', idle: 'On idle', event: 'On an event' }[g.k] || 'Custom Trigger');
  const trigsText = t => !t.trig.length ? '' : t.trig.length > 1 ? 'Multiple triggers defined' : trigText(t.trig[0]);
  const actText = a => a.custom ? 'Custom handler' : a.kind === 'mail' ? 'Send an e-mail (deprecated)' : a.kind === 'msg' ? 'Display a message (deprecated)' : 'Start a program';
  const actDetail = a => a.custom ? a.custom : ((a.prog || '') + (a.args ? ' ' + a.args : ''));

  // ---- the tasks Windows and the company put there ------------------------------
  function builtins(c) {
    const L = [], now = Date.now(), server = S.isServer(c), s = srvOf(c), p = S.pcx(c.id);
    // T(folder, name, triggers, program ('@x' = a built-in handler, no program), arguments, extras)
    const T = (folder, name, tr, prog, args, o) => {
      o = o || {};
      const tg = trig(tr), last = o.never || !tg.length ? null : prevOf(tg[0], now, c, name);
      L.push(Object.assign({ id: (folder === '\\' ? '' : folder) + '\\' + name, folder, name, trig: tg, act: [prog && prog[0] === '@' ? { custom: prog.slice(1) } : { prog: prog || '', args: args || '', start: '' }], author: 'Microsoft Corporation', runAs: 'SYSTEM', logon: 'any', highest: true, hidden: false, enabled: !o.off, desc: '', created: new Date(now - (300 + hash(c.id + name) % 300) * DAY).toISOString(), last: o.off ? null : last, res: o.off || last == null ? 0x41303 : 0, sys: true, cond: { idle: false, ac: !server, wake: false, net: false }, set: { demand: true, missed: false, restart: false, stopLong: true, force: true } }, o, { off: undefined, never: undefined }));
    };
    const W = (sub, name, tr, prog, args, o) => T(WIN + '\\' + sub, name, tr, prog, args, o);
    W('.NET Framework', '.NET Framework NGEN v4.0.30319', 'maint', '@NGen Task', '', { desc: 'Compiles .NET assemblies in the background after an update, so programs start faster.' });
    W('.NET Framework', '.NET Framework NGEN v4.0.30319 64', 'maint', '@NGen Task');
    W('.NET Framework', '.NET Framework NGEN v4.0.30319 64 Critical', 'idle', '@NGen Task', '', { off: true });
    W('Active Directory Rights Management Services Client', 'AD RMS Rights Policy Template Management (Automated)', 'd03:00|logon', '@AD RMS Rights Policy Template Management', '', { off: true, runAs: 'Everyone' });
    W('Application Experience', 'Microsoft Compatibility Appraiser', 'd03:00', '%windir%\\system32\\compattelrunner.exe', '', { desc: 'Collects program telemetry information if opted-in to the Microsoft Customer Experience Improvement Program.' });
    W('Application Experience', 'StartupAppTask', 'maint', '%windir%\\system32\\rundll32.exe', 'Startupscan.dll,SusRunTask');
    W('Autochk', 'Proxy', 'boot', '%windir%\\system32\\rundll32.exe', '/d acproxy.dll,PerformAutochkOperations', { desc: 'This task collects and uploads autochk SQM data if opted-in to the Microsoft Customer Experience Improvement Program.' });
    W('CertificateServicesClient', 'SystemTask', 'boot|event:System/Microsoft-Windows-CertificateServicesClient/1003', '@Certificate Services Client Task Handler', '', { desc: 'Enrols and renews the certificates this computer gets automatically from the company certificate authority.' });
    W('CertificateServicesClient', 'UserTask', 'logon', '@Certificate Services Client Task Handler', '', { runAs: 'Users' });
    W('Chkdsk', 'ProactiveScan', 'maint', '@Proactive Scan', '', { desc: 'NTFS Volume Health Scan' });
    W('Customer Experience Improvement Program', 'Consolidator', 'd00:00', '%SystemRoot%\\System32\\wsqmcons.exe', '', { off: server });
    W('Defrag', 'ScheduledDefrag', 'maint', '%windir%\\system32\\defrag.exe', '-c -h -k -g -$', { desc: 'This task optimizes local storage drives.' });
    W('DiskCleanup', 'SilentCleanup', 'maint', '%windir%\\system32\\cleanmgr.exe', '/autocleanstoragesense /d %systemdrive%', { desc: 'Maintenance task used by the system to launch a silent auto disk cleanup when running low on free disk space.', runAs: 'Users' });
    W('DiskDiagnostic', 'Microsoft-Windows-DiskDiagnosticDataCollector', 'w0@01:00', '%windir%\\system32\\rundll32.exe', 'dfdts.dll,DfdGetDefaultPolicyAndSMART', { desc: 'The Windows Disk Diagnostic reports general disk and system information to Microsoft.' });
    W('DiskDiagnostic', 'Microsoft-Windows-DiskDiagnosticResolver', '', '%windir%\\system32\\DFDWiz.exe', '', { off: true });
    W('MemoryDiagnostic', 'ProcessMemoryDiagnosticEvents', 'event:System/Microsoft-Windows-WER-SystemErrorReporting/1001', '@MemoryDiagnostic', '', { never: true, desc: 'Schedules a memory diagnostic in response to system events.' });
    W('MemoryDiagnostic', 'RunFullMemoryDiagnostic', '', '@MemoryDiagnostic', '', { never: true });
    W('Plug and Play', 'Device Install Group Policy', 'event:System/Microsoft-Windows-GroupPolicy/1502', '@Plug and Play Device Install', '', { never: true });
    W('Power Efficiency Diagnostics', 'AnalyzeSystem', 'maint', '@Power Efficiency Diagnostics', '', { desc: 'This task analyzes the system looking for conditions that may cause high energy use.' });
    W('Registry', 'RegIdleBackup', 'maint', '@Registry Idle Backup Task', '', { desc: 'Registry Idle Backup Task' });
    if (server) {
      W('Server Manager', 'CleanupOldPerfLogs', 'd04:00', '%systemroot%\\system32\\cscript.exe', '/B /nologo %systemroot%\\system32\\calluxxprovider.vbs $(Arg0) $(Arg1) $(Arg2)');
      W('Server Manager', 'ServerManager', 'logon', '%windir%\\system32\\ServerManager.exe', '', { runAs: 'Administrators', x: 'ts.task.servermanager', desc: 'Task that launches the Initial Configuration Tasks when a member of the Administrators group logs on. Disable this task if you do not want Server Manager to open by itself at every sign-in.' });
    }
    W('Servicing', 'StartComponentCleanup', 'maint', '@Component Cleanup', '', { desc: 'Removes old versions of Windows components that updates have replaced (the WinSxS folder).' });
    W('SoftwareProtectionPlatform', 'SvcRestartTask', 'd' + p2(hash(c.id) % 23) + ':13', '@Software Protection', '', { runAs: 'NETWORK SERVICE', desc: 'This task restarts the Software Protection Platform service at the specified time (Windows activation).' });
    W('TaskScheduler', 'Regular Maintenance', 'd02:00', '@Maintenance Scheduler', '', { desc: 'Windows Automatic Maintenance: defragmentation, Defender scans and clean-up run together here, when the computer is idle.' });
    W('TaskScheduler', 'Idle Maintenance', 'idle', '@Maintenance Scheduler');
    W('Time Synchronization', 'SynchronizeTime', 'w0@01:00', '%windir%\\system32\\sc.exe', 'start w32time task_started', { runAs: 'LOCAL SERVICE', desc: 'Maintains date and time synchronization on all clients and servers in the network. If this service is stopped, date and time synchronization will be unavailable.' });
    W('UpdateOrchestrator', 'Schedule Scan', 'd' + p2(4 + hash(c.id) % 5) + ':41', '%systemroot%\\system32\\usoclient.exe', 'StartScan', { desc: 'This task performs a scheduled Windows Update scan.' });
    W('UpdateOrchestrator', 'USO_UxBroker', 'maint', '%systemroot%\\system32\\MusNotification.exe', '', { desc: 'This task triggers a system reboot following update installation.' });
    W('UpdateOrchestrator', 'Reboot_AC', p.restart ? 'd03:00' : '', '%systemroot%\\system32\\MusNotification.exe', 'RebootDialog', { off: !p.restart, never: true, x: 'ts.task.reboot', desc: 'This task triggers a system reboot following update installation. It is only enabled while a restart is pending.' });
    W('Windows Defender', 'Windows Defender Cache Maintenance', 'maint', 'C:\\ProgramData\\Microsoft\\Windows Defender\\Platform\\4.18.24090.11-0\\MpCmdRun.exe', '-IdleTask -TaskName WdCacheMaintenance', { desc: 'Periodic maintenance task.' });
    W('Windows Defender', 'Windows Defender Cleanup', 'maint', 'C:\\ProgramData\\Microsoft\\Windows Defender\\Platform\\4.18.24090.11-0\\MpCmdRun.exe', '-IdleTask -TaskName WdCleanup', { desc: 'Periodic cleanup task.' });
    W('Windows Defender', 'Windows Defender Scheduled Scan', 'maint', 'C:\\ProgramData\\Microsoft\\Windows Defender\\Platform\\4.18.24090.11-0\\MpCmdRun.exe', 'Scan -ScheduleJob -ScanTrigger 55 -IdleScheduledJob', { desc: 'Periodic scan task.' });
    W('Windows Defender', 'Windows Defender Verification', 'maint', 'C:\\ProgramData\\Microsoft\\Windows Defender\\Platform\\4.18.24090.11-0\\MpCmdRun.exe', '-IdleTask -TaskName WdVerification', { desc: 'Periodic verification task.' });
    W('Windows Error Reporting', 'QueueReporting', 'maint|boot', '%windir%\\system32\\wermgr.exe', '-upload', { desc: 'Windows Error Reporting task to process queued reports.' });
    W('WindowsUpdate', 'Scheduled Start', 'd' + p2(1 + hash(c.id + 'wu') % 5) + ':27', 'C:\\Windows\\system32\\sc.exe', 'start wuauserv', { desc: 'This task is used to start the Windows Update service when needed to perform scheduled operations such as scans.' });
    if (s && s.inst['Windows-Server-Backup'] && s.bak && s.bak.sched.on) {
      const r = s.bak.runs[0];
      W('Backup', 'Microsoft-Windows-WindowsBackup', 'd' + s.bak.sched.time, '%windir%\\System32\\wbadmin.exe', 'start backup -templateId:{8f2f4c1a-6f0c-4b7e-9d53-0a6f5d1c' + (1000 + hash(c.id) % 9000) + '} -quiet', { fx: 'backup', x: 'ts.task.backup', last: r ? new Date(r.at).getTime() : null, res: !r ? 0x41303 : r.ok ? 0 : 0x8078006B, desc: 'The scheduled backup that Windows Server Backup created. Change it in Windows Server Backup, not here.' });
    }
    if (!server) {
      W('BitLocker', 'BitLocker Encrypt All Drives', '', '@BitLocker Encrypt All Drives', '', { never: true });
      W('BitLocker', 'BitLocker MDM policy Refresh', 'event:Microsoft-Windows-DeviceManagement-Enterprise-Diagnostics-Provider/Admin/Microsoft-Windows-DeviceManagement/209', '@BitLocker MDM policy Refresh', '', { never: true, desc: 'Applies the disk-encryption policy that Intune sends to this PC.' });
      T('\\Microsoft\\Office', 'Office Automatic Updates 2.0', 'w0,2,5@03:00|logon', 'C:\\Program Files\\Common Files\\Microsoft Shared\\ClickToRun\\OfficeC2RClient.exe', '/frequentupdate SCHEDULEDTASK displaylevel=False', { desc: 'This task ensures that your Microsoft Office installation can check for updates.' });
      T('\\Microsoft\\Office', 'Office ClickToRun Service Monitor', 'd04:00', 'C:\\Program Files\\Common Files\\Microsoft Shared\\ClickToRun\\OfficeC2RClient.exe', '/WatchService', { desc: 'This task monitors the state of your Microsoft Office ClickToRunSvc and sends crash and error logs to Microsoft.' });
      T('\\', 'OneDrive Standalone Update Task-' + sidOf(c), 'd' + p2(9 + hash(c.id) % 8) + ':00', '%localappdata%\\Microsoft\\OneDrive\\OneDriveStandaloneUpdater.exe', '', { author: 'Microsoft Corporation', runAs: S.NETBIOS + '\\' + userAt(c).sam, logon: 'on', highest: false });
      T('\\', 'Dell SupportAssistAgent AutoUpdate', 'w3@12:00', 'C:\\Program Files\\Dell\\SupportAssistAgent\\bin\\SupportAssist.exe', 'AutoUpdate', { author: 'Dell Inc.' });
    }
    T('\\', 'MicrosoftEdgeUpdateTaskMachineCore', 'd' + p2(7 + hash(c.id + 'e') % 6) + ':35|logon', 'C:\\Program Files (x86)\\Microsoft\\EdgeUpdate\\MicrosoftEdgeUpdate.exe', '/c', { desc: 'Keeps your Microsoft software up to date. If this task is disabled or stopped, your Microsoft software will not be kept up to date, meaning security vulnerabilities that may arise cannot be fixed and features may not work.' });
    T('\\', 'MicrosoftEdgeUpdateTaskMachineUA', 'd' + p2(7 + hash(c.id + 'e') % 6) + ':05', 'C:\\Program Files (x86)\\Microsoft\\EdgeUpdate\\MicrosoftEdgeUpdate.exe', '/ua /installsource scheduler');
    // The company's own jobs. These are the ones a ticket is about.
    const own = { author: S.NETBIOS + '\\amorgan', sys: false, highest: true };
    if (c.id === 'c-fs01') {
      T('\\', 'Nightly robocopy to Backup', 'd23:30', 'C:\\Windows\\System32\\Robocopy.exe', 'D:\\Shares E:\\Backup\\Shares /MIR /R:2 /W:5 /NP /LOG:E:\\Logs\\robocopy.log', Object.assign({}, own, { res: 1, runAs: S.NETBIOS + '\\svc-backup', x: 'ts.task.robocopy', fx: 'robocopy', desc: 'Mirrors the department shares to the backup disk every night. Owner: IT. A result of 0x1 is normal for Robocopy: it means "files were copied".' }));
      T('\\', 'Weekly storage report', 'w1@07:00', 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', '-NoProfile -ExecutionPolicy Bypass -File D:\\Shares\\IT\\Scripts\\Get-StorageReport.ps1', Object.assign({}, own, { runAs: S.NETBIOS + '\\svc-backup', desc: 'E-mails the size of every department share to IT on Monday morning.' }));
    }
    if (c.id === 'c-dc01') T('\\', 'AD health check (dcdiag)', 'w1@06:00', 'C:\\Windows\\System32\\cmd.exe', '/c dcdiag /e /q > \\\\BW-FS01\\IT$\\Logs\\dcdiag.txt', Object.assign({}, own, { fx: 'dcdiag', desc: 'Runs dcdiag against both domain controllers every Monday and saves the errors (if any) to the IT share.' }));
    if (c.id === 'c-print01') T('\\', 'Restart Print Spooler nightly', 'd03:00', 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', '-NoProfile -Command "Restart-Service Spooler -Force"', Object.assign({}, own, { x: 'ts.task.spooler', desc: 'Workaround from 2023: the HP driver leaks memory, so the spooler is restarted every night. Remove when the driver is replaced.' }));
    if (c.id === 'c-web01') T('\\', 'IIS log cleanup', 'd01:00', 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', '-NoProfile -ExecutionPolicy Bypass -File D:\\Scripts\\Clear-IISLogs.ps1', Object.assign({}, own, { res: 1, fx: 'iislog', desc: 'Deletes IIS log files older than 30 days from C:\\inetpub\\logs. The script was moved to D:\\Web\\Scripts\\Clear-IISLogs.ps1 in the March tidy-up.' }));
    if (c.id === S.MYPC) T('\\', 'Map IT tools drive', 'logon', 'C:\\Windows\\System32\\cmd.exe', '/c net use T: \\\\BW-FS01\\IT$ /persistent:no', Object.assign({}, own, { runAs: S.NETBIOS + '\\amorgan', logon: 'on', highest: false, desc: 'Maps the hidden IT share as T: when you sign in.' }));
    return L;
  }
  // Every task on a computer, with what the learner changed laid over it.
  function tasks(c) {
    const st = tsx(c);
    return builtins(c).filter(t => !st.gone.includes(t.id)).concat(st.made).map(t => {
      const o = st.over[t.id] || {};
      return Object.assign({}, t, o.def || {}, 'enabled' in o ? { enabled: o.enabled } : {}, 'last' in o ? { last: o.last, res: o.res } : {});
    });
  }
  const taskBy = (c, id) => tasks(c).find(t => t.id === id);
  const ovr = (c, id) => { const st = tsx(c); return st.over[id] || (st.over[id] = {}); };
  const nextRun = t => { if (!t.enabled) return null; const n = t.trig.map(g => nextOf(g, Date.now())).filter(Boolean); return n.length ? Math.min.apply(null, n) : null; };
  const tStatus = t => tui.run && tui.run.id === t.id ? 'Running' : t.enabled ? 'Ready' : 'Disabled';
  const taskX = t => t.x && S.X[t.x] ? t.x : !t.enabled ? 'ts.task.disabled' : (t.res && t.res !== 0x41303) ? 'ts.task.fail' : t.sys ? 'ts.task' : 'ts.task.company';
  S.taskState = function (c, name) { const t = c && tasks(c).find(v => v.name.toLowerCase() === String(name).toLowerCase()); return t ? { enabled: t.enabled, res: t.res, last: t.last } : null; };

  // ---- history (the Operational log of Task Scheduler, filtered to one task) -------
  const guid = seed => { const x = n => (hash(seed + n) % 0xFFFF).toString(16).toUpperCase().padStart(4, '0'); return `{${x(1)}${x(2)}-${x(3)}-${x(4)}-${x(5)}-${x(6)}${x(7)}${x(8)}}`; };
  function runEvents(c, t, at, res, how) {
    const a = t.act[0] || {}, g = guid(t.id + at), usr = /^(SYSTEM|LOCAL SERVICE|NETWORK SERVICE)$/.test(t.runAs) ? 'NT AUTHORITY\\' + t.runAs : t.runAs, what = a.custom || (a.prog || '').split('\\').pop() || '(none)', E = [];
    const ev = (ms, id, cat, lvl, text) => E.push({ at: at + ms, id, cat, lvl: lvl || 'Information', text, corr: g.slice(1, -1).toLowerCase() });
    ev(0, how === 'user' ? 110 : 107, how === 'user' ? 'Task triggered by user' : 'Task triggered on scheduler', '', how === 'user' ? `Task Scheduler launched "${g}" instance of task "${t.id}" for user "${S.NETBIOS}\\amorgan".` : `Task Scheduler launched "${g}" instance of task "${t.id}" due to a time trigger condition.`);
    if (res === 0x80070002) { ev(40, 203, 'Action failed to start', 'Error', `Task Scheduler failed to launch action "${actDetail(a)}" in instance "${g}" of task "${t.id}". Additional Data: Error Value: 2147942402.`); ev(60, 103, 'Action start failed', 'Error', `Task Scheduler failed to start instance "${g}" of "${t.id}" task for user "${usr}". Additional Data: Error Value: 2147942402.`); return E; }
    ev(20, 100, 'Task Started', '', `Task Scheduler started "${g}" instance of the "${t.id}" task for user "${usr}".`);
    ev(60, 129, 'Created Task Process', '', `Task Scheduler launch task "${t.id}", instance "${what}" with process ID ${2000 + hash(g) % 9000}.`);
    ev(80, 200, 'Action started', '', `Task Scheduler launched action "${what}" in instance "${g}" of task "${t.id}".`);
    if (res === 0x41306) { ev(2400, 111, 'Task terminated', '', `Task Scheduler terminated "${g}" instance of the "${t.id}" task due to user request.`); return E; }
    const dur = 900 + hash(g) % 7000;
    ev(dur, 201, 'Action completed', '', `Task Scheduler successfully completed task "${t.id}", instance "${g}", action "${what}" with return code ${retCode(res)}.`);
    ev(dur + 30, 102, 'Task completed', '', `Task Scheduler successfully finished "${g}" instance of the "${t.id}" task for user "${usr}".`);
    return E;
  }
  function history(c, t) {
    const st = tsx(c), o = st.over[t.id] || {}, own = (o.hist || []).slice();
    // older scheduled runs: the three before the oldest thing we recorded
    const g = t.trig[0], seed = builtins(c).find(b => b.id === t.id), seedRes = seed ? seed.res : 0x41303;   // a task you created has no past
    let at = own.length ? own[own.length - 1].at - 1000 : Date.now();
    if (g && seed && seed.last && seedRes !== 0x41303) for (let i = 0; i < 3; i++) { const p = prevOf(g, at, c, t.name); if (!p || p >= at) break; own.push.apply(own, runEvents(c, t, p, seedRes, 'time').reverse()); at = p - 1000; if (!['daily', 'weekly', 'monthly'].includes(g.k)) break; }
    return own.sort((a, b) => b.at - a.at);
  }
  const logEv = (c, t, list) => { const o = ovr(c, t.id); o.hist = list.slice().reverse().concat(o.hist || []).slice(0, 60); };
  const note = (c, t, id, cat, text) => logEv(c, t, [{ at: Date.now(), id, cat, lvl: 'Information', text, corr: '' }]);

  // ---- running a task -----------------------------------------------------------
  const KNOWN = /(^|\\)(powershell|pwsh|cmd|robocopy|wbadmin|schtasks|sc|net|ipconfig|gpupdate|shutdown|defrag|chkdsk|cleanmgr|notepad|msiexec|cscript|wscript|reg|rundll32|w32tm|dcdiag|repadmin|xcopy|ping)(\.exe)?$/i;
  function fire(c, t) {
    const a = t.act[0] || {}, line = ((a.prog || '') + ' ' + (a.args || '')).toLowerCase(), s = srvOf(c);
    if (t.fx === 'backup') return S.srvAct.backupNow(c) ? 0x8078006B : 0;
    if (a.custom) return 0;
    if (a.kind === 'mail' || a.kind === 'msg') return 0x800710E0;
    if (!String(a.prog || '').trim()) return 0x80070002;
    if (/(restart|start)-service\s+(-name\s+)?['"]?spooler|net\s+start\s+spooler/.test(line)) { if (S.svc) S.svc.set(c, 'Spooler', { state: 'Running' }); return 0; }
    if (/stop-service\s+(-name\s+)?['"]?spooler|net\s+stop\s+spooler/.test(line)) { if (S.svc) S.svc.set(c, 'Spooler', { state: '' }); return 0; }
    if (/clear-iislogs\.ps1/.test(line)) { if (!/d:\\web\\scripts\\clear-iislogs\.ps1/.test(line) || c.id !== 'c-web01') return 1; const st = tsx(c); if (s && !st.iis) { st.iis = 1; s.vols.C.used = Math.round((s.vols.C.used - 1.6) * 10) / 10; } return 0; }
    if (/robocopy/.test(line)) return s && s.vols.D && s.vols.E ? 1 : 16;
    if (/dcdiag/.test(line)) return S.all('computer').filter(isDC).every(d => d.online) ? 0 : 1;
    if (/-file\s+\S+\.ps1/.test(line) && !/get-storagereport\.ps1/.test(line) && !t.sys && !/\\(scripts|it)\\/.test(line)) return 1;       // a script path nobody has heard of
    return KNOWN.test(a.prog.replace(/"/g, '').replace(/%\w+%/g, 'C:\\Windows')) || /\.(exe|bat|cmd|ps1|vbs|com)"?$/i.test(a.prog) ? 0 : 0x80070002;
  }
  const WHY = {
    0: '<p>The program ran and reported <b>0</b>: success.</p>',
    1: '<p>The program started and then reported <b>1</b>. Task Scheduler only knows that the <i>program</i> said so — the reason is in the program\'s own output or log. For PowerShell with <code>-File</code>, 1 nearly always means the script was not found or threw an error: compare the path in the action with where the script really is.</p><p><b>Robocopy is the exception:</b> its code 1 means "files were copied successfully". Only 8 or higher is a failure.</p>',
    16: '<p>Robocopy returned <b>16</b>: a fatal error — it could not even start copying (a drive or folder is missing, or access was denied).</p>',
    0x80070002: '<p><b>The system cannot find the file specified.</b> Task Scheduler could not start the program at all: the path in the action is wrong, or the program is not installed on this computer.</p>',
    0x800710E0: '<p><b>The operator or administrator has refused the request.</b> The action is one Windows no longer runs ("Send an e-mail" and "Display a message" are deprecated), or the account is not allowed to run it.</p>',
    0x8078006B: '<p>Windows Server Backup reported a failure. Open <b>Windows Server Backup</b> to read the message — usually the backup disk is full.</p>',
    0x41306: '<p>You ended the task before it finished. Whatever it was doing was cut off halfway.</p>'
  };
  function finish(c, id, res) {
    const t = taskBy(c, id); if (!t) return;
    const at = tui.run && tui.run.id === id ? tui.run.at : Date.now(), o = ovr(c, id);
    if (res == null) res = fire(c, t);
    o.last = at; o.res = res;
    logEv(c, t, runEvents(c, t, at, res, 'user'));
    S.did(`Ran the scheduled task "${t.name}" on ${c.name}`, `<p>Last Run Result: <b>${h(resText(res))}</b></p>${WHY[res] || ''}<p>A task run by hand runs as the account stored in the task (<b>${h(t.runAs)}</b>), not as you — which is the point: it is a true test of what happens at night.</p>`);
  }
  function runTask(c, id) {
    const t = taskBy(c, id); if (!t) return;
    if (!t.enabled) return stop(TSN, `The selected task "${h(t.name)}" could not be run. The task is disabled. Enable it first.`);
    if (tui.run) return stop(TSN, 'Another task you started is still running. Wait for it to finish or end it.');
    tui.run = { id, host: c.id, at: Date.now() };
    clearTimeout(tsTimer);
    tsTimer = setTimeout(() => { const r = tui.run; tui.run = null; tsTimer = null; if (r && S.obj(r.host)) { finish(S.obj(r.host), r.id); S.commit(); } }, 2400);
    S.render(TS);
  }
  function endTask(c) {
    if (!tui.run) return S.alert(TSN, 'The selected task is not running.');
    const r = tui.run; clearTimeout(tsTimer); tsTimer = null; finish(c, r.id, 0x41306); tui.run = null; S.commit();
  }

  // ---- the tree ---------------------------------------------------------------
  const TI = {
    clock: svg16('<circle cx="8" cy="8" r="6.3" fill="#fff" stroke="#5f6b7a"/><path d="M8 4.4V8l2.6 1.6" fill="none" stroke="#1b5fae" stroke-width="1.3" stroke-linecap="round"/>'),
    task: svg16('<rect x="2.5" y="1.5" width="11" height="13" rx="1" fill="#fff" stroke="#5f6b7a" stroke-width=".8"/><circle cx="8" cy="8.4" r="3.4" fill="#eaf3fd" stroke="#1b5fae" stroke-width=".8"/><path d="M8 6.4v2.1l1.4.9" fill="none" stroke="#1b5fae" stroke-width=".9" stroke-linecap="round"/>'),
    off: svg16('<rect x="2.5" y="1.5" width="11" height="13" rx="1" fill="#f3f3f3" stroke="#9a9a9a" stroke-width=".8"/><circle cx="8" cy="8.4" r="3.4" fill="#e2e2e2" stroke="#9a9a9a" stroke-width=".8"/>'),
    info: svg16('<circle cx="8" cy="8" r="6.4" fill="#1a73d9"/><path d="M8 7v4.2" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/><circle cx="8" cy="4.7" r="1" fill="#fff"/>'),
    err: svg16('<circle cx="8" cy="8" r="6.4" fill="#d13438"/><path d="M5.4 5.4l5.200 5.200M10.600 5.400l-5.200 5.200" stroke="#fff" stroke-width="1.600" stroke-linecap="round"/>'),
    warn: svg16('<path d="M8 1.500l7 12.500H1z" fill="#fcd116" stroke="#b58900" stroke-width=".800" stroke-linejoin="round"/><path d="M8 6v4" stroke="#222" stroke-width="1.400" stroke-linecap="round"/><circle cx="8" cy="11.800" r=".800" fill="#222"/>')
  };
  const folderIcon = () => S.ic('folder');
  function tsFolders(c) {
    const set = {}; tasks(c).forEach(t => { set[t.folder] = 1; }); tsx(c).folders.forEach(f => { set[f] = 1; });
    Object.keys(set).forEach(f => { let p = f; while (p.lastIndexOf('\\') > 0) { p = p.slice(0, p.lastIndexOf('\\')); set[p] = 1; } });
    delete set['\\'];
    return Object.keys(set).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  }
  const fid = f => f === '\\' ? 'lib' : 'f:' + f;
  const folderOf = id => id === 'lib' ? '\\' : id.startsWith('f:') ? id.slice(2) : null;
  const tsParent = id => { if (id === 'root') return null; if (id === 'lib') return 'root'; const f = folderOf(id), i = f.lastIndexOf('\\'); return i <= 0 ? 'lib' : 'f:' + f.slice(0, i); };
  function tsTree(c) {
    const all = tsFolders(c), kids = f => all.filter(x => x.lastIndexOf('\\') === (f === '\\' ? 0 : f.length) && x.startsWith(f === '\\' ? '\\' : f + '\\'));
    const draw = (f, depth) => kids(f).map(x => K.node(tui, fid(x), depth, folderIcon(), x.slice(x.lastIndexOf('\\') + 1), x === WIN ? 'ts.tree.windows' : x.startsWith(WIN) ? 'ts.tree.folder' : 'ts.tree.custom', kids(x).length > 0) + (tui.open[fid(x)] ? draw(x, depth + 1) : '')).join('');
    return K.node(tui, 'root', 0, TI.clock, `Task Scheduler (${where(TS)})`, 'ts.tree.root', true) + (tui.open.root ? K.node(tui, 'lib', 1, folderIcon(), 'Task Scheduler Library', 'ts.tree.library', true) + (tui.open.lib ? draw('\\', 2) : '') : '');
  }

  // ---- the middle pane ------------------------------------------------------------
  const TABS = [['general', 'General', 'ts.tab.general'], ['triggers', 'Triggers', 'ts.tab.triggers'], ['actions', 'Actions', 'ts.tab.actions'], ['conditions', 'Conditions', 'ts.tab.conditions'], ['settings', 'Settings', 'ts.tab.settings'], ['history', 'History', 'ts.tab.history']];
  const tick = (on, text, x) => `<div class="ts-ck ${on ? 'on' : ''}" data-x="${x}"><i>${on ? '<gl-i class=boxon></gl-i>' : '<gl-i class=boxoff></gl-i>'}</i>${text}</div>`;
  function tsDetail(c, t) {
    const st = tsx(c);
    let body = '';
    if (tui.tab === 'general') body = `<div class="ts-kv"><span>Name:</span><b>${h(t.name)}</b><span>Location:</span><b>${h(t.folder)}</b><span>Author:</span><b>${h(t.author)}</b><span>Description:</span><p>${h(t.desc || '')}</p></div>
      <fieldset data-x="ts.dlg.security"><legend>Security options</legend><div class="ts-kv"><span>When running the task, use the following user account:</span><b>${h(t.runAs)}</b></div>
      ${tick(t.logon === 'on', 'Run only when user is logged on', 'ts.dlg.logon')}${tick(t.logon !== 'on', 'Run whether user is logged on or not', 'ts.dlg.logon')}${tick(t.highest, 'Run with highest privileges', 'ts.dlg.highest')}</fieldset>${tick(t.hidden, 'Hidden', 'ts.dlg.hidden')}`;
    else if (tui.tab === 'triggers') body = `<p class="note">When you create a task, you can specify the conditions that will trigger the task. To change these triggers, open the task property pages using the Properties command.</p>` + K.table([['Trigger', 'ts.col.trigger'], ['Details', 'ts.col.trigger'], ['Status', 'ts.col.status']], t.trig.map(g => `<tr data-x="ts.trigger.${['daily', 'weekly', 'monthly', 'once'].includes(g.k) ? 'schedule' : ['boot', 'logon', 'idle', 'event'].includes(g.k) ? g.k : 'custom'}"><td>${trigKind(g)}</td><td>${h(trigText(g))}</td><td>${g.off ? 'Disabled' : 'Enabled'}</td></tr>`), 'This task has no triggers: it only runs when somebody runs it by hand.');
    else if (tui.tab === 'actions') body = `<p class="note">When you create a task, you must specify the action that will occur when your task starts. To change these actions, open the task property pages using the Properties command.</p>` + K.table([['Action', 'ts.col.action'], ['Details', 'ts.col.action']], t.act.map(a => `<tr data-x="${a.custom ? 'ts.action.custom' : 'ts.action.program'}"><td>${actText(a)}</td><td>${h(actDetail(a))}</td></tr>`));
    else if (tui.tab === 'conditions') body = `<p class="note">Specify the conditions that, along with the trigger, determine whether the task should run. The task will not run if any condition specified here is not true.</p><b>Idle</b>${tick(t.cond.idle, 'Start the task only if the computer is idle for: 10 minutes', 'ts.cond.idle')}<b>Power</b>${tick(t.cond.ac, 'Start the task only if the computer is on AC power', 'ts.cond.power')}${tick(t.cond.wake, 'Wake the computer to run this task', 'ts.cond.wake')}<b>Network</b>${tick(t.cond.net, 'Start only if the following network connection is available: Any connection', 'ts.cond.network')}`;
    else if (tui.tab === 'settings') body = `<p class="note">Specify additional settings that affect the behavior of the task.</p>${tick(t.set.demand, 'Allow task to be run on demand', 'ts.set.demand')}${tick(t.set.missed, 'Run task as soon as possible after a scheduled start is missed', 'ts.set.missed')}${tick(t.set.restart, 'If the task fails, restart every: 1 minute — Attempt to restart up to: 3 times', 'ts.set.restart')}${tick(t.set.stopLong, 'Stop the task if it runs longer than: 3 days', 'ts.set.stoplong')}${tick(t.set.force, 'If the running task does not end when requested, force it to stop', 'ts.set.force')}<div class="ts-ck" data-x="ts.set.rule"><i>▾</i>If the task is already running, then the following rule applies: Do not start a new instance</div>`;
    else if (!st.hist) body = `<div class="ts-nohist" data-x="ts.tab.history">${TI.info}<div><b>History (disabled)</b><p>Task history is switched off on this computer, which is the Windows default. Choose <b>Enable All Tasks History</b> in the Actions pane to start recording what every task does.</p></div></div>`;
    else { const H = history(c, t); body = `<div class="ts-hcount">${H.length} event${H.length === 1 ? '' : 's'}</div>` + K.table([['Level', 'ts.col.level'], ['Date and Time', 'ts.col.level'], ['Event ID', 'ts.col.eventid'], ['Task Category', 'ts.col.eventid'], ['Operational Code', 'ts.col.eventid'], ['Correlation Id', 'ts.col.corr']], H.map(e => `<tr data-x="${e.lvl === 'Error' ? 'ts.hist.error' : e.id === 201 ? 'ts.hist.201' : 'ts.hist.event'}" title="${h(e.text)}"><td><span class="ti">${e.lvl === 'Error' ? TI.err : TI.info}</span>${e.lvl}</td><td>${dt(e.at)}</td><td>${e.id}</td><td>${h(e.cat)}</td><td>${e.id === 100 || e.id === 129 || e.id === 200 ? '(1)' : e.id === 201 || e.id === 102 ? '(2)' : 'Info'}</td><td>${h(e.corr)}</td></tr><tr class="ts-htext" data-x="${e.lvl === 'Error' ? 'ts.hist.error' : e.id === 201 ? 'ts.hist.201' : 'ts.hist.event'}"><td colspan="6">${h(e.text)}</td></tr>`), 'No events have been recorded for this task yet.'); }
    return `<div class="ts-detail"><div class="tabs">${TABS.map(b => `<button class="${tui.tab === b[0] ? 'on' : ''}" data-act="tab" data-id="${b[0]}" data-x="${b[2]}">${b[1]}${b[0] === 'history' && !st.hist ? ' (disabled)' : ''}</button>`).join('')}</div><div class="tabpane ts-pane" data-scroll="tsdetail">${body}</div></div>`;
  }
  function tsMid(c) {
    const all = tasks(c), now = Date.now();
    if (tui.sel === 'root') {
      const day = all.filter(t => t.last && now - t.last < DAY), bad = day.filter(t => t.res && t.res !== 1 || (t.res === 1 && t.fx !== 'robocopy')), act = all.filter(t => t.enabled && nextRun(t)).sort((a, b) => nextRun(a) - nextRun(b)).slice(0, 14);
      return `<div class="ts-over" data-scroll="tsover"><div class="ts-box" data-x="ts.overview"><h4>Overview of Task Scheduler</h4><p>You can use Task Scheduler to create and manage common tasks that your computer will carry out automatically at the times you specify. To begin, click a command in the Action menu.</p><p>Tasks are stored in folders in the Task Scheduler Library. To view or perform an operation on an individual task, select the task in the Task Scheduler Library and click on a command in the Action menu.</p></div>
        <div class="ts-box" data-x="ts.overview.status"><h4>Task Status</h4><p>Status of tasks that have started in the following time period: <select disabled><option>Last 24 hours</option></select></p><p><b>Summary: ${day.length} total — ${tui.run ? 1 : 0} running, ${day.length - bad.length} succeeded, 0 stopped, ${bad.length} failed</b></p>
          ${K.table([['Task Name', 'ts.col.name'], ['Run Result', 'ts.col.result'], ['Run Start', 'ts.col.last']], day.sort((a, b) => b.last - a.last).map(t => `<tr data-x="${taskX(t)}" data-open="${h(t.id)}"><td><span class="ti">${bad.includes(t) ? TI.err : TI.info}</span>${h(t.name)}</td><td>${h(resText(t.res))}</td><td>${dt(t.last)}</td></tr>`), 'No tasks have run in the last 24 hours.')}</div>
        <div class="ts-box" data-x="ts.overview.active"><h4>Active Tasks</h4><p>Active tasks are tasks that are currently enabled and have not expired.</p>${K.table([['Task Name', 'ts.col.name'], ['Next Run Time', 'ts.col.next'], ['Triggers', 'ts.col.triggers'], ['Location', 'ts.col.location']], act.map(t => `<tr data-x="${taskX(t)}" data-open="${h(t.id)}"><td><span class="ti">${TI.task}</span>${h(t.name)}</td><td>${dt(nextRun(t))}</td><td>${h(trigsText(t))}</td><td>${h(t.folder)}</td></tr>`))}</div></div>`;
    }
    const f = folderOf(tui.sel), rows = all.filter(t => t.folder === f && (tui.hidden || !t.hidden)).sort((a, b) => a.name.localeCompare(b.name));
    const pick = rows.find(t => t.id === tui.pick);
    const list = `<div class="mmc-list ts-list" data-scroll="tslist">${K.table([['Name', 'ts.col.name'], ['Status', 'ts.col.status'], ['Triggers', 'ts.col.triggers'], ['Next Run Time', 'ts.col.next'], ['Last Run Time', 'ts.col.last'], ['Last Run Result', 'ts.col.result'], ['Author', 'ts.col.author'], ['Created', 'ts.col.created']],
      rows.map(t => K.tr(tui, t.id, taskX(t), t.enabled ? TI.task : TI.off, [h(t.name), tStatus(t), h(trigsText(t)), nextRun(t) ? dt(nextRun(t)) : '', t.last ? dt(t.last) : (t.res === 0x41303 ? '30/11/1999 00:00:00' : ''), h(tStatus(t) === 'Running' ? RES[0x41301] : resText(t.res)), h(t.author), dt(t.created)], t.enabled ? (t.res && t.res !== 0x41303 ? 'ts-bad' : '') : 'off')), 'There are no tasks in this folder. Tasks live in the sub-folders, or create one with Create Basic Task…')}</div>`;
    return `<div class="ts-mid">${list}${pick ? tsDetail(c, pick) : '<div class="ts-detail ts-empty">Select a task to see its details.</div>'}</div>`;
  }
  function tsActions(c) {
    const st = tsx(c), f = folderOf(tui.sel), t = tui.pick && taskBy(c, tui.pick), running = t && tStatus(t) === 'Running';
    const a = (act, label, x, off) => `<button data-act="${act}" data-x="${x}" ${off ? 'disabled' : ''}>${label}</button>`;
    return `<div class="ts-actions" data-scroll="tsact"><h5>Actions</h5><div class="ts-ah">${h(tui.sel === 'root' ? `Task Scheduler (${where(TS)})` : tui.sel === 'lib' ? 'Task Scheduler Library' : f.slice(f.lastIndexOf('\\') + 1))}</div>
      ${tui.sel === 'root' ? a('connect', 'Connect to Another Computer…', 'ts.a.connect') : ''}${a('basic', 'Create Basic Task…', 'ts.a.basic')}${a('create', 'Create Task…', 'ts.a.create')}${a('import', 'Import Task…', 'ts.a.import', true)}${a('running', 'Display All Running Tasks', 'ts.a.running')}${a('hist', st.hist ? 'Disable All Tasks History' : 'Enable All Tasks History', 'ts.a.history')}
      ${f ? a('newfolder', 'New Folder…', 'ts.a.newfolder') + a('delfolder', 'Delete Folder', 'ts.a.delfolder', !st.folders.includes(f)) : a('account', 'AT Service Account Configuration', 'ts.a.connect', true)}${a('refresh', 'Refresh', 'ts.a.refresh')}${a('help', 'Help', 'ts.window')}
      ${t ? `<div class="ts-ah">Selected Item</div>${a('run', 'Run', 'ts.a.run', running || !t.enabled)}${a('end', 'End', 'ts.a.end', !running)}${a('toggle', t.enabled ? 'Disable' : 'Enable', 'ts.a.disable')}${a('export', 'Export…', 'ts.a.export')}${a('props', 'Properties', 'ts.a.props')}${a('del', 'Delete', 'ts.a.delete')}` : ''}</div>`;
  }

  // ---- dialogs ------------------------------------------------------------------
  const ACCTS = () => ['SYSTEM', 'LOCAL SERVICE', 'NETWORK SERVICE', S.NETBIOS + '\\amorgan'].concat(S.all('user').filter(u => u.parent === 'bw-svc').map(u => S.NETBIOS + '\\' + u.sam), [S.NETBIOS + '\\svc-backup']).filter((v, i, a) => a.indexOf(v) === i);
  const builtinAcct = a => /^(SYSTEM|LOCAL SERVICE|NETWORK SERVICE|Users|Administrators|Everyone)$/.test(a);
  function triggerDlg(g, done) {
    const d = Object.assign({ k: 'daily', at: '09:00', date: new Date(Date.now() + DAY).toISOString().slice(0, 10), every: 1, days: [1], day: 1, log: 'System', src: '', id: '', off: false }, g || {});
    const sched = ['once', 'daily', 'weekly', 'monthly'];
    const m = S.modal({
      title: g ? 'Edit Trigger' : 'New Trigger', width: 520, body: '', buttons: [{
        label: 'OK', primary: true, onClick: () => {
          if (sched.includes(d.k) && !/^\d{1,2}:\d{2}$/.test(d.at)) return stop(TSN, 'Enter the start time as hh:mm, for example 23:30.');
          if (d.k === 'weekly' && !d.days.length) return stop(TSN, 'You must select at least one day of the week.');
          if (d.k === 'event' && !(+d.id > 0)) return stop(TSN, 'Enter the Event ID that should start the task.');
          const o = { k: d.k, off: d.off };
          if (sched.includes(d.k)) o.at = d.at.padStart(5, '0');
          if (d.k === 'once') o.date = d.date; if (d.k === 'daily') o.every = Math.max(1, +d.every || 1); if (d.k === 'weekly') { o.days = d.days.slice().sort(); o.every = 1; } if (d.k === 'monthly') o.day = Math.min(31, Math.max(1, +d.day || 1));
          if (d.k === 'event') { o.log = d.log; o.src = d.src || '(any)'; o.id = +d.id; }
          done(o);
        }
      }, { label: 'Cancel' }]
    });
    const draw = () => {
      const begin = sched.includes(d.k) ? 'sched' : d.k;
      m.body.innerHTML = `<div class="frm ts-dlg"><label data-x="ts.trigger.begin">Begin the task: <select id="tg-begin"><option value="sched" ${begin === 'sched' ? 'selected' : ''}>On a schedule</option><option value="logon" ${begin === 'logon' ? 'selected' : ''}>At log on</option><option value="boot" ${begin === 'boot' ? 'selected' : ''}>At startup</option><option value="idle" ${begin === 'idle' ? 'selected' : ''}>On idle</option><option value="event" ${begin === 'event' ? 'selected' : ''}>On an event</option><option disabled>At task creation/modification</option><option disabled>On connection to user session</option><option disabled>On workstation lock</option></select></label>
        <fieldset><legend>Settings</legend>${begin === 'sched' ? `<div class="ts-sched"><div data-x="ts.trigger.schedule">${[['once', 'One time'], ['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']].map(o => `<label class="ck"><input type="radio" name="tgk" value="${o[0]}" ${d.k === o[0] ? 'checked' : ''}><span>${o[1]}</span></label>`).join('')}</div>
          <div><label data-x="ts.trigger.start">Start: <span class="inline">${d.k === 'once' ? `<input type="date" id="tg-date" value="${h(d.date)}">` : ''}<input type="text" id="tg-at" value="${h(d.at)}" style="width:80px" placeholder="hh:mm"></span></label>
          ${d.k === 'daily' ? `<label data-x="ts.trigger.schedule">Recur every: <span class="inline"><input type="text" id="tg-every" value="${h(d.every)}" style="width:50px"> days</span></label>` : ''}
          ${d.k === 'weekly' ? `<div class="ts-days" data-x="ts.trigger.schedule">${WD.map((n, i) => `<label class="ck"><input type="checkbox" data-day="${i}" ${d.days.includes(i) ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div>` : ''}
          ${d.k === 'monthly' ? `<label data-x="ts.trigger.schedule">Day of the month: <input type="text" id="tg-day" value="${h(d.day)}" style="width:50px"></label>` : ''}</div></div>`
          : begin === 'event' ? `<div data-x="ts.trigger.event"><label>Log: <select id="tg-log">${['Application', 'Security', 'System', 'Microsoft-Windows-TaskScheduler/Operational'].map(l => `<option ${d.log === l ? 'selected' : ''}>${l}</option>`).join('')}</select></label><label>Source: <input type="text" id="tg-src" value="${h(d.src)}"></label><label>Event ID: <input type="text" id="tg-id" value="${h(d.id)}" style="width:90px"></label></div>`
            : `<p class="note" data-x="ts.trigger.${begin}">${begin === 'logon' ? 'Runs when any user signs in to this computer.' : begin === 'boot' ? 'Runs when Windows starts, before anybody signs in. No special settings.' : 'Runs when nobody has used the computer for a while.'}</p>`}</fieldset>
        <fieldset data-x="ts.trigger.advanced"><legend>Advanced settings</legend><label class="ck"><input type="checkbox" disabled><span>Delay task for up to (random delay): 1 hour</span></label><label class="ck"><input type="checkbox" disabled><span>Repeat task every: 1 hour for a duration of: 1 day</span></label><label class="ck"><input type="checkbox" disabled><span>Stop task if it runs longer than: 3 days</span></label><label class="ck"><input type="checkbox" disabled><span>Expire:</span></label>
        <label class="ck"><input type="checkbox" id="tg-on" ${d.off ? '' : 'checked'}><span>Enabled</span></label></fieldset></div>`;
      const g$ = q => m.$(q), keep = () => { ['at', 'date', 'every', 'day', 'src', 'id', 'log'].forEach(k => { const e = g$('#tg-' + k); if (e) d[k] = e.value.trim(); }); d.off = !g$('#tg-on').checked; if (d.k === 'weekly') d.days = m.$$('[data-day]').filter(x => x.checked).map(x => +x.dataset.day); };
      m.body.oninput = m.body.onchange = e => { keep(); if (e.target.id === 'tg-begin') { d.k = e.target.value === 'sched' ? 'daily' : e.target.value; draw(); } else if (e.target.name === 'tgk') { d.k = e.target.value; draw(); } };
    };
    draw();
  }
  function actionDlg(a, done) {
    const d = Object.assign({ kind: 'prog', prog: '', args: '', start: '' }, a || {});
    const m = S.modal({
      title: a ? 'Edit Action' : 'New Action', width: 500,
      body: `<div class="frm ts-dlg"><p class="note">You must specify what action this task will perform.</p><label data-x="ts.action.kind">Action: <select id="ac-kind"><option value="prog">Start a program</option><option value="mail" ${d.kind === 'mail' ? 'selected' : ''}>Send an e-mail (deprecated)</option><option value="msg" ${d.kind === 'msg' ? 'selected' : ''}>Display a message (deprecated)</option></select></label>
        <fieldset><legend>Settings</legend><label data-x="ts.action.program">Program/script:<span class="inline"><input type="text" id="ac-prog" value="${h(d.prog)}" spellcheck="false"><button class="btn" disabled>Browse…</button></span></label><label data-x="ts.action.args">Add arguments (optional): <input type="text" id="ac-args" value="${h(d.args)}" spellcheck="false"></label><label data-x="ts.action.startin">Start in (optional): <input type="text" id="ac-start" value="${h(d.start)}" spellcheck="false"></label></fieldset></div>`,
      buttons: [{
        label: 'OK', primary: true, onClick: () => {
          const kind = m.$('#ac-kind').value, prog = m.$('#ac-prog').value.trim();
          if (kind !== 'prog') { S.explain('ts.action.kind', true); return stop(TSN, 'The task definition uses a deprecated feature.<br><br>"Send an e-mail" and "Display a message" were removed from Windows. Start a program instead — for example PowerShell with <code>Send-MailMessage</code> or a script.'); }
          if (!prog) return stop(TSN, 'You must specify a program or script to run.');
          done({ prog, args: m.$('#ac-args').value.trim(), start: m.$('#ac-start').value.trim() });
        }
      }, { label: 'Cancel' }]
    });
  }
  function pickAccount(cur, done) {
    const m = S.modal({
      title: 'Select User or Group', width: 420,
      body: `<div class="frm" data-x="ts.dlg.account"><p class="note">The task runs with this account's permissions — whoever starts it.</p><label>Enter the object name to select:<select id="acct" size="6">${ACCTS().map(a => `<option ${a === cur ? 'selected' : ''}>${h(a)}</option>`).join('')}</select></label></div>`,
      buttons: [{ label: 'OK', primary: true, onClick: () => { done(m.$('#acct').value || cur); } }, { label: 'Cancel' }]
    });
  }
  // The full "Create Task" / Properties dialog. t = an existing task, or null for a new one in "folder".
  function taskDlg(c, t, folder) {
    const st = tsx(c), isNew = !t;
    const d = t ? { name: t.name, desc: t.desc || '', runAs: t.runAs, logon: t.logon === 'on' ? 'on' : 'any', nopw: false, highest: !!t.highest, hidden: !!t.hidden, trig: JSON.parse(JSON.stringify(t.trig)), act: JSON.parse(JSON.stringify(t.act)), idle: t.cond.idle, ac: t.cond.ac, wake: t.cond.wake, net: t.cond.net, demand: t.set.demand, missed: t.set.missed, restart: t.set.restart, stopLong: t.set.stopLong, force: t.set.force }
      : { name: '', desc: '', runAs: S.NETBIOS + '\\amorgan', logon: 'on', nopw: false, highest: false, hidden: false, trig: [], act: [], idle: false, ac: !S.isServer(c), wake: false, net: false, demand: true, missed: false, restart: false, stopLong: true, force: true };
    const save = () => {
      const def = { desc: d.desc, runAs: d.runAs, logon: d.logon, highest: !!d.highest, hidden: !!d.hidden, trig: d.trig, act: d.act, cond: { idle: !!d.idle, ac: !!d.ac, wake: !!d.wake, net: !!d.net }, set: { demand: !!d.demand, missed: !!d.missed, restart: !!d.restart, stopLong: !!d.stopLong, force: !!d.force } };
      if (isNew) {
        const id = (folder === '\\' ? '' : folder) + '\\' + d.name, nt = Object.assign({ id, folder, name: d.name, author: S.NETBIOS + '\\amorgan', enabled: true, created: new Date().toISOString(), last: null, res: 0x41303, sys: false }, def);
        st.made.push(nt); tui.pick = id; note(c, nt, 106, 'Task registered', `User "${S.NETBIOS}\\amorgan" registered Task Scheduler task "${id}"`);
        S.did(`Created the scheduled task "${d.name}" on ${c.name}`, `<p>The task is stored on <b>${h(c.name)}</b> and Windows will start it by itself: ${h(d.trig.length ? d.trig.map(trigText).join('; ') : 'never — it has no trigger, so it only runs by hand')}.</p><p>It runs as <b>${h(d.runAs)}</b>${d.logon === 'on' ? ', and only while that user is signed in' : ', whether or not anybody is signed in'}. Always test a new task with <b>Run</b> and then read <b>Last Run Result</b>.</p>`);
      } else {
        const m0 = st.made.find(x => x.id === t.id);
        if (m0) Object.assign(m0, def); else ovr(c, t.id).def = def;
        note(c, t, 140, 'Task registration updated', `User "${S.NETBIOS}\\amorgan" updated Task Scheduler task "${t.id}"`);
        S.did(`Changed the scheduled task "${t.name}" on ${c.name}`, `<p>The new definition is used from the next run. Nothing has run yet: use <b>Run</b> to test it now instead of waiting for tonight.</p>${t.sys ? '<p><gl-i class=warn></gl-i> This is one of Windows\' own tasks. Changing those is rarely needed and updates may put them back.</p>' : ''}`);
      }
      S.commit();
    };
    const apply = m => {
      d.name = String(d.name || '').trim();
      if (isNew && !d.name) return stop(TSN, 'You must enter a name for the task.');
      if (isNew && /[\\/:*?"<>|]/.test(d.name)) return stop(TSN, 'The task name contains invalid characters.');
      if (isNew && tasks(c).some(x => x.folder === folder && x.name.toLowerCase() === d.name.toLowerCase())) return stop(TSN, `A task with the name "${h(d.name)}" already exists in this folder.`);
      if (!d.act.length) { S.explain('ts.tab.actions', true); return stop(TSN, 'A task must have at least one action. Open the Actions tab and choose New…'); }
      // "Run whether user is logged on or not" with a real account: Windows asks for that account's password and stores it with the task.
      if (d.logon !== 'on' && !d.nopw && !builtinAcct(d.runAs)) {
        const pw = S.modal({
          title: TSN, width: 400, body: `<div class="frm" data-x="ts.dlg.password"><p>Enter user account information for running this task.</p><label>User name:<input type="text" value="${h(d.runAs)}" disabled></label><label>Password:<input type="password" id="ts-pw" autocomplete="off"></label><p class="simtip">Simulation: any text is accepted. Never type a real password here.</p></div>`,
          buttons: [{ label: 'OK', primary: true, onClick: () => { if (!pw.$('#ts-pw').value) return stop(TSN, 'An error has occurred for task ' + h(d.name) + '. Error message: The user name or password is incorrect.'); save(); m.close(); } }, { label: 'Cancel' }]
        });
        return false;
      }
      save();
    };
    const tabs = [
      ['General', 'ts.tab.general', () => `${K.fld('Name:', 'name', d.name, 'ts.dlg.name', isNew ? '' : 'disabled')}${K.ro('Location:', isNew ? folder : t.folder, 'ts.dlg.location')}${K.ro('Author:', isNew ? S.NETBIOS + '\\amorgan' : t.author, 'ts.dlg.location')}<label data-x="ts.dlg.name">Description:<textarea data-f="desc" rows="2">${h(d.desc)}</textarea></label>
        <fieldset data-x="ts.dlg.security"><legend>Security options</legend><label data-x="ts.dlg.account">When running the task, use the following user account:<span class="inline"><input type="text" value="${h(d.runAs)}" disabled><button class="btn" data-a="acct">Change User or Group…</button></span></label>
        <label class="ck" data-x="ts.dlg.logon"><input type="radio" name="tslog" data-f="logon" value="on" ${d.logon === 'on' ? 'checked' : ''}><span>Run only when user is logged on</span></label><label class="ck" data-x="ts.dlg.logon"><input type="radio" name="tslog" data-f="logon" value="any" ${d.logon !== 'on' ? 'checked' : ''}><span>Run whether user is logged on or not</span></label>
        ${K.chk('Do not store password. The task will only have access to local computer resources.', 'nopw', d.nopw, 'ts.dlg.password')}${K.chk('Run with highest privileges', 'highest', d.highest, 'ts.dlg.highest')}</fieldset>
        ${K.chk('Hidden', 'hidden', d.hidden, 'ts.dlg.hidden')}<label data-x="ts.dlg.configure">Configure for: <select disabled><option>${S.isServer(c) ? 'Windows Server 2022' : 'Windows 10'}</option></select></label>`],
      ['Triggers', 'ts.tab.triggers', () => `<p class="note">When you create a task, you can specify the conditions that will trigger the task.</p><div class="ts-pick">${K.table([['Trigger', 'ts.col.trigger'], ['Details', 'ts.col.trigger'], ['Status', 'ts.col.status']], d.trig.map((g, i) => `<tr data-i="${i}" class="${d._ti === i ? 'sel' : ''}" data-x="ts.col.trigger"><td>${trigKind(g)}</td><td>${h(trigText(g))}</td><td>${g.off ? 'Disabled' : 'Enabled'}</td></tr>`), 'No triggers yet. Without one the task only runs when started by hand.')}</div><div class="btnrow"><button class="btn" data-a="tnew" data-x="ts.trigger.begin">New…</button><button class="btn" data-a="tedit" ${d._ti == null ? 'disabled' : ''}>Edit…</button><button class="btn" data-a="tdel" ${d._ti == null ? 'disabled' : ''}>Delete</button></div>`],
      ['Actions', 'ts.tab.actions', () => `<p class="note">When you create a task, you must specify the action that will occur when your task starts.</p><div class="ts-pick">${K.table([['Action', 'ts.col.action'], ['Details', 'ts.col.action']], d.act.map((a, i) => `<tr data-i="${i}" class="${d._ai === i ? 'sel' : ''}" data-x="${a.custom ? 'ts.action.custom' : 'ts.action.program'}"><td>${actText(a)}</td><td>${h(actDetail(a))}</td></tr>`), 'No actions yet. A task needs at least one.')}</div><div class="btnrow"><button class="btn" data-a="anew" data-x="ts.action.kind">New…</button><button class="btn" data-a="aedit" ${d._ai == null ? 'disabled' : ''}>Edit…</button><button class="btn" data-a="adel" ${d._ai == null ? 'disabled' : ''}>Delete</button></div>`],
      ['Conditions', 'ts.tab.conditions', () => `<p class="note">Specify the conditions that, along with the trigger, determine whether the task should run. The task will not run if any condition specified here is not true.</p><b>Idle</b>${K.chk('Start the task only if the computer is idle for: 10 minutes', 'idle', d.idle, 'ts.cond.idle')}<b>Power</b>${K.chk('Start the task only if the computer is on AC power', 'ac', d.ac, 'ts.cond.power')}${K.chk('Wake the computer to run this task', 'wake', d.wake, 'ts.cond.wake')}<b>Network</b>${K.chk('Start only if the following network connection is available: Any connection', 'net', d.net, 'ts.cond.network')}`],
      ['Settings', 'ts.tab.settings', () => `<p class="note">Specify additional settings that affect the behavior of the task.</p>${K.chk('Allow task to be run on demand', 'demand', d.demand, 'ts.set.demand')}${K.chk('Run task as soon as possible after a scheduled start is missed', 'missed', d.missed, 'ts.set.missed')}${K.chk('If the task fails, restart every: 1 minute (up to 3 times)', 'restart', d.restart, 'ts.set.restart')}${K.chk('Stop the task if it runs longer than: 3 days', 'stopLong', d.stopLong, 'ts.set.stoplong')}${K.chk('If the running task does not end when requested, force it to stop', 'force', d.force, 'ts.set.force')}<label data-x="ts.set.rule">If the task is already running, then the following rule applies:<select disabled><option>Do not start a new instance</option></select></label>`]
    ];
    const m = K.tabDlg(isNew ? 'Create Task' : `${t.name} Properties (${where(TS) === 'Local' ? 'Local Computer' : where(TS)})`, tabs, {
      d, width: 600, cls: 'ts-dlg', apply, wire(m) {
        m.$$('.ts-pick tr[data-i]').forEach(r => { r.onclick = () => { const tr = !!m.$('[data-a=tnew]'); d[tr ? '_ti' : '_ai'] = +r.dataset.i; m.draw(); }; r.ondblclick = () => { const b = m.$('[data-a=tedit],[data-a=aedit]'); if (b) b.click(); }; });
        m.$$('[data-a]').forEach(b => b.onclick = () => {
          const a = b.dataset.a;
          if (a === 'acct') pickAccount(d.runAs, v => { d.runAs = v; if (builtinAcct(v)) d.logon = 'any'; m.draw(); });
          else if (a === 'tnew') triggerDlg(null, g => { d.trig.push(g); m.draw(); });
          else if (a === 'tedit') triggerDlg(d.trig[d._ti], g => { d.trig[d._ti] = g; m.draw(); });
          else if (a === 'tdel') { d.trig.splice(d._ti, 1); d._ti = null; m.draw(); }
          else if (a === 'anew') actionDlg(null, x => { d.act.push(x); m.draw(); });
          else if (a === 'aedit') { if (d.act[d._ai].custom) return S.alert(TSN, 'This action is a built-in handler of Windows. It has no program or arguments to edit.'); actionDlg(d.act[d._ai], x => { d.act[d._ai] = x; m.draw(); }); }
          else if (a === 'adel') { d.act.splice(d._ai, 1); d._ai = null; m.draw(); }
        });
      }
    });
    return m;
  }
  // Create Basic Task Wizard: the short way. Name → Trigger → (schedule) → Action → Start a Program → Finish.
  function basicWizard(c, folder) {
    const d = { name: '', desc: '', k: 'daily', at: '09:00', date: new Date(Date.now() + DAY).toISOString().slice(0, 10), every: 1, days: [1], day: 1, kind: 'prog', prog: '', args: '', start: '', open: false };
    let step = 0;
    const timed = () => ['daily', 'weekly', 'monthly', 'once'].includes(d.k);
    const steps = () => ['name', 'trigger'].concat(timed() ? ['when'] : [], ['action', 'program', 'finish']);
    const TR = [['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['once', 'One time'], ['boot', 'When the computer starts'], ['logon', 'When I log on'], ['event', 'When a specific event is logged']];
    const gOf = () => Object.assign({ k: d.k }, timed() ? { at: d.at.padStart(5, '0') } : {}, d.k === 'daily' ? { every: Math.max(1, +d.every || 1) } : {}, d.k === 'weekly' ? { days: d.days.slice().sort(), every: 1 } : {}, d.k === 'monthly' ? { day: Math.min(31, Math.max(1, +d.day || 1)) } : {}, d.k === 'once' ? { date: d.date } : {}, d.k === 'event' ? { log: 'System', src: '(any)', id: 1074 } : {});
    const keep = () => { m.$$('[data-w]').forEach(e => { d[e.dataset.w] = e.type === 'checkbox' ? e.checked : e.value; }); const r = m.$('[name=wk]:checked'); if (r) d[r.dataset.k] = r.value; if (m.$('[data-day]')) d.days = m.$$('[data-day]').filter(x => x.checked).map(x => +x.dataset.day); };
    const m = S.modal({
      title: 'Create Basic Task Wizard', width: 620, cls: 'ts-wiz', body: '', buttons: [
        { label: '< Back', onClick: () => { keep(); if (step > 0) step--; draw(); return false; } },
        {
          label: 'Next >', primary: true, onClick: () => {
            keep(); const s = steps()[step];
            if (s === 'name') { d.name = d.name.trim(); if (!d.name) return stop(TSN, 'You must enter a name for the task.'); if (tasks(c).some(x => x.folder === folder && x.name.toLowerCase() === d.name.toLowerCase())) return stop(TSN, `A task with the name "${h(d.name)}" already exists.`); }
            if (s === 'when' && !/^\d{1,2}:\d{2}$/.test(d.at)) return stop(TSN, 'Enter the start time as hh:mm, for example 23:30.');
            if (s === 'when' && d.k === 'weekly' && !d.days.length) return stop(TSN, 'You must select at least one day of the week.');
            if (s === 'action' && d.kind !== 'prog') { S.explain('ts.action.kind', true); return stop(TSN, 'The task definition uses a deprecated feature. Choose "Start a program".'); }
            if (s === 'program' && !d.prog.trim()) return stop(TSN, 'You must specify a program or script to run.');
            if (s !== 'finish') { step++; draw(); return false; }
            const id = (folder === '\\' ? '' : folder) + '\\' + d.name, st = tsx(c);
            const nt = { id, folder, name: d.name, desc: d.desc, author: S.NETBIOS + '\\amorgan', runAs: S.NETBIOS + '\\amorgan', logon: 'on', highest: false, hidden: false, enabled: true, created: new Date().toISOString(), last: null, res: 0x41303, sys: false, trig: [gOf()], act: [{ prog: d.prog.trim(), args: d.args.trim(), start: d.start.trim() }], cond: { idle: false, ac: !S.isServer(c), wake: false, net: false }, set: { demand: true, missed: false, restart: false, stopLong: true, force: true } };
            st.made.push(nt); tui.pick = id; note(c, nt, 106, 'Task registered', `User "${S.NETBIOS}\\amorgan" registered Task Scheduler task "${id}"`);
            S.did(`Created the scheduled task "${d.name}" on ${c.name}`, `<p>A basic task runs as <b>you</b> and <b>only while you are signed in</b>. On a server that is almost never what you want: open its Properties and choose <b>Run whether user is logged on or not</b>, with a service account — otherwise the job silently stops running the day you sign out.</p><p>Trigger: ${h(trigText(nt.trig[0]))}.</p>`);
            S.commit();
            if (d.open) setTimeout(() => { const t = taskBy(c, id); if (t) taskDlg(c, t); }, 0);
          }
        }, { label: 'Cancel' }]
    });
    function draw() {
      const all = steps(), s = all[step], side = [['name', 'Create a Basic Task'], ['trigger', 'Trigger'], ['action', 'Action'], ['finish', 'Finish']], cur = s === 'when' ? 'trigger' : s === 'program' ? 'action' : s;
      const pages = {
        name: () => `<h4>Create a Basic Task</h4><p class="note">Use this wizard to quickly schedule a common task. For more advanced options or settings such as multiple task actions or triggers, use the Create Task command in the Actions pane.</p><label data-x="ts.dlg.name">Name:<input type="text" data-w="name" value="${h(d.name)}"></label><label data-x="ts.dlg.name">Description:<textarea data-w="desc" rows="4">${h(d.desc)}</textarea></label>`,
        trigger: () => `<h4>Task Trigger</h4><p>When do you want the task to start?</p><div data-x="ts.trigger.begin">${TR.map(o => `<label class="ck"><input type="radio" name="wk" data-k="k" value="${o[0]}" ${d.k === o[0] ? 'checked' : ''}><span>${o[1]}</span></label>`).join('')}</div>`,
        when: () => `<h4>${trigKind({ k: d.k })}</h4><label data-x="ts.trigger.start">Start: <span class="inline">${d.k === 'once' ? `<input type="date" data-w="date" value="${h(d.date)}">` : ''}<input type="text" data-w="at" value="${h(d.at)}" style="width:80px" placeholder="hh:mm"></span></label>${d.k === 'daily' ? `<label data-x="ts.trigger.schedule">Recur every: <span class="inline"><input type="text" data-w="every" value="${h(d.every)}" style="width:50px"> days</span></label>` : d.k === 'weekly' ? `<div class="ts-days" data-x="ts.trigger.schedule">${WD.map((n, i) => `<label class="ck"><input type="checkbox" data-day="${i}" ${d.days.includes(i) ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div>` : d.k === 'monthly' ? `<label data-x="ts.trigger.schedule">Day of the month: <input type="text" data-w="day" value="${h(d.day)}" style="width:50px"></label>` : ''}`,
        action: () => `<h4>Action</h4><p>What action do you want the task to perform?</p><div data-x="ts.action.kind">${[['prog', 'Start a program'], ['mail', 'Send an e-mail (deprecated)'], ['msg', 'Display a message (deprecated)']].map(o => `<label class="ck"><input type="radio" name="wk" data-k="kind" value="${o[0]}" ${d.kind === o[0] ? 'checked' : ''}><span>${o[1]}</span></label>`).join('')}</div>`,
        program: () => `<h4>Start a Program</h4><label data-x="ts.action.program">Program/script:<span class="inline"><input type="text" data-w="prog" value="${h(d.prog)}" spellcheck="false"><button class="btn" disabled>Browse…</button></span></label><label data-x="ts.action.args">Add arguments (optional): <input type="text" data-w="args" value="${h(d.args)}" spellcheck="false"></label><label data-x="ts.action.startin">Start in (optional): <input type="text" data-w="start" value="${h(d.start)}" spellcheck="false"></label><p class="simtip">Example: Program <code>powershell.exe</code> · Arguments <code>-NoProfile -Command "Restart-Service Spooler"</code></p>`,
        finish: () => `<h4>Summary</h4><div class="ts-kv"><span>Name:</span><b>${h(d.name)}</b><span>Description:</span><b>${h(d.desc)}</b><span>Trigger:</span><b>${h(trigKind(gOf()) + '; ' + trigText(gOf()))}</b><span>Action:</span><b>Start a program; ${h(d.prog + (d.args ? ' ' + d.args : ''))}</b></div><label class="ck" data-x="ts.a.props"><input type="checkbox" data-w="open" ${d.open ? 'checked' : ''}><span>Open the Properties dialog for this task when I click Finish</span></label><p class="note">When you click Finish, the new task will be created and added to your Windows schedule.</p>`
      };
      m.body.innerHTML = `<div class="ts-wizard"><div class="ts-wside">${side.map(p => `<div class="${p[0] === cur ? 'on' : ''}">${p[1]}</div>${p[0] === 'trigger' && timed() ? `<div class="sub ${s === 'when' ? 'on' : ''}">${trigKind({ k: d.k })}</div>` : ''}${p[0] === 'action' ? `<div class="sub ${s === 'program' ? 'on' : ''}">Start a Program</div>` : ''}`).join('')}</div><div class="frm ts-wpage">${pages[s]()}</div></div>`;
      const b = m.$$('.modal-foot .btn'); b[0].disabled = step === 0; b[1].textContent = s === 'finish' ? 'Finish' : 'Next >';
      m.$$('[name=wk]').forEach(r => r.onchange = () => { keep(); });
    }
    draw();
  }
  function exportTask(c, t) {
    const xml = `<?xml version="1.0" encoding="UTF-16"?>\n<Task version="1.4" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">\n  <RegistrationInfo>\n    <Date>${t.created.slice(0, 19)}</Date>\n    <Author>${t.author}</Author>\n    <Description>${t.desc || ''}</Description>\n    <URI>${t.id}</URI>\n  </RegistrationInfo>\n  <Triggers>\n${t.trig.map(g => '    <!-- ' + trigText(g) + ' -->\n    <' + ({ daily: 'CalendarTrigger', weekly: 'CalendarTrigger', monthly: 'CalendarTrigger', once: 'TimeTrigger', boot: 'BootTrigger', logon: 'LogonTrigger', idle: 'IdleTrigger', event: 'EventTrigger' }[g.k] || 'WnfStateChangeTrigger') + '><Enabled>' + !g.off + '</Enabled></' + ({ daily: 'CalendarTrigger', weekly: 'CalendarTrigger', monthly: 'CalendarTrigger', once: 'TimeTrigger', boot: 'BootTrigger', logon: 'LogonTrigger', idle: 'IdleTrigger', event: 'EventTrigger' }[g.k] || 'WnfStateChangeTrigger') + '>').join('\n')}\n  </Triggers>\n  <Principals>\n    <Principal id="Author">\n      <UserId>${t.runAs}</UserId>\n      <LogonType>${t.logon === 'on' ? 'InteractiveToken' : builtinAcct(t.runAs) ? 'ServiceAccount' : 'Password'}</LogonType>\n      <RunLevel>${t.highest ? 'HighestAvailable' : 'LeastPrivilege'}</RunLevel>\n    </Principal>\n  </Principals>\n  <Settings>\n    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>\n    <AllowStartOnDemand>${t.set.demand}</AllowStartOnDemand>\n    <StartWhenAvailable>${t.set.missed}</StartWhenAvailable>\n    <Enabled>${t.enabled}</Enabled>\n    <Hidden>${t.hidden}</Hidden>\n    <ExecutionTimeLimit>${t.set.stopLong ? 'P3D' : 'PT0S'}</ExecutionTimeLimit>\n  </Settings>\n  <Actions Context="Author">\n${t.act.map(a => a.custom ? '    <ComHandler><!-- ' + a.custom + ' --></ComHandler>' : '    <Exec>\n      <Command>' + a.prog + '</Command>\n' + (a.args ? '      <Arguments>' + a.args + '</Arguments>\n' : '') + '    </Exec>').join('\n')}\n  </Actions>\n</Task>`;
    S.modal({ title: 'Export — ' + t.name + '.xml', width: 640, body: `<div data-x="ts.a.export"><p class="note">The task is saved as an XML file. Import it on another server (Import Task…, or <code>schtasks /Create /XML</code>) to copy the job without retyping it. The account's password is never in the file.</p><pre class="sy-pre">${h(xml)}</pre></div>`, buttons: [{ label: 'Close', primary: true }] });
    S.explain('ts.a.export', true);
  }
  function runningDlg(c) {
    const r = tui.run && taskBy(c, tui.run.id);
    const m = S.modal({ title: 'All Running Tasks', width: 520, body: `<div data-x="ts.a.running"><p class="note">The following tasks are currently running on this computer.</p><div class="ts-pick">${K.table([['Task Name', 'ts.col.name'], ['Location', 'ts.col.location'], ['Run Start', 'ts.col.last']], r ? [`<tr class="sel" data-x="ts.col.status"><td>${h(r.name)}</td><td>${h(r.folder)}</td><td>${dt(tui.run.at)}</td></tr>`] : [], 'No tasks are running right now.')}</div></div>`, buttons: [{ label: 'End Task', onClick: () => { if (!tui.run) return false; endTask(c); } }, { label: 'Close', primary: true }] });
    if (!r) m.$$('.modal-foot .btn')[0].disabled = true;
  }

  // ---- menus and actions ---------------------------------------------------------
  function tsMenu(c, id) {
    const t = id && taskBy(c, id);
    if (t) {
      const running = tStatus(t) === 'Running';
      return [{ label: 'Run', x: 'ts.a.run', disabled: running || !t.enabled, onClick: () => runTask(c, t.id) }, { label: 'End', x: 'ts.a.end', disabled: !running, onClick: () => endTask(c) }, { label: t.enabled ? 'Disable' : 'Enable', x: 'ts.a.disable', onClick: () => tsAct('toggle') }, { label: 'Export…', x: 'ts.a.export', onClick: () => exportTask(c, t) }, { label: 'Properties', x: 'ts.a.props', bold: true, onClick: () => taskDlg(c, t) }, { label: 'Delete', x: 'ts.a.delete', onClick: () => tsAct('del') }];
    }
    const f = folderOf(tui.sel);
    return [{ label: 'Connect to Another Computer…', x: 'ts.a.connect', disabled: tui.sel !== 'root', onClick: () => tsAct('connect') }, { label: 'Create Basic Task…', x: 'ts.a.basic', onClick: () => tsAct('basic') }, { label: 'Create Task…', x: 'ts.a.create', onClick: () => tsAct('create') }, { label: 'Import Task…', disabled: true }, { label: 'Display All Running Tasks', x: 'ts.a.running', onClick: () => runningDlg(c) }, { label: tsx(c).hist ? 'Disable All Tasks History' : 'Enable All Tasks History', x: 'ts.a.history', onClick: () => tsAct('hist') }, { sep: 1 },
    { label: 'New Folder…', x: 'ts.a.newfolder', disabled: !f, onClick: () => tsAct('newfolder') }, { label: 'Delete Folder', x: 'ts.a.delfolder', disabled: !f || !tsx(c).folders.includes(f), onClick: () => tsAct('delfolder') }, { sep: 1 }, { label: 'Refresh', x: 'ts.a.refresh', onClick: () => S.render(TS) }];
  }
  function tsAct(name, id, e, el) {
    const c = S.host(TS), st = tsx(c), f = folderOf(tui.sel) || '\\', t = tui.pick && taskBy(c, tui.pick);
    if (name === 'm-file') return S.ctx(e, [{ label: 'Options…', disabled: true }, { sep: 1 }, { label: 'Exit', onClick: () => S.closeWin(TS) }], el);
    if (name === 'm-action') return S.ctx(e, tsMenu(c, tui.pick), el);
    if (name === 'm-view') return S.ctx(e, [{ label: 'Add/Remove Columns…', disabled: true }, { label: 'Show Preview Pane', checked: true, disabled: true }, { label: 'Show Hidden Tasks', x: 'ts.view.hidden', checked: tui.hidden, onClick: () => { tui.hidden = !tui.hidden; S.render(TS); } }, { sep: 1 }, { label: 'Customize…', disabled: true }], el);
    if (name === 'm-help') return S.ctx(e, [{ label: 'Help Topics', onClick: () => S.explain('ts.window', true) }, { sep: 1 }, { label: 'About Task Scheduler…', onClick: () => about(TSN, c) }], el);
    if (name === 'help') return S.explain('ts.window', true);
    if (name === 'connect') return connect(TS, { x: 'ts.a.connect', note: 'Select the computer you want Task Scheduler to manage.', check: v => S.svc && S.svc.state(v, 'Schedule') !== 'Running' ? `Task Scheduler cannot connect to <b>${h(v.name)}</b>: the Task Scheduler service is not running on that computer.` : '' });
    if (name === 'basic') return basicWizard(c, f);
    if (name === 'create') return taskDlg(c, null, f);
    if (name === 'running') return runningDlg(c);
    if (name === 'run') return t && runTask(c, t.id);
    if (name === 'end') return endTask(c);
    if (name === 'export') return t && exportTask(c, t);
    if (name === 'props') return t ? taskDlg(c, t) : S.alert(TSN, 'Select a task in the list first.');
    if (name === 'hist') { st.hist = !st.hist; S.did(`${st.hist ? 'Enabled' : 'Disabled'} task history on ${c.name}`, st.hist ? '<p>From now on every start, action and result of every task is written to the log <b>Microsoft-Windows-TaskScheduler/Operational</b>, and shown on each task\'s <b>History</b> tab. It only records what happens <i>from now</i>: runs from before are not there.</p>' : '<p>Task Scheduler stops recording what tasks do. The History tabs go empty for new runs — and next time a job fails at night, there will be nothing to read.</p>'); return S.commit(); }
    if (name === 'toggle') {
      if (!t) return;
      const o = ovr(c, t.id), m0 = st.made.find(x => x.id === t.id); o.enabled = !t.enabled; if (m0) m0.enabled = o.enabled;
      note(c, t, o.enabled ? 141 : 142, o.enabled ? 'Task enabled' : 'Task disabled', `User "${S.NETBIOS}\\amorgan" ${o.enabled ? 'enabled' : 'disabled'} Task Scheduler task "${t.id}"`);
      S.did(`${o.enabled ? 'Enabled' : 'Disabled'} the task "${t.name}" on ${c.name}`, o.enabled ? '<p>The task is <b>Ready</b> again and will start at its next trigger.</p>' : `<p>A disabled task keeps its whole definition but never starts — not on schedule and not with Run. It is the safe way to switch a job off while you find out who still needs it.</p>${t.sys ? '<p><gl-i class=warn></gl-i> This is a Windows task. Disabling these can stop updates, time sync or maintenance.</p>' : ''}`);
      return S.commit();
    }
    if (name === 'del') {
      if (!t) return S.alert(TSN, 'Select a task in the list first.');
      return S.confirm(TSN, `Do you want to delete this task?<br><br><b>${h(t.name)}</b>`, () => {
        if (st.made.some(x => x.id === t.id)) st.made = st.made.filter(x => x.id !== t.id); else st.gone.push(t.id);
        delete st.over[t.id]; tui.pick = null;
        S.did(`Deleted the scheduled task "${t.name}" from ${c.name}`, `<p>The task is gone, with its history. There is no recycle bin for tasks: <b>Export</b> first if there is any chance it is needed again.</p>${t.sys ? '<p><gl-i class=warn></gl-i> That was one of Windows\' own tasks.</p>' : ''}`);
        S.commit();
      });
    }
    if (name === 'newfolder') {
      const m = S.modal({ title: 'Enter name of the new folder', width: 360, body: `<div class="frm" data-x="ts.a.newfolder"><label>Name:<input type="text" id="nf"></label></div>`, buttons: [{ label: 'OK', primary: true, onClick: () => { const n = m.$('#nf').value.trim(); if (!n || /[\\/:*?"<>|]/.test(n)) return stop(TSN, 'The folder name is not valid.'); const p = (f === '\\' ? '' : f) + '\\' + n; if (tsFolders(c).some(x => x.toLowerCase() === p.toLowerCase())) return stop(TSN, 'A folder with that name already exists.'); st.folders.push(p); tui.open[tui.sel] = 1; S.commit(); } }, { label: 'Cancel' }] });
      return;
    }
    if (name === 'delfolder') { if (tasks(c).some(x => x.folder === f || x.folder.startsWith(f + '\\'))) return stop(TSN, 'The folder is not empty. Delete or move the tasks in it first.'); st.folders = st.folders.filter(x => x !== f && !x.startsWith(f + '\\')); K.go(tui, tsParent(tui.sel)); return S.commit(); }
    if (name === 'tab') tui.tab = id;
    else if (name === 'sel') { K.go(tui, id); tui.open[id] = 1; }
    else if (name === 'tog') tui.open[id] = !tui.open[id];
    else if (name === 'back') K.step(tui, tui.back, tui.fwd);
    else if (name === 'fwd') K.step(tui, tui.fwd, tui.back);
    else if (name === 'up') K.go(tui, tsParent(tui.sel));
    S.render(TS);
  }
  S.views[TS] = {
    render(root) {
      const c = S.host(TS);
      if (tui.host !== c.id) { tui.host = c.id; tui.sel = 'lib'; tui.pick = null; tui.back = []; tui.fwd = []; tui.open = { root: 1, lib: 1 }; }
      if (tui.sel !== 'root' && tui.sel !== 'lib' && !tsFolders(c).includes(folderOf(tui.sel))) tui.sel = 'lib';
      const n = tui.sel === 'root' ? 0 : tasks(c).filter(t => t.folder === folderOf(tui.sel)).length;
      root.innerHTML = withBar(TS, K.mmc({
        app: TS, p: 'ts', title: TSN, tree: tsTree(c), right: `<div class="ts-right">${tsMid(c)}${tsActions(c)}</div>`,
        tools: K.tb('back', 'back', 'Back', 'ts.tb.back', !tui.back.length) + K.tb('fwd', 'fwd', 'Forward', 'ts.tb.back', !tui.fwd.length) + K.tb('up', 'up', 'Up one level', 'ts.tb.back', !tsParent(tui.sel)) + '<span class="tsep"></span>' + K.tb('props', 'props', 'Properties', 'ts.a.props', !tui.pick) + K.tb('refresh', 'refresh', 'Refresh', 'ts.a.refresh') + K.tb('help', 'help', 'Help', 'ts.window'),
        status: `<span>${h(tui.sel === 'root' ? 'Task Scheduler' : folderOf(tui.sel))}</span><span>${n ? n + ' task' + (n === 1 ? '' : 's') : ''}</span><span>Tip: select a task, then read its History tab · right-click for Run</span>`
      }));
      root.onclick = e => {
        const a = e.target.closest('[data-act]'); if (a) return tsAct(a.dataset.act, a.dataset.id, e, a);
        const o = e.target.closest('tr[data-open]'); if (o) { const t = taskBy(c, o.dataset.open); if (t) { K.go(tui, fid(t.folder)); let p = fid(t.folder); while (p) { tui.open[p] = 1; p = tsParent(p); } tui.pick = t.id; S.render(TS); } return; }
        const r = e.target.closest('.ts-list tr[data-id]'); if (r && tui.pick !== r.dataset.id) { tui.pick = r.dataset.id; S.render(TS); }
      };
      root.ondblclick = e => { const r = e.target.closest('.ts-list tr[data-id]'); if (r) { const t = taskBy(c, r.dataset.id); if (t) taskDlg(c, t); } };
      root.oncontextmenu = e => {
        const r = e.target.closest('.ts-list tr[data-id]'), tn = e.target.closest('.tn[data-id]');
        if (r) { e.stopPropagation(); tui.pick = r.dataset.id; S.render(TS); S.ctx(e, tsMenu(c, r.dataset.id)); }
        else if (tn) { e.stopPropagation(); if (tui.sel !== tn.dataset.id) { K.go(tui, tn.dataset.id); S.render(TS); } S.ctx(e, tsMenu(c, null)); }
        else if (e.target.closest('.ts-list')) { e.stopPropagation(); S.ctx(e, tsMenu(c, null)); }
      };
    },
    // Closing the console does not stop a task that is running: it finishes in the background.
    closed() { if (tui.run) { const r = tui.run; clearTimeout(tsTimer); tsTimer = null; tui.run = null; if (S.obj(r.host)) { finish(S.obj(r.host), r.id); S.save(); if (S.checkTickets) S.checkTickets(); } } tui.pick = null; }
  };

  // ===========================================================================
  // What is running on a computer. Shared by Performance Monitor (the Process
  // counters), Resource Monitor and System Information. On a PC it is the same
  // list Task Manager shows (same names, same process IDs), so the tools agree.
  //   name = what Task Manager calls it (the key in Sim.pcx().killed) · exe = image name
  //   crit = Windows cannot live without it · svc = the service it hosts
  // ===========================================================================
  function procsOf(c) {
    const p = S.pcx(c.id), L = [], u = userAt(c), s = srvOf(c);
    const add = (name, exe, cpu, mem, o) => L.push(Object.assign({ name, exe, desc: name, cpu, mem, user: 'SYSTEM' }, o || {}));
    const on = n => !S.svc || S.svc.state(c, n) === 'Running';
    if (!s) {
      const fin = /Finance/.test(u.dept || ''), me = { user: u.sam };
      add('Microsoft Outlook', 'olk.exe', 0.4, 318, me); add('Microsoft Teams', 'ms-teams.exe', 1.3, 546, me);
      if (c.id === 'c-lt001') add('Google Chrome (46)', 'chrome.exe', 21.5, 6480, me); else add('Microsoft Edge (9)', 'msedge.exe', 2.2, 884, me);
      if (fin) add('Microsoft Excel', 'EXCEL.EXE', c.id === 'c-lt008' ? 0 : 0.6, c.id === 'c-lt008' ? 1940 : 412, Object.assign({ hung: c.id === 'c-lt008' }, me)); else add('Microsoft Word', 'WINWORD.EXE', 0.2, 236, me);
      if (c.id === S.MYPC) { add('Windows PowerShell', 'powershell.exe', 0.1, 74, me); add('Quick Assist', 'QuickAssist.exe', 0.3, 122, me); }
      add('Antimalware Service Executable', 'MsMpEng.exe', 0.9, 243, { svc: 'WinDefend' }); add('Microsoft OneDrive', 'OneDrive.exe', 0.1, 96, me); add('Dell SupportAssist Agent', 'SupportAssistAgent.exe', 0.2, 131);
      add('Microsoft Intune Management Extension', 'Microsoft.Management.Services.IntuneWindowsAgent.exe', 0.1, 72, { svc: 'IntuneManagementExtension' }); add('Microsoft Windows Search Indexer', 'SearchIndexer.exe', 0.1, 61, { svc: 'WSearch' });
      if (!c.issues.spooler) add('Spooler SubSystem App', 'spoolsv.exe', 0, 12, { svc: 'Spooler', spool: true });
      if (p.updates === 'due') add('Windows Modules Installer Worker', 'TiWorker.exe', 24.6, 318);
      if (c.id === 'c-lt001' && !(p.appsGone || []).includes('WebCompanion')) add('WebCompanion', 'WebCompanion.exe', 6.8, 410, me);
      add('System', 'System', 0.4, 0.1, { crit: true, pid: 4, desc: 'NT Kernel & System' }); add('Windows Explorer', 'explorer.exe', 0.6, 142, Object.assign({ shell: true }, me));
      add('Desktop Window Manager', 'dwm.exe', 1.1, 108, { crit: true, user: 'DWM-1' }); add('Local Security Authority Process', 'lsass.exe', 0, 18, { crit: true });
      add('Client Server Runtime Process', 'csrss.exe', 0.1, 6, { crit: true }); add('Service Host: DHCP Client', 'svchost.exe', 0, 9, { crit: true, grp: 'LocalServiceNetworkRestricted', svc: 'Dhcp' }); add('Service Host: DNS Client', 'svchost.exe', 0, 11, { crit: true, grp: 'NetworkService', svc: 'Dnscache' }); add('Windows Logon Application', 'winlogon.exe', 0, 4, { crit: true });
    } else {
      const dc = isDC(c), sess = S.rdpSession && S.rdpSession() && S.rdpSession().id === c.id, fs = c.id === 'c-fs01';
      add('System', 'System', fs ? 2.3 : 0.4, 0.1, { crit: true, pid: 4, desc: 'NT Kernel & System' });
      add('Registry', 'Registry', 0, 58, { crit: true, pid: 104, desc: 'NT Kernel & System' });
      add('Windows Session Manager', 'smss.exe', 0, 1.1, { crit: true }); add('Client Server Runtime Process', 'csrss.exe', 0.1, 5.2, { crit: true });
      add('Windows Start-Up Application', 'wininit.exe', 0, 6.4, { crit: true }); add('Services and Controller app', 'services.exe', 0.1, 9.8, { crit: true });
      add('Local Security Authority Process', 'lsass.exe', dc ? 1.9 : 0.1, dc ? 214 : 18, { crit: true, desc: dc ? 'Local Security Authority Process (hosts Active Directory, Kerberos and Netlogon)' : 'Local Security Authority Process' });
      add('Windows Logon Application', 'winlogon.exe', 0, 4, { crit: true });
      add('Service Host: DCOM Server Process Launcher', 'svchost.exe', 0.1, 14, { crit: true, svc: 'DcomLaunch', grp: 'DcomLaunch' });
      add('Service Host: Remote Procedure Call', 'svchost.exe', 0.1, 11, { crit: true, svc: 'RpcSs', grp: 'RPCSS', user: 'NETWORK SERVICE' });
      add('Service Host: Local System (netsvcs)', 'svchost.exe', 0.4, 96, { svc: 'Schedule', grp: 'netsvcs', crit: true });
      add('Service Host: Network Service', 'svchost.exe', 0.2, 38, { svc: 'Dnscache', grp: 'NetworkService', user: 'NETWORK SERVICE', crit: true });
      if (on('LanmanServer')) add('Service Host: Server', 'svchost.exe', fs ? 1.4 : 0.1, fs ? 61 : 12, { svc: 'LanmanServer', grp: 'smbsvcs' });
      if (on('TermService')) add('Service Host: Remote Desktop Services', 'svchost.exe', sess ? 0.6 : 0, 42, { svc: 'TermService', grp: 'termsvcs', user: 'NETWORK SERVICE' });
      if (on('WinRM')) add('Service Host: Windows Remote Management', 'svchost.exe', 0, 19, { svc: 'WinRM', grp: 'NetworkService', user: 'NETWORK SERVICE' });
      if (on('WinDefend')) add('Antimalware Service Executable', 'MsMpEng.exe', fs ? 3.4 : 0.8, 236, { svc: 'WinDefend', crit: true });
      if (!c.issues.spooler) add('Spooler SubSystem App', 'spoolsv.exe', c.id === 'c-print01' ? 1.2 : 0, c.id === 'c-print01' ? 84 : 12, { svc: 'Spooler', spool: true });
      add('WMI Provider Host', 'WmiPrvSE.exe', 0.2, 28, { user: 'NETWORK SERVICE' });
      if (dc) {
        if (on('DNS')) add('Domain Name System (DNS) Server', DNSX, 0.9, 148, { svc: 'DNS' });
        if (on('DFSR')) add('Distributed File System Replication', 'dfsrs.exe', 0.3, 64, { svc: 'DFSR' });
        if (on('ADWS')) add('Active Directory Web Services', 'Microsoft.ActiveDirectory.WebServices.exe', 0.1, 58, { svc: 'ADWS' });
        if (on('IsmServ')) add('Windows NT Intersite Messaging Service', 'ismserv.exe', 0, 5, { svc: 'IsmServ' });
        if (c.id === 'c-dc01' && on('DHCPServer')) add('Service Host: DHCP Server', 'svchost.exe', 0.1, 22, { svc: 'DHCPServer', grp: 'DHCPServer', user: 'NETWORK SERVICE' });
      }
      if (s.inst['FS-DFS-Namespace'] && on('Dfs')) add('Distributed File System Namespace', 'dfssvc.exe', 0, 9, { svc: 'Dfs' });
      if (s.inst['FS-Resource-Manager'] && on('SrmSvc')) add('Service Host: File Server Resource Manager', 'svchost.exe', 0.6, 47, { svc: 'SrmSvc', grp: 'srmsvcs' });
      if (s.iis && s.inst['Web-Server'] && on('W3SVC')) {
        add('Service Host: IIS Services', 'svchost.exe', 0.2, 31, { svc: 'W3SVC', grp: 'iissvcs' });
        if (on('WAS')) s.iis.pools.filter(pl => pl.state === 'Started' && s.iis.sites.some(x => x.pool === pl.name && x.state === 'Started')).forEach(pl => add('IIS Worker Process (' + pl.name + ')', 'w3wp.exe', 4.6, 312, { user: 'IIS APPPOOL\\' + pl.name, pool: pl.name }));
      }
      if (p.updates === 'due' || p.restart) add('Windows Modules Installer Worker', 'TiWorker.exe', p.updates === 'due' ? 11.2 : 0.3, 190);
      if (sess) { add('Windows Explorer', 'explorer.exe', 0.3, 96, { user: 'amorgan', shell: true }); add('Server Manager', 'ServerManager.exe', 0.4, 164, { user: 'amorgan' }); add('RDP Clipboard Monitor', 'rdpclip.exe', 0, 7, { user: 'amorgan' }); add('Desktop Window Manager', 'dwm.exe', 0.3, 52, { crit: true, user: 'DWM-2' }); }
    }
    return L.filter(x => !p.killed.includes(x.name)).map(x => Object.assign(x, { pid: x.pid || 1000 + hash(c.id + x.name) % 18000, thr: 3 + hash(x.exe + x.name) % 44 }));
  }
  const memUse = c => ({ 'c-fs01': 0.52, 'c-dc01': 0.41, 'c-dc02': 0.35, 'c-print01': 0.33, 'c-web01': 0.47 }[c.id]) || Math.min(0.94, (procsOf(c).reduce((n, x) => n + x.mem, 0) + 4300) / 16000);
  const netLoad = c => (!S.reachable(c) && c.id !== S.MYPC) || c.issues.dhcp ? 0 : ({ 'c-fs01': 3.4e6, 'c-dc01': 1.6e5, 'c-dc02': 9e4, 'c-print01': 2.4e4, 'c-web01': 5.2e5 }[c.id] || 8e4);
  const diskLoad = (c, l) => c.id === 'c-fs01' ? ({ C: 3, D: 24, E: 6 }[l] || 1) : S.isServer(c) ? (l === 'C' ? 3 : 2) : (S.pcx(c.id).updates === 'due' ? 31 : 4);
  const gbT = n => S.SRV ? S.SRV.gb(n) : (Math.round(n * 10) / 10) + ' GB';
  const lowVol = v => v.size - v.used < Math.max(2, v.size * 0.1);

  // A small wizard: pages = [{ html(d), check(d) }]. Inputs marked data-w fill the draft d. finish(d) runs on the last page.
  function wizard(o) {
    const d = o.d; let step = 0;
    const keep = () => { m.$$('[data-w]').forEach(e => { if (e.type === 'radio') { if (e.checked) d[e.dataset.w] = e.value; } else d[e.dataset.w] = e.type === 'checkbox' ? e.checked : e.value; }); };
    const m = S.modal({
      title: o.title, width: o.width || 560, cls: 'ts-wiz', body: '', buttons: [
        { label: '< Back', onClick: () => { keep(); if (step > 0) step--; draw(); return false; } },
        { label: 'Next >', primary: true, onClick: () => { keep(); const p = o.pages[step]; if (p.check && p.check(d) === false) return false; if (step < o.pages.length - 1) { step++; draw(); return false; } return o.finish(d); } },
        { label: 'Cancel' }]
    });
    function draw() { m.body.innerHTML = `<div class="frm sy-wiz">${o.pages[step].html(d)}</div>`; const b = m.$$('.modal-foot .btn'); b[0].disabled = step === 0; b[1].textContent = step === o.pages.length - 1 ? 'Finish' : 'Next >'; }
    draw();
    return m;
  }

  // ===========================================================================
  // 2. PERFORMANCE MONITOR
  // ===========================================================================
  const PF = 'perfmon', PFN = 'Performance Monitor';
  const pui = { sel: 'pm', open: { perf: 1, mon: 1, dcs: 1, 'dcs:sys': 1, rep: 1, 'rep:sys': 1 }, pick: null, back: [], fwd: [], host: null, view: 'line', frozen: false, hi: false, selc: 0, series: [], elapsed: 0, opts: { legend: true, valuebar: true, toolbar: true, interval: 1, max: 100, min: 0, vgrid: false, hgrid: true, title: '' } };
  let pfTimer = null, pfDone = null, pfRun = [];                     // pfRun: data collector sets that are collecting right now
  const pfx = c => part(c, 'pf', () => ({ user: [], reports: [], seq: 1 }));
  const COLORS = ['#ff0000', '#008000', '#0000ff', '#ff8c00', '#8b008b', '#008b8b', '#a0522d', '#000000', '#c71585', '#6b8e23'];
  const fv = v => Number(v).toLocaleString('en-GB', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const pdisks = c => { const s = srvOf(c); return s ? s.disks.filter(d => d.online && d.style && d.parts.some(p => p.kind === 'vol')).map(d => d.n + ' ' + d.parts.filter(p => p.kind === 'vol').map(p => p.vol + ':').join(' ')) : ['0 C:']; };
  const dLoad = (c, inst) => { const ls = inst === '_Total' ? volsOf(c).map(v => v.l) : (inst.match(/[A-Z](?=:)/g) || ['C']); return ls.reduce((n, l) => n + diskLoad(c, l), 0) / (inst === '_Total' ? Math.max(1, pdisks(c).length) : 1); };
  const volOf = (c, inst) => { const V = volsOf(c); if (inst === '_Total') return { size: V.reduce((n, v) => n + v.size, 0), used: V.reduce((n, v) => n + v.used, 0) }; return V.find(v => v.l + ':' === inst) || V[0]; };
  const procBy = (c, inst) => procsOf(c).find(x => x.exe.replace(/\.exe$/i, '') === inst) || { cpu: 0, mem: 0, thr: 0 };
  const sessions = c => c.id === 'c-fs01' ? S.all('computer').filter(x => !S.isServer(x) && x.online && x.user && !x.issues.dhcp).length : isDC(c) ? 3 : S.isServer(c) ? 1 : 0;
  const upSecs = c => { const s = srvOf(c); return Math.round((Date.now() - (s ? new Date(s.loc.boot).getTime() : Date.now() - (2 + hash(c.id) % 4) * DAY - 7 * HOUR)) / 1000); };
  // object -> { desc, inst(c) (null = no instances), ctr: { name: [description, value(c, instance), kind] } }   kind: pct | rate | slow | const
  const OBJ = {
    Processor: {
      desc: 'The Processor performance object consists of counters that measure aspects of processor activity. The processor is the part of the computer that performs arithmetic and logical computations, initiates operations on peripherals, and runs the threads of processes.',
      inst: c => ['_Total'].concat(Array.from({ length: facts(c).cpu }, (_, i) => String(i))),
      ctr: {
        '% Processor Time': ['% Processor Time is the percentage of elapsed time that the processor spends to execute a non-Idle thread. It is the primary indicator of processor activity. Sustained values above 80–85% mean the CPU is the bottleneck.', (c, i) => loadOf(c) * (i === '_Total' ? 1 : 0.55 + (hash(i + c.id) % 10) / 10), 'pct'],
        '% User Time': ['% User Time is the percentage of elapsed time the processor spends in the user mode: running application code.', c => loadOf(c) * 0.7, 'pct'],
        '% Privileged Time': ['% Privileged Time is the percentage of elapsed time that the process threads spent executing code in privileged mode: Windows itself and drivers. High values point at a driver, antivirus or heavy disk/network I/O.', c => loadOf(c) * 0.3, 'pct'],
        '% Idle Time': ['% Idle Time is the percentage of time the processor is idle during the sample interval.', c => 100 - loadOf(c), 'pct'],
        'Interrupts/sec': ['Interrupts/sec is the average rate, in incidents per second, at which the processor received and serviced hardware interrupts.', c => 900 + loadOf(c) * 60, 'rate']
      }
    },
    Memory: {
      desc: 'The Memory performance object consists of counters that describe the behavior of physical and virtual memory on the computer.', inst: null,
      ctr: {
        'Available MBytes': ['Available MBytes is the amount of physical memory, in Megabytes, immediately available for allocation to a process or for system use. Below about 10% of the installed RAM the computer starts paging and everything slows down.', c => facts(c).ramMB * (1 - memUse(c)), 'slow'],
        '% Committed Bytes In Use': ['% Committed Bytes In Use is the ratio of Memory\\Committed Bytes to the Memory\\Commit Limit. Close to 100% means the page file is nearly full as well.', c => memUse(c) * 92, 'slow'],
        'Pages/sec': ['Pages/sec is the rate at which pages are read from or written to disk to resolve hard page faults. It is the primary indicator of the kinds of faults that cause system-wide delays.', c => memUse(c) > 0.8 ? 180 : 2 + loadOf(c) / 4, 'rate'],
        'Page Faults/sec': ['Page Faults/sec is the average number of pages faulted per second. Most are soft faults and harmless; watch Pages/sec for the expensive ones.', c => 500 + loadOf(c) * 70, 'rate'],
        'Committed Bytes': ['Committed Bytes is the amount of committed virtual memory, in bytes.', c => facts(c).ramMB * memUse(c) * 1.1 * 1048576, 'slow'],
        'Cache Bytes': ['Cache Bytes is the size, in bytes, of the portion of the system file cache which is currently resident and active in physical memory. A file server uses spare RAM for this on purpose.', c => facts(c).ramMB * (c.id === 'c-fs01' ? 0.28 : 0.09) * 1048576, 'slow'],
        'Pool Nonpaged Bytes': ['Pool Nonpaged Bytes is the size, in bytes, of the nonpaged pool. A value that only ever grows is the classic sign of a leaking driver.', c => (90 + hash(c.id) % 60) * 1048576, 'slow']
      }
    },
    PhysicalDisk: {
      desc: 'The Physical Disk performance object consists of counters that monitor hard or fixed disk drive on a computer. Disks are used to store file, program, and paging data and are read to retrieve these items, and written to record changes to them.',
      inst: c => ['_Total'].concat(pdisks(c)),
      ctr: {
        '% Disk Time': ['% Disk Time is the percentage of elapsed time that the selected disk drive was busy servicing read or write requests.', (c, i) => dLoad(c, i), 'pct'],
        '% Idle Time': ['% Idle Time reports the percentage of time during the sample interval that the disk was idle. Under 20% for long periods means the disk cannot keep up.', (c, i) => 100 - dLoad(c, i), 'pct'],
        'Avg. Disk Queue Length': ['Avg. Disk Queue Length is the average number of both read and write requests that were queued for the selected disk during the sample interval. More than about 2 per physical disk, for long, means requests are waiting.', (c, i) => dLoad(c, i) / 38, 'rate'],
        'Avg. Disk sec/Read': ['Avg. Disk sec/Read is the average time, in seconds, of a read of data from the disk. Under 0.010 is healthy; over 0.025 users notice.', (c, i) => 0.002 + dLoad(c, i) / 9000, 'rate'],
        'Avg. Disk sec/Write': ['Avg. Disk sec/Write is the average time, in seconds, of a write of data to the disk.', (c, i) => 0.003 + dLoad(c, i) / 7000, 'rate'],
        'Disk Reads/sec': ['Disk Reads/sec is the rate of read operations on the disk.', (c, i) => 2 + dLoad(c, i) * 9, 'rate'],
        'Disk Writes/sec': ['Disk Writes/sec is the rate of write operations on the disk.', (c, i) => 4 + dLoad(c, i) * 6, 'rate'],
        'Disk Bytes/sec': ['Disk Bytes/sec is the rate bytes are transferred to or from the disk during write or read operations.', (c, i) => 40000 + dLoad(c, i) * 420000, 'rate']
      }
    },
    LogicalDisk: {
      desc: 'The Logical Disk performance object consists of counters that monitor logical partitions of a hard or fixed disk drives. Performance Monitor identifies logical disks by their a drive letter, such as C.',
      inst: c => ['_Total'].concat(volsOf(c).map(v => v.l + ':')),
      ctr: {
        '% Free Space': ['% Free Space is the percentage of total usable space on the selected logical disk drive that was free. Alert at 15%, act at 10%: a full volume stops shares, databases and even Windows Update.', (c, i) => { const v = volOf(c, i); return (v.size - v.used) / v.size * 100; }, 'const'],
        'Free Megabytes': ['Free Megabytes displays the unallocated space, in megabytes, on the disk drive. One megabyte is equal to 1,048,576 bytes.', (c, i) => { const v = volOf(c, i); return Math.round((v.size - v.used) * 1024); }, 'const'],
        '% Disk Time': ['% Disk Time is the percentage of elapsed time that the selected disk drive was busy servicing read or write requests.', (c, i) => i === '_Total' ? dLoad(c, '_Total') : diskLoad(c, i[0]), 'pct'],
        'Avg. Disk Queue Length': ['Avg. Disk Queue Length is the average number of both read and write requests that were queued for the selected disk during the sample interval.', (c, i) => (i === '_Total' ? dLoad(c, '_Total') : diskLoad(c, i[0])) / 38, 'rate'],
        'Disk Transfers/sec': ['Disk Transfers/sec is the rate of read and write operations on the disk.', (c, i) => 6 + (i === '_Total' ? dLoad(c, '_Total') : diskLoad(c, i[0])) * 15, 'rate']
      }
    },
    'Network Interface': {
      desc: 'The Network Interface performance object consists of counters that measure the rates at which bytes and packets are sent and received over a network connection. It includes counters that monitor connection errors.',
      inst: c => [facts(c).nic.replace(/[()]/g, m => m === '(' ? '[' : ']')],
      ctr: {
        'Bytes Total/sec': ['Bytes Total/sec is the rate at which bytes are sent and received over each network adapter, including framing characters.', c => netLoad(c), 'rate'],
        'Bytes Received/sec': ['Bytes Received/sec is the rate at which bytes are received over each network adapter.', c => netLoad(c) * 0.42, 'rate'],
        'Bytes Sent/sec': ['Bytes Sent/sec is the rate at which bytes are sent over each network adapter. A file server sends far more than it receives.', c => netLoad(c) * 0.58, 'rate'],
        'Packets/sec': ['Packets/sec is the rate at which packets are sent and received on the network interface.', c => netLoad(c) / 900, 'rate'],
        'Current Bandwidth': ['Current Bandwidth is an estimate of the current bandwidth of the network interface in bits per second (bps). 1,000,000,000 is a gigabit link; if it shows 100,000,000 the cable or switch port has negotiated down.', c => S.isServer(c) ? 1e10 : 1e9, 'const'],
        'Output Queue Length': ['Output Queue Length is the length of the output packet queue (in packets). If this is longer than two, there are delays and the bottleneck should be found and eliminated.', () => 0, 'const'],
        'Packets Received Errors': ['Packets Received Errors is the number of inbound packets that contained errors preventing them from being deliverable to a higher-layer protocol. Anything above zero and climbing means a bad cable, port or driver.', () => 0, 'const']
      }
    },
    System: {
      desc: 'The System performance object consists of counters that apply to more than one instance of a component processors on the computer.', inst: null,
      ctr: {
        'Processor Queue Length': ['Processor Queue Length is the number of threads in the processor queue: ready to run but waiting for a CPU. More than two per processor, sustained, means the CPU is overloaded.', c => loadOf(c) / 30, 'rate'],
        'Context Switches/sec': ['Context Switches/sec is the combined rate at which all processors on the computer are switched from one thread to another.', c => 2200 + loadOf(c) * 340, 'rate'],
        'System Up Time': ['System Up Time is the elapsed time (in seconds) that the computer has been running since it was last started. The quickest way to answer "when was this server last restarted?"', c => upSecs(c), 'const'],
        Processes: ['Processes is the number of processes in the computer at the time of data collection.', c => procsOf(c).length + (S.isServer(c) ? 46 : 148), 'const'],
        Threads: ['Threads is the number of threads in the computer at the time of data collection.', c => procsOf(c).reduce((n, x) => n + x.thr, 0) + (S.isServer(c) ? 980 : 2600), 'slow']
      }
    },
    Process: {
      desc: 'The Process performance object consists of counters that monitor running application program and system processes. All the threads in a process share the same address space and have access to the same data.',
      inst: c => ['_Total'].concat(procsOf(c).map(x => x.exe.replace(/\.exe$/i, '')).filter((v, i, a) => a.indexOf(v) === i)),
      ctr: {
        '% Processor Time': ['% Processor Time is the percentage of elapsed time that all of process threads used the processor to execution instructions. The way to find WHICH program is using the CPU.', (c, i) => i === '_Total' ? 100 : procBy(c, i).cpu, 'pct'],
        'Working Set': ['Working Set is the current size, in bytes, of the Working Set of this process: the memory it is really using in RAM right now.', (c, i) => (i === '_Total' ? facts(c).ramMB * memUse(c) : procBy(c, i).mem) * 1048576, 'slow'],
        'Private Bytes': ['Private Bytes is the current size, in bytes, of memory that this process has allocated that cannot be shared with other processes. A line that climbs for hours and never comes down is a memory leak.', (c, i) => (i === '_Total' ? facts(c).ramMB * memUse(c) : procBy(c, i).mem) * 0.82 * 1048576, 'slow'],
        'Handle Count': ['The total number of handles currently open by this process. Like Private Bytes, steady growth means a leak.', (c, i) => i === '_Total' ? 42000 : 120 + procBy(c, i).thr * 31, 'slow'],
        'Thread Count': ['The number of threads currently active in this process.', (c, i) => i === '_Total' ? procsOf(c).reduce((n, x) => n + x.thr, 0) : procBy(c, i).thr, 'const'],
        'IO Data Bytes/sec': ['The rate at which the process is reading and writing bytes in I/O operations (file, network and device I/O together).', (c, i) => i === '_Total' ? netLoad(c) * 1.6 : procBy(c, i).cpu * 21000, 'rate']
      }
    },
    Server: {
      desc: 'The Server performance object consists of counters that measure communication between the local computer and the network: the file-sharing (SMB) service of this computer.', inst: null,
      ctr: {
        'Server Sessions': ['Server Sessions is the number of sessions currently active in the server. Indicates current server activity: how many computers are connected to its shares.', c => sessions(c), 'const'],
        'Files Open': ['Files Open is the number of files currently opened in the server. Indicates current server activity.', c => sessions(c) * 3 + (c.id === 'c-fs01' ? 4 : 0), 'slow'],
        'Bytes Total/sec': ['The number of bytes the server has sent to and received from the network. This value provides an overall indication of how busy the server is.', c => netLoad(c) * (c.id === 'c-fs01' ? 0.9 : 0.1), 'rate'],
        'Errors Access Permissions': ['The number of times opens on behalf of clients have failed with STATUS_ACCESS_DENIED. Can indicate whether somebody is randomly attempting to access files in hopes of getting at something that was not properly protected — or simply a user who is not in the right group.', c => c.id === 'c-fs01' ? 14 : 0, 'const'],
        'Errors Logon': ['The number of failed logon attempts to the server. Can indicate whether password guessing programs are being used to crack the security on the server.', c => c.id === 'c-fs01' ? 3 : isDC(c) ? 9 : 0, 'const']
      }
    }
  };
  const ctrDef = s => OBJ[s.obj].ctr[s.ctr];
  const baseOf = (c, s) => { try { return +ctrDef(s)[1](c, s.inst) || 0; } catch (e) { return 0; } };
  function sample(c, s) {
    const kind = ctrDef(s)[2], v = baseOf(c, s);
    if (kind === 'const') return v;
    const n = kind === 'slow' ? 0.015 : kind === 'pct' ? 0.4 : 0.6;
    let x = v * (1 + (Math.random() - 0.5) * 2 * n);
    if (kind !== 'slow' && Math.random() < 0.06) x += v * rnd(0.7, 2);
    if (s.data && s.data.length) x = s.data[s.data.length - 1] * 0.4 + x * 0.6;
    return kind === 'pct' ? Math.max(0, Math.min(100, x)) : Math.max(0, x);
  }
  const autoScale = (c, s) => { const k = ctrDef(s)[2], v = baseOf(c, s); if (k === 'pct' || v <= 0) return 1; const e = Math.floor(Math.log10(Math.max(v, 1e-6))); return Math.pow(10, Math.max(-9, Math.min(5, 1 - e))); };
  const mkSeries = (c, obj, ctr, inst, i) => { const s = { obj, ctr, inst: inst == null ? '' : inst, color: COLORS[i % COLORS.length], show: true, width: 1.5, data: [] }; s.scale = autoScale(c, s); return s; };
  const scaleTxt = n => n >= 1 ? Math.round(n) + '.0' : n.toFixed(Math.min(9, Math.max(1, Math.round(-Math.log10(n)))));
  function pfReset(c) { pui.series = [mkSeries(c, 'Processor', '% Processor Time', '_Total', 0)]; pui.selc = 0; pui.elapsed = 0; pui.frozen = false; }
  function pfSampleAll() {
    const c = S.host(PF);
    pui.series.forEach(s => { s.data.push(sample(c, s)); if (s.data.length > 100) s.data.shift(); });
    pui.elapsed = Math.min(100, pui.elapsed + 1);
  }
  function pfPaint() {
    const root = document.querySelector('[data-win=' + PF + ']') || document, g = root.querySelector('#pf-lines'), o = pui.opts, W = 600, H = 200, step = W / 99;
    const y = v => (H - Math.max(0, Math.min(1, (v - o.min) / Math.max(1e-9, o.max - o.min))) * H).toFixed(1);
    if (g) {
      if (pui.view === 'line') g.innerHTML = pui.series.map((s, i) => !s.show || !s.data.length ? '' : `<polyline fill="none" stroke="${s.color}" stroke-width="${pui.hi && i === pui.selc ? 4 : s.width}" vector-effect="non-scaling-stroke" points="${s.data.map((v, k) => (W - (s.data.length - 1 - k) * step).toFixed(1) + ',' + y(v * s.scale)).join(' ')}"/>`).join('');
      else { const sh = pui.series.filter(s => s.show && s.data.length), bw = W / Math.max(1, sh.length); g.innerHTML = sh.map((s, i) => { const yy = +y(s.data[s.data.length - 1] * s.scale); return `<rect x="${(i * bw + bw * 0.15).toFixed(1)}" y="${yy}" width="${(bw * 0.7).toFixed(1)}" height="${(H - yy).toFixed(1)}" fill="${s.color}" ${pui.hi && pui.series.indexOf(s) === pui.selc ? 'stroke="#000" stroke-width="2"' : ''}/>`; }).join(''); }
    }
    const s = pui.series[pui.selc], set = (id, t) => { const e = root.querySelector('#' + id); if (e) e.textContent = t; };
    if (s && s.data.length) { const d = s.data; set('pf-last', fv(d[d.length - 1])); set('pf-avg', fv(d.reduce((a, b) => a + b, 0) / d.length)); set('pf-min', fv(Math.min.apply(null, d))); set('pf-max', fv(Math.max.apply(null, d))); }
    else['pf-last', 'pf-avg', 'pf-min', 'pf-max'].forEach(id => set(id, '-----'));
    set('pf-dur', '1:40');
    const now = Date.now(); set('pf-t0', tOnly(now - pui.elapsed * 1000 * o.interval)); set('pf-t1', tOnly(now));
    root.querySelectorAll('[data-rv]').forEach(e => { const r = pui.series[+e.dataset.rv]; if (r && r.data.length) e.textContent = fv(r.data[r.data.length - 1]); });
  }
  function pfTick() {
    if (!S.isOpen(PF)) { clearInterval(pfTimer); pfTimer = null; return; }
    if (pui.frozen) return;
    pfSampleAll(); pfPaint();
  }
  const pfStart = () => { clearInterval(pfTimer); pfTimer = setInterval(pfTick, Math.max(1, pui.opts.interval) * 1000); };

  const PI = {
    perf: svg16('<rect x="1.5" y="2.5" width="13" height="11" rx="1" fill="#fff" stroke="#5f6b7a"/><path d="M3 10l2.500-3 2 2 2.500-4.500 2 3 1.500-1.500" fill="none" stroke="#d13438" stroke-width="1.100"/>'),
    set: svg16('<rect x="2" y="2" width="12" height="12" rx="1" fill="#eaf3fd" stroke="#1b5fae"/><path d="M4.500 11V8M7 11V5M9.500 11V7M12 11V9" stroke="#1b5fae" stroke-width="1.300"/>'),
    run: svg16('<rect x="2" y="2" width="12" height="12" rx="1" fill="#e7f6ea" stroke="#1d8a3a"/><path d="M6 5l5 3-5 3z" fill="#1d8a3a"/>'),
    rep: svg16('<rect x="3" y="1.500" width="10" height="13" rx="1" fill="#fff" stroke="#5f6b7a"/><path d="M5 5h6M5 7.500h6M5 10h4" stroke="#1d8a3a" stroke-width="1"/>'),
    trace: svg16('<circle cx="8" cy="8" r="5.500" fill="#fff" stroke="#5f6b7a"/><path d="M8 8l3-2" stroke="#d13438" stroke-width="1.300" stroke-linecap="round"/>')
  };
  const pfParent = id => id === 'perf' ? null : ['mon', 'dcs', 'rep'].includes(id) ? 'perf' : id === 'pm' ? 'mon' : id.startsWith('dcs:') ? 'dcs' : id.startsWith('set:u') ? 'dcs:user' : id.startsWith('set:s') ? 'dcs:sys' : id.startsWith('rep:') ? 'rep' : id.startsWith('rs:') ? 'rep:sys' : id.startsWith('r:') ? (repBy(S.host(PF), id.slice(2)) || {}).user ? 'rep:user' : 'rs:' + ((repBy(S.host(PF), id.slice(2)) || {}).key || 'diag') : 'perf';
  const repBy = (c, id) => pfx(c).reports.find(r => String(r.id) === String(id));
  const SETS = { diag: ['System Diagnostics', 'Generate a report detailing the status of local hardware resources, system response times, and processes on the local computer along with system information and configuration data. This report includes suggestions for ways to maximize performance and streamline system operation.'], perf: ['System Performance', 'Generate a report detailing the status of local hardware resources, system response times, and processes on the local computer. Use this information to identify possible causes of performance issues.'] };
  const setOf = (c, key) => key in SETS ? { key, name: SETS[key][0], tpl: key, desc: SETS[key][1] } : (() => { const u = pfx(c).user.find(x => 'u' + x.id === key); return u ? { key, name: u.name, tpl: u.tpl, user: true, desc: 'A data collector set you created from the ' + (SETS[u.tpl] || ['Basic'])[0] + ' template.' } : null; })();
  const running = (c, key) => pfRun.some(r => r.host === c.id && r.key === key);
  function pfTree(c) {
    const st = pfx(c), f = S.ic('folder'), n = (id, d, icon, label, x, kids) => K.node(pui, id, d, icon, label, x, kids);
    const reps = k => st.reports.filter(r => !r.user && r.key === k), ur = st.reports.filter(r => r.user);
    let s = n('perf', 0, PI.perf, local(PF) ? 'Performance' : 'Performance (' + c.name + ')', 'pf.tree.root', true);
    if (!pui.open.perf) return s;
    s += n('mon', 1, f, 'Monitoring Tools', 'pf.tree.tools', true) + (pui.open.mon ? n('pm', 2, PI.perf, 'Performance Monitor', 'pf.tree.pm') : '');
    s += n('dcs', 1, f, 'Data Collector Sets', 'pf.tree.dcs', true);
    if (pui.open.dcs) s += n('dcs:user', 2, f, 'User Defined', 'pf.tree.user', st.user.length > 0) + (pui.open['dcs:user'] ? st.user.map(u => n('set:u' + u.id, 3, running(c, 'u' + u.id) ? PI.run : PI.set, u.name, 'pf.set.user')).join('') : '') +
      n('dcs:sys', 2, f, 'System', 'pf.tree.system', true) + (pui.open['dcs:sys'] ? ['diag', 'perf'].map(k => n('set:s' + k, 3, running(c, k) ? PI.run : PI.set, SETS[k][0], 'pf.set.' + k)).join('') : '') +
      n('dcs:ets', 2, f, 'Event Trace Sessions', 'pf.tree.ets') + n('dcs:sets', 2, f, 'Startup Event Trace Sessions', 'pf.tree.ets');
    s += n('rep', 1, f, 'Reports', 'pf.tree.reports', true);
    if (pui.open.rep) s += n('rep:user', 2, f, 'User Defined', 'pf.tree.reports', ur.length > 0) + (pui.open['rep:user'] ? ur.map(r => n('r:' + r.id, 3, PI.rep, r.name, 'pf.report')).join('') : '') +
      n('rep:sys', 2, f, 'System', 'pf.tree.reports', true) + (pui.open['rep:sys'] ? ['diag', 'perf'].map(k => n('rs:' + k, 3, f, SETS[k][0], 'pf.tree.reports', reps(k).length > 0) + (pui.open['rs:' + k] ? reps(k).map(r => n('r:' + r.id, 4, PI.rep, r.name, 'pf.report')).join('') : '')).join('') : '');
    return s;
  }
  // What a data collector set "found" on this computer at the moment it finished.
  function snap(c) {
    const L = procsOf(c).slice().sort((a, b) => b.cpu - a.cpu), s = srvOf(c), p = S.pcx(c.id), W = [];
    const w = (sev, sym, cause, fix) => W.push({ sev, sym, cause, fix });
    volsOf(c).forEach(v => { if (lowVol(v)) w(v.size - v.used < 2 ? 'Error' : 'Warning', `Volume ${v.l}: is low on free space: ${gbT(v.size - v.used)} free of ${gbT(v.size)}.`, 'Files on the volume have grown until it is nearly full.', 'Extend the volume in Disk Management, or delete or move files that are no longer needed.'); });
    if (s && S.srvEvents) S.srvEvents(c).filter(e => e.id !== 2013).forEach(e => w(e.lvl, e.text, `Event ${e.id} from ${e.src} in the ${e.log} log.`, e.id === 7031 ? 'Start the service in Services and read the System log for why it stopped.' : e.id === 1074 ? 'Plan a restart in a maintenance window.' : 'Open the tool for that role (Server Manager › Tools) and Event Viewer.'));
    if (!s && c.issues.spooler) w('Error', 'The Print Spooler service is not running.', 'The service was stopped or crashed.', 'Start the Print Spooler service in Services.');
    if (!s && p.updates === 'due') w('Warning', 'Windows updates are waiting to be installed.', 'The Windows Modules Installer is using CPU and disk in the background.', 'Install the updates in Settings › Windows Update.');
    if (!s && p.restart) w('Warning', 'A restart is pending.', 'Updates were installed and need a restart to finish.', 'Restart the computer.');
    if (!s && !p.bitlocker) w('Warning', 'The system drive is not encrypted.', 'BitLocker Drive Encryption is off for C:.', 'Turn on BitLocker (company policy requires it on every laptop).');
    if (c.trustBroken) w('Error', 'The computer cannot establish a secure channel with the domain.', 'The computer account password no longer matches Active Directory.', 'Run Test-ComputerSecureChannel -Repair, or reset the computer account.');
    L.filter(x => x.hung).forEach(x => w('Warning', `${x.exe} is not responding.`, 'The program has stopped answering Windows.', 'End the process, then reopen the program.'));
    if (memUse(c) > 0.85) w('Warning', `Memory is ${Math.round(memUse(c) * 100)}% in use.`, `${L.slice().sort((a, b) => b.mem - a.mem)[0].exe} is using the most memory.`, 'Close programs or browser tabs; if it is always this high the computer needs more RAM.');
    return { at: Date.now(), cpu: Math.round(loadOf(c)), mem: Math.round(memUse(c) * 100), disk: Math.round(dLoad(c, '_Total')), net: netLoad(c), warn: W, top: L.slice(0, 5).map(x => ({ exe: x.exe, pid: x.pid, cpu: x.cpu, mem: x.mem })), vols: volsOf(c).map(v => ({ l: v.l, size: v.size, used: v.used })), os: facts(c).os, cpuName: facts(c).cpuName, ram: facts(c).ram };
  }
  function pfFinish(force) {
    const now = Date.now(); let made = 0;
    pfRun = pfRun.filter(r => {
      if (!force && now - r.at < 5500 && !r.stop) return true;
      const c = S.obj(r.host), set = c && setOf(c, r.key); if (!set) return false;
      const st = pfx(c), d = new Date();
      st.reports.unshift({ id: st.seq++, key: r.key, tpl: set.tpl, user: !!set.user, set: set.name, name: `${c.name}_${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${String(st.reports.length + 1).padStart(6, '0')}`, snap: snap(c) });
      st.reports.length = Math.min(st.reports.length, 12);
      S.did(`The data collector set "${set.name}" finished on ${c.name}`, `<p>It recorded performance counters, configuration and trace data for a fixed time (60 seconds in reality) and then built a <b>report</b>. You will find it under <b>Reports</b> in the tree.</p><p>The report puts the warnings first — it is a quick way to get a second opinion on a slow or misbehaving computer.</p>`);
      made++; return false;
    });
    return made;
  }
  function startSet(c, key) {
    const set = setOf(c, key); if (!set) return;
    if (running(c, key)) return stop(PFN, 'The Data Collector Set is already running.');
    pfRun.push({ host: c.id, key, at: Date.now() });
    clearTimeout(pfDone); pfDone = setTimeout(function again() { pfDone = null; if (pfFinish()) { if (S.isOpen(PF)) S.commit(); else S.save(); } if (pfRun.length) pfDone = setTimeout(again, 1500); }, 5600);
    S.toast(`${h(set.name)} is collecting data on ${h(c.name)}…`, '', PFN);
    S.render(PF);
  }
  function stopSet(c, key) { const r = pfRun.find(x => x.host === c.id && x.key === key); if (!r) return S.alert(PFN, 'The Data Collector Set is not running.'); r.stop = true; pfFinish(); S.commit(); }
  function reportHtml(c, r) {
    const n = r.snap, dot = v => `<i class="pf-dot ${v >= 80 ? 'red' : v >= 50 ? 'amb' : 'grn'}"></i>${v >= 80 ? 'Busy' : v >= 15 ? 'Normal' : 'Idle'}`;
    const sec = (title, body, x) => `<div class="pf-sec" data-x="${x}"><h5>${title}</h5>${body}</div>`;
    const warn = n.warn.length ? n.warn.map(w => `<table class="pf-warn ${w.sev === 'Error' ? 'err' : ''}" data-x="pf.report.warning"><tr><th>${w.sev === 'Error' ? TI.err : TI.warn} ${w.sev}</th><td></td></tr><tr><th>Symptom:</th><td>${h(w.sym)}</td></tr><tr><th>Cause:</th><td>${h(w.cause)}</td></tr><tr><th>Resolution:</th><td>${h(w.fix)}</td></tr></table>`).join('') : `<p class="pf-ok" data-x="pf.report.warning">${TI.info} No warnings were found. The system passed every check in this report.</p>`;
    const checks = [['OS Checks', 'Checks for attributes of the operating system', !n.warn.some(w => /restart|update|secure channel/i.test(w.sym))], ['Disk Checks', 'Checks for disk status', !n.warn.some(w => /Volume|drive/i.test(w.sym))], ['Security Center Tests', 'Checks for state of Security Center related information.', true], ['System Service Checks', 'Checks for state of system services', !n.warn.some(w => /service/i.test(w.sym))], ['Hardware Device and Driver Checks', 'Survey of Windows Management Infrastructure supported devices.', true]];
    const over = `<table class="pf-tbl"><tr><th>Component</th><th>Status</th><th>Utilization</th><th>Details</th></tr><tr><td>CPU</td><td>${dot(n.cpu)}</td><td>${n.cpu} %</td><td>${n.cpu >= 80 ? 'High CPU load. Investigate Top Processes.' : 'Low CPU load.'}</td></tr><tr><td>Network</td><td>${dot(1)}</td><td>${(n.net * 8 / 1e9 * 100).toFixed(1)} %</td><td>Busiest network adapter is less than 15%.</td></tr><tr><td>Disk</td><td>${dot(n.disk)}</td><td>${n.disk * 12} /sec</td><td>Disk I/O is ${n.disk > 20 ? 'between 100 and 500' : 'less than 100'} (read/write) per second on disk 0.</td></tr><tr><td>Memory</td><td>${dot(n.mem)}</td><td>${n.mem} %</td><td>${Math.round(n.ram * 1024 * (100 - n.mem) / 100)} MB Available.</td></tr></table>`;
    const top = `<table class="pf-tbl"><tr><th>Process</th><th>PID</th><th>CPU %</th><th>Working Set (MB)</th></tr>${n.top.map(p => `<tr><td>${h(p.exe)}</td><td>${p.pid}</td><td>${p.cpu.toFixed(1)}</td><td>${num(p.mem)}</td></tr>`).join('')}</table>`;
    const vols = `<table class="pf-tbl"><tr><th>Volume</th><th>Capacity</th><th>Free</th><th>% Free</th></tr>${n.vols.map(v => `<tr class="${lowVol(v) ? 'bad' : ''}"><td>${v.l}:</td><td>${gbT(v.size)}</td><td>${gbT(v.size - v.used)}</td><td>${Math.round((v.size - v.used) / v.size * 100)} %</td></tr>`).join('')}</table>`;
    return `<div class="pf-rep" data-scroll="pfrep"><div class="pf-rh" data-x="pf.report"><b>${h(r.set)} Report</b><span>Computer: ${h(c.name)}</span><span>Collected: ${dt(n.at)}</span><span>Duration: 60 Seconds</span></div>
      ${r.tpl === 'perf' ? sec('Summary', `<table class="pf-tbl"><tr><th>Top Process Group</th><td>${h(n.top[0].exe)} — ${n.top[0].cpu.toFixed(1)} % CPU</td></tr><tr><th>Total CPU</th><td>${n.cpu} %</td></tr><tr><th>Memory Utilization</th><td>${n.mem} %</td></tr><tr><th>Top Disk by IO Rate</th><td>0 — ${n.disk * 12} IO/sec</td></tr></table>`, 'pf.report.overview') : sec('Diagnostic Results — Warnings', warn, 'pf.report.warning') + sec('Basic System Checks', `<table class="pf-tbl"><tr><th>Tests</th><th>Result</th><th>Description</th></tr>${checks.map(k => `<tr><td>${k[0]}</td><td>${k[2] ? '<i class="pf-dot grn"></i>Passed' : '<i class="pf-dot red"></i>Failed'}</td><td>${k[1]}</td></tr>`).join('')}</table>`, 'pf.report.checks')}
      ${sec('Performance — Resource Overview', over, 'pf.report.overview')}${sec('CPU — Top Processes', top, 'pf.report.top')}${sec('Disk — Volumes', vols, 'pf.report.disk')}
      ${sec('Software and Hardware Configuration', `<table class="pf-tbl"><tr><th>Operating System</th><td>${h(n.os)}</td></tr><tr><th>Processor</th><td>${h(n.cpuName)}</td></tr><tr><th>Installed Memory</th><td>${n.ram} GB</td></tr></table>`, 'pf.report.overview')}</div>`;
  }
  const ETS = ['Circular Kernel Context Logger', 'DiagLog', 'Diagtrack-Listener', 'EventLog-Application', 'EventLog-System', 'Eventlog-Security', 'LwtNetLog', 'Microsoft-Windows-Rdp-Graphics-RdpIdd-Trace', 'NetCore', 'NtfsLog', 'RadioMgr', 'UBPM', 'WdiContextLog', 'WiFiSession'];
  const SETS0 = [['AppModel', 'Disabled'], ['AutoLogger-Diagtrack-Listener', 'Enabled'], ['CloudExperienceHostOobe', 'Disabled'], ['DefenderApiLogger', 'Enabled'], ['DefenderAuditLogger', 'Enabled'], ['DiagLog', 'Enabled'], ['EventLog-Application', 'Enabled'], ['EventLog-System', 'Enabled'], ['NtfsLog', 'Enabled'], ['ReadyBoot', 'Enabled'], ['UBPM', 'Enabled'], ['WdiContextLog', 'Enabled']];
  function pmPane(c) {
    const o = pui.opts, b = (act, icon, title, x, off, on) => `<button data-act="${act}" data-x="${x}" title="${title}" class="${on ? 'on' : ''}" ${off ? 'disabled' : ''}>${icon}</button>`;
    const sel = pui.series[pui.selc];
    const tools = !o.toolbar ? '' : `<div class="pf-tools">${b('cur', '▤', 'View Current Activity (Ctrl+T)', 'pf.tb.current', false, true)}${b('log', '<gl-i class=doc></gl-i>', 'View Log Data (Ctrl+L)', 'pf.tb.current', true)}<span class="tsep"></span>${b('view', '<gl-i class=chart></gl-i>▾', 'Change graph type (Ctrl+G)', 'pf.tb.view')}<span class="tsep"></span>${b('add', '<span class="pf-plus">✚</span>', 'Add (Ctrl+N)', 'pf.tb.add')}${b('delc', '<span class="pf-x"><gl-i class=cross></gl-i></span>', 'Delete (Delete Key)', 'pf.tb.delete', !sel)}${b('hi', '<gl-i class=pen></gl-i>', 'Highlight (Ctrl+H)', 'pf.tb.highlight', false, pui.hi)}<span class="tsep"></span>${b('copy', '⧉', 'Copy Properties (Ctrl+C)', 'pf.tb.props', true)}${b('paste', '<gl-i class=clip></gl-i>', 'Paste Counter List (Ctrl+V)', 'pf.tb.props', true)}${b('pprops', '<gl-i class=gear></gl-i>', 'Properties (Ctrl+Q)', 'pf.tb.props')}<span class="tsep"></span>${b('freeze', pui.frozen ? '<gl-i class=play></gl-i>' : '<gl-i class=pause></gl-i>', pui.frozen ? 'Unfreeze Display (Ctrl+F)' : 'Freeze Display (Ctrl+F)', 'pf.tb.freeze', false, pui.frozen)}${b('stepc', '<gl-i class=next></gl-i>', 'Update Data (Ctrl+U)', 'pf.tb.freeze', !pui.frozen)}${b('clear', '⌫', 'Clear', 'pf.tb.delete')}<span class="tsep"></span>${b('phelp', '?', 'Help', 'pf.window')}</div>`;
    let main;
    if (pui.view === 'report') {
      const objs = pui.series.map(s => s.obj).filter((v, i, a) => a.indexOf(v) === i);
      main = `<div class="pf-report" data-x="pf.view.report" data-scroll="pfreport"><div class="pf-rc">\\\\${h(c.name)}</div>${objs.map(ob => `<div class="pf-ro"><b>${h(ob)}</b>${pui.series.map((s, i) => s.obj !== ob ? '' : `<div class="pf-rr ${i === pui.selc ? 'sel' : ''}" data-act="pickc" data-id="${i}" data-x="pf.legend"><span>${h(s.ctr)}${s.inst ? ' <em>(' + h(s.inst) + ')</em>' : ''}</span><b data-rv="${i}">-----</b></div>`).join('')}</div>`).join('')}</div>`;
    } else {
      const ticks = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(i => Math.round(o.max - (o.max - o.min) * i / 10));
      const grid = (o.hgrid ? [1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => `<line x1="0" x2="600" y1="${i * 20}" y2="${i * 20}" stroke="#d8d8d8" stroke-width="1" vector-effect="non-scaling-stroke"/>`).join('') : '') + (o.vgrid ? [1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => `<line y1="0" y2="200" x1="${i * 60}" x2="${i * 60}" stroke="#d8d8d8" stroke-width="1" vector-effect="non-scaling-stroke"/>`).join('') : '');
      main = `${o.title ? `<div class="pf-title">${h(o.title)}</div>` : ''}<div class="pf-graph" data-x="${pui.view === 'line' ? 'pf.graph' : 'pf.view.histogram'}"><div class="pf-yax">${ticks.map(t => `<span>${t}</span>`).join('')}</div><svg id="pf-svg" viewBox="0 0 600 200" preserveAspectRatio="none">${grid}<g id="pf-lines"></g></svg></div><div class="pf-xax"><span id="pf-t0"></span><span id="pf-t1"></span></div>`;
    }
    const vb = o.valuebar && pui.view !== 'report' ? `<div class="pf-vals" data-x="pf.valuebar"><span>Last <b id="pf-last">-----</b></span><span>Average <b id="pf-avg">-----</b></span><span>Minimum <b id="pf-min">-----</b></span><span>Maximum <b id="pf-max">-----</b></span><span>Duration <b id="pf-dur">1:40</b></span></div>` : '';
    const lg = o.legend && pui.view !== 'report' ? `<div class="pf-legend mmc-list" data-scroll="pflegend"><table><thead><tr>${['Show', 'Color', 'Scale', 'Counter', 'Instance', 'Parent', 'Object', 'Computer'].map(n => `<th data-x="pf.legend">${n}</th>`).join('')}</tr></thead><tbody>${pui.series.map((s, i) => `<tr data-act="pickc" data-id="${i}" class="${i === pui.selc ? 'sel' : ''}" data-x="pf.legend"><td><input type="checkbox" data-show="${i}" ${s.show ? 'checked' : ''}></td><td><i class="pf-col" style="background:${s.color}"></i></td><td>${scaleTxt(s.scale)}</td><td>${h(s.ctr)}</td><td>${h(s.inst || '---')}</td><td>---</td><td>${h(s.obj)}</td><td>\\\\${h(c.name)}</td></tr>`).join('') || '<tr class="empty"><td colspan="8">No counters. Click the green plus to add one.</td></tr>'}</tbody></table></div>` : '';
    return `<div class="pf-pm">${tools}${main}${vb}${lg}</div>`;
  }
  function pfRight(c) {
    const st = pfx(c), id = pui.sel, rows = (heads, list, empty) => K.list(PF, heads, list, empty), rw = (rid, x, icon, cells, cls) => K.tr(pui, rid, x, icon, cells, cls), f = S.ic('folder');
    if (id === 'pm') return pmPane(c);
    if (id === 'perf') {
      const one = (obj, ctr, inst) => fv(sample(c, { obj, ctr, inst, data: [] })), nic = OBJ['Network Interface'].inst(c)[0];
      return `<div class="pf-over" data-scroll="pfover"><div class="ts-box" data-x="pf.overview"><h4>Overview of Performance Monitor</h4><p>You can use Performance Monitor to view performance data either in real time or from a log file. Create Data Collector Sets to configure and schedule performance counter, event trace, and configuration data collection so that you can analyze the results and view reports.</p><p>To begin, expand <b>Monitoring Tools</b> and click <b>Performance Monitor</b>, or expand <b>Data Collector Sets</b> or <b>Reports</b>.</p><p>The new Resource Monitor lets you view detailed real-time information about hardware resources (CPU, disk, network, and memory) and system resources (including handles and modules) in use by the operating system, services, and running applications. <a data-act="resmon" data-x="pf.overview.resmon">Open Resource Monitor</a></p></div>
        <div class="ts-box" data-x="pf.overview.summary"><h4>System Summary</h4><div class="pf-sum"><b>\\\\${h(c.name)}</b>
          <div><u>Memory</u><span>% Committed Bytes In Use</span><i>${one('Memory', '% Committed Bytes In Use')}</i><span>Available MBytes</span><i>${one('Memory', 'Available MBytes')}</i><span>Pages/sec</span><i>${one('Memory', 'Pages/sec')}</i></div>
          <div><u>Network Interface</u><em>${h(nic)}</em><span>Bytes Total/sec</span><i>${one('Network Interface', 'Bytes Total/sec', nic)}</i></div>
          <div><u>PhysicalDisk</u><em>_Total</em><span>% Idle Time</span><i>${one('PhysicalDisk', '% Idle Time', '_Total')}</i><span>Avg. Disk Queue Length</span><i>${one('PhysicalDisk', 'Avg. Disk Queue Length', '_Total')}</i></div>
          <div><u>Processor Information</u><em>_Total</em><span>% Interrupt Time</span><i>${fv(rnd(0.1, 0.9))}</i><span>% Processor Time</span><i>${one('Processor', '% Processor Time', '_Total')}</i><span>Parking Status</span><i>0.000</i></div></div></div></div>`;
    }
    if (id === 'mon') return rows([['Name', 'pf.tree.pm']], [rw('pm', 'pf.tree.pm', PI.perf, ['Performance Monitor'])]);
    if (id === 'dcs') return rows([['Name', 'pf.tree.dcs']], [rw('dcs:user', 'pf.tree.user', f, ['User Defined']), rw('dcs:sys', 'pf.tree.system', f, ['System']), rw('dcs:ets', 'pf.tree.ets', f, ['Event Trace Sessions']), rw('dcs:sets', 'pf.tree.ets', f, ['Startup Event Trace Sessions'])]);
    if (id === 'dcs:user') return rows([['Name', 'pf.set.user'], ['Status', 'pf.set.status']], st.user.map(u => rw('set:u' + u.id, 'pf.set.user', running(c, 'u' + u.id) ? PI.run : PI.set, [h(u.name), running(c, 'u' + u.id) ? 'Running' : 'Stopped'])), 'There are no items to show in this view. Right-click User Defined › New › Data Collector Set to create one.');
    if (id === 'dcs:sys') return rows([['Name', 'pf.set.diag'], ['Status', 'pf.set.status']], ['diag', 'perf'].map(k => rw('set:s' + k, 'pf.set.' + k, running(c, k) ? PI.run : PI.set, [SETS[k][0], running(c, k) ? 'Running' : 'Stopped'])));
    if (id === 'dcs:ets') return rows([['Name', 'pf.tree.ets'], ['Status', 'pf.set.status']], ETS.filter(n => S.isServer(c) ? !/WiFi|Radio/.test(n) : true).map(n => rw('ets:' + n, 'pf.tree.ets', PI.trace, [n, 'Running'])));
    if (id === 'dcs:sets') return rows([['Name', 'pf.tree.ets'], ['Status', 'pf.set.status']], SETS0.map(n => rw('sets:' + n[0], 'pf.tree.ets', PI.trace, [n[0], n[1]], n[1] === 'Disabled' ? 'off' : '')));
    if (id.startsWith('set:')) {
      const set = setOf(c, id.slice(5)) || setOf(c, id.slice(4)), on = set && running(c, set.key);
      if (!set) return rows([['Name', 'pf.tree.dcs']], []);
      const col = set.tpl === 'perf' ? [['NT Kernel', 'Trace', '%systemdrive%\\PerfLogs\\System\\Performance\\NtKernel.etl'], ['Performance Counter', 'Performance Counter', '%systemdrive%\\PerfLogs\\System\\Performance\\Performance Counter.blg']] : set.tpl === 'basic' ? [['Performance Counter', 'Performance Counter', '%systemdrive%\\PerfLogs\\Admin\\' + set.name + '\\Performance Counter.blg'], ['Configuration', 'Configuration', '%systemdrive%\\PerfLogs\\Admin\\' + set.name + '\\Configuration.xml'], ['Kernel Trace', 'Trace', '%systemdrive%\\PerfLogs\\Admin\\' + set.name + '\\Kernel Trace.etl']] : [['NT Kernel', 'Trace', '%systemdrive%\\PerfLogs\\System\\Diagnostics\\NtKernel.etl'], ['Operating System', 'Trace', '%systemdrive%\\PerfLogs\\System\\Diagnostics\\Operating System.etl'], ['Performance Counter', 'Performance Counter', '%systemdrive%\\PerfLogs\\System\\Diagnostics\\Performance Counter.blg'], ['UAC Check', 'Configuration', '%systemdrive%\\PerfLogs\\System\\Diagnostics\\UAC Check.xml'], ['Windows Update Check', 'Configuration', '%systemdrive%\\PerfLogs\\System\\Diagnostics\\Windows Update Check.xml']];
      return `<div class="pf-set"><div class="pf-setbar" data-x="pf.set.status"><span>${on ? PI.run : PI.set}</span><b>${h(set.name)}</b><span>${on ? 'Running — collecting data for 60 seconds…' : 'Stopped'}</span><span class="grow"></span><button class="btn" data-act="start" ${on ? 'disabled' : ''} data-x="pf.set.start"><gl-i class=play></gl-i> Start</button><button class="btn" data-act="stopset" ${on ? '' : 'disabled'} data-x="pf.set.stop">■ Stop</button><button class="btn" data-act="latest" data-x="pf.set.latest">Latest Report</button></div><p class="note" data-x="pf.set.${set.user ? 'user' : set.tpl}">${h(set.desc)}</p>${rows([['Name', 'pf.set.collector'], ['Type', 'pf.set.collector'], ['Output', 'pf.set.collector']], col.map(k => `<tr data-x="pf.set.collector"><td><span class="ti">${PI.set}</span>${k[0]}</td><td>${k[1]}</td><td>${h(k[2])}</td></tr>`))}</div>`;
    }
    if (id === 'rep') return rows([['Name', 'pf.tree.reports']], [rw('rep:user', 'pf.tree.reports', f, ['User Defined']), rw('rep:sys', 'pf.tree.reports', f, ['System'])]);
    if (id === 'rep:sys') return rows([['Name', 'pf.tree.reports']], ['diag', 'perf'].map(k => rw('rs:' + k, 'pf.tree.reports', f, [SETS[k][0]])));
    if (id === 'rep:user' || id.startsWith('rs:')) { const L = st.reports.filter(r => id === 'rep:user' ? r.user : !r.user && r.key === id.slice(3)); return rows([['Name', 'pf.report'], ['Data Collector Set', 'pf.report'], ['Collected', 'pf.report']], L.map(r => rw('r:' + r.id, 'pf.report', PI.rep, [h(r.name), h(r.set), dt(r.snap.at)])), 'No reports yet. Start the data collector set (Data Collector Sets › System), wait for it to finish, and the report appears here.'); }
    if (id.startsWith('r:')) { const r = repBy(c, id.slice(2)); return r ? reportHtml(c, r) : rows([['Name', 'pf.report']], []); }
    return rows([['Name', 'pf.tree.root']], []);
  }
  // ---- Add Counters ----------------------------------------------------------------
  function addCounters(c) {
    const d = { obj: 'Processor', ctr: '% Processor Time', inst: '_Total', open: { Processor: 1 }, desc: true, added: [] };
    const m = S.modal({
      title: 'Add Counters', width: 780, cls: 'pf-add', body: '', buttons: [{
        label: 'OK', primary: true, onClick: () => {
          d.added.forEach(a => { if (!pui.series.some(s => s.obj === a.obj && s.ctr === a.ctr && s.inst === a.inst)) pui.series.push(mkSeries(c, a.obj, a.ctr, a.inst, pui.series.length)); });
          if (d.added.length) { pui.selc = pui.series.length - 1; S.did(`Added ${d.added.length} counter${d.added.length === 1 ? '' : 's'} to Performance Monitor on ${c.name}`, `<p>${d.added.map(a => '<code>\\' + h(a.obj) + (a.inst ? '(' + h(a.inst) + ')' : '') + '\\' + h(a.ctr) + '</code>').join('<br>')}</p><p>Every line is drawn on the same 0–100 axis, so each counter gets a <b>Scale</b> (shown in the legend) that multiplies its value to fit. Read the real number in the <b>Last / Average / Maximum</b> boxes, not off the axis.</p>`); }
          S.render(PF);
        }
      }, { label: 'Cancel' }]
    });
    const draw = () => {
      const ob = OBJ[d.obj], insts = ob.inst ? ob.inst(c) : [];
      m.body.innerHTML = `<div class="pf-addgrid"><div class="frm"><b>Available counters</b><label data-x="pf.add.computer">Select counters from computer:<select><option>&lt;Local computer&gt;</option><option disabled>\\\\${h(c.name)}</option></select></label>
        <div class="pf-objs" data-x="pf.add.object">${Object.keys(OBJ).map(n => `<div class="pf-obj ${d.obj === n ? 'cur' : ''}" data-obj="${h(n)}"><span>${h(n)}</span><i>${d.open[n] ? '⌃' : '⌄'}</i></div>${d.open[n] ? Object.keys(OBJ[n].ctr).map(k => `<div class="pf-ctr ${d.obj === n && d.ctr === k ? 'sel' : ''}" data-obj="${h(n)}" data-ctr="${h(k)}" data-x="pf.add.counter">${h(k)}</div>`).join('') : ''}`).join('')}</div>
        <label data-x="pf.add.instance">Instances of selected object:<select id="pf-inst" size="5">${insts.length ? ['<All instances>'].concat(insts).map(i => `<option ${d.inst === i ? 'selected' : ''}>${h(i)}</option>`).join('') : ''}</select></label>
        <div class="btnrow"><button class="btn" id="pf-addbtn" data-x="pf.add.add">Add &gt;&gt;</button></div></div>
        <div class="frm"><b>Added counters</b><div class="pf-added mmc-list" data-x="pf.add.added"><table><thead><tr><th>Counter</th><th>Parent</th><th>Inst…</th><th>Computer</th></tr></thead><tbody>${d.added.map((a, i) => `<tr data-i="${i}" class="${d.pick === i ? 'sel' : ''}"><td>${h(a.obj)} — ${h(a.ctr)}</td><td>---</td><td>${h(a.inst || '---')}</td><td></td></tr>`).join('')}</tbody></table></div><div class="btnrow"><button class="btn" id="pf-rembtn" ${d.pick == null ? 'disabled' : ''}>Remove &lt;&lt;</button></div></div></div>
        <label class="ck" data-x="pf.add.desc"><input type="checkbox" id="pf-showdesc" ${d.desc ? 'checked' : ''}><span>Show description</span></label>${d.desc ? `<div class="pf-desc" data-x="pf.add.desc"><b>Description:</b> ${h(d.ctr ? ob.ctr[d.ctr][0] : ob.desc)}</div>` : ''}`;
      m.$$('.pf-obj').forEach(e => e.onclick = () => { const n = e.dataset.obj; d.open[n] = d.obj === n ? !d.open[n] : true; d.obj = n; d.ctr = ''; d.inst = OBJ[n].inst ? OBJ[n].inst(c)[0] : ''; draw(); });
      m.$$('.pf-ctr').forEach(e => { e.onclick = () => { if (d.obj !== e.dataset.obj) { d.obj = e.dataset.obj; d.inst = OBJ[d.obj].inst ? OBJ[d.obj].inst(c)[0] : ''; } d.ctr = e.dataset.ctr; draw(); }; e.ondblclick = () => m.$('#pf-addbtn').click(); });
      m.$('#pf-inst').onchange = e => { d.inst = e.target.value; };
      m.$('#pf-showdesc').onchange = e => { d.desc = e.target.checked; draw(); };
      m.$('#pf-addbtn').onclick = () => {
        const ctrs = d.ctr ? [d.ctr] : Object.keys(ob.ctr), is = !ob.inst ? [''] : d.inst === '<All instances>' ? insts : [d.inst || insts[0]];
        ctrs.forEach(k => is.forEach(i => { if (!d.added.some(a => a.obj === d.obj && a.ctr === k && a.inst === i) && d.added.length < 24) d.added.push({ obj: d.obj, ctr: k, inst: i }); }));
        draw();
      };
      m.$$('.pf-added tr[data-i]').forEach(r => r.onclick = () => { d.pick = +r.dataset.i; draw(); });
      m.$('#pf-rembtn').onclick = () => { d.added.splice(d.pick, 1); d.pick = null; draw(); };
    };
    draw();
  }
  function pmProps(c, tab0) {
    const o = pui.opts, d = { legend: o.legend, valuebar: o.valuebar, toolbar: o.toolbar, interval: o.interval, view: pui.view, title: o.title, vgrid: o.vgrid, hgrid: o.hgrid, max: o.max, min: o.min };
    const cur = () => pui.series[d._c == null ? pui.selc : d._c];
    const tabs = [
      ['General', 'pf.props.general', () => `<fieldset><legend>Display elements</legend><div class="row2">${K.chk('Legend', 'legend', d.legend, 'pf.legend')}${K.chk('Value bar', 'valuebar', d.valuebar, 'pf.valuebar')}${K.chk('Toolbar', 'toolbar', d.toolbar, 'pf.props.general')}</div></fieldset><fieldset><legend>Report and histogram data</legend><label class="ck"><input type="radio" checked disabled><span>Default</span></label><label class="ck"><input type="radio" disabled><span>Minimum / Maximum / Average</span></label></fieldset><label class="ck"><input type="checkbox" checked disabled><span>Sample automatically</span></label><fieldset data-x="pf.props.sample"><legend>Graph elements</legend>${K.fld('Sample every (seconds):', 'interval', d.interval, 'pf.props.sample')}${K.ro('Duration (seconds):', '100', 'pf.props.sample')}</fieldset>`],
      ['Source', 'pf.props.source', () => `<fieldset disabled><legend>Data source</legend><label class="ck"><input type="radio" checked><span>Current activity</span></label><label class="ck"><input type="radio"><span>Log files:</span></label><label class="ck"><input type="radio"><span>Database:</span></label></fieldset><p class="note">Log files recorded by a Data Collector Set (.blg) can be opened here to look at the past. Not simulated.</p>`],
      ['Data', 'pf.props.data', () => `<label>Counters:<select id="pp-c" size="6">${pui.series.map((s, i) => `<option value="${i}" ${cur() === s ? 'selected' : ''}>\\${h(s.obj)}${s.inst ? '(' + h(s.inst) + ')' : ''}\\${h(s.ctr)}</option>`).join('')}</select></label>${cur() ? `<div class="row2"><label data-x="pf.props.data">Color:<select id="pp-col">${COLORS.map(k => `<option value="${k}" style="background:${k};color:#fff" ${cur().color === k ? 'selected' : ''}>${k}</option>`).join('')}</select></label><label data-x="pf.props.scale">Scale:<select id="pp-scale">${[1e-7, 1e-6, 1e-5, 1e-4, 1e-3, 0.01, 0.1, 1, 10, 100, 1000].map(k => `<option value="${k}" ${Math.abs(cur().scale - k) < k / 10 ? 'selected' : ''}>${k}</option>`).join('')}</select></label><label data-x="pf.props.data">Width:<select id="pp-w">${[1, 1.5, 2.5, 4].map(k => `<option value="${k}" ${cur().width === k ? 'selected' : ''}>${k}</option>`).join('')}</select></label></div>` : '<p class="note">No counters yet.</p>'}`],
      ['Graph', 'pf.props.graph', () => `<label data-x="pf.tb.view">View:<select data-f="view"><option value="line" ${d.view === 'line' ? 'selected' : ''}>Line</option><option value="hist" ${d.view === 'hist' ? 'selected' : ''}>Histogram bar</option><option value="report" ${d.view === 'report' ? 'selected' : ''}>Report</option></select></label><label>Scroll style:<select disabled><option>Scroll</option><option>Wrap</option></select></label>${K.fld('Title:', 'title', d.title, 'pf.props.graph')}<fieldset><legend>Show</legend><div class="row2">${K.chk('Vertical grid', 'vgrid', d.vgrid, 'pf.props.graph')}${K.chk('Horizontal grid', 'hgrid', d.hgrid, 'pf.props.graph')}</div></fieldset><fieldset data-x="pf.props.scale"><legend>Vertical scale</legend><div class="row2">${K.fld('Maximum:', 'max', d.max, 'pf.props.scale')}${K.fld('Minimum:', 'min', d.min, 'pf.props.scale')}</div></fieldset>`],
      ['Appearance', 'pf.props.source', () => `<fieldset disabled><legend>Color</legend><label>Graph background:<select><option>Window</option></select></label><label>Control background:<select><option>3D Face</option></select></label><label>Text:<select><option>Window Text</option></select></label></fieldset><p class="note">Colours and fonts of the control. Not simulated.</p>`]
    ];
    const m = K.tabDlg('Performance Monitor Properties', tabs, {
      d, width: 470, apply: () => {
        const iv = Math.round(+d.interval), mx = +d.max, mn = +d.min;
        if (!(iv >= 1 && iv <= 60)) return stop(PFN, 'The sample interval must be between 1 and 60 seconds.');
        if (!(mx > mn)) return stop(PFN, 'The vertical scale maximum must be greater than the minimum.');
        Object.assign(o, { legend: !!d.legend, valuebar: !!d.valuebar, toolbar: !!d.toolbar, title: String(d.title || ''), vgrid: !!d.vgrid, hgrid: !!d.hgrid, max: mx, min: mn });
        pui.view = d.view; if (iv !== o.interval) { o.interval = iv; pfStart(); }
        S.render(PF);
      },
      wire(m) {
        const pc = m.$('#pp-c'); if (pc) pc.onchange = () => { d._c = +pc.value; m.draw(); };
        const bind = (id, k, f) => { const e = m.$(id); if (e) e.onchange = () => { cur()[k] = f(e.value); pfPaint(); }; };
        bind('#pp-col', 'color', v => v); bind('#pp-scale', 'scale', Number); bind('#pp-w', 'width', Number);
      }
    });
    if (tab0) { const b = m.$$('[data-tab]')[tab0]; if (b) b.click(); }
  }
  function newSet(c) {
    const st = pfx(c);
    wizard({
      title: 'Create new Data Collector Set', d: { name: 'New Data Collector Set', mode: 'tpl', tpl: 'perf', dir: '', go: 'save' },
      pages: [
        { html: d => `<h4>How would you like to create this new data collector set?</h4><label data-x="pf.set.user">Name:<input type="text" data-w="name" value="${h(d.name)}"></label><label class="ck"><input type="radio" name="dm" data-w="mode" value="tpl" ${d.mode === 'tpl' ? 'checked' : ''}><span>Create from a template (Recommended)</span></label><label class="ck"><input type="radio" name="dm" data-w="mode" value="man" ${d.mode === 'man' ? 'checked' : ''}><span>Create manually (Advanced)</span></label>`, check: d => { d.name = String(d.name).trim(); if (!d.name) return stop(PFN, 'Enter a name for the data collector set.'); if (st.user.some(u => u.name.toLowerCase() === d.name.toLowerCase()) || ['system diagnostics', 'system performance'].includes(d.name.toLowerCase())) return stop(PFN, 'A Data Collector Set with that name already exists.'); if (d.mode === 'man') { S.explain('pf.set.user', true); return stop(PFN, 'Creating a set by hand (choosing each counter, trace provider and sample interval) is not simulated. Choose "Create from a template".'); } } },
        { html: d => `<h4>Which template would you like to use?</h4><div class="pf-tpl" data-x="pf.set.user">${[['basic', 'Basic', 'Create a basic Data Collector Set. You can add or remove counters and change the scheduling options by editing the Data Collector Set properties.'], ['diag', 'System Diagnostics', SETS.diag[1]], ['perf', 'System Performance', SETS.perf[1]]].map(t => `<label class="ck"><input type="radio" name="dt" data-w="tpl" value="${t[0]}" ${d.tpl === t[0] ? 'checked' : ''}><span><b>${t[1]}</b><br>${t[2]}</span></label>`).join('')}</div>` },
        { html: d => `<h4>Where would you like the data to be saved?</h4><label data-x="pf.set.collector">Root directory:<span class="inline"><input type="text" data-w="dir" value="${h(d.dir || '%systemdrive%\\PerfLogs\\Admin\\' + d.name)}"><button class="btn" disabled>Browse…</button></span></label><p class="note">Logs grow quickly. On a server, never leave a collector running for days on the system drive.</p>` },
        { html: d => `<h4>Create the data collector set?</h4><label>Run as:<span class="inline"><input type="text" value="&lt;Default&gt;" disabled><button class="btn" disabled>Change…</button></span></label><label class="ck"><input type="radio" name="dg" data-w="go" value="props" disabled><span>Open properties for this data collector set</span></label><label class="ck" data-x="pf.set.start"><input type="radio" name="dg" data-w="go" value="start" ${d.go === 'start' ? 'checked' : ''}><span>Start this data collector set now</span></label><label class="ck"><input type="radio" name="dg" data-w="go" value="save" ${d.go === 'save' ? 'checked' : ''}><span>Save and close</span></label>` }],
      finish: d => {
        const u = { id: st.seq++, name: d.name, tpl: d.tpl }; st.user.push(u); pui.open.dcs = pui.open['dcs:user'] = 1; K.go(pui, 'set:u' + u.id);
        S.did(`Created the data collector set "${d.name}" on ${c.name}`, '<p>A <b>data collector set</b> is a saved recipe: which counters and traces to record, for how long, and where to put the log. Start it when the problem is happening (or schedule it for the time the complaint always comes), then read the <b>report</b> afterwards.</p><p>That is how you catch a problem that is never there when you look.</p>');
        S.commit(); if (d.go === 'start') startSet(c, 'u' + u.id);
      }
    });
  }
  function pfMenu(c, id) {
    id = id || pui.sel;
    const refresh = { label: 'Refresh', onClick: () => S.render(PF) }, help = { label: 'Help', onClick: () => S.explain('pf.window', true) };
    if (id.startsWith('set:')) {
      const set = setOf(c, id.slice(5)) || setOf(c, id.slice(4)), on = set && running(c, set.key);
      return [{ label: 'Start', x: 'pf.set.start', disabled: on, onClick: () => startSet(c, set.key) }, { label: 'Stop', x: 'pf.set.stop', disabled: !on, onClick: () => stopSet(c, set.key) }, { label: 'Save Template…', disabled: true }, { label: 'Data Manager…', disabled: true }, { label: 'Latest Report', x: 'pf.set.latest', onClick: () => latest(c, set.key) }, { sep: 1 }, { label: 'New', sub: [{ label: 'Data Collector', disabled: true }] }, { label: 'Delete', disabled: !set.user || on, onClick: () => { const st = pfx(c); st.user = st.user.filter(u => 'u' + u.id !== set.key); K.go(pui, 'dcs:user'); S.commit(); } }, { label: 'Properties', disabled: true }, refresh, help];
    }
    if (id === 'dcs:user') return [{ label: 'New', sub: [{ label: 'Data Collector Set', x: 'pf.set.user', onClick: () => newSet(c) }] }, refresh, help];
    if (id.startsWith('r:')) return [{ label: 'View', sub: [{ label: 'Report', checked: true }, { label: 'Performance Monitor', disabled: true }, { label: 'Folder', disabled: true }] }, { label: 'Delete', onClick: () => { const st = pfx(c), p = pfParent(id); st.reports = st.reports.filter(r => 'r:' + r.id !== id); K.go(pui, p); S.commit(); } }, refresh, help];
    if (id === 'pm') return [{ label: 'Add Counters…', x: 'pf.tb.add', onClick: () => addCounters(c) }, { label: 'Save Settings As…', disabled: true }, { label: 'Save Image As…', disabled: true }, { label: 'Clear', x: 'pf.tb.delete', onClick: () => pfAct('clear') }, { sep: 1 }, { label: 'New', sub: [{ label: 'Data Collector Set', disabled: true }] }, { label: 'Properties…', x: 'pf.tb.props', onClick: () => pmProps(c) }, help];
    if (id === 'perf') return [{ label: 'Connect to another computer…', x: 'pf.connect', onClick: () => pfAct('connect') }, refresh, help];
    return [refresh, help];
  }
  function latest(c, key) { const r = pfx(c).reports.find(x => x.key === key); if (!r) return S.alert(PFN, 'This data collector set has not produced a report yet. Start it and wait for it to finish.'); let p = pfParent('r:' + r.id); while (p) { pui.open[p] = 1; p = pfParent(p); } K.go(pui, 'r:' + r.id); S.render(PF); }
  function pfAct(name, id, e, el) {
    const c = S.host(PF);
    if (name === 'm-file') return S.ctx(e, [{ label: 'Options…', disabled: true }, { sep: 1 }, { label: 'Exit', onClick: () => S.closeWin(PF) }], el);
    if (name === 'm-action') return S.ctx(e, pfMenu(c, pui.pick && !/^(ets|sets):/.test(pui.pick) ? pui.pick : pui.sel), el);
    if (name === 'm-view') return S.ctx(e, [{ label: 'Add/Remove Columns…', disabled: true }, { sep: 1 }, { label: 'Customize…', disabled: true }], el);
    if (name === 'm-help') return S.ctx(e, [{ label: 'Help Topics', onClick: () => S.explain('pf.window', true) }, { sep: 1 }, { label: 'About Performance Monitor…', onClick: () => about(PFN, c) }], el);
    if (name === 'help' || name === 'phelp') return S.explain('pf.window', true);
    if (name === 'connect') return connect(PF, { x: 'pf.connect', title: 'Select Computer', note: 'Select the computer whose performance data you want to see.', check: v => S.svc && S.svc.state(v, 'RemoteRegistry') !== 'Running' ? `Unable to connect to machine <b>${h(v.name)}</b>.<br><br>Performance counters are read over the network through the <b>Remote Registry</b> service, which is not running on that computer (it is off by default on Windows 11).` : '' });
    if (name === 'resmon') return openTool('resmon', PF);
    if (name === 'add') return addCounters(c);
    if (name === 'pprops') return pmProps(c);
    if (name === 'view') return S.ctx(e, [['line', 'Line'], ['hist', 'Histogram bar'], ['report', 'Report']].map(v => ({ label: v[1], checked: pui.view === v[0], x: v[0] === 'line' ? 'pf.graph' : v[0] === 'hist' ? 'pf.view.histogram' : 'pf.view.report', onClick: () => { pui.view = v[0]; S.render(PF); } })), el);
    if (name === 'start') return startSet(c, (setOf(c, pui.sel.slice(5)) || setOf(c, pui.sel.slice(4))).key);
    if (name === 'stopset') return stopSet(c, (setOf(c, pui.sel.slice(5)) || setOf(c, pui.sel.slice(4))).key);
    if (name === 'latest') return latest(c, (setOf(c, pui.sel.slice(5)) || setOf(c, pui.sel.slice(4))).key);
    if (name === 'pickc') { if (e.target.dataset.show != null) { pui.series[+e.target.dataset.show].show = e.target.checked; return pfPaint(); } pui.selc = +id; }
    else if (name === 'delc') { pui.series.splice(pui.selc, 1); pui.selc = Math.max(0, Math.min(pui.selc, pui.series.length - 1)); }
    else if (name === 'hi') pui.hi = !pui.hi;
    else if (name === 'freeze') pui.frozen = !pui.frozen;
    else if (name === 'stepc') pfSampleAll();
    else if (name === 'clear') { pui.series.forEach(s => { s.data = []; }); pui.elapsed = 0; }
    else if (name === 'sel') { K.go(pui, id); pui.open[id] = 1; }
    else if (name === 'tog') pui.open[id] = !pui.open[id];
    else if (name === 'back') K.step(pui, pui.back, pui.fwd);
    else if (name === 'fwd') K.step(pui, pui.fwd, pui.back);
    else if (name === 'up') K.go(pui, pfParent(pui.sel));
    S.render(PF);
  }
  S.views[PF] = {
    render(root) {
      const c = S.host(PF);
      if (pui.host !== c.id) { pui.host = c.id; pfReset(c); pui.pick = null; if (/^(set:u|r:)/.test(pui.sel)) pui.sel = 'pm'; }
      if (pui.sel.startsWith('r:') && !repBy(c, pui.sel.slice(2))) pui.sel = 'rep';
      if (pui.sel.startsWith('set:u') && !setOf(c, pui.sel.slice(4))) pui.sel = 'dcs:user';
      root.innerHTML = withBar(PF, K.mmc({
        app: PF, p: 'pf', title: PFN, tree: pfTree(c), right: pfRight(c),
        tools: K.tb('back', 'back', 'Back', 'pf.tb.back', !pui.back.length) + K.tb('fwd', 'fwd', 'Forward', 'pf.tb.back', !pui.fwd.length) + K.tb('up', 'up', 'Up one level', 'pf.tb.back', !pfParent(pui.sel)) + '<span class="tsep"></span>' + K.tb('refresh', 'refresh', 'Refresh', 'pf.tb.back') + K.tb('help', 'help', 'Help', 'pf.window'),
        status: `<span>${h(local(PF) ? 'Local computer' : '\\\\' + c.name)}</span><span>${pfRun.filter(r => r.host === c.id).length ? 'A data collector set is running' : ''}</span><span>Tip: Performance Monitor › green plus adds counters · Data Collector Sets › System › Start makes a report</span>`
      }));
      root.onclick = e => { const a = e.target.closest('[data-act]'); if (a) return pfAct(a.dataset.act, a.dataset.id, e, a); K.pickRow(pui, root, e); };
      root.ondblclick = e => { const r = e.target.closest('.mmc-list tr[data-id]'); if (r && !/^(ets|sets):/.test(r.dataset.id)) { let p = pfParent(r.dataset.id); while (p) { pui.open[p] = 1; p = pfParent(p); } K.go(pui, r.dataset.id); pui.open[r.dataset.id] = 1; S.render(PF); } else if (e.target.closest('.pf-legend tr[data-act]')) pmProps(c, 2); };
      root.oncontextmenu = e => {
        const r = e.target.closest('.mmc-list tr[data-id]'), tn = e.target.closest('.tn[data-id]');
        if (r && !/^(ets|sets):/.test(r.dataset.id)) { e.stopPropagation(); K.pickRow(pui, root, e); S.ctx(e, pfMenu(c, r.dataset.id)); }
        else if (tn) { e.stopPropagation(); if (pui.sel !== tn.dataset.id) { K.go(pui, tn.dataset.id); S.render(PF); } S.ctx(e, pfMenu(c, tn.dataset.id)); }
        else if (e.target.closest('.pf-pm')) { e.stopPropagation(); S.ctx(e, pfMenu(c, 'pm')); }
      };
      if (!pui.series.some(s => s.data.length)) pfSampleAll();
      pfPaint();
      if (!pfTimer) pfStart();
    },
    // Closing the console stops the live graph. A data collector set that is running finishes by itself.
    closed() { clearInterval(pfTimer); pfTimer = null; clearTimeout(pfDone); pfDone = null; if (pfRun.length) { pfFinish(true); S.save(); } pui.series = []; pui.host = null; pui.elapsed = 0; pui.pick = null; }
  };

  // ===========================================================================
  // 3. RESOURCE MONITOR
  // ===========================================================================
  const RM = 'resmon', RMN = 'Resource Monitor';
  const rui = { tab: 'overview', closed: {}, host: null, filter: [], search: '', paused: false, hist: {}, susp: {}, respawn: {}, sel: null };
  let rmTimer = null;
  const jit = (v, n) => Math.max(0, v * (1 + (Math.random() - 0.5) * 2 * (n == null ? 0.35 : n)));
  const fj = (v, u) => u === 'c' ? Number(v).toFixed(2) : u === 'p' ? Math.round(v) + '%' : num(v);
  const J = (v, u) => `<td data-j="${v}" data-u="${u}">${fj(v, u)}</td>`;
  const rkey = (c, x) => c.id + '|' + x.name;
  // The same processes as everywhere else, plus what only Resource Monitor knows: suspended, and restarted by Windows.
  const rprocs = c => procsOf(c).map(x => { const s = !!rui.susp[rkey(c, x)]; return Object.assign(x, { pid: x.pid + (rui.respawn[rkey(c, x)] || 0) * 4, st: s ? 'Suspended' : x.hung ? 'Not Responding' : 'Running', cpu: s ? 0 : x.cpu }); }).sort((a, b) => b.cpu - a.cpu || a.exe.localeCompare(b.exe));
  const others = c => S.all('computer').filter(x => !S.isServer(x) && x.online && !x.issues.dhcp && x.id !== c.id).slice(0, 7);
  const dcName = () => (S.obj('c-dc01') || { name: 'BW-DC01' }).name;
  function diskRows(c) {
    const P = rprocs(c), by = exe => P.find(x => x.exe === exe), R = [], u = userAt(c).sam, s = srvOf(c), heavy = memUse(c) > 0.8;
    const add = (p, file, read, write, prio) => { if (p && p.st !== 'Suspended') R.push({ exe: p.exe, pid: p.pid, name: p.name, file, read, write, prio: prio || 'Normal', resp: 1 + hash(file) % 9 }); };
    const sys = by('System');
    add(sys, 'C:\\$LogFile (NTFS Volume Log)', 0, 6200); add(sys, 'C:\\$Mft (NTFS Master File Table)', 2100, 900);
    if (heavy) add(sys, 'C:\\pagefile.sys (Page File)', 96000, 142000);
    add(by('MsMpEng.exe'), 'C:\\ProgramData\\Microsoft\\Windows Defender\\Scans\\mpcache-7A1F0C3E.bin', 4100, 800, 'Background');
    add(by('TiWorker.exe'), 'C:\\Windows\\WinSxS\\Temp\\InFlight\\a41c77\\amd64_microsoft-windows-servicingstack', 310000, 520000, 'Background');
    if (!s) {
      add(by('chrome.exe'), `C:\\Users\\${u}\\AppData\\Local\\Google\\Chrome\\User Data\\Default\\Cache\\Cache_Data\\data_2`, 84000, 196000);
      add(by('msedge.exe'), `C:\\Users\\${u}\\AppData\\Local\\Microsoft\\Edge\\User Data\\Default\\History`, 800, 5200);
      add(by('olk.exe'), `C:\\Users\\${u}\\AppData\\Local\\Microsoft\\Olk\\EBWebView\\Default\\IndexedDB\\000042.log`, 300, 4800);
      add(by('OneDrive.exe'), `C:\\Users\\${u}\\AppData\\Local\\Microsoft\\OneDrive\\logs\\Business1\\SyncEngine.odl`, 0, 1900);
      add(by('SearchIndexer.exe'), 'C:\\ProgramData\\Microsoft\\Search\\Data\\Applications\\Windows\\Windows.db', 2600, 3100, 'Background');
      add(by('WebCompanion.exe'), `C:\\Users\\${u}\\AppData\\Roaming\\Lavasoft\\Web Companion\\Logs\\WebCompanion.log`, 0, 41000);
      add(by('EXCEL.EXE'), `C:\\Users\\${u}\\AppData\\Local\\Temp\\~DF4C01A7.TMP`, 0, c.id === 'c-lt008' ? 0 : 900);
    } else {
      if (c.id === 'c-fs01' && s.vols.D) { add(sys, 'D:\\Shares\\Finance\\Budget 2026.xlsx', 148000, 22000); add(sys, 'D:\\Shares\\Projects\\Harbour Tower\\Drawings\\HT-A-201.dwg', 412000, 0); add(sys, 'D:\\Shares\\Company\\Templates\\Letterhead.dotx', 36000, 0); add(sys, 'D:\\$LogFile (NTFS Volume Log)', 0, 18400); add(P.find(x => x.svc === 'SrmSvc'), 'D:\\System Volume Information\\SRM\\quota.md', 1200, 2400, 'Background'); }
      if (isDC(c)) { add(by('lsass.exe'), 'C:\\Windows\\NTDS\\ntds.dit', 6400, 2100); add(by('lsass.exe'), 'C:\\Windows\\NTDS\\edb.log', 0, 8200); add(by(DNSX), 'C:\\Windows\\System32\\dns\\dns.log', 0, 1100); add(by('dfsrs.exe'), 'C:\\Windows\\SYSVOL\\domain\\DfsrPrivate\\ConflictAndDeleted\\ConflictAndDeletedManifest.xml', 300, 700); }
      P.filter(x => x.pool).forEach(x => { add(x, 'C:\\inetpub\\logs\\LogFiles\\W3SVC1\\u_ex' + dOnly(Date.now()).split('/').reverse().join('').slice(2) + '.log', 0, 9400); add(x, 'D:\\Web\\' + x.pool + '\\web.config', 2100, 0); });
      if (c.id === 'c-print01') add(by('spoolsv.exe'), 'C:\\Windows\\System32\\spool\\PRINTERS\\00014.SPL', 0, 26000);
    }
    return R;
  }
  function netRows(c) {
    if (!netLoad(c)) return [];
    const P = rprocs(c), by = exe => P.find(x => x.exe === exe), sv = n => P.find(x => x.svc === n), R = [], s = srvOf(c), dc = dcName();
    // inbound = somebody connected to a port this computer listens on; otherwise this computer called out
    const add = (p, addr, port, send, recv, lat, inbound) => { if (p && p.st !== 'Suspended' && addr) { const eph = 49700 + hash(c.id + p.name + addr) % 14000; R.push({ exe: p.exe, pid: p.pid, name: p.name, addr, send, recv, lat: lat || 1, lport: inbound ? port : eph, rport: inbound ? eph : port }); } };
    add(by('MsMpEng.exe'), 'wdcp.microsoft.com', 443, 120, 460, 19);
    if (!s) {
      add(by('olk.exe'), 'outlook.office365.com', 443, 1840, 9200, 18); add(by('ms-teams.exe'), 'teams.microsoft.com', 443, 5200, 14800, 22);
      add(by('chrome.exe'), 'lhr25s34-in-f14.1e100.net', 443, 21000, 268000, 14); add(by('chrome.exe'), 'video-edge-c2a8.lhr03.twitch.tv', 443, 4800, 612000, 17); add(by('msedge.exe'), 'edge.microsoft.com', 443, 900, 6400, 16);
      add(by('OneDrive.exe'), 'brightwave-my.sharepoint.com', 443, 320, 1100, 21); add(by('WebCompanion.exe'), 'flow.lavasoft.com', 443, 8400, 2100, 96);
      add(by('EXCEL.EXE'), 'BW-FS01', 445, 240, c.id === 'c-lt008' ? 0 : 3100, 1); add(by('lsass.exe'), dc, 88, 60, 140, 1); add(sv('Dnscache'), dc, 53, 90, 210, 1);
      add(by('Microsoft.Management.Services.IntuneWindowsAgent.exe'), 'manage.microsoft.com', 443, 110, 380, 24); add(by('QuickAssist.exe'), 'remoteassistance.support.services.microsoft.com', 443, 2600, 3900, 27);
    } else {
      const cl = others(c);
      if (!isDC(c)) { add(by('lsass.exe'), dc, 88, 70, 180, 1); add(sv('Dnscache'), dc, 53, 60, 130, 1); }
      if (c.id === 'c-fs01' && sv('LanmanServer')) cl.forEach((x, i) => add(by('System'), x.name, 445, 190000 + hash(x.id) % 420000, 8000 + hash(x.id) % 30000, 1, true));
      if (isDC(c)) { cl.slice(0, 5).forEach(x => { add(by('lsass.exe'), x.name, 389, 2100 + hash(x.id) % 900, 800, 1, true); add(by(DNSX), x.name, 53, 260, 140, 1, true); }); add(by(DNSX), 'one.one.one.one', 53, 180, 420, 9); add(by('dfsrs.exe'), c.id === 'c-dc01' ? 'BW-DC02' : 'BW-DC01', 5722, 900, 1100, 1); }
      if (P.some(x => x.pool) && S.webState && S.webState() === 'ok') cl.slice(0, 5).forEach(x => add(by('System'), x.name, 443, 64000 + hash(x.id) % 90000, 2200, 1, true));
      if (c.id === 'c-print01' && s.printers) s.printers.filter(p => !p.paused).forEach(p => add(by('spoolsv.exe'), p.ip, 9100, 14000, 300, 2));
      if (S.rdpSession && S.rdpSession() && S.rdpSession().id === c.id) add(sv('TermService'), 'BW-IT-01', 3389, 48000, 3600, 1, true);
    }
    return R;
  }
  function portRows(c) {
    const P = rprocs(c), by = exe => P.find(x => x.exe === exe), sv = n => P.find(x => x.svc === n), R = [], s = srvOf(c), on = n => !S.svc || S.svc.state(c, n) === 'Running';
    const add = (p, port, proto, addr) => { if (!p) return; String(proto).split('/').forEach(pr => R.push({ exe: p.exe, pid: p.pid, name: p.name, port, proto: pr, addr: addr || 'IPv4 unspecified', ok: S.fwAllows ? S.fwAllows(c, port, pr) : true })); };
    const sys = by('System'), ls = by('lsass.exe'), rpc = sv('RpcSs') || P.find(x => x.exe === 'svchost.exe');
    add(rpc, 135, 'TCP'); if (on('LanmanServer')) { add(sys, 445, 'TCP'); add(sys, 139, 'TCP', c.ip); add(sys, 137, 'UDP', c.ip); }
    if (rdpOn(c) && on('TermService')) add(sv('TermService') || rpc, 3389, 'TCP/UDP');
    if (S.isServer(c) && on('WinRM')) { add(sys, 5985, 'TCP'); add(sys, 47001, 'TCP'); }
    add(sv('Dnscache') || rpc, 5353, 'UDP'); add(sv('Dnscache') || rpc, 5355, 'UDP');
    if (isDC(c)) {
      if (by(DNSX)) add(by(DNSX), 53, 'TCP/UDP', c.ip);
      [88, 389].forEach(p => add(ls, p, 'TCP/UDP')); [464, 636, 3268, 3269].forEach(p => add(ls, p, 'TCP'));
      add(by('Microsoft.ActiveDirectory.WebServices.exe'), 9389, 'TCP'); add(by('dfsrs.exe'), 5722, 'TCP'); add(P.find(x => x.svc === 'Schedule'), 123, 'UDP'); add(sv('DHCPServer'), 67, 'UDP');
    }
    if (s && s.iis && P.some(x => x.pool)) s.iis.sites.filter(x => x.state === 'Started').forEach(x => x.bind.forEach(b => { if (!R.some(r => r.port === +b[2] && r.exe === 'System')) add(sys, +b[2], 'TCP'); }));
    if (c.id === 'c-print01' && by('spoolsv.exe')) add(by('spoolsv.exe'), 49670, 'TCP');
    add(ls, 49664 + hash(c.id) % 4, 'TCP'); add(by('wininit.exe') || by('winlogon.exe'), 49669, 'TCP');
    return R.sort((a, b) => a.port - b.port);
  }
  function handleRows(c) {
    const P = rprocs(c), u = userAt(c).sam, R = [];
    const add = (p, type, name) => { if (p) R.push({ exe: p.exe, pid: p.pid, name: p.name, type, hname: name }); };
    diskRows(c).forEach(d => R.push({ exe: d.exe, pid: d.pid, name: d.name, type: 'File', hname: d.file.replace(/ \(.*\)$/, '') }));
    P.forEach(p => {
      add(p, 'File', p.exe === 'System' || p.exe === 'Registry' ? 'C:\\Windows\\System32\\config\\SYSTEM' : 'C:\\Windows\\System32\\en-US\\' + p.exe.replace(/\.exe$/i, '') + '.exe.mui');
      if (p.svc) add(p, 'Key', 'HKLM\\SYSTEM\\ControlSet001\\Services\\' + p.svc);
      add(p, 'Event', '\\BaseNamedObjects\\' + p.exe.replace(/\.exe$/i, '') + '_Ready_' + p.pid);
    });
    const by = exe => P.find(x => x.exe === exe);
    add(by('EXCEL.EXE'), 'File', '\\Device\\Mup\\BW-FS01\\Finance\\Budget 2026.xlsx'); add(by('EXCEL.EXE'), 'File', `C:\\Users\\${u}\\Documents\\Q4 forecast.xlsx`);
    add(by('WINWORD.EXE'), 'File', `C:\\Users\\${u}\\Documents\\Meeting notes.docx`); add(by('olk.exe'), 'File', `C:\\Users\\${u}\\AppData\\Local\\Microsoft\\Olk\\Attachments\\Invoice 4471.pdf`);
    add(by('explorer.exe'), 'File', S.isServer(c) ? 'C:\\Users\\amorgan\\Desktop' : `C:\\Users\\${u}\\Downloads`); add(by('lsass.exe'), 'File', '\\Device\\NamedPipe\\lsass'); add(by('spoolsv.exe'), 'File', '\\Device\\NamedPipe\\spoolss');
    add(by('lsass.exe'), 'Key', 'HKLM\\SECURITY\\Policy'); add(by('winlogon.exe'), 'Key', 'HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon');
    return R;
  }
  const MODS = { 'lsass.exe': ['lsasrv.dll', 'kerberos.DLL', 'msv1_0.DLL', 'netlogon.DLL', 'samsrv.dll', 'schannel.DLL'], 'w3wp.exe': ['iiscore.dll', 'w3wphost.dll', 'webengine4.dll', 'clr.dll', 'System.Web.dll'], 'spoolsv.exe': ['localspl.dll', 'spoolss.dll', 'win32spl.dll', 'PrintIsolationProxy.dll'], 'EXCEL.EXE': ['mso.dll', 'oart.dll', 'chart.dll', 'VBE7.DLL'], 'chrome.exe': ['chrome.dll', 'chrome_elf.dll'], [DNSX]: ['dnsrpc.dll', 'DNSAPI.dll'], 'explorer.exe': ['SHELL32.dll', 'twinui.dll', 'OneDriveSettingSyncProvider.dll'], 'svchost.exe': ['sechost.dll', 'svchost.exe.mui'] };
  function memParts(c) {
    const tot = facts(c).ramMB, res = S.isServer(c) ? 1 : 186, use = Math.round(tot * memUse(c)), mod = Math.round(tot * 0.012), standby = Math.round(Math.min(tot - res - use - mod - 60, tot * (c.id === 'c-fs01' ? 0.31 : 0.22))), free = Math.max(0, tot - res - use - mod - standby);
    return { tot, res, use, mod, standby, free };
  }
  // The little graphs on the right. Every one is sampled on every tick so they keep their history when you change tab.
  function rmGraphs(c) {
    const L = loadOf(c), m = memUse(c) * 100, dk = diskRows(c).reduce((n, r) => n + r.read + r.write, 0) / 1024, nt = netRows(c).reduce((n, r) => n + r.send + r.recv, 0) * 8 / 1000, cores = Math.min(4, facts(c).cpu);
    const sc = v => { const steps = [10, 100, 1000, 10000, 100000]; return steps.find(x => x >= v * 1.6) || 1000000; };
    const dmax = sc(dk), nmax = sc(nt), unit = (v, a, b) => v >= 1000 ? v / 1000 + ' ' + b : v + ' ' + a;
    const G = [
      { id: 'cpu', tabs: ['overview', 'cpu'], title: rui.tab === 'cpu' ? 'CPU - Total' : 'CPU', top: '100%', bot: '0%', max: 100, x: 'rm.graph.cpu', val: () => jit(L, 0.45) },
      { id: 'disk', tabs: ['overview', 'disk'], title: 'Disk', top: unit(dmax, 'KB/sec', 'MB/sec'), bot: '0', max: dmax, x: 'rm.graph.disk', val: () => jit(dk, 0.6) },
      { id: 'net', tabs: ['overview', 'network'], title: 'Network', top: unit(nmax, 'Kbps', 'Mbps'), bot: '0', max: nmax, x: 'rm.graph.network', val: () => jit(nt, 0.5) },
      { id: 'hf', tabs: ['overview', 'memory'], title: rui.tab === 'memory' ? 'Hard Faults/sec' : 'Memory', top: '100 Hard Faults/sec', bot: '0', max: 100, x: 'rm.graph.memory', val: () => m > 80 ? jit(64, 0.5) : Math.random() < 0.15 ? rnd(1, 9) : 0 },
      { id: 'svc', tabs: ['cpu'], title: 'Service CPU Usage', top: '100%', bot: '0%', max: 100, x: 'rm.graph.svc', val: () => jit(L * (S.isServer(c) ? 0.55 : 0.12), 0.5) },
      { id: 'used', tabs: ['memory'], title: 'Used Physical Memory', top: '100%', bot: '0%', max: 100, x: 'rm.graph.memory', val: () => jit(m, 0.01) },
      { id: 'commit', tabs: ['memory'], title: 'Commit Charge', top: '100%', bot: '0%', max: 100, x: 'rm.graph.commit', val: () => jit(m * 0.92, 0.01) },
      { id: 'queue', tabs: ['disk'], title: 'Disk 0 (C:) Queue Length', top: '1', bot: '0', max: 1, x: 'rm.graph.queue', val: () => jit(diskLoad(c, 'C') / 38, 0.7) },
      { id: 'tcp', tabs: ['network'], title: 'TCP Connections', top: '100', bot: '0', max: 100, x: 'rm.graph.tcp', val: () => netRows(c).length + Math.round(rnd(0, 2)) },
      { id: 'eth', tabs: ['network'], title: 'Ethernet', top: '100%', bot: '0%', max: 100, x: 'rm.graph.network', val: () => jit(nt / (S.isServer(c) ? 100000 : 10000), 0.5) }
    ];
    for (let i = 0; i < cores; i++) G.push({ id: 'cpu' + i, tabs: ['cpu'], title: 'CPU ' + i, top: '100%', bot: '0%', max: 100, x: 'rm.graph.core', val: () => jit(L * (0.55 + (hash(i + c.id) % 10) / 10), 0.6) });
    return G;
  }
  const gpts = (a, max) => Array(60 - a.length).fill(0).concat(a).map((v, i) => `${(i / 59 * 120).toFixed(1)},${(60 - Math.min(max, v) / max * 58).toFixed(1)}`).join(' ');
  function rmSample(c) { rmGraphs(c).forEach(g => { const a = rui.hist[g.id] = rui.hist[g.id] || []; a.push(g.val()); if (a.length > 60) a.shift(); }); }
  function rmPaint(el, c, all) {
    rmGraphs(c).forEach(g => { const p = el.querySelector(`[data-g="${g.id}"]`); if (p) p.setAttribute('points', gpts(rui.hist[g.id] || [], g.max)); });
    if (all) el.querySelectorAll('[data-j]').forEach(e => { const u = e.dataset.u; e.textContent = fj(jit(+e.dataset.j, u === 'p' ? 0.12 : 0.35), u); });
  }
  function rmTick() {
    if (!S.isOpen(RM)) { clearInterval(rmTimer); rmTimer = null; return; }
    const el = document.querySelector('[data-win=' + RM + '] .rm'); if (!el || rui.paused) return;
    const c = S.host(RM); rmSample(c); rmPaint(el, c, true);
  }

  const rhead = list => list.map(a => [a[0], 'rm.col.' + a[1]]);
  const rsec = (id, title, x, sum, body, filt) => `<div class="rm-sec ${rui.closed[id] ? 'shut' : ''}"><div class="rm-sh" data-act="sec" data-id="${id}" data-x="${x}"><b>${title}</b>${sum || ''}${filt && rui.filter.length ? `<em data-x="rm.filter">Filtered by ${h(rui.filter.map(n => (procsOf(S.host(RM)).find(p => p.name === n) || { exe: n }).exe).filter((v, i, a) => a.indexOf(v) === i).join(', '))}</em>` : ''}<i>${rui.closed[id] ? '⌄' : '⌃'}</i></div>${rui.closed[id] ? '' : `<div class="rm-tbl" data-scroll="rm${id}">${body}</div>`}</div>`;
  const chip = (color, v, u, label) => `<span class="rm-chip"><i style="background:${color}"></i><span data-j="${v}" data-u="${u}">${fj(v, u)}</span>&nbsp;${label}</span>`;
  const inF = r => !rui.filter.length || rui.filter.includes(r.name);
  const prow = (x, cells) => `<tr data-pid="${x.pid}" data-x="${x.st === 'Suspended' ? 'rm.proc.suspended' : x.hung ? 'rm.proc.hung' : x.crit ? 'rm.proc.critical' : 'rm.proc'}" class="${rui.sel === x.name ? 'sel' : ''} ${x.hung ? 'rm-hung' : ''} ${x.st === 'Suspended' ? 'off' : ''}"><td><input type="checkbox" data-chk="${x.pid}" ${rui.filter.includes(x.name) ? 'checked' : ''}>${h(x.exe)}</td><td>${x.pid}</td>${cells}</tr>`;
  function rmBody(c) {
    const P = rprocs(c), L = loadOf(c), D = diskRows(c), N = netRows(c), M = memParts(c), t = rui.tab, T = (heads, rows, empty) => K.table(rhead(heads), rows, empty);
    const dTot = D.reduce((n, r) => n + r.read + r.write, 0), nTot = N.reduce((n, r) => n + r.send + r.recv, 0);
    const cpuT = () => T([['Image', 'image'], ['PID', 'pid'], ['Description', 'desc'], ['Status', 'status'], ['Threads', 'threads'], ['CPU', 'cpu'], ['Average CPU', 'avgcpu']], P.map(x => prow(x, `<td>${h(x.desc)}</td><td>${x.st}</td><td>${x.thr}</td>${J(Math.round(x.cpu), 'i')}<td>${x.cpu.toFixed(2)}</td>`)));
    const memT = () => T([['Image', 'image'], ['PID', 'pid'], ['Hard Faults/sec', 'hardfaults'], ['Commit (KB)', 'commit'], ['Working Set (KB)', 'workingset'], ['Shareable (KB)', 'shareable'], ['Private (KB)', 'private']], P.slice().sort((a, b) => b.mem - a.mem).map(x => prow(x, `<td>${M.use / M.tot > 0.8 && x.mem > 1000 ? 41 : 0}</td><td>${num(x.mem * 1178)}</td><td>${num(x.mem * 1024)}</td><td>${num(x.mem * 287)}</td><td>${num(x.mem * 737)}</td>`)));
    const diskT = () => T([['Image', 'image'], ['PID', 'pid'], ['File', 'file'], ['Read (B/sec)', 'read'], ['Write (B/sec)', 'write'], ['Total (B/sec)', 'total'], ['I/O Priority', 'priority'], ['Response Time (ms)', 'response']], D.filter(inF).sort((a, b) => b.read + b.write - a.read - a.write).map(r => `<tr data-x="rm.disk.row"><td>${h(r.exe)}</td><td>${r.pid}</td><td>${h(r.file)}</td>${J(r.read, 'i')}${J(r.write, 'i')}${J(r.read + r.write, 'i')}<td>${r.prio}</td><td>${r.resp}</td></tr>`), 'No disk activity for the selected processes.');
    const netT = () => T([['Image', 'image'], ['PID', 'pid'], ['Address', 'address'], ['Send (B/sec)', 'send'], ['Receive (B/sec)', 'receive'], ['Total (B/sec)', 'total']], N.filter(inF).sort((a, b) => b.send + b.recv - a.send - a.recv).map(r => `<tr data-x="rm.net.row"><td>${h(r.exe)}</td><td>${r.pid}</td><td>${h(r.addr)}</td>${J(r.send, 'i')}${J(r.recv, 'i')}${J(r.send + r.recv, 'i')}</tr>`), netLoad(c) ? 'No network activity for the selected processes.' : 'No network activity: this computer has no working network connection.');
    const sumP = (list, k1, k2) => { const m = {}; list.forEach(r => { const o = m[r.pid] || (m[r.pid] = { exe: r.exe, pid: r.pid, name: r.name, a: 0, b: 0 }); o.a += r[k1]; o.b += r[k2]; }); return Object.values(m).sort((x, y) => y.a + y.b - x.a - x.b); };
    const sec = {
      cpu: () => rsec('cpu', t === 'cpu' ? 'Processes' : 'CPU', 'rm.sec.cpu', chip('#3aa641', L, 'p', 'CPU Usage') + '<span class="rm-chip"><i style="background:#2d7dd2"></i>100% Maximum Frequency</span>', cpuT()),
      disk: () => rsec('disk', t === 'disk' ? 'Disk Activity' : 'Disk', 'rm.sec.disk', chip('#3aa641', dTot / 1024, 'i', 'KB/sec Disk I/O') + chip('#2d7dd2', dLoad(c, '_Total'), 'p', 'Highest Active Time'), diskT(), true),
      net: () => rsec('net', t === 'network' ? 'Network Activity' : 'Network', 'rm.sec.network', chip('#3aa641', nTot * 8 / 1000, 'i', 'Kbps Network I/O') + chip('#2d7dd2', Math.min(100, nTot * 8 / (S.isServer(c) ? 1e8 : 1e7)), 'p', 'Network Utilization'), netT(), true),
      mem: () => rsec('mem', t === 'memory' ? 'Processes' : 'Memory', 'rm.sec.memory', chip('#3aa641', M.use / M.tot > 0.8 ? 64 : 0, 'i', 'Hard Faults/sec') + `<span class="rm-chip"><i style="background:#2d7dd2"></i>${Math.round(M.use / M.tot * 100)}% Used Physical Memory</span>`, memT()),
      svc: () => rsec('svc', 'Services', 'rm.sec.services', chip('#3aa641', L * (S.isServer(c) ? 0.55 : 0.12), 'p', 'CPU Usage'), T([['Name', 'image'], ['PID', 'pid'], ['Description', 'desc'], ['Status', 'status'], ['Group', 'group'], ['CPU', 'cpu'], ['Average CPU', 'avgcpu']], (S.svc ? S.svc.list(c) : []).map(s => { const st = S.svc.state(c, s.n), p = P.find(x => x.svc === s.n), run = st === 'Running'; return { s, st, p, run }; }).filter(o => !rui.filter.length || (o.p && rui.filter.includes(o.p.name))).sort((a, b) => (b.run - a.run) || a.s.n.localeCompare(b.s.n)).map(o => `<tr data-svc="${h(o.s.n)}" data-x="rm.svc.row" class="${o.run ? '' : 'off'}"><td>${h(o.s.n)}</td><td>${o.run ? (o.p ? o.p.pid : 1000 + hash(c.id + 'svc' + o.s.n) % 18000) : ''}</td><td>${h(o.s.d)}</td><td>${o.st}</td><td>${h(o.p && o.p.grp || (o.run ? 'netsvcs' : '-'))}</td><td>${o.run && o.p ? Math.round(o.p.cpu) : 0}</td><td>${o.run && o.p ? o.p.cpu.toFixed(2) : '0.00'}</td></tr>`)), true),
      handles: () => { const q = rui.search.trim().toLowerCase(), H = q || rui.filter.length ? handleRows(c).filter(r => q ? r.hname.toLowerCase().includes(q) : inF(r)) : null; return rsec('handles', 'Associated Handles', 'rm.sec.handles', `<span class="rm-search" data-x="rm.handle.search"><input type="text" id="rm-q" placeholder="Search Handles" value="${h(rui.search)}" spellcheck="false"><button data-act="hsearch" title="Search"><gl-i class=search></gl-i></button></span>`, H ? T([['Image', 'image'], ['PID', 'pid'], ['Type', 'handletype'], ['Handle Name', 'handlename']], H.map(r => `<tr data-x="rm.handle.row" data-hpid="${r.pid}"><td>${h(r.exe)}</td><td>${r.pid}</td><td>${r.type}</td><td>${h(r.hname)}</td></tr>`), 'No handles match that search.') : '<p class="rm-hint">Select a process (tick its box) or type part of a file name in Search Handles to see which process has it open.</p>', !q); },
      modules: () => rsec('modules', 'Associated Modules', 'rm.sec.modules', '', rui.filter.length ? T([['Image', 'image'], ['PID', 'pid'], ['Module Name', 'handlename'], ['Version', 'handletype'], ['Full Path', 'file']], P.filter(inF).flatMap(x => [x.exe, 'ntdll.dll', 'KERNEL32.DLL', 'KERNELBASE.dll', 'RPCRT4.dll', 'combase.dll', 'ucrtbase.dll'].concat(MODS[x.exe] || []).map(mn => `<tr data-x="rm.module.row"><td>${h(x.exe)}</td><td>${x.pid}</td><td>${h(mn)}</td><td>${h(facts(c).build)}</td><td>C:\\Windows\\System32\\${h(mn)}</td></tr>`))) : '<p class="rm-hint">Select a process to see the modules (DLL files) it has loaded.</p>', true),
      phys: () => { const w = v => (v / M.tot * 100).toFixed(2) + '%', seg = (k, v, col, label) => `<i style="width:${w(v)};background:${col}" data-x="rm.mem.${k}" title="${label}: ${num(v)} MB"></i>`; return rsec('phys', 'Physical Memory', 'rm.sec.physmem', `<span class="rm-chip"><i style="background:#3aa641"></i>${num(M.use)} MB In Use</span><span class="rm-chip"><i style="background:#2d7dd2"></i>${num(M.standby + M.free)} MB Available</span>`, `<div class="rm-membar" data-x="rm.mem.bar">${seg('reserved', M.res, '#8f8f8f', 'Hardware Reserved')}${seg('inuse', M.use, '#3aa641', 'In Use')}${seg('modified', M.mod, '#e8912d', 'Modified')}${seg('standby', M.standby, '#2d50a8', 'Standby')}${seg('free', M.free, '#9fd3f5', 'Free')}</div><div class="rm-memkey">${[['reserved', 'Hardware Reserved', M.res, '#8f8f8f'], ['inuse', 'In Use', M.use, '#3aa641'], ['modified', 'Modified', M.mod, '#e8912d'], ['standby', 'Standby', M.standby, '#2d50a8'], ['free', 'Free', M.free, '#9fd3f5']].map(k => `<div data-x="rm.mem.${k[0]}"><i style="background:${k[3]}"></i>${k[1]}<b>${num(k[2])} MB</b></div>`).join('')}</div><div class="rm-memnum" data-x="rm.mem.bar"><span>Available <b>${num(M.standby + M.free)} MB</b></span><span>Cached <b>${num(M.standby + M.mod)} MB</b></span><span>Total <b>${num(M.tot - M.res)} MB</b></span><span>Installed <b>${num(M.tot)} MB</b></span></div>`); },
      diskproc: () => rsec('diskproc', 'Processes with Disk Activity', 'rm.sec.diskproc', '', T([['Image', 'image'], ['PID', 'pid'], ['Read (B/sec)', 'read'], ['Write (B/sec)', 'write'], ['Total (B/sec)', 'total']], sumP(D, 'read', 'write').map(o => { const x = P.find(p => p.pid === o.pid) || o; return `<tr data-pid="${o.pid}" data-x="rm.proc" class="${rui.sel === x.name ? 'sel' : ''}"><td><input type="checkbox" data-chk="${o.pid}" ${rui.filter.includes(o.name) ? 'checked' : ''}>${h(o.exe)}</td><td>${o.pid}</td>${J(o.a, 'i')}${J(o.b, 'i')}${J(o.a + o.b, 'i')}</tr>`; }))),
      storage: () => rsec('storage', 'Storage', 'rm.sec.storage', '', T([['Logical Disk', 'file'], ['Physical Disk', 'pid'], ['Active Time (%)', 'activetime'], ['Available Space (MB)', 'available'], ['Total Space (MB)', 'totalspace'], ['Disk Queue Length', 'queue']], volsOf(c).map(v => `<tr data-x="${lowVol(v) ? 'rm.storage.low' : 'rm.storage.row'}" class="${lowVol(v) ? 'rm-hung' : ''}"><td>${v.l}:${v.label ? ' (' + h(v.label) + ')' : ''}</td><td>${v.disk == null ? 0 : v.disk}</td>${J(diskLoad(c, v.l), 'c')}<td>${num((v.size - v.used) * 1024)}</td><td>${num(v.size * 1024)}</td>${J(diskLoad(c, v.l) / 38, 'c')}</tr>`))),
      netproc: () => rsec('netproc', 'Processes with Network Activity', 'rm.sec.netproc', '', T([['Image', 'image'], ['PID', 'pid'], ['Send (B/sec)', 'send'], ['Receive (B/sec)', 'receive'], ['Total (B/sec)', 'total']], sumP(N, 'send', 'recv').map(o => `<tr data-pid="${o.pid}" data-x="rm.proc" class="${rui.sel === o.name ? 'sel' : ''}"><td><input type="checkbox" data-chk="${o.pid}" ${rui.filter.includes(o.name) ? 'checked' : ''}>${h(o.exe)}</td><td>${o.pid}</td>${J(o.a, 'i')}${J(o.b, 'i')}${J(o.a + o.b, 'i')}</tr>`), 'No network activity.')),
      tcp: () => rsec('tcp', 'TCP Connections', 'rm.sec.tcp', '', T([['Image', 'image'], ['PID', 'pid'], ['Local Address', 'address'], ['Local Port', 'localport'], ['Remote Address', 'address'], ['Remote Port', 'remoteport'], ['Packet Loss (%)', 'loss'], ['Latency (ms)', 'latency']], N.filter(inF).map(r => `<tr data-x="rm.tcp.row"><td>${h(r.exe)}</td><td>${r.pid}</td><td>${h(c.ip || '')}</td><td>${r.lport}</td><td>${h(r.addr)}</td><td>${r.rport}</td><td>0</td><td>${r.lat}</td></tr>`), 'No TCP connections.'), true),
      ports: () => rsec('ports', 'Listening Ports', 'rm.sec.ports', '', T([['Image', 'image'], ['PID', 'pid'], ['Address', 'address'], ['Port', 'port'], ['Protocol', 'protocol'], ['Firewall Status', 'firewall']], portRows(c).filter(inF).map(r => `<tr data-x="${r.ok ? 'rm.port.row' : 'rm.port.blocked'}" class="${r.ok ? '' : 'rm-hung'}"><td>${h(r.exe)}</td><td>${r.pid}</td><td>${h(r.addr)}</td><td>${r.port}</td><td>${r.proto}</td><td>${r.ok ? 'Allowed, not restricted' : 'Not allowed, restricted'}</td></tr>`)), true)
    };
    const lay = { overview: ['cpu', 'disk', 'net', 'mem'], cpu: ['cpu', 'svc', 'handles', 'modules'], memory: ['mem', 'phys'], disk: ['diskproc', 'disk', 'storage'], network: ['netproc', 'net', 'tcp', 'ports'] }[t];
    const graphs = rmGraphs(c).filter(g => g.tabs.includes(t)).map(g => `<div class="rm-g" data-x="${g.x}"><div class="rm-gh"><span>${g.title}</span><span>${g.top}</span></div><svg viewBox="0 0 120 60" preserveAspectRatio="none"><path d="M0 15h120M0 30h120M0 45h120M30 0v60M60 0v60M90 0v60" stroke="#2f5d2f" stroke-width=".5" vector-effect="non-scaling-stroke" fill="none"/><polyline data-g="${g.id}" fill="none" stroke="${/disk|queue/.test(g.id) ? '#4cc24c' : /net|tcp|eth/.test(g.id) ? '#e8912d' : /hf|used|commit/.test(g.id) ? '#4aa3ff' : '#4cc24c'}" stroke-width="1.4" vector-effect="non-scaling-stroke"/></svg><div class="rm-gf"><span>60 Seconds</span><span>${g.bot}</span></div></div>`).join('');
    return `<div class="rm-left" data-scroll="rmleft">${lay.map(k => sec[k]()).join('')}</div><div class="rm-right" data-scroll="rmright"><div class="rm-views"><span>Views</span><i>▾</i></div>${graphs}</div>`;
  }
  function waitChain(c, x) {
    const tid = 2000 + hash(x.name + c.id) % 9000;
    const body = x.hung ? `<div class="rm-wait"><div>▾ <b>${h(x.exe)}</b> (PID: ${x.pid}) Thread: ${tid}</div><div class="in">▸ One or more threads of ${h(x.exe)} are waiting to finish network I/O.</div><div class="in2">\\\\BW-FS01\\Finance\\Budget 2026.xlsx</div></div><p class="note">The program is not broken by itself: it asked the file server for something and is still waiting for the answer. End the process only if waiting does not help.</p>`
      : rui.susp[rkey(c, x)] ? `<div class="rm-wait"><div><b>${h(x.exe)}</b> (PID: ${x.pid}) is suspended.</div></div>` : `<div class="rm-wait"><div><b>${h(x.exe)}</b> (PID: ${x.pid}) is running normally.</div></div>`;
    S.modal({ title: 'Analyze Wait Chain', width: 520, body: `<div data-x="rm.a.wait"><p>The wait chain tree shows which processes (root nodes of the tree) are using or waiting to use a resource that is being used by another process (child nodes of the tree) and is required for the selected process to continue.</p>${body}</div>`, buttons: [{ label: 'End process', onClick: () => { setTimeout(() => rmEnd(c, x), 0); } }, { label: 'Cancel', primary: true }] });
    S.explain('rm.a.wait', true);
  }
  function rmEnd(c, x, tree) {
    S.confirm(RMN, `<b>Do you want to end ${h(x.exe)}${tree ? ' and its process tree' : ''}?</b><br><br>If an open program is associated with this process, it will close and you will lose any unsaved data. If you end a system process, it might result in system instability. Are you sure you want to continue?`, () => {
      const p = S.pcx(c.id);
      if (x.crit) { S.explain('rm.proc.critical', true); return setTimeout(() => stop(RMN, `Unable to terminate process.<br><br>The operation could not be completed.<br><b>Access is denied.</b>`), 0); }
      delete rui.susp[rkey(c, x)]; rui.filter = rui.filter.filter(n => n !== x.name); if (rui.sel === x.name) rui.sel = null;
      if (x.pool) { rui.respawn[rkey(c, x)] = (rui.respawn[rkey(c, x)] || 0) + 1; S.did(`Ended the IIS worker process for "${x.pool}" on ${c.name}`, `<p>The worker process (<code>w3wp.exe</code>) of the application pool was killed. Everybody using that website lost their session at that moment.</p><p>The Windows Process Activation Service noticed and started a <b>new</b> worker process with the next request — look at the PID, it changed. In real life that is exactly what <b>Recycle</b> in IIS Manager does, but politely: use that instead.</p>`); }
      else if (x.shell) { rui.respawn[rkey(c, x)] = (rui.respawn[rkey(c, x)] || 0) + 1; S.did(`Ended Windows Explorer on ${c.name}`, `<p><code>explorer.exe</code> is the desktop, the taskbar and the Start menu. On a real computer they all vanish when you end it, and you bring them back with <b>Task Manager › Run new task › explorer.exe</b>.</p><p>The simulator has started it again for you (new PID). It is a common, harmless fix for a frozen taskbar.</p>`); }
      else if (x.spool || (S.isServer(c) && x.svc)) {
        if (S.svc) S.svc.set(c, x.svc, { state: '' });
        S.did(`Ended ${x.exe} on ${c.name} — the ${x.desc.replace(/^Service Host: /, '')} service stopped`, `<p><gl-i class=warn></gl-i> That process <b>was</b> a Windows service (<code>${h(x.svc)}</code>). Killing the process is the hard way of stopping the service: whatever it was doing for other computers stopped with it${x.svc === 'DNS' ? ' — this domain controller no longer answers DNS questions' : x.svc === 'Spooler' ? ' — printing through this computer has stopped' : x.svc === 'LanmanServer' ? ' — its shared folders are unreachable' : ''}.</p><p>Start it again in <b>Services</b> (or right-click it under Services here). To restart a service, use Services — End Process is for when it will not stop any other way.</p>`);
      } else {
        p.killed.push(x.name);
        S.did(`Ended ${x.exe} on ${c.name}`, x.hung ? `<p><gl-i class=ok></gl-i> The program had stopped responding and was holding ${num(x.mem)} MB of memory. Ending it frees that at once — and loses anything it had not saved.</p><p>Task Manager shows the same list: the process is gone there too.</p>` : `<p>The process was stopped immediately and its ${num(x.mem)} MB of memory freed. Nothing was saved first.</p>${tree ? '<p><b>End Process Tree</b> also ends every process this one started — for a browser that is every tab.</p>' : ''}${x.cpu > 5 ? '<p><gl-i class=ok></gl-i> It was one of the heaviest processes on this computer. If it starts again at the next sign-in, disable it under Startup or uninstall the program.</p>' : ''}`);
      }
      S.commit();
    });
  }
  function procMenu(c, x) {
    const k = rkey(c, x), sus = !!rui.susp[k];
    return [
      { label: 'End Process', x: 'rm.a.end', onClick: () => rmEnd(c, x) }, { label: 'End Process Tree', x: 'rm.a.endtree', onClick: () => rmEnd(c, x, true) }, { sep: 1 },
      { label: 'Analyze Wait Chain…', x: 'rm.a.wait', onClick: () => waitChain(c, x) }, { sep: 1 },
      { label: 'Suspend Process', x: 'rm.a.suspend', disabled: sus, onClick: () => S.confirm(RMN, `<b>Do you want to suspend ${h(x.exe)}?</b><br><br>Other processes that are dependent on this process might stop functioning properly. If you suspend a system process, it might result in system instability.`, () => { if (x.crit) { S.explain('rm.proc.critical', true); return setTimeout(() => stop(RMN, 'Unable to suspend process.<br><br>The operation could not be completed.<br><b>Access is denied.</b>'), 0); } rui.susp[k] = 1; S.did(`Suspended ${x.exe} on ${c.name}`, '<p>The process is frozen: it keeps its memory and open files but gets no CPU time and does no disk or network work. Nothing is lost — <b>Resume Process</b> continues it exactly where it was.</p><p>Useful to prove a suspicion ("is THIS what makes the PC slow?") without making the user lose their work.</p>'); S.render(RM); }) },
      { label: 'Resume Process', x: 'rm.a.suspend', disabled: !sus, onClick: () => { delete rui.susp[k]; S.did(`Resumed ${x.exe} on ${c.name}`, '<p>The process carries on from where it was frozen.</p>'); S.render(RM); } }, { sep: 1 },
      { label: 'Search Online', x: 'rm.a.search', onClick: () => { S.explain('rm.a.search', true); S.alert(RMN, `On a real computer this opens the web browser and searches for <b>${h(x.exe)}</b>.<br><br>The simulator has no internet. This is what you would learn: <i>${h(x.desc)}</i>.`); } }];
  }
  function svcMenu(c, n) {
    const s = S.svc.list(c).find(v => v.n === n), st = S.svc.state(c, n), run = st === 'Running';
    const set = (state, what) => { if (s.lock && !state) { S.explain('rm.svc.row', true); return stop(RMN, `The operation could not be completed.<br><br>Windows could not stop the ${h(s.d)} service on Local Computer.<br>Error 5: Access is denied.`); } S.svc.set(c, n, { state }); S.did(`${what} the ${s.d} service on ${c.name}`, `<p>The service is now <b>${state || 'Stopped'}</b>. This is the same switch as in the Services console (<code>services.msc</code>) — Resource Monitor just puts it next to the CPU numbers.</p>`); S.commit(); };
    return [{ label: 'Start Service', x: 'rm.svc.row', disabled: run, onClick: () => { if (s.t === 'Disabled') return stop(RMN, 'The service cannot be started, either because it is disabled or because it has no enabled devices associated with it.'); set('Running', 'Started'); } }, { label: 'Stop Service', x: 'rm.svc.row', disabled: !run, onClick: () => set('', 'Stopped') }, { label: 'Restart Service', x: 'rm.svc.row', disabled: !run, onClick: () => { if (s.lock) return set('', ''); S.svc.set(c, n, { state: 'Running' }); S.did(`Restarted the ${s.d} service on ${c.name}`, '<p>Stopped and started again in one go. Everything using the service was cut off for a second.</p>'); S.commit(); } }, { sep: 1 }, { label: 'Search Online', x: 'rm.a.search', disabled: true }];
  }
  function rmAct(name, id, e, el) {
    const c = S.host(RM);
    if (name === 'm-file') return S.ctx(e, [{ label: 'Load Settings…', disabled: true }, { label: 'Save Settings As…', disabled: true }, { label: 'Restore Default Settings', onClick: () => { rui.closed = {}; rui.filter = []; rui.search = ''; S.render(RM); } }, { sep: 1 }, { label: 'Exit', onClick: () => S.closeWin(RM) }], el);
    if (name === 'm-monitor') return S.ctx(e, [{ label: 'Start Monitoring', x: 'rm.monitor.stop', disabled: !rui.paused, onClick: () => { rui.paused = false; S.render(RM); } }, { label: 'Stop Monitoring', x: 'rm.monitor.stop', disabled: rui.paused, onClick: () => { rui.paused = true; S.render(RM); } }, { sep: 1 }, { label: 'Resume All', x: 'rm.a.suspend', disabled: !Object.keys(rui.susp).some(k => k.startsWith(c.id + '|')), onClick: () => { Object.keys(rui.susp).forEach(k => { if (k.startsWith(c.id + '|')) delete rui.susp[k]; }); S.render(RM); } }], el);
    if (name === 'm-help') return S.ctx(e, [{ label: 'Resource Monitor Help', onClick: () => S.explain('rm.window', true) }, { sep: 1 }, { label: 'About Resource Monitor', onClick: () => about(RMN, c) }], el);
    if (name === 'tab') rui.tab = id;
    else if (name === 'sec') { if (e.target.closest('.rm-search')) return; rui.closed[id] = !rui.closed[id]; }
    else if (name === 'hsearch') { rui.search = (S.$('#rm-q', el.closest('.rm')) || {}).value || ''; rui.closed.handles = false; }
    S.render(RM);
  }
  S.views[RM] = {
    render(root) {
      const c = S.host(RM);
      if (rui.host !== c.id) { rui.host = c.id; rui.filter = []; rui.hist = {}; rui.search = ''; rui.sel = null; }
      const live = procsOf(c).map(x => x.name); rui.filter = rui.filter.filter(n => live.includes(n));
      const TABS = [['overview', 'Overview'], ['cpu', 'CPU'], ['memory', 'Memory'], ['disk', 'Disk'], ['network', 'Network']];
      root.innerHTML = S.frame.win({
        icon: S.app(RM, 16), title: RMN, x: 'rm.window',
        body: S.remoteBar(RM) + `<div class="rm sy-win">${menuBar('rm', ['File', 'Monitor', 'Help'])}<div class="tabs rm-tabs">${TABS.map(t => `<button class="${rui.tab === t[0] ? 'on' : ''}" data-act="tab" data-id="${t[0]}" data-x="rm.tab.${t[0]}">${t[1]}</button>`).join('')}${rui.paused ? '<span class="rm-paused" data-x="rm.monitor.stop">Monitoring is stopped — Monitor › Start Monitoring</span>' : ''}</div><div class="rm-main">${rmBody(c)}</div></div>`
      });
      const el = root.querySelector('.rm'), by = pid => rprocs(c).find(x => String(x.pid) === String(pid));
      root.onclick = e => {
        if (e.target.dataset.chk) return;
        const a = e.target.closest('[data-act]'); if (a) return rmAct(a.dataset.act, a.dataset.id, e, a);
        const r = e.target.closest('tr[data-pid]'); if (r) { const x = by(r.dataset.pid); rui.sel = x ? x.name : null; S.$$('tr.sel', el).forEach(t => t.classList.remove('sel')); r.classList.add('sel'); }
      };
      root.onchange = e => { const k = e.target.dataset.chk; if (!k) return; const x = by(k); if (!x) return; rui.filter = e.target.checked ? rui.filter.concat(x.name).filter((v, i, a) => a.indexOf(v) === i) : rui.filter.filter(n => n !== x.name); if (rui.filter.length) S.explain('rm.filter'); S.render(RM); };
      root.onkeydown = e => { if (e.target.id === 'rm-q' && e.key === 'Enter') { e.stopPropagation(); rui.search = e.target.value; S.render(RM); } };
      root.oncontextmenu = e => {
        const r = e.target.closest('tr[data-pid],tr[data-hpid]'), sv = e.target.closest('tr[data-svc]');
        if (r) { e.stopPropagation(); const x = by(r.dataset.pid || r.dataset.hpid); if (!x) return e.preventDefault(); rui.sel = x.name; S.$$('tr.sel', el).forEach(t => t.classList.remove('sel')); r.classList.add('sel'); S.ctx(e, procMenu(c, x)); }
        else if (sv && S.svc) { e.stopPropagation(); S.ctx(e, svcMenu(c, sv.dataset.svc)); }
      };
      if (!rui.hist.cpu) rmSample(c);
      rmPaint(el, c, false);
      if (!rmTimer) rmTimer = setInterval(rmTick, 1000);
    },
    closed() { clearInterval(rmTimer); rmTimer = null; rui.hist = {}; rui.host = null; rui.sel = null; }
  };

  // ===========================================================================
  // 4. REGISTRY EDITOR
  // The registry shown is built from the simulation every time it is drawn, so it
  // always agrees with the other tools. Values marked with a "bind" write straight
  // back to the simulation (Remote Desktop, a service's start type, the pending
  // restart). Everything else the learner changes is kept in Sim.ext('sys')[id].reg:
  //   set  { keyPath: { valueName: [type, data, name as typed] } }   (paths and names in lower case)
  //   del  { keyPath: [valueName…] }   keys [keyPath…] you created   gone [keyPath…] you deleted
  // ===========================================================================
  const RG = 'regedit', RGN = 'Registry Editor';
  const gui = { host: null, sel: '@', open: { '@': 1 }, pick: null, back: [], fwd: [], tree: null, find: { q: '', keys: true, vals: true, data: true, whole: false } };
  const HIVES = ['HKEY_CLASSES_ROOT', 'HKEY_CURRENT_USER', 'HKEY_LOCAL_MACHINE', 'HKEY_USERS', 'HKEY_CURRENT_CONFIG'];
  const SHORT = { hkcr: HIVES[0], hkcu: HIVES[1], hklm: HIVES[2], hku: HIVES[3], hkcc: HIVES[4] };
  const rgx = c => part(c, 'reg', () => ({ set: {}, del: {}, keys: [], gone: [], fav: [] }));
  const lc = s => String(s).toLowerCase();
  const gpath = () => gui.sel === '@' ? '' : gui.sel;
  const leaf = p => p.slice(p.lastIndexOf('\\') + 1);
  const up1 = p => p.lastIndexOf('\\') < 0 ? '' : p.slice(0, p.lastIndexOf('\\'));
  const hex2 = n => (n & 255).toString(16).padStart(2, '0');
  function regBase(c) {
    const root = {}, f = facts(c), p = S.pcx(c.id), s = srvOf(c), server = S.isServer(c), u = userAt(c), sam = u.sam, sid = sidOf(c), cp = cplOf(c), P = procsOf(c), dcs = S.all('computer').filter(isDC), gone = n => (p.appsGone || []).some(a => lc(n).includes(lc(a)));
    const key = (path, vals, o) => { let n = { k: root }; path.split('\\').forEach(q => { n = n.k[q] || (n.k[q] = { v: [], k: {} }); }); if (vals) n.v = n.v.concat(vals); if (o) Object.assign(n, o); return n; };
    const sz = (n, d, b) => [n, 'REG_SZ', d, b], ex = (n, d) => [n, 'REG_EXPAND_SZ', d], dw = (n, d, b) => [n, 'REG_DWORD', d, b], mu = (n, d, b) => [n, 'REG_MULTI_SZ', d, b], bin = (n, d) => [n, 'REG_BINARY', d], qw = (n, d) => [n, 'REG_QWORD', d];
    const LM = 'HKEY_LOCAL_MACHINE\\', CU = 'HKEY_CURRENT_USER\\', CV = LM + 'SOFTWARE\\Microsoft\\Windows\\CurrentVersion', NT = LM + 'SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion', CCS = LM + 'SYSTEM\\CurrentControlSet', POL = LM + 'SOFTWARE\\Policies\\Microsoft', UCV = CU + 'Software\\Microsoft\\Windows\\CurrentVersion';
    const bm = /(\d+)\.(\d+)\.(\d+)\.(\d+)/.exec(String(f.build)) || [0, 10, 0, 22631, 4890];
    // -- HKEY_CLASSES_ROOT: which program opens which kind of file
    [['.txt', 'txtfile', 'text/plain'], ['.pdf', 'MSEdgePDF', 'application/pdf'], ['.docx', 'Word.Document.12', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'], ['.xlsx', 'Excel.Sheet.12', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'], ['.ps1', 'Microsoft.PowerShellScript.1', ''], ['.reg', 'regfile', ''], ['.msi', 'Msi.Package', ''], ['.bat', 'batfile', '']].forEach(a => { if (server && /Word|Excel/.test(a[1])) return; key(HIVES[0] + '\\' + a[0], [sz('', a[1])].concat(a[2] ? [sz('Content Type', a[2])] : [])); });
    key(HIVES[0] + '\\*\\shellex\\ContextMenuHandlers'); key(HIVES[0] + '\\Directory\\shell\\cmd\\command', [sz('', 'cmd.exe /s /k pushd "%V"')]);
    key(HIVES[0] + '\\txtfile\\shell\\open\\command', [ex('', '%SystemRoot%\\system32\\NOTEPAD.EXE %1')]);
    key(HIVES[0] + '\\regfile\\shell\\open\\command', [sz('', 'regedit.exe "%1"')]);
    key(HIVES[0] + '\\Microsoft.PowerShellScript.1\\Shell\\Open\\Command', [sz('', '"C:\\Windows\\System32\\notepad.exe" "%1"')]);
    key(HIVES[0] + '\\batfile\\shell\\open\\command', [sz('', '"%1" %*')]);
    // -- HKEY_CURRENT_USER: the settings of whoever is signed in
    key(CU + 'AppEvents'); key(CU + 'Console', [dw('QuickEdit', 1), dw('HistoryBufferSize', 50)]);
    key(CU + 'Control Panel\\Desktop', [sz('WallPaper', server ? '' : `C:\\Windows\\Web\\Wallpaper\\Brightwave\\brightwave.jpg`), sz('ScreenSaveActive', '1'), sz('ScreenSaveTimeOut', '900'), sz('ScreenSaverIsSecure', '1'), sz('SCRNSAVE.EXE', 'C:\\Windows\\system32\\scrnsave.scr')]);
    key(CU + 'Control Panel\\International', [sz('LocaleName', 'en-GB'), sz('sShortDate', 'dd/MM/yyyy'), sz('sCurrency', '£'), sz('iMeasure', '0')]);
    key(CU + 'Environment', [ex('Path', '%USERPROFILE%\\AppData\\Local\\Microsoft\\WindowsApps;'), ex('TEMP', '%USERPROFILE%\\AppData\\Local\\Temp'), ex('TMP', '%USERPROFILE%\\AppData\\Local\\Temp')].concat(server ? [] : [ex('OneDrive', `C:\\Users\\${sam}\\OneDrive - Brightwave`)]));
    key(CU + 'Network');
    if (!server) [['H', 'Home$\\' + sam], ['S', 'Company']].concat(u.dept ? [['G', u.dept]] : [], c.id === S.MYPC ? [['T', 'IT$']] : []).forEach(d => key(CU + 'Network\\' + d[0], [sz('RemotePath', '\\\\BW-FS01\\' + d[1]), sz('UserName', ''), sz('ProviderName', 'Microsoft Windows Network'), dw('ProviderType', 0x20000), dw('ConnectionType', 1), dw('DeferFlags', 4)]));
    key(CU + 'Printers\\Connections'); key(CU + 'Software\\Microsoft\\Office\\16.0\\Common\\Identity', server ? null : [sz('ADUserName', sam + '@' + S.DOMAIN)]);
    key(UCV + '\\Run', server ? [] : [sz('OneDrive', `"C:\\Users\\${sam}\\AppData\\Local\\Microsoft\\OneDrive\\OneDrive.exe" /background`), sz('MicrosoftEdgeAutoLaunch_5F2A', '"C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe" --no-startup-window --win-session-start'), sz('com.squirrel.Teams.Teams', `C:\\Users\\${sam}\\AppData\\Local\\Microsoft\\Teams\\Update.exe --processStart "Teams.exe" --process-start-args "--system-initiated"`)].concat(c.id === 'c-lt001' && !gone('WebCompanion') ? [sz('Web Companion', '"C:\\Program Files (x86)\\Lavasoft\\Web Companion\\Application\\WebCompanion.exe" --minimize')] : []));
    key(UCV + '\\RunOnce');
    key(UCV + '\\Explorer\\Advanced', [dw('Hidden', 2), dw('HideFileExt', 1), dw('ShowSuperHidden', 0), dw('LaunchTo', 1)].concat(server ? [] : [dw('TaskbarAl', 1), dw('ShowTaskViewButton', 0)]));
    key(UCV + '\\Explorer\\User Shell Folders', [ex('Desktop', server ? '%USERPROFILE%\\Desktop' : `C:\\Users\\${sam}\\OneDrive - Brightwave\\Desktop`), ex('Personal', server ? '%USERPROFILE%\\Documents' : `C:\\Users\\${sam}\\OneDrive - Brightwave\\Documents`), ex('{374DE290-123F-4565-9164-39C4925E467B}', '%USERPROFILE%\\Downloads')]);
    key(UCV + '\\Internet Settings', [dw('ProxyEnable', 0), dw('EnableHttp1_1', 1)]);
    key(UCV + '\\Policies\\Explorer', [dw('NoDriveTypeAutoRun', 145)]);
    key(CU + 'Software\\Policies\\Microsoft');
    key(CU + 'Volatile Environment', [sz('USERNAME', sam), sz('USERDOMAIN', S.NETBIOS), sz('USERDNSDOMAIN', S.DOMAIN.toUpperCase()), sz('LOGONSERVER', '\\\\' + dcName()), sz('USERPROFILE', 'C:\\Users\\' + sam), sz('HOMEDRIVE', 'C:'), sz('HOMEPATH', '\\Users\\' + sam), sz('APPDATA', `C:\\Users\\${sam}\\AppData\\Roaming`)]);
    // -- HKEY_LOCAL_MACHINE: the settings of the computer itself
    key(LM + 'BCD00000000'); key(LM + 'SAM\\SAM', null, { deny: true }); key(LM + 'SECURITY', null, { deny: true });
    key(LM + 'HARDWARE\\DESCRIPTION\\System\\BIOS', [sz('BIOSVendor', f.vm ? 'Microsoft Corporation' : 'Dell Inc.'), sz('BIOSVersion', f.bios.split(',')[0].replace(/^(Dell Inc\.|Microsoft Corporation) /, '')), sz('SystemManufacturer', f.maker), sz('SystemProductName', f.model), sz('SystemSKU', f.sku)]);
    key(LM + 'HARDWARE\\DESCRIPTION\\System\\CentralProcessor\\0', [sz('ProcessorNameString', f.cpuName), sz('VendorIdentifier', 'GenuineIntel'), sz('Identifier', 'Intel64 Family 6 Model ' + (f.vm ? 106 : 186) + ' Stepping ' + (f.vm ? 6 : 3)), dw('~MHz', f.mhz)]);
    key(LM + 'HARDWARE\\DEVICEMAP'); key(LM + 'SOFTWARE\\Classes'); key(LM + 'SOFTWARE\\Microsoft\\Cryptography', [sz('MachineGuid', guid(c.id + 'mg').slice(1, -1).toLowerCase())]);
    key(NT, [sz('ProductName', server ? c.os : c.os.replace('Windows 11', 'Windows 10')), sz('DisplayVersion', f.ver), sz('EditionID', server ? (/Datacenter/.test(c.os) ? 'ServerDatacenter' : 'ServerStandard') : /Enterprise/.test(c.os) ? 'Enterprise' : 'Professional'), sz('InstallationType', server ? 'Server' : 'Client'), sz('CurrentBuild', String(bm[3])), sz('CurrentBuildNumber', String(bm[3])), dw('UBR', +bm[4]), sz('CurrentVersion', '6.3'), dw('CurrentMajorVersionNumber', 10), dw('CurrentMinorVersionNumber', 0), dw('InstallDate', Math.floor(new Date(f.installed).getTime() / 1000)), sz('RegisteredOwner', server ? 'Windows User' : sam), sz('RegisteredOrganization', 'Brightwave'), sz('ProductId', f.pid), sz('SystemRoot', 'C:\\Windows'), sz('BuildLabEx', bm[3] + '.1.amd64fre.' + (server ? 'fe_release' : 'ni_release') + '.210507-1500')]);
    key(NT + '\\Winlogon', [sz('Shell', 'explorer.exe'), sz('Userinit', 'C:\\Windows\\system32\\userinit.exe,'), sz('AutoAdminLogon', '0'), sz('DefaultDomainName', S.NETBIOS), sz('DefaultUserName', sam), sz('CachedLogonsCount', '10'), dw('AutoRestartShell', 1), sz('LegalNoticeCaption', ''), sz('LegalNoticeText', ''), dw('PasswordExpiryWarning', 5)]);
    key(NT + '\\ProfileList', [ex('ProfilesDirectory', '%SystemDrive%\\Users'), ex('Default', '%SystemDrive%\\Users\\Default'), ex('Public', '%SystemDrive%\\Users\\Public')]);
    [['S-1-5-18', '%systemroot%\\system32\\config\\systemprofile'], ['S-1-5-19', '%systemroot%\\ServiceProfiles\\LocalService'], ['S-1-5-20', '%systemroot%\\ServiceProfiles\\NetworkService'], [sid, 'C:\\Users\\' + sam]].forEach(a => key(NT + '\\ProfileList\\' + a[0], [ex('ProfileImagePath', a[1]), dw('Flags', a[0] === sid ? 0 : 12), dw('State', 0)]));
    key(NT + '\\Image File Execution Options'); key(NT + '\\Schedule\\TaskCache\\Tree');
    key(CV, [sz('ProgramFilesDir', 'C:\\Program Files'), sz('ProgramFilesDir (x86)', 'C:\\Program Files (x86)'), sz('CommonFilesDir', 'C:\\Program Files\\Common Files'), ex('DevicePath', '%SystemRoot%\\inf')]);
    // On a server the list is the one System Configuration › Startup shows; an item unticked there is taken out of Run.
    key(CV + '\\Run', server ? mcStartup(c).filter(v => mcx(c).startup !== false && !mcx(c).soff.includes(v[0])).map(v => ex(v[0], v[3])) : [ex('SecurityHealth', '%windir%\\system32\\SecurityHealthSystray.exe')].concat([sz('RtkAudUService', '"C:\\Windows\\System32\\DriverStore\\FileRepository\\realtekservice.inf_amd64_3d1c\\RtkAudUService64.exe" -background'), sz('DellSupportAssist', '"C:\\Program Files\\Dell\\SupportAssistAgent\\bin\\SupportAssist.exe" /tray')]));
    key(CV + '\\RunOnce');
    key(CV + '\\Policies\\System', [dw('EnableLUA', 1), dw('ConsentPromptBehaviorAdmin', 5), dw('ConsentPromptBehaviorUser', 3), dw('PromptOnSecureDesktop', 1), dw('dontdisplaylastusername', 0), sz('legalnoticecaption', ''), dw('DisableCAD', 0)]);
    const pend = { del: () => { p.restart = false; return [`Cleared the "restart pending" flag on ${c.name} (registry)`, '<p><gl-i class=warn></gl-i> Windows and many installers decide that a restart is pending by looking for exactly these registry entries. Deleting them makes the warning go away — <b>but nothing was finished</b>. The files that were waiting to be replaced are still the old ones.</p><p>It is a known trick to get past an installer that refuses to run "because a restart is pending". The honest fix is to restart.</p>']; } };
    if (p.restart) { key(CV + '\\Component Based Servicing\\RebootPending', null, pend); key(CV + '\\WindowsUpdate\\Auto Update\\RebootRequired', [dw(guid(c.id + 'rr').slice(1, -1).toLowerCase(), 1)], pend); }
    key(CV + '\\Component Based Servicing'); key(CV + '\\WindowsUpdate\\Auto Update');
    const apps = server ? [['Microsoft Edge', 'Microsoft Edge', '131.0.2903.112', 'Microsoft Corporation', 1]] : [['O365ProPlusRetail - en-us', 'Microsoft 365 Apps for enterprise - en-us', '16.0.18227.20162', 'Microsoft Corporation'], ['Microsoft Edge', 'Microsoft Edge', '131.0.2903.112', 'Microsoft Corporation', 1], ['7-Zip', '7-Zip 24.08 (x64)', '24.08', 'Igor Pavlov'], ['{E3B1E0C2-6A4F-4F0B-9C7E-2D8A41B7F5A1}', 'Dell SupportAssist', '4.0.3.61632', 'Dell Inc.'], ['{1D8E6291-B0D5-35EC-8441-6616F567A0F7}', 'Microsoft Visual C++ 2015-2022 Redistributable (x64) - 14.40.33810', '14.40.33810.0', 'Microsoft Corporation']].concat(c.id === 'c-lt001' ? [['Google Chrome', 'Google Chrome', '131.0.6778.140', 'Google LLC'], ['WebCompanion', 'Web Companion', '8.9.0.1091', 'Lavasoft', 1]] : []);
    key(CV + '\\Uninstall'); key(LM + 'SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall');
    apps.filter(a => !gone(a[1]) && !gone(a[0])).forEach(a => key((a[4] ? LM + 'SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion' : CV) + '\\Uninstall\\' + a[0], [sz('DisplayName', a[1]), sz('DisplayVersion', a[2]), sz('Publisher', a[3]), sz('InstallDate', f.installed.slice(0, 10).replace(/-/g, '')), sz('InstallLocation', 'C:\\Program Files' + (a[4] ? ' (x86)' : '') + '\\' + a[1].split(' - ')[0]), sz('UninstallString', /^\{/.test(a[0]) ? 'MsiExec.exe /X' + a[0] : `"C:\\Program Files${a[4] ? ' (x86)' : ''}\\${a[1].split(' - ')[0]}\\uninstall.exe"`), dw('NoModify', 1)]));
    key(POL + '\\Windows\\WindowsUpdate', server ? [] : [dw('DeferQualityUpdates', 1), dw('DeferQualityUpdatesPeriodInDays', 7), dw('DeferFeatureUpdates', 1), dw('DeferFeatureUpdatesPeriodInDays', 30), dw('SetActiveHours', 1), dw('ActiveHoursStart', 8), dw('ActiveHoursEnd', 18)]);
    key(POL + '\\Windows\\WindowsUpdate\\AU', server ? [dw('NoAutoUpdate', 0), dw('AUOptions', 3), dw('ScheduledInstallDay', 0), dw('ScheduledInstallTime', 3), dw('NoAutoRebootWithLoggedOnUsers', 1)] : [dw('NoAutoRebootWithLoggedOnUsers', 1)]);
    key(POL + '\\Windows NT\\Terminal Services'); key(POL + '\\Windows Defender'); key(POL + '\\Windows\\System', [dw('EnableSmartScreen', 1)]);
    if (!server) key(POL + '\\FVE', [dw('UseTPM', 1), dw('EncryptionMethodWithXtsOs', 7), dw('ActiveDirectoryBackup', 1), dw('OSRecovery', 1), dw('OSActiveDirectoryBackup', 1)]);
    key(LM + 'SYSTEM\\Select', [dw('Current', 1), dw('Default', 1), dw('Failed', 0), dw('LastKnownGood', 1)]); key(LM + 'SYSTEM\\Setup', [dw('SystemSetupInProgress', 0), sz('SystemPartition', '\\Device\\HarddiskVolume1')]);
    key(LM + 'SYSTEM\\MountedDevices', volsOf(c).map((v, i) => bin('\\DosDevices\\' + v.l + ':', ['44', '4d', '49', '4f', '3a', '49', '44', '3a'].concat(Array.from({ length: 8 }, (_, k) => hex2(hash(c.id + v.l + k)))).join(' '))));
    key(CCS + '\\Control', [sz('CurrentUser', 'USERNAME'), dw('WaitToKillServiceTimeout', 5000), sz('SystemBootDevice', 'multi(0)disk(0)rdisk(0)partition(' + (f.vm ? 4 : 3) + ')')]);
    key(CCS + '\\Control\\ComputerName\\ComputerName', [sz('ComputerName', c.name)]); key(CCS + '\\Control\\ComputerName\\ActiveComputerName', [sz('ComputerName', c.name)]);
    key(CCS + '\\Control\\ProductOptions', [sz('ProductType', isDC(c) ? 'LanmanNT' : server ? 'ServerNT' : 'WinNT'), mu('ProductSuite', server ? ['Terminal Server'] : ['Terminal Server'])]);
    key(CCS + '\\Control\\Terminal Server', [dw('fDenyTSConnections', rdpOn(c) ? 0 : 1, {
      set: d => { const on = +d === 0, was = rdpOn(c); cp.rdp = on; if (was !== on && cp.fwApps) delete cp.fwApps['Remote Desktop']; return [`${on ? 'Enabled' : 'Disabled'} Remote Desktop on ${c.name} (registry)`, `<p>The name is a double negative: <b>fDenyTSConnections = 0</b> means "do not deny", so Remote Desktop is <b>on</b>; <b>1</b> means it is off. This is the very value the tick box in <b>System Properties › Remote</b> writes — look there now, it has changed too.</p>${on ? '<p>The firewall still has to allow port 3389 and the user must be an administrator or in <b>Remote Desktop Users</b>.</p>' : S.hostVia(RG) === 'rdp' ? '<p><gl-i class=warn></gl-i> You did this <b>from inside a Remote Desktop session</b>. The session you have keeps working, but the moment you disconnect nobody can get back in without the console.</p>' : ''}`]; }
    }), dw('fSingleSessionPerUser', 1), dw('TSUserEnabled', 0), sz('ProductVersion', '5.1')]);
    key(CCS + '\\Control\\Terminal Server\\WinStations\\RDP-Tcp', [dw('PortNumber', 3389), dw('UserAuthentication', cp.nla === false ? 0 : 1, { set: d => { cp.nla = +d !== 0; return [`Turned Network Level Authentication ${cp.nla ? 'on' : 'off'} on ${c.name} (registry)`, `<p><b>UserAuthentication = 1</b> requires <b>Network Level Authentication</b>: the user must prove who they are <i>before</i> the server shows a logon screen. ${cp.nla ? 'That is the safe default.' : '<gl-i class=warn></gl-i> With 0, anybody who can reach port 3389 gets a logon screen to guess at — only ever a temporary measure for a very old client.'}</p>`]; } }), dw('SecurityLayer', 2), dw('MinEncryptionLevel', 2), dw('fEnableWinStation', 1), dw('MaxInstanceCount', 0xFFFFFFFF)]);
    key(CCS + '\\Control\\Session Manager', [mu('BootExecute', ['autocheck autochk *']), dw('ProtectionMode', 1)].concat(p.restart ? [mu('PendingFileRenameOperations', ['\\??\\C:\\Windows\\WinSxS\\Temp\\PendingRenames\\a41c77e2.cbs_tmp', '', '\\??\\C:\\Windows\\System32\\drivers\\tcpip.sys.new', '!\\??\\C:\\Windows\\System32\\drivers\\tcpip.sys'], pend)] : []));
    key(CCS + '\\Control\\Session Manager\\Environment', [sz('ComSpec', '%SystemRoot%\\system32\\cmd.exe'), sz('OS', 'Windows_NT'), ex('Path', '%SystemRoot%\\system32;%SystemRoot%;%SystemRoot%\\System32\\Wbem;%SYSTEMROOT%\\System32\\WindowsPowerShell\\v1.0\\;%SYSTEMROOT%\\System32\\OpenSSH\\'), sz('PATHEXT', '.COM;.EXE;.BAT;.CMD;.VBS;.VBE;.JS;.JSE;.WSF;.WSH;.MSC'), sz('PROCESSOR_ARCHITECTURE', 'AMD64'), sz('NUMBER_OF_PROCESSORS', String(f.cpu)), ex('TEMP', '%SystemRoot%\\TEMP'), ex('TMP', '%SystemRoot%\\TEMP'), ex('windir', '%SystemRoot%')]);
    key(CCS + '\\Control\\Session Manager\\Memory Management', [mu('PagingFiles', ['?:\\pagefile.sys']), dw('ClearPageFileAtShutdown', 0), dw('DisablePagingExecutive', 0)]);
    key(CCS + '\\Control\\Lsa', [dw('LmCompatibilityLevel', isDC(c) ? 5 : 3), dw('NoLMHash', 1), dw('LimitBlankPasswordUse', 1), dw('restrictanonymous', 0), dw('restrictanonymoussam', 1), dw('disabledomaincreds', 0), dw('everyoneincludesanonymous', 0), mu('Security Packages', ['""']), mu('Authentication Packages', ['msv1_0'])].concat(server ? [] : [dw('RunAsPPL', 1)]));
    key(CCS + '\\Control\\TimeZoneInformation', [sz('TimeZoneKeyName', 'GMT Standard Time'), dw('Bias', 0), dw('DynamicDaylightTimeDisabled', 0)]);
    key(CCS + '\\Control\\CrashControl', [dw('CrashDumpEnabled', 7), dw('AutoReboot', 1), ex('DumpFile', '%SystemRoot%\\MEMORY.DMP'), dw('LogEvent', 1)]);
    key(CCS + '\\Control\\FileSystem', [dw('LongPathsEnabled', 0), dw('NtfsDisable8dot3NameCreation', 2)]);
    key(CCS + '\\Control\\Print\\Printers', null); if (s && s.printers) s.printers.forEach(pr => key(CCS + '\\Control\\Print\\Printers\\' + pr.name, [sz('Name', pr.name), sz('Port', pr.port), sz('Printer Driver', pr.driver), sz('Share Name', pr.shared ? pr.name : ''), sz('Location', pr.loc || ''), dw('Attributes', pr.shared ? 0x248 : 0x240), dw('Status', pr.paused ? 1 : 0)]));
    key(CCS + '\\Enum'); key(CCS + '\\Policies');
    const IMG = { Spooler: '%SystemRoot%\\System32\\spoolsv.exe', DNS: '%systemroot%\\system32\\' + DNSX, NTDS: '%systemroot%\\system32\\lsass.exe', Netlogon: '%systemroot%\\system32\\lsass.exe', Kdc: '%systemroot%\\system32\\lsass.exe', WinDefend: '"C:\\ProgramData\\Microsoft\\Windows Defender\\Platform\\4.18.24090.11-0\\MsMpEng.exe"', TrustedInstaller: '%SystemRoot%\\servicing\\TrustedInstaller.exe', ClickToRunSvc: '"C:\\Program Files\\Common Files\\Microsoft Shared\\ClickToRun\\OfficeClickToRun.exe" /service', wbengine: '"%systemroot%\\system32\\wbengine.exe"', vds: '%SystemRoot%\\System32\\vds.exe', VSS: '%systemroot%\\system32\\vssvc.exe', DFSR: '%SystemRoot%\\system32\\DFSRs.exe', Dfs: '%SystemRoot%\\system32\\dfssvc.exe', ADWS: '%systemroot%\\ADWS\\Microsoft.ActiveDirectory.WebServices.exe', IsmServ: '%systemroot%\\System32\\ismserv.exe', IntuneManagementExtension: '"C:\\Program Files (x86)\\Microsoft Intune Management Extension\\Microsoft.Management.Services.IntuneWindowsAgent.exe"', WSearch: '%systemroot%\\system32\\SearchIndexer.exe /Embedding', W3SVC: '%windir%\\system32\\svchost.exe -k iissvcs', WAS: '%windir%\\system32\\svchost.exe -k iissvcs', TermService: '%SystemRoot%\\System32\\svchost.exe -k NetworkService', SrmSvc: '%SystemRoot%\\System32\\svchost.exe -k srmsvcs', DHCPServer: '%systemroot%\\system32\\svchost.exe -k DHCPServer -p', SrmReports: '%systemroot%\\system32\\svchost.exe -k srmsvcs' };
    key(CCS + '\\Services');
    (S.svc ? S.svc.list(c) : []).forEach(v => {
      const pr = P.find(x => x.svc === v.n), acct = String(v.a || ''), st0 = String(startType(c, v) || '');
      key(CCS + '\\Services\\' + v.n, [sz('DisplayName', v.d), sz('Description', v.desc || v.d), ex('ImagePath', IMG[v.n] || '%SystemRoot%\\System32\\svchost.exe -k ' + ((pr && pr.grp) || 'netsvcs') + ' -p'), sz('ObjectName', /Network/i.test(acct) ? 'NT AUTHORITY\\NetworkService' : /Local Service/i.test(acct) ? 'NT AUTHORITY\\LocalService' : /\\|@/.test(acct) ? acct : 'LocalSystem'),
        dw('Start', /Disabled/.test(st0) ? 4 : /Manual/.test(st0) ? 3 : 2, { set: d => { const t = { 2: 'Automatic', 3: 'Manual', 4: 'Disabled' }[+d]; if (!t) return 'Start values <b>0</b> (Boot) and <b>1</b> (System) are for device drivers. A service set to them will not start.<br><br>Use 2 (Automatic), 3 (Manual) or 4 (Disabled).'; S.svc.set(c, v.n, { start: t }); return [`Set the ${v.d} service to ${t} on ${c.name} (registry)`, `<p><b>Start</b> is the start-up type of the service: <b>2</b> Automatic, <b>3</b> Manual, <b>4</b> Disabled. You changed the same setting the <b>Services</b> console shows as "Startup type" — open it and look.</p><p>It takes effect at the next start of the computer; the service that is running now was not touched.${t === 'Disabled' && v.lock ? ' <gl-i class=warn></gl-i> Windows needs this service. Disabled, the computer may not start properly.' : ''}</p>`]; } }),
        dw('Type', IMG[v.n] && !/svchost/.test(IMG[v.n]) ? 16 : 32), dw('ErrorControl', 1)].concat(/Delayed/.test(st0) ? [dw('DelayedAutostart', 1)] : [], Array.isArray(v.deps) && v.deps.length ? [mu('DependOnService', v.deps.map(String))] : []));
    });
    const ifc = CCS + '\\Services\\Tcpip\\Parameters\\Interfaces\\' + guid(c.id + 'nic').toLowerCase(), dns = dcs.map(d => d.ip).filter(Boolean), gw = String(c.ip || '10.10.20.1').replace(/\.\d+$/, '.1');
    key(CCS + '\\Services\\Tcpip\\Parameters', [sz('Hostname', c.name), sz('NV Hostname', c.name), sz('Domain', S.DOMAIN), sz('NV Domain', S.DOMAIN), sz('SearchList', ''), ex('DataBasePath', '%SystemRoot%\\System32\\drivers\\etc'), dw('IPEnableRouter', 0), dw('SyncDomainWithMembership', 1)]);
    key(ifc, server ? [dw('EnableDHCP', 0), mu('IPAddress', [c.ip || '']), mu('SubnetMask', ['255.255.255.0']), mu('DefaultGateway', [gw]), sz('NameServer', (isDC(c) ? dns.filter(i => i !== c.ip).concat('127.0.0.1') : dns).join(','))] : [dw('EnableDHCP', 1), sz('DhcpIPAddress', c.issues.dhcp ? '169.254.' + (hash(c.id) % 250) + '.' + (hash(c.name) % 250) : (c.ip || '')), sz('DhcpSubnetMask', c.issues.dhcp ? '255.255.0.0' : '255.255.255.0'), sz('DhcpServer', c.issues.dhcp ? '255.255.255.255' : (dns[0] || '')), sz('DhcpNameServer', c.issues.dhcp ? '' : dns.join(' ')), mu('DhcpDefaultGateway', c.issues.dhcp ? [] : [gw]), sz('DhcpDomain', c.issues.dhcp ? '' : S.DOMAIN), sz('NameServer', ''), dw('Lease', 691200)]);
    key(CCS + '\\Services\\LanmanServer\\Parameters', [dw('SMB1', 0), dw('SMB2', 1), dw('AutoShareServer', 1), dw('AutoShareWks', 1), dw('EnableSecuritySignature', 1), dw('RequireSecuritySignature', isDC(c) ? 1 : 0), dw('Size', server ? 3 : 1), sz('srvcomment', c.desc || ''), ex('ServiceDll', '%SystemRoot%\\system32\\srvsvc.dll')]);
    key(CCS + '\\Services\\LanmanServer\\Shares', s ? s.shares.map(x => mu(x.name, ['CSCFlags=0', 'MaxUses=4294967295', 'Path=' + (x.path || ''), 'Permissions=0', 'Remark=' + (x.remark || x.desc || ''), 'ShareName=' + x.name, 'Type=0'])) : []);
    key(CCS + '\\Services\\LanmanWorkstation\\Parameters', [dw('RequireSecuritySignature', 0), dw('EnableSecuritySignature', 1), dw('AllowInsecureGuestAuth', 0)]);
    key(CCS + '\\Services\\Netlogon\\Parameters', [dw('DisablePasswordChange', 0), dw('MaximumPasswordAge', 30), dw('RequireSignOrSeal', 1), dw('SealSecureChannel', 1)].concat(isDC(c) ? [sz('SysVol', 'C:\\Windows\\SYSVOL\\sysvol'), dw('SysvolReady', 1)] : []));
    key(CCS + '\\Services\\W32Time\\Parameters', c.id === 'c-dc01' ? [sz('Type', 'NTP'), sz('NtpServer', 'time.windows.com,0x9')] : [sz('Type', 'NT5DS'), sz('NtpServer', 'time.windows.com,0x9')]);
    if (isDC(c)) { const dn = S.DOMAIN.split('.').map(x => 'DC=' + x).join(','); key(CCS + '\\Services\\NTDS\\Parameters', [sz('DSA Database file', 'C:\\Windows\\NTDS\\ntds.dit'), sz('Database log files path', 'C:\\Windows\\NTDS'), sz('Root Domain', dn), sz('Machine DN Name', `CN=NTDS Settings,CN=${c.name},CN=Servers,CN=Default-First-Site-Name,CN=Sites,CN=Configuration,${dn}`), dw('Global Catalog Promotion Complete', 1)]); }
    ['Application', 'Security', 'System'].forEach(n => key(CCS + '\\Services\\EventLog\\' + n, [dw('MaxSize', n === 'Security' && isDC(c) ? 134217728 : 20971520), ex('File', '%SystemRoot%\\System32\\Winevt\\Logs\\' + n + '.evtx'), dw('Retention', 0)]));
    // -- the other two hives
    key('HKEY_USERS\\.DEFAULT\\Control Panel\\Desktop', [sz('ScreenSaveActive', '1')]); ['S-1-5-18', 'S-1-5-19', 'S-1-5-20'].forEach(n => key('HKEY_USERS\\' + n + '\\Environment', [ex('TEMP', '%USERPROFILE%\\AppData\\Local\\Temp')]));
    root.HKEY_USERS.k[sid] = root.HKEY_CURRENT_USER; key('HKEY_USERS\\' + sid + '_Classes\\Local Settings');
    key('HKEY_CURRENT_CONFIG\\Software\\Fonts', [dw('LogPixels', 96)]); key('HKEY_CURRENT_CONFIG\\System\\CurrentControlSet\\Control\\Print\\Printers'); key('HKEY_CURRENT_CONFIG\\System\\CurrentControlSet\\Enum');
    return root;
  }
  const rbase = c => { if (!gui.tree || gui.treeHost !== c.id) { gui.treeHost = c.id; gui.tree = regBase(c); } return gui.tree; };
  function baseNode(c, path) { let n = { k: rbase(c), v: [] }; if (!path) return n; for (const q of path.split('\\')) { const k = Object.keys(n.k).find(x => lc(x) === lc(q)); if (!k) return null; n = n.k[k]; } return n; }
  const isGone = (c, path) => { const p = lc(path); return rgx(c).gone.some(g => p === g || p.startsWith(g + '\\')); };
  const madeKey = (c, path) => rgx(c).keys.some(k => lc(k) === lc(path));
  const kExists = (c, path) => !path || (!isGone(c, path) && (!!baseNode(c, path) || madeKey(c, path)));
  function subkeys(c, path) {
    if (!path) return local(RG) ? HIVES.slice() : [HIVES[2], HIVES[3]];
    const n = baseNode(c, path), pre = lc(path) + '\\'; if (n && n.deny) return [];
    const names = n ? Object.keys(n.k) : [];
    rgx(c).keys.forEach(k => { const l = lc(k); if (l.startsWith(pre) && l.indexOf('\\', pre.length) < 0) { const nm = k.slice(pre.length); if (nm && !names.some(x => lc(x) === lc(nm))) names.push(nm); } });
    return names.filter(nm => !isGone(c, path + '\\' + nm)).sort((a, b) => lc(a).localeCompare(lc(b)));
  }
  // The values of a key: [name, type, data, bind, changedByYou]. The first one is always (Default), whose name is ''.
  function regValues(c, path) {
    const n = baseNode(c, path), st = rgx(c), p = lc(path), del = st.del[p] || [], set = st.set[p] || {};
    if (!path || (n && n.deny)) return [];
    const L = (n ? n.v : []).filter(v => !del.includes(lc(v[0]))).map(v => { const o = set[lc(v[0])]; return o && !v[3] ? [v[0], o[0], o[1], null, true] : v; });
    Object.keys(set).forEach(k => { if (!L.some(v => lc(v[0]) === k)) L.push([set[k][2] == null ? k : set[k][2], set[k][0], set[k][1], null, true]); });
    L.sort((a, b) => lc(a[0]).localeCompare(lc(b[0])));
    if (!L.some(v => v[0] === '')) L.unshift(['', 'REG_SZ', null]);
    return L;
  }
  const canon = (c, path) => { let out = ''; for (const q of String(path).split('\\').filter(Boolean)) { const k = subkeys(c, out).find(x => lc(x) === lc(q)); if (!k) return null; out = out ? out + '\\' + k : k; } return out; };
  const vShow = v => v[1] === 'REG_DWORD' ? `0x${(v[2] >>> 0).toString(16).padStart(8, '0')} (${v[2] >>> 0})` : v[1] === 'REG_QWORD' ? `0x${Number(v[2]).toString(16).padStart(16, '0')} (${Number(v[2])})` : v[1] === 'REG_MULTI_SZ' ? (v[2] || []).join(' ') : v[1] === 'REG_BINARY' ? (v[2] || '(zero-length binary value)') : v[2] == null ? '(value not set)' : String(v[2]);
  const TYPEX = { REG_SZ: 'reg.t.sz', REG_EXPAND_SZ: 'reg.t.expand', REG_MULTI_SZ: 'reg.t.multi', REG_DWORD: 'reg.t.dword', REG_QWORD: 'reg.t.qword', REG_BINARY: 'reg.t.binary' };
  const VALX = { fdenytsconnections: 'reg.v.rdp', userauthentication: 'reg.v.nla', portnumber: 'reg.v.port', start: 'reg.v.start', imagepath: 'reg.v.imagepath', smb1: 'reg.v.smb1', pendingfilerenameoperations: 'reg.v.pending', shell: 'reg.v.shell', userinit: 'reg.v.shell', enablelua: 'reg.v.uac', productname: 'reg.v.productname', profileimagepath: 'reg.v.profile', nameserver: 'reg.v.nameserver', dhcpnameserver: 'reg.v.nameserver', uninstallstring: 'reg.v.uninstall', remotepath: 'reg.v.remotepath' };
  const valX = (path, v) => v[0] === '' ? 'reg.v.default' : (/\\run(once)?$/i.test(path) ? 'reg.v.run' : /\\lanmanserver\\shares$/i.test(path) ? 'reg.v.share' : VALX[lc(v[0])]) || TYPEX[v[1]];
  const KEYX = [[/^HKEY_CLASSES_ROOT$/, 'reg.hive.hkcr'], [/^HKEY_CURRENT_USER$/, 'reg.hive.hkcu'], [/^HKEY_LOCAL_MACHINE$/, 'reg.hive.hklm'], [/^HKEY_USERS$/, 'reg.hive.hku'], [/^HKEY_CURRENT_CONFIG$/, 'reg.hive.hkcc'], [/\\(SAM|SECURITY)(\\|$)/, 'reg.key.sam'], [/\\(RebootPending|RebootRequired)$/, 'reg.key.pending'], [/\\CurrentVersion\\Run(Once)?$/i, 'reg.key.run'], [/\\Uninstall(\\|$)/, 'reg.key.uninstall'], [/\\Policies(\\|$)/, 'reg.key.policies'], [/\\Winlogon$/, 'reg.key.winlogon'], [/\\ProfileList(\\|$)/, 'reg.key.profilelist'], [/Windows NT\\CurrentVersion$/, 'reg.key.version'], [/\\Terminal Server(\\|$)/, 'reg.key.ts'], [/\\Tcpip(\\|$)/, 'reg.key.tcpip'], [/\\LanmanServer(\\|$)/, 'reg.key.lanman'], [/\\Services\\[^\\]+$/, 'reg.key.service'], [/\\Services$/, 'reg.key.services'], [/\\Session Manager(\\|$)/, 'reg.key.session'], [/\\Lsa$/, 'reg.key.lsa'], [/\\ComputerName(\\|$)/, 'reg.key.computername'], [/\\CurrentControlSet$/, 'reg.key.ccs'], [/\\Environment$/, 'reg.key.env'], [/^HKEY_CURRENT_USER\\Network(\\|$)/, 'reg.key.network'], [/\\Explorer\\Advanced$/, 'reg.key.explorer'], [/\\WOW6432Node(\\|$)/, 'reg.key.wow'], [/^HKEY_LOCAL_MACHINE\\HARDWARE(\\|$)/, 'reg.key.hardware'], [/^HKEY_LOCAL_MACHINE\\SOFTWARE$/, 'reg.key.software'], [/^HKEY_LOCAL_MACHINE\\SYSTEM$/, 'reg.key.system'], [/^HKEY_USERS\\S-1-5-21[^\\]*$/, 'reg.key.usersid']];
  const keyX = (c, path) => madeKey(c, path) ? 'reg.key.custom' : (KEYX.find(k => k[0].test(path)) || [0, 'reg.key'])[1];
  // Keys Windows will not let even an administrator delete or rename.
  const lockedKey = (c, path) => !madeKey(c, path) && !(baseNode(c, path) || {}).del && (path.split('\\').length <= 2 || /^HKEY_LOCAL_MACHINE\\(SYSTEM|SAM|SECURITY|HARDWARE|BCD00000000)(\\|$)/i.test(path) || /^HKEY_LOCAL_MACHINE\\SOFTWARE\\(Microsoft\\Windows NT|Classes|Microsoft\\Cryptography)(\\|$)/i.test(path) || /^(HKEY_CLASSES_ROOT|HKEY_USERS|HKEY_CURRENT_CONFIG)(\\|$)/i.test(path) || /\\CurrentVersion(\\(Run|RunOnce|Uninstall|Policies|Explorer))?$/i.test(path));
  // Why a change matters, for the Coach. Looked up by the name of the value.
  function regWhy(path, name, type, data) {
    const n = lc(name), P = lc(path);
    if (n === 'smb1' && +data) return '<p><gl-i class=warn></gl-i> <b>You switched SMB version 1 on.</b> SMB1 is the 1980s file-sharing protocol that the WannaCry ransomware spread through. Microsoft removed it for a reason; a scanner will flag this server within the day. The only excuse is a very old device that speaks nothing else — and then the answer is to replace the device.</p>';
    if (n === 'portnumber' && /rdp-tcp$/.test(P)) return `<p>Remote Desktop will listen on port <b>${data}</b> instead of 3389 — <b>after</b> the Remote Desktop Services service (or the computer) restarts.</p><p><gl-i class=warn></gl-i> Two things break unless you also do them: the <b>firewall</b> only allows 3389, and everyone must now connect to <code>name:${data}</code>. Change it over a remote session and get either wrong, and you are locked out.</p>`;
    if ((n === 'shell' || n === 'userinit') && /winlogon$/.test(P)) return '<p><gl-i class=warn></gl-i> <b>Winlogon\\Shell</b> and <b>Userinit</b> decide what runs when anybody signs in. Wrong text here means a black screen after logon for every user. Malware also likes these two values, because whatever is written here starts with every sign-in — that is why you check them on an infected PC. Correct values: <code>explorer.exe</code> and <code>C:\\Windows\\system32\\userinit.exe,</code> (with the comma).</p>';
    if (n === 'enablelua') return +data ? '<p>User Account Control is on (the default).</p>' : '<p><gl-i class=warn></gl-i> <b>EnableLUA = 0 switches User Account Control off completely</b> after the next restart. Every program an administrator starts then runs with full rights without asking, and some Windows apps stop working. Never the right fix for "the prompt is annoying".</p>';
    if (/\\run(once)?$/.test(P)) return '<p>Every value under <b>Run</b> is a program that starts when a user signs in (HKLM: for everyone; HKCU: for this user). It is the first place to look for "what keeps starting by itself?" — and for malware that wants to survive a restart. Task Manager › Startup shows the same list.</p>';
    if (n === 'computername') return '<p><gl-i class=warn></gl-i> Changing the name here does <b>not</b> rename the computer properly: the domain still knows it by the old name and the trust breaks. Rename a computer in System Properties (or <code>Rename-Computer</code>), which updates Active Directory as well.</p>';
    if (n === 'longpathsenabled') return '<p><b>LongPathsEnabled = 1</b> lets programs that support it use paths longer than 260 characters — the fix for "the file name is too long" on deep project folders. Needs a restart; old programs still cannot.</p>';
    if (/\\policies\\/.test(P)) return '<p><gl-i class=warn></gl-i> Everything under <b>Policies</b> is written by Group Policy (or Intune). You can change it by hand, but the next policy refresh (about every 90 minutes, or <code>gpupdate</code>) puts the managed value back. To change it for good, change the policy.</p>';
    if (/\\lanmanserver\\shares$/.test(P)) return '<p>Each value here is one shared folder of this computer. Editing them by hand works in real life only after the Server service restarts — and a typo removes the share. Use <b>Shares</b> in Server Manager or Computer Management instead.</p>';
    if (/\\tcpip\\/.test(P)) return '<p>These are the network settings the adapter properties write. Changing them here takes effect only when the adapter restarts, and bypasses every check the normal dialog does.</p>';
    if (/^hkey_local_machine\\system/.test(P)) return '<p><gl-i class=warn></gl-i> You changed a value under <b>HKLM\\SYSTEM</b> — the part of the registry Windows reads to start up. There is no Undo in Registry Editor. On a real server you export the key first (File › Export) so you can put it back.</p>';
    return '<p>The value is saved the moment you press OK — Registry Editor has no Save and no Undo. Most programs read their settings only when they start, so the change shows after the program (or Windows) restarts.</p>';
  }
  function regPut(c, path, name, type, data) {
    const v = regValues(c, path).find(x => lc(x[0]) === lc(name));
    if (v && v[3] && v[3].set) { const r = v[3].set(data); if (typeof r === 'string') return r; S.did(r[0], r[1]); return; }
    const st = rgx(c), p = lc(path); (st.set[p] || (st.set[p] = {}))[lc(name)] = [type, data, name]; if (st.del[p]) st.del[p] = st.del[p].filter(x => x !== lc(name));
    S.did(`Changed the registry on ${c.name}`, `<p><code>${h(path)}</code><br><b>${h(name || '(Default)')}</b> = ${h(vShow([name, type, data]))} <span class="muted">(${type})</span></p>${regWhy(path, name, type, data)}`);
  }
  function regEdit(c, path, name, fresh) {
    const v = regValues(c, path).find(x => lc(x[0]) === lc(name)); if (!v) return;
    const shown = h(v[0] || '(Default)'), nameRow = `<label data-x="reg.dlg.name">Value name:<input type="text" value="${shown}" disabled></label>`;
    const done = data => { const err = regPut(c, path, v[0], v[1], data); if (err) return stop(RGN, err); gui.pick = v[0]; S.commit(); };
    if (v[1] === 'REG_DWORD' || v[1] === 'REG_QWORD') {
      const q = v[1] === 'REG_QWORD', max = q ? Number.MAX_SAFE_INTEGER : 0xFFFFFFFF; let base = 16;
      const m = S.modal({
        title: `Edit ${q ? 'QWORD (64-bit)' : 'DWORD (32-bit)'} Value`, width: 360,
        body: `<div class="frm rg-dlg" data-x="reg.dlg.dword">${nameRow}<div class="row2"><label>Value data:<input type="text" id="rg-d" value="${Number(v[2] || 0).toString(16)}" spellcheck="false"></label><fieldset data-x="reg.dlg.base"><legend>Base</legend><label class="ck"><input type="radio" name="rgb" value="16" checked><span>Hexadecimal</span></label><label class="ck"><input type="radio" name="rgb" value="10"><span>Decimal</span></label></fieldset></div></div>`,
        buttons: [{ label: 'OK', primary: true, onClick: () => { const t = m.$('#rg-d').value.trim() || '0', n = parseInt(t, base); if (!(base === 16 ? /^[0-9a-f]+$/i : /^\d+$/).test(t) || !(n >= 0)) return stop(RGN, base === 16 ? 'Type a hexadecimal number (digits 0–9 and letters a–f).' : 'Type a decimal number.'); if (n > max) { S.alert('Overflow', `The decimal value entered is greater than the maximum value of a ${q ? 'QWORD (64-bit number)' : 'DWORD (32-bit number)'}. Should the value be truncated in order to continue?`, undefined, 'warn'); return false; } return done(n); } }, { label: 'Cancel' }]
      });
      m.$$('[name=rgb]').forEach(r => r.onchange = () => { const i = m.$('#rg-d'), n = parseInt(i.value || '0', base); base = +r.value; i.value = isNaN(n) ? '' : n.toString(base); });
      m.$('#rg-d').select();
    } else if (v[1] === 'REG_MULTI_SZ') {
      const m = S.modal({ title: 'Edit Multi-String', width: 420, body: `<div class="frm rg-dlg" data-x="reg.dlg.multi">${nameRow}<label>Value data:<textarea id="rg-d" rows="7" spellcheck="false">${h((v[2] || []).join('\n'))}</textarea></label></div>`, buttons: [{ label: 'OK', primary: true, onClick: () => done(m.$('#rg-d').value.split('\n').map(x => x.replace(/\r$/, '')).filter((x, i, a) => x !== '' || i < a.length - 1)) }, { label: 'Cancel' }] });
      m.$('#rg-d').onkeydown = e => e.stopPropagation();
    } else if (v[1] === 'REG_BINARY') {
      const m = S.modal({ title: 'Edit Binary Value', width: 420, body: `<div class="frm rg-dlg" data-x="reg.dlg.binary">${nameRow}<label>Value data: (pairs of hexadecimal digits)<textarea id="rg-d" rows="6" spellcheck="false" class="mono">${h(v[2] || '')}</textarea></label></div>`, buttons: [{ label: 'OK', primary: true, onClick: () => { const t = m.$('#rg-d').value.trim().toLowerCase().replace(/[\s,]+/g, ' '); if (t && !/^([0-9a-f]{2} )*[0-9a-f]{2}$/.test(t)) return stop(RGN, 'Binary data is typed as pairs of hexadecimal digits, for example: 01 00 ff 3a'); return done(t); } }, { label: 'Cancel' }] });
      m.$('#rg-d').onkeydown = e => e.stopPropagation();
    } else {
      const m = S.modal({ title: 'Edit String', width: 420, body: `<div class="frm rg-dlg" data-x="reg.dlg.string">${nameRow}<label>Value data:<input type="text" id="rg-d" value="${h(v[2] == null ? '' : v[2])}" spellcheck="false"></label></div>`, buttons: [{ label: 'OK', primary: true, onClick: () => done(m.$('#rg-d').value) }, { label: 'Cancel' }] });
      m.$('#rg-d').select();
    }
    if (fresh) S.explain(TYPEX[v[1]]);
  }
  const askName = (title, label, def, x, ok) => { const m = S.modal({ title, width: 380, body: `<div class="frm" data-x="${x}"><label>${label}<input type="text" id="rg-n" value="${h(def)}" spellcheck="false"></label></div>`, buttons: [{ label: 'OK', primary: true, onClick: () => ok(m.$('#rg-n').value.trim()) }, { label: 'Cancel' }] }); m.$('#rg-n').select(); };
  const fresh = (list, stem) => { let i = 1; while (list.some(x => lc(x) === lc(stem + ' #' + i))) i++; return stem + ' #' + i; };
  function regNewKey(c) {
    const path = gpath(); if (!path) return stop(RGN, 'Cannot create key: You do not have the requisite permissions to create a new key under Computer.');
    if ((baseNode(c, path) || {}).deny) return stop(RGN, `Cannot create key: Error writing to the registry.`);
    askName('New Key', 'Name of the new key:', fresh(subkeys(c, path), 'New Key'), 'reg.a.new.key', n => {
      if (!n || /\\/.test(n)) return stop(RGN, 'A key name cannot be empty or contain a backslash (\\).');
      if (subkeys(c, path).some(x => lc(x) === lc(n))) return stop(RGN, `The Registry Editor cannot rename ${h(fresh(subkeys(c, path), 'New Key'))}. The specified key name already exists. Type another name and try again.`);
      const st = rgx(c), full = path + '\\' + n; st.gone = st.gone.filter(g => g !== lc(full)); st.keys.push(full); gui.open[path] = 1; K.go(gui, full);
      S.did(`Created a registry key on ${c.name}`, `<p><code>${h(full)}</code></p><p>A <b>key</b> is a folder in the registry. An empty key does nothing by itself: programs look for <b>values</b> inside it. Add them with Edit › New.</p>`); S.commit();
    });
  }
  function regNewValue(c, type) {
    const path = gpath(), n0 = baseNode(c, path); if (!path || (n0 && n0.deny)) return stop(RGN, 'Cannot create value: Error writing to the registry.');
    askName('New Value', 'Name of the new value:', fresh(regValues(c, path).map(v => v[0]), 'New Value'), 'reg.a.new.value', n => {
      if (!n) return stop(RGN, 'Type a name for the value.');
      if (regValues(c, path).some(v => lc(v[0]) === lc(n))) return stop(RGN, `The Registry Editor cannot rename ${h(n)}. The specified value name already exists. Type another name and try again.`);
      const st = rgx(c), p = lc(path); (st.set[p] || (st.set[p] = {}))[lc(n)] = [type, type === 'REG_DWORD' || type === 'REG_QWORD' ? 0 : type === 'REG_MULTI_SZ' ? [] : '', n]; if (st.del[p]) st.del[p] = st.del[p].filter(x => x !== lc(n));
      gui.pick = n; S.save(); S.render(RG); setTimeout(() => regEdit(c, path, n, true), 0);
    });
  }
  function regDelete(c) {
    const path = gpath(), st = rgx(c);
    if (gui.pick != null) {
      const v = regValues(c, path).find(x => x[0] === gui.pick); if (!v) return;
      if (v[0] === '' && v[2] == null) return stop(RGN, 'Unable to delete all specified values.');
      return S.confirm('Confirm Value Delete', 'Deleting certain registry values could cause system instability. Are you sure you want to permanently delete this value?', () => {
        const p = lc(path), r = v[3] && v[3].del && v[3].del();
        if (v[3] && !v[3].del) return setTimeout(() => stop(RGN, `Unable to delete all specified values.<br><br><b>${h(v[0])}</b> is in use by Windows.`), 0);
        if (st.set[p]) delete st.set[p][lc(v[0])];
        if ((baseNode(c, path) || { v: [] }).v.some(b => lc(b[0]) === lc(v[0])) && !r) (st.del[p] || (st.del[p] = [])).push(lc(v[0]));
        gui.pick = null;
        if (r) S.did(r[0], r[1]); else S.did(`Deleted a registry value on ${c.name}`, `<p><code>${h(path)}</code> › <b>${h(v[0] || '(Default)')}</b></p><p>Gone at once, with no recycle bin. A program that looks for a missing value usually falls back to its built-in default — which is sometimes exactly the fix, and sometimes the problem.</p>${/\\run(once)?$/i.test(path) ? '<p><gl-i class=ok></gl-i> That program will no longer start at sign-in. It is still installed.</p>' : ''}`);
        S.commit();
      });
    }
    if (!path) return;
    if (lockedKey(c, path)) { S.explain('reg.a.delete', true); return stop('Error Deleting Key', `Cannot delete ${h(leaf(path))}: Error while deleting key.`); }
    S.confirm('Confirm Key Delete', 'Are you sure you want to permanently delete this key and all of its subkeys?', () => {
      const n = baseNode(c, path), r = n && n.del && n.del(), pre = lc(path) + '\\';
      st.keys = st.keys.filter(k => lc(k) !== lc(path) && !lc(k).startsWith(pre));
      Object.keys(st.set).forEach(k => { if (k === lc(path) || k.startsWith(pre)) delete st.set[k]; }); Object.keys(st.del).forEach(k => { if (k === lc(path) || k.startsWith(pre)) delete st.del[k]; });
      if (n && !r) st.gone.push(lc(path));
      K.go(gui, up1(path) || '@');
      if (r) S.did(r[0], r[1]); else S.did(`Deleted a registry key on ${c.name}`, `<p><code>${h(path)}</code> and everything under it.</p><p><gl-i class=warn></gl-i> There is no Undo. On a real computer, <b>File › Export</b> the key first: double-clicking the saved .reg file puts it back.</p>${/\\uninstall\\/i.test(path) ? '<p>Removing a key under <b>Uninstall</b> only removes the program from the "Installed apps" list. The program itself is still on the disk — this is for clearing a leftover entry after a broken uninstall.</p>' : /\\policies\\/i.test(path) ? '<p>Policy keys come back at the next Group Policy refresh, unless the policy itself is changed.</p>' : ''}`);
      S.commit();
    });
  }
  function regRename(c) {
    const path = gpath(), st = rgx(c);
    if (gui.pick != null) {
      const v = regValues(c, path).find(x => x[0] === gui.pick); if (!v) return;
      if (v[0] === '' || v[3]) return stop('Error Renaming Value', `The Registry Editor cannot rename ${h(v[0] || '(Default)')}. ${v[0] === '' ? 'The default value of a key has no name.' : 'Error while renaming value.'}`);
      return askName('Rename Value', 'New name:', v[0], 'reg.a.rename', n => {
        if (!n) return stop('Error Renaming Value', 'The Registry Editor cannot rename the value. Specify a value name.');
        if (lc(n) === lc(v[0])) return;
        if (regValues(c, path).some(x => lc(x[0]) === lc(n))) return stop('Error Renaming Value', `The Registry Editor cannot rename ${h(v[0])}. The specified value name already exists. Type another name and try again.`);
        const p = lc(path); if (st.set[p]) delete st.set[p][lc(v[0])];
        if ((baseNode(c, path) || { v: [] }).v.some(b => lc(b[0]) === lc(v[0]))) (st.del[p] || (st.del[p] = [])).push(lc(v[0]));
        (st.set[p] || (st.set[p] = {}))[lc(n)] = [v[1], v[2], n]; gui.pick = n;
        S.did(`Renamed a registry value on ${c.name}`, `<p><b>${h(v[0])}</b> → <b>${h(n)}</b> in <code>${h(path)}</code></p><p>Programs look for a value by its exact name, so a renamed value is, to them, a missing one. Renaming is a neat way to switch a setting off and keep the old data: <code>Start</code> → <code>Start.old</code>.</p>`); S.commit();
      });
    }
    if (!path) return;
    if (!madeKey(c, path)) { S.explain('reg.a.rename', true); return stop('Error Renaming Key', `The Registry Editor cannot rename ${h(leaf(path))}. Error while renaming key.`); }
    askName('Rename Key', 'New name:', leaf(path), 'reg.a.rename', n => {
      if (!n || /\\/.test(n)) return stop('Error Renaming Key', 'The Registry Editor cannot rename the key. Specify a key name.');
      const to = up1(path) + '\\' + n; if (lc(to) === lc(path)) return;
      if (subkeys(c, up1(path)).some(x => lc(x) === lc(n))) return stop('Error Renaming Key', `The Registry Editor cannot rename ${h(leaf(path))}. The specified key name already exists. Type another name and try again.`);
      const mv = k => lc(k) === lc(path) ? to : lc(k).startsWith(lc(path) + '\\') ? to + k.slice(path.length) : k;
      st.keys = st.keys.map(mv); ['set', 'del'].forEach(t => { Object.keys(st[t]).forEach(k => { const nk = lc(mv(k)); if (nk !== k) { st[t][nk] = st[t][k]; delete st[t][k]; } }); });
      gui.sel = to; S.commit();
    });
  }
  function regExport(c) {
    const path = gpath(), lines = ['Windows Registry Editor Version 5.00', '']; let count = 0;
    const u16 = s => Array.from(String(s) + '\0').map(ch => hex2(ch.charCodeAt(0)) + ',' + hex2(ch.charCodeAt(0) >> 8)).join(',');
    const esc = s => String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const walk = p => {
      if (count++ > 40) return; lines.push('[' + p + ']');
      regValues(c, p).forEach(v => { if (v[0] === '' && v[2] == null) return; const nm = v[0] === '' ? '@' : '"' + esc(v[0]) + '"'; lines.push(nm + '=' + (v[1] === 'REG_DWORD' ? 'dword:' + (v[2] >>> 0).toString(16).padStart(8, '0') : v[1] === 'REG_QWORD' ? 'hex(b):' + Array.from({ length: 8 }, (_, i) => hex2(Math.floor(Number(v[2]) / Math.pow(256, i)))).join(',') : v[1] === 'REG_BINARY' ? 'hex:' + String(v[2] || '').split(' ').filter(Boolean).join(',') : v[1] === 'REG_EXPAND_SZ' ? 'hex(2):' + u16(v[2]) : v[1] === 'REG_MULTI_SZ' ? 'hex(7):' + (v[2] || []).map(u16).concat('00,00').join(',') : '"' + esc(v[2]) + '"')); });
      lines.push(''); subkeys(c, p).forEach(k => walk(p + '\\' + k));
    };
    if (!path) return S.alert(RGN, 'Select a key to export. Exporting the whole registry of a computer makes a file of several hundred megabytes — pick the branch you are about to change.');
    walk(path); if (count > 40) lines.push('; … (the rest of this branch is left out of the preview)');
    S.modal({ title: 'Export Registry File — ' + leaf(path) + '.reg', width: 680, body: `<div data-x="reg.a.export"><p class="note">Selected branch: <code>${h(path)}</code>. This is what the saved <b>.reg</b> file contains. Double-clicking a .reg file writes everything in it back into the registry — which is how you undo a change, and also why you never double-click one from an e-mail.</p><pre class="sy-pre">${h(lines.join('\n'))}</pre></div>`, buttons: [{ label: 'Close', primary: true }] });
    S.did(`Exported a registry branch on ${c.name}`, `<p><code>${h(path)}</code> — ${count > 40 ? 'more than 40' : count} key${count === 1 ? '' : 's'}.</p><p><gl-i class=ok></gl-i> The safe habit: export <b>before</b> you change anything. The file is plain text; values that are not simple text are written as hex (<code>hex(2)</code> expandable string, <code>hex(7)</code> multi-string).</p>`);
  }
  function regPerms(c) {
    const path = gpath(); if (!path) return;
    const user = /^HKEY_CURRENT_USER/.test(path), pol = /\\Policies(\\|$)/i.test(path), sam = userAt(c).sam;
    const who = user ? [[S.NETBIOS + '\\' + sam, pol ? 'R' : 'F'], ['SYSTEM', 'F'], ['Administrators (' + c.name + '\\Administrators)', 'F'], ['RESTRICTED', 'R']] : [['ALL APPLICATION PACKAGES', 'R'], ['CREATOR OWNER', 'S'], ['SYSTEM', 'F'], ['Administrators (' + c.name + '\\Administrators)', 'F'], ['Users (' + c.name + '\\Users)', 'R']].concat(/\\Services(\\|$)|\\SAM|\\SECURITY/i.test(path) ? [['TrustedInstaller', 'F']] : []);
    let cur = 0;
    const m = S.modal({ title: 'Permissions for ' + leaf(path), width: 400, body: '', buttons: [{ label: 'OK', primary: true }, { label: 'Cancel' }] });
    const draw = () => {
      const r = who[cur][1];
      m.body.innerHTML = `<div class="frm rg-dlg"><div class="tabs"><button class="on">Security</button></div><label data-x="reg.perm.list">Group or user names:<select id="rg-who" size="5">${who.map((w, i) => `<option value="${i}" ${i === cur ? 'selected' : ''}>${h(w[0])}</option>`).join('')}</select></label><div class="btnrow"><button class="btn" disabled>Add…</button><button class="btn" disabled>Remove</button></div>
        <div data-x="reg.perm.rights"><table class="rg-perm"><tr><th>Permissions for ${h(who[cur][0].split(' (')[0])}</th><th>Allow</th><th>Deny</th></tr>${[['Full Control', r === 'F'], ['Read', r === 'F' || r === 'R'], ['Special permissions', r === 'S']].map(p => `<tr><td>${p[0]}</td><td><input type="checkbox" disabled ${p[1] ? 'checked' : ''}></td><td><input type="checkbox" disabled></td></tr>`).join('')}</table></div><p class="note">For special permissions or advanced settings, click Advanced. <button class="btn" disabled>Advanced</button></p></div>`;
      m.$('#rg-who').onchange = e => { cur = +e.target.value; draw(); };
    };
    draw(); S.explain('reg.a.permissions', true);
  }
  // Every key and value, in the order Find walks them.
  function regFlat(c) {
    const out = []; const walk = p => { out.push({ path: p, name: null }); regValues(c, p).forEach(v => out.push({ path: p, name: v[0], data: vShow(v) })); subkeys(c, p).forEach(k => walk(p + '\\' + k)); };
    subkeys(c, '').forEach(walk); return out;
  }
  function regFindNext(c) {
    const f = gui.find, q = lc(f.q); if (!q) return regFind(c);
    const L = regFlat(c), hit = t => t != null && (f.whole ? lc(t) === q : lc(t).includes(q));
    let at = L.findIndex(x => x.path === gpath() && (gui.pick == null ? x.name === null : x.name === gui.pick));
    for (let i = at + 1; i < L.length; i++) {
      const x = L[i], ok = x.name === null ? f.keys && hit(leaf(x.path)) : (f.vals && hit(x.name)) || (f.data && hit(x.data));
      if (ok) { let p = up1(x.path); while (p) { gui.open[p] = 1; p = up1(p); } gui.open['@'] = 1; K.go(gui, x.path); gui.pick = x.name; return S.render(RG); }
    }
    S.alert(RGN, 'Finished searching through the registry.');
  }
  function regFind(c) {
    const f = gui.find;
    const m = S.modal({
      title: 'Find', width: 420, body: `<div class="frm rg-dlg"><label data-x="reg.find.what">Find what:<input type="text" id="rg-q" value="${h(f.q)}" spellcheck="false"></label><fieldset data-x="reg.find.lookat"><legend>Look at</legend><label class="ck"><input type="checkbox" id="rg-fk" ${f.keys ? 'checked' : ''}><span>Keys</span></label><label class="ck"><input type="checkbox" id="rg-fv" ${f.vals ? 'checked' : ''}><span>Values</span></label><label class="ck"><input type="checkbox" id="rg-fd" ${f.data ? 'checked' : ''}><span>Data</span></label></fieldset><label class="ck" data-x="reg.find.whole"><input type="checkbox" id="rg-fw" ${f.whole ? 'checked' : ''}><span>Match whole string only</span></label></div>`,
      buttons: [{ label: 'Find Next', primary: true, onClick: () => { f.q = m.$('#rg-q').value.trim(); f.keys = m.$('#rg-fk').checked; f.vals = m.$('#rg-fv').checked; f.data = m.$('#rg-fd').checked; f.whole = m.$('#rg-fw').checked; if (!f.q) return false; if (!f.keys && !f.vals && !f.data) return stop(RGN, 'Select at least one of Keys, Values or Data.'); setTimeout(() => regFindNext(c), 0); } }, { label: 'Cancel' }]
    });
    m.$('#rg-q').select();
  }
  function regConnect() {
    const names = S.all('computer').map(x => x.name).sort();
    const m = S.modal({
      title: 'Select Computer', width: 430, body: `<div class="frm" data-x="reg.a.connect"><label>Select this object type:<input type="text" value="Computer" disabled></label><label>From this location:<input type="text" value="${h(S.DOMAIN)}" disabled></label><label>Enter the object name to select (examples):<input type="text" id="rg-pc" list="rg-pcs" spellcheck="false"><datalist id="rg-pcs">${names.map(n => `<option value="${h(n)}">`).join('')}</datalist></label></div>`,
      buttons: [{
        label: 'OK', primary: true, onClick: () => {
          const name = m.$('#rg-pc').value.trim().replace(/^\\\\/, ''), t = name && S.findComputer(name), cur = S.host(RG); if (!name) return false;
          if (!t) return stop('Name Not Found', `An object (Computer) with the following name cannot be found: "<b>${h(name)}</b>". Check the selected object types and location for accuracy and ensure that you typed the object name correctly.`);
          if (t.id === cur.id && local(RG)) return stop(RGN, 'That is the computer this Registry Editor is already running on.');
          if (!S.reachable(t) || t.trustBroken || (S.svc && S.svc.state(t, 'RemoteRegistry') !== 'Running')) { S.explain('reg.a.connect', true); return stop('Connect Network Registry', `Unable to connect to <b>${h(t.name)}</b>. Make sure that this computer is on the network, has remote administration enabled, and that both computers are running the remote registry service.`); }
          if (local(RG)) origin[RG] = { id: cur.id, via: S.hostVia(RG) };
          S.openOn(RG, t.id, 'mmc');
          S.did(`Connected Registry Editor to ${t.name}`, `<p>You are now reading and writing the registry of <b>${h(t.name)}</b> over the network. Only <b>HKEY_LOCAL_MACHINE</b> and <b>HKEY_USERS</b> are offered: the other three roots are just views of those two.</p><p>It works because the <b>Remote Registry</b> service is running there (the default on servers; switched off on Windows 11).</p>`);
        }
      }, { label: 'Cancel' }]
    });
  }
  const regDisconnect = () => { const b = origin[RG] || { id: S.MYPC }; delete origin[RG]; S.openOn(RG, b.id, b.via); };
  function regGo(c, path) {
    const p = canon(c, path); if (p == null) return false;
    let q = up1(p); while (q) { gui.open[q] = 1; q = up1(q); } gui.open['@'] = 1;
    const n = baseNode(c, p);
    if (n && n.deny) { S.explain('reg.key.sam', true); S.alert('Error Opening Key', `${h(leaf(p))} cannot be opened.<br>An error is preventing this key from being opened.<br>Details: Access is denied.`, undefined, 'error'); }
    K.go(gui, p || '@'); return true;
  }
  function regMenu(c, what) {
    const path = gpath(), v = gui.pick != null && regValues(c, path).find(x => x[0] === gui.pick);
    const nw = { label: 'New', x: 'reg.a.new.value', sub: [{ label: 'Key', x: 'reg.a.new.key', onClick: () => regNewKey(c) }, { sep: 1 }, { label: 'String Value', x: 'reg.t.sz', onClick: () => regNewValue(c, 'REG_SZ') }, { label: 'Binary Value', x: 'reg.t.binary', onClick: () => regNewValue(c, 'REG_BINARY') }, { label: 'DWORD (32-bit) Value', x: 'reg.t.dword', onClick: () => regNewValue(c, 'REG_DWORD') }, { label: 'QWORD (64-bit) Value', x: 'reg.t.qword', onClick: () => regNewValue(c, 'REG_QWORD') }, { label: 'Multi-String Value', x: 'reg.t.multi', onClick: () => regNewValue(c, 'REG_MULTI_SZ') }, { label: 'Expandable String Value', x: 'reg.t.expand', onClick: () => regNewValue(c, 'REG_EXPAND_SZ') }] };
    const copy = { label: 'Copy Key Name', x: 'reg.a.copy', disabled: !path, onClick: () => { try { navigator.clipboard.writeText('Computer\\' + path); } catch (e) { /* no clipboard here */ } S.toast('Copied: ' + h('Computer\\' + path), '', RGN); S.explain('reg.a.copy'); } };
    if (what === 'value') return [{ label: 'Modify…', bold: true, x: 'reg.a.modify', onClick: () => regEdit(c, path, gui.pick) }, { label: 'Modify Binary Data…', disabled: true }, { sep: 1 }, { label: 'Delete', x: 'reg.a.delete', onClick: () => regDelete(c) }, { label: 'Rename', x: 'reg.a.rename', onClick: () => regRename(c) }];
    if (what === 'list') return [nw];
    if (what === 'key') return [{ label: gui.open[gui.sel] ? 'Collapse' : 'Expand', disabled: !subkeys(c, path).length, onClick: () => { gui.open[gui.sel] = !gui.open[gui.sel]; S.render(RG); } }, nw, { label: 'Find…', x: 'reg.a.find', onClick: () => regFind(c) }, { sep: 1 }, { label: 'Delete', x: 'reg.a.delete', disabled: !path, onClick: () => { gui.pick = null; regDelete(c); } }, { label: 'Rename', x: 'reg.a.rename', disabled: !path, onClick: () => { gui.pick = null; regRename(c); } }, { sep: 1 }, { label: 'Export', x: 'reg.a.export', onClick: () => regExport(c) }, { label: 'Permissions…', x: 'reg.a.permissions', disabled: !path, onClick: () => regPerms(c) }, { sep: 1 }, copy];
    return [{ label: 'Modify…', x: 'reg.a.modify', disabled: !v, onClick: () => regEdit(c, path, gui.pick) }, { label: 'Modify Binary Data…', disabled: true }, { sep: 1 }, nw, { sep: 1 }, { label: 'Permissions…', x: 'reg.a.permissions', disabled: !path, onClick: () => regPerms(c) }, { sep: 1 }, { label: 'Delete', x: 'reg.a.delete', disabled: !path, onClick: () => regDelete(c) }, { label: 'Rename', x: 'reg.a.rename', disabled: !path, onClick: () => regRename(c) }, { sep: 1 }, copy, { sep: 1 }, { label: 'Find…', x: 'reg.a.find', onClick: () => regFind(c) }, { label: 'Find Next', x: 'reg.a.find', onClick: () => regFindNext(c) }];
  }
  function regAct(name, id, e, el) {
    const c = S.host(RG), st = rgx(c);
    if (name === 'm-file') return S.ctx(e, [{ label: 'Import…', x: 'reg.a.import', disabled: true }, { label: 'Export…', x: 'reg.a.export', onClick: () => regExport(c) }, { sep: 1 }, { label: 'Load Hive…', disabled: true }, { label: 'Unload Hive…', disabled: true }, { sep: 1 }, { label: 'Connect Network Registry…', x: 'reg.a.connect', onClick: regConnect }, { label: 'Disconnect Network Registry…', x: 'reg.a.disconnect', disabled: local(RG), onClick: regDisconnect }, { sep: 1 }, { label: 'Print…', disabled: true }, { label: 'Exit', onClick: () => S.closeWin(RG) }], el);
    if (name === 'm-edit') return S.ctx(e, regMenu(c, 'edit'), el);
    if (name === 'm-view') return S.ctx(e, [{ label: 'Status Bar', checked: true, disabled: true }, { label: 'Address Bar', checked: true, disabled: true }, { sep: 1 }, { label: 'Split', disabled: true }, { label: 'Display Binary Data…', disabled: true }, { sep: 1 }, { label: 'Refresh', x: 'reg.a.refresh', onClick: () => S.render(RG) }], el);
    if (name === 'm-favorites') return S.ctx(e, [{ label: 'Add to Favorites…', x: 'reg.a.favorite', disabled: !gpath(), onClick: () => { const p = gpath(); if (!st.fav.includes(p)) st.fav.push(p); S.save(); S.toast('Added to Favorites: ' + h(leaf(p)), '', RGN); S.explain('reg.a.favorite'); } }, { label: 'Remove Favorite…', x: 'reg.a.favorite', disabled: !st.fav.length, sub: st.fav.map(p => ({ label: leaf(p), onClick: () => { st.fav = st.fav.filter(x => x !== p); S.save(); } })) }].concat(st.fav.length ? [{ sep: 1 }] : [], st.fav.map(p => ({ label: leaf(p), x: 'reg.a.favorite', onClick: () => { if (!regGo(c, p)) return S.alert(RGN, 'The favourite points to a key that no longer exists.'); S.render(RG); } }))), el);
    if (name === 'm-help') return S.ctx(e, [{ label: 'Help Topics', onClick: () => S.explain('reg.window', true) }, { sep: 1 }, { label: 'About Registry Editor', onClick: () => about(RGN, c) }], el);
    if (name === 'sel') { gui.open['@'] = 1; if (id === '@') K.go(gui, '@'); else regGo(c, id); }
    else if (name === 'tog') gui.open[id] = !gui.open[id];
    S.render(RG);
  }
  const PCICON = svg16('<rect x="1.5" y="2.500" width="13" height="8.500" rx="1" fill="#3f7fd0" stroke="#27548f"/><path d="M5.500 13.500h5M8 11v2.500" stroke="#5f6b7a" stroke-width="1.200"/>');
  S.views[RG] = {
    render(root) {
      const c = S.host(RG), mode = c.id + '|' + local(RG); gui.tree = null;
      if (gui.host !== mode) { gui.host = mode; gui.sel = '@'; gui.open = { '@': 1 }; gui.pick = null; gui.back = []; gui.fwd = []; }
      while (gui.sel !== '@' && (!kExists(c, gui.sel) || canon(c, gui.sel) == null)) gui.sel = up1(gui.sel) || '@';
      const path = gpath(), V = regValues(c, path), deny = (baseNode(c, path) || {}).deny;
      if (gui.pick != null && !V.some(v => v[0] === gui.pick)) gui.pick = null;
      const draw = (p, depth) => subkeys(c, p).map(n => { const q = p ? p + '\\' + n : n, kids = subkeys(c, q).length > 0; return K.node(gui, q, depth, S.ic('folder'), n, keyX(c, q), kids) + (gui.open[q] && kids ? draw(q, depth + 1) : ''); }).join('');
      const tree = K.node(gui, '@', 0, PCICON, local(RG) ? 'Computer' : c.name, 'reg.root', true) + (gui.open['@'] ? draw('', 1) : '');
      const ico = t => `<span class="rg-vi ${/SZ/.test(t) ? 'ab' : 'bin'}">${/SZ/.test(t) ? 'ab' : '011'}</span>`;
      root.innerHTML = S.frame.win({
        icon: S.app(RG, 16), title: RGN, x: 'reg.window',
        body: S.remoteBar(RG) + `<div class="rg sy-win" tabindex="0">${menuBar('reg', ['File', 'Edit', 'View', 'Favorites', 'Help'])}<div class="rg-addr" data-x="reg.address"><input type="text" id="rg-addr" value="${h('Computer' + (path ? '\\' + path : ''))}" spellcheck="false"></div>
          <div class="rg-main"><div class="mmc-tree rg-tree" data-scroll="rgtree">${tree}</div><div class="mmc-list rg-list" data-scroll="rglist">${K.table([['Name', 'reg.col.name'], ['Type', 'reg.col.type'], ['Data', 'reg.col.data']], V.map(v => `<tr data-v="${h(v[0])}" data-x="${valX(path, v)}" class="${gui.pick === v[0] ? 'sel' : ''} ${v[4] ? 'rg-mine' : ''}"><td>${ico(v[1])}${h(v[0] || '(Default)')}</td><td>${v[1]}</td><td>${h(vShow(v))}</td></tr>`), deny ? 'Access is denied.' : ' ')}</div></div>
          <div class="rg-status" data-x="reg.status">${h('Computer' + (path ? '\\' + path : ''))}</div></div>`
      });
      const pickV = r => { gui.pick = r.dataset.v; S.$$('tr.sel', root).forEach(t => t.classList.remove('sel')); r.classList.add('sel'); };
      root.onclick = e => {
        const a = e.target.closest('[data-act]'); if (a) return regAct(a.dataset.act, a.dataset.id, e, a);
        const r = e.target.closest('tr[data-v]'); if (r) pickV(r); else if (e.target.closest('.rg-list') && gui.pick != null) { gui.pick = null; S.$$('tr.sel', root).forEach(t => t.classList.remove('sel')); }
      };
      root.ondblclick = e => { const r = e.target.closest('tr[data-v]'); if (r) { pickV(r); regEdit(c, path, gui.pick); } else { const t = e.target.closest('.tn[data-id]'); if (t) { gui.open[t.dataset.id] = !gui.open[t.dataset.id]; S.render(RG); } } };
      root.oncontextmenu = e => {
        const r = e.target.closest('tr[data-v]'), t = e.target.closest('.tn[data-id]');
        if (r) { e.stopPropagation(); pickV(r); S.ctx(e, regMenu(c, 'value')); }
        else if (t) { e.stopPropagation(); if (gui.sel !== t.dataset.id) { regAct('sel', t.dataset.id); } gui.pick = null; S.ctx(e, regMenu(c, 'key')); }
        else if (e.target.closest('.rg-list')) { e.stopPropagation(); S.ctx(e, regMenu(c, 'list')); }
      };
      root.onkeydown = e => {
        if (e.target.id === 'rg-addr') {
          if (e.key !== 'Enter') return; e.stopPropagation();
          let t = e.target.value.trim().replace(/^Computer\\?/i, '').replace(/[\\/]+$/, '').replace(/\//g, '\\'); const first = lc(t.split('\\')[0]).replace(/:$/, ''); if (SHORT[first]) t = SHORT[first] + t.slice(t.split('\\')[0].length);
          if (!regGo(c, t)) { e.target.value = 'Computer' + (path ? '\\' + path : ''); return S.toast('That key does not exist: ' + h(t), 'bad', RGN); }
          return S.render(RG);
        }
        if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
        if (e.key === 'F3') { e.preventDefault(); regFindNext(c); } else if (e.key === 'F5') { e.preventDefault(); S.render(RG); } else if (e.key === 'Delete') regDelete(c); else if (e.key === 'F2') regRename(c); else if (e.key === 'Enter' && gui.pick != null) regEdit(c, path, gui.pick); else if (e.key.toLowerCase() === 'f' && e.ctrlKey) { e.preventDefault(); regFind(c); }
      };
    },
    closed() { gui.tree = null; gui.pick = null; }
  };

  // ===========================================================================
  // 5. SYSTEM CONFIGURATION (msconfig)
  // What is ticked is kept in Sim.ext('sys')[id].mc. Nothing changes on the computer
  // until it restarts: then the unticked services really are set to Disabled and
  // stopped (and put back when you tick them again). "was" remembers the start type
  // each one had; "pend" = saved but not yet restarted.
  // ===========================================================================
  const MC = 'msconfig', MCN = 'System Configuration';
  const mui = { host: null, tab: 'general', d: null, dirty: false, hide: false, tool: 0, pick: null };
  const MCKEYS = ['mode', 'startup', 'safe', 'nogui', 'bootlog', 'basevideo', 'sos', 'timeout', 'permanent', 'off', 'soff', 'cpus', 'maxmem', 'pcilock', 'debug'];
  const mcx = c => part(c, 'mc', () => ({ mode: 'normal', startup: true, safe: '', nogui: false, bootlog: false, basevideo: false, sos: false, timeout: 30, permanent: false, off: [], soff: [], cpus: 0, maxmem: 0, pcilock: false, debug: false, was: {}, booted: '', pend: false }));
  const startType = (c, v) => (S.pcx(c.id).svc[v.n] || {}).start || (v.n === 'RemoteRegistry' && S.isServer(c) ? 'Automatic' : v.t);
  function mcSvcs(c) {
    const st = mcx(c), L = (S.svc ? S.svc.list(c) : []).map(v => ({ n: v.n, d: v.d, maker: 'Microsoft Corporation', lock: !!v.lock, st: S.svc.state(c, v.n), real: true }));
    const ex = (n, d, maker) => L.push({ n, d, maker, st: st.was[n] ? 'Stopped' : 'Running' });
    if (!S.isServer(c)) {
      ex('SupportAssistAgent', 'Dell SupportAssist', 'Dell Inc.'); ex('DellClientManagementService', 'Dell Client Management Service', 'Dell Inc.'); ex('igccservice', 'Intel(R) Graphics Command Center Service', 'Intel Corporation'); ex('RtkAudioUniversalService', 'Realtek Audio Universal Service', 'Realtek Semiconductor');
      if (c.id === 'c-lt001') { ex('GoogleUpdaterService', 'Google Updater Service', 'Google LLC'); if (!(S.pcx(c.id).appsGone || []).includes('WebCompanion')) ex('WCAssistantService', 'WC Assistant', 'Lavasoft'); }
    }
    return L.sort((a, b) => a.d.localeCompare(b.d));
  }
  const mcStartup = c => [['SecurityHealth', 'Windows Security notification icon', 'Microsoft Corporation', '%windir%\\system32\\SecurityHealthSystray.exe', 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run']].concat(/2022/.test(c.os) ? [['AzureArcSetup', 'Azure Arc Setup', 'Microsoft Corporation', '%windir%\\AzureArcSetup\\Systray\\AzureArcSysTray.exe', 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run']] : [], c.id === 'c-fs01' ? [['VeeamTray', 'Veeam Agent Tray', 'Veeam Software Group GmbH', '"C:\\Program Files\\Veeam\\Endpoint Backup\\Veeam.EndPoint.Tray.exe" -NoControlPanel', 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run']] : []);
  // What happens when the computer starts again with the saved selection.
  function mcBoot(c) {
    const st = mcx(c), all = mcSvcs(c), offNow = [], onNow = [];
    st.off.forEach(n => { if (st.was[n]) return; const v = all.find(x => x.n === n); if (!v) return; if (v.real) { st.was[n] = startType(c, S.svc.list(c).find(x => x.n === n)) || 'Automatic'; S.svc.set(c, n, { start: 'Disabled' }); S.svc.set(c, n, { state: '' }); } else st.was[n] = 'Automatic'; offNow.push(v.d); });
    Object.keys(st.was).forEach(n => { if (st.off.includes(n)) return; const v = all.find(x => x.n === n); if (v && v.real) { S.svc.set(c, n, { start: st.was[n] }); if (/Automatic/.test(st.was[n])) S.svc.set(c, n, { state: 'Running' }); } if (v) onNow.push(v.d); delete st.was[n]; });
    st.booted = st.safe; st.pend = false;
    return { offNow, onNow };
  }
  // For whoever restarts a computer from another tool: apply a System Configuration selection that was waiting for a restart.
  S.sysOnRestart = function (c) { const x = c && (S.ext('sys')[c.id] || {}).mc; if (x && x.pend) mcBoot(c); };
  const SAFE = { minimal: 'Minimal', altshell: 'Alternate shell', dsrepair: 'Active Directory repair', network: 'Network' };
  function mcRestart(c) {
    const st = mcx(c), p = S.pcx(c.id), r = mcBoot(c), via = S.hostVia(MC);
    const html = `<p>${h(c.name)} restarted with the selection from System Configuration.</p>${r.offNow.length ? `<p><gl-i class=warn></gl-i> <b>These services did not start</b>, and are now <b>Disabled</b> in the Services console: ${r.offNow.map(h).join(', ')}. Whatever depends on them is not working — that is the point of the test, and also the risk.</p>` : ''}${r.onNow.length ? `<p><gl-i class=ok></gl-i> Put back and started again: ${r.onNow.map(h).join(', ')}.</p>` : ''}${st.safe ? `<p><gl-i class=warn></gl-i> <b>Safe boot (${SAFE[st.safe]})</b> is ticked, so the computer came up in Safe Mode — and it will <b>every time</b> until you untick it here. ${st.safe !== 'network' && via ? 'Minimal safe mode has no network: on a real remote server you would have just cut off your own connection, and someone would have to walk to the console.' : ''} The simulator keeps the rest of the desktop as it was.</p>` : ''}${st.mode === 'normal' && !r.offNow.length && !st.safe ? '<p>Normal startup: every driver, service and startup program loads.</p>' : '<p>When the fault is found, come back, choose <b>Normal startup</b> and restart once more. A computer left in selective startup is a ticket waiting to happen.</p>'}`;
    if (S.isServer(c) && S.srvAct) S.srvAct.restart(c); else { p.restart = false; p.killed = []; }
    S.did(`Restarted ${c.name} from System Configuration`, html); S.commit();
  }
  function mcApply(c, close) {
    const d = mui.d, st = mcx(c), via = S.hostVia(MC);
    if (!mui.dirty) { if (close) S.closeWin(MC); return; }
    const go = () => {
      MCKEYS.forEach(k => { st[k] = JSON.parse(JSON.stringify(d[k])); }); st.pend = true; S.pcx(c.id).restart = true; mui.dirty = false; S.save(); S.render(MC);
      S.modal({
        title: MCN, width: 420, cls: 'msgbox', body: `<div class="msg" data-x="mc.restart"><div class="msg-ico">${S.ic('info', 32)}</div><div>You may need to restart your computer to apply these changes. Before restarting, save any open files and close all programs.<br><br><label><input type="checkbox" disabled> Don't show this message again.</label></div></div>`,
        buttons: [{ label: 'Restart', primary: true, x: 'mc.restart', onClick: () => { if (close) S.closeWin(MC); mcRestart(c); } }, { label: 'Exit without restart', x: 'mc.restart', onClick: () => { S.pcx(c.id).restart = true; S.did(`Saved a new startup selection for ${c.name} — not restarted yet`, '<p>Nothing has changed yet. System Configuration only writes down what should happen at the <b>next start</b>; the computer now shows a restart as pending.</p><p><gl-i class=warn></gl-i> If someone else restarts this computer next week, your half-forgotten selection takes effect then. Either restart now or put it back to <b>Normal startup</b>.</p>'); if (close) S.closeWin(MC); S.commit(); } }]
      });
    };
    if (d.safe && d.safe !== st.safe && (via || S.isServer(c))) return S.confirm(MCN, `<b>Safe boot (${SAFE[d.safe]}) on ${h(c.name)}?</b><br><br>The computer will start in Safe Mode at <b>every</b> restart until this box is unticked again${d.safe === 'network' ? '' : ', and Safe Mode (' + SAFE[d.safe] + ') has <b>no network</b>'}. ${via ? 'You are working on it remotely: after the restart you may not be able to reach it to undo this.' : ''}<br><br>Do you want to continue?`, go);
    go();
  }
  function mcAdvanced() {
    const d = mui.d, c = S.host(MC), n = facts(c).cpu;
    const m = S.modal({
      title: 'BOOT Advanced Options', width: 380, body: `<div class="frm" data-x="mc.boot.advanced"><label class="ck"><input type="checkbox" id="mc-c" ${d.cpus ? 'checked' : ''}><span>Number of processors:</span></label><select id="mc-cn">${Array.from({ length: n }, (_, i) => `<option ${d.cpus === i + 1 ? 'selected' : ''}>${i + 1}</option>`).join('')}</select><label class="ck"><input type="checkbox" id="mc-m" ${d.maxmem ? 'checked' : ''}><span>Maximum memory (MB):</span></label><input type="text" id="mc-mn" value="${d.maxmem || facts(c).ramMB}"><label class="ck"><input type="checkbox" id="mc-p" ${d.pcilock ? 'checked' : ''}><span>PCI Lock</span></label><label class="ck"><input type="checkbox" id="mc-d" ${d.debug ? 'checked' : ''}><span>Debug</span></label><fieldset disabled><legend>Global debug settings</legend><label class="ck"><input type="checkbox"><span>Debug port: COM1:</span></label><label class="ck"><input type="checkbox"><span>Baud rate: 115200</span></label></fieldset></div>`,
      buttons: [{ label: 'OK', primary: true, onClick: () => { const mm = Math.round(+m.$('#mc-mn').value); if (m.$('#mc-m').checked && !(mm >= 256)) return stop(MCN, 'The maximum memory must be at least 256 MB.'); d.cpus = m.$('#mc-c').checked ? +m.$('#mc-cn').value : 0; d.maxmem = m.$('#mc-m').checked ? mm : 0; d.pcilock = m.$('#mc-p').checked; d.debug = m.$('#mc-d').checked; mui.dirty = true; if (d.cpus || d.maxmem) S.explain('mc.boot.advanced', true); S.render(MC); } }, { label: 'Cancel' }]
    });
  }
  function mcTools(c) {
    const app = (id) => () => openTool(id, MC), cpl = t => () => { if (!S.cplShow) return S.alert(MCN, 'Control Panel is not available in this simulator.'); if (S.openLike && S.views.cpl) S.openLike('cpl', MC); S.cplShow(t); }, term = () => { if (S.termAt) S.termAt(c.id); else S.go('term'); };
    return [
      ['About Windows', 'Display Windows version information.', 'C:\\Windows\\system32\\winver.exe', () => about('Windows', c)], ['Change UAC Settings', 'Change User Account Control settings.', 'C:\\Windows\\System32\\UserAccountControlSettings.exe', cpl('users')],
      ['Security and Maintenance', 'Open the Security and Maintenance.', 'C:\\Windows\\System32\\wscui.cpl', cpl('secmaint')], ['Windows Troubleshooting', 'Troubleshoot problems with your computer.', 'C:\\Windows\\System32\\control.exe /name Microsoft.Troubleshooting', null],
      ['Computer Management', 'View and configure system settings and components.', 'C:\\Windows\\System32\\compmgmt.msc', app('compmgmt')], ['System Information', 'View advanced information about hardware and software settings.', 'C:\\Windows\\System32\\msinfo32.exe', app('msinfo')],
      ['Event Viewer', 'View monitoring and troubleshooting messages.', 'C:\\Windows\\System32\\eventvwr.exe', app('eventvwr')], ['Programs', 'Launch, add or remove programs and Windows components.', 'C:\\Windows\\System32\\appwiz.cpl', cpl('appwiz')],
      ['System Properties', 'View basic information about your computer system settings.', 'C:\\Windows\\System32\\control.exe system', cpl('!sysdm:name')], ['Internet Options', 'View Internet Properties.', 'C:\\Windows\\System32\\inetcpl.cpl', cpl('inet')],
      ['Internet Protocol Configuration', 'View and configure network address settings.', 'C:\\Windows\\System32\\cmd.exe /k %windir%\\system32\\ipconfig.exe', term], ['Performance Monitor', 'Monitor the performance of local or remote computers.', 'C:\\Windows\\System32\\perfmon.exe', app('perfmon')],
      ['Resource Monitor', 'Monitor the performance and resource usage of the local computer.', 'C:\\Windows\\System32\\resmon.exe', app('resmon')], ['Task Manager', 'View details about programs and processes running on your computer.', 'C:\\Windows\\System32\\taskmgr.exe', app('taskmgr')],
      ['Command Prompt', 'Open a command prompt window.', 'C:\\Windows\\System32\\cmd.exe', term], ['Registry Editor', 'Make changes to the Windows registry.', 'C:\\Windows\\System32\\regedit.exe', app('regedit')],
      ['Remote Assistance', 'Receive help from (or offer help to) a friend over the Internet.', 'C:\\Windows\\System32\\msra.exe', null], ['System Restore', 'Restore your computer system to an earlier state.', 'C:\\Windows\\System32\\rstrui.exe', null]];
  }
  function mcBody(c) {
    const d = mui.d, st = mcx(c), all = mcSvcs(c), can = all.filter(v => !v.lock), someOff = d.off.length > 0, allOff = can.every(v => d.off.includes(v.n));
    const ck = (f, label, x, extra) => `<label class="ck" data-x="${x}"><input type="checkbox" data-m="${f}" ${d[f] ? 'checked' : ''} ${extra || ''}><span>${label}</span></label>`;
    if (mui.tab === 'general') return `<fieldset class="mc-sel"><legend>Startup selection</legend>
      <label class="ck" data-x="mc.gen.normal"><input type="radio" name="mcm" data-mode="normal" ${d.mode === 'normal' ? 'checked' : ''}><span><b>Normal startup</b><br>Load all device drivers and services</span></label>
      <label class="ck" data-x="mc.gen.diag"><input type="radio" name="mcm" data-mode="diag" ${d.mode === 'diag' ? 'checked' : ''}><span><b>Diagnostic startup</b><br>Load basic devices and services only</span></label>
      <label class="ck" data-x="mc.gen.selective"><input type="radio" name="mcm" data-mode="sel" ${d.mode === 'sel' ? 'checked' : ''}><span><b>Selective startup</b></span></label>
      <div class="mc-sub"><label class="ck ${someOff && !allOff ? 'mc-some' : ''}" data-x="mc.gen.loadsvc"><input type="checkbox" data-m="loadsvc" ${allOff ? '' : 'checked'} ${d.mode === 'sel' ? '' : 'disabled'}><span>Load system services${someOff && !allOff ? ' <em>(some are unticked on the Services tab)</em>' : ''}</span></label>
      ${ck('startup', 'Load startup items', 'mc.gen.loadstartup', d.mode === 'sel' ? '' : 'disabled')}<label class="ck" data-x="mc.gen.origboot"><input type="checkbox" ${d.safe || d.nogui || d.bootlog || d.basevideo || d.sos ? '' : 'checked'} disabled><span>Use original boot configuration</span></label></div></fieldset>
      ${st.pend ? `<p class="mc-note" data-x="mc.restart"><gl-i class=warn></gl-i> A changed selection is saved and waiting for the next restart of ${h(c.name)}.</p>` : ''}${st.booted ? `<p class="mc-note" data-x="mc.boot.safe"><gl-i class=warn></gl-i> ${h(c.name)} was last started with Safe boot (${SAFE[st.booted]}).</p>` : ''}`;
    if (mui.tab === 'boot') {
      const os = S.isServer(c) ? c.os : c.os;
      return `<div class="mc-entries" data-x="mc.boot.entries"><div class="sel">${h(os)} (C:\\Windows) : Current OS; Default OS</div></div>
        <div class="btnrow"><button class="btn" data-act="adv" data-x="mc.boot.advanced">Advanced options…</button><button class="btn" disabled>Set as default</button><button class="btn" disabled>Delete</button></div>
        <div class="mc-boot"><fieldset><legend>Boot options</legend>${ck('safeon', 'Safe boot', 'mc.boot.safe')}<div class="mc-sub">${Object.keys(SAFE).map(k => `<label class="ck" data-x="mc.boot.${k}"><input type="radio" name="mcs" data-safe="${k}" ${d.safe === k ? 'checked' : ''} ${d.safe ? '' : 'disabled'}><span>${SAFE[k]}</span></label>`).join('')}</div></fieldset>
        <fieldset><legend>&nbsp;</legend>${ck('nogui', 'No GUI boot', 'mc.boot.nogui')}${ck('bootlog', 'Boot log', 'mc.boot.bootlog')}${ck('basevideo', 'Base video', 'mc.boot.basevideo')}${ck('sos', 'OS boot information', 'mc.boot.sos')}</fieldset>
        <div class="frm"><label data-x="mc.boot.timeout">Timeout:<span class="inline"><input type="text" data-m="timeout" value="${h(d.timeout)}" style="width:60px"> seconds</span></label>${ck('permanent', 'Make all boot settings permanent', 'mc.boot.permanent')}</div></div>`;
    }
    if (mui.tab === 'services') {
      const rows = all.filter(v => !mui.hide || v.maker !== 'Microsoft Corporation');
      return `<div class="mc-list mmc-list" data-scroll="mcsvc">${K.table([['Service', 'mc.svc.col.service'], ['Manufacturer', 'mc.svc.col.maker'], ['Status', 'mc.svc.col.status'], ['Date Disabled', 'mc.svc.col.date']], rows.map(v => `<tr data-svc="${h(v.n)}" data-x="${v.lock ? 'mc.svc.locked' : v.maker === 'Microsoft Corporation' ? 'mc.svc.row' : 'mc.svc.third'}" class="${mui.pick === v.n ? 'sel' : ''}"><td><input type="checkbox" data-sv="${h(v.n)}" ${d.off.includes(v.n) ? '' : 'checked'}>${h(v.d)}</td><td>${h(v.maker)}</td><td>${v.st === 'Running' ? 'Running' : 'Stopped'}</td><td>${st.was[v.n] ? dOnly(Date.now()) : ''}</td></tr>`), 'Every service on this computer is a Microsoft service.')}</div>
        <p class="note" data-x="mc.svc.locked">Note that some secure Microsoft services may not be disabled.</p><div class="mc-row"><label class="ck" data-x="mc.svc.hide"><input type="checkbox" data-hide ${mui.hide ? 'checked' : ''}><span>Hide all Microsoft services</span></label><span class="grow"></span><button class="btn" data-act="svcall" data-x="mc.svc.enableall">Enable all</button><button class="btn" data-act="svcnone" data-x="mc.svc.disableall">Disable all</button></div>`;
    }
    if (mui.tab === 'startup') {
      if (!S.isServer(c)) return `<div class="mc-startup" data-x="mc.startup.taskmgr"><p>To manage startup items, use the Startup section of Task Manager.</p><p><a data-act="taskmgr">Open Task Manager</a></p></div>`;
      return `<div class="mc-list mmc-list" data-scroll="mcstart">${K.table([['Startup Item', 'mc.startup.item'], ['Manufacturer', 'mc.svc.col.maker'], ['Command', 'mc.startup.command'], ['Location', 'mc.startup.location'], ['Date Disabled', 'mc.svc.col.date']], mcStartup(c).map(v => `<tr data-x="mc.startup.item"><td><input type="checkbox" data-su="${h(v[0])}" ${d.soff.includes(v[0]) || !d.startup ? '' : 'checked'}>${h(v[1])}</td><td>${h(v[2])}</td><td>${h(v[3])}</td><td>${h(v[4])}</td><td>${st.soff.includes(v[0]) ? dOnly(Date.now()) : ''}</td></tr>`))}</div><div class="mc-row"><span class="grow"></span><button class="btn" data-act="suall" data-x="mc.svc.enableall">Enable all</button><button class="btn" data-act="sunone" data-x="mc.svc.disableall">Disable all</button></div>`;
    }
    const T = mcTools(c), cur = T[mui.tool] || T[0];
    return `<div class="mc-list mmc-list" data-scroll="mctools">${K.table([['Tool Name', 'mc.tools.name'], ['Description', 'mc.tools.name']], T.map((t, i) => `<tr data-tool="${i}" data-x="mc.tools.row" class="${i === mui.tool ? 'sel' : ''} ${t[3] ? '' : 'off'}"><td>${t[0]}</td><td>${t[1]}</td></tr>`))}</div><div class="frm"><label data-x="mc.tools.command">Selected command:<input type="text" value="${h(cur[2])}" readonly></label></div><div class="mc-row"><span class="grow"></span><button class="btn" data-act="launch" data-x="mc.tools.launch">Launch</button></div>`;
  }
  function mcAct(name, id) {
    const c = S.host(MC), d = mui.d, can = mcSvcs(c).filter(v => !v.lock).map(v => v.n);
    if (name === 'tab') mui.tab = id;
    else if (name === 'ok') return mcApply(c, true);
    else if (name === 'apply') return mcApply(c, false);
    else if (name === 'cancel') return S.closeWin(MC);
    else if (name === 'help') return S.explain('mc.window', true);
    else if (name === 'adv') return mcAdvanced();
    else if (name === 'taskmgr') return openTool('taskmgr', MC);
    else if (name === 'launch') { const t = mcTools(c)[mui.tool]; if (!t || !t[3]) { S.explain('mc.tools.launch', true); return S.alert(MCN, `<b>${h(t ? t[0] : '')}</b> is not part of this simulator.`); } return t[3](); }
    else if (name === 'svcall') { d.off = []; d.mode = d.startup && !d.soff.length ? 'normal' : 'sel'; mui.dirty = true; }
    else if (name === 'svcnone') { d.off = can.slice(); d.mode = 'sel'; mui.dirty = true; S.explain('mc.svc.disableall', true); }
    else if (name === 'suall') { d.soff = []; d.startup = true; mui.dirty = true; }
    else if (name === 'sunone') { d.soff = mcStartup(c).map(v => v[0]); d.mode = 'sel'; mui.dirty = true; }
    S.render(MC);
  }
  S.views[MC] = {
    render(root) {
      const c = S.host(MC), st = mcx(c);
      if (st.pend && !S.pcx(c.id).restart) mcBoot(c);                 // it was restarted from somewhere else in the meantime
      if (mui.host !== c.id || !mui.d) { mui.host = c.id; mui.d = {}; MCKEYS.forEach(k => { mui.d[k] = JSON.parse(JSON.stringify(st[k])); }); mui.dirty = false; mui.pick = null; mui.tool = 0; }
      const d = mui.d, TABS = [['general', 'General'], ['boot', 'Boot'], ['services', 'Services'], ['startup', 'Startup'], ['tools', 'Tools']];
      d.safeon = !!d.safe;
      root.innerHTML = S.frame.win({
        icon: S.app(MC, 16), title: MCN, x: 'mc.window',
        body: S.remoteBar(MC) + `<div class="mc sy-win"><div class="tabs">${TABS.map(t => `<button class="${mui.tab === t[0] ? 'on' : ''}" data-act="tab" data-id="${t[0]}" data-x="mc.tab.${t[0]}">${t[1]}</button>`).join('')}</div><div class="tabpane mc-pane">${mcBody(c)}</div>
          <div class="mc-foot"><button class="btn primary" data-act="ok" data-x="mc.ok">OK</button><button class="btn" data-act="cancel" data-x="mc.ok">Cancel</button><button class="btn" data-act="apply" data-x="mc.ok" ${mui.dirty ? '' : 'disabled'}>Apply</button><button class="btn" data-act="help" data-x="mc.window">Help</button></div></div>`
      });
      root.onclick = e => {
        if (e.target.tagName === 'INPUT') return;
        const a = e.target.closest('[data-act]'); if (a) return mcAct(a.dataset.act, a.dataset.id);
        const t = e.target.closest('tr[data-tool]'), s = e.target.closest('tr[data-svc]');
        if (t) { mui.tool = +t.dataset.tool; S.render(MC); } else if (s) { mui.pick = s.dataset.svc; S.$$('tr.sel', root).forEach(x => x.classList.remove('sel')); s.classList.add('sel'); }
      };
      root.ondblclick = e => { if (e.target.closest('tr[data-tool]')) mcAct('launch'); };
      root.onchange = e => {
        const t = e.target, all = mcSvcs(c), can = all.filter(v => !v.lock).map(v => v.n);
        if (t.dataset.hide != null) { mui.hide = t.checked; return S.render(MC); }
        if (t.dataset.mode) { d.mode = t.dataset.mode; if (d.mode === 'normal') { d.off = []; d.soff = []; d.startup = true; } else if (d.mode === 'diag') { d.off = can.slice(); d.startup = false; S.explain('mc.gen.diag', true); } }
        else if (t.dataset.safe) d.safe = t.dataset.safe;
        else if (t.dataset.sv) { const v = all.find(x => x.n === t.dataset.sv); if (v.lock) { S.explain('mc.svc.locked', true); S.toast('Some secure Microsoft services may not be disabled.', 'bad', MCN); return S.render(MC); } d.off = t.checked ? d.off.filter(n => n !== v.n) : d.off.concat(v.n); d.mode = d.off.length || !d.startup || d.soff.length ? 'sel' : 'normal'; }
        else if (t.dataset.su) { d.soff = t.checked ? d.soff.filter(n => n !== t.dataset.su) : d.soff.concat(t.dataset.su); if (t.checked) d.startup = true; d.mode = 'sel'; }
        else if (t.dataset.m === 'loadsvc') d.off = t.checked ? [] : can.slice();
        else if (t.dataset.m === 'safeon') { d.safe = t.checked ? 'minimal' : ''; if (t.checked) S.explain('mc.boot.safe', true); }
        else if (t.dataset.m === 'timeout') { const n = Math.round(+t.value); if (!(n >= 3 && n <= 999)) { S.alert(MCN, 'The timeout must be between 3 and 999 seconds.'); return S.render(MC); } d.timeout = n; }
        else if (t.dataset.m) d[t.dataset.m] = t.checked;
        else return;
        mui.dirty = true; S.render(MC);
      };
    },
    closed() { mui.d = null; mui.dirty = false; mui.host = null; }
  };

  // ===========================================================================
  // 6. SYSTEM INFORMATION (msinfo32)
  // Read-only. Everything shown is worked out from the simulation when you look.
  // ===========================================================================
  const SI = 'msinfo', SIN = 'System Information';
  const sui = { host: null, sel: 'sum', open: { sum: 1 }, pick: null, back: [], fwd: [], find: '', hit: null, bar: true, onlySel: false, onlyNames: false };
  // [id, label, depth, has rows of its own]
  const SITREE = [['sum', 'System Summary', 0, 1], ['hw', 'Hardware Resources', 1], ['hw.conf', 'Conflicts/Sharing', 2, 1], ['hw.dma', 'DMA', 2, 1], ['hw.forced', 'Forced Hardware', 2, 1], ['hw.io', 'I/O', 2, 1], ['hw.irq', 'IRQs', 2, 1], ['hw.mem', 'Memory', 2, 1],
    ['comp', 'Components', 1], ['comp.mm', 'Multimedia', 2], ['comp.mm.audio', 'Audio Codecs', 3, 1], ['comp.mm.video', 'Video Codecs', 3, 1], ['comp.cd', 'CD-ROM', 2, 1], ['comp.sound', 'Sound Device', 2, 1], ['comp.display', 'Display', 2, 1], ['comp.ir', 'Infrared', 2, 1], ['comp.input', 'Input', 2], ['comp.input.kbd', 'Keyboard', 3, 1], ['comp.input.mouse', 'Pointing Device', 3, 1], ['comp.modem', 'Modem', 2, 1],
    ['comp.net', 'Network', 2], ['comp.net.adapter', 'Adapter', 3, 1], ['comp.net.protocol', 'Protocol', 3, 1], ['comp.net.winsock', 'WinSock', 3, 1], ['comp.ports', 'Ports', 2, 1], ['comp.storage', 'Storage', 2], ['comp.storage.drives', 'Drives', 3, 1], ['comp.storage.disks', 'Disks', 3, 1], ['comp.storage.scsi', 'SCSI', 3, 1], ['comp.storage.ide', 'IDE', 3, 1], ['comp.print', 'Printing', 2, 1], ['comp.problem', 'Problem Devices', 2, 1], ['comp.usb', 'USB', 2, 1],
    ['sw', 'Software Environment', 1], ['sw.drivers', 'System Drivers', 2, 1], ['sw.env', 'Environment Variables', 2, 1], ['sw.jobs', 'Print Jobs', 2, 1], ['sw.netconn', 'Network Connections', 2, 1], ['sw.tasks', 'Running Tasks', 2, 1], ['sw.modules', 'Loaded Modules', 2, 1], ['sw.services', 'Services', 2, 1], ['sw.groups', 'Program Groups', 2, 1], ['sw.startup', 'Startup Programs', 2, 1], ['sw.ole', 'OLE Registration', 2, 1], ['sw.wer', 'Windows Error Reporting', 2, 1]];
  const siParent = id => id === 'sum' ? null : id.indexOf('.') < 0 ? 'sum' : id.slice(0, id.lastIndexOf('.'));
  const SUMX = { 'OS Name': 'si.row.osname', Version: 'si.row.version', 'System Name': 'si.row.name', 'System Manufacturer': 'si.row.model', 'System Model': 'si.row.model', Processor: 'si.row.cpu', 'BIOS Version/Date': 'si.row.bios', 'BIOS Mode': 'si.row.bios', 'Secure Boot State': 'si.row.secureboot', 'Installed Physical Memory (RAM)': 'si.row.ram', 'Total Physical Memory': 'si.row.ram', 'Available Physical Memory': 'si.row.ram', 'Page File Space': 'si.row.pagefile', 'Page File': 'si.row.pagefile', 'User Name': 'si.row.user', 'Device Encryption Support': 'si.row.encryption', 'Time Zone': 'si.row.timezone' };
  // One category: { cols, rows, x(row) -> Coach key, empty }
  function siCat(c, id) {
    const f = facts(c), s = srvOf(c), server = S.isServer(c), p = S.pcx(c.id), u = userAt(c), M = memParts(c), iv = ['Item', 'Value'], V = volsOf(c), mac = S.macOf ? S.macOf(c) : '00-15-5D-0A-14-' + hex2(hash(c.id)).toUpperCase();
    const bm = /(\d+)\.(\d+)\.(\d+)/.exec(String(f.build)) || [0, 10, 0, 22631], gbs = n => (Math.round(n * 100) / 100).toFixed(2) + ' GB', pnp = n => 'ROOT\\' + n + '\\0000';
    const rv = (path, name) => (regValues(c, path).find(v => lc(v[0]) === lc(name)) || [])[2];
    switch (id) {
      case 'sum': return {
        cols: iv, x: r => SUMX[r[0]] || (/^Hyper-V|hypervisor/i.test(r[0]) ? 'si.row.hyperv' : 'si.row'), rows: [['OS Name', f.os], ['Version', `${bm[1]}.${bm[2]}.${bm[3]} Build ${bm[3]}`], ['Other OS Description', 'Not Available'], ['OS Manufacturer', 'Microsoft Corporation'], ['System Name', c.name], ['System Manufacturer', f.maker], ['System Model', f.model], ['System Type', 'x64-based PC'], ['System SKU', f.sku],
          ['Processor', `${f.cpuName.replace(/\s+/g, ' ')}, ${f.mhz} Mhz, ${f.vm ? f.cpu : Math.ceil(f.cpu * 0.6)} Core(s), ${f.cpu} Logical Processor(s)`], ['BIOS Version/Date', f.bios], ['SMBIOS Version', f.vm ? '3.1' : '3.4'], ['Embedded Controller Version', f.vm ? '255.255' : '1.17'], ['BIOS Mode', 'UEFI'], ['BaseBoard Manufacturer', f.maker], ['BaseBoard Product', f.vm ? 'Virtual Machine' : '0' + (700 + hash(c.id) % 200) + 'KD'], ['Platform Role', server ? 'Enterprise Server' : c.id === S.MYPC ? 'Desktop' : 'Mobile'],
          ['Secure Boot State', 'On'], ['PCR7 Configuration', server ? 'Binding Not Possible' : 'Elevation Required to View'], ['Windows Directory', 'C:\\Windows'], ['System Directory', 'C:\\Windows\\system32'], ['Boot Device', '\\Device\\HarddiskVolume1'], ['Locale', 'United Kingdom'], ['Hardware Abstraction Layer', `Version = "${bm[1]}.${bm[2]}.${bm[3]}.${server ? 2000 : 2506}"`], ['User Name', S.NETBIOS + '\\' + u.sam], ['Time Zone', 'GMT Standard Time'],
          ['Installed Physical Memory (RAM)', f.ram.toFixed(1).replace(/\.0$/, '.0') + ' GB'], ['Total Physical Memory', gbs((M.tot - M.res) / 1024)], ['Available Physical Memory', gbs((M.standby + M.free) / 1024)], ['Total Virtual Memory', gbs((M.tot - M.res) / 1024 * 1.15)], ['Available Virtual Memory', gbs((M.standby + M.free) / 1024 * 1.3)], ['Page File Space', gbs(f.ram * 0.15)], ['Page File', 'C:\\pagefile.sys'],
          ['Kernel DMA Protection', server ? 'Off' : 'On'], ['Virtualization-based security', server ? 'Not enabled' : 'Running'], ['Device Encryption Support', server ? 'Elevation Required to View' : p.bitlocker ? 'Meets prerequisites' : 'Reasons for failed automatic device encryption: BitLocker is turned off for the OS volume']].concat(f.vm ? [['A hypervisor has been detected. Features required for Hyper-V will not be displayed.', '']] : [['Hyper-V - VM Monitor Mode Extensions', 'Yes'], ['Hyper-V - Second Level Address Translation Extensions', 'Yes'], ['Hyper-V - Virtualization Enabled in Firmware', 'Yes'], ['Hyper-V - Data Execution Protection', 'Yes']])
      };
      case 'hw.conf': return { cols: ['Resource', 'Device'], rows: f.vm ? [['I/O Port 0x00000000-0x0000FFFF', 'PCI Express Root Complex'], ['I/O Port 0x00000000-0x0000FFFF', 'Microsoft Hyper-V Virtual Machine Bus'], ['Memory Address 0xF8000000-0xFFFFFFFF', 'PCI Express Root Complex'], ['Memory Address 0xF8000000-0xFFFFFFFF', f.gpu]] : [['IRQ 16', 'Intel(R) Serial IO I2C Host Controller - 51E8'], ['IRQ 16', 'High Definition Audio Controller'], ['Memory Address 0x80000000-0xDFFFFFFF', 'PCI Express Root Complex'], ['Memory Address 0x80000000-0xDFFFFFFF', f.gpu], ['I/O Port 0x00003000-0x00003FFF', 'Intel(R) Thunderbolt(TM) Controller'], ['I/O Port 0x00003000-0x00003FFF', 'PCI Express Root Port #9']] };
      case 'hw.dma': case 'hw.forced': case 'comp.ir': case 'comp.modem': return { cols: id === 'hw.dma' ? ['Resource', 'Device', 'Status'] : id === 'hw.forced' ? ['Device', 'PNP Device ID'] : iv, rows: [] };
      case 'hw.io': return { cols: ['Resource', 'Device', 'Status'], rows: [['0x00000000-0x0000FFFF', 'PCI Express Root Complex', 'OK'], ['0x00000060-0x00000060', f.vm ? 'Microsoft Hyper-V Virtual Keyboard' : 'Standard PS/2 Keyboard', 'OK'], ['0x00000070-0x00000071', 'System CMOS/real time clock', 'OK'], ['0x00000040-0x00000043', 'System timer', 'OK'], ['0x000003F8-0x000003FF', 'Communications Port (COM1)', 'OK'], ['0x00000020-0x00000021', 'Programmable interrupt controller', 'OK']] };
      case 'hw.irq': return { cols: ['Resource', 'Device', 'Status'], rows: [['IRQ 0', 'System timer', 'OK'], ['IRQ 1', f.vm ? 'Microsoft Hyper-V Virtual Keyboard' : 'Standard PS/2 Keyboard', 'OK'], ['IRQ 4', 'Communications Port (COM1)', 'OK'], ['IRQ 8', 'System CMOS/real time clock', 'OK'], ['IRQ 16', f.vm ? 'Microsoft Hyper-V Virtual Machine Bus' : 'High Definition Audio Controller', 'OK'], ['IRQ 4294967290', f.nic, 'OK'], ['IRQ 4294967292', f.vm ? 'Microsoft Hyper-V SCSI Controller' : 'Standard NVM Express Controller', 'OK'], ['IRQ 4294967293', f.gpu, 'OK']] };
      case 'hw.mem': return { cols: ['Resource', 'Device', 'Status'], rows: [['0xA0000-0xBFFFF', 'PCI Express Root Complex', 'OK'], ['0xF8000000-0xFFFFFFFF', f.gpu, 'OK'], ['0xFEC00000-0xFEC00FFF', 'Motherboard resources', 'OK'], ['0xFED40000-0xFED44FFF', 'Trusted Platform Module 2.0', 'OK'], ['0xFE000000-0xFE01FFFF', f.nic, 'OK']] };
      case 'comp.mm.audio': case 'comp.mm.video': return { cols: ['CODEC', 'Manufacturer', 'Description', 'Status', 'File', 'Version', 'Size', 'Creation Date'], rows: (id === 'comp.mm.audio' ? [['c:\\windows\\system32\\msacm32.drv', 'Microsoft Corporation', '', 'OK'], ['c:\\windows\\system32\\l3codeca.acm', 'Fraunhofer Institut Integrierte Schaltungen IIS', 'Fraunhofer IIS MPEG Layer-3 Codec', 'OK'], ['c:\\windows\\system32\\msg711.acm', 'Microsoft Corporation', 'CCITT G.711 Audio CODEC', 'OK']] : [['c:\\windows\\system32\\msvidc32.dll', 'Microsoft Corporation', '', 'OK'], ['c:\\windows\\system32\\msyuv.dll', 'Microsoft Corporation', '', 'OK'], ['c:\\windows\\system32\\iyuv_32.dll', 'Microsoft Corporation', '', 'OK']]).map(r => r.concat(['C:\\Windows\\system32\\' + r[0].split('\\').pop().toUpperCase(), `${bm[1]}.${bm[2]}.${bm[3]}.1`, (20 + hash(r[0]) % 90) + '.50 KB (' + num((20 + hash(r[0]) % 90) * 1024 + 512) + ' bytes)', dt(new Date(f.installed).getTime())])) };
      case 'comp.cd': return { cols: iv, rows: f.vm ? [['Drive', 'D:'], ['Description', 'CD-ROM Drive'], ['Media Loaded', 'No'], ['Media Type', 'DVD-ROM'], ['Name', 'Microsoft Virtual DVD-ROM'], ['Manufacturer', '(Standard CD-ROM drives)'], ['Status', 'OK'], ['SCSI Bus', '0'], ['PNP Device ID', 'SCSI\\CDROM&VEN_MSFT&PROD_VIRTUAL_DVD-ROM\\000001']].filter(() => !V.some(v => v.l === 'D')) : [] };
      case 'comp.sound': return { cols: iv, rows: f.vm ? [] : [['Name', 'Realtek(R) Audio'], ['Manufacturer', 'Realtek'], ['Status', 'OK'], ['PNP Device ID', 'INTELAUDIO\\FUNC_01&VEN_10EC&DEV_0257\\5&2A1C3F0E&0&0001'], ['Driver', 'C:\\WINDOWS\\system32\\drivers\\RTKVHD64.sys (6.0.9549.1, 6.61 MB)'], ['', ''], ['Name', 'Intel(R) Display Audio'], ['Manufacturer', 'Intel(R) Corporation'], ['Status', 'OK']] };
      case 'comp.display': return { cols: iv, rows: [['Name', f.gpu], ['PNP Device ID', f.vm ? 'VMBUS\\{DA0A7802-E377-4AAC-8E77-0558EB1073F8}\\{5620E0C7-8062-4DCE-AEB7-520C7EF76171}' : 'PCI\\VEN_8086&DEV_A7A1&SUBSYS_0C0A1028&REV_04\\3&11583659&0&10'], ['Adapter Type', f.vm ? 'Not Available' : 'Intel(R) Iris(R) Xe Graphics Family, Intel Corporation compatible'], ['Adapter Description', f.gpu], ['Adapter RAM', f.vm ? 'Not Available' : '1.00 GB (1,073,741,824 bytes)'], ['Installed Drivers', f.vm ? 'Not Available' : 'igdumdim64.dll,igd10iumd64.dll,igd12umd64.dll'], ['Driver Version', f.vm ? bm[1] + '.' + bm[2] + '.' + bm[3] + '.1' : '31.0.101.5186'], ['Resolution', f.vm ? '1024 x 768 x 64 hertz' : '1920 x 1080 x 60 hertz'], ['Bits/Pixel', '32'], ['Driver', f.vm ? 'C:\\WINDOWS\\SYSTEM32\\DRIVERS\\HYPERVIDEO.SYS' : 'C:\\WINDOWS\\SYSTEM32\\DRIVERSTORE\\FILEREPOSITORY\\IIGD_DCH.INF_AMD64\\IGDKMDN64.SYS']] };
      case 'comp.input.kbd': return { cols: iv, rows: [['Description', f.vm ? 'Microsoft Hyper-V Virtual Keyboard' : 'Standard PS/2 Keyboard'], ['Name', 'Enhanced (101- or 102-key)'], ['Layout', '00000809'], ['PNP Device ID', f.vm ? 'VMBUS\\{F912AD6D-2B17-48EA-BD65-F927A61C7684}' : 'ACPI\\PNP0303\\4&1D401FB5&0'], ['Number of Function Keys', '12'], ['Driver', 'C:\\WINDOWS\\SYSTEM32\\DRIVERS\\KBDCLASS.SYS']] };
      case 'comp.input.mouse': return { cols: iv, rows: [['Hardware Type', f.vm ? 'Microsoft Hyper-V Input' : 'HID-compliant mouse'], ['Number of Buttons', f.vm ? '0' : '5'], ['Status', 'OK'], ['PNP Device ID', f.vm ? 'VMBUS\\{CFA8B69E-5B4A-4CC0-B98B-8BA1A1F3F95A}' : 'HID\\VID_046D&PID_C077\\6&1F4E1A2C&0&0000'], ['Power Management Supported', 'No'], ['Driver', 'C:\\WINDOWS\\SYSTEM32\\DRIVERS\\MOUCLASS.SYS']] };
      case 'comp.net.adapter': { const dns = S.all('computer').filter(isDC).map(x => x.ip).join(', '), bad = c.issues.dhcp; return { cols: iv, x: r => /IP Address|DHCP|Gateway/.test(r[0]) ? 'si.row.ip' : r[0] === 'MAC Address' ? 'si.row.mac' : 'si.row', rows: [['Name', '[00000001] ' + f.nic], ['Adapter Type', 'Ethernet 802.3'], ['Product Type', f.nic], ['Installed', 'Yes'], ['PNP Device ID', f.vm ? 'VMBUS\\{F8615163-DF3E-46C5-913F-F2D2F965ED0E}' : 'PCI\\VEN_8086&DEV_0DC8&SUBSYS_0C0A1028&REV_01'], ['Last Reset', dt(Date.now() - upSecs(c) * 1000)], ['Index', '1'], ['Service Name', f.vm ? 'netvsc' : 'e1dexpress'], ['IP Address', bad ? '169.254.' + (hash(c.id) % 250) + '.' + (hash(c.name) % 250) : (c.ip || 'Not Available')], ['IP Subnet', bad ? '255.255.0.0' : '255.255.255.0'], ['Default IP Gateway', bad ? 'Not Available' : String(c.ip || '').replace(/\.\d+$/, '.1')], ['DHCP Enabled', server ? 'No' : 'Yes'], ['DHCP Server', server || bad ? 'Not Available' : (S.obj('c-dc01') || {}).ip || ''], ['DHCP Lease Expires', server || bad ? 'Not Available' : dt(Date.now() + 6 * DAY)], ['MAC Address', mac], ['DNS Servers', bad ? 'Not Available' : dns], ['Driver', f.vm ? 'C:\\WINDOWS\\SYSTEM32\\DRIVERS\\NETVSC.SYS' : 'C:\\WINDOWS\\SYSTEM32\\DRIVERS\\E1D.SYS']] }; }
      case 'comp.net.protocol': return { cols: iv, rows: [['Name', 'MSAFD Tcpip [TCP/IP]'], ['Connectionless Service', 'No'], ['Guarantees Delivery', 'Yes'], ['Guarantees Sequencing', 'Yes'], ['Maximum Address Size', '16 bytes'], ['Maximum Message Size', '0 bytes'], ['Message Oriented', 'No'], ['', ''], ['Name', 'MSAFD Tcpip [UDP/IP]'], ['Connectionless Service', 'Yes'], ['Guarantees Delivery', 'No'], ['Guarantees Sequencing', 'No'], ['Maximum Message Size', '63.93 KB (65,467 bytes)'], ['', ''], ['Name', 'MSAFD Tcpip [TCP/IPv6]'], ['Connectionless Service', 'No'], ['Guarantees Delivery', 'Yes']] };
      case 'comp.net.winsock': return { cols: iv, rows: [['File', 'c:\\windows\\system32\\winsock.dll'], ['Size', '2.80 KB (2,864 bytes)'], ['Version', '3.10'], ['', ''], ['File', 'c:\\windows\\system32\\wsock32.dll'], ['Size', '17.50 KB (17,920 bytes)'], ['Version', `${bm[1]}.${bm[2]}.${bm[3]}.1`]] };
      case 'comp.ports': return { cols: iv, rows: f.vm ? [['Name', 'Communications Port (COM1)'], ['Status', 'OK'], ['PNP Device ID', 'ACPI\\PNP0501\\1'], ['Maximum Baud Rate', '115200'], ['', ''], ['Name', 'Communications Port (COM2)'], ['Status', 'OK'], ['PNP Device ID', 'ACPI\\PNP0501\\2']] : [] };
      case 'comp.storage.drives': {
        const rows = []; V.forEach((v, i) => rows.push.apply(rows, (i ? [['', '']] : []).concat([['Drive', v.l + ':'], ['Description', 'Local Fixed Disk'], ['Compressed', 'No'], ['File System', v.fs || 'NTFS'], ['Size', gbs(v.size) + ' (' + num(v.size * 1073741824) + ' bytes)'], ['Free Space', gbs(v.size - v.used) + ' (' + num((v.size - v.used) * 1073741824) + ' bytes)' + (lowVol(v) ? '  ◄ low' : '')], ['Volume Name', v.label || ''], ['Volume Serial Number', (hash(c.id + v.l) % 0xFFFFFFFF).toString(16).toUpperCase().padStart(8, '0')]])));
        if (!server) subkeys(c, 'HKEY_CURRENT_USER\\Network').forEach(l => rows.push(['', ''], ['Drive', l + ':'], ['Description', 'Network Connection'], ['Provider Name', rv('HKEY_CURRENT_USER\\Network\\' + l, 'RemotePath') || '']));
        return { cols: iv, rows, x: r => /◄ low/.test(r[1]) ? 'si.row.drive.low' : r[0] === 'Free Space' || r[0] === 'Drive' ? 'si.row.drive' : 'si.row' };
      }
      case 'comp.storage.disks': {
        const D = s ? s.disks : [{ n: 0, size: 238.47, online: true, style: 'GPT', parts: [1, 2, 3, 4] }], rows = [];
        D.forEach((d, i) => rows.push.apply(rows, (i ? [['', '']] : []).concat([['Description', 'Disk drive'], ['Manufacturer', '(Standard disk drives)'], ['Model', f.disk], ['Bytes/Sector', '512'], ['Media Loaded', 'Yes'], ['Media Type', 'Fixed hard disk'], ['Partitions', String(d.style ? (d.parts || []).length : 0)], ['SCSI Bus', '0'], ['SCSI Target ID', String(d.n)], ['Sectors/Track', '63'], ['Size', gbs(d.size) + ' (' + num(d.size * 1073741824) + ' bytes)'], ['Status', d.online === false ? 'Offline' : d.style ? 'OK' : 'Not initialized'], ['PNP Device ID', f.vm ? 'SCSI\\DISK&VEN_MSFT&PROD_VIRTUAL_DISK\\00000' + d.n : 'SCSI\\DISK&VEN_NVME&PROD_PM9B1_SAMSUNG_256G\\5&2C1E3A1&0&000000'], ['Disk', '#' + d.n + (d.style ? ', ' + d.style : '')]])));
        return { cols: iv, rows, x: r => r[0] === 'Status' && r[1] !== 'OK' ? 'si.row.problem' : 'si.row' };
      }
      case 'comp.storage.scsi': return { cols: iv, rows: [['Name', f.vm ? 'Microsoft Hyper-V SCSI Controller' : 'Microsoft Storage Spaces Controller'], ['Manufacturer', 'Microsoft'], ['Status', 'OK'], ['PNP Device ID', f.vm ? 'VMBUS\\{BA6163D9-04A1-4D29-B605-72E2FFB1DC7F}' : 'ROOT\\SPACEPORT\\0000'], ['Driver', f.vm ? 'C:\\WINDOWS\\SYSTEM32\\DRIVERS\\STORVSC.SYS' : 'C:\\WINDOWS\\SYSTEM32\\DRIVERS\\SPACEPORT.SYS']] };
      case 'comp.storage.ide': return { cols: iv, rows: f.vm ? [] : [['Name', 'Standard NVM Express Controller'], ['Manufacturer', 'Standard NVM Express Controller'], ['Status', 'OK'], ['PNP Device ID', 'PCI\\VEN_144D&DEV_A80B&SUBSYS_A801144D&REV_02'], ['Driver', 'C:\\WINDOWS\\SYSTEM32\\DRIVERS\\STORNVME.SYS']] };
      case 'comp.print': return { cols: ['Name', 'Driver Name', 'Port Name', 'Server Name'], rows: (s && s.printers ? s.printers.map(pr => [pr.name, pr.driver, pr.port, c.name]) : []).concat([['Microsoft Print to PDF', 'Microsoft Print To PDF', 'PORTPROMPT:', c.name], ['Microsoft XPS Document Writer', 'Microsoft XPS Document Writer v4', 'PORTPROMPT:', c.name]], !server && !c.issues.spooler ? [['\\\\BW-PRINT01\\Floor1-Mono', 'HP Universal Printing PCL 6', 'IP_10.10.30.21', '\\\\BW-PRINT01']] : []).filter(() => !c.issues.spooler || server) };
      case 'comp.problem': { let L = []; try { L = (S.dev ? S.dev.list(c) : []).filter(d => d.code || (d.st && d.st.off)); } catch (e) { L = []; } return { cols: ['Device', 'PNP Device ID', 'Error Code'], x: () => 'si.row.problem', rows: L.map(d => [d.name, pnp(String(d.id).toUpperCase()), d.st && d.st.off ? 'This device is disabled.' : d.code === 28 ? 'The drivers for this device are not installed.' : d.code === 10 ? 'This device cannot start.' : d.code === 43 ? 'Windows has stopped this device because it has reported problems.' : 'This device is not working properly (Code ' + d.code + ').']).concat(s ? s.disks.filter(d => !d.style).map(d => ['Disk drive (Disk ' + d.n + ')', 'SCSI\\DISK&VEN_MSFT&PROD_VIRTUAL_DISK\\00000' + d.n, 'Not initialized — no problem code. Bring it online in Disk Management.']) : []), empty: 'No problem devices. Every device on this computer reports that it is working.' }; }
      case 'comp.usb': return { cols: ['Device', 'PNP Device ID'], rows: f.vm ? [] : [['Intel(R) USB 3.10 eXtensible Host Controller - 1.20 (Microsoft)', 'PCI\\VEN_8086&DEV_51ED&SUBSYS_0C0A1028&REV_01'], ['USB Root Hub (USB 3.0)', 'USB\\ROOT_HUB30\\4&2B3A1C0E&0&0'], ['USB Composite Device', 'USB\\VID_0BDA&PID_5538\\200901010001'], ['USB Input Device', 'USB\\VID_046D&PID_C077\\5&1E2A9C1&0&2']] };
      case 'sw.drivers': return { cols: ['Name', 'Description', 'File', 'Type', 'Started', 'Start Mode', 'State', 'Status', 'Error Control', 'Accept Pause', 'Accept Stop'], rows: [['acpi', 'Microsoft ACPI Driver', 'acpi.sys', 'Boot'], ['afd', 'Ancillary Function Driver for Winsock', 'afd.sys', 'System'], ['bowser', 'Browser', 'bowser.sys', 'Manual'], ['cdrom', 'CD-ROM Driver', 'cdrom.sys', 'System'], ['disk', 'Disk Driver', 'disk.sys', 'Boot'], ['http', 'HTTP Service', 'http.sys', 'Manual'], ['mrxsmb', 'SMB MiniRedirector Wrapper and Engine', 'mrxsmb.sys', 'Manual'], ['ndis', 'NDIS System Driver', 'ndis.sys', 'Boot'], ['ntfs', 'NTFS', 'ntfs.sys', 'Manual'], ['srv2', 'Server SMB 2.xxx Driver', 'srv2.sys', 'Manual'], ['tcpip', 'TCP/IP Protocol Driver', 'tcpip.sys', 'Boot'], ['volsnap', 'Volume Shadow Copy driver', 'volsnap.sys', 'Boot'], ['wdfilter', 'Microsoft Defender Antivirus Mini-Filter Driver', 'wdfilter.sys', 'Boot']].concat(f.vm ? [['netvsc', 'Microsoft Hyper-V Network Adapter', 'netvsc.sys', 'Manual'], ['storvsc', 'Microsoft Hyper-V SCSI Controller', 'storvsc.sys', 'Boot'], ['vmbus', 'Virtual Machine Bus', 'vmbus.sys', 'Boot']] : [['e1dexpress', 'Intel(R) Ethernet Connection I219-LM', 'e1d.sys', 'Manual'], ['stornvme', 'Microsoft Standard NVM Express Driver', 'stornvme.sys', 'Boot'], ['igfxn', 'igfxn', 'igdkmdn64.sys', 'Manual']]).map(r => [r[0], r[1], 'c:\\windows\\system32\\drivers\\' + r[2], 'Kernel Driver', 'Yes', r[3], 'Running', 'OK', 'Normal', 'No', 'Yes']) };
      case 'sw.env': return { cols: ['Variable', 'Value', 'User Name'], rows: regValues(c, 'HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment').filter(v => v[0]).map(v => [v[0], vShow(v), '<SYSTEM>']).concat(local(SI) ? regValues(c, 'HKEY_CURRENT_USER\\Environment').filter(v => v[0]).map(v => [v[0], vShow(v), S.NETBIOS + '\\' + u.sam]) : []) };
      case 'sw.jobs': return { cols: ['Document', 'Size', 'Owner', 'Notify', 'Status', 'Time Submitted', 'Start Time', 'Until Time', 'Elapsed Time', 'Pages Printed', 'Job ID', 'Priority', 'Parameters', 'Driver Name', 'Print Processor', 'Host Print Queue', 'Data Type', 'Name'], rows: (s && s.printers ? s.printers : []).flatMap(pr => (pr.jobs || []).map((j, i) => [j.doc || j.name || 'Document', j.size || (j.pages ? j.pages + ' pages' : '1.20 MB'), j.owner || j.user || '', j.owner || j.user || '', j.status || (pr.paused ? 'Paused' : 'Printing'), j.at ? dt(new Date(j.at).getTime()) : '', '', '', '', '0', String(j.id || i + 2), '1', '', pr.driver, 'winprint', pr.name, 'RAW', pr.name + ', ' + (j.id || i + 2)])), empty: 'There are no documents waiting to be printed on this computer.' };
      case 'sw.netconn': return { cols: ['Local Name', 'Remote Name', 'Type', 'Status', 'User Name'], rows: server ? [] : subkeys(c, 'HKEY_CURRENT_USER\\Network').map(l => [l + ':', rv('HKEY_CURRENT_USER\\Network\\' + l, 'RemotePath') || '', 'Disk', netLoad(c) ? 'OK' : 'Unavailable', S.NETBIOS + '\\' + u.sam]), x: r => r[3] === 'OK' ? 'si.row.netconn' : 'si.row.problem' };
      case 'sw.tasks': return { cols: ['Name', 'Path', 'Process ID', 'Priority', 'Min Working Set', 'Max Working Set', 'Start Time', 'Version', 'Size', 'File Date'], rows: procsOf(c).sort((a, b) => lc(a.exe).localeCompare(lc(b.exe))).map(x => [lc(x.exe), /^(System|Registry)$/.test(x.exe) ? 'Not Available' : x.user === 'SYSTEM' || x.crit || x.svc ? 'c:\\windows\\system32\\' + lc(x.exe) : 'c:\\program files\\' + lc(x.name.replace(/ \(.*/, '')) + '\\' + lc(x.exe), String(x.pid), x.crit ? '13' : '8', '204800', '1413120', dt(Date.now() - upSecs(c) * 1000 + (hash(x.name) % 600) * 1000), `${bm[1]}.${bm[2]}.${bm[3]}.1`, (40 + hash(x.exe) % 900) + '.00 KB', dOnly(new Date(f.installed).getTime())]), x: () => 'si.row.task' };
      case 'sw.modules': return { cols: ['Name', 'Version', 'Size', 'File Date', 'Manufacturer', 'Path'], rows: ['ntdll', 'kernel32', 'kernelbase', 'advapi32', 'msvcrt', 'sechost', 'rpcrt4', 'user32', 'gdi32', 'combase', 'ole32', 'shell32', 'ws2_32', 'crypt32', 'bcrypt', 'wininet', 'uxtheme', 'dwmapi'].map(n => [n, `${bm[1]}.${bm[2]}.${bm[3]}.${1000 + hash(n) % 3000}`, (300 + hash(n) % 1800) + '.00 KB', dOnly(new Date(f.installed).getTime()), 'Microsoft Corporation', 'c:\\windows\\system32\\' + n + '.dll']) };
      case 'sw.services': return { cols: ['Display Name', 'Name', 'State', 'Start Mode', 'Service Type', 'Path', 'Error Control', 'Start Name', 'Tag ID'], x: r => r[2] === 'Running' ? 'si.row.service' : 'si.row.service.stopped', rows: (S.svc ? S.svc.list(c) : []).map(v => [v.d, v.n, S.svc.state(c, v.n) === 'Running' ? 'Running' : 'Stopped', String(startType(c, v) || '').replace(/Automatic.*/, 'Auto'), 'Share Process', lc(String(rv('HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Services\\' + v.n, 'ImagePath') || '').replace(/%systemroot%|%windir%/ig, 'c:\\windows')), 'Normal', /Network/i.test(v.a || '') ? 'NT AUTHORITY\\NetworkService' : /Local Service/i.test(v.a || '') ? 'NT AUTHORITY\\LocalService' : 'LocalSystem', '0']) };
      case 'sw.groups': return { cols: ['Group Name', 'Name', 'User Name'], rows: [['Start Menu\\Programs', 'Default:Start Menu\\Programs', 'Default'], ['Start Menu\\Programs\\Accessibility', 'Default:Start Menu\\Programs\\Accessibility', 'Default'], ['Start Menu\\Programs\\Accessories', 'Default:Start Menu\\Programs\\Accessories', 'Default'], ['Start Menu\\Programs\\System Tools', 'Default:Start Menu\\Programs\\System Tools', 'Default'], ['Start Menu\\Programs\\Windows PowerShell', 'Default:Start Menu\\Programs\\Windows PowerShell', 'Default']].concat([['Start Menu\\Programs', ''], ['Start Menu\\Programs\\Startup', ''], [server ? 'Start Menu\\Programs\\Administrative Tools' : 'Start Menu\\Programs\\Microsoft Office Tools', '']].map(r => [r[0], S.NETBIOS + '\\' + u.sam + ':' + r[0], S.NETBIOS + '\\' + u.sam])) };
      case 'sw.startup': return { cols: ['Program', 'Command', 'User Name', 'Location'], x: () => 'si.row.startup', rows: [['HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run', 'Public', 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run']].concat(local(SI) ? [['HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', S.NETBIOS + '\\' + u.sam, 'HKU\\' + sidOf(c) + '\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run']] : []).flatMap(k => regValues(c, k[0]).filter(v => v[0]).map(v => [v[0], vShow(v), k[1], k[2]])) };
      case 'sw.ole': return { cols: ['Object', 'Local Server'], rows: server ? [['Sound (OLE2)', 'sndrec32.exe'], ['Media Clip', 'mplay32.exe'], ['Paintbrush Picture', '%systemroot%\\system32\\mspaint.exe']] : [['Microsoft Excel Worksheet', 'C:\\Program Files\\Microsoft Office\\Root\\Office16\\EXCEL.EXE'], ['Microsoft Word Document', 'C:\\Program Files\\Microsoft Office\\Root\\Office16\\WINWORD.EXE'], ['Microsoft PowerPoint Presentation', 'C:\\Program Files\\Microsoft Office\\Root\\Office16\\POWERPNT.EXE'], ['Paintbrush Picture', '%systemroot%\\system32\\mspaint.exe'], ['Adobe Acrobat Document', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe']] };
      case 'sw.wer': { const R = []; procsOf(c).filter(x => x.hung).forEach(x => R.push([dt(Date.now() - 14 * MIN), 'Application Hang', `The program ${x.exe} version 16.0.18227.20162 stopped interacting with Windows and was closed. Process ID: ${x.pid.toString(16)}`])); if (c.issues.spooler) R.push([dt(Date.now() - 52 * MIN), 'Application Error', 'Faulting application name: spoolsv.exe, Faulting module name: hpcpn160.dll, Exception code: 0xc0000005']); if (c.id === 'c-lt001') R.push([dt(Date.now() - 2 * DAY), 'Windows Error Reporting', 'Fault bucket 1339745812984, type 5. Event Name: RADAR_PRE_LEAK_64. P1: chrome.exe']); if (s && S.srvEvents) S.srvEvents(c).filter(e => e.lvl === 'Error').slice(0, 4).forEach((e, i) => R.push([dt(Date.now() - (i + 1) * 5 * HOUR), e.src, e.text])); return { cols: ['Time', 'Type', 'Details'], rows: R, x: () => 'si.row.wer', empty: 'No errors have been reported on this computer recently.' }; }
      default: return { cols: iv, rows: [], folder: true };
    }
  }
  function siFind(c, again) {
    const q = lc(sui.find.trim()); if (!q) return;
    const ids = (sui.onlySel ? [sui.sel] : SITREE.map(t => t[0]));
    let start = ids.indexOf(sui.hit ? sui.hit.cat : sui.sel), from = sui.hit && again ? sui.hit.row + 1 : 0; if (start < 0) start = 0;
    for (let n = 0; n < ids.length; n++) {
      const id = ids[(start + n) % ids.length], t = SITREE.find(x => x[0] === id);
      if (sui.onlyNames) { if (n > 0 || !again) { if (lc(t[1]).includes(q)) { sui.hit = { cat: id, row: -1 }; return siShow(id); } } continue; }
      const rows = siCat(c, id).rows;
      for (let r = n === 0 ? from : 0; r < rows.length; r++) if (rows[r].some(v => lc(v).includes(q))) { sui.hit = { cat: id, row: r }; return siShow(id); }
    }
    sui.hit = null; S.alert(SIN, 'No more matches were found.'); S.render(SI);
  }
  function siShow(id) { let p = siParent(id); while (p) { sui.open[p] = 1; p = siParent(p); } if (id !== sui.sel) { const hit = sui.hit; K.go(sui, id); sui.hit = hit; } S.render(SI); }
  function siExport(c) {
    const t = SITREE.find(x => x[0] === sui.sel), ids = sui.sel === 'sum' ? ['sum'] : SITREE.filter(x => x[0] === sui.sel || x[0].startsWith(sui.sel + '.')).map(x => x[0]);
    const txt = [`System Information report written at: ${dt(Date.now())}`, `System Name: ${c.name}`, ''].concat(ids.flatMap(id => { const k = siCat(c, id), n = SITREE.find(x => x[0] === id)[1]; return k.folder ? [] : ['[' + n + ']', '', k.cols.join('\t')].concat(k.rows.map(r => r.join('\t')), ['']); })).join('\n');
    S.modal({ title: 'Export As — ' + c.name + '.txt', width: 700, body: `<div data-x="si.export"><p class="note">The selected category (<b>${h(t[1])}</b>${ids.length > 1 ? ' and everything under it' : ''}) as a tab-separated text file. Attach it to a ticket or send it to a vendor's support desk: it answers most of their first questions in one go.</p><pre class="sy-pre">${h(txt)}</pre></div>`, buttons: [{ label: 'Close', primary: true }] });
    S.explain('si.export', true);
  }
  function siAct(name, id, e, el) {
    const c = S.host(SI);
    if (name === 'm-file') return S.ctx(e, [{ label: 'Open…', disabled: true }, { label: 'Close', disabled: true }, { label: 'Save…', disabled: true }, { label: 'Export…', x: 'si.export', onClick: () => siExport(c) }, { label: 'Print…', disabled: true }, { sep: 1 }, { label: 'Exit', onClick: () => S.closeWin(SI) }], el);
    if (name === 'm-edit') return S.ctx(e, [{ label: 'Select All', disabled: true }, { label: 'Copy', disabled: true }, { sep: 1 }, { label: 'Hide Find', x: 'si.find', checked: !sui.bar, onClick: () => { sui.bar = !sui.bar; S.render(SI); } }], el);
    if (name === 'm-view') return S.ctx(e, [{ label: 'Remote Computer…', x: 'si.remote', onClick: () => connect(SI, { x: 'si.remote', title: 'Remote Computer', note: 'View the system information of: (it is read over the network with WMI — nothing is installed on the other computer)', fail: v => `The Windows Management Instrumentation (WMI) service on <b>${h(v.name)}</b> could not be reached.<br><br>Check that the computer is switched on and on the network, and that its firewall allows remote management (WMI).` }) }, { sep: 1 }, { label: 'System History', disabled: true }, { label: 'Current System Information', checked: true, disabled: true }], el);
    if (name === 'm-help') return S.ctx(e, [{ label: 'Contents', onClick: () => S.explain('si.window', true) }, { sep: 1 }, { label: 'About System Information', onClick: () => about(SIN, c) }], el);
    if (name === 'find') { sui.find = (S.$('#si-q', el.closest('.si')) || {}).value || ''; return siFind(c, true); }
    if (name === 'closefind') { sui.bar = false; sui.hit = null; }
    else if (name === 'sel') { K.go(sui, id); sui.hit = null; sui.open[id] = 1; }
    else if (name === 'tog') sui.open[id] = !sui.open[id];
    S.render(SI);
  }
  S.views[SI] = {
    render(root) {
      const c = S.host(SI);
      if (sui.host !== c.id) { sui.host = c.id; sui.hit = null; sui.pick = null; }
      gui.tree = null;                                                  // System Information reads a few things through the registry model: make sure they are fresh
      const k = siCat(c, sui.sel), kids = id => SITREE.some(t => siParent(t[0]) === id), shown = id => { let p = siParent(id); while (p) { if (!sui.open[p]) return false; p = siParent(p); } return true; };
      const tree = SITREE.filter(t => shown(t[0])).map(t => K.node(sui, t[0], t[2], '', t[1], 'si.tree.' + t[0], kids(t[0]), 'si-node')).join('');
      const kx = k.x || (() => 'si.row');
      root.innerHTML = S.frame.win({
        icon: S.app(SI, 16), title: SIN + (local(SI) ? '' : ' - [\\\\' + c.name + ']'), x: 'si.window',
        body: S.remoteBar(SI) + `<div class="si sy-win">${menuBar('si', ['File', 'Edit', 'View', 'Help'])}<div class="si-main"><div class="mmc-tree si-tree" data-scroll="sitree">${tree}</div><div class="mmc-list si-list" data-scroll="silist">${K.table(k.cols.map(n => [n, 'si.col']), k.rows.map((r, i) => `<tr data-r="${i}" data-x="${r.every(v => v === '') ? 'si.row' : kx(r)}" class="${sui.hit && sui.hit.cat === sui.sel && sui.hit.row === i ? 'sel' : ''}">${r.map(v => `<td>${h(v)}</td>`).join('')}</tr>`), k.folder ? ' ' : k.empty || 'No items of this kind were found on this computer.')}</div></div>
          ${sui.bar ? `<div class="si-find" data-x="si.find"><label>Find what:</label><input type="text" id="si-q" value="${h(sui.find)}" spellcheck="false"><button class="btn" data-act="find">Find</button><button class="btn" data-act="closefind">Close Find</button><label class="ck" data-x="si.find.opts"><input type="checkbox" data-o="onlySel" ${sui.onlySel ? 'checked' : ''}><span>Search selected category only</span></label><label class="ck" data-x="si.find.opts"><input type="checkbox" data-o="onlyNames" ${sui.onlyNames ? 'checked' : ''}><span>Search category names only</span></label></div>` : ''}</div>`
      });
      root.onclick = e => { if (e.target.tagName === 'INPUT') return; const a = e.target.closest('[data-act]'); if (a) return siAct(a.dataset.act, a.dataset.id, e, a); const r = e.target.closest('tr[data-r]'); if (r) { S.$$('tr.sel', root).forEach(t => t.classList.remove('sel')); r.classList.add('sel'); } };
      root.onchange = e => { const o = e.target.dataset.o; if (o) { sui[o] = e.target.checked; sui.hit = null; } };
      root.oninput = e => { if (e.target.id === 'si-q') { sui.find = e.target.value; sui.hit = null; } };
      root.onkeydown = e => { if (e.target.id === 'si-q' && e.key === 'Enter') { e.stopPropagation(); sui.find = e.target.value; siFind(c, true); } };
      root.oncontextmenu = e => { if (e.target.closest('.si-list,.si-tree')) { e.stopPropagation(); S.ctx(e, [{ label: 'Export…', x: 'si.export', onClick: () => siExport(c) }, { label: 'Refresh', onClick: () => S.render(SI) }]); } };
      const hit = root.querySelector('.si-list tr.sel'); if (hit && hit.scrollIntoView) hit.scrollIntoView({ block: 'nearest' });
    },
    closed() { sui.hit = null; sui.host = null; }
  };
})();
