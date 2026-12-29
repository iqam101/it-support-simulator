// =============================================================================
// m365.js — a simulation of the Microsoft 365 admin center.
//
// The admin center is a website, so it is drawn inside a browser window. The
// layout mirrors the real portal: a dark header with search, a navigation menu
// on the left, the page in the middle, and details that open in a panel sliding
// in from the right. Results are reported in coloured message bars at the top
// of the page, the way the real portal does it.
//
// Brightwave is a HYBRID company: most users are created in Active Directory
// and synchronised to the cloud. Those users show "On-premises" here and some
// things (name, block sign-in, delete) must be done in AD instead.
// A few accounts (contractors, the emergency admin) are cloud-only.
// =============================================================================
(function () {
  const S = Sim, h = S.h;
  // bar = the message bar at the top of the page; closed = collapsed menu sections; add = the Add-user wizard's draft
  const ui = { page: 'home', fly: null, tab: 'account', gtab: 'm365', q: '', filter: 'all', bar: null, closed: {}, navMin: false, bell: false, add: null };

  const NAV = [
    { id: 'home', label: 'Home', icon: 'home', x: 'm.nav.home' },
    { label: 'Users', icon: 'person', x: 'm.nav.users', kids: [{ id: 'users', label: 'Active users', x: 'm.nav.active' }, { id: 'deleted', label: 'Deleted users', x: 'm.nav.deleted' }] },
    { label: 'Teams & groups', icon: 'people', x: 'm.nav.groupsec', kids: [{ id: 'groups', label: 'Active teams & groups', x: 'm.nav.groups' }, { id: 'shared', label: 'Shared mailboxes', x: 'm.nav.shared' }] },
    { label: 'Roles', icon: 'shield', x: 'm.nav.rolesec', kids: [{ id: 'roles', label: 'Role assignments', x: 'm.nav.roles' }] },
    { label: 'Billing', icon: 'card', x: 'm.nav.billing', kids: [{ id: 'licenses', label: 'Licenses', x: 'm.nav.licenses' }] },
    { label: 'Health', icon: 'heart', x: 'm.nav.healthsec', kids: [{ id: 'health', label: 'Service health', x: 'm.nav.health' }] },
    { label: 'Admin centers', icon: 'grid', x: 'm.nav.ac', kids: [{ id: 'ac-entra', label: 'Identity (Entra)', x: 'm.ac.entra' }, { id: 'ac-exchange', label: 'Exchange', x: 'm.ac.exchange' }, { id: 'ac-teams', label: 'Teams', x: 'm.ac.teams' }, { id: 'ac-security', label: 'Security', x: 'm.ac.security' }, { id: 'ac-intune', label: 'Intune', x: 'm.ac.intune' }] }
  ];
  // Page title and the part of the web address that identifies it
  const META = {
    home: ['Home', '#/homepage'], users: ['Active users', '#/users'], deleted: ['Deleted users', '#/deletedusers'], groups: ['Active teams & groups', '#/groups'],
    shared: ['Shared mailboxes', '#/Sharedmailbox'], roles: ['Role assignments', '#/rbac/directory'], licenses: ['Licenses', '#/licenses'], health: ['Service health', '#/servicehealth']
  };
  // The specialised portals each live at their own address
  const AC = {
    'ac-entra': ['Microsoft Entra admin center', 'Identity: users, groups, MFA and authentication methods, Conditional Access, sign-in logs, enterprise apps and Entra Connect sync health.', 'entra.microsoft.com'],
    'ac-exchange': ['Exchange admin center', 'Email: mailboxes, shared mailboxes, mail flow rules, message trace ("where did my email go?"), quarantine and distribution lists.', 'admin.exchange.microsoft.com'],
    'ac-teams': ['Teams admin center', 'Teams policies, meeting settings, phone numbers and call quality troubleshooting.', 'admin.teams.microsoft.com'],
    'ac-security': ['Microsoft Defender portal', 'Security alerts, phishing investigations, quarantined email, device threats and incident response.', 'security.microsoft.com'],
    'ac-intune': ['Microsoft Intune admin center', 'Device management: enrol laptops and phones, push apps and settings, check compliance, remote-wipe lost devices.', 'intune.microsoft.com']
  };
  const HEALTH = [
    ['Exchange Online', 'advisory', 'EX739104 — Some users may see delays of up to 20 minutes receiving external email'],
    ['Microsoft Teams', 'ok', ''], ['SharePoint Online', 'ok', ''], ['OneDrive for Business', 'ok', ''],
    ['Microsoft Entra', 'ok', ''], ['Microsoft 365 apps', 'ok', ''], ['Microsoft Intune', 'ok', '']
  ];

  const lic = id => S.LICENSES.find(l => l.id === id);
  const licNames = u => u.licenses.map(id => lic(id).name).join(', ') || 'Unlicensed';
  const initials = u => (u.display.split(/[\s-]+/).map(p => p[0]).join('').slice(0, 2) || '?').toUpperCase();
  const tempPw = () => { const c = 'BCDFGHJKLMNPQRSTVWXZ', v = 'aeiou'; const r = s => s[Math.floor(Math.random() * s.length)]; return r(c) + r(v) + r(c).toLowerCase() + String(Math.floor(10000 + Math.random() * 89999)); };
  const st = (kind, icon, text) => `<span class="st ${kind}">${S.fi(icon, 16)}${text}</span>`;
  const mfaText = u => u.mfa === 'registered' ? st('ok', 'success', 'Registered — Microsoft Authenticator app') : u.mfa === 'reregister' ? st('warn', 'refresh', 'Re-registration required at next sign-in') : st('warn', 'warn', 'Not registered yet');
  const signin = u => u.enabled ? 'Sign-in allowed' : `<span class="st bad">${S.fi('block', 15)}Sign-in blocked</span>`;
  const syncTxt = u => u.cloudOnly ? st('', 'cloud', 'Cloud') : st('', 'sync', 'On-premises');
  const syncedOnly = what => { S.explain('m.u.synced', true); S.alert('This user is synchronized', `You can't ${what} here because this account is synchronized from your on-premises Active Directory.<br><br>Make the change in <b>Active Directory Users and Computers</b>; it reaches Microsoft 365 at the next sync.`, 'fluent'); };
  const crumb = name => `<div class="m3-crumb" data-x="m.crumb"><button class="lnk" data-act="page" data-id="home">Home</button><span>›</span>${name}</div>`;
  const cmd = (act, icon, label, x, attrs) => `<button data-act="${act}" data-x="${x}" ${attrs || ''}>${S.fi(icon, 16)}<span>${label}</span></button>`;
  // Show a message bar at the top of the page: kind is ok / info / warn / err
  const bar = (kind, html) => { ui.bar = { kind, html }; };
  const coin = (icon) => `<span class="ava sm">${S.fi(icon, 14)}</span>`;

  // ---------------------------------------------------------------------------
  // Pages
  // ---------------------------------------------------------------------------
  const pages = {
    home() {
      const users = S.m365Users();
      return `<h1>${h(S.COMPANY)}</h1><p class="m3-sub">Good to see you, Alex. Here is your organisation at a glance.</p>
      <div class="mbar warn" data-x="m.h.advisory">${S.fi('warn', 16)}<span><b>Exchange Online advisory:</b> some users may see delays receiving external email.</span><button class="lnk" data-act="page" data-id="health">View service health</button></div>
      <div class="m3-cmd">${cmd('adduser', 'adduser', 'Add a user', 'm.u.add')}${cmd('page', 'key', 'Reset a password', 'm.u.reset', 'data-id="users"')}${cmd('page', 'card', 'Manage licenses', 'm.nav.licenses', 'data-id="licenses"')}</div>
      <div class="m3-cards">
        <div class="m3-card" data-x="m.home.users"><h3>User management</h3><p><b>${users.length}</b> active users · <b>${users.filter(u => !u.licenses.length).length}</b> unlicensed · <b>${users.filter(u => !u.enabled).length}</b> sign-in blocked</p><div class="m3-card-actions"><button class="lnk" data-act="page" data-id="users">Go to Active users</button><button class="lnk" data-act="adduser" data-x="m.u.add">Add a user</button></div></div>
        <div class="m3-card" data-x="m.home.lic"><h3>Licences</h3>${S.LICENSES.slice(0, 3).map(l => `<div class="licbar"><span>${h(l.name)}</span><i><b style="width:${Math.min(100, S.licUsed(l.id) / l.total * 100)}%"></b></i><em>${S.licUsed(l.id)}/${l.total}</em></div>`).join('')}<div class="m3-card-actions"><button class="lnk" data-act="page" data-id="licenses">Manage licences</button></div></div>
        <div class="m3-card" data-x="m.home.health"><h3>Service health</h3><p><span class="dot warn"></span><b>1 advisory</b> — Exchange Online</p><p class="muted">All other services are healthy.</p><div class="m3-card-actions"><button class="lnk" data-act="page" data-id="health">View service health</button></div></div>
        <div class="m3-card" data-x="m.sync"><h3>Microsoft Entra Connect</h3><p>${st('ok', 'sync', 'Directory sync: <b>&nbsp;Enabled</b>')}</p><p class="muted">Last sync: 12 minutes ago · Password hash sync: On · Password writeback: On</p></div>
      </div>`;
    },

    users() {
      return `${crumb('Active users')}<h1>Active users</h1>
      <div class="m3-cmd">
        ${cmd('adduser', 'adduser', 'Add a user', 'm.u.add')}${cmd('refresh', 'refresh', 'Refresh', 'ad.tb.refresh')}${cmd('cmdreset', 'key', 'Reset password', 'm.u.reset')}
        <span class="grow"></span>
        <label class="m3-in" data-x="m.u.filter">${S.fi('filter', 16)}<select id="m3filter">${[['all', 'All users'], ['lic', 'Licensed users'], ['unlic', 'Unlicensed users'], ['blocked', 'Sign-in blocked'], ['cloud', 'Cloud-only users'], ['sync', 'Synced from on-premises']].map(f => `<option value="${f[0]}" ${ui.filter === f[0] ? 'selected' : ''}>${f[1]}</option>`).join('')}</select></label>
        <label class="m3-in" data-x="m.u.search">${S.fi('search', 16)}<input type="text" id="m3q" placeholder="Search active users list" value="${h(ui.q)}"></label>
      </div>
      <table class="m3-table"><thead><tr><th class="selc"></th><th data-x="m.col.name">Display name</th><th data-x="m.col.upn">Username</th><th data-x="m.col.lic">Licenses</th><th data-x="m.col.status">Sign-in status</th><th data-x="m.col.sync">Sync status</th></tr></thead><tbody id="m3users">${userRows()}</tbody></table>`;
    },

    deleted() {
      const d = S.state.deleted;
      return `${crumb('Deleted users')}<h1>Deleted users</h1><p class="m3-sub" data-x="m.nav.deleted">Deleted users can be restored, with their mailbox and files, for 30 days. After that they are permanently removed.</p>
      <table class="m3-table"><thead><tr><th>Display name</th><th>Username</th><th>Deleted on</th><th></th></tr></thead><tbody>${d.length ? d.map(u => `<tr><td>${h(u.display)}</td><td>${h(S.upn(u))}</td><td>${S.fmtDate(u.deletedAt)}</td><td><button class="lnk" data-act="restore" data-id="${u.id}" data-x="m.del.restore">Restore user</button></td></tr>`).join('') : '<tr class="empty"><td colspan="4">No deleted users.</td></tr>'}</tbody></table>`;
    },

    groups() {
      const tabs = [['m365', 'Microsoft 365', 'm.g.tab.m365'], ['dl', 'Distribution list', 'm.g.tab.dl'], ['sec', 'Security', 'm.g.tab.sec']];
      let rows;
      if (ui.gtab === 'sec') rows = S.all('group').filter(g => g.parent === 'bw-groups').map(g => `<tr data-act="fly" data-kind="adgroup" data-id="${g.id}" data-x="m.g.synced"><td>${coin('shield')}${h(g.name)}</td><td>—</td><td>${st('', 'sync', 'On-premises')}</td><td>${g.members.length}</td></tr>`);
      else rows = S.state.cloudGroups.filter(g => g.kind === ui.gtab).map(g => `<tr data-act="fly" data-kind="group" data-id="${g.id}" data-x="m.g.row"><td>${coin(g.kind === 'm365' ? 'people' : 'mail')}${h(g.name)}</td><td>${h(g.email)}</td><td>${st('', 'cloud', 'Cloud')}</td><td>${g.members.length}</td></tr>`);
      return `${crumb('Active teams &amp; groups')}<h1>Active teams &amp; groups</h1>
      <div class="m3-tabs">${tabs.map(t => `<button class="${ui.gtab === t[0] ? 'on' : ''}" data-act="gtab" data-id="${t[0]}" data-x="${t[2]}">${t[1]}</button>`).join('')}</div>
      <div class="m3-cmd">${cmd('addgroup', 'add', 'Add a ' + (ui.gtab === 'dl' ? 'distribution list' : 'Microsoft 365 group'), 'm.g.add', ui.gtab === 'sec' ? 'disabled' : '')}${cmd('refresh', 'refresh', 'Refresh', 'ad.tb.refresh')}</div>
      <table class="m3-table"><thead><tr><th>Name</th><th>Email</th><th data-x="m.col.sync">Sync status</th><th>Members</th></tr></thead><tbody>${rows.join('') || '<tr class="empty"><td colspan="4">Nothing here yet.</td></tr>'}</tbody></table>`;
    },

    shared() {
      return `${crumb('Shared mailboxes')}<h1>Shared mailboxes</h1><p class="m3-sub" data-x="m.nav.shared">A mailbox several people open from their own Outlook — for addresses like accounts@ or info@. No licence or password of its own.</p>
      <div class="m3-cmd">${cmd('addshared', 'add', 'Add a shared mailbox', 'm.sm.add')}${cmd('refresh', 'refresh', 'Refresh', 'ad.tb.refresh')}</div>
      <table class="m3-table"><thead><tr><th>Name</th><th>Email</th><th>Members</th></tr></thead><tbody>${S.state.shared.map(s => `<tr data-act="fly" data-kind="shared" data-id="${s.id}" data-x="m.sm.row"><td>${coin('mail')}${h(s.name)}</td><td>${h(s.email)}</td><td>${s.members.length}</td></tr>`).join('')}</tbody></table>`;
    },

    roles() {
      return `${crumb('Role assignments')}<h1>Role assignments</h1><p class="m3-sub" data-x="m.nav.roles">Admin roles decide what each IT person is allowed to change. Give the smallest role that gets the job done.</p>
      <table class="m3-table"><thead><tr><th>Role</th><th>What it can do</th><th>Assigned to</th></tr></thead><tbody>${S.ROLES.map(r => { const who = S.m365Users().filter(u => u.roles.includes(r.id)); return `<tr data-x="${r.x}"><td class="nowrap">${coin('shield')}<b>${h(r.id)}</b></td><td>${h(r.desc)}</td><td>${who.map(u => h(u.display)).join(', ') || '<span class="muted">Nobody</span>'}</td></tr>`; }).join('')}</tbody></table>
      <p class="muted" style="margin-top:10px">To assign a role: Users › Active users › pick the user › Account › Manage roles.</p>`;
    },

    licenses() {
      return `${crumb('Licenses')}<h1>Licenses</h1><p class="m3-sub" data-x="m.nav.licenses">Subscriptions the company pays for each month. A user can only use a product while a licence for it is assigned to them.</p>
      <table class="m3-table"><thead><tr><th>Product</th><th>Includes</th><th>Assigned</th><th>Available</th></tr></thead><tbody>${S.LICENSES.map(l => { const used = S.licUsed(l.id); return `<tr data-act="fly" data-kind="lic" data-id="${l.id}" data-x="m.lic.row"><td><b>${h(l.name)}</b></td><td class="muted">${h(l.apps)}</td><td><div class="licbar"><i><b style="width:${Math.min(100, used / l.total * 100)}%"></b></i><em>${used}/${l.total}</em></div></td><td>${l.total - used <= 0 ? '<span class="bad">0</span>' : l.total - used}</td></tr>`; }).join('')}</tbody></table>`;
    },

    health() {
      return `${crumb('Service health')}<h1>Service health</h1><p class="m3-sub" data-x="m.nav.health">Microsoft's own status for each cloud service. Check here first when several people report the same problem at once.</p>
      <table class="m3-table"><thead><tr><th>Service</th><th>Status</th><th>Details</th></tr></thead><tbody>${HEALTH.map(r => `<tr data-x="${r[1] === 'ok' ? 'm.h.row' : 'm.h.advisory'}"><td>${h(r[0])}</td><td class="nowrap">${r[1] === 'ok' ? '<span class="dot"></span>Healthy' : '<span class="dot warn"></span>Advisory'}</td><td>${h(r[2])}</td></tr>`).join('')}</tbody></table>`;
    }
  };

  function userRows() {
    const q = ui.q.toLowerCase();
    const list = S.m365Users().filter(u => {
      if (q && !(u.display + ' ' + S.upn(u)).toLowerCase().includes(q)) return false;
      return ui.filter === 'all' || (ui.filter === 'lic' && u.licenses.length) || (ui.filter === 'unlic' && !u.licenses.length) || (ui.filter === 'blocked' && !u.enabled) || (ui.filter === 'cloud' && u.cloudOnly) || (ui.filter === 'sync' && !u.cloudOnly);
    }).sort((a, b) => a.display.localeCompare(b.display));
    // Each row: a selection circle, the name, and the two quick actions that appear when you point at the row
    return list.map(u => `<tr data-act="fly" data-kind="user" data-id="${u.id}" data-x="m.u.row" class="${ui.fly && ui.fly.id === u.id ? 'sel' : ''}"><td class="selc"><span class="selcirc">${S.fi('check', 11)}</span></td><td><div class="nm"><span class="nm-t">${h(u.display)}</span><span class="rowacts"><button data-act="rowreset" data-id="${u.id}" data-x="m.u.reset" title="Reset a password">${S.fi('key', 16)}</button><button data-act="rowmenu" data-id="${u.id}" data-x="m.u.more" title="More actions">${S.fi('more', 16)}</button></span></div></td><td>${h(S.upn(u))}</td><td class="${u.licenses.length ? '' : 'muted'}">${h(licNames(u))}</td><td>${signin(u)}</td><td>${syncTxt(u)}</td></tr>`).join('') || '<tr class="empty"><td colspan="6">No users match.</td></tr>';
  }

  // ---------------------------------------------------------------------------
  // Details panels (they slide in from the right)
  // ---------------------------------------------------------------------------
  const sect = (title, body, x, manage) => `<div class="fsec" data-x="${x}"><h4>${title}</h4><div>${body}</div>${manage ? `<button class="lnk" data-act="${manage[0]}">${manage[1]}</button>` : ''}</div>`;

  function flyHtml() {
    const f = ui.fly;
    if (f.kind === 'user') return userFly(S.obj(f.id));
    if (f.kind === 'add') return addUserFly();
    if (f.kind === 'group') {
      const g = S.state.cloudGroups.find(x => x.id === f.id);
      return `<div class="fhead"><span class="ava">${S.fi(g.kind === 'm365' ? 'people' : 'mail', 22)}</span><div><h2>${h(g.name)}</h2><p>${g.kind === 'm365' ? 'Microsoft 365 group (Team)' : 'Distribution list'} · ${h(g.email)}</p></div></div>
        <p class="muted">${h(g.desc)}</p>${memberList(g.members, 'm.g.members')}<div class="factions">${cmd('addmember', 'add', 'Add members', 'm.g.addmember')}${cmd('delgroup', 'trash', 'Delete group', 'm.g.delete')}</div>`;
    }
    if (f.kind === 'adgroup') {
      const g = S.obj(f.id);
      return `<div class="fhead"><span class="ava">${S.fi('shield', 22)}</span><div><h2>${h(g.name)}</h2><p>Security group · synced from on-premises</p></div></div>
        <div class="banner" data-x="m.g.synced">${S.fi('info', 16)}<span>This group is managed in your on-premises Active Directory. Membership can only be changed there. <button class="lnk" data-act="openad">Open in Active Directory</button></span></div>
        <p class="muted">${h(g.desc)}</p>${memberList(g.members, 'm.g.members', true)}`;
    }
    if (f.kind === 'shared') {
      const s = S.state.shared.find(x => x.id === f.id);
      return `<div class="fhead"><span class="ava">${S.fi('mail', 22)}</span><div><h2>${h(s.name)}</h2><p>Shared mailbox · ${h(s.email)}</p></div></div>
        <p class="muted" data-x="m.sm.members">Members get <b>Full Access</b> (read and manage) and <b>Send As</b> (reply as ${h(s.email)}).</p>${memberList(s.members, 'm.sm.members')}<div class="factions">${cmd('addmember', 'add', 'Add members', 'm.sm.members')}</div>`;
    }
    const l = lic(f.id), who = S.m365Users().filter(u => u.licenses.includes(l.id));
    return `<div class="fhead"><span class="ava">${S.fi('card', 22)}</span><div><h2>${h(l.name)}</h2><p>${S.licUsed(l.id)} of ${l.total} assigned</p></div></div><p class="muted">${h(l.apps)}</p>
      <h4 class="fh">Users with this licence</h4><div class="mlist">${who.map(u => `<div class="mrow"><span class="ava sm">${h(initials(u))}</span><span>${h(u.display)}</span></div>`).join('') || '<div class="muted">Nobody yet.</div>'}</div>`;
  }

  function memberList(ids, x, readOnly) {
    return `<h4 class="fh" data-x="${x}">Members (${ids.length})</h4><div class="mlist" data-x="${x}">${ids.map(id => { const u = S.obj(id); return u ? `<div class="mrow"><span class="ava sm">${h(initials(u))}</span><span>${h(u.display)}<em>${h(u.title)}</em></span>${readOnly ? '' : `<button class="x" data-act="rmmember" data-id="${id}" title="Remove">${S.fi('close', 12)}</button>`}</div>` : ''; }).join('') || '<div class="muted">No members.</div>'}</div>`;
  }

  function userFly(u) {
    const tabs = [['account', 'Account', 'm.tab.account'], ['devices', 'Devices', 'm.tab.devices'], ['licenses', 'Licenses and apps', 'm.tab.licenses'], ['mail', 'Mail', 'm.tab.mail'], ['onedrive', 'OneDrive', 'm.tab.onedrive']];
    const groups = S.state.cloudGroups.filter(g => g.members.includes(u.id)).map(g => h(g.name)).concat(S.groupsOf(u.id).map(g => h(g.name) + ' <span class="muted">(synced)</span>'));
    const mgr = S.obj(u.manager);
    let body;
    if (ui.tab === 'account') body =
      sect('Username and email', `${h(S.upn(u))}${u.aliases.length ? '<br><span class="muted">Aliases: ' + u.aliases.map(h).join(', ') + '</span>' : ''}`, 'm.u.username', ['alias', 'Manage username and email']) +
      sect('Contact information', `${h(u.display)}<br><span class="muted">${h(u.title || 'No job title')} · ${h(u.dept || 'No department')}${mgr ? ' · reports to ' + h(mgr.display) : ''}</span>`, 'm.u.contact', ['contact', 'Manage contact information']) +
      sect('Groups', groups.join('<br>') || '<span class="muted">Not in any group</span>', 'm.u.groups', ['mgroups', 'Manage groups']) +
      sect('Roles', u.roles.map(h).join('<br>') || 'No administrator access', 'm.u.roles', ['roles', 'Manage roles']) +
      `<div class="fsec" data-x="m.u.mfa"><h4>Multifactor authentication</h4><div>${mfaText(u)}</div><button class="lnk" data-act="mfa" data-x="m.u.mfareset">Require re-register MFA</button><button class="lnk" data-act="signout" data-x="m.u.signout">Sign out of all sessions</button></div>` +
      sect('Last sign-in', `${S.fmtDate(u.lastLogon)}${u.sessionsRevoked ? `<br><span class="muted">All sessions revoked ${S.fmtDate(u.sessionsRevoked)}</span>` : ''}`, 'm.u.lastsignin');
    else if (ui.tab === 'devices') {
      // The PCs assigned to this person in Active Directory show up here as hybrid-joined devices
      const pcs = S.all('computer').filter(c => c.user === u.id);
      body = `<div class="fsec" data-x="m.tab.devices"><h4>Devices</h4>${pcs.length ? `<div class="mlist">${pcs.map(c => `<div class="mrow">${coin('device')}<span>${h(c.name)}<em>${h(c.os)} · Microsoft Entra hybrid joined · ${c.enabled ? 'Enabled' : 'Disabled'}</em></span></div>`).join('')}</div>` : '<span class="muted">No devices are registered to this user.</span>'}</div>
        <p class="muted" style="margin-top:10px">Day-to-day device work (wipe, compliance, apps) is done in the Intune admin center.</p>`;
    }
    else if (ui.tab === 'licenses') body =
      `<div class="fsec" data-x="m.tab.licenses"><label>Select location<select disabled><option>United Kingdom</option></select></label><h4 style="margin-top:12px">Licenses (${u.licenses.length})</h4>${S.LICENSES.map(l => { const left = l.total - S.licUsed(l.id); return `<label class="licrow" data-x="m.lic.item"><input type="checkbox" class="licck" value="${l.id}" ${u.licenses.includes(l.id) ? 'checked' : ''}><span><b>${h(l.name)}</b><em>${left} of ${l.total} licences available · ${h(l.apps)}</em></span></label>`; }).join('')}
       <button class="btn primary" data-act="savelic" data-x="m.lic.save">Save changes</button></div>`;
    else if (ui.tab === 'onedrive') body = !u.licenses.some(id => /OneDrive/.test(lic(id).apps))
      ? `<div class="banner warn" data-x="m.tab.onedrive">${S.fi('warn', 16)}<span>This user has no licence that includes OneDrive, so they have no cloud file storage.</span></div>`
      : sect('Get access to files', u.odLink ? `Link created:<br><code>https://brightwave-sim-my.sharepoint.com/personal/${h(S.upn(u).replace(/[@.]/g, '_'))}</code>` : 'Create a link that opens this user\'s OneDrive files — for example so a manager can collect a leaver\'s documents.', 'm.od.access', ['odlink', 'Create link to files']) +
      sect('Storage used', `${(u.display.length * 7 + u.sam.length * 3) % 60 + 2} GB of 1 TB`, 'm.od.storage') +
      sect('Sharing', 'Let people outside your organisation access files: <b>Allowed</b> (organisation default)', 'm.od.storage');
    else body = !S.hasMailbox(u)
      ? `<div class="banner warn" data-x="m.mail.none">${S.fi('warn', 16)}<span>This user doesn't have an Exchange Online licence, so they have no mailbox. Assign a licence that includes Exchange on the <b>Licenses and apps</b> tab.</span></div>`
      : sect('Mailbox permissions', (S.state.shared.filter(s => s.members.includes(u.id)).map(s => `Has access to <b>${h(s.email)}</b>`).join('<br>') || '<span class="muted">No access to any shared mailbox</span>'), 'm.mail.perm', ['gotoshared', 'Go to shared mailboxes']) +
      sect('Email forwarding', u.forwardTo && S.obj(u.forwardTo) ? `Forwarding to <b>${h(S.obj(u.forwardTo).display)}</b>` : 'None', 'm.mail.fwd', ['fwd', 'Manage email forwarding']) +
      sect('Automatic replies', u.autoReply ? `On — "${h(u.autoReply)}"` : 'Off', 'm.mail.auto', ['auto', 'Manage automatic replies']);

    return `<div class="fhead"><span class="ava">${h(initials(u))}</span><div><h2>${h(u.display)}</h2><p>${h(u.title || '')}${u.dept ? ' · ' + h(u.dept) : ''}</p><p>${u.enabled ? '<span class="dot"></span>Sign-in allowed' : signin(u)} · ${u.cloudOnly ? 'Cloud-only' : 'Synced from on-premises'}</p></div></div>
      <div class="factions">${cmd('reset', 'key', 'Reset password', 'm.u.reset')}${cmd('block', 'block', u.enabled ? 'Block sign-in' : 'Unblock sign-in', 'm.u.block')}${cmd('deluser', 'trash', 'Delete user', 'm.u.delete')}</div>
      ${u.cloudOnly ? '' : `<div class="banner" data-x="m.u.synced">${S.fi('info', 16)}<span>This user is synchronized from your on-premises Active Directory. Name, sign-in block and deletion are managed there. <button class="lnk" data-act="openad">Open in Active Directory</button></span></div>`}
      <div class="m3-tabs">${tabs.map(t => `<button class="${ui.tab === t[0] ? 'on' : ''}" data-act="tab" data-id="${t[0]}" data-x="${t[2]}">${t[1]}</button>`).join('')}</div>${body}`;
  }

  // "Add a user" is a wizard that covers most of the page, with its steps listed down the left.
  function addUserFly() {
    const a = ui.add, upn = a.user + '@' + S.MAIL, L = a.lic && lic(a.lic);
    const steps = ['Basics', 'Product licenses', 'Optional settings', 'Finish'];
    const val = f => h(a[f]);
    let body;
    if (a.done) body = `<h3>${st('ok', 'success', h(a.done.display) + ' added to active users')}</h3><p class="muted">The user now appears in your list of active users. Pass the sign-in details on securely.</p>
      <div class="fsec"><h4>User details</h4>Display name: ${h(a.done.display)}<br>Username: <code>${h(a.done.upn)}</code><div class="temp" data-x="m.pw.temp">Password: <code>${a.done.pw}</code></div></div>
      <div class="fsec"><h4>Licenses</h4>${L ? h(L.name) : 'No product licence assigned'}</div>`;
    else if (a.step === 0) body = `<h3>Set up the basics</h3><p class="muted">To get started, fill out some basic information about who you're adding as a user.</p>
      <div class="banner" data-x="m.add.cloud">${S.fi('info', 16)}<span>At Brightwave, employees are created in <b>Active Directory</b> and sync up to here. Use this form only for cloud-only accounts such as external contractors.</span></div>
      <div class="row2"><label data-x="ad.f.name">First name<input type="text" data-af="first" value="${val('first')}"></label><label data-x="ad.f.name">Last name<input type="text" data-af="last" value="${val('last')}"></label></div>
      <label data-x="ad.f.display">Display name *<input type="text" data-af="display" value="${val('display')}"></label>
      <label data-x="m.u.username">Username *<span class="inline"><input type="text" data-af="user" value="${val('user')}"><input type="text" value="@${h(S.MAIL)}" disabled></span></label>
      <label class="ck" data-x="m.pw.auto"><input type="checkbox" checked disabled> Automatically create a password</label>
      <label class="ck" data-x="m.pw.require"><input type="checkbox" data-af="must" ${a.must ? 'checked' : ''}> Require this user to change their password when they first sign in</label>`;
    else if (a.step === 1) body = `<h3>Assign product licenses</h3><p class="muted">Assign the licenses you'd like this user to have.</p>
      <label data-x="m.tab.licenses">Select location *<select disabled><option>United Kingdom</option></select></label><h4 class="fh" data-x="m.tab.licenses">Licenses</h4>
      ${S.LICENSES.map(l => `<label class="licrow" data-x="m.lic.item"><input type="radio" name="al" data-af="lic" value="${l.id}" ${a.lic === l.id ? 'checked' : ''}><span><b>${h(l.name)}</b><em>${l.total - S.licUsed(l.id)} of ${l.total} licences available</em></span></label>`).join('')}
      <label class="licrow" data-x="m.tab.licenses"><input type="radio" name="al" data-af="lic" value="" ${a.lic ? '' : 'checked'}><span><b>Create user without product license (not recommended)</b><em>They may have limited or no access to Microsoft 365 until you assign a product license.</em></span></label>`;
    else if (a.step === 2) body = `<h3>Optional settings</h3><p class="muted">You can choose what role you'd like to assign for this user, and fill in additional profile information.</p>
      <div class="fsec" data-x="m.u.roles"><h4>Roles</h4><label class="ck"><input type="radio" checked disabled> User (no admin center access)</label><label class="ck"><input type="radio" disabled> Admin center access</label><p class="muted">Admin roles are added afterwards from the user's Account tab › Manage roles.</p></div>
      <div class="fsec" data-x="ad.f.org"><h4>Profile info</h4><label>Job title<input type="text" data-af="title" value="${val('title')}"></label><label>Department<input type="text" data-af="dept" value="${val('dept')}"></label></div>`;
    else body = `<h3>Review and finish</h3><p class="muted">Review all the info and settings for this user before you finish adding them.</p>
      <div class="fsec"><h4>Display and username</h4>${val('display')}<br>${h(upn)}<button class="lnk" data-act="addgo" data-id="0">Edit</button></div>
      <div class="fsec"><h4>Password</h4>Type: Auto-generated${a.must ? '<br>The user must change it at first sign-in' : ''}</div>
      <div class="fsec"><h4>Product licenses</h4>${L ? h(L.name) : 'Create user without product license'}<button class="lnk" data-act="addgo" data-id="1">Edit</button></div>
      <div class="fsec"><h4>Roles (default)</h4>User (no admin center access)</div>
      <div class="fsec"><h4>Profile info</h4>${val('title') || '<span class="muted">No job title</span>'}${a.dept ? ' · ' + val('dept') : ''}<button class="lnk" data-act="addgo" data-id="2">Edit</button></div>`;
    const foot = a.done ? '<button class="btn primary" data-act="closefly">Close</button>'
      : `${a.step ? '<button class="btn" data-act="addback">Back</button>' : ''}<button class="btn primary" data-act="${a.step === 3 ? 'createuser' : 'addnext'}">${a.step === 3 ? 'Finish adding' : 'Next'}</button><span class="grow"></span><button class="btn" data-act="closefly">Cancel</button>`;
    return `<div class="wiz"><h2 class="wiz-head">Add a user</h2><div class="wiz-main"><ol class="wiz-steps" data-x="m.add.steps">${steps.map((s, i) => `<li class="${a.done || i < a.step ? 'done' : i === a.step ? 'on' : ''}"><i></i>${s}</li>`).join('')}</ol><div class="wiz-body ffrm" data-scroll="m3wiz">${body}</div></div><div class="wiz-foot">${foot}</div></div>`;
  }

  // ---------------------------------------------------------------------------
  // Actions
  // ---------------------------------------------------------------------------
  const cur = () => S.obj(ui.fly.id);
  const openUser = (id, tab) => { ui.fly = { kind: 'user', id }; ui.tab = tab || 'account'; S.render(); };
  let shownFly = null;
  const flyKey = () => ui.fly ? ui.fly.kind + ':' + (ui.fly.id || '') : null;
  const acts = {
    page(d) {
      // Entra, Exchange and Intune are full portals of their own: the link opens them, as it opens a new browser tab in real life.
      const portal = { 'ac-entra': 'entra', 'ac-exchange': 'exchange', 'ac-intune': 'intune' }[d.id];
      if (portal && S.views[portal]) return S.go(portal);
      ui.page = d.id; ui.fly = null; ui.bar = null; S.render(); },
    refresh() { bar('info', 'The list was refreshed.'); S.render(); },
    gtab(d) { ui.gtab = d.id; ui.fly = null; S.render(); },
    fly(d) { ui.fly = { kind: d.kind, id: d.id }; ui.tab = 'account'; S.render(); },
    tab(d) { ui.tab = d.id; S.render(); },
    closefly() { ui.fly = null; S.render(); },
    closebar() { ui.bar = null; S.render(); },
    bell() { ui.bell = !ui.bell; S.render(); },
    navmin() { ui.navMin = !ui.navMin; S.render(); },
    navsec(d) { if (ui.navMin) ui.navMin = false; else ui.closed[d.id] = !ui.closed[d.id]; S.render(); },
    openad() { S.adShow(ui.fly.id); },
    gotoshared() { ui.page = 'shared'; ui.fly = null; S.render(); },

    // Quick actions on a row of the users list
    rowreset(d) { openUser(d.id); acts.reset(); },
    cmdreset() { if (ui.fly && ui.fly.kind === 'user') acts.reset(); else { bar('info', 'Select a user in the list first, then choose <b>Reset password</b>.'); S.render(); } },
    rowmenu(d, e) {
      const u = S.obj(d.id), go = name => () => { openUser(d.id); acts[name](); };
      S.ctx(e, [
        { label: 'Reset password', x: 'm.u.reset', onClick: go('reset') },
        { label: 'Manage product licenses', x: 'm.tab.licenses', onClick: () => openUser(d.id, 'licenses') },
        { label: 'Manage groups', x: 'm.u.groups', onClick: go('mgroups') },
        { label: 'Manage roles', x: 'm.u.roles', onClick: go('roles') },
        { sep: 1 },
        { label: u.enabled ? 'Block sign-in' : 'Unblock sign-in', x: 'm.u.block', onClick: go('block') },
        { label: 'Delete user', x: 'm.u.delete', onClick: go('deluser') }
      ], e.target.closest('button'), 'fl');
    },

    // --- Add a user wizard ---
    adduser() { ui.page = 'users'; ui.bar = null; ui.add = { step: 0, first: '', last: '', display: '', user: '', title: '', dept: '', must: true, lic: '', touched: {}, done: null }; ui.fly = { kind: 'add' }; S.render(); },
    addback() { ui.add.step--; S.render(); },
    addgo(d) { ui.add.step = +d.id; S.render(); },
    addnext() {
      const a = ui.add, stop = (t, msg) => { S.alert(t, msg, 'fluent', 'error'); };
      if (a.step === 0) {
        a.display = a.display.trim() || (a.first + ' ' + a.last).trim(); a.user = a.user.trim().toLowerCase();
        if (!a.display || !a.user) return stop('Missing details', 'Enter at least a display name and a username.');
        if (!/^[a-z0-9._-]+$/.test(a.user)) return stop('Invalid username', 'Usernames can contain letters, numbers, dots, hyphens and underscores only.');
        if (S.all('user').some(x => S.upn(x) === a.user + '@' + S.MAIL)) return stop('Username taken', `<b>${h(a.user + '@' + S.MAIL)}</b> is already in use.`);
      }
      if (a.step === 1 && a.lic && S.licUsed(a.lic) >= lic(a.lic).total) { S.explain('m.lic.none', true); return stop('No licences available', `There are no ${h(lic(a.lic).name)} licences left.`); }
      a.step++; S.render();
    },
    createuser() {
      const a = ui.add, upn = a.user + '@' + S.MAIL, licId = a.lic;
      if (licId && S.licUsed(licId) >= lic(licId).total) { S.explain('m.lic.none', true); return S.alert('No licences available', `There are no ${h(lic(licId).name)} licences left.`, 'fluent', 'error'); }
      const u = {
        id: S.uid('c'), type: 'user', first: a.first.trim(), last: a.last.trim(), display: a.display, sam: a.user, parent: null, title: a.title.trim(), dept: a.dept.trim(), manager: null, office: 'Remote', phone: '', desc: '',
        enabled: true, locked: false, badPwd: 0, mustChange: a.must, cannotChange: false, pwdNeverExpires: false, pwdLastSet: null, lastLogon: null, created: new Date().toISOString(), expires: null, pwdResets: 0,
        cloudOnly: true, upn, licenses: licId ? [licId] : [], mfa: 'not-registered', roles: [], aliases: [], forwardTo: null, autoReply: '', sessionsRevoked: null
      };
      S.state.objects.push(u);
      a.done = { display: a.display, upn, pw: tempPw() };
      S.did(`Created cloud-only user ${a.display}`, `<p>The account exists only in Microsoft Entra ID — there is no matching object in Active Directory, so this person cannot log on to a domain PC or reach file shares.</p>${licId ? `<p>A ${h(lic(licId).name)} licence was assigned.</p>` : '<p><gl-i class=warn></gl-i> No licence was assigned, so the user can sign in but has no mailbox, Teams or Office apps.</p>'}<p>On first sign-in they will be asked to register MFA.</p>`);
      S.commit();
    },

    reset() {
      const u = cur();
      S.modal({
        title: 'Reset password', theme: 'panel', width: 440,
        body: `<div class="ffrm"><div class="fhead"><span class="ava">${h(initials(u))}</span><div><h2>${h(u.display)}</h2><p>${h(S.upn(u))}</p></div></div>
          <label class="ck" data-x="m.pw.auto"><input type="checkbox" checked disabled> Automatically create a password</label>
          <label class="ck" data-x="m.pw.require"><input type="checkbox" id="mrp-must" checked> Require this user to change their password when they first sign in</label>
          <label class="ck"><input type="checkbox" disabled> Email the sign-in info to me</label></div>`,
        buttons: [{
          label: 'Reset password', primary: true, onClick: m => {
            const must = m.$('#mrp-must').checked, pw = tempPw();
            u.pwdResets++; u.mustChange = must; u.pwdLastSet = must ? null : new Date().toISOString();
            S.did(`Reset Microsoft 365 password for ${u.display}`, `<p>Microsoft Entra generated a temporary password and invalidated the old one.</p>${u.cloudOnly ? '<p>This is a cloud-only account, so the password lives only in Entra ID.</p>' : '<p>This account is synced from Active Directory. Because <b>password writeback</b> is enabled, Entra Connect wrote the new password back to the on-premises domain controller too — so it also works on the user\'s Windows logon.</p>'}<p>Resetting a password does <b>not</b> end sessions that are already signed in. If the account may be compromised, also use <b>Sign out of all sessions</b>.</p>`);
            bar('ok', `The password for <b>${h(u.display)}</b> was reset.`);
            S.commit();
            S.modal({ title: 'Password has been reset', theme: 'panel', width: 440, body: `<div class="ffrm"><p>${st('ok', 'success', 'Password reset for <b>&nbsp;' + h(u.display) + '</b>')}</p><p>Username: <code>${h(S.upn(u))}</code></p><div class="temp" data-x="m.pw.temp">Temporary password: <code>${pw}</code></div><p class="muted">Give this to the user securely — by phone after verifying who they are, or via their manager. Never email it to the mailbox they are locked out of.</p></div>`, buttons: [{ label: 'Close', primary: true }] });
          }
        }, { label: 'Cancel' }]
      });
    },

    block() {
      const u = cur();
      if (!u.cloudOnly) return syncedOnly('block or unblock sign-in');
      if (u.id === 'c-bg') return S.alert('Emergency access account', 'This is the break-glass account. It must stay enabled so the company can still get in if everything else fails.', 'fluent', 'error');
      u.enabled = !u.enabled;
      S.did(`${u.enabled ? 'Unblocked' : 'Blocked'} sign-in for ${u.display}`, u.enabled ? '<p>The account can sign in to Microsoft 365 again.</p>' : '<p>New sign-ins to every Microsoft 365 service are refused. Their mailbox, files and licence are untouched. Existing sessions are signed out within about 60 minutes — use <b>Sign out of all sessions</b> to speed that up.</p>');
      bar('ok', `<b>${h(u.display)}</b> is now ${u.enabled ? 'allowed to sign in' : 'blocked from signing in'}.`);
      S.commit();
    },

    deluser() {
      const u = cur();
      if (!u.cloudOnly) return syncedOnly('delete this user');
      if (u.id === 'c-bg') return S.alert('Emergency access account', 'The break-glass account must never be deleted.', 'fluent', 'error');
      S.confirm('Delete this user?', `<b>${h(u.display)}</b> will lose access immediately. Their licence is freed up and their mailbox and OneDrive are kept for 30 days in case you need to restore the account.`, () => {
        const copy = Object.assign({}, u, { deletedAt: new Date().toISOString() });
        S.purge(u.id); S.state.deleted.push(copy); ui.fly = null;
        S.did(`Deleted cloud user ${copy.display}`, '<p>The account moved to <b>Deleted users</b>. For 30 days it can be restored with mailbox, OneDrive files and group memberships intact. After that it is purged permanently.</p><p>The licence it was using is available again straight away.</p>');
        bar('ok', `<b>${h(copy.display)}</b> was deleted. You can restore the account from Deleted users for 30 days.`);
        S.commit();
      }, 'fluent');
    },

    restore(d) {
      const u = S.state.deleted.find(x => x.id === d.id);
      S.state.deleted = S.state.deleted.filter(x => x.id !== d.id);
      delete u.deletedAt;
      const short = u.licenses.filter(id => S.licUsed(id) >= lic(id).total);
      u.licenses = u.licenses.filter(id => !short.includes(id));
      S.state.objects.push(u);
      S.did(`Restored ${u.display}`, `<p>The account is active again with its mailbox and files.</p>${short.length ? '<p><gl-i class=warn></gl-i> Some licences could not be re-assigned because none were available.</p>' : ''}<p>Group memberships have to be checked manually after a restore.</p>`);
      bar(short.length ? 'warn' : 'ok', `<b>${h(u.display)}</b> was restored.${short.length ? ' Some licences could not be re-assigned.' : ''}`);
      S.commit();
    },

    savelic() {
      const u = cur(), want = S.$$('.licck:checked').map(c => c.value);
      const add = want.filter(id => !u.licenses.includes(id)), rem = u.licenses.filter(id => !want.includes(id));
      const none = add.find(id => S.licUsed(id) >= lic(id).total);
      if (none) { S.explain('m.lic.none', true); return S.alert('No licences available', `There are no <b>${h(lic(none).name)}</b> licences left.<br><br>Free one up (for example from a leaver) or ask the Billing administrator to buy more.`, 'fluent', 'error'); }
      if (!add.length && !rem.length) { bar('info', 'There were no licence changes to save.'); return S.render(); }
      u.licenses = want;
      S.did(`Changed licences for ${u.display}`, `<ul>${add.map(id => `<li><b>Assigned</b> ${h(lic(id).name)} — unlocks: ${h(lic(id).apps)}.</li>`).join('')}${rem.map(id => `<li><b>Removed</b> ${h(lic(id).name)}. ${lic(id).exchange ? 'The mailbox is disconnected and kept for 30 days before it is deleted.' : ''}</li>`).join('')}</ul><p>${add.some(id => lic(id).exchange) ? 'A new mailbox is created automatically within a few minutes. ' : ''}Apps pick up the change the next time the user signs in (Teams/Office can take up to an hour).</p>`);
      bar('ok', `Licence changes for <b>${h(u.display)}</b> were saved.`);
      S.commit();
    },

    roles() {
      const u = cur();
      S.modal({
        title: 'Manage admin roles', theme: 'panel', width: 480,
        body: `<div class="ffrm"><p><b>${h(u.display)}</b></p>${S.ROLES.map(r => `<label class="licrow" data-x="${r.x}"><input type="checkbox" class="roleck" value="${h(r.id)}" ${u.roles.includes(r.id) ? 'checked' : ''}><span><b>${h(r.id)}</b><em>${h(r.desc)}</em></span></label>`).join('')}</div>`,
        buttons: [{
          label: 'Save changes', primary: true, onClick: m => {
            u.roles = m.$$('.roleck:checked').map(c => c.value);
            S.did(`Changed admin roles for ${u.display}`, `<p>Roles now: <b>${u.roles.map(h).join(', ') || 'none (standard user)'}</b>.</p><p>Principle of <b>least privilege</b>: give the smallest role that lets someone do their job. Every extra Global Administrator is another account that, if phished, hands over the whole company.</p>`);
            bar('ok', `Admin roles for <b>${h(u.display)}</b> were saved.`);
            S.commit();
          }
        }, { label: 'Cancel' }]
      });
    },

    mgroups() {
      const u = cur();
      S.modal({
        title: 'Manage groups', theme: 'panel', width: 460,
        body: `<div class="ffrm"><p><b>${h(u.display)}</b> — tick the cloud groups this user should be in.</p>${S.state.cloudGroups.map(g => `<label class="licrow" data-x="m.g.row"><input type="checkbox" class="grpck" value="${g.id}" ${g.members.includes(u.id) ? 'checked' : ''}><span><b>${h(g.name)}</b><em>${g.kind === 'm365' ? 'Microsoft 365 group' : 'Distribution list'} · ${h(g.email)}</em></span></label>`).join('')}<p class="muted">Security groups marked "synced" come from Active Directory and are changed there.</p></div>`,
        buttons: [{
          label: 'Save changes', primary: true, onClick: m => {
            const want = m.$$('.grpck:checked').map(c => c.value);
            S.state.cloudGroups.forEach(g => { const has = g.members.includes(u.id); if (want.includes(g.id) && !has) g.members.push(u.id); if (!want.includes(g.id) && has) g.members = g.members.filter(x => x !== u.id); });
            S.did(`Changed cloud groups for ${u.display}`, '<p>Microsoft 365 group membership gives access to that group\'s Team, SharePoint site and shared inbox. Distribution list membership just means they receive email sent to the list address.</p>');
            bar('ok', `Group membership for <b>${h(u.display)}</b> was saved.`);
            S.commit();
          }
        }, { label: 'Cancel' }]
      });
    },

    alias() {
      const u = cur();
      S.modal({
        title: 'Manage username and email', theme: 'panel', width: 440,
        body: `<div class="ffrm"><p>Primary email address and username<br><b>${h(S.upn(u))}</b></p>${u.aliases.length ? `<p>Aliases<br>${u.aliases.map(h).join('<br>')}</p>` : ''}<label data-x="m.u.alias">Add an alias (extra address that delivers to the same mailbox)<span class="inline"><input type="text" id="al"><input type="text" value="@${h(S.MAIL)}" disabled></span></label></div>`,
        buttons: [{
          label: 'Add alias', primary: true, onClick: m => {
            const a = m.$('#al').value.trim().toLowerCase();
            if (!/^[a-z0-9._-]+$/.test(a)) return false;
            const full = a + '@' + S.MAIL;
            if (S.m365Users().some(x => S.upn(x) === full || x.aliases.includes(full))) { S.alert('Address in use', 'That email address is already used by another mailbox.', 'fluent', 'error'); return false; }
            u.aliases.push(full);
            S.did(`Added email alias for ${u.display}`, `<p>Mail sent to <code>${h(full)}</code> now arrives in the same mailbox. Replies still go out from the primary address. Aliases are handy after a name change so mail to the old address keeps arriving.</p>`);
            bar('ok', `Alias <b>${h(full)}</b> was added.`);
            S.commit();
          }
        }, { label: 'Cancel' }]
      });
    },

    contact() {
      const u = cur();
      if (!u.cloudOnly) return syncedOnly('edit contact information');
      S.modal({
        title: 'Manage contact information', theme: 'panel', width: 440,
        body: `<div class="ffrm"><label data-x="ad.f.display">Display name<input type="text" id="ci-d" value="${h(u.display)}"></label><label data-x="ad.f.org">Job title<input type="text" id="ci-t" value="${h(u.title)}"></label><label data-x="ad.f.org">Department<input type="text" id="ci-p" value="${h(u.dept)}"></label></div>`,
        buttons: [{ label: 'Save changes', primary: true, onClick: m => { if (!m.$('#ci-d').value.trim()) return false; u.display = m.$('#ci-d').value.trim(); u.title = m.$('#ci-t').value; u.dept = m.$('#ci-p').value; S.did(`Updated contact info for ${u.display}`, '<p>These details appear in the Outlook address book and on the Teams profile card.</p>'); bar('ok', 'Contact information was saved.'); S.commit(); } }, { label: 'Cancel' }]
      });
    },

    mfa() {
      const u = cur();
      S.confirm('Require re-register MFA?', `<b>${h(u.display)}</b> will be asked to set up multifactor authentication again the next time they sign in. Their old authenticator app registration is removed.<br><br><b>Did you verify this person's identity first?</b>`, () => {
        u.mfa = 'reregister';
        S.did(`Required MFA re-registration for ${u.display}`, '<p>The user\'s saved authentication methods were cleared. At the next sign-in, after their password, they are walked through scanning a new QR code with the Microsoft Authenticator app.</p><p>This is the fix for "I got a new phone" or "I lost my phone". It is also a favourite trick of attackers pretending to be staff — always confirm identity (call back on a known number, or check with their manager) before doing it.</p>');
        bar('ok', `<b>${h(u.display)}</b> must register multifactor authentication again at the next sign-in.`);
        S.commit();
      }, 'fluent');
    },

    signout() {
      const u = cur();
      u.sessionsRevoked = new Date().toISOString();
      S.did(`Signed ${u.display} out of all sessions`, '<p>All refresh tokens were revoked. Every device and app — Outlook, Teams, phone, browser — must sign in again with the current password and MFA within about an hour.</p><p>Do this whenever an account might be compromised or a device is lost: changing the password alone does not kick out someone who is already signed in.</p>');
      bar('ok', `<b>${h(u.display)}</b> will be signed out of all Microsoft 365 sessions within an hour.`);
      S.commit();
    },

    odlink() {
      const u = cur();
      u.odLink = true;
      S.did(`Created a link to ${u.display}'s OneDrive`, '<p>You were made an owner of this person\'s OneDrive and given a link that opens it in the browser. From there files can be copied to a manager or to a team site.</p><p>Opening someone else\'s files needs approval from HR or their manager, and every use is recorded in the audit log. After a leaver\'s account is deleted, OneDrive keeps the files for 30 days by default.</p>');
      bar('ok', `A link to <b>${h(u.display)}</b>'s OneDrive files was created.`);
      S.commit();
    },

    fwd() {
      const u = cur();
      S.modal({
        title: 'Manage email forwarding', theme: 'panel', width: 440,
        body: `<div class="ffrm"><label data-x="m.mail.fwd">Forward all email sent to this mailbox to<select id="fw"><option value="">(no forwarding)</option>${S.m365Users().filter(x => x.id !== u.id && S.hasMailbox(x)).map(x => `<option value="${x.id}" ${u.forwardTo === x.id ? 'selected' : ''}>${h(x.display)}</option>`).join('')}</select></label><label class="ck"><input type="checkbox" checked disabled> Keep a copy of forwarded email in this mailbox</label></div>`,
        buttons: [{
          label: 'Save changes', primary: true, onClick: m => {
            u.forwardTo = m.$('#fw').value || null;
            S.did(`${u.forwardTo ? 'Set' : 'Removed'} email forwarding for ${u.display}`, u.forwardTo ? `<p>Every new message for ${h(u.first)} is now also delivered to <b>${h(S.obj(u.forwardTo).display)}</b>. A copy stays in the original mailbox.</p><p>Forwarding needs a manager's or HR's approval — it exposes someone's email to another person. Forwarding to <i>external</i> addresses is a classic sign of a hacked mailbox.</p>` : '<p>Forwarding was turned off. Mail is delivered only to the original mailbox again.</p>');
            bar('ok', `Email forwarding for <b>${h(u.display)}</b> was ${u.forwardTo ? 'saved' : 'turned off'}.`);
            S.commit();
          }
        }, { label: 'Cancel' }]
      });
    },

    auto() {
      const u = cur();
      S.modal({
        title: 'Manage automatic replies', theme: 'panel', width: 440,
        body: `<div class="ffrm"><label data-x="m.mail.auto">Reply automatically with this message (leave empty to turn off)<textarea id="ar" rows="5">${h(u.autoReply)}</textarea></label></div>`,
        buttons: [{ label: 'Save changes', primary: true, onClick: m => { u.autoReply = m.$('#ar').value.trim(); S.did(`${u.autoReply ? 'Turned on' : 'Turned off'} automatic replies for ${u.display}`, '<p>Also called "out of office". Admins set it on someone\'s behalf when they are unexpectedly away and cannot do it themselves.</p>'); bar('ok', `Automatic replies for <b>${h(u.display)}</b> were ${u.autoReply ? 'turned on' : 'turned off'}.`); S.commit(); } }, { label: 'Cancel' }]
      });
    },

    addmember() {
      const f = ui.fly, t = f.kind === 'shared' ? S.state.shared.find(x => x.id === f.id) : S.state.cloudGroups.find(x => x.id === f.id);
      S.pick({
        title: 'Add members', theme: 'panel', items: S.m365Users().filter(u => !t.members.includes(u.id) && (f.kind !== 'shared' || S.hasMailbox(u))).map(u => ({ id: u.id, label: u.display, sub: S.upn(u) })),
        onPick: ids => {
          t.members = t.members.concat(ids);
          S.did(`Added ${ids.length} member${ids.length > 1 ? 's' : ''} to ${t.name}`, f.kind === 'shared'
            ? `<p>${ids.map(id => h(S.obj(id).display)).join(', ')} now ${ids.length > 1 ? 'have' : 'has'} <b>Full Access</b> and <b>Send As</b> on ${h(t.email)}.</p><p>The shared mailbox appears automatically in their Outlook (auto-mapping) — usually within 30–60 minutes, after Outlook is restarted. They use their own password; a shared mailbox has none.</p>`
            : `<p>${ids.map(id => h(S.obj(id).display)).join(', ')} added to ${h(t.name)}. ${t.kind === 'm365' ? 'They gain access to the Team, its files and its shared inbox.' : 'They will now receive mail sent to ' + h(t.email) + '.'}</p>`);
          bar('ok', `${ids.length} member${ids.length > 1 ? 's were' : ' was'} added to <b>${h(t.name)}</b>.`);
          S.commit();
        }
      });
    },

    rmmember(d) {
      const f = ui.fly, t = f.kind === 'shared' ? S.state.shared.find(x => x.id === f.id) : S.state.cloudGroups.find(x => x.id === f.id);
      t.members = t.members.filter(x => x !== d.id);
      S.did(`Removed ${S.obj(d.id).display} from ${t.name}`, '<p>Access is removed. For a shared mailbox it disappears from the person\'s Outlook after its next restart.</p>');
      bar('ok', `<b>${h(S.obj(d.id).display)}</b> was removed from ${h(t.name)}.`);
      S.commit();
    },

    delgroup() {
      const g = S.state.cloudGroups.find(x => x.id === ui.fly.id);
      S.confirm('Delete group?', `Delete <b>${h(g.name)}</b>? For a Microsoft 365 group this also removes its Team, files and conversations (recoverable for 30 days).`, () => {
        S.state.cloudGroups = S.state.cloudGroups.filter(x => x.id !== g.id); ui.fly = null;
        S.did(`Deleted group ${g.name}`, '<p>Deleted Microsoft 365 groups sit in "Deleted groups" for 30 days. Distribution lists are gone immediately.</p>');
        bar('ok', `<b>${h(g.name)}</b> was deleted.`);
        S.commit();
      }, 'fluent');
    },

    addgroup() {
      const kind = ui.gtab === 'dl' ? 'dl' : 'm365';
      S.modal({
        title: kind === 'dl' ? 'Add a distribution list' : 'Add a Microsoft 365 group', theme: 'panel', width: 440,
        body: `<div class="ffrm"><label data-x="${kind === 'dl' ? 'm.g.tab.dl' : 'm.g.tab.m365'}">Name<input type="text" id="gn"></label><label>Description<input type="text" id="gd"></label><label data-x="m.u.alias">Group email address<span class="inline"><input type="text" id="ge"><input type="text" value="@${h(S.MAIL)}" disabled></span></label></div>`,
        buttons: [{
          label: 'Create group', primary: true, onClick: m => {
            const name = m.$('#gn').value.trim(), e = m.$('#ge').value.trim().toLowerCase();
            if (!name || !/^[a-z0-9._-]+$/.test(e)) return false;
            S.state.cloudGroups.push({ id: S.uid('cg'), kind, name, email: e + '@' + S.MAIL, desc: m.$('#gd').value, members: [] });
            S.did(`Created ${kind === 'dl' ? 'distribution list' : 'Microsoft 365 group'} ${name}`, kind === 'dl' ? '<p>A distribution list is just an email address that fans out to its members. It grants no access to anything.</p>' : '<p>A Microsoft 365 group comes with a shared inbox, calendar, SharePoint site and (optionally) a Team. Members get access to all of them at once.</p>');
            bar('ok', `<b>${h(name)}</b> was created.`);
            S.commit();
          }
        }, { label: 'Cancel' }]
      });
    },

    addshared() {
      S.modal({
        title: 'Add a shared mailbox', theme: 'panel', width: 440,
        body: `<div class="ffrm"><label data-x="m.nav.shared">Name<input type="text" id="sn"></label><label data-x="m.u.alias">Email<span class="inline"><input type="text" id="se"><input type="text" value="@${h(S.MAIL)}" disabled></span></label></div>`,
        buttons: [{
          label: 'Save changes', primary: true, onClick: m => {
            const name = m.$('#sn').value.trim(), e = m.$('#se').value.trim().toLowerCase();
            if (!name || !/^[a-z0-9._-]+$/.test(e)) return false;
            const s = { id: S.uid('sm'), name, email: e + '@' + S.MAIL, members: [] };
            S.state.shared.push(s); ui.fly = { kind: 'shared', id: s.id };
            S.did(`Created shared mailbox ${name}`, '<p>Shared mailboxes are free (no licence) up to 50 GB. Nobody signs in to them directly — you add members, and it shows up inside each member\'s own Outlook.</p><p>Next step: add the people who need to use it.</p>');
            bar('ok', `The shared mailbox <b>${h(name)}</b> was created. Next, add its members.`);
            S.commit();
          }
        }, { label: 'Cancel' }]
      });
    }
  };

  // ---------------------------------------------------------------------------
  // View
  // ---------------------------------------------------------------------------
  const BARICON = { ok: 'success', info: 'info', warn: 'warn', err: 'error' };
  S.views.m365 = {
    render(root) {
      if (ui.fly && ui.fly.kind === 'user' && !S.obj(ui.fly.id)) ui.fly = null;
      const ac = AC[ui.page], title = ac ? ac[0] : META[ui.page][0];
      const page = ac ? `<h1>${h(ac[0])}</h1><div class="m3-card wide" data-x="${NAV[6].kids.find(k => k.id === ui.page).x}"><h3>Not part of this simulation yet</h3><p>${h(ac[1])}</p><p class="muted">In real life this link opens a separate, specialised portal at <b>${ac[2]}</b>. First-line support mostly works in the main admin center; second-line and administrators live in these.</p></div>` : pages[ui.page]();
      const wide = ui.fly && ui.fly.kind === 'add';
      const portal = `
      <div class="m3">
        <div class="m3-top">
          <button class="m3-ib" data-x="m.waffle" title="App launcher">${S.fi('waffle', 20)}</button><b data-x="m.window">Microsoft 365 admin center</b>
          <label class="m3-search" data-x="m.search">${S.fi('search', 16)}<input type="text" id="m3gs" placeholder="Search users, groups, settings and tasks"></label>
          <button class="m3-ib" data-act="bell" data-x="m.bell" title="Notifications">${S.fi('bell', 20)}</button><button class="m3-ib" data-x="m.settings" title="Settings">${S.fi('gear', 20)}</button><button class="m3-ib" data-x="m.helpbtn" title="Help">${S.fi('help', 20)}</button>
          <span class="m3-org" data-x="m.org">${h(S.COMPANY)}</span><span class="ava sm me" data-x="m.me">AM</span>
        </div>
        <div class="m3-body">
          <nav class="m3-nav ${ui.navMin ? 'min' : ''}" data-scroll="m3nav"><button class="m3-navh" data-act="navmin" data-x="m.nav.menu" title="Collapse or expand the navigation menu"><i>${S.fi('menu')}</i></button>${NAV.map((n, i) => n.kids
            ? `<button class="m3-navh" data-act="navsec" data-id="${i}" data-x="${n.x}" title="${h(n.label)}"><i>${S.fi(n.icon)}</i><span>${h(n.label)}</span><em class="${ui.closed[i] ? '' : 'open'}">${S.fi('chev', 12)}</em></button>` + (ui.closed[i] || ui.navMin ? '' : n.kids.map(k => `<button class="sub ${ui.page === k.id ? 'on' : ''}" data-act="page" data-id="${k.id}" data-x="${k.x}">${k.label}</button>`).join(''))
            : `<button class="m3-navh ${ui.page === n.id ? 'on' : ''}" data-act="page" data-id="${n.id}" data-x="${n.x}" title="${n.label}"><i>${S.fi(n.icon)}</i><span>${n.label}</span></button>`).join('')}<button class="m3-navh" data-x="m.nav.showall"><i>${S.fi('more')}</i><span>Show all</span></button></nav>
          <div class="m3-page" data-scroll="m3page">${ui.bar ? `<div class="mbar ${ui.bar.kind}" data-x="m.bar">${S.fi(BARICON[ui.bar.kind], 16)}<span>${ui.bar.html}</span><button class="x" data-act="closebar" title="Dismiss">${S.fi('close', 12)}</button></div>` : ''}${page}</div>
          ${ui.fly ? `<aside class="m3-fly${wide ? ' wide' : ''}${flyKey() !== shownFly ? ' anim' : ''}" ${wide ? '' : 'data-scroll="m3fly"'}><button class="fclose" data-act="closefly" title="Close">${S.fi('close', 16)}</button>${flyHtml()}</aside>` : ''}
          ${ui.bell ? `<div class="m3-pop" data-x="m.bell"><h4>Notifications</h4>${S.state.log.slice(0, 6).map(e => `<div class="mrow"><span>${h(e.t)}<em>${new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · Completed</em></span></div>`).join('') || '<p class="muted">No new notifications.</p>'}</div>` : ''}
        </div>
      </div>`;
      root.innerHTML = S.frame.browser({ tab: title + (ac ? '' : ' - Microsoft 365 admin center'), host: ac ? ac[2] : 'admin.microsoft.com', path: ac ? '' : '/Adminportal/Home' + META[ui.page][1], x: 'm.window', body: portal });
      shownFly = flyKey();   // the panel only slides in when it is newly opened, not on every redraw

      root.onclick = e => {
        const a = e.target.closest('[data-act]'), name = a && a.dataset.act;
        if (ui.bell && name !== 'bell') { ui.bell = false; if (!name || !acts[name]) return S.render(); }
        if (name && acts[name]) acts[name](a.dataset, e);
      };
      const q = S.$('#m3q', root), f = S.$('#m3filter', root), gs = S.$('#m3gs', root);
      if (q) q.oninput = () => { ui.q = q.value; S.$('#m3users', root).innerHTML = userRows(); };
      if (f) f.onchange = () => { ui.filter = f.value; S.$('#m3users', root).innerHTML = userRows(); };
      // The search box in the header looks people up in the Active users list
      gs.onkeydown = e => { if (e.key === 'Enter' && gs.value.trim()) { ui.page = 'users'; ui.q = gs.value.trim(); ui.filter = 'all'; ui.fly = null; ui.bar = null; S.render(); } };
      // Add-user wizard: remember what is typed, and suggest the display name and username like the real form
      S.$$('[data-af]', root).forEach(inp => {
        inp.oninput = inp.onchange = () => {
          const a = ui.add, k = inp.dataset.af;
          if (inp.type === 'radio' && !inp.checked) return;
          a[k] = inp.type === 'checkbox' ? inp.checked : inp.value;
          a.touched[k] = true;
          if (k === 'first' || k === 'last') {
            const fn = a.first.trim(), ln = a.last.trim();
            if (!a.touched.display) { a.display = (fn + ' ' + ln).trim(); S.$('[data-af=display]', root).value = a.display; }
            if (!a.touched.user) { a.user = (fn + (ln ? '.' + ln : '')).toLowerCase().replace(/[^a-z0-9.]/g, ''); S.$('[data-af=user]', root).value = a.user; }
          }
        };
      });
    }
  };

  // Jump straight to a user's panel from elsewhere in the simulator.
  S.m365Show = function (id) { ui.page = 'users'; ui.q = ''; ui.filter = 'all'; ui.bar = null; ui.fly = { kind: 'user', id }; ui.tab = 'account'; S.go('m365'); };
})();
