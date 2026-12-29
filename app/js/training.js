// =============================================================================
// training.js — training mode ("Start training").
//
// A TRAINING SHIFT takes the tickets received for the day (the open ones in the
// Service Desk queue plus freshly generated practice cases) and turns each one
// into a list of tasks. The simulator ticks a task off by itself the moment it
// sees it done in the simulated company, and scores the shift at the end.
//
//   * Sim.FAULTS     things that can go wrong, each one able to inject itself
//                    into the company, describe itself as a ticket, and check
//                    step by step whether it has been put right
//   * Sim.newCase()  generate a practice case from a fault (it joins the queue
//                    as a normal ticket)
//   * the Training window (Sim.views.training) and the "Start training" button
//
// The AI features (ai.js) build on this: an AI-written case is still one of
// these faults, only the wording of the ticket comes from the model.
// =============================================================================
(function () {
  const S = Sim, h = S.h, $ = S.$, $$ = S.$$;
  const o = id => S.obj(id);
  const inG = (gid, uid) => { const g = o(gid); return !!g && g.members.includes(uid); };
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const pcx = id => S.pcx(id);
  // Saved with the rest of the simulation, so "Reset simulation" clears it too.
  const TR = () => { const s = S.state; if (!s.train) s.train = { shift: null, last: null, history: [], acts: [], seq: 2001 }; if (!Array.isArray(s.cases)) s.cases = []; return s.train; };
  const tstate = id => S.state.game.tickets[id] || { status: 'new', hints: 0, fixed: false, triage: null };
  const ticket = id => S.TICKETS.find(t => t.id === id);
  const caseOf = id => (S.state.cases || []).find(c => c.id === id);

  // ---------------------------------------------------------------------------
  // What you did, and where. The terminal reports each command (Sim.onAct) and
  // opening a program is noted here. Investigation tasks ("checked the service
  // before restarting it") are ticked from this journal.
  // ---------------------------------------------------------------------------
  let booted = false;
  S.onAct = function (k, where) {
    if (!booted) return;
    const a = TR().acts; a.push({ k, w: where || null, at: Date.now() });
    if (a.length > 300) a.splice(0, a.length - 300);
  };
  const go0 = S.go;
  S.go = function (v) {
    const r = go0.apply(this, arguments);
    if (S.views[v]) S.onAct('app:' + v, (S.PC_TOOLS && S.PC_TOOLS.includes(v)) || (S.SRV_TOOLS && S.SRV_TOOLS.includes(v)) ? S.host(v).id : null);
    return r;
  };
  const acted = (since, pred) => TR().acts.some(a => a.at >= since && pred(a));
  const ran = (cmds, pc) => ctx => acted(ctx.since, a => cmds.some(c => a.k === 'cmd:' + c) && (!pc || a.w === pc));
  const opened = (apps, pc) => ctx => acted(ctx.since, a => apps.some(p => a.k === 'app:' + p) && (!pc || a.w === pc));
  const any = (...fns) => ctx => fns.some(f => f(ctx));

  // The three kinds of task:
  //   need  has to be true before the ticket can be resolved
  //   look  good investigation: optional, earns marks
  //   good  good practice that must still be true when you resolve (e.g. "password left alone")
  const need = (t, ok) => ({ k: 'need', t, ok });
  const look = (t, ok) => ({ k: 'look', t, ok });
  const good = (t, ok) => ({ k: 'good', t, ok });

  // ---------------------------------------------------------------------------
  // Tasks for the 16 tickets that ship with the simulator
  // ---------------------------------------------------------------------------
  const zoe = () => S.all('user').find(x => x.sam.toLowerCase() === 'zcarter');
  const BASE_STEPS = {
    'INC-1001': () => [look('Found Sophie Martin in Active Directory', any(opened(['ad']), ran(['get-aduser']))), need('Password reset to a temporary one', () => o('u-sophie').pwdResets > 0), need('"User must change password at next logon" left ticked', () => o('u-sophie').mustChange)],
    'INC-1002': () => [look('Found the locked account (padlock in Active Directory, or Search-ADAccount -LockedOut)', any(opened(['ad']), ran(['search-adaccount', 'get-aduser']))), need('Account unlocked', () => !o('u-liam').locked), good('Password left alone: a lockout is not a forgotten password', () => o('u-liam').pwdResets === 0)],
    'REQ-1003': () => [look('Read the group descriptions to find the one that grants write access', opened(['ad'])), need('Hannah Lee added to Finance-Share-RW', () => inG('g-finrw', 'u-hannah')), good('No admin group used as a shortcut', () => !inG('g-da', 'u-hannah') && !inG('g-badmins', 'u-hannah'))],
    'INC-1004': () => [look('Compared ping and nslookup for "intranet" on BW-LT-003', ran(['nslookup', 'resolve-dnsname'], 'c-lt003')), need('Stale DNS answer cleared on BW-LT-003', () => !o('c-lt003').issues.dns)],
    'INC-1005': () => [look('Looked at Ravi Shah in the Microsoft 365 admin center', opened(['m365', 'entra'])), need('Licence with a mailbox and Teams assigned to Ravi Shah', () => o('c-ravi').licenses.some(l => ['bp', 'e3'].includes(l)))],
    'REQ-1006': () => [need('Account zcarter created in the Sales OU', () => { const u = zoe(); return !!u && u.parent === 'bw-sales' && u.enabled; }), need('Member of Sales Team', () => { const u = zoe(); return !!u && inG('g-sales', u.id); }), need('Member of All Staff', () => { const u = zoe(); return !!u && inG('g-all', u.id); }), need('Microsoft 365 Business Premium licence assigned', () => { const u = zoe(); return !!u && u.licenses.includes('bp'); }), good('Job title and manager filled in', () => { const u = zoe(); return !!u && !!u.title && !!u.manager; })],
    'INC-1007': () => [look('Opened Emma Rossi in Microsoft 365 or Entra', opened(['m365', 'entra'])), need('MFA re-registration required for Emma Rossi', () => o('u-emma').mfa === 'reregister'), good('Password left alone', () => o('u-emma').pwdResets === 0)],
    'REQ-1008': () => [need('Omar Haddad is a member of the accounts@ shared mailbox', () => S.state.shared.some(s => s.id === 'sm-accounts' && s.members.includes('u-omar')))],
    'INC-1009': () => [look('Checked the Print Spooler service on BW-LT-004 before changing anything', any(ran(['get-service'], 'c-lt004'), opened(['services'], 'c-lt004'))), need('Print Spooler running again on BW-LT-004', () => !o('c-lt004').issues.spooler)],
    'INC-1010': () => [look('Looked at the IP address on BW-LT-005', any(ran(['ipconfig'], 'c-lt005'), opened(['settings', 'cpl'], 'c-lt005'))), need('BW-LT-005 has a proper address from DHCP', () => !o('c-lt005').issues.dhcp)],
    'REQ-1011': () => [need('Last name changed to Novak-Reid', () => o('u-mia').last === 'Novak-Reid'), need('Display name shows Novak-Reid', () => o('u-mia').display.includes('Novak-Reid')), good('Logon name left as mnovak, as requested', () => o('u-mia').sam === 'mnovak')],
    'INC-1012': () => [look('Checked when Group Policy last applied on BW-LT-006 (gpresult /r)', ran(['gpresult'], 'c-lt006')), need('Group Policy refreshed on BW-LT-006', () => !o('c-lt006').issues.gpo)],
    'REQ-1013': () => [need('Account disabled', () => !o('u-ethan').enabled), need('Removed from VPN-Users', () => !inG('g-vpn', 'u-ethan')), need('Moved to the Disabled Accounts OU', () => o('u-ethan').parent === 'bw-disabled'), need('Licences removed', () => o('u-ethan').licenses.length === 0), good('Account not deleted: the mailbox is needed for handover', () => !!o('u-ethan'))],
    'INC-1014': () => [look('Found the computer account, or tested the secure channel', any(opened(['ad']), ran(['test-computersecurechannel', 'get-adcomputer']))), need('Secure channel between BW-LT-007 and the domain repaired', () => !o('c-lt007').trustBroken), good('Carlos\'s password left alone', () => o('u-carlos').pwdResets === 0)],
    'REQ-1015': () => [need('Jack Wilson\'s mail forwarded to Fatima Khan', () => o('u-jack').forwardTo === 'u-fatima'), look('Automatic reply set, as HR asked', () => !!o('u-jack').autoReply)],
    'SEC-1016': () => [look('Reviewed the sign-ins in the Entra admin center', opened(['entra'])), need('Password reset', () => o('u-grace').pwdResets > 0), need('All sessions signed out', () => !!o('u-grace').sessionsRevoked), need('MFA methods cleared (re-registration required)', () => o('u-grace').mfa === 'reregister')]
  };
  // The people and PCs each of those tickets is about. A practice case never lands on one of them while its ticket is open.
  const INVOLVED = {
    'INC-1001': ['u-sophie'], 'INC-1002': ['u-liam'], 'REQ-1003': ['u-hannah'], 'INC-1004': ['u-hannah', 'c-lt003'], 'INC-1005': ['c-ravi'], 'INC-1007': ['u-emma'], 'REQ-1008': ['u-omar'],
    'INC-1009': ['u-jack', 'c-lt004'], 'INC-1010': ['u-mia', 'c-lt005'], 'REQ-1011': ['u-mia'], 'INC-1012': ['u-omar', 'c-lt006'], 'REQ-1013': ['u-ethan'], 'INC-1014': ['u-carlos', 'c-lt007'], 'REQ-1015': ['u-jack'], 'SEC-1016': ['u-grace']
  };
  // What each of those tickets checks on its person, and what each fault changes on its person.
  // A ticket you can already see keeps its people and PCs out of new cases altogether. A ticket of a
  // higher level (not visible yet) only keeps out the faults that would spoil it: Emma can be locked
  // out before her MFA ticket arrives, but must not have her password reset by a practice case.
  const CARES = { 'INC-1001': { 'u-sophie': 'pwd' }, 'INC-1002': { 'u-liam': 'lock pwd' }, 'REQ-1003': { 'u-hannah': 'fin' }, 'INC-1007': { 'u-emma': 'mfa pwd' }, 'REQ-1008': { 'u-omar': 'mbx' }, 'REQ-1013': { 'u-ethan': '*' }, 'INC-1014': { 'u-carlos': 'pwd' }, 'REQ-1015': { 'u-jack': 'fwd' }, 'SEC-1016': { 'u-grace': 'pwd mfa sess' } };
  const TOUCH = { lockout: 'lock', forgot: 'pwd', disabled: 'on', vpn: 'vpn', share: 'fin', licence: 'lic', mfa: 'mfa', mailbox: 'mbx', forward: 'fwd', compromised: 'pwd mfa sess', leaver: '*', trust: 'pwd' };
  function spoils(tid, id, touch) {
    if (!/^u-/.test(id) || touch === '*') return true;                  // PCs always; a leaver case never lands on anyone with a ticket to come
    const care = (CARES[tid] || {})[id];
    return !!care && (care === '*' || touch.split(' ').some(k => care.split(' ').includes(k)));
  }
  function busy(touch) {
    const b = new Set([S.ME, 'u-priya']), lvl = S.level();
    S.TICKETS.forEach(t => {
      if (S.ticketStatus(t) === 'resolved') return;
      const cs = caseOf(t.id);
      if (cs) return Object.values(cs.d).forEach(v => { if (typeof v === 'string') b.add(v); });
      (INVOLVED[t.id] || []).forEach(x => { if (t.level <= lvl || spoils(t.id, x, touch || '')) b.add(x); });
    });
    return b;
  }
  const staff = b => S.all('user').filter(u => u.parent && S.isUnder(u.parent, 'bw-staff') && u.enabled && !u.locked && !b.has(u.id));
  const pcs = b => {
    const all = S.all('computer').filter(c => c.parent === 'bw-ws' && c.user && c.id !== S.MYPC && c.online && !b.has(c.id) && o(c.user) && o(c.user).enabled && !c.trustBroken && !Object.values(c.issues).some(Boolean));
    const calm = all.filter(c => !b.has(c.user));          // rather a PC whose owner has no other ticket open
    return calm.length ? calm : all;
  };
  const mgrOf = u => o(u.manager) || o('u-fatima');
  const ouName = u => (S.container(u.parent) || {}).name || u.dept;

  // ---------------------------------------------------------------------------
  // The fault library. Each fault:
  //   who(busy)   the people / PCs it could happen to right now  -> [{ u, c, ... }]
  //   inject(d)   break it in the simulated company (and remember what was there)
  //   undo(d)     put it back (used when a practice case is withdrawn)
  //   steps(d)    the tasks, each with a test against the live company
  //   brief(d)    the ticket as the service desk would receive it
  // ---------------------------------------------------------------------------
  const FAULTS = {
    lockout: {
      name: 'Account locked out', kind: 'INC', level: 1, xp: 45, pri: 'P2', cat: 'Account › Lockout', kb: 'kb-password', tools: ['ad', 'term'],
      who: b => staff(b).map(u => ({ u: u.id })),
      inject: d => { const u = o(d.u); u.locked = true; u.badPwd = 5; d.resets = u.pwdResets; },
      undo: d => { const u = o(d.u); if (u) { u.locked = false; u.badPwd = 0; } },
      steps: d => [look('Found the locked account (padlock in Active Directory, or Search-ADAccount -LockedOut)', any(opened(['ad']), ran(['search-adaccount', 'get-aduser']))), need('Account unlocked', () => !o(d.u).locked), good('Password left alone: a lockout is not a forgotten password', () => o(d.u).pwdResets === d.resets)],
      brief: d => { const u = o(d.u); return {
        ch: pick(['phone', 'walkup']), from: u.id, title: 'Cannot sign in: "account is locked out"',
        text: `"Hi, it's ${u.display} in ${u.dept}. My PC says the referenced account is currently locked out and may not be logged on to. I definitely know my password, I typed it fine first thing. I did set up my email on a new tablet last night, if that matters."`,
        ask: ['The user knows the password, so this is a lockout and not a forgotten password. What do you do differently?', 'A new tablet was set up last night. What might still be sending a wrong password in the background?'],
        hints: [`Open Active Directory Users and Computers and find ${u.display} (Brightwave › Staff › ${ouName(u)}, or use Find). A locked account shows a small padlock.`, 'Double-click the account, open the Account tab, tick "Unlock account" and click OK.', `Terminal route: Search-ADAccount -LockedOut, then Unlock-ADAccount ${u.sam}`, 'Do not reset the password: the user still knows it.'],
        reply: `Hi ${u.first}, your account is unlocked and your current password still works. The tablet you set up last night is the likely cause: please re-enter your password in its mail app, otherwise it will lock you out again.`
      }; },
      learned: '<p><b>Locked out is not the same as forgotten.</b> Five wrong attempts lock the account for 30 minutes. Unlocking keeps the password the user already knows.</p><p>Always look for the cause: a phone, tablet or mapped drive still using an old password locks the account again within minutes.</p>'
    },
    forgot: {
      name: 'Forgotten password', kind: 'INC', level: 1, xp: 45, pri: 'P2', cat: 'Account › Password', kb: 'kb-password', tools: ['ad', 'term'],
      who: b => staff(b).map(u => ({ u: u.id })),
      inject: d => { const u = o(d.u); d.resets = u.pwdResets; d.must = u.mustChange; u.mustChange = false; },
      undo: d => { const u = o(d.u); if (u) u.mustChange = !!d.must; },
      steps: d => [look('Found the account in Active Directory', any(opened(['ad']), ran(['get-aduser']))), need('Password reset to a temporary one', () => o(d.u).pwdResets > d.resets), need('"User must change password at next logon" left ticked', () => o(d.u).mustChange), good('Account not left locked', () => !o(d.u).locked)],
      brief: d => { const u = o(d.u); return {
        ch: 'phone', from: u.id, title: 'Forgotten password',
        text: `"Hello, ${u.display} here, ${u.dept}. I changed my password on Friday just before I went home and now I cannot remember what I changed it to. I have tried twice and stopped so that I do not lock myself out. Can you sort it out?"`,
        ask: ['How do you know the caller really is who they say? A reset given to the wrong person is a break-in.', 'How will the temporary password reach the user safely?'],
        hints: [`Find ${u.display} in Active Directory (Brightwave › Staff › ${ouName(u)}).`, 'Right-click the account › Reset Password…', 'Type a temporary password that meets the policy in both boxes and leave "User must change password at next logon" ticked.', `Terminal route: Set-ADAccountPassword ${u.sam} -Reset, then Set-ADUser ${u.sam} -ChangePasswordAtLogon $true`],
        reply: `Hi ${u.first}, I have reset your password. I will give you the temporary one over the phone, and Windows will ask you to choose your own as soon as you sign in.`
      }; },
      learned: '<p>Three things make a password reset safe: <b>verify the caller</b>, set a <b>temporary password that must be changed</b> at next logon, and <b>deliver it by phone or in person</b>, never by email to the mailbox they cannot open.</p>'
    },
    disabled: {
      name: 'Account disabled', kind: 'INC', level: 1, xp: 50, pri: 'P2', cat: 'Account › Disabled', kb: 'kb-password', tools: ['ad', 'term'],
      who: b => staff(b).filter(u => u.manager).map(u => ({ u: u.id })),
      inject: d => { const u = o(d.u); u.enabled = false; d.parent = u.parent; },
      undo: d => { const u = o(d.u); if (u) u.enabled = true; },
      steps: d => [look('Found the account in Active Directory', any(opened(['ad']), ran(['get-aduser', 'search-adaccount']))), need('Account enabled', () => o(d.u).enabled), good('Left in its own OU', () => o(d.u).parent === d.parent)],
      brief: d => { const u = o(d.u), m = mgrOf(u); return {
        ch: 'walkup', from: u.id, title: 'Back from leave: "Your account has been disabled"',
        text: `${u.display} is at the IT desk: "I am back from three months of leave today and my PC says: Your account has been disabled. Please see your system administrator. ${m.first} told me everything was arranged for my return."`,
        ask: ['Why was it disabled? An account disabled for long leave is normal. One disabled because the person left must never be switched back on without HR.', `What confirms the return date? (${m.display} is the manager.)`],
        hints: [`Find ${u.display} in Active Directory. A disabled account has a small down-arrow on its icon.`, 'Right-click the account › Enable Account.', `Terminal route: Enable-ADAccount ${u.sam}`, 'The account is synced from Active Directory, so it has to be enabled there. Microsoft 365 follows at the next sync.'],
        reply: `Hi ${u.first}, welcome back. Your account had been disabled for the time you were away and I have enabled it again. Sign in with your usual password; if it has expired Windows will ask you to choose a new one.`
      }; },
      learned: '<p>Disabling an account blocks every sign-in while keeping the mailbox, files and group memberships intact, which is why it is used for long leave as well as for leavers.</p><p>Before enabling one, be sure <b>why</b> it was disabled. For synced users the change is made in Active Directory, never in the Microsoft 365 portal.</p>'
    },
    vpn: {
      name: 'Access request: VPN', kind: 'REQ', level: 1, xp: 50, pri: 'P3', cat: 'Access › Remote access', kb: 'kb-access', tools: ['ad', 'term'],
      who: b => staff(b).filter(u => u.manager && !inG('g-vpn', u.id)).map(u => ({ u: u.id })),
      inject: () => { },
      undo: d => { const g = o('g-vpn'); if (g) g.members = g.members.filter(m => m !== d.u); },
      steps: d => [look('Found the group that allows VPN and read its description', any(opened(['ad']), ran(['get-adgroupmember']))), need('Added to VPN-Users', () => inG('g-vpn', d.u)), good('No admin group used as a shortcut', () => !inG('g-da', d.u) && !inG('g-badmins', d.u))],
      brief: d => { const u = o(d.u), m = mgrOf(u); return {
        ch: 'portal', from: m.id, title: `Remote access (VPN) for ${u.display}`,
        text: `Access request form\nRequested by: ${m.display} (${m.title})\nFor: ${u.display}\nResource: Company VPN\nReason: "${u.first} will be working from home two days a week from next month and needs to reach the shared drives."`,
        ask: ['Who is allowed to approve remote access for this person? Is that who sent the form?', 'How is VPN access granted here: on the person, or through a group?'],
        hints: ['Access is never given to a person directly. Find the group that already carries it.', 'In Active Directory open Brightwave › Groups and read the descriptions: VPN-Users allows connecting to the company VPN.', `Right-click ${u.display} › Add to a group… › VPN-Users › OK.`, `Terminal route: Add-ADGroupMember "VPN-Users" -Members ${u.sam}`],
        reply: `Hi ${m.first}, ${u.display} is now allowed to use the company VPN. It works from the next time ${u.first} signs in to the VPN client; no restart is needed.`
      }; },
      learned: '<p>Remote access is one of the most sensitive permissions a company hands out, because it works from anywhere in the world. It needs the <b>manager\'s approval</b>, is granted through a <b>group</b> so it can be audited, and is the first thing removed when someone leaves.</p>'
    },
    share: {
      name: 'Access request: shared folder', kind: 'REQ', level: 1, xp: 55, pri: 'P3', cat: 'Access › File share', kb: 'kb-access', tools: ['ad', 'explorer', 'term'],
      who: b => staff(b).filter(u => u.dept !== 'Finance' && !inG('g-finro', u.id) && !inG('g-finrw', u.id)).map(u => ({ u: u.id })),
      inject: () => { },
      undo: d => { ['g-finro', 'g-finrw'].forEach(g => { const x = o(g); if (x) x.members = x.members.filter(m => m !== d.u); }); },
      steps: d => [look('Checked which groups have access to the share (group descriptions, or the folder\'s Security tab)', any(opened(['ad', 'explorer']), ran(['get-adgroupmember']))), need('Added to Finance-Share-RO', () => inG('g-finro', d.u)), good('Read only, as requested: not in Finance-Share-RW', () => !inG('g-finrw', d.u))],
      brief: d => { const u = o(d.u), g = o('u-grace'); return {
        ch: 'portal', from: g.id, title: `Finance shared folder: read access for ${u.display}`,
        text: `Access request form\nRequested by: ${g.display} (${g.title})\nFor: ${u.display} (${u.dept})\nResource: \\\\BW-FS01\\Finance\nAccess level: Read only\nReason: "${u.first} needs to look up copies of invoices for customer queries. Must not be able to change or delete anything."`,
        ask: ['Is the request approved by the owner of the data?', 'Two groups control this folder. Which one gives exactly what was asked for and no more?'],
        hints: ['Give the least access that does the job. The form says read only.', 'In Active Directory open Brightwave › Groups: Finance-Share-RO is read-only, Finance-Share-RW is read and write.', `Right-click ${u.display} › Add to a group… › Finance-Share-RO › OK.`, `Terminal route: Add-ADGroupMember "Finance-Share-RO" -Members ${u.sam}`],
        reply: `Hi ${g.first}, ${u.display} now has read-only access to the Finance share. ${u.first} needs to sign out of Windows and back in for it to take effect.`
      }; },
      learned: '<p><b>Least privilege:</b> give the access that was asked for and approved, not the most convenient one. Read-only and read/write are separate groups precisely so that this choice is easy and visible.</p><p>The new access arrives when the user signs in again, because group membership is read at sign-in.</p>'
    },
    licence: {
      name: 'Missing Microsoft 365 licence', kind: 'INC', level: 1, xp: 50, pri: 'P2', cat: 'Microsoft 365 › Licensing', kb: 'kb-licence', tools: ['m365'],
      who: b => staff(b).filter(u => u.licenses.includes('bp')).map(u => ({ u: u.id })),
      inject: d => { const u = o(d.u); d.had = u.licenses.join(','); u.licenses = []; },
      undo: d => { const u = o(d.u); if (u && !u.licenses.length) u.licenses = String(d.had || 'bp').split(',').filter(Boolean); },
      steps: d => [look('Looked at the user\'s licences in the Microsoft 365 admin center', opened(['m365', 'entra'])), need('Licence with a mailbox and Teams assigned', () => o(d.u).licenses.some(l => ['bp', 'e3'].includes(l)))],
      brief: d => { const u = o(d.u); return {
        ch: 'phone', from: u.id, title: 'Outlook says "unlicensed", Teams signed out',
        text: `"${u.display}, ${u.dept}. Outlook opened this morning with a red banner saying the product is unlicensed and I cannot send anything. Teams has signed me out too and says to ask my admin. It all worked yesterday afternoon."`,
        ask: ['Outlook and Teams at the same moment: what do both of them depend on?', 'It worked yesterday. What could have changed overnight?'],
        hints: [`Open the Microsoft 365 admin center › Users › Active users and find ${u.display}. Look at the Licenses column.`, 'Open the user and go to the "Licenses and apps" tab.', 'Tick Microsoft 365 Business Premium and click Save changes.'],
        reply: `Hi ${u.first}, your Microsoft 365 licence had been removed from your account. I have assigned it again: close Outlook and Teams, wait a few minutes, then open them and sign in.`
      }; },
      learned: '<p>An account lets someone sign in; a <b>licence</b> decides what they can use once signed in. Several apps failing at once with "ask your admin" or "unlicensed" almost always means the licence has gone.</p><p>Licences usually disappear through a clean-up script or a group change, so it is worth asking who else was touched.</p>'
    },
    dns: {
      name: 'One PC cannot open the intranet', kind: 'INC', level: 1, xp: 60, pri: 'P3', cat: 'Network › DNS', kb: 'kb-network', tools: ['term'],
      who: b => pcs(b).map(c => ({ c: c.id, u: c.user })),
      inject: d => { o(d.c).issues.dns = true; },
      undo: d => { const c = o(d.c); if (c) c.issues.dns = false; },
      steps: d => [look(`Compared ping and nslookup for "intranet" on ${o(d.c).name}`, ran(['nslookup', 'resolve-dnsname'], d.c)), need(`Stale DNS answer cleared on ${o(d.c).name}`, () => !o(d.c).issues.dns)],
      brief: d => { const u = o(d.u), c = o(d.c); return {
        ch: 'email', from: u.id, title: 'Intranet will not load on one laptop', subject: 'Intranet not loading',
        text: `Hi,\nThe intranet will not open on my laptop since this morning. It spins and then says the site cannot be reached. Email and other websites are fine, and a colleague can open the intranet on theirs.\n\n${u.first} (${c.name})`,
        ask: ['A colleague can open it, so where is the fault: the server or this PC?', 'Other sites work, so the connection is fine. What turns the name "intranet" into an address?'],
        hints: [`Open PowerShell and connect to the PC: Enter-PSSession ${c.name}`, 'Run: ping intranet and note the address in [brackets] and that it times out.', 'Run: nslookup intranet. It asks the DNS server directly and gives a different address, so the PC has remembered an old one.', 'Clear the PC\'s DNS cache: ipconfig /flushdns, then ping intranet again to prove it.'],
        reply: `Hi ${u.first}, your laptop had remembered an old address for the intranet server. I have cleared that remotely: please try the intranet again, no restart needed.`
      }; },
      learned: '<p><code>ping</code> uses the answer the PC has cached; <code>nslookup</code> asks the DNS server afresh. When the two disagree the cache is stale, and <code>ipconfig /flushdns</code> empties it.</p>'
    },
    spooler: {
      name: 'No printers on one PC', kind: 'INC', level: 2, xp: 60, pri: 'P3', cat: 'Hardware › Printing', kb: 'kb-pc', tools: ['term', 'qa', 'services'],
      who: b => pcs(b).map(c => ({ c: c.id, u: c.user })),
      inject: d => { o(d.c).issues.spooler = true; },
      undo: d => { const c = o(d.c); if (c) c.issues.spooler = false; },
      steps: d => [look(`Checked the Print Spooler service on ${o(d.c).name} before changing anything`, any(ran(['get-service'], d.c), opened(['services'], d.c))), need(`Print Spooler running again on ${o(d.c).name}`, () => !o(d.c).issues.spooler)],
      brief: d => { const u = o(d.u), c = o(d.c); return {
        ch: pick(['walkup', 'phone']), from: u.id, title: 'Printer list is empty, cannot print',
        text: `"${u.display} from ${u.dept}. When I press print it says no printers are installed, the list is completely empty. I have a pack to print for a ten o'clock meeting. The person next to me is printing fine." (${c.name})`,
        ask: ['A neighbour can print, so the printer and print server are fine. Where does that put the fault?', 'Every printer vanished at once. What do they all depend on, on this PC?'],
        hints: [`Open PowerShell and connect: Enter-PSSession ${c.name}`, 'Check the service every printer depends on: Get-Service Spooler. It says Stopped.', 'Start it again: Restart-Service Spooler, then Get-Service Spooler to confirm it is Running.', 'Mouse route: start a Quick Assist session with the user, open Services on their PC and start Print Spooler.'],
        reply: `Hi ${u.first}, the print service on your laptop had stopped. I have started it again remotely: your printers are back and you can print now.`
      }; },
      learned: '<p>The <b>Print Spooler</b> sits between every program and every printer. Stopped, all printers vanish; hung, jobs queue for ever. If it keeps stopping, Event Viewer › System (source Service Control Manager) says why.</p>'
    },
    dhcp: {
      name: 'Laptop with no network at all', kind: 'INC', level: 2, xp: 70, pri: 'P2', cat: 'Network › Connectivity', kb: 'kb-network', tools: ['term', 'qa', 'settings', 'cpl'],
      who: b => pcs(b).map(c => ({ c: c.id, u: c.user })),
      inject: d => { o(d.c).issues.dhcp = true; },
      undo: d => { const c = o(d.c); if (c) c.issues.dhcp = false; },
      steps: d => [look(`Looked at the IP address on ${o(d.c).name} (ipconfig, or the network settings)`, any(ran(['ipconfig'], d.c), opened(['settings', 'cpl'], d.c))), need(`${o(d.c).name} has a proper address from DHCP`, () => !o(d.c).issues.dhcp)],
      brief: d => { const u = o(d.u), c = o(d.c); return {
        ch: 'walkup', from: u.id, title: 'Nothing works: no network on laptop',
        text: `${u.display} brings a laptop (${c.name}) to the IT desk: "Nothing works at all. No email, no websites, no shared drives. There is a globe with a line through it next to the clock. It was fine at home last night."`,
        ask: ['Nothing at all works, so start at the bottom: does the PC even have an IP address?', 'Can you remote into a PC that has no network?'],
        hints: [`You cannot reach it remotely. In PowerShell use the "Sitting at" box to choose ${c.name}, or in Quick Assist choose to walk over to the desk.`, 'Run: ipconfig. An address starting 169.254 means no DHCP server answered.', 'Ask again: ipconfig /renew. You should get a 10.10.20.x address.', 'Prove it: ping bw-dc01'],
        reply: `Hi ${u.first}, your laptop had failed to pick up a network address. I have renewed it and you are back online: email and the shared drives are working again.`
      }; },
      learned: '<p>Network faults are worked from the bottom up: <b>address, gateway, DNS, then the service</b>. An address starting <code>169.254</code> means "I asked and nobody answered". If <code>ipconfig /renew</code> also fails, look at the cable or Wi-Fi, then at the DHCP server and its scope.</p>'
    },
    gpo: {
      name: 'Policy settings not arriving on a PC', kind: 'INC', level: 2, xp: 60, pri: 'P3', cat: 'Device › Group Policy', kb: 'kb-pc', tools: ['term', 'gpmc'],
      who: b => pcs(b).map(c => ({ c: c.id, u: c.user })),
      inject: d => { o(d.c).issues.gpo = true; },
      undo: d => { const c = o(d.c); if (c) c.issues.gpo = false; },
      steps: d => [look(`Checked when Group Policy last applied on ${o(d.c).name} (gpresult /r)`, ran(['gpresult'], d.c)), need(`Group Policy refreshed on ${o(d.c).name}`, () => !o(d.c).issues.gpo)],
      brief: d => { const u = o(d.u), c = o(d.c); return {
        ch: 'email', from: u.id, title: 'New drive mapping and shortcut missing on one laptop', subject: 'Still waiting for the new drive',
        text: `Hi,\nEveryone in my team got the new intranet shortcut and the drive mapping last week, but my laptop still has neither. I have not restarted for a couple of weeks because I always have a lot open.\n\n${u.first} (${c.name})`,
        ask: ['Everyone else has it, so the policy itself works. What is different about this PC?', 'When does a PC pick up new policy settings?'],
        hints: [`PowerShell: Enter-PSSession ${c.name}`, 'Run: gpresult /r and read "Last time Group Policy was applied". It is days old.', 'Force a refresh: gpupdate /force'],
        reply: `Hi ${u.first}, your laptop had not refreshed its policies for some time. I have refreshed them remotely, so the shortcut and the drive should be there now. Signing out at the end of the day stops this happening again.`
      }; },
      learned: '<p>Drive mappings, printers and many settings arrive by <b>Group Policy</b>, applied at start-up and sign-in and refreshed in the background. <code>gpresult /r</code> shows what applied and when; <code>gpupdate /force</code> applies it now.</p>'
    },
    mfa: {
      name: 'New phone: MFA must be set up again', kind: 'INC', level: 2, xp: 60, pri: 'P2', cat: 'Microsoft 365 › MFA', kb: 'kb-mfa', tools: ['m365', 'entra'],
      who: b => staff(b).filter(u => u.mfa === 'registered').map(u => ({ u: u.id })),
      inject: d => { d.resets = o(d.u).pwdResets; },
      undo: d => { const u = o(d.u); if (u && u.mfa === 'reregister') u.mfa = 'registered'; },
      steps: d => [look('Opened the user in Microsoft 365 or Entra', opened(['m365', 'entra'])), need('MFA re-registration required', () => o(d.u).mfa === 'reregister'), good('Password left alone', () => o(d.u).pwdResets === d.resets)],
      brief: d => { const u = o(d.u); return {
        ch: 'phone', from: u.id, title: 'Replacement phone: Authenticator app is empty',
        text: `"Hi, ${u.display} from ${u.dept}. My phone went through the wash at the weekend and I have a replacement, same number. Every time I sign in it wants me to approve in the Authenticator app, and the app on the new phone has nothing in it. I am locked out of everything."`,
        ask: ['This is exactly what an attacker would say. How do you prove it is really the user before touching MFA?', 'Does the user still have the old phone?'],
        hints: [`Open the Microsoft 365 admin center › Active users › ${u.display}.`, 'On the Account tab find the Multifactor authentication section.', 'Click "Require re-register MFA" and confirm. At the next sign-in the user sets the app up on the new phone.'],
        reply: `Hi ${u.first}, I have cleared your old MFA registration. Sign in with your password and you will be asked to scan a QR code with the Authenticator app on your new phone.`
      }; },
      learned: '<p>MFA is tied to the <b>device</b>, not the phone number, so a new phone means registering again. MFA resets are a favourite of social engineers: <b>verify first</b>, however rushed the caller sounds.</p>'
    },
    mailbox: {
      name: 'Shared mailbox access', kind: 'REQ', level: 2, xp: 50, pri: 'P3', cat: 'Microsoft 365 › Shared mailbox', kb: 'kb-mail', tools: ['m365', 'exchange'],
      who: b => { const out = []; staff(b).forEach(u => S.state.shared.forEach(m => { if (!m.members.includes(u.id)) out.push({ u: u.id, m: m.id }); })); return out; },
      inject: () => { },
      undo: d => { const m = S.state.shared.find(s => s.id === d.m); if (m) m.members = m.members.filter(x => x !== d.u); },
      steps: d => [need('Added as a member of the shared mailbox', () => S.state.shared.some(s => s.id === d.m && s.members.includes(d.u)))],
      brief: d => { const u = o(d.u), m = S.state.shared.find(s => s.id === d.m), g = mgrOf(u); return {
        ch: 'email', from: g.id, title: `Add ${u.display} to the ${m.email.split('@')[0]}@ shared mailbox`, subject: `${m.email.split('@')[0]}@ mailbox`,
        text: `Hi IT,\nPlease can ${u.display} be added to the ${m.email} shared mailbox? ${u.first} is covering it from next week and needs to read mail there and reply from that address.\n\nThanks, ${g.first}`,
        ask: ['Who owns this mailbox, and has the right person asked?', 'Does the user only need to read it, or also to send from the address?'],
        hints: ['Microsoft 365 admin center › Teams & groups › Shared mailboxes.', `Open the ${m.name} mailbox.`, `Add members › tick ${u.display} › OK.`],
        reply: `Hi ${g.first}, ${u.display} now has full access and send-as rights on ${m.email}. It appears in Outlook by itself within about an hour.`
      }; },
      learned: '<p>A <b>shared mailbox</b> has no password and needs no licence. People are added as members and it appears in their own Outlook. Never solve this by sharing one person\'s password: there would be no record of who sent what.</p>'
    },
    updates: {
      name: 'Laptop not compliant: updates missing', kind: 'INC', level: 2, xp: 80, pri: 'P3', cat: 'Device › Compliance', kb: 'kb-pc', tools: ['intune', 'qa', 'settings'],
      who: b => pcs(b).filter(c => { const p = pcx(c.id); return p.updates === 'ok' && !p.restart; }).map(c => ({ c: c.id, u: c.user })),
      inject: d => { pcx(d.c).updates = 'due'; },
      undo: d => { if (o(d.c)) pcx(d.c).updates = 'ok'; },
      steps: d => [look('Looked the device up in Intune', opened(['intune'])), need(`Windows updates installed on ${o(d.c).name}`, () => pcx(d.c).updates === 'ok'), need(`${o(d.c).name} restarted to finish the updates`, () => pcx(d.c).updates === 'ok' && !pcx(d.c).restart)],
      brief: d => { const u = o(d.u), c = o(d.c); return {
        ch: 'alert', from: u.id, title: `Device not compliant: ${c.name}`,
        text: `Microsoft Intune: device not compliant\nDevice: ${c.name}\nPrimary user: ${u.display}\nPolicy: BW-Windows-Compliance\nSetting not met: minimum OS version (quality updates are missing)\nGrace period ends tomorrow. After that the device loses access to email and Teams.`,
        ask: ['Nobody has complained yet. Why is this still worth doing today?', 'The fix happens on the laptop itself. How do you get onto it without walking over?'],
        hints: ['Open the Intune admin center › Devices and find the device: its compliance page says which setting fails.', 'Start a Quick Assist session with the user and take control, then open Settings › Windows Update on their PC.', 'Click "Download & install all", wait, then "Restart now".', 'Back in Intune, open the device and choose Sync so that it reports its new state.'],
        reply: `Hi ${u.first}, your laptop had fallen behind on Windows updates, which would have cut it off from email tomorrow. I have installed them and restarted it; nothing else for you to do.`
      }; },
      learned: '<p>A <b>compliance policy</b> is the company\'s minimum standard for a device. Conditional Access then refuses email and Teams to devices that fail it. Fixing the cause on the PC comes first; the portal only turns green after the device reports in again (Sync).</p>'
    },
    camera: {
      name: 'Camera not found in Teams', kind: 'INC', level: 2, xp: 60, pri: 'P3', cat: 'Hardware › Devices', kb: 'kb-pc', tools: ['qa', 'devmgmt'],
      who: b => pcs(b).filter(c => S.dev && !S.dev.off(c, 'cam')).map(c => ({ c: c.id, u: c.user })),
      inject: d => { const p = pcx(d.c); d.prev = p.dev.cam ? JSON.stringify(p.dev.cam) : ''; p.dev.cam = Object.assign({}, p.dev.cam, { off: true }); },
      undo: d => { if (!o(d.c)) return; const p = pcx(d.c); if (d.prev) p.dev.cam = JSON.parse(d.prev); else delete p.dev.cam; },
      steps: d => [look(`Opened Device Manager on ${o(d.c).name}`, opened(['devmgmt'], d.c)), need(`Camera enabled again on ${o(d.c).name}`, () => !S.dev.off(o(d.c), 'cam'))],
      brief: d => { const u = o(d.u), c = o(d.c); return {
        ch: 'phone', from: u.id, title: 'Teams: "No camera found"',
        text: `"${u.display}, ${u.dept}. In Teams meetings my camera button is greyed out and it says no camera found. It worked last week. I have a customer video call straight after lunch." (${c.name})`,
        ask: ['Is it Teams, or does no program see the camera? Where does Windows list the hardware it knows about?', 'Hardware settings can only be changed on the PC itself. How do you get there?'],
        hints: ['Start a Quick Assist session with the user and request control.', 'On their desktop open Device Manager and expand Cameras. A disabled device has a small down-arrow on its icon.', 'Right-click the camera › Enable device.'],
        reply: `Hi ${u.first}, the camera had been disabled in Windows, so no program could see it. I have enabled it again: leave and rejoin the meeting, or restart Teams, and it will be there.`
      }; },
      learned: '<p>When a device is missing in <b>every</b> program, look below the programs: Device Manager shows whether Windows sees the hardware, whether it is disabled, and whether its driver loaded. Device Manager is read-only over the network, so this is a job for remote control or a desk visit.</p>'
    },
    trust: {
      name: 'Trust relationship failed', kind: 'INC', level: 3, xp: 90, pri: 'P2', cat: 'Device › Domain', kb: 'kb-pc', tools: ['ad', 'term'],
      who: b => pcs(b).filter(c => !b.has(c.user)).map(c => ({ c: c.id, u: c.user })),     // its owner's password must stay untouched, so nobody with a ticket of their own
      inject: d => { o(d.c).trustBroken = true; d.resets = o(d.u).pwdResets; },
      undo: d => { const c = o(d.c); if (c) c.trustBroken = false; },
      steps: d => [look('Found the computer account, or tested the secure channel', any(opened(['ad']), ran(['test-computersecurechannel', 'get-adcomputer']))), need(`Secure channel between ${o(d.c).name} and the domain repaired`, () => !o(d.c).trustBroken), good('User\'s password left alone', () => o(d.u).pwdResets === d.resets)],
      brief: d => { const u = o(d.u), c = o(d.c); return {
        ch: 'phone', from: u.id, title: '"Trust relationship failed" at sign-in',
        text: `"${u.display} here. My laptop has been in a cupboard for a couple of months while I used a loan machine. Now at the sign-in screen it says the trust relationship between this workstation and the primary domain failed. My password works on webmail, I checked on my phone." (${c.name})`,
        ask: ['The password works elsewhere, so whose account is the message about: the person\'s or the workstation\'s?', 'What does a PC miss when it is switched off for months?'],
        hints: [`This is about the computer account ${c.name}, not the user. Find it in Brightwave › Workstations.`, `Right-click ${c.name} › Reset Account › Yes.`, `Terminal route: choose ${c.name} in "Sitting at", run Test-ComputerSecureChannel (it returns False), then Test-ComputerSecureChannel -Repair.`],
        reply: `Hi ${u.first}, your laptop had fallen out of step with the domain after being off for so long. I have repaired its connection: you can sign in normally now.`
      }; },
      learned: '<p>Computers have domain accounts too, with passwords they change by themselves every 30 days. A PC that is off for a long time can end up with one the domain no longer accepts. The clue is in the wording: it names the <i>workstation</i>, not the user.</p>'
    },
    forward: {
      name: 'Forward mail during long leave', kind: 'REQ', level: 3, xp: 60, pri: 'P3', cat: 'Microsoft 365 › Mail', kb: 'kb-mail', tools: ['m365', 'exchange'],
      who: b => staff(b).filter(u => u.manager && !u.forwardTo && o(u.manager)).map(u => ({ u: u.id, g: u.manager })),
      inject: () => { },
      undo: d => { const u = o(d.u); if (u && u.forwardTo === d.g) u.forwardTo = null; },
      steps: d => [need(`Mail forwarded to ${o(d.g).display}`, () => o(d.u).forwardTo === d.g), good('Account left enabled: only the mail is redirected', () => o(d.u).enabled)],
      brief: d => { const u = o(d.u), g = o(d.g); return {
        ch: 'email', from: g.id, title: `Leave cover: forward ${u.display}'s email`, subject: `${u.display}: cover while away`,
        text: `Hi IT,\n${u.first} is off for six weeks from tomorrow. Please forward any email sent to ${u.first} to me so that nothing is missed.\n\n${g.display}, ${g.title}`,
        ask: ['Forwarding one person\'s mail to another exposes private messages. Who may authorise it?', 'Is the forwarding address inside the company?'],
        hints: [`Microsoft 365 admin center › Active users › ${u.display} › Mail tab.`, `Manage email forwarding › choose ${g.display} › Save changes.`],
        reply: `Hi ${g.first}, mail sent to ${u.first} is now forwarded to you, and a copy stays in ${u.first}'s mailbox. Tell us when ${u.first} is back and we will remove it.`
      }; },
      learned: '<p>Forwarding needs the manager\'s or HR\'s approval, stays <b>inside</b> the company, keeps a copy in the original mailbox and is removed when the reason ends. Unexpected <i>external</i> forwarding is a classic sign of a compromised account.</p>'
    },
    compromised: {
      name: 'Compromised account', kind: 'SEC', level: 3, xp: 150, pri: 'P1', cat: 'Security incident', kb: 'kb-security', tools: ['entra', 'm365', 'ad'],
      who: b => staff(b).filter(u => u.mfa === 'registered' && u.licenses.length).map(u => ({ u: u.id })),
      inject: d => { const u = o(d.u); d.resets = u.pwdResets; u.sessionsRevoked = null; },
      undo: () => { },
      steps: d => [look('Opened the Entra admin center to review the user\'s sign-ins', opened(['entra'])), need('Password reset', () => o(d.u).pwdResets > d.resets), need('All sessions signed out', () => !!o(d.u).sessionsRevoked), need('MFA methods cleared (re-registration required)', () => o(d.u).mfa === 'reregister')],
      brief: d => { const u = o(d.u), place = pick(['Lagos, Nigeria', 'Hanoi, Vietnam', 'São Paulo, Brazil', 'Bucharest, Romania']); return {
        ch: 'alert', from: u.id, title: `Risky sign-in: ${u.display} (impossible travel)`,
        text: `Microsoft Entra ID Protection: High risk\nUser: ${S.upn(u)} (${u.title})\nSuccessful sign-in, London, UK (usual device)\nSeven minutes later: successful sign-in, ${place} (unknown device, browser)\nDetection: impossible travel, unfamiliar sign-in properties\n\nPhone note: ${u.first} called. "I keep getting Authenticator requests I did not start. I approved one so that they would stop."`,
        ask: ['A successful foreign sign-in straight after an approved prompt. How urgent is this compared with everything else in the queue?', 'Three doors need closing. Which three?', 'Who else has to be told?'],
        hints: ['Reset the password first: in Active Directory (the user is synced) or in the Microsoft 365 admin center.', `A new password does not eject a session that is already signed in. In Microsoft 365 › ${u.display} › Account tab click "Sign out of all sessions".`, 'The attacker may have added their own authenticator. Click "Require re-register MFA" so that every method is cleared.', 'Afterwards: look for forwarding or inbox rules the attacker created and tell the IT Manager.'],
        reply: `Hi ${u.first}, we treated this as a compromised account: your password is reset, every session signed out and your MFA cleared. I will call you with a temporary password and help you set the Authenticator app up again. Never approve a prompt you did not start; report it to us.`
      }; },
      learned: '<p>This was an <b>MFA fatigue attack</b>: the attacker had the password and sent prompts until one was approved. Containment is always the same three steps: <b>reset the password</b>, <b>revoke the sessions</b>, <b>reset MFA</b>. Then find out what was touched, and escalate.</p>'
    },
    leaver: {
      name: 'Leaver', kind: 'REQ', level: 3, xp: 130, pri: 'P2', cat: 'Leaver', kb: 'kb-leaver', tools: ['ad', 'm365'],
      who: b => { const all = staff(b).filter(u => u.manager); return S.all('user').filter(u => u.enabled && u.parent && S.isUnder(u.parent, 'bw-staff')).length > 9 ? all.map(u => ({ u: u.id })) : []; },
      inject: d => { const u = o(d.u); d.parent = u.parent; d.had = u.licenses.join(','); d.vpn = inG('g-vpn', u.id) ? 1 : 0; },
      undo: d => { const u = o(d.u); if (!u) return; u.enabled = true; u.parent = d.parent; if (!u.licenses.length) u.licenses = String(d.had || '').split(',').filter(Boolean); const g = o('g-vpn'); if (d.vpn && g && !g.members.includes(u.id)) g.members.push(u.id); },
      steps: d => [need('Account disabled', () => !o(d.u).enabled), need('Not a member of VPN-Users', () => !o(d.u).enabled && !inG('g-vpn', d.u)), need('Moved to the Disabled Accounts OU', () => o(d.u).parent === 'bw-disabled'), need('Licences removed', () => o(d.u).licenses.length === 0), good('Account not deleted: the mailbox is needed for handover', () => !!o(d.u))],
      brief: d => { const u = o(d.u), m = mgrOf(u), f = o('u-fatima'); return {
        ch: 'portal', from: f.id, title: `Leaver: ${u.display} (left today)`,
        text: `Leaver form (HR), CONFIDENTIAL\nEmployee: ${u.display}, ${u.title}\nLast working day: today, effective immediately\nManager: ${m.display}\nNotes: "Has left the building. Please remove all access today. ${m.first} needs to keep the mailbox for handover."`,
        ask: ['"Effective immediately" and "remove all access today": how does that change the priority of a planned request?', 'Disable or delete? What does the manager still need?', 'Which access works from outside the building?'],
        hints: [`In Active Directory right-click ${u.display} › Disable Account.`, 'Open Properties › Member Of and remove VPN-Users (and ideally every other group).', 'Right-click › Move… › Brightwave › Disabled Accounts.', `Microsoft 365 admin center › Active users › ${u.display} › Licenses and apps › untick every licence › Save changes.`],
        reply: `Hi ${f.first}, ${u.display}'s account is disabled, remote access and groups removed and the licence released. Nothing has been deleted: ${m.first} can ask for access to the mailbox for handover.`
      }; },
      learned: '<p>The <b>leaver process</b> is security work: a forgotten active account with VPN access is how former staff, and attackers, get back in. <b>Disable, do not delete</b>; remove groups; move to the Disabled OU; release the licences.</p>'
    }
  };
  // ---------------------------------------------------------------------------
  // Windows Server faults. The servers' disks, shares, roles, backups, print queues
  // and websites live in Sim.srv(id) (server-core.js); these cases break and check that.
  // One case per server at a time: a server with an open case counts as busy.
  // ---------------------------------------------------------------------------
  const sv = id => S.srv(id), r1 = n => Math.round(n * 10) / 10;
  const bootOf = id => Date.parse(sv(id).loc.boot) || 0;
  const srvFree = (b, id) => !!S.srv && !b.has(id) && !!o(id) && o(id).online;
  const callers = b => { const s = staff(b); return (s.length ? s : [o('u-priya')]).slice(0, 6); };
  const onSrv = (apps, cmds, id) => any(opened(apps, id), ran(cmds));
  const SRV_LOOK = ['srvmgr', 'eventvwr', 'services', 'compmgmt'], SRV_IDS = ['c-dc01', 'c-dc02', 'c-fs01', 'c-web01', 'c-print01'];
  const SVC_CASES = [
    ['c-web01', 'W3SVC', 'World Wide Web Publishing Service', 'user', 'Intranet will not load at all', u => `"Hi, ${u.display} from ${u.dept}. The intranet has stopped opening. The browser thinks for a while and then says it can't reach the page. Two people next to me have the same, so it is not just my PC."`, 'Several people at once, one website. Is the fault on their PCs, on the network, or on the server?', 'Does the server still answer ping? Then what on it is not answering?', 'the intranet is opening again. The web service on the server had stopped; I have started it and we are looking into why it stopped.'],
    ['c-print01', 'Spooler', 'Print Spooler', 'user', 'Nobody on our floor can print', u => `"${u.display}, ${u.dept}. None of us can print since about ten minutes ago, on either printer. The printers themselves look fine, lights are green. Jobs just sit there on our PCs."`, 'Both printers, every user: what do they have in common?', 'Which service on a print server holds every queue?', 'printing is working again. The print service on the print server had stopped; it is running again and the waiting jobs are coming out.'],
    ['c-dc02', 'DNS', 'DNS Server', 'alert', 'Monitoring: DNS service down on BW-DC02', () => 'Monitoring alert\nHost: BW-DC02 (10.10.0.11)\nCheck: Windows service "DNS Server" — CRITICAL: not running\nImpact so far: none reported. BW-DC01 is answering DNS queries.\nAction: restore the service before the second DNS server is needed.', 'Nobody has complained. Why is this still worth doing today?', 'What happens to every PC if BW-DC01 now also has a problem?', 'the DNS Server service on BW-DC02 is running again, so the domain has two DNS servers again.'],
    ['c-dc01', 'DHCPServer', 'DHCP Server', 'alert', 'Monitoring: DHCP service down on BW-DC01', () => 'Monitoring alert\nHost: BW-DC01 (10.10.0.10)\nCheck: Windows service "DHCP Server" — CRITICAL: not running\nImpact so far: PCs keep the address they have until their lease runs out. New or restarted devices get no address (169.254.x.x).', 'Why does the whole office not fail at once when DHCP stops?', 'Which devices will be hit first?', 'the DHCP Server service on BW-DC01 is running again, so devices can get and renew their addresses.']
  ];
  const FEAT_CASES = [['c-web01', 'Windows-Server-Backup', 'Windows Server Backup', 'so that the web server can be included in the nightly backups'], ['c-print01', 'Windows-Server-Backup', 'Windows Server Backup', 'so that the print server\'s configuration can be backed up before the driver update'], ['c-web01', 'Telnet-Client', 'Telnet Client', 'the supplier of the intranet software needs it for a connection test on Thursday'], ['c-fs01', 'Telnet-Client', 'Telnet Client', 'for port tests towards the new backup appliance'], ['c-print01', 'Telnet-Client', 'Telnet Client', 'to test the connection to the printers on port 9100']];
  const SHARE_CASES = [['g-sales', 'Sales-Projects'], ['g-fin', 'Finance-Projects'], ['g-hr', 'HR-Projects'], ['g-ops', 'Operations-Projects']];
  const shareOn = (id, name) => sv(id).shares.find(x => x.name.toLowerCase() === name.toLowerCase());
  const grants = (x, g) => !!x && (x.acl || []).some(a => a[0] === g && a[1] !== 'R');
  Object.assign(FAULTS, {
    srvdisk: {
      name: 'File server drive almost full', kind: 'INC', level: 2, xp: 90, pri: 'P2', cat: 'Server › Storage', kb: 'kb-server', tools: ['srvmgr', 'diskmgmt', 'term'],
      who: b => { const v = srvFree(b, 'c-fs01') && sv('c-fs01').vols.D; return v && v.shadow && !S.srvLow(v) ? callers(b).map(u => ({ c: 'c-fs01', u: u.id })) : []; },
      inject: d => { const s = sv(d.c), v = s.vols.D; d.used = v.used; d.sh = v.shadow.used; d.n = s.shares.length; v.shadow.used = Math.round(v.size * 0.11); v.used = r1(v.size - 1.4); },
      undo: d => { const v = sv(d.c).vols.D; if (v && S.srvLow(v)) { v.used = r1(Math.min(d.used, v.size * 0.82)); v.shadow.used = d.sh; } },
      steps: d => [look('Looked at the free space on BW-FS01 before changing anything', onSrv(['srvmgr', 'diskmgmt', 'compmgmt', 'explorer'], ['get-volume', 'get-winevent', 'get-eventlog', 'get-partitionsupportedsize', 'vssadmin'], d.c)), need('D: on BW-FS01 has at least 10% free again', () => { const v = sv(d.c).vols.D; return !!v && !S.srvLow(v); }), good('No share or volume was deleted to make room', () => sv(d.c).shares.length >= d.n && !!sv(d.c).vols.D)],
      brief: d => { const u = o(d.u), s = sv(d.c), v = s.vols.D, room = S.SRV.unalloc(s, s.disks[v.disk]) > v.size * 0.1; return {
        ch: pick(['phone', 'email']), from: u.id, title: 'Cannot save to the shared drive: "not enough space"', subject: 'Cannot save to the shared drive',
        text: `"${u.display}, ${u.dept}. I am trying to save a spreadsheet to our department share and Excel says there is not enough space on the disk. Saving to my desktop works. A colleague just had the same with a PDF. We have month-end files to get in today."`,
        ask: ['Saving locally works and a colleague has the same problem. Whose disk is full?', 'Which is safer: making the drive bigger, or deleting something? What would you need to know before deleting?', 'How could you have known about this before the users did?'],
        hints: ['Open Server Manager (Start menu › Windows Server). Is a tile red? All Servers › BW-FS01 › Events shows event 2013 for D:.', 'File and Storage Services › Volumes shows D: almost 100% used. Now look at Disks: how much of disk 1 is unallocated?', room ? 'There is unallocated space behind D:. Volumes › right-click D: › Extend Volume… and give it the free space. (Or Disk Management on BW-FS01, or: Resize-Partition -DriveLetter D -Size max -CimSession BW-FS01)' : 'The disk has no unallocated space left, so free some: the shadow copies on D: have grown large. Remote Desktop to BW-FS01 › Disk Management › D: › Properties › Shadow Copies, or in PowerShell on the server: vssadmin delete shadows /for=D: /oldest', 'Check again: the volume should have at least 10% free and the red tile should clear after Refresh.'],
        reply: `Hi ${u.first}, the data drive on the file server had run full. ${room ? 'I have extended it, so there is plenty of room again' : 'I have freed space on it'}: please save your file once more. Nothing was deleted from your folders.`
      }; },
      learned: '<p>"Not enough space" on a <b>share</b> means the <b>server\'s</b> volume is full, not the user\'s PC. First look (Volumes, event 2013), then choose the least harmful fix: <b>extend</b> the volume when the disk has unallocated space, otherwise free space nobody misses (old shadow copies, temp files) — and only then talk about moving or deleting data.</p><p>A volume at 90% should raise an alert long before users notice.</p>'
    },
    srvnewdisk: {
      name: 'Prepare a new disk and share it', kind: 'REQ', level: 3, xp: 120, pri: 'P3', cat: 'Server › Storage', kb: 'kb-server', tools: ['srvmgr', 'diskmgmt', 'compmgmt'],
      who: b => { if (!srvFree(b, 'c-fs01') || shareOn('c-fs01', 'Archive')) return []; const k = sv('c-fs01').disks.find(x => !x.style && !x.parts.length); return k ? [{ c: 'c-fs01', g: 'g-fin', k: k.n }] : []; },
      inject: () => { },
      undo: () => { },
      steps: d => { const s = () => sv(d.c), disk = () => s().disks[d.k], vol = () => Object.keys(s().vols).find(l => s().vols[l].disk === d.k), sh = () => shareOn(d.c, 'Archive'); return [look('Found the new disk (Server Manager › Disks, Disk Management, or Get-Disk)', onSrv(['srvmgr', 'diskmgmt', 'compmgmt'], ['get-disk'], d.c)), need(`Disk ${d.k} is online and initialised`, () => !!disk() && disk().online && !!disk().style), need('An NTFS volume exists on it', () => !!vol() && s().vols[vol()].fs === 'NTFS'), need('The folder is shared as "Archive" from the new volume', () => !!sh() && !!vol() && sh().path.toUpperCase().startsWith(vol() + ':')), need(`${o(d.g).name} can modify files in it`, () => grants(sh(), d.g)), good('Not readable by every employee', () => !!sh() && !(sh().acl || []).some(a => a[0] === 'g-all')), good('Disk initialised as GPT', () => !!disk() && disk().style === 'GPT')]; },
      brief: d => { const g = o(d.g), p = o('u-priya'); return {
        ch: 'portal', from: p.id, title: `New 200 GB disk on BW-FS01: prepare it as the ${g.name.split(' ')[0]} archive`,
        text: `Change request (approved)\nRequested by: ${p.display}, ${p.title}\n\nThe infrastructure team has attached a new 200 GB virtual disk to BW-FS01 (it shows as disk ${d.k}). Please:\n1. bring it online and initialise it (GPT)\n2. create one NTFS volume over the whole disk, label "Archive"\n3. share it as \\\\BW-FS01\\Archive\n4. give the group "${g.name}" Modify access. Nobody else should be able to read it.`,
        ask: ['A new disk is attached but Explorer shows nothing. Which three things have to happen before files can be stored on it?', 'Why is access given to the group and not to the six people in Finance?', 'What does "nobody else should be able to read it" mean for the default permissions?'],
        hints: ['Server Manager › File and Storage Services › Disks: the new disk is Offline with partition "Unknown".', `Right-click disk ${d.k} › New Volume… The wizard offers to bring it online and initialise it as GPT. Take the whole size, a free drive letter, NTFS, label Archive.`, 'Then Shares › TASKS › New Share… › SMB Share - Quick › the new volume › share name Archive.', `On the Permissions page give "${g.name}" Modify and tick "Disable inheritance", otherwise BUILTIN\\Users (everyone) can read it.`, `PowerShell route on the server: Set-Disk ${d.k} -IsOffline $false; Initialize-Disk ${d.k}; New-Volume -DiskNumber ${d.k} -FriendlyName Archive -DriveLetter F; New-SmbShare -Name Archive -Path F:\\Shares\\Archive -ChangeAccess "${g.name}"`],
        reply: `Hi ${p.first}, the new disk on BW-FS01 is online (GPT), formatted NTFS and shared as \\\\BW-FS01\\Archive. ${g.name} has Modify; inheritance is disabled, so nobody else can read it.`
      }; },
      learned: '<p>A new disk goes through the same four steps on every Windows server: <b>online → initialise (GPT) → volume (NTFS) → share</b>. Access is the fifth: the share permission stays wide, the <b>NTFS permission</b> names the group, and inheritance is switched off when "everyone can read" is not wanted.</p>'
    },
    srvshare: {
      name: 'New department share', kind: 'REQ', level: 2, xp: 80, pri: 'P3', cat: 'Server › File shares', kb: 'kb-server', tools: ['srvmgr', 'compmgmt', 'term'],
      who: b => srvFree(b, 'c-fs01') ? SHARE_CASES.map((x, i) => ({ c: 'c-fs01', g: x[0], i })).filter(d => o(d.g) && !shareOn(d.c, SHARE_CASES[d.i][1]) && o(d.g).members.some(m => o(m) && !b.has(m))).map(d => Object.assign(d, { u: o(d.g).members.find(m => o(m) && !b.has(m)) })) : [],
      inject: () => { },
      undo: d => { const x = shareOn(d.c, SHARE_CASES[d.i][1]); if (x && x.made) sv(d.c).shares = sv(d.c).shares.filter(v => v !== x); if (S.srvSyncShares) S.srvSyncShares(); },
      steps: d => { const name = SHARE_CASES[d.i][1], sh = () => shareOn(d.c, name); return [need(`Share "${name}" exists on BW-FS01`, () => !!sh()), need(`${o(d.g).name} can modify files in it`, () => grants(sh(), d.g)), good('Created on a data drive, not on C:', () => !!sh() && !/^C:/i.test(sh().path)), good('Not readable by every employee', () => !!sh() && !(sh().acl || []).some(a => a[0] === 'g-all'))]; },
      brief: d => { const g = o(d.g), u = o(d.u), name = SHARE_CASES[d.i][1], m = mgrOf(u); return {
        ch: 'portal', from: u.id, title: `New shared folder for ${g.name}: ${name}`,
        text: `Service request: new shared folder\nRequested by: ${u.display}, ${u.title}\nApproved by: ${m.display}\n\nShare name: ${name}\nWho needs access: everybody in "${g.name}" — read and write\nNobody outside the team should see the contents.\nReason: "We keep project files in mail attachments at the moment and keep losing track of the latest version."`,
        ask: ['The request is approved by the manager. Why does that matter for a new share?', 'On which drive of the file server does it belong, and why not C:?', 'How will the team reach the folder tomorrow morning?'],
        hints: ['Server Manager › File and Storage Services › Shares › TASKS › New Share… › SMB Share - Quick.', `Choose BW-FS01 and the D: volume, share name ${name}.`, `Permissions page: give "${g.name}" Modify, and tick "Disable inheritance" so that BUILTIN\\Users cannot read it.`, `PowerShell route: New-SmbShare -Name ${name} -Path D:\\Shares\\${name} -ChangeAccess "${g.name}" -ComputerName BW-FS01`],
        reply: `Hi ${u.first}, the folder is ready: \\\\BW-FS01\\${name}. Everyone in ${g.name} can read and write; nobody else can open it. Paste that path into File Explorer's address bar, or tell me if you want it as a mapped drive for the team.`
      }; },
      learned: '<p>A share request is three decisions: <b>where</b> (a data volume of the file server, never C:), <b>what it is called</b>, and <b>which group</b> gets which level. Give access to the group that already exists for the team; then joiners and leavers are handled in Active Directory without touching the server again.</p>'
    },
    srvsvc: {
      name: 'Service stopped on a server', kind: 'INC', level: 2, xp: 85, pri: 'P2', cat: 'Server › Services', kb: 'kb-server', tools: ['srvmgr', 'services', 'term'],
      who: b => SVC_CASES.map((x, s) => ({ x, s })).filter(q => srvFree(b, q.x[0]) && S.svc.state(o(q.x[0]), q.x[1]) === 'Running').map(q => ({ c: q.x[0], s: q.s, u: q.x[3] === 'user' ? callers(b)[q.s % callers(b).length].id : 'u-priya' })),
      inject: d => { S.svc.set(o(d.c), SVC_CASES[d.s][1], { state: '' }); d.boot = bootOf(d.c); },
      undo: d => { if (o(d.c)) S.svc.set(o(d.c), SVC_CASES[d.s][1], { state: 'Running' }); },
      steps: d => { const x = SVC_CASES[d.s]; return [look(`Looked at the services or events of ${o(d.c).name} first`, onSrv(SRV_LOOK, ['get-service', 'get-winevent', 'get-eventlog', 'dcdiag', 'invoke-webrequest', 'test-netconnection'], d.c)), need(`${x[2]} is running on ${o(d.c).name}`, () => S.svc.state(o(d.c), x[1]) === 'Running'), good('Fixed without restarting the whole server', () => bootOf(d.c) === d.boot)]; },
      brief: d => { const x = SVC_CASES[d.s], u = o(d.u), c = o(d.c); return {
        ch: x[3] === 'user' ? pick(['phone', 'walkup']) : 'alert', from: u.id, title: x[4], text: x[5](u), ask: [x[6], x[7], 'After it is running again: where would you look for the reason it stopped?'],
        hints: [`Open Server Manager. The tile of the role on ${c.name} is red: click its "Services" line to see which service is stopped.`, `All Servers › ${c.name} › SERVICES: right-click "${x[2]}" › Start Services. (Or Remote Desktop to ${c.name} and use services.msc.)`, `PowerShell route: Enter-PSSession ${c.name}, then Get-Service ${x[1]} and Start-Service ${x[1]}`, 'Restarting the whole server would also have worked — and would have interrupted everything else it does.'],
        reply: x[3] === 'user' ? `Hi ${u.first}, ${x[8]}` : `Resolved: ${x[8]} Cause to be confirmed from the System event log (Service Control Manager).`
      }; },
      learned: '<p>When <b>everybody</b> loses the same thing at once, look at the server that provides it. Server Manager shows an automatic service that is not running as a red <b>Services</b> line; start that one service instead of restarting the server.</p><p>Then ask why it stopped: the System log (source <i>Service Control Manager</i>) usually says.</p>'
    },
    srvpool: {
      name: 'Intranet shows "503 Service Unavailable"', kind: 'INC', level: 3, xp: 110, pri: 'P1', cat: 'Server › Web', kb: 'kb-server', tools: ['iis', 'srvmgr', 'term'],
      who: b => srvFree(b, 'c-web01') && S.webState() === 'ok' ? callers(b).map(u => ({ c: 'c-web01', u: u.id })) : [],
      inject: d => { const i = sv(d.c).iis; i.pools.find(p => p.name === 'Intranet').state = 'Stopped'; d.boot = bootOf(d.c); },
      undo: d => { const p = sv(d.c).iis.pools.find(x => x.name === 'Intranet'); if (p) p.state = 'Started'; },
      steps: d => [look('Tested the intranet yourself, or looked at BW-WEB01, before changing anything', any(ran(['invoke-webrequest', 'iwr', 'curl', 'wget', 'get-iisapppool', 'get-webapppoolstate', 'get-winevent', 'get-website']), opened(['iis', 'srvmgr', 'eventvwr'], d.c))), need('The intranet answers again', () => S.webState() === 'ok'), good('Fixed without restarting the whole server', () => bootOf(d.c) === d.boot)],
      brief: d => { const u = o(d.u); return {
        ch: 'phone', from: u.id, title: 'Intranet: "HTTP Error 503. The service is unavailable."',
        text: `"${u.display}, ${u.dept}. The intranet shows a white page that says Service Unavailable, HTTP Error 503. It is the same for the whole office, I have had three people ask me already. We book the delivery slots through it, so the warehouse is standing still."`,
        ask: ['The page loads — with an error from the web server. What does that tell you compared with "can\'t reach this page"?', 'The warehouse is standing still. Which priority is this?', 'What is the difference between a website and its application pool?'],
        hints: ['Test it yourself: in PowerShell on your PC, Invoke-WebRequest http://intranet returns (503) Server Unavailable. The server is up and IIS answers.', 'A 503 from IIS nearly always means the site\'s application pool is stopped. Open IIS Manager on BW-WEB01 (Server Manager › Tools, or Remote Desktop › inetmgr) › Application Pools.', 'The pool "Intranet" is Stopped. Select it › Start.', 'PowerShell route: Invoke-Command -ComputerName BW-WEB01 { Start-WebAppPool Intranet }. Then test again.'],
        reply: `Hi ${u.first}, the intranet is back. The part of the web server that runs the intranet application had stopped after repeated errors; I have started it and the developers will get the error details so that it does not happen again.`
      }; },
      learned: '<p>Read the error before touching anything. <b>503</b> = the web server is alive but the <b>application pool</b> behind the site is not: start the pool. <b>Cannot connect</b> = site or web service stopped, or the server is down. <b>404</b> = the page is missing.</p><p>IIS stops a pool by itself after five crashes in five minutes (rapid-fail protection), so the real cause is in the Application event log.</p>'
    },
    srvprint: {
      name: 'Print queue blocked on the print server', kind: 'INC', level: 2, xp: 80, pri: 'P3', cat: 'Server › Printing', kb: 'kb-server', tools: ['printmgmt', 'srvmgr', 'term'],
      who: b => { const s = srvFree(b, 'c-print01') && sv('c-print01'); return s && s.printers && s.printers[0] && !s.printers[0].jobs.length && !o('c-print01').issues.spooler && staff(b).length > 2 ? callers(b).slice(0, 4).map(u => ({ c: 'c-print01', u: u.id })) : []; },
      inject: d => { const p = sv(d.c).printers[0], others = S.all('user').filter(u => u.parent && u.enabled && u.id !== d.u && S.isUnder(u.parent, 'bw-staff')), at = m => new Date(Date.now() - m * 60000).toISOString(), w = n => others[n % others.length].sam; p.jobs = [{ id: 31, doc: 'Pallet labels week 44.pdf', owner: w(3), pages: 212, kb: 48210, at: at(34), err: true }, { id: 32, doc: 'Delivery note 44812.docx', owner: o(d.u).sam, pages: 2, kb: 96, at: at(27) }, { id: 33, doc: 'Month-end summary.xlsx', owner: w(5), pages: 6, kb: 311, at: at(19) }, { id: 34, doc: 'Delivery note 44813.docx', owner: o(d.u).sam, pages: 2, kb: 94, at: at(8) }]; },
      undo: d => { const p = sv(d.c).printers[0]; if (p) p.jobs = []; },
      steps: d => [look('Looked at the queue on the print server', onSrv(['printmgmt', 'srvmgr', 'eventvwr'], ['get-printjob', 'get-printer', 'get-winevent'], d.c)), need(`No failed document is blocking ${sv(d.c).printers[0].name}`, () => !sv(d.c).printers[0].jobs.some(j => j.err)), good('Print Spooler on BW-PRINT01 left running', () => !o(d.c).issues.spooler), good('Printer not left paused', () => !sv(d.c).printers[0].paused)],
      brief: d => { const u = o(d.u), p = sv(d.c).printers[0]; return {
        ch: pick(['walkup', 'phone']), from: u.id, title: `Nothing comes out of ${p.name} — for anyone`,
        text: `"${u.display}, ${u.dept}. The ${p.model} in the ${p.loc.toLowerCase()} has stopped printing. I have sent my delivery note twice. Other people's printouts are not coming either, there is a little queue of us standing here. The printer itself says Ready. The colour one upstairs works."`,
        ask: ['One printer, every user, printer says Ready. Where are the jobs waiting?', 'The other printer works. What does that rule out?', 'Whose document do you remove, and what do you tell them?'],
        hints: ['Every PC sends its job to the queue on the print server, BW-PRINT01. Open Print Management (Start › Windows Server, or Server Manager › Tools).', `Print Servers › BW-PRINT01 › Printers › right-click ${p.name} › Open Printer Queue…`, 'The oldest document shows "Error - Printing" and everything behind it is waiting. Right-click that document › Cancel.', `PowerShell route: Get-PrintJob -PrinterName ${p.name} -ComputerName BW-PRINT01, then Remove-PrintJob -PrinterName ${p.name} -ID 31 -ComputerName BW-PRINT01`],
        reply: `Hi ${u.first}, a large document at the front of the queue had failed and was holding up everything behind it. I have removed it and your delivery notes are printing now. I will let its owner know to send it again in smaller parts.`
      }; },
      learned: '<p>With a print server, the queue users wait in is <b>on the server</b>. One failed document at the head blocks everyone: cancel that single job rather than clearing the whole queue or restarting the spooler, which would lose everyone\'s printouts.</p>'
    },
    srvbackup: {
      name: 'Nightly backup failed: backup disk full', kind: 'INC', level: 3, xp: 120, pri: 'P2', cat: 'Server › Backup', kb: 'kb-server', tools: ['wbadmin', 'srvmgr', 'term'],
      who: b => { const s = srvFree(b, 'c-fs01') && sv('c-fs01'); return s && s.bak && s.inst['Windows-Server-Backup'] && s.bak.runs[0] && s.bak.runs[0].ok && s.bak.runs.filter(r => r.ok).length >= 4 && s.vols.E && !s.vols.E.bloat && !S.srvLow(s.vols.E) ? [{ c: 'c-fs01', u: 'u-priya' }] : []; },
      inject: d => { const s = sv(d.c), v = s.vols.E, bloat = r1(v.size - v.used - 1.2); v.bloat = bloat; v.used = r1(v.used + bloat); s.bak.runs.unshift({ at: new Date(Date.now() - 9 * 3600000).toISOString(), ok: false, kind: 'Scheduled', gb: 0, err: 'There is not enough space on the backup storage location.' }); },
      undo: d => { const s = sv(d.c), v = s.vols.E; if (v && v.bloat) { v.used = r1(v.used - v.bloat); delete v.bloat; } s.bak.runs = s.bak.runs.filter(r => r.ok); },
      steps: d => [look('Read why the backup failed', onSrv(['wbadmin', 'srvmgr', 'eventvwr'], ['wbadmin', 'get-winevent', 'get-eventlog', 'get-volume'], d.c)), need('The backup disk E: has free space again', () => !S.srvLow(sv(d.c).vols.E)), need('A backup has completed successfully since', ctx => { const r = sv(d.c).bak.runs[0]; return !!r && r.ok && Date.parse(r.at) >= ctx.since - 2000; }), good('At least three earlier backups kept', () => sv(d.c).bak.runs.filter(r => r.ok).length >= 4)],
      brief: d => { const p = o(d.u); return {
        ch: 'alert', from: p.id, title: 'Backup of BW-FS01 failed last night',
        text: `Windows Server Backup — BW-FS01\nScheduled backup 22:00: FAILED\nError: There is not enough space on the backup storage location.\nTarget: E: (Backup)\n\nNote from ${p.display}: "Retention policy is at least three daily versions. Please get last night's backup done today — the file server is unprotected until it has run."`,
        ask: ['The file server works fine and no user has noticed. Why is this still urgent?', 'The backup disk is full of… backups. What is the rule for deleting them?', 'After freeing space, is the ticket done?'],
        hints: ['Open Windows Server Backup on BW-FS01 (Remote Desktop › Start › Windows Server Backup). The last run shows Failed with the reason.', 'Check the destination: Server Manager › Volumes shows E: almost full.', 'Delete the oldest backups but keep what the policy asks for. In PowerShell on BW-FS01: wbadmin delete backup -keepVersions:3', 'Then run the backup again: Backup Once… in the console, or: wbadmin start backup. Confirm it completed.'],
        reply: `Hi ${p.first}, last night's backup of BW-FS01 failed because E: was full. I removed the oldest versions (three and more are kept, as the policy asks), ran the backup again and it completed. E: needs a size or retention review so that this does not return in a few weeks.`
      }; },
      learned: '<p>A failed backup hurts nobody today and everybody on the day a restore is needed, so it is worked like an incident. The fix has <b>two halves</b>: remove the cause (free the destination — within the retention policy) <b>and run the backup again</b>. Freeing space alone leaves the server unprotected until tonight.</p>'
    },
    srvrestart: {
      name: 'Approved restart of a server', kind: 'REQ', level: 2, xp: 70, pri: 'P3', cat: 'Server › Maintenance', kb: 'kb-server', tools: ['srvmgr', 'mstsc', 'term'],
      who: b => ['c-web01', 'c-print01'].filter(id => srvFree(b, id) && !S.pcx(id).restart).map(id => ({ c: id, u: 'u-priya' })),
      inject: d => { S.pcx(d.c).restart = true; d.boot = bootOf(d.c); d.all = SRV_IDS.map(id => o(id) ? bootOf(id) : 0); },
      undo: d => { S.pcx(d.c).restart = false; },
      steps: d => [look('Checked what is waiting and who is signed in', onSrv(['srvmgr', 'eventvwr', 'taskmgr'], ['get-winevent', 'quser', 'query', 'get-hotfix', 'systeminfo'], d.c)), need(`${o(d.c).name} has been restarted`, () => !S.pcx(d.c).restart && bootOf(d.c) > d.boot), good('No other server was restarted', () => SRV_IDS.every((id, i) => id === d.c || !o(id) || bootOf(id) === d.all[i]))],
      brief: d => { const c = o(d.c), p = o(d.u); return {
        ch: 'portal', from: p.id, title: `Restart ${c.name} to finish its updates (approved)`,
        text: `Change request — approved\nServer: ${c.name} (${c.desc})\nRequested by: ${p.display}\n\nThis month's updates are installed on ${c.name} and are waiting for a restart. The restart is approved for now: ${c.id === 'c-web01' ? 'the intranet team has been told and expects two minutes of downtime' : 'printing will pause for two minutes; the floors have been told'}.\nPlease restart ${c.name} — and only ${c.name} — and confirm it is back.`,
        ask: ['Why does a restart of a server need approval when a restart of a PC does not?', 'How do you make sure you restart the right server?', 'How do you check that it came back properly?'],
        hints: [`Server Manager shows a yellow flag: a restart is pending on ${c.name}.`, `All Servers › right-click ${c.name} › Restart Server. Or Remote Desktop to it › Start › Power › Restart, and give the reason "Operating System: Reconfiguration (Planned)".`, `PowerShell route: Restart-Computer -ComputerName ${c.name} -Force`, 'Afterwards Refresh Server Manager: the server is Online again and the flag is gone.'],
        reply: `Hi ${p.first}, ${c.name} has been restarted, the updates are finished and the server is back online with its services running.`
      }; },
      learned: '<p>Restarting a server is routine <b>and</b> risky: routine because updates need it every month, risky because everyone who uses the server is interrupted. So it is announced, approved, done on exactly the named server — check the name twice — and verified afterwards.</p>'
    },
    srvfeature: {
      name: 'Install a feature on a server', kind: 'REQ', level: 2, xp: 70, pri: 'P4', cat: 'Server › Roles and features', kb: 'kb-server', tools: ['srvmgr', 'term'],
      who: b => FEAT_CASES.map((x, f) => ({ c: x[0], f, u: 'u-priya' })).filter(d => srvFree(b, d.c) && !S.srvHas(o(d.c), FEAT_CASES[d.f][1])),
      inject: d => { d.n = Object.keys(sv(d.c).inst).length; },
      undo: () => { },
      steps: d => { const x = FEAT_CASES[d.f]; return [need(`${x[2]} is installed on ${o(d.c).name}`, () => S.srvHas(o(d.c), x[1])), good('Nothing else was removed from the server', () => Object.keys(sv(d.c).inst).length > d.n), good('No restart left pending', () => !S.pcx(d.c).restart)]; },
      brief: d => { const x = FEAT_CASES[d.f], c = o(d.c), p = o(d.u); return {
        ch: 'portal', from: p.id, title: `Install ${x[2]} on ${c.name}`,
        text: `Service request (approved)\nRequested by: ${p.display}, ${p.title}\n\nPlease install the Windows feature "${x[2]}" on ${c.name}: ${x[3]}.\nNo restart is expected. If the wizard asks for one, stop and tell me first.`,
        ask: ['Why are features not simply all installed on every server?', 'Do you have to sign in to the server to do this?', 'How do you prove afterwards that it is installed?'],
        hints: ['Server Manager › Manage › Add Roles and Features. Role-based installation.', `On Server Selection choose ${c.name} from the pool. Skip Server Roles; tick "${x[2]}" on the Features page.`, 'Confirmation › Install, and wait for "Installation succeeded".', `PowerShell route: Install-WindowsFeature ${x[1]} -ComputerName ${c.name}   — check with Get-WindowsFeature ${x[1]} -ComputerName ${c.name}`],
        reply: `Hi ${p.first}, ${x[2]} is installed on ${c.name}. No restart was needed.`
      }; },
      learned: '<p>Windows Server installs almost nothing by default. Each role or feature is added on request — through the <b>Add Roles and Features Wizard</b> or <code>Install-WindowsFeature</code> — which keeps servers lean: less to patch, less to attack. The wizard can install onto any server in the pool from your own desk.</p>'
    }
  });
  S.FAULTS = FAULTS;
  const candidates = fid => { try { return FAULTS[fid].who(busy(TOUCH[fid])).filter(d => Object.values(d).every(v => typeof v !== 'string' || /^sm-/.test(v) || o(v))); } catch (e) { return []; } };
  // What the AI is allowed to choose from (ai.js): fault ids and, for each, the people or PCs it may happen to.
  S.faultBrief = (fid, d) => FAULTS[fid].brief(d);
  S.faultMenu = () => Object.keys(FAULTS).map(id => ({ id, name: FAULTS[id].name, level: FAULTS[id].level, pri: FAULTS[id].pri, options: candidates(id) })).filter(f => f.options.length);

  // ---------------------------------------------------------------------------
  // Practice cases. A case is saved as plain data in Sim.state.cases and turned
  // into a ticket (with its check function) each time the simulator starts.
  // ---------------------------------------------------------------------------
  const BASE = S.TICKETS.slice();
  const bodyHtml = cs => (cs.channel === 'email' && cs.subject ? `<b>Subject:</b> ${h(cs.subject)}<br><br>` : '') + h(cs.text).replace(/\n/g, '<br>');
  function hydrate(cs) {
    const F = FAULTS[cs.fault];
    if (!F || !cs.d) return null;
    return {
      id: cs.id, level: 1, xp: F.xp, title: cs.title, channel: cs.channel, from: cs.from, received: cs.received, priority: F.pri, category: F.cat, kb: F.kb, tools: F.tools,
      body: bodyHtml(cs), ask: cs.ask, hints: cs.hints, reply: cs.reply, learned: F.learned, gen: cs.src,
      check: () => F.steps(cs.d).filter(s => s.k === 'need').every(s => s.ok({ since: cs.at }))
    };
  }
  function sync() {
    TR();
    S.TICKETS.length = 0;
    BASE.forEach(t => S.TICKETS.push(t));
    S.state.cases.forEach(cs => { const t = hydrate(cs); if (t) S.TICKETS.push(t); });
  }
  const reset0 = S.reset;
  S.reset = function () { reset0.apply(this, arguments); sync(); };

  const CHANNELS = ['email', 'phone', 'walkup', 'portal', 'alert'];
  const clip = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, n);
  // Create a case. words = wording from the AI (optional, already checked by ai.js; clipped again here).
  function makeCase(fid, d, words, src) {
    const F = FAULTS[fid]; d = Object.assign({}, d);
    F.inject(d);
    const b = F.brief(d), w = words || {}, now = new Date();
    const list = (a, def, n) => Array.isArray(a) && a.length ? a.slice(0, n).map(x => clip(x, 300)).filter(Boolean) : def;
    const cs = {
      id: `${F.kind}-${TR().seq++}`, fault: fid, d, src: src || 'sim', at: Date.now(),
      received: 'Today ' + now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      channel: CHANNELS.includes(w.channel) ? w.channel : b.ch, from: b.from,
      title: clip(w.title, 90) || b.title, subject: clip(w.subject, 90) || b.subject || '', text: clip(w.text, 1400) || b.text,
      ask: list(w.ask, b.ask, 4), hints: b.hints, reply: clip(w.reply, 700) || b.reply
    };
    S.state.cases.push(cs); sync();
    return cs;
  }
  // Sim.newCase(faultId?, { d, words, src, quiet }) -> the case, or null when nothing suitable is free right now.
  S.newCase = function (fid, opt) {
    opt = opt || {};
    if (!fid) { const menu = S.faultMenu().filter(f => f.level <= S.level()); if (!menu.length) return null; fid = pick(menu).id; }
    if (!FAULTS[fid]) return null;
    const opts = candidates(fid);
    const d = opt.d ? opts.find(x => Object.keys(x).every(k => x[k] === opt.d[k])) : pick(opts);
    if (!d) return null;
    const cs = makeCase(fid, d, opt.words, opt.src);
    if (!opt.quiet) { S.toast(`<b>${h(cs.id)}</b> — new ticket: ${h(cs.title)}`, '', 'Service Desk'); S.commit(); }
    return cs;
  };
  function withdraw(id) {
    const cs = caseOf(id); if (!cs) return;
    try { FAULTS[cs.fault].undo(cs.d); } catch (e) { /* the object may have been deleted */ }
    S.state.cases = S.state.cases.filter(c => c.id !== id);
    delete S.state.game.tickets[id];
    if (S.state.game.active === id) S.state.game.active = null;
    sync(); S.commit();
  }

  // ---------------------------------------------------------------------------
  // Tasks and score for one ticket
  // ---------------------------------------------------------------------------
  function stepsFor(id, since) {
    const t = ticket(id); if (!t) return [];
    const cs = caseOf(id), s = tstate(id), ctx = { since: cs ? cs.at : since || 0 };
    const mid = cs ? FAULTS[cs.fault].steps(cs.d) : BASE_STEPS[id] ? BASE_STEPS[id]() : [need('Problem fixed in the simulated company', () => t.check())];
    return [need('Ticket triaged and assigned to you', () => s.status !== 'new')].concat(mid, [need('Written up and resolved', () => s.status === 'resolved')])
      .map(x => { let ok = false; try { ok = !!x.ok(ctx); } catch (e) { ok = false; } return { k: x.k, t: x.t, ok }; });
  }
  S.stepsFor = stepsFor;
  // 100 marks a ticket: 20 priority · 45 fixed and closed · 20 investigation and good practice · 15 working without help
  function score(it, sh) {
    const s = tstate(it.id), steps = it.final || stepsFor(it.id, sh.at);
    if (!it.t1 || s.status !== 'resolved') return { total: 0, pri: 0, fix: 0, inv: 0, help: 0, extra: [0, steps.filter(x => x.k !== 'need').length] };
    const ex = steps.filter(x => x.k !== 'need'), exOk = ex.filter(x => x.ok).length;
    const pri = s.triage ? 20 : 0, fix = 45, inv = ex.length ? Math.round(20 * exOk / ex.length) : 20, help = Math.max(0, 15 - 5 * (s.hints || 0) - 3 * (s.ai || 0));
    return { total: pri + fix + inv + help, pri, fix, inv, help, extra: [exOk, ex.length] };
  }
  const gradeOf = avg => avg >= 85 ? 'A' : avg >= 70 ? 'B' : avg >= 55 ? 'C' : 'D';
  const GRADE = { A: 'Excellent: right priorities, checked before changing, hardly any help.', B: 'Solid: everything fixed, with a few marks left in investigation or priorities.', C: 'Getting there: the fixes work, now slow down and investigate before you change things.', D: 'Keep practising: use the Knowledge Base and the first hint rather than guessing.' };

  // ---------------------------------------------------------------------------
  // The shift
  // ---------------------------------------------------------------------------
  // One ticket on the shift's list. Tasks that are already done when it joins are noted, so that they are not announced again.
  const item = id => ({ id, seen: stepsFor(id, Date.now()).map((x, i) => x.ok && x.k !== 'good' ? i : -1).filter(i => i >= 0), t0: tstate(id).status !== 'new' ? Date.now() : null, t1: null, final: null });
  function startShift(n) {
    const tr = TR(), lvl = S.level();
    const open = BASE.filter(t => t.level <= lvl && S.ticketStatus(t) !== 'resolved').map(t => t.id)
      .concat(S.state.cases.filter(c => S.ticketStatus(c) !== 'resolved').map(c => c.id));
    let gen = Math.max(1, Math.round(n / 3));
    const ids = open.slice(0, Math.max(0, n - gen));
    gen = n - ids.length;
    for (let i = 0; i < gen; i++) { const cs = S.newCase(null, { quiet: true }); if (!cs) break; ids.push(cs.id); }
    if (!ids.length) return S.alert('Training', 'There is nothing to practise right now: every ticket is resolved and nobody is free for a new case. Resolve or withdraw a practice case and try again.', 'fluent');
    tr.shift = { at: Date.now(), items: ids.map(item) };
    tr.last = null;
    S.did('Started a training shift', `<p>${ids.length} ticket${ids.length > 1 ? 's are' : ' is'} on your list. Each one is broken down into tasks, and the simulator ticks a task off the moment it sees it done in the company.</p><p>Marks come from four things: the <b>right priority</b>, a <b>real fix</b>, <b>checking before changing</b>, and <b>how little help</b> you needed.</p>`);
    S.commit();
    if (S.aiShift) S.aiShift();          // with the AI features on, one AI-written case joins the shift a few seconds later
  }
  // Add a ticket to the running shift. false when there is no shift to add it to.
  S.shiftAdd = function (id) {
    const sh = TR().shift;
    if (!sh || sh.closing || !ticket(id) || sh.items.some(i => i.id === id)) return false;
    sh.items.push(item(id));
    S.save(); S.render('training'); S.renderTop();
    return true;
  };
  let ticking = false;
  function tick() {
    const tr = TR(), sh = tr.shift;
    if (!sh || ticking) return;
    ticking = true;
    try {
      let dirty = false;
      sh.items.forEach(it => {
        if (it.t1) return;
        if (!ticket(it.id)) { it.t1 = Date.now(); it.gone = true; dirty = true; return; }     // the case was withdrawn
        const s = tstate(it.id), steps = stepsFor(it.id, sh.at);
        if (!it.t0 && s.status !== 'new') { it.t0 = Date.now(); dirty = true; }
        steps.forEach((x, i) => {
          if (x.ok && x.k !== 'good' && !it.seen.includes(i)) { it.seen.push(i); dirty = true; if (i > 0 && i < steps.length - 1) S.toast(`<gl-i class=check></gl-i> ${h(x.t)}`, 'ok', 'Training · ' + it.id); }
        });
        if (s.status === 'resolved') { it.t1 = Date.now(); it.final = steps; dirty = true; }
      });
      if (dirty) { S.save(); if (S.isOpen('training')) S.render('training'); }
      if (sh.items.every(it => it.t1) && !sh.closing) { sh.closing = true; setTimeout(() => finish(), 50); }   // after the click that resolved the last ticket has finished
    } finally { ticking = false; }
  }
  function finish() {
    const tr = TR(), sh = tr.shift; if (!sh) return;
    const rows = sh.items.map(it => {
      const t = ticket(it.id), s = tstate(it.id), sc = score(it, sh);
      return { id: it.id, title: t ? t.title : 'Withdrawn case', pri: t ? t.priority : '', triage: !!s.triage, hints: s.hints || 0, ai: s.ai || 0, mins: it.t0 && it.t1 && !it.gone ? Math.max(1, Math.round((it.t1 - it.t0) / 60000)) : 0, done: !!it.t1 && !it.gone && s.status === 'resolved', sc };
    });
    const avg = Math.round(rows.reduce((n, r) => n + r.sc.total, 0) / rows.length), done = rows.filter(r => r.done).length;
    const rec = { at: sh.at, end: Date.now(), n: rows.length, done, avg, grade: gradeOf(avg), bonus: Math.round(avg / 100 * 15 * done), rows, seen: false };
    tr.history.unshift(rec); if (tr.history.length > 12) tr.history.length = 12;
    tr.last = rec; tr.shift = null;
    S.save();
    S.did('Training shift finished', `<p>${done} of ${rows.length} tickets resolved, average ${avg} marks out of 100: grade <b>${rec.grade}</b>.</p><p>Open <b>Training</b> for the report: it shows, ticket by ticket, where the marks went.</p>`);
    if (rec.bonus) S.addXp(rec.bonus, '— training shift bonus');
    S.toast(`<gl-i class=target></gl-i> <b>Shift finished: grade ${rec.grade}</b>. Open Training for your report.`, 'ok', 'Training');
    S.render();
  }

  // The button in the top bar
  function drawChip() {
    const b = $('#btn-train'); if (!b) return;
    const tr = TR(), sh = tr.shift;
    b.classList.toggle('on', !!sh); b.classList.toggle('has', !sh && !!tr.last && !tr.last.seen);
    const done = sh ? sh.items.filter(i => i.t1).length : 0;
    b.innerHTML = sh ? `${S.gl('target')}<span>Training</span><em>${done}/${sh.items.length}</em>` : tr.last && !tr.last.seen ? `${S.gl('clip')}<span>Shift report</span>` : `${S.gl('target')}<span>Start training</span>`;
  }
  $('#btn-train').onclick = () => S.go('training');
  const top0 = S.renderTop;
  S.renderTop = function () { top0.apply(this, arguments); tick(); drawChip(); };
  const boot0 = S.boot;
  S.boot = function () { sync(); boot0.apply(this, arguments); booted = true; drawChip(); };

  // ---------------------------------------------------------------------------
  // The task list as it is drawn (in the Training window and inside a ticket)
  // ---------------------------------------------------------------------------
  const TAG = { look: ['Investigation', 'trn.step.look'], good: ['Good practice', 'trn.step.good'], need: ['', 'trn.step.need'] };
  const stepList = steps => `<ol class="trn-steps">${steps.map(x => `<li class="${x.k} ${x.ok ? 'ok' : ''}" data-x="${TAG[x.k][1]}"><i>${x.ok ? '<gl-i class=check></gl-i>' : x.k === 'look' ? '<gl-i class=search></gl-i>' : x.k === 'good' ? '<gl-i class=shield></gl-i>' : ''}</i><span>${h(x.t)}</span>${TAG[x.k][0] ? `<em>${TAG[x.k][0]}</em>` : ''}</li>`).join('')}</ol>`;
  const CHI = { email: '<gl-i class=mail></gl-i>', phone: '<gl-i class=phone></gl-i>', walkup: '<gl-i class=person></gl-i>', portal: '<gl-i class=globe></gl-i>', alert: '<gl-i class=bell></gl-i>' };
  const SRC = { sim: 'Practice case', ai: 'AI-written case' };

  // Inside a ticket: its task list, when it is part of the shift or a practice case.
  S.tkExtras = [{
    html(t) {
      const sh = TR().shift, inShift = sh && sh.items.some(i => i.id === t.id);
      if (!inShift && !caseOf(t.id)) return '';
      return `<h3 class="tk-h" data-x="trn.card">Training tasks <span>${inShift ? 'part of your shift' : h(SRC[t.gen] || 'practice case')} · ticked automatically</span></h3>${stepList(stepsFor(t.id, sh ? sh.at : 0))}`;
    }
  }];
  S.tkExtra = t => S.tkExtras.map(e => e.html(t)).join('');
  S.tkWire = (root, t) => S.tkExtras.forEach(e => e.wire && e.wire(root, t));

  // ---------------------------------------------------------------------------
  // The Training window
  // ---------------------------------------------------------------------------
  const SIZES = [[3, 'Quick drill', 'about 15 minutes'], [5, 'Standard shift', 'about 30 minutes'], [8, 'Full day', 'about an hour']];
  const mins = ms => { const m = Math.max(0, Math.round(ms / 60000)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };

  function card(it, sh, cur) {
    const t = ticket(it.id);
    if (!t) return `<div class="trn-card done"><div class="trn-card-h"><div><b>Withdrawn case</b><em>${h(it.id)}</em></div></div></div>`;
    const s = tstate(it.id), u = o(t.from), steps = it.final || stepsFor(it.id, sh.at), sc = score(it, sh), res = s.status === 'resolved';
    return `<div class="trn-card ${res ? 'done' : cur ? 'cur' : ''}" data-x="trn.card">
      <div class="trn-card-h">
        <span class="tch">${CHI[t.channel] || '<gl-i class=ticket></gl-i>'}</span>
        <div><b>${h(t.title)}</b><em>${h(t.id)} · ${u ? h(u.display) : 'System'}${t.gen ? ' · ' + h(SRC[t.gen] || 'Practice case') : ''}</em></div>
        <span class="trn-chips">${s.status === 'new' ? '<span class="pri none">Untriaged</span>' : `<span class="pri ${t.priority}">${t.priority}</span><span class="trn-tri ${s.triage ? 'ok' : 'no'}" data-x="trn.score">${s.triage ? 'priority <gl-i class=check></gl-i>' : 'priority <gl-i class=cross></gl-i>'}</span>`}
          ${s.hints ? `<span class="trn-help" data-x="trn.score"><gl-i class=bulb></gl-i> ${s.hints} hint${s.hints > 1 ? 's' : ''}</span>` : ''}${s.ai ? `<span class="trn-help" data-x="trn.score"><gl-i class=spark></gl-i> ${s.ai} AI</span>` : ''}
          ${res ? `<span class="trn-marks" data-x="trn.score">${sc.total}/100</span>` : s.fixed ? '<span class="chip fixed">Fix detected</span>' : s.status === 'progress' ? '<span class="chip prog">In progress</span>' : ''}</span>
      </div>
      ${stepList(steps)}
      <div class="trn-card-f"><button class="btn primary" data-act="open" data-id="${h(t.id)}" data-x="trn.open">${res ? 'Review ticket' : s.status === 'new' ? 'Open ticket' : 'Continue ticket'}</button>${S.aiCardBtn && !res ? S.aiCardBtn(t) : ''}</div>
    </div>`;
  }

  function reportHtml(r) {
    const tips = [];
    if (r.rows.some(x => x.done && !x.triage)) tips.push('Priorities: read <b>How tickets work here</b> in the Knowledge Base again. Priority is impact × urgency, not how upset the requester sounds.');
    if (r.rows.some(x => x.done && x.sc.extra[1] && x.sc.extra[0] < x.sc.extra[1])) tips.push('Investigation: look before you change. One command or one screen that confirms the cause earns the marks and stops you fixing the wrong thing.');
    if (r.rows.some(x => x.hints > 1)) tips.push('Hints: try the Knowledge Base article first. The first hint costs little; the last one is the whole answer.');
    if (r.done < r.n) tips.push('Unfinished tickets score nothing. They are still in the Service Desk queue for your next shift.');
    return `<section class="trn-report" data-x="trn.report">
      <div class="trn-grade g${r.grade}" data-x="trn.grade"><b>${r.grade}</b><span>${r.avg}/100</span></div>
      <div class="trn-report-b">
        <h2>Shift report <span>${h(S.fmtDate(new Date(r.at).toISOString()))} · ${mins(r.end - r.at)}</span></h2>
        <p>${h(GRADE[r.grade])} ${r.done} of ${r.n} tickets resolved${r.bonus ? ` · <b>+${r.bonus} XP</b> shift bonus` : ''}.</p>
        <table class="trn-table"><tr><th>Ticket</th><th data-x="trn.score">Priority</th><th data-x="trn.score">Fixed</th><th data-x="trn.score">Investigation</th><th data-x="trn.score">Without help</th><th>Time</th><th>Marks</th></tr>
        ${r.rows.map(x => `<tr class="${x.done ? '' : 'undone'}"><td><b>${h(x.id)}</b> ${h(x.title)}</td><td>${x.done ? (x.triage ? '<gl-i class=check></gl-i> ' : '<gl-i class=cross></gl-i> ') + h(x.pri) : '—'}</td><td>${x.done ? '<gl-i class=check></gl-i>' : 'not resolved'}</td><td>${x.done ? x.sc.extra[0] + '/' + x.sc.extra[1] : '—'}</td><td>${x.done ? (x.hints || x.ai ? `${x.hints} hint${x.hints === 1 ? '' : 's'}${x.ai ? ', ' + x.ai + ' AI' : ''}` : '<gl-i class=check></gl-i> none') : '—'}</td><td>${x.mins ? x.mins + ' min' : '—'}</td><td><b>${x.sc.total}</b></td></tr>`).join('')}</table>
        ${tips.length ? `<ul class="trn-tips">${tips.map(x => `<li>${x}</li>`).join('')}</ul>` : ''}
      </div>
    </section>`;
  }

  S.views.training = {
    render(root) {
      const tr = TR(), sh = tr.shift, lvl = S.level();
      let body;
      if (sh) {
        const done = sh.items.filter(i => i.t1).length, cur = sh.items.find(i => !i.t1);
        const live = sh.items.filter(i => i.t1 && !i.gone).map(i => score(i, sh).total), avg = live.length ? Math.round(live.reduce((a, b) => a + b, 0) / live.length) : 0;
        body = `<section class="trn-bar" data-x="trn.window">
            <div class="trn-ring" style="--p:${Math.round(done / sh.items.length * 100)}"><b>${done}/${sh.items.length}</b></div>
            <div class="trn-bar-t"><h1>Training shift in progress</h1><p>Work the tickets in any order. Tasks tick themselves off as the simulator sees them done in the company. <span class="muted">Started ${mins(Date.now() - sh.at)} ago${live.length ? ` · ${avg}/100 so far` : ''}</span></p></div>
            <button class="btn" data-act="end" data-x="trn.end">End shift now</button>
          </section>
          <div class="trn-legend"><span data-x="trn.step.need"><i class="need"></i> Must be done</span><span data-x="trn.step.look"><gl-i class=search></gl-i> Investigation: optional, earns marks</span><span data-x="trn.step.good"><gl-i class=shield></gl-i> Good practice: must still be true when you resolve</span></div>
          <div class="trn-cards">${sh.items.map(it => card(it, sh, it === cur)).join('')}</div>`;
      } else {
        const menu = Object.keys(FAULTS).map(id => ({ id, f: FAULTS[id], n: candidates(id).length }));
        const waiting = S.state.cases.filter(c => S.ticketStatus(c) !== 'resolved');
        const openN = S.TICKETS.filter(t => t.level <= lvl && S.ticketStatus(t) !== 'resolved').length;
        body = `${tr.last ? reportHtml(tr.last) : ''}
          <section class="trn-hero" data-x="trn.window">
            <div><div class="hero-k">Training mode</div><h1>${tr.last ? 'Start another shift' : 'Start training'}</h1>
            <p>A shift takes the tickets received for the day, <b>${openN} waiting in your queue</b> plus fresh practice cases, and breaks each one into tasks. You work them with the real tools; the simulator checks every task against the simulated company and marks the shift at the end.</p></div>
            <div class="trn-sizes">${SIZES.map(z => `<button data-act="start" data-n="${z[0]}" data-x="trn.size"><b>${z[1]}</b><span>${z[0]} tickets</span><em>${z[2]}</em></button>`).join('')}</div>
          </section>
          ${S.aiPanel ? S.aiPanel() : ''}
          <h2 class="sec">Practise one topic <span>— creates one case and puts it in your queue</span></h2>
          <div class="trn-topics">${menu.map(m => `<button data-act="topic" data-id="${m.id}" data-x="trn.topic" ${m.n ? '' : 'disabled'} title="${m.n ? '' : 'Nobody is free for this case right now'}"><b>${h(m.f.name)}</b><span>Level ${m.f.level} · ${m.f.xp} XP</span></button>`).join('')}
            <button data-act="topic" data-id="" data-x="trn.topic" class="any"><b>Surprise me</b><span>Any topic at my level</span></button></div>
          ${waiting.length ? `<h2 class="sec">Practice cases in your queue</h2><table class="trn-table" data-x="trn.cases">${waiting.map(c => { const t = ticket(c.id), s = tstate(c.id); return `<tr><td><b>${h(c.id)}</b> ${h(c.title)}</td><td>${h(SRC[c.src] || '')}</td><td>${s.status === 'new' ? 'New' : s.fixed ? 'Fix detected' : 'In progress'}</td><td class="r"><button class="btn" data-act="open" data-id="${h(c.id)}" data-x="trn.open">Open</button> <button class="btn" data-act="withdraw" data-id="${h(c.id)}" data-x="trn.withdraw">Withdraw</button></td></tr>`; }).join('')}</table>` : ''}
          ${tr.history.length ? `<h2 class="sec">Earlier shifts</h2><table class="trn-table" data-x="trn.history"><tr><th>Started</th><th>Tickets</th><th>Average</th><th>Grade</th><th>Time</th></tr>${tr.history.map(r => `<tr><td>${h(S.fmtDate(new Date(r.at).toISOString()))}</td><td>${r.done}/${r.n} resolved</td><td>${r.avg}/100</td><td><b class="trn-g g${r.grade}">${r.grade}</b></td><td>${mins(r.end - r.at)}</td></tr>`).join('')}</table>` : ''}`;
        if (tr.last && !tr.last.seen) { tr.last.seen = true; S.save(); drawChip(); }
      }
      root.innerHTML = S.frame.browser({ tab: 'Training - Brightwave IT', host: 'intranet.' + S.MAIL, path: '/it/training', x: 'rail.training', fav: S.app('training', 14), body: `<div class="trn" data-scroll="trn">${body}</div>` });
      const acts = {
        start: d => startShift(+d.n),
        end: () => S.confirm('End the shift', 'Tickets you have not resolved score nothing, and stay in the Service Desk queue.<br><br>End the shift now and see the report?', () => { TR().shift.items.forEach(i => { if (!i.t1) { i.t1 = Date.now(); i.gone = !ticket(i.id); } }); finish(); }, 'fluent'),
        open: d => S.openTicket(d.id),
        withdraw: d => S.confirm('Withdraw practice case', `Remove <b>${h(d.id)}</b> from the queue and put right what it broke in the simulated company?`, () => withdraw(d.id), 'fluent'),
        topic: d => {
          const cs = S.newCase(d.id || null);
          if (!cs) return S.alert('Training', 'Nobody is free for that case right now. Resolve a ticket or two first.', 'fluent');
          S.openTicket(cs.id);
        }
      };
      $$('[data-act]', root).forEach(b => { if (acts[b.dataset.act]) b.onclick = () => acts[b.dataset.act](b.dataset); });
      if (S.aiWire) S.aiWire(root);
    }
  };
})();
