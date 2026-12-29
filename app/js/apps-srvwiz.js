// =============================================================================
// apps-srvwiz.js — the wizards Server Manager starts.
//
//   Sim.srvWizard(console, 'add' | 'remove', server)   Add / Remove Roles and Features Wizard
//   Sim.smNewShare(server, volume, console)            New Share Wizard
//   Sim.smNewVolume(server, diskNumber, console)       New Volume Wizard
//   Sim.smPostDeploy(server, 'dhcp' | 'adds')          the "post-deployment configuration" a new role asks for
//
// Each wizard has the real pages in the real order. What it finally changes goes
// through Sim.srvAct (server-core.js), so every other tool sees the result.
// =============================================================================
(function () {
  const S = Sim, h = S.h, K = S.SRV, kit = S.smKit, dom = S.DOMAIN;
  const stop = kit.stop;

  // ---------------------------------------------------------------------------
  // A wizard window: the step list on the left, one page at a time on the right.
  // o.pages() returns the pages (it is asked again after every change, because the
  // steps depend on what you tick). The last page shows the result; the one before
  // it is the confirmation, where the "Install"/"Create" button comes alive.
  // page = { label, title, x, html(), wire(m, redraw), ok() -> true | 'error text' | false (the page dealt with it) }
  // ---------------------------------------------------------------------------
  function wizard(o) {
    let i = 0, busy = false, finished = false;
    const m = S.modal({
      title: o.title, width: o.width || 840, cls: 'sm-wiz', body: '', buttons: [
        { label: '< Previous', onClick: () => { if (i > 0 && !busy && !finished) { i--; draw(); } return false; } },
        { label: 'Next >', onClick: () => { next(); return false; } },
        { label: o.finish || 'Install', primary: true, onClick: () => { run(); return false; } },
        { label: 'Cancel', onClick: () => !busy }]
    });
    const btn = () => m.$$('.modal-foot button');
    function draw() {
      const ps = o.pages(); i = Math.min(i, ps.length - 1);
      const p = ps[i];
      m.body.innerHTML = `<div class="wz"><div class="wz-head"><h2>${h(p.title || p.label)}</h2>${o.dest ? `<div class="wz-dest">DESTINATION SERVER<br><b>${h(o.dest())}</b></div>` : ''}</div>
        <div class="wz-main"><ol class="wz-steps">${ps.map((q, k) => `<li class="${k === i ? 'on' : ''} ${q.sub ? 'sub' : ''}" data-x="${q.x}">${h(q.label)}</li>`).join('')}</ol><div class="wz-page" data-x="${p.x}">${p.html()}</div></div></div>`;
      if (p.wire) p.wire(m, draw);
      const b = btn(), last = ps.length - 1;
      b[0].disabled = i === 0 || busy || finished; b[1].disabled = i >= last - 1 || busy; b[2].disabled = i !== last - 1 || busy; b[3].textContent = i === last && !busy ? 'Close' : 'Cancel'; b[3].disabled = busy;
    }
    function next() {
      const ps = o.pages(), p = ps[i]; if (i >= ps.length - 2 || busy) return;
      const r = p.ok ? p.ok() : true;
      if (r === true) { i++; draw(); } else if (typeof r === 'string') stop(o.title, r);
    }
    function run() {
      const ps = o.pages(); if (i !== ps.length - 2 || busy) return;
      i = ps.length - 1; busy = true; draw();
      o.run(m, ok => { busy = false; finished = ok !== false; const b = btn(); b[3].textContent = 'Close'; b[3].disabled = false; b[0].disabled = finished; if (!finished) { b[0].onclick = () => { i = ps.length - 2; draw(); }; } });
    }
    m.next = next; m.redraw = draw;
    draw();
    return m;
  }
  // A progress bar that fills, then calls done().
  function progress(m, text, done) {
    const bar = m.$('#wz-bar'), lab = m.$('#wz-lab'); let n = 0;
    const t = setInterval(() => {
      if (!document.body.contains(bar)) return clearInterval(t);
      n += 7 + Math.random() * 9; bar.style.width = Math.min(100, n) + '%'; if (lab) lab.textContent = n >= 100 ? '' : text + ' ' + Math.round(n) + '%';
      if (n >= 100) { clearInterval(t); done(); }
    }, 170);
  }
  const resultPage = (label, x, text) => ({ label, title: label === 'Results' ? 'Installation progress' : label, x, html: () => `<p>${text}</p><div class="wz-prog"><i id="wz-bar"></i></div><p id="wz-lab"></p><div id="wz-res"></div>` });
  const table = (cols, rows, empty) => kit.grid(cols, rows, empty);

  // ===========================================================================
  // 1. ADD / REMOVE ROLES AND FEATURES
  // ===========================================================================
  // What each role's own page says before you install it.
  const INFO = {
    'AD-Domain-Services': ['Active Directory Domain Services', ['To help ensure that users can still log on to the network in the case of a server outage, install a minimum of two domain controllers for a domain.', 'AD DS requires a DNS server to be installed on the network. If you do not have a DNS server installed, you will be prompted to install the DNS Server role on this machine.', 'Installing the role only copies the files. Afterwards you must <b>promote</b> the server to a domain controller (the flag at the top of Server Manager).']],
    DHCP: ['DHCP Server', ['You should configure at least one static IP address on this computer.', 'Before you install DHCP Server, you should plan your subnets, scopes and exclusions. Store the plan in a safe place for later reference.', 'After installation the server must be <b>authorized</b> in Active Directory before it may hand out addresses.']],
    DNS: ['DNS Server', ['DNS server integration with Active Directory Domain Services automatically replicates DNS data along with other directory data, making it easier to manage DNS.', 'Active Directory Domain Services requires a DNS server to be installed on the network.']],
    'Web-Server': ['Web Server Role (IIS)', ['Web servers are computers that let you share information over the Internet, or through intranets and extranets.', 'The default installation includes only the role services needed to serve static content. Add more (ASP.NET, authentication methods) on the next page only when the application needs them: everything installed must be patched.', 'Using Windows System Resource Manager (WSRM) can help ensure equitable servicing of Web server traffic.']],
    'Print-Services': ['Print and Document Services', ['Windows Server 2022 can host type 3 and type 4 printer drivers. Prefer type 4 where the manufacturer offers one.', 'After you install this role, use the Print Management console to add printers and to deploy them to users or computers with Group Policy.']],
    'Remote-Desktop-Services': ['Remote Desktop Services', ['Remote Desktop Services lets users run programs or a full desktop on this server. It needs Remote Desktop Licensing (client access licences) — the two administrative sessions every server has do not.']],
    UpdateServices: ['Windows Server Update Services', ['At least one WSUS server in the network must be able to download updates from Microsoft Update.', 'WSUS server-to-WSUS server and client communication should use Secure Sockets Layer (SSL).', 'Plan 40 GB or more for the update store.']],
    NPAS: ['Network Policy and Access Services', ['Network Policy Server (NPS) lets you create and enforce organization-wide network access policies for connection request authentication and authorization (RADIUS for Wi-Fi and VPN).']],
    'AD-Certificate': ['Active Directory Certificate Services', ['The name and domain settings of this computer cannot be changed after a certification authority (CA) has been installed.', 'Plan the CA hierarchy before you install: a root CA is normally kept offline.']],
    'Hyper-V': ['Hyper-V', ['Before you install this role, you should identify which network connections on this server you want to use for setting up virtual switches.']]
  };
  S.srvWizard = function (con, mode, server) {
    const add = mode !== 'remove';
    const W = { s: server || (S.isServer(con) ? con : kit.pool(con)[0]), sel: new Set(), open: { 'FileAndStorage-Services': 1 }, desc: null, source: '', auto: false, type: 'role' };
    const st = () => S.srv(W.s.id);
    const servers = () => kit.pool(con).map(s => kit.facts(s, con));
    const title = add ? 'Add Roles and Features Wizard' : 'Remove Roles and Features Wizard';

    function choose(n) {
      const e = K.FLAT[n];
      if (add) {
        if (W.sel.has(n)) { W.sel.delete(n); (function drop(x) { x.kids.forEach(k => { W.sel.delete(k.n); drop(k); }); })(e); return true; }
        if (e.novm) return stop(title, '<b>Validation Results</b><br><br>Hyper-V cannot be installed: The processor does not have required virtualization capabilities.<br><br>(This server is itself a virtual machine. Hyper-V belongs on the physical host.)');
        const need = K.missing(W.s, n).filter(x => !W.sel.has(x)), extra = (K.NEEDS[n] || []).filter(x => need.includes(x));
        const take = () => { need.concat(n).forEach(x => W.sel.add(x)); W.open[n] = 1; };
        if (!extra.length) { take(); return true; }
        S.modal({
          title, width: 460, body: `<div class="wz-need" data-x="sm.wiz.needs"><h4>Add features that are required for ${h(e.d)}?</h4><p>The following tools are required to manage this feature, but do not have to be installed on the same server.</p><ul>${extra.map(x => `<li>${'&nbsp;'.repeat(2 * depth(x))}${h(K.name(x))}</li>`).join('')}</ul><label class="ck"><input type="checkbox" checked disabled><span>Include management tools (if applicable)</span></label></div>`,
          buttons: [{ label: 'Add Features', primary: true, onClick: () => { take(); setTimeout(() => wz.redraw(), 0); } }, { label: 'Cancel' }]
        });
        return false;
      }
      // remove mode: W.sel holds what will be REMOVED
      if (W.sel.has(n)) { W.sel.delete(n); return true; }
      if (e.always) return false;
      if (n === 'AD-Domain-Services') return stop(title, '<b>Validation Results</b><br><br>The validation process found problems on the server from which you want to remove features. The selected features cannot be removed from the selected server.<br><br><gl-i class=stop></gl-i> The Active Directory domain controller needs to be demoted before the AD DS role can be removed.');
      const dep = K.dependents(W.s, n).filter(x => !W.sel.has(x));
      const take = () => { dep.concat(n).forEach(x => W.sel.add(x)); };
      if (!dep.length) { take(); return true; }
      S.modal({ title, width: 460, body: `<div class="wz-need" data-x="sm.wiz.needs"><h4>Remove features that require ${h(e.d)}?</h4><p>You cannot remove ${h(e.d)} unless the following role services or features are also removed.</p><ul>${dep.map(x => `<li>${h(K.name(x))}</li>`).join('')}</ul></div>`, buttons: [{ label: 'Remove Features', primary: true, onClick: () => { take(); setTimeout(() => wz.redraw(), 0); } }, { label: 'Cancel' }] });
      return false;
    }
    const depth = n => { let d = 0, e = K.FLAT[n]; while (e && e.up) { d++; e = K.FLAT[e.up]; } return d; };
    const count = e => { let a = 0, b = 0; (function w(x) { x.kids.forEach(k => { b++; if (st().inst[k.n]) a++; w(k); }); })(e); return [a, b]; };
    function tree(list, d) {
      return list.map(e => {
        const inst = !!st().inst[e.n], on = add ? inst || W.sel.has(e.n) : inst && !W.sel.has(e.n), [a, b] = count(e);
        const lock = add ? inst : !inst || e.always;
        const note = add ? (inst ? (b && a < b ? ` (${a} of ${b} installed)` : ' (Installed)') : '') : (inst ? '' : ' (Not installed)');
        return `<div class="wz-node ${W.desc === e.n ? 'sel' : ''} ${!add && !inst ? 'dim' : ''}" style="padding-left:${4 + d * 18}px" data-n="${e.n}" data-x="${kit.roleX(e.n)}"><span class="wz-tw" data-tog="${e.kids.length ? e.n : ''}">${e.kids.length ? (W.open[e.n] ? '◢' : '▷') : ''}</span><input type="checkbox" data-pick="${e.n}" ${on ? 'checked' : ''} ${lock ? 'disabled' : ''}><span class="wz-nl">${h(e.d)}${note}</span></div>${e.kids.length && W.open[e.n] ? tree(e.kids, d + 1) : ''}`;
      }).join('');
    }
    const descOf = n => { const e = K.FLAT[n]; let x = e; while (x && !x.desc && x.up) x = K.FLAT[x.up]; return e ? `<b>Description</b><p>${h((e.desc || (x && x.desc) || '').replace(/<[^>]+>/g, ''))}</p>${e.r ? '<p><gl-i class=warn></gl-i> Needs a restart.</p>' : ''}<p class="wz-ps">PowerShell name: <code>${h(e.n)}</code></p>` : '<b>Description</b><p>Select an item to read what it is for.</p>'; };
    const treePage = (label, tit, x, list, intro) => ({
      label, title: tit, x, html: () => `<p>${intro}</p><div class="wz-split"><div class="wz-tree" data-scroll="wz${label}"><b>${label === 'Features' ? 'Features' : label === 'Role Services' ? 'Role services' : 'Roles'}</b>${tree(list, 0)}</div><div class="wz-desc">${descOf(W.desc)}</div></div>`,
      wire(m, redraw) {
        const box = m.$('.wz-tree'), keep = () => box.scrollTop;
        m.$$('[data-pick]').forEach(cb => cb.onclick = ev => { const top = keep(); W.desc = cb.dataset.pick; const r = choose(cb.dataset.pick); if (r === false) ev.preventDefault(); redraw(); const nb = m.$('.wz-tree'); if (nb) nb.scrollTop = top; });
        m.$$('.wz-node').forEach(el => el.onclick = ev => { if (ev.target.tagName === 'INPUT') return; const top = keep(), tg = ev.target.dataset.tog; if (tg) W.open[tg] = !W.open[tg]; W.desc = el.dataset.n; redraw(); const nb = m.$('.wz-tree'); if (nb) nb.scrollTop = top; });
      }
    });
    function pages() {
      const p = [];
      p.push({ label: 'Before You Begin', title: 'Before you begin', x: 'sm.wiz.before', html: () => add ? `<p>This wizard helps you install roles, role services, or features. You determine which roles, role services, or features to install based on the computing needs of your organization, such as sharing documents, or hosting a website.</p><p>To remove roles, role services, or features:<br><a class="off">Start the Remove Roles and Features Wizard</a></p><p>Before you continue, verify that the following tasks have been completed:</p><ul><li>The Administrator account has a strong password</li><li>Network settings, such as static IP addresses, are configured</li><li>The most current security updates from Windows Update are installed</li></ul><p>If you must verify that any of the preceding prerequisites have been completed, close the wizard, complete the steps, and then run the wizard again.</p><label class="ck"><input type="checkbox"><span>Skip this page by default</span></label>` : `<p>This wizard helps you remove roles, role services, or features. You determine which roles, role services, or features to remove based on the changing computing needs of your organization.</p><p>Before you continue, verify that:</p><ul><li>Nobody still depends on what you are about to remove</li><li>You have a current backup of the server</li><li>A restart of the server is acceptable (most removals need one)</li></ul>` });
      if (add) p.push({ label: 'Installation Type', title: 'Select installation type', x: 'sm.wiz.type', html: () => `<p>Select the installation type. You can install roles and features on a running physical computer or virtual machine, or on an offline virtual hard disk (VHD).</p><label class="ck"><input type="radio" name="wz-type" value="role" ${W.type === 'role' ? 'checked' : ''}><span><b>Role-based or feature-based installation</b><br>Configure a single server by adding roles, role services, and features.</span></label><label class="ck"><input type="radio" name="wz-type" value="rds" ${W.type === 'rds' ? 'checked' : ''}><span><b>Remote Desktop Services installation</b><br>Install required role services for Virtual Desktop Infrastructure (VDI) to create a virtual machine-based or session-based desktop deployment.</span></label>`, wire: m => m.$$('[name=wz-type]').forEach(r => r.onchange = () => { W.type = r.value; }), ok: () => W.type === 'role' || 'A Remote Desktop Services deployment needs several servers and licences and is not part of this simulator. Choose <b>Role-based or feature-based installation</b>.' });
      p.push({ label: 'Server Selection', title: add ? 'Select destination server' : 'Select destination server', x: 'sm.wiz.server', html: () => `<p>Select a server or a virtual hard disk ${add ? 'on which to install' : 'from which to remove'} roles and features.</p><label class="ck"><input type="radio" checked><span>Select a server from the server pool</span></label><label class="ck"><input type="radio" disabled><span>Select a virtual hard disk</span></label><b>Server Pool</b>${table(['Name', 'IP Address', 'Operating System'], servers().map(f => `<tr data-sid="${f.s.id}" class="${f.s.id === W.s.id ? 'sel' : ''} ${f.up ? '' : 'off'}"><td>${h(f.s.name)}.${h(dom)}</td><td>${h(f.s.ip)}</td><td>${h('Microsoft ' + f.s.os)}${f.up ? '' : ' — not reachable'}</td></tr>`))}<p>${servers().length} Computer(s) found</p><p class="wz-ps">This page shows servers that have been added by using the Add Servers command in Server Manager. Offline servers and newly-added servers from which data collection is still incomplete are not shown.</p>`, wire: (m, redraw) => m.$$('tr[data-sid]').forEach(tr => tr.onclick = () => { if (tr.classList.contains('off')) return; if (tr.dataset.sid !== W.s.id) { W.s = S.obj(tr.dataset.sid); W.sel.clear(); } redraw(); }), ok: () => !!W.s });
      p.push(treePage('Server Roles', add ? 'Select server roles' : 'Remove server roles', 'sm.wiz.roles', K.ROLES, add ? 'Select one or more roles to install on the selected server.' : 'To remove one or more installed roles from the selected server, clear their check boxes.'));
      p.push(treePage('Features', add ? 'Select features' : 'Remove features', 'sm.wiz.features', K.FEATS, add ? 'Select one or more features to install on the selected server.' : 'To remove one or more installed features from the selected server, clear their check boxes.'));
      if (add) K.ROLES.filter(r => W.sel.has(r.n) && INFO[r.n]).forEach(r => {
        p.push({ label: kit.SHORT[r.n] || r.d, title: INFO[r.n][0], x: 'sm.wiz.roleinfo', html: () => `<p>${h(r.desc)}</p><b>Things to note:</b><ul>${INFO[r.n][1].map(t => `<li>${t}</li>`).join('')}</ul>` });
        if (r.kids.length) p.push(Object.assign(treePage('Role Services', 'Select role services', 'sm.wiz.rolesvc', r.kids, `Select the role services to install for ${h(r.d)}.`), { sub: true }));
      });
      const picked = K.ROLES.concat(K.FEATS).reduce(function flat(out, e) { if (W.sel.has(e.n)) out.push(e); e.kids.reduce(flat, out); return out; }, []);
      const src = add && picked.some(e => e.src || (K.FLAT[e.up] || {}).src);
      p.push({
        label: 'Confirmation', title: add ? 'Confirm installation selections' : 'Confirm removal selections', x: 'sm.wiz.confirm',
        html: () => `<p>To ${add ? 'install' : 'remove'} the following roles, role services, or features ${add ? 'on' : 'from'} selected server, click ${add ? 'Install' : 'Remove'}.</p><label class="ck" data-x="sm.wiz.restart"><input type="checkbox" id="wz-auto" ${W.auto ? 'checked' : ''}><span>Restart the destination server automatically if required</span></label>${add ? '<p>Optional features (such as administration tools) might be displayed on this page because they have been selected automatically. If you do not want to install these optional features, click Previous to clear their check boxes.</p>' : ''}
          <div class="wz-list">${picked.length ? picked.map(e => `<div style="padding-left:${depth(e.n) * 16}px">${h(e.d)}</div>`).join('') : '<i>Nothing is selected. Go back and tick at least one item.</i>'}</div>
          ${src ? `<p class="wz-warn" data-x="sm.wiz.source"><gl-i class=warn></gl-i> Do you need to specify an alternate source path? One or more installation selections are missing source files on the destination server. The server will try to get missing source files from Windows Update, or from a location that is specified by Group Policy.${W.source ? '<br>Alternate source path: <code>' + h(W.source) + '</code>' : ''}</p>` : ''}
          <p><a class="off">Export configuration settings</a><br>${add ? '<a id="wz-src" data-x="sm.wiz.source">Specify an alternate source path</a>' : ''}</p>`,
        wire(m, redraw) {
          m.$('#wz-auto').onchange = e => { if (e.target.checked) S.confirm(title, 'If a restart is required, this server restarts automatically, without additional notifications. Do you want to allow automatic restarts?', () => { W.auto = true; }); else W.auto = false; };
          const a = m.$('#wz-src'); if (a) a.onclick = () => { const d = S.modal({ title: 'Specify Alternate Source Path', width: 520, body: `<div class="frm" data-x="sm.wiz.source"><p>Some servers might not have all source files available for all roles, role services, and features. Specify a path to the <b>\\Sources\\SxS</b> folder of the installation media, or to a Windows image file.</p><label>Path:<input type="text" id="src-path" value="${h(W.source)}" placeholder="e.g. D:\\Sources\\SxS  or  \\\\BW-FS01\\IT$\\Sources\\SxS"></label></div>`, buttons: [{ label: 'OK', primary: true, onClick: () => { W.source = d.$('#src-path').value.trim(); setTimeout(redraw, 0); } }, { label: 'Cancel' }] }); };
          if (!picked.length) setTimeout(() => { const b = m.$$('.modal-foot button'); if (b[2]) b[2].disabled = true; }, 0);
        }
      });
      p.push(resultPage('Results', 'sm.wiz.results', `View ${add ? 'installation' : 'removal'} progress`));
      return p;
    }
    const wz = wizard({
      title, pages, finish: add ? 'Install' : 'Remove', dest: () => W.s.name + '.' + dom,
      run(m, done) {
        const names = K.ROLES.concat(K.FEATS).reduce(function flat(out, e) { if (W.sel.has(e.n)) out.push(e.n); e.kids.reduce(flat, out); return out; }, []), s = W.s, needSrc = add && names.some(n => K.FLAT[n].src || (K.FLAT[K.FLAT[n].up] || {}).src);
        progress(m, add ? 'Feature installation' : 'Feature removal', () => {
          const res = m.$('#wz-res');
          if (needSrc && !W.source) { res.innerHTML = `<p class="wz-err"><gl-i class=stop></gl-i> <b>Installation of one or more roles, role services, or features failed.</b><br>The source files could not be found. Use the "Specify an alternate source path" option to specify a valid location of the source files that are required to restore the feature. Error: 0x800f081f</p><p>Click <b>Previous</b>, choose <i>Specify an alternate source path</i> on the Confirmation page, and install again.</p>`; S.did('.NET Framework 3.5 could not be installed', '<p>The files for <b>.NET Framework 3.5</b> are not kept on the server\'s disk (to save space and patching). The wizard needs to be told where they are: the <code>\\Sources\\SxS</code> folder of the Windows Server installation media.</p><p>This error (0x800F081F) is one of the best-known in Windows Server administration.</p>'); return done(false); }
          const r = add ? S.srvAct.install(s, names) : S.srvAct.remove(s, names);
          if (r) { res.innerHTML = `<p class="wz-err"><gl-i class=stop></gl-i> ${h(r)}</p>`; return done(false); }
          const stt = S.srv(s.id), post = [];
          if (add) { if (names.includes('DHCP')) { stt.pending.push('dhcp'); post.push(['dhcp', 'Complete DHCP configuration']); } if (names.includes('AD-Domain-Services')) { stt.pending.push('adds'); post.push(['adds', 'Promote this server to a domain controller']); } S.save(); }
          const restart = S.pcx(s.id).restart;
          res.innerHTML = `<p class="wz-ok">${restart ? '<gl-i class=warn></gl-i> <b>A restart is pending on ' + h(s.name) + '.' + h(dom) + '.</b> ' + (add ? 'Installation' : 'Removal') + ' finishes after the restart.' : 'ⓘ <b>' + (add ? 'Installation' : 'Removal') + ' succeeded on ' + h(s.name) + '.' + h(dom) + '.</b>'}</p><div class="wz-list">${names.map(n => `<div style="padding-left:${depth(n) * 16}px">${h(K.name(n))}</div>`).join('')}</div>${post.map(q => `<p><gl-i class=warn></gl-i> Configuration required. <a data-post="${q[0]}" data-x="sm.post.${q[0]}">${q[1]}</a></p>`).join('')}<p class="wz-ps">You can close this wizard without interrupting running tasks. View task progress or open this page again by clicking Notifications (the flag) in the command bar.</p>`;
          m.$$('[data-post]').forEach(a => a.onclick = () => { m.close(); S.smPostDeploy(s, a.dataset.post); });
          if (restart && W.auto) { S.srvAct.restart(s); if (S.rdpSession() && S.rdpSession().id === s.id) { m.close(); kit.rdEnd('restart'); } }
          done(true);
        });
      }
    });
    return wz;
  };

  // ===========================================================================
  // 2. NEW SHARE WIZARD
  // ===========================================================================
  const PROFILES = [['SMB Share - Quick', 'This basic profile represents the fastest way to create an SMB file share, typically used to share files with Windows-based computers. Suitable for general file sharing. Advanced options can be configured later by using the Properties dialog.'], ['SMB Share - Advanced', 'This advanced profile offers additional options to configure a SMB file share: set the folder owners for access-denied assistance, configure default classification of data, enable quotas. Requires File Server Resource Manager.'], ['SMB Share - Applications', 'This profile creates an SMB file share with settings appropriate for Hyper-V, certain databases, and other server applications.'], ['NFS Share - Quick', 'This basic profile represents the fastest way to create an NFS file share, typically used to share files with UNIX-based computers. Requires Server for NFS.'], ['NFS Share - Advanced', 'This advanced profile offers additional options to configure a NFS file share. Requires Server for NFS and File Server Resource Manager.']];
  S.smNewShare = function (server, vol, con) {
    con = con || kit.host();
    const fileServers = () => kit.pool(con).filter(s => !kit.facts(s, con).bad && S.srvHas(s, 'FS-FileServer'));
    if (!fileServers().length) return stop('New Share Wizard', 'No server in the pool has the <b>File Server</b> role service installed.');
    const N = { s: server && S.srvHas(server, 'FS-FileServer') ? server : fileServers()[0], profile: 0, vol: vol || null, custom: '', useCustom: false, name: '', desc: '', abe: false, cache: true, enc: false, acl: [], inherit: true };
    const st = () => S.srv(N.s.id), dataVol = () => Object.keys(st().vols).sort().find(l => !st().vols[l].boot) || 'C';
    if (!N.vol || !st().vols[N.vol]) N.vol = dataVol();
    const path = () => N.useCustom ? N.custom.trim() : `${N.vol}:\\Shares\\${N.name || '<share name>'}`;
    const lv = { R: 'Read', M: 'Modify', F: 'Full Control' };
    const groups = () => S.all('group').filter(g => g.parent === 'bw-groups' || g.id === 'g-all' || g.id === 'g-da').sort((a, b) => a.name.localeCompare(b.name));
    const permRows = () => [['BUILTIN\\Administrators', 'Full Control'], ['NT AUTHORITY\\SYSTEM', 'Full Control'], ['CREATOR OWNER', 'Full Control (subfolders and files only)']].concat(N.inherit ? [['BUILTIN\\Users', 'Read & execute (inherited)']] : []).map(r => `<tr><td>Allow</td><td>${r[0]}</td><td>${r[1]}</td><td>This folder, subfolders, and files</td></tr>`).concat(N.acl.map((a, i) => `<tr><td>Allow</td><td>${h(K.who(a[0]))}</td><td>${lv[a[1]]}</td><td>This folder, subfolders, and files <a data-rm="${i}">remove</a></td></tr>`));
    wizard({
      title: 'New Share Wizard', finish: 'Create', dest: null,
      pages: () => [
        { label: 'Select Profile', title: 'Select the profile for this share', x: 'sm.share.profile', html: () => `<div class="wz-split"><div class="wz-tree"><b>File share profile:</b>${PROFILES.map((p, i) => `<div class="wz-node ${N.profile === i ? 'sel' : ''}" data-p="${i}">${p[0]}</div>`).join('')}</div><div class="wz-desc"><b>Description:</b><p>${PROFILES[N.profile][1]}</p></div></div>`, wire: (m, redraw) => m.$$('[data-p]').forEach(el => el.onclick = () => { N.profile = +el.dataset.p; redraw(); }), ok: () => N.profile === 0 || N.profile === 2 ? true : N.profile === 1 ? (S.srvHas(N.s, 'FS-Resource-Manager') ? true : 'The SMB Share - Advanced profile needs <b>File Server Resource Manager</b>, which is not installed on ' + h(N.s.name) + '.') : 'The NFS profiles need the role service <b>Server for NFS</b>, which is not installed. (NFS is for UNIX and Linux clients; Windows PCs use SMB.)' },
        { label: 'Share Location', title: 'Select the server and path for this share', x: 'sm.share.location', html: () => `<b>Server:</b>${table(['Server Name', 'Status', 'Cluster Role', 'Owner Node'], fileServers().map(s => `<tr data-sid="${s.id}" class="${s.id === N.s.id ? 'sel' : ''}"><td>${h(s.name)}</td><td>Online</td><td>Not Clustered</td><td></td></tr>`))}<b>Share location:</b><label class="ck"><input type="radio" name="sl" value="v" ${N.useCustom ? '' : 'checked'}><span>Select by volume:</span></label>${table(['Volume', 'Free Space', 'Capacity', 'File System'], Object.keys(st().vols).sort().map(l => `<tr data-vol="${l}" class="${!N.useCustom && l === N.vol ? 'sel' : ''}"><td>${l}:</td><td>${K.gb(K.free(st().vols[l]))}</td><td>${K.gb(st().vols[l].size)}</td><td>${st().vols[l].fs}</td></tr>`))}<p class="wz-ps">The location of the file share will be a new folder in the \\Shares directory on the selected volume.</p><label class="ck"><input type="radio" name="sl" value="c" ${N.useCustom ? 'checked' : ''}><span>Type a custom path:</span></label><input type="text" id="sl-path" value="${h(N.custom)}" placeholder="e.g. D:\\Projects" ${N.useCustom ? '' : 'disabled'}>`, wire(m, redraw) { m.$$('tr[data-sid]').forEach(tr => tr.onclick = () => { N.s = S.obj(tr.dataset.sid); N.vol = dataVol(); redraw(); }); m.$$('tr[data-vol]').forEach(tr => tr.onclick = () => { N.vol = tr.dataset.vol; N.useCustom = false; redraw(); }); m.$$('[name=sl]').forEach(r => r.onchange = () => { N.useCustom = r.value === 'c'; redraw(); }); m.$('#sl-path').oninput = e => { N.custom = e.target.value; }; }, ok: () => !N.useCustom || (/^[A-Za-z]:\\/.test(N.custom.trim()) && st().vols[N.custom.trim()[0].toUpperCase()]) ? true : 'Type a full local path on one of the server\'s volumes, for example <b>D:\\Projects</b>.' },
        { label: 'Share Name', title: 'Specify share name', x: 'sm.share.name', html: () => `<div class="frm"><label>Share name:<input type="text" id="sn-name" value="${h(N.name)}" placeholder="e.g. Projects"></label><label>Share description:<input type="text" id="sn-desc" value="${h(N.desc)}"></label><label>Local path to share:<input type="text" id="sn-local" value="${h(path())}" disabled></label><p class="wz-ps">ⓘ If the folder does not exist, the folder is created.</p><label>Remote path to share:<input type="text" id="sn-unc" value="\\\\${h(N.s.name)}\\${h(N.name)}" disabled></label></div>`, wire(m) { m.$('#sn-name').oninput = e => { N.name = e.target.value.trim(); m.$('#sn-local').value = path(); m.$('#sn-unc').value = '\\\\' + N.s.name + '\\' + N.name; }; m.$('#sn-desc').oninput = e => { N.desc = e.target.value; }; }, ok: () => !N.name ? 'Type a share name.' : !/^[^\\/:*?"<>|]{1,80}$/.test(N.name) ? 'The share name contains invalid characters.' : st().shares.concat(K.adminShares(N.s)).some(x => x.name.toLowerCase() === N.name.toLowerCase()) ? 'The share name <b>' + h(N.name) + '</b> is already in use on ' + h(N.s.name) + '.' : true },
        { label: 'Other Settings', title: 'Configure share settings', x: 'sm.share.settings', html: () => `<label class="ck"><input type="checkbox" data-n="abe" ${N.abe ? 'checked' : ''}><span><b>Enable access-based enumeration</b><br>Access-based enumeration displays only the files and folders that a user has permissions to access. If a user does not have Read (or equivalent) permissions for a folder, Windows hides the folder from the user's view.</span></label><label class="ck"><input type="checkbox" data-n="cache" ${N.cache ? 'checked' : ''}><span><b>Allow caching of share</b><br>Caching makes the contents of the share available to offline users. If the BranchCache for Network Files role service is installed, you can enable BranchCache on the share.</span></label><label class="ck" style="margin-left:22px"><input type="checkbox" disabled><span>Enable BranchCache on the file share</span></label><label class="ck"><input type="checkbox" data-n="enc" ${N.enc ? 'checked' : ''}><span><b>Encrypt data access</b><br>When enabled, remote file access to this share will be encrypted. This secures the data against unauthorized access while the data is transferred to and from the share.</span></label>`, wire: m => m.$$('[data-n]').forEach(c => c.onchange = () => { N[c.dataset.n] = c.checked; }) },
        { label: 'Permissions', title: 'Specify permissions to control access', x: 'sm.share.perms', html: () => `<p>Permissions to access the files on a share are set using a combination of folder permissions, share permissions, and, optionally, a central access policy.</p><p>Share permissions: <b>Everyone Full Control</b></p><b>Folder permissions:</b>${table(['Type', 'Principal', 'Access', 'Applies To'], permRows())}<div class="frm wz-acl"><label>Give access to a group:<select id="pm-g">${groups().map(g => `<option value="${g.id}">${h(g.name)}</option>`).join('')}</select></label><label>Level:<select id="pm-l"><option value="R">Read</option><option value="M" selected>Modify</option><option value="F">Full Control</option></select></label><button class="btn" id="pm-add">Add</button></div><label class="ck"><input type="checkbox" id="pm-inh" ${N.inherit ? '' : 'checked'}><span>Disable inheritance (removes BUILTIN\\Users, so only the groups you add can read the folder)</span></label><p class="wz-ps">In the real wizard this is the "Customize permissions…" button, which opens Advanced Security Settings.</p>`, wire(m, redraw) { m.$('#pm-add').onclick = () => { const g = m.$('#pm-g').value; N.acl = N.acl.filter(a => a[0] !== g).concat([[g, m.$('#pm-l').value]]); redraw(); }; m.$('#pm-inh').onchange = e => { N.inherit = !e.target.checked; redraw(); }; m.$$('[data-rm]').forEach(a => a.onclick = () => { N.acl.splice(+a.dataset.rm, 1); redraw(); }); } },
        { label: 'Confirmation', title: 'Confirm selections', x: 'sm.share.confirm', html: () => `<p>Confirm that the following are the correct settings, and then click Create.</p><div class="wz-kv"><b>SHARE LOCATION</b><span>Server:</span><i>${h(N.s.name)}</i><span>Cluster role:</span><i>Not Clustered</i><span>Local path:</span><i>${h(path())}</i><b>SHARE PROPERTIES</b><span>Share name:</span><i>${h(N.name)}</i><span>Protocol:</span><i>SMB</i><span>Access-based enumeration:</span><i>${N.abe ? 'Enabled' : 'Disabled'}</i><span>Caching:</span><i>${N.cache ? 'Enabled' : 'Disabled'}</i><span>BranchCache:</span><i>Disabled</i><span>Encrypt data:</span><i>${N.enc ? 'Enabled' : 'Disabled'}</i><b>FOLDER PERMISSIONS</b><span>Groups with access:</span><i>${N.acl.map(a => h(S.obj(a[0]).name) + ' (' + lv[a[1]] + ')').concat(N.inherit ? ['BUILTIN\\Users (Read) — every signed-in user'] : []).join(', ') || 'Administrators only'}</i></div>` },
        resultPage('Results', 'sm.share.confirm', 'The share is being created.')
      ],
      run(m, done) {
        progress(m, 'Create SMB share', () => {
          const acl = N.acl.slice(); if (N.inherit && !acl.some(a => a[0] === 'g-all')) acl.push(['g-all', 'R']);   // inherited BUILTIN\Users: every employee can read
          const r = S.srvAct.shareAdd(N.s, { name: N.name, path: path(), desc: N.desc, abe: N.abe, acl });
          if (!r) S.srvAct.shareSet(N.s, N.name, { cache: N.cache ? 'manual' : 'none', enc: N.enc });
          m.$('#wz-res').innerHTML = r ? `<p class="wz-err"><gl-i class=stop></gl-i> ${h(r)}</p>` : `<p class="wz-ok">ⓘ The share was successfully created.</p>${table(['Task', 'Progress', 'Status'], ['Create SMB share', 'Set SMB permissions'].map(t => `<tr><td>${t}</td><td><div class="sm-bar"><i style="width:100%"></i></div></td><td>Completed</td></tr>`))}<p>Remote path: <code>\\\\${h(N.s.name)}\\${h(N.name)}</code></p>`;
          done(!r);
        });
      }
    });
  };

  // ===========================================================================
  // 3. NEW VOLUME WIZARD
  // ===========================================================================
  S.smNewVolume = function (server, diskN, con) {
    con = con || kit.host();
    const cand = () => kit.pool(con).filter(s => !kit.facts(s, con).bad);
    const V = { s: server || cand()[0], disk: diskN, size: 0, letter: '', label: 'New Volume', fs: 'NTFS', short: false };
    const st = () => S.srv(V.s.id), free = d => K.unalloc(st(), d), disks = () => st().disks.filter(d => free(d) > 0.5);
    const fix = () => { if (!disks().some(d => d.n === V.disk)) V.disk = disks()[0] ? disks()[0].n : null; const d = st().disks[V.disk]; if (d && !(V.size > 0 && V.size <= free(d))) V.size = free(d); if (!K.letters(st()).includes(V.letter)) V.letter = K.letters(st())[0]; };
    fix();
    const wz = wizard({
      title: 'New Volume Wizard', finish: 'Create', dest: null,
      pages: () => [
        { label: 'Before You Begin', title: 'Before you begin', x: 'sm.vol.disk', html: () => '<p>This wizard helps you create a volume, assign it a drive letter or folder, and then format it with a file system.</p><p>You can create a volume on a physical disk or a virtual disk. A virtual disk is a collection of one or more physical disks from a previously created storage pool.</p>' },
        { label: 'Server and Disk', title: 'Select the server and disk', x: 'sm.vol.disk', html: () => `<b>Server:</b>${table(['Provision to', 'Status', 'Cluster Role', 'Destination'], cand().map(s => `<tr data-sid="${s.id}" class="${s.id === V.s.id ? 'sel' : ''}"><td>${h(s.name)}</td><td>Online</td><td>Not Clustered</td><td>Local</td></tr>`))}<b>Disk:</b>${table(['Disk', 'Virtual Disk', 'Capacity', 'Free Space', 'Subsystem'], disks().map(d => `<tr data-disk="${d.n}" class="${d.n === V.disk ? 'sel' : ''}"><td>Disk ${d.n}${d.online ? (d.style ? '' : ' (not initialized)') : ' (offline)'}</td><td></td><td>${K.gb(d.size)}</td><td>${K.gb(free(d))}</td><td></td></tr>`), 'No disks with unallocated space are available on this server.')}`, wire(m, redraw) { m.$$('tr[data-sid]').forEach(tr => tr.onclick = () => { V.s = S.obj(tr.dataset.sid); V.disk = null; V.size = 0; fix(); redraw(); }); m.$$('tr[data-disk]').forEach(tr => tr.onclick = () => { V.disk = +tr.dataset.disk; V.size = 0; fix(); redraw(); }); }, ok() { const d = st().disks[V.disk]; if (!d) return 'Select a disk that has unallocated space.'; if (d.online && d.style) return true; S.confirm('Offline or Uninitialized Disk', 'The selected disk will be brought online and initialized as a <b>GPT</b> disk. Do you want to continue?', () => { if (!d.online) S.srvAct.diskOnline(V.s, d.n, true); if (!d.style) S.srvAct.diskInit(V.s, d.n, 'GPT'); setTimeout(() => wz.next(), 0); }); return false; } },
        { label: 'Size', title: 'Specify the size of the volume', x: 'sm.vol.size', html: () => { const d = st().disks[V.disk]; return `<div class="frm"><div class="wz-kv"><span>Available Capacity:</span><i>${K.gb(free(d))}</i><span>Minimum size:</span><i>8.00 MB</i></div><label>Volume size (GB):<input type="text" id="vs-size" value="${V.size}"></label></div>`; }, wire: m => { m.$('#vs-size').oninput = e => { V.size = +e.target.value; }; }, ok: () => V.size > 0 && V.size <= free(st().disks[V.disk]) + 0.05 ? true : 'The size must be between 8 MB and the available capacity.' },
        { label: 'Drive Letter or Folder', title: 'Assign to a drive letter or folder', x: 'sm.vol.letter', html: () => `<p>Select whether to assign the volume to a drive letter or a folder. When you assign a volume to a folder, the volume appears as a folder within a drive, such as D:\\UserData.</p><div class="frm"><label class="ck"><input type="radio" checked><span>Drive letter:</span></label><select id="vl-l">${K.letters(st()).map(l => `<option ${l === V.letter ? 'selected' : ''}>${l}</option>`).join('')}</select><label class="ck"><input type="radio" disabled><span>The following folder:</span></label><label class="ck"><input type="radio" disabled><span>Don't assign to a drive letter or folder.</span></label></div>`, wire: m => { m.$('#vl-l').onchange = e => { V.letter = e.target.value; }; } },
        { label: 'File System Settings', title: 'Select file system settings', x: 'sm.vol.fs', html: () => `<div class="frm"><label>File system:<select id="vf-fs"><option ${V.fs === 'NTFS' ? 'selected' : ''}>NTFS</option><option ${V.fs === 'ReFS' ? 'selected' : ''}>ReFS</option></select></label><label>Allocation unit size:<select><option>Default</option><option>4096</option><option>8192</option><option>64K</option></select></label><label>Volume label:<input type="text" id="vf-lab" value="${h(V.label)}"></label><label class="ck"><input type="checkbox" id="vf-short"><span>Generate short file names (not recommended)</span></label><p class="wz-ps">Short file names (8 characters with 3-character extensions) are required for some 16-bit applications running on client computers, but make file operations slower.</p></div>`, wire: m => { m.$('#vf-fs').onchange = e => { V.fs = e.target.value; }; m.$('#vf-lab').oninput = e => { V.label = e.target.value; }; } },
        { label: 'Confirmation', title: 'Confirm selections', x: 'sm.vol.confirm', html: () => `<p>Confirm that the following are the correct settings, and then click Create.</p><div class="wz-kv"><b>VOLUME LOCATION</b><span>Server:</span><i>${h(V.s.name)}</i><span>Disk:</span><i>Disk ${V.disk}</i><span>Free space:</span><i>${K.gb(free(st().disks[V.disk]))}</i><b>VOLUME PROPERTIES</b><span>Volume size:</span><i>${K.gb(V.size)}</i><span>Drive letter or folder:</span><i>${V.letter}:\\</i><span>Volume label:</span><i>${h(V.label)}</i><b>FILE SYSTEM SETTINGS</b><span>File system:</span><i>${V.fs}</i><span>Short file name creation:</span><i>Disabled</i><span>Allocation unit size:</span><i>Default</i></div>` },
        resultPage('Results', 'sm.vol.confirm', 'The volume is being created.')
      ],
      run(m, done) {
        progress(m, 'Format volume', () => {
          const r = S.srvAct.volNew(V.s, V.disk, V.size, V.letter, V.label, V.fs);
          m.$('#wz-res').innerHTML = r ? `<p class="wz-err"><gl-i class=stop></gl-i> ${h(r)}</p>` : `<p class="wz-ok">ⓘ You have successfully completed the New Volume Wizard.</p>${table(['Task', 'Progress', 'Status'], ['Gather information', 'Create new partition', 'Format volume', 'Add access path', 'Update cache'].map(t => `<tr><td>${t}</td><td><div class="sm-bar"><i style="width:100%"></i></div></td><td>Completed</td></tr>`))}`;
          done(!r);
        });
      }
    });
  };

  // ===========================================================================
  // 4. POST-DEPLOYMENT CONFIGURATION (the yellow flag after installing DHCP or AD DS)
  // ===========================================================================
  S.smPostDeploy = function (s, kind) {
    const st = S.srv(s.id), clear = () => { st.pending = st.pending.filter(k => k !== kind); S.commit(); };
    if (kind === 'dhcp') return wizard({
      title: 'DHCP Post-Install configuration wizard', width: 700, finish: 'Commit', dest: null,
      pages: () => [
        { label: 'Description', x: 'sm.post.dhcp', html: () => '<p>The following steps will be done to complete the DHCP Server configuration on the target computer:</p><ul><li>Create the following security groups for delegation of DHCP Server Administration: <b>DHCP Administrators</b>, <b>DHCP Users</b></li><li>Authorize DHCP server on target computer (if the computer is domain joined).</li></ul>' },
        { label: 'Authorization', x: 'sm.post.dhcp', html: () => `<p>Specify the credentials to be used to authorize this DHCP server in AD DS.</p><label class="ck"><input type="radio" name="da" checked><span>Use the following user's credentials<br>User Name: <b>${h(S.NETBIOS)}\\amorgan</b></span></label><label class="ck"><input type="radio" name="da" disabled><span>Use alternate credentials</span></label><label class="ck"><input type="radio" name="da" disabled><span>Skip AD authorization</span></label>` },
        resultPage('Summary', 'sm.post.dhcp', 'The status of the post install configuration steps are indicated below:')
      ],
      run(m, done) { progress(m, 'Configuring', () => { m.$('#wz-res').innerHTML = '<p>Creating security groups .......... <b>Done</b><br><span class="wz-ps">Please restart the DHCP server service on the target computer for the security groups to be effective.</span></p><p>Authorizing DHCP server .......... <b>Done</b></p>'; clear(); S.did(`Authorised the DHCP server on ${s.name}`, '<p>A Windows DHCP server refuses to hand out addresses until it is <b>authorised in Active Directory</b>. That stops somebody plugging in their own DHCP server and giving the whole office wrong addresses.</p><p>It still does nothing until it has a <b>scope</b> — create one in the DHCP console.</p>'); done(true); }); }
    });
    // AD DS: the Active Directory Domain Services Configuration Wizard ("dcpromo")
    const D = { op: 'add', dns: true, gc: true, rodc: false };
    wizard({
      title: 'Active Directory Domain Services Configuration Wizard', width: 820, finish: 'Install', dest: () => s.name,
      pages: () => [
        { label: 'Deployment Configuration', x: 'sm.post.adds', html: () => `<p>Select the deployment operation</p><label class="ck"><input type="radio" name="dp" value="add" ${D.op === 'add' ? 'checked' : ''}><span>Add a domain controller to an existing domain</span></label><label class="ck"><input type="radio" name="dp" value="dom" ${D.op === 'dom' ? 'checked' : ''}><span>Add a new domain to an existing forest</span></label><label class="ck"><input type="radio" name="dp" value="forest" ${D.op === 'forest' ? 'checked' : ''}><span>Add a new forest</span></label><div class="frm"><p>Specify the domain information for this operation</p><label>Domain:<input type="text" value="${h(dom)}" disabled></label><label>Supply the credentials to perform this operation<input type="text" value="${h(S.NETBIOS)}\\amorgan (Current user)" disabled></label></div>`, wire: m => m.$$('[name=dp]').forEach(r => r.onchange = () => { D.op = r.value; }), ok: () => D.op === 'add' ? true : 'The company already has its forest and its one domain, <b>' + h(dom) + '</b>. A new domain or forest is a design decision far above a support ticket — choose <b>Add a domain controller to an existing domain</b>.' },
        { label: 'Domain Controller Options', x: 'sm.post.adds', html: () => `<p>Specify domain controller capabilities and site information</p><label class="ck"><input type="checkbox" checked><span>Domain Name System (DNS) server</span></label><label class="ck"><input type="checkbox" checked><span>Global Catalog (GC)</span></label><label class="ck"><input type="checkbox"><span>Read only domain controller (RODC)</span></label><div class="frm"><label>Site name:<select><option>Default-First-Site-Name</option></select></label><p>Type the Directory Services Restore Mode (DSRM) password</p><label>Password:<input type="password" id="ds-pw" autocomplete="off" placeholder="practice text only"></label><p class="wz-ps">Simulation: type any practice text. The DSRM password is the emergency key for repairing a broken domain controller — in reality it goes into the company's password vault.</p></div>`, ok: () => document.querySelector('#ds-pw') && document.querySelector('#ds-pw').value ? true : 'Type a Directory Services Restore Mode password (any practice text).' },
        { label: 'DNS Options', x: 'sm.post.adds', html: () => '<p>Specify DNS delegation options</p><label class="ck"><input type="checkbox" disabled><span>Update DNS delegation</span></label><p class="wz-ps">A delegation for this DNS server cannot be created because the authoritative parent zone cannot be found — that warning is normal for an internal domain such as .local.</p>' },
        { label: 'Additional Options', x: 'sm.post.adds', html: () => `<p>Specify Install From Media (IFM) Options</p><label class="ck"><input type="checkbox" disabled><span>Install from media</span></label><div class="frm"><p>Specify additional replication options</p><label>Replicate from:<select><option>Any domain controller</option><option>BW-DC01.${h(dom)}</option><option>BW-DC02.${h(dom)}</option></select></label></div>` },
        { label: 'Paths', x: 'sm.post.adds', html: () => '<p>Specify the location of the AD DS database, log files, and SYSVOL</p><div class="frm"><label>Database folder:<input type="text" value="C:\\Windows\\NTDS" disabled></label><label>Log files folder:<input type="text" value="C:\\Windows\\NTDS" disabled></label><label>SYSVOL folder:<input type="text" value="C:\\Windows\\SYSVOL" disabled></label></div>' },
        { label: 'Review Options', x: 'sm.post.adds', html: () => `<p>Review your selections:</p><div class="wz-list">Configure this server as an additional Active Directory domain controller for the domain "${h(dom)}".<br><br>Site Name: Default-First-Site-Name<br>Additional Options:<br>&nbsp;&nbsp;Read-only domain controller: "No"<br>&nbsp;&nbsp;Global catalog: Yes<br>&nbsp;&nbsp;DNS Server: Yes<br>Source DC: any writable domain controller<br>Database folder: C:\\Windows\\NTDS<br>SYSVOL folder: C:\\Windows\\SYSVOL</div><p>These settings can be exported to a Windows PowerShell script to automate additional installations:</p><pre class="wz-code">Import-Module ADDSDeployment\nInstall-ADDSDomainController \`\n  -DomainName "${h(dom)}" \`\n  -InstallDns:$true -NoGlobalCatalog:$false \`\n  -SiteName "Default-First-Site-Name" \`\n  -DatabasePath "C:\\Windows\\NTDS" -SysvolPath "C:\\Windows\\SYSVOL" \`\n  -NoRebootOnCompletion:$false -Force:$true</pre>` },
        { label: 'Prerequisites Check', x: 'sm.post.adds', html: () => `<p class="wz-ok"><gl-i class=check></gl-i> All prerequisite checks passed successfully. Click 'Install' to begin installation.</p><div class="wz-list"><gl-i class=warn></gl-i> Windows Server 2022 domain controllers have a default for the security setting named "Allow cryptography algorithms compatible with Windows NT 4.0" that prevents weaker cryptography algorithms when establishing security channel sessions.<br><br><gl-i class=warn></gl-i> A delegation for this DNS server cannot be created because the authoritative parent zone cannot be found or it does not run Windows DNS server.<br><br>ⓘ Prerequisites Check Completed</div><p class="wz-ps">If you click Install, the server automatically reboots at the end of the promotion operation.</p>` },
        resultPage('Installation', 'sm.post.adds', 'Progress')
      ],
      run(m, done) { progress(m, 'Validating environment and user input', () => { m.$('#wz-res').innerHTML = `<p class="wz-warn"><gl-i class=warn></gl-i> <b>The simulator stops here.</b> A third domain controller would change the practice company that the tickets rely on, so ${h(s.name)} is <b>not</b> promoted.</p><p>On a real server the wizard now replicates the whole directory from another DC, installs DNS, and restarts — after which ${h(s.name)} would answer logons like BW-DC01 and BW-DC02 do.</p>`; S.did('Walked through promoting a server to a domain controller', '<p>Installing the AD DS <b>role</b> only copies files. The <b>promotion</b> (formerly <code>dcpromo</code>) is what makes a server a domain controller: it joins the replication, gets a copy of every account, and usually becomes a DNS server and Global Catalog too.</p><p>Second-line technicians rarely do this alone: it is planned work with a change request.</p>'); done(true); }); }
    });
  };
})();
