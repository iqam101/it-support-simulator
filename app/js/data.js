// =============================================================================
// data.js — the simulated company ("Brightwave Logistics") and the saved state.
//
// Everything in the simulator reads and writes ONE state object (Sim.state):
//   containers  – the Active Directory tree (domain, OUs, built-in containers)
//   objects     – every user, group and computer
//   cloudGroups – Microsoft 365 groups and distribution lists (cloud only)
//   shared      – shared mailboxes
//   deleted     – deleted cloud users (recoverable for 30 days)
//   game        – XP, hints used, ticket progress
// Because AD, Microsoft 365, the terminal and the tickets all share this state,
// a change made in one tool shows up in the others — just like a real hybrid company.
// =============================================================================
(function () {
  const Sim = window.Sim = {
    COMPANY: 'Brightwave Logistics',
    DOMAIN: 'brightwave.local',     // on-premises AD DNS domain
    NETBIOS: 'BRIGHTWAVE',          // short (pre-Windows 2000) domain name
    MAIL: 'brightwave-sim.com',     // email / Microsoft 365 sign-in domain
    ME: 'u-you',                    // the learner's own account
    MYPC: 'c-it01'
  };

  const KEY = 'itsim.state.v2';
  const DAY = 86400000;
  const ago = d => new Date(Date.now() - d * DAY).toISOString();

  // ---- small helpers used everywhere --------------------------------------
  Sim.h = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  Sim.uid = p => p + '-' + Math.random().toString(36).slice(2, 8);
  Sim.fmtDate = iso => iso ? new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Never';

  // ---- factories for seed objects ------------------------------------------
  function U(id, first, last, sam, parent, title, dept, manager, extra) {
    return Object.assign({
      id, type: 'user', first, last, display: (first + ' ' + last).trim(), sam, parent, title, dept, manager: manager || null,
      office: 'London HQ', phone: '', desc: title,
      enabled: true, locked: false, badPwd: 0,
      mustChange: false, cannotChange: false, pwdNeverExpires: false,
      pwdLastSet: ago(30), lastLogon: ago(1), created: ago(420), expires: null, pwdResets: 0,
      // Microsoft 365 side
      cloudOnly: false, upn: null, licenses: ['bp'], mfa: 'registered', roles: [], aliases: [],
      forwardTo: null, autoReply: '', sessionsRevoked: null
    }, extra || {});
  }
  function G(id, name, parent, desc, members, extra) {
    return Object.assign({ id, type: 'group', name, parent, desc, members: members || [], scope: 'Global', gtype: 'Security' }, extra || {});
  }
  function C(id, name, parent, os, desc, ip, extra) {
    return Object.assign({
      id, type: 'computer', name, parent, os, desc, ip, enabled: true, online: true, user: null,
      lastLogon: ago(0.2), created: ago(300), resetCount: 0, trustBroken: false,
      // "issues" are faults the learner fixes from the terminal
      issues: { dns: false, spooler: false, dhcp: false, gpo: false }
    }, extra || {});
  }

  // ---- licence catalogue -----------------------------------------------------
  Sim.LICENSES = [
    { id: 'bp', name: 'Microsoft 365 Business Premium', total: 17, exchange: true, teams: true, apps: 'Outlook & Exchange mailbox, Teams, Word/Excel/PowerPoint, OneDrive, SharePoint, Intune, Defender' },
    { id: 'e3', name: 'Office 365 E3', total: 5, exchange: true, teams: true, apps: 'Exchange mailbox (100 GB), Teams, Office desktop apps, OneDrive, SharePoint' },
    { id: 'exo1', name: 'Exchange Online (Plan 1)', total: 5, exchange: true, teams: false, apps: 'A 50 GB mailbox only — no Office apps, no Teams' },
    { id: 'pbi', name: 'Power BI Pro', total: 3, exchange: false, teams: false, apps: 'Create and share Power BI reports and dashboards' },
    { id: 'visio', name: 'Visio Plan 2', total: 2, exchange: false, teams: false, apps: 'Visio desktop app for diagrams' }
  ];

  // ---- admin roles -------------------------------------------------------------
  Sim.ROLES = [
    { id: 'Global Administrator', x: 'm.role.global', desc: 'Unlimited access to every setting in Microsoft 365. Keep to 2–4 people.' },
    { id: 'User Administrator', x: 'm.role.user', desc: 'Create and manage users and groups, reset passwords for non-admins, manage licences.' },
    { id: 'Helpdesk Administrator', x: 'm.role.helpdesk', desc: 'Reset passwords and force sign-out for non-admin users, manage service requests.' },
    { id: 'Exchange Administrator', x: 'm.role.exchange', desc: 'Full access to Exchange Online: mailboxes, mail flow, shared mailboxes.' },
    { id: 'Teams Administrator', x: 'm.role.teams', desc: 'Manage Teams settings, policies, meetings and phone system.' },
    { id: 'Security Administrator', x: 'm.role.security', desc: 'Manage security policies, review alerts and risky sign-ins.' },
    { id: 'Billing Administrator', x: 'm.role.billing', desc: 'Buy licences, manage subscriptions and invoices.' },
    { id: 'Global Reader', x: 'm.role.reader', desc: 'Can read everything a Global Admin can, but cannot change anything.' }
  ];

  // ---- other hosts the terminal can reach (DNS records) ------------------
  Sim.HOSTS = {
    'intranet.brightwave.local': '10.10.0.30', 'intranet': '10.10.0.30',
    'brightwave.local': '10.10.0.10',
    'google.com': '142.250.187.206', 'www.google.com': '142.250.187.206',
    'outlook.office365.com': '52.97.133.194', 'login.microsoftonline.com': '20.190.159.2',
    '8.8.8.8': '8.8.8.8', '1.1.1.1': '1.1.1.1', '10.10.20.1': '10.10.20.1', '10.10.0.1': '10.10.0.1'
  };

  // ---- the starting state of the company -------------------------------------
  function seed() {
    const containers = [
      { id: 'root', name: Sim.DOMAIN, kind: 'domain', parent: null },
      { id: 'builtin', name: 'Builtin', kind: 'container', parent: 'root' },
      { id: 'computers', name: 'Computers', kind: 'container', parent: 'root' },
      { id: 'dc', name: 'Domain Controllers', kind: 'ou', parent: 'root', protected: true },
      { id: 'users', name: 'Users', kind: 'container', parent: 'root' },
      { id: 'bw', name: 'Brightwave', kind: 'ou', parent: 'root', protected: true },
      { id: 'bw-staff', name: 'Staff', kind: 'ou', parent: 'bw', protected: true },
      { id: 'bw-sales', name: 'Sales', kind: 'ou', parent: 'bw-staff', protected: true },
      { id: 'bw-finance', name: 'Finance', kind: 'ou', parent: 'bw-staff', protected: true },
      { id: 'bw-hr', name: 'HR', kind: 'ou', parent: 'bw-staff', protected: true },
      { id: 'bw-it', name: 'IT', kind: 'ou', parent: 'bw-staff', protected: true },
      { id: 'bw-ops', name: 'Operations', kind: 'ou', parent: 'bw-staff', protected: true },
      { id: 'bw-groups', name: 'Groups', kind: 'ou', parent: 'bw', protected: true },
      { id: 'bw-ws', name: 'Workstations', kind: 'ou', parent: 'bw', protected: true },
      { id: 'bw-servers', name: 'Servers', kind: 'ou', parent: 'bw', protected: true },
      { id: 'bw-svc', name: 'Service Accounts', kind: 'ou', parent: 'bw', protected: true },
      { id: 'bw-disabled', name: 'Disabled Accounts', kind: 'ou', parent: 'bw', protected: true }
    ];

    const users = [
      // IT
      U('u-priya', 'Priya', 'Nair', 'pnair', 'bw-it', 'IT Manager', 'IT', null, { roles: ['Global Administrator'] }),
      U('u-you', 'Alex', 'Morgan', 'amorgan', 'bw-it', 'IT Support Specialist', 'IT', 'u-priya', { desc: 'IT Support Specialist (this is you)', roles: ['User Administrator'] }),
      // Sales
      U('u-daniel', 'Daniel', 'Okafor', 'dokafor', 'bw-sales', 'Sales Manager', 'Sales'),
      U('u-sophie', 'Sophie', 'Martin', 'smartin', 'bw-sales', 'Sales Executive', 'Sales', 'u-daniel', { pwdLastSet: ago(88) }),
      U('u-liam', 'Liam', 'Chen', 'lchen', 'bw-sales', 'Account Manager', 'Sales', 'u-daniel', { locked: true, badPwd: 5 }),
      U('u-emma', 'Emma', 'Rossi', 'erossi', 'bw-sales', 'Sales Executive', 'Sales', 'u-daniel'),
      // Finance
      U('u-grace', 'Grace', 'Thompson', 'gthompson', 'bw-finance', 'Finance Manager', 'Finance', null, { licenses: ['bp', 'pbi'] }),
      U('u-omar', 'Omar', 'Haddad', 'ohaddad', 'bw-finance', 'Accountant', 'Finance', 'u-grace', { licenses: ['bp', 'pbi'] }),
      U('u-hannah', 'Hannah', 'Lee', 'hlee', 'bw-finance', 'Accounts Assistant', 'Finance', 'u-grace'),
      // HR
      U('u-fatima', 'Fatima', 'Khan', 'fkhan', 'bw-hr', 'HR Manager', 'HR'),
      U('u-jack', 'Jack', 'Wilson', 'jwilson', 'bw-hr', 'HR Advisor', 'HR', 'u-fatima'),
      // Operations
      U('u-carlos', 'Carlos', 'Mendes', 'cmendes', 'bw-ops', 'Operations Manager', 'Operations'),
      U('u-mia', 'Mia', 'Novak', 'mnovak', 'bw-ops', 'Logistics Coordinator', 'Operations', 'u-carlos'),
      U('u-ethan', 'Ethan', 'Brooks', 'ebrooks', 'bw-ops', 'Warehouse Supervisor', 'Operations', 'u-carlos'),
      // Service accounts (used by software, not people)
      U('u-svcbackup', 'svc-backup', '', 'svc-backup', 'bw-svc', 'Service account', 'IT', null, { display: 'svc-backup', desc: 'Runs the nightly backup jobs on BW-FS01', pwdNeverExpires: true, licenses: [], mfa: 'not-registered' }),
      U('u-svcscan', 'svc-scanner', '', 'svc-scanner', 'bw-svc', 'Service account', 'IT', null, { display: 'svc-scanner', desc: 'Lets the office scanners save scans to file shares', pwdNeverExpires: true, licenses: [], mfa: 'not-registered' }),
      // Built-in accounts
      U('u-admin', 'Administrator', '', 'Administrator', 'users', '', '', null, { display: 'Administrator', desc: 'Built-in account for administering the computer/domain', pwdNeverExpires: true, licenses: [], mfa: 'not-registered' }),
      U('u-guest', 'Guest', '', 'Guest', 'users', '', '', null, { display: 'Guest', desc: 'Built-in account for guest access to the computer/domain', enabled: false, licenses: [], lastLogon: null, mfa: 'not-registered' }),
      U('u-krbtgt', 'krbtgt', '', 'krbtgt', 'users', '', '', null, { display: 'krbtgt', desc: 'Key Distribution Center Service Account', enabled: false, licenses: [], lastLogon: null, mfa: 'not-registered' }),
      // Cloud-only accounts (exist only in Microsoft 365, not in Active Directory)
      U('c-nina', 'Nina', 'Patel', 'nina.patel', null, 'Marketing Contractor', 'Marketing', null, { cloudOnly: true, upn: 'nina.patel@' + Sim.MAIL, office: 'Remote' }),
      U('c-ravi', 'Ravi', 'Shah', 'ravi.shah', null, 'Finance Contractor', 'Finance', 'u-grace', { cloudOnly: true, upn: 'ravi.shah@' + Sim.MAIL, licenses: [], office: 'Remote', lastLogon: null, mfa: 'not-registered', created: ago(2) }),
      U('c-bg', 'Break Glass', 'Admin', 'bg-admin', null, 'Emergency access account', 'IT', null, { cloudOnly: true, upn: 'bg-admin@brightwavesim.onmicrosoft.com', licenses: [], roles: ['Global Administrator'], lastLogon: null, desc: 'Emergency access account' })
    ];

    const staff = users.filter(u => u.parent && u.parent.startsWith('bw-') && u.parent !== 'bw-svc').map(u => u.id);
    const inOu = ou => users.filter(u => u.parent === ou).map(u => u.id);

    const groups = [
      G('g-all', 'All Staff', 'bw-groups', 'Every employee. Used for company-wide resources.', staff),
      G('g-sales', 'Sales Team', 'bw-groups', 'Sales department. Grants access to the Sales shared drive.', inOu('bw-sales')),
      G('g-fin', 'Finance Team', 'bw-groups', 'Finance department.', inOu('bw-finance')),
      G('g-hr', 'HR Team', 'bw-groups', 'HR department.', inOu('bw-hr')),
      G('g-it', 'IT Team', 'bw-groups', 'IT department.', inOu('bw-it')),
      G('g-ops', 'Operations Team', 'bw-groups', 'Operations and warehouse staff.', inOu('bw-ops')),
      G('g-finrw', 'Finance-Share-RW', 'bw-groups', 'Read/Write access to \\\\BW-FS01\\Finance', ['u-grace', 'u-omar'], { scope: 'Domain local' }),
      G('g-finro', 'Finance-Share-RO', 'bw-groups', 'Read-only access to \\\\BW-FS01\\Finance', ['u-hannah', 'u-daniel'], { scope: 'Domain local' }),
      G('g-hrconf', 'HR-Confidential-RW', 'bw-groups', 'Read/Write access to \\\\BW-FS01\\HR-Confidential', ['u-fatima', 'u-jack'], { scope: 'Domain local' }),
      G('g-vpn', 'VPN-Users', 'bw-groups', 'Members are allowed to connect to the company VPN.', ['u-priya', 'u-you', 'u-daniel', 'u-grace', 'u-fatima', 'u-carlos', 'u-ethan']),
      G('g-print2', 'Printer-Floor2', 'bw-groups', 'Deploys the Floor 2 printer by Group Policy.', inOu('bw-finance').concat(inOu('bw-hr'))),
      G('g-helpdesk', 'Helpdesk-Operators', 'bw-groups', 'Delegated rights: reset passwords and unlock accounts in the Staff OU.', ['u-you']),
      G('g-da', 'Domain Admins', 'users', 'Designated administrators of the domain', ['u-admin', 'u-priya']),
      G('g-du', 'Domain Users', 'users', 'All domain users (every user is a member automatically)', []),
      G('g-dcomp', 'Domain Computers', 'users', 'All workstations and servers joined to the domain', []),
      G('g-badmins', 'Administrators', 'builtin', 'Administrators have complete and unrestricted access to the computer/domain', ['u-admin'], { scope: 'Builtin local' }),
      G('g-brdp', 'Remote Desktop Users', 'builtin', 'Members in this group are granted the right to logon remotely', [], { scope: 'Builtin local' }),
      G('g-bacct', 'Account Operators', 'builtin', 'Members can administer domain user and group accounts', [], { scope: 'Builtin local' })
    ];

    const pc = (id, n, user, ip, extra) => C(id, n, 'bw-ws', 'Windows 11 Pro', '', ip, Object.assign({ user }, extra || {}));
    const computers = [
      C('c-dc01', 'BW-DC01', 'dc', 'Windows Server 2022 Standard', 'Domain controller, DNS, DHCP (holds FSMO roles)', '10.10.0.10'),
      C('c-dc02', 'BW-DC02', 'dc', 'Windows Server 2022 Standard', 'Second domain controller and DNS (redundancy)', '10.10.0.11'),
      C('c-fs01', 'BW-FS01', 'bw-servers', 'Windows Server 2022 Standard', 'File server: department shares', '10.10.0.20'),
      C('c-print01', 'BW-PRINT01', 'bw-servers', 'Windows Server 2019 Standard', 'Print server', '10.10.0.21'),
      C('c-web01', 'BW-WEB01', 'bw-servers', 'Windows Server 2022 Standard', 'Hosts the intranet site', '10.10.0.30'),
      pc('c-it01', 'BW-IT-01', 'u-you', '10.10.20.50', { desc: 'Your IT support workstation' }),
      pc('c-lt001', 'BW-LT-001', 'u-sophie', '10.10.20.101'),
      pc('c-lt002', 'BW-LT-002', 'u-daniel', '10.10.20.102'),
      pc('c-lt003', 'BW-LT-003', 'u-hannah', '10.10.20.103', { issues: { dns: true, spooler: false, dhcp: false, gpo: false } }),
      pc('c-lt004', 'BW-LT-004', 'u-jack', '10.10.20.104', { issues: { dns: false, spooler: true, dhcp: false, gpo: false } }),
      pc('c-lt005', 'BW-LT-005', 'u-mia', '10.10.20.105', { issues: { dns: false, spooler: false, dhcp: true, gpo: false } }),
      pc('c-lt006', 'BW-LT-006', 'u-omar', '10.10.20.106', { issues: { dns: false, spooler: false, dhcp: false, gpo: true } }),
      pc('c-lt007', 'BW-LT-007', 'u-carlos', '10.10.20.107', { trustBroken: true, lastLogon: ago(45) }),
      pc('c-lt008', 'BW-LT-008', 'u-grace', '10.10.20.108'),
      C('c-lt009', 'BW-LT-009', 'computers', 'Windows 11 Pro', '', '10.10.20.109', { created: ago(1), desc: '' })
    ];
    computers.forEach(c => { if (c.user && !c.desc) { const u = users.find(x => x.id === c.user); c.desc = u.display + ' — Dell Latitude 5440'; } });

    return {
      v: 2,
      containers,
      objects: [].concat(users, groups, computers),
      cloudGroups: [
        { id: 'cg-all', kind: 'm365', name: 'All Company', email: 'allcompany@' + Sim.MAIL, desc: 'Company-wide Team for announcements', members: staff.concat(['c-nina']) },
        { id: 'cg-sales', kind: 'm365', name: 'Sales Hub', email: 'saleshub@' + Sim.MAIL, desc: 'Sales Team workspace (Teams + SharePoint + shared inbox)', members: inOu('bw-sales') },
        { id: 'cg-mgr', kind: 'dl', name: 'All Managers', email: 'managers@' + Sim.MAIL, desc: 'Email distribution list for department managers', members: ['u-priya', 'u-daniel', 'u-grace', 'u-fatima'] }
      ],
      shared: [
        { id: 'sm-accounts', name: 'Accounts', email: 'accounts@' + Sim.MAIL, members: ['u-grace', 'u-hannah'] },
        { id: 'sm-info', name: 'Info', email: 'info@' + Sim.MAIL, members: ['u-sophie'] },
        { id: 'sm-hr', name: 'HR', email: 'hr@' + Sim.MAIL, members: ['u-fatima', 'u-jack'] }
      ],
      deleted: [],
      log: [],
      game: { xp: 0, tickets: {}, active: null }
    };
  }

  // ---- load / save / reset --------------------------------------------------
  Sim.load = function () {
    try {
      const raw = localStorage.getItem(KEY);
      Sim.state = raw ? JSON.parse(raw) : seed();
      if (!Sim.state || Sim.state.v !== 2) Sim.state = seed();
    } catch (e) { Sim.state = seed(); }
  };
  Sim.save = function () { try { localStorage.setItem(KEY, JSON.stringify(Sim.state)); } catch (e) { /* storage full or blocked: keep running in memory */ } };
  Sim.reset = function () { Sim.state = seed(); Sim.save(); };

  // ---- queries ---------------------------------------------------------------
  Sim.obj = id => Sim.state.objects.find(o => o.id === id);
  Sim.container = id => Sim.state.containers.find(c => c.id === id);
  Sim.all = type => Sim.state.objects.filter(o => o.type === type);
  Sim.nameOf = o => !o ? '' : (o.type === 'user' ? o.display : o.name);
  Sim.findUser = name => { const n = String(name || '').toLowerCase().replace(/^brightwave\\/, '').replace(/@.*$/, ''); return Sim.all('user').find(u => u.sam.toLowerCase() === n || u.display.toLowerCase() === n); };
  Sim.findGroup = name => { const n = String(name || '').toLowerCase(); return Sim.all('group').find(g => g.name.toLowerCase() === n); };
  Sim.findComputer = name => { const n = String(name || '').toLowerCase().replace(/\..*$/, ''); return Sim.all('computer').find(c => c.name.toLowerCase() === n); };
  Sim.groupsOf = id => Sim.all('group').filter(g => g.members.includes(id));

  // Is a container inside (or equal to) another one?
  Sim.isUnder = function (id, ancestor) {
    for (let c = Sim.container(id); c; c = Sim.container(c.parent)) if (c.id === ancestor) return true;
    return false;
  };
  // Path like "brightwave.local/Brightwave/Staff/Sales"
  Sim.pathOf = function (id) {
    const parts = [];
    for (let c = Sim.container(id); c; c = Sim.container(c.parent)) parts.unshift(c.name);
    return parts.join('/');
  };
  // Distinguished name like "CN=Sophie Martin,OU=Sales,OU=Staff,OU=Brightwave,DC=brightwave,DC=local"
  Sim.dnOf = function (o) {
    const parts = ['CN=' + Sim.nameOf(o)];
    for (let c = Sim.container(o.parent); c && c.kind !== 'domain'; c = Sim.container(c.parent)) parts.push((c.kind === 'ou' ? 'OU=' : 'CN=') + c.name);
    return parts.concat(Sim.DOMAIN.split('.').map(p => 'DC=' + p)).join(',');
  };

  // Entra Connect only synchronises the "Brightwave" OU (but not service accounts).
  Sim.inSyncScope = u => !!u.parent && Sim.isUnder(u.parent, 'bw') && u.parent !== 'bw-svc';
  Sim.m365Users = () => Sim.all('user').filter(u => u.cloudOnly || Sim.inSyncScope(u));
  Sim.upn = u => u.upn || (u.sam + '@' + Sim.MAIL);
  Sim.hasMailbox = u => u.licenses.some(l => (Sim.LICENSES.find(x => x.id === l) || {}).exchange);
  Sim.licUsed = id => Sim.m365Users().filter(u => u.licenses.includes(id)).length;

  // Brightwave password policy: 8+ characters, 3 of 4 character types, must not contain the logon name.
  Sim.pwOk = function (pw, sam) {
    if (!pw || pw.length < 8) return false;
    const kinds = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter(r => r.test(pw)).length;
    if (kinds < 3) return false;
    if (sam && sam.length > 2 && pw.toLowerCase().includes(sam.toLowerCase())) return false;
    return true;
  };

  // Remove an object everywhere it is referenced (used by delete).
  Sim.purge = function (id) {
    const s = Sim.state;
    s.objects = s.objects.filter(o => o.id !== id);
    s.objects.forEach(o => { if (o.members) o.members = o.members.filter(m => m !== id); if (o.manager === id) o.manager = null; if (o.forwardTo === id) o.forwardTo = null; if (o.user === id) o.user = null; });
    s.cloudGroups.forEach(g => g.members = g.members.filter(m => m !== id));
    s.shared.forEach(g => g.members = g.members.filter(m => m !== id));
  };

  Sim.load();
})();
