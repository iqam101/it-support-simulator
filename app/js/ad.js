// =============================================================================
// ad.js — a simulation of "Active Directory Users and Computers" (ADUC),
// the console IT support uses every day to manage users, groups and computers.
//
// Layout mirrors the real tool: menu bar, toolbar, a tree of containers on the
// left and the objects inside the selected container on the right.
// Right-click (or double-click) objects, exactly as you would in the real console.
//
// Sim.act.* holds the actual changes (unlock, reset password, move ...). The
// terminal uses the same functions, so a PowerShell command and a right-click
// do exactly the same thing — as they do in real life.
// =============================================================================
(function () {
  const S = Sim, h = S.h;

  // What the learner currently has selected in the console
  // "adv" is View › Advanced Features; "back"/"fwd" are the history behind the toolbar arrows.
  const ui = { sel: 'bw-staff', open: { root: 1, bw: 1, 'bw-staff': 1 }, pick: null, adv: false, back: [], fwd: [] };

  // Icons drawn like the real console's. A disabled account gets the small down-arrow badge.
  const ICON = { user: S.ic('user'), group: S.ic('group'), computer: S.ic('computer'), ou: S.ic('ou'), container: S.ic('folder'), domain: S.ic('domain') };
  const ico = o => o.type === 'group' ? ICON.group : S.ic([o.type].concat(o.enabled === false ? ['off'] : [], o.locked ? ['lock'] : []));
  const createIn = (parentId, icon) => `<div class="create-in" data-x="ad.nu.createin">${S.ic(icon || 'user', 32)}<span>Create in: &nbsp; ${h(S.pathOf(parentId))}</span></div>`;
  const CX = { root: 'ad.domain', builtin: 'ad.c.builtin', computers: 'ad.c.computers', dc: 'ad.c.dc', users: 'ad.c.users', 'bw-groups': 'ad.ou.groups', 'bw-ws': 'ad.ou.ws', 'bw-servers': 'ad.ou.servers', 'bw-svc': 'ad.ou.svc', 'bw-disabled': 'ad.ou.disabled' };
  const cx = c => CX[c.id] || 'ad.ou';
  const kids = id => S.state.containers.filter(c => c.parent === id).sort((a, b) => a.name.localeCompare(b.name));
  const typeText = o => o.type === 'user' ? 'User' : o.type === 'computer' ? 'Computer' : `${o.gtype} Group - ${o.scope}`;
  const objX = o => o.type === 'group' ? 'ad.obj.group' : o.type === 'computer' ? (o.enabled ? 'ad.obj.computer' : 'ad.obj.computer.disabled') : (o.locked ? 'ad.obj.user.locked' : !o.enabled ? 'ad.obj.user.disabled' : 'ad.obj.user');
  const syncNote = u => u.type !== 'user' ? '' : S.inSyncScope(u)
    ? '<p class="sync"><gl-i class=sync></gl-i> This account is in the OU that Entra Connect synchronises, so the change is copied to Microsoft 365 at the next sync cycle (up to 30 minutes in real life; instant in this simulator).</p>'
    : '<p class="sync">This account is outside the synchronised OU, so Microsoft 365 never sees it.</p>';

  // ---------------------------------------------------------------------------
  // Sim.act — the real changes. Shared with the terminal.
  // ---------------------------------------------------------------------------
  S.act = {
    unlock(u) {
      u.locked = false; u.badPwd = 0;
      S.did(`Unlocked ${u.display}`, `<p>Active Directory cleared the <code>lockoutTime</code> attribute and set the bad-password counter back to 0. ${h(u.first)} can sign in again straight away with their <b>existing</b> password — unlocking does not change it.</p><p>If the account locks again within minutes, something is still sending an old password: a phone's mail app, a mapped drive, a saved Wi-Fi password or a second PC that is still logged on.</p>`);
    },
    resetPassword(u, must, unlock) {
      u.pwdResets++; u.mustChange = !!must;
      u.pwdLastSet = must ? null : new Date().toISOString();
      if (unlock && u.locked) { u.locked = false; u.badPwd = 0; }
      S.did(`Reset password for ${u.display}`, `<p>The domain controller replaced the account's password hash. The old password stopped working immediately.</p>` +
        (must ? `<p><code>pwdLastSet</code> was set to 0, which forces ${h(u.first)} to choose a new private password at the next sign-in — so you never know their real password.</p>` : `<p>You did <b>not</b> tick "must change password", so you now know this user's password. That is normally against policy.</p>`) +
        (unlock ? '<p>The account was also unlocked.</p>' : '') + syncNote(u));
    },
    setEnabled(o, on) {
      o.enabled = on;
      const n = S.nameOf(o);
      S.did(`${on ? 'Enabled' : 'Disabled'} ${n}`, on
        ? `<p>The ACCOUNTDISABLE flag was removed from <code>userAccountControl</code>. ${h(n)} can authenticate again.</p>${syncNote(o)}`
        : `<p>The ACCOUNTDISABLE flag was set in <code>userAccountControl</code>. New sign-ins are refused, but nothing is deleted: mailbox, files, group memberships and the SID are all kept, so the account can be re-enabled later.</p><p>Someone already signed in can keep working until their Kerberos ticket expires (up to 10 hours). For an urgent case also reset the password and sign them out of Microsoft 365.</p>${syncNote(o)}`);
    },
    addToGroup(o, g) {
      if (g.members.includes(o.id)) return false;
      g.members.push(o.id);
      S.did(`Added ${S.nameOf(o)} to ${g.name}`, `<p>${h(S.nameOf(o))} was added to the group's <code>member</code> attribute. Group purpose: <i>${h(g.desc)}</i></p><p>Access comes from the group, not from the person. The new membership is put into the user's security token only when they <b>sign out and back in</b> (or the PC restarts for computer accounts) — until then nothing changes for them.</p>`);
      return true;
    },
    removeFromGroup(o, g) {
      if (!g.members.includes(o.id)) return false;
      g.members = g.members.filter(m => m !== o.id);
      S.did(`Removed ${S.nameOf(o)} from ${g.name}`, `<p>${h(S.nameOf(o))} no longer gets whatever <b>${h(g.name)}</b> grants (${h(g.desc)}). As with adding, it takes effect at their next sign-in.</p>`);
      return true;
    },
    move(o, dest) {
      const from = S.pathOf(o.parent);
      o.parent = dest;
      S.did(`Moved ${S.nameOf(o)}`, `<p>From <code>${h(from)}</code> to <code>${h(S.pathOf(dest))}</code>.</p><p>Moving changes the object's distinguished name and — more importantly — which <b>Group Policies</b> apply to it, because policies are linked to OUs. Group memberships and the password are not affected.</p>${syncNote(o)}`);
    },
    resetComputer(c) {
      c.resetCount++; c.trustBroken = false;
      S.did(`Reset computer account ${c.name}`, `<p>Every domain PC has its own account and secret password that it changes automatically every 30 days. When the PC and the domain disagree about that password you get <i>"The trust relationship between this workstation and the primary domain failed"</i>.</p><p>Resetting puts the account back to a known state so the secure channel can be re-established. In real life you then re-join the PC to the domain, or run <code>Test-ComputerSecureChannel -Repair</code> on it as a local admin.</p>`);
    }
  };

  // ---------------------------------------------------------------------------
  // Main console
  // ---------------------------------------------------------------------------
  function treeNode(c, depth) {
    const ks = kids(c.id), open = ui.open[c.id];
    return `<div class="tn ${ui.sel === c.id ? 'sel' : ''}" style="padding-left:${6 + depth * 16}px" data-act="sel" data-id="${c.id}" data-x="${cx(c)}">` +
      `<span class="tw ${open ? 'open' : ''}" data-act="tog" data-id="${c.id}">${ks.length ? (open ? '◢' : '▷') : ''}</span><span class="ti">${ICON[c.kind]}</span>${h(c.name)}</div>` +
      (open ? ks.map(k => treeNode(k, depth + 1)).join('') : '') +
      // Advanced Features reveals the system containers that are normally hidden
      (open && c.id === 'root' && ui.adv ? ['LostAndFound', 'Program Data', 'System'].map(n => `<div class="tn" style="padding-left:${6 + (depth + 1) * 16}px" data-x="ad.view.advanced"><span class="tw">▷</span><span class="ti">${ICON.container}</span>${n}</div>`).join('') : '');
  }

  // Move to another container, remembering where we were for the Back arrow.
  function goTo(id) { if (id !== ui.sel) { ui.back.push(ui.sel); ui.fwd = []; ui.sel = id; } ui.pick = null; }
  const tb = (act, icon, title, x, off) => `<button data-act="${act}" data-x="${x}" title="${title}" ${off ? 'disabled' : ''}>${S.ic(icon)}</button>`;

  function rows() {
    const cs = kids(ui.sel).map(c => `<tr data-id="${c.id}" data-kind="c" class="${ui.pick === c.id ? 'sel' : ''}" data-x="${cx(c)}"><td><span class="ti">${ICON[c.kind]}</span>${h(c.name)}</td><td>${c.kind === 'ou' ? 'Organizational Unit' : 'Container'}</td><td></td></tr>`);
    const order = { user: 1, group: 2, computer: 3 };
    const os = S.state.objects.filter(o => o.parent === ui.sel).sort((a, b) => order[a.type] - order[b.type] || S.nameOf(a).localeCompare(S.nameOf(b)))
      .map(o => `<tr data-id="${o.id}" data-kind="o" class="${ui.pick === o.id ? 'sel' : ''} ${o.enabled === false ? 'off' : ''}" data-x="${objX(o)}"><td><span class="ti">${ico(o)}</span>${h(S.nameOf(o))}</td><td>${h(typeText(o))}</td><td>${h(o.desc || '')}</td></tr>`);
    return cs.concat(os);
  }

  S.views.ad = {
    render(root) {
      const r = rows(), here = S.container(ui.sel);
      root.innerHTML = S.frame.win({
        icon: S.ic('aduc'), title: 'Active Directory Users and Computers', x: 'ad.window', body: `
      <div class="mmc">
        <div class="mmc-menu">
          <button data-act="m-file" data-x="ad.menu.file">File</button><button data-act="m-action" data-x="ad.menu.action">Action</button><button data-act="m-view" data-x="ad.menu.view">View</button><button data-act="m-help" data-x="ad.menu.help">Help</button>
        </div>
        <div class="mmc-tools">
          ${tb('back', 'back', 'Back', 'ad.tb.back', !ui.back.length)}${tb('fwd', 'fwd', 'Forward', 'ad.tb.back', !ui.fwd.length)}${tb('up', 'up', 'Up one level', 'ad.tb.up', !here || !here.parent)}<span class="tsep"></span>
          ${tb('props', 'props', 'Properties', 'ad.tb.props')}${tb('del', 'del', 'Delete', 'ad.tb.delete')}${tb('refresh', 'refresh', 'Refresh', 'ad.tb.refresh')}${tb('help', 'help', 'Help', 'ad.menu.help')}<span class="tsep"></span>
          ${tb('newuser', ['user', 'star'], 'Create a new user in the current container', 'ad.tb.newuser')}${tb('newgroup', ['group', 'star'], 'Create a new group in the current container', 'ad.tb.newgroup')}${tb('newou', ['ou', 'star'], 'Create a new organizational unit in the current container', 'ad.tb.newou')}<span class="tsep"></span>
          ${tb('find', 'find', 'Find objects in Active Directory Domain Services', 'ad.tb.find')}${tb('addgrp', ['group', 'plus'], 'Add the selected objects to a group you specify', 'ad.m.addgroup')}
        </div>
        <div class="mmc-main">
          <div class="mmc-tree" data-scroll="adtree">
            <div class="tn top" data-x="ad.window"><span class="tw"></span><span class="ti">${S.ic('aduc')}</span>Active Directory Users and Computers [BW-DC01.${h(S.DOMAIN)}]</div>
            <div class="tn" style="padding-left:22px" data-x="ad.tree.saved"><span class="tw">▷</span><span class="ti">${ICON.container}</span>Saved Queries</div>
            ${treeNode(S.container('root'), 1)}
          </div>
          <div class="mmc-list" data-scroll="adlist">
            <table><thead><tr><th data-x="ad.col.name">Name</th><th data-x="ad.col.type">Type</th><th data-x="ad.col.desc">Description</th></tr></thead>
            <tbody>${r.join('') || '<tr class="empty"><td colspan="3">There are no items to show in this view.</td></tr>'}</tbody></table>
          </div>
        </div>
        <div class="mmc-status" data-x="ad.status"><span>${h(S.pathOf(ui.sel))}</span><span>${r.length} object${r.length === 1 ? '' : 's'}</span><span>Tip: right-click an object for its actions · double-click for Properties</span></div>
      </div>` });

      root.onclick = e => {
        const a = e.target.closest('[data-act]');
        if (a) return act(a.dataset.act, a.dataset.id, e, a);
        const tr = e.target.closest('tr[data-id]');
        if (tr) { ui.pick = tr.dataset.id; S.$$('.mmc-list tr.sel', root).forEach(x => x.classList.remove('sel')); tr.classList.add('sel'); }
      };
      root.ondblclick = e => { const tr = e.target.closest('tr[data-id]'); if (tr) openItem(tr.dataset.id); };
      root.oncontextmenu = e => {
        const tr = e.target.closest('tr[data-id]'), tn = e.target.closest('.tn[data-id]');
        if (tr) { ui.pick = tr.dataset.id; S.$$('.mmc-list tr.sel', root).forEach(x => x.classList.remove('sel')); tr.classList.add('sel'); S.ctx(e, menuFor(tr.dataset.id)); }
        else if (tn) S.ctx(e, menuFor(tn.dataset.id));
        else if (e.target.closest('.mmc-list')) S.ctx(e, menuFor(ui.sel));
      };
    }
  };

  const ADDS = 'Active Directory Domain Services';
  function act(name, id, e, el) {
    const picked = ui.pick && (S.obj(ui.pick) || S.container(ui.pick));
    const step = (from, to) => { let t; do { t = from.pop(); } while (t && !S.container(t)); if (t) { to.push(ui.sel); ui.sel = t; ui.pick = null; } S.render(); };
    if (name === 'sel') { goTo(id); ui.open[id] = 1; S.render(); }
    else if (name === 'tog') { ui.open[id] = !ui.open[id]; S.render(); }
    else if (name === 'back') step(ui.back, ui.fwd);
    else if (name === 'fwd') step(ui.fwd, ui.back);
    else if (name === 'up') { const c = S.container(ui.sel); if (c && c.parent) { goTo(c.parent); S.render(); } }
    else if (name === 'help') S.explain('ad.window', true);
    else if (name === 'addgrp') { if (picked && picked.type === 'user') addToGroups(picked); else S.alert(ADDS, 'Select a user in the list first. This button then adds the selected user to a group you choose.'); }
    // The menu bar. Greyed-out entries exist in the real console but are not part of this simulation.
    else if (name === 'm-file') S.ctx(e, [{ label: 'Options…', disabled: true }, { sep: 1 }, { label: 'Exit', onClick: () => S.closeWin('ad') }], el);
    else if (name === 'm-action') S.ctx(e, menuFor(ui.pick || ui.sel), el);
    else if (name === 'm-view') S.ctx(e, [
      { label: 'Add/Remove Columns…', disabled: true }, { sep: 1 },
      { label: 'Large Icons', disabled: true }, { label: 'Small Icons', disabled: true }, { label: 'List', disabled: true }, { label: 'Detail', checked: true, disabled: true }, { sep: 1 },
      { label: 'Users, Contacts, Groups, and Computers as containers', disabled: true },
      { label: 'Advanced Features', checked: ui.adv, x: 'ad.view.advanced', onClick: () => { ui.adv = !ui.adv; S.render(); S.explain('ad.view.advanced', true); } },
      { label: 'Filter Options…', disabled: true }], el);
    else if (name === 'm-help') S.ctx(e, [
      { label: 'Help Topics', onClick: () => S.explain('ad.window', true) }, { sep: 1 },
      { label: 'About Active Directory Domain Services…', onClick: () => S.alert('About ' + ADDS, `<b>Active Directory Users and Computers</b><br>Simulated console · IT Support Simulator<br><br>Connected to: BW-DC01.${h(S.DOMAIN)}<br>Domain functional level: Windows Server 2016`) }], el);
    else if (name === 'newuser') newUser(ui.sel);
    else if (name === 'newgroup') newGroup(ui.sel);
    else if (name === 'newou') newOU(ui.sel);
    else if (name === 'find') find();
    else if (name === 'refresh') { S.render(); S.toast('View refreshed from BW-DC01.'); }
    else if (name === 'props') { if (picked && picked.type) openItem(picked.id); else S.alert('Properties', 'Select a user, group or computer in the list first, then choose Properties.'); }
    else if (name === 'del') { if (picked) del(picked.id); else S.alert('Delete', 'Select an object in the list first.'); }
  }

  function openItem(id) {
    const o = S.obj(id);
    if (!o) { goTo(id); ui.open[id] = 1; return S.render(); }
    if (o.type === 'user') userProps(o); else if (o.type === 'group') groupProps(o); else computerProps(o);
  }

  // Right-click menus — the same entries the real console shows.
  function menuFor(id) {
    const o = S.obj(id);
    if (!o) {
      const c = S.container(id);
      return [
        { label: 'Delegate Control…', disabled: true },
        { label: 'Find…', x: 'ad.tb.find', onClick: find },
        {
          label: 'New', x: 'ad.m.new', sub: [
            { label: 'Computer', disabled: true }, { label: 'Contact', disabled: true },
            { label: 'Group', x: 'ad.tb.newgroup', onClick: () => newGroup(id) },
            { label: 'InetOrgPerson', disabled: true },
            { label: 'Organizational Unit', x: 'ad.tb.newou', onClick: () => newOU(id) },
            { label: 'Printer', disabled: true }, { label: 'Shared Folder', disabled: true },
            { label: 'User', x: 'ad.tb.newuser', onClick: () => newUser(id) }]
        },
        { sep: 1 },
        { label: 'Delete', x: 'ad.tb.delete', disabled: c.kind !== 'ou', onClick: () => del(id) },
        { label: 'Refresh', x: 'ad.tb.refresh', onClick: () => S.render() },
        { sep: 1 },
        { label: 'Help', onClick: () => S.explain(cx(c), true) }
      ];
    }
    if (o.type === 'user') return [
      { label: 'Add to a group…', x: 'ad.m.addgroup', onClick: () => addToGroups(o) },
      { label: o.enabled ? 'Disable Account' : 'Enable Account', x: 'ad.m.disable', onClick: () => { S.act.setEnabled(o, !o.enabled); S.commit(); S.alert('Active Directory Domain Services', `Object ${h(o.display)} has been ${o.enabled ? 'enabled' : 'disabled'}.`); } },
      { label: 'Reset Password…', x: 'ad.m.reset', onClick: () => resetPw(o) },
      { label: 'Move…', x: 'ad.m.move', onClick: () => move(o) },
      { sep: 1 },
      { label: 'Delete', x: 'ad.tb.delete', onClick: () => del(id) },
      { sep: 1 },
      { label: 'Properties', bold: true, x: 'ad.tb.props', onClick: () => userProps(o) }
    ];
    if (o.type === 'group') return [
      { label: 'Move…', x: 'ad.m.move', onClick: () => move(o) },
      { label: 'Delete', x: 'ad.tb.delete', onClick: () => del(id) },
      { sep: 1 },
      { label: 'Properties', bold: true, x: 'ad.tb.props', onClick: () => groupProps(o) }
    ];
    return [
      { label: o.enabled ? 'Disable Account' : 'Enable Account', x: 'ad.m.disable', onClick: () => { S.act.setEnabled(o, !o.enabled); S.commit(); } },
      { label: 'Reset Account', x: 'ad.m.resetcomp', onClick: () => S.confirm('Active Directory Domain Services', `Are you sure you want to reset this computer account?<br><br><b>${h(o.name)}</b>`, () => { S.act.resetComputer(o); S.commit(); S.alert('Active Directory Domain Services', `Account ${h(o.name)} was successfully reset.`); }) },
      { label: 'Move…', x: 'ad.m.move', onClick: () => move(o) },
      { sep: 1 },
      { label: 'Delete', x: 'ad.tb.delete', onClick: () => del(id) },
      { sep: 1 },
      { label: 'Properties', bold: true, x: 'ad.tb.props', onClick: () => computerProps(o) }
    ];
  }

  // ---------------------------------------------------------------------------
  // Reset Password dialog
  // ---------------------------------------------------------------------------
  function resetPw(u) {
    S.modal({
      title: 'Reset Password', width: 400,
      body: `<div class="frm">
        <label data-x="ad.rp.new">New password:<input type="password" id="rp1" autocomplete="off"></label>
        <label data-x="ad.rp.new">Confirm password:<input type="password" id="rp2" autocomplete="off"></label>
        <label class="ck" data-x="ad.rp.must"><input type="checkbox" id="rpm" checked> User must change password at next logon</label>
        <p class="note">The user must logoff and then logon again for the change to take effect.</p>
        <p data-x="ad.rp.lock">Account Lockout Status on this Domain Controller: <b>${u.locked ? 'Locked out' : 'Unlocked'}</b></p>
        <label class="ck" data-x="ad.rp.unlock"><input type="checkbox" id="rpu" ${u.locked ? '' : 'disabled'}> Unlock the user's account</label>
        <p class="simtip" data-x="ad.rp.policy">Brightwave password policy: at least 8 characters, using 3 of these 4 — lower case, UPPER case, numbers, symbols — and not containing the logon name.</p>
      </div>`,
      buttons: [{
        label: 'OK', primary: true, onClick: m => {
          const p1 = m.$('#rp1').value, p2 = m.$('#rp2').value, must = m.$('#rpm').checked;
          if (p1 !== p2) { S.alert('Active Directory Domain Services', 'The New and Confirm passwords must match. Please re-type them.', null, 'error'); return false; }
          if (!S.pwOk(p1, u.sam)) { S.alert('Active Directory Domain Services', `Windows cannot complete the password change for ${h(u.display)} because:<br><br>The password does not meet the password policy requirements. Check the minimum password length, password complexity and password history requirements.`, null, 'error'); S.explain('ad.rp.policy', true); return false; }
          if (must && u.pwdNeverExpires) { S.alert('Active Directory Domain Services', 'This account has "Password never expires" set, so the user will not be required to change the password at next logon. Untick one of the two options.', null, 'warn'); return false; }
          S.act.resetPassword(u, must, m.$('#rpu').checked);
          S.commit();
          S.alert('Active Directory Domain Services', `The password for ${h(u.display)} has been changed.`);
        }
      }, { label: 'Cancel' }]
    });
  }

  // ---------------------------------------------------------------------------
  // Add to group / Move / Delete / Find
  // ---------------------------------------------------------------------------
  const groupItems = exclude => S.all('group').filter(g => !exclude.includes(g.id) && g.id !== 'g-du' && g.id !== 'g-dcomp').map(g => ({ id: g.id, label: g.name, sub: g.desc, icon: ICON.group }));

  function addToGroups(o) {
    S.pick({
      title: 'Select Groups', x: 'ad.picker', prompt: 'Enter the object names to select:', items: groupItems(S.groupsOf(o.id).map(g => g.id)),
      onPick: ids => { ids.forEach(id => S.act.addToGroup(o, S.obj(id))); S.commit(); S.alert('Active Directory Domain Services', 'The Add to Group operation was successfully completed.'); }
    });
  }

  function move(o) {
    const opts = [];
    (function walk(c, d) { opts.push(`<label class="pick-row" style="padding-left:${8 + d * 16}px"><input type="radio" name="mv" value="${c.id}" ${c.kind === 'domain' ? 'disabled' : ''}><span>${ICON[c.kind]} ${h(c.name)}</span></label>`); kids(c.id).forEach(k => walk(k, d + 1)); })(S.container('root'), 0);
    S.modal({
      title: 'Move', width: 380,
      body: `<div class="frm"><p data-x="ad.m.move">Move object into container:</p><div class="pick-list tall">${opts.join('')}</div></div>`,
      buttons: [{ label: 'OK', primary: true, onClick: m => { const c = m.$('input[name=mv]:checked'); if (!c) return false; if (c.value !== o.parent) { S.act.move(o, c.value); S.commit(); } } }, { label: 'Cancel' }]
    });
  }

  function del(id) {
    const o = S.obj(id), c = S.container(id);
    if (c) {
      if (c.kind !== 'ou') return S.alert('Active Directory Domain Services', 'Built-in containers cannot be deleted.', null, 'error');
      if (c.protected) { S.explain('ad.protect', true); return S.alert('Active Directory Domain Services', `You do not have sufficient privileges to delete ${h(c.name)}, or this object is protected from accidental deletion.`, null, 'error'); }
      if (kids(id).length || S.state.objects.some(x => x.parent === id)) return S.alert('Active Directory Domain Services', 'This OU still contains objects. Move or delete them first.', null, 'error');
      return S.confirm('Active Directory Domain Services', `Are you sure you want to delete the Organizational Unit named '${h(c.name)}'?`, () => {
        S.state.containers = S.state.containers.filter(x => x.id !== id); if (ui.sel === id) ui.sel = c.parent; ui.pick = null;
        S.did(`Deleted OU ${c.name}`, '<p>The empty OU was removed from the directory. Any Group Policy that was linked to it no longer applies to anything.</p>'); S.commit();
      });
    }
    if (!o) return;
    if (['u-admin', 'u-guest', 'u-krbtgt', 'u-you', 'c-dc01', 'c-dc02', 'c-it01'].includes(id) || (o.type === 'group' && (o.parent === 'builtin' || o.parent === 'users'))) {
      return S.alert('Active Directory Domain Services', `${h(S.nameOf(o))} is a critical object in this simulation and cannot be deleted. In a real domain, deleting built-in accounts, domain controllers or your own admin account can take the whole company offline.`, null, 'error');
    }
    const kind = o.type === 'user' ? 'User' : o.type === 'group' ? 'Group' : 'Computer';
    S.explain('ad.tb.delete', true);
    S.confirm('Active Directory Domain Services', `Are you sure you want to delete the ${kind} named '${h(S.nameOf(o))}'?`, () => {
      const name = S.nameOf(o);
      S.purge(id); ui.pick = null;
      S.did(`Deleted ${kind.toLowerCase()} ${name}`, `<p>The object and its unique security identifier (SID) are gone. Every permission and group membership that pointed at that SID is now orphaned.</p><p>Creating a new object with the same name does <b>not</b> bring access back — it gets a new SID. That is why companies <b>disable</b> leavers first and only delete after a retention period. (With the AD Recycle Bin enabled an admin can restore a deleted object for 180 days.)</p>`);
      S.commit();
    });
  }

  function find() {
    const m = S.modal({
      title: 'Find Users, Contacts, and Groups', width: 520,
      body: `<div class="frm"><div class="row2"><label data-x="ad.tb.find">Find:<select id="ft"><option value="">Users, Groups and Computers</option><option value="user">Users</option><option value="group">Groups</option><option value="computer">Computers</option></select></label>
        <label data-x="ad.tb.find">Name:<input type="text" id="fq" placeholder="name or logon name"></label></div>
        <div class="pick-list tall" id="fr"><div class="pick-none">Type a name and press Enter (or click Find Now).</div></div></div>`,
      buttons: [{ label: 'Find Now', primary: true, onClick: () => { run(); return false; } }, { label: 'Close' }]
    });
    function run() {
      const q = m.$('#fq').value.trim().toLowerCase(), t = m.$('#ft').value;
      const res = S.state.objects.filter(o => o.parent && (!t || o.type === t) && (S.nameOf(o) + ' ' + (o.sam || '')).toLowerCase().includes(q));
      m.$('#fr').innerHTML = res.length ? res.map(o => `<div class="pick-row find-row" data-id="${o.id}"><span>${ICON[o.type]} ${h(S.nameOf(o))}</span><em>${h(typeText(o))} · ${h(S.pathOf(o.parent))}</em></div>`).join('') : '<div class="pick-none">No items match the current search.</div>';
      m.$$('.find-row').forEach(r => {
        r.ondblclick = () => openItem(r.dataset.id);
        r.oncontextmenu = e => S.ctx(e, menuFor(r.dataset.id));
        r.onclick = () => { const o = S.obj(r.dataset.id); ui.sel = o.parent; ui.pick = o.id; for (let c = S.container(o.parent); c; c = S.container(c.parent)) ui.open[c.id] = 1; S.render(); };
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Properties dialogs (tabbed, like the real ones)
  // ---------------------------------------------------------------------------
  // Shared plumbing: a draft object "d" is edited by inputs marked data-f; nothing
  // is written to the directory until OK or Apply — just like the real dialogs.
  function tabbed(title, tabs, start, pane, apply, width) {
    let tab = start || tabs[0];
    const m = S.modal({
      title, width: width || 480, body: '',
      buttons: [{ label: 'OK', primary: true, onClick: () => apply() }, { label: 'Cancel' }, { label: 'Apply', x: 'ad.p.apply', onClick: () => { apply(); draw(); return false; } }, { label: 'Help', onClick: () => { S.explain(key(tab), true); return false; } }]
    });
    const key = t => 'ad.tab.' + t.toLowerCase().replace(/[^a-z0-9]/g, '');
    function draw() {
      m.body.innerHTML = `<div class="tabs">${tabs.map(t => `<button class="${t === tab ? 'on' : ''}" data-tab="${t}" data-x="${key(t)}">${t}</button>`).join('')}</div><div class="tabpane">${pane(tab)}</div>`;
      m.$$('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; draw(); });
      m.$$('[data-f]').forEach(inp => { const set = () => m.onField(inp.dataset.f, inp.type === 'checkbox' ? inp.checked : inp.value); inp.oninput = set; inp.onchange = set; });
      if (m.onDraw) m.onDraw();
    }
    m.draw = draw;
    return m;
  }
  const field = (label, f, val, x, attrs) => `<label data-x="${x}">${label}<input type="text" data-f="${f}" value="${h(val)}" ${attrs || ''}></label>`;
  const check = (label, f, val, x, attrs) => `<label class="ck" data-x="${x}"><input type="checkbox" data-f="${f}" ${val ? 'checked' : ''} ${attrs || ''}><span>${label}</span></label>`;

  function userProps(u) {
    const d = {
      first: u.first, last: u.last, display: u.display, desc: u.desc, office: u.office, phone: u.phone, sam: u.sam, title: u.title, dept: u.dept, manager: u.manager || '',
      unlock: false, mustChange: u.mustChange, cannotChange: u.cannotChange, pwdNeverExpires: u.pwdNeverExpires, disabled: !u.enabled, groups: S.groupsOf(u.id).map(g => g.id)
    };
    // Details kept on the Address, Profile and Telephones tabs (empty until someone fills them in)
    const EXTRA = ['street', 'city', 'state', 'zip', 'country', 'web', 'profilePath', 'script', 'homeDrive', 'homeDir', 'homePhone', 'mobile', 'fax', 'ipPhone', 'notes'];
    EXTRA.forEach(f => { d[f] = u[f] || ''; });
    let selGroup = null;
    const head = `<div class="ps-big">${S.ic(u.enabled ? 'user' : ['user', 'off'], 32)}<b>${h(u.display)}</b></div>`;
    const area = (label, f, x, rows) => `<label data-x="${x}">${label}<textarea data-f="${f}" rows="${rows}">${h(d[f])}</textarea></label>`;
    // The Object and Attribute Editor tabs only exist while View › Advanced Features is ticked, as in the real console.
    const TABS = ['General', 'Address', 'Account', 'Profile', 'Telephones', 'Organization', 'Member Of', 'Dial-in'].concat(ui.adv ? ['Object', 'Attribute Editor'] : []);
    const m = tabbed(u.display + ' Properties', TABS, null, tab => {
      if (tab === 'General') return `<div class="frm">${head}
        <div class="row2">${field('First name:', 'first', d.first, 'ad.f.name')}${field('Last name:', 'last', d.last, 'ad.f.name')}</div>
        ${field('Display name:', 'display', d.display, 'ad.f.display')}${field('Description:', 'desc', d.desc, 'ad.col.desc')}
        <div class="row2">${field('Office:', 'office', d.office, 'ad.f.office')}${field('Telephone number:', 'phone', d.phone, 'ad.f.office')}</div>
        <label data-x="ad.f.email">E-mail:<input type="text" value="${h(S.upn(u))}" disabled></label>${field('Web page:', 'web', d.web, 'ad.f.office')}</div>`;
      if (tab === 'Address') return `<div class="frm" data-x="ad.tab.address">${area('Street:', 'street', 'ad.tab.address', 3)}
        ${field('City:', 'city', d.city, 'ad.tab.address')}${field('State/province:', 'state', d.state, 'ad.tab.address')}
        ${field('Zip/Postal Code:', 'zip', d.zip, 'ad.tab.address')}${field('Country/region:', 'country', d.country, 'ad.tab.address')}</div>`;
      if (tab === 'Profile') return `<div class="frm"><fieldset><legend>User profile</legend>${field('Profile path:', 'profilePath', d.profilePath, 'ad.f.profilepath')}${field('Logon script:', 'script', d.script, 'ad.f.script')}</fieldset>
        <fieldset data-x="ad.f.home"><legend>Home folder</legend><label>Connect:<span class="inline"><select data-f="homeDrive" style="width:70px;flex:none">${['', 'H:', 'U:', 'Z:'].map(l => `<option ${d.homeDrive === l ? 'selected' : ''}>${l}</option>`).join('')}</select><span style="align-self:center">To:</span><input type="text" data-f="homeDir" value="${h(d.homeDir)}" placeholder="\\\\BW-FS01\\home$\\${h(u.sam)}"></span></label></fieldset>
        <p class="simtip" data-x="ad.tab.profile">Most companies now set drive mappings and logon scripts with Group Policy instead of per user, so these boxes are often empty.</p></div>`;
      if (tab === 'Telephones') return `<div class="frm" data-x="ad.tab.telephones"><fieldset><legend>Telephone numbers</legend>${field('Home:', 'homePhone', d.homePhone, 'ad.tab.telephones')}${field('Mobile:', 'mobile', d.mobile, 'ad.tab.telephones')}${field('Fax:', 'fax', d.fax, 'ad.tab.telephones')}${field('IP phone:', 'ipPhone', d.ipPhone, 'ad.tab.telephones')}</fieldset>${area('Notes:', 'notes', 'ad.tab.telephones', 3)}</div>`;
      if (tab === 'Dial-in') return `<div class="frm" data-x="ad.tab.dialin"><fieldset><legend>Network Access Permission</legend><label class="ck"><input type="radio" disabled> Allow access</label><label class="ck"><input type="radio" disabled> Deny access</label><label class="ck"><input type="radio" disabled checked> Control access through NPS Network Policy</label></fieldset>
        <label class="ck"><input type="checkbox" disabled> Verify Caller-ID</label>
        <fieldset><legend>Callback Options</legend><label class="ck"><input type="radio" disabled checked> No Callback</label><label class="ck"><input type="radio" disabled> Set by Caller (Routing and Remote Access Service only)</label></fieldset>
        <p class="simtip">At Brightwave, remote access is decided by membership of the <b>VPN-Users</b> group (see the Member Of tab), so nothing is changed here.</p></div>`;
      if (tab === 'Attribute Editor') {
        const attrs = [['badPwdCount', u.badPwd, 'ad.a.badpwd'], ['cn', u.display], ['company', S.COMPANY], ['department', u.dept], ['description', u.desc], ['displayName', u.display], ['distinguishedName', S.dnOf(u), 'ad.a.dn'], ['givenName', u.first],
        ['lastLogonTimestamp', S.fmtDate(u.lastLogon), 'ad.a.lastlogon'], ['lockoutTime', u.locked ? 'Locked out (5 bad attempts)' : '0', 'ad.a.lockout'], ['mail', S.upn(u), 'ad.f.email'], ['memberOf', S.groupsOf(u.id).map(g => 'CN=' + g.name).join('; ')], ['objectClass', 'top; person; organizationalPerson; user'],
        ['pwdLastSet', u.pwdLastSet ? S.fmtDate(u.pwdLastSet) : '0', 'ad.a.pwdlastset'], ['sAMAccountName', u.sam, 'ad.f.sam'], ['sn', u.last], ['title', u.title], ['userAccountControl', u.enabled ? '0x200 = ( NORMAL_ACCOUNT )' : '0x202 = ( ACCOUNTDISABLE | NORMAL_ACCOUNT )', 'ad.a.uac'], ['userPrincipalName', S.upn(u), 'ad.f.upn'], ['whenCreated', S.fmtDate(u.created), 'ad.a.created']];
        return `<div class="frm"><p data-x="ad.tab.attributeeditor">Attributes:</p><div class="attr-box" data-x="ad.tab.attributeeditor"><table class="attred"><thead><tr><th>Attribute</th><th>Value</th></tr></thead><tbody>${attrs.map(a => `<tr ${a[2] ? `data-x="${a[2]}"` : ''}><td>${a[0]}</td><td>${a[1] === '' || a[1] == null ? '&lt;not set&gt;' : h(a[1])}</td></tr>`).join('')}</tbody></table></div>
          <div class="btnrow" style="margin-top:8px"><button class="btn" disabled>Edit</button><span class="grow"></span><button class="btn" disabled>Filter</button></div></div>`;
      }
      if (tab === 'Account') return `<div class="frm">
        <label data-x="ad.f.upn">User logon name:<span class="inline"><input type="text" data-f="sam" value="${h(d.sam)}"><input type="text" value="@${h(S.MAIL)}" disabled></span></label>
        <label data-x="ad.f.sam">User logon name (pre-Windows 2000):<span class="inline"><input type="text" value="${S.NETBIOS}\\" disabled><input type="text" value="${h(d.sam)}" disabled></span></label>
        <div class="btnrow" style="margin-bottom:10px"><button class="btn" id="lhBtn" data-x="ad.f.logonhours">Logon Hours…</button><button class="btn" id="ltBtn" data-x="ad.f.logonto">Log On To…</button></div>
        ${check(u.locked ? 'Unlock account. <b>This account is currently locked out on this Active Directory Domain Controller.</b>' : 'Unlock account', 'unlock', d.unlock, 'ad.f.unlock', u.locked ? '' : 'disabled')}
        <fieldset data-x="ad.f.options"><legend>Account options:</legend>
          ${check('User must change password at next logon', 'mustChange', d.mustChange, 'ad.rp.must')}
          ${check('User cannot change password', 'cannotChange', d.cannotChange, 'ad.f.cannot')}
          ${check('Password never expires', 'pwdNeverExpires', d.pwdNeverExpires, 'ad.f.never')}
          ${check('Account is disabled', 'disabled', d.disabled, 'ad.m.disable')}
        </fieldset>
        <fieldset data-x="ad.f.expires"><legend>Account expires</legend><label class="ck"><input type="radio" disabled ${u.expires ? '' : 'checked'}> Never</label><label class="ck"><input type="radio" disabled ${u.expires ? 'checked' : ''}> End of: &nbsp;<b>${u.expires ? S.fmtDate(u.expires) : ''}</b></label></fieldset></div>`;
      if (tab === 'Organization') return `<div class="frm">${field('Job Title:', 'title', d.title, 'ad.f.org')}${field('Department:', 'dept', d.dept, 'ad.f.org')}
        <label data-x="ad.f.org">Company:<input type="text" value="${h(S.COMPANY)}" disabled></label>
        <label data-x="ad.f.manager">Manager:<select data-f="manager"><option value="">(none)</option>${S.all('user').filter(x => x.id !== u.id && x.parent && S.inSyncScope(x)).map(x => `<option value="${x.id}" ${d.manager === x.id ? 'selected' : ''}>${h(x.display)} — ${h(x.title)}</option>`).join('')}</select></label></div>`;
      if (tab === 'Member Of') return `<div class="frm"><p data-x="ad.tab.memberof">Member of:</p>
        <div class="pick-list tall" data-x="ad.tab.memberof"><div class="pick-row static"><span>${ICON.group}Domain Users</span><em>${h(S.DOMAIN)}/Users (primary group)</em></div>${d.groups.map(id => { const g = S.obj(id); return `<div class="pick-row mo ${selGroup === id ? 'sel' : ''}" data-id="${id}"><span>${ICON.group}${h(g.name)}</span><em>${h(S.pathOf(g.parent))}</em></div>`; }).join('')}</div>
        <div class="btnrow"><button class="btn" id="moAdd" data-x="ad.m.addgroup">Add…</button><button class="btn" id="moRem" data-x="ad.f.remgroup">Remove</button></div>
        <p class="note" data-x="ad.f.primary">Primary group: Domain Users</p></div>`;
      // Object tab
      return `<div class="frm"><label data-x="ad.a.canon">Canonical name of object:<input type="text" value="${h(S.pathOf(u.parent))}/${h(u.display)}" disabled></label>
        <table class="attrs">
        <tr data-x="ad.tab.object"><th>Object class:</th><td>User</td></tr>
        <tr data-x="ad.a.created"><th>Created:</th><td>${S.fmtDate(u.created)}</td></tr>
        <tr data-x="ad.tab.object"><th>Modified:</th><td>${S.fmtDate(u.pwdLastSet || u.created)}</td></tr>
        <tr data-x="ad.tab.object"><th>Update Sequence Numbers (USNs):</th><td>Current: ${24100 + u.pwdResets * 7 + u.sam.length} &nbsp; Original: ${12300 + u.sam.length}</td></tr>
      </table><label class="ck" data-x="ad.protect" style="margin-top:12px"><input type="checkbox" disabled> Protect object from accidental deletion</label>
      <p class="note">The raw attributes behind the other tabs are on the <b>Attribute Editor</b> tab.</p></div>`;
    }, apply, 520);

    m.onField = (f, v) => { d[f] = v; };
    m.onDraw = () => {
      const lh = m.$('#lhBtn'), lt = m.$('#ltBtn');
      if (lh) lh.onclick = () => S.modal({
        title: 'Logon Hours for ' + u.display, width: 580,
        body: `<div class="frm" data-x="ad.f.logonhours"><div class="lh-grid"><span class="lh-d"></span>${Array.from({ length: 24 }, (_, i) => `<span class="lh-h">${i % 6 === 0 ? i : '·'}</span>`).join('')}${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map(n => `<span class="lh-d">${n}</span>` + '<span class="on"></span>'.repeat(24)).join('')}</div>
          <div class="lh-key"><span><i class="on"></i>Logon Permitted</span><span><i></i>Logon Denied</span><span class="muted">Sunday through Saturday from 12:00 AM to 12:00 AM</span></div></div>`,
        buttons: [{ label: 'OK', primary: true }, { label: 'Cancel' }]
      });
      if (lt) lt.onclick = () => S.modal({
        title: 'Logon Workstations', width: 390,
        body: `<div class="frm" data-x="ad.f.logonto"><p>In Computer name, type the computer's NetBIOS or Domain Name System (DNS) name.</p><p style="margin:10px 0 6px">This user can log on to:</p><label class="ck"><input type="radio" checked disabled> All computers</label><label class="ck"><input type="radio" disabled> The following computers</label><div class="pick-list" style="height:90px"></div></div>`,
        buttons: [{ label: 'OK', primary: true }, { label: 'Cancel' }]
      });
      m.$$('.mo').forEach(r => r.onclick = () => { selGroup = r.dataset.id; m.draw(); });
      const add = m.$('#moAdd'), rem = m.$('#moRem');
      if (add) add.onclick = () => S.pick({ title: 'Select Groups', x: 'ad.picker', prompt: 'Enter the object names to select:', items: groupItems(d.groups), onPick: ids => { d.groups = d.groups.concat(ids); m.draw(); } });
      if (rem) rem.onclick = () => { if (selGroup) { d.groups = d.groups.filter(g => g !== selGroup); selGroup = null; m.draw(); } };
    };

    function apply() {
      const sam = d.sam.trim();
      if (!sam || !d.display.trim()) { S.alert('Active Directory Domain Services', 'The logon name and display name cannot be empty.', null, 'error'); return false; }
      if (S.all('user').some(x => x.id !== u.id && x.sam.toLowerCase() === sam.toLowerCase())) { S.alert('Active Directory Domain Services', `The user logon name "${h(sam)}" is already in use in this enterprise. Choose another logon name.`, null, 'error'); return false; }
      if (d.mustChange && d.pwdNeverExpires) { S.alert('Active Directory Domain Services', 'You have selected both "Password never expires" and "User must change password at next logon". These options conflict — choose one.', null, 'warn'); return false; }
      if (d.mustChange && d.cannotChange) { S.alert('Active Directory Domain Services', 'You cannot select both "User must change password at next logon" and "User cannot change password" for the same user.', null, 'warn'); return false; }
      const notes = [];
      if (d.first !== u.first || d.last !== u.last || d.display !== u.display) notes.push(`Name changed to <b>${h(d.display)}</b>. Their email address and logon name do not change unless you also change the logon name.`);
      if (sam !== u.sam) notes.push(`Logon name changed from <code>${h(u.sam)}</code> to <code>${h(sam)}</code>. The user must sign in with the new name from now on; their profile, SID and access stay the same.`);
      if (d.title !== u.title || d.dept !== u.dept || (d.manager || null) !== u.manager) notes.push('Organisation details updated. These feed the address book in Outlook and the org chart in Teams.');
      if (EXTRA.some(f => (u[f] || '') !== d[f])) { notes.push('Address, profile or telephone details updated. They are stored as ordinary attributes on the user object and show up in the company address book.'); EXTRA.forEach(f => { u[f] = d[f]; }); }
      Object.assign(u, { first: d.first.trim(), last: d.last.trim(), display: d.display.trim(), desc: d.desc, office: d.office, phone: d.phone, sam, title: d.title, dept: d.dept, manager: d.manager || null, cannotChange: d.cannotChange, pwdNeverExpires: d.pwdNeverExpires });
      if (d.mustChange !== u.mustChange) { u.mustChange = d.mustChange; if (d.mustChange) u.pwdLastSet = null; notes.push(d.mustChange ? 'User must now change password at next logon.' : 'The "must change password" flag was cleared.'); }
      if (notes.length) S.did(`Updated ${u.display}`, `<ul>${notes.map(n => `<li>${n}</li>`).join('')}</ul>${syncNote(u)}`);
      if (d.unlock && u.locked) { S.act.unlock(u); d.unlock = false; }
      if (d.disabled === u.enabled) S.act.setEnabled(u, !d.disabled);
      const cur = S.groupsOf(u.id).map(g => g.id);
      d.groups.filter(g => !cur.includes(g)).forEach(g => S.act.addToGroup(u, S.obj(g)));
      cur.filter(g => !d.groups.includes(g)).forEach(g => S.act.removeFromGroup(u, S.obj(g)));
      S.commit();
      return true;
    }
    m.draw();
  }

  function groupProps(g) {
    const d = { name: g.name, desc: g.desc, members: g.members.slice() };
    let selM = null;
    const implicit = g.id === 'g-du' || g.id === 'g-dcomp';
    const m = tabbed(g.name + ' Properties', ['General', 'Members'], null, tab => {
      if (tab === 'General') return `<div class="frm"><div class="ps-big">${S.ic('group', 32)}<b>${h(g.name)}</b></div>${field('Group name (pre-Windows 2000):', 'name', d.name, 'ad.obj.group')}${field('Description:', 'desc', d.desc, 'ad.col.desc')}
        <div class="row2"><fieldset data-x="ad.g.scope"><legend>Group scope</legend>${['Domain local', 'Global', 'Universal'].map(s => `<label class="ck"><input type="radio" disabled ${g.scope === s ? 'checked' : ''}> ${s}</label>`).join('')}${g.scope === 'Builtin local' ? '<label class="ck"><input type="radio" disabled checked> Builtin local</label>' : ''}</fieldset>
        <fieldset data-x="ad.g.type"><legend>Group type</legend>${['Security', 'Distribution'].map(s => `<label class="ck"><input type="radio" disabled ${g.gtype === s ? 'checked' : ''}> ${s}</label>`).join('')}</fieldset></div></div>`;
      return `<div class="frm"><p data-x="ad.tab.members">Members:</p><div class="pick-list tall" data-x="ad.tab.members">${implicit ? '<div class="pick-none">Membership of this group is automatic (it is every account\'s primary group), so members are not listed here.</div>' : d.members.map(id => { const o = S.obj(id); return o ? `<div class="pick-row mo ${selM === id ? 'sel' : ''}" data-id="${id}"><span>${ICON[o.type]} ${h(S.nameOf(o))}</span><em>${h(S.pathOf(o.parent))}</em></div>` : ''; }).join('') || '<div class="pick-none">This group has no members.</div>'}</div>
        <div class="btnrow"><button class="btn" id="gmAdd" data-x="ad.m.addgroup" ${implicit ? 'disabled' : ''}>Add…</button><button class="btn" id="gmRem" data-x="ad.f.remgroup" ${implicit ? 'disabled' : ''}>Remove</button></div></div>`;
    }, () => {
      if (!d.name.trim()) return false;
      if (d.name !== g.name || d.desc !== g.desc) { g.name = d.name.trim(); g.desc = d.desc; S.did(`Updated group ${g.name}`, '<p>Name/description changed. Renaming a group does not affect its members or the permissions it grants, because permissions point at the group\'s SID, not its name.</p>'); }
      d.members.filter(id => !g.members.includes(id)).forEach(id => S.act.addToGroup(S.obj(id), g));
      g.members.filter(id => !d.members.includes(id)).forEach(id => S.act.removeFromGroup(S.obj(id), g));
      S.commit();
      return true;
    });
    m.onField = (f, v) => { d[f] = v; };
    m.onDraw = () => {
      m.$$('.mo').forEach(r => r.onclick = () => { selM = r.dataset.id; m.draw(); });
      const add = m.$('#gmAdd'), rem = m.$('#gmRem');
      if (add) add.onclick = () => S.pick({ title: 'Select Users, Contacts, Computers, or Groups', x: 'ad.picker', prompt: 'Enter the object names to select:', types: 'Users, Contacts, Computers, Service Accounts, or Groups', items: S.all('user').filter(x => x.parent && !d.members.includes(x.id)).map(x => ({ id: x.id, label: x.display, sub: x.sam + ' · ' + x.title, icon: ICON.user })), onPick: ids => { d.members = d.members.concat(ids); m.draw(); } });
      if (rem) rem.onclick = () => { if (selM) { d.members = d.members.filter(x => x !== selM); selM = null; m.draw(); } };
    };
    m.draw();
  }

  function computerProps(c) {
    const d = { desc: c.desc, user: c.user || '' };
    const m = tabbed(c.name + ' Properties', ['General', 'Operating System', 'Managed By'], null, tab => {
      if (tab === 'General') return `<div class="frm"><div class="ps-big">${S.ic(c.enabled ? 'computer' : ['computer', 'off'], 32)}<b>${h(c.name)}</b></div><label data-x="ad.obj.computer">Computer name (pre-Windows 2000):<input type="text" value="${h(c.name)}" disabled></label>
        <label data-x="ad.c.dns">DNS name:<input type="text" value="${h(c.name.toLowerCase())}.${h(S.DOMAIN)}" disabled></label>
        <label data-x="ad.c.dctype">DC Type:<input type="text" value="${c.parent === 'dc' ? 'Global Catalog' : 'Workstation or server'}" disabled></label>
        ${field('Description:', 'desc', d.desc, 'ad.col.desc')}
        <table class="attrs"><tr data-x="ad.a.lastlogon"><th>Last logon</th><td>${S.fmtDate(c.lastLogon)}</td></tr><tr data-x="ad.c.secure"><th>Secure channel</th><td>${c.trustBroken ? '<gl-i class=warn></gl-i> Broken — trust relationship failed' : 'Healthy'}</td></tr><tr data-x="ad.m.disable"><th>Account</th><td>${c.enabled ? 'Enabled' : 'Disabled'}</td></tr></table></div>`;
      if (tab === 'Operating System') return `<div class="frm"><label data-x="ad.c.os">Name:<input type="text" value="${h(c.os)}" disabled></label><label data-x="ad.c.os">Version:<input type="text" value="${c.os.includes('11') ? '10.0 (22631)' : c.os.includes('2019') ? '10.0 (17763)' : '10.0 (20348)'}" disabled></label></div>`;
      return `<div class="frm"><label data-x="ad.c.managed">Managed by / assigned user:<select data-f="user"><option value="">(nobody)</option>${S.all('user').filter(x => x.parent && S.inSyncScope(x)).map(x => `<option value="${x.id}" ${d.user === x.id ? 'selected' : ''}>${h(x.display)}</option>`).join('')}</select></label></div>`;
    }, () => {
      if (d.desc !== c.desc || (d.user || null) !== c.user) { c.desc = d.desc; c.user = d.user || null; S.did(`Updated computer ${c.name}`, '<p>The description and assigned user are documentation only — they do not change who can log on to the PC — but good descriptions save a lot of time when you need to find "Sophie\'s laptop" in a hurry.</p>'); }
      S.commit();
      return true;
    });
    m.onField = (f, v) => { d[f] = v; };
    m.draw();
  }

  // ---------------------------------------------------------------------------
  // New Object wizards
  // ---------------------------------------------------------------------------
  function newUser(parentId) {
    const d = { first: '', last: '', full: '', sam: '', pw: '', pw2: '', must: true, cannot: false, never: false, disabled: false };
    const touched = {};
    let step = 1;
    const m = S.modal({
      title: 'New Object - User', width: 450, body: '',
      buttons: [{ label: '< Back', onClick: () => { if (step > 1) { step--; draw(); } return false; } }, { label: 'Next >', primary: true, onClick: () => next() }, { label: 'Cancel' }]
    });
    const err = msg => { S.alert('Active Directory Domain Services', msg, null, 'error'); return false; };
    function draw() {
      const head = `${createIn(parentId)}`;
      m.body.innerHTML = step === 1 ? `<div class="frm">${head}
          <div class="row2"><label data-x="ad.f.name">First name:<input type="text" data-f="first" value="${h(d.first)}"></label><label data-x="ad.f.name">Last name:<input type="text" data-f="last" value="${h(d.last)}"></label></div>
          <label data-x="ad.f.display">Full name:<input type="text" data-f="full" value="${h(d.full)}"></label>
          <label data-x="ad.f.upn">User logon name:<span class="inline"><input type="text" data-f="sam" value="${h(d.sam)}"><input type="text" value="@${h(S.MAIL)}" disabled></span></label>
          <label data-x="ad.f.sam">User logon name (pre-Windows 2000):<span class="inline"><input type="text" value="${S.NETBIOS}\\" disabled><input type="text" id="nuSam2" value="${h(d.sam)}" disabled></span></label>
          <p class="simtip" data-x="ad.nu.naming">Brightwave naming standard: first initial + surname, all lower case — e.g. Sophie Martin = <b>smartin</b>.</p></div>`
        : step === 2 ? `<div class="frm">${head}
          <label data-x="ad.rp.new">Password:<input type="password" data-f="pw" value="${h(d.pw)}" autocomplete="off"></label>
          <label data-x="ad.rp.new">Confirm password:<input type="password" data-f="pw2" value="${h(d.pw2)}" autocomplete="off"></label>
          ${check('User must change password at next logon', 'must', d.must, 'ad.rp.must')}${check('User cannot change password', 'cannot', d.cannot, 'ad.f.cannot')}
          ${check('Password never expires', 'never', d.never, 'ad.f.never')}${check('Account is disabled', 'disabled', d.disabled, 'ad.m.disable')}
          <p class="simtip" data-x="ad.rp.policy">Password policy: 8+ characters, 3 of 4 character types, must not contain the logon name.</p></div>`
          : `<div class="frm">${head}<p>When you click Finish, the following object will be created:</p>
          <div class="summary" data-x="ad.nu.summary">Full name: ${h(d.full)}<br><br>User logon name: ${h(d.sam)}@${h(S.MAIL)}<br><br>${d.must ? 'The user must change the password at next logon.<br>' : ''}${d.cannot ? 'The user cannot change the password.<br>' : ''}${d.never ? 'The password never expires.<br>' : ''}${d.disabled ? 'The account is disabled.' : ''}</div></div>`;
      m.$$('.modal-foot .btn')[1].textContent = step === 3 ? 'Finish' : 'Next >';
      m.$$('.modal-foot .btn')[0].disabled = step === 1;
      m.$$('[data-f]').forEach(inp => inp.oninput = inp.onchange = () => {
        const f = inp.dataset.f;
        d[f] = inp.type === 'checkbox' ? inp.checked : inp.value;
        touched[f] = true;
        // Auto-fill the full name and logon name the way the real wizard does
        if ((f === 'first' || f === 'last')) {
          if (!touched.full) { d.full = (d.first + ' ' + d.last).trim(); m.$('[data-f=full]').value = d.full; }
          if (!touched.sam) { d.sam = ((d.first[0] || '') + d.last).toLowerCase().replace(/[^a-z0-9.-]/g, ''); m.$('[data-f=sam]').value = d.sam; }
        }
        const s2 = m.$('#nuSam2'); if (s2) s2.value = d.sam;
      });
      const first = m.$('input:not([disabled])'); if (first) first.focus();
    }
    function next() {
      if (step === 1) {
        d.sam = d.sam.trim(); d.full = d.full.trim();
        if (!d.full || !d.sam) return err('Enter the full name and a user logon name before continuing.');
        if (d.sam.length > 20 || /[\s"\/\\\[\]:;|=,+*?<>@]/.test(d.sam)) return err('The logon name can be at most 20 characters and cannot contain spaces or any of these characters: " / \\ [ ] : ; | = , + * ? &lt; &gt; @');
        if (S.all('user').some(x => x.sam.toLowerCase() === d.sam.toLowerCase())) return err(`The user logon name you have chosen is already in use in this enterprise. Choose another logon name, and then try again.`);
        if (S.state.objects.some(x => x.parent === parentId && S.nameOf(x).toLowerCase() === d.full.toLowerCase())) return err('An object with this name already exists in this container.');
        step = 2; draw(); return false;
      }
      if (step === 2) {
        if (d.pw !== d.pw2) return err('The passwords do not match.');
        if (!S.pwOk(d.pw, d.sam)) { S.explain('ad.rp.policy', true); return err(`Windows cannot set the password for ${h(d.full)} because:<br><br>The password does not meet the password policy requirements. Check the minimum password length, password complexity and password history requirements.`); }
        if (d.must && d.never) return err('You specified that the password should never expire. The user will not be required to change the password at next logon. Untick one of the two options.');
        if (d.must && d.cannot) return err('You cannot select both "User must change password at next logon" and "User cannot change password" for the same user.');
        step = 3; draw(); return false;
      }
      const u = {
        id: S.uid('u'), type: 'user', first: d.first.trim(), last: d.last.trim(), display: d.full, sam: d.sam, parent: parentId, title: '', dept: '', manager: null, office: 'London HQ', phone: '', desc: '',
        enabled: !d.disabled, locked: false, badPwd: 0, mustChange: d.must, cannotChange: d.cannot, pwdNeverExpires: d.never, pwdLastSet: d.must ? null : new Date().toISOString(), lastLogon: null, created: new Date().toISOString(), expires: null, pwdResets: 0,
        cloudOnly: false, upn: null, licenses: [], mfa: 'not-registered', roles: [], aliases: [], forwardTo: null, autoReply: '', sessionsRevoked: null
      };
      S.state.objects.push(u);
      ui.sel = parentId; ui.pick = u.id;
      S.did(`Created user ${u.display}`, `<p>A new user object was written to <code>${h(S.pathOf(parentId))}</code> with logon name <code>${h(u.sam)}</code> and a brand-new SID.</p><p>A new account belongs only to <b>Domain Users</b>. It has no access to department shares, printers or VPN until you add it to the right <b>groups</b>, and no mailbox or Office apps until it has a Microsoft 365 <b>licence</b>.</p>${S.inSyncScope(u) ? '<p class="sync"><gl-i class=sync></gl-i> This OU is synchronised, so the account now also appears in the Microsoft 365 admin center (unlicensed).</p>' : '<p class="sync"><gl-i class=warn></gl-i> This container is <b>not</b> synchronised to Microsoft 365. Staff accounts belong under Brightwave › Staff › (department), otherwise they never get a mailbox.</p>'}<p>Next: open the user\'s Properties to fill in job title, department and manager.</p>`);
      S.commit();
    }
    draw();
  }

  function newGroup(parentId) {
    S.modal({
      title: 'New Object - Group', width: 430,
      body: `<div class="frm">${createIn(parentId, 'group')}
        <label data-x="ad.obj.group">Group name:<input type="text" id="ngn"></label>
        <label data-x="ad.col.desc">Description (what does it grant?):<input type="text" id="ngd"></label>
        <div class="row2"><fieldset data-x="ad.g.scope"><legend>Group scope</legend><label class="ck"><input type="radio" name="gs" value="Domain local"> Domain local</label><label class="ck"><input type="radio" name="gs" value="Global" checked> Global</label><label class="ck"><input type="radio" name="gs" value="Universal"> Universal</label></fieldset>
        <fieldset data-x="ad.g.type"><legend>Group type</legend><label class="ck"><input type="radio" name="gt" value="Security" checked> Security</label><label class="ck"><input type="radio" name="gt" value="Distribution"> Distribution</label></fieldset></div></div>`,
      buttons: [{
        label: 'OK', primary: true, onClick: m => {
          const name = m.$('#ngn').value.trim();
          if (!name) return false;
          if (S.findGroup(name)) { S.alert('Active Directory Domain Services', 'A group with this name already exists. Group names must be unique in the domain.', null, 'error'); return false; }
          const g = { id: S.uid('g'), type: 'group', name, parent: parentId, desc: m.$('#ngd').value, members: [], scope: m.$('input[name=gs]:checked').value, gtype: m.$('input[name=gt]:checked').value };
          S.state.objects.push(g); ui.sel = parentId; ui.pick = g.id;
          S.did(`Created group ${name}`, `<p>An empty ${h(g.scope)} ${h(g.gtype)} group. A group does nothing by itself: an admin still has to grant the <b>group</b> permission on a folder, printer or app, and then add people to it.</p><p>Always fill in the description — in six months nobody remembers what "Group-7" was for.</p>`);
          S.commit();
        }
      }, { label: 'Cancel' }]
    });
  }

  function newOU(parentId) {
    S.modal({
      title: 'New Object - Organizational Unit', width: 400,
      body: `<div class="frm">${createIn(parentId, 'ou')}<label data-x="ad.ou">Name:<input type="text" id="non"></label>
        <label class="ck" data-x="ad.protect"><input type="checkbox" id="nop" checked> Protect container from accidental deletion</label></div>`,
      buttons: [{
        label: 'OK', primary: true, onClick: m => {
          const name = m.$('#non').value.trim();
          if (!name) return false;
          if (kids(parentId).some(c => c.name.toLowerCase() === name.toLowerCase())) { S.alert('Active Directory Domain Services', 'An OU with this name already exists here.', null, 'error'); return false; }
          const c = { id: S.uid('ou'), name, kind: 'ou', parent: parentId, protected: m.$('#nop').checked };
          S.state.containers.push(c); ui.open[parentId] = 1; ui.sel = c.id; ui.pick = null;
          S.did(`Created OU ${name}`, '<p>An Organizational Unit is a folder for directory objects. Its two real purposes are: <b>linking Group Policy</b> to everything inside it, and <b>delegating</b> admin rights (for example letting the helpdesk reset passwords only in the Staff OU).</p><p>OUs do <b>not</b> grant access to anything — that is what groups are for.</p>');
          S.commit();
        }
      }, { label: 'Cancel' }]
    });
  }

  // Let other parts of the simulator jump straight to an object in the console.
  S.adShow = function (id) {
    const o = S.obj(id); if (!o || !o.parent) return;
    ui.sel = o.parent; ui.pick = id;
    for (let c = S.container(o.parent); c; c = S.container(c.parent)) ui.open[c.id] = 1;
    S.go('ad');
  };
})();
