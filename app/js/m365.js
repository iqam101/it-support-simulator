// =============================================================================
// m365.js — a simulation of the Microsoft 365 admin center.
//
// Layout mirrors the real portal: dark header, navigation on the left, a page
// in the middle, and a details "flyout" that slides in from the right when you
// click a user, group or mailbox.
//
// Brightwave is a HYBRID company: most users are created in Active Directory
// and synchronised to the cloud. Those users show "On-premises" here and some
// things (name, block sign-in, delete) must be done in AD instead.
// A few accounts (contractors, the emergency admin) are cloud-only.
// =============================================================================
(function () {
  const S = Sim, h = S.h;
  const ui = { page: 'home', fly: null, tab: 'account', gtab: 'm365', q: '', filter: 'all' };

  const NAV = [
    { id: 'home', label: 'Home', icon: '🏠', x: 'm.nav.home' },
    { label: 'Users', icon: '👤', x: 'm.nav.users', kids: [{ id: 'users', label: 'Active users', x: 'm.nav.active' }, { id: 'deleted', label: 'Deleted users', x: 'm.nav.deleted' }] },
    { label: 'Teams & groups', icon: '👥', x: 'm.nav.groupsec', kids: [{ id: 'groups', label: 'Active teams & groups', x: 'm.nav.groups' }, { id: 'shared', label: 'Shared mailboxes', x: 'm.nav.shared' }] },
    { label: 'Roles', icon: '🛡️', x: 'm.nav.rolesec', kids: [{ id: 'roles', label: 'Role assignments', x: 'm.nav.roles' }] },
    { label: 'Billing', icon: '💳', x: 'm.nav.billing', kids: [{ id: 'licenses', label: 'Licenses', x: 'm.nav.licenses' }] },
    { label: 'Health', icon: '💚', x: 'm.nav.healthsec', kids: [{ id: 'health', label: 'Service health', x: 'm.nav.health' }] },
    { label: 'Admin centers', icon: '🧭', x: 'm.nav.ac', kids: [{ id: 'ac-entra', label: 'Identity (Entra)', x: 'm.ac.entra' }, { id: 'ac-exchange', label: 'Exchange', x: 'm.ac.exchange' }, { id: 'ac-teams', label: 'Teams', x: 'm.ac.teams' }, { id: 'ac-security', label: 'Security', x: 'm.ac.security' }, { id: 'ac-intune', label: 'Intune', x: 'm.ac.intune' }] }
  ];
  const AC = {
    'ac-entra': ['Microsoft Entra admin center', 'Identity: users, groups, MFA and authentication methods, Conditional Access, sign-in logs, enterprise apps and Entra Connect sync health.'],
    'ac-exchange': ['Exchange admin center', 'Email: mailboxes, shared mailboxes, mail flow rules, message trace ("where did my email go?"), quarantine and distribution lists.'],
    'ac-teams': ['Teams admin center', 'Teams policies, meeting settings, phone numbers and call quality troubleshooting.'],
    'ac-security': ['Microsoft Defender portal', 'Security alerts, phishing investigations, quarantined email, device threats and incident response.'],
    'ac-intune': ['Microsoft Intune admin center', 'Device management: enrol laptops and phones, push apps and settings, check compliance, remote-wipe lost devices.']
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
  const mfaText = u => u.mfa === 'registered' ? '✅ Registered — Microsoft Authenticator app' : u.mfa === 'reregister' ? '🔁 Re-registration required at next sign-in' : '⚠️ Not registered yet';
  const syncedOnly = what => { S.explain('m.u.synced', true); S.alert('This user is synchronized', `You can't ${what} here because this account is synchronized from your on-premises Active Directory.<br><br>Make the change in <b>Active Directory Users and Computers</b>; it reaches Microsoft 365 at the next sync.`, 'fluent', '🔄'); };

  // ---------------------------------------------------------------------------
  // Pages
  // ---------------------------------------------------------------------------
  const pages = {
    home() {
      const users = S.m365Users();
      return `<h1>${h(S.COMPANY)}</h1><p class="m3-sub">Good to see you, Alex. Here is your organisation at a glance.</p>
      <div class="m3-cards">
        <div class="m3-card" data-x="m.home.users"><h3>User management</h3><p><b>${users.length}</b> active users · <b>${users.filter(u => !u.licenses.length).length}</b> unlicensed · <b>${users.filter(u => !u.enabled).length}</b> sign-in blocked</p><div class="m3-card-actions"><button class="lnk" data-act="page" data-id="users">Go to Active users</button><button class="lnk" data-act="adduser" data-x="m.u.add">Add a user</button></div></div>
        <div class="m3-card" data-x="m.home.lic"><h3>Licences</h3>${S.LICENSES.slice(0, 3).map(l => `<div class="licbar"><span>${h(l.name)}</span><i><b style="width:${Math.min(100, S.licUsed(l.id) / l.total * 100)}%"></b></i><em>${S.licUsed(l.id)}/${l.total}</em></div>`).join('')}<div class="m3-card-actions"><button class="lnk" data-act="page" data-id="licenses">Manage licences</button></div></div>
        <div class="m3-card" data-x="m.home.health"><h3>Service health</h3><p>🟡 <b>1 advisory</b> — Exchange Online</p><p class="muted">All other services are healthy.</p><div class="m3-card-actions"><button class="lnk" data-act="page" data-id="health">View service health</button></div></div>
        <div class="m3-card" data-x="m.sync"><h3>Microsoft Entra Connect</h3><p>🔄 Directory sync: <b>Enabled</b></p><p class="muted">Last sync: 12 minutes ago · Password hash sync: On · Password writeback: On</p></div>
      </div>`;
    },

    users() {
      return `<h1>Active users</h1>
      <div class="m3-cmd">
        <button data-act="adduser" data-x="m.u.add">➕ Add a user</button>
        <button data-act="refresh" data-x="ad.tb.refresh">🔄 Refresh</button>
        <span class="grow"></span>
        <select id="m3filter" data-x="m.u.filter">${[['all', 'All users'], ['lic', 'Licensed users'], ['unlic', 'Unlicensed users'], ['blocked', 'Sign-in blocked'], ['cloud', 'Cloud-only users'], ['sync', 'Synced from on-premises']].map(f => `<option value="${f[0]}" ${ui.filter === f[0] ? 'selected' : ''}>${f[1]}</option>`).join('')}</select>
        <input type="text" id="m3q" placeholder="🔍 Search active users" value="${h(ui.q)}" data-x="m.u.search">
      </div>
      <table class="m3-table"><thead><tr><th data-x="m.col.name">Display name</th><th data-x="m.col.upn">Username</th><th data-x="m.col.lic">Licenses</th><th data-x="m.col.status">Sign-in status</th><th data-x="m.col.sync">Sync status</th></tr></thead><tbody id="m3users">${userRows()}</tbody></table>`;
    },

    deleted() {
      const d = S.state.deleted;
      return `<h1>Deleted users</h1><p class="m3-sub" data-x="m.nav.deleted">Deleted users can be restored, with their mailbox and files, for 30 days. After that they are permanently removed.</p>
      <table class="m3-table"><thead><tr><th>Display name</th><th>Username</th><th>Deleted on</th><th></th></tr></thead><tbody>${d.length ? d.map(u => `<tr><td>${h(u.display)}</td><td>${h(S.upn(u))}</td><td>${S.fmtDate(u.deletedAt)}</td><td><button class="lnk" data-act="restore" data-id="${u.id}" data-x="m.del.restore">Restore user</button></td></tr>`).join('') : '<tr class="empty"><td colspan="4">No deleted users.</td></tr>'}</tbody></table>`;
    },

    groups() {
      const tabs = [['m365', 'Microsoft 365', 'm.g.tab.m365'], ['dl', 'Distribution list', 'm.g.tab.dl'], ['sec', 'Security', 'm.g.tab.sec']];
      let rows;
      if (ui.gtab === 'sec') rows = S.all('group').filter(g => g.parent === 'bw-groups').map(g => `<tr data-act="fly" data-kind="adgroup" data-id="${g.id}" data-x="m.g.synced"><td>👥 ${h(g.name)}</td><td>—</td><td>🔄 On-premises</td><td>${g.members.length}</td></tr>`);
      else rows = S.state.cloudGroups.filter(g => g.kind === ui.gtab).map(g => `<tr data-act="fly" data-kind="group" data-id="${g.id}" data-x="m.g.row"><td>${g.kind === 'm365' ? '💬' : '✉️'} ${h(g.name)}</td><td>${h(g.email)}</td><td>☁️ Cloud</td><td>${g.members.length}</td></tr>`);
      return `<h1>Active teams &amp; groups</h1>
      <div class="m3-tabs">${tabs.map(t => `<button class="${ui.gtab === t[0] ? 'on' : ''}" data-act="gtab" data-id="${t[0]}" data-x="${t[2]}">${t[1]}</button>`).join('')}</div>
      <div class="m3-cmd"><button data-act="addgroup" data-x="m.g.add" ${ui.gtab === 'sec' ? 'disabled' : ''}>➕ Add a ${ui.gtab === 'dl' ? 'distribution list' : 'Microsoft 365 group'}</button></div>
      <table class="m3-table"><thead><tr><th>Name</th><th>Email</th><th data-x="m.col.sync">Sync status</th><th>Members</th></tr></thead><tbody>${rows.join('') || '<tr class="empty"><td colspan="4">Nothing here yet.</td></tr>'}</tbody></table>`;
    },

    shared() {
      return `<h1>Shared mailboxes</h1><p class="m3-sub" data-x="m.nav.shared">A mailbox several people open from their own Outlook — for addresses like accounts@ or info@. No licence or password of its own.</p>
      <div class="m3-cmd"><button data-act="addshared" data-x="m.sm.add">➕ Add a shared mailbox</button></div>
      <table class="m3-table"><thead><tr><th>Name</th><th>Email</th><th>Members</th></tr></thead><tbody>${S.state.shared.map(s => `<tr data-act="fly" data-kind="shared" data-id="${s.id}" data-x="m.sm.row"><td>📬 ${h(s.name)}</td><td>${h(s.email)}</td><td>${s.members.length}</td></tr>`).join('')}</tbody></table>`;
    },

    roles() {
      return `<h1>Role assignments</h1><p class="m3-sub" data-x="m.nav.roles">Admin roles decide what each IT person is allowed to change. Give the smallest role that gets the job done.</p>
      <table class="m3-table"><thead><tr><th>Role</th><th>What it can do</th><th>Assigned to</th></tr></thead><tbody>${S.ROLES.map(r => { const who = S.m365Users().filter(u => u.roles.includes(r.id)); return `<tr data-x="${r.x}"><td>🛡️ <b>${h(r.id)}</b></td><td>${h(r.desc)}</td><td>${who.map(u => h(u.display)).join(', ') || '<span class="muted">Nobody</span>'}</td></tr>`; }).join('')}</tbody></table>
      <p class="muted">To assign a role: Users › Active users › pick the user › Account › Manage roles.</p>`;
    },

    licenses() {
      return `<h1>Licenses</h1><p class="m3-sub" data-x="m.nav.licenses">Subscriptions the company pays for each month. A user can only use a product while a licence for it is assigned to them.</p>
      <table class="m3-table"><thead><tr><th>Product</th><th>Includes</th><th>Assigned</th><th>Available</th></tr></thead><tbody>${S.LICENSES.map(l => { const used = S.licUsed(l.id); return `<tr data-act="fly" data-kind="lic" data-id="${l.id}" data-x="m.lic.row"><td><b>${h(l.name)}</b></td><td class="muted">${h(l.apps)}</td><td><div class="licbar"><i><b style="width:${Math.min(100, used / l.total * 100)}%"></b></i><em>${used}/${l.total}</em></div></td><td>${l.total - used <= 0 ? '<span class="bad">0</span>' : l.total - used}</td></tr>`; }).join('')}</tbody></table>`;
    },

    health() {
      return `<h1>Service health</h1><p class="m3-sub" data-x="m.nav.health">Microsoft's own status for each cloud service. Check here first when several people report the same problem at once.</p>
      <table class="m3-table"><thead><tr><th>Service</th><th>Status</th><th>Details</th></tr></thead><tbody>${HEALTH.map(r => `<tr data-x="${r[1] === 'ok' ? 'm.h.row' : 'm.h.advisory'}"><td>${h(r[0])}</td><td>${r[1] === 'ok' ? '🟢 Healthy' : '🟡 Advisory'}</td><td>${h(r[2])}</td></tr>`).join('')}</tbody></table>`;
    }
  };

  function userRows() {
    const q = ui.q.toLowerCase();
    const list = S.m365Users().filter(u => {
      if (q && !(u.display + ' ' + S.upn(u)).toLowerCase().includes(q)) return false;
      return ui.filter === 'all' || (ui.filter === 'lic' && u.licenses.length) || (ui.filter === 'unlic' && !u.licenses.length) || (ui.filter === 'blocked' && !u.enabled) || (ui.filter === 'cloud' && u.cloudOnly) || (ui.filter === 'sync' && !u.cloudOnly);
    }).sort((a, b) => a.display.localeCompare(b.display));
    return list.map(u => `<tr data-act="fly" data-kind="user" data-id="${u.id}" data-x="m.u.row" class="${ui.fly && ui.fly.id === u.id ? 'sel' : ''}"><td><span class="ava sm">${h(initials(u))}</span>${h(u.display)}</td><td>${h(S.upn(u))}</td><td class="${u.licenses.length ? '' : 'muted'}">${h(licNames(u))}</td><td>${u.enabled ? 'Sign-in allowed' : '<span class="bad">🚫 Sign-in blocked</span>'}</td><td>${u.cloudOnly ? '☁️ Cloud' : '🔄 On-premises'}</td></tr>`).join('') || '<tr class="empty"><td colspan="5">No users match.</td></tr>';
  }

  // ---------------------------------------------------------------------------
  // Flyout panels
  // ---------------------------------------------------------------------------
  const sect = (title, body, x, manage) => `<div class="fsec" data-x="${x}"><h4>${title}</h4><div>${body}</div>${manage ? `<button class="lnk" data-act="${manage[0]}">${manage[1]}</button>` : ''}</div>`;

  function flyHtml() {
    const f = ui.fly;
    if (f.kind === 'user') return userFly(S.obj(f.id));
    if (f.kind === 'add') return addUserFly();
    if (f.kind === 'group') {
      const g = S.state.cloudGroups.find(x => x.id === f.id);
      return `<div class="fhead"><span class="ava">${g.kind === 'm365' ? '💬' : '✉️'}</span><div><h2>${h(g.name)}</h2><p>${g.kind === 'm365' ? 'Microsoft 365 group (Team)' : 'Distribution list'} · ${h(g.email)}</p></div></div>
        <p class="muted">${h(g.desc)}</p>${memberList(g.members, 'm.g.members')}<div class="factions"><button data-act="addmember" data-x="m.g.addmember">➕ Add members</button><button data-act="delgroup" data-x="m.g.delete">🗑 Delete group</button></div>`;
    }
    if (f.kind === 'adgroup') {
      const g = S.obj(f.id);
      return `<div class="fhead"><span class="ava">👥</span><div><h2>${h(g.name)}</h2><p>Security group · synced from on-premises</p></div></div>
        <div class="banner" data-x="m.g.synced">🔄 This group is managed in your on-premises Active Directory. Membership can only be changed there. <button class="lnk" data-act="openad">Open in Active Directory</button></div>
        <p class="muted">${h(g.desc)}</p>${memberList(g.members, 'm.g.members', true)}`;
    }
    if (f.kind === 'shared') {
      const s = S.state.shared.find(x => x.id === f.id);
      return `<div class="fhead"><span class="ava">📬</span><div><h2>${h(s.name)}</h2><p>Shared mailbox · ${h(s.email)}</p></div></div>
        <p class="muted" data-x="m.sm.members">Members get <b>Full Access</b> (read and manage) and <b>Send As</b> (reply as ${h(s.email)}).</p>${memberList(s.members, 'm.sm.members')}<div class="factions"><button data-act="addmember" data-x="m.sm.members">➕ Add members</button></div>`;
    }
    const l = lic(f.id), who = S.m365Users().filter(u => u.licenses.includes(l.id));
    return `<div class="fhead"><span class="ava">💳</span><div><h2>${h(l.name)}</h2><p>${S.licUsed(l.id)} of ${l.total} assigned</p></div></div><p class="muted">${h(l.apps)}</p>
      <h4 class="fh">Users with this licence</h4><div class="mlist">${who.map(u => `<div class="mrow"><span class="ava sm">${h(initials(u))}</span><span>${h(u.display)}</span></div>`).join('') || '<div class="muted">Nobody yet.</div>'}</div>`;
  }

  function memberList(ids, x, readOnly) {
    return `<h4 class="fh" data-x="${x}">Members (${ids.length})</h4><div class="mlist" data-x="${x}">${ids.map(id => { const u = S.obj(id); return u ? `<div class="mrow"><span class="ava sm">${h(initials(u))}</span><span>${h(u.display)}<em>${h(u.title)}</em></span>${readOnly ? '' : `<button class="x" data-act="rmmember" data-id="${id}" title="Remove">✕</button>`}</div>` : ''; }).join('') || '<div class="muted">No members.</div>'}</div>`;
  }

  function userFly(u) {
    const tabs = [['account', 'Account', 'm.tab.account'], ['licenses', 'Licenses and apps', 'm.tab.licenses'], ['mail', 'Mail', 'm.tab.mail']];
    const groups = S.state.cloudGroups.filter(g => g.members.includes(u.id)).map(g => g.name).concat(S.groupsOf(u.id).map(g => g.name + ' 🔄'));
    const mgr = S.obj(u.manager);
    let body;
    if (ui.tab === 'account') body =
      sect('Username and email', `${h(S.upn(u))}${u.aliases.length ? '<br><span class="muted">Aliases: ' + u.aliases.map(h).join(', ') + '</span>' : ''}`, 'm.u.username', ['alias', 'Manage username and email']) +
      sect('Contact information', `${h(u.display)}<br><span class="muted">${h(u.title || 'No job title')} · ${h(u.dept || 'No department')}${mgr ? ' · reports to ' + h(mgr.display) : ''}</span>`, 'm.u.contact', ['contact', 'Manage contact information']) +
      sect('Groups', groups.map(h).join('<br>') || '<span class="muted">Not in any group</span>', 'm.u.groups', ['mgroups', 'Manage groups']) +
      sect('Roles', u.roles.map(h).join('<br>') || 'No administrator access', 'm.u.roles', ['roles', 'Manage roles']) +
      `<div class="fsec" data-x="m.u.mfa"><h4>Multifactor authentication</h4><div>${mfaText(u)}</div><button class="lnk" data-act="mfa" data-x="m.u.mfareset">Require re-register MFA</button><button class="lnk" data-act="signout" data-x="m.u.signout">Sign out of all sessions</button></div>` +
      sect('Last sign-in', `${S.fmtDate(u.lastLogon)}${u.sessionsRevoked ? `<br><span class="muted">All sessions revoked ${S.fmtDate(u.sessionsRevoked)}</span>` : ''}`, 'm.u.lastsignin');
    else if (ui.tab === 'licenses') body =
      `<div class="fsec" data-x="m.tab.licenses"><h4>Licenses</h4>${S.LICENSES.map(l => { const left = l.total - S.licUsed(l.id); return `<label class="licrow" data-x="m.lic.item"><input type="checkbox" class="licck" value="${l.id}" ${u.licenses.includes(l.id) ? 'checked' : ''}><span><b>${h(l.name)}</b><em>${left} of ${l.total} licences available · ${h(l.apps)}</em></span></label>`; }).join('')}
       <button class="btn primary" data-act="savelic" data-x="m.lic.save">Save changes</button></div>`;
    else body = !S.hasMailbox(u)
      ? `<div class="banner warn" data-x="m.mail.none">This user doesn't have an Exchange Online licence, so they have no mailbox. Assign a licence that includes Exchange on the <b>Licenses and apps</b> tab.</div>`
      : sect('Mailbox permissions', (S.state.shared.filter(s => s.members.includes(u.id)).map(s => `Has access to <b>${h(s.email)}</b>`).join('<br>') || '<span class="muted">No access to any shared mailbox</span>'), 'm.mail.perm', ['gotoshared', 'Go to shared mailboxes']) +
      sect('Email forwarding', u.forwardTo && S.obj(u.forwardTo) ? `Forwarding to <b>${h(S.obj(u.forwardTo).display)}</b>` : 'None', 'm.mail.fwd', ['fwd', 'Manage email forwarding']) +
      sect('Automatic replies', u.autoReply ? `On — "${h(u.autoReply)}"` : 'Off', 'm.mail.auto', ['auto', 'Manage automatic replies']);

    return `<div class="fhead"><span class="ava">${h(initials(u))}</span><div><h2>${h(u.display)}</h2><p>${h(u.title || '')}${u.dept ? ' · ' + h(u.dept) : ''}</p><p>${u.enabled ? '🟢 Sign-in allowed' : '<span class="bad">🚫 Sign-in blocked</span>'} · ${u.cloudOnly ? '☁️ Cloud-only' : '🔄 Synced from on-premises'}</p></div></div>
      <div class="factions"><button data-act="reset" data-x="m.u.reset">🔑 Reset password</button><button data-act="block" data-x="m.u.block">${u.enabled ? '🚫 Block sign-in' : '✅ Unblock sign-in'}</button><button data-act="deluser" data-x="m.u.delete">🗑 Delete user</button></div>
      ${u.cloudOnly ? '' : `<div class="banner" data-x="m.u.synced">🔄 This user is synchronized from your on-premises Active Directory. Name, sign-in block and deletion are managed there. <button class="lnk" data-act="openad">Open in Active Directory</button></div>`}
      <div class="m3-tabs">${tabs.map(t => `<button class="${ui.tab === t[0] ? 'on' : ''}" data-act="tab" data-id="${t[0]}" data-x="${t[2]}">${t[1]}</button>`).join('')}</div>${body}`;
  }

  function addUserFly() {
    return `<div class="fhead"><span class="ava">➕</span><div><h2>Add a user</h2><p>Creates a <b>cloud-only</b> account</p></div></div>
      <div class="banner" data-x="m.add.cloud">At Brightwave, employees are created in <b>Active Directory</b> and sync up to here. Use this form only for cloud-only accounts such as external contractors.</div>
      <div class="ffrm">
        <div class="row2"><label data-x="ad.f.name">First name<input type="text" id="au-first"></label><label data-x="ad.f.name">Last name<input type="text" id="au-last"></label></div>
        <label data-x="ad.f.display">Display name<input type="text" id="au-display"></label>
        <label data-x="m.u.username">Username<span class="inline"><input type="text" id="au-user"><input type="text" value="@${h(S.MAIL)}" disabled></span></label>
        <label data-x="ad.f.org">Job title<input type="text" id="au-title"></label>
        <label class="ck" data-x="m.pw.auto"><input type="checkbox" checked disabled> Automatically create a password</label>
        <label class="ck" data-x="m.pw.require"><input type="checkbox" id="au-must" checked> Require this user to change their password when they first sign in</label>
        <label data-x="m.tab.licenses">Assign a product licence<select id="au-lic"><option value="">Create user without product licence (not recommended)</option>${S.LICENSES.map(l => `<option value="${l.id}">${h(l.name)} — ${l.total - S.licUsed(l.id)} available</option>`).join('')}</select></label>
        <div class="factions"><button class="btn primary" data-act="createuser">Finish adding</button><button class="btn" data-act="closefly">Cancel</button></div>
      </div>`;
  }

  // ---------------------------------------------------------------------------
  // Actions
  // ---------------------------------------------------------------------------
  const cur = () => S.obj(ui.fly.id);
  let shownFly = null;
  const flyKey = () => ui.fly ? ui.fly.kind + ':' + (ui.fly.id || '') : null;
  const acts = {
    page(d) { ui.page = d.id; ui.fly = null; S.render(); },
    refresh() { S.render(); S.toast('List refreshed.'); },
    gtab(d) { ui.gtab = d.id; ui.fly = null; S.render(); },
    fly(d) { ui.fly = { kind: d.kind, id: d.id }; ui.tab = 'account'; S.render(); },
    tab(d) { ui.tab = d.id; S.render(); },
    closefly() { ui.fly = null; S.render(); },
    adduser() { ui.page = 'users'; ui.fly = { kind: 'add' }; S.render(); },
    openad() { S.adShow(ui.fly.id); },
    gotoshared() { ui.page = 'shared'; ui.fly = null; S.render(); },

    reset() {
      const u = cur();
      S.modal({
        title: 'Reset password', theme: 'fluent', width: 440,
        body: `<div class="ffrm"><p><b>${h(u.display)}</b><br><span class="muted">${h(S.upn(u))}</span></p>
          <label class="ck" data-x="m.pw.auto"><input type="checkbox" checked disabled> Automatically create a password</label>
          <label class="ck" data-x="m.pw.require"><input type="checkbox" id="mrp-must" checked> Require this user to change their password when they first sign in</label></div>`,
        buttons: [{
          label: 'Reset password', primary: true, onClick: m => {
            const must = m.$('#mrp-must').checked, pw = tempPw();
            u.pwdResets++; u.mustChange = must; u.pwdLastSet = must ? null : new Date().toISOString();
            S.did(`Reset Microsoft 365 password for ${u.display}`, `<p>Microsoft Entra generated a temporary password and invalidated the old one.</p>${u.cloudOnly ? '<p>This is a cloud-only account, so the password lives only in Entra ID.</p>' : '<p>This account is synced from Active Directory. Because <b>password writeback</b> is enabled, Entra Connect wrote the new password back to the on-premises domain controller too — so it also works on the user\'s Windows logon.</p>'}<p>Resetting a password does <b>not</b> end sessions that are already signed in. If the account may be compromised, also use <b>Sign out of all sessions</b>.</p>`);
            S.commit();
            S.modal({ title: 'Password has been reset', theme: 'fluent', width: 440, body: `<div class="ffrm"><p>✅ Password reset for <b>${h(u.display)}</b></p><div class="temp" data-x="m.pw.temp">Temporary password: <code>${pw}</code></div><p class="muted">Give this to the user securely — by phone after verifying who they are, or via their manager. Never email it to the mailbox they are locked out of.</p></div>` });
          }
        }, { label: 'Cancel' }]
      });
    },

    block() {
      const u = cur();
      if (!u.cloudOnly) return syncedOnly('block or unblock sign-in');
      if (u.id === 'c-bg') return S.alert('Emergency access account', 'This is the break-glass account. It must stay enabled so the company can still get in if everything else fails.', 'fluent', '⛔');
      u.enabled = !u.enabled;
      S.did(`${u.enabled ? 'Unblocked' : 'Blocked'} sign-in for ${u.display}`, u.enabled ? '<p>The account can sign in to Microsoft 365 again.</p>' : '<p>New sign-ins to every Microsoft 365 service are refused. Their mailbox, files and licence are untouched. Existing sessions are signed out within about 60 minutes — use <b>Sign out of all sessions</b> to speed that up.</p>');
      S.commit();
    },

    deluser() {
      const u = cur();
      if (!u.cloudOnly) return syncedOnly('delete this user');
      if (u.id === 'c-bg') return S.alert('Emergency access account', 'The break-glass account must never be deleted.', 'fluent', '⛔');
      S.confirm('Delete this user?', `<b>${h(u.display)}</b> will lose access immediately. Their licence is freed up and their mailbox and OneDrive are kept for 30 days in case you need to restore the account.`, () => {
        const copy = Object.assign({}, u, { deletedAt: new Date().toISOString() });
        S.purge(u.id); S.state.deleted.push(copy); ui.fly = null;
        S.did(`Deleted cloud user ${copy.display}`, '<p>The account moved to <b>Deleted users</b>. For 30 days it can be restored with mailbox, OneDrive files and group memberships intact. After that it is purged permanently.</p><p>The licence it was using is available again straight away.</p>');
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
      S.did(`Restored ${u.display}`, `<p>The account is active again with its mailbox and files.</p>${short.length ? '<p>⚠️ Some licences could not be re-assigned because none were available.</p>' : ''}<p>Group memberships have to be checked manually after a restore.</p>`);
      S.commit();
    },

    savelic() {
      const u = cur(), want = S.$$('.licck:checked').map(c => c.value);
      const add = want.filter(id => !u.licenses.includes(id)), rem = u.licenses.filter(id => !want.includes(id));
      const none = add.find(id => S.licUsed(id) >= lic(id).total);
      if (none) { S.explain('m.lic.none', true); return S.alert('No licences available', `There are no <b>${h(lic(none).name)}</b> licences left.<br><br>Free one up (for example from a leaver) or ask the Billing administrator to buy more.`, 'fluent', '⛔'); }
      if (!add.length && !rem.length) return S.toast('No licence changes to save.');
      u.licenses = want;
      S.did(`Changed licences for ${u.display}`, `<ul>${add.map(id => `<li><b>Assigned</b> ${h(lic(id).name)} — unlocks: ${h(lic(id).apps)}.</li>`).join('')}${rem.map(id => `<li><b>Removed</b> ${h(lic(id).name)}. ${lic(id).exchange ? 'The mailbox is disconnected and kept for 30 days before it is deleted.' : ''}</li>`).join('')}</ul><p>${add.some(id => lic(id).exchange) ? 'A new mailbox is created automatically within a few minutes. ' : ''}Apps pick up the change the next time the user signs in (Teams/Office can take up to an hour).</p>`);
      S.commit(); S.toast('Licences saved.', 'ok');
    },

    roles() {
      const u = cur();
      S.modal({
        title: 'Manage admin roles', theme: 'fluent', width: 480,
        body: `<div class="ffrm"><p><b>${h(u.display)}</b></p>${S.ROLES.map(r => `<label class="licrow" data-x="${r.x}"><input type="checkbox" class="roleck" value="${h(r.id)}" ${u.roles.includes(r.id) ? 'checked' : ''}><span><b>${h(r.id)}</b><em>${h(r.desc)}</em></span></label>`).join('')}</div>`,
        buttons: [{
          label: 'Save changes', primary: true, onClick: m => {
            u.roles = m.$$('.roleck:checked').map(c => c.value);
            S.did(`Changed admin roles for ${u.display}`, `<p>Roles now: <b>${u.roles.map(h).join(', ') || 'none (standard user)'}</b>.</p><p>Principle of <b>least privilege</b>: give the smallest role that lets someone do their job. Every extra Global Administrator is another account that, if phished, hands over the whole company.</p>`);
            S.commit();
          }
        }, { label: 'Cancel' }]
      });
    },

    mgroups() {
      const u = cur();
      S.modal({
        title: 'Manage groups', theme: 'fluent', width: 460,
        body: `<div class="ffrm"><p><b>${h(u.display)}</b> — tick the cloud groups this user should be in.</p>${S.state.cloudGroups.map(g => `<label class="licrow" data-x="m.g.row"><input type="checkbox" class="grpck" value="${g.id}" ${g.members.includes(u.id) ? 'checked' : ''}><span><b>${h(g.name)}</b><em>${g.kind === 'm365' ? 'Microsoft 365 group' : 'Distribution list'} · ${h(g.email)}</em></span></label>`).join('')}<p class="muted">Security groups marked 🔄 are synced from Active Directory and are changed there.</p></div>`,
        buttons: [{
          label: 'Save changes', primary: true, onClick: m => {
            const want = m.$$('.grpck:checked').map(c => c.value);
            S.state.cloudGroups.forEach(g => { const has = g.members.includes(u.id); if (want.includes(g.id) && !has) g.members.push(u.id); if (!want.includes(g.id) && has) g.members = g.members.filter(x => x !== u.id); });
            S.did(`Changed cloud groups for ${u.display}`, '<p>Microsoft 365 group membership gives access to that group\'s Team, SharePoint site and shared inbox. Distribution list membership just means they receive email sent to the list address.</p>');
            S.commit();
          }
        }, { label: 'Cancel' }]
      });
    },

    alias() {
      const u = cur();
      S.modal({
        title: 'Manage username and email', theme: 'fluent', width: 440,
        body: `<div class="ffrm"><p>Primary: <b>${h(S.upn(u))}</b></p><label data-x="m.u.alias">Add an alias (extra address that delivers to the same mailbox)<span class="inline"><input type="text" id="al"><input type="text" value="@${h(S.MAIL)}" disabled></span></label></div>`,
        buttons: [{
          label: 'Add alias', primary: true, onClick: m => {
            const a = m.$('#al').value.trim().toLowerCase();
            if (!/^[a-z0-9._-]+$/.test(a)) return false;
            const full = a + '@' + S.MAIL;
            if (S.m365Users().some(x => S.upn(x) === full || x.aliases.includes(full))) { S.alert('Address in use', 'That email address is already used by another mailbox.', 'fluent', '⛔'); return false; }
            u.aliases.push(full);
            S.did(`Added email alias for ${u.display}`, `<p>Mail sent to <code>${h(full)}</code> now arrives in the same mailbox. Replies still go out from the primary address. Aliases are handy after a name change so mail to the old address keeps arriving.</p>`);
            S.commit();
          }
        }, { label: 'Cancel' }]
      });
    },

    contact() {
      const u = cur();
      if (!u.cloudOnly) return syncedOnly('edit contact information');
      S.modal({
        title: 'Manage contact information', theme: 'fluent', width: 440,
        body: `<div class="ffrm"><label data-x="ad.f.display">Display name<input type="text" id="ci-d" value="${h(u.display)}"></label><label data-x="ad.f.org">Job title<input type="text" id="ci-t" value="${h(u.title)}"></label><label data-x="ad.f.org">Department<input type="text" id="ci-p" value="${h(u.dept)}"></label></div>`,
        buttons: [{ label: 'Save', primary: true, onClick: m => { if (!m.$('#ci-d').value.trim()) return false; u.display = m.$('#ci-d').value.trim(); u.title = m.$('#ci-t').value; u.dept = m.$('#ci-p').value; S.did(`Updated contact info for ${u.display}`, '<p>These details appear in the Outlook address book and on the Teams profile card.</p>'); S.commit(); } }, { label: 'Cancel' }]
      });
    },

    mfa() {
      const u = cur();
      S.confirm('Require re-register MFA?', `<b>${h(u.display)}</b> will be asked to set up multifactor authentication again the next time they sign in. Their old authenticator app registration is removed.<br><br><b>Did you verify this person's identity first?</b>`, () => {
        u.mfa = 'reregister';
        S.did(`Required MFA re-registration for ${u.display}`, '<p>The user\'s saved authentication methods were cleared. At the next sign-in, after their password, they are walked through scanning a new QR code with the Microsoft Authenticator app.</p><p>This is the fix for "I got a new phone" or "I lost my phone". It is also a favourite trick of attackers pretending to be staff — always confirm identity (call back on a known number, or check with their manager) before doing it.</p>');
        S.commit();
      }, 'fluent');
    },

    signout() {
      const u = cur();
      u.sessionsRevoked = new Date().toISOString();
      S.did(`Signed ${u.display} out of all sessions`, '<p>All refresh tokens were revoked. Every device and app — Outlook, Teams, phone, browser — must sign in again with the current password and MFA within about an hour.</p><p>Do this whenever an account might be compromised or a device is lost: changing the password alone does not kick out someone who is already signed in.</p>');
      S.commit(); S.toast('User will be signed out of all sessions.', 'ok');
    },

    fwd() {
      const u = cur();
      S.modal({
        title: 'Manage email forwarding', theme: 'fluent', width: 440,
        body: `<div class="ffrm"><label data-x="m.mail.fwd">Forward all email sent to this mailbox to<select id="fw"><option value="">(no forwarding)</option>${S.m365Users().filter(x => x.id !== u.id && S.hasMailbox(x)).map(x => `<option value="${x.id}" ${u.forwardTo === x.id ? 'selected' : ''}>${h(x.display)}</option>`).join('')}</select></label><label class="ck"><input type="checkbox" checked disabled> Keep a copy of forwarded email in this mailbox</label></div>`,
        buttons: [{
          label: 'Save changes', primary: true, onClick: m => {
            u.forwardTo = m.$('#fw').value || null;
            S.did(`${u.forwardTo ? 'Set' : 'Removed'} email forwarding for ${u.display}`, u.forwardTo ? `<p>Every new message for ${h(u.first)} is now also delivered to <b>${h(S.obj(u.forwardTo).display)}</b>. A copy stays in the original mailbox.</p><p>Forwarding needs a manager's or HR's approval — it exposes someone's email to another person. Forwarding to <i>external</i> addresses is a classic sign of a hacked mailbox.</p>` : '<p>Forwarding was turned off. Mail is delivered only to the original mailbox again.</p>');
            S.commit();
          }
        }, { label: 'Cancel' }]
      });
    },

    auto() {
      const u = cur();
      S.modal({
        title: 'Manage automatic replies', theme: 'fluent', width: 440,
        body: `<div class="ffrm"><label data-x="m.mail.auto">Reply automatically with this message (leave empty to turn off)<textarea id="ar" rows="4">${h(u.autoReply)}</textarea></label></div>`,
        buttons: [{ label: 'Save changes', primary: true, onClick: m => { u.autoReply = m.$('#ar').value.trim(); S.did(`${u.autoReply ? 'Turned on' : 'Turned off'} automatic replies for ${u.display}`, '<p>Also called "out of office". Admins set it on someone\'s behalf when they are unexpectedly away and cannot do it themselves.</p>'); S.commit(); } }, { label: 'Cancel' }]
      });
    },

    createuser() {
      const v = id => S.$('#' + id).value.trim();
      const first = v('au-first'), last = v('au-last'), display = v('au-display') || (first + ' ' + last).trim(), user = v('au-user').toLowerCase(), licId = v('au-lic');
      if (!display || !user) return S.alert('Missing details', 'Enter at least a display name and a username.', 'fluent', '⛔');
      if (!/^[a-z0-9._-]+$/.test(user)) return S.alert('Invalid username', 'Usernames can contain letters, numbers, dots, hyphens and underscores only.', 'fluent', '⛔');
      const upn = user + '@' + S.MAIL;
      if (S.all('user').some(x => S.upn(x) === upn)) return S.alert('Username taken', `<b>${h(upn)}</b> is already in use.`, 'fluent', '⛔');
      if (licId && S.licUsed(licId) >= lic(licId).total) { S.explain('m.lic.none', true); return S.alert('No licences available', `There are no ${h(lic(licId).name)} licences left.`, 'fluent', '⛔'); }
      const u = {
        id: S.uid('c'), type: 'user', first, last, display, sam: user, parent: null, title: v('au-title'), dept: '', manager: null, office: 'Remote', phone: '', desc: '',
        enabled: true, locked: false, badPwd: 0, mustChange: S.$('#au-must').checked, cannotChange: false, pwdNeverExpires: false, pwdLastSet: null, lastLogon: null, created: new Date().toISOString(), expires: null, pwdResets: 0,
        cloudOnly: true, upn, licenses: licId ? [licId] : [], mfa: 'not-registered', roles: [], aliases: [], forwardTo: null, autoReply: '', sessionsRevoked: null
      };
      S.state.objects.push(u);
      ui.fly = { kind: 'user', id: u.id }; ui.tab = 'account';
      S.did(`Created cloud-only user ${display}`, `<p>The account exists only in Microsoft Entra ID — there is no matching object in Active Directory, so this person cannot log on to a domain PC or reach file shares.</p>${licId ? `<p>A ${h(lic(licId).name)} licence was assigned.</p>` : '<p>⚠️ No licence was assigned, so the user can sign in but has no mailbox, Teams or Office apps.</p>'}<p>On first sign-in they will be asked to register MFA.</p>`);
      S.commit();
      S.modal({ title: 'User added', theme: 'fluent', width: 440, body: `<div class="ffrm"><p>✅ <b>${h(display)}</b> has been added.</p><p>Username: <code>${h(upn)}</code></p><div class="temp" data-x="m.pw.temp">Temporary password: <code>${tempPw()}</code></div></div>` });
    },

    addmember() {
      const f = ui.fly, t = f.kind === 'shared' ? S.state.shared.find(x => x.id === f.id) : S.state.cloudGroups.find(x => x.id === f.id);
      S.pick({
        title: 'Add members', theme: 'fluent', items: S.m365Users().filter(u => !t.members.includes(u.id) && (f.kind !== 'shared' || S.hasMailbox(u))).map(u => ({ id: u.id, label: u.display, sub: S.upn(u) })),
        onPick: ids => {
          t.members = t.members.concat(ids);
          S.did(`Added ${ids.length} member${ids.length > 1 ? 's' : ''} to ${t.name}`, f.kind === 'shared'
            ? `<p>${ids.map(id => h(S.obj(id).display)).join(', ')} now ${ids.length > 1 ? 'have' : 'has'} <b>Full Access</b> and <b>Send As</b> on ${h(t.email)}.</p><p>The shared mailbox appears automatically in their Outlook (auto-mapping) — usually within 30–60 minutes, after Outlook is restarted. They use their own password; a shared mailbox has none.</p>`
            : `<p>${ids.map(id => h(S.obj(id).display)).join(', ')} added to ${h(t.name)}. ${t.kind === 'm365' ? 'They gain access to the Team, its files and its shared inbox.' : 'They will now receive mail sent to ' + h(t.email) + '.'}</p>`);
          S.commit();
        }
      });
    },

    rmmember(d) {
      const f = ui.fly, t = f.kind === 'shared' ? S.state.shared.find(x => x.id === f.id) : S.state.cloudGroups.find(x => x.id === f.id);
      t.members = t.members.filter(x => x !== d.id);
      S.did(`Removed ${S.obj(d.id).display} from ${t.name}`, '<p>Access is removed. For a shared mailbox it disappears from the person\'s Outlook after its next restart.</p>');
      S.commit();
    },

    delgroup() {
      const g = S.state.cloudGroups.find(x => x.id === ui.fly.id);
      S.confirm('Delete group?', `Delete <b>${h(g.name)}</b>? For a Microsoft 365 group this also removes its Team, files and conversations (recoverable for 30 days).`, () => {
        S.state.cloudGroups = S.state.cloudGroups.filter(x => x.id !== g.id); ui.fly = null;
        S.did(`Deleted group ${g.name}`, '<p>Deleted Microsoft 365 groups sit in "Deleted groups" for 30 days. Distribution lists are gone immediately.</p>'); S.commit();
      }, 'fluent');
    },

    addgroup() {
      const kind = ui.gtab === 'dl' ? 'dl' : 'm365';
      S.modal({
        title: kind === 'dl' ? 'Add a distribution list' : 'Add a Microsoft 365 group', theme: 'fluent', width: 440,
        body: `<div class="ffrm"><label data-x="${kind === 'dl' ? 'm.g.tab.dl' : 'm.g.tab.m365'}">Name<input type="text" id="gn"></label><label>Description<input type="text" id="gd"></label><label data-x="m.u.alias">Group email address<span class="inline"><input type="text" id="ge"><input type="text" value="@${h(S.MAIL)}" disabled></span></label></div>`,
        buttons: [{
          label: 'Create group', primary: true, onClick: m => {
            const name = m.$('#gn').value.trim(), e = m.$('#ge').value.trim().toLowerCase();
            if (!name || !/^[a-z0-9._-]+$/.test(e)) return false;
            S.state.cloudGroups.push({ id: S.uid('cg'), kind, name, email: e + '@' + S.MAIL, desc: m.$('#gd').value, members: [] });
            S.did(`Created ${kind === 'dl' ? 'distribution list' : 'Microsoft 365 group'} ${name}`, kind === 'dl' ? '<p>A distribution list is just an email address that fans out to its members. It grants no access to anything.</p>' : '<p>A Microsoft 365 group comes with a shared inbox, calendar, SharePoint site and (optionally) a Team. Members get access to all of them at once.</p>');
            S.commit();
          }
        }, { label: 'Cancel' }]
      });
    },

    addshared() {
      S.modal({
        title: 'Add a shared mailbox', theme: 'fluent', width: 440,
        body: `<div class="ffrm"><label data-x="m.nav.shared">Name<input type="text" id="sn"></label><label data-x="m.u.alias">Email<span class="inline"><input type="text" id="se"><input type="text" value="@${h(S.MAIL)}" disabled></span></label></div>`,
        buttons: [{
          label: 'Save changes', primary: true, onClick: m => {
            const name = m.$('#sn').value.trim(), e = m.$('#se').value.trim().toLowerCase();
            if (!name || !/^[a-z0-9._-]+$/.test(e)) return false;
            const s = { id: S.uid('sm'), name, email: e + '@' + S.MAIL, members: [] };
            S.state.shared.push(s); ui.fly = { kind: 'shared', id: s.id };
            S.did(`Created shared mailbox ${name}`, '<p>Shared mailboxes are free (no licence) up to 50 GB. Nobody signs in to them directly — you add members, and it shows up inside each member\'s own Outlook.</p><p>Next step: add the people who need to use it.</p>');
            S.commit();
          }
        }, { label: 'Cancel' }]
      });
    }
  };

  // ---------------------------------------------------------------------------
  // View
  // ---------------------------------------------------------------------------
  S.views.m365 = {
    render(root) {
      if (ui.fly && ui.fly.kind === 'user' && !S.obj(ui.fly.id)) ui.fly = null;
      const ac = AC[ui.page];
      const page = ac ? `<h1>${h(ac[0])}</h1><div class="m3-card wide" data-x="${NAV[6].kids.find(k => k.id === ui.page).x}"><h3>Not part of this simulation yet</h3><p>${h(ac[1])}</p><p class="muted">In real life this link opens a separate, specialised portal. First-line support mostly works in the main admin center you are in now; second-line and administrators live in these.</p></div>` : pages[ui.page]();
      root.innerHTML = `
      <div class="m3">
        <div class="m3-top"><span class="waffle" data-x="m.waffle">⠿</span><b data-x="m.window">Microsoft 365 admin center</b><em>simulation</em><span class="grow"></span><span class="m3-org" data-x="m.org">${h(S.COMPANY)}</span><span class="ava sm me" data-x="m.me">AM</span></div>
        <div class="m3-body">
          <nav class="m3-nav" data-scroll="m3nav">${NAV.map(n => n.kids
            ? `<div class="m3-navh" data-x="${n.x}"><i>${n.icon}</i>${n.label}</div>` + n.kids.map(k => `<button class="sub ${ui.page === k.id ? 'on' : ''}" data-act="page" data-id="${k.id}" data-x="${k.x}">${k.label}</button>`).join('')
            : `<button class="${ui.page === n.id ? 'on' : ''}" data-act="page" data-id="${n.id}" data-x="${n.x}"><i>${n.icon}</i>${n.label}</button>`).join('')}</nav>
          <div class="m3-page" data-scroll="m3page">${page}</div>
          ${ui.fly ? `<aside class="m3-fly${flyKey() !== shownFly ? ' anim' : ''}" data-scroll="m3fly"><button class="fclose" data-act="closefly" title="Close">✕</button>${flyHtml()}</aside>` : ''}
        </div>
      </div>`;
      shownFly = flyKey();   // the flyout only slides in when it is newly opened, not on every redraw
      root.onclick = e => { const a = e.target.closest('[data-act]'); if (a && acts[a.dataset.act]) acts[a.dataset.act](a.dataset, e); };
      const q = S.$('#m3q', root), f = S.$('#m3filter', root);
      if (q) q.oninput = () => { ui.q = q.value; S.$('#m3users', root).innerHTML = userRows(); };
      if (f) f.onchange = () => { ui.filter = f.value; S.$('#m3users', root).innerHTML = userRows(); };
      // Add-user form: suggest display name and username while typing
      const af = S.$('#au-first', root);
      if (af) { const sync = () => { const a = af.value.trim(), b = S.$('#au-last', root).value.trim(); S.$('#au-display', root).value = (a + ' ' + b).trim(); S.$('#au-user', root).value = (a + (b ? '.' + b : '')).toLowerCase().replace(/[^a-z0-9.]/g, ''); }; af.oninput = sync; S.$('#au-last', root).oninput = sync; }
    }
  };

  // Jump straight to a user's flyout from elsewhere in the simulator.
  S.m365Show = function (id) { ui.page = 'users'; ui.q = ''; ui.filter = 'all'; ui.fly = { kind: 'user', id }; ui.tab = 'account'; S.go('m365'); };
})();
