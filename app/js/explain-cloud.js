// =============================================================================
// explain-cloud.js — what the Coach says about the three cloud admin portals:
// Microsoft Entra (en.*), Exchange Online (ex.*) and Microsoft Intune (it.*).
//
// Pure data. Each line is: key, title, explanation, and optionally
//   real = how it is used on a real service desk
//   warn = what goes wrong if you are careless
//   cmd  = the PowerShell equivalent
// The key is what the screen puts in data-x="…" on the control it belongs to.
// =============================================================================
(function () {
  const en = Sim.addX('Microsoft Entra'), ex = Sim.addX('Exchange Online'), it = Sim.addX('Microsoft Intune');

  // ===========================================================================
  // MICROSOFT ENTRA ADMIN CENTER
  // ===========================================================================
  en('en.window', 'Microsoft Entra admin center', `<p><b>Microsoft Entra ID</b> (until 2023 called Azure Active Directory) is the cloud directory behind every Microsoft 365 sign-in. This portal, <code>entra.microsoft.com</code>, is where identity is managed in depth.</p><p>The Microsoft 365 admin center shows the same users with the everyday buttons. You come <i>here</i> for the things it hides: exactly which MFA methods someone has, why a sign-in failed, and the rules that decide when MFA is demanded.</p>`, { real: `Second-line work on "I can't sign in" starts in two places in this portal: the user's Authentication methods, and the Sign-in logs.` });
  en('en.search', 'Search', `Finds users, groups, devices, settings and documentation from anywhere in the portal. In the simulator, type a name and press Enter to search the user list.`);
  en('en.refresh', 'Refresh', `Reloads the list from the directory. The portal does not update by itself, so refresh after making a change somewhere else.`);

  // ---- menu ----
  en('en.nav.home', 'Home', `The overview of your tenant: its name and ID, how many users, groups and devices it holds, and whether synchronization from Active Directory is healthy.`);
  en('en.nav.identity', 'Identity', `The objects in the directory: users, groups, devices, and the connection that copies them up from on-premises Active Directory.`);
  en('en.nav.users', 'Users', `Every account that can sign in to Microsoft 365. Click a name to open that user's own pages — Authentication methods and Sign-in logs are the two you will use most.`, { cmd: `Get-MgUser -All` });
  en('en.nav.groups', 'Groups', `All groups the cloud knows about: Microsoft 365 groups and distribution lists made in the cloud, and security groups synchronized from Active Directory.`, { cmd: `Get-MgGroup -All` });
  en('en.nav.devices', 'Devices', `Every computer and phone registered with Entra ID. Registration gives a device an identity of its own, so sign-in rules can ask "is this a company device, and is it healthy?"`, { cmd: `Get-MgDevice -All` });
  en('en.nav.connect', 'Entra Connect', `<p><b>Microsoft Entra Connect Sync</b> is a small service on a server in the office that copies users, groups and password hashes from Active Directory to Entra ID every 30 minutes.</p><p>It is why you create a starter in AD and they appear in Microsoft 365 by themselves.</p>`, { real: `"I created the user an hour ago and they are still not in Microsoft 365" — look here: is sync running, and is the account inside the synchronized OU?`, cmd: `Start-ADSyncSyncCycle -PolicyType Delta` });
  en('en.nav.protection', 'Protection', `The security rules for signing in: which authentication methods are allowed, and the Conditional Access policies that decide when they are required.`);
  en('en.nav.authmethods', 'Authentication methods (policy)', `The tenant-wide list of ways people may prove who they are. This is the <i>policy</i>; what one particular person has registered is on that user's own Authentication methods page.`, { real: `If a user says "it won't let me set up text-message codes", the method is probably switched off here on purpose.` });
  en('en.nav.ca', 'Conditional Access', `<p>The rule engine of Entra ID. Each policy is an if-then statement checked at every sign-in: <i>if</i> these users open these apps under these conditions, <i>then</i> grant access with a requirement (MFA, a compliant device) or block.</p><p>"Why was I asked for MFA?" and "why was I blocked?" are both answered by a Conditional Access policy.</p>`, { real: `First line rarely edits policies, but must be able to read them: the sign-in log names the policy that blocked someone, and you need to understand what it wanted.` });
  en('en.nav.monitoring', 'Monitoring & health', `The records Entra keeps: every sign-in, and every change an administrator makes.`);
  en('en.nav.signins', 'Sign-in logs', `<p>One row for every attempt to sign in, successful or not: who, to which app, from which IP address and device, and what each policy decided.</p><p>This is the single most useful troubleshooting screen in Microsoft 365. The user says "it doesn't work"; the log says exactly why, with an error code.</p>`, { real: `Ask the user for the time they tried, filter on their name, and read the failure reason before you change anything. Kept for 30 days with Entra ID P1.`, cmd: `Get-MgAuditLogSignIn -Filter "userPrincipalName eq 'user@domain'" -Top 20` });
  en('en.nav.audit', 'Audit logs', `A record of every change made to the directory: who reset whose password, who added whom to which group, who read a BitLocker key. Everything you do in these portals appears here under your name.`, { real: `"Who changed this?" is answered here. It is also why you never use somebody else's admin account.`, cmd: `Get-MgAuditLogDirectoryAudit -Top 50` });

  // ---- home ----
  en('en.home.tenant', 'Tenant', `<p>Your organization's own private instance of Microsoft 365. Everything — users, mailboxes, devices — lives inside it.</p><p>The <b>Tenant ID</b> is its unique identifier. Support cases, app registrations and sign-in errors all quote it.</p>`);
  en('en.home.risk', 'Risky sign-in detected', `Entra noticed a sign-in that does not fit the user's normal pattern — for example two countries within minutes. Open the sign-in logs and look at the rows for that user.`, { warn: `Treat it as a real compromise until you have shown otherwise. The standard response: reset the password, revoke sessions, require MFA re-registration, then check the mailbox for forwarding rules.` });
  en('en.home.mfa', 'MFA registration', `How many users have at least one multifactor method registered. Anyone who has not is asked to register at their next sign-in — which also means an attacker with their password could register <i>their own</i> phone first.`, { real: `Chase the stragglers. New accounts that sit unused with no MFA are a classic way in.` });

  // ---- users ----
  en('en.u.row', 'A user', `Click to open this user's pages: overview, authentication methods, sign-in logs, devices, groups and roles.`);
  en('en.u.new', 'New user', `Creates an account directly in the cloud. At Brightwave staff are created in Active Directory and synchronized; only cloud-only accounts (contractors, emergency accounts) are created in the cloud — and normally from the Microsoft 365 admin center, which assigns the licence in the same step.`);
  en('en.u.search', 'Search users', `Filters the list as you type, by display name or user principal name.`);
  en('en.u.col.name', 'Display name', `The person's name as shown in the address book and in Teams.`);
  en('en.u.col.upn', 'User principal name (UPN)', `The sign-in name, in the shape of an email address. It is what the user types at the Microsoft sign-in page, and normally matches their email address.`, { real: `When a user "cannot sign in", check they are typing the UPN and not the old-style DOMAIN\\username.` });
  en('en.u.col.type', 'User type', `<b>Member</b> = belongs to your organization. <b>Guest</b> = someone from outside who was invited (for example to a Team) and signs in with their own company's account.`);
  en('en.u.col.sync', 'On-premises sync enabled', `<p><b>Yes</b> = the account is copied from Active Directory, which owns it: name, job details, password and enabled state are changed in AD.</p><p><b>No</b> = cloud-only: the account exists only here and is edited here.</p>`, { real: `The first thing to check before changing anything about a user. Edit a synced user's name in the cloud and the portal refuses.` });
  en('en.u.col.enabled', 'Account enabled', `Whether the account may sign in at all. For a synced user this follows "disabled" in Active Directory (at the next sync); for a cloud-only user it is the "Block sign-in" switch.`, { cmd: `Update-MgUser -UserId user@domain -AccountEnabled:$false` });
  en('en.u.col.mfa', 'MFA status', `<b>Capable</b> = has a working second factor. <b>Must re-register</b> = an admin required new registration. <b>Not registered</b> = has never set MFA up, and will be made to at next sign-in.`);
  en('en.u.tab.overview', 'Overview', `The account's identity facts: sign-in name, object ID, whether it is synced, job details, and when its sessions were last revoked.`);
  en('en.u.tab.auth', 'Authentication methods', `<p>Everything this person can prove their identity with: password, Microsoft Authenticator, phone number, temporary pass.</p><p>This page fixes most MFA tickets: new phone, lost phone, "the app isn't asking me any more", locked out with no method left.</p>`, { warn: `Every action on this page can hand an account to the wrong person. Verify identity first — call back on a known number, or confirm with the manager.` });
  en('en.u.tab.signins', 'Sign-in logs (this user)', `The tenant's sign-in log, already filtered to this one person. Same columns, same details panel.`);
  en('en.u.tab.devices', 'Devices', `The computers and phones registered to this person. Use it to identify exactly which device is lost before you wipe anything in Intune.`);
  en('en.u.tab.groups', 'Groups', `Every group this user belongs to, cloud and synced. Membership of a synced security group is changed in Active Directory.`);
  en('en.u.tab.roles', 'Assigned roles', `The administrator roles this account holds. Most users have none. Roles decide what somebody may change in Microsoft 365 — and whose password they may reset.`);
  en('en.u.edit', 'Edit properties', `Changes job title, department and whether the account is enabled — for cloud-only users. A synced user is edited in Active Directory instead.`);
  en('en.u.resetpw', 'Reset password', `<p>Generates a temporary password the user must change at next sign-in. With <b>password writeback</b> on (as here), resetting a synced user's password in the cloud also changes it in Active Directory.</p><p>Role limits apply: a User Administrator cannot reset a Global Administrator's password.</p>`, { warn: `Give the temporary password by phone or in person. Never email it to the mailbox it unlocks.`, cmd: `Update-MgUser -UserId user@domain -PasswordProfile @{ ForceChangePasswordNextSignIn = $true; Password = '...' }` });
  en('en.u.revoke', 'Revoke sessions', `<p>Invalidates every refresh token the user holds. Outlook, Teams, phones and browsers must all sign in again, with MFA.</p><p>A password reset alone does <b>not</b> throw out somebody who is already signed in. Revoking does.</p>`, { real: `Part of every compromised-account and lost-device response, and of every leaver process.`, warn: `Access tokens already issued live for up to an hour, so "revoked" is fast but not instant.`, cmd: `Revoke-MgUserSignInSession -UserId user@domain` });
  en('en.u.m365', 'Manage licences in Microsoft 365', `Opens this user in the Microsoft 365 admin center, where licences, mailbox settings and roles are assigned.`);
  en('en.u.synced', 'Synchronized from on-premises', `<p>Active Directory is this account's "source of authority". The cloud copy is overwritten at every sync, so the portal will not let you change the synced attributes here.</p><p>Cloud-only things — authentication methods, sessions, licences — <i>are</i> changed here, even for synced users.</p>`, { real: `Knowing which side owns which setting is the core skill of supporting a hybrid environment.` });
  en('en.u.objectid', 'Object ID', `The unique, never-changing identifier of this object in Entra ID. Names and email addresses can change; the object ID cannot. Logs, scripts and Microsoft support all refer to it.`);
  en('en.u.lastsignin', 'Last interactive sign-in', `The last time the person actually typed credentials or approved a prompt. "Never", on an old account, suggests the account is unused.`);
  en('en.u.validfrom', 'Sign-in sessions valid from', `Any session started before this moment is refused. "Revoke sessions" works by moving this date to now.`);

  // ---- a user's authentication methods ----
  en('en.auth.add', 'Add authentication method', `Registers a method on the user's behalf: a phone number, or a <b>Temporary Access Pass</b> — the tool for someone who has no working method left and so cannot sign in to register one.`, { warn: `Adding a method to an account is exactly what an attacker asks a helpdesk to do. Never on the strength of an email or chat message alone.` });
  en('en.auth.rereg', 'Require re-register multifactor authentication', `<p>Makes the user set up MFA again at their next sign-in. The fix for "I have a new phone".</p><p>It does <b>not</b> remove the old registration. If the old phone is lost or stolen, delete that Authenticator entry as well.</p>`, { warn: `The most abused helpdesk action there is: "Hi, it's Emma, I've got a new phone…". Call back on the number in the directory, or get the manager to confirm.`, real: `If the user cannot sign in at all to do the re-registration, follow up with a Temporary Access Pass.` });
  en('en.auth.none', 'No multifactor method', `This account can currently be opened with a password alone — until the user registers a method. Whoever signs in first gets to register.`, { warn: `Do not leave new accounts in this state for days. Get the user to register on day one, ideally while you watch.` });
  en('en.auth.default', 'Default sign-in method', `The method Entra offers first. With <b>system-preferred MFA</b> on, Entra picks the most secure method the user has registered, rather than whatever they happened to choose.`);
  en('en.auth.usable', 'Usable authentication methods', `The methods this person can actually sign in with right now.`);
  en('en.auth.nonusable', 'Non-usable authentication methods', `Methods that are registered but cannot be used at the moment — for example an expired Temporary Access Pass, or a method the tenant policy has since switched off.`);
  en('en.auth.delete', 'Delete a method', `Removes this method from the account. A phone that has been lost, sold or replaced must not stay registered: whoever holds it can still approve sign-ins.`, { cmd: `Remove-MgUserAuthenticationMicrosoftAuthenticatorMethod -UserId user@domain -MicrosoftAuthenticatorAuthenticationMethodId <id>` });
  en('en.auth.m.password', 'Password', `The first factor. For a synced user the password itself lives in Active Directory; the cloud holds a hash of it (password hash sync), so the same password works in both places.`);
  en('en.auth.m.app', 'Microsoft Authenticator', `<p>The app on the user's phone. A sign-in shows a two-digit number on the screen that the user types into the app (<b>number matching</b>) — which stops people approving prompts they did not cause.</p><p>The registration is tied to that one phone. A new phone means registering again.</p>`, { real: `"I got a new phone and restored my backup, but Authenticator doesn't work" — correct, work accounts do not restore. Require re-registration.` });
  en('en.auth.m.phone', 'Phone number', `A mobile number stored against the account. Depending on the tenant policy it can receive codes by text or call. At Brightwave SMS and voice are switched off, so the number is only used for self-service password reset.`, { warn: `Phone numbers can be hijacked (SIM swap) and text codes can be phished, which is why they are the weakest second factor.` });
  en('en.auth.m.tap', 'Temporary Access Pass', `<p>A passcode an administrator issues, valid for a short time. It counts as strong authentication, so it gets a user past MFA long enough to register a new method on a new phone.</p><p>It is shown <b>once</b>, at creation. If you close the dialog, issue another.</p>`, { warn: `Anyone holding the pass <i>is</i> the user for as long as it lasts. Verify identity, keep the lifetime short, prefer one-time use, and never send it to the user's own mailbox.`, cmd: `New-MgUserAuthenticationTemporaryAccessPassMethod -UserId user@domain -BodyParameter @{ lifetimeInMinutes = 60; isUsableOnce = $true }` });
  en('en.auth.tap.life', 'Activation duration', `How long the pass works. Long enough for the user to finish setting up their phone; no longer. An hour is usually plenty.`);
  en('en.auth.tap.once', 'One-time use', `<b>Yes</b> = the pass works for a single sign-in, then dies. <b>No</b> = it can be used repeatedly until it expires — only needed when setting up several devices.`);

  // ---- devices ----
  en('en.dev.row', 'A device', `A computer or phone with an identity in Entra ID. Click for its join type, owner and compliance.`);
  en('en.dev.col.name', 'Name', `The device's name. For Windows PCs it is the computer name from Active Directory.`);
  en('en.dev.col.join', 'Join type', `<p><b>Microsoft Entra hybrid joined</b> — a company PC joined to on-premises Active Directory <i>and</i> registered in the cloud. Brightwave's laptops.</p><p><b>Microsoft Entra joined</b> — a company PC joined only to the cloud, no domain.</p><p><b>Microsoft Entra registered</b> — a personal or mobile device that has a work account added to it.</p>`, { cmd: `dsregcmd /status` });
  en('en.dev.col.owner', 'Owner', `The user who registered or was assigned the device.`);
  en('en.dev.col.mdm', 'MDM', `The mobile device management service that controls the device. Here: Microsoft Intune. Empty means the device is known to Entra but nobody manages it.`);
  en('en.dev.col.compliant', 'Compliant', `Whether Intune says the device meets the company's rules (encrypted, up to date, protected). Entra does not measure this itself — it just stores Intune's verdict so Conditional Access can use it.`, { real: `"Yes" here is what lets a "require compliant device" policy pass.` });
  en('en.dev.intune', 'Manage in Intune', `Entra only knows a device <i>exists</i>. Everything you do to a device — sync, wipe, read its BitLocker key — is done in the Intune admin center.`);
  en('en.dev.missing', 'A PC that is not listed', `A domain-joined PC appears here only if its computer account is inside the OU that Entra Connect synchronizes. A machine left in the default "Computers" container is on the domain but invisible to the cloud.`, { real: `A typical new-laptop mistake: joined to the domain but never moved to the right OU, so it gets no cloud policies and fails "compliant device" rules.` });
  en('en.dev.bitlocker', 'BitLocker keys', `When BitLocker encrypts a company PC, the recovery key is saved to the device's object in the directory. Reading one is logged.`);

  // ---- groups ----
  en('en.g.row', 'A cloud group', `A group created in Microsoft 365. Its members are managed in the cloud.`);
  en('en.g.synced', 'A synchronized group', `A security group that lives in Active Directory and is copied up. You can see its members here but change them only in AD.`);
  en('en.g.col.type', 'Group type', `<b>Security</b> = grants access to things. <b>Microsoft 365</b> = a team workspace with a mailbox, files and a Team. <b>Distribution</b> = just an email address that delivers to its members.`);
  en('en.g.col.membership', 'Membership type', `<b>Assigned</b> = members are added by hand. <b>Dynamic</b> = Entra adds and removes members by rule (for example "department equals Sales").`);
  en('en.g.col.source', 'Source', `<b>Cloud</b> = created and managed here. <b>Windows Server AD</b> = synchronized from on-premises; manage it there.`);

  // ---- Entra Connect ----
  en('en.connect.status', 'Sync status', `Whether synchronization from Active Directory is running, and when it last finished. A delta sync runs every 30 minutes.`, { real: `If "Last sync" is hours old, changes in AD are not reaching Microsoft 365 — escalate to whoever looks after the sync server.`, cmd: `Get-ADSyncScheduler` });
  en('en.connect.signin', 'User sign-in', `<p><b>Password hash sync</b>: a hash of each AD password is copied to the cloud, so users have one password and can still sign in to Microsoft 365 if the office is offline.</p><p><b>Password writeback</b>: a password reset done in the cloud is written back to AD.</p>`);
  en('en.connect.scope', 'Sync scope', `Only the chosen OUs are synchronized. Service accounts and anything outside the company OU stay on-premises only.`, { real: `"The new starter isn't in Microsoft 365" is very often an account created in the wrong OU.` });
  en('en.connect.health', 'Health and errors', `Objects that failed to synchronize, with the reason — most often two accounts claiming the same email address or UPN.`);

  // ---- authentication methods policy ----
  en('en.am.col.method', 'Method', `A way of proving identity that the tenant can allow or forbid.`);
  en('en.am.col.target', 'Target', `Who may use the method: everyone, or only chosen groups.`);
  en('en.am.col.enabled', 'Enabled', `Whether the method may be registered and used at all. Switching one off stops it working for people who already rely on it.`, { warn: `Before disabling a method, check nobody has it as their <i>only</i> method.` });
  en('en.am.fido', 'Passkey (FIDO2)', `A physical security key or a passkey stored on a device. The sign-in is tied to the real website address, so a fake login page cannot steal it. The strongest method, and the direction Microsoft is pushing everyone.`);
  en('en.am.authapp', 'Microsoft Authenticator', `Push notifications with number matching. The standard method at most companies: strong, free, and on a phone people already carry.`);
  en('en.am.sms', 'SMS', `A code by text message. Easy, but the weakest option: codes can be phished and phone numbers hijacked. Off at Brightwave.`);
  en('en.am.tap', 'Temporary Access Pass (policy)', `Must be on for administrators to issue passes. The policy also sets the limits: minimum and maximum lifetime, and whether one-time use is forced.`);
  en('en.am.oath', 'Software OATH tokens', `Six-digit codes that change every 30 seconds, from any authenticator app. Works without a data connection, which helps people in warehouses and on planes.`);
  en('en.am.voice', 'Voice call', `An automated call; the user presses # to approve. Rarely enabled now: weak, and it costs money per call.`);
  en('en.am.email', 'Email OTP', `A one-time code by email. Used for guests and for self-service password reset — not accepted as MFA for your own staff.`);
  en('en.am.cert', 'Certificate-based authentication', `Signing in with a certificate on a smart card or managed device. Common in government and healthcare.`);

  // ---- Conditional Access ----
  en('en.ca.new', 'New policy', `Creates a Conditional Access policy. Needs the Conditional Access Administrator or Security Administrator role.`, { warn: `A badly scoped policy can lock every administrator out of the tenant. New policies start in Report-only and always exclude the emergency account.` });
  en('en.ca.whatif', 'What If', `Simulates a sign-in: choose a user, an app and the conditions, and Entra lists which policies would apply — without anyone signing in.`, { real: `The safe way to answer "will this policy affect the directors?" before turning it on.` });
  en('en.ca.col.name', 'Policy name', `Named so that a stranger can tell what it does. The sign-in log quotes this name when the policy blocks someone.`);
  en('en.ca.col.state', 'State', `<b>On</b> = enforced. <b>Report-only</b> = evaluated and logged, but nobody is blocked or prompted. <b>Off</b> = ignored.`);
  en('en.ca.mfa', 'Require MFA for all users', `The baseline policy: everyone must complete multifactor authentication to reach any Microsoft 365 app. This is what makes a stolen password alone useless.`, { real: `The reason a user who has "never been asked before" suddenly must register: the policy now applies to them.` });
  en('en.ca.legacy', 'Block legacy authentication', `<p>Old protocols — IMAP, POP, SMTP AUTH, ancient Office versions — send just a username and password and <b>cannot do MFA</b>. Attackers use them precisely for that reason, so this policy blocks them outright.</p>`, { real: `Shows up as: "my old mail app on my phone stopped working" or "the scanner can't send email". Error 53003 in the sign-in log. The fix is a modern app, not an exception.` });
  en('en.ca.admin', 'Require compliant device for admins', `Administrators may open the admin portals only from a device Intune reports as compliant. In <b>Report-only</b> it is being tested: the log shows who <i>would</i> have been blocked.`);
  en('en.ca.state.on', 'On', `The policy is enforced at the next sign-in it applies to.`);
  en('en.ca.state.off', 'Off', `The policy is not evaluated at all.`, { warn: `Turning off an MFA or legacy-auth policy "just to get one user working" removes the protection from everyone. Fix the user instead.` });
  en('en.ca.state.report', 'Report-only', `The policy runs silently and writes "Report-only: Success/Failure" into each sign-in's Conditional Access tab. The standard way to test a policy for a week or two before enforcing it.`);
  en('en.ca.assign', 'Assignments', `The "if" half of the policy: which users, which apps, under which conditions.`);
  en('en.ca.users', 'Users', `Who the policy applies to: everyone, chosen groups, or holders of chosen admin roles.`);
  en('en.ca.exclude', 'Exclude', `Who is deliberately left out. Every tenant keeps one or two <b>emergency access ("break glass") accounts</b> excluded from MFA policies, with very long passwords locked in a safe, in case MFA itself fails.`, { warn: `Exclusions are where security quietly leaks away. Each one needs a reason and an owner.` });
  en('en.ca.apps', 'Target resources', `Which apps the policy protects: all of them, or particular ones such as the admin portals.`);
  en('en.ca.conditions', 'Conditions', `Extra tests: device platform, location (IP ranges), client app type (modern or legacy), sign-in risk.`);
  en('en.ca.grant', 'Grant', `The "then" half: block, or allow provided a requirement is met — MFA, a compliant device, a hybrid-joined device, an approved app.`);
  en('en.ca.session', 'Session', `Limits inside a granted session, such as how often the user must sign in again (sign-in frequency).`);

  // ---- sign-in logs ----
  en('en.log.row', 'A successful sign-in', `The user got in. Click for the details: where from, on what device, how MFA was satisfied, and which policies applied.`);
  en('en.log.fail', 'A failed or interrupted sign-in', `<p><b>Failure</b> = access was refused: wrong password, locked or disabled account, or blocked by policy.</p><p><b>Interrupted</b> = the sign-in paused for something the user had to do — approve MFA, register a method — and is not an error if a success follows it.</p><p>Click the row: the <b>Sign-in error code</b> and <b>Failure reason</b> say exactly what happened.</p>`, { real: `Six failures with the same code a few seconds apart are not a person typing. It is a device replaying an old saved password — find it before unlocking the account.` });
  en('en.log.risk', 'A risky sign-in', `Entra flagged this sign-in as unlikely to be the real user. <b>Atypical travel</b> = two locations too far apart for the time between them. <b>Unfamiliar sign-in properties</b> = a device, browser or network this user has never used.`, { warn: `A <i>successful</i> risky sign-in means somebody else has the password and got past MFA (often via a phishing page that relays the prompt). Act now: reset password, revoke sessions, re-register MFA, check mailbox rules.`, real: `Note the time. Everything the attacker did after it — sent mail, inbox rules, files opened — has to be reviewed.` });
  en('en.log.col.date', 'Date', `When the attempt happened. Match it to the time the user says they tried.`);
  en('en.log.col.request', 'Request ID', `The unique ID of this one attempt. The error page the user sees shows the same Request ID and Correlation ID — ask them to read it out and you can find the exact row.`, { real: `Microsoft support asks for these two IDs first.` });
  en('en.log.col.user', 'User', `Who tried to sign in. Type part of the name in the filter box to narrow the list.`);
  en('en.log.col.app', 'Application', `What they were signing in to: Exchange Online for mail, Teams, the Office home page, an admin portal.`);
  en('en.log.col.status', 'Status', `<b>Success</b>, <b>Failure</b> or <b>Interrupted</b>. Filter on Failure to find problems quickly.`);
  en('en.log.col.ip', 'IP address', `The public internet address the sign-in came from. Brightwave's office always shows the same address; home and mobile networks show others.`);
  en('en.log.col.location', 'Location', `City and country worked out from the IP address. Approximate — a VPN or mobile network can place a user far from where they sit — but a different continent is worth a question.`);
  en('en.log.col.ca', 'Conditional Access', `The overall result of the policies: <b>Success</b> = requirements met, <b>Failure</b> = a policy blocked or was not satisfied, <b>Not Applied</b> = no policy covered this sign-in.`);
  en('en.log.f.date', 'Date filter', `How far back to look. Start narrow (24 hours) when the user tells you when it happened.`);
  en('en.log.f.status', 'Status filter', `Show only successes, failures or interrupted sign-ins.`);
  en('en.log.f.user', 'Search the log', `Filters as you type by user, application or IP address. Searching for an IP address shows every account that address tried — how you spot one attacker working through many users.`);
  en('en.log.download', 'Download', `Exports the filtered rows as CSV or JSON, for an incident report or to analyse in Excel.`);
  en('en.log.interactive', 'Interactive sign-ins', `Sign-ins where a person did something: typed a password, approved a prompt.`);
  en('en.log.noninteractive', 'Non-interactive and service sign-ins', `Sign-ins made silently by apps on the user's behalf (Outlook refreshing its token every hour) or by applications themselves. Far more numerous; looked at when tracing what a compromised session did.`);
  en('en.log.basic', 'Basic info', `Who, what, when, and — for a failure — the error code and reason.`);
  en('en.log.location', 'Location', `The IP address and where it maps to, and whether it is one of the company's trusted locations.`);
  en('en.log.device', 'Device info', `What Entra could tell about the device: its ID if registered, browser, operating system, and whether it is managed and compliant.`);
  en('en.log.auth', 'Authentication Details', `Each proof of identity in order: the password step, then the MFA step, with whether each succeeded. "Previously satisfied" means MFA was done earlier in the same session and did not need repeating.`);
  en('en.log.ca', 'Conditional Access (details)', `Every policy that was evaluated for this sign-in and what it decided. When someone is blocked, the policy marked Failure is the one to read.`);
  en('en.log.requirement', 'Authentication requirement', `Whether this sign-in needed one factor or several. "Single-factor" on a successful sign-in means no MFA policy applied — worth knowing why.`);
  en('en.log.errorcode', 'Sign-in error code', `<p>The AADSTS code. The ones first line meets most:</p><p><b>50126</b> wrong username or password · <b>50053</b> account locked · <b>50057</b> account disabled · <b>50055</b> password expired · <b>50074 / 50076</b> MFA required · <b>50072 / 50079</b> must register MFA · <b>53003</b> blocked by Conditional Access · <b>50173</b> session revoked, sign in again · <b>500121</b> MFA denied or timed out.</p>`, { real: `Look the code up at login.microsoftonline.com/error. Quote it in the ticket; it saves the next person twenty minutes.` });
  en('en.log.clientapp', 'Client app', `How the app talked to Entra. <b>Browser</b> and <b>Mobile Apps and Desktop clients</b> are modern and support MFA. <b>IMAP, POP, SMTP, Exchange ActiveSync, Other clients</b> are legacy and do not.`);
  en('en.log.named', 'Trusted named location', `An IP range the company has declared as its own, such as the office. Policies can treat sign-ins from it differently.`);
  en('en.log.deviceid', 'Device ID', `Filled in when the sign-in came from a device registered in Entra ID. <b>Empty</b> means an unknown device — normal for a personal phone, suspicious next to a risky location.`);
  en('en.log.caresult', 'Policy result', `<b>Success</b> = the policy applied and its requirement was met. <b>Failure</b> = it applied and blocked, or the requirement was not met. <b>Not applied</b> = this sign-in was outside the policy's scope. <b>Report-only: …</b> = what would have happened if the policy were on. <b>Disabled</b> = the policy is off.`);

  // ---- audit ----
  en('en.audit.row', 'An audit entry', `One change to the directory. Click for the full detail of what was changed.`);
  en('en.audit.col.category', 'Category', `The kind of change: UserManagement, GroupManagement, Device, Policy.`);
  en('en.audit.col.activity', 'Activity', `What was done, in plain words: "Reset user password", "Add member to group".`);
  en('en.audit.col.actor', 'Initiated by (actor)', `The account that made the change. In this simulator it is always you.`, { real: `Admin actions are attributable. Work as yourself, and never share an admin sign-in.` });

  // ===========================================================================
  // EXCHANGE ADMIN CENTER
  // ===========================================================================
  ex('ex.window', 'Exchange admin center', `<p><b>Exchange Online</b> is the email service of Microsoft 365. This portal, <code>admin.exchange.microsoft.com</code>, manages it in depth: mailboxes, who may open whose, mail flow rules, and tracing where a message went.</p><p>Everyday mailbox tasks also exist in the Microsoft 365 admin center; you come here for delegation detail, message trace and anything about mail in transit.</p>`, { real: `"I never got the email" and "can Omar have access to the accounts mailbox?" are both answered here.`, cmd: `Connect-ExchangeOnline -UserPrincipalName you@domain` });
  ex('ex.search', 'Search', `Finds mailboxes and settings. In the simulator, type a name and press Enter to search the mailbox list.`);
  ex('ex.refresh', 'Refresh', `Reloads the list. Changes to mailboxes can take a minute or two to show.`);

  // ---- menu ----
  ex('ex.nav.home', 'Home', `A dashboard of the email service: service advisories, mailbox counts, and shortcuts to the tools you use most.`);
  ex('ex.nav.recipients', 'Recipients', `Everything that has an email address: mailboxes, groups, rooms and outside contacts.`);
  ex('ex.nav.mailboxes', 'Mailboxes', `<p>User mailboxes (one licensed person each) and shared mailboxes (an address like accounts@ that several people work from).</p><p>Click a mailbox to manage delegation, forwarding, automatic replies, the archive and its size.</p>`, { cmd: `Get-EXOMailbox -ResultSize Unlimited` });
  ex('ex.nav.groups', 'Groups', `Addresses that fan out to several people: Microsoft 365 groups and distribution lists.`);
  ex('ex.nav.resources', 'Resources', `Mailboxes for meeting rooms and equipment. They accept or decline bookings automatically, according to rules you set.`, { real: `"The boardroom declined my meeting" — look at the room's booking rules: maximum length, booking window, who may book.` });
  ex('ex.nav.contacts', 'Contacts', `People outside the organization, listed in the company address book so staff can find them. No mailbox, no sign-in.`);
  ex('ex.nav.mailflow', 'Mail flow', `Everything about messages in transit: tracing them, the rules that act on them, and the routes they take.`);
  ex('ex.nav.trace', 'Message trace', `<p>Follows a message through Exchange Online: received, filtered, delivered, quarantined or failed — with the reason.</p><p>It shows the journey, not the content.</p>`, { real: `The answer to every "where is my email?" ticket. You need at least two of: sender, recipient, rough time.`, cmd: `Get-MessageTraceV2 -SenderAddress a@x.com -RecipientAddress b@domain -StartDate (Get-Date).AddDays(-2) -EndDate (Get-Date)` });
  ex('ex.nav.rules', 'Rules', `Mail flow rules, also called transport rules: conditions and actions applied to every message that passes through the organization. Different from a user's own inbox rules, which only act inside one mailbox.`, { cmd: `Get-TransportRule` });
  ex('ex.nav.domains', 'Accepted domains', `The domains this organization accepts mail for.`);
  ex('ex.nav.connectors', 'Connectors', `Custom routes between Exchange Online and a specific mail server — for example so the office scanner can send email.`);
  ex('ex.nav.protection', 'Protection', `Links to the security side of email. Most of it has moved to the Microsoft Defender portal.`);
  ex('ex.nav.quarantine', 'Quarantine', `<p>Where Microsoft holds messages it believes are dangerous or unwanted, instead of delivering them. An administrator reviews them and either <b>releases</b> or <b>deletes</b> each one.</p><p>Quarantine lives in the <b>Microsoft Defender portal</b> (<code>security.microsoft.com</code>), not in Exchange — the link takes you across.</p>`, { real: `"A customer says they emailed me and I never got it" → message trace says Quarantined → you review it here.`, warn: `Releasing is a decision to put a message in a colleague's inbox with your approval on it. Read the evidence first.`, cmd: `Get-QuarantineMessage -RecipientAddress user@domain` });
  ex('ex.nav.reports', 'Reports', `Counts and trends for mail flow. Good for spotting a pattern (a spike in failures); message trace is for the individual message.`);

  // ---- mailboxes ----
  ex('ex.mbx.row', 'A user mailbox', `One person's mailbox. It exists because that user has a licence that includes Exchange Online.`);
  ex('ex.mbx.shared', 'A shared mailbox', `<p>A mailbox that belongs to a function, not a person: accounts@, info@, hr@. It has no password of its own — people are given access and open it with their own sign-in.</p><p>Free up to 50 GB; no licence needed.</p>`, { real: `Also where leavers' mailboxes end up: converted to shared so the manager keeps access and the licence is freed.` });
  ex('ex.mbx.addshared', 'Add a shared mailbox', `Creates a new shared address. Done from the Microsoft 365 admin center at Brightwave; this portal then manages who can use it.`, { cmd: `New-Mailbox -Shared -Name "Accounts" -PrimarySmtpAddress accounts@domain` });
  ex('ex.mbx.search', 'Search mailboxes', `Filters the list as you type, by name or email address.`);
  ex('ex.mbx.col.name', 'Display name', `The name shown in the address book and on sent mail.`);
  ex('ex.mbx.col.email', 'Email address', `<p>The <b>primary</b> address (shown as SMTP: in capitals) is the one mail is sent <i>from</i>. A mailbox can also have <b>aliases</b> (smtp: in lower case): extra addresses that deliver to the same mailbox.</p>`, { real: `Name change after marriage: add the new address as primary and keep the old one as an alias, so nothing sent to the old address is lost.` });
  ex('ex.mbx.col.type', 'Recipient type', `<b>UserMailbox</b> = a person's licensed mailbox. <b>SharedMailbox</b> = shared, no licence, no direct sign-in.`, { cmd: `Get-EXOMailbox user@domain | Select RecipientTypeDetails` });
  ex('ex.mbx.col.size', 'Mailbox size', `How much of the mailbox's quota is used. 50 GB with Business Premium, 100 GB with E3.`, { real: `"I can't send email" with no other symptoms: check this number.`, cmd: `Get-EXOMailboxStatistics user@domain | Select TotalItemSize, ItemCount` });
  ex('ex.mbx.tab.general', 'General', `The mailbox's addresses, type, licence and whether it is listed in the address book.`);
  ex('ex.mbx.tab.delegation', 'Delegation', `Who else may use this mailbox, and how. There are three separate rights: read it, send <i>as</i> it, send <i>on behalf of</i> it.`, { real: `The most common mailbox ticket there is. Always confirm with the mailbox owner (or the manager, for a shared mailbox) before granting.` });
  ex('ex.mbx.tab.mailbox', 'Mailbox', `Size against quota, the archive, and litigation hold.`);
  ex('ex.mbx.tab.others', 'Others', `Forwarding, automatic replies, converting between regular and shared, message size limits and which mail apps are allowed.`);
  ex('ex.mbx.gal', 'Hide from address list', `Removes the mailbox from the company address book without affecting delivery. Used for leavers and for system mailboxes.`, { cmd: `Set-Mailbox user@domain -HiddenFromAddressListsEnabled $true` });
  ex('ex.mbx.licence', 'Licence', `A user mailbox needs a licence with Exchange Online for as long as it exists. Remove the licence and the mailbox is disconnected and deleted 30 days later.`, { warn: `For a leaver: convert to shared <b>first</b>, then remove the licence. The other way round loses the mailbox.` });
  ex('ex.del.fullaccess', 'Read and manage (Full Access)', `<p>Lets someone open the mailbox and do everything in it — read, file, delete — <b>except</b> send from its address. Outlook adds the mailbox to their folder list automatically, usually within the hour.</p><p>On a shared mailbox, these people <i>are</i> its members.</p>`, { warn: `Full Access to a person's mailbox means reading all their email. It needs the owner's or HR's approval, in writing.`, cmd: `Add-MailboxPermission accounts@domain -User omar@domain -AccessRights FullAccess` });
  ex('ex.del.sendas', 'Send as', `Lets someone send mail that appears to come from this mailbox, with no sign of who really sent it. Right for shared mailboxes ("From: Accounts"); rarely right for a person's mailbox.`, { cmd: `Add-RecipientPermission accounts@domain -Trustee omar@domain -AccessRights SendAs` });
  ex('ex.del.sob', 'Send on behalf', `Lets someone send for this mailbox, openly: the recipient sees "Jack Wilson on behalf of Fatima Noor". The usual choice for an assistant sending for a manager.`, { cmd: `Set-Mailbox fatima@domain -GrantSendOnBehalfTo jack@domain` });
  ex('ex.mbx.full', 'Mailbox almost full', `<p>Mailboxes fill in three stages: a <b>warning</b>, then <b>prohibit send</b> (can receive, cannot send), then <b>prohibit send and receive</b> (incoming mail bounces back to senders).</p>`, { real: `Fixes, in order: empty Deleted Items and Junk, sort by size and remove huge attachments, then enable the archive mailbox.` });
  ex('ex.mbx.quota', 'Quota thresholds', `The sizes at which the warning, the send block and the receive block start.`, { cmd: `Get-Mailbox user@domain | Select IssueWarningQuota, ProhibitSendQuota, ProhibitSendReceiveQuota` });
  ex('ex.mbx.archive', 'Archive mailbox', `A second mailbox attached to the first — the "Online Archive" in Outlook. Old mail is moved there automatically by a retention policy, freeing space in the main mailbox without deleting anything.`, { real: `The standard answer to a full mailbox. Tell the user the first move takes a day or so, and that archived mail is not available offline.`, cmd: `Enable-Mailbox user@domain -Archive` });
  ex('ex.mbx.hold', 'Litigation hold', `Preserves everything in the mailbox, including items the user deletes, for a legal or HR case. Invisible to the user.`, { warn: `Only ever on instruction from HR or legal, and confidential. Never mention a hold to the mailbox owner.`, cmd: `Set-Mailbox user@domain -LitigationHoldEnabled $true` });
  ex('ex.mbx.fwd', 'Email forwarding', `Sends every message that arrives in this mailbox on to another one. Set by an administrator, typically for a leaver or someone on long leave.`, { warn: `Forwarding to an address <b>outside</b> the company is a data leak, and it is the first thing an attacker sets up in a mailbox they have broken into. It is blocked here; unexpected forwarding is a red flag.`, cmd: `Set-Mailbox jack@domain -ForwardingSmtpAddress fatima@domain -DeliverToMailboxAndForward $true` });
  ex('ex.mbx.fwd.keep', 'Keep a copy', `<b>Ticked</b>: the message is delivered here <i>and</i> forwarded. <b>Unticked</b>: it is only forwarded, and this mailbox stays empty.`, { real: `Keep a copy unless told otherwise — when the person returns, their mailbox has their mail in it.` });
  ex('ex.mbx.auto', 'Automatic replies', `The "out of office" message. An administrator sets it when someone is off unexpectedly and cannot do it themselves. Each sender gets it once.`, { cmd: `Set-MailboxAutoReplyConfiguration user@domain -AutoReplyState Enabled -InternalMessage "..." -ExternalMessage "..."` });
  ex('ex.mbx.convert', 'Convert to shared mailbox', `<p>Changes a user mailbox into a shared one, keeping all its contents. A shared mailbox under 50 GB needs no licence.</p><p>This is the standard end of the <b>leaver</b> process: block sign-in → convert to shared → give the manager access → remove the licence.</p>`, { warn: `Order matters. Remove the licence before converting and the mailbox is gone after 30 days.`, cmd: `Set-Mailbox leaver@domain -Type Shared` });
  ex('ex.mbx.msgsize', 'Message size restrictions', `The largest message this mailbox may send and receive, attachments included. Attachments grow by about a third when encoded for email, so a "25 MB" file can exceed a 35 MB limit.`);
  ex('ex.mbx.apps', 'Email apps', `Which ways of connecting are allowed for this mailbox. IMAP and POP are old protocols with no MFA and are off.`, { cmd: `Get-CASMailbox user@domain` });
  ex('ex.grp.col.type', 'Group type', `<b>Distribution list</b> = an address that delivers a copy to each member. <b>Microsoft 365</b> = the same, plus a shared mailbox, files and a Team.`);
  ex('ex.grp.dl', 'A distribution list', `Mail sent to this address is expanded and delivered to every member. Nothing is stored in a central place.`);
  ex('ex.grp.m365', 'A Microsoft 365 group', `A team workspace. Mail to its address goes to the group mailbox and, if members subscribe, to their inboxes too.`);

  // ---- message trace ----
  ex('ex.trace.form', 'New message trace', `Describe the message you are looking for. The more you fill in, the fewer rows you have to read — but leave a field empty rather than guess.`);
  ex('ex.trace.senders', 'Senders', `Who sent the message. A full address, or part of one — searching for a domain shows everything from that company.`, { real: `For "I didn't get the email from X", search on the sender. If there are no rows at all, the message never reached Microsoft 365: the problem is at the sender's end.` });
  ex('ex.trace.recipients', 'Recipients', `Who it was addressed to. Remember the sender may have mistyped it — search on the sender alone if nothing shows.`);
  ex('ex.trace.range', 'Time range', `How far back to search. The last 10 days return results on screen within seconds; older messages (up to 90 days) are produced as a downloadable report.`, { real: `Times are shown in your time zone, but users remember them vaguely. Search a wider window than they tell you.` });
  ex('ex.trace.status', 'Delivery status', `Limits the search to one outcome. "Failed" and "Quarantined" are the quick way to find what went wrong.`);
  ex('ex.trace.mid', 'Message ID', `The unique identifier in every message's headers, in the form &lt;long-code@server&gt;. If the sender can supply it, you find the exact message with no guessing.`);
  ex('ex.trace.search', 'Search', `Runs the trace. No rows means Exchange Online never saw a matching message in that period.`);
  ex('ex.trace.row', 'A traced message', `One message to one recipient. Click it for the timeline of what happened.`);
  ex('ex.trace.col.date', 'Date', `When Exchange Online received the message.`);
  ex('ex.trace.col.subject', 'Subject', `The subject line. Message trace never shows the body.`);
  ex('ex.trace.s.delivered', 'Delivered', `The message reached the mailbox (or, outbound, was accepted by the other company's server). If the user still cannot see it: check Junk, Focused/Other, inbox rules, and other folders.`, { real: `"Delivered" ends the mail-flow investigation and starts the mailbox one. Inbox rules that move mail to odd folders are the usual culprit.` });
  ex('ex.trace.s.expanded', 'Expanded', `The message was addressed to a group, and Exchange replaced the group with its individual members. Each member has their own delivery row.`);
  ex('ex.trace.s.failed', 'Failed', `<p>The message was not delivered and the sender received a non-delivery report (NDR, "bounce"). The detail shows the SMTP error:</p><p><b>550 5.1.10</b> address does not exist · <b>550 5.1.1</b> unknown mailbox at the other company · <b>552 5.3.4</b> message too large · <b>550 5.7.1</b> not permitted · <b>554 5.2.2</b> mailbox full.</p>`, { real: `Codes starting 5 are permanent: resending without changing something will fail again. Codes starting 4 are temporary.` });
  ex('ex.trace.s.pending', 'Pending', `The message is queued and being retried — usually a temporary problem at one end. Exchange keeps trying for 24 hours.`, { real: `Check Service health before investigating: a known delay explains a whole queue of tickets at once.` });
  ex('ex.trace.s.quarantined', 'Quarantined', `The filters judged the message dangerous and held it. It is not in the mailbox, and the user may not have been told. Review it in Quarantine.`);
  ex('ex.trace.s.filteredasspam', 'Filtered as spam', `Delivered, but to the Junk Email folder. If it was wanted, have the user mark it "Not junk" — that teaches their mailbox to trust the sender.`);
  ex('ex.trace.direction', 'Direction', `<b>Inbound</b> = from outside to us. <b>Outbound</b> = from us to outside. <b>Intra-org</b> = between two of our own mailboxes.`);
  ex('ex.trace.fix', 'How to fix it', `The Coach's reading of this failure: what the error means and what to tell the user. In the real portal the equivalent is the "How to fix it" section of the trace detail.`);
  ex('ex.trace.events', 'Message events', `The message's journey, step by step: <b>Receive</b> → filtering → <b>Deliver</b>, or <b>Fail</b>, <b>Defer</b> (retrying), <b>Quarantine</b>, <b>Expand</b> (a group), <b>Redirect</b> (forwarding).`, { real: `Copy the last event into the ticket. It is the evidence for whatever you tell the user.` });

  // ---- rules, domains, connectors ----
  ex('ex.rule.row', 'A mail flow rule', `Click to read the rule as a sentence: apply this rule if… do the following… except if…`);
  ex('ex.rule.status', 'Rule status', `Whether the rule is acting on mail. A disabled rule is kept but ignored.`, { warn: `These rules touch every message in the company. A change here is a change request, not a quick favour.`, cmd: `Disable-TransportRule "Rule name"` });
  ex('ex.rule.priority', 'Priority', `The order rules are checked in, 0 first. A rule can stop later rules from running, so order changes outcomes.`);
  ex('ex.rule.cond', 'Apply this rule if', `The condition: who the sender or recipient is, where they are, what the message contains or what type it is.`);
  ex('ex.rule.act', 'Do the following', `The action: add a banner, reject with a message, redirect, add a recipient, require encryption.`, { real: `The yellow "this email came from outside" banner users see at the top of messages is a rule like this.` });
  ex('ex.rule.exc', 'Except if', `Cases the rule deliberately skips — for instance a trusted partner whose mail should not carry the warning banner.`);
  ex('ex.dom.type', 'Domain type', `<b>Authoritative</b> = every mailbox for this domain lives here; mail to an address that does not exist is rejected. <b>Internal relay</b> = some mailboxes live elsewhere, so unknown addresses are passed on.`);
  ex('ex.conn.scanner', 'Scan-to-email connector', `Lets the office multifunction printer hand scans to Exchange Online, recognised by the office's fixed IP address rather than a username and password.`, { real: `"Scan to email stopped working" after an internet provider change: the office IP address changed and no longer matches the connector.` });

  // ---- quarantine ----
  ex('ex.q.tab.email', 'Email', `Quarantined email messages.`);
  ex('ex.q.tab.other', 'Files and Teams messages', `Defender also quarantines malicious files in SharePoint/OneDrive and dangerous Teams messages. Empty in this simulator.`);
  ex('ex.q.col.time', 'Time received', `When the message arrived and was held.`);
  ex('ex.q.col.reason', 'Quarantine reason', `Why the filters held it. The reason also decides who may release it: users can usually release their own spam, but only administrators can release phishing and malware.`);
  ex('ex.q.col.status', 'Release status', `<b>Needs review</b> = still held. <b>Released</b> = delivered to the recipients. Users can also <b>request release</b>, which waits for an admin to approve.`);
  ex('ex.q.col.policy', 'Policy type', `Which protection caught it: the anti-spam, anti-phishing or anti-malware policy, or a mail flow rule.`);
  ex('ex.q.r.phish', 'Phish', `The filter suspects the message is trying to trick the recipient — often because the sender's name or domain resembles someone the company deals with. Suspects; not certain. Genuine mail lands here too (a <b>false positive</b>).`, { real: `Check: did SPF, DKIM and DMARC pass? Is the domain one you really do business with? Is it a reply in a conversation your user started? Three yeses usually mean it is safe.` });
  ex('ex.q.r.hiphish', 'High confidence phish', `Microsoft is sure: a known malicious link, a failed sender check, a credential-harvesting page. Users can never release these themselves.`, { warn: `Do not release because a user is insistent. If you are certain it is wrong, submit it to Microsoft for analysis instead.` });
  ex('ex.q.r.malware', 'Malware', `An attachment was detonated in a sandbox and behaved maliciously, or matched known malware. "Scanned document" HTML attachments that open a fake sign-in page are the everyday example.`, { warn: `Never release malware to see what happens, and never download the attachment to your own PC to check it.` });
  ex('ex.q.r.spam', 'Spam', `Unwanted bulk mail: advertising, newsletters nobody signed up to. Annoying rather than dangerous.`);
  ex('ex.q.preview', 'Preview message', `Shows the text safely: no pictures loaded, no working links, attachments listed but not opened. Enough to judge whether it is genuine.`, { real: `Read it the way an attacker hopes you won't: is there urgency, a threat, a link to "sign in"?` });
  ex('ex.q.release', 'Release email', `Delivers the held message to the original recipients' inboxes — all of them, or just the ones you choose.`, { warn: `Once released it looks like any other email, and the user will trust it because IT let it through.`, cmd: `Release-QuarantineMessage -Identity <id> -ReleaseToAll` });
  ex('ex.q.report', 'Report as having no threats', `Sends the message to Microsoft as a false positive. Their analysis improves the filter, and a temporary allow entry stops the same sender being caught again next week.`, { real: `Do this for every genuine false positive, or you will be releasing the same customer's mail every Monday.` });
  ex('ex.q.delete', 'Delete from quarantine', `Removes the message permanently. The right outcome for confirmed phishing and malware. Left alone, quarantined mail deletes itself when it expires.`, { cmd: `Delete-QuarantineMessage -Identity <id>` });
  ex('ex.q.block', 'Block sender', `Adds the sender to the Tenant Allow/Block List, so their future mail is quarantined for everyone.`, { real: `Useful for a persistent nuisance; of limited use against phishing, where the sending address changes every time.` });
  ex('ex.q.urls', 'Links in the message', `The web addresses the message contains, shown "defanged" (hxxp) so they cannot be clicked. A link whose domain merely <i>resembles</i> Microsoft, a bank or a courier is the classic sign of phishing.`);
  ex('ex.q.att', 'Attachments', `What was attached. Be wary of .html, .htm, .iso, .zip and Office files that ask you to "enable content".`);
  ex('ex.q.expires', 'Expires', `When the message is deleted from quarantine for good — 30 days after arrival by default. After that it cannot be released.`);
  ex('ex.q.auth', 'SPF, DKIM, DMARC', `<p>Three checks on whether the sender is who they claim:</p><p><b>SPF</b> — did the message come from a server that domain allows? <b>DKIM</b> — does it carry that domain's valid digital signature? <b>DMARC</b> — do those match the From address the user sees?</p><p>All three passing means the mail really came from that domain. It does not mean the domain is friendly.</p>`, { real: `A "Microsoft" email that fails SPF and DMARC is not from Microsoft.` });
  ex('ex.q.tech', 'Detection technology', `What exactly triggered the verdict: URL reputation, file detonation, impersonation of a user or domain, spoofing, bulk sender.`);

  // ===========================================================================
  // MICROSOFT INTUNE ADMIN CENTER
  // ===========================================================================
  it('it.window', 'Microsoft Intune admin center', `<p><b>Intune</b> manages the company's devices over the internet: laptops, phones and tablets, wherever they are. It pushes settings and apps to them, checks they are healthy, and can lock or erase one that is lost.</p><p>The portal is <code>intune.microsoft.com</code>. Think of it as Group Policy and software deployment for devices that may never visit the office.</p>`, { real: `Service-desk uses: check why a device is "not compliant", sync it, read a BitLocker recovery key, wipe or retire a lost or leaver's device.` });
  it('it.search', 'Search', `Finds devices, policies and settings. In the simulator, type a device or user name and press Enter.`);
  it('it.refresh', 'Refresh', `Reloads the list from the service. It shows what devices last <i>reported</i>; to make a device report now, open it and press Sync.`);
  it('it.export', 'Export', `Downloads the device list as a CSV file — the usual source for an asset audit.`);
  it('it.bulk', 'Bulk device actions', `Sends the same action to many devices at once.`, { warn: `A bulk wipe is the kind of mistake that makes the news. Restricted to senior roles for that reason.` });

  // ---- menu ----
  it('it.nav.home', 'Home', `Service status and headline numbers: how many devices, how many are compliant, any app failures.`);
  it('it.nav.dash', 'Dashboard', `Charts of the fleet's health: compliance, platforms, the reasons devices fail.`);
  it('it.nav.devsec', 'Devices', `The devices themselves, by platform, and the policies that apply to them.`);
  it('it.nav.devices', 'All devices', `Every enrolled device in one list. Click a device for its page, where the remote actions live.`, { cmd: `Get-MgDeviceManagementManagedDevice -All` });
  it('it.nav.windows', 'Windows', `The company's Windows PCs.`);
  it('it.nav.ios', 'iOS/iPadOS', `iPhones and iPads. Managing them depends on the Apple push certificate under Tenant administration.`);
  it('it.nav.android', 'Android', `Android devices. A personal one gets a separate <b>work profile</b>: company apps and data in their own container, which is all Intune can see or erase.`);
  it('it.nav.comp', 'Compliance policies', `<p>The checklist a device must pass to count as healthy: encrypted, minimum OS version, passcode set, antivirus on.</p><p>A compliance policy does not change the device — it only judges it. The verdict is passed to Entra ID, where Conditional Access can block non-compliant devices from company data.</p>`, { real: `"I suddenly can't get to my email on my laptop" may be a compliance failure. Open the device and read which setting failed.` });
  it('it.nav.config', 'Configuration profiles', `Settings Intune <i>applies</i> to devices: Wi-Fi, BitLocker, browser settings, update schedule. The cloud equivalent of Group Policy.`);
  it('it.nav.appsec', 'Apps', `The software Intune deploys.`);
  it('it.nav.apps', 'All apps', `Each app Intune installs, who it is assigned to, and how the installs are going.`);
  it('it.nav.sec', 'Endpoint security', `Disk encryption, antivirus and firewall across the Windows fleet.`);
  it('it.nav.users', 'Users', `The same users as in Entra ID, with the devices each one has.`);
  it('it.nav.tenant', 'Tenant administration', `How the Intune service itself is set up: licences, roles, and the connectors to Apple, Google and Autopilot.`);
  it('it.home.status', 'Status', `Health of the Intune service and its connectors. If a connector fails, a whole platform stops being managed.`);

  // ---- device list ----
  it('it.dev.row', 'A Windows device', `A company PC. Click to open its page.`);
  it('it.dev.mobile', 'A phone or tablet', `A mobile device enrolled in Intune. What you can do to it depends on who owns it — check the Ownership column first.`);
  it('it.dev.search', 'Search devices', `Filters as you type by device name, user or serial number.`);
  it('it.dev.col.name', 'Device name', `The name the device reports. PCs use their computer name; phones get a generated name unless someone renames them.`);
  it('it.dev.col.managedby', 'Managed by', `<b>Intune</b> = managed from the cloud. <b>Co-managed</b> = shared with on-premises Configuration Manager. <b>MDE</b> = known to Defender only.`);
  it('it.dev.col.ownership', 'Ownership', `<p><b>Corporate</b> = the company's device: full management, and it may be wiped.</p><p><b>Personal</b> = the user's own (BYOD): Intune sees only the work side, cannot read personal apps or location, and should only ever be <b>retired</b>, never wiped.</p>`, { warn: `Check this column before every destructive action. Wiping someone's personal phone destroys their photos.` });
  it('it.dev.col.compliance', 'Compliance', `<b>Compliant</b> = passes every compliance setting. <b>Not compliant</b> = fails at least one. <b>In grace period</b> = failing, but still inside the time allowed to fix it. <b>Not evaluated</b> = has not reported yet.`, { real: `Compliance is judged at check-in. Fix the device, then Sync, then look again.` });
  it('it.dev.col.os', 'OS', `The platform: Windows, iOS/iPadOS or Android.`);
  it('it.dev.col.osversion', 'OS version', `The exact build the device reported. For Windows 11 23H2 the last number rises with each monthly update — compare it with the minimum the compliance policy demands.`, { cmd: `winver` });
  it('it.dev.col.checkin', 'Last check-in', `When the device last talked to Intune. Everything else on the row is as of that moment. Devices check in about every 8 hours while switched on and online.`, { real: `A check-in weeks old means the device is off, broken, lost or gone. Policies and wipes cannot reach it until it reconnects.` });
  it('it.dev.col.user', 'Primary user', `The person the device belongs to. Apps and policies aimed at users follow this assignment.`);

  // ---- device page ----
  it('it.tab.overview', 'Overview', `The device's essentials and the history of remote actions sent to it.`);
  it('it.tab.hardware', 'Hardware', `Inventory: serial number, model, storage, encryption, the IDs other systems know it by.`);
  it('it.tab.apps', 'Discovered apps', `The software found on the device at its last inventory. On personal devices only managed apps are listed — the company has no business knowing what else is on someone's own phone.`);
  it('it.tab.compliance', 'Device compliance', `Each compliance policy assigned to this device and the result of every setting in it. The first place to look when a device is "Not compliant".`);
  it('it.tab.config', 'Device configuration', `The configuration profiles sent to this device and whether each applied.`);
  it('it.tab.keys', 'Recovery keys', `<p>The BitLocker recovery key for this PC, saved here when the drive was encrypted.</p><p>BitLocker asks for it when something about the start-up changes: a BIOS update, a new dock, the disk moved to another machine, too many wrong PINs.</p>`, { warn: `The key unlocks the entire disk. Before reading it out: confirm who is asking, and that the Key ID on their screen matches.`, real: `One of the most common calls on a Monday morning after a firmware update.` });
  it('it.dev.mgmtname', 'Management name', `An internal name Intune generates (user_platform_date). It never changes, so it is safe to refer to in tickets even if the device is renamed.`);
  it('it.dev.serial', 'Serial number', `The manufacturer's serial. It is how you match a record here to the physical laptop on the desk, the asset register, and the warranty.`);
  it('it.dev.pending', 'Action pending', `A command has been queued for this device. It is carried out at the next check-in — immediately if the device is online, otherwise when it next connects.`, { warn: `A pending Wipe cannot be recalled once the device picks it up.` });
  it('it.dev.actions', 'Device actions status', `The log of commands sent to this device: what, when, by whom, and whether it has happened yet. <b>Pending</b> = waiting for the device; <b>Complete</b> = done; <b>Failed</b> = the device refused or could not.`);
  it('it.hw.ids', 'Device IDs', `The same device has an <b>Intune Device ID</b> (management) and a <b>Microsoft Entra Device ID</b> (identity). Logs and support quote one or the other.`);
  it('it.hw.tpm', 'TPM', `The security chip that guards the BitLocker key and Windows Hello. Windows 11 requires version 2.0.`);
  it('it.hw.encrypted', 'Encrypted', `Whether the storage is encrypted (BitLocker on Windows). If not, anyone who takes the disk out of a lost laptop can read everything on it.`, { cmd: `manage-bde -status C:` });
  it('it.hw.join', 'Join type', `How the PC is connected to the directory. Hybrid joined = domain-joined and registered in Entra ID.`, { cmd: `dsregcmd /status` });
  it('it.hw.supervised', 'Supervised', `An Apple term for company-owned devices enrolled through Apple Business Manager. Supervision unlocks stronger controls, such as silent app installs.`);
  it('it.hw.jailbroken', 'Jailbroken / rooted', `Whether the phone's built-in protections have been removed. Such a device cannot be trusted with company data and is marked non-compliant.`);

  // ---- compliance ----
  it('it.comp.policy', 'A compliance policy', `A named set of rules for one platform. A device must pass every setting in every policy assigned to it.`);
  it('it.comp.setting', 'A compliance setting', `One rule and how this device did: <b>Compliant</b>, <b>Not compliant</b>, or <b>Not applicable</b>.`);
  it('it.comp.compliant', 'Compliant', `Devices that pass everything.`);
  it('it.comp.noncompliant', 'Not compliant', `<p>The device fails at least one rule. The Device compliance tab names it and what to do. Typical causes: Windows updates not installed (below minimum OS version), BitLocker off, no check-in for 30 days.</p><p>The fix is always made <b>on the device</b>; Intune then needs a Sync to see it.</p>`, { real: `If Conditional Access requires a compliant device, this status is why the user is locked out of email. Fix, Sync, and they are back in — no policy exception needed.` });
  it('it.comp.grace', 'In grace period', `Failing, but inside the number of days the policy allows before the device is treated as non-compliant. Also where "actions for noncompliance" are set: email the user after 3 days, retire after 60.`);
  it('it.comp.notevaluated', 'Not evaluated', `Newly enrolled devices that have not yet reported their compliance.`);
  it('it.config.state', 'Profile state', `<b>Succeeded</b> = the settings are applied. <b>Pending</b> = waiting for the device. <b>Error</b> = the device could not apply them. <b>Conflict</b> = two profiles set the same thing differently.`);

  // ---- recovery keys ----
  it('it.key.id', 'BitLocker Key ID', `Identifies <i>which</i> key the PC is asking for. The recovery screen shows it; the first 8 characters must match this one. A PC with several drives has several keys.`, { real: `Asking the user to read the Key ID proves they are in front of the right machine, and that you are about to give the right key.` });
  it('it.key.show', 'Show Recovery Key', `Reveals the 48-digit recovery password. The user types it at the blue BitLocker screen, in 8 groups of 6.`, { warn: `Revealing a key is recorded in the audit log under your name. Read it out by phone to a verified user; never email or message it.`, cmd: `Get-MgInformationProtectionBitlockerRecoveryKey -BitlockerRecoveryKeyId <id> -Property key` });
  it('it.key.audit', 'Key access is audited', `Every time someone views a recovery key, Entra ID writes an audit entry: who, which device, when. Rotate the key afterwards so the one that was spoken aloud no longer works.`);
  it('it.key.none', 'No recovery key', `Either the drive is not encrypted, or the key was never backed up to the directory. Without a key, a BitLocker-locked drive cannot be opened by anyone — including Microsoft.`);

  // ---- apps, security, tenant ----
  it('it.app.row', 'An app', `Click for the install status on each device.`);
  it('it.app.type', 'App type', `How the app is packaged: Microsoft 365 Apps (built in), a Store app, a Win32 package, or a line-of-business installer (.msi) the company uploaded.`);
  it('it.app.assigned', 'Assignment', `<b>Required</b> = installs itself on the assigned group's devices. <b>Available</b> = offered in the Company Portal for users to install when they want. <b>Uninstall</b> = removed.`);
  it('it.app.status', 'Install status', `Installed, Failed or Pending, per device. Pending normally just means the device has not checked in since the assignment.`);
  it('it.app.failed', 'Installation failed', `The app did not install on at least one device. Open the app for the device and its error code; the usual causes are the device being offline mid-install, a missing prerequisite, or a detection rule that does not recognise a successful install.`, { real: `Sync the device and let it retry before doing anything cleverer. Then collect diagnostics.` });
  it('it.sec.bitlocker', 'Disk encryption', `Which PCs have BitLocker on. An unencrypted laptop is a reportable data breach waiting for someone to leave it on a train.`);
  it('it.sec.av', 'Antivirus', `Microsoft Defender's state on each PC: real-time protection, how fresh its threat definitions are, last scan.`);
  it('it.sec.firewall', 'Firewall', `Whether Windows Firewall is on for domain, private and public networks.`);
  it('it.tenant.mdm', 'MDM authority', `Which service is in charge of managing devices for this tenant. Set once, to Intune.`);
  it('it.tenant.licence', 'Licences', `A user needs an Intune licence (included in Microsoft 365 Business Premium and E3) before their devices can enrol.`, { real: `"Enrolment failed — user not licensed" is fixed in the Microsoft 365 admin center, not here.` });
  it('it.tenant.role', 'Your role', `Intune has its own roles. <b>Help Desk Operator</b> can view devices and send remote actions to one device at a time; it cannot create policies or run bulk actions.`);
  it('it.tenant.connectors', 'Connectors and tokens', `The links between Intune and other companies' services. Each can expire or break, and each takes a platform down with it.`);
  it('it.tenant.apns', 'Apple MDM push certificate', `Lets Intune talk to Apple devices. It expires every year and must be <b>renewed</b>, with the same Apple ID that created it.`, { warn: `If it lapses, or is replaced instead of renewed, every iPhone and iPad drops out of management and has to be enrolled again by hand.` });
  it('it.tenant.autopilot', 'Windows Autopilot', `Registers new PCs with the company before they are even unboxed. The user turns the laptop on, signs in, and it configures itself — no imaging by IT.`);

  // ---- remote device actions ----
  it('it.a.sync', 'Sync', `Asks the device to check in now: fetch new policies and apps, and report its current state. Harmless, and the first thing to try for almost any Intune problem.`, { real: `After fixing a compliance problem on the device, Sync here to update its status instead of waiting up to 8 hours.`, cmd: `Sync-MgDeviceManagementManagedDevice -ManagedDeviceId <id>` });
  it('it.a.restart', 'Restart', `Restarts the device remotely after a short warning to the user.`, { warn: `Unsaved work is lost. Agree it with the user first.` });
  it('it.a.retire', 'Retire', `<p>Removes <b>company</b> data and management — work apps, email profile, Wi-Fi, certificates — and leaves everything personal alone.</p><p>Use for: a leaver's personal phone, or any device that should simply stop being managed.</p>`, { real: `Retire vs Wipe: Retire takes the company off the device; Wipe takes everything off the device.` });
  it('it.a.wipe', 'Wipe', `<p>Factory-resets the device. Everything is erased.</p><p>Use for: a lost or stolen <b>company</b> device, or one about to be handed to someone else.</p>`, { warn: `Irreversible, and it only runs when the device next comes online — a thief who keeps it offline is never wiped (which is what BitLocker is for). Never wipe a personal device.` });
  it('it.wipe.keep', 'Keep enrollment state and user account', `The PC is reset but stays joined and enrolled, and keeps the user's account, so it comes back ready to use. Untick it when the device is going to a different person or leaving the company.`);
  it('it.wipe.power', 'Continue to wipe even if device loses power', `Makes the wipe resume after a power cut, so it cannot be dodged by pulling the plug. The cost: if it fails part-way the PC may not start again without reinstalling Windows.`);
  it('it.a.delete', 'Delete', `Removes the device's record from Intune. It erases nothing by itself. Use it to tidy away devices that no longer exist.`, { warn: `If the data matters, Wipe or Retire first. A deleted record also takes the easy route to its BitLocker key with it.` });
  it('it.a.lock', 'Remote lock', `Locks the screen at once; the passcode is needed to get back in. The instant response to "I've left my phone in a taxi", while you decide about wiping.`);
  it('it.a.passcode', 'Reset passcode', `For a forgotten PIN on a <b>company</b> phone: Android gets a temporary passcode, iOS has the passcode removed so the user sets a new one. Not offered for personal devices.`);
  it('it.a.fresh', 'Fresh Start', `Reinstalls a clean Windows without the manufacturer's bundled software, optionally keeping the user's files. For a PC that is slow and cluttered rather than broken.`);
  it('it.a.autopilot', 'Autopilot Reset', `Returns a PC to a ready-for-business state: the previous user's files, apps and settings are removed, but it stays joined, enrolled and on the Wi-Fi. The way to re-issue a laptop to the next person.`, { real: `Fresh Start = same user, cleaner PC. Autopilot Reset = same company, next user. Wipe = start from nothing.` });
  it('it.a.quick', 'Quick scan', `Runs a Microsoft Defender scan of the places malware usually hides. Takes minutes, barely noticeable to the user.`, { cmd: `Start-MpScan -ScanType QuickScan` });
  it('it.a.full', 'Full scan', `Scans every file on the PC. Hours, and it slows the machine — for when there is real reason to suspect an infection.`, { cmd: `Start-MpScan -ScanType FullScan` });
  it('it.a.rotate', 'Rotate BitLocker keys', `Replaces the recovery key with a new one and saves it to the directory. The old key stops working.`, { real: `Do it after every time a key has been read out to someone.` });
  it('it.a.locate', 'Locate device', `Shows where a lost company device last reported itself. The user is notified, and the lookup is logged.`, { warn: `For lost devices only. Using it to see where a colleague is would be a serious privacy breach.` });
  it('it.a.diag', 'Collect diagnostics', `Has the PC gather its logs and settings into a zip and upload it, without disturbing the user. What you attach when escalating a device problem.`);
})();
