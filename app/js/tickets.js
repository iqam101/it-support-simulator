// =============================================================================
// tickets.js — the Service Desk (ticket queue) and the Knowledge Base.
//
// A ticket goes through the same life-cycle as in a real IT department:
//   1. RECEIVED   by email, phone, walk-up, self-service portal or monitoring alert
//   2. TRIAGED    you decide the priority (impact x urgency) and assign it to yourself
//   3. WORKED     you fix it in Active Directory / Microsoft 365 / the terminal
//   4. RESOLVED   you record what you did and tell the user
//
// Every ticket has a check() function. After each change you make anywhere in
// the simulator, Sim.checkTickets() runs them to see whether the problem is
// really fixed — you cannot close a ticket that is not actually solved.
// =============================================================================
(function () {
  const S = Sim, h = S.h;
  const ui = { sel: null, tab: 'open', kb: 'kb-lifecycle' };
  const o = id => S.obj(id);
  const inGroup = (gid, uid) => { const g = o(gid); return !!g && g.members.includes(uid); };

  const CH = {
    email: ['<gl-i class=mail></gl-i>', 'Email', 'tk.ch.email'], phone: ['<gl-i class=phone></gl-i>', 'Phone call', 'tk.ch.phone'], walkup: ['<gl-i class=person></gl-i>', 'Walk-up', 'tk.ch.walkup'],
    portal: ['<gl-i class=globe></gl-i>', 'Self-service portal', 'tk.ch.portal'], alert: ['<gl-i class=bell></gl-i>', 'Monitoring alert', 'tk.ch.alert']
  };
  const PRI = {
    P1: ['Critical', 'Respond in 15 min · fix in 4 hours', 'The whole company or a department is down, or there is an active security incident.'],
    P2: ['High', 'Respond in 1 hour · fix in 8 hours', 'One person cannot work at all, or there is a hard deadline or a security risk.'],
    P3: ['Normal', 'Respond in 4 hours · fix in 3 days', 'Someone is slowed down but can still work, or a standard approved request.'],
    P4: ['Low', 'Respond in 1 day · fix in 5 days', 'Cosmetic issues, questions and planned changes with no time pressure.']
  };

  // ---------------------------------------------------------------------------
  // The tickets
  // ---------------------------------------------------------------------------
  S.TICKETS = [
    {
      id: 'INC-1001', level: 1, xp: 60, title: 'Forgotten password after holiday', channel: 'phone', from: 'u-sophie', received: 'Today 08:42', priority: 'P2', category: 'Account › Password', kb: 'kb-password', tools: ['ad', 'term'],
      body: '"Hi, it\'s Sophie Martin in Sales. I\'ve just come back from two weeks off and I honestly can\'t remember my password. I\'ve tried a couple of times and I don\'t want to lock myself out. I\'ve got a client call at half nine — can you help?"',
      ask: ['Verify it is really Sophie: call her back on her desk extension, or ask for her employee ID / manager\'s name.', 'Is the account locked as well, or just a forgotten password?', 'Is she at her normal PC in the office?'],
      hints: ['Open Active Directory and find Sophie Martin (Brightwave › Staff › Sales), or use Find.', 'Right-click her account and choose Reset Password…', 'Type a temporary password that meets the policy (e.g. 8+ characters with upper case, lower case and a number) in both boxes.', 'Leave "User must change password at next logon" ticked, then click OK. Terminal route: Set-ADAccountPassword smartin -Reset, then Set-ADUser smartin -ChangePasswordAtLogon $true'],
      check: () => { const u = o('u-sophie'); return u && u.pwdResets > 0 && u.mustChange && !u.locked; },
      reply: 'Hi Sophie, I have reset your password. I will give you the temporary password over the phone. You will be asked to choose a new one as soon as you sign in.',
      learned: '<p>A password reset is the most common ticket on any service desk. The three things that matter:</p><ul><li><b>Verify identity first</b> — a reset handed to the wrong caller is a break-in.</li><li><b>Temporary password + "must change at next logon"</b> — so only the user ever knows the real one.</li><li><b>Deliver it safely</b> — by phone or in person, never by email to the account they cannot open.</li></ul>'
    },
    {
      id: 'INC-1002', level: 1, xp: 50, title: 'Account locked out', channel: 'walkup', from: 'u-liam', received: 'Today 09:05', priority: 'P2', category: 'Account › Lockout', kb: 'kb-password', tools: ['ad', 'term'],
      body: 'Liam Chen walks up to the IT desk: "My screen says <i>The referenced account is currently locked out and may not be logged on to</i>. I changed my password yesterday and I\'m sure I\'m typing the new one right."',
      ask: ['He knows his password — so this is a lockout, not a forgotten password. Do not reset it.', 'He changed his password yesterday: which other devices still have the OLD one saved? (phone email, tablet, a second PC)'],
      hints: ['Find Liam Chen in Active Directory (Sales OU). The little padlock on his icon shows he is locked out.', 'Double-click him to open Properties and go to the Account tab.', 'Tick "Unlock account" and click OK. Terminal route: Search-ADAccount -LockedOut, then Unlock-ADAccount lchen'],
      check: () => { const u = o('u-liam'); return u && !u.locked; },
      reply: 'Hi Liam, your account is unlocked — your current password will work. Because you changed it yesterday, please update the saved password in the mail app on your phone, otherwise it will lock you out again.',
      learned: '<p><b>Locked out ≠ forgotten password.</b> After 5 wrong attempts AD locks the account for 30 minutes to stop password guessing. Unlocking keeps the existing password.</p><p>The real skill is finding <b>why</b>: nine times out of ten a phone or second device is still sending an old password after a change. Fix the cause or the ticket comes straight back.</p>'
    },
    {
      id: 'REQ-1003', level: 1, xp: 60, title: 'Finance shared folder: edit access for Hannah Lee', channel: 'portal', from: 'u-grace', received: 'Today 09:20', priority: 'P3', category: 'Access › File share', kb: 'kb-access', tools: ['ad', 'term'],
      body: '<b>Access request form</b><br>Requested by: Grace Thompson (Finance Manager)<br>For: Hannah Lee<br>Resource: \\\\BW-FS01\\Finance<br>Access level: Read &amp; Write<br>Reason: "Hannah is taking over the month-end journals and needs to save files. She can currently only read them."',
      ask: ['Is the request approved by the owner of the data? (Yes — Grace is the Finance Manager and submitted it herself.)', 'Which group controls write access to that folder? Check the group descriptions.'],
      hints: ['You never give a person access to a folder directly — you add them to the group that already has it.', 'In Active Directory open Brightwave › Groups and read the descriptions: Finance-Share-RW grants Read/Write on \\\\BW-FS01\\Finance.', 'Right-click Hannah Lee › Add to a group… › tick Finance-Share-RW › OK. (Or open the group › Members › Add.)', 'Terminal route: Add-ADGroupMember "Finance-Share-RW" -Members hlee'],
      check: () => inGroup('g-finrw', 'u-hannah'),
      reply: 'Hi Grace, Hannah now has read/write access to the Finance share. She needs to sign out of Windows and back in for it to take effect.',
      learned: '<p>Access in a Windows network is <b>group-based</b>: permissions are set once on the folder for a group, and day-to-day access is managed by group membership.</p><ul><li>It needs <b>approval from the data owner</b> — IT does not decide who sees Finance files.</li><li>The user must <b>sign out and in</b> to get a new security token containing the new group.</li></ul>'
    },
    {
      id: 'INC-1004', level: 1, xp: 70, title: 'Intranet will not open (everything else works)', channel: 'email', from: 'u-hannah', received: 'Today 09:48', priority: 'P3', category: 'Network › DNS', kb: 'kb-network', tools: ['term'], pc: 'c-lt003',
      body: '<b>Subject:</b> Can\'t get on the intranet<br><br>Hi IT,<br>Since this morning the intranet page just spins and then says "can\'t reach this page". Google, Outlook and Teams are all fine. Omar next to me can open the intranet with no problem.<br><br>Thanks, Hannah (laptop BW-LT-003)',
      ask: ['Only her PC is affected (Omar is fine) — so the intranet server itself is up. The fault is on BW-LT-003.', 'Internet works, so the network connection is OK. What turns the name "intranet" into an address? DNS.'],
      hints: ['Open the Terminal and connect to her PC: Enter-PSSession BW-LT-003', 'Run: ping intranet — note the IP address shown in [brackets] and that it times out.', 'Run: nslookup intranet — this asks the DNS server directly. It gives a DIFFERENT address. Her PC has remembered an old one.', 'Clear the PC\'s DNS cache: ipconfig /flushdns — then ping intranet again to prove it.'],
      check: () => { const c = o('c-lt003'); return c && !c.issues.dns; },
      reply: 'Hi Hannah, your laptop had remembered an old address for the intranet server, which moved last night. I have cleared that from here — please try the intranet again, no restart needed.',
      learned: '<p>You used the classic narrowing-down method: <b>who is affected?</b> (one PC) → <b>what works?</b> (internet) → <b>what is different?</b> (name resolution).</p><p><code>ping</code> uses the PC\'s cached answer; <code>nslookup</code> asks the DNS server fresh. When they disagree, the cache is stale and <code>ipconfig /flushdns</code> fixes it.</p>'
    },
    {
      id: 'INC-1005', level: 1, xp: 60, title: 'Contractor cannot open Outlook or Teams', channel: 'email', from: 'u-grace', received: 'Today 10:10', priority: 'P2', category: 'Microsoft 365 › Licensing', kb: 'kb-licence', tools: ['m365'], target: 'c-ravi',
      body: '<b>Subject:</b> Ravi can\'t get into email<br><br>Hi,<br>Ravi Shah, our finance contractor, started on Monday. His account was created and he can sign in at office.com, but Outlook says <i>"We couldn\'t find a mailbox for this account"</i> and Teams says <i>"You\'re missing out! Ask your admin to enable Microsoft Teams"</i>.<br>He is billing us by the day, so sooner would be good!<br><br>Grace',
      ask: ['He CAN sign in, so the account and password are fine.', 'No mailbox + no Teams at the same time = what do both of those need?'],
      hints: ['Open the Microsoft 365 admin center › Users › Active users and find Ravi Shah. Look at the Licenses column.', 'Click Ravi to open his details, then the "Licenses and apps" tab.', 'Tick Microsoft 365 Business Premium (it includes a mailbox and Teams) and click Save changes.'],
      check: () => { const u = o('c-ravi'); return u && u.licenses.some(l => ['bp', 'e3'].includes(l)); },
      reply: 'Hi Grace, Ravi\'s account had no licence assigned. I have given him Microsoft 365 Business Premium — his mailbox will be created within a few minutes and Teams will work after he signs out and back in.',
      learned: '<p>In Microsoft 365 an <b>account</b> lets you sign in; a <b>licence</b> decides what you can use. No Exchange licence = no mailbox. No Teams licence = no Teams.</p><p>"Can sign in but app X says ask your admin" is almost always a missing licence. Licences cost money each month, so they are a finite pool — check <b>Billing › Licenses</b> for what is available.</p>'
    },

    // ---------------- Level 2 ----------------
    {
      id: 'REQ-1006', level: 2, xp: 120, title: 'New starter: Zoe Carter, Sales Executive', channel: 'portal', from: 'u-fatima', received: 'Today 10:30', priority: 'P3', category: 'Joiner', kb: 'kb-joiner', tools: ['ad', 'm365'],
      body: '<b>New starter form (HR)</b><br>Name: <b>Zoe Carter</b><br>Job title: Sales Executive<br>Department: Sales<br>Manager: Daniel Okafor<br>Start date: Monday<br>Needs: email, Teams, Office, Sales shared drive<br>Laptop: to be collected from IT on day one',
      ask: ['The form comes from HR — that is the authorisation to create an account.', 'What is the naming standard for logon names? (first initial + surname)', 'Which OU do Sales staff live in, and which groups do other Sales people have?'],
      hints: ['In Active Directory select Brightwave › Staff › Sales, then click "New user". (Creating her in the right OU matters — only the Brightwave OU syncs to Microsoft 365.)', 'First name Zoe, last name Carter, logon name zcarter. Set a temporary password and leave "must change password" ticked.', 'Add her to the groups her colleagues have: right-click › Add to a group… › Sales Team and All Staff.', 'Open her Properties › Organization and fill in the job title, department and manager (good practice).', 'Finally the cloud side: Microsoft 365 admin center › Active users › Zoe Carter › Licenses and apps › tick Microsoft 365 Business Premium › Save.'],
      check: () => { const u = S.all('user').find(x => x.sam.toLowerCase() === 'zcarter'); return !!u && u.parent === 'bw-sales' && u.enabled && inGroup('g-sales', u.id) && inGroup('g-all', u.id) && u.licenses.includes('bp'); },
      reply: 'Hi Fatima, Zoe Carter\'s account is ready for Monday: logon zcarter, mailbox and Teams licensed, access to the Sales drive. I will hand her the temporary password with her laptop on day one.',
      learned: '<p>A <b>joiner</b> touches every system: AD account in the right OU → groups for access → sync to the cloud → licence for mailbox and apps → device.</p><p>Copy what an existing colleague in the same role has ("model user") and you rarely miss anything. Wrong OU is the classic mistake: the account works on the PC but never appears in Microsoft 365.</p>'
    },
    {
      id: 'INC-1007', level: 2, xp: 70, title: 'New phone — cannot approve MFA prompts', channel: 'phone', from: 'u-emma', received: 'Today 11:02', priority: 'P2', category: 'Microsoft 365 › MFA', kb: 'kb-mfa', tools: ['m365'], target: 'u-emma',
      body: '"Hi, Emma Rossi from Sales. I got a new phone at the weekend and traded in the old one. Now when I sign in to Outlook on the web it says <i>Approve the request in your Authenticator app</i> — but the app on my new phone is empty. I\'m completely stuck."',
      ask: ['This request is exactly what an attacker would say. Verify identity properly: call back on the number HR holds, or confirm via her manager Daniel.', 'Does she still have the old phone? (No — traded in.)'],
      hints: ['Open the Microsoft 365 admin center › Active users › Emma Rossi.', 'On the Account tab find the Multifactor authentication section.', 'Click "Require re-register MFA" and confirm. Next time she signs in she will set up the Authenticator app on the new phone.'],
      check: () => { const u = o('u-emma'); return u && u.mfa === 'reregister'; },
      reply: 'Hi Emma, I have reset your MFA registration. Sign in again with your password and you will be asked to scan a QR code with the Authenticator app on your new phone.',
      learned: '<p>MFA is tied to the <b>device</b>, not the phone number, so a new phone means registering again. Only an admin can clear the old registration.</p><p>MFA resets are a top target for social engineering ("hi, it\'s the CEO, new phone…"). The procedure exists to protect the company — <b>always verify</b>, however rushed or senior the caller sounds.</p>'
    },
    {
      id: 'REQ-1008', level: 2, xp: 60, title: 'Add Omar Haddad to accounts@ shared mailbox', channel: 'email', from: 'u-grace', received: 'Today 11:30', priority: 'P3', category: 'Microsoft 365 › Shared mailbox', kb: 'kb-mail', tools: ['m365'],
      body: '<b>Subject:</b> accounts@ mailbox<br><br>Hi IT,<br>Please can Omar Haddad be given access to the accounts@ shared mailbox? He is now handling supplier invoices and needs to read and reply from that address.<br><br>Thanks, Grace',
      ask: ['Approved by the mailbox owner? (Yes, Grace manages Finance.)', 'Does he need to send AS accounts@? ("reply from that address" — yes.)'],
      hints: ['Microsoft 365 admin center › Teams & groups › Shared mailboxes.', 'Click the Accounts mailbox to open it.', 'Add members › tick Omar Haddad › OK.'],
      check: () => S.state.shared.some(s => s.id === 'sm-accounts' && s.members.includes('u-omar')),
      reply: 'Hi Grace, Omar now has full access and send-as rights on accounts@. It will appear in his Outlook automatically within the hour (he may need to restart Outlook).',
      learned: '<p>A <b>shared mailbox</b> has no password and needs no licence. People are added as members and it appears inside their own Outlook; replies go out from the shared address.</p><p>Never "solve" this by sharing one person\'s password — there would be no record of who sent what.</p>'
    },
    {
      id: 'INC-1009', level: 2, xp: 70, title: 'Printers disappeared, nothing prints', channel: 'walkup', from: 'u-jack', received: 'Today 11:55', priority: 'P3', category: 'Hardware › Printing', kb: 'kb-pc', tools: ['term'], pc: 'c-lt004',
      body: 'Jack Wilson from HR comes to the desk: "I need to print some contracts. When I press print, there are no printers in the list at all — it just says <i>No printers installed</i>. They were there yesterday. Fatima\'s laptop prints fine."',
      ask: ['Fatima can print → the printer and print server are fine. The fault is on Jack\'s PC (BW-LT-004).', 'ALL printers vanished at once → not one printer\'s problem; something they all depend on.'],
      hints: ['Open the Terminal and connect: Enter-PSSession BW-LT-004', 'Check the service every printer depends on: Get-Service Spooler — it says Stopped.', 'Start it again: Restart-Service Spooler — then Get-Service Spooler to confirm it is Running.'],
      check: () => { const c = o('c-lt004'); return c && !c.issues.spooler; },
      reply: 'Hi Jack, the print service on your laptop had stopped. I have restarted it remotely — your printers are back and you can print now.',
      learned: '<p>The <b>Print Spooler</b> service sits between every app and every printer. If it stops, all printers vanish; if it hangs, jobs queue forever.</p><p>Restarting a service remotely with PowerShell takes 20 seconds and the user does not even have to stop working — far better than "have you tried restarting?"</p>'
    },
    {
      id: 'INC-1010', level: 2, xp: 80, title: 'Laptop has no network connection at all', channel: 'walkup', from: 'u-mia', received: 'Today 12:20', priority: 'P2', category: 'Network › Connectivity', kb: 'kb-network', tools: ['term'], pc: 'c-lt005',
      body: 'Mia Novak brings her laptop to the IT desk: "Nothing works — no email, no websites, no shared drives. There is a little globe icon with a line through it where the Wi-Fi bars usually are. I\'ve plugged in the cable at your desk and it\'s the same."',
      ask: ['Nothing at all works → start at the bottom: does the PC even have an IP address?', 'You cannot remote into a PC with no network. You have to sit at it.'],
      hints: ['Open the Terminal and use the "Sitting at" box (top right) to choose BW-LT-005 — Mia\'s laptop is on your desk.', 'Run: ipconfig — the address starts with 169.254. That is APIPA: Windows could not get an address from the DHCP server.', 'Ask DHCP again: ipconfig /renew — you should get a 10.10.20.x address.', 'Prove it: ping bw-dc01'],
      check: () => { const c = o('c-lt005'); return c && !c.issues.dhcp; },
      reply: 'Hi Mia, your laptop had failed to pick up a network address. I have renewed it and you are back online — email and shared drives are working again.',
      learned: '<p>Network faults are solved from the bottom up: <b>IP address → gateway → DNS → the service</b>.</p><p>An address starting <code>169.254</code> means "I asked for an address and nobody answered". <code>ipconfig /renew</code> asks again. If that had failed you would check the cable/Wi-Fi, then the DHCP server.</p>'
    },
    {
      id: 'REQ-1011', level: 2, xp: 70, title: 'Name change: Mia Novak → Mia Novak-Reid', channel: 'portal', from: 'u-fatima', received: 'Today 13:15', priority: 'P4', category: 'Account › Change', kb: 'kb-access', tools: ['ad'],
      body: '<b>Employee change form (HR)</b><br>Employee: Mia Novak (Operations)<br>Change: Surname is now <b>Novak-Reid</b><br>Effective: immediately<br>Note: "Mia would like her name to show correctly in email and Teams. She is happy to keep her current login for now."',
      ask: ['HR raised it, so it is authorised.', 'Does the logon name / email address need to change too? (No — she keeps mnovak for now.)'],
      hints: ['In Active Directory open Mia Novak\'s Properties (Brightwave › Staff › Operations).', 'On the General tab change Last name to Novak-Reid and Display name to Mia Novak-Reid.', 'Click OK. The new name syncs to Microsoft 365, so Outlook and Teams will show it.'],
      check: () => { const u = o('u-mia'); return u && u.last === 'Novak-Reid' && u.display.includes('Novak-Reid'); },
      reply: 'Hi Fatima, Mia\'s surname is updated to Novak-Reid. It will show in the address book and Teams after the next directory sync. Her login and email address are unchanged, as requested.',
      learned: '<p>A person\'s <b>display name</b>, <b>logon name</b> and <b>email address</b> are three separate things. You can change the name people see without touching the logon.</p><p>Because Mia is synced from on-premises, the change <b>must</b> be made in Active Directory — the Microsoft 365 portal refuses to edit synced users.</p>'
    },
    {
      id: 'INC-1012', level: 2, xp: 70, title: 'F: drive not showing after access was granted', channel: 'email', from: 'u-omar', received: 'Today 13:40', priority: 'P3', category: 'Access › Mapped drive', kb: 'kb-pc', tools: ['term'], pc: 'c-lt006',
      body: '<b>Subject:</b> Still no F: drive<br><br>Hello,<br>I was added to the Finance share group over a week ago. Grace has an F: drive in File Explorer that goes straight to it, but I still don\'t have one. I haven\'t restarted for a while because I have a lot open.<br><br>Omar (BW-LT-006)',
      ask: ['Is he in the right group? Check before assuming. (He is — Finance-Share-RW.)', 'How do drive letters get mapped at Brightwave? By Group Policy at logon — and he has not signed out for days.'],
      hints: ['Terminal: Enter-PSSession BW-LT-006', 'Run: gpresult /r — look at "Last time Group Policy was applied". It is over a week old.', 'Force a refresh: gpupdate /force'],
      check: () => { const c = o('c-lt006'); return c && !c.issues.gpo; },
      reply: 'Hi Omar, your laptop had not refreshed its policies since before you were given access. I have refreshed them remotely and the F: drive should now be in File Explorer. Signing out at the end of each day keeps this from happening.',
      learned: '<p>Drive mappings, printers and many settings arrive by <b>Group Policy</b>, which is applied at start-up/logon and refreshed in the background. A PC that never restarts or signs out falls behind.</p><p><code>gpresult /r</code> shows what was applied and when; <code>gpupdate /force</code> applies it now.</p>'
    },

    // ---------------- Level 3 ----------------
    {
      id: 'REQ-1013', level: 3, xp: 150, title: 'Leaver: Ethan Brooks (left today)', channel: 'portal', from: 'u-fatima', received: 'Today 14:05', priority: 'P2', category: 'Leaver', kb: 'kb-leaver', tools: ['ad', 'm365'],
      body: '<b>Leaver form (HR) — CONFIDENTIAL</b><br>Employee: <b>Ethan Brooks</b>, Warehouse Supervisor<br>Last working day: <b>today, effective immediately</b><br>Manager: Carlos Mendes<br>Notes: "Left the building at 13:30. Please remove all access today. Carlos needs to keep Ethan\'s emails for handover."',
      ask: ['"Effective immediately" + "remove all access today" makes this time-critical even though it is a planned request.', 'Disable or delete? Disable — the mailbox and files are needed for handover.', 'What remote access does he have? Check his groups (VPN!).'],
      hints: ['In Active Directory right-click Ethan Brooks › Disable Account. (He is synced, so it must be done here, not in Microsoft 365.)', 'Open his Properties › Member Of and remove VPN-Users (and ideally every other group).', 'Right-click › Move… › Brightwave › Disabled Accounts. This keeps leavers together and out of the way.', 'Microsoft 365 admin center › Active users › Ethan Brooks › Licenses and apps › untick every licence › Save changes. That frees the licence for the next starter.'],
      check: () => { const u = o('u-ethan'); return !!u && !u.enabled && u.parent === 'bw-disabled' && u.licenses.length === 0 && !inGroup('g-vpn', u.id); },
      reply: 'Hi Fatima, Ethan Brooks\'s account is disabled, VPN and group access removed, and his licence released. Nothing has been deleted — Carlos can request access to the mailbox for handover.',
      learned: '<p>The <b>leaver process</b> is security-critical: a forgotten active account with VPN access is how ex-employees (and attackers) get back in.</p><ul><li><b>Disable, do not delete</b> — keeps mail and files for handover and legal hold.</li><li><b>Remove groups</b> — especially remote access.</li><li><b>Move to a Disabled OU</b> — easy to audit and purge later.</li><li><b>Release licences</b> — they cost money every month.</li></ul>'
    },
    {
      id: 'INC-1014', level: 3, xp: 100, title: '"Trust relationship failed" at logon', channel: 'phone', from: 'u-carlos', received: 'Today 14:30', priority: 'P2', category: 'Device › Domain', kb: 'kb-pc', tools: ['ad', 'term'], pc: 'c-lt007',
      body: '"Carlos Mendes here, Operations. I\'ve been off for six weeks and my laptop was in a drawer. Now when I type my password it says <i>The trust relationship between this workstation and the primary domain failed</i>. My password works fine on webmail, I checked on my phone."',
      ask: ['His password works elsewhere → the USER account is fine. The message is about the WORKSTATION.', 'Six weeks in a drawer: the PC missed its automatic machine-password change.'],
      hints: ['This is about the computer account BW-LT-007, not Carlos\'s user account. Find it in Brightwave › Workstations.', 'Right-click BW-LT-007 › Reset Account › Yes.', 'Terminal alternative: choose BW-LT-007 in "Sitting at", then run Test-ComputerSecureChannel (returns False) and Test-ComputerSecureChannel -Repair.'],
      check: () => { const c = o('c-lt007'); return c && !c.trustBroken; },
      reply: 'Hi Carlos, your laptop had fallen out of step with the domain after being switched off for so long. I have repaired its domain connection — you can sign in normally now.',
      learned: '<p>Computers have domain accounts too, with passwords they change by themselves every 30 days. A PC that is off for a long time, or restored from an old backup/snapshot, can end up with a password the domain no longer accepts.</p><p>Fix: reset the computer account and re-establish the secure channel (<code>Test-ComputerSecureChannel -Repair</code>) or re-join the domain. The key insight was reading the error: it named the <i>workstation</i>, not the user.</p>'
    },
    {
      id: 'REQ-1015', level: 3, xp: 80, title: 'Long-term leave: forward Jack Wilson\'s email', channel: 'email', from: 'u-fatima', received: 'Today 15:00', priority: 'P3', category: 'Microsoft 365 › Mail', kb: 'kb-mail', tools: ['m365'], target: 'u-jack',
      body: '<b>Subject:</b> Jack Wilson — leave cover<br><br>Hi IT,<br>Jack starts three months of leave tomorrow. Please forward any email sent to him to me so nothing gets missed, and if possible put an out-of-office on his mailbox saying to contact hr@ instead.<br><br>Fatima Khan, HR Manager',
      ask: ['Forwarding someone\'s mail to another person needs authorisation — Fatima is his manager and HR, so this is approved.', 'Internal or external forwarding? (Internal — fine. External forwarding would need a security review.)'],
      hints: ['Microsoft 365 admin center › Active users › Jack Wilson › Mail tab.', 'Manage email forwarding › choose Fatima Khan › Save changes.', 'Optional but requested: Manage automatic replies › type the out-of-office message › Save.'],
      check: () => { const u = o('u-jack'); return u && u.forwardTo === 'u-fatima'; },
      reply: 'Hi Fatima, mail sent to Jack is now forwarded to you (a copy stays in his mailbox) and an automatic reply is in place. Let us know when he is back and we will remove both.',
      learned: '<p>Mailbox settings such as forwarding and automatic replies can be set by an admin on a user\'s behalf — useful when the person is already away.</p><p>Treat forwarding with care: it exposes private mail. Require manager/HR approval, keep a copy in the original mailbox, and remove it when no longer needed. Unexpected <i>external</i> forwarding is a red flag for a compromised account.</p>'
    },
    {
      id: 'SEC-1016', level: 3, xp: 180, title: 'Risky sign-in: Grace Thompson (impossible travel)', channel: 'alert', from: 'u-grace', received: 'Today 15:42', priority: 'P1', category: 'Security incident', kb: 'kb-security', tools: ['ad', 'm365'], target: 'u-grace',
      body: '<b>Microsoft Entra ID Protection — High risk</b><br>User: gthompson@brightwave-sim.com (Finance Manager)<br>15:31 — Successful sign-in, London, UK (usual device)<br>15:38 — <b>Successful sign-in, Lagos, Nigeria</b> (unknown device, browser)<br>Detection: Impossible travel · Unfamiliar sign-in properties<br><br><i>Phone note 15:40 —</i> Grace called: "I keep getting Authenticator pop-ups I didn\'t ask for. I pressed Approve on one to make them stop."',
      ask: ['A finance manager\'s account with a successful foreign sign-in after an approved MFA prompt: treat as compromised. This is a P1 — drop everything else.', 'Three doors to close: the password, the sessions already open, and the MFA methods the attacker may have added.', 'Tell your manager / security lead — incidents are never handled silently.'],
      hints: ['Change the password first. Grace is synced, so either Reset Password in Active Directory or Reset password in the Microsoft 365 admin center (writeback) works.', 'A new password does NOT kick out a session that is already signed in. In Microsoft 365 › Grace Thompson › Account tab click "Sign out of all sessions".', 'The attacker may have registered their own authenticator. Click "Require re-register MFA" so every method is cleared and Grace registers again.', 'Afterwards (not checked here): look for mail-forwarding or inbox rules the attacker created, and report to the IT Manager.'],
      check: () => { const u = o('u-grace'); return u && u.pwdResets > 0 && !!u.sessionsRevoked && u.mfa === 'reregister'; },
      reply: 'Hi Grace, we treated this as a compromised account: your password has been reset, every session signed out and your MFA cleared. I will call you with a temporary password and help you re-register the Authenticator app. Please never approve a prompt you did not start — report it to us instead.',
      learned: '<p>This was an <b>MFA-fatigue attack</b>: the attacker already had the password and spammed prompts until one was approved.</p><p>Containment is always the same three steps: <b>reset the password</b> (stop new sign-ins), <b>revoke sessions</b> (kick out the attacker who is already in), <b>reset MFA</b> (remove any method they added). Then investigate what they touched and escalate.</p><p>Speed matters more than elegance — a compromised finance account can send fake invoices within minutes.</p>'
    }
  ];

  // ---------------------------------------------------------------------------
  // Ticket state helpers
  // ---------------------------------------------------------------------------
  const st = t => { const g = S.state.game.tickets; return g[t.id] || (g[t.id] = { status: 'new', hints: 0, fixed: false, triage: null }); };
  S.ticketStatus = t => (S.state.game.tickets[t.id] || {}).status || 'new';
  const xpFor = t => Math.round(t.xp * Math.max(0.4, 1 - 0.1 * st(t).hints));

  // Runs after every change: has the learner actually fixed something?
  S.checkTickets = function () {
    const lvl = S.level();
    let changed = false;
    S.TICKETS.filter(t => t.level <= lvl && S.ticketStatus(t) !== 'resolved').forEach(t => {
      const s = st(t); let ok = false;
      try { ok = !!t.check(); } catch (e) { ok = false; }
      if (ok && !s.fixed) { s.fixed = true; changed = true; S.toast(`<b>${h(t.id)}</b> — fix detected. Go to the Service Desk to close the ticket.`, 'ok', 'Service Desk'); }
      else if (!ok && s.fixed) { s.fixed = false; changed = true; }
    });
    if (changed) { S.save(); S.render('tickets'); }
  };

  S.openTicket = function (id) { ui.sel = id; ui.tab = S.ticketStatus(S.TICKETS.find(t => t.id === id)) === 'resolved' ? 'done' : 'open'; S.go('tickets'); };

  function assign(t) {
    const m = S.modal({
      title: 'Triage: set the priority', theme: 'fluent', width: 520,
      body: `<div class="ffrm"><p data-x="tk.triage">Before working a ticket you decide how urgent it is. Priority = <b>impact</b> (how many people / how badly) × <b>urgency</b> (how soon it hurts). Which fits <b>${h(t.id)} — ${h(t.title)}</b>?</p>
        ${Object.keys(PRI).map(p => `<label class="licrow" data-x="tk.priority"><input type="radio" name="pri" value="${p}"><span><b>${p} — ${PRI[p][0]}</b><em>${PRI[p][2]} <br>${PRI[p][1]}</em></span></label>`).join('')}</div>`,
      buttons: [{
        label: 'Assign to me', primary: true, onClick: () => {
          const c = m.$('input[name=pri]:checked'); if (!c) return false;
          const s = st(t); s.status = 'progress'; s.triage = c.value === t.priority; S.state.game.active = t.id; S.save();
          if (s.triage) S.addXp(15, '— correct priority');
          else S.alert('Priority adjusted', `You chose <b>${c.value}</b>. Your team lead changed it to <b>${t.priority} — ${PRI[t.priority][0]}</b>:<br><br>${PRI[t.priority][2]}<br><br><span class="muted">Getting priority right decides what you work on first — a mis-prioritised P1 can cost the company far more than a slow P4.</span>`, 'fluent');
          S.did(`Took ticket ${t.id}`, `<p>The ticket is now <b>In progress</b> and assigned to you, so colleagues can see someone owns it and the requester gets an automatic "we are working on it" email. The SLA clock for <b>${t.priority}</b> is: ${PRI[t.priority][1]}.</p>`);
          S.render(); S.checkTickets();
        }
      }, { label: 'Cancel' }]
    });
  }

  function resolve(t) {
    const s = st(t);
    S.modal({
      title: `Resolve ${t.id}`, theme: 'fluent', width: 540,
      body: `<div class="ffrm"><label data-x="tk.resnote">Message to the requester (edit if you like)<textarea id="rs-msg" rows="5">${h(t.reply)}</textarea></label>
        <label data-x="tk.resnote">Internal work notes — what did you actually do?<textarea id="rs-note" rows="3" placeholder="e.g. Reset password in ADUC, verified caller by call-back on ext. 214."></textarea></label>
        <p class="muted">Reward: <b>${xpFor(t)} XP</b>${s.hints ? ` (${s.hints} hint${s.hints > 1 ? 's' : ''} used)` : ' (no hints used — full marks)'}</p></div>`,
      buttons: [{
        label: 'Resolve ticket', primary: true, onClick: () => {
          s.status = 'resolved'; s.xp = xpFor(t); s.at = Date.now();
          if (S.state.game.active === t.id) S.state.game.active = null;
          S.did(`Resolved ${t.id}`, '<p>The requester receives your message and the ticket closes. Your work notes stay in the ticket history — the next technician who sees the same problem will find your fix by searching. Good notes are how a service desk gets faster over time.</p>');
          S.save(); S.addXp(s.xp, `— ${t.id} resolved`);
          ui.tab = 'done'; S.render();
          S.modal({ title: `What you learned — ${t.title}`, theme: 'fluent', width: 520, body: `<div class="learned">${t.learned}</div>`, buttons: [{ label: 'Next ticket', primary: true, onClick: () => { ui.tab = 'open'; ui.sel = null; S.render(); } }] });
        }
      }, { label: 'Cancel' }]
    });
  }

  // ---------------------------------------------------------------------------
  // Service Desk view
  // ---------------------------------------------------------------------------
  const chip = t => { const s = st(t); return s.status === 'resolved' ? '<span class="chip done">Resolved</span>' : s.status === 'progress' ? (s.fixed ? '<span class="chip fixed">Fix detected</span>' : '<span class="chip prog">In progress</span>') : '<span class="chip new">New</span>'; };

  S.views.tickets = {
    render(root) {
      const lvl = S.level();
      const avail = S.TICKETS.filter(t => t.level <= lvl), lockedN = S.TICKETS.length - avail.length;
      const list = avail.filter(t => ui.tab === 'all' || (ui.tab === 'done') === (S.ticketStatus(t) === 'resolved'));
      if (!list.find(t => t.id === ui.sel)) ui.sel = list.length ? list[0].id : null;
      const t = S.TICKETS.find(x => x.id === ui.sel);
      root.innerHTML = S.frame.browser({
        tab: 'Service Desk - Brightwave IT', host: 'servicedesk.' + S.MAIL, path: '/queue' + (t ? '/' + t.id : ''), x: 'tk.window', fav: S.fi('ticket', 14), body: `
      <div class="desk">
        <div class="desk-list">
          <div class="desk-head" data-x="tk.window"><h2>${S.fi('ticket', 20)}Service Desk</h2><p>${avail.filter(x => S.ticketStatus(x) !== 'resolved').length} open · ${S.TICKETS.filter(x => S.ticketStatus(x) === 'resolved').length} resolved</p></div>
          <div class="m3-tabs" data-x="tk.queue">${[['open', 'My queue'], ['done', 'Resolved'], ['all', 'All']].map(x => `<button class="${ui.tab === x[0] ? 'on' : ''}" data-tab="${x[0]}">${x[1]}</button>`).join('')}</div>
          <div class="desk-rows" data-scroll="desk">
            ${list.map(x => { const s = st(x), u = o(x.from); return `<button class="trow ${x.id === ui.sel ? 'sel' : ''}" data-id="${x.id}" data-x="tk.row"><span class="tch" title="${CH[x.channel][1]}">${CH[x.channel][0]}</span><span class="tmain"><b>${h(x.title)}</b><em>${h(x.id)} · ${u ? h(u.display) : 'System'} · ${h(x.received)}</em></span><span class="tside">${s.status === 'new' ? '<span class="pri none">Untriaged</span>' : `<span class="pri ${x.priority}">${x.priority}</span>`}${chip(x)}</span></button>`; }).join('') || `<div class="desk-empty">${ui.tab === 'open' ? '<gl-i class=star></gl-i> Queue is empty. ' + (lockedN ? 'Earn more XP to unlock the next tickets.' : 'You have resolved everything!') : 'Nothing here yet.'}</div>`}
            ${lockedN && ui.tab !== 'done' ? `<div class="tlock" data-x="tk.locked"><gl-i class=lock></gl-i> ${lockedN} harder ticket${lockedN > 1 ? 's' : ''} arrive${lockedN > 1 ? '' : 's'} when you reach <b>Level ${lvl + 1} — ${h(S.LEVELS[lvl].name)}</b> (${S.LEVELS[lvl].xp} XP)</div>` : ''}
          </div>
        </div>
        <div class="desk-detail" data-scroll="deskd">${t ? detail(t) : '<div class="desk-empty big">Select a ticket from the queue.</div>'}</div>
      </div>` });
      S.$$('[data-tab]', root).forEach(b => b.onclick = () => { ui.tab = b.dataset.tab; S.render(); });
      S.$$('.trow', root).forEach(b => b.onclick = () => { ui.sel = b.dataset.id; S.render(); });
      if (!t) return;
      const on = (sel, fn) => { const el = S.$(sel, root); if (el) el.onclick = fn; };
      on('#tk-assign', () => assign(t));
      on('#tk-resolve', () => resolve(t));
      on('#tk-hint', () => { const s = st(t); if (s.hints < t.hints.length) { s.hints++; S.save(); S.render(); } });
      on('#tk-kb', () => { ui.kb = t.kb; S.go('kb'); });
      // The tool buttons only open the tool — finding the right object is part of the job.
      S.$$('[data-tool]', root).forEach(b => b.onclick = () => S.go(b.dataset.tool));
      if (S.tkWire) S.tkWire(root, t);          // training.js and ai.js add their own buttons to a ticket
    }
  };

  const TOOLNAME = { ad: 'Active Directory', m365: 'Microsoft 365', term: 'PowerShell', entra: 'Entra admin center', intune: 'Intune admin center', exchange: 'Exchange admin center' };
  function detail(t) {
    const s = st(t), u = o(t.from), ch = CH[t.channel], pc = S.all('computer').find(c => c.user === t.from);
    const who = u ? `${h(u.display)}<em>${h(u.title)} · ${h(u.dept)}${pc ? ' · ' + h(pc.name) : ''}</em>` : 'System';
    return `
      <div class="tk-top">
        <div><div class="tk-id">${h(t.id)} ${chip(t)}</div><h2>${h(t.title)}</h2></div>
        <div class="tk-btns">${s.status === 'new' ? '<button class="big primary" id="tk-assign" data-x="tk.assign">Triage &amp; assign to me</button>' : s.status === 'progress' ? `<button class="big primary" id="tk-resolve" data-x="tk.resolve" ${s.fixed ? '' : 'disabled'}>Resolve ticket</button>` : `<span class="tk-xp">+${s.xp} XP earned</span>`}</div>
      </div>
      <div class="tk-meta">
        <div data-x="${ch[2]}"><span>Received via</span><b>${ch[0]} ${ch[1]}</b></div>
        <div data-x="tk.requester"><span>Requester</span><b>${who}</b></div>
        <div data-x="tk.category"><span>Category</span><b>${h(t.category)}</b></div>
        <div data-x="tk.priority"><span>Priority</span><b>${s.status === 'new' ? 'Not triaged yet' : `<span class="pri ${t.priority}">${t.priority}</span> ${PRI[t.priority][0]}`}</b></div>
        <div data-x="tk.sla"><span>SLA target</span><b>${s.status === 'new' ? '—' : PRI[t.priority][1]}</b></div>
        <div><span>Received</span><b>${h(t.received)}</b></div>
      </div>
      ${s.status === 'progress' ? `<div class="tk-status ${s.fixed ? 'ok' : ''}" data-x="tk.status">${s.fixed ? '<gl-i class=ok></gl-i> <b>Fix detected.</b> The problem is solved in the simulated company. Write it up and resolve the ticket.' : '<gl-i class=gear></gl-i> <b>Not fixed yet.</b> Use the tools below. The simulator checks automatically after every change you make.'}</div>` : ''}
      ${s.status === 'resolved' ? `<div class="learned" data-x="tk.learned"><h3>What you learned</h3>${t.learned}</div>` : ''}
      <h3 class="tk-h" data-x="tk.request">The request <span>exactly as it arrived</span></h3>
      <div class="tk-body ${t.channel}" data-x="tk.request">${t.body}</div>
      <h3 class="tk-h" data-x="tk.ask">Think first <span>what a good technician asks and notices</span></h3>
      <ul class="tk-ask" data-x="tk.ask">${t.ask.map(a => `<li>${h(a)}</li>`).join('')}</ul>
      <h3 class="tk-h" data-x="tk.hints">Suggested approach <span>${s.hints}/${t.hints.length} steps shown</span></h3>
      <ol class="tk-hints" data-x="tk.hints">${t.hints.slice(0, s.hints).map(x => `<li>${h(x)}</li>`).join('')}</ol>
      ${s.status !== 'resolved' && s.hints < t.hints.length ? `<button class="btn" id="tk-hint" data-x="tk.hintbtn"><gl-i class=bulb></gl-i> Show ${s.hints ? 'next' : 'first'} step <em>(−10% XP)</em></button>` : ''}
      ${S.tkExtra ? S.tkExtra(t) : ''}
      <h3 class="tk-h" data-x="tk.tools">Tools for this ticket</h3>
      <div class="tk-tools">
        ${t.tools.filter(a => S.APPS[a] && S.views[a]).map(a => `<button class="btn" data-tool="${a}" data-x="${S.APPS[a].x}">${S.app(S.APPS[a].icon, 16)} Open ${h(TOOLNAME[a] || S.APPS[a].name)}</button>`).join('')}
        <button class="btn" id="tk-kb" data-x="rail.kb">${S.app('kb', 16)} Read the procedure</button>
      </div>`;
  }

  // ---------------------------------------------------------------------------
  // Knowledge Base
  // ---------------------------------------------------------------------------
  const KB = [
    ['kb-lifecycle', 'How tickets work here', `<p>Every request for IT help becomes a <b>ticket</b>. No ticket = it did not happen: nothing is tracked, nobody can pick it up if you are off sick, and there is no history to learn from.</p>
      <h4>1. How requests reach us</h4><ul><li><b><gl-i class=mail></gl-i> Email</b> to helpdesk@ — creates a ticket automatically. Good detail, slow back-and-forth.</li><li><b><gl-i class=phone></gl-i> Phone</b> — for urgent issues. <i>You</i> log the ticket while talking.</li><li><b><gl-i class=person></gl-i> Walk-up</b> — someone at your desk. Still log it, even if it takes 30 seconds to fix.</li><li><b><gl-i class=globe></gl-i> Self-service portal</b> — forms for standard requests (new starter, access, leaver). Arrive pre-approved and structured.</li><li><b><gl-i class=bell></gl-i> Monitoring alerts</b> — raised by systems, not people (security detections, disk full, server down).</li></ul>
      <h4>2. Triage: set the priority</h4><p>Priority = <b>Impact</b> × <b>Urgency</b>.</p><table class="kbt"><tr><th>P1 Critical</th><td>Company/department down, or active security incident</td><td>15 min / 4 h</td></tr><tr><th>P2 High</th><td>One person cannot work at all; hard deadline; security risk</td><td>1 h / 8 h</td></tr><tr><th>P3 Normal</th><td>Slowed down but working; standard approved request</td><td>4 h / 3 days</td></tr><tr><th>P4 Low</th><td>Cosmetic, how-to, planned change</td><td>1 day / 5 days</td></tr></table><p>The two times are the <b>SLA</b> (service level agreement): how fast we must respond, and how fast we must fix.</p>
      <h4>3. Incident or request?</h4><p>An <b>incident (INC)</b> is something broken that used to work. A <b>service request (REQ)</b> is asking for something new (access, an account). Requests usually need <b>approval</b>; incidents need <b>speed</b>. <b>SEC</b> tickets are security incidents.</p>
      <h4>4. Work it</h4><p>Assign it to yourself, ask questions before changing anything, make one change at a time, and test.</p>
      <h4>5. Close it properly</h4><p>Tell the user in plain language what was wrong and what they need to do. Write work notes a colleague could follow. Then resolve.</p>`],
    ['kb-verify', 'Verifying identity', `<p>Before you reset a password, reset MFA or grant access, be sure who you are talking to. Attackers phone service desks every day pretending to be staff — it is easier than hacking.</p><h4>Acceptable proof</h4><ul><li>They are standing in front of you and you know them, or they show their staff badge.</li><li><b>Call-back</b>: hang up and ring the number HR holds for them.</li><li>Their manager confirms on Teams or by phone.</li></ul><h4>Not proof</h4><ul><li>The caller knows their own name, job title or manager (all on LinkedIn).</li><li>The email looks like it is from them (it may be the hacked mailbox itself).</li><li>They are senior, angry or in a hurry. Pressure is a warning sign, not a reason to skip the check.</li></ul>`],
    ['kb-password', 'Password resets and lockouts', `<h4>Forgotten password</h4><ol><li>Verify identity.</li><li>ADUC › right-click user › <b>Reset Password</b>.</li><li>Set a temporary password, keep <b>User must change password at next logon</b> ticked.</li><li>Give it to the user by phone or in person.</li></ol><p>PowerShell: <code>Set-ADAccountPassword smartin -Reset</code> then <code>Set-ADUser smartin -ChangePasswordAtLogon $true</code></p>
      <h4>Locked out (user knows their password)</h4><ol><li>Do <b>not</b> reset the password.</li><li>ADUC › Properties › Account › tick <b>Unlock account</b>. Or <code>Unlock-ADAccount lchen</code>.</li><li>Ask what could still be using an old password: phone mail app, tablet, second PC, mapped drive.</li></ol>
      <h4>Policy at Brightwave</h4><p>Minimum 8 characters, complexity on, expires after 90 days, lockout after 5 bad attempts for 30 minutes. See it with <code>net accounts</code>.</p>`],
    ['kb-access', 'Access and groups', `<p>We never give a person access to a resource directly. Permissions are set once for a <b>group</b>; people are added to or removed from the group.</p><ul><li><b>Role groups</b> (Sales Team, Finance Team) — who you are.</li><li><b>Resource groups</b> (Finance-Share-RW, VPN-Users) — what you can reach. The description says what it grants.</li></ul><h4>Procedure</h4><ol><li>Check the request is <b>approved by the owner</b> of the resource (usually the department manager).</li><li>Find the right group — read the descriptions.</li><li>Add the user. Give the <b>least</b> access that does the job (read-only unless they need to edit).</li><li>Tell the user to <b>sign out and back in</b>.</li></ol><h4>OUs are not groups</h4><p>OUs organise objects and carry Group Policy. Moving a user to the Finance OU gives them no Finance access.</p><h4>Changing someone's name</h4><p>Display name, logon name and email address are separate. For synced users, change them in Active Directory.</p>`],
    ['kb-joiner', 'New starter (joiner) checklist', `<p>Triggered by the HR new-starter form. Aim to finish the day before they start.</p><ol><li><b>AD account</b> in <code>Brightwave › Staff › (department)</code>. Logon = first initial + surname (zcarter). Temporary password, must change at first logon.</li><li><b>Groups</b>: department group + All Staff + anything the role needs. Copy a colleague in the same role.</li><li><b>Details</b>: job title, department, manager (feeds the address book).</li><li>Wait for sync, then <b>Microsoft 365 licence</b> (Business Premium) so the mailbox is created.</li><li><b>Laptop</b> prepared and assigned.</li><li>Day one: hand over the temporary password in person, help with MFA registration.</li></ol><p><gl-i class=warn></gl-i> An account created outside the Brightwave OU never syncs to Microsoft 365.</p>`],
    ['kb-leaver', 'Leaver checklist', `<p>Triggered by the HR leaver form. Time-critical: do it at the moment HR specifies.</p><ol><li><b>Disable</b> the AD account (do not delete).</li><li>Reset the password and <b>sign out of all sessions</b> in Microsoft 365 if they left on bad terms.</li><li><b>Remove from groups</b> — VPN and remote access first.</li><li><b>Move</b> to <code>Brightwave › Disabled Accounts</code>.</li><li>Mailbox: forward to the manager or convert to a shared mailbox, as HR requests.</li><li><b>Remove licences</b> so they can be reused.</li><li>Collect laptop, phone, badge.</li><li>Delete after the retention period (90 days) with manager approval.</li></ol>`],
    ['kb-licence', 'Microsoft 365 licences', `<p>An account lets someone sign in; a <b>licence</b> decides which services they get. Each licence is paid for monthly.</p><ul><li><b>Business Premium</b> — the standard for staff: mailbox, Teams, Office apps, OneDrive, device management.</li><li><b>Exchange Online Plan 1</b> — mailbox only.</li><li><b>Power BI Pro / Visio</b> — add-ons for people who need them.</li></ul><h4>Typical symptoms of a missing licence</h4><ul><li>"We couldn't find a mailbox for this account"</li><li>"Ask your admin to enable Microsoft Teams"</li><li>Office apps open read-only / "unlicensed product"</li></ul><p>Assign: admin center › Active users › user › <b>Licenses and apps</b>. If none are available, free one from a leaver or ask the IT Manager to buy more.</p>`],
    ['kb-mfa', 'Multifactor authentication (MFA)', `<p>MFA = password <b>plus</b> something you have (the Authenticator app). It blocks the vast majority of account takeovers.</p><h4>New or lost phone</h4><ol><li><b>Verify identity</b> — this is the request attackers make most.</li><li>Admin center › user › Account › <b>Require re-register MFA</b>.</li><li>User signs in and scans the QR code with the new phone.</li></ol><h4>Unexpected prompts</h4><p>If a user gets prompts they did not trigger, someone has their password. Treat as a security incident — see <i>Compromised account</i>.</p>`],
    ['kb-mail', 'Shared mailboxes and forwarding', `<h4>Shared mailbox (accounts@, info@, hr@)</h4><ul><li>No licence, no password. Members open it from their own Outlook.</li><li>Add/remove members: admin center › Teams & groups › Shared mailboxes.</li><li>Appears automatically in Outlook within about an hour.</li></ul><h4>Forwarding and automatic replies</h4><ul><li>Set on the user's <b>Mail</b> tab.</li><li>Needs approval from the manager or HR.</li><li>Internal only. External forwarding needs the IT Manager's sign-off.</li><li>Remove it when the reason ends.</li></ul><h4>Distribution list vs Microsoft 365 group</h4><p>A distribution list only spreads email to its members. A Microsoft 365 group also has a Team, files and a shared calendar.</p>`],
    ['kb-network', 'Network troubleshooting ladder', `<p>Work from the bottom up. Stop at the first rung that fails — that is where the fault is.</p><ol><li><b>Do I have an address?</b> <code>ipconfig</code><br>169.254.x.x = no DHCP answer → <code>ipconfig /renew</code>, check cable/Wi-Fi.</li><li><b>Can I reach my gateway?</b> <code>ping 10.10.20.1</code></li><li><b>Can I reach a server by IP?</b> <code>ping 10.10.0.10</code></li><li><b>Does DNS work?</b> <code>nslookup intranet</code><br>If ping-by-IP works but names fail, it is DNS.</li><li><b>Is my cache stale?</b> ping shows one address, nslookup another → <code>ipconfig /flushdns</code></li><li><b>Is the service port open?</b> <code>Test-NetConnection bw-fs01 -Port 445</code></li></ol><h4>First question, always</h4><p><b>Who else is affected?</b> One person = their PC. A room = a switch or Wi-Fi access point. Everyone = server, internet line or a cloud outage (check Service health).</p>`],
    ['kb-pc', 'Common PC fixes', `<h4>Policies / mapped drives missing</h4><p><code>gpresult /r</code> to see what applied and when; <code>gpupdate /force</code> to refresh. New group membership needs a sign-out.</p><h4>Printing</h4><p>All printers gone or jobs stuck: <code>Get-Service Spooler</code>, then <code>Restart-Service Spooler</code>.</p><h4>"Trust relationship between this workstation and the primary domain failed"</h4><p>The <b>computer's</b> account is out of step with the domain (long time switched off, restored from backup). Reset the computer account in ADUC, or on the PC run <code>Test-ComputerSecureChannel -Repair</code>.</p><h4>Working remotely</h4><p><code>Enter-PSSession PC-NAME</code> runs commands on someone's PC without interrupting them. It needs the PC to be on the network and trusted by the domain.</p>`],
    ['kb-security', 'Compromised account', `<p>Signs: sign-ins from impossible locations, MFA prompts the user did not start, mail rules or forwarding they did not create, colleagues receiving odd emails from them.</p><h4>Contain — in this order, immediately (P1)</h4><ol><li><b>Reset the password.</b></li><li><b>Sign out of all sessions</b> — a new password does not eject someone already in.</li><li><b>Require re-register MFA</b> — removes any method the attacker added.</li></ol><h4>Then</h4><ul><li>Check for forwarding and inbox rules.</li><li>Tell the IT Manager — security incidents are always escalated.</li><li>Record times and actions in the ticket.</li><li>Coach the user: never approve a prompt you did not start.</li></ul>`],
    ['kb-escalate', 'When to escalate', `<p>First-line support is expected to fix what it can and pass on what it cannot — quickly, with good notes. Escalating is not failing.</p><ul><li>You have followed the procedure and it did not work.</li><li>It needs rights you do not have (Global Admin, server changes).</li><li>More than one department is affected.</li><li>Any security incident.</li><li>The SLA is about to be missed.</li></ul><p>A good escalation note says: what the user reported, what you checked, what you changed, and what you think it is.</p>`]
  ];
  S.KB = KB;

  S.views.kb = {
    render(root) {
      const a = KB.find(k => k[0] === ui.kb) || KB[0];
      root.innerHTML = S.frame.browser({
        tab: 'IT Knowledge Base - Brightwave Intranet', host: 'intranet.' + S.MAIL, path: '/it/kb/' + a[0].replace(/^kb-/, ''), x: 'kb.window', fav: S.fi('book', 14),
        body: `<div class="kb"><div class="kb-list" data-scroll="kbl"><div class="desk-head" data-x="kb.window"><h2>${S.fi('book', 20)}Knowledge Base</h2><p>Brightwave IT playbook</p></div>${KB.map(k => `<button class="${k[0] === a[0] ? 'on' : ''}" data-id="${k[0]}" data-x="kb.article">${k[1]}</button>`).join('')}</div>
        <div class="kb-body" data-scroll="kbb"><h1>${a[1]}</h1>${a[2]}</div></div>` });
      S.$$('.kb-list button', root).forEach(b => b.onclick = () => { ui.kb = b.dataset.id; S.render(); S.$('.kb-body').scrollTop = 0; });
    }
  };
})();
