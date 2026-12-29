// =============================================================================
// apps-srvad.js — the consoles for the directory itself, and the web server.
//
//   Active Directory Sites and Services (dssite.msc)   which domain controller copies from which, and where they are
//   Active Directory Domains and Trusts (domain.msc)   UPN suffixes, functional levels, trusts, the naming master
//   Active Directory Administrative Center (dsac.exe)  the newer way to manage users — it shows the PowerShell for every click
//   ADSI Edit (adsiedit.msc)                           the raw attributes underneath every object
//   Internet Information Services (IIS) Manager        the intranet site on BW-WEB01
//
// The first four manage the whole domain, so they look the same from your PC (RSAT)
// and from a domain controller. They read the SAME users, groups, computers and OUs
// as Active Directory Users and Computers (Sim.state), and every change a ticket
// can check goes through Sim.act — so a ticket is solved whichever tool you use.
// IIS Manager looks at one server (Sim.host) and reads Sim.srv(id).iis.
//
// Exports for the other tools:
//   Sim.adFacts()   forest and domain facts (functional levels, UPN suffixes, FSMO holders, Recycle Bin, PSOs)
//   Sim.adRepl()    the domain controllers, their sites and when each last replicated
// =============================================================================
(function () {
  const S = Sim, h = S.h;
  const { mmc, tb, node, list, tr, gk, go, step, pickRow, stdMenu, tabDlg, fld, chk, ro, val, svg, over, I, B } = S.mmcKit;
  const DAY = 86400000;
  const ago = d => new Date(Date.now() - d * DAY).toISOString(), now = () => new Date().toISOString();
  const dom = S.DOMAIN, BASE = dom.split('.').map(p => 'DC=' + p).join(','), CFG = 'CN=Configuration,' + BASE, SCHEMA = 'CN=Schema,' + CFG;
  const DCIDS = ['c-dc01', 'c-dc02'];
  const dcList = () => DCIDS.map(S.obj).filter(Boolean);
  const fq = c => c.name + '.' + dom;
  const hash = s => { let n = 7; for (const ch of String(s)) n = (n * 31 + ch.charCodeAt(0)) % 1000003; return n; };
  const byName = (a, b) => a.name.localeCompare(b.name);
  const stopBox = (title, html) => { S.alert(title, html, undefined, 'error'); return false; };
  const warnBox = (title, html) => { S.alert(title, html, undefined, 'warn'); return false; };
  const ADDS = 'Active Directory Domain Services';
  const kids = id => S.state.containers.filter(c => c.parent === id).sort(byName);
  const cdn = id => { const parts = []; for (let c = S.container(id); c && c.kind !== 'domain'; c = S.container(c.parent)) parts.push((c.kind === 'ou' ? 'OU=' : 'CN=') + c.name); return parts.concat(BASE).join(','); };
  const typeText = o => o.type === 'user' ? 'User' : o.type === 'computer' ? 'Computer' : `Group`;
  const ico = o => o.type === 'group' ? S.ic('group') : S.ic([o.type].concat(o.enabled === false ? ['off'] : [], o.locked ? ['lock'] : []));
  const CICON = { ou: S.ic('ou'), container: S.ic('folder'), domain: S.ic('domain') };
  const PROTECTED = ['u-admin', 'u-guest', 'u-krbtgt', 'u-you', 'c-dc01', 'c-dc02', 'c-it01'];
  const critical = o => PROTECTED.includes(o.id) || (o.type === 'group' && (o.parent === 'builtin' || o.parent === 'users'));
  const groupItems = exclude => S.all('group').filter(g => !exclude.includes(g.id) && g.id !== 'g-du' && g.id !== 'g-dcomp').map(g => ({ id: g.id, label: g.name, sub: g.desc, icon: S.ic('group') }));

  // ---------------------------------------------------------------------------
  // Shared facts about the forest and the domain (Domains and Trusts, the Administrative Center and ADSI Edit all show them).
  //   dc        the domain controller the consoles are connected to
  //   upn       alternative UPN suffixes — the part after @ that people may sign in with
  //   fsmo      which domain controller holds each of the five "operations master" roles
  //   tomb      deleted objects (only kept once the Recycle Bin is enabled)
  //   psos      fine-grained password policies
  // ---------------------------------------------------------------------------
  S.extSeed.adx = () => ({ dc: 'c-dc01', upn: [S.MAIL], fsmo: { schema: 'c-dc01', naming: 'c-dc01', pdc: 'c-dc01', rid: 'c-dc01', infra: 'c-dc01' }, ffl: 'Windows Server 2016', dfl: 'Windows Server 2016', recycleBin: false, tomb: [], psos: [], trusts: [] });
  const AX = () => S.ext('adx');
  const myDC = () => S.obj(AX().dc) || S.obj('c-dc01');
  const SRV = () => fq(myDC());
  S.adFacts = function () {
    const a = AX();
    return { forest: dom, domain: dom, netbios: S.NETBIOS, ffl: a.ffl, dfl: a.dfl, fflMode: 'Windows2016Forest', dflMode: 'Windows2016Domain', upn: a.upn.slice(), fsmo: Object.assign({}, a.fsmo), recycleBin: !!a.recycleBin, psos: a.psos.map(p => Object.assign({}, p)), trusts: a.trusts.map(t => Object.assign({}, t)), dc: a.dc };
  };

  // Sites and Services keeps its own picture of where the domain controllers are.
  S.extSeed.sites = () => ({
    sites: [{ id: 'hq', name: 'London-HQ', desc: 'Head office and server room', loc: 'London', ugmc: false }],
    subnets: [{ id: 'n0', net: '10.10.0.0/24', site: 'hq', desc: 'Servers' }, { id: 'n20', net: '10.10.20.0/24', site: 'hq', desc: 'Workstations' }, { id: 'n40', net: '10.10.40.0/24', site: 'hq', desc: 'Desk phones' }],
    links: [{ id: 'def', name: 'DEFAULTIPSITELINK', desc: '', sites: ['hq'], cost: 100, every: 180 }],
    dc: { 'c-dc01': { site: 'hq', gc: true, last: ago(0.008), fails: 0, desc: '' }, 'c-dc02': { site: 'hq', gc: true, last: ago(0.006), fails: 0, desc: '' } }
  });
  const SS = () => { const T = S.ext('sites'); DCIDS.forEach(id => { if (!T.dc[id]) T.dc[id] = { site: T.sites[0].id, gc: true, last: ago(0.01), fails: 0, desc: '' }; if (!T.sites.some(s => s.id === T.dc[id].site)) T.dc[id].site = T.sites[0].id; }); return T; };
  const site = id => SS().sites.find(s => s.id === id);
  const siteName = id => (site(id) || { name: '' }).name;
  S.adRepl = function () {
    const T = SS();
    return { dcs: dcList().map(c => ({ id: c.id, name: c.name, site: siteName(T.dc[c.id].site), gc: !!T.dc[c.id].gc, lastOk: T.dc[c.id].last, fails: T.dc[c.id].fails || 0 })), links: T.links.map(l => ({ name: l.name, cost: l.cost, interval: l.every, sites: l.sites.map(siteName) })) };
  };

  // With the Recycle Bin enabled, whatever is deleted (in any tool) is kept so it can be restored.
  const purge0 = S.purge;
  S.purge = function (id) {
    const o = S.obj(id), a = (S.state.ext || {}).adx;
    if (o && o.parent && !o.cloudOnly && a && a.recycleBin) a.tomb.unshift({ o: JSON.parse(JSON.stringify(o)), groups: S.groupsOf(id).map(g => g.id), at: now(), from: o.parent });
    return purge0.apply(this, arguments);
  };

  // Small icons of our own
  const SITE = '<path d="M2 14V5l4-2.5V14zM7 14V2.5l7 3V14z" fill="#c9d6e6" stroke="#4d6687" stroke-width=".7"/><path d="M3.4 6.6h1.4M3.4 9h1.4M3.4 11.4h1.4M9 6.4h1.3M11.6 6.4h1.3M9 9h1.3M11.6 9h1.3M9 11.6h1.3M11.6 11.6h1.3" stroke="#2f6fc0" stroke-width="1"/>';
  const J = {
    site: svg(SITE), sites: over(S.ic('folder'), '<circle cx="11.5" cy="11" r="3.4" fill="#6fa8e6" stroke="#27589a" stroke-width=".6"/><path d="M8.1 11h6.8M11.5 7.6c1.4 1.5 1.4 5.300 0 6.800M11.500 7.600c-1.400 1.500-1.400 5.300 0 6.800" fill="none" stroke="#27589a" stroke-width=".5"/>'),
    subnet: svg('<rect x="1.5" y="4" width="13" height="8" rx="1" fill="#e6f0dc" stroke="#55793a" stroke-width=".7"/><path d="M4 8h8M4 6.2v3.600M8 6.200v3.600M12 6.200v3.600" stroke="#55793a" stroke-width=".9"/>'),
    link: svg('<rect x="1" y="5" width="5" height="6" rx="1" fill="#c9d6e6" stroke="#4d6687" stroke-width=".7"/><rect x="10" y="5" width="5" height="6" rx="1" fill="#c9d6e6" stroke="#4d6687" stroke-width=".7"/><path d="M6 8h4" stroke="#1d8a3a" stroke-width="1.600"/>'),
    ntds: svg('<rect x="2" y="2" width="12" height="12" rx="1" fill="#fff7d6" stroke="#8a7a3d" stroke-width=".7"/><path d="M4.500 5.500h7M4.500 8h7M4.500 10.500h4" stroke="#8a7a3d" stroke-width=".9"/>'),
    conn: svg('<circle cx="4" cy="8" r="2.400" fill="#6fa8e6" stroke="#27589a" stroke-width=".6"/><circle cx="12" cy="8" r="2.400" fill="#6fa8e6" stroke="#27589a" stroke-width=".6"/><path d="M6.400 8h3.200M8.400 6.600L9.800 8 8.400 9.400" fill="none" stroke="#1d8a3a" stroke-width="1"/>'),
    trust: svg('<path d="M8 1.500l5 2v4c0 3.400-2.200 5.600-5 7-2.800-1.400-5-3.600-5-7v-4z" fill="#6fa8e6" stroke="#27589a" stroke-width=".7"/><path d="M5.600 8l1.700 1.700 3.200-3.400" fill="none" stroke="#fff" stroke-width="1.300"/>'),
    obj: svg('<rect x="3" y="2" width="10" height="12" rx="1" fill="#fff" stroke="#5f6b7a" stroke-width=".8"/><path d="M5 5.500h6M5 8h6M5 10.500h4" stroke="#8d99a8" stroke-width=".9"/>')
  };

  // ===========================================================================
  // 1. ACTIVE DIRECTORY SITES AND SERVICES
  // ===========================================================================
  const SSM = 'Active Directory Sites and Services';
  const sui = { sel: 'servers:hq', open: { root: 1, sites: 1, 'site:hq': 1, 'servers:hq': 1 }, pick: null, back: [], fwd: [] };
  const ssParent = id => { const [k, v] = gk(id), T = SS(); return id === 'root' ? null : id === 'sites' ? 'root' : id === 'ip' || id === 'smtp' ? 'ist' : k === 'servers' ? 'site:' + v : k === 'dc' ? 'servers:' + (T.dc[v] || {}).site : k === 'ntds' ? 'dc:' + v : 'sites'; };
  const ssNav = id => ['root', 'sites', 'ist', 'ip', 'smtp', 'subnets'].includes(id) || ['site', 'servers', 'dc', 'ntds'].includes(gk(id)[0]);
  const ssValid = id => { const [k, v] = gk(id); return k === 'site' || k === 'servers' ? !!site(v) : k === 'dc' || k === 'ntds' ? !!S.obj(v) : true; };
  const sitesOf = sid => dcList().filter(c => SS().dc[c.id].site === sid);

  function ssTree() {
    const T = SS(), n = (id, d, icon, label, x, k) => node(sui, id, d, icon, label, x, k);
    return `<div class="tn top ${sui.sel === 'root' ? 'sel' : ''}" data-act="sel" data-id="root" data-x="ss.root"><span class="tw"></span><span class="ti">${S.app('dssite', 16)}</span>${h(SSM)} [${h(SRV())}]</div>` +
      n('sites', 1, J.sites, 'Sites', 'ss.sites', true) + (!sui.open.sites ? '' :
        n('ist', 2, I.folder, 'Inter-Site Transports', 'ss.ist', true) + (sui.open.ist ? n('ip', 3, I.folder, 'IP', 'ss.ip') + n('smtp', 3, I.folder, 'SMTP', 'ss.smtp') : '') +
        n('subnets', 2, I.folder, 'Subnets', 'ss.subnets') +
        T.sites.slice().sort(byName).map(s => n('site:' + s.id, 2, J.site, s.name, 'ss.site', true) + (!sui.open['site:' + s.id] ? '' :
          n('servers:' + s.id, 3, I.folder, 'Servers', 'ss.servers', true) + (!sui.open['servers:' + s.id] ? '' :
            sitesOf(s.id).map(c => n('dc:' + c.id, 4, c.online ? I.serverUp : I.serverDown, c.name, 'ss.dc', true) + (sui.open['dc:' + c.id] ? n('ntds:' + c.id, 5, J.ntds, 'NTDS Settings', 'ss.ntds') : '')).join('')))).join(''));
  }
  function ssRight() {
    const T = SS(), [k, v] = gk(sui.sel), row = (id, icon, x, cells) => tr(sui, id, x, icon, cells);
    const NT = [['Name', 'ss.col.name'], ['Type', 'ss.col.type'], ['Description', 'ss.col.desc']];
    if (sui.sel === 'root') return list('dssite', NT, [row('sites', J.sites, 'ss.sites', ['Sites', 'Sites Container', ''])]);
    if (sui.sel === 'sites') return list('dssite', [['Name', 'ss.col.name'], ['Location', 'ss.col.location'], ['Type', 'ss.col.type'], ['Description', 'ss.col.desc']],
      T.sites.slice().sort(byName).map(s => row('site:' + s.id, J.site, 'ss.site', [h(s.name), h(s.loc || ''), 'Site', h(s.desc || '')])).concat(row('ist', I.folder, 'ss.ist', ['Inter-Site Transports', '', 'Inter-Site Transports Container', '']), row('subnets', I.folder, 'ss.subnets', ['Subnets', '', 'Subnets Container', ''])));
    if (sui.sel === 'ist') return list('dssite', NT, [row('ip', I.folder, 'ss.ip', ['IP', 'Inter-Site Transport', '']), row('smtp', I.folder, 'ss.smtp', ['SMTP', 'Inter-Site Transport', ''])]);
    if (sui.sel === 'ip') return list('dssite', [['Name', 'ss.col.name'], ['Type', 'ss.col.type'], ['Description', 'ss.col.desc'], ['Cost', 'ss.link.cost'], ['Replication Interval', 'ss.link.interval']],
      T.links.map(l => row('link:' + l.id, J.link, 'ss.link', [h(l.name), 'Site Link', h(l.desc || ''), l.cost, l.every])));
    if (sui.sel === 'smtp') return list('dssite', NT, [], 'There are no site links that use SMTP. Almost nobody uses SMTP replication: it cannot carry the domain data, only the schema and configuration.');
    if (sui.sel === 'subnets') return list('dssite', [['Name', 'ss.col.name'], ['Site', 'ss.sub.site'], ['Location', 'ss.col.location'], ['Type', 'ss.col.type'], ['Description', 'ss.col.desc']],
      T.subnets.slice().sort((a, b) => a.net.localeCompare(b.net, undefined, { numeric: true })).map(s => row('sub:' + s.id, J.subnet, s.site ? 'ss.subnet' : 'ss.subnet.orphan', [h(s.net), h(siteName(s.site) || '(no site)'), '', 'Subnet', h(s.desc || '')])));
    if (k === 'site') return list('dssite', NT, [row('servers:' + v, I.folder, 'ss.servers', ['Servers', 'Servers Container', '']), row('lss:' + v, J.ntds, 'ss.lss', ['Licensing Site Settings', 'Licensing Site Settings', '']), row('nss:' + v, J.ntds, 'ss.nss', ['NTDS Site Settings', 'Site Settings', ''])]);
    if (k === 'servers') return list('dssite', [['Name', 'ss.col.name'], ['Domain', 'ss.col.domain'], ['DC Type', 'ss.col.dctype'], ['Description', 'ss.col.desc']],
      sitesOf(v).map(c => row('dc:' + c.id, c.online ? I.serverUp : I.serverDown, 'ss.dc', [h(c.name), h(dom), T.dc[c.id].gc ? 'GC' : 'DC', h(T.dc[c.id].desc || '')])), 'There are no domain controllers in this site. Clients in its subnets use the nearest site instead.');
    if (k === 'dc') return list('dssite', NT, [row('ntds:' + v, J.ntds, 'ss.ntds', ['NTDS Settings', 'Domain Controller Settings', ''])]);
    if (k === 'ntds') return list('dssite', [['Name', 'ss.col.name'], ['From Server', 'ss.conn.from'], ['From Site', 'ss.conn.fromsite'], ['Type', 'ss.col.type'], ['Description', 'ss.col.desc']],
      DCIDS.filter(o => o !== v && S.obj(o)).map(o => row('conn:' + v + ':' + o, J.conn, 'ss.conn', ['&lt;automatically generated&gt;', h(S.obj(o).name), h(siteName(T.dc[o].site)), 'Connection', ''])));
    return list('dssite', NT, []);
  }

  S.views.dssite = {
    render(root) {
      if (!ssValid(sui.sel)) { sui.sel = 'sites'; sui.pick = null; }
      root.innerHTML = mmc({
        app: 'dssite', p: 'ss', title: SSM, tree: ssTree(), right: ssRight(),
        tools: tb('back', 'back', 'Back', 'ss.tb.back', !sui.back.length) + tb('fwd', 'fwd', 'Forward', 'ss.tb.back', !sui.fwd.length) + tb('up', 'up', 'Up one level', 'ss.tb.up', !ssParent(sui.sel)) + '<span class="tsep"></span>' +
          tb('props', 'props', 'Properties', 'ss.m.props') + tb('del', 'del', 'Delete', 'ss.m.delete') + tb('refresh', 'refresh', 'Refresh', 'ss.tb.refresh') + tb('help', 'help', 'Help', 'ss.window') + '<span class="tsep"></span>' +
          tb('replall', J.conn, 'Replicate every connection now', 'ss.m.replicate'),
        status: `<span>${h(SRV())}</span><span>${dcList().length} domain controllers · ${SS().sites.length} site${SS().sites.length === 1 ? '' : 's'}</span><span>Tip: open a server › NTDS Settings and right-click a connection for Replicate Now</span>`
      });
      root.onclick = e => { const a = e.target.closest('[data-act]'); if (a) return ssAct(a.dataset.act, a.dataset.id, e, a); pickRow(sui, root, e); };
      root.ondblclick = e => { const r = e.target.closest('tr[data-id]'); if (r) ssOpen(r.dataset.id); };
      root.oncontextmenu = e => {
        e.stopPropagation();
        const r = pickRow(sui, root, e), tn = e.target.closest('.tn[data-id]');
        if (r) S.ctx(e, ssMenu(r.dataset.id)); else if (tn) S.ctx(e, ssMenu(tn.dataset.id)); else if (e.target.closest('.mmc-list')) S.ctx(e, ssMenu(sui.sel));
      };
    }
  };
  function ssOpen(id) {
    if (!ssNav(id)) return ssProps(id);
    go(sui, id); sui.open[id] = 1; const p = ssParent(id); if (p) sui.open[p] = 1; S.render('dssite');
  }
  function ssAct(name, id, e, el) {
    if (stdMenu(name, e, el, { app: 'dssite', p: 'ss', name: SSM })) return;
    const t = sui.pick || sui.sel;
    if (name === 'm-action') return S.ctx(e, ssMenu(t), el);
    if (name === 'help') return S.explain('ss.window', true);
    if (name === 'props') return ssProps(t);
    if (name === 'del') return ssDelete(t);
    if (name === 'replall') return replicateAll();
    if (name === 'sel') { go(sui, id); sui.open[id] = 1; }
    else if (name === 'tog') sui.open[id] = !sui.open[id];
    else if (name === 'back') step(sui, sui.back, sui.fwd);
    else if (name === 'fwd') step(sui, sui.fwd, sui.back);
    else if (name === 'up') go(sui, ssParent(sui.sel));
    else if (name === 'refresh') S.toast('Configuration re-read from ' + h(SRV()) + '.', '', SSM);
    S.render('dssite');
  }
  function ssMenu(id) {
    const [k, v, w] = id.split(':'), refresh = { label: 'Refresh', x: 'ss.tb.refresh', onClick: () => S.render('dssite') };
    const props = { label: 'Properties', bold: true, x: 'ss.m.props', onClick: () => ssProps(id) }, deleg = { label: 'Delegate Control…', disabled: true };
    if (id === 'root') return [{ label: 'Change Forest…', disabled: true }, { label: 'Change Domain Controller…', x: 'dt.m.changedc', onClick: changeDC }, { sep: 1 }, { label: 'Show Services Node', disabled: true }, refresh];
    if (id === 'sites') return [deleg, { label: 'New Site…', x: 'ss.m.newsite', onClick: newSite }, { label: 'New', sub: [{ label: 'Site…', x: 'ss.m.newsite', onClick: newSite }] }, { sep: 1 }, refresh];
    if (id === 'subnets') return [{ label: 'New Subnet…', x: 'ss.m.newsubnet', onClick: newSubnet }, { sep: 1 }, refresh];
    if (id === 'ip') return [{ label: 'New Site Link…', x: 'ss.m.newlink', onClick: newLink }, { label: 'New Site Link Bridge…', disabled: true }, { sep: 1 }, refresh, { label: 'Properties', x: 'ss.ip', onClick: () => S.alert('IP Properties', 'General<br><br><gl-i class=boxon></gl-i> <b>Bridge all site links</b> — every site link is treated as connected to every other, so replication can find a route through any chain of sites.<br><gl-i class=boxoff></gl-i> Ignore schedules') }];
    if (id === 'smtp' || id === 'ist') return [refresh];
    if (k === 'sub') return [{ label: 'Delete', x: 'ss.m.delete', onClick: () => ssDelete(id) }, { sep: 1 }, props];
    if (k === 'link') return [{ label: 'Delete', x: 'ss.m.delete', onClick: () => ssDelete(id) }, { label: 'Rename', disabled: true }, { sep: 1 }, props];
    if (k === 'site') return [deleg, { label: 'New', disabled: true }, { sep: 1 }, { label: 'Delete', x: 'ss.m.delete', onClick: () => ssDelete(id) }, { label: 'Rename', x: 'ss.m.rename', onClick: () => renameSite(v) }, refresh, { sep: 1 }, props];
    if (k === 'servers') return [deleg, { label: 'New', sub: [{ label: 'Server', disabled: true }] }, { sep: 1 }, refresh];
    if (k === 'dc') return [{ label: 'Move…', x: 'ss.m.move', onClick: () => moveDC(v) }, { label: 'Delete', x: 'ss.m.delete', onClick: () => ssDelete(id) }, { label: 'Rename', disabled: true }, refresh, { sep: 1 }, props];
    if (k === 'ntds') return [{ label: 'New Active Directory Domain Services Connection…', disabled: true }, { label: 'All Tasks', x: 'ss.m.kcc', sub: [{ label: 'Check Replication Topology', x: 'ss.m.kcc', onClick: checkTopology }] }, { sep: 1 }, refresh, { sep: 1 }, props];
    if (k === 'conn') return [{ label: 'Replicate Now', x: 'ss.m.replicate', onClick: () => replicate(v, w) }, { sep: 1 }, { label: 'Delete', disabled: true }, { label: 'Rename', disabled: true }, { sep: 1 }, props];
    if (k === 'nss' || k === 'lss') return [props];
    return [refresh];
  }
  const dcUp = c => c && c.online && !c.issues.dhcp;
  function replicate(to, from, quiet) {
    const T = SS(), a = S.obj(to), b = S.obj(from);
    if (!dcUp(a) || !dcUp(b)) {
      T.dc[to].fails = (T.dc[to].fails || 0) + 1; S.save(); S.render('dssite');
      if (!quiet) stopBox('Replicate Now', `The following error occurred during the attempt to synchronize naming context <b>${h(dom)}</b> from Domain Controller <b>${h(b.name)}</b> to Domain Controller <b>${h(a.name)}</b>:<br><br>The RPC server is unavailable.<br><br>This operation will not continue.`);
      return false;
    }
    T.dc[to].last = now(); T.dc[to].fails = 0;
    if (!quiet) {
      S.did(`Replicated ${b.name} → ${a.name}`, `<p><b>${h(a.name)}</b> asked <b>${h(b.name)}</b> for every change it had not seen yet and wrote them into its own copy of the directory. Replication is always a <b>pull</b>: the connection object lives under the server that <i>receives</i>.</p><p>Inside one site this happens by itself within about 15 seconds of a change, so "Replicate Now" is only for impatience — or for proving that replication works at all. A lockout, by the way, never waits: it is sent to the PDC emulator immediately.</p>`);
      S.commit(); S.alert('Replicate Now', `${ADDS} has replicated the connections.`);
    }
    return true;
  }
  function replicateAll() {
    const bad = [];
    DCIDS.forEach(to => DCIDS.forEach(from => { if (to !== from && S.obj(to) && S.obj(from) && !replicate(to, from, true)) bad.push(S.obj(from).name + ' → ' + S.obj(to).name); }));
    S.did('Asked every domain controller to replicate', bad.length ? `<p>These connections failed: <b>${bad.map(h).join(', ')}</b>. One of the two servers is switched off or cannot be reached.</p>` : '<p>Every connection replicated. Both domain controllers now hold the same directory.</p>');
    S.commit();
    if (bad.length) stopBox('Replicate Now', `The following connections could not be replicated:<br><br>${bad.map(h).join('<br>')}<br><br>The RPC server is unavailable.`); else S.alert('Replicate Now', `${ADDS} has replicated the connections.`);
  }
  function checkTopology() {
    S.did('Ran the Knowledge Consistency Checker', '<p>The <b>KCC</b> is the part of every domain controller that decides who should replicate with whom, and creates the <i>&lt;automatically generated&gt;</i> connection objects. It runs every 15 minutes anyway; this command makes it run now.</p><p>You would use it straight after adding or moving a domain controller, instead of waiting.</p>');
    S.commit();
    S.alert('Check Replication Topology', `${ADDS} has checked the replication topology. You will need to refresh the ${SSM} display to see any ${ADDS} Connections that were created or deleted.`);
  }
  function ssDelete(id) {
    const T = SS(), [k, v] = id.split(':');
    if (k === 'sub') { const s = T.subnets.find(x => x.id === v); return S.confirm(SSM, `Are you sure you want to delete the Subnet named '${h(s.net)}'?`, () => { T.subnets = T.subnets.filter(x => x !== s); sui.pick = null; S.did(`Deleted subnet ${s.net}`, '<p>Computers with an address in that range no longer know which site they are in. They still work — they just pick <b>any</b> domain controller to log on to, which matters as soon as there is more than one office.</p>'); S.commit(); }); }
    if (k === 'link') { const l = T.links.find(x => x.id === v); if (l.id === 'def' && T.links.length === 1) return stopBox(SSM, 'This is the only site link. Every site must be in at least one site link, or it cannot replicate with the others.'); return S.confirm(SSM, `Are you sure you want to delete the Site Link named '${h(l.name)}'?`, () => { T.links = T.links.filter(x => x !== l); sui.pick = null; S.did(`Deleted site link ${l.name}`, '<p>The sites it joined can no longer replicate over it. If it was their only link, each site carries on alone with an ever more out-of-date directory.</p>'); S.commit(); }); }
    if (k === 'site') {
      const s = site(v);
      if (sitesOf(v).length) return stopBox(SSM, `The site <b>${h(s.name)}</b> still contains domain controllers. Move them to another site before you delete it.`);
      if (T.sites.length === 1) return stopBox(SSM, 'The last site cannot be deleted.');
      return S.confirm(SSM, `Are you sure you want to delete the Site named '${h(s.name)}'?<br><br>Object ${h(s.name)} is a container and contains other objects. Deleting it deletes them too.`, () => {
        T.sites = T.sites.filter(x => x !== s); T.subnets.forEach(n => { if (n.site === v) n.site = null; }); T.links.forEach(l => { l.sites = l.sites.filter(x => x !== v); });
        sui.sel = 'sites'; sui.pick = null; S.did(`Deleted site ${s.name}`, '<p>Its subnets are now attached to no site. Assign them to another site, or the PCs in those ranges will pick a domain controller at random.</p>'); S.commit();
      });
    }
    if (k === 'dc') return stopBox(SSM, `<b>${h(S.obj(v).name)}</b> is a working domain controller. Its server object is removed by <b>demoting</b> the server (Server Manager › Remove Roles), not by deleting it here.<br><br>Deleting the object of a live domain controller breaks replication for the whole domain; it is only done as "metadata cleanup" after a domain controller has died for good.`);
    S.alert(SSM, 'Select a subnet, a site link or an empty site first.');
  }
  function ssProps(id) {
    const T = SS(), [k, v, w] = id.split(':');
    // the object may have been deleted since the list was drawn
    if ((k === 'sub' && !T.subnets.some(x => x.id === v)) || (k === 'link' && !T.links.some(x => x.id === v)) || (/^(site|nss|lss|servers)$/.test(k) && !T.sites.some(x => x.id === v))) return S.alert(SSM, 'This object no longer exists. Refresh the console.');
    if (k === 'sub') {
      const s = T.subnets.find(x => x.id === v), d = { desc: s.desc || '', site: s.site || '' };
      return tabDlg(s.net + ' Properties', [['General', 'ss.subnet', () => `<div class="ps-big">${J.subnet}<b>${h(s.net)}</b></div>${fld('Description:', 'desc', d.desc, 'ss.col.desc')}${ro('Prefix:', s.net, 'ss.sub.prefix')}<label data-x="ss.sub.site">Site:<select data-f="site"><option value="">(none)</option>${T.sites.map(x => `<option value="${x.id}" ${d.site === x.id ? 'selected' : ''}>${h(x.name)}</option>`).join('')}</select></label>`],
        ['Location', 'ss.col.location', () => `${ro('Location:', '', 'ss.col.location')}<p class="note">A free-text place name such as UK/London/Floor2. Printer location tracking uses it to offer people the nearest printer.</p>`]], {
        d, apply: () => { const was = s.site; s.desc = d.desc; s.site = d.site || null; if (was !== s.site) S.did(`Subnet ${s.net} now belongs to ${siteName(s.site) || 'no site'}`, '<p>A PC works out which <b>site</b> it is in from its IP address and this list. It then asks DNS for a domain controller <i>in that site</i>. Wrong or missing subnets are the classic cause of "logons are slow in the branch office": the PCs there are being sent to a domain controller in another city.</p>'); S.commit(); }
      });
    }
    if (k === 'link') {
      const l = T.links.find(x => x.id === v), d = { desc: l.desc || '', cost: String(l.cost), every: String(l.every), sites: l.sites.slice() };
      return tabDlg(l.name + ' Properties', [['General', 'ss.link', () => `<div class="ps-big">${J.link}<b>${h(l.name)}</b></div>${fld('Description:', 'desc', d.desc, 'ss.col.desc')}
        <p data-x="ss.link.sites">Sites in this site link:</p><div class="pick-list" data-x="ss.link.sites">${T.sites.map(x => `<label class="pick-row"><input type="checkbox" data-site="${x.id}" ${d.sites.includes(x.id) ? 'checked' : ''}><span>${J.site} ${h(x.name)}</span></label>`).join('')}</div>
        <div class="row2">${fld('Cost:', 'cost', d.cost, 'ss.link.cost')}${fld('Replicate every (minutes):', 'every', d.every, 'ss.link.interval')}</div>
        <button class="btn" id="ss-sched" data-x="ss.link.schedule">Change Schedule…</button>`]], {
        d, wire: m => { m.$$('[data-site]').forEach(c => c.onchange = () => { d.sites = m.$$('[data-site]').filter(x => x.checked).map(x => x.dataset.site); }); const b = m.$('#ss-sched'); if (b) b.onclick = () => S.alert('Schedule for ' + l.name, 'Replication is <b>available</b> at all hours, Sunday to Saturday.<br><br>A company with a slow link to a branch would block the working day here, so that directory traffic only crosses the link at night.'); },
        apply: () => {
          const cost = +d.cost, every = +d.every;
          if (!(cost >= 1 && cost <= 99999) || cost % 1) return stopBox(SSM, 'The cost must be a whole number from 1 to 99999.');
          if (!(every >= 15 && every <= 10080) || every % 1) return stopBox(SSM, 'The replication interval must be between 15 and 10080 minutes.');
          if (T.sites.length > 1 && d.sites.length < 2) return stopBox(SSM, 'A site link must contain at least two sites.');
          Object.assign(l, { desc: d.desc, cost, every: Math.round(every / 15) * 15, sites: d.sites });
          S.did(`Changed site link ${l.name}`, `<p><b>Cost ${cost}</b>: when there are several routes between two sites, replication takes the cheapest. Give a slow or expensive line a higher number.</p><p><b>Every ${l.every} minutes</b>: how often the sites compare notes. Between sites replication is on a timer and compressed; inside a site it is almost immediate.</p>`); S.commit();
        }
      });
    }
    if (k === 'site') {
      const s = site(v), d = { desc: s.desc || '', loc: s.loc || '' };
      return tabDlg(s.name + ' Properties', [['General', 'ss.site', () => `<div class="ps-big">${J.site}<b>${h(s.name)}</b></div>${fld('Description:', 'desc', d.desc, 'ss.col.desc')}<p class="note">Subnets in this site: ${T.subnets.filter(n => n.site === v).map(n => h(n.net)).join(', ') || 'none'}</p>`], ['Location', 'ss.col.location', () => fld('Location:', 'loc', d.loc, 'ss.col.location')]], { d, apply: () => { s.desc = d.desc; s.loc = d.loc; S.commit(); } });
    }
    if (k === 'nss') {
      const s = site(v), d = { ugmc: !!s.ugmc };
      return tabDlg('NTDS Site Settings Properties', [['Site Settings', 'ss.nss', () => `<div class="ps-big">${J.ntds}<b>NTDS Site Settings</b></div>${ro('Description:', '', 'ss.col.desc')}<button class="btn" disabled>Change Schedule…</button>
        <fieldset data-x="ss.nss.istg"><legend>Inter-Site Topology Generator</legend>${ro('Server:', (sitesOf(v)[0] || { name: '' }).name, 'ss.nss.istg')}${ro('Site:', s.name, 'ss.nss.istg')}</fieldset>
        <fieldset data-x="ss.nss.ugmc"><legend>Universal Group Membership Caching</legend>${chk('Enable Universal Group Membership Caching', 'ugmc', d.ugmc, 'ss.nss.ugmc')}${ro('Refresh cache from:', '<Default>', 'ss.nss.ugmc')}</fieldset>`]], {
        d, apply: () => { if (s.ugmc !== d.ugmc) { s.ugmc = d.ugmc; S.did(`${d.ugmc ? 'Enabled' : 'Disabled'} universal group membership caching in ${s.name}`, '<p>A logon needs a <b>global catalog</b> to list the user\'s universal groups. A branch office whose domain controller is not a global catalog can cache those memberships instead, so logons keep working when the line to head office is down.</p><p>With every domain controller already a global catalog — the normal design today — this setting is not needed.</p>'); } S.commit(); }
      });
    }
    if (k === 'lss') return S.alert('Licensing Site Settings Properties', 'Licensing Computer<br><br>Computer: <b>' + h((sitesOf(v)[0] || { name: '' }).name) + '</b><br>Domain: ' + h(dom) + '<br><br>A leftover from Windows 2000 licence logging. Nothing uses it any more.');
    if (k === 'dc') {
      const c = S.obj(v), x = T.dc[v], d = { desc: x.desc || '' };
      return tabDlg(c.name + ' Properties', [['General', 'ss.dc', () => `<div class="ps-big">${I.server}<b>${h(c.name)}</b></div>${fld('Description:', 'desc', d.desc, 'ss.col.desc')}
        <fieldset data-x="ss.dc.transports"><legend>Transports available for inter-site data transfer</legend><div class="row2"><div><div class="pick-list" style="height:64px"><div class="pick-row"><span>SMTP</span></div></div></div><div><p class="note" style="margin:0">This server is a preferred bridgehead server for the following transports:</p><div class="pick-list" style="height:44px"></div></div></div></fieldset>
        ${ro('Computer:', c.name, 'ss.dc')}${ro('Domain:', dom, 'ss.col.domain')}${ro('DC Type:', x.gc ? 'Global Catalog' : 'Domain Controller', 'ss.col.dctype')}`],
        ['Object', 'ss.dc.object', () => `${ro('Canonical name of object:', `${dom}/Configuration/Sites/${siteName(x.site)}/Servers/${c.name}`, 'ss.dc.object')}${ro('Object class:', 'Server', 'ss.dc.object')}${ro('Created:', S.fmtDate(c.created), 'ss.dc.object')}${ro('Update Sequence Numbers (USNs) — current:', String(12000 + hash(c.id) % 4000), 'ss.dc.object')}`]], { d, apply: () => { x.desc = d.desc; S.commit(); } });
    }
    if (k === 'ntds') {
      const c = S.obj(v), x = T.dc[v], d = { gc: !!x.gc }, others = DCIDS.filter(o => o !== v && S.obj(o)).map(o => S.obj(o));
      const rep = cs => `<div class="pick-list" style="height:70px">${cs.map(o => `<div class="pick-row"><span>${I.server} ${h(o.name)}</span><em>${h(siteName(T.dc[o.id].site))}</em></div>`).join('')}</div>`;
      return tabDlg('NTDS Settings Properties', [['General', 'ss.ntds', () => `<div class="ps-big">${J.ntds}<b>NTDS Settings</b></div>${ro('Description:', '', 'ss.col.desc')}${ro('Query Policy:', '', 'ss.ntds')}${ro('DNS Alias:', guid(c.id + 'ntds') + '._msdcs.' + dom, 'ss.ntds.alias')}
        ${chk('Global Catalog', 'gc', d.gc, 'ss.ntds.gc')}<p class="note">The amount of time it will take to publish the Global Catalog varies depending on your replication topology.</p>`],
        ['Connections', 'ss.ntds.connections', () => `<p data-x="ss.conn">Replicate From:</p>${rep(others)}<p data-x="ss.conn">Replicate To:</p>${rep(others)}`]], {
        d, apply: () => {
          if (d.gc === !!x.gc) return;
          if (!d.gc && !dcList().some(o => o.id !== v && T.dc[o.id].gc)) return warnBox(SSM, 'This is the only global catalog in the forest. Without a global catalog nobody can log on, and Exchange and Microsoft 365 synchronisation stop working. Make another domain controller a global catalog first.');
          x.gc = d.gc;
          S.did(`${c.name} is ${d.gc ? 'now' : 'no longer'} a global catalog`, '<p>A <b>global catalog</b> (GC) holds a searchable copy of every object in the forest. Logons need one (to work out universal group membership), and so do Outlook\'s address book and searches for people.</p><p>In a single-domain forest like this one, the advice is simple: make <b>every</b> domain controller a global catalog.</p>'); S.commit();
        }
      });
    }
    if (k === 'conn') {
      const to = S.obj(v), from = S.obj(w);
      return tabDlg('<automatically generated> Properties', [['General', 'ss.conn', () => `<div class="ps-big">${J.conn}<b>&lt;automatically generated&gt;</b></div>${ro('Description:', '', 'ss.col.desc')}${ro('Transport:', 'RPC', 'ss.conn.transport')}<button class="btn" disabled>Change Schedule…</button>
        <fieldset data-x="ss.conn.from"><legend>Replicate from</legend>${ro('Server:', from.name, 'ss.conn.from')}${ro('Site:', siteName(T.dc[w].site), 'ss.conn.fromsite')}${ro('Replicated Naming Context(s):', `${dom}; Configuration; Schema; ForestDnsZones; DomainDnsZones`, 'ss.conn.nc')}${ro('Partially Replicated Naming Context(s):', '', 'ss.conn.nc')}</fieldset>
        <p class="note" data-x="ss.conn.last">Last successful replication to ${h(to.name)}: <b>${S.fmtDate(T.dc[v].last)}</b>${T.dc[v].fails ? ` · <span style="color:#b22222">${T.dc[v].fails} consecutive failure(s)</span>` : ''}</p>`]], { d: {} });
    }
    if (id === 'root') return changeDC();
    S.alert(SSM, 'Select a site, a subnet, a site link, a server or a connection first, then choose Properties.');
  }
  // A GUID that is always the same for the same thing (so it looks stable, as a real one is).
  function guid(seed) { let x = hash(seed), out = ''; for (let i = 0; i < 32; i++) { x = (x * 1103515245 + 12345) % 2147483648; out += (x >> 8 & 15).toString(16); } return [out.slice(0, 8), out.slice(8, 12), '4' + out.slice(13, 16), 'a' + out.slice(17, 20), out.slice(20)].join('-'); }

  function newSite() {
    const T = SS();
    const m = S.modal({
      title: 'New Object - Site', width: 420, body: `<div class="frm"><div class="create-in" data-x="ss.m.newsite">${J.site}<span>Create in: &nbsp; ${h(dom)}/Configuration/Sites</span></div>${fld('Name:', 'name', '', 'ss.m.newsite')}
        <p data-x="ss.link">Select a site link object for this site. Site link objects are located in the Sites/Inter-Site Transports container.</p>
        <div class="pick-list" data-x="ss.link">${T.links.map((l, i) => `<label class="pick-row"><input type="radio" name="sl" value="${l.id}" ${i ? '' : 'checked'}><span>${J.link} ${h(l.name)}</span><em>IP</em></label>`).join('')}</div></div>`,
      buttons: [{
        label: 'OK', primary: true, onClick: () => {
          const name = val(m, 'name'), l = T.links.find(x => x.id === (m.$('input[name=sl]:checked') || {}).value);
          if (!name) return false;
          if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,62}$/.test(name)) return stopBox(SSM, 'The site name can contain only letters, digits and hyphens.');
          if (T.sites.some(s => s.name.toLowerCase() === name.toLowerCase())) return stopBox(SSM, 'A site with this name already exists.');
          const s = { id: S.uid('st'), name, desc: '', loc: '', ugmc: false }; T.sites.push(s); if (l && !l.sites.includes(s.id)) l.sites.push(s.id);
          sui.open.sites = 1; sui.sel = 'site:' + s.id; sui.pick = null;
          S.did(`Created site ${name}`, '<p>A <b>site</b> stands for one physical place with fast network inside it — usually one office. Sites do two jobs: they steer each PC to a <b>nearby</b> domain controller, and they tell domain controllers in different places to replicate on a <b>schedule</b> instead of constantly.</p><p>An empty site does nothing yet. It needs its subnets, and normally a domain controller.</p>'); S.commit();
          S.alert(ADDS, `Site <b>${h(name)}</b> has been created. To finish configuration of ${h(name)}:<br><br>• Ensure that ${h(name)} is linked to other sites with site links as appropriate.<br>• Add subnets for ${h(name)} to the Subnets container.<br>• Install one or more domain controllers in ${h(name)}, or move existing domain controllers into the site.<br><br>You will not see this message again until the next time you start ${SSM}.`);
        }
      }, { label: 'Cancel' }]
    });
  }
  function renameSite(v) {
    const s = site(v), m = S.modal({
      title: 'Rename site', width: 360, body: `<div class="frm">${fld('New name:', 'name', s.name, 'ss.m.rename')}</div>`,
      buttons: [{ label: 'OK', primary: true, onClick: () => { const name = val(m, 'name'); if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,62}$/.test(name)) return stopBox(SSM, 'The site name can contain only letters, digits and hyphens.'); if (SS().sites.some(x => x !== s && x.name.toLowerCase() === name.toLowerCase())) return stopBox(SSM, 'A site with this name already exists.'); const was = s.name; s.name = name; S.did(`Renamed site ${was} to ${name}`, '<p>Renaming the first site from <i>Default-First-Site-Name</i> to the name of the office is good housekeeping. Domain controllers re-register their DNS records under the new name within minutes; nothing else changes.</p>'); S.commit(); } }, { label: 'Cancel' }]
    });
  }
  function newSubnet() {
    const T = SS();
    const m = S.modal({
      title: 'New Object - Subnet', width: 440, body: `<div class="frm"><div class="create-in" data-x="ss.m.newsubnet">${J.subnet}<span>Create in: &nbsp; ${h(dom)}/Configuration/Sites/Subnets</span></div>
        <p class="note" data-x="ss.sub.prefix">Enter the address prefix using network prefix notation (address/prefix length), where the prefix length indicates the number of fixed bits. You can enter either an IPv4 or an IPv6 subnet prefix.<br>IPv4 example: 157.54.208.0/20</p>
        ${fld('Prefix:', 'net', '', 'ss.sub.prefix')}${ro('Prefix name in Active Directory Domain Services:', '', 'ss.sub.prefix')}
        <p data-x="ss.sub.site">Select a site object for this prefix.</p><div class="pick-list" data-x="ss.sub.site">${T.sites.map((s, i) => `<label class="pick-row"><input type="radio" name="st" value="${s.id}" ${i ? '' : 'checked'}><span>${J.site} ${h(s.name)}</span></label>`).join('')}</div></div>`,
      buttons: [{
        label: 'OK', primary: true, onClick: () => {
          const net = val(m, 'net'), mm = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/.exec(net), st = (m.$('input[name=st]:checked') || {}).value;
          if (!mm || mm.slice(1, 5).some(n => +n > 255) || +mm[5] > 32 || +mm[5] < 1) return stopBox(SSM, 'The prefix is not valid. Type the network address, a slash and the prefix length, for example 10.10.50.0/24.');
          if (+mm[5] >= 24 && +mm[4] !== 0 && +mm[5] === 24) return stopBox(SSM, `The prefix ${h(net)} has host bits set. For a /24 network the last number must be 0, for example ${mm[1]}.${mm[2]}.${mm[3]}.0/24.`);
          if (T.subnets.some(s => s.net === net)) return stopBox(SSM, 'Windows cannot create the object because: An object with this name already exists.');
          const s = { id: S.uid('n'), net, site: st, desc: '' }; T.subnets.push(s); sui.sel = 'subnets'; sui.pick = 'sub:' + s.id;
          S.did(`Added subnet ${net} to ${siteName(st)}`, '<p>Every range of IP addresses the company uses should be listed here and tied to a site. When the network team adds a new VLAN or opens an office and nobody adds the subnet, the PCs there log a <b>NETLOGON 5807</b> warning on the domain controllers and may be served by a domain controller far away.</p>'); S.commit();
        }
      }, { label: 'Cancel' }]
    });
    const inp = m.$('[data-f=net]'), out = m.$$('input[disabled]')[0]; if (inp && out) inp.oninput = () => { out.value = inp.value.trim(); };
  }
  function newLink() {
    const T = SS();
    if (T.sites.length < 2) return warnBox(SSM, 'A site link connects two or more sites, and this forest has only one site. Create a second site first (right-click Sites › New Site…).');
    const m = S.modal({
      title: 'New Object - Site Link', width: 440, body: `<div class="frm"><div class="create-in" data-x="ss.m.newlink">${J.link}<span>Create in: &nbsp; ${h(dom)}/Configuration/Sites/Inter-Site Transports/IP</span></div>${fld('Name:', 'name', '', 'ss.m.newlink')}
        <p data-x="ss.link.sites">Sites in this site link (a site link must contain at least two sites):</p><div class="pick-list" data-x="ss.link.sites">${T.sites.map(s => `<label class="pick-row"><input type="checkbox" data-site="${s.id}"><span>${J.site} ${h(s.name)}</span></label>`).join('')}</div></div>`,
      buttons: [{
        label: 'OK', primary: true, onClick: () => {
          const name = val(m, 'name'), ss = m.$$('[data-site]').filter(x => x.checked).map(x => x.dataset.site);
          if (!name) return false;
          if (T.links.some(l => l.name.toLowerCase() === name.toLowerCase())) return stopBox(SSM, 'A site link with this name already exists.');
          if (ss.length < 2) return stopBox(SSM, 'A site link must contain at least two sites.');
          const l = { id: S.uid('l'), name, desc: '', sites: ss, cost: 100, every: 180 }; T.links.push(l); sui.open.ist = 1; sui.sel = 'ip'; sui.pick = 'link:' + l.id;
          S.did(`Created site link ${name}`, '<p>A <b>site link</b> says "these sites can reach each other, at this cost, this often". It models the WAN line between two offices. New links start at cost 100 and replicate every 180 minutes — open its Properties to change that.</p>'); S.commit();
        }
      }, { label: 'Cancel' }]
    });
  }
  function moveDC(v) {
    const T = SS(), c = S.obj(v);
    const m = S.modal({
      title: 'Move Server', width: 380, body: `<div class="frm"><p data-x="ss.m.move">Select the site that should contain this server:</p><div class="pick-list tall">${T.sites.map(s => `<label class="pick-row"><input type="radio" name="mv" value="${s.id}" ${T.dc[v].site === s.id ? 'checked' : ''}><span>${J.site} ${h(s.name)}</span></label>`).join('')}</div></div>`,
      buttons: [{
        label: 'OK', primary: true, onClick: () => {
          const to = (m.$('input[name=mv]:checked') || {}).value; if (!to || to === T.dc[v].site) return;
          T.dc[v].site = to; sui.open['site:' + to] = 1; sui.open['servers:' + to] = 1; sui.sel = 'servers:' + to; sui.pick = 'dc:' + v;
          S.did(`Moved ${c.name} to site ${siteName(to)}`, `<p>The server object moved; the server itself did not. A domain controller belongs in the site whose subnet its own IP address (${h(c.ip)}) is in — otherwise it advertises itself to the wrong office.</p><p>It now replicates with the domain controllers of its old site only on the site link's schedule, not within seconds.</p>`); S.commit();
        }
      }, { label: 'Cancel' }]
    });
  }

  // "Change Domain Controller…" — the same dialog in Sites and Services, Domains and Trusts and the Administrative Center.
  function changeDC() {
    const a = AX();
    const m = S.modal({
      title: 'Change Directory Server', width: 520, body: `<div class="frm">${ro('Current Directory Server:', SRV(), 'dt.m.changedc')}
        <p data-x="dt.m.changedc">Change to:</p><label class="ck"><input type="radio" name="cd" value="any"><span>Any writable Domain Controller</span></label><label class="ck"><input type="radio" name="cd" value="this" checked><span>This Domain Controller or AD LDS instance</span></label>
        <div class="mmc-list srvad-dcpick" data-x="dt.m.changedc"><table><thead><tr><th>Name</th><th>Site</th><th>DC Type</th><th>DC Version</th><th>Status</th></tr></thead><tbody>${dcList().map(c => `<tr data-id="${c.id}" class="${a.dc === c.id ? 'sel' : ''}"><td><span class="ti">${I.server}</span>${h(fq(c))}</td><td>${h(siteName(SS().dc[c.id].site))}</td><td>${SS().dc[c.id].gc ? 'GC' : 'DC'}</td><td>Windows Server 2022</td><td>${dcUp(c) ? 'Online' : 'Unavailable'}</td></tr>`).join('')}</tbody></table></div>
        <label class="ck"><input type="checkbox" disabled><span>Save this setting for the current console</span></label></div>`,
      buttons: [{
        label: 'OK', primary: true, onClick: () => {
          const id = pick, c = S.obj(id);
          if (!dcUp(c)) return stopBox(ADDS, `The specified domain controller could not be contacted.<br><br><b>${h(fq(c))}</b><br><br>The server is not operational.`);
          if (id !== a.dc) { a.dc = id; S.did(`The AD consoles are now connected to ${c.name}`, '<p>Every domain controller holds a full, writable copy of the directory, so it rarely matters which one a console talks to. It matters when you are <b>troubleshooting replication</b> ("is the change on DC02 yet?") and when you want to <b>transfer an operations master role</b>: you connect to the server that should receive it.</p>'); S.commit(); }
        }
      }, { label: 'Cancel' }]
    });
    let pick = a.dc;
    m.$$('tr[data-id]').forEach(r => r.onclick = () => { pick = r.dataset.id; m.$$('tr[data-id]').forEach(x => x.classList.toggle('sel', x === r)); });
  }

  // ===========================================================================
  // 2. ACTIVE DIRECTORY DOMAINS AND TRUSTS
  // ===========================================================================
  const DTM = 'Active Directory Domains and Trusts';
  const tui = { sel: 'root', open: { root: 1 }, pick: null, back: [], fwd: [] };
  const PARTNER = 'kestrel-freight.com';        // the one outside domain the practice trust wizard can find
  S.views.domain = {
    render(root) {
      const n = (id, d, icon, label, x, k) => node(tui, id, d, icon, label, x, k);
      root.innerHTML = mmc({
        app: 'domain', p: 'dt', title: DTM,
        tree: `<div class="tn top ${tui.sel === 'root' ? 'sel' : ''}" data-act="sel" data-id="root" data-x="dt.root"><span class="tw ${tui.open.root ? 'open' : ''}" data-act="tog" data-id="root">${tui.open.root ? '◢' : '▷'}</span><span class="ti">${S.app('domain', 16)}</span>${h(DTM)} [ ${h(SRV())} ]</div>` + (tui.open.root ? n('dom', 1, S.ic('domain'), dom, 'dt.domain') : ''),
        right: tui.sel === 'root' ? list('domain', [['Name', 'dt.col.name'], ['Type', 'dt.col.type']], [tr(tui, 'dom', 'dt.domain', S.ic('domain'), [h(dom), 'domainDNS'])]) : list('domain', [['Name', 'dt.col.name'], ['Type', 'dt.col.type']], [], 'There are no items to show in this view. Right-click the domain and choose Properties to see its trusts.'),
        tools: tb('back', 'back', 'Back', 'dt.tb.back', !tui.back.length) + tb('fwd', 'fwd', 'Forward', 'dt.tb.back', !tui.fwd.length) + tb('up', 'up', 'Up one level', 'dt.tb.back', tui.sel === 'root') + '<span class="tsep"></span>' + tb('props', 'props', 'Properties', 'dt.m.props') + tb('refresh', 'refresh', 'Refresh', 'dt.tb.refresh') + tb('help', 'help', 'Help', 'dt.window'),
        status: `<span>${h(SRV())}</span><span>Forest: ${h(dom)} · ${AX().trusts.length} trust${AX().trusts.length === 1 ? '' : 's'}</span><span>Tip: right-click the top line for UPN suffixes and the operations master</span>`
      });
      root.onclick = e => { const a = e.target.closest('[data-act]'); if (a) return dtAct(a.dataset.act, a.dataset.id, e, a); pickRow(tui, root, e); };
      root.ondblclick = e => { const r = e.target.closest('tr[data-id]'); if (r) { go(tui, 'dom'); S.render('domain'); } };
      root.oncontextmenu = e => { e.stopPropagation(); const r = pickRow(tui, root, e), tn = e.target.closest('.tn[data-id]'); if (r) S.ctx(e, dtMenu(r.dataset.id)); else if (tn) S.ctx(e, dtMenu(tn.dataset.id)); else if (e.target.closest('.mmc-list')) S.ctx(e, dtMenu(tui.sel)); };
    }
  };
  function dtAct(name, id, e, el) {
    if (stdMenu(name, e, el, { app: 'domain', p: 'dt', name: DTM })) return;
    const t = tui.pick || tui.sel;
    if (name === 'm-action') return S.ctx(e, dtMenu(t), el);
    if (name === 'help') return S.explain('dt.window', true);
    if (name === 'props') return t === 'dom' ? domainProps(0) : forestProps();
    if (name === 'sel') go(tui, id);
    else if (name === 'tog') tui.open[id] = !tui.open[id];
    else if (name === 'back') step(tui, tui.back, tui.fwd);
    else if (name === 'fwd') step(tui, tui.fwd, tui.back);
    else if (name === 'up') go(tui, 'root');
    else if (name === 'refresh') S.toast('Read again from ' + h(SRV()) + '.', '', DTM);
    S.render('domain');
  }
  function dtMenu(id) {
    const refresh = { label: 'Refresh', x: 'dt.tb.refresh', onClick: () => S.render('domain') };
    if (id === 'dom') return [{ label: 'Manage', x: 'dt.m.manage', onClick: () => S.go('ad') }, { label: 'Raise Domain Functional Level…', x: 'dt.m.raisedomain', onClick: () => raiseLevel('domain') }, { sep: 1 }, refresh, { sep: 1 }, { label: 'Properties', bold: true, x: 'dt.m.props', onClick: () => domainProps(0) }];
    return [{ label: 'Change Forest…', disabled: true }, { label: 'Change Active Directory Domain Controller…', x: 'dt.m.changedc', onClick: changeDC }, { label: 'Operations Master…', x: 'dt.m.opmaster', onClick: opMaster }, { label: 'Raise Forest Functional Level…', x: 'dt.m.raiseforest', onClick: () => raiseLevel('forest') }, { sep: 1 }, refresh, { sep: 1 }, { label: 'Properties', bold: true, x: 'dt.m.props', onClick: forestProps }];
  }
  function raiseLevel(what) {
    const a = AX(), forest = what === 'forest';
    S.modal({
      title: forest ? 'Raise forest functional level' : 'Raise domain functional level', width: 430,
      body: `<div class="frm">${ro(forest ? 'Forest name:' : 'Domain name:', dom, forest ? 'dt.m.raiseforest' : 'dt.m.raisedomain')}${ro(forest ? 'Current forest functional level:' : 'Current domain functional level:', forest ? a.ffl : a.dfl, 'dt.level')}
        <div class="msg" style="min-width:0;margin-top:10px" data-x="dt.level">${S.ic('info', 32)}<div>This ${what} is operating at the highest possible functional level.<br><br>For more information on ${what} functional levels, click Help.</div></div></div>`,
      buttons: [{ label: 'OK', primary: true }, { label: 'Help', onClick: () => { S.explain('dt.level', true); return false; } }]
    });
  }
  function opMaster() {
    const a = AX(), holder = S.obj(a.fsmo.naming), me = myDC();
    const m = S.modal({
      title: 'Operations Master', width: 440,
      body: `<div class="frm"><p data-x="dt.m.opmaster">The domain naming operations master ensures that domain names are unique. Only one Active Directory Domain Controller in the enterprise performs this role.</p>
        ${ro('Domain naming operations master:', fq(holder), 'dt.m.opmaster')}<p data-x="dt.op.change">To transfer the domain naming master role to the following computer, click Change.</p>
        <span class="inline"><input type="text" value="${h(fq(me))}" disabled><button class="btn" id="dt-opch" data-x="dt.op.change">Change…</button></span></div>`,
      buttons: [{ label: 'Close', primary: true }]
    });
    m.$('#dt-opch').onclick = () => {
      if (me.id === holder.id) return stopBox(DTM, 'The current Active Directory Domain Controller is the operations master. To transfer the operations master role to another computer, you must first connect to it.');
      S.confirm(DTM, 'Are you sure you want to transfer the operations master role to a different computer?', () => {
        if (!dcUp(holder)) return stopBox(DTM, `The transfer of the operations master role cannot be performed because: The requested FSMO operation failed. The current FSMO holder could not be contacted.<br><br>(If ${h(holder.name)} is gone for good, the role has to be <b>seized</b> with ntdsutil or Move-ADDirectoryServerOperationMasterRole -Force.)`);
        a.fsmo.naming = me.id;
        S.did(`Transferred the domain naming master to ${me.name}`, `<p>Five special jobs in Active Directory are done by exactly one domain controller each — the <b>FSMO</b> (flexible single master operations) roles. The <b>domain naming master</b> is the one that must be reachable to add or remove a domain in the forest. It is forest-wide, and it is hardly ever needed.</p><p>A role is <b>transferred</b> before a planned shutdown of its holder; it is <b>seized</b> only when the holder is dead and never coming back.</p>`);
        S.commit(); m.close(); S.alert(DTM, 'The operations master was successfully transferred.');
      });
    };
  }
  function forestProps() {
    const a = AX(), d = { upn: a.upn.slice(), add: '' };
    let sel = null;
    const dlg = tabDlg(DTM + ' [ ' + SRV() + ' ] Properties', [['UPN Suffixes', 'dt.upn', () => `<p data-x="dt.upn">The names of the current domain and the root domain are the default user principal name (UPN) suffixes. Adding alternative domain names provides additional logon security and simplifies user logon names.</p>
        <p>If you want alternative UPN suffixes to appear during user creation, add them to the following list.</p>
        <label data-x="dt.upn.add">Alternative UPN suffixes:<span class="inline"><input type="text" id="dt-upn" value="${h(d.add)}"><button class="btn" id="dt-upnadd" data-x="dt.upn.add">Add</button></span></label>
        <div class="pick-list" data-x="dt.upn.list">${d.upn.map(u => `<div class="pick-row up ${sel === u ? 'sel' : ''}" data-u="${h(u)}"><span>${h(u)}</span>${u === S.MAIL ? '<em>used by every staff account</em>' : ''}</div>`).join('') || '<div class="pick-none">No alternative suffixes. Users can only sign in as name@' + h(dom) + '.</div>'}</div>
        <div class="btnrow"><button class="btn" id="dt-upnrem" data-x="dt.upn.remove">Remove</button></div>`]], {
      d, width: 440,
      wire: m => {
        const inp = m.$('#dt-upn'); inp.oninput = () => { d.add = inp.value; };
        m.$('#dt-upnadd').onclick = () => { const v = d.add.trim().toLowerCase().replace(/^@/, ''); if (!v) return; if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(v)) return stopBox(DTM, 'The suffix is not a valid domain name. Type it like a DNS name, for example brightwave.co.uk.'); if (d.upn.includes(v) || v === dom) return stopBox(DTM, 'This UPN suffix is already in the list.'); d.upn.push(v); d.add = ''; m.draw(); };
        m.$$('.up').forEach(r => r.onclick = () => { sel = r.dataset.u; m.draw(); });
        m.$('#dt-upnrem').onclick = () => { if (!sel) return; if (sel === S.MAIL) return warnBox(DTM, `<b>${h(sel)}</b> is the suffix every staff account signs in with (name@${h(sel)}), and it is the domain that is verified in Microsoft 365. If you remove it, those accounts keep their UPN but it becomes "non-routable", new users cannot be given it, and Entra Connect starts renaming people to an .onmicrosoft.com address.<br><br>The simulator will not remove it.`); d.upn = d.upn.filter(u => u !== sel); sel = null; m.draw(); };
      },
      apply: () => {
        const added = d.upn.filter(u => !a.upn.includes(u)), gone = a.upn.filter(u => !d.upn.includes(u));
        if (!added.length && !gone.length) return;
        a.upn = d.upn.slice();
        S.did('Changed the alternative UPN suffixes', `${added.length ? `<p>Added: <b>${added.map(h).join(', ')}</b>.</p>` : ''}${gone.length ? `<p>Removed: <b>${gone.map(h).join(', ')}</b>.</p>` : ''}<p>A <b>UPN</b> is the e-mail-style logon name, <code>name@suffix</code>. The domain here is <code>${h(dom)}</code>, which is not a real internet domain, so the company added its mail domain as an extra suffix. That is why people sign in to Windows <i>and</i> Microsoft 365 with their e-mail address.</p><p>A new suffix only appears in the drop-down when creating or editing a user; existing users are not changed.</p>`);
        S.commit();
      }
    });
    return dlg;
  }
  const TDIR = { both: 'Two-way', in: 'One-way: incoming', out: 'One-way: outgoing' };
  function domainProps(start) {
    const a = AX();
    let sel = null;
    const rowsOf = dirs => a.trusts.filter(t => dirs.includes(t.dir)).map(t => `<tr data-t="${h(t.name)}" class="${sel === t.name ? 'sel' : ''}" data-x="dt.trust"><td><span class="ti">${J.trust}</span>${h(t.name)}</td><td>${h(t.type)}</td><td>${t.transitive ? 'Yes' : 'No'}</td></tr>`).join('') || '<tr class="empty"><td colspan="3" style="padding:8px">(none)</td></tr>';
    const tbl = (title, dirs, x) => `<p data-x="${x}">${title}</p><div class="mmc-list srvad-trusts" data-x="${x}"><table><thead><tr><th>Domain Name</th><th>Trust Type</th><th>Transitive</th></tr></thead><tbody>${rowsOf(dirs)}</tbody></table></div>`;
    const m = tabDlg(dom + ' Properties', [
      ['General', 'dt.domain', () => `<div class="ps-big">${S.ic('domain', 32)}<b>${h(dom)}</b></div>${ro('Domain name (pre-Windows 2000):', S.NETBIOS, 'dt.dom.netbios')}${ro('Description:', '', 'dt.col.name')}${ro('Domain functional level:', a.dfl, 'dt.level')}${ro('Forest functional level:', a.ffl, 'dt.level')}`],
      ['Trusts', 'dt.trusts', () => `${tbl('Domains trusted by this domain (outgoing trusts):', ['both', 'out'], 'dt.trust.out')}${tbl('Domains that trust this domain (incoming trusts):', ['both', 'in'], 'dt.trust.in')}
        <div class="btnrow"><button class="btn" id="dt-tprops" data-x="dt.trust">Properties…</button><button class="btn" id="dt-trem" data-x="dt.trust.remove">Remove</button><button class="btn" id="dt-tnew" data-x="dt.trust.new">New Trust…</button></div>`],
      ['Managed By', 'dt.dom.managedby', () => `${ro('Name:', '', 'dt.dom.managedby')}<div class="btnrow"><button class="btn" disabled>Change…</button><button class="btn" disabled>Properties</button><button class="btn" disabled>Clear</button></div>${ro('Office:', '', 'dt.dom.managedby')}${ro('Telephone number:', '', 'dt.dom.managedby')}<p class="note">Documentation only: who to ask about this domain. It grants nobody any rights.</p>`]], {
      d: {}, width: 470,
      wire: mm => {
        mm.$$('tr[data-t]').forEach(r => r.onclick = () => { sel = r.dataset.t; mm.draw(); });
        const nw = mm.$('#dt-tnew'); if (!nw) return;
        nw.onclick = () => newTrust(() => mm.draw());
        mm.$('#dt-trem').onclick = () => { const t = a.trusts.find(x => x.name === sel); if (!t) return S.alert(DTM, 'Select a trust in one of the lists first.'); S.confirm(ADDS, `Do you want to remove the trust with <b>${h(t.name)}</b> from the local domain only? (The other side must be removed by an administrator of ${h(t.name)}.)`, () => { a.trusts = a.trusts.filter(x => x !== t); sel = null; S.did(`Removed the trust with ${t.name}`, '<p>From now on, accounts of that domain are strangers again: they cannot be given access here, and cannot log on here. Permissions that named them stay on the folders as unresolvable SIDs.</p>'); S.commit(); mm.draw(); }); };
        mm.$('#dt-tprops').onclick = () => { const t = a.trusts.find(x => x.name === sel); if (!t) return S.alert(DTM, 'Select a trust in one of the lists first.'); S.modal({ title: t.name + ' Properties', width: 420, body: `<div class="frm">${ro('This Domain:', dom, 'dt.trust')}${ro('Other Domain:', t.name, 'dt.trust')}${ro('Trust type:', t.type, 'dt.trust.type')}${ro('Direction of trust:', TDIR[t.dir], 'dt.trust.dir')}${ro('Transitivity of trust:', t.transitive ? 'The trust is transitive: users from indirectly trusted domains within the enterprise may authenticate in the trusting domain.' : 'This trust is non-transitive. Only users from the directly trusted domain may authenticate in the trusting domain.', 'dt.trust.type')}${ro('Authentication:', t.auth === 'sel' ? 'Selective authentication' : 'Domain-wide authentication', 'dt.trust.auth')}<div class="btnrow"><button class="btn" id="dt-tval" data-x="dt.trust.validate">Validate</button></div></div>`, buttons: [{ label: 'OK', primary: true }] }).$('#dt-tval').onclick = () => S.alert(ADDS, `The trust has been validated. It is in place and active.<br><br>(Validation checks that both sides still agree on the trust password — the secret the two domains share.)`); };
      }
    });
    if (start) { m.$$('[data-tab]')[start].click(); }
    return m;
  }
  // The New Trust Wizard. It only "finds" one outside domain: the freight partner the sales team works with.
  function newTrust(after) {
    const a = AX(), d = { name: '', type: 'External', dir: 'both', sides: 'this', auth: 'all', pw: '', pw2: '' };
    let step = 0;
    const PAGES = ['Welcome to the New Trust Wizard', 'Trust Name', 'Trust Type', 'Direction of Trust', 'Sides of Trust', 'Outgoing Trust Authentication Level', 'Trust Password', 'Trust Selections Complete', 'Completing the New Trust Wizard'];
    const rad = (f, v, label, x, note) => `<label class="ck" data-x="${x}"><input type="radio" name="${f}" value="${v}" ${d[f] === v ? 'checked' : ''}><span><b>${label}</b>${note ? '<br><span class="note">' + note + '</span>' : ''}</span></label>`;
    const m = S.modal({ title: 'New Trust Wizard', width: 520, body: '', buttons: [{ label: '< Back', onClick: () => { if (step > 0) { step--; draw(); } return false; } }, { label: 'Next >', primary: true, onClick: () => next() }, { label: 'Cancel' }] });
    function draw() {
      const body = [
        `<p data-x="dt.trust.new">This wizard helps you create trust relationships. A trust relationship gives users in one domain the ability to access resources in another domain.</p><p>You can create trust relationships between domains in the same forest, between forests, and with Kerberos realms.</p><p class="simtip">Practice: Brightwave's freight partner would like its staff to open one share here. Their domain is <b>${PARTNER}</b>.</p>`,
        `<p data-x="dt.trust.name">You can create a trust by using a NetBIOS or DNS name.</p>${fld('Type the name of the domain, forest, or realm for this trust. If you type the name of a forest, you must type a DNS name.<br><br>Name:', 'name', d.name, 'dt.trust.name')}`,
        `<p>This domain is a forest root domain. If the specified domain qualifies, you can create a forest trust.</p>${rad('type', 'External', 'External trust', 'dt.trust.type', 'An external trust is a nontransitive trust between a domain and another domain outside the forest. A nontransitive trust is bounded by the domains in the relationship.')}${rad('type', 'Forest', 'Forest trust', 'dt.trust.type', 'A forest trust is a transitive trust between two forests that allows users in any of the domains in one forest to be authenticated in any of the domains in the other forest.')}`,
        `<p>You can create one-way or two-way trusts.</p>${rad('dir', 'both', 'Two-way', 'dt.trust.dir', 'Users in this domain can be authenticated in the specified domain, and users in the specified domain can be authenticated in this domain.')}${rad('dir', 'in', 'One-way: incoming', 'dt.trust.dir', 'Users in this domain can be authenticated in the specified domain.')}${rad('dir', 'out', 'One-way: outgoing', 'dt.trust.dir', 'Users in the specified domain can be authenticated in this domain.')}`,
        `<p>If you have appropriate permissions in both domains, you can create both sides of the trust relationship.</p>${rad('sides', 'this', 'This domain only', 'dt.trust.sides', 'This option creates the trust relationship in the local domain. An administrator of the other domain creates the matching side, using the same trust password.')}${rad('sides', 'both', 'Both this domain and the specified domain', 'dt.trust.sides', 'To create the trust in both domains you must have trust creation privileges in the specified domain.')}`,
        `<p>Users in the specified domain can be authenticated to use all of the resources in the local domain or only those resources that you specify.</p>${rad('auth', 'all', 'Domain-wide authentication', 'dt.trust.auth', 'Windows will automatically authenticate users from the specified domain for all resources in the local domain. This option is preferred when both domains belong to the same organization.')}${rad('auth', 'sel', 'Selective authentication', 'dt.trust.auth', 'Windows will not automatically authenticate users from the specified domain for any resources in the local domain. After you finish this wizard, grant individual access to each server that you want to make available. This option is preferred if the domains belong to different organizations.')}`,
        `<p data-x="dt.trust.password">Passwords are used by Active Directory Domain Controllers to confirm trust relationships.</p><p>Type a password for this trust. The same password must be used when creating this trust relationship in the specified domain. After the trust is created, the trust password is periodically updated for security purposes.</p><label data-x="dt.trust.password">Trust password:<input type="password" data-f="pw" value="${h(d.pw)}" autocomplete="off"></label><label data-x="dt.trust.password">Confirm trust password:<input type="password" data-f="pw2" value="${h(d.pw2)}" autocomplete="off"></label><p class="simtip">Simulation: make one up — nothing real is protected by it.</p>`,
        `<p>The New Trust Wizard is ready to create the trust.</p><div class="summary" data-x="dt.trust">This domain: ${h(dom)}<br>Specified domain: ${h(d.name)}<br><br>Direction:<br>${TDIR[d.dir]}<br><br>Trust type: ${d.type}<br>Transitive: ${d.type === 'Forest' ? 'Yes' : 'No'}<br><br>${d.dir !== 'in' ? 'Outgoing trust authentication level: ' + (d.auth === 'sel' ? 'Selective authentication' : 'Domain-wide authentication') + '<br><br>' : ''}Sides of trust: Create the trust for ${d.sides === 'both' ? 'both domains' : 'this domain only'}.</div>`,
        `<p>You have successfully completed the New Trust Wizard.</p><div class="summary">The trust relationship was successfully created.<br><br>Specified domain: ${h(d.name)}<br>Direction: ${TDIR[d.dir]}<br>Trust type: ${d.type}</div>${d.sides === 'this' ? '<p class="note">The trust will not work until an administrator of ' + h(d.name) + ' creates the other side with the same trust password.</p>' : ''}`];
      m.body.innerHTML = `<div class="frm srvad-wiz"><h4>${PAGES[step]}</h4>${body[step]}</div>`;
      m.$$('.modal-foot .btn')[0].disabled = step === 0 || step === 8; m.$$('.modal-foot .btn')[1].textContent = step === 8 ? 'Finish' : 'Next >'; m.$$('.modal-foot .btn')[2].disabled = step === 8;
      m.$$('[data-f]').forEach(i => i.oninput = () => { d[i.dataset.f] = i.value; });
      m.$$('input[type=radio]').forEach(r => r.onchange = () => { d[r.name] = r.value; });
      const first = m.$('input[type=text], input[type=password]'); if (first) first.focus();
    }
    function next() {
      if (step === 1) {
        d.name = d.name.trim().toLowerCase();
        if (!d.name) return false;
        if (d.name === dom || d.name === S.NETBIOS.toLowerCase()) return stopBox('New Trust Wizard', 'The name you entered is the name of the local domain. A domain cannot trust itself.');
        if (a.trusts.some(t => t.name === d.name)) return stopBox('New Trust Wizard', 'The trust relationship cannot be created because a trust with the specified domain already exists.');
        if (d.name !== PARTNER) return stopBox('New Trust Wizard', `The New Trust Wizard cannot continue because the specified domain cannot be contacted.<br><br>Either the domain does not exist, or network or other problems are preventing connection.<br><br><span class="note">In real life this is nearly always DNS: this domain's DNS servers must be able to find the other domain's domain controllers (a conditional forwarder), and the firewalls between them must allow it.</span>`);
      }
      if (step === 4 && d.sides === 'both') return stopBox('New Trust Wizard', `To create the trust in both domains you must supply an account with administrative privileges in <b>${h(d.name)}</b>. You do not have one — choose "This domain only" and agree a trust password with their administrator.`);
      if (step === 3 && d.dir === 'in') { step = 4; draw(); return false; }
      if (step === 4 && d.dir === 'in') { step = 6; draw(); return false; }
      if (step === 6) { if (!d.pw) return stopBox('New Trust Wizard', 'Type a trust password.'); if (d.pw !== d.pw2) return stopBox('New Trust Wizard', 'The passwords you typed do not match.'); }
      if (step === 7) {
        a.trusts.push({ name: d.name, type: d.type, dir: d.dir, transitive: d.type === 'Forest', auth: d.auth, made: now() });
        S.did(`Created a ${TDIR[d.dir].toLowerCase()} ${d.type.toLowerCase()} trust with ${d.name}`, `<p>A <b>trust</b> lets one domain accept logons that another domain has checked. It grants <b>no access</b> by itself: after this, an administrator still has to add the partner's users or groups to a group here that has permission on something.</p><p>The direction is the confusing part. Access flows the opposite way to trust: if <i>we trust them</i> (outgoing), <i>their users</i> can be given access to <i>our</i> resources.</p><p>${d.auth === 'sel' ? '<b>Selective authentication</b> was chosen: their users are refused everywhere until they are given "Allowed to authenticate" on each server — the safe choice for another company.' : '<b>Domain-wide authentication</b> was chosen: their users count as Authenticated Users on every computer here. Fine between two domains of one company; generous for a business partner.'}</p>`);
        S.commit(); if (after) after();
      }
      if (step === 8) return true;
      step++; draw(); return false;
    }
    draw();
  }

  // ===========================================================================
  // 3. ACTIVE DIRECTORY ADMINISTRATIVE CENTER
  // ===========================================================================
  const ACM = 'Active Directory Administrative Center';
  // nav: 'overview' · 'c:<container id>' · 'v:system' · 'v:psc' (Password Settings Container) · 'v:deleted' · 'dac' · 'auth' · 'search'
  // pick: an object id · 'c:<container id>' · 'p:<pso id>' · 't:<n>' (a deleted object) · 'v:psc'
  const A = { nav: 'overview', pick: null, open: { root: 1, bw: 1 }, back: [], hist: [], histOpen: true, showAll: false, filter: '', gq: '' };
  const q = s => '"' + String(s).replace(/"/g, '`"') + '"';
  // Every action writes the cmdlet the real console would have run into the WINDOWS POWERSHELL HISTORY pane.
  const ps = (cmd, browse) => { A.hist.unshift({ at: Date.now(), cmd: cmd + ' -Server:' + q(SRV()), browse: !!browse }); if (A.hist.length > 60) A.hist.length = 60; };
  const idq = o => '-Identity:' + q(S.dnOf(o));
  const acNavTo = id => { if (id !== A.nav) { A.back.push(A.nav); if (A.back.length > 30) A.back.shift(); A.nav = id; A.pick = null; A.filter = ''; } };
  const acName = id => { const [k, v] = gk(id); return id === 'overview' ? 'Overview' : id === 'dac' ? 'Dynamic Access Control' : id === 'auth' ? 'Authentication' : id === 'search' ? 'Global Search' : id === 'v:system' ? 'System' : id === 'v:psc' ? 'Password Settings Container' : id === 'v:deleted' ? 'Deleted Objects' : v === 'root' ? S.NETBIOS.toLowerCase() + ' (local)' : (S.container(v) || { name: '' }).name; };
  function acCrumb() {
    const [k, v] = gk(A.nav), parts = [];
    if (k === 'c') { for (let c = S.container(v); c; c = S.container(c.parent)) parts.unshift(['c:' + c.id, c.id === 'root' ? S.NETBIOS.toLowerCase() + ' (local)' : c.name]); }
    else if (k === 'v') { parts.push(['c:root', S.NETBIOS.toLowerCase() + ' (local)']); if (A.nav === 'v:psc') parts.push(['v:system', 'System']); parts.push([A.nav, acName(A.nav)]); }
    else parts.push([A.nav, acName(A.nav)]);
    return parts.map(p => `<a data-act="nav" data-id="${h(p[0])}">${h(p[1])}</a>`).join(' <i>▸</i> ');
  }
  const acDesc = o => o.desc || '';
  const acType = o => o.type === 'user' ? 'User' : o.type === 'computer' ? 'Computer' : 'Group';
  const acX = o => o.type === 'group' ? 'adac.obj.group' : o.type === 'computer' ? 'adac.obj.computer' : o.locked ? 'adac.obj.locked' : !o.enabled ? 'adac.obj.disabled' : 'adac.obj.user';
  const acRow = (id, x, icon, cells, cls) => `<tr data-id="${h(id)}" data-x="${x}" class="${A.pick === id ? 'sel' : ''} ${cls || ''}"><td><span class="ti">${icon}</span>${cells[0]}</td>${cells.slice(1).map(c => `<td>${c}</td>`).join('')}</tr>`;
  const acTable = (heads, rows, empty) => `<div class="adac-list" data-scroll="adaclist"><table><thead><tr>${heads.map(c => `<th data-x="${c[1]}">${c[0]}</th>`).join('')}</tr></thead><tbody>${rows.join('') || `<tr class="empty"><td colspan="${heads.length}">${empty || 'No items found.'}</td></tr>`}</tbody></table></div>`;
  const NTD = [['Name', 'adac.col.name'], ['Type', 'adac.col.type'], ['Description', 'adac.col.desc']];
  const match = (text, f) => !f || String(text).toLowerCase().includes(f.toLowerCase());
  const objRow = o => acRow(o.id, acX(o), ico(o), [h(S.nameOf(o)), acType(o), h(acDesc(o))], o.enabled === false ? 'off' : '');
  function acRows(cid) {
    const f = A.filter, order = { user: 1, group: 2, computer: 3 };
    const cs = kids(cid).filter(c => match(c.name, f)).map(c => acRow('c:' + c.id, c.kind === 'ou' ? 'adac.obj.ou' : 'adac.obj.container', CICON[c.kind], [h(c.name), c.kind === 'ou' ? 'Organizational Unit' : c.id === 'builtin' ? 'builtinDomain' : 'Container', h(c.desc || (c.id === 'users' ? 'Default container for upgraded user accounts' : c.id === 'computers' ? 'Default container for upgraded computer accounts' : c.id === 'dc' ? 'Default container for domain controllers' : ''))]));
    const os = S.state.objects.filter(o => o.parent === cid && match(S.nameOf(o) + ' ' + (o.sam || ''), f)).sort((a, b) => order[a.type] - order[b.type] || S.nameOf(a).localeCompare(S.nameOf(b))).map(objRow);
    const extra = cid !== 'root' ? [] : (AX().recycleBin && match('Deleted Objects', f) ? [acRow('v:deleted', 'adac.deleted', S.ic('folder'), ['Deleted Objects', 'Container', 'Default container for deleted objects'])] : []).concat(match('System', f) ? [acRow('v:system', 'adac.system', S.ic('folder'), ['System', 'Container', 'Builtin system settings'])] : []);
    return cs.concat(os, extra);
  }
  const SYSROWS = [['AdminSDHolder', 'Container', 'The template whose permissions are stamped on every protected (admin) account each hour'], ['Default Domain Policy', 'domainPolicy', ''], ['Dfs-Configuration', 'dfsConfiguration', ''], ['DFSR-GlobalSettings', 'msDFSR-GlobalSettings', 'SYSVOL replication settings'], ['MicrosoftDNS', 'Container', 'DNS zones stored in the domain partition'], ['Policies', 'Container', 'The Active Directory half of every Group Policy Object'], ['RID Manager$', 'rIDManager', ''], ['WinsockServices', 'Container', '']];
  const tombName = t => S.nameOf(t.o);

  function acCenter() {
    const [k, v] = gk(A.nav), a = AX();
    const head = (title, n, extra) => `<div class="adac-chead"><h3>${h(title)}${n == null ? '' : ` <span>(${n})</span>`}</h3><span class="grow"></span>${extra || `<input type="text" id="adac-filter" placeholder="Filter" value="${h(A.filter)}" data-x="adac.filter">`}</div>`;
    if (A.nav === 'overview') return `<div class="adac-over" data-scroll="adacover">
      <div class="adac-tile wide" data-x="adac.welcome"><h4>WELCOME TO ACTIVE DIRECTORY ADMINISTRATIVE CENTER</h4><div class="adac-welcome"><div><b>LEARN MORE</b><a data-act="tip" data-id="adac.window">Use Active Directory Administrative Center to manage IT tasks</a><a data-act="tip" data-id="adac.hist">Use Active Directory module for Windows PowerShell</a><a data-act="tip" data-id="adac.dac">Deploy Dynamic Access Control</a></div><div><b>DOMAIN</b><span>${h(dom)} · connected to ${h(SRV())}</span><span>Recycle Bin: ${a.recycleBin ? 'enabled' : 'not enabled'}</span><span>Domain and forest functional level: ${h(a.dfl)}</span></div></div></div>
      <div class="adac-tile" data-x="adac.tile.reset"><h4>RESET PASSWORD</h4><div class="frm">
        <label data-x="adac.tile.reset.user">User name:<input type="text" id="arp-user" placeholder="${S.NETBIOS}\\username" autocomplete="off"></label>
        <label data-x="ad.rp.new">Password:<input type="password" id="arp-p1" autocomplete="off"></label><label data-x="ad.rp.new">Confirm password:<input type="password" id="arp-p2" autocomplete="off"></label>
        <label class="ck" data-x="ad.rp.must"><input type="checkbox" id="arp-must" checked><span>User must change password at next log on</span></label>
        <label class="ck" data-x="adac.unlock"><input type="checkbox" id="arp-unlock"><span>Unlock account</span></label>
        <div class="btnrow"><button class="btn primary" data-act="tile-reset" data-x="adac.tile.reset">Apply</button></div></div></div>
      <div class="adac-tile" data-x="adac.tile.search"><h4>GLOBAL SEARCH</h4><div class="frm"><label data-x="adac.tile.search">Search:<span class="inline"><input type="text" id="ags-q" value="${h(A.gq)}" placeholder="Name, logon name or description"><button class="btn" data-act="tile-search" data-x="adac.tile.search">Search</button></span></label><label data-x="adac.search.scope">Scope:<select disabled><option>${h(S.NETBIOS.toLowerCase())} (local)</option></select></label></div></div>
      <div class="adac-tile wide" data-x="adac.tile.dac"><h4>DYNAMIC ACCESS CONTROL</h4><p class="note">Central access policies, claims and resource properties. Brightwave does not use them — access to files is given through groups — so the lists are empty.</p></div></div>`;
    if (k === 'c') { const rows = acRows(v); return head(acName(A.nav), rows.length) + acTable(NTD, rows, A.filter ? 'No items match the filter.' : 'This container is empty.') + acPreview(); }
    if (A.nav === 'v:system') return head('System', SYSROWS.length + 1, ' ') + acTable(NTD, [acRow('v:psc', 'adac.psc', S.ic('folder'), ['Password Settings Container', 'msDS-PasswordSettingsContainer', 'Fine-grained password policies'])].concat(SYSROWS.map(r => `<tr class="off" data-x="adac.system"><td><span class="ti">${S.ic('folder')}</span>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`))) + acPreview();
    if (A.nav === 'v:psc') return head('Password Settings Container', a.psos.length, ' ') + acTable([['Name', 'adac.col.name'], ['Precedence', 'adac.pso.precedence'], ['Type', 'adac.col.type'], ['Description', 'adac.col.desc']], a.psos.slice().sort((x, y) => x.prec - y.prec).map(p => acRow('p:' + p.id, 'adac.pso', J.ntds, [h(p.name), p.prec, 'Password Settings', h(p.desc || '')])), 'No password settings objects. Every account follows the Default Domain Policy. Use Tasks › New › Password Settings to make an exception for a group.') + acPreview();
    if (A.nav === 'v:deleted') return head('Deleted Objects', a.tomb.length, ' ') + acTable([['Name', 'adac.col.name'], ['When Deleted', 'adac.deleted.when'], ['Last known parent', 'adac.deleted.parent'], ['Type', 'adac.col.type']], a.tomb.map((t, i) => acRow('t:' + i, 'adac.deleted.row', ico(t.o), [h(tombName(t)), S.fmtDate(t.at), h(S.container(t.from) ? cdn(t.from) : '(deleted)'), acType(t.o)])), 'Nothing has been deleted since the Recycle Bin was enabled.') + acPreview();
    if (A.nav === 'dac') return head('Dynamic Access Control', 5, ' ') + acTable(NTD, [['Central Access Policies', 'Container', 'Sets of rules that file servers apply on top of NTFS permissions'], ['Central Access Rules', 'Container', 'One condition each, e.g. "Department equals Finance"'], ['Claim Types', 'Container', 'Attributes of users and devices that rules may test'], ['Resource Properties', 'Container', 'Labels a file can carry, e.g. Confidentiality'], ['Resource Property Lists', 'Container', '']].map(r => `<tr class="off" data-x="adac.dac"><td><span class="ti">${S.ic('folder')}</span>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`));
    if (A.nav === 'auth') return head('Authentication', 2, ' ') + acTable(NTD, [['Authentication Policies', 'Container', 'Rules such as "this admin account may only sign in to these servers"'], ['Authentication Policy Silos', 'Container', 'Groups of accounts that share one authentication policy']].map(r => `<tr class="off" data-x="adac.auth"><td><span class="ti">${S.ic('folder')}</span>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`));
    // Global Search
    const term = A.gq.trim().toLowerCase();
    const hits = !term ? [] : S.state.objects.filter(o => o.parent && !o.cloudOnly && (S.nameOf(o) + ' ' + (o.sam || '') + ' ' + (o.desc || '')).toLowerCase().includes(term)).sort((x, y) => S.nameOf(x).localeCompare(S.nameOf(y)));
    const ous = !term ? [] : S.state.containers.filter(c => c.kind === 'ou' && c.name.toLowerCase().includes(term));
    return `<div class="adac-chead"><h3>GLOBAL SEARCH</h3></div><div class="adac-search frm" data-x="adac.search"><span class="inline"><input type="text" id="ags-q" value="${h(A.gq)}" placeholder="Search"><button class="btn primary" data-act="tile-search" data-x="adac.tile.search">Search</button><button class="btn" data-act="ldap" data-x="adac.search.ldap" ${term ? '' : 'disabled'}>Convert to LDAP</button></span><p class="note" data-x="adac.search.scope">Scope: ${h(S.NETBIOS.toLowerCase())} (local) · Normal query</p></div>` +
      acTable([['Name', 'adac.col.name'], ['Type', 'adac.col.type'], ['Description', 'adac.col.desc'], ['Folder', 'adac.col.folder']], ous.map(c => acRow('c:' + c.id, 'adac.obj.ou', CICON.ou, [h(c.name), 'Organizational Unit', '', h(S.pathOf(c.parent))])).concat(hits.map(o => acRow(o.id, acX(o), ico(o), [h(S.nameOf(o)), acType(o), h(acDesc(o)), h(S.pathOf(o.parent))], o.enabled === false ? 'off' : ''))), term ? 'No items found.' : 'Type part of a name, a logon name or a description and press Enter.') + acPreview();
  }
  // The strip under the list: the most useful facts about what is selected.
  function acPreview() {
    const [k, v] = gk(A.pick || ''), o = A.pick && !k.match(/^[cptv]$/) ? S.obj(A.pick) : null;
    if (o && o.type === 'user') return `<div class="adac-prev" data-x="adac.preview"><b>${h(o.display)}</b>${o.locked ? ' <span class="bad"><gl-i class=lock></gl-i> Locked out</span>' : ''}${o.enabled ? '' : ' <span class="bad">Disabled</span>'}<div class="adac-pgrid"><span>User logon:</span><span>${h(S.upn(o))}</span><span>E-mail:</span><span>${S.inSyncScope(o) ? h(S.upn(o)) : ''}</span><span>Modified:</span><span>${S.fmtDate(o.pwdLastSet || o.created)}</span><span>Description:</span><span>${h(o.desc || '')}</span><span>Expiration:</span><span>${o.expires ? S.fmtDate(o.expires) : '&lt;Never&gt;'}</span><span>Last log on:</span><span>${S.fmtDate(o.lastLogon)}</span></div></div>`;
    if (o && o.type === 'group') return `<div class="adac-prev" data-x="adac.preview"><b>${h(o.name)}</b><div class="adac-pgrid"><span>Group type:</span><span>${h(o.gtype)}</span><span>Group scope:</span><span>${h(o.scope)}</span><span>Members:</span><span>${o.id === 'g-du' || o.id === 'g-dcomp' ? '(automatic)' : o.members.length}</span><span>Description:</span><span>${h(o.desc || '')}</span></div></div>`;
    if (o) return `<div class="adac-prev" data-x="adac.preview"><b>${h(o.name)}</b>${o.enabled ? '' : ' <span class="bad">Disabled</span>'}<div class="adac-pgrid"><span>DNS name:</span><span>${h(o.name.toLowerCase() + '.' + dom)}</span><span>Operating system:</span><span>${h(o.os || '')}</span><span>Description:</span><span>${h(o.desc || '')}</span><span>Last log on:</span><span>${S.fmtDate(o.lastLogon)}</span></div></div>`;
    if (k === 'p') { const p = AX().psos.find(x => x.id === v); if (p) return `<div class="adac-prev" data-x="adac.pso"><b>${h(p.name)}</b><div class="adac-pgrid"><span>Precedence:</span><span>${p.prec}</span><span>Minimum length:</span><span>${p.minLen}</span><span>Lockout after:</span><span>${p.lockOn ? p.lockN + ' failed attempts' : 'never'}</span><span>Applies to:</span><span>${p.applies.map(id => h(S.nameOf(S.obj(id)))).filter(Boolean).join(', ') || '(nobody yet)'}</span></div></div>`; }
    return '<div class="adac-prev empty" data-x="adac.preview">Select an item to see a summary here.</div>';
  }
  function acTasks() {
    const [k, v] = gk(A.nav), [pk, pv] = gk(A.pick || ''), a = AX();
    const o = A.pick && !/^[cptv]$/.test(pk) ? S.obj(A.pick) : null;
    const t = (act, label, x, off) => `<a class="${off ? 'off' : ''}" ${off ? '' : `data-act="${act}"`} data-x="${x}">${label}</a>`;
    const sec = (title, items) => items.length ? `<div class="adac-tsec"><h5>${h(title)}</h5>${items.join('')}</div>` : '';
    let out = '';
    if (o && o.type === 'user') out += sec(o.display, [t('reset', 'Reset password…', 'adac.t.reset'), t('rps', 'View resultant password settings…', 'adac.t.rps'), t('addgroup', 'Add to group…', 'adac.t.addgroup'), t('toggle', o.enabled ? 'Disable' : 'Enable', 'adac.t.disable'), t('delete', 'Delete', 'adac.t.delete'), t('move', 'Move…', 'adac.t.move'), t('props', 'Properties', 'adac.t.props')]);
    else if (o && o.type === 'group') out += sec(o.name, [t('addgroup', 'Add to another group…', 'adac.t.addgroup'), t('delete', 'Delete', 'adac.t.delete'), t('move', 'Move…', 'adac.t.move'), t('props', 'Properties', 'adac.t.props')]);
    else if (o) out += sec(o.name, [t('resetcomp', 'Reset account', 'adac.t.resetcomp'), t('addgroup', 'Add to group…', 'adac.t.addgroup'), t('toggle', o.enabled ? 'Disable' : 'Enable', 'adac.t.disable'), t('delete', 'Delete', 'adac.t.delete'), t('move', 'Move…', 'adac.t.move'), t('props', 'Properties', 'adac.t.props')]);
    else if (pk === 'c' && S.container(pv)) out += sec(S.container(pv).name, [t('new', 'New ▸', 'adac.t.new'), t('delete', 'Delete', 'adac.t.delete', S.container(pv).kind !== 'ou'), t('search-under', 'Search under this node', 'adac.t.searchunder'), t('props', 'Properties', 'adac.t.props')]);
    else if (pk === 'p') out += sec((a.psos.find(x => x.id === pv) || { name: '' }).name, [t('delete', 'Delete', 'adac.t.delete'), t('props', 'Properties', 'adac.t.props')]);
    else if (pk === 't' && a.tomb[+pv]) out += sec(tombName(a.tomb[+pv]), [t('restore', 'Restore', 'adac.t.restore'), t('restoreto', 'Restore To…', 'adac.t.restoreto'), t('locate', 'Locate Parent', 'adac.t.locate'), t('props', 'Properties', 'adac.t.props', true)]);
    if (k === 'c' && v === 'root') out += sec(acName(A.nav), [t('changedc', 'Change domain controller…', 'dt.m.changedc'), t('raise-forest', 'Raise the forest functional level…', 'dt.m.raiseforest'), t('raise-domain', 'Raise the domain functional level…', 'dt.m.raisedomain'), t('recycle', 'Enable Recycle Bin…', 'adac.t.recycle', a.recycleBin), t('new-here', 'New ▸', 'adac.t.new'), t('search-here', 'Search under this node', 'adac.t.searchunder'), t('props-here', 'Properties', 'adac.t.props')]);
    else if (k === 'c' && S.container(v)) out += sec(acName(A.nav), [t('new-here', 'New ▸', 'adac.t.new'), t('delete-here', 'Delete', 'adac.t.delete', S.container(v).kind !== 'ou'), t('search-here', 'Search under this node', 'adac.t.searchunder'), t('props-here', 'Properties', 'adac.t.props')]);
    else if (A.nav === 'v:psc') out += sec('Password Settings Container', [t('new-pso', 'New ▸ Password Settings', 'adac.t.newpso')]);
    else if (A.nav === 'v:deleted') out += sec('Deleted Objects', [t('refresh', 'Refresh', 'adac.refresh')]);
    return out || '<div class="adac-tsec"><h5>Tasks</h5><p class="note">Select something in the list to see what you can do with it.</p></div>';
  }
  function acNav() {
    const item = (id, label, x, depth, icon, kidsToo) => `<div class="an ${A.nav === id ? 'sel' : ''}" style="padding-left:${10 + depth * 14}px" data-act="nav" data-id="${h(id)}" data-x="${x}">${kidsToo ? `<span class="tw ${A.open[gk(id)[1]] ? 'open' : ''}" data-act="tog" data-id="${h(gk(id)[1])}">${A.open[gk(id)[1]] ? '◢' : '▷'}</span>` : '<span class="tw"></span>'}<span class="ti">${icon}</span>${h(label)}</div>`;
    const walk = (c, d) => item('c:' + c.id, c.id === 'root' ? S.NETBIOS.toLowerCase() + ' (local)' : c.name, c.id === 'root' ? 'adac.nav.domain' : 'adac.nav.container', d, CICON[c.kind], true) +
      (!A.open[c.id] ? '' : kids(c.id).map(x => walk(x, d + 1)).join('') + (c.id !== 'root' ? '' : (AX().recycleBin ? item('v:deleted', 'Deleted Objects', 'adac.deleted', d + 1, S.ic('folder')) : '') + item('v:system', 'System', 'adac.system', d + 1, S.ic('folder')) + (A.nav === 'v:psc' || A.nav === 'v:system' ? item('v:psc', 'Password Settings Container', 'adac.psc', d + 2, S.ic('folder')) : '')));
    return `<div class="adac-navhead" data-x="adac.nav">${h(ACM)}</div>` + item('overview', 'Overview', 'adac.nav.overview', 0, S.fi('home', 14)) + walk(S.container('root'), 0) +
      item('dac', 'Dynamic Access Control', 'adac.dac', 0, S.fi('shield', 14)) + item('auth', 'Authentication', 'adac.auth', 0, S.fi('key', 14)) + item('search', 'Global Search', 'adac.nav.search', 0, S.fi('search', 14));
  }
  function acHist() {
    const rows = A.hist.filter(e => A.showAll || !e.browse);
    return `<div class="adac-hist ${A.histOpen ? 'open' : ''}"><div class="adac-hhead" data-act="h-toggle" data-x="adac.hist"><span>${A.histOpen ? '▾' : '▸'}</span> WINDOWS POWERSHELL HISTORY <span class="grow"></span>${A.histOpen ? `<label class="ck" data-x="adac.hist.showall"><input type="checkbox" id="adac-showall" ${A.showAll ? 'checked' : ''}><span>Show All</span></label><a data-act="h-copy" data-x="adac.hist.copy">Copy</a><a data-act="h-clear" data-x="adac.hist.clear">Clear All</a>` : `<em>${rows.length} cmdlet${rows.length === 1 ? '' : 's'}</em>`}</div>
      ${A.histOpen ? `<div class="adac-hbody" data-scroll="adachist" data-x="adac.hist">${rows.map(e => `<div class="hl ${e.browse ? 'dim' : ''}"><span>${new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span><code>${h(e.cmd)}</code></div>`).join('') || '<div class="hl dim"><code># Nothing yet. Reset a password, add someone to a group or create a user, and the cmdlet that did it appears here.</code></div>'}</div>` : ''}</div>`;
  }

  S.views.adac = {
    render(root) {
      const [k, v] = gk(A.nav);
      if ((k === 'c' && !S.container(v)) || (A.nav === 'v:deleted' && !AX().recycleBin)) { A.nav = 'c:root'; A.pick = null; }
      root.innerHTML = S.frame.win({
        icon: S.app('adac', 16), title: ACM, x: 'adac.window', cls: 'adac-w', body: `<div class="adac">
          <div class="adac-head" data-x="adac.header"><button data-act="back" data-x="adac.back" ${A.back.length ? '' : 'disabled'} title="Back">${S.fi('back', 16)}</button><b>${h(ACM)}</b><span class="adac-crumb" data-x="adac.breadcrumb"><i>▸</i> ${acCrumb()}</span><span class="grow"></span>
            <button data-act="refresh" data-x="adac.refresh" title="Refresh">${S.fi('refresh', 15)}</button><button data-act="m-manage" data-x="adac.manage">Manage</button><button data-act="m-help" data-x="adac.help">Help</button></div>
          <div class="adac-main"><div class="adac-left" data-scroll="adacnav">${acNav()}</div><div class="adac-center">${acCenter()}</div><div class="adac-tasks" data-scroll="adactasks"><div class="adac-thead" data-x="adac.tasks">Tasks</div>${acTasks()}</div></div>
          ${acHist()}</div>` });
      root.onclick = e => {
        const a = e.target.closest('[data-act]');
        if (a) { if (e.target.closest('label.ck')) return; return acAct(a.dataset.act, a.dataset.id, e, a); }
        const r = e.target.closest('.adac-list tr[data-id]'); if (r && A.pick !== r.dataset.id) { A.pick = r.dataset.id; S.render('adac'); }
      };
      root.ondblclick = e => { const r = e.target.closest('.adac-list tr[data-id]'); if (r) acOpen(r.dataset.id); };
      root.oncontextmenu = e => {
        e.stopPropagation();
        const r = e.target.closest('.adac-list tr[data-id]'); if (!r) return;
        A.pick = r.dataset.id; S.$$('.adac-list tr.sel', root).forEach(x => x.classList.remove('sel')); r.classList.add('sel');
        S.ctx(e, acMenu(r.dataset.id));
      };
      const f = S.$('#adac-filter', root); if (f) f.onchange = () => { A.filter = f.value.trim(); S.render('adac'); };
      const g = S.$('#ags-q', root); if (g) g.onkeydown = e => { if (e.key === 'Enter') acAct('tile-search'); };
      const sa = S.$('#adac-showall', root); if (sa) sa.onchange = () => { A.showAll = sa.checked; S.render('adac'); };
    },
    // Closing the window clears the history pane, as the real one does.
    closed() { A.hist = []; A.back = []; }
  };
  function acOpen(id) {
    const [k, v] = gk(id);
    if (k === 'c' && S.container(v)) { A.open[S.container(v).parent] = 1; acNavTo(id); ps(`Get-ADObject -LDAPFilter:"(objectClass=*)" -Properties:allowedChildClassesEffective,allowedChildClasses,lastKnownParent,sAMAccountType,systemFlags,userAccountControl,displayName,description,whenChanged,location,managedBy,memberOf,primaryGroupID,objectSid,msDS-User-Account-Control-Computed,sAMAccountName,lastLogonTimestamp,lastLogoff,mail,accountExpires,msDS-PhoneticCompanyName,msDS-PhoneticDepartment,msDS-PhoneticDisplayName,msDS-PhoneticFirstName,msDS-PhoneticLastName,pwdLastSet,operatingSystem,operatingSystemServicePack,operatingSystemVersion,telephoneNumber,physicalDeliveryOfficeName,department,company,manager,dNSHostName,groupType,c,l,employeeID,givenName,sn,title,st,postalCode,managedBy,userPrincipalName,isDeleted,msDS-PasswordSettingsPrecedence -ResultPageSize:"100" -ResultSetSize:"20201" -SearchBase:${q(cdn(v))} -SearchScope:"OneLevel"`, true); return S.render('adac'); }
    if (k === 'v') { acNavTo(id); return S.render('adac'); }
    acProps(id);
  }
  function acMenu(id) {
    const [k, v] = gk(id), o = !/^[cptv]$/.test(k) ? S.obj(id) : null, it = (label, act, x, off) => ({ label, x, disabled: !!off, onClick: () => acAct(act) });
    if (o && o.type === 'user') return [it('Reset password…', 'reset', 'adac.t.reset'), it('View resultant password settings…', 'rps', 'adac.t.rps'), it('Add to group…', 'addgroup', 'adac.t.addgroup'), it(o.enabled ? 'Disable' : 'Enable', 'toggle', 'adac.t.disable'), it('Delete', 'delete', 'adac.t.delete'), it('Move…', 'move', 'adac.t.move'), { sep: 1 }, Object.assign(it('Properties', 'props', 'adac.t.props'), { bold: true })];
    if (o && o.type === 'group') return [it('Add to another group…', 'addgroup', 'adac.t.addgroup'), it('Delete', 'delete', 'adac.t.delete'), it('Move…', 'move', 'adac.t.move'), { sep: 1 }, Object.assign(it('Properties', 'props', 'adac.t.props'), { bold: true })];
    if (o) return [it('Reset account', 'resetcomp', 'adac.t.resetcomp'), it('Add to group…', 'addgroup', 'adac.t.addgroup'), it(o.enabled ? 'Disable' : 'Enable', 'toggle', 'adac.t.disable'), it('Delete', 'delete', 'adac.t.delete'), it('Move…', 'move', 'adac.t.move'), { sep: 1 }, Object.assign(it('Properties', 'props', 'adac.t.props'), { bold: true })];
    if (k === 'c') return [{ label: 'New', x: 'adac.t.new', sub: newItems(v) }, it('Delete', 'delete', 'adac.t.delete', S.container(v).kind !== 'ou'), it('Search under this node', 'search-under', 'adac.t.searchunder'), { sep: 1 }, Object.assign(it('Properties', 'props', 'adac.t.props'), { bold: true })];
    if (k === 'p') return [it('Delete', 'delete', 'adac.t.delete'), { sep: 1 }, Object.assign(it('Properties', 'props', 'adac.t.props'), { bold: true })];
    if (k === 't') return [it('Restore', 'restore', 'adac.t.restore'), it('Restore To…', 'restoreto', 'adac.t.restoreto'), it('Locate Parent', 'locate', 'adac.t.locate')];
    if (id === 'v:psc') return [{ label: 'New', x: 'adac.t.newpso', sub: [{ label: 'Password Settings', x: 'adac.t.newpso', onClick: () => psoSheet(null) }] }];
    return [{ label: 'Open', onClick: () => acOpen(id) }];
  }
  const newItems = cid => [{ label: 'User', x: 'adac.new.user', onClick: () => acNewUser(cid) }, { label: 'Group', x: 'adac.new.group', onClick: () => acNewGroup(cid) }, { label: 'Organizational Unit', x: 'adac.new.ou', onClick: () => acNewOU(cid) }, { label: 'Computer', x: 'adac.new.computer', onClick: () => acNewComputer(cid) }, { label: 'InetOrgPerson', disabled: true }];
  function acAct(name, id, e, el) {
    const [k, v] = gk(A.nav), [pk, pv] = gk(A.pick || ''), o = A.pick && !/^[cptv]$/.test(pk) ? S.obj(A.pick) : null, here = k === 'c' ? v : 'root';
    if (name === 'nav') { if (gk(id)[0] === 'c') { const c = S.container(gk(id)[1]); if (c && c.parent) A.open[c.parent] = 1; } acNavTo(id); }
    else if (name === 'tog') { A.open[id] = !A.open[id]; if (e) e.stopPropagation(); }
    else if (name === 'back') { const b = A.back.pop(); if (b) { A.nav = b; A.pick = null; A.filter = ''; } }
    else if (name === 'refresh') S.toast('Read again from ' + h(SRV()) + '.', '', ACM);
    else if (name === 'tip') return S.explain(id, true);
    else if (name === 'm-help') return S.explain('adac.window', true);
    else if (name === 'm-manage') return S.ctx(e, [{ label: 'Add Navigation Nodes…', disabled: true }, { label: 'Connect to other Domain…', disabled: true }, { sep: 1 }, { label: 'Change domain controller…', x: 'dt.m.changedc', onClick: changeDC }, { label: 'Raise the forest functional level…', x: 'dt.m.raiseforest', onClick: () => raiseLevel('forest') }, { label: 'Raise the domain functional level…', x: 'dt.m.raisedomain', onClick: () => raiseLevel('domain') }, { label: 'Enable Recycle Bin…', x: 'adac.t.recycle', disabled: AX().recycleBin, onClick: enableBin }], el);
    else if (name === 'h-toggle') A.histOpen = !A.histOpen;
    else if (name === 'h-clear') A.hist = [];
    else if (name === 'h-copy') return S.toast(A.hist.length ? 'Copied ' + A.hist.filter(x => A.showAll || !x.browse).length + ' cmdlet(s). In real life you would paste them into a script and change the names — that is how most admins learn PowerShell.' : 'There is nothing to copy yet.', '', ACM);
    else if (name === 'tile-search') { const i = S.$('#ags-q'); A.gq = i ? i.value : A.gq; if (A.nav !== 'search') acNavTo('search'); if (A.gq.trim()) ps(`Get-ADObject -LDAPFilter:${q('(&(|(objectClass=user)(objectClass=group)(objectClass=computer)(objectClass=organizationalUnit))(|(anr=' + A.gq.trim() + ')(description=*' + A.gq.trim() + '*)))')} -Properties:* -ResultPageSize:"100" -ResultSetSize:"20201" -SearchBase:${q(BASE)} -SearchScope:"Subtree"`, true); }
    else if (name === 'ldap') return S.alert('Convert to LDAP', `<p>The search box is shorthand. What is really sent to the domain controller is an <b>LDAP filter</b>:</p><code style="word-break:break-all">(&amp;(|(objectClass=user)(objectClass=group)(objectClass=computer)(objectClass=organizationalUnit))(|(anr=${h(A.gq.trim())})(description=*${h(A.gq.trim())}*)))</code><p class="note"><b>anr</b> = "ambiguous name resolution": one test that matches the display name, first name, surname, logon name and e-mail address at once.</p>`);
    else if (name === 'tile-reset') return tileReset();
    else if (name === 'changedc') return changeDC();
    else if (name === 'raise-forest') return raiseLevel('forest');
    else if (name === 'raise-domain') return raiseLevel('domain');
    else if (name === 'recycle') return enableBin();
    else if (name === 'new') return S.ctx(e || { preventDefault() { }, clientX: 400, clientY: 300 }, newItems(pv), el);
    else if (name === 'new-here') return S.ctx(e || { preventDefault() { }, clientX: 400, clientY: 300 }, newItems(here), el);
    else if (name === 'new-pso') return psoSheet(null);
    else if (name === 'search-under' || name === 'search-here') { acNavTo('search'); }
    else if (name === 'props-here') return acProps('c:' + here);
    else if (name === 'delete-here') return acDelete('c:' + here);
    else if (name === 'props') return acProps(A.pick);
    else if (name === 'delete') return acDelete(A.pick);
    else if (name === 'restore') return acRestore(+pv, null);
    else if (name === 'restoreto') return acRestoreTo(+pv);
    else if (name === 'locate') { const t = AX().tomb[+pv]; if (t && S.container(t.from)) { A.open[S.container(t.from).parent] = 1; acNavTo('c:' + t.from); } else return stopBox(ACM, 'The parent container of this object has been deleted too.'); }
    else if (!o) return;
    else if (name === 'reset') return acReset(o);
    else if (name === 'rps') return acRps(o);
    else if (name === 'addgroup') return S.pick({ title: 'Select Groups', x: 'ad.picker', prompt: 'Enter the object names to select:', items: groupItems(S.groupsOf(o.id).map(g => g.id).concat(o.id)), onPick: ids => { ids.forEach(g => { if (S.act.addToGroup(o, S.obj(g))) ps(`Set-ADGroup -Add:@{'Member'=${q(S.dnOf(o))}} ${idq(S.obj(g))}`); }); S.commit(); } });
    else if (name === 'toggle') { const on = !o.enabled; S.act.setEnabled(o, on); ps(`${on ? 'Enable' : 'Disable'}-ADAccount ${idq(o)}`); return S.commit(); }
    else if (name === 'move') return acMove(o);
    else if (name === 'resetcomp') return S.confirm(ACM, `Are you sure you want to reset this computer account?<br><br><b>${h(o.name)}</b>`, () => { S.act.resetComputer(o); ps(`Set-ADAccountPassword ${idq(o)} -Reset:$true`); S.commit(); S.alert(ACM, `Account ${h(o.name)} was successfully reset.`); });
    S.render('adac');
  }
  const pwProblem = (u, p1, p2, must) => p1 !== p2 ? 'The passwords do not match. Type the same password in both boxes.' : !S.pwOk(p1, u.sam) ? `The password does not meet the length, complexity, or history requirement of the domain.` : must && u.pwdNeverExpires ? 'This account has "Password never expires" set, so it cannot also be made to change its password at next log on. Clear one of the two options.' : '';
  function doReset(u, must, unlock) {
    const wasLocked = u.locked;
    S.act.resetPassword(u, must, unlock);
    ps(`Set-ADAccountPassword ${idq(u)} -NewPassword:"System.Security.SecureString" -Reset:$true`);
    ps(`Set-ADUser -ChangePasswordAtLogon:$${must ? 'true' : 'false'} ${idq(u)}`);
    if (unlock && wasLocked) ps(`Unlock-ADAccount ${idq(u)}`);
    S.commit();
  }
  function tileReset() {
    const g = id => S.$('#' + id), name = (g('arp-user').value || '').trim(), u = name && S.findUser(name);
    if (!name) return stopBox(ACM, 'Type the user name first, for example ' + S.NETBIOS + '\\lchen.');
    if (!u || !u.parent || u.cloudOnly) return stopBox(ACM, `Cannot find an object with identity: '${h(name)}' under: '${BASE}'.`);
    const must = g('arp-must').checked, bad = pwProblem(u, g('arp-p1').value, g('arp-p2').value, must);
    if (bad) { S.explain('ad.rp.policy', true); return stopBox(ACM, bad); }
    doReset(u, must, g('arp-unlock').checked);
    S.toast(`The password of <b>${h(u.display)}</b> was reset.`, 'ok', ACM);
  }
  function acReset(u) {
    S.modal({
      title: 'Reset Password', width: 420, body: `<div class="frm">${ro('User:', S.NETBIOS + '\\' + u.sam, 'adac.t.reset')}
        <label data-x="ad.rp.new">Password:<input type="password" id="rp1" autocomplete="off"></label><label data-x="ad.rp.new">Confirm password:<input type="password" id="rp2" autocomplete="off"></label>
        <label class="ck" data-x="ad.rp.must"><input type="checkbox" id="rpm" checked><span>User must change password at next log on</span></label>
        <p data-x="ad.rp.lock">Account lockout status: <b>${u.locked ? 'Locked out' : 'Unlocked'}</b></p>
        <label class="ck" data-x="adac.unlock"><input type="checkbox" id="rpu" ${u.locked ? 'checked' : 'disabled'}><span>Unlock account</span></label>
        <p class="simtip" data-x="ad.rp.policy">Brightwave password policy: at least 8 characters, using 3 of these 4 — lower case, UPPER case, numbers, symbols — and not containing the logon name.</p></div>`,
      buttons: [{ label: 'OK', primary: true, onClick: m => { const must = m.$('#rpm').checked, bad = pwProblem(u, m.$('#rp1').value, m.$('#rp2').value, must); if (bad) { S.explain('ad.rp.policy', true); return stopBox(ACM, bad); } doReset(u, must, m.$('#rpu').checked); } }, { label: 'Cancel' }]
    });
  }
  // Which fine-grained password policy wins for a user: one applied to the user directly beats one applied to a group; then the lowest precedence number.
  function resultantPso(u) {
    const ps0 = AX().psos, direct = ps0.filter(p => p.applies.includes(u.id)), gids = S.groupsOf(u.id).map(g => g.id), viaGroup = ps0.filter(p => p.applies.some(id => gids.includes(id)));
    return (direct.length ? direct : viaGroup).slice().sort((a, b) => a.prec - b.prec)[0] || null;
  }
  function acRps(u) {
    const p = resultantPso(u);
    ps(`Get-ADUserResultantPasswordPolicy ${idq(u)}`);
    S.render('adac');
    if (!p) return S.alert(ACM, `<b>${h(u.display)}</b> does not have resultant fine grained password settings.<br><br><span class="note">That means the ordinary domain-wide rules from the <b>Default Domain Policy</b> apply: 8 characters, complexity on, lockout after 5 wrong passwords.</span>`);
    psoSheet(p, true);
  }
  function acMove(o) {
    const opts = [];
    (function walk(c, d) { opts.push(`<label class="pick-row" style="padding-left:${8 + d * 16}px"><input type="radio" name="mv" value="${c.id}" ${c.kind === 'domain' ? 'disabled' : ''} ${c.id === o.parent ? 'checked' : ''}><span>${CICON[c.kind]} ${h(c.name)}</span></label>`); kids(c.id).forEach(x => walk(x, d + 1)); })(S.container('root'), 0);
    S.modal({
      title: 'Move', width: 400, body: `<div class="frm"><p data-x="adac.t.move">Select the container to move <b>${h(S.nameOf(o))}</b> to:</p><div class="pick-list tall">${opts.join('')}</div></div>`,
      buttons: [{ label: 'OK', primary: true, onClick: m => { const c = m.$('input[name=mv]:checked'); if (!c) return false; if (c.value !== o.parent) { const was = S.dnOf(o); S.act.move(o, c.value); ps(`Move-ADObject -Identity:${q(was)} -TargetPath:${q(cdn(c.value))}`); S.commit(); } } }, { label: 'Cancel' }]
    });
  }
  function acDelete(id) {
    const [k, v] = gk(id || ''), a = AX();
    if (k === 'p') { const p = a.psos.find(x => x.id === v); if (!p) return; return S.confirm(ACM, `Are you sure you want to delete the Password Settings <b>${h(p.name)}</b>?`, () => { a.psos = a.psos.filter(x => x !== p); A.pick = null; ps(`Remove-ADFineGrainedPasswordPolicy -Confirm:$false -Identity:${q('CN=' + p.name + ',CN=Password Settings Container,CN=System,' + BASE)}`); S.did(`Deleted the password settings ${p.name}`, '<p>The accounts it applied to fall back to the next policy in line — another PSO if one applies, otherwise the Default Domain Policy. Their existing passwords stay valid until they are next changed.</p>'); S.commit(); }); }
    if (k === 'c') {
      const c = S.container(v); if (!c) return;
      if (c.kind !== 'ou') return stopBox(ACM, 'Built-in containers cannot be deleted.');
      if (c.protected) { S.explain('adac.protect', true); return stopBox(ACM, `Access is denied.<br><br>You do not have sufficient privileges to delete <b>${h(c.name)}</b>, or this object is protected from accidental deletion.<br><br><span class="note">Open its Properties and clear "Protect from accidental deletion" first — which is exactly the pause for thought the tick box is there to give you.</span>`); }
      if (kids(v).length || S.state.objects.some(x => x.parent === v)) return stopBox(ACM, 'This organizational unit still contains objects. Move or delete them first.');
      return S.confirm('Delete Confirmation', `Are you sure you want to delete the Organizational Unit <b>${h(c.name)}</b>?`, () => { const dn = cdn(v); S.state.containers = S.state.containers.filter(x => x.id !== v); if (A.nav === id) A.nav = 'c:' + c.parent; A.pick = null; ps(`Remove-ADObject -Confirm:$false -Identity:${q(dn)} -Recursive:$true`); S.did(`Deleted OU ${c.name}`, '<p>The empty OU was removed from the directory. Any Group Policy that was linked to it no longer applies to anything.</p>'); S.commit(); });
    }
    const o = S.obj(id); if (!o) return;
    if (critical(o)) return stopBox(ACM, `${h(S.nameOf(o))} is a critical object in this simulation and cannot be deleted. In a real domain, deleting built-in accounts, domain controllers or your own admin account can take the whole company offline.`);
    S.confirm('Delete Confirmation', `Are you sure you want to delete the ${acType(o)} <b>${h(S.nameOf(o))}</b>?`, () => {
      const name = S.nameOf(o), dn = S.dnOf(o);
      S.purge(o.id); A.pick = null; ps(`Remove-ADObject -Confirm:$false -Identity:${q(dn)} -Recursive:$true`);
      S.did(`Deleted ${acType(o).toLowerCase()} ${name}`, `<p>The object is gone from the directory, and with it the SID that every permission and group membership pointed at.</p>${a.recycleBin ? '<p><gl-i class=ok></gl-i> The <b>Recycle Bin</b> is enabled, so it is kept — with its group memberships — in <b>Deleted Objects</b> for 180 days and can be restored exactly as it was.</p>' : '<p><gl-i class=warn></gl-i> The <b>Recycle Bin is not enabled</b> in this forest. Bringing the account back now means an authoritative restore from backup, or creating a new account that has a new SID and none of the old access. That is why leavers are <b>disabled</b>, not deleted — and why the Recycle Bin should be switched on.</p>'}`);
      S.commit();
    });
  }
  function enableBin() {
    const a = AX();
    S.confirm('Enable Recycle Bin Confirmation', 'Are you sure you want to perform this action? Once Recycle Bin has been enabled, it cannot be disabled.', () => {
      a.recycleBin = true;
      ps(`Enable-ADOptionalFeature -Confirm:$false -Identity:${q('CN=Recycle Bin Feature,CN=Optional Features,CN=Directory Service,CN=Windows NT,CN=Services,' + CFG)} -Scope:"ForestOrConfigurationSet" -Target:${q(dom)}`);
      S.did('Enabled the Active Directory Recycle Bin', '<p>From now on a deleted user, group or computer is kept for <b>180 days</b> with all its attributes and group memberships, and can be put back with two clicks from the <b>Deleted Objects</b> container.</p><p>It only protects what is deleted <b>after</b> this moment, it applies to the whole forest, and it can never be switched off again — none of which is a reason to wait. It is one of the first things to check in any domain you look after.</p>');
      S.commit(); S.alert(ACM, 'Please refresh AD Administrative Center now.<br><br>AD DS has begun enabling Recycle Bin for this forest. The Recycle Bin will not function reliably until all domain controllers in the forest have replicated the Recycle Bin configuration change.');
    });
  }
  function acRestore(i, dest) {
    const a = AX(), t = a.tomb[i]; if (!t) return;
    const to = dest || t.from, o = t.o;
    if (!S.container(to)) return stopBox(ACM, `The operation could not be performed because the object's parent is either uninstantiated or deleted.<br><br><span class="note">The OU it lived in no longer exists. Use <b>Restore To…</b> and choose another container.</span>`);
    if (S.state.objects.some(x => x.type === o.type && ((o.sam && x.sam && x.sam.toLowerCase() === o.sam.toLowerCase()) || (!o.sam && S.nameOf(x).toLowerCase() === S.nameOf(o).toLowerCase())))) return stopBox(ACM, 'An attempt was made to add an object to the directory with a name that is already in use.<br><br><span class="note">Somebody has since created a new object with the same logon name. Rename or remove that one first.</span>');
    o.parent = to; S.state.objects.push(o);
    const back = t.groups.map(S.obj).filter(g => g && !g.members.includes(o.id)); back.forEach(g => g.members.push(o.id));
    a.tomb.splice(i, 1); A.pick = null;
    ps(`Restore-ADObject -Confirm:$false -Identity:${q(guid(o.id))}${dest ? ' -TargetPath:' + q(cdn(dest)) : ''}`);
    S.did(`Restored ${S.nameOf(o)} from the Recycle Bin`, `<p>The object is back in <code>${h(S.pathOf(to))}</code> with the <b>same SID</b>, so every permission that named it works again${back.length ? `, and it was put back into <b>${back.map(g => h(g.name)).join(', ')}</b>` : ''}.</p><p>It comes back in the state it was deleted in — if the account was disabled, it still is.</p>${o.type === 'user' && S.inSyncScope(o) ? '<p class="sync"><gl-i class=sync></gl-i> Entra Connect will re-link it to its Microsoft 365 account at the next sync, as long as that was not purged in the meantime.</p>' : ''}`);
    S.commit();
  }
  function acRestoreTo(i) {
    const opts = [];
    (function walk(c, d) { opts.push(`<label class="pick-row" style="padding-left:${8 + d * 16}px"><input type="radio" name="mv" value="${c.id}" ${c.kind === 'domain' ? 'disabled' : ''}><span>${CICON[c.kind]} ${h(c.name)}</span></label>`); kids(c.id).forEach(x => walk(x, d + 1)); })(S.container('root'), 0);
    S.modal({ title: 'Restore To', width: 400, body: `<div class="frm"><p data-x="adac.t.restoreto">Select the container to restore the object to:</p><div class="pick-list tall">${opts.join('')}</div></div>`, buttons: [{ label: 'OK', primary: true, onClick: m => { const c = m.$('input[name=mv]:checked'); if (!c) return false; acRestore(i, c.value); } }, { label: 'Cancel' }] });
  }

  // ---- The property page: one long sheet with a section list on the left, as the real one has. ----
  function sheet(title, head, secs, o) {
    const m = S.modal({ title, width: o.width || 820, cls: 'adac-sheet', body: '', buttons: o.readonly ? [{ label: 'Close', primary: true }] : [{ label: 'OK', primary: true, x: 'adac.sheet.ok', onClick: () => o.apply(m) }, { label: 'Cancel' }] });
    m.draw = () => {
      const b = m.$('.as-body'), top = b ? b.scrollTop : 0;
      m.body.innerHTML = `<div class="as"><div class="as-head" data-x="adac.sheet">${head}<span class="grow"></span><span class="as-tasks" data-x="adac.sheet.tasks">TASKS ▾ &nbsp; SECTIONS ▾</span></div><div class="as-main"><div class="as-nav">${secs.map(s => `<button data-sec="${s[0]}" data-x="${s[2]}">${s[1]}</button>`).join('')}</div>
        <div class="as-body">${secs.map(s => `<section id="as-${s[0]}"><h4 data-x="${s[2]}">${s[1]}</h4><div class="frm">${s[3]()}</div></section>`).join('')}</div></div></div>`;
      m.$('.as-body').scrollTop = top;
      m.$$('[data-sec]').forEach(x => x.onclick = () => { const el = m.$('#as-' + x.dataset.sec); m.$('.as-body').scrollTop = el.offsetTop - m.$('.as-body').offsetTop; });
      m.$$('[data-f]').forEach(i => { if (o.readonly) i.disabled = true; i.oninput = i.onchange = () => { o.d[i.dataset.f] = i.type === 'checkbox' ? i.checked : i.value; }; });
      if (o.wire) o.wire(m);
    };
    m.draw();
    return m;
  }
  const sf = (label, f, d, x, attrs) => `<label data-x="${x}">${label}<input type="text" data-f="${f}" value="${h(d[f])}" ${attrs || ''}></label>`;
  const sc = (label, f, d, x, attrs) => `<label class="ck" data-x="${x}"><input type="checkbox" data-f="${f}" ${d[f] ? 'checked' : ''} ${attrs || ''}><span>${label}</span></label>`;
  const memberOfHtml = (ids, sel) => `<div class="adac-grid" data-x="adac.sec.memberof"><table><thead><tr><th>Name</th><th>Active Directory Domain Services Folder</th><th>Primary</th></tr></thead><tbody>${ids.map(id => { const g = S.obj(id); return g ? `<tr class="mo ${sel === id ? 'sel' : ''}" data-id="${id}"><td><span class="ti">${S.ic('group')}</span>${h(g.name)}</td><td>${h(S.pathOf(g.parent))}</td><td></td></tr>` : ''; }).join('')}</tbody></table></div><div class="btnrow"><button class="btn" id="as-gadd" data-x="adac.t.addgroup">Add…</button><button class="btn" id="as-grem" data-x="adac.sec.memberof.remove">Remove</button></div>`;
  const PARAM = { first: 'GivenName', last: 'Surname', display: 'DisplayName', desc: 'Description', office: 'Office', phone: 'OfficePhone', title: 'Title', dept: 'Department', web: 'HomePage', street: 'StreetAddress', city: 'City', state: 'State', zip: 'PostalCode', country: 'Country', profilePath: 'ProfilePath', script: 'ScriptPath', homeDrive: 'HomeDrive', homeDir: 'HomeDirectory', mobile: 'MobilePhone', sam: 'SamAccountName' };
  const UEXTRA = ['web', 'street', 'city', 'state', 'zip', 'country', 'profilePath', 'script', 'homeDrive', 'homeDir', 'mobile'];
  function acProps(id) {
    const [k, v] = gk(id || '');
    if (k === 'p') { const p = AX().psos.find(x => x.id === v); return p && psoSheet(p); }
    if (k === 'c') return S.container(v) ? ouSheet(S.container(v)) : null;
    if (k === 't' || k === 'v') return;
    const o = S.obj(id); if (!o) return;
    return o.type === 'user' ? userSheet(o) : o.type === 'group' ? groupSheet(o) : computerSheet(o);
  }
  function userSheet(u) {
    const d = { first: u.first, last: u.last, display: u.display, desc: u.desc || '', office: u.office || '', phone: u.phone || '', sam: u.sam, title: u.title || '', dept: u.dept || '', manager: u.manager || '', unlock: false, mustChange: u.mustChange, cannotChange: u.cannotChange, pwdNeverExpires: u.pwdNeverExpires, disabled: !u.enabled, groups: S.groupsOf(u.id).map(g => g.id) };
    UEXTRA.forEach(f => { d[f] = u[f] || ''; });
    let selG = null;
    const pso = resultantPso(u), reports = S.all('user').filter(x => x.manager === u.id);
    const m = sheet(u.display, `${S.ic(u.enabled ? 'user' : ['user', 'off'], 32)}<b>${h(u.display)}</b>`, [
      ['account', 'Account', 'adac.sec.account', () => `<div class="row2">${sf('First name:', 'first', d, 'ad.f.name')}${sf('Last name:', 'last', d, 'ad.f.name')}</div>${sf('Full name: <i class="req">*</i>', 'display', d, 'ad.f.display')}
        <label data-x="adac.f.upn">User UPN logon:<span class="inline"><input type="text" value="${h(S.upn(u).split('@')[0])}" disabled><select disabled>${[S.upn(u).split('@')[1]].concat(AX().upn.filter(x => x !== S.upn(u).split('@')[1]), dom).map(x => `<option>@${h(x)}</option>`).join('')}</select></span></label>
        <label data-x="ad.f.sam">User SamAccountName logon: <i class="req">*</i><span class="inline"><input type="text" value="${S.NETBIOS}\\" disabled style="flex:none;width:110px"><input type="text" data-f="sam" value="${h(d.sam)}"></span></label>
        ${sc('Protect from accidental deletion', 'x1', { x1: false }, 'adac.protect', 'disabled')}
        <div class="row2"><fieldset data-x="adac.f.expires"><legend>Account expires</legend><label class="ck"><input type="radio" checked disabled><span>Never</span></label><label class="ck"><input type="radio" disabled><span>End of</span></label></fieldset>
        <fieldset data-x="adac.f.pwopts"><legend>Password options</legend>${sc('User must change password at next log on', 'mustChange', d, 'ad.rp.must')}${sc('Password never expires', 'pwdNeverExpires', d, 'ad.f.never')}${sc('User cannot change password', 'cannotChange', d, 'ad.f.cannot')}${sc('Account is disabled', 'disabled', d, 'adac.t.disable')}</fieldset></div>
        <p data-x="adac.unlock">${u.locked ? `<span class="bad"><gl-i class=lock></gl-i> This account is currently locked out.</span> ${sc('Unlock account', 'unlock', d, 'adac.unlock')}` : 'Account lockout status: Unlocked'}</p>
        <div class="btnrow"><button class="btn" disabled>Log on hours…</button><button class="btn" disabled>Log on to…</button></div>`],
      ['org', 'Organization', 'adac.sec.org', () => `<div class="row2">${sf('Display name:', 'display', d, 'ad.f.display')}${sf('Job title:', 'title', d, 'adac.f.org')}</div><div class="row2">${sf('Office:', 'office', d, 'ad.f.office')}${sf('Department:', 'dept', d, 'adac.f.org')}</div>
        <div class="row2"><label data-x="ad.f.email">E-mail:<input type="text" value="${S.inSyncScope(u) ? h(S.upn(u)) : ''}" disabled></label><label data-x="adac.f.org">Company:<input type="text" value="${h(S.COMPANY)}" disabled></label></div>
        <div class="row2">${sf('Web page:', 'web', d, 'ad.f.office')}<label data-x="adac.f.manager">Manager:<select data-f="manager"><option value="">(none)</option>${S.all('user').filter(x => x.parent && x.id !== u.id && S.inSyncScope(x)).map(x => `<option value="${x.id}" ${d.manager === x.id ? 'selected' : ''}>${h(x.display)}</option>`).join('')}</select></label></div>
        <div class="row2">${sf('Main phone:', 'phone', d, 'ad.f.office')}${sf('Mobile:', 'mobile', d, 'ad.f.office')}</div>
        <p data-x="adac.f.manager">Direct reports: ${reports.map(x => h(x.display)).join(', ') || '(none)'}</p>
        ${sf('Street:', 'street', d, 'adac.f.address')}<div class="row2">${sf('City:', 'city', d, 'adac.f.address')}${sf('State/Province:', 'state', d, 'adac.f.address')}</div><div class="row2">${sf('Zip/Postal code:', 'zip', d, 'adac.f.address')}${sf('Country/Region:', 'country', d, 'adac.f.address')}</div>${sf('Description:', 'desc', d, 'adac.col.desc')}`],
      ['memberof', 'Member Of', 'adac.sec.memberof', () => memberOfHtml(d.groups, selG) + '<p class="note">Every user is also a member of Domain Users (the primary group), which is not listed.</p>'],
      ['pso', 'Password Settings', 'adac.sec.pso', () => `<p data-x="adac.sec.pso">Directly Associated Password Settings:</p><div class="adac-grid"><table><thead><tr><th>Name</th><th>Precedence</th></tr></thead><tbody>${AX().psos.filter(p => p.applies.includes(u.id)).map(p => `<tr><td>${h(p.name)}</td><td>${p.prec}</td></tr>`).join('') || '<tr class="empty"><td colspan="2">None</td></tr>'}</tbody></table></div><p class="note">Resultant password settings: <b>${pso ? h(pso.name) : 'Default Domain Policy'}</b>${pso ? ' (precedence ' + pso.prec + ')' : ''}.</p>`],
      ['profile', 'Profile', 'adac.sec.profile', () => `${sf('Profile path:', 'profilePath', d, 'ad.f.profilepath')}${sf('Log on script:', 'script', d, 'ad.f.script')}<label data-x="ad.f.home">Home folder — Connect:<span class="inline"><select data-f="homeDrive" style="width:70px;flex:none">${['', 'H:', 'U:', 'Z:'].map(l => `<option ${d.homeDrive === l ? 'selected' : ''}>${l}</option>`).join('')}</select><span style="align-self:center">To:</span><input type="text" data-f="homeDir" value="${h(d.homeDir)}" placeholder="\\\\BW-FS01\\home$\\${h(u.sam)}"></span></label>`],
      ['policy', 'Policy', 'adac.sec.policy', () => `<label data-x="adac.sec.policy">Authentication Policy:<select disabled><option>(none)</option></select></label><p class="note">Assign an authentication policy to restrict where this account may sign in. None are defined in this domain.</p>`],
      ['silo', 'Silo', 'adac.sec.policy', () => `<label data-x="adac.sec.policy">Authentication Policy Silo:<select disabled><option>(none)</option></select></label>`],
      ['ext', 'Extensions', 'adac.sec.ext', () => `<div class="tabs"><button class="on">Security</button><button disabled>Attribute Editor</button></div><div class="tabpane" style="min-height:60px"><p class="note" data-x="adac.sec.ext">The classic tabs of Active Directory Users and Computers appear here. To see every raw attribute of this account, open it in <a data-go="adsi">ADSI Edit</a>.</p></div>`]], {
      d,
      wire: mm => {
        mm.$$('.mo').forEach(r => r.onclick = () => { selG = r.dataset.id; mm.draw(); });
        mm.$('#as-gadd').onclick = () => S.pick({ title: 'Select Groups', x: 'ad.picker', prompt: 'Enter the object names to select:', items: groupItems(d.groups), onPick: ids => { d.groups = d.groups.concat(ids); mm.draw(); } });
        mm.$('#as-grem').onclick = () => { if (selG) { d.groups = d.groups.filter(g => g !== selG); selG = null; mm.draw(); } };
        const lk = mm.$('[data-go=adsi]'); if (lk) lk.onclick = () => S.go('adsi');
      },
      apply: () => {
        const sam = d.sam.trim();
        if (!sam || !d.display.trim()) return stopBox(ACM, 'The following fields are mandatory: Full name, User SamAccountName logon.');
        if (S.all('user').some(x => x.id !== u.id && x.sam.toLowerCase() === sam.toLowerCase())) return stopBox(ACM, `The specified account already exists.<br><br>The logon name "${h(sam)}" is already in use in this enterprise.`);
        if (d.mustChange && d.pwdNeverExpires) return warnBox(ACM, 'You have selected both "Password never expires" and "User must change password at next log on". These options conflict — choose one.');
        if (d.mustChange && d.cannotChange) return warnBox(ACM, 'You cannot select both "User must change password at next log on" and "User cannot change password" for the same user.');
        const now0 = { first: d.first.trim(), last: d.last.trim(), display: d.display.trim(), desc: d.desc, office: d.office, phone: d.phone, sam, title: d.title, dept: d.dept };
        UEXTRA.forEach(f => { now0[f] = d[f]; });
        const changed = Object.keys(now0).filter(f => (u[f] || '') !== now0[f]), args = changed.filter(f => PARAM[f]).map(f => `-${PARAM[f]}:${now0[f] ? q(now0[f]) : '$null'}`);
        if ((d.manager || null) !== u.manager) args.push('-Manager:' + (d.manager ? q(S.dnOf(S.obj(d.manager))) : '$null'));
        if (d.cannotChange !== u.cannotChange) args.push('-CannotChangePassword:$' + d.cannotChange);
        if (d.pwdNeverExpires !== u.pwdNeverExpires) args.push('-PasswordNeverExpires:$' + d.pwdNeverExpires);
        if (d.mustChange !== u.mustChange) args.push('-ChangePasswordAtLogon:$' + d.mustChange);
        const dn0 = S.dnOf(u);
        if (changed.length || (d.manager || null) !== u.manager || d.cannotChange !== u.cannotChange || d.pwdNeverExpires !== u.pwdNeverExpires) {
          Object.assign(u, now0, { manager: d.manager || null, cannotChange: d.cannotChange, pwdNeverExpires: d.pwdNeverExpires });
          S.did(`Updated ${u.display}`, `<p>Changed: ${changed.concat((d.manager || null) !== u.manager ? [] : []).map(f => '<code>' + (PARAM[f] || f) + '</code>').join(', ') || 'account options'}.</p><p>These are ordinary attributes on the user object. Job title, department, manager and phone numbers feed the address book in Outlook and the org chart in Teams.</p>${S.inSyncScope(u) ? '<p class="sync"><gl-i class=sync></gl-i> Entra Connect copies the change to Microsoft 365 at the next sync.</p>' : ''}`);
        }
        if (d.mustChange !== u.mustChange) { u.mustChange = d.mustChange; if (d.mustChange) u.pwdLastSet = null; }
        if (args.length) ps(`Set-ADUser -Identity:${q(dn0)} ${args.join(' ')}`);
        if (changed.includes('display') && dn0 !== S.dnOf(u)) ps(`Rename-ADObject -Identity:${q(dn0)} -NewName:${q(u.display)}`);
        if (d.unlock && u.locked) { S.act.unlock(u); ps(`Unlock-ADAccount ${idq(u)}`); }
        if (d.disabled === u.enabled) { S.act.setEnabled(u, !d.disabled); ps(`${d.disabled ? 'Disable' : 'Enable'}-ADAccount ${idq(u)}`); }
        const cur = S.groupsOf(u.id).map(g => g.id);
        d.groups.filter(g => !cur.includes(g)).forEach(g => { if (S.act.addToGroup(u, S.obj(g))) ps(`Add-ADPrincipalGroupMembership ${idq(u)} -MemberOf:${q(S.dnOf(S.obj(g)))}`); });
        cur.filter(g => !d.groups.includes(g)).forEach(g => { if (S.act.removeFromGroup(u, S.obj(g))) ps(`Remove-ADPrincipalGroupMembership -Confirm:$false ${idq(u)} -MemberOf:${q(S.dnOf(S.obj(g)))}`); });
        S.commit();
      }
    });
    return m;
  }
  function groupSheet(g) {
    const d = { name: g.name, desc: g.desc || '', members: g.members.slice(), groups: S.groupsOf(g.id).map(x => x.id) };
    const implicit = g.id === 'g-du' || g.id === 'g-dcomp';
    let selM = null, selG = null;
    return sheet(g.name, `${S.ic('group', 32)}<b>${h(g.name)}</b>`, [
      ['group', 'Group', 'adac.sec.group', () => `<div class="row2">${sf('Group name: <i class="req">*</i>', 'name', d, 'adac.obj.group')}<label data-x="ad.f.sam">Group (SamAccountName) name:<input type="text" value="${h(g.name)}" disabled></label></div>
        <div class="row2"><fieldset data-x="ad.g.type"><legend>Group type</legend>${['Security', 'Distribution'].map(s => `<label class="ck"><input type="radio" disabled ${g.gtype === s ? 'checked' : ''}><span>${s}</span></label>`).join('')}</fieldset><fieldset data-x="ad.g.scope"><legend>Group scope</legend>${['Domain local', 'Global', 'Universal'].concat(g.scope === 'Builtin local' ? ['Builtin local'] : []).map(s => `<label class="ck"><input type="radio" disabled ${g.scope === s ? 'checked' : ''}><span>${s}</span></label>`).join('')}</fieldset></div>
        ${sf('Description:', 'desc', d, 'adac.col.desc')}${sc('Protect from accidental deletion', 'x1', { x1: false }, 'adac.protect', 'disabled')}`],
      ['managedby', 'Managed By', 'adac.sec.managedby', () => `<label data-x="adac.sec.managedby">Managed by:<input type="text" value="" disabled></label><label class="ck"><input type="checkbox" disabled><span>Manager can update membership list</span></label>`],
      ['memberof', 'Member Of', 'adac.sec.memberof', () => memberOfHtml(d.groups, selG)],
      ['members', 'Members', 'adac.sec.members', () => `<div class="adac-grid" data-x="adac.sec.members"><table><thead><tr><th>Name</th><th>Active Directory Domain Services Folder</th></tr></thead><tbody>${implicit ? '<tr class="empty"><td colspan="2">Membership of this group is automatic (it is every account\'s primary group), so members are not listed here.</td></tr>' : d.members.map(id => { const o = S.obj(id); return o ? `<tr class="mm ${selM === id ? 'sel' : ''}" data-id="${id}"><td><span class="ti">${ico(o)}</span>${h(S.nameOf(o))}</td><td>${h(S.pathOf(o.parent))}</td></tr>` : ''; }).join('') || '<tr class="empty"><td colspan="2">This group has no members.</td></tr>'}</tbody></table></div>
        <div class="btnrow"><button class="btn" id="as-madd" data-x="adac.sec.members" ${implicit ? 'disabled' : ''}>Add…</button><button class="btn" id="as-mrem" data-x="adac.sec.members" ${implicit ? 'disabled' : ''}>Remove</button></div>`],
      ['pso', 'Password Settings', 'adac.sec.pso', () => `<div class="adac-grid" data-x="adac.sec.pso"><table><thead><tr><th>Name</th><th>Precedence</th></tr></thead><tbody>${AX().psos.filter(p => p.applies.includes(g.id)).map(p => `<tr><td>${h(p.name)}</td><td>${p.prec}</td></tr>`).join('') || '<tr class="empty"><td colspan="2">None</td></tr>'}</tbody></table></div>`]], {
      d,
      wire: mm => {
        mm.$$('.mo').forEach(r => r.onclick = () => { selG = r.dataset.id; mm.draw(); });
        mm.$$('.mm').forEach(r => r.onclick = () => { selM = r.dataset.id; mm.draw(); });
        mm.$('#as-gadd').onclick = () => S.pick({ title: 'Select Groups', x: 'ad.picker', prompt: 'Enter the object names to select:', items: groupItems(d.groups.concat(g.id)), onPick: ids => { d.groups = d.groups.concat(ids); mm.draw(); } });
        mm.$('#as-grem').onclick = () => { if (selG) { d.groups = d.groups.filter(x => x !== selG); selG = null; mm.draw(); } };
        mm.$('#as-madd').onclick = () => S.pick({ title: 'Select Users, Contacts, Computers, Service Accounts, or Groups', x: 'ad.picker', prompt: 'Enter the object names to select:', types: 'Users, Contacts, Computers, Service Accounts, or Groups', items: S.all('user').filter(x => x.parent && !d.members.includes(x.id)).map(x => ({ id: x.id, label: x.display, sub: x.sam + ' · ' + x.title, icon: S.ic('user') })), onPick: ids => { d.members = d.members.concat(ids); mm.draw(); } });
        mm.$('#as-mrem').onclick = () => { if (selM) { d.members = d.members.filter(x => x !== selM); selM = null; mm.draw(); } };
      },
      apply: () => {
        if (!d.name.trim()) return stopBox(ACM, 'The following fields are mandatory: Group name.');
        if (S.all('group').some(x => x !== g && x.name.toLowerCase() === d.name.trim().toLowerCase())) return stopBox(ACM, 'The specified group already exists.');
        const dn0 = S.dnOf(g);
        if (d.name.trim() !== g.name || d.desc !== (g.desc || '')) { ps(`Set-ADGroup -Identity:${q(dn0)}${d.desc !== (g.desc || '') ? ' -Description:' + q(d.desc) : ''}${d.name.trim() !== g.name ? ' -SamAccountName:' + q(d.name.trim()) : ''}`); g.name = d.name.trim(); g.desc = d.desc; S.did(`Updated group ${g.name}`, '<p>Name/description changed. Renaming a group does not affect its members or the permissions it grants, because permissions point at the group\'s SID, not its name.</p>'); }
        d.members.filter(id => !g.members.includes(id)).forEach(id => { if (S.act.addToGroup(S.obj(id), g)) ps(`Set-ADGroup -Add:@{'Member'=${q(S.dnOf(S.obj(id)))}} ${idq(g)}`); });
        g.members.filter(id => !d.members.includes(id)).forEach(id => { const o = S.obj(id); if (o && S.act.removeFromGroup(o, g)) ps(`Set-ADGroup ${idq(g)} -Remove:@{'Member'=${q(S.dnOf(o))}}`); });
        const cur = S.groupsOf(g.id).map(x => x.id);
        d.groups.filter(x => !cur.includes(x)).forEach(x => { if (S.act.addToGroup(g, S.obj(x))) ps(`Set-ADGroup -Add:@{'Member'=${q(S.dnOf(g))}} ${idq(S.obj(x))}`); });
        cur.filter(x => !d.groups.includes(x)).forEach(x => { if (S.act.removeFromGroup(g, S.obj(x))) ps(`Set-ADGroup ${idq(S.obj(x))} -Remove:@{'Member'=${q(S.dnOf(g))}}`); });
        S.commit();
      }
    });
  }
  function computerSheet(c) {
    const d = { desc: c.desc || '', user: c.user || '', groups: S.groupsOf(c.id).map(x => x.id) };
    let selG = null;
    const isDC = c.parent === 'dc' || DCIDS.includes(c.id);
    return sheet(c.name, `${S.ic(c.enabled ? 'computer' : ['computer', 'off'], 32)}<b>${h(c.name)}</b>`, [
      ['computer', 'Computer', 'adac.sec.computer', () => `<div class="row2"><label data-x="adac.obj.computer">Computer name:<input type="text" value="${h(c.name)}" disabled></label><label data-x="ad.f.sam">Computer (NetBIOS) name:<input type="text" value="${h(c.name)}" disabled></label></div>
        <div class="row2"><label data-x="ad.c.dns">DNS name:<input type="text" value="${h(c.name.toLowerCase() + '.' + dom)}" disabled></label><label data-x="ad.c.dctype">DC type:<input type="text" value="${isDC ? (SS().dc[c.id] && SS().dc[c.id].gc ? 'Global Catalog' : 'Domain Controller') : 'Workstation or server'}" disabled></label></div>
        ${isDC ? ro('Site:', siteName((SS().dc[c.id] || {}).site), 'ss.site') : ''}${sf('Description:', 'desc', d, 'adac.col.desc')}
        <div class="row2"><label data-x="ad.c.os">Operating system:<input type="text" value="${h(c.os || '')}" disabled></label><label data-x="ad.c.secure">Secure channel:<input type="text" value="${c.trustBroken ? 'Broken — trust relationship failed' : 'Healthy'}" disabled></label></div>
        ${sc('Protect from accidental deletion', 'x1', { x1: isDC }, 'adac.protect', 'disabled')}`],
      ['managedby', 'Managed By', 'adac.sec.managedby', () => `<label data-x="ad.c.managed">Managed by / assigned user:<select data-f="user"><option value="">(nobody)</option>${S.all('user').filter(x => x.parent && S.inSyncScope(x)).map(x => `<option value="${x.id}" ${d.user === x.id ? 'selected' : ''}>${h(x.display)}</option>`).join('')}</select></label>`],
      ['memberof', 'Member Of', 'adac.sec.memberof', () => memberOfHtml(d.groups, selG) + `<p class="note">Primary group: ${isDC ? 'Domain Controllers' : 'Domain Computers'} (not listed).</p>`],
      ['policy', 'Policy', 'adac.sec.policy', () => `<label data-x="adac.sec.policy">Authentication Policy:<select disabled><option>(none)</option></select></label>`],
      ['deleg', 'Delegation', 'adac.sec.deleg', () => `<label class="ck" data-x="adac.sec.deleg"><input type="radio" disabled ${isDC ? '' : 'checked'}><span>Do not trust this computer for delegation</span></label><label class="ck"><input type="radio" disabled ${isDC ? 'checked' : ''}><span>Trust this computer for delegation to any service (Kerberos only)</span></label><label class="ck"><input type="radio" disabled><span>Trust this computer for delegation to specified services only</span></label>`]], {
      d,
      wire: mm => {
        mm.$$('.mo').forEach(r => r.onclick = () => { selG = r.dataset.id; mm.draw(); });
        mm.$('#as-gadd').onclick = () => S.pick({ title: 'Select Groups', x: 'ad.picker', prompt: 'Enter the object names to select:', items: groupItems(d.groups), onPick: ids => { d.groups = d.groups.concat(ids); mm.draw(); } });
        mm.$('#as-grem').onclick = () => { if (selG) { d.groups = d.groups.filter(x => x !== selG); selG = null; mm.draw(); } };
      },
      apply: () => {
        if (d.desc !== (c.desc || '') || (d.user || null) !== c.user) { ps(`Set-ADComputer ${idq(c)}${d.desc !== (c.desc || '') ? ' -Description:' + q(d.desc) : ''}${(d.user || null) !== c.user ? ' -ManagedBy:' + (d.user ? q(S.dnOf(S.obj(d.user))) : '$null') : ''}`); c.desc = d.desc; c.user = d.user || null; S.did(`Updated computer ${c.name}`, '<p>The description and assigned user are documentation only — they do not change who can log on to the PC — but good descriptions save a lot of time when you need to find "Sophie\'s laptop" in a hurry.</p>'); }
        const cur = S.groupsOf(c.id).map(x => x.id);
        d.groups.filter(x => !cur.includes(x)).forEach(x => { if (S.act.addToGroup(c, S.obj(x))) ps(`Add-ADPrincipalGroupMembership ${idq(c)} -MemberOf:${q(S.dnOf(S.obj(x)))}`); });
        cur.filter(x => !d.groups.includes(x)).forEach(x => { if (S.act.removeFromGroup(c, S.obj(x))) ps(`Remove-ADPrincipalGroupMembership -Confirm:$false ${idq(c)} -MemberOf:${q(S.dnOf(S.obj(x)))}`); });
        S.commit();
      }
    });
  }
  function ouSheet(c) {
    const d = { desc: c.desc || '', protect: !!c.protected }, isOU = c.kind === 'ou';
    return sheet(c.id === 'root' ? dom : c.name, `${S.ic(isOU ? 'ou' : c.kind === 'domain' ? 'domain' : 'folder', 32)}<b>${h(c.id === 'root' ? dom : c.name)}</b>`, [
      ['ou', c.kind === 'domain' ? 'Domain' : isOU ? 'Organizational Unit' : 'Container', 'adac.sec.ou', () => `<label data-x="adac.obj.ou">Name:<input type="text" value="${h(c.name)}" disabled></label>${ro('Distinguished name:', cdn(c.id), 'adac.f.dn')}${sf('Description:', 'desc', d, 'adac.col.desc', c.kind === 'domain' ? 'disabled' : '')}
        ${c.kind === 'domain' ? ro('Domain functional level:', AX().dfl, 'dt.level') + ro('Forest functional level:', AX().ffl, 'dt.level') : sc('Protect from accidental deletion', 'protect', d, 'adac.protect', isOU ? '' : 'disabled')}`],
      ['managedby', 'Managed By', 'adac.sec.managedby', () => `<label data-x="adac.sec.managedby">Managed by:<input type="text" value="" disabled></label>`],
      ['ext', 'Extensions', 'adac.sec.ext', () => `<p class="note" data-x="adac.sec.ext">Group Policy links are managed in Group Policy Management, not here. This OU contains ${S.state.objects.filter(o => o.parent === c.id).length} object(s) and ${kids(c.id).length} child container(s).</p>`]], {
      d,
      apply: () => {
        if (c.kind === 'domain') return;
        const args = [];
        if (d.desc !== (c.desc || '')) { c.desc = d.desc; args.push('-Description:' + q(d.desc)); }
        if (isOU && d.protect !== !!c.protected) { c.protected = d.protect; args.push('-ProtectedFromAccidentalDeletion:$' + d.protect); S.did(`${d.protect ? 'Protected' : 'Removed the protection of'} OU ${c.name}`, d.protect ? '<p>Windows added a <b>Deny — Delete</b> permission for <i>Everyone</i> on the OU. Even a Domain Admin now gets "Access is denied" when trying to delete or move it, until this tick is cleared.</p>' : '<p>The <b>Deny — Delete</b> permission was removed. The OU can now be deleted or moved — and, with it, the Group Policy links of everything inside. Put the tick back when you are done.</p>'); }
        if (args.length) ps(`Set-ADObject -Identity:${q(cdn(c.id))} ${args.join(' ')}`);
        S.commit();
      }
    });
  }
  // ---- Fine-grained password policies ("Password Settings") ----
  function psoSheet(p, readonly) {
    const a = AX(), isNew = !p;
    const d = Object.assign({ name: '', prec: '', desc: '', minLenOn: true, minLen: '12', histOn: true, hist: '24', complex: true, reversible: false, minAgeOn: true, minAge: '1', maxAgeOn: true, maxAge: '42', lockOn: true, lockN: '5', lockReset: '30', lockFor: 'dur', lockDur: '30', applies: [] }, p ? JSON.parse(JSON.stringify(p)) : {});
    ['prec', 'minLen', 'hist', 'minAge', 'maxAge', 'lockN', 'lockReset', 'lockDur'].forEach(f => { d[f] = String(d[f]); });
    let selA = null;
    const num = (label, f, on, x) => `<div class="pso-num" data-x="${x}">${on ? sc(label, on, d, x) : `<span>${label}</span>`}<input type="text" data-f="${f}" value="${h(d[f])}"></div>`;
    return sheet(isNew ? 'Create Password Settings' : d.name, `${J.ntds}<b>${isNew ? 'Create Password Settings' : h(d.name)}</b>${readonly ? ' <span class="note">&nbsp;— resultant password settings (read-only)</span>' : ''}`, [
      ['pso', 'Password Settings', 'adac.pso', () => `<div class="row2"><div>${sf('Name: <i class="req">*</i>', 'name', d, 'adac.pso.name', isNew ? '' : 'disabled')}${sf('Precedence: <i class="req">*</i>', 'prec', d, 'adac.pso.precedence')}
        ${num('Enforce minimum password length — minimum password length (characters):', 'minLen', 'minLenOn', 'adac.pso.length')}${num('Enforce password history — number of passwords remembered:', 'hist', 'histOn', 'adac.pso.history')}
        ${sc('Password must meet complexity requirements', 'complex', d, 'adac.pso.complex')}${sc('Store password using reversible encryption', 'reversible', d, 'adac.pso.reversible')}${sc('Protect from accidental deletion', 'x1', { x1: false }, 'adac.protect', 'disabled')}${sf('Description:', 'desc', d, 'adac.col.desc')}</div>
        <div><fieldset data-x="adac.pso.age"><legend>Password age options</legend>${num('Enforce minimum password age — user cannot change the password within (days):', 'minAge', 'minAgeOn', 'adac.pso.age')}${num('Enforce maximum password age — user must change the password after (days):', 'maxAge', 'maxAgeOn', 'adac.pso.age')}</fieldset>
        <fieldset data-x="adac.pso.lockout"><legend>${sc('Enforce account lockout policy', 'lockOn', d, 'adac.pso.lockout')}</legend>${num('Number of failed logon attempts allowed:', 'lockN', null, 'adac.pso.lockout')}${num('Reset failed logon attempts count after (mins):', 'lockReset', null, 'adac.pso.lockout')}
          <p>Account will be locked out</p><label class="ck"><input type="radio" name="lf" value="dur" ${d.lockFor === 'dur' ? 'checked' : ''}><span>For a duration of (mins):</span></label>${num('', 'lockDur', null, 'adac.pso.lockout')}<label class="ck"><input type="radio" name="lf" value="admin" ${d.lockFor === 'admin' ? 'checked' : ''}><span>Until an administrator manually unlocks the account</span></label></fieldset></div></div>`],
      ['applies', 'Directly Applies To', 'adac.pso.applies', () => `<div class="adac-grid" data-x="adac.pso.applies"><table><thead><tr><th>Name</th><th>Type</th></tr></thead><tbody>${d.applies.map(id => { const o = S.obj(id); return o ? `<tr class="pa ${selA === id ? 'sel' : ''}" data-id="${id}"><td><span class="ti">${ico(o)}</span>${h(S.nameOf(o))}</td><td>${acType(o)}</td></tr>` : ''; }).join('') || '<tr class="empty"><td colspan="2">Nobody yet. Until you add a group or user, this policy affects no one.</td></tr>'}</tbody></table></div>
        <div class="btnrow"><button class="btn" id="pso-add" data-x="adac.pso.applies">Add…</button><button class="btn" id="pso-rem" data-x="adac.pso.applies">Remove</button></div><p class="note">Password settings can only be applied to <b>users</b> and <b>global security groups</b> — not to an OU.</p>`]], {
      d, readonly,
      wire: mm => {
        mm.$$('input[name=lf]').forEach(r => r.onchange = () => { d.lockFor = r.value; });
        mm.$$('.pa').forEach(r => r.onclick = () => { selA = r.dataset.id; mm.draw(); });
        const add = mm.$('#pso-add'), rem = mm.$('#pso-rem');
        if (readonly) { add.disabled = rem.disabled = true; mm.$$('input').forEach(i => { i.disabled = true; }); return; }
        add.onclick = () => S.pick({ title: 'Select Users or Groups', x: 'adac.pso.applies', prompt: 'Enter the object names to select:', types: 'Users or Groups', items: S.all('group').filter(g => g.scope === 'Global' && g.gtype === 'Security' && !d.applies.includes(g.id)).map(g => ({ id: g.id, label: g.name, sub: g.desc, icon: S.ic('group') })).concat(S.all('user').filter(u => u.parent && !u.cloudOnly && !d.applies.includes(u.id)).map(u => ({ id: u.id, label: u.display, sub: u.sam, icon: S.ic('user') }))), onPick: ids => { d.applies = d.applies.concat(ids); mm.draw(); } });
        rem.onclick = () => { if (selA) { d.applies = d.applies.filter(x => x !== selA); selA = null; mm.draw(); } };
      },
      apply: () => {
        const n = f => +d[f], int = (f, lo, hi) => /^\d+$/.test(String(d[f]).trim()) && n(f) >= lo && n(f) <= hi;
        const name = d.name.trim();
        if (!name || !String(d.prec).trim()) return stopBox(ACM, 'The following fields are mandatory: Name, Precedence.');
        if (!int('prec', 1, 2147483647)) return stopBox(ACM, 'Precedence must be a whole number of 1 or more. The policy with the LOWEST number wins.');
        if (isNew && a.psos.some(x => x.name.toLowerCase() === name.toLowerCase())) return stopBox(ACM, 'An object with this name already exists in the Password Settings Container.');
        if (d.minLenOn && !int('minLen', 0, 255)) return stopBox(ACM, 'The minimum password length must be between 0 and 255 characters.');
        if (d.histOn && !int('hist', 0, 1024)) return stopBox(ACM, 'The password history must be between 0 and 1024 passwords.');
        if (d.minAgeOn && !int('minAge', 0, 998)) return stopBox(ACM, 'The minimum password age must be between 0 and 998 days.');
        if (d.maxAgeOn && !int('maxAge', 1, 999)) return stopBox(ACM, 'The maximum password age must be between 1 and 999 days.');
        if (d.minAgeOn && d.maxAgeOn && n('minAge') >= n('maxAge')) return stopBox(ACM, 'The minimum password age must be less than the maximum password age.');
        if (d.lockOn && (!int('lockN', 1, 65535) || !int('lockReset', 1, 99999) || (d.lockFor === 'dur' && !int('lockDur', 1, 99999)))) return stopBox(ACM, 'Fill in the account lockout numbers: attempts 1–65535, minutes 1–99999.');
        if (d.lockOn && d.lockFor === 'dur' && n('lockDur') < n('lockReset')) return stopBox(ACM, 'The lockout duration must be greater than or equal to the "reset failed logon attempts count after" value.');
        const clash = a.psos.find(x => x.id !== d.id && x.prec === n('prec'));
        const rec = { id: d.id || S.uid('pso'), name, prec: n('prec'), desc: d.desc, minLenOn: d.minLenOn, minLen: d.minLenOn ? n('minLen') : 0, histOn: d.histOn, hist: d.histOn ? n('hist') : 0, complex: d.complex, reversible: d.reversible, minAgeOn: d.minAgeOn, minAge: d.minAgeOn ? n('minAge') : 0, maxAgeOn: d.maxAgeOn, maxAge: d.maxAgeOn ? n('maxAge') : 0, lockOn: d.lockOn, lockN: d.lockOn ? n('lockN') : 0, lockReset: n('lockReset') || 30, lockFor: d.lockFor, lockDur: n('lockDur') || 30, applies: d.applies.slice() };
        const dnp = 'CN=' + name + ',CN=Password Settings Container,CN=System,' + BASE, span = (days) => days + '.00:00:00', mins = m0 => '00:' + String(m0 % 60).padStart(2, '0') + ':00';
        const body = `-ComplexityEnabled:$${rec.complex} -LockoutDuration:${q(rec.lockOn && rec.lockFor === 'dur' ? Math.floor(rec.lockDur / 60) + ':' + String(rec.lockDur % 60).padStart(2, '0') + ':00' : '00:00:00')} -LockoutObservationWindow:${q(Math.floor(rec.lockReset / 60) + ':' + String(rec.lockReset % 60).padStart(2, '0') + ':00')} -LockoutThreshold:${q(rec.lockN)} -MaxPasswordAge:${q(span(rec.maxAge))} -MinPasswordAge:${q(span(rec.minAge))} -MinPasswordLength:${q(rec.minLen)} -PasswordHistoryCount:${q(rec.hist)} -Precedence:${q(rec.prec)} -ReversibleEncryptionEnabled:$${rec.reversible}`;
        void mins;
        if (isNew) { a.psos.push(rec); ps(`New-ADFineGrainedPasswordPolicy ${body} -Name:${q(name)} -ProtectedFromAccidentalDeletion:$false`); if (rec.applies.length) ps(`Add-ADFineGrainedPasswordPolicySubject -Identity:${q(dnp)} -Subjects:${rec.applies.map(id => q(S.dnOf(S.obj(id)))).join(',')}`); }
        else {
          const old = a.psos.find(x => x.id === rec.id), add = rec.applies.filter(x => !old.applies.includes(x)), rem = old.applies.filter(x => !rec.applies.includes(x));
          Object.assign(old, rec); ps(`Set-ADFineGrainedPasswordPolicy -Identity:${q(dnp)} ${body}`);
          if (add.length) ps(`Add-ADFineGrainedPasswordPolicySubject -Identity:${q(dnp)} -Subjects:${add.map(id => q(S.dnOf(S.obj(id)))).join(',')}`);
          if (rem.length) ps(`Remove-ADFineGrainedPasswordPolicySubject -Confirm:$false -Identity:${q(dnp)} -Subjects:${rem.map(id => S.obj(id) ? q(S.dnOf(S.obj(id))) : '""').join(',')}`);
        }
        A.nav = 'v:psc'; A.pick = 'p:' + rec.id;
        S.did(`${isNew ? 'Created' : 'Changed'} the password settings ${name}`, `<p>A domain has <b>one</b> password policy for everyone (in the Default Domain Policy). A <b>fine-grained password policy</b> — a Password Settings Object, PSO — is the supported way to make an exception: longer passwords for administrators, or no expiry for service accounts.</p><p>It applies to <b>${rec.applies.map(id => h(S.nameOf(S.obj(id)))).join(', ') || 'nobody yet'}</b>. When several PSOs reach the same user, one applied to the user directly wins over one applied through a group; after that the <b>lowest precedence number</b> wins.</p>${clash ? `<p><gl-i class=warn></gl-i> <b>${h(clash.name)}</b> has the same precedence (${rec.prec}). Windows then picks by object GUID — in other words, at random. Give each PSO its own number.</p>` : ''}${rec.reversible ? '<p><gl-i class=warn></gl-i> <b>Reversible encryption</b> stores passwords in a form that can be turned back into plain text. Leave it off unless an old application truly requires it.</p>' : ''}<p>The new rules bite the next time each person changes their password.</p>`);
        S.commit();
      }
    });
  }

  // ---- New objects ("Create User" and friends). The objects have exactly the shape ADUC creates. ----
  const createIn = cid => `<p class="as-createin" data-x="adac.new.createin">Create in: <b>${h(cdn(cid))}</b> &nbsp;<a class="off">Change…</a></p>`;
  function acNewUser(cid) {
    const d = { first: '', last: '', display: '', sam: '', suffix: S.MAIL, pw: '', pw2: '', opt: 'must', never: false, cannot: false, title: '', dept: '', office: 'London HQ', manager: '', desc: '' }, touched = {};
    sheet('Create User', `${S.ic('user', 32)}<b>Create User:</b> <span id="nu-title"></span>`, [
      ['account', 'Account', 'adac.sec.account', () => `<div class="row2">${sf('First name:', 'first', d, 'ad.f.name')}${sf('Last name:', 'last', d, 'ad.f.name')}</div>${sf('Full name: <i class="req">*</i>', 'display', d, 'ad.f.display')}
        <label data-x="adac.f.upn">User UPN logon:<span class="inline"><input type="text" data-f="sam2" value="${h(d.sam)}" disabled><select data-f="suffix">${AX().upn.concat(dom).map(x => `<option value="${h(x)}" ${d.suffix === x ? 'selected' : ''}>@${h(x)}</option>`).join('')}</select></span></label>
        <label data-x="ad.f.sam">User SamAccountName logon: <i class="req">*</i><span class="inline"><input type="text" value="${S.NETBIOS}\\" disabled style="flex:none;width:110px"><input type="text" data-f="sam" value="${h(d.sam)}"></span></label>
        <div class="row2"><label data-x="ad.rp.new">Password:<input type="password" data-f="pw" value="${h(d.pw)}" autocomplete="off"></label><label data-x="ad.rp.new">Confirm password:<input type="password" data-f="pw2" value="${h(d.pw2)}" autocomplete="off"></label></div>
        <fieldset data-x="adac.f.pwopts"><legend>Password options</legend><label class="ck" data-x="ad.rp.must"><input type="radio" name="po" value="must" ${d.opt === 'must' ? 'checked' : ''}><span>User must change password at next log on</span></label><label class="ck"><input type="radio" name="po" value="other" ${d.opt === 'other' ? 'checked' : ''}><span>Other password options</span></label>
          <div style="padding-left:22px">${sc('Password never expires', 'never', d, 'ad.f.never')}${sc('User cannot change password', 'cannot', d, 'ad.f.cannot')}</div></fieldset>
        ${createIn(cid)}<p class="simtip" data-x="ad.nu.naming">Brightwave naming standard: first initial + surname, all lower case — e.g. Sophie Martin = <b>smartin</b>. Leave the password empty and the account is created <b>disabled</b>.</p>`],
      ['org', 'Organization', 'adac.sec.org', () => `<div class="row2">${sf('Job title:', 'title', d, 'adac.f.org')}${sf('Department:', 'dept', d, 'adac.f.org')}</div><div class="row2">${sf('Office:', 'office', d, 'ad.f.office')}<label data-x="adac.f.manager">Manager:<select data-f="manager"><option value="">(none)</option>${S.all('user').filter(x => x.parent && S.inSyncScope(x)).map(x => `<option value="${x.id}" ${d.manager === x.id ? 'selected' : ''}>${h(x.display)}</option>`).join('')}</select></label></div>${sf('Description:', 'desc', d, 'adac.col.desc')}`],
      ['memberof', 'Member Of', 'adac.sec.memberof', () => '<p class="note" data-x="adac.sec.memberof">A new account belongs only to Domain Users. Add it to its department and access groups after it is created (Tasks › Add to group…).</p>']], {
      d,
      wire: mm => {
        mm.$$('input[name=po]').forEach(r => r.onchange = () => { d.opt = r.value; });
        mm.$$('[data-f]').forEach(inp => { const base = inp.oninput; inp.oninput = inp.onchange = () => { base(); const f = inp.dataset.f; touched[f] = true; if (f === 'first' || f === 'last') { if (!touched.display) { d.display = (d.first + ' ' + d.last).trim(); mm.$('[data-f=display]').value = d.display; } if (!touched.sam) { d.sam = ((d.first[0] || '') + d.last).toLowerCase().replace(/[^a-z0-9.-]/g, ''); mm.$('[data-f=sam]').value = d.sam; } } mm.$('[data-f=sam2]').value = d.sam; mm.$('#nu-title').textContent = d.display; }; });
      },
      apply: () => {
        const sam = d.sam.trim(), full = d.display.trim(), err = msg => stopBox(ACM, msg);
        if (!full || !sam) return err('The following fields are mandatory: Full name, User SamAccountName logon.');
        if (sam.length > 20 || /[\s"\/\\\[\]:;|=,+*?<>@]/.test(sam)) return err('The logon name can be at most 20 characters and cannot contain spaces or any of these characters: " / \\ [ ] : ; | = , + * ? &lt; &gt; @');
        if (S.all('user').some(x => x.sam.toLowerCase() === sam.toLowerCase())) return err('The specified account already exists.<br><br>The user logon name you have chosen is already in use in this enterprise. Choose another logon name, and then try again.');
        if (S.state.objects.some(x => x.parent === cid && S.nameOf(x).toLowerCase() === full.toLowerCase())) return err('An attempt was made to add an object to the directory with a name that is already in use.');
        const must = d.opt === 'must', never = d.opt === 'other' && d.never, cannot = d.opt === 'other' && d.cannot, hasPw = !!d.pw;
        if (hasPw && d.pw !== d.pw2) return err('The passwords do not match.');
        if (hasPw && !S.pwOk(d.pw, sam)) { S.explain('ad.rp.policy', true); return err('The password does not meet the length, complexity, or history requirement of the domain.'); }
        const u = {
          id: S.uid('u'), type: 'user', first: d.first.trim(), last: d.last.trim(), display: full, sam, parent: cid, title: d.title, dept: d.dept, manager: d.manager || null, office: d.office, phone: '', desc: d.desc,
          enabled: hasPw, locked: false, badPwd: 0, mustChange: must, cannotChange: cannot, pwdNeverExpires: never, pwdLastSet: must ? null : new Date().toISOString(), lastLogon: null, created: new Date().toISOString(), expires: null, pwdResets: 0,
          cloudOnly: false, upn: d.suffix === S.MAIL ? null : sam + '@' + d.suffix, licenses: [], mfa: 'not-registered', roles: [], aliases: [], forwardTo: null, autoReply: '', sessionsRevoked: null
        };
        S.state.objects.push(u); A.nav = 'c:' + cid; A.pick = u.id;
        ps(`New-ADUser${d.dept ? ' -Department:' + q(d.dept) : ''} -DisplayName:${q(full)}${u.first ? ' -GivenName:' + q(u.first) : ''} -Name:${q(full)}${d.office ? ' -Office:' + q(d.office) : ''} -Path:${q(cdn(cid))} -SamAccountName:${q(sam)}${u.last ? ' -Surname:' + q(u.last) : ''}${d.title ? ' -Title:' + q(d.title) : ''} -Type:"user" -UserPrincipalName:${q(sam + '@' + d.suffix)}`);
        if (hasPw) { ps(`Set-ADAccountPassword ${idq(u)} -NewPassword:"System.Security.SecureString" -Reset:$true`); ps(`Enable-ADAccount ${idq(u)}`); }
        ps(`Set-ADAccountControl -AccountNotDelegated:$false -AllowReversiblePasswordEncryption:$false -CannotChangePassword:$${cannot} -DoesNotRequirePreAuth:$false ${idq(u)} -PasswordNeverExpires:$${never} -UseDESKeyOnly:$false`);
        ps(`Set-ADUser -ChangePasswordAtLogon:$${must} ${idq(u)} -SmartcardLogonRequired:$false`);
        S.did(`Created user ${u.display}`, `<p>A new user object was written to <code>${h(S.pathOf(cid))}</code> with logon name <code>${h(u.sam)}</code> and a brand-new SID. Look at the PowerShell history: the one form you filled in was really <b>four or five cmdlets</b>.</p>${hasPw ? '' : '<p><gl-i class=warn></gl-i> No password was given, so the account was created <b>disabled</b>. Reset its password and enable it before the person starts.</p>'}<p>A new account belongs only to <b>Domain Users</b>. It has no access to department shares, printers or VPN until you add it to the right <b>groups</b>, and no mailbox or Office apps until it has a Microsoft 365 <b>licence</b>.</p>${d.suffix !== S.MAIL ? `<p><gl-i class=warn></gl-i> You gave it the UPN suffix <b>@${h(d.suffix)}</b>. That is not the domain verified in Microsoft 365, so this person's cloud sign-in name will not match their e-mail address.</p>` : ''}${S.inSyncScope(u) ? '<p class="sync"><gl-i class=sync></gl-i> This OU is synchronised, so the account now also appears in the Microsoft 365 admin center (unlicensed).</p>' : '<p class="sync"><gl-i class=warn></gl-i> This container is <b>not</b> synchronised to Microsoft 365. Staff accounts belong under Brightwave › Staff › (department), otherwise they never get a mailbox.</p>'}`);
        S.commit();
      }
    });
  }
  function acNewGroup(cid) {
    const d = { name: '', desc: '', gtype: 'Security', scope: 'Global' };
    sheet('Create Group', `${S.ic('group', 32)}<b>Create Group</b>`, [['group', 'Group', 'adac.sec.group', () => `<div class="row2">${sf('Group name: <i class="req">*</i>', 'name', d, 'adac.obj.group')}<label data-x="ad.f.sam">Group (SamAccountName) name: <i class="req">*</i><input type="text" id="ng-sam" value="${h(d.name)}" disabled></label></div>
      <div class="row2"><fieldset data-x="ad.g.type"><legend>Group type</legend>${['Security', 'Distribution'].map(s => `<label class="ck"><input type="radio" name="gt" value="${s}" ${d.gtype === s ? 'checked' : ''}><span>${s}</span></label>`).join('')}</fieldset><fieldset data-x="ad.g.scope"><legend>Group scope</legend>${['Domain local', 'Global', 'Universal'].map(s => `<label class="ck"><input type="radio" name="gs" value="${s}" ${d.scope === s ? 'checked' : ''}><span>${s}</span></label>`).join('')}</fieldset></div>
      ${sf('Description (what does it grant?):', 'desc', d, 'adac.col.desc')}${createIn(cid)}`]], {
      d, width: 700,
      wire: mm => { mm.$$('input[name=gt]').forEach(r => r.onchange = () => { d.gtype = r.value; }); mm.$$('input[name=gs]').forEach(r => r.onchange = () => { d.scope = r.value; }); const n = mm.$('[data-f=name]'), base = n.oninput; n.oninput = () => { base(); mm.$('#ng-sam').value = d.name; }; },
      apply: () => {
        const name = d.name.trim();
        if (!name) return stopBox(ACM, 'The following fields are mandatory: Group name.');
        if (S.findGroup(name)) return stopBox(ACM, 'The specified group already exists.<br><br>Group names must be unique in the domain.');
        const g = { id: S.uid('g'), type: 'group', name, parent: cid, desc: d.desc, members: [], scope: d.scope, gtype: d.gtype };
        S.state.objects.push(g); A.nav = 'c:' + cid; A.pick = g.id;
        ps(`New-ADGroup${d.desc ? ' -Description:' + q(d.desc) : ''} -GroupCategory:${q(d.gtype)} -GroupScope:${q(d.scope.replace('Domain local', 'DomainLocal'))} -Name:${q(name)} -Path:${q(cdn(cid))} -SamAccountName:${q(name)}`);
        S.did(`Created group ${name}`, `<p>An empty ${h(g.scope)} ${h(g.gtype)} group. A group does nothing by itself: an admin still has to grant the <b>group</b> permission on a folder, printer or app, and then add people to it.</p><p>Always fill in the description — in six months nobody remembers what "Group-7" was for.</p>`);
        S.commit();
      }
    });
  }
  function acNewOU(cid) {
    const d = { name: '', desc: '', protect: true };
    sheet('Create Organizational Unit', `${S.ic('ou', 32)}<b>Create Organizational Unit</b>`, [['ou', 'Organizational Unit', 'adac.sec.ou', () => `${sf('Name: <i class="req">*</i>', 'name', d, 'adac.obj.ou')}${sf('Description:', 'desc', d, 'adac.col.desc')}${sc('Protect from accidental deletion', 'protect', d, 'adac.protect')}${createIn(cid)}`]], {
      d, width: 620,
      apply: () => {
        const name = d.name.trim();
        if (!name) return stopBox(ACM, 'The following fields are mandatory: Name.');
        if (kids(cid).some(c => c.name.toLowerCase() === name.toLowerCase())) return stopBox(ACM, 'An attempt was made to add an object to the directory with a name that is already in use.');
        const c = { id: S.uid('ou'), name, kind: 'ou', parent: cid, protected: d.protect, desc: d.desc };
        S.state.containers.push(c); A.open[cid] = 1; A.nav = 'c:' + cid; A.pick = 'c:' + c.id;
        ps(`New-ADOrganizationalUnit${d.desc ? ' -Description:' + q(d.desc) : ''} -Name:${q(name)} -Path:${q(cdn(cid))} -ProtectedFromAccidentalDeletion:$${d.protect}`);
        S.did(`Created OU ${name}`, '<p>An Organizational Unit is a folder for directory objects. Its two real purposes are: <b>linking Group Policy</b> to everything inside it, and <b>delegating</b> admin rights (for example letting the helpdesk reset passwords only in the Staff OU).</p><p>OUs do <b>not</b> grant access to anything — that is what groups are for.</p>');
        S.commit();
      }
    });
  }
  function acNewComputer(cid) {
    const d = { name: '', desc: '' };
    sheet('Create Computer', `${S.ic('computer', 32)}<b>Create Computer</b>`, [['computer', 'Computer', 'adac.sec.computer', () => `<div class="row2">${sf('Computer name: <i class="req">*</i>', 'name', d, 'adac.obj.computer')}<label data-x="ad.f.sam">Computer (NetBIOS) name: <i class="req">*</i><input type="text" id="nc-sam" value="${h(d.name.toUpperCase())}" disabled></label></div>${sf('Description:', 'desc', d, 'adac.col.desc')}
      <label data-x="adac.new.computer.join">The above user or group can join this computer to a domain:<span class="inline"><input type="text" value="Default: Domain Admins" disabled><button class="btn" disabled>Change…</button></span></label>${createIn(cid)}
      <p class="simtip" data-x="adac.new.computer">This is <b>pre-staging</b>: you create the computer account first, in the right OU, so the PC gets the right Group Policies from the first minute after it joins the domain.</p>`]], {
      d, width: 640,
      wire: mm => { const n = mm.$('[data-f=name]'), base = n.oninput; n.oninput = () => { base(); mm.$('#nc-sam').value = d.name.toUpperCase(); }; },
      apply: () => {
        const name = d.name.trim().toUpperCase();
        if (!name) return stopBox(ACM, 'The following fields are mandatory: Computer name.');
        if (!/^[A-Z0-9][A-Z0-9-]{0,14}$/.test(name)) return stopBox(ACM, 'A computer name can be at most 15 characters and may contain only letters, digits and hyphens.');
        if (S.findComputer(name)) return stopBox(ACM, 'The specified account already exists.<br><br>A computer with this name is already joined to the domain.');
        const used = S.all('computer').map(c => +c.ip.split('.')[3]); let last = 150; while (used.includes(last)) last++;
        const c = { id: S.uid('c'), type: 'computer', name, parent: cid, os: '', desc: d.desc || 'Pre-staged account — not joined yet', ip: '10.10.20.' + last, enabled: true, online: false, user: null, lastLogon: null, created: new Date().toISOString(), resetCount: 0, trustBroken: false, issues: { dns: false, spooler: false, dhcp: false, gpo: false } };
        S.state.objects.push(c); A.nav = 'c:' + cid; A.pick = c.id;
        ps(`New-ADComputer${d.desc ? ' -Description:' + q(d.desc) : ''} -Enabled:$true -Name:${q(name)} -Path:${q(cdn(cid))} -SamAccountName:${q(name + '$')}`);
        S.did(`Pre-staged computer account ${name}`, `<p>The account exists in <code>${h(S.pathOf(cid))}</code>, but no computer is using it yet — it shows as offline until a PC with that name joins the domain.</p><p>Without pre-staging, a newly joined PC lands in the default <b>Computers</b> container, where none of the workstation policies (BitLocker, updates, drive mappings) are linked.</p>`);
        S.commit();
      }
    });
  }

  // ===========================================================================
  // 4. ADSI EDIT
  // ===========================================================================
  // ADSI Edit shows the directory as it really is: a tree of objects, each a bag of attributes.
  // Every node here is { rdn, dn, cls, kids(), attrs(), ed } — "ed" maps an attribute name to the
  // function that stores a new value (returning an error text, or nothing when it worked).
  const ADSI = 'ADSI Edit';
  const E = { conns: [], sel: 'root', open: { root: 1 }, pick: null, back: [], fwd: [], n: 0, filter: { hasValue: true, writable: false, backlinks: true, constructed: false, system: true } };
  const DSID = 'S-1-5-21-1004336348-1177238915-682003330';
  const RID = { 'u-admin': 500, 'u-guest': 501, 'u-krbtgt': 502, 'g-da': 512, 'g-du': 513, 'g-dcomp': 515, 'c-dc01': 1000, 'c-dc02': 1001 };
  const BSID = { 'g-badmins': 'S-1-5-32-544', 'g-brdp': 'S-1-5-32-555', 'g-bacct': 'S-1-5-32-548' };
  const sidOf = o => BSID[o.id] || DSID + '-' + (RID[o.id] || 1103 + hash(o.id) % 8000);
  const NEVER = '9223372036854775807';
  const ft = iso => iso ? String((BigInt(new Date(iso).getTime()) + 11644473600000n) * 10000n) : '0';
  const born = () => (S.obj('c-dc01') || {}).created || ago(900);
  const usn = seed => String(12000 + hash(seed) % 90000);
  const UAC = [[1, 'SCRIPT'], [2, 'ACCOUNTDISABLE'], [8, 'HOMEDIR_REQUIRED'], [16, 'LOCKOUT'], [32, 'PASSWD_NOTREQD'], [64, 'PASSWD_CANT_CHANGE'], [128, 'ENCRYPTED_TEXT_PWD_ALLOWED'], [512, 'NORMAL_ACCOUNT'], [2048, 'INTERDOMAIN_TRUST_ACCOUNT'], [4096, 'WORKSTATION_TRUST_ACCOUNT'], [8192, 'SERVER_TRUST_ACCOUNT'], [65536, 'DONT_EXPIRE_PASSWORD'], [131072, 'MNS_LOGON_ACCOUNT'], [262144, 'SMARTCARD_REQUIRED'], [524288, 'TRUSTED_FOR_DELEGATION'], [1048576, 'NOT_DELEGATED'], [2097152, 'USE_DES_KEY_ONLY'], [4194304, 'DONT_REQ_PREAUTH'], [8388608, 'PASSWORD_EXPIRED'], [16777216, 'TRUSTED_TO_AUTH_FOR_DELEGATION']];
  const uacNames = n => UAC.filter(f => n & f[0]).map(f => `0x${f[0].toString(16).toUpperCase()} = ( ${f[1]} )`);
  const uacOf = o => o.type === 'user' ? 512 + (o.enabled ? 0 : 2) + (o.pwdNeverExpires ? 65536 : 0) : (DCIDS.includes(o.id) || o.parent === 'dc' ? 532480 : 4096) + (o.enabled ? 0 : 2);
  const CLASSES = { user: ['top', 'person', 'organizationalPerson', 'user'], computer: ['top', 'person', 'organizationalPerson', 'user', 'computer'], group: ['top', 'group'], organizationalUnit: ['top', 'organizationalUnit'], container: ['top', 'container'], builtinDomain: ['top', 'builtinDomain'], domainDNS: ['top', 'domain', 'domainDNS'], configuration: ['top', 'configuration'], dMD: ['top', 'dMD'] };
  const CAT = { user: 'Person', computer: 'Computer', group: 'Group', organizationalUnit: 'Organizational-Unit', container: 'Container', builtinDomain: 'Builtin-Domain', domainDNS: 'Domain-DNS', site: 'Site', server: 'Server', nTDSDSA: 'NTDS-DSA', siteLink: 'Site-Link', subnet: 'Subnet', crossRefContainer: 'Cross-Ref-Container', crossRef: 'Cross-Ref', classSchema: 'Class-Schema', attributeSchema: 'Attribute-Schema', 'msDS-PasswordSettings': 'ms-DS-Password-Settings', 'msDS-OptionalFeature': 'ms-DS-Optional-Feature' };
  // The fields ADUC shows, under the attribute names the directory really uses.
  const USTR = { givenName: 'first', sn: 'last', description: 'desc', physicalDeliveryOfficeName: 'office', telephoneNumber: 'phone', title: 'title', department: 'dept', streetAddress: 'street', l: 'city', st: 'state', postalCode: 'zip', co: 'country', wWWHomePage: 'web', profilePath: 'profilePath', scriptPath: 'script', homeDrive: 'homeDrive', homeDirectory: 'homeDir', homePhone: 'homePhone', mobile: 'mobile', facsimileTelephoneNumber: 'fax', ipPhone: 'ipPhone', info: 'notes' };
  const UNSET = { user: ['adminDescription', 'comment', 'company', 'employeeID', 'employeeNumber', 'extensionAttribute1', 'initials', 'jpegPhoto', 'logonHours', 'middleName', 'pager', 'thumbnailPhoto', 'userWorkstations'], group: ['info', 'mail', 'managedBy'], computer: ['location', 'managedBy', 'serialNumber'], organizationalUnit: ['gPOptions', 'managedBy', 'street'], container: ['adminDescription'] };
  const BACKLINK = ['memberOf', 'directReports'], CONSTRUCTED = ['canonicalName', 'msDS-User-Account-Control-Computed', 'msDS-ResultantPSO', 'msDS-UserPasswordExpiryTimeComputed'];
  const SYSTEM = ['distinguishedName', 'objectGUID', 'objectSid', 'objectCategory', 'objectClass', 'whenCreated', 'whenChanged', 'uSNCreated', 'uSNChanged', 'instanceType', 'name', 'sAMAccountType', 'badPwdCount', 'badPasswordTime', 'lastLogon', 'lastLogonTimestamp', 'logonCount', 'primaryGroupID', 'dSCorePropagationData', 'nTSecurityDescriptor', 'cn', 'ou', 'dc'];
  const SYNTAX = { str: 'Unicode String', int: 'Integer', big: 'Large Integer/Interval', dn: 'Distinguished Name', time: 'UTC Coded Time', oct: 'Octet String', sid: 'SID', bool: 'Boolean', sd: 'NT Security Descriptor', oid: 'Object Identifier' };
  const canon = dn => { const parts = dn.split(','), dcs = parts.filter(p => /^DC=/.test(p)).map(p => p.slice(3)).join('.'); return dcs + '/' + parts.filter(p => !/^DC=/.test(p)).reverse().map(p => p.replace(/^[A-Z]+=/, '')).join('/'); };
  const changed = (title, html) => { S.did(title, html); S.commit(); };
  const UNWILLING = 'The server is unwilling to process the request.';

  function common(n, seed, created, when) {
    const key = n.rdn.split('=')[0].toLowerCase();
    created = created || born();      // groups and built-in objects carry no creation date of their own: they date from the domain
    return [[key, 'str', n.rdn.replace(/^[A-Za-z]+=/, '')], ['distinguishedName', 'dn', n.dn], ['instanceType', 'int', 4], ['name', 'str', n.rdn.replace(/^[A-Za-z]+=/, '')], ['objectCategory', 'dn', 'CN=' + (CAT[n.cls] || n.cls) + ',' + SCHEMA],
      ['objectClass', 'oid', CLASSES[n.cls] || ['top', n.cls]], ['objectGUID', 'oct', guid(seed)], ['uSNChanged', 'big', usn(seed + 'c')], ['uSNCreated', 'big', usn(seed)], ['whenChanged', 'time', when || created], ['whenCreated', 'time', created], ['dSCorePropagationData', 'time', '1601-01-01T00:00:00.000Z'], ['canonicalName', 'str', canon(n.dn)]];
  }
  // ---- the nodes ----
  function oNode(o) {
    const n = { rdn: 'CN=' + S.nameOf(o), dn: S.dnOf(o), cls: o.type, o, kids: () => [], ed: {} };
    n.attrs = () => {
      const groups = S.groupsOf(o.id).map(S.dnOf), a = common(n, o.id, o.created, o.pwdLastSet || o.created);
      a.push(['objectSid', 'sid', sidOf(o)], ['memberOf', 'dn', groups], ['description', 'str', o.desc || '']);
      if (o.type === 'user') {
        const pso = resultantPso(o);
        Object.keys(USTR).forEach(k => a.push([k, 'str', o[USTR[k]] || '']));
        a.push(['displayName', 'str', o.display], ['sAMAccountName', 'str', o.sam], ['userPrincipalName', 'str', S.upn(o)], ['mail', 'str', S.inSyncScope(o) ? S.upn(o) : ''], ['proxyAddresses', 'str', S.inSyncScope(o) ? ['SMTP:' + S.upn(o)].concat((o.aliases || []).map(x => 'smtp:' + x)) : []],
          ['manager', 'dn', o.manager && S.obj(o.manager) ? S.dnOf(S.obj(o.manager)) : ''], ['directReports', 'dn', S.all('user').filter(x => x.manager === o.id).map(S.dnOf)],
          ['userAccountControl', 'int', uacOf(o)], ['msDS-User-Account-Control-Computed', 'int', o.locked ? 16 : 0], ['lockoutTime', 'big', o.locked ? ft(ago(0.01)) : '0'], ['badPwdCount', 'int', o.badPwd || 0], ['badPasswordTime', 'big', o.badPwd ? ft(ago(0.01)) : '0'],
          ['pwdLastSet', 'big', ft(o.pwdLastSet)], ['accountExpires', 'big', o.expires ? ft(o.expires) : NEVER], ['lastLogon', 'big', ft(o.lastLogon)], ['lastLogonTimestamp', 'big', ft(o.lastLogon)], ['logonCount', 'int', o.lastLogon ? 40 + hash(o.id) % 900 : 0],
          ['primaryGroupID', 'int', o.id === 'u-guest' ? 514 : 513], ['sAMAccountType', 'int', 805306368], ['codePage', 'int', 0], ['countryCode', 'int', 0], ['adminCount', 'int', S.groupsOf(o.id).some(g => g.id === 'g-da' || g.id === 'g-badmins') ? 1 : ''],
          ['msDS-ResultantPSO', 'dn', pso ? 'CN=' + pso.name + ',CN=Password Settings Container,CN=System,' + BASE : '']);
      } else if (o.type === 'group') {
        const gt = { 'Global': 2, 'Domain local': 4, 'Universal': 8, 'Builtin local': 5 }[o.scope] || 2;
        a.push(['sAMAccountName', 'str', o.name], ['groupType', 'int', o.gtype === 'Distribution' ? gt : gt - 2147483648], ['member', 'dn', o.members.map(S.obj).filter(Boolean).map(S.dnOf)], ['sAMAccountType', 'int', o.scope === 'Global' || o.scope === 'Universal' ? 268435456 : 536870912], ['adminCount', 'int', o.id === 'g-da' || o.id === 'g-badmins' ? 1 : '']);
      } else {
        const isDC = DCIDS.includes(o.id) || o.parent === 'dc', host = o.name.toLowerCase() + '.' + dom, os = o.os || '';
        a.push(['sAMAccountName', 'str', o.name + '$'], ['dNSHostName', 'str', os ? host : ''], ['operatingSystem', 'str', os], ['operatingSystemVersion', 'str', !os ? '' : /2022/.test(os) ? '10.0 (20348)' : /2019/.test(os) ? '10.0 (17763)' : /11/.test(os) ? '10.0 (22631)' : '10.0 (19045)'],
          ['userAccountControl', 'int', uacOf(o)], ['primaryGroupID', 'int', isDC ? 516 : 515], ['sAMAccountType', 'int', 805306369], ['servicePrincipalName', 'str', !os ? [] : ['HOST/' + o.name, 'HOST/' + host, 'RestrictedKrbHost/' + o.name, 'RestrictedKrbHost/' + host, 'TERMSRV/' + o.name, 'TERMSRV/' + host].concat(isDC ? ['ldap/' + host + '/' + dom, 'GC/' + host + '/' + dom, 'DNS/' + host] : [])],
          ['managedBy', 'dn', o.user && S.obj(o.user) ? S.dnOf(S.obj(o.user)) : ''], ['pwdLastSet', 'big', ft(o.trustBroken ? ago(95) : ago(hash(o.id) % 28 + 1))], ['lastLogonTimestamp', 'big', ft(o.lastLogon)], ['msDS-SupportedEncryptionTypes', 'int', os ? 28 : '']);
      }
      return a;
    };
    const setStr = (f, label) => v => { o[f] = v; changed(`Set ${label} of ${S.nameOf(o)} in ADSI Edit`, `<p>You wrote the attribute directly. It is the very same value that Active Directory Users and Computers shows on its tabs — every tool is only a different window on the same object.</p>${o.type === 'user' && S.inSyncScope(o) ? '<p class="sync"><gl-i class=sync></gl-i> Entra Connect copies it to Microsoft 365 at the next sync.</p>' : ''}`); };
    n.ed.description = setStr('desc', 'description');
    const uacEd = v => {
      const num = +v, base = uacOf(o) & ~2 & ~65536, extra = o.type === 'user' ? 65536 : 0;
      if (!/^\d+$/.test(v)) return 'The value is not a valid integer.';
      if ((num & ~2 & ~extra) !== base) return `${UNWILLING}<br><br><span class="note">The simulator stores two of these flags: <b>2 = ACCOUNTDISABLE</b>${o.type === 'user' ? ' and <b>65536 = DONT_EXPIRE_PASSWORD</b>' : ''}. The account type (${base}) must stay as it is. For this object try ${base}, ${base + 2}${o.type === 'user' ? ', ' + (base + 65536) + ' or ' + (base + 65538) : ''}.</span>`;
      if (o.type === 'user' && !!(num & 65536) !== !!o.pwdNeverExpires) { o.pwdNeverExpires = !!(num & 65536); if (o.pwdNeverExpires) o.mustChange = false; S.did(`${o.pwdNeverExpires ? 'Set' : 'Cleared'} "Password never expires" on ${o.display}`, '<p>That tick box in ADUC is bit <b>65536 (DONT_EXPIRE_PASSWORD)</b> of <code>userAccountControl</code>. Right for service accounts with long random passwords; a risk on a person\'s account.</p>'); }
      if (!(num & 2) !== !!o.enabled) S.act.setEnabled(o, !(num & 2));
      S.commit();
    };
    n.ed.userAccountControl = uacEd;
    if (o.type === 'user') {
      Object.keys(USTR).forEach(k => { if (k !== 'description') n.ed[k] = setStr(USTR[k], k); });
      n.ed.displayName = v => { if (!v) return UNWILLING + '<br><br><span class="note">In this simulation the display name is also the object\'s name (CN), so it cannot be empty.</span>'; if (S.state.objects.some(x => x !== o && x.parent === o.parent && S.nameOf(x).toLowerCase() === v.toLowerCase())) return 'An attempt was made to add an object to the directory with a name that is already in use.'; setStr('display', 'displayName')(v); };
      n.ed.sAMAccountName = v => { if (!v || v.length > 20 || /[\s"\/\\\[\]:;|=,+*?<>@]/.test(v)) return 'A constraint violation occurred.<br><br><span class="note">sAMAccountName: at most 20 characters, no spaces and none of " / \\ [ ] : ; | = , + * ? &lt; &gt; @</span>'; if (S.all('user').some(x => x !== o && x.sam.toLowerCase() === v.toLowerCase())) return 'The specified account already exists.'; setStr('sam', 'sAMAccountName')(v); };
      n.ed.userPrincipalName = v => { if (!/^[^@\s]+@[a-z0-9.-]+\.[a-z]+$/i.test(v)) return 'A constraint violation occurred.<br><br><span class="note">A UPN looks like an e-mail address: name@suffix.</span>'; if (S.all('user').some(x => x !== o && S.upn(x).toLowerCase() === v.toLowerCase())) return 'The operation failed because UPN value provided for addition/modification is not unique forest-wide.'; o.upn = v.toLowerCase() === (o.sam + '@' + S.MAIL).toLowerCase() ? null : v; changed(`Set userPrincipalName of ${o.display}`, `<p>The UPN is the name the person types to sign in to Windows and — through Entra Connect — to Microsoft 365. ${v.split('@')[1].toLowerCase() === S.MAIL ? '' : `<b>@${h(v.split('@')[1])}</b> is not the domain verified in Microsoft 365, so the cloud sign-in name will no longer match the e-mail address.`}</p>`); };
      n.ed.manager = v => { const m = v ? S.all('user').find(x => x.parent && S.dnOf(x).toLowerCase() === v.toLowerCase()) : null; if (v && !m) return 'There is no such object on the server.<br><br><span class="note">manager holds the <b>distinguished name</b> of another user, for example ' + h(S.dnOf(S.obj('u-priya') || o)) + '</span>'; o.manager = m ? m.id : null; changed(`Set the manager of ${o.display}`, '<p><code>manager</code> is a <b>linked</b> attribute: it stores the other user\'s distinguished name, and the directory fills in the manager\'s <code>directReports</code> automatically. That pair draws the org chart in Outlook and Teams.</p>'); };
      n.ed.lockoutTime = v => { if (v !== '0') return UNWILLING + '<br><br><span class="note">The only value an administrator may write to lockoutTime is <b>0</b>, which unlocks the account.</span>'; if (o.locked) { S.act.unlock(o); S.commit(); } };
      n.ed.pwdLastSet = v => {
        if (v !== '0' && v !== '-1') return UNWILLING + '<br><br><span class="note">Only two values can be written: <b>0</b> = the password must be changed at next logon, <b>-1</b> = the password counts as set right now.</span>';
        if (v === '0' && o.pwdNeverExpires) return UNWILLING + '<br><br><span class="note">This account has DONT_EXPIRE_PASSWORD set; clear that flag in userAccountControl first.</span>';
        o.mustChange = v === '0'; o.pwdLastSet = v === '0' ? null : now();
        changed(`Set pwdLastSet = ${v} on ${o.display}`, v === '0' ? '<p><b>0</b> is exactly what the tick box "User must change password at next logon" writes. The password counts as expired, so Windows demands a new one at the next sign-in.</p>' : '<p><b>-1</b> stamps the password as set this very moment, which restarts its maximum-age clock without changing the password. It is the old trick for giving someone a few more weeks — and a way round the password policy, so be honest about why you do it.</p>');
      };
    } else if (o.type === 'group') {
      n.ed.member = list0 => {
        const want = [];
        for (const dn of list0) { const m = S.state.objects.find(x => x.parent && S.dnOf(x).toLowerCase() === dn.toLowerCase()); if (!m) return `There is no such object on the server.<br><br>${h(dn)}`; if (m === o) return 'A group cannot be a member of itself.'; want.push(m); }
        if (o.id === 'g-du' || o.id === 'g-dcomp') return UNWILLING + '<br><br><span class="note">Membership of this group comes from each account\'s primaryGroupID, not from the member attribute.</span>';
        want.filter(m => !o.members.includes(m.id)).forEach(m => S.act.addToGroup(m, o));
        o.members.slice().filter(id => !want.some(m => m.id === id)).forEach(id => { const m = S.obj(id); if (m) S.act.removeFromGroup(m, o); });
        S.commit();
      };
    }
    return n;
  }
  function cNode(c) {
    const cls = c.kind === 'ou' ? 'organizationalUnit' : c.id === 'builtin' ? 'builtinDomain' : 'container';
    const n = { rdn: (c.kind === 'ou' ? 'OU=' : 'CN=') + c.name, dn: cdn(c.id), cls, c, ed: {} };
    n.kids = () => kids(c.id).map(cNode).concat(S.state.objects.filter(o => o.parent === c.id).map(oNode));
    n.attrs = () => common(n, c.id, born()).concat([['description', 'str', c.desc || ''], ['gPLink', 'str', c.id === 'dc' ? '[LDAP://CN={6AC1786C-016F-11D2-945F-00C04fB984F9},CN=Policies,CN=System,' + BASE + ';0]' : ''], ['systemFlags', 'int', c.kind === 'ou' ? '' : -1946157056], ['isCriticalSystemObject', 'bool', c.kind === 'ou' && c.id !== 'dc' ? '' : true]]);
    n.ed.description = v => { c.desc = v; changed(`Set the description of ${c.name} in ADSI Edit`, '<p>The same description shows in the Description column of Active Directory Users and Computers.</p>'); };
    return n;
  }
  // A fixed node: X(rdn, parent DN, class, extra attributes, children, editors)
  function X(rdn, parent, cls, attrs, kidsFn, ed) {
    const n = { rdn, dn: parent ? rdn + ',' + parent : rdn, cls, ed: ed || {}, stat: true };
    n.kids = () => kidsFn ? kidsFn(n.dn) : [];
    n.attrs = () => common(n, n.dn, born()).concat(attrs ? attrs(n.dn) : []);
    return n;
  }
  const leafs = (dn, cls, names) => names.map(r => X(r, dn, cls));
  const ntdsDn = id => { const c = S.obj(id), T = SS(); return c ? `CN=NTDS Settings,CN=${c.name},CN=Servers,CN=${siteName(T.dc[id].site)},CN=Sites,${CFG}` : ''; };
  function domainRoot() {
    const a = AX(), n = { rdn: BASE, dn: BASE, cls: 'domainDNS', ed: {} };
    n.kids = () => kids('root').map(cNode).concat(S.state.objects.filter(o => o.parent === 'root').map(oNode), [
      X('CN=ForeignSecurityPrincipals', BASE, 'container'), X('CN=Infrastructure', BASE, 'infrastructureUpdate', () => [['fSMORoleOwner', 'dn', ntdsDn(a.fsmo.infra)]]), X('CN=Keys', BASE, 'container'), X('CN=LostAndFound', BASE, 'lostAndFound'), X('CN=Managed Service Accounts', BASE, 'container'), X('CN=NTDS Quotas', BASE, 'msDS-QuotaContainer'), X('CN=Program Data', BASE, 'container'),
      X('CN=System', BASE, 'container', null, dn => [X('CN=AdminSDHolder', dn, 'container'), X('CN=Default Domain Policy', dn, 'domainPolicy'), X('CN=DomainUpdates', dn, 'container'), X('CN=MicrosoftDNS', dn, 'container'),
        X('CN=Password Settings Container', dn, 'msDS-PasswordSettingsContainer', null, d2 => a.psos.map(p => X('CN=' + p.name, d2, 'msDS-PasswordSettings', () => [['msDS-PasswordSettingsPrecedence', 'int', p.prec], ['msDS-MinimumPasswordLength', 'int', p.minLen], ['msDS-PasswordHistoryLength', 'int', p.hist], ['msDS-PasswordComplexityEnabled', 'bool', !!p.complex], ['msDS-PasswordReversibleEncryptionEnabled', 'bool', !!p.reversible], ['msDS-LockoutThreshold', 'int', p.lockN], ['msDS-MaximumPasswordAge', 'big', '-' + p.maxAge * 864000000000], ['msDS-MinimumPasswordAge', 'big', '-' + p.minAge * 864000000000], ['msDS-PSOAppliesTo', 'dn', p.applies.map(S.obj).filter(Boolean).map(S.dnOf)]]))),
        X('CN=Policies', dn, 'container', null, d2 => leafs(d2, 'groupPolicyContainer', ['CN={31B2F340-016D-11D2-945F-00C04FB984F9}', 'CN={6AC1786C-016F-11D2-945F-00C04fB984F9}'])), X('CN=RID Manager$', dn, 'rIDManager', () => [['fSMORoleOwner', 'dn', ntdsDn(a.fsmo.rid)], ['rIDAvailablePool', 'big', '4611686014132422209']]), X('CN=WinsockServices', dn, 'container')]),
      X('CN=TPM Devices', BASE, 'msTPM-InformationObjectsContainer')]);
    n.attrs = () => common(n, 'root', born()).concat([['fSMORoleOwner', 'dn', ntdsDn(a.fsmo.pdc)], ['objectSid', 'sid', DSID], ['lockoutThreshold', 'int', 5], ['lockoutDuration', 'big', '-18000000000'], ['lockOutObservationWindow', 'big', '-18000000000'], ['maxPwdAge', 'big', '-36288000000000'], ['minPwdAge', 'big', '-864000000000'], ['minPwdLength', 'int', 8], ['pwdHistoryLength', 'int', 24], ['pwdProperties', 'int', 1],
      ['msDS-Behavior-Version', 'int', 7], ['ms-DS-MachineAccountQuota', 'int', a.maq == null ? 10 : a.maq], ['nextRid', 'int', 1000], ['gPLink', 'str', '[LDAP://CN={31B2F340-016D-11D2-945F-00C04FB984F9},CN=Policies,CN=System,' + BASE + ';0]'], ['wellKnownObjects', 'str', ['B:32:AA312825768811D1ADED00C04FD8D5CD:CN=Computers,' + BASE, 'B:32:A9D1CA15768811D1ADED00C04FD8D5CD:CN=Users,' + BASE]]]);
    n.ed['ms-DS-MachineAccountQuota'] = v => { if (!/^\d+$/.test(v)) return 'The value is not a valid integer.'; a.maq = +v; changed(`Set ms-DS-MachineAccountQuota to ${v}`, `<p>By default <b>any</b> signed-in user may join up to <b>10</b> computers to the domain — a setting most people never notice and attackers love. ${+v === 0 ? 'At <b>0</b>, only accounts that were given the right (IT, or a join account) can do it. That is the recommended hardening.' : 'Security baselines recommend 0, with joining delegated to IT.'}</p>`); };
    return n;
  }
  function configRoot() {
    const a = AX(), T = SS();
    return X(CFG, '', 'configuration', null, cfg => [X('CN=DisplaySpecifiers', cfg, 'container'), X('CN=Extended-Rights', cfg, 'container'), X('CN=ForestUpdates', cfg, 'container'), X('CN=LostAndFoundConfig', cfg, 'lostAndFound'), X('CN=NTDS Quotas', cfg, 'msDS-QuotaContainer'),
      X('CN=Partitions', cfg, 'crossRefContainer', () => [['fSMORoleOwner', 'dn', ntdsDn(a.fsmo.naming)], ['msDS-Behavior-Version', 'int', 7], ['uPNSuffixes', 'str', a.upn.slice()]], dn => [X('CN=' + S.NETBIOS, dn, 'crossRef', () => [['nCName', 'dn', BASE], ['dnsRoot', 'str', dom], ['nETBIOSName', 'str', S.NETBIOS], ['systemFlags', 'int', 3]]), X('CN=Enterprise Configuration', dn, 'crossRef', () => [['nCName', 'dn', CFG], ['dnsRoot', 'str', dom]]), X('CN=Enterprise Schema', dn, 'crossRef', () => [['nCName', 'dn', SCHEMA], ['dnsRoot', 'str', dom]])],
        { uPNSuffixes: vals => { const bad = vals.find(v => !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(v)); if (bad) return 'A constraint violation occurred.<br><br>' + h(bad) + ' is not a DNS-style name.'; if (!vals.map(v => v.toLowerCase()).includes(S.MAIL)) return `${UNWILLING}<br><br><span class="note">The simulator keeps <b>${h(S.MAIL)}</b>: every staff account signs in with it.</span>`; a.upn = vals.map(v => v.toLowerCase()); changed('Changed uPNSuffixes in ADSI Edit', '<p>This multi-valued attribute on <code>CN=Partitions</code> <b>is</b> the "Alternative UPN suffixes" list of Active Directory Domains and Trusts. That console is only a friendlier editor for it.</p>'); } }),
      X('CN=Physical Locations', cfg, 'physicalLocation'),
      X('CN=Services', cfg, 'container', null, dn => [X('CN=Windows NT', dn, 'container', null, d2 => [X('CN=Directory Service', d2, 'nTDSService', () => [['tombstoneLifetime', 'int', 180], ['msDS-DeletedObjectLifetime', 'int', '']], d3 => [X('CN=Optional Features', d3, 'container', null, d4 => [X('CN=Recycle Bin Feature', d4, 'msDS-OptionalFeature', () => [['msDS-OptionalFeatureFlags', 'int', 1], ['msDS-RequiredForestBehaviorVersion', 'int', 4], ['msDS-EnabledFeatureBL', 'dn', a.recycleBin ? ['CN=Partitions,' + CFG].concat(dcList().map(c => ntdsDn(c.id))) : []]])])])]), X('CN=Public Key Services', dn, 'container'), X('CN=RRAS', dn, 'container')]),
      X('CN=Sites', cfg, 'sitesContainer', null, dn => T.sites.map(s => X('CN=' + s.name, dn, 'site', () => [['description', 'str', s.desc || ''], ['location', 'str', s.loc || '']], d2 => [X('CN=NTDS Site Settings', d2, 'nTDSSiteSettings', () => [['options', 'int', s.ugmc ? 32 : '']]),
        X('CN=Servers', d2, 'serversContainer', null, d3 => sitesOf(s.id).map(c => X('CN=' + c.name, d3, 'server', () => [['dNSHostName', 'str', fq(c)], ['serverReference', 'dn', S.dnOf(c)]], d4 => [X('CN=NTDS Settings', d4, 'nTDSDSA', () => [['options', 'int', T.dc[c.id].gc ? 1 : 0], ['invocationId', 'oct', guid(c.id + 'inv')], ['hasMasterNCs', 'dn', [BASE, CFG, SCHEMA]], ['msDS-Behavior-Version', 'int', 7]], null,
          { options: v => { if (v !== '0' && v !== '1') return UNWILLING + '<br><br><span class="note">1 = this domain controller is a global catalog, 0 = it is not.</span>'; if (v === '0' && !dcList().some(o => o.id !== c.id && T.dc[o.id].gc)) return UNWILLING + '<br><br><span class="note">This is the last global catalog in the forest.</span>'; T.dc[c.id].gc = v === '1'; changed(`Set NTDS Settings options = ${v} on ${c.name}`, '<p>Bit 1 of <code>options</code> on a server\'s NTDS Settings object is the <b>Global Catalog</b> tick box of Active Directory Sites and Services.</p>'); } })])))])).concat([
        X('CN=Inter-Site Transports', dn, 'interSiteTransportContainer', null, d2 => [X('CN=IP', d2, 'interSiteTransport', null, d3 => T.links.map(l => X('CN=' + l.name, d3, 'siteLink', () => [['cost', 'int', l.cost], ['replInterval', 'int', l.every], ['siteList', 'dn', l.sites.map(id => 'CN=' + siteName(id) + ',CN=Sites,' + CFG)]], null,
          { cost: v => { if (!/^\d+$/.test(v) || +v < 1 || +v > 99999) return 'A constraint violation occurred.'; l.cost = +v; changed(`Set the cost of ${l.name} to ${v}`, '<p>The same number as "Cost" on the site link\'s Properties in Sites and Services.</p>'); }, replInterval: v => { if (!/^\d+$/.test(v) || +v < 15 || +v > 10080) return 'A constraint violation occurred.'; l.every = +v; changed(`Set the replication interval of ${l.name} to ${v} minutes`, '<p>The same number as "Replicate every" on the site link\'s Properties in Sites and Services.</p>'); } }))), X('CN=SMTP', d2, 'interSiteTransport')]),
        X('CN=Subnets', dn, 'subnetContainer', null, d2 => T.subnets.map(sn => X('CN=' + sn.net, d2, 'subnet', () => [['siteObject', 'dn', sn.site ? 'CN=' + siteName(sn.site) + ',CN=Sites,' + CFG : ''], ['description', 'str', sn.desc || '']])))])),
      X('CN=WellKnown Security Principals', cfg, 'container', null, dn => leafs(dn, 'foreignSecurityPrincipal', ['CN=Anonymous Logon', 'CN=Authenticated Users', 'CN=Everyone', 'CN=Self', 'CN=System']))]);
  }
  const SCH = [['User', 'classSchema', 'user', '1.2.840.113556.1.5.9'], ['Computer', 'classSchema', 'computer', '1.2.840.113556.1.3.30'], ['Group', 'classSchema', 'group', '1.2.840.113556.1.5.8'], ['Organizational-Unit', 'classSchema', 'organizationalUnit', '2.5.6.5'], ['Person', 'classSchema', 'person', '2.5.6.6'],
    ['SAM-Account-Name', 'attributeSchema', 'sAMAccountName', '1.2.840.113556.1.4.221'], ['User-Principal-Name', 'attributeSchema', 'userPrincipalName', '1.2.840.113556.1.4.656'], ['User-Account-Control', 'attributeSchema', 'userAccountControl', '1.2.840.113556.1.4.8'], ['Lockout-Time', 'attributeSchema', 'lockoutTime', '1.2.840.113556.1.4.662'], ['Pwd-Last-Set', 'attributeSchema', 'pwdLastSet', '1.2.840.113556.1.4.96'], ['Member', 'attributeSchema', 'member', '2.5.4.31'], ['Is-Member-Of-DL', 'attributeSchema', 'memberOf', '1.2.840.113556.1.2.102'], ['Display-Name', 'attributeSchema', 'displayName', '1.2.840.113556.1.2.13'], ['ms-DS-Machine-Account-Quota', 'attributeSchema', 'ms-DS-MachineAccountQuota', '1.2.840.113556.1.4.1411']];
  const schemaRoot = () => X(SCHEMA, '', 'dMD', () => [['fSMORoleOwner', 'dn', ntdsDn(AX().fsmo.schema)], ['objectVersion', 'int', 88]], dn => SCH.map(r => X('CN=' + r[0], dn, r[1], () => [['lDAPDisplayName', 'str', r[2]], [r[1] === 'classSchema' ? 'governsID' : 'attributeID', 'oid', r[3]], ['adminDescription', 'str', r[0]], ['isSingleValued', 'bool', r[1] === 'attributeSchema' ? !/member/i.test(r[2]) : ''], ['systemOnly', 'bool', false], ['schemaIDGUID', 'oct', guid('sch' + r[0])]])));
  function rootDSE(conn) {
    const c = S.obj(conn.dc) || myDC(), n = { rdn: 'RootDSE', dn: 'RootDSE', cls: 'RootDSE', ed: {}, kids: () => [], dse: true };
    n.attrs = () => [['configurationNamingContext', 'dn', CFG], ['currentTime', 'time', now()], ['defaultNamingContext', 'dn', BASE], ['dnsHostName', 'str', fq(c)], ['domainControllerFunctionality', 'int', 7], ['domainFunctionality', 'int', 7], ['forestFunctionality', 'int', 7], ['dsServiceName', 'dn', ntdsDn(c.id)], ['highestCommittedUSN', 'big', usn(c.id + 'top')],
      ['isGlobalCatalogReady', 'bool', !!SS().dc[c.id].gc], ['isSynchronized', 'bool', true], ['ldapServiceName', 'str', dom + ':' + c.name.toLowerCase() + '$@' + dom.toUpperCase()], ['namingContexts', 'dn', [BASE, CFG, SCHEMA, 'DC=DomainDnsZones,' + BASE, 'DC=ForestDnsZones,' + BASE]], ['rootDomainNamingContext', 'dn', BASE], ['schemaNamingContext', 'dn', SCHEMA], ['serverName', 'dn', ntdsDn(c.id).replace('CN=NTDS Settings,', '')],
      ['subschemaSubentry', 'dn', 'CN=Aggregate,' + SCHEMA], ['supportedLDAPVersion', 'int', [3, 2]], ['supportedSASLMechanisms', 'str', ['GSSAPI', 'GSS-SPNEGO', 'EXTERNAL', 'DIGEST-MD5']]];
    return n;
  }
  const NCNAME = { domain: 'Default naming context', config: 'Configuration', rootdse: 'RootDSE', schema: 'Schema' };
  const ncRoot = conn => conn.nc === 'config' ? configRoot() : conn.nc === 'schema' ? schemaRoot() : conn.nc === 'rootdse' ? rootDSE(conn) : domainRoot();
  const under = (dn, base) => dn === base || dn.toLowerCase().endsWith(',' + base.toLowerCase());
  function findDn(n, dn) { if (n.dn.toLowerCase() === dn.toLowerCase()) return n; for (const k of n.kids()) if (under(dn, k.dn)) return findDn(k, dn); return null; }
  const connOf = id => E.conns.find(c => c.id === String(id).split('|')[0]);
  const connTop = conn => findDn(ncRoot(conn), conn.base) || ncRoot(conn);
  function nodeAt(id) { const i = String(id).indexOf('|'), conn = connOf(id); if (!conn) return null; return i < 0 ? null : findDn(ncRoot(conn), id.slice(i + 1)); }
  const sortKids = n => n.kids().slice().sort((a, b) => a.rdn.localeCompare(b.rdn));
  const nIcon = n => n.o ? ico(n.o) : n.c ? CICON[n.c.kind] : n.cls === 'domainDNS' ? S.ic('domain') : n.kids().length || /ontainer$|^(site|server|configuration|dMD|nTDSService|interSiteTransport)$/.test(n.cls) ? S.ic('folder') : J.obj;
  const nx = n => n.o ? 'adsi.node.' + n.o.type : n.c ? 'adsi.node.container' : n.dse ? 'adsi.node.rootdse' : n.cls === 'domainDNS' ? 'adsi.node.domain' : n.cls === 'classSchema' || n.cls === 'attributeSchema' || n.cls === 'dMD' ? 'adsi.node.schema' : under(n.dn, CFG) ? 'adsi.node.config' : 'adsi.node.system';

  function adsiTree() {
    const walk = (conn, n, d) => { const id = conn.id + '|' + n.dn, ks = E.open[id] ? sortKids(n) : null, has = !n.o && (ks ? ks.length > 0 : n.kids().length > 0); return node(E, id, d, nIcon(n), n.rdn, nx(n), has) + (ks ? ks.map(k => walk(conn, k, d + 1)).join('') : ''); };
    return `<div class="tn top ${E.sel === 'root' ? 'sel' : ''}" data-act="sel" data-id="root" data-x="adsi.root"><span class="tw"></span><span class="ti">${S.app('adsi', 16)}</span>ADSI Edit</div>` +
      E.conns.map(conn => node(E, conn.id, 1, S.ic('domain'), `${conn.name} [${fq(S.obj(conn.dc) || myDC())}]`, 'adsi.conn', true) + (E.open[conn.id] ? walk(conn, connTop(conn), 2) : '')).join('');
  }
  function adsiRight() {
    const COLS = [['Name', 'adsi.col.name'], ['Class', 'adsi.col.class'], ['Distinguished Name', 'adsi.col.dn']];
    const row = (conn, n) => tr(E, conn.id + '|' + n.dn, nx(n), nIcon(n), [h(n.rdn), h(n.cls), n.dse ? '' : h(n.dn)]);
    if (E.sel === 'root') return E.conns.length ? list('adsi', [['Name', 'adsi.col.name'], ['Class', 'adsi.col.class'], ['Distinguished Name', 'adsi.col.dn']], E.conns.map(c => tr(E, c.id, 'adsi.conn', S.ic('domain'), [h(`${c.name} [${fq(S.obj(c.dc) || myDC())}]`), '', '']))) :
      `<div class="mmc-list adsi-empty" data-x="adsi.welcome"><h3>Welcome to ADSI Edit</h3><p>Active Directory Services Interfaces Editor (ADSI Edit) is a low-level editor for Active Directory Domain Services / Active Directory Lightweight Directory Services. It allows you to view, modify, create, and delete any object in AD DS / LDS.</p><p>To create a connection to AD DS / LDS, on the <b>Action</b> menu, click <b>Connect To…</b></p><div class="btnrow"><button class="btn primary" data-act="connect" data-x="adsi.m.connect">Connect to…</button></div></div>`;
    const conn = connOf(E.sel); if (!conn) return list('adsi', COLS, []);
    if (E.sel === conn.id) return list('adsi', COLS, [row(conn, connTop(conn))]);
    const n = nodeAt(E.sel);
    return list('adsi', COLS, n ? sortKids(n).map(k => row(conn, k)) : [], 'There are no items to show in this view.');
  }
  S.views.adsi = {
    render(root) {
      if (E.sel !== 'root' && !(connOf(E.sel) && (E.sel === connOf(E.sel).id || nodeAt(E.sel)))) { E.sel = connOf(E.sel) ? connOf(E.sel).id : 'root'; E.pick = null; }
      if (E.pick && !(connOf(E.pick) && (E.pick === connOf(E.pick).id || nodeAt(E.pick)))) E.pick = null;
      root.innerHTML = mmc({
        app: 'adsi', p: 'adsi', title: ADSI, tree: adsiTree(), right: adsiRight(),
        tools: tb('back', 'back', 'Back', 'adsi.tb.back', !E.back.length) + tb('fwd', 'fwd', 'Forward', 'adsi.tb.back', !E.fwd.length) + tb('up', 'up', 'Up one level', 'adsi.tb.back', E.sel === 'root') + '<span class="tsep"></span>' +
          tb('props', 'props', 'Properties', 'adsi.m.props') + tb('del', 'del', 'Delete', 'adsi.m.delete') + tb('refresh', 'refresh', 'Refresh', 'adsi.tb.refresh') + tb('help', 'help', 'Help', 'adsi.window'),
        status: `<span>${E.conns.length ? E.conns.length + ' connection' + (E.conns.length === 1 ? '' : 's') : 'Not connected'}</span><span>${(() => { const n = E.sel !== 'root' && nodeAt(E.pick || E.sel); return n ? h(n.dn) : ''; })()}</span><span><gl-i class=warn></gl-i> Changes here are written straight to the directory. There is no Undo.</span>`
      });
      root.onclick = e => { const a = e.target.closest('[data-act]'); if (a) return adsiAct(a.dataset.act, a.dataset.id, e, a); if (pickRow(E, root, e)) { const st = S.$('.mmc-status span:nth-child(2)', root), n = nodeAt(E.pick); if (st) st.textContent = n ? n.dn : ''; } };
      root.ondblclick = e => { const r = e.target.closest('tr[data-id]'); if (!r) return; const id = r.dataset.id, n = nodeAt(id); if (connOf(id) && (id === connOf(id).id || (n && !n.o && n.kids().length))) { go(E, id); E.open[id] = 1; S.render('adsi'); } else adsiProps(id); };
      root.oncontextmenu = e => { e.stopPropagation(); const r = pickRow(E, root, e), tn = e.target.closest('.tn[data-id]'); if (r) S.ctx(e, adsiMenu(r.dataset.id)); else if (tn) S.ctx(e, adsiMenu(tn.dataset.id)); else if (e.target.closest('.mmc-list')) S.ctx(e, adsiMenu(E.sel)); };
    },
    closed() { }
  };
  function adsiAct(name, id, e, el) {
    if (stdMenu(name, e, el, { app: 'adsi', p: 'adsi', name: ADSI })) return;
    const t = E.pick || E.sel;
    if (name === 'm-action') return S.ctx(e, adsiMenu(t), el);
    if (name === 'help') return S.explain('adsi.window', true);
    if (name === 'connect') return adsiConnect();
    if (name === 'props') return adsiProps(t);
    if (name === 'del') return adsiDelete(t);
    if (name === 'sel') go(E, id);
    else if (name === 'tog') E.open[id] = !E.open[id];
    else if (name === 'back') step(E, E.back, E.fwd);
    else if (name === 'fwd') step(E, E.fwd, E.back);
    else if (name === 'up') { const conn = connOf(E.sel), n = conn && nodeAt(E.sel); go(E, !conn || E.sel === conn.id ? 'root' : n && n.dn.toLowerCase() !== connTop(conn).dn.toLowerCase() ? conn.id + '|' + n.dn.slice(n.rdn.length + 1) : conn.id); }
    else if (name === 'refresh') S.toast('Read again from the directory.', '', ADSI);
    S.render('adsi');
  }
  function adsiMenu(id) {
    const refresh = { label: 'Refresh', x: 'adsi.tb.refresh', onClick: () => S.render('adsi') }, conn = connOf(id);
    if (id === 'root' || !conn) return [{ label: 'Connect to…', x: 'adsi.m.connect', onClick: adsiConnect }, { sep: 1 }, refresh];
    if (id === conn.id) return [{ label: 'Settings…', x: 'adsi.m.connect', onClick: () => adsiConnect(conn) }, { label: 'Remove', x: 'adsi.m.remove', onClick: () => { E.conns = E.conns.filter(c => c !== conn); E.sel = 'root'; E.pick = null; S.render('adsi'); } }, { label: 'Update Schema Now', disabled: true }, { sep: 1 }, { label: 'New Query…', disabled: true }, { sep: 1 }, refresh];
    const n = nodeAt(id); if (!n) return [refresh];
    return [{ label: 'Move…', x: 'adsi.m.move', disabled: !n.o, onClick: () => adsiMove(n) }, { label: 'New Connection from Here', disabled: true }, ...(n.o && n.o.type === 'user' ? [{ label: 'Reset Password…', x: 'adsi.m.resetpw', onClick: () => adsiResetPw(n.o) }] : []),
      { sep: 1 }, { label: 'New', x: 'adsi.m.new', disabled: !!n.o || !!n.dse, sub: [{ label: 'Object…', x: 'adsi.m.new', onClick: () => adsiNew(n) }] }, { sep: 1 },
      { label: 'Delete', x: 'adsi.m.delete', disabled: !!n.dse, onClick: () => adsiDelete(id) }, { label: 'Rename', x: 'adsi.m.rename', disabled: !!n.dse, onClick: () => adsiRename(n) }, refresh, { sep: 1 }, { label: 'Properties', bold: true, x: 'adsi.m.props', onClick: () => adsiProps(id) }];
  }
  function adsiConnect(edit) {
    const d = edit ? { name: edit.name, how: edit.typed ? 'dn' : 'nc', nc: edit.nc, dn: edit.typed || '', comp: edit.compTyped ? 'name' : 'def', host: edit.compTyped || '' } : { name: 'Default naming context', how: 'nc', nc: 'domain', dn: '', comp: 'def', host: '' };
    let named = !!edit;
    const m = S.modal({ title: 'Connection Settings', width: 470, body: '', buttons: [{ label: 'OK', primary: true, onClick: () => ok() }, { label: 'Cancel' }] });
    const path = () => `LDAP://${d.comp === 'name' && d.host.trim() ? d.host.trim() + '/' : ''}${d.how === 'dn' ? d.dn.trim() : NCNAME[d.nc]}`;
    function draw() {
      m.body.innerHTML = `<div class="frm"><label data-x="adsi.conn.name">Name:<input type="text" id="ac-name" value="${h(d.name)}"></label><label data-x="adsi.conn.path">Path:<input type="text" id="ac-path" value="${h(path())}" disabled></label>
        <fieldset data-x="adsi.conn.point"><legend>Connection Point</legend><label class="ck"><input type="radio" name="how" value="dn" ${d.how === 'dn' ? 'checked' : ''}><span>Select or type a Distinguished Name or Naming Context:</span></label><input type="text" id="ac-dn" value="${h(d.dn)}" placeholder="${h('OU=Brightwave,' + BASE)}" ${d.how === 'dn' ? '' : 'disabled'}>
          <label class="ck"><input type="radio" name="how" value="nc" ${d.how === 'nc' ? 'checked' : ''}><span>Select a well known Naming Context:</span></label><select id="ac-nc" ${d.how === 'nc' ? '' : 'disabled'} data-x="adsi.conn.nc">${Object.keys(NCNAME).map(k => `<option value="${k}" ${d.nc === k ? 'selected' : ''}>${NCNAME[k]}</option>`).join('')}</select></fieldset>
        <fieldset data-x="adsi.conn.computer"><legend>Computer</legend><label class="ck"><input type="radio" name="comp" value="name" ${d.comp === 'name' ? 'checked' : ''}><span>Select or type a domain or server: (Server | Domain [:port])</span></label><input type="text" id="ac-host" value="${h(d.host)}" placeholder="BW-DC02.${h(dom)}" ${d.comp === 'name' ? '' : 'disabled'}>
          <label class="ck"><input type="radio" name="comp" value="def" ${d.comp === 'def' ? 'checked' : ''}><span>Default (Domain or server that you logged in to)</span></label><label class="ck"><input type="checkbox" disabled><span>Use SSL-based Encryption</span></label></fieldset>
        <div class="btnrow"><button class="btn" disabled>Advanced…</button></div></div>`;
      const g = s => m.$(s);
      g('#ac-name').oninput = () => { d.name = g('#ac-name').value; named = true; };
      g('#ac-dn').oninput = () => { d.dn = g('#ac-dn').value; g('#ac-path').value = path(); };
      g('#ac-host').oninput = () => { d.host = g('#ac-host').value; g('#ac-path').value = path(); };
      g('#ac-nc').onchange = () => { d.nc = g('#ac-nc').value; if (!named) d.name = NCNAME[d.nc]; draw(); };
      m.$$('input[name=how]').forEach(r => r.onchange = () => { d.how = r.value; draw(); });
      m.$$('input[name=comp]').forEach(r => r.onchange = () => { d.comp = r.value; draw(); });
    }
    function ok() {
      let dc = myDC(), nc = d.nc, base = null;
      if (d.comp === 'name') {
        const hname = d.host.trim().toLowerCase().replace(/:\d+$/, '');
        if (!hname) return stopBox(ADSI, 'Type the name of a domain or a server, or choose Default.');
        dc = hname === dom || hname === S.NETBIOS.toLowerCase() ? myDC() : dcList().find(c => c.name.toLowerCase() === hname || fq(c).toLowerCase() === hname || c.ip === hname);
        if (!dc) return stopBox(ADSI, 'Operation failed. Error code: 0x203a<br>The server is not operational.<br><br><span class="note">Only domain controllers answer LDAP. Type BW-DC01, BW-DC02 or the domain name.</span>');
      }
      if (!dcUp(dc)) return stopBox(ADSI, 'Operation failed. Error code: 0x203a<br>The server is not operational.');
      if (d.how === 'dn') {
        const dn = d.dn.trim().replace(/\s*,\s*/g, ',');
        nc = under(dn, SCHEMA) ? 'schema' : under(dn, CFG) ? 'config' : under(dn, BASE) ? 'domain' : null;
        const n = nc && findDn(ncRoot({ nc, dc: dc.id }), dn);
        if (!n) return stopBox(ADSI, `Operation failed. Error code: 0x2030<br>There is no such object on the server.<br><br><span class="note">A distinguished name is read right to left, for example OU=Staff,OU=Brightwave,${BASE}</span>`);
        base = n.dn;
      }
      const top = base || (nc === 'config' ? CFG : nc === 'schema' ? SCHEMA : nc === 'rootdse' ? 'RootDSE' : BASE);
      const rec = { name: d.name.trim() || NCNAME[nc], nc, base: top, dc: dc.id, typed: d.how === 'dn' ? d.dn.trim() : '', compTyped: d.comp === 'name' ? d.host.trim() : '' };
      if (edit) Object.assign(edit, rec); else { rec.id = 'k' + (++E.n); E.conns.push(rec); }
      const c = edit || rec; E.open[c.id] = 1; E.open[c.id + '|' + top] = 1; E.back = []; E.fwd = []; E.sel = c.id + '|' + top; E.pick = null;
      S.render('adsi');
    }
    draw();
  }
  // ---- Properties: Attribute Editor + Security ----
  const shown = (syn, v) => v === '' || v == null || (Array.isArray(v) && !v.length) ? '<not set>' : Array.isArray(v) ? v.join('; ') : syn === 'bool' ? (v ? 'TRUE' : 'FALSE') : syn === 'time' ? new Date(v).toLocaleString() : v;
  const bigShown = (name, v) => /^(pwdLastSet|lockoutTime|accountExpires|lastLogon|lastLogonTimestamp|badPasswordTime)$/.test(name) ? (v === '0' ? (name === 'accountExpires' ? '(never)' : name === 'pwdLastSet' ? '0  (must change password at next logon)' : '0') : v === NEVER ? '(never)' : new Date(Number(BigInt(v) / 10000n) - 11644473600000).toLocaleString()) : v;
  function adsiProps(id) {
    const conn = connOf(id || ''); if (!conn) return adsiConnect();
    if (id === conn.id) return adsiConnect(conn);
    let n = nodeAt(id); if (!n) return;
    let tab = 0, sel = null, who = 0;
    const m = S.modal({ title: n.rdn + ' Properties', width: 520, cls: 'adsi-props', body: '', buttons: [{ label: 'OK', primary: true }, { label: 'Cancel' }] });
    const relink = () => { if (!n.o && !n.c) return; const dn = n.o ? S.dnOf(n.o) : cdn(n.c.id), old = conn.id + '|' + n.dn, nw = conn.id + '|' + dn; if (old !== nw) { if (E.sel === old) E.sel = nw; if (E.pick === old) E.pick = nw; if (E.open[old]) E.open[nw] = 1; } n = n.o ? oNode(n.o) : cNode(n.c); };
    const rows = () => {
      const F = E.filter, have = n.attrs(), names = have.map(a => a[0]);
      const all = have.concat(((n.o && UNSET[n.o.type]) || (n.c && UNSET[n.cls]) || []).filter(x => !names.includes(x)).map(x => [x, 'str', '']));
      return all.filter(a => (!F.hasValue || shown(a[1], a[2]) !== '<not set>') && (!F.writable || n.ed[a[0]]) && (F.backlinks || !BACKLINK.includes(a[0])) && (F.constructed || !CONSTRUCTED.includes(a[0])) && (F.system || !SYSTEM.includes(a[0]))).sort((a, b) => a[0].toLowerCase().localeCompare(b[0].toLowerCase()));
    };
    const ACL = n.o && n.o.type === 'user' ? [['Account Operators', 'Full control'], ['Authenticated Users', 'Read'], ['Domain Admins', 'Full control'], ['Enterprise Admins', 'Full control'], ['Everyone', 'Special: Change password'], ['Pre-Windows 2000 Compatible Access', 'Read'], ['SELF', 'Special: Change password, read/write personal information'], ['SYSTEM', 'Full control']]
      : [['Authenticated Users', 'Read'], ['Domain Admins', 'Full control'], ['Enterprise Admins', 'Full control'], ['ENTERPRISE DOMAIN CONTROLLERS', 'Read'], ['SYSTEM', 'Full control']].concat(n.c && n.c.protected ? [['Everyone', 'DENY: Delete, Delete subtree']] : [], n.o ? [['Account Operators', 'Full control']] : []);
    function draw() {
      const list0 = rows(), keep = (m.$('.adsi-attrs') || {}).scrollTop || 0;
      const perm = (ACL[who] || ACL[0])[1], full = /Full/.test(perm), deny = /^DENY/.test(perm);
      m.body.innerHTML = `<div class="tabs"><button class="${tab === 0 ? 'on' : ''}" data-t="0" data-x="adsi.attr">Attribute Editor</button><button class="${tab === 1 ? 'on' : ''}" data-t="1" data-x="adsi.security">Security</button></div><div class="tabpane frm">${tab === 0 ? `
        <label data-x="adsi.attr.path">Path:<input type="text" value="${h('LDAP://' + fq(S.obj(conn.dc) || myDC()) + '/' + n.dn)}" disabled></label><div class="row2">${ro('Class:', n.cls, 'adsi.col.class')}<span></span></div>
        <p data-x="adsi.attr">Attributes:</p><div class="mmc-list adsi-attrs" data-x="adsi.attr"><table><thead><tr><th data-x="adsi.attr.name">Attribute</th><th data-x="adsi.attr.value">Value</th></tr></thead><tbody>${list0.map(a => `<tr data-a="${h(a[0])}" class="${sel === a[0] ? 'sel' : ''} ${n.ed[a[0]] ? '' : 'ro'}" data-x="${ATTRX[a[0]] || 'adsi.attr.row'}"><td>${h(a[0])}</td><td>${h(a[1] === 'big' ? bigShown(a[0], String(a[2])) : shown(a[1], a[2]))}</td></tr>`).join('') || '<tr class="empty"><td colspan="2">No attributes match the filter.</td></tr>'}</tbody></table></div>
        <div class="btnrow"><button class="btn" id="ae-edit" data-x="adsi.attr.edit">${sel && !n.ed[sel] ? 'View' : 'Edit'}</button><span class="grow"></span><button class="btn" id="ae-filter" data-x="adsi.attr.filter">Filter</button></div>` : `
        <p data-x="adsi.security">Group or user names:</p><div class="pick-list" data-x="adsi.security">${ACL.map((a, i) => `<div class="pick-row acl ${who === i ? 'sel' : ''}" data-i="${i}"><span>${S.ic(a[0] === 'SELF' || a[0] === 'SYSTEM' || a[0] === 'Everyone' || a[0] === 'Authenticated Users' ? 'user' : 'group')} ${h(a[0])}${/^[A-Z ]+$/.test(a[0]) || a[0] === 'Everyone' || a[0] === 'Authenticated Users' ? '' : ' (' + S.NETBIOS + '\\' + h(a[0]) + ')'}</span></div>`).join('')}</div>
        <div class="btnrow"><button class="btn" disabled>Add…</button><button class="btn" disabled>Remove</button></div>
        <p data-x="adsi.security.perms">Permissions for ${h((ACL[who] || ACL[0])[0])}:</p><div class="mmc-list adsi-perms" data-x="adsi.security.perms"><table><thead><tr><th>Permission</th><th>Allow</th><th>Deny</th></tr></thead><tbody>${['Full control', 'Read', 'Write', 'Create all child objects', 'Delete all child objects', 'Special permissions'].map((p, i) => `<tr><td>${p}</td><td><input type="checkbox" disabled ${!deny && (full ? i < 5 : i === 1 ? /Read/.test(perm) : i === 5 ? /Special/.test(perm) : false) ? 'checked' : ''}></td><td><input type="checkbox" disabled ${deny && i === 5 ? 'checked' : ''}></td></tr>`).join('')}</tbody></table></div>
        <p class="note" data-x="adsi.security.perms">${h(perm)}</p><div class="btnrow"><span class="grow"></span><button class="btn" disabled>Advanced</button></div>`}</div>`;
      m.$$('[data-t]').forEach(b => b.onclick = () => { tab = +b.dataset.t; draw(); });
      if (tab === 1) { m.$$('.acl').forEach(r => r.onclick = () => { who = +r.dataset.i; draw(); }); return; }
      m.$('.adsi-attrs').scrollTop = keep;
      m.$$('tr[data-a]').forEach(r => { r.onclick = () => { sel = r.dataset.a; m.$$('tr[data-a]').forEach(x => x.classList.toggle('sel', x === r)); m.$('#ae-edit').textContent = n.ed[sel] ? 'Edit' : 'View'; }; r.ondblclick = () => { sel = r.dataset.a; edit(); }; });
      m.$('#ae-edit').onclick = edit;
      m.$('#ae-filter').onclick = e => { const F = E.filter, t = (k, label, x) => ({ label, checked: F[k], x, onClick: () => { F[k] = !F[k]; draw(); } }); S.ctx(e, [t('hasValue', 'Show only attributes that have values', 'adsi.attr.filter'), t('writable', 'Show only writable attributes', 'adsi.attr.filter'), { sep: 1 }, { label: 'Show attributes:', disabled: true }, { label: 'Mandatory', checked: true, disabled: true }, { label: 'Optional', checked: true, disabled: true }, { sep: 1 }, { label: 'Show read-only attributes:', disabled: true }, t('constructed', 'Constructed', 'adsi.attr.filter'), t('backlinks', 'Backlinks', 'adsi.attr.filter'), t('system', 'System-only', 'adsi.attr.filter')], m.$('#ae-filter')); };
    }
    function edit() {
      const a = sel && rows().find(r => r[0] === sel);
      if (!a) return S.alert(ADSI, 'Select an attribute in the list first.');
      attrEditor(n, a, () => { relink(); draw(); });
    }
    draw();
  }
  const ATTRX = { userAccountControl: 'adsi.a.uac', lockoutTime: 'adsi.a.lockout', badPwdCount: 'adsi.a.lockout', pwdLastSet: 'adsi.a.pwdlastset', distinguishedName: 'adsi.a.dn', objectGUID: 'adsi.a.guid', objectSid: 'adsi.a.sid', sAMAccountName: 'adsi.a.sam', userPrincipalName: 'adsi.a.upn', member: 'adsi.a.member', memberOf: 'adsi.a.member', objectClass: 'adsi.a.class', objectCategory: 'adsi.a.class', accountExpires: 'adsi.a.expires', lastLogon: 'adsi.a.lastlogon', lastLogonTimestamp: 'adsi.a.lastlogon', whenCreated: 'adsi.a.when', whenChanged: 'adsi.a.when', primaryGroupID: 'adsi.a.primarygroup', servicePrincipalName: 'adsi.a.spn', manager: 'adsi.a.manager', fSMORoleOwner: 'adsi.a.fsmo', uPNSuffixes: 'adsi.a.upn', 'ms-DS-MachineAccountQuota': 'adsi.a.maq', mail: 'adsi.a.mail', proxyAddresses: 'adsi.a.mail', 'msDS-User-Account-Control-Computed': 'adsi.a.lockout', groupType: 'adsi.a.grouptype', adminCount: 'adsi.a.admincount' };
  function attrEditor(n, a, after) {
    const [name, syn, v] = a, fn = n.ed[name], multi = Array.isArray(v), isBig = syn === 'big';
    const title = multi ? `Multi-valued ${syn === 'dn' ? 'Distinguished Name With Security Principal' : SYNTAX[syn] || 'String'} Editor` : (SYNTAX[syn] || 'String') + ' Attribute Editor';
    const raw = multi ? v.slice() : v === '' || v == null ? '' : syn === 'bool' ? (v ? 'TRUE' : 'FALSE') : syn === 'time' ? new Date(v).toLocaleString() : String(v);
    let vals = multi ? raw.slice() : null, pick = null;
    const m = S.modal({
      title, width: multi ? 500 : 440, body: '', buttons: fn ? [{
        label: 'OK', primary: true, x: 'adsi.edit.ok', onClick: () => {
          const nv = multi ? vals : m.$('#av').value.trim();
          if (!multi && nv === raw) return;
          const err = fn(nv);
          if (err) return stopBox(ADSI, 'Operation failed. ' + err);
          after();
        }
      }, { label: 'Cancel' }] : [{ label: 'Close', primary: true }]
    });
    const flags = () => name === 'userAccountControl' ? `<div class="adsi-flags" data-x="adsi.a.uac">${(uacNames(+(m.$('#av') ? m.$('#av').value : raw) || 0).join('<br>') || '(no flags)')}</div><p class="note">Add the numbers together. <b>512</b> normal user · <b>+2</b> disabled · <b>+65536</b> password never expires. So 514 = disabled user, 66048 = enabled user whose password never expires.</p>` : '';
    function draw() {
      m.body.innerHTML = `<div class="frm">${ro('Attribute:', name, ATTRX[name] || 'adsi.attr.name')}${multi ? `
        <label data-x="adsi.edit.multi">Value to add:<span class="inline"><input type="text" id="av-add" ${fn ? '' : 'disabled'}><button class="btn" id="av-plus" ${fn ? '' : 'disabled'} data-x="adsi.edit.multi">Add</button></span></label>
        <p>Values:</p><div class="pick-list tall" data-x="adsi.edit.multi">${vals.map((x, i) => `<div class="pick-row mv ${pick === i ? 'sel' : ''}" data-i="${i}"><span>${h(x)}</span></div>`).join('') || '<div class="pick-none">&lt;not set&gt;</div>'}</div><div class="btnrow"><button class="btn" id="av-rem" ${fn ? '' : 'disabled'} data-x="adsi.edit.multi">Remove</button></div>` : `
        <label data-x="adsi.edit.value">Value:<input type="text" id="av" value="${h(raw)}" ${fn ? '' : 'disabled'}></label>${isBig && raw ? `<p class="note">${h(bigShown(name, raw))}</p>` : ''}${fn ? '<div class="btnrow"><button class="btn" id="av-clear" data-x="adsi.edit.clear">Clear</button></div>' : ''}<div id="av-flags">${flags()}</div>`}
        ${fn ? '' : `<p class="simtip" data-x="adsi.edit.readonly">${SYSTEM.includes(name) || BACKLINK.includes(name) || CONSTRUCTED.includes(name) ? 'This attribute is maintained by the directory itself (system-only, constructed or a back-link). Not even a Domain Admin can write it.' : 'In a real directory you could change this value. The simulator shows it but does not store changes to it.'}</p>`}</div>`;
      if (multi) {
        m.$$('.mv').forEach(r => r.onclick = () => { pick = +r.dataset.i; draw(); });
        if (!fn) return;
        m.$('#av-plus').onclick = () => { const t = m.$('#av-add').value.trim(); if (t && !vals.some(x => x.toLowerCase() === t.toLowerCase())) vals.push(t); draw(); };
        m.$('#av-rem').onclick = () => { if (pick != null) { vals.splice(pick, 1); pick = null; draw(); } };
      } else if (fn) {
        m.$('#av-clear').onclick = () => { m.$('#av').value = ''; m.$('#av-flags').innerHTML = flags(); };
        m.$('#av').oninput = () => { m.$('#av-flags').innerHTML = flags(); };
        m.$('#av').focus();
      }
    }
    draw();
  }
  function adsiDelete(id) {
    const n = nodeAt(id || ''); if (!n || n.dse) return S.alert(ADSI, 'Select an object first.');
    S.confirm(ADSI, 'Are you sure you want to delete this object?<br><br>' + h(n.dn), () => stopBox(ADSI, `<b>The simulator refuses deletes in ADSI Edit.</b><br><br>The real tool would have done it — instantly, with no protection: ADSI Edit ignores every safety net the other consoles have. It deletes a container with everything in it, and it will happily remove objects that Active Directory itself needs (delete <code>CN=System</code> or a domain controller's NTDS Settings and the domain is broken for everyone).<br><br>${n.o ? 'Delete users, groups and computers in <b>Active Directory Users and Computers</b> or the <b>Administrative Center</b>, where the Recycle Bin and "protect from accidental deletion" apply.' : 'Structural objects like this one are removed by the tool that owns them (dcpromo, Sites and Services, Group Policy Management) — never by hand.'}`));
  }
  function adsiRename(n) {
    const m = S.modal({ title: 'Rename', width: 400, body: `<div class="frm">${fld('New name (the RDN value):', 'name', n.rdn.replace(/^[A-Za-z]+=/, ''), 'adsi.m.rename')}</div>`, buttons: [{ label: 'OK', primary: true, onClick: () => { if (val(m, 'name') === n.rdn.replace(/^[A-Za-z]+=/, '')) return; return stopBox(ADSI, `<b>The simulator refuses renames in ADSI Edit.</b><br><br>Renaming here changes only the <b>RDN</b> (the CN) — not sAMAccountName, not the UPN, not the display name. You end up with an object whose names disagree with each other, which confuses every other tool and the people using them.<br><br>Rename a user in Active Directory Users and Computers: its Rename dialog updates all of the names together.${n.stat ? '<br><br>And this object is part of the directory\'s own structure: other objects refer to it by this exact name.' : ''}`); } }, { label: 'Cancel' }] });
  }
  function adsiMove(n) {
    const o = n.o, opts = [];
    (function walk(c, d) { opts.push(`<label class="pick-row" style="padding-left:${8 + d * 16}px"><input type="radio" name="mv" value="${c.id}" ${c.kind === 'domain' ? 'disabled' : ''} ${c.id === o.parent ? 'checked' : ''}><span>${CICON[c.kind]} ${h(c.kind === 'domain' ? BASE : (c.kind === 'ou' ? 'OU=' : 'CN=') + c.name)}</span></label>`); kids(c.id).forEach(x => walk(x, d + 1)); })(S.container('root'), 0);
    S.modal({
      title: 'Move', width: 420, body: `<div class="frm"><p data-x="adsi.m.move">Move object into container:</p><div class="pick-list tall">${opts.join('')}</div><p class="note">Unlike Delete and Rename, a move in ADSI Edit does exactly what a move in Active Directory Users and Computers does.</p></div>`,
      buttons: [{ label: 'OK', primary: true, onClick: m => { const c = m.$('input[name=mv]:checked'); if (!c) return false; if (c.value === o.parent) return; const conn = E.conns.find(k => E.sel.startsWith(k.id + '|') || (E.pick || '').startsWith(k.id + '|')), old = n.dn; S.act.move(o, c.value); if (conn) { if (E.pick === conn.id + '|' + old) E.pick = null; if (E.sel === conn.id + '|' + old) E.sel = conn.id + '|' + cdn(c.value); } S.commit(); } }, { label: 'Cancel' }]
    });
  }
  function adsiResetPw(u) {
    S.modal({
      title: 'Reset Password', width: 380, body: `<div class="frm"><label data-x="adsi.m.resetpw">New password:<input type="password" id="rp1" autocomplete="off"></label><label data-x="adsi.m.resetpw">Confirm password:<input type="password" id="rp2" autocomplete="off"></label><p class="note">ADSI Edit only sets the password. It has no "must change at next logon" and no "unlock" tick box — set <code>pwdLastSet</code> to 0 and <code>lockoutTime</code> to 0 yourself if you need them.</p></div>`,
      buttons: [{ label: 'OK', primary: true, onClick: m => { const bad = pwProblem(u, m.$('#rp1').value, m.$('#rp2').value, false); if (bad) return stopBox(ADSI, 'Operation failed. ' + bad); S.act.resetPassword(u, false, false); S.commit(); } }, { label: 'Cancel' }]
    });
  }
  // New › Object…: the raw "Create Object" wizard. It asks only for the attributes the schema makes mandatory.
  function adsiNew(parent) {
    const CL = ['computer', 'contact', 'container', 'group', 'inetOrgPerson', 'msDS-GroupManagedServiceAccount', 'organizationalUnit', 'printQueue', 'user', 'volume'];
    const d = { cls: 'user', cn: '', sam: '' };
    let stepN = 0;
    const m = S.modal({ title: 'Create Object', width: 440, body: '', buttons: [{ label: '< Back', onClick: () => { if (stepN > 0) { stepN--; draw(); } return false; } }, { label: 'Next >', primary: true, onClick: () => next() }, { label: 'Cancel' }] });
    const needSam = () => d.cls === 'user' || d.cls === 'group';
    function draw() {
      const last = stepN === (needSam() ? 3 : 2);
      m.body.innerHTML = `<div class="frm srvad-wiz">${stepN === 0 ? `<p data-x="adsi.m.new">Select a class:</p><div class="pick-list tall">${CL.map(c => `<div class="pick-row nc ${d.cls === c ? 'sel' : ''}" data-c="${c}"><span>${h(c)}</span></div>`).join('')}</div>` :
        stepN === 1 ? `${ro('Path:', 'LDAP://' + SRV() + '/' + parent.dn, 'adsi.attr.path')}${ro('Class:', d.cls, 'adsi.col.class')}${ro('Attribute:', d.cls === 'organizationalUnit' ? 'ou' : 'cn', 'adsi.attr.name')}${ro('Syntax:', 'Unicode String', 'adsi.attr.name')}<label data-x="adsi.edit.value">Description: ${d.cls === 'organizationalUnit' ? 'Organizational-Unit-Name' : 'Common-Name'}<br>Value:<input type="text" data-f="cn" value="${h(d.cn)}"></label>` :
        stepN === 2 && needSam() ? `${ro('Path:', 'LDAP://' + SRV() + '/' + parent.dn, 'adsi.attr.path')}${ro('Class:', d.cls, 'adsi.col.class')}${ro('Attribute:', 'sAMAccountName', 'adsi.a.sam')}${ro('Syntax:', 'Unicode String', 'adsi.attr.name')}<label data-x="adsi.a.sam">Description: SAM-Account-Name<br>Value:<input type="text" data-f="sam" value="${h(d.sam)}"></label>` :
        `<p data-x="adsi.m.new">To complete the creation of this object, click Finish.</p><p>To set more attributes, click More Attributes.</p><div class="btnrow"><button class="btn" disabled>More Attributes</button></div>${d.cls === 'user' ? '<p class="simtip">A user made here has <b>no password</b>, so the directory creates it <b>disabled</b> (userAccountControl 546). It has no UPN, no display name, no first or last name — only what you typed. That is why nobody creates users in ADSI Edit.</p>' : ''}`}</div>`;
      m.$$('.modal-foot .btn')[0].disabled = stepN === 0; m.$$('.modal-foot .btn')[1].textContent = last ? 'Finish' : 'Next >';
      m.$$('.nc').forEach(r => r.onclick = () => { d.cls = r.dataset.c; draw(); });
      m.$$('[data-f]').forEach(i => { i.oninput = () => { d[i.dataset.f] = i.value; }; i.focus(); });
    }
    function next() {
      const last = stepN === (needSam() ? 3 : 2), cid = parent.c ? parent.c.id : parent.cls === 'domainDNS' ? 'root' : null;
      if (stepN === 0 && !['user', 'group', 'organizationalUnit'].includes(d.cls)) return stopBox(ADSI, `The simulator creates three classes here: <b>user</b>, <b>group</b> and <b>organizationalUnit</b>.<br><br>The real wizard would go on to ask for each mandatory attribute of <b>${h(d.cls)}</b> — and nothing else, which is how half-finished, broken objects get made.`);
      if (stepN === 0 && !cid) return stopBox(ADSI, 'Operation failed. Error code: 0x2099<br>The object cannot be added because the parent is not on the list of possible superiors.<br><br><span class="note">Users, groups and OUs can only be created in the domain itself or inside an OU or container.</span>');
      if (stepN === 1) { d.cn = d.cn.trim(); if (!d.cn) return false; if ((d.cls === 'organizationalUnit' ? kids(cid).some(c => c.name.toLowerCase() === d.cn.toLowerCase()) : S.state.objects.some(o => o.parent === cid && S.nameOf(o).toLowerCase() === d.cn.toLowerCase()))) return stopBox(ADSI, 'Operation failed. Error code: 0x2071<br>An object with the following name already exists.'); if (d.cls === 'organizationalUnit' && parent.c && parent.c.kind !== 'ou') return stopBox(ADSI, 'Operation failed. Error code: 0x2099<br>An organizational unit cannot be created inside a container (CN=…), only in the domain or in another OU.'); }
      if (stepN === 2 && needSam()) { d.sam = d.sam.trim(); if (!d.sam || d.sam.length > 20 || /[\s"\/\\\[\]:;|=,+*?<>@]/.test(d.sam)) return stopBox(ADSI, 'Operation failed. A constraint violation occurred.<br><br><span class="note">sAMAccountName: 1–20 characters, no spaces or special characters.</span>'); if (S.all('user').some(u => u.sam.toLowerCase() === d.sam.toLowerCase()) || S.findGroup(d.sam)) return stopBox(ADSI, 'Operation failed. Error code: 0x524<br>The specified account already exists.'); }
      if (!last) { stepN++; draw(); return false; }
      const t = new Date().toISOString();
      if (d.cls === 'user') S.state.objects.push({ id: S.uid('u'), type: 'user', first: '', last: '', display: d.cn, sam: d.sam, parent: cid, title: '', dept: '', manager: null, office: '', phone: '', desc: '', enabled: false, locked: false, badPwd: 0, mustChange: true, cannotChange: false, pwdNeverExpires: false, pwdLastSet: null, lastLogon: null, created: t, expires: null, pwdResets: 0, cloudOnly: false, upn: null, licenses: [], mfa: 'not-registered', roles: [], aliases: [], forwardTo: null, autoReply: '', sessionsRevoked: null });
      else if (d.cls === 'group') { if (S.findGroup(d.cn)) return stopBox(ADSI, 'Operation failed. Error code: 0x2071<br>An object with the following name already exists.'); S.state.objects.push({ id: S.uid('g'), type: 'group', name: d.cn, parent: cid, desc: '', members: [], scope: 'Global', gtype: 'Security' }); }
      else S.state.containers.push({ id: S.uid('ou'), name: d.cn, kind: 'ou', parent: cid, protected: false });
      changed(`Created ${d.cls} ${d.cn} with ADSI Edit`, d.cls === 'user' ? '<p>The object exists, but it is the barest possible user: <b>disabled</b>, no password, no first name, last name or description. Compare it with one made by the New User wizard and you see how much those wizards do for you.</p><p>Finish it in Active Directory Users and Computers: reset the password, enable it, fill in the details.</p>' : d.cls === 'group' ? '<p>A Global Security group — the default when <code>groupType</code> is not given. It has no description, so add one before somebody wonders what it is for.</p>' : '<p>The OU was created <b>without</b> "Protect from accidental deletion": that tick box is added by the friendly consoles, not by the directory. Tick it in the OU\'s properties.</p>');
    }
    draw();
  }

  // ===========================================================================
  // 5. INTERNET INFORMATION SERVICES (IIS) MANAGER
  // ===========================================================================
  // Looks at ONE server (Sim.host). Sites, application pools and certificates live in Sim.srv(id).iis,
  // which the terminal (iisreset, Get-Website), the health checks and the tickets read too.
  // The settings of the feature pages are kept beside them in iis.cfg['server' | 'site:<name>'].
  const IISM = 'Internet Information Services (IIS) Manager';
  const W = { sel: 'start', page: null, pick: null, view: 'features', open: { srv: 1, sites: 1 } };
  const NEWCFG = () => ({ auth: { anon: true }, docs: ['Default.htm', 'Default.asp', 'index.htm', 'index.html', 'iisstart.htm', 'default.aspx'], docsOn: true, dirBrowse: false, errors: 'local', headers: [['X-Powered-By', 'ASP.NET']], log: { on: true, format: 'W3C', dir: '%SystemDrive%\\inetpub\\logs\\LogFiles', roll: 'Daily' }, mime: [], deny: [], ssl: { require: false, client: 'ignore' }, comp: { stat: true, dyn: false } });
  function iisOf(c) {
    const s = S.srv(c.id);
    if (!s.iis) s.iis = { sites: [{ id: 1, name: 'Default Web Site', state: 'Started', pool: 'DefaultAppPool', path: '%SystemDrive%\\inetpub\\wwwroot', bind: [['http', '*', 80, '']] }], pools: [{ name: 'DefaultAppPool', state: 'Started', clr: 'v4.0', mode: 'Integrated', identity: 'ApplicationPoolIdentity' }], certs: [] };
    if (!s.iis.cfg) s.iis.cfg = {};
    return s.iis;
  }
  function cfgOf(i, scope) {
    if (!i.cfg[scope]) { i.cfg[scope] = scope === 'server' ? NEWCFG() : JSON.parse(JSON.stringify(cfgOf(i, 'server'))); if (scope === 'site:Intranet') i.cfg[scope].auth = { anon: false, windows: true }; }
    return i.cfg[scope];
  }
  const w3 = c => S.svc.state(c, 'W3SVC') === 'Running', wasUp = c => S.svc.state(c, 'WAS') === 'Running';
  const bstr = b => `${b[3] ? b[3] + ' on ' : ''}${b[1]}:${b[2]} (${b[0]})`;
  const certTo = k => k.to || k.name;
  const bcert = (i, b) => b[0] !== 'https' ? null : i.certs.find(k => k.name === b[4]) || (b[4] ? null : i.certs.find(k => certTo(k) === b[3]) || i.certs[0]) || null;
  const certState = k => new Date(k.exp) < new Date() ? 'expired' : new Date(k.exp) - Date.now() < 30 * DAY ? 'soon' : 'ok';
  const thumb = s => (guid(s) + guid(s + 'x')).replace(/-/g, '').slice(0, 40).toUpperCase();
  const filesOf = st => /inetpub\\wwwroot$/i.test(st.path) ? [['iisstart.htm', 'HTML Document', '1 KB'], ['iisstart.png', 'PNG File', '98 KB']] : /^D:\\Web\\Intranet$/i.test(st.path) ? [['bin', 'File Folder', ''], ['Content', 'File Folder', ''], ['Scripts', 'File Folder', ''], ['default.aspx', 'ASP.NET Server Page', '6 KB'], ['Global.asax', 'ASP.NET Server Application', '1 KB'], ['web.config', 'XML Configuration File', '3 KB']] : [];
  const curSite = i => W.sel.startsWith('site:') ? i.sites.find(s => s.name === W.sel.slice(5)) : W.sel === 'sites' && W.pick && W.pick.startsWith('s:') ? i.sites.find(s => s.name === W.pick.slice(2)) : null;
  const curPool = i => W.sel === 'pools' && W.pick && W.pick.startsWith('p:') ? i.pools.find(p => p.name === W.pick.slice(2)) : null;
  const scopeName = () => W.sel === 'srv' ? 'server' : W.sel;
  const itbl = (heads, rows, empty) => `<div class="iis-list" data-scroll="iislist"><table><thead><tr>${heads.map(c => `<th data-x="${c[1]}">${c[0]}</th>`).join('')}</tr></thead><tbody>${rows.join('') || `<tr class="empty"><td colspan="${heads.length}">${empty || 'There are no items to show.'}</td></tr>`}</tbody></table></div>`;
  const irow = (id, x, cells, cls) => `<tr ${id ? `data-id="${h(id)}"` : ''} data-x="${x}" class="${id && W.pick === id ? 'sel' : ''} ${cls || ''}">${cells.map(v => `<td>${v}</td>`).join('')}</tr>`;
  const dot = on => `<span class="iis-dot ${on ? 'on' : 'off'}"></span>`;

  const FEATS = [
    ['aspnet', 'ASP.NET', [['', '.NET Authorization Rules', 'shield'], ['', '.NET Compilation', 'copy'], ['', '.NET Error Pages', 'warn'], ['', '.NET Globalization', 'globe'], ['', '.NET Trust Levels', 'lock'], ['', 'Application Settings', 'more'], ['', 'Connection Strings', 'key'], ['', 'Machine Key', 'key'], ['', 'Pages and Controls', 'file'], ['', 'Providers', 'people'], ['', 'Session State', 'person'], ['', 'SMTP E-mail', 'file']]],
    ['iis', 'IIS', [['auth', 'Authentication', 'person'], ['comp', 'Compression', 'copy'], ['docs', 'Default Document', 'file'], ['dirbrowse', 'Directory Browsing', 'folder'], ['errors', 'Error Pages', 'warn'], ['handlers', 'Handler Mappings', 'more'], ['headers', 'HTTP Response Headers', 'globe'], ['logging', 'Logging', 'file'], ['mime', 'MIME Types', 'file'], ['modules', 'Modules', 'copy'], ['cache', 'Output Caching', 'refresh'], ['filter', 'Request Filtering', 'filter'], ['certs', 'Server Certificates', 'key', 'srv'], ['ssl', 'SSL Settings', 'lock', 'site'], ['workers', 'Worker Processes', 'play', 'srv']]],
    ['mgmt', 'Management', [['cfgedit', 'Configuration Editor', 'more'], ['', 'Feature Delegation', 'people', 'srv'], ['', 'Shared Configuration', 'copy', 'srv']]]];
  const featName = k => { for (const g of FEATS) for (const f of g[2]) if (f[0] === k) return f[1]; return ''; };

  // One feature page: { desc, html, acts: [[label, action, coachKey, greyedOut]] }
  function featPage(c, i, key) {
    const g = cfgOf(i, scopeName()), st = curSite(i), pk = W.pick || '';
    const AUTHS = [['anon', 'Anonymous Authentication', '', 'iis.auth.anon'], ['imp', 'ASP.NET Impersonation', '', 'iis.auth.other'], ['basic', 'Basic Authentication', 'HTTP 401 Challenge', 'iis.auth.basic'], ['digest', 'Digest Authentication', 'HTTP 401 Challenge', 'iis.auth.other'], ['forms', 'Forms Authentication', 'HTTP 302 Login/Redirect', 'iis.auth.other'], ['windows', 'Windows Authentication', 'HTTP 401 Challenge', 'iis.auth.windows']];
    if (key === 'auth') { const a = AUTHS.find(x => 'auth:' + x[0] === pk); return { desc: 'Use this feature to configure authentication methods that are used by clients to gain access to your content.', html: itbl([['Name', 'iis.col.name'], ['Status', 'iis.col.status'], ['Response Type', 'iis.f.auth']], AUTHS.map(x => irow('auth:' + x[0], x[3], [x[1], g.auth[x[0]] ? 'Enabled' : 'Disabled', x[2]]))), acts: a ? [[g.auth[a[0]] ? 'Disable' : 'Enable', 'auth-toggle', a[3]], ['Edit…', '', 'iis.f.auth', true]] : [] }; }
    if (key === 'docs') return { desc: 'Use this feature to specify the default file(s) to return when a client does not request a specific file. Set default documents in order of priority.', html: (g.docsOn ? '' : '<div class="iis-alert">The default document feature has been disabled.</div>') + itbl([['Name', 'iis.col.name'], ['Entry Type', 'iis.col.entry']], g.docs.map((d0, n) => irow('doc:' + n, 'iis.docs.row', [h(d0), W.sel === 'srv' ? 'Local' : 'Inherited']))), acts: [['Add…', 'doc-add', 'iis.docs.row'], ['Remove', 'doc-remove', 'iis.docs.row', !pk.startsWith('doc:')], ['Move Up', 'doc-up', 'iis.docs.row', !pk.startsWith('doc:') || pk === 'doc:0'], ['Move Down', 'doc-down', 'iis.docs.row', !pk.startsWith('doc:') || pk === 'doc:' + (g.docs.length - 1)], [g.docsOn ? 'Disable' : 'Enable', 'doc-toggle', 'iis.f.docs']] };
    if (key === 'dirbrowse') return { desc: 'Use this feature to specify the information that displays in a directory listing.', html: (g.dirBrowse ? '' : '<div class="iis-alert">Directory browsing has been disabled.</div>') + `<div class="frm iis-form">${['Time', 'Size', 'Extension', 'Date'].map(x => `<label class="ck"><input type="checkbox" checked ${g.dirBrowse ? '' : 'disabled'}><span>${x}</span></label>`).join('')}<label class="ck" style="padding-left:22px"><input type="checkbox" ${g.dirBrowse ? '' : 'disabled'}><span>Long date</span></label></div>`, acts: [[g.dirBrowse ? 'Disable' : 'Enable', 'dir-toggle', 'iis.f.dirbrowse']] };
    if (key === 'errors') return { desc: 'Use this feature to configure HTTP error responses. The error responses can be custom error pages, or detailed error messages that contain troubleshooting information.', html: itbl([['Status Code', 'iis.f.errors'], ['Path', 'iis.col.path'], ['Type', 'iis.col.entry'], ['Entry Type', 'iis.col.entry']], [401, 403, 404, 405, 406, 412, 500, 501, 502].map(n => irow('', 'iis.f.errors', [n, `%SystemDrive%\\inetpub\\custerr\\&lt;LANGUAGE-TAG&gt;\\${n}.htm`, 'File', 'Local']))) + `<p class="iis-note">Error responses: <b>${{ custom: 'Custom error pages', detailed: 'Detailed errors', local: 'Detailed errors for local requests and custom error pages for remote requests' }[g.errors]}</b></p>`, acts: [['Add…', '', 'iis.f.errors', true], ['Edit Feature Settings…', 'err-settings', 'iis.f.errors']] };
    if (key === 'handlers') return { desc: 'Use this feature to specify the resources, such as DLLs and managed code, that handle responses for specific request types.', html: itbl([['Name', 'iis.col.name'], ['Path', 'iis.col.path'], ['State', 'iis.col.status'], ['Path Type', 'iis.col.entry'], ['Handler', 'iis.f.handlers']], [['ASPClassic', '*.asp', 'File', 'IsapiModule'], ['ExtensionlessUrlHandler-Integrated-4.0', '*.', 'Unspecified', 'System.Web.Handlers.TransferRequestHandler'], ['OPTIONSVerbHandler', '*', 'Unspecified', 'ProtocolSupportModule'], ['PageHandlerFactory-Integrated-4.0', '*.aspx', 'Unspecified', 'System.Web.UI.PageHandlerFactory'], ['StaticFile', '*', 'File or Folder', 'StaticFileModule,DefaultDocumentModule,DirectoryListingModule'], ['TRACEVerbHandler', '*', 'Unspecified', 'ProtocolSupportModule'], ['WebServiceHandlerFactory-Integrated-4.0', '*.asmx', 'Unspecified', 'System.Web.Script.Services.ScriptHandlerFactory']].map(r => irow('', 'iis.f.handlers', [r[0], r[1], 'Enabled', r[2], r[3]]))), acts: [['Add Managed Handler…', '', 'iis.f.handlers', true], ['Add Script Map…', '', 'iis.f.handlers', true], ['Edit Feature Permissions…', '', 'iis.f.handlers', true]] };
    if (key === 'headers') return { desc: 'Use this feature to configure HTTP headers that are added to responses from the Web server.', html: itbl([['Name', 'iis.col.name'], ['Value', 'iis.f.headers'], ['Entry Type', 'iis.col.entry']], g.headers.map((r, n) => irow('hdr:' + n, 'iis.f.headers', [h(r[0]), h(r[1]), r[0] === 'X-Powered-By' ? 'Inherited' : 'Local']))), acts: [['Add…', 'hdr-add', 'iis.f.headers'], ['Remove', 'hdr-remove', 'iis.f.headers', !pk.startsWith('hdr:')], ['Set Common Headers…', '', 'iis.f.headers', true]] };
    if (key === 'logging') return { desc: 'Use this feature to configure how IIS logs requests on the Web server.', html: (g.log.on ? '' : '<div class="iis-alert">Logging has been disabled.</div>') + `<div class="frm iis-form"><label>One log file per:<select disabled><option>Site</option></select></label><fieldset><legend>Log File</legend><label data-x="iis.log.format">Format:<select id="iis-logfmt">${['W3C', 'IIS', 'NCSA', 'Custom'].map(x => `<option ${g.log.format === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label><label data-x="iis.log.dir">Directory:<input type="text" id="iis-logdir" value="${h(g.log.dir)}"></label><label>Encoding:<select disabled><option>UTF-8</option></select></label></fieldset>
      <fieldset><legend>Log Event Destination</legend><label class="ck"><input type="radio" checked disabled><span>Log file only</span></label><label class="ck"><input type="radio" disabled><span>ETW event only</span></label></fieldset><fieldset><legend>Log File Rollover</legend><label data-x="iis.log.roll">Schedule:<select id="iis-logroll">${['Hourly', 'Daily', 'Weekly', 'Monthly'].map(x => `<option ${g.log.roll === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label></fieldset></div>`, acts: [['Apply', 'log-apply', 'iis.a.apply'], [g.log.on ? 'Disable' : 'Enable', 'log-toggle', 'iis.f.logging'], ['View Log Files…', 'log-view', 'iis.log.view']] };
    if (key === 'mime') return { desc: 'Use this feature to manage the list of file name extensions and associated content types that are served as static files by the Web server.', html: itbl([['Extension', 'iis.f.mime'], ['MIME Type', 'iis.f.mime'], ['Entry Type', 'iis.col.entry']], [['.css', 'text/css'], ['.csv', 'application/octet-stream'], ['.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'], ['.gif', 'image/gif'], ['.htm', 'text/html'], ['.html', 'text/html'], ['.ico', 'image/x-icon'], ['.jpg', 'image/jpeg'], ['.js', 'application/javascript'], ['.json', 'application/json'], ['.pdf', 'application/pdf'], ['.png', 'image/png'], ['.svg', 'image/svg+xml'], ['.txt', 'text/plain'], ['.xml', 'text/xml'], ['.zip', 'application/x-zip-compressed']].map(r => irow('', 'iis.f.mime', [r[0], r[1], 'Inherited'])).concat(g.mime.map((r, n) => irow('mime:' + n, 'iis.f.mime', [h(r[0]), h(r[1]), 'Local'])))), acts: [['Add…', 'mime-add', 'iis.f.mime'], ['Remove', 'mime-remove', 'iis.f.mime', !pk.startsWith('mime:')]] };
    if (key === 'modules') return { desc: 'Use this feature to configure the native and managed code modules that process requests made to the Web server.', html: itbl([['Name', 'iis.col.name'], ['Code', 'iis.f.modules'], ['Module Type', 'iis.col.entry'], ['Entry Type', 'iis.col.entry']], ['AnonymousAuthenticationModule', 'CustomErrorModule', 'DefaultDocumentModule', 'DirectoryListingModule', 'HttpCacheModule', 'HttpLoggingModule', 'ProtocolSupportModule', 'RequestFilteringModule', 'StaticCompressionModule', 'StaticFileModule', 'WindowsAuthenticationModule'].map(n => irow('', 'iis.f.modules', [n, '%windir%\\System32\\inetsrv\\' + ({ AnonymousAuthenticationModule: 'authanon', CustomErrorModule: 'custerr', DefaultDocumentModule: 'defdoc', DirectoryListingModule: 'dirlist', HttpCacheModule: 'cachhttp', HttpLoggingModule: 'loghttp', ProtocolSupportModule: 'protsup', RequestFilteringModule: 'modrqflt', StaticCompressionModule: 'compstat', StaticFileModule: 'static', WindowsAuthenticationModule: 'authsspi' })[n] + '.dll', 'Native', 'Local']))), acts: [['Add Managed Module…', '', 'iis.f.modules', true], ['Configure Native Modules…', '', 'iis.f.modules', true], ['View Ordered List…', '', 'iis.f.modules', true]] };
    if (key === 'cache') return { desc: 'Use this feature to configure output cache settings and to configure rules that control the caching of served content.', html: itbl([['Extension', 'iis.f.cache'], ['User Mode Policy', 'iis.f.cache'], ['Kernel Mode Policy', 'iis.f.cache'], ['Entry Type', 'iis.col.entry']], [], 'There are no cache rules. IIS already keeps static files in its kernel cache by itself.'), acts: [['Add…', '', 'iis.f.cache', true], ['Edit Feature Settings…', '', 'iis.f.cache', true]] };
    if (key === 'filter') return { desc: 'Use this feature to configure filtering rules.', html: '<div class="tabs iis-tabs"><button class="on">File Name Extensions</button><button disabled>Rules</button><button disabled>Hidden Segments</button><button disabled>URL</button><button disabled>HTTP Verbs</button><button disabled>Headers</button><button disabled>Query Strings</button></div>' + itbl([['File Extension', 'iis.f.filter'], ['Allowed', 'iis.f.filter']], ['.asa', '.asax', '.ascx', '.config', '.cs', '.csproj', '.mdb', '.mdf', '.vb'].map(x => irow('', 'iis.f.filter', [x, 'False'])).concat(g.deny.map((x, n) => irow('deny:' + n, 'iis.f.filter', [h(x), 'False'])))), acts: [['Allow File Name Extension…', '', 'iis.f.filter', true], ['Deny File Name Extension…', 'deny-add', 'iis.f.filter'], ['Remove', 'deny-remove', 'iis.f.filter', !pk.startsWith('deny:')], ['Edit Feature Settings…', '', 'iis.f.filter', true]] };
    if (key === 'certs') { const k = pk.startsWith('cert:') && i.certs[+pk.slice(5)]; return { desc: 'Use this feature to request and manage certificates that the Web server can use with websites configured for SSL.', html: itbl([['Name', 'iis.col.name'], ['Issued To', 'iis.cert.row'], ['Issued By', 'iis.cert.row'], ['Expiration Date', 'iis.cert.expired'], ['Certificate Hash', 'iis.cert.row'], ['Certificate Store', 'iis.cert.row']], i.certs.map((x, n) => { const s0 = certState(x); return irow('cert:' + n, s0 === 'ok' ? 'iis.cert.row' : 'iis.cert.expired', [h(x.name), h(certTo(x)), h(x.issuer), `<span class="iis-exp ${s0}">${new Date(x.exp).toLocaleDateString()} ${new Date(x.exp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}${s0 === 'expired' ? ' — EXPIRED' : s0 === 'soon' ? ' — expires soon' : ''}</span>`, thumb(x.name + x.issuer), x.store || 'Personal']); }), 'There are no certificates in the server\'s Personal store.'), acts: [['Import…', 'cert-import', 'iis.cert.import'], ['Create Certificate Request…', '', 'iis.f.certs', true], ['Complete Certificate Request…', '', 'iis.f.certs', true], ['Create Domain Certificate…', '', 'iis.f.certs', true], ['Create Self-Signed Certificate…', 'cert-self', 'iis.cert.selfsigned'], ['View…', 'cert-view', 'iis.cert.view', !k], ['Export…', '', 'iis.f.certs', true], ['Renew…', 'cert-renew', 'iis.cert.renew', !k], ['Remove', 'cert-remove', 'iis.cert.remove', !k], ['Enable Automatic Rebind of Renewed Certificate', '', 'iis.f.certs', true]] }; }
    if (key === 'ssl') return { desc: 'This page lets you modify the SSL settings for the content of a website or application.', html: (st && !st.bind.some(b => b[0] === 'https') ? '<div class="iis-alert">This site does not have a secure binding (HTTPS) and cannot accept SSL connections.</div>' : '') + `<div class="frm iis-form"><label class="ck" data-x="iis.ssl.require"><input type="checkbox" id="iis-sslreq" ${g.ssl.require ? 'checked' : ''}><span>Require SSL</span></label><fieldset data-x="iis.ssl.client"><legend>Client certificates:</legend>${['ignore', 'accept', 'require'].map(x => `<label class="ck"><input type="radio" name="iis-sslc" value="${x}" ${g.ssl.client === x ? 'checked' : ''}><span>${x[0].toUpperCase() + x.slice(1)}</span></label>`).join('')}</fieldset></div>`, acts: [['Apply', 'ssl-apply', 'iis.a.apply'], ['Cancel', 'refresh', 'iis.a.apply']] };
    if (key === 'comp') return { desc: 'Use this feature to configure settings for compression of responses. This can improve the perceived performance of a website greatly.', html: `<div class="frm iis-form"><label class="ck"><input type="checkbox" disabled ${g.comp.dyn ? 'checked' : ''}><span>Enable dynamic content compression</span></label><label class="ck" data-x="iis.f.comp"><input type="checkbox" id="iis-compstat" ${g.comp.stat ? 'checked' : ''}><span>Enable static content compression</span></label>${W.sel === 'srv' ? '<fieldset><legend>Static Compression</legend><label class="ck"><input type="checkbox" checked disabled><span>Only compress files larger than (in bytes): 2700</span></label><label>Cache directory:<input type="text" value="%SystemDrive%\\inetpub\\temp\\IIS Temporary Compressed Files" disabled></label></fieldset>' : ''}</div><div class="iis-alert info">The dynamic content compression module is not installed.</div>`, acts: [['Apply', 'comp-apply', 'iis.a.apply'], ['Cancel', 'refresh', 'iis.a.apply']] };
    if (key === 'workers') { const run = w3(c) && wasUp(c) ? i.pools.filter(p => p.state === 'Started' && i.sites.some(s => s.pool === p.name && s.state === 'Started')) : []; return { desc: 'Use this feature to view information about the worker processes for application pools, and to see the requests that are running inside them.', html: itbl([['Application Pool Name', 'iis.col.name'], ['Process ID', 'iis.f.workers'], ['State', 'iis.col.status'], ['CPU %', 'iis.f.workers'], ['Private Bytes (KB)', 'iis.f.workers'], ['Virtual Bytes (KB)', 'iis.f.workers']], run.map(p => irow('', 'iis.f.workers', [h(p.name), 2000 + hash(p.name) % 6000, 'Running', hash(p.name) % 3, (38000 + hash(p.name) % 90000).toLocaleString(), (2100000 + hash(p.name) % 400000).toLocaleString()])), 'No worker processes are running. A w3wp.exe process starts when the first request arrives for a started site whose application pool is started.'), acts: [['View Current Requests', '', 'iis.f.workers', true]] }; }
    return { desc: 'Use this feature to edit any section, attribute, element or collection in the configuration files (applicationHost.config, web.config).', html: '<div class="iis-alert info">The Configuration Editor is not simulated. Everything it could change here is reachable through the feature pages.</div>', acts: [['Search Configuration…', '', 'iis.f.cfgedit', true], ['Generate Script', '', 'iis.f.cfgedit', true]] };
  }
  function iisCenter(c, i) {
    const st = curSite(i), svcDown = !w3(c);
    const stopped = svcDown ? '<div class="iis-alert" data-x="iis.a.srv.start">The World Wide Web Publishing Service (W3SVC) is stopped on this server. No site answers until it is started (server node › Manage Server › Start).</div>' : '';
    const title = (icon, text) => `<div class="iis-title" data-x="iis.center">${icon}<h3>${h(text)}</h3></div>`;
    if (W.sel === 'start') return title(S.app('iis', 32), IISM) + `<div class="iis-start" data-x="iis.start"><p class="iis-product">Internet Information Services 10<br><span>Application Server Manager</span></p><div class="iis-cols"><div><h5>Recent connections</h5><a data-act="nav" data-id="srv">${I.server} ${h(c.name)}</a></div><div><h5>Connection tasks</h5><a data-act="nav" data-id="srv">Connect to localhost</a><a class="off">Connect to a server…</a><a class="off">Connect to a site…</a><a class="off">Connect to an application…</a></div><div><h5>Online resources</h5><a class="off">IIS News and Information</a><a class="off">IIS Downloads</a><a class="off">IIS Forums</a></div></div></div>`;
    if (W.page) { const P = featPage(c, i, W.page); return title(S.fi('file', 28), featName(W.page)) + `<p class="iis-desc">${P.desc}</p>` + P.html; }
    if (W.sel === 'pools') return title(S.fi('copy', 28), 'Application Pools') + `<p class="iis-desc">This page lets you view and manage the list of application pools on the server. Application pools are associated with worker processes, contain one or more applications, and provide isolation among different applications.</p>` + stopped +
      itbl([['Name', 'iis.col.name'], ['Status', 'iis.col.status'], ['.NET CLR Version', 'iis.col.clr'], ['Managed Pipeline Mode', 'iis.col.pipeline'], ['Identity', 'iis.col.identity'], ['Applications', 'iis.col.apps']], i.pools.map(p => irow('p:' + p.name, p.state === 'Started' ? 'iis.pool.row' : 'iis.pool.stopped', [dot(p.state === 'Started') + h(p.name), p.state, h(p.clr), h(p.mode), h(p.identity), i.sites.filter(s => s.pool === p.name).length], p.state === 'Started' ? '' : 'bad')));
    if (W.sel === 'sites') return title(S.fi('globe', 28), 'Sites') + stopped + itbl([['Name', 'iis.col.name'], ['ID', 'iis.col.id'], ['Status', 'iis.col.status'], ['Binding', 'iis.col.binding'], ['Path', 'iis.col.path']], i.sites.map(s => irow('s:' + s.name, s.state === 'Started' ? 'iis.site.row' : 'iis.site.stopped', [dot(s.state === 'Started') + h(s.name), s.id, `${s.state} (${s.bind[0] ? s.bind[0][0] : 'http'})`, h(s.bind.map(bstr).join(', ')), h(s.path)], s.state === 'Started' ? '' : 'bad')));
    const head = title(W.sel === 'srv' ? I.server : S.fi('globe', 28), (st ? st.name : c.name) + ' Home') + (W.sel === 'srv' ? stopped : st && st.state !== 'Started' ? '<div class="iis-alert" data-x="iis.site.stopped">This site is stopped. Use Manage Website › Start in the Actions pane.</div>' : stopped);
    if (W.view === 'content') return head + itbl([['Name', 'iis.col.name'], ['Type', 'iis.col.entry'], ['Size', 'iis.view.content']], st ? filesOf(st).map(f => irow('', 'iis.view.content', [(f[1] === 'File Folder' ? S.ic('folder') : S.fi('file', 14)) + ' ' + f[0], f[1], f[2]])) : i.sites.map(s => irow('', 'iis.view.content', [S.fi('globe', 14) + ' ' + h(s.name), 'Site', ''])), 'This folder is empty.');
    const isSrv = W.sel === 'srv';
    return head + `<div class="iis-filter"><span>Filter:</span><input type="text" disabled><span>▾ Go</span><span>Show All</span><span>| Group by: Area ▾</span></div><div class="iis-feats" data-scroll="iisfeats">` + FEATS.map(g => `<div class="iis-group" data-x="iis.group.${g[0]}"><h5>${g[1]}</h5><div class="iis-tiles">${g[2].filter(f => !f[3] || (f[3] === 'srv') === isSrv).map(f => f[0] ? `<button class="iis-feat ${W.pick === 'f:' + f[0] ? 'sel' : ''}" data-feat="${f[0]}" data-x="iis.f.${f[0]}">${S.fi(f[2], 26)}<span>${f[1]}</span></button>` : `<button class="iis-feat off" data-x="${g[0] === 'aspnet' ? 'iis.f.aspnet' : 'iis.f.mgmt'}">${S.fi(f[2], 26)}<span>${f[1]}</span></button>`).join('')}</div></div>`).join('') + '</div>';
  }
  function iisActions(c, i) {
    const a = (label, act, x, off, id) => `<a class="${off ? 'off' : ''}" ${off || !act ? '' : `data-act="${act}"${id != null ? ` data-id="${h(id)}"` : ''}`} data-x="${x}">${label}</a>`;
    const sec = (title, links) => `<div class="iis-asec">${title ? `<h5>${title}</h5>` : ''}${links.join('')}</div>`;
    const st = curSite(i), p = curPool(i), run = w3(c);
    const siteLinks = s => sec('Edit Site', [a('Bindings…', 'bindings', 'iis.a.bindings'), a('Basic Settings…', 'basic', 'iis.a.basic'), a('View Applications', 'view-apps', 'iis.a.viewapps'), a('View Virtual Directories', '', 'iis.a.viewapps', true)]) +
      sec('Manage Website', [a('Restart', 'site-restart', 'iis.a.site.restart'), a('Start', 'site-start', 'iis.a.site.start', s.state === 'Started'), a('Stop', 'site-stop', 'iis.a.site.stop', s.state !== 'Started')]) +
      sec('Browse Website', s.bind.map((b, n) => a('Browse ' + h(bstr(b)), 'browse', 'iis.a.browse', false, n)).concat(a('Advanced Settings…', 'advanced', 'iis.a.advanced'))) + sec('Configure', [a('Limits…', '', 'iis.a.advanced', true)]);
    let out = '';
    if (W.sel === 'start') out = sec('', [a('Connect to localhost', 'nav', 'iis.conn.server', false, 'srv')]);
    else if (W.page) { const P = featPage(c, i, W.page); out = sec('', P.acts.map(x => a(x[0], x[1] ? 'pg' : '', x[2], x[3], x[1]))) + sec('', [a('Back to ' + h(st ? st.name : c.name) + ' Home', 'home', 'iis.a.back')]); }
    else if (W.sel === 'srv') out = (W.pick && W.pick.startsWith('f:') ? sec('', [a('Open Feature', 'feat-open', 'iis.a.openfeature')]) : '') + sec('Manage Server', [a('Restart', 'srv-restart', 'iis.a.srv.restart'), a('Start', 'srv-start', 'iis.a.srv.start', run), a('Stop', 'srv-stop', 'iis.a.srv.stop', !run)]) + sec('', [a('View Application Pools', 'nav', 'iis.a.viewpools', false, 'pools'), a('View Sites', 'nav', 'iis.a.viewsites', false, 'sites'), a('Change .NET Framework Version', '', 'iis.col.clr', true), a('Get New Web Platform Components', '', 'iis.actions', true)]);
    else if (W.sel === 'pools') out = sec('', [a('Add Application Pool…', 'add-pool', 'iis.a.addpool'), a('Set Application Pool Defaults…', '', 'iis.a.addpool', true)]) + (p ? sec('Application Pool Tasks', [a('Start', 'pool-start', 'iis.a.pool.start', p.state === 'Started'), a('Stop', 'pool-stop', 'iis.a.pool.stop', p.state !== 'Started'), a('Recycle…', 'pool-recycle', 'iis.a.pool.recycle', p.state !== 'Started')]) + sec('Edit Application Pool', [a('Basic Settings…', 'pool-basic', 'iis.a.poolbasic'), a('Recycling…', '', 'iis.pool.recycle', true), a('Advanced Settings…', 'pool-adv', 'iis.a.pooladvanced'), a('Rename', '', 'iis.a.poolbasic', true)]) + sec('', [a('Remove', 'remove-pool', 'iis.a.removepool'), a('View Applications', 'pool-apps', 'iis.a.viewapps')]) : '');
    else if (W.sel === 'sites') out = sec('', [a('Add Website…', 'add-site', 'iis.a.addsite'), a('Set Website Defaults…', '', 'iis.a.addsite', true)]) + (st ? siteLinks(st) + sec('', [a('Remove', 'remove-site', 'iis.a.removesite'), a('Rename', '', 'iis.a.removesite', true)]) : '');
    else if (st) out = (W.pick && W.pick.startsWith('f:') ? sec('', [a('Open Feature', 'feat-open', 'iis.a.openfeature')]) : '') + sec('', [a('Explore', '', 'iis.col.path', true), a('Edit Permissions…', '', 'iis.col.path', true)]) + siteLinks(st);
    return `<div class="iis-ahead" data-x="iis.actions">Actions</div>${out}<div class="iis-asec"><a data-act="help" data-x="iis.window">${S.fi('info', 13)} Help</a></div>`;
  }
  function iisTree(c, i) {
    const n = (id, d, icon, label, x, kidsToo) => `<div class="tn ${W.sel === id ? 'sel' : ''}" style="padding-left:${6 + d * 16}px" data-act="nav" data-id="${h(id)}" data-x="${x}"><span class="tw ${W.open[id] ? 'open' : ''}" ${kidsToo ? `data-act="tog" data-id="${h(id)}"` : ''}>${kidsToo ? (W.open[id] ? '◢' : '▷') : ''}</span><span class="ti">${icon}</span>${h(label)}</div>`;
    return n('start', 0, S.app('iis', 16), 'Start Page', 'iis.conn.start') + (!i ? '' : n('srv', 0, w3(c) ? I.serverUp : I.serverDown, `${c.name} (${S.NETBIOS}\\${(S.obj(S.ME) || { sam: 'administrator' }).sam})`, 'iis.conn.server', true) + (!W.open.srv ? '' : n('pools', 1, S.fi('copy', 14), 'Application Pools', 'iis.conn.pools') + n('sites', 1, S.ic('folder'), 'Sites', 'iis.conn.sites', true) + (!W.open.sites ? '' : i.sites.map(s => n('site:' + s.name, 2, S.fi(s.state === 'Started' ? 'globe' : 'stop', 14), s.name, s.state === 'Started' ? 'iis.conn.site' : 'iis.site.stopped')).join(''))));
  }
  S.views.iis = {
    render(root) {
      const c = S.host('iis'), has = S.srvHas(c, 'Web-Server'), i = has ? iisOf(c) : null;
      if (!has || (W.sel.startsWith('site:') && !curSite(i))) { W.sel = has && W.sel.startsWith('site:') ? 'sites' : 'start'; W.page = null; W.pick = null; }
      const crumb = W.sel === 'start' ? ['Start Page'] : [c.name].concat(W.sel === 'pools' ? ['Application Pools'] : W.sel === 'sites' ? ['Sites'] : W.sel.startsWith('site:') ? ['Sites', W.sel.slice(5)] : []);
      root.innerHTML = S.frame.win({
        icon: S.app('iis', 16), title: IISM, x: 'iis.window', cls: 'iis-w', body: S.remoteBar('iis') + `<div class="iis">
          <div class="iis-addr" data-x="iis.addr"><button data-act="home" title="Back" ${W.page ? '' : 'disabled'}>${S.fi('back', 15)}</button><span class="iis-crumb">${S.app('iis', 16)} ${crumb.map(h).join(' <i>▸</i> ')} <i>▸</i></span></div>
          <div class="mmc-menu iis-menu"><button data-act="m-file" data-x="iis.menu">File</button><button data-act="m-view" data-x="iis.menu">View</button><button data-act="m-help" data-x="iis.menu">Help</button></div>
          <div class="iis-main"><div class="iis-conn"><div class="iis-chead" data-x="iis.conn">Connections</div><div class="iis-tree" data-scroll="iistree">${iisTree(c, i)}</div></div>
            <div class="iis-center">${has ? iisCenter(c, i) : `<div class="iis-title">${S.app('iis', 32)}<h3>${IISM}</h3></div><div class="iis-none" data-x="iis.notinstalled"><h4>The Web Server (IIS) role is not installed on ${h(c.name)}.</h4><p>IIS Manager manages the web server of the computer it runs on. ${c.id === S.MYPC ? 'Your PC is not a web server.' : 'This server does not host any websites.'} Brightwave's intranet runs on <b>BW-WEB01</b>.</p><p>Sign in to BW-WEB01 with <b>Remote Desktop</b>, then open <i>Server Manager › Tools › Internet Information Services (IIS) Manager</i> there.</p><div class="btnrow"><button class="btn primary" data-act="rdp" data-x="iis.notinstalled">Open Remote Desktop Connection</button></div></div>`}
              ${has && W.sel !== 'start' && !W.page && (W.sel === 'srv' || W.sel.startsWith('site:')) ? `<div class="iis-views"><button class="${W.view === 'features' ? 'on' : ''}" data-act="view" data-id="features" data-x="iis.view.features">Features View</button><button class="${W.view === 'content' ? 'on' : ''}" data-act="view" data-id="content" data-x="iis.view.content">Content View</button></div>` : ''}</div>
            <div class="iis-actions" data-scroll="iisactions">${has ? iisActions(c, i) : '<div class="iis-ahead" data-x="iis.actions">Actions</div>'}</div></div>
          <div class="mmc-status iis-status"><span>${has ? 'Configuration: \'localhost\' applicationHost.config' : 'Ready'}</span></div></div>` });
      const repaint = () => { const el = S.$('.iis-actions', root); if (el && has) el.innerHTML = iisActions(c, i); };
      root.onclick = e => {
        const a = e.target.closest('[data-act]'); if (a) return iisAct(a.dataset.act, a.dataset.id, e, a);
        const f = e.target.closest('.iis-feat[data-feat]'), r = e.target.closest('.iis-list tr[data-id]');
        if (f) { W.pick = 'f:' + f.dataset.feat; S.$$('.iis-feat.sel', root).forEach(x => x.classList.remove('sel')); f.classList.add('sel'); repaint(); }
        else if (r) { W.pick = r.dataset.id; S.$$('.iis-list tr.sel', root).forEach(x => x.classList.remove('sel')); r.classList.add('sel'); repaint(); }
      };
      root.ondblclick = e => {
        const f = e.target.closest('.iis-feat[data-feat]'), r = e.target.closest('.iis-list tr[data-id]');
        if (f) { W.page = f.dataset.feat; W.pick = null; S.render('iis'); }
        else if (r && r.dataset.id.startsWith('s:')) iisAct('nav', 'site:' + r.dataset.id.slice(2));
        else if (r && r.dataset.id.startsWith('p:')) iisAct('pool-basic');
        else if (r && r.dataset.id.startsWith('cert:')) iisAct('pg', 'cert-view');
      };
      root.oncontextmenu = e => {
        e.stopPropagation();
        const r = e.target.closest('.iis-list tr[data-id]'), tn = e.target.closest('.iis-tree .tn[data-id]'), it = (label, act, x, off, id) => ({ label, x, disabled: !!off, onClick: () => iisAct(act, id) });
        if (r) { W.pick = r.dataset.id; S.$$('.iis-list tr.sel', root).forEach(x => x.classList.remove('sel')); r.classList.add('sel'); repaint(); }
        const st = has && (r ? curSite(i) : tn && tn.dataset.id.startsWith('site:') ? i.sites.find(s => s.name === tn.dataset.id.slice(5)) : null), p = has && r && curPool(i);
        if (tn && tn.dataset.id !== W.sel) { W.sel = tn.dataset.id; W.page = null; W.pick = null; S.render('iis'); }
        if (st) S.ctx(e, [it('Explore', '', 'iis.col.path', true), it('Edit Permissions…', '', 'iis.col.path', true), { sep: 1 }, it('Add Application…', '', 'iis.a.viewapps', true), it('Add Virtual Directory…', '', 'iis.a.viewapps', true), { sep: 1 }, it('Edit Bindings…', 'bindings', 'iis.a.bindings'), { label: 'Manage Website', x: 'iis.a.site.start', sub: [it('Restart', 'site-restart', 'iis.a.site.restart'), it('Start', 'site-start', 'iis.a.site.start', st.state === 'Started'), it('Stop', 'site-stop', 'iis.a.site.stop', st.state !== 'Started'), { sep: 1 }, it('Browse', 'browse', 'iis.a.browse', false, 0), it('Advanced Settings…', 'advanced', 'iis.a.advanced')] }, { sep: 1 }, it('Remove', 'remove-site', 'iis.a.removesite'), it('Rename', '', 'iis.a.removesite', true)]);
        else if (p) S.ctx(e, [it('Add Application Pool…', 'add-pool', 'iis.a.addpool'), { sep: 1 }, it('Start', 'pool-start', 'iis.a.pool.start', p.state === 'Started'), it('Stop', 'pool-stop', 'iis.a.pool.stop', p.state !== 'Started'), it('Recycle…', 'pool-recycle', 'iis.a.pool.recycle', p.state !== 'Started'), { sep: 1 }, it('Basic Settings…', 'pool-basic', 'iis.a.poolbasic'), it('Advanced Settings…', 'pool-adv', 'iis.a.pooladvanced'), { sep: 1 }, it('Remove', 'remove-pool', 'iis.a.removepool'), it('View Applications', 'pool-apps', 'iis.a.viewapps')]);
        else if (tn && tn.dataset.id === 'srv') S.ctx(e, [it('Refresh', 'refresh', 'iis.conn.server'), { sep: 1 }, it('Add Website…', 'add-site', 'iis.a.addsite'), { sep: 1 }, it('Start', 'srv-start', 'iis.a.srv.start', w3(c)), it('Stop', 'srv-stop', 'iis.a.srv.stop', !w3(c)), { sep: 1 }, it('Rename', '', 'iis.conn.server', true)]);
        else if (tn && tn.dataset.id === 'sites') S.ctx(e, [it('Add Website…', 'add-site', 'iis.a.addsite'), it('Set Website Defaults…', '', 'iis.a.addsite', true), { sep: 1 }, it('Refresh', 'refresh', 'iis.conn.sites')]);
        else if (tn && tn.dataset.id === 'pools') S.ctx(e, [it('Add Application Pool…', 'add-pool', 'iis.a.addpool'), it('Set Application Pool Defaults…', '', 'iis.a.addpool', true), { sep: 1 }, it('Refresh', 'refresh', 'iis.conn.pools')]);
      };
    },
    closed() { W.sel = 'start'; W.page = null; W.pick = null; W.view = 'features'; }
  };
  const W3STOPPED = 'The World Wide Web Publishing Service (W3SVC) is stopped. Websites cannot be started unless the World Wide Web Publishing Service (W3SVC) is running.';
  function iisAct(name, id, e, el) {
    const c = S.host('iis'); if (name === 'rdp') return S.go('mstsc');
    if (name === 'm-file') return S.ctx(e, [{ label: 'Connect to a Server…', disabled: true }, { label: 'Connect to a Site…', disabled: true }, { label: 'Save Connections', disabled: true }, { sep: 1 }, { label: 'Exit', onClick: () => S.closeWin('iis') }], el);
    if (name === 'm-view') return S.ctx(e, [{ label: 'Back', disabled: !W.page, onClick: () => iisAct('home') }, { label: 'Refresh', onClick: () => S.render('iis') }, { sep: 1 }, { label: 'Group By', disabled: true }, { label: 'Sort By', disabled: true }, { label: 'View', disabled: true }], el);
    if (name === 'm-help' || name === 'help') return S.explain('iis.window', true);
    if (!S.srvHas(c, 'Web-Server')) return;
    const i = iisOf(c), st = curSite(i), p = curPool(i), err = msg => { if (msg) stopBox(IISM, h(msg)); return !msg; };
    if (name === 'nav') { if (id === 'srv' && W.sel === 'start') W.open.srv = 1; W.sel = id; W.page = null; W.pick = null; }
    else if (name === 'tog') { W.open[id] = !W.open[id]; if (e) e.stopPropagation(); }
    else if (name === 'home') { W.page = null; W.pick = null; }
    else if (name === 'view') W.view = id;
    else if (name === 'refresh') { /* just draw again */ }
    else if (name === 'feat-open') { if (W.pick && W.pick.startsWith('f:')) { W.page = W.pick.slice(2); W.pick = null; } }
    else if (name === 'pg') return pageAct(c, i, id);
    else if (name === 'srv-start' || name === 'srv-stop' || name === 'srv-restart') {
      const on = name !== 'srv-stop';
      if (name === 'srv-restart') S.svc.set(c, 'WAS', { state: 'Running' });
      S.svc.set(c, 'W3SVC', { state: on ? 'Running' : '' });
      S.did(`${name === 'srv-restart' ? 'Restarted' : on ? 'Started' : 'Stopped'} the web server on ${c.name}`, name === 'srv-stop' ? '<p>The <b>World Wide Web Publishing Service</b> (W3SVC) is stopped. Every site on this server now refuses connections — the intranet is down for the whole company until you start it again.</p>' : `<p>${name === 'srv-restart' ? 'IIS stopped and started its services (the same as <code>iisreset</code>): every worker process was thrown away, and everyone using the intranet lost what they were doing in that second.' : 'The <b>World Wide Web Publishing Service</b> (W3SVC) is running again, so the started sites answer.'}</p><p>Restarting IIS fixes a hung site, but it is a sledgehammer. If one site misbehaves, <b>recycle its application pool</b> instead — the other sites never notice.</p><p>Note: starting the server does not start an application pool that stopped itself. Check Application Pools.</p>`);
      return S.commit();
    }
    else if (name === 'add-site') return addSite(c, i);
    else if (name === 'add-pool') return addPool(c, i);
    else if (name === 'bindings') return st && siteBindings(c, i, st);
    else if (name === 'basic') return st && siteBasic(c, i, st);
    else if (name === 'advanced') return st && siteAdvanced(c, i, st);
    else if (name === 'view-apps') return st && S.modal({ title: 'Applications — ' + st.name, width: 560, body: `<div class="iis-list" data-x="iis.a.viewapps"><table><thead><tr><th>Path</th><th>Application Pool</th><th>Physical Path</th><th>Site</th></tr></thead><tbody><tr><td>/</td><td>${h(st.pool)}</td><td>${h(st.path)}</td><td>${h(st.name)}</td></tr></tbody></table></div><p class="note">Every site has at least one application, the root "/". A site can hold more (for example /helpdesk), each in its own application pool.</p>`, buttons: [{ label: 'Close', primary: true }] });
    else if (name === 'site-start') { if (!st) return; if (!w3(c)) return stopBox(IISM, W3STOPPED); return err(S.srvAct.siteState(c, st.name, true)); }
    else if (name === 'site-stop') return st && err(S.srvAct.siteState(c, st.name, false));
    else if (name === 'site-restart') { if (!st) return; if (!w3(c)) return stopBox(IISM, W3STOPPED); if (st.state === 'Started') S.srvAct.siteState(c, st.name, false); return err(S.srvAct.siteState(c, st.name, true)); }
    else if (name === 'browse') return st && browse(c, i, st, st.bind[+id || 0]);
    else if (name === 'remove-site') {
      if (!st) return;
      if (st.name === 'Intranet' && c.id === 'c-web01') return warnBox(IISM, 'The simulator keeps the <b>Intranet</b> site: tickets and the health checks look for it. In real life removing a site deletes only its configuration (bindings, settings) — the files in ' + h(st.path) + ' stay on the disk.');
      return S.confirm('Confirm Remove', 'Are you sure that you want to remove the selected site?', () => { i.sites = i.sites.filter(s => s !== st); delete i.cfg['site:' + st.name]; W.sel = 'sites'; W.pick = null; S.did(`Removed the site "${st.name}" from ${c.name}`, '<p>Its bindings and settings are gone from applicationHost.config. The content folder and the application pool are <b>not</b> deleted — clean those up separately if nothing else uses them.</p>'); S.commit(); });
    }
    else if (name === 'pool-start') { if (!p) return; if (!wasUp(c)) return stopBox(IISM, 'The Windows Process Activation Service (WAS) is stopped. Application pools cannot be started unless the Windows Process Activation Service (WAS) is running.'); return err(S.srvAct.poolState(c, p.name, true)); }
    else if (name === 'pool-stop') return p && err(S.srvAct.poolState(c, p.name, false));
    else if (name === 'pool-recycle') { if (!p) return; S.did(`Recycled the application pool "${p.name}" on ${c.name}`, '<p>IIS started a fresh worker process (w3wp.exe) for the pool and let the old one finish its current requests before closing it. Nobody sees an error, but anything the application kept in memory — sessions, caches — is gone, so some people have to sign in to the site again.</p><p>Recycling is the gentle fix for "the intranet is slow / shows stale data / leaks memory". It affects one pool; <code>iisreset</code> affects every site.</p>'); return S.commit(); }
    else if (name === 'pool-basic') return p && poolBasic(c, i, p);
    else if (name === 'pool-adv') return p && poolAdvanced(c, i, p);
    else if (name === 'pool-apps') return p && S.modal({ title: 'Applications — ' + p.name, width: 560, body: `<div class="iis-list" data-x="iis.a.viewapps"><table><thead><tr><th>Path</th><th>Site</th><th>Physical Path</th></tr></thead><tbody>${i.sites.filter(s => s.pool === p.name).map(s => `<tr><td>/</td><td>${h(s.name)}</td><td>${h(s.path)}</td></tr>`).join('') || '<tr class="empty"><td colspan="3">No applications use this pool.</td></tr>'}</tbody></table></div>`, buttons: [{ label: 'Close', primary: true }] });
    else if (name === 'remove-pool') {
      if (!p) return; const n = i.sites.filter(s => s.pool === p.name).length;
      if (n) return stopBox(IISM, `This application pool cannot be deleted because it contains ${n} application${n === 1 ? '' : 's'}.<br><br><span class="note">Move the site to another pool first (site › Basic Settings… › Select…).</span>`);
      return S.confirm('Confirm Remove', 'Are you sure that you want to remove the selected application pool?', () => { i.pools = i.pools.filter(x => x !== p); W.pick = null; S.did(`Removed the application pool "${p.name}"`, '<p>An unused pool costs nothing while idle, but removing leftovers keeps the list readable.</p>'); S.commit(); });
    }
    S.render('iis');
  }
  // The buttons of the feature pages.
  function pageAct(c, i, act) {
    const g = cfgOf(i, scopeName()), pk = W.pick || '', n = +pk.split(':')[1], where = W.sel === 'srv' ? 'the server ' + c.name : 'the site "' + W.sel.slice(5) + '"';
    const ask = (title, fields, onOk) => { const m = S.modal({ title, width: 420, body: `<div class="frm">${fields.map(f => `<label data-x="${f[2]}">${f[0]}<input type="${f[3] || 'text'}" id="q-${f[1]}" value="${h(f[4] || '')}" autocomplete="off"></label>`).join('')}</div>`, buttons: [{ label: 'OK', primary: true, onClick: () => { const v = {}; fields.forEach(f => { v[f[1]] = m.$('#q-' + f[1]).value.trim(); }); return onOk(v); } }, { label: 'Cancel' }] }); return m; };
    const done = (title, html) => { S.did(title, html); S.commit(); };
    if (act === 'auth-toggle') {
      const k = pk.slice(5), on = !g.auth[k]; g.auth[k] = on; if (!on) delete g.auth[k];
      const what = { anon: ['Anonymous Authentication', 'Nobody has to sign in: IIS reads the files as its own built-in account (IUSR). Right for a public website; on an intranet it means the site cannot tell who you are.'], windows: ['Windows Authentication', 'The browser signs in silently with the user\'s domain logon (Kerberos, falling back to NTLM). Staff are recognised without typing anything — <b>as long as Anonymous is disabled</b>, because IIS always tries Anonymous first.'], basic: ['Basic Authentication', 'The browser asks for a user name and password and sends them almost in plain text. Only acceptable over HTTPS.'], digest: ['Digest Authentication', 'An older challenge-response method that needs a domain controller. Rarely used now.'], forms: ['Forms Authentication', 'The application shows its own sign-in page and remembers you with a cookie.'], imp: ['ASP.NET Impersonation', 'Makes the application run each request as the signed-in user instead of as the application pool identity.'] }[k];
      return done(`${on ? 'Enabled' : 'Disabled'} ${what[0]} on ${where}`, `<p>${what[1]}</p>${!g.auth.anon && !g.auth.windows && !g.auth.basic && !g.auth.digest && !g.auth.forms ? '<p><gl-i class=warn></gl-i> Every authentication method is now disabled. Each request is refused with <b>HTTP 401.2 Unauthorized</b>.</p>' : ''}`);
    }
    if (act === 'doc-add') return ask('Add Default Document', [['Name:', 'name', 'iis.docs.row']], v => { if (!v.name) return false; if (g.docs.some(x => x.toLowerCase() === v.name.toLowerCase())) return stopBox('Add Default Document', `The file '${h(v.name)}' already exists in the list.`); g.docs.unshift(v.name); done(`Added the default document ${v.name} on ${where}`, '<p>When someone asks for a folder (https://intranet/ and nothing more), IIS looks for these file names <b>from the top down</b> and serves the first one it finds. A new entry goes to the top of the list.</p>'); });
    if (act === 'doc-remove') { const name = g.docs[n]; g.docs.splice(n, 1); W.pick = null; return done(`Removed the default document ${name} on ${where}`, '<p>If no file in the list exists in the site\'s folder, a request for "/" ends in <b>HTTP 403.14 — Forbidden</b> ("The Web server is configured to not list the contents of this directory"). That error nearly always means: wrong default document, or the files were deployed to the wrong folder.</p>'); }
    if (act === 'doc-up' || act === 'doc-down') { const to = n + (act === 'doc-up' ? -1 : 1); g.docs.splice(to, 0, g.docs.splice(n, 1)[0]); W.pick = 'doc:' + to; S.save(); return S.render('iis'); }
    if (act === 'doc-toggle') { g.docsOn = !g.docsOn; return done(`${g.docsOn ? 'Enabled' : 'Disabled'} default documents on ${where}`, g.docsOn ? '<p>A request for a folder is answered with the first matching file from the list again.</p>' : '<p>A request for "/" no longer finds a page: people must type the full file name, or they get <b>HTTP 403.14</b>.</p>'); }
    if (act === 'dir-toggle') { g.dirBrowse = !g.dirBrowse; return done(`${g.dirBrowse ? 'Enabled' : 'Disabled'} directory browsing on ${where}`, g.dirBrowse ? '<p><gl-i class=warn></gl-i> When a folder has no default document, IIS now shows a <b>list of every file in it</b>. Handy on a download server; on anything else it shows visitors files they were never meant to find. Leave it off unless there is a reason.</p>' : '<p>Folders without a default document answer with HTTP 403.14 instead of a file list. This is the safe default.</p>'); }
    if (act === 'err-settings') { const m = S.modal({ title: 'Edit Error Pages Settings', width: 440, body: `<div class="frm"><p data-x="iis.f.errors">When the server encounters an error, return:</p>${[['custom', 'Custom error pages'], ['detailed', 'Detailed errors'], ['local', 'Detailed errors for local requests and custom error pages for remote requests']].map(o => `<label class="ck"><input type="radio" name="em" value="${o[0]}" ${g.errors === o[0] ? 'checked' : ''}><span>${o[1]}</span></label>`).join('')}</div>`, buttons: [{ label: 'OK', primary: true, onClick: () => { const v = m.$('input[name=em]:checked').value; if (v === g.errors) return; g.errors = v; done(`Changed the error page mode on ${where}`, v === 'detailed' ? '<p><gl-i class=warn></gl-i> <b>Detailed errors</b> show everyone the failing module, the physical path and the configuration line. Wonderful for troubleshooting, a gift to an attacker. Switch it back when you have found the fault.</p>' : v === 'local' ? '<p>The default and the sensible one: a browser <b>on the server itself</b> gets the detailed error (which is why you reproduce website errors from the server\'s own browser), everyone else gets a plain page.</p>' : '<p>Everyone, including you on the server, now gets the short friendly page. Safe, but you will have to read the logs to troubleshoot.</p>'); } }, { label: 'Cancel' }] }); return m; }
    if (act === 'hdr-add') return ask('Add Custom HTTP Response Header', [['Name:', 'name', 'iis.f.headers'], ['Value:', 'value', 'iis.f.headers']], v => { if (!v.name) return false; if (!/^[A-Za-z0-9-]+$/.test(v.name)) return stopBox(IISM, 'The header name contains characters that are not allowed.'); if (g.headers.some(x => x[0].toLowerCase() === v.name.toLowerCase())) return stopBox(IISM, 'Cannot add duplicate collection entry of type \'add\' with unique key attribute \'name\' set to \'' + h(v.name) + '\'.'); g.headers.push([v.name, v.value]); done(`Added the response header ${v.name} on ${where}`, '<p>IIS adds this line to every response. It is how security headers are switched on without touching the application — for example <code>X-Frame-Options: SAMEORIGIN</code> or <code>Strict-Transport-Security</code>.</p>'); });
    if (act === 'hdr-remove') { const r = g.headers[n]; g.headers.splice(n, 1); W.pick = null; return done(`Removed the response header ${r[0]} on ${where}`, r[0] === 'X-Powered-By' ? '<p>Good hardening: <code>X-Powered-By: ASP.NET</code> tells every visitor what the site is built with, and nothing needs it.</p>' : '<p>The header is no longer sent.</p>'); }
    if (act === 'log-apply') { g.log.format = S.$('#iis-logfmt').value; g.log.dir = S.$('#iis-logdir').value.trim() || g.log.dir; g.log.roll = S.$('#iis-logroll').value; return done(`Changed the logging settings on ${where}`, `<p>IIS writes one line per request to <code>${h(g.log.dir)}\\W3SVC&lt;site id&gt;\\</code>, a new file ${g.log.roll.toLowerCase()}. Nothing ever deletes these files: on a busy server the log folder is a classic reason for a <b>full C: drive</b>, so move it to a data disk or schedule a clean-up.</p>`); }
    if (act === 'log-toggle') { g.log.on = !g.log.on; return done(`${g.log.on ? 'Enabled' : 'Disabled'} logging on ${where}`, g.log.on ? '<p>Every request is recorded again.</p>' : '<p><gl-i class=warn></gl-i> Without logs you cannot answer "who called this page, when, and what error did they get?". Disable logging only on a throw-away test site.</p>'); }
    if (act === 'log-view') {
      const st = curSite(i) || i.sites[0], ip = (S.obj(S.MYPC) || { ip: '10.10.20.51' }).ip, t = new Date(), ts = k => new Date(t - k * 60000).toISOString().replace('T', ' ').slice(0, 19), up = S.webState ? S.webState() : 'ok';
      const lines = [[9, 'GET', '/', 200, 0, 31], [9, 'GET', '/Content/site.css', 200, 0, 4], [7, 'GET', '/news', 200, 0, 58], [6, 'POST', '/holiday/request', 302, 0, 120], [5, 'GET', '/reports/q3.pdf', 404, 0, 2], [4, 'GET', '/hr/payroll', 401, 2, 1], [3, 'GET', '/hr/payroll', 403, 14, 1]].concat(up === '503' ? [[1, 'GET', '/', 503, 0, 0]] : [[1, 'GET', '/', 200, 0, 27]]);
      return S.modal({ title: `u_ex${String(t.getFullYear()).slice(2)}${String(t.getMonth() + 1).padStart(2, '0')}${String(t.getDate()).padStart(2, '0')}.log — ${g.log.dir}\\W3SVC${st.id}`, width: 760, body: `<pre class="iis-log" data-x="iis.log.view">#Software: Microsoft Internet Information Services 10.0\n#Version: 1.0\n#Fields: date time s-ip cs-method cs-uri-stem s-port cs-username c-ip sc-status sc-substatus time-taken\n${lines.map(l => `${ts(l[0])} ${c.ip} ${l[1]} ${l[2]} 443 ${l[3] === 401 ? '-' : S.NETBIOS + '\\' + (S.obj(S.ME) || { sam: 'user' }).sam} ${ip} ${l[3]} ${l[4]} ${l[5]}`).join('\n')}</pre><p class="note">Read the three numbers near the end: <b>sc-status</b> (200 OK · 302 redirect · 401 not signed in · 403 forbidden · 404 not found · 500 application error · 503 application pool stopped), <b>sc-substatus</b> (403.14 = no default document) and <b>time-taken</b> in milliseconds.</p>`, buttons: [{ label: 'Close', primary: true }] });
    }
    if (act === 'mime-add') return ask('Add MIME Type', [['File name extension:', 'ext', 'iis.f.mime'], ['MIME type:', 'type', 'iis.f.mime']], v => { if (!v.ext || !v.type) return false; const ext = (v.ext[0] === '.' ? '' : '.') + v.ext.toLowerCase(); if (!/^\.[a-z0-9]+$/.test(ext) || !/^[\w.+-]+\/[\w.+-]+$/.test(v.type)) return stopBox(IISM, 'Type an extension such as .webp and a MIME type such as image/webp.'); if (g.mime.some(x => x[0] === ext)) return stopBox(IISM, 'Cannot add duplicate collection entry of type \'mimeMap\' with unique key attribute \'fileExtension\' set to \'' + h(ext) + '\'.'); g.mime.push([ext, v.type]); done(`Added the MIME type ${ext} on ${where}`, '<p>IIS only hands out static files whose extension is on this list. A file with an unknown extension gives <b>HTTP 404.3</b> even though it is sitting right there in the folder — the usual explanation for "the new download link does not work".</p>'); });
    if (act === 'mime-remove') { const r = g.mime[n]; g.mime.splice(n, 1); W.pick = null; return done(`Removed the MIME type ${r[0]} on ${where}`, '<p>Files with that extension are answered with HTTP 404.3 again.</p>'); }
    if (act === 'deny-add') return ask('Deny File Name Extension', [['File name extension:', 'ext', 'iis.f.filter']], v => { if (!v.ext) return false; const ext = (v.ext[0] === '.' ? '' : '.') + v.ext.toLowerCase(); if (g.deny.includes(ext)) return stopBox(IISM, 'This file name extension is already in the list.'); g.deny.push(ext); done(`Denied the file extension ${ext} on ${where}`, '<p>Request Filtering refuses such requests before any code runs, with <b>HTTP 404.7</b>. It is the place to block things that should never be downloaded: backups (.bak), databases, source files.</p>'); });
    if (act === 'deny-remove') { const x = g.deny[n]; g.deny.splice(n, 1); W.pick = null; return done(`Removed the deny rule for ${x} on ${where}`, '<p>Requests for that extension are no longer blocked by Request Filtering.</p>'); }
    if (act === 'ssl-apply') {
      const req = S.$('#iis-sslreq').checked, cl = (S.$('input[name=iis-sslc]:checked') || { value: 'ignore' }).value, st = curSite(i);
      g.ssl = { require: req, client: cl };
      return done(`${req ? 'Required' : 'Stopped requiring'} SSL on ${where}`, req ? `<p>Plain <b>http://</b> requests are now refused with <b>HTTP 403.4 — Forbidden</b>. Only https:// works.${st && !st.bind.some(b => b[0] === 'https') ? ' <gl-i class=warn></gl-i> But this site has <b>no https binding</b>, so at the moment nothing works at all — add one under Bindings….' : ''}</p><p>Friendlier than a 403 is a redirect from http to https, which is done with the URL Rewrite module or an HSTS header.</p>` : '<p>The site answers over plain http again. Anything typed into it, passwords included, crosses the network unencrypted.</p>');
    }
    if (act === 'comp-apply') { g.comp.stat = S.$('#iis-compstat').checked; return done(`${g.comp.stat ? 'Enabled' : 'Disabled'} static compression on ${where}`, '<p>Compressing text files (HTML, CSS, JavaScript) makes pages load faster over slow links for very little CPU. There is rarely a reason to switch it off.</p>'); }
    if (act === 'cert-self') return ask('Create Self-Signed Certificate', [['Specify a friendly name for the certificate:', 'name', 'iis.cert.selfsigned']], v => { if (!v.name) return false; if (i.certs.some(k => k.name.toLowerCase() === v.name.toLowerCase())) return stopBox(IISM, 'A certificate with this friendly name already exists.'); i.certs.push({ name: v.name, to: fq(c), issuer: fq(c), exp: new Date(Date.now() + 365 * DAY).toISOString(), self: true, store: 'Personal' }); done(`Created the self-signed certificate "${v.name}" on ${c.name}`, `<p>A <b>self-signed</b> certificate is one the server issued to itself (Issued To and Issued By are both ${h(fq(c))}). It encrypts perfectly well, but no browser trusts it: everyone who opens the site gets the red "Your connection isn't private" page.</p><p>Use it for a test. For a real site, request a certificate from the company CA (trusted by every domain PC) or from a public CA.</p>`); });
    if (act === 'cert-import') {
      const m = S.modal({ title: 'Import Certificate', width: 440, body: `<div class="frm"><label data-x="iis.cert.import">Certificate file (.pfx):<span class="inline"><input type="text" id="ci-file" placeholder="C:\\Certs\\intranet-2027.pfx"><button class="btn" disabled>…</button></span></label><label data-x="iis.cert.import">Password:<input type="password" id="ci-pw" autocomplete="off"></label><label>Select Certificate Store:<select id="ci-store"><option>Personal</option><option>Web Hosting</option></select></label><label class="ck"><input type="checkbox" checked disabled><span>Allow this certificate to be exported</span></label><p class="simtip">Simulation: type any path that ends in .pfx and make up a password.</p></div>`, buttons: [{ label: 'OK', primary: true, onClick: () => {
        const f = m.$('#ci-file').value.trim(), base = f.split(/[\\/]/).pop().replace(/\.pfx$/i, '');
        if (!/\.pfx$/i.test(f) || !base) return stopBox(IISM, 'The system cannot find the file specified.<br><br><span class="note">A certificate together with its private key travels in a <b>.pfx</b> file.</span>');
        if (!m.$('#ci-pw').value) return stopBox(IISM, 'The specified network password is not correct.');
        if (i.certs.some(k => k.name.toLowerCase() === base.toLowerCase())) return stopBox(IISM, 'A certificate with this friendly name already exists.');
        i.certs.push({ name: base, to: 'intranet.' + dom, issuer: 'Brightwave Issuing CA', exp: new Date(Date.now() + 730 * DAY).toISOString(), store: m.$('#ci-store').value });
        done(`Imported the certificate "${base}" on ${c.name}`, '<p>The certificate and its <b>private key</b> are now in the server\'s certificate store. That alone changes nothing for visitors: a site keeps using its old certificate until you pick the new one in its <b>https binding</b> (site › Bindings… › Edit).</p><p>A .pfx contains the private key. Delete the file from the server once it is imported, and never e-mail it.</p>');
      } }, { label: 'Cancel' }] }); return m;
    }
    const k = pk.startsWith('cert:') ? i.certs[n] : null; if (!k) return;
    const used = i.sites.filter(s => s.bind.some(b => bcert(i, b) === k));
    if (act === 'cert-view') { const s0 = certState(k); return S.modal({ title: 'Certificate', width: 420, body: `<div class="frm iis-certview" data-x="iis.cert.view"><div class="ps-big">${S.fi('key', 28)}<b>Certificate Information</b></div><p>${s0 === 'expired' ? '<span class="bad"><gl-i class=warn></gl-i> This certificate has expired or is not yet valid.</span>' : k.self ? '<span class="bad"><gl-i class=warn></gl-i> This CA Root certificate is not trusted. To enable trust, install this certificate in the Trusted Root Certification Authorities store.</span>' : 'This certificate is intended for the following purpose(s):<br>• Ensures the identity of a remote computer'}</p>${ro('Issued to:', certTo(k), 'iis.cert.row')}${ro('Issued by:', k.issuer, 'iis.cert.row')}${ro('Valid from:', new Date(new Date(k.exp) - (k.self ? 365 : 730) * DAY).toLocaleDateString() + '  to  ' + new Date(k.exp).toLocaleDateString(), 'iis.cert.expired')}${ro('Thumbprint:', thumb(k.name + k.issuer), 'iis.cert.row')}<p class="note"><gl-i class=key></gl-i> You have a private key that corresponds to this certificate.${used.length ? '<br>Used by the https binding of: ' + used.map(s => h(s.name)).join(', ') : '<br>No site is using it.'}</p></div>`, buttons: [{ label: 'OK', primary: true }] }); }
    if (act === 'cert-renew') {
      if (k.self) return stopBox(IISM, 'A self-signed certificate cannot be renewed through a certification authority. Create a new self-signed certificate and select it in the site\'s https binding.');
      let stepN = 0;
      const m = S.modal({ title: 'Renew an Existing Certificate', width: 470, body: '', buttons: [{ label: 'Next', primary: true, onClick: () => { if (stepN === 0) { if (m.$('input[name=rn]:checked').value !== 'renew') return stopBox(IISM, 'The request-file route (create a renewal request, send it to the CA, complete it) is not simulated. Brightwave has its own online CA, so choose "Renew an existing certificate".'); stepN = 1; draw(); return false; }
        k.exp = new Date(Date.now() + 730 * DAY).toISOString();
        done(`Renewed the certificate "${k.name}" on ${c.name}`, `<p><b>${h(k.issuer)}</b> issued a new certificate for the same name, valid for two years. Because it was renewed in place, the https binding${used.length ? ' of ' + used.map(s => h(s.name)).join(', ') : ''} uses it straight away, and the browser warning is gone.</p><p>An expired certificate is the most predictable outage there is. Put the new expiry date (${new Date(k.exp).toLocaleDateString()}) in the team calendar <b>a month early</b>.</p>`); } }, { label: 'Cancel' }] });
      const draw = () => { m.body.innerHTML = stepN === 0 ? `<div class="frm srvad-wiz"><h4>Renew an Existing Certificate</h4><p data-x="iis.cert.renew">Select one of the following options:</p><label class="ck"><input type="radio" name="rn" value="renew" checked><span>Renew an existing certificate</span></label><label class="ck"><input type="radio" name="rn" value="req"><span>Create a renewal certificate request</span></label><label class="ck"><input type="radio" name="rn" value="done"><span>Complete certificate renewal request</span></label></div>` : `<div class="frm srvad-wiz"><h4>Online Certification Authority</h4><p data-x="iis.cert.renew">Specify the certification authority within your domain that will sign the certificate.</p>${ro('Specify Online Certification Authority:', k.issuer + '\\BW-DC01.' + dom, 'iis.cert.renew')}${ro('Certificate:', certTo(k), 'iis.cert.row')}</div>`; m.$$('.modal-foot .btn')[0].textContent = stepN ? 'Finish' : 'Next'; };
      draw(); return m;
    }
    if (act === 'cert-remove') return S.confirm('Confirm Remove', `Are you sure that you want to permanently remove this certificate? If you remove the certificate, websites that use it for HTTPS connections may become inaccessible or insecure.${used.length ? '<br><br><b>It is in use by: ' + used.map(s => h(s.name)).join(', ') + '</b>' : ''}`, () => { i.certs = i.certs.filter(x => x !== k); W.pick = null; done(`Removed the certificate "${k.name}" from ${c.name}`, used.length ? `<p><gl-i class=warn></gl-i> The https binding of <b>${used.map(s => h(s.name)).join(', ')}</b> pointed at this certificate. With none selected, https:// connections to it fail until you choose another certificate under Bindings….</p>` : '<p>No site was using it. Removing old and expired certificates stops somebody picking the wrong one later.</p>'); });
  }

  // ---- dialogs ----
  // One binding: type, IP address, port, host name and (for https) the certificate.
  function bindingDlg(c, i, site, b, onOk) {
    const d = { type: b ? b[0] : 'http', ip: b ? b[1] : '*', port: String(b ? b[2] : 80), host: b ? b[3] : '', cert: b ? (bcert(i, b) || {}).name || '' : '' };
    const m = S.modal({ title: b ? 'Edit Site Binding' : 'Add Site Binding', width: 480, body: '', buttons: [{ label: 'OK', primary: true, onClick: () => {
      const port = +d.port, host = d.host.trim().toLowerCase();
      if (!/^\d+$/.test(d.port) || port < 1 || port > 65535) return stopBox(b ? 'Edit Site Binding' : 'Add Site Binding', 'The specified port must be between 1 and 65535.');
      if (host && !/^[a-z0-9*]([a-z0-9.-]*[a-z0-9])?$/.test(host)) return stopBox(IISM, 'The specified host name is incorrect. The host name must use a valid host name format and cannot contain the following characters: "/\\[]:|&lt;&gt;+=;,?*$%#@{}^`. Example: www.contoso.com.');
      if (d.type === 'https' && !d.cert) return stopBox(IISM, 'Select an SSL certificate. An https binding cannot work without one.' + (i.certs.length ? '' : '<br><br><span class="note">This server has no certificates yet: server node › Server Certificates.</span>'));
      const nb = [d.type, d.ip, port, host].concat(d.type === 'https' ? [d.cert] : []);
      if (site && site.bind.some(x => x !== b && x[2] === port && x[3] === host && x[1] === d.ip)) return stopBox(IISM, 'This binding is already being used.');
      const clash = i.sites.find(s => s !== site && s.bind.some(x => x[2] === port && x[3] === host));
      const go2 = () => { onOk(nb); m.close(); };
      if (clash) { S.confirm(b ? 'Edit Site Binding' : 'Add Site Binding', `The binding '${h(d.ip)}:${port}:${h(host)}' is assigned to another site. If you assign the same binding to this site, you will only be able to start one of the sites. Are you sure that you want to add this duplicate binding?`, go2); return false; }
      onOk(nb);
    } }, { label: 'Cancel' }] });
    const draw = () => {
      m.body.innerHTML = `<div class="frm"><div class="iis-bindrow"><label data-x="iis.bind.type">Type:<select id="b-type"><option ${d.type === 'http' ? 'selected' : ''}>http</option><option ${d.type === 'https' ? 'selected' : ''}>https</option></select></label><label data-x="iis.bind.ip">IP address:<select id="b-ip"><option value="*" ${d.ip === '*' ? 'selected' : ''}>All Unassigned</option><option value="${h(c.ip)}" ${d.ip === c.ip ? 'selected' : ''}>${h(c.ip)}</option></select></label><label data-x="iis.bind.port">Port:<input type="text" id="b-port" value="${h(d.port)}"></label></div>
        <label data-x="iis.bind.host">Host name:<input type="text" id="b-host" value="${h(d.host)}"></label><p class="note">Example: www.contoso.com or marketing.contoso.com</p>
        ${d.type === 'https' ? `<label class="ck" data-x="iis.bind.sni"><input type="checkbox" disabled ${d.host ? 'checked' : ''}><span>Require Server Name Indication</span></label><label data-x="iis.bind.cert">SSL certificate:<span class="inline"><select id="b-cert"><option value="">Not selected</option>${i.certs.map(k => `<option value="${h(k.name)}" ${d.cert === k.name ? 'selected' : ''}>${h(k.name)}${certState(k) === 'expired' ? ' (expired)' : ''}</option>`).join('')}</select><button class="btn" disabled>Select…</button><button class="btn" disabled>View…</button></span></label>` : ''}</div>`;
      const g = s => m.$(s);
      g('#b-type').onchange = () => { const was = d.type; d.type = g('#b-type').value; if (d.type !== was) d.port = d.type === 'https' ? '443' : '80'; draw(); };
      g('#b-ip').onchange = () => { d.ip = g('#b-ip').value; }; g('#b-port').oninput = () => { d.port = g('#b-port').value.trim(); }; g('#b-host').oninput = () => { d.host = g('#b-host').value; };
      if (g('#b-cert')) g('#b-cert').onchange = () => { d.cert = g('#b-cert').value; };
    };
    draw(); return m;
  }
  function siteBindings(c, i, site) {
    let pick = 0;
    const m = S.modal({ title: 'Site Bindings', width: 620, body: '', buttons: [{ label: 'Close', primary: true }] });
    const saved = (title, html) => { S.did(title, html); S.commit(); draw(); };
    const WHY = '<p>A <b>binding</b> is the address a site listens on: protocol, IP address, port and (optionally) host name. IIS uses the three together to decide which site an incoming request belongs to — that is how one server and one IP address can host many sites.</p>';
    function draw() {
      m.body.innerHTML = `<div class="iis-bindings"><div class="iis-list" data-x="iis.a.bindings"><table><thead><tr><th data-x="iis.bind.type">Type</th><th data-x="iis.bind.host">Host Name</th><th data-x="iis.bind.port">Port</th><th data-x="iis.bind.ip">IP Address</th><th data-x="iis.bind.cert">Binding Information</th></tr></thead><tbody>${site.bind.map((b, n) => `<tr data-n="${n}" class="${pick === n ? 'sel' : ''}"><td>${b[0]}</td><td>${h(b[3])}</td><td>${b[2]}</td><td>${h(b[1])}</td><td>${b[0] === 'https' ? h((bcert(i, b) || { name: '(no certificate!)' }).name) : ''}</td></tr>`).join('') || '<tr class="empty"><td colspan="5">This site has no bindings, so it cannot be started.</td></tr>'}</tbody></table></div>
        <div class="iis-bbtns"><button class="btn" id="sb-add" data-x="iis.a.bindings">Add…</button><button class="btn" id="sb-edit" data-x="iis.a.bindings" ${site.bind[pick] ? '' : 'disabled'}>Edit…</button><button class="btn" id="sb-rem" data-x="iis.a.bindings" ${site.bind[pick] ? '' : 'disabled'}>Remove</button><button class="btn" id="sb-browse" data-x="iis.a.browse" ${site.bind[pick] ? '' : 'disabled'}>Browse</button></div></div>`;
      m.$$('tr[data-n]').forEach(r => { r.onclick = () => { pick = +r.dataset.n; draw(); }; });
      m.$('#sb-add').onclick = () => bindingDlg(c, i, site, null, nb => { site.bind.push(nb); pick = site.bind.length - 1; saved(`Added the binding ${bstr(nb)} to "${site.name}"`, WHY + (nb[0] === 'https' ? `<p>For <b>https</b> the binding also names the certificate the server presents. Its name must match what people type in the address bar (${h(nb[3] || c.name.toLowerCase())}), and it must not be expired, or browsers show a warning.</p>` : '') + (nb[3] ? `<p>A host name only works if <b>DNS</b> has a record for <code>${h(nb[3])}</code> pointing at ${h(c.ip)}.</p>` : '')); });
      m.$('#sb-edit').onclick = () => { const b = site.bind[pick]; bindingDlg(c, i, site, b, nb => { site.bind[pick] = nb; saved(`Changed a binding of "${site.name}" to ${bstr(nb)}`, WHY + (nb[0] === 'https' && b[4] !== nb[4] ? `<p>The site now presents the certificate <b>${h(nb[4])}</b>. This is the step people forget after renewing by importing a new certificate file: the binding keeps pointing at the old, expiring one until it is changed here.</p>` : '')); }); };
      m.$('#sb-rem').onclick = () => S.confirm('Site Bindings', 'Are you sure you want to remove the selected binding?', () => { const b = site.bind.splice(pick, 1)[0]; pick = 0; saved(`Removed the binding ${bstr(b)} from "${site.name}"`, '<p>The site no longer listens on that address. Requests for it are answered by whichever other site matches — or by nobody.</p>'); });
      m.$('#sb-browse').onclick = () => browse(c, i, site, site.bind[pick]);
    }
    draw();
  }
  // "Advanced Settings": the two-column property grid. rows = [group | [label, key, value, kind, coachKey]], kind: 'ro', 'text', 'num' or a list of choices.
  function gridDlg(title, rows, d, apply) {
    const m = S.modal({ title, width: 520, cls: 'iis-grid-dlg', body: `<div class="iis-grid">${rows.map(r => typeof r === 'string' ? `<div class="gh">▾ ${r}</div>` : `<div class="gr" data-x="${r[4]}"><span>${r[0]}</span>${r[3] === 'ro' ? `<span class="ro">${h(r[2])}</span>` : Array.isArray(r[3]) ? `<select data-f="${r[1]}">${r[3].map(o => `<option ${String(d[r[1]]) === o ? 'selected' : ''}>${o}</option>`).join('')}</select>` : `<input type="text" data-f="${r[1]}" value="${h(d[r[1]])}">`}</div>`).join('')}</div>`, buttons: [{ label: 'OK', primary: true, onClick: () => apply(m) }, { label: 'Cancel' }] });
    m.$$('[data-f]').forEach(x => { x.oninput = x.onchange = () => { d[x.dataset.f] = x.value; }; });
    return m;
  }
  const pathOk = p => /^([A-Za-z]:\\|%SystemDrive%\\|\\\\[^\\]+\\)/.test(p);
  function siteBasic(c, i, site) {
    const d = { pool: site.pool, path: site.path };
    const m = S.modal({ title: 'Edit Site', width: 460, body: `<div class="frm"><div class="row2">${ro('Site name:', site.name, 'iis.site.name')}<label data-x="iis.site.pool">Application pool:<select id="es-pool">${i.pools.map(p => `<option ${p.name === d.pool ? 'selected' : ''}>${h(p.name)}</option>`).join('')}</select></label></div><label data-x="iis.site.path">Physical path:<span class="inline"><input type="text" id="es-path" value="${h(d.path)}"><button class="btn" disabled>…</button></span></label><p>Pass-through authentication</p><div class="btnrow"><button class="btn" disabled>Connect as…</button><button class="btn" id="es-test" data-x="iis.site.path">Test Settings…</button></div></div>`, buttons: [{ label: 'OK', primary: true, onClick: () => {
      const pool = m.$('#es-pool').value, path = m.$('#es-path').value.trim();
      if (!pathOk(path)) return stopBox(IISM, 'The specified directory path is not valid. Type a full path such as D:\\Web\\Intranet.');
      if (pool === site.pool && path === site.path) return;
      const moved = pool !== site.pool, repath = path !== site.path; site.pool = pool; site.path = path;
      S.did(`Changed the basic settings of "${site.name}"`, `${moved ? `<p>The site now runs in the application pool <b>${h(pool)}</b>${(i.pools.find(p => p.name === pool) || {}).state === 'Started' ? '' : ' — which is <b>stopped</b>, so the site answers HTTP 503 until you start it'}. Giving each site its own pool means one crashing application cannot take the others down.</p>` : ''}${repath ? `<p>IIS now serves the files in <code>${h(path)}</code>. If that folder is empty or the application pool identity has no Read permission on it, visitors get HTTP 403.14 or 401.3 instead of the site.</p>` : ''}`); S.commit();
    } }, { label: 'Cancel' }] });
    m.$('#es-test').onclick = () => S.alert('Test Connection', `<p><gl-i class=ok></gl-i> <b>Authentication</b> — Pass-through authentication (${h(site.pool)}:ApplicationPoolIdentity)</p><p><gl-i class=warn></gl-i> <b>Authorization</b> — Cannot verify access to path (${h(m.$('#es-path').value)}).</p><p class="note">The warning is normal: IIS Manager cannot predict whether the application pool identity (IIS AppPool\\${h(site.pool)}) may read the folder. Check the folder's NTFS permissions if the site returns 401.3 or 500.19.</p>`);
  }
  function siteAdvanced(c, i, site) {
    const d = { pool: site.pool, path: site.path, preload: site.preload ? 'True' : 'False', timeout: String(site.timeout || 120), maxConn: String(site.maxConn || 4294967295) };
    gridDlg('Advanced Settings', ['(General)', ['Application Pool', 'pool', '', i.pools.map(p => p.name), 'iis.site.pool'], ['Bindings', '', site.bind.map(b => `${b[0]}:${b[1]}:${b[2]}:${b[3]}`).join(','), 'ro', 'iis.a.bindings'], ['ID', '', String(site.id), 'ro', 'iis.col.id'], ['Name', '', site.name, 'ro', 'iis.site.name'], ['Physical Path', 'path', '', 'text', 'iis.site.path'], ['Physical Path Credentials', '', '', 'ro', 'iis.site.path'], ['Preload Enabled', 'preload', '', ['False', 'True'], 'iis.a.advanced'], 'Behavior', ['Enabled Protocols', '', 'http', 'ro', 'iis.a.advanced'], 'Limits', ['Connection Time-out (seconds)', 'timeout', '', 'num', 'iis.a.advanced'], ['Maximum Bandwidth (Bytes/second)', '', '4294967295', 'ro', 'iis.a.advanced'], ['Maximum Concurrent Connections', 'maxConn', '', 'num', 'iis.a.advanced']], d, () => {
      if (!pathOk(d.path.trim())) return stopBox(IISM, 'The specified directory path is not valid.');
      if (!/^\d+$/.test(d.timeout) || +d.timeout < 1 || !/^\d+$/.test(d.maxConn) || +d.maxConn > 4294967295) return stopBox(IISM, 'The value must be a whole number. Connection Time-out: 1 or more seconds. Maximum Concurrent Connections: 0 to 4294967295.');
      Object.assign(site, { pool: d.pool, path: d.path.trim(), preload: d.preload === 'True', timeout: +d.timeout, maxConn: +d.maxConn });
      S.did(`Changed the advanced settings of "${site.name}"`, `<p>The same site, the same settings as Basic Settings — plus the limits. <b>Maximum Concurrent Connections</b> ${+d.maxConn < 100 ? 'is now very low: when it is reached, further visitors get <b>HTTP 503.2</b>.' : 'is effectively unlimited (the default).'} <b>Preload Enabled</b> makes IIS start the application before the first visitor arrives, so nobody waits for the slow "first hit" after a recycle.</p>`); S.commit();
    });
  }
  const CLRS = ['.NET CLR Version v4.0.30319', 'No Managed Code'], clrOf = t => t === 'No Managed Code' ? t : 'v4.0';
  function poolBasic(c, i, p) {
    const m = S.modal({ title: 'Edit Application Pool', width: 400, body: `<div class="frm">${ro('Name:', p.name, 'iis.col.name')}<label data-x="iis.pool.clr">.NET CLR version:<select id="pb-clr">${CLRS.map(x => `<option ${clrOf(x) === p.clr ? 'selected' : ''}>${x}</option>`).join('')}</select></label><label data-x="iis.pool.pipeline">Managed pipeline mode:<select id="pb-mode">${['Integrated', 'Classic'].map(x => `<option ${x === p.mode ? 'selected' : ''}>${x}</option>`).join('')}</select></label><label class="ck" data-x="iis.pool.startmode"><input type="checkbox" id="pb-auto" ${p.autoStart === false ? '' : 'checked'}><span>Start application pool immediately</span></label></div>`, buttons: [{ label: 'OK', primary: true, onClick: () => {
      const clr = clrOf(m.$('#pb-clr').value), mode = m.$('#pb-mode').value, auto = m.$('#pb-auto').checked;
      if (clr === p.clr && mode === p.mode && auto === (p.autoStart !== false)) return;
      Object.assign(p, { clr, mode, autoStart: auto });
      S.did(`Changed the application pool "${p.name}"`, `<p><b>.NET CLR version</b> says which .NET Framework runtime the worker process loads. ${clr === 'No Managed Code' ? '<b>No Managed Code</b> is right for static sites and for ASP.NET Core (which brings its own runtime) — but a classic ASP.NET site (.aspx pages) in such a pool stops working.' : 'v4.0 runs everything written for .NET Framework 4.x.'}</p><p><b>${h(mode)}</b> pipeline: ${mode === 'Integrated' ? 'the modern mode, where IIS and ASP.NET process a request together.' : 'the IIS 6 compatibility mode; only for very old applications.'} The pool recycles when these settings change.</p>`); S.commit();
    } }, { label: 'Cancel' }] });
  }
  const IDENTS = ['ApplicationPoolIdentity', 'LocalService', 'LocalSystem', 'NetworkService'];
  function poolAdvanced(c, i, p) {
    const d = { clr: p.clr, enable32: p.enable32 ? 'True' : 'False', mode: p.mode, startMode: p.startMode || 'OnDemand', identity: p.identity, idle: String(p.idle == null ? 20 : p.idle), rapid: p.rapid === false ? 'False' : 'True', rapidMax: String(p.rapidMax || 5), recycle: String(p.recycle == null ? 1740 : p.recycle) };
    gridDlg('Advanced Settings', ['(General)', ['.NET CLR Version', 'clr', '', ['v4.0', 'No Managed Code'], 'iis.pool.clr'], ['Enable 32-Bit Applications', 'enable32', '', ['False', 'True'], 'iis.pool.enable32'], ['Managed Pipeline Mode', 'mode', '', ['Integrated', 'Classic'], 'iis.pool.pipeline'], ['Name', '', p.name, 'ro', 'iis.col.name'], ['Queue Length', '', '1000', 'ro', 'iis.a.pooladvanced'], ['Start Mode', 'startMode', '', ['OnDemand', 'AlwaysRunning'], 'iis.pool.startmode'],
      'Process Model', ['Identity', 'identity', '', IDENTS, 'iis.pool.identity'], ['Idle Time-out (minutes)', 'idle', '', 'num', 'iis.pool.idle'], ['Load User Profile', '', 'True', 'ro', 'iis.a.pooladvanced'], ['Maximum Worker Processes', '', '1', 'ro', 'iis.a.pooladvanced'],
      'Rapid-Fail Protection', ['Enabled', 'rapid', '', ['True', 'False'], 'iis.pool.rapid'], ['Failure Interval (minutes)', '', '5', 'ro', 'iis.pool.rapid'], ['Maximum Failures', 'rapidMax', '', 'num', 'iis.pool.rapid'], 'Recycling', ['Regular Time Interval (minutes)', 'recycle', '', 'num', 'iis.pool.recycle']], d, () => {
      if (![d.idle, d.rapidMax, d.recycle].every(v => /^\d+$/.test(v)) || +d.rapidMax < 1) return stopBox(IISM, 'The value must be a whole number (Maximum Failures: 1 or more).');
      const idChanged = d.identity !== p.identity;
      Object.assign(p, { clr: d.clr, enable32: d.enable32 === 'True', mode: d.mode, startMode: d.startMode, identity: d.identity, idle: +d.idle, rapid: d.rapid === 'True', rapidMax: +d.rapidMax, recycle: +d.recycle });
      S.did(`Changed the advanced settings of the pool "${p.name}"`, `<p><b>Identity</b> is the account the site's code runs as. ${p.identity === 'ApplicationPoolIdentity' ? '<b>ApplicationPoolIdentity</b> is a virtual account made just for this pool (IIS AppPool\\' + h(p.name) + ') with almost no rights — the right choice.' : p.identity === 'LocalSystem' ? '<gl-i class=warn></gl-i> <b>LocalSystem</b> gives the website full control of the server. If the site is ever broken into, so is the machine. Do not use it.' : 'A built-in low-privilege account shared with other services.'}${idChanged ? ' Remember to give the new identity Read permission on the content folder.' : ''}</p><p><b>Idle time-out ${p.idle}</b>: after that many minutes without a request the worker process is closed, and the next visitor waits while it starts (0 = never). <b>Rapid-fail protection</b> ${p.rapid ? `stops the pool after ${p.rapidMax} crashes in 5 minutes — the cause of most "HTTP 503" tickets` : 'is off: a crashing application will restart forever instead of stopping'}. <b>Regular recycle</b> every ${p.recycle} minutes (1740 = 29 hours) keeps slow memory leaks in check.</p>`); S.commit();
    });
  }
  function addPool(c, i) {
    const m = S.modal({ title: 'Add Application Pool', width: 400, body: `<div class="frm"><label data-x="iis.a.addpool">Name:<input type="text" id="ap-name"></label><label data-x="iis.pool.clr">.NET CLR version:<select id="ap-clr">${CLRS.map(x => `<option>${x}</option>`).join('')}</select></label><label data-x="iis.pool.pipeline">Managed pipeline mode:<select id="ap-mode"><option>Integrated</option><option>Classic</option></select></label><label class="ck" data-x="iis.pool.startmode"><input type="checkbox" id="ap-start" checked><span>Start application pool immediately</span></label></div>`, buttons: [{ label: 'OK', primary: true, onClick: () => {
      const name = m.$('#ap-name').value.trim();
      if (!name) return false;
      if (!/^[^\\\/"|<>:*?\][+=;,@&]{1,64}$/.test(name)) return stopBox(IISM, 'The application pool name cannot contain the following characters: \\ / " | &lt; &gt; : * ? ] [ + = ; , @ &amp;');
      if (i.pools.some(p => p.name.toLowerCase() === name.toLowerCase())) return stopBox(IISM, 'An application pool with this name already exists.');
      i.pools.push({ name, state: m.$('#ap-start').checked ? 'Started' : 'Stopped', clr: clrOf(m.$('#ap-clr').value), mode: m.$('#ap-mode').value, identity: 'ApplicationPoolIdentity' }); W.sel = 'pools'; W.page = null; W.pick = 'p:' + name;
      S.did(`Created the application pool "${name}" on ${c.name}`, '<p>An <b>application pool</b> is a separate worker process (w3wp.exe) with its own identity, memory and crash counter. Sites placed in different pools cannot see or disturb each other.</p><p>The pool is empty until you point a site at it: site › Basic Settings… › Application pool.</p>'); S.commit();
    } }, { label: 'Cancel' }] });
    m.$('#ap-name').focus();
  }
  function addSite(c, i) {
    const d = { name: '', pool: '', path: '', type: 'http', ip: '*', port: '80', host: '', cert: '', start: true };
    let ownPool = true;
    const m = S.modal({ title: 'Add Website', width: 520, body: '', buttons: [{ label: 'OK', primary: true, onClick: () => ok() }, { label: 'Cancel' }] });
    const draw = () => {
      m.body.innerHTML = `<div class="frm"><div class="row2"><label data-x="iis.site.name">Site name:<input type="text" id="as-name" value="${h(d.name)}"></label><label data-x="iis.site.pool">Application pool:<span class="inline"><input type="text" id="as-pool" value="${h(ownPool ? d.name : d.pool)}" disabled><button class="btn" id="as-sel" data-x="iis.site.pool">Select…</button></span></label></div>
        <fieldset><legend>Content Directory</legend><label data-x="iis.site.path">Physical path:<span class="inline"><input type="text" id="as-path" value="${h(d.path)}" placeholder="D:\\Web\\Helpdesk"><button class="btn" disabled>…</button></span></label><p>Pass-through authentication</p><div class="btnrow"><button class="btn" disabled>Connect as…</button><button class="btn" disabled>Test Settings…</button></div></fieldset>
        <fieldset><legend>Binding</legend><div class="iis-bindrow"><label data-x="iis.bind.type">Type:<select id="as-type"><option ${d.type === 'http' ? 'selected' : ''}>http</option><option ${d.type === 'https' ? 'selected' : ''}>https</option></select></label><label data-x="iis.bind.ip">IP address:<select id="as-ip"><option value="*">All Unassigned</option><option value="${h(c.ip)}" ${d.ip === c.ip ? 'selected' : ''}>${h(c.ip)}</option></select></label><label data-x="iis.bind.port">Port:<input type="text" id="as-port" value="${h(d.port)}"></label></div>
          <label data-x="iis.bind.host">Host name:<input type="text" id="as-host" value="${h(d.host)}"></label><p class="note">Example: www.contoso.com or marketing.contoso.com</p>${d.type === 'https' ? `<label data-x="iis.bind.cert">SSL certificate:<select id="as-cert"><option value="">Not selected</option>${i.certs.map(k => `<option value="${h(k.name)}" ${d.cert === k.name ? 'selected' : ''}>${h(k.name)}</option>`).join('')}</select></label>` : ''}</fieldset>
        <label class="ck" data-x="iis.site.startnow"><input type="checkbox" id="as-start" ${d.start ? 'checked' : ''}><span>Start Website immediately</span></label></div>`;
      const g = s => m.$(s);
      g('#as-name').oninput = () => { d.name = g('#as-name').value; if (ownPool) g('#as-pool').value = d.name; };
      g('#as-path').oninput = () => { d.path = g('#as-path').value; }; g('#as-port').oninput = () => { d.port = g('#as-port').value.trim(); }; g('#as-host').oninput = () => { d.host = g('#as-host').value; };
      g('#as-ip').onchange = () => { d.ip = g('#as-ip').value; }; g('#as-start').onchange = () => { d.start = g('#as-start').checked; };
      g('#as-type').onchange = () => { d.type = g('#as-type').value; d.port = d.type === 'https' ? '443' : '80'; draw(); };
      if (g('#as-cert')) g('#as-cert').onchange = () => { d.cert = g('#as-cert').value; };
      g('#as-sel').onclick = () => S.pick({ title: 'Select Application Pool', x: 'iis.site.pool', prompt: 'Application pool:', items: i.pools.map(p => ({ id: p.name, label: p.name, sub: `.NET CLR ${p.clr} · ${p.mode} · ${p.state}`, icon: S.fi('copy', 16) })), onPick: ids => { d.pool = ids[0]; ownPool = false; draw(); } });
    };
    function ok() {
      const name = d.name.trim(), path = d.path.trim(), port = +d.port, host = d.host.trim().toLowerCase(), pool = ownPool ? name : d.pool;
      if (!name || !path) return false;
      if (/[\\\/?;:@&=+$,|"<>*]/.test(name)) return stopBox('Add Website', 'The site name cannot contain the following characters: \\ / ? ; : @ &amp; = + $ , | " &lt; &gt; *');
      if (i.sites.some(s => s.name.toLowerCase() === name.toLowerCase())) return stopBox('Add Website', 'A site with this name already exists.');
      if (!pathOk(path)) return stopBox('Add Website', 'The specified directory path is not valid. Type a full path such as D:\\Web\\Helpdesk.');
      if (!/^\d+$/.test(d.port) || port < 1 || port > 65535) return stopBox('Add Website', 'The specified port must be between 1 and 65535.');
      if (d.type === 'https' && !d.cert) return stopBox('Add Website', 'Select an SSL certificate for the https binding.');
      const make = () => {
        const madePool = !i.pools.some(p => p.name.toLowerCase() === pool.toLowerCase());
        if (madePool) i.pools.push({ name: pool, state: 'Started', clr: 'v4.0', mode: 'Integrated', identity: 'ApplicationPoolIdentity' });
        const site = { id: Math.max(0, ...i.sites.map(s => s.id)) + 1, name, state: 'Stopped', pool, path, bind: [[d.type, d.ip, port, host].concat(d.type === 'https' ? [d.cert] : [])] };
        i.sites.push(site); W.open.sites = 1; W.sel = 'sites'; W.page = null; W.pick = 's:' + name;
        const fail = d.start ? (w3(c) ? S.srvAct.siteState(c, name, true) : W3STOPPED) : '';
        S.did(`Created the website "${name}" on ${c.name}`, `<p>The site serves the files in <code>${h(path)}</code> at <b>${h(bstr(site.bind[0]))}</b>${madePool ? `, in a new application pool of its own that IIS created with the same name (<b>${h(pool)}</b>)` : `, in the application pool <b>${h(pool)}</b>`}.</p>${fail ? `<p><gl-i class=warn></gl-i> It was created but <b>could not be started</b>: ${h(fail)}</p>` : ''}<p>Before anyone can reach it: ${host ? `DNS needs a record <code>${h(host)}</code> → ${h(c.ip)}; ` : ''}the folder must contain a default document; and the Windows Firewall must allow port ${port}.</p>`);
        S.commit(); m.close();
        if (fail) stopBox(IISM, h(fail));
      };
      const clash = i.sites.find(s => s.bind.some(x => x[2] === port && x[3] === host));
      if (clash) { S.confirm('Add Website', `The binding '${h(d.ip)}:${port}:${h(host)}' is assigned to another site. If you assign the same binding to this site, you will only be able to start one of the sites. Are you sure that you want to add this duplicate binding?`, make); return false; }
      make(); return false;
    }
    draw(); m.$('#as-name').focus();
  }
  // "Browse": what a browser on the server shows for this binding, worked out from the real state of the server.
  function browse(c, i, site, b) {
    if (!b) return;
    const g = cfgOf(i, 'site:' + site.name), pool = i.pools.find(p => p.name === site.pool), host = b[3] || 'localhost', url = `${b[0]}://${host}${(b[0] === 'http' && b[2] === 80) || (b[0] === 'https' && b[2] === 443) ? '' : ':' + b[2]}/`;
    const isIntranet = c.id === 'c-web01' && site.name === 'Intranet', ws = isIntranet ? S.webState() : null, k = bcert(i, b), files = filesOf(site).map(f => f[0].toLowerCase());
    const down = ws ? ws === 'down' : !c.online || site.state !== 'Started' || !w3(c), unavailable = ws ? ws === '503' : !pool || pool.state !== 'Started' || !wasUp(c);
    const iisErr = (code, name, text, cause, x) => [`${code} - ${name}`, `<div class="ie-err" data-x="${x}"><h2>Server Error in Application "${h(site.name.toUpperCase())}"</h2><div class="ie-box"><h3>HTTP Error ${code} - ${name}</h3><p>${text}</p></div><div class="ie-box"><b>Most likely causes:</b><ul>${cause.map(t => `<li>${t}</li>`).join('')}</ul></div><p class="ie-foot">Internet Information Services (IIS) 10.0 — Detailed Error (shown because you are browsing from the server itself)</p></div>`, 'bad'];
    const chrome = (cls, x, icon, head, text, code) => [head, `<div class="ie-chrome ${cls}" data-x="${x}"><div class="ie-ico">${icon}</div><h2>${head}</h2><p>${text}</p><p class="ie-code">${code}</p></div>`, 'bad'];
    let r;
    if (down) r = chrome('', 'iis.err.down', S.fi('globe', 44), 'This site can’t be reached', `<b>${h(host)}</b> refused to connect.<br><br>Try:<br>• Checking the connection<br>• Checking the proxy and the firewall`, 'ERR_CONNECTION_REFUSED');
    else if (b[0] === 'https' && !k) r = chrome('', 'iis.err.cert', S.fi('lock', 44), 'This site can’t provide a secure connection', `<b>${h(host)}</b> sent an invalid response. The https binding has no certificate selected.`, 'ERR_SSL_PROTOCOL_ERROR');
    else if (b[0] === 'https' && certState(k) === 'expired') r = chrome('cert', 'iis.err.cert', S.fi('warn', 44), 'Your connection isn’t private', `Attackers might be trying to steal your information from <b>${h(host)}</b> (for example, passwords, messages or credit cards).<br><br>This server could not prove that it is <b>${h(host)}</b>; its security certificate expired on ${new Date(k.exp).toLocaleDateString()}.`, 'NET::ERR_CERT_DATE_INVALID');
    else if (b[0] === 'https' && k.self) r = chrome('cert', 'iis.err.cert', S.fi('warn', 44), 'Your connection isn’t private', `This server could not prove that it is <b>${h(host)}</b>; its security certificate is not trusted by your computer's operating system (it is self-signed).`, 'NET::ERR_CERT_AUTHORITY_INVALID');
    else if (b[0] === 'https' && host !== 'localhost' && certTo(k).toLowerCase() !== host && !(certTo(k).startsWith('*.') && host.endsWith(certTo(k).slice(1).toLowerCase()))) r = chrome('cert', 'iis.err.cert', S.fi('warn', 44), 'Your connection isn’t private', `This server could not prove that it is <b>${h(host)}</b>; its security certificate is from <b>${h(certTo(k))}</b>.`, 'NET::ERR_CERT_COMMON_NAME_INVALID');
    else if (unavailable) r = ['Service Unavailable', '<div class="ie-plain" data-x="iis.err.503"><h2>Service Unavailable</h2><hr><p>HTTP Error 503. The service is unavailable.</p></div>', 'bad'];
    else if (g.ssl.require && b[0] === 'http') r = iisErr('403.4', 'Forbidden', 'The page you are trying to access is secured with Secure Sockets Layer (SSL).', ['Secure Sockets Layer (SSL) is enabled for the URL requested (SSL Settings › Require SSL).', 'The page request was made over HTTP, but the server requires the request from a secure channel that uses HTTPS.'], 'iis.err.403');
    else if (!['anon', 'windows', 'basic', 'digest', 'forms'].some(a => g.auth[a])) r = iisErr('401.2', 'Unauthorized', 'You are not authorized to view this page due to invalid authentication headers.', ['No authentication protocol (including anonymous) is selected in IIS.', 'Only integrated authentication is enabled, and a client browser was used that does not support integrated authentication.'], 'iis.err.401');
    else if (!(g.docsOn && g.docs.some(x => files.includes(x.toLowerCase())))) r = g.dirBrowse ? [host + ' - /', `<div class="ie-plain" data-x="iis.f.dirbrowse"><h2>${h(host)} - /</h2><hr><pre>${filesOf(site).map(f => `${new Date().toLocaleDateString()}  ${(f[2] || '&lt;dir&gt;').padStart(12)}  <u>${f[0]}</u>`).join('\n') || '(empty folder)'}</pre><hr></div>`, 'ok'] : iisErr('403.14', 'Forbidden', 'The Web server is configured to not list the contents of this directory.', ['A default document is not configured for the requested URL, and directory browsing is not enabled on the server.', 'The site\'s physical path points at an empty or wrong folder.'], 'iis.err.403');
    else if (isIntranet) r = ['Brightwave Intranet', `<div class="ie-intranet" data-x="iis.ok"><header><b>Brightwave</b> Intranet<span>Signed in as ${h(g.auth.windows && !g.auth.anon ? S.NETBIOS + '\\' + (S.obj(S.ME) || { sam: '' }).sam : 'Guest (anonymous)')}</span></header><nav>Home · News · HR · IT Helpdesk · Holiday booking · Documents</nav><main><h2>Welcome to the Brightwave intranet</h2><p>Company news, forms and links for everyone at ${h(S.COMPANY || 'Brightwave')}.</p><ul><li>Quarterly results presentation — Friday 10:00, London HQ</li><li>New starters: please complete your security awareness training</li><li>IT: planned maintenance this weekend, 22:00–02:00</li></ul></main></div>`, 'ok'];
    else r = ['IIS Windows Server', '<div class="ie-welcome" data-x="iis.ok"><div><h2>Internet Information Services</h2><p>Welcome · Bienvenue · Willkommen · Bienvenido · ようこそ · Benvenuto · 欢迎 · Bem-vindo · Välkommen · Добро пожаловать</p><span>Microsoft</span></div></div>', 'ok'];
    S.modal({ title: r[0] + ' — Microsoft Edge', width: 720, cls: 'iis-browser', body: `<div class="ie" data-x="iis.browser"><div class="ie-bar"><span class="ie-nav">${S.fi('back', 14)}${S.fi('fwd', 14)}${S.fi('refresh', 14)}</span><span class="ie-url ${b[0] === 'https' && r[2] === 'ok' ? 'secure' : ''}">${b[0] === 'https' ? S.fi(r[2] === 'ok' ? 'lock' : 'warn', 12) : S.fi('info', 12)} ${h(url)}</span></div><div class="ie-page">${r[1]}</div></div>`, buttons: [{ label: 'Close', primary: true }] });
  }
})();
