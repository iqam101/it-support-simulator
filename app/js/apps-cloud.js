// =============================================================================
// apps-cloud.js — the three specialised cloud portals second-line support lives in.
//
//   Microsoft Entra admin center   identity: MFA methods, Conditional Access, sign-in logs
//   Exchange admin center          email: mailboxes, delegation, message trace, quarantine
//   Microsoft Intune admin center  devices: compliance, wipe / retire, BitLocker recovery keys
//
// They are websites, so each opens in a browser window at its own address. All three
// are drawn by one small "portal" helper (header, menu, page, side panel, message bar)
// so they feel like siblings of the Microsoft 365 admin center, as the real ones do.
//
// They read the SAME company as every other tool (Sim.state): a user you lock in
// Active Directory shows failed sign-ins here, a PC you update in Settings turns
// compliant in Intune after a Sync, a shared mailbox member added here appears in
// Microsoft 365. Their own extra data is kept in Sim.ext('entra' | 'exchange' | 'intune').
// =============================================================================
(function () {
  const S = Sim, h = S.h;
  const MIN = 60000, HOUR = 3600000, DAY = 86400000;
  const now = () => Date.now();

  // ---- small helpers ---------------------------------------------------------
  // Stable "random" values (IDs, sizes) worked out from a name, so they never change between visits.
  const hash = s => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; };
  const hex = (seed, n) => { let out = '', x = hash(seed); while (out.length < n) { x = (Math.imul(x ^ (x >>> 15), 2246822519) + 0x9e3779b9) >>> 0; out += x.toString(16).padStart(8, '0'); } return out.slice(0, n); };
  const guid = seed => { const s = hex(seed, 32); return [s.slice(0, 8), s.slice(8, 12), '4' + s.slice(13, 16), 'a' + s.slice(17, 20), s.slice(20, 32)].join('-'); };
  const when = ms => new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  const ago = ms => { const d = now() - ms; return d < 90000 ? 'Just now' : d < HOUR ? Math.round(d / MIN) + ' minutes ago' : d < DAY ? Math.round(d / HOUR) + ' hours ago' : Math.round(d / DAY) + ' days ago'; };
  const initials = u => (u.display.split(/[\s-]+/).map(p => p[0]).join('').slice(0, 2) || '?').toUpperCase();
  const myUpn = () => S.upn(S.obj(S.ME));

  // A few line icons the portals need on top of the ones in icons.js
  const XI = {
    log: '<path d="M5 3.5h10v13H5z"/><path d="M7.5 7h5M7.5 10h5M7.5 13h3"/>',
    eye: '<path d="M2.5 10c2-3.6 4.5-5.4 7.5-5.4s5.5 1.8 7.5 5.4c-2 3.6-4.5 5.4-7.5 5.4S4.5 13.6 2.5 10z"/><circle cx="10" cy="10" r="2.3"/>',
    pin: '<path d="M10 17.5c-3.2-3.6-4.8-6.3-4.8-8.6a4.8 4.8 0 019.6 0c0 2.3-1.6 5-4.8 8.6z"/><circle cx="10" cy="8.8" r="1.7"/>',
    down: '<path d="M10 3.5v9M6.5 9.5 10 13l3.5-3.5M4 16.5h12"/>',
    app: '<rect x="3.5" y="3.5" width="13" height="13" rx="2.5"/><path d="M7 10h6M10 7v6"/>',
    chart: '<path d="M3.5 16.5h13M6 13.5V9M10 13.5V5M14 13.5v-6"/>',
    flow: '<path d="M3 6.5h10M10.5 4l2.5 2.5L10.5 9M17 13.5H7M9.5 11 7 13.5 9.5 16"/>',
    restart: '<path d="M15.5 6.5A6.3 6.3 0 104.2 12.4"/><path d="M15.8 2.8v3.9h-3.9"/><path d="M10 7v3.4l2 1.6"/>',
    scan: '<path d="M10 2.5 16 5v4.6c0 3.8-2.4 6.6-6 7.9-3.6-1.3-6-4.1-6-7.9V5z"/><path d="M7 10h6"/>',
    wipe: '<path d="M4.5 16.5h11M6.5 13.5 13 4.5l3 2.2-6.5 9"/><path d="M6.5 13.5l3 2.2"/>',
    rule: '<path d="M3.5 5h13M3.5 10h8M3.5 15h5"/><path d="M13.5 13l1.8 1.8 2.7-3.3"/>'
  };
  const fi = (n, size) => XI[n] ? `<svg class="ic" width="${size || 18}" height="${size || 18}" viewBox="0 0 20 20" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${XI[n]}</g></svg>` : S.fi(n, size);

  const st = (kind, icon, text) => `<span class="st ${kind}">${fi(icon, 16)}${text}</span>`;
  const cmd = (act, icon, label, x, attrs) => `<button data-act="${act}" data-x="${x}" ${attrs || ''}>${fi(icon, 16)}<span>${label}</span></button>`;
  // A list of "label: value" facts, the way the portals show an object's essentials. A row is [label, html, coachKey].
  const kv = rows => `<dl class="cp-kv">${rows.map(r => `<div${r[2] ? ` data-x="${r[2]}"` : ''}><dt>${r[0]}</dt><dd>${r[1]}</dd></div>`).join('')}</dl>`;
  const crumbs = (...parts) => `<div class="m3-crumb">${parts.map((p, i) => i < parts.length - 1 ? `<button class="lnk" data-act="page" data-id="${p[1]}">${p[0]}</button><span>›</span>` : `<span>${p}</span>`).join('')}</div>`;
  const tabs = (list, cur, act) => `<div class="m3-tabs">${list.map(t => `<button class="${cur === t[0] ? 'on' : ''}" data-act="${act}" data-id="${t[0]}" data-x="${t[2]}">${t[1]}</button>`).join('')}</div>`;
  // A table. A heading is either text or [text, coachKey].
  const table = (heads, rows, empty, id) => `<table class="m3-table"><thead><tr>${heads.map(c => Array.isArray(c) ? `<th data-x="${c[1]}">${c[0]}</th>` : `<th>${c}</th>`).join('')}</tr></thead><tbody${id ? ` id="${id}"` : ''}>${(Array.isArray(rows) ? rows.join('') : rows) || `<tr class="empty"><td colspan="${heads.length}">${empty || 'No items found.'}</td></tr>`}</tbody></table>`;
  const coin = icon => `<span class="ava sm">${fi(icon, 14)}</span>`;
  const coinU = u => `<span class="ava sm">${h(initials(u))}</span>`;
  const sw = (on, act, id, x) => `<button class="cp-sw ${on ? 'on' : ''}" data-act="${act}" data-id="${id}" data-x="${x}" title="${on ? 'On — click to turn off' : 'Off — click to turn on'}"><i></i></button>`;
  const bars = rows => `<div class="cp-bars">${rows.map(r => `<div${r[3] ? ` data-x="${r[3]}"` : ''}><span>${r[0]}</span><i><b class="${r[2] || ''}" style="width:${Math.max(0, Math.min(100, r[1]))}%"></b></i><em>${r[4] != null ? r[4] : Math.round(r[1]) + '%'}</em></div>`).join('')}</div>`;
  const people = (ids, rm, x) => `<div class="mlist" data-x="${x}">${ids.map(id => { const u = S.obj(id); return u ? `<div class="mrow">${coinU(u)}<span>${h(u.display)}<em>${h(S.upn(u))}</em></span>${rm ? `<button class="x" data-act="drm" data-l="${rm}" data-id="${id}" title="Remove">${fi('close', 12)}</button>` : ''}</div>` : ''; }).join('') || '<div class="muted">Nobody.</div>'}</div>`;

  // ---------------------------------------------------------------------------
  // The portal chrome shared by all three: header, collapsible menu, page, side
  // panel and message bar.   P = { id, name, host, x, ui, nav, meta(), pages, fly(), acts, search(), wire() }
  // ---------------------------------------------------------------------------
  function portal(P) {
    const ui = P.ui, X = P.x;
    const base = {
      page(d) { ui.page = d.id; ui.fly = null; ui.bar = null; S.render(P.id); },
      navsec(d) { ui.closed[d.id] = !ui.closed[d.id]; S.render(P.id); },
      navmin() { ui.navMin = !ui.navMin; S.render(P.id); },
      closebar() { ui.bar = null; S.render(P.id); },
      closefly() { ui.fly = null; S.render(P.id); },
      refresh() { S.render(P.id); }
    };
    const BARICON = { ok: 'success', info: 'info', warn: 'warn', err: 'error' };
    S.views[P.id] = {
      render(root) {
        if (P.guard) P.guard();
        const m = P.meta(), on = P.navOn ? P.navOn() : ui.page;
        const flyHtml = ui.fly ? P.fly() : '', key = ui.fly && flyHtml ? ui.fly.kind + ':' + ui.fly.id : null;
        const nav = P.nav.map((n, i) => n.kids
          ? `<button class="m3-navh" data-act="navsec" data-id="${i}" data-x="${n.x}" title="${h(n.label)}"><i>${fi(n.icon)}</i><span>${h(n.label)}</span><em class="${ui.closed[i] ? '' : 'open'}">${fi('chev', 12)}</em></button>` + (ui.closed[i] || ui.navMin ? '' : n.kids.map(k => `<button class="sub ${on === k.id ? 'on' : ''}" data-act="page" data-id="${k.id}" data-x="${k.x}">${h(k.label)}</button>`).join(''))
          : `<button class="m3-navh ${on === n.id ? 'on' : ''}" data-act="page" data-id="${n.id}" data-x="${n.x}" title="${h(n.label)}"><i>${fi(n.icon)}</i><span>${h(n.label)}</span></button>`).join('');
        const body = `
        <div class="m3 cp cp-${P.id}">
          <div class="m3-top">
            <button class="m3-ib" data-x="m.waffle" title="App launcher">${fi('waffle', 20)}</button><b data-x="${X}.window">${h(P.name)}</b>
            <label class="m3-search" data-x="${X}.search">${fi('search', 16)}<input type="text" class="cp-gs" placeholder="${h(P.hint)}"></label>
            <button class="m3-ib" data-x="m.bell" title="Notifications">${fi('bell', 20)}</button><button class="m3-ib" data-x="m.settings" title="Settings">${fi('gear', 20)}</button><button class="m3-ib" data-x="m.helpbtn" title="Help">${fi('help', 20)}</button>
            <span class="m3-org" data-x="m.org">${h(myUpn())}<br><em>${h(S.COMPANY.toUpperCase())}</em></span><span class="ava sm me" data-x="m.me">AM</span>
          </div>
          <div class="cp-body">
            <nav class="m3-nav ${ui.navMin ? 'min' : ''}" data-scroll="${P.id}nav"><button class="m3-navh" data-act="navmin" data-x="m.nav.menu" title="Collapse or expand the navigation menu"><i>${fi('menu')}</i></button>${nav}</nav>
            <div class="m3-page" data-scroll="${P.id}page">${ui.bar ? `<div class="mbar ${ui.bar.kind}" data-x="m.bar">${fi(BARICON[ui.bar.kind], 16)}<span>${ui.bar.html}</span><button class="x" data-act="closebar" title="Dismiss">${fi('close', 12)}</button></div>` : ''}${P.pages[ui.page]()}</div>
            ${key ? `<aside class="m3-fly cp-fly${ui.fly.wide ? ' cp-wide' : ''}${key !== ui.shown ? ' anim' : ''}" data-scroll="${P.id}fly"><button class="fclose" data-act="closefly" title="Close">${fi('close', 16)}</button>${flyHtml}</aside>` : ''}
          </div>
        </div>`;
        root.innerHTML = S.frame.browser({ tab: m[0] + ' - ' + P.name, host: m[2] || P.host, path: m[1], x: X + '.window', fav: S.app(P.id, 14), body });
        ui.shown = key;     // the side panel only slides in when it is newly opened, not on every redraw
        root.onclick = e => { const a = e.target.closest('[data-act]'); if (!a) return; const f = P.acts[a.dataset.act] || base[a.dataset.act]; if (f) f(a.dataset, e, a); };
        const gs = root.querySelector('.cp-gs');
        if (gs) gs.onkeydown = e => { if (e.key === 'Enter' && gs.value.trim()) P.search(gs.value.trim()); };
        if (P.wire) P.wire(root);
      }
    };
  }
  // Typing in a filter box only redraws the table underneath, so the box keeps the keyboard.
  const live = (root, sel, set, bodySel, rows) => { const i = root.querySelector(sel); if (i) i.oninput = () => { set(i.value); const b = root.querySelector(bodySel); if (b) b.innerHTML = rows(); }; };

  // ===========================================================================
  // 1. MICROSOFT ENTRA ADMIN CENTER — who can sign in, and how
  // ===========================================================================
  const E = { page: 'home', closed: {}, navMin: false, bar: null, fly: null, shown: null, uid: null, utab: 'overview', q: '', lq: '', lst: 'all', lrange: 7, ltab: 'basic' };
  const TENANT = 'f3a1c2d4-58b7-4e09-9c6a-2b7d81e45a10';
  S.extSeed.entra = () => ({
    ca: { 'ca-mfa': 'on', 'ca-legacy': 'on', 'ca-admin': 'report' },                 // Conditional Access policy states: on / off / report
    methods: { fido: false, authapp: true, sms: false, tap: true, oath: true, voice: false, email: true, cert: false },   // tenant-wide authentication methods policy
    phones: { 'u-priya': '+44 7700 900112', 'u-grace': '+44 7700 900145', 'u-daniel': '+44 7700 900178' },              // phone numbers registered as a method
    gone: {},        // userId -> { app: true } once an admin deleted their Authenticator registration
    tap: {}          // userId -> { start, mins, once } an issued Temporary Access Pass (the pass itself is never stored)
  });
  const eBar = (kind, html) => { E.bar = { kind, html }; };

  const ENAV = [
    { id: 'home', label: 'Home', icon: 'home', x: 'en.nav.home' },
    { label: 'Identity', icon: 'person', x: 'en.nav.identity', kids: [{ id: 'users', label: 'Users', x: 'en.nav.users' }, { id: 'groups', label: 'Groups', x: 'en.nav.groups' }, { id: 'devices', label: 'Devices', x: 'en.nav.devices' }, { id: 'connect', label: 'Entra Connect', x: 'en.nav.connect' }] },
    { label: 'Protection', icon: 'shield', x: 'en.nav.protection', kids: [{ id: 'authmethods', label: 'Authentication methods', x: 'en.nav.authmethods' }, { id: 'ca', label: 'Conditional Access', x: 'en.nav.ca' }] },
    { label: 'Monitoring & health', icon: 'heart', x: 'en.nav.monitoring', kids: [{ id: 'signins', label: 'Sign-in logs', x: 'en.nav.signins' }, { id: 'audit', label: 'Audit logs', x: 'en.nav.audit' }] }
  ];
  const EMETA = {
    home: ['Home', '/#home'], users: ['Users', '/#view/Microsoft_AAD_UsersAndTenants/UserManagementMenuBlade/~/AllUsers'], groups: ['Groups', '/#view/Microsoft_AAD_IAM/GroupsManagementMenuBlade/~/AllGroups'],
    devices: ['Devices', '/#view/Microsoft_AAD_Devices/DevicesMenuBlade/~/Devices'], connect: ['Microsoft Entra Connect', '/#view/Microsoft_AAD_Connect_Provisioning/AADConnectMenuBlade/~/ConnectSync'],
    authmethods: ['Authentication methods', '/#view/Microsoft_AAD_IAM/AuthenticationMethodsMenuBlade/~/AdminAuthMethods'], ca: ['Conditional Access', '/#view/Microsoft_AAD_ConditionalAccess/ConditionalAccessBlade/~/Policies'],
    signins: ['Sign-in events', '/#view/Microsoft_AAD_IAM/SignInEventsV3Blade'], audit: ['Audit logs', '/#view/Microsoft_AAD_IAM/AuditLogsBlade']
  };
  // The tenant-wide authentication methods policy: which ways of proving who you are users may register
  const AUTHM = [
    ['fido', 'Passkey (FIDO2)', 'A security key or device passkey. Phishing-resistant: the strongest method.', 'en.am.fido'],
    ['authapp', 'Microsoft Authenticator', 'Push notification with number matching, or a passwordless phone sign-in.', 'en.am.authapp'],
    ['sms', 'SMS', 'A six-digit code sent by text message.', 'en.am.sms'],
    ['tap', 'Temporary Access Pass', 'A time-limited passcode an admin issues so a user can sign in and register a method.', 'en.am.tap'],
    ['oath', 'Software OATH tokens', 'Six-digit codes from any authenticator app.', 'en.am.oath'],
    ['voice', 'Voice call', 'An automated phone call the user answers and presses # to approve.', 'en.am.voice'],
    ['email', 'Email OTP', 'A one-time code by email. Used for guests and password reset, not for MFA.', 'en.am.email'],
    ['cert', 'Certificate-based authentication', 'A certificate on a smart card or device.', 'en.am.cert']
  ];
  const CA = [
    { id: 'ca-mfa', name: 'BW - Require MFA for all users', users: 'All users', excl: 'Break Glass Admin (emergency access account)', apps: 'All resources (formerly "All cloud apps")', cond: 'None', grant: 'Grant access — require multifactor authentication', session: 'Sign-in frequency: 90 days', days: 380 },
    { id: 'ca-legacy', name: 'BW - Block legacy authentication', users: 'All users', excl: 'None', apps: 'All resources', cond: 'Client apps: Exchange ActiveSync clients · Other clients (IMAP, POP, SMTP AUTH, old Office)', grant: 'Block access', session: '—', days: 380 },
    { id: 'ca-admin', name: 'BW - Require compliant device for admins', users: 'Directory roles: Global Administrator, User Administrator, Helpdesk Administrator, Exchange Administrator', excl: 'Break Glass Admin (emergency access account)', apps: 'Microsoft Admin Portals', cond: 'Device platforms: any', grant: 'Grant access — require device to be marked as compliant', session: '—', days: 12 }
  ];
  const CASTATE = { on: 'On', off: 'Off', report: 'Report-only' };
  // Real Microsoft Entra error codes (AADSTS…): [what the log says, what it means for you]
  const ERR = {
    50126: ['Error validating credentials due to invalid username or password.', 'The password was wrong. One or two of these is a typing mistake; a steady stream is a device with an old saved password — or somebody guessing.'],
    50053: ['The account is locked, you\'ve tried to sign in too many times with an incorrect user ID or password.', 'Lockout stopped further attempts. Find what keeps sending the old password before you unlock, or it will simply lock again.'],
    50057: ['The user account is disabled.', 'Sign-in is blocked for this account: disabled in Active Directory, or blocked in Microsoft 365.'],
    50074: ['Strong Authentication is required.', 'The password was right and the MFA prompt was shown, but it was not completed. "Interrupted" followed by a success is normal; on its own it means the user could not approve the prompt.'],
    50072: ['Due to a configuration change made by your administrator, or because you moved to a new location, you must enroll in multifactor authentication to access the tenant.', 'The user has to set up MFA (again) before they can continue. Expected straight after "Require re-register multifactor authentication".'],
    53003: ['Access has been blocked by Conditional Access policies. The access policy does not allow token issuance.', 'A Conditional Access policy said no. The Conditional Access tab shows which policy and why.'],
    50173: ['The provided grant has expired due to it being revoked, a fresh auth token is needed. The user might have changed or reset their password.', 'An existing session was refused because its tokens were revoked. This is the proof that "Revoke sessions" worked.']
  };
  const OFFICE = { ip: '81.2.69.142', city: 'London', state: 'England', cc: 'GB', named: true };
  const LAGOS = { ip: '197.210.54.23', city: 'Lagos', state: 'Lagos', cc: 'NG' }, CROYDON = { ip: '86.14.22.61', city: 'Croydon', state: 'England', cc: 'GB' };
  const SAPPS = ['Office 365 Exchange Online', 'Microsoft Teams', 'OfficeHome', 'Office 365 SharePoint Online', 'Microsoft Edge'];
  const HANDSETS = ['iPhone 15', 'iPhone 14', 'Samsung Galaxy S23', 'iPhone 13', 'Google Pixel 8', 'iPhone 12'];

  // The methods a user can prove their identity with, worked out from the state every tool shares
  function methodsOf(u) {
    const x = S.ext('entra'), g = x.gone[u.id] || {}, out = [];
    if (u.mfa === 'registered' || (u.mfa === 'reregister' && !g.app)) out.push({ k: 'app', name: 'Microsoft Authenticator', detail: HANDSETS[hash(u.id) % HANDSETS.length] + ' · push notification with number matching', icon: 'phone' });
    if (x.phones[u.id]) out.push({ k: 'phone', name: 'Phone number', detail: x.phones[u.id] + ' · mobile', icon: 'phone' });
    const t = x.tap[u.id];
    if (t) { const end = t.start + t.mins * MIN; out.push({ k: 'tap', name: 'Temporary Access Pass', detail: now() > end ? 'Expired ' + when(end) : `Active until ${when(end)} · ${t.once ? 'one-time use' : 'can be used more than once'}`, icon: 'key' }); }
    return out;
  }
  const mfaChip = u => u.mfa === 'registered' ? st('ok', 'success', 'Capable') : u.mfa === 'reregister' ? st('warn', 'refresh', 'Must re-register') : st('warn', 'warn', 'Not registered');

  // The devices Entra knows: PCs in the synced OU (hybrid joined) and enrolled phones (registered)
  function eDevices() {
    const pcs = S.all('computer').filter(c => !S.isServer(c) && S.isUnder(c.parent, 'bw')).map(c => ({ id: c.id, name: c.name, pc: c, os: 'Windows', osv: S.osBuild(c), join: 'Microsoft Entra hybrid joined', owner: c.user, enabled: c.enabled, compliant: iState({ id: c.id, pc: c }) === 'Compliant', act: c.lastLogon ? Date.parse(c.lastLogon) : null, reg: Date.parse(c.created) }));
    const mob = iDevices().filter(d => d.mob).map(d => ({ id: d.id, name: d.name, os: d.plat === 'Android' ? 'Android' : 'iOS', osv: d.osv, join: 'Microsoft Entra registered', owner: d.user, enabled: true, compliant: iState(d) === 'Compliant', act: d.at, reg: d.at - 200 * DAY }));
    return pcs.concat(mob);
  }

  // The sign-in log is rebuilt from the real state of each account, so what you do elsewhere shows up here.
  function devOf(u) {
    const c = S.all('computer').find(x => x.user === u.id);
    return c ? { id: guid('dev' + c.id), name: c.name, os: 'Windows 11', browser: 'Edge 131.0.2903', join: 'Microsoft Entra hybrid joined', compliant: iState({ id: c.id, pc: c }) === 'Compliant', managed: true }
      : { id: '', name: '', os: 'macOS 14', browser: 'Safari 17.4', join: '', compliant: false, managed: false };
  }
  function signins() {
    const x = S.ext('entra'), rows = [], t0 = now();
    const add = (u, k, at, o) => rows.push(Object.assign({ id: u.id + ':' + k, at: Math.min(at, t0), u, app: 'Office 365 Exchange Online', client: 'Browser', status: 'Success', code: 0, ip: OFFICE.ip, loc: OFFICE, dev: devOf(u), mfa: 'Previously satisfied', legacy: false, risk: '' }, o));
    const handset = { id: '', name: '', os: 'iOS 17.5', browser: 'Apple Mail (iOS Accounts)', join: '', compliant: false, managed: false };
    const unknown = { id: '', name: '', os: 'Windows 10', browser: 'Chrome 121.0.0', join: '', compliant: false, managed: false };
    S.m365Users().forEach(u => {
      const n = hash(u.id);
      if (!u.enabled) { if (u.lastLogon) add(u, 'dis', t0 - (6 + n % 20) * MIN, { status: 'Failure', code: 50057, mfa: '' }); return; }
      if (u.locked) {      // a phone that still has the old password saved keeps trying until the account locks
        [11, 10, 9, 8, 7].forEach((m, i) => add(u, 'bad' + i, t0 - m * MIN - i * 7000, { status: 'Failure', code: 50126, client: 'Mobile Apps and Desktop clients', dev: handset, mfa: '' }));
        add(u, 'lock', t0 - 6 * MIN, { status: 'Failure', code: 50053, client: 'Mobile Apps and Desktop clients', dev: handset, mfa: '' });
      }
      if (u.mfa === 'reregister' && x.ca['ca-mfa'] === 'on') {
        add(u, 'mfa1', t0 - 16 * MIN, { status: 'Interrupted', code: 50074, mfa: 'Required — not completed' });
        add(u, 'mfa2', t0 - 15 * MIN, { status: 'Interrupted', code: 50072, mfa: 'Registration required' });
      }
      if (u.lastLogon) {
        add(u, 'ok1', t0 - (25 + n % 300) * MIN, { app: SAPPS[n % SAPPS.length] });
        add(u, 'ok2', t0 - (26 + n % 40) * HOUR, { app: SAPPS[(n >>> 3) % SAPPS.length], mfa: 'Mobile app notification' });
        add(u, 'ok3', t0 - (4 * 24 + n % 30) * HOUR, { app: 'Microsoft Teams' });
      }
    });
    const me = S.obj(S.ME), g = S.obj('u-grace'), hn = S.obj('u-hannah');
    if (me) add(me, 'adm', t0 - 2 * MIN, { app: 'Microsoft Entra admin center', mfa: 'Mobile app notification' });
    // Ticket SEC-1016: London, then Lagos eleven minutes later, on a device nobody has seen before
    if (g && g.enabled) {
      add(g, 'lon', t0 - 52 * MIN, { app: 'OfficeHome', mfa: 'Mobile app notification' });
      add(g, 'lag', t0 - 41 * MIN, { ip: LAGOS.ip, loc: LAGOS, dev: unknown, mfa: 'Previously satisfied', risk: 'High', det: 'Atypical travel · Unfamiliar sign-in properties' });
      if (g.sessionsRevoked) add(g, 'rev', Date.parse(g.sessionsRevoked) + 95000, { status: 'Failure', code: 50173, ip: LAGOS.ip, loc: LAGOS, dev: unknown, mfa: '', risk: 'High', det: 'Atypical travel' });
    }
    // An old mail app using IMAP: allowed or blocked depending on the "Block legacy authentication" policy
    if (hn && hn.enabled) { const blocked = x.ca['ca-legacy'] === 'on'; add(hn, 'imap', t0 - 95 * MIN, { client: 'IMAP4', legacy: true, ip: CROYDON.ip, loc: CROYDON, dev: { id: '', name: '', os: 'Unknown', browser: 'Other client (IMAP)', join: '', compliant: false, managed: false }, status: blocked ? 'Failure' : 'Success', code: blocked ? 53003 : 0, mfa: blocked ? '' : 'Not possible — legacy protocols cannot do MFA' }); }
    return rows.sort((a, b) => b.at - a.at);
  }
  // What each Conditional Access policy decided for one sign-in
  function caFor(r) {
    const x = S.ext('entra');
    return CA.map(p => {
      const state = x.ca[p.id];
      let applies = false, res = 'Success';
      if (p.id === 'ca-mfa') { applies = r.u.id !== 'c-bg' && !r.legacy && (r.status === 'Success' || r.code === 50074 || r.code === 50072); res = r.status === 'Success' ? 'Success' : 'Failure'; }
      if (p.id === 'ca-legacy') { applies = r.legacy; res = 'Failure'; }
      if (p.id === 'ca-admin') { applies = r.u.roles.length > 0 && r.u.id !== 'c-bg' && /admin/i.test(r.app); res = r.dev.compliant ? 'Success' : 'Failure'; }
      return { p, result: state === 'off' ? 'Disabled' : !applies ? 'Not applied' : state === 'report' ? 'Report-only: ' + res : res };
    });
  }
  const caOverall = r => { const l = caFor(r).map(c => c.result); return l.includes('Failure') ? 'Failure' : l.includes('Success') ? 'Success' : 'Not Applied'; };
  const sStat = r => r.status === 'Success' ? st('ok', 'success', 'Success') : r.status === 'Failure' ? `<span class="st bad">${fi('error', 15)}Failure</span>` : st('warn', 'warn', 'Interrupted');
  const locTxt = l => `${l.city}, ${l.state}, ${l.cc}`;
  function logRows(only) {
    const q = E.lq.toLowerCase(), since = now() - E.lrange * DAY;
    return signins().filter(r => (!only || r.u.id === only) && (only || ((!q || (r.u.display + ' ' + S.upn(r.u) + ' ' + r.ip + ' ' + r.app).toLowerCase().includes(q)) && (E.lst === 'all' || r.status === E.lst) && r.at >= since)))
      .map(r => `<tr data-act="fly" data-kind="log" data-id="${r.id}" data-x="${r.risk ? 'en.log.risk' : r.status === 'Success' ? 'en.log.row' : 'en.log.fail'}" class="${E.fly && E.fly.id === r.id ? 'sel' : ''}"><td class="nowrap">${when(r.at)}</td><td class="cp-mono">${guid('req' + r.id).slice(0, 13)}…</td><td>${h(r.u.display)}${r.risk ? ` <span class="chip cp-risk">${r.risk} risk</span>` : ''}</td><td>${h(r.app)}</td><td class="nowrap">${sStat(r)}</td><td class="cp-mono">${r.ip}</td><td>${locTxt(r.loc)}</td><td>${caOverall(r)}</td></tr>`).join('');
  }
  const LOGHEAD = [['Date', 'en.log.col.date'], ['Request ID', 'en.log.col.request'], ['User', 'en.log.col.user'], ['Application', 'en.log.col.app'], ['Status', 'en.log.col.status'], ['IP address', 'en.log.col.ip'], ['Location', 'en.log.col.location'], ['Conditional Access', 'en.log.col.ca']];
  function eUserRows() {
    const q = E.q.toLowerCase();
    return S.m365Users().filter(u => !q || (u.display + ' ' + S.upn(u)).toLowerCase().includes(q)).sort((a, b) => a.display.localeCompare(b.display))
      .map(u => `<tr data-act="user" data-id="${u.id}" data-x="en.u.row"><td>${coinU(u)}<span class="lnk">${h(u.display)}</span></td><td>${h(S.upn(u))}</td><td>Member</td><td>${u.cloudOnly ? 'No' : 'Yes'}</td><td>${u.enabled ? 'Yes' : '<span class="st bad">No</span>'}</td><td class="nowrap">${mfaChip(u)}</td></tr>`).join('');
  }
  const auditCat = t => /BitLocker|device|computer|Intune|wipe|sync/i.test(t) ? 'Device' : /policy|Conditional|method/i.test(t) ? 'Policy' : /group|Added|Removed|mailbox/i.test(t) ? 'GroupManagement' : 'UserManagement';

  const EP = {
    home() {
      const us = S.m365Users(), x = S.ext('entra'), noMfa = us.filter(u => u.enabled && u.licenses.length && u.mfa !== 'registered'), risky = signins().filter(r => r.risk && r.status === 'Success');
      return `<h1>${h(S.COMPANY)}</h1><p class="m3-sub">Overview of your Microsoft Entra tenant — the cloud directory behind every Microsoft 365 sign-in.</p>
        ${risky.length ? `<div class="mbar err" data-x="en.home.risk">${fi('error', 16)}<span><b>Risky sign-in detected</b> — ${h(risky[0].u.display)}: ${h(risky[0].det)} (${locTxt(risky[0].loc)}).</span><button class="lnk" data-act="page" data-id="signins">View sign-in logs</button></div>` : ''}
        <div data-x="en.home.tenant">${kv([['Name', h(S.COMPANY)], ['Tenant ID', `<span class="cp-mono">${TENANT}</span>`], ['Primary domain', h(S.MAIL)], ['License', 'Microsoft Entra ID P1']])}</div>
        <div class="cp-tiles">${[['Users', us.length, 'users', 'en.nav.users'], ['Groups', S.state.cloudGroups.length + S.all('group').filter(g => g.parent === 'bw-groups').length, 'groups', 'en.nav.groups'], ['Devices', eDevices().length, 'devices', 'en.nav.devices'], ['Conditional Access policies', CA.length, 'ca', 'en.nav.ca']].map(t => `<button class="cp-tile" data-act="page" data-id="${t[2]}" data-x="${t[3]}"><b>${t[1]}</b><span>${t[0]}</span></button>`).join('')}</div>
        <div class="m3-cards">
          <div class="m3-card" data-x="en.nav.connect"><h3>Microsoft Entra Connect</h3><p>${st('ok', 'sync', 'Sync status: <b>&nbsp;Enabled</b>')}</p><p class="muted">Last sync: 12 minutes ago · Password hash sync: Enabled</p><div class="m3-card-actions"><button class="lnk" data-act="page" data-id="connect">Go to Entra Connect</button></div></div>
          <div class="m3-card" data-x="en.home.mfa"><h3>MFA registration</h3><p><b>${us.length - noMfa.length}</b> of ${us.length} users can complete MFA</p><p class="muted">${noMfa.length ? 'Still to register: ' + noMfa.map(u => h(u.display)).join(', ') : 'Everyone with a licence is registered.'}</p><div class="m3-card-actions"><button class="lnk" data-act="page" data-id="authmethods">Authentication methods</button></div></div>
          <div class="m3-card" data-x="en.nav.ca"><h3>Conditional Access</h3><p><b>${CA.filter(p => x.ca[p.id] === 'on').length}</b> on · <b>${CA.filter(p => x.ca[p.id] === 'report').length}</b> report-only · <b>${CA.filter(p => x.ca[p.id] === 'off').length}</b> off</p><p class="muted">Policies decide when MFA or a compliant device is demanded.</p><div class="m3-card-actions"><button class="lnk" data-act="page" data-id="ca">View policies</button></div></div>
        </div>`;
    },

    users() {
      return `${crumbs(['Home', 'home'], 'Users')}<h1>Users</h1><p class="m3-sub">All users · ${h(S.COMPANY)}</p>
        <div class="m3-cmd">${cmd('newuser', 'adduser', 'New user', 'en.u.new')}${cmd('refresh', 'refresh', 'Refresh', 'en.refresh')}<span class="grow"></span><label class="m3-in" data-x="en.u.search">${fi('search', 16)}<input type="text" id="enq" placeholder="Search by name or UPN" value="${h(E.q)}"></label></div>
        ${table([['Display name', 'en.u.col.name'], ['User principal name', 'en.u.col.upn'], ['User type', 'en.u.col.type'], ['On-premises sync enabled', 'en.u.col.sync'], ['Account enabled', 'en.u.col.enabled'], ['MFA status', 'en.u.col.mfa']], eUserRows(), 'No users found.', 'enusers')}`;
    },

    // One user's own pages. This is where second line spends most of its time in Entra.
    user() {
      const u = S.obj(E.uid), x = S.ext('entra'), mgr = S.obj(u.manager);
      const T = [['overview', 'Overview', 'en.u.tab.overview'], ['auth', 'Authentication methods', 'en.u.tab.auth'], ['signins', 'Sign-in logs', 'en.u.tab.signins'], ['devices', 'Devices', 'en.u.tab.devices'], ['groups', 'Groups', 'en.u.tab.groups'], ['roles', 'Assigned roles', 'en.u.tab.roles']];
      let body;
      if (E.utab === 'overview') body = `<div class="m3-cmd">${cmd('uedit', 'gear', 'Edit properties', 'en.u.edit')}${cmd('upw', 'key', 'Reset password', 'en.u.resetpw')}${cmd('urevoke', 'signout', 'Revoke sessions', 'en.u.revoke')}${cmd('um365', 'grid', 'Manage licences in Microsoft 365', 'en.u.m365')}</div>
        ${u.cloudOnly ? '' : `<div class="banner" data-x="en.u.synced">${fi('info', 16)}<span>This user is synchronized from your on-premises Active Directory. Its name, job details and "Account enabled" are mastered there. <button class="lnk" data-act="openad">Open in Active Directory</button></span></div>`}
        ${kv([['User principal name', h(S.upn(u)), 'en.u.col.upn'], ['Object ID', `<span class="cp-mono">${guid('oid' + u.id)}</span>`, 'en.u.objectid'], ['User type', 'Member', 'en.u.col.type'], ['Account enabled', u.enabled ? 'Yes' : '<span class="st bad">No</span>', 'en.u.col.enabled'], ['On-premises sync enabled', u.cloudOnly ? 'No' : 'Yes', 'en.u.col.sync'],
          ['On-premises SAM account name', u.cloudOnly ? '—' : h(u.sam), 'en.u.col.sync'], ['Job title', h(u.title || '—')], ['Department', h(u.dept || '—')], ['Manager', mgr ? h(mgr.display) : '—'], ['Created', S.fmtDate(u.created)], ['Last interactive sign-in', S.fmtDate(u.lastLogon), 'en.u.lastsignin'], ['Sign-in sessions valid from', u.sessionsRevoked ? S.fmtDate(u.sessionsRevoked) : S.fmtDate(u.created), 'en.u.validfrom']])}`;
      else if (E.utab === 'auth') {
        const ms = methodsOf(u);
        body = `<div class="m3-cmd">${cmd('addmethod', 'add', 'Add authentication method', 'en.auth.add')}${cmd('upw', 'key', 'Reset password', 'en.u.resetpw')}${cmd('rereg', 'refresh', 'Require re-register multifactor authentication', 'en.auth.rereg')}${cmd('urevoke', 'signout', 'Revoke multifactor authentication sessions', 'en.u.revoke')}</div>
          ${u.mfa === 'reregister' ? `<div class="banner warn" data-x="en.auth.rereg">${fi('warn', 16)}<span>This user must register multifactor authentication again at their next sign-in.${ms.some(m => m.k === 'app') ? ' The old registration below still exists — delete it if that phone is lost or replaced.' : ''}</span></div>` : ''}
          ${u.mfa === 'not-registered' && !ms.length ? `<div class="banner warn" data-x="en.auth.none">${fi('warn', 16)}<span>No usable multifactor method is registered. The user will be asked to register at their next sign-in; issue a Temporary Access Pass if they cannot get that far.</span></div>` : ''}
          <p class="cp-note" data-x="en.auth.default">Default sign-in method: <b>${ms.some(m => m.k === 'app') ? 'Microsoft Authenticator — notification' : 'No default'}</b> · System-preferred multifactor authentication: <b>Enabled</b></p>
          <h3 class="cp-h3" data-x="en.auth.usable">Usable authentication methods</h3>
          ${table([['Authentication method', 'en.auth.usable'], 'Detail', ''], ms.map(m => `<tr data-x="en.auth.m.${m.k}"><td class="nowrap">${coin(m.icon)}<b>${m.name}</b></td><td>${h(m.detail)}</td><td><button class="lnk" data-act="delmethod" data-id="${m.k}" data-x="en.auth.delete">Delete</button></td></tr>`).concat([`<tr data-x="en.auth.m.password"><td class="nowrap">${coin('lock')}<b>Password</b></td><td>Last changed ${u.pwdLastSet ? S.fmtDate(u.pwdLastSet) : '— must be changed at next sign-in'}${u.cloudOnly ? '' : ' · synchronized from Active Directory'}</td><td></td></tr>`]))}
          <h3 class="cp-h3" data-x="en.auth.nonusable">Non-usable authentication methods</h3><p class="muted">No non-usable methods.</p>`;
      }
      else if (E.utab === 'signins') body = `<p class="cp-note" data-x="en.nav.signins">Every attempt by <b>${h(u.display)}</b> to sign in over the last 30 days, newest first. Click a row for the full details.</p>${table(LOGHEAD, logRows(u.id), 'No sign-ins found for this user.')}`;
      else if (E.utab === 'devices') { const ds = eDevices().filter(d => d.owner === u.id); body = table([['Name', 'en.dev.col.name'], 'OS', ['Join type', 'en.dev.col.join'], ['Compliant', 'en.dev.col.compliant'], 'Activity'], ds.map(d => `<tr data-act="fly" data-kind="dev" data-id="${d.id}" data-x="en.dev.row"><td>${coin(d.pc ? 'device' : 'phone')}${h(d.name)}</td><td>${d.os} ${h(d.osv)}</td><td>${d.join}</td><td>${d.compliant ? 'Yes' : '<span class="st bad">No</span>'}</td><td>${d.act ? ago(d.act) : '—'}</td></tr>`), 'No devices are registered to this user.'); }
      else if (E.utab === 'groups') body = table(['Name', ['Group type', 'en.g.col.type'], ['Source', 'en.g.col.source']], S.state.cloudGroups.filter(g => g.members.includes(u.id)).map(g => `<tr data-x="en.g.row"><td>${coin(g.kind === 'm365' ? 'people' : 'mail')}${h(g.name)}</td><td>${g.kind === 'm365' ? 'Microsoft 365' : 'Distribution'}</td><td>Cloud</td></tr>`).concat(S.groupsOf(u.id).map(g => `<tr data-x="en.g.synced"><td>${coin('shield')}${h(g.name)}</td><td>Security</td><td>Windows Server AD</td></tr>`)), 'Not a member of any group.');
      else body = `<p class="cp-note" data-x="en.u.tab.roles">Administrator roles decide what this person may change in Microsoft 365. Roles are assigned in the Microsoft 365 admin center (Users › the user › Manage roles).</p>${table(['Role', 'Description', 'Assignment'], u.roles.map(r => { const R = S.ROLES.find(q => q.id === r); return `<tr data-x="${R ? R.x : 'en.u.tab.roles'}"><td class="nowrap">${coin('shield')}<b>${h(r)}</b></td><td>${h(R ? R.desc : '')}</td><td>Active · Permanent</td></tr>`; }), 'No directory roles assigned — this is an ordinary user.')}`;
      return `${crumbs(['Home', 'home'], ['Users', 'users'], h(u.display))}<div class="cp-head"><span class="ava">${h(initials(u))}</span><div><h1>${h(u.display)}</h1><p class="muted">User · ${h(S.upn(u))} · ${u.cloudOnly ? 'Cloud-only' : 'Synced from on-premises'}</p></div></div>${tabs(T, E.utab, 'utab')}${body}`;
    },

    groups() {
      const rows = S.state.cloudGroups.map(g => `<tr data-act="fly" data-kind="grp" data-id="${g.id}" data-x="en.g.row"><td>${coin(g.kind === 'm365' ? 'people' : 'mail')}<span class="lnk">${h(g.name)}</span></td><td>${g.kind === 'm365' ? 'Microsoft 365' : 'Distribution'}</td><td>Assigned</td><td>Cloud</td><td>${g.members.length}</td></tr>`)
        .concat(S.all('group').filter(g => g.parent === 'bw-groups').map(g => `<tr data-act="fly" data-kind="grp" data-id="${g.id}" data-x="en.g.synced"><td>${coin('shield')}<span class="lnk">${h(g.name)}</span></td><td>Security</td><td>Assigned</td><td>Windows Server AD</td><td>${g.members.length}</td></tr>`));
      return `${crumbs(['Home', 'home'], 'Groups')}<h1>Groups</h1><p class="m3-sub">All groups · ${h(S.COMPANY)}</p><div class="m3-cmd">${cmd('refresh', 'refresh', 'Refresh', 'en.refresh')}</div>
        ${table(['Name', ['Group type', 'en.g.col.type'], ['Membership type', 'en.g.col.membership'], ['Source', 'en.g.col.source'], 'Members'], rows)}`;
    },

    devices() {
      const ds = eDevices(), missing = S.all('computer').filter(c => !S.isServer(c) && !S.isUnder(c.parent, 'bw'));
      return `${crumbs(['Home', 'home'], 'Devices')}<h1>Devices</h1><p class="m3-sub">All devices · ${h(S.COMPANY)}</p>
        <div class="m3-cmd">${cmd('refresh', 'refresh', 'Refresh', 'en.refresh')}${cmd('tointune', 'device', 'Manage devices in Intune', 'en.dev.intune')}</div>
        ${missing.length ? `<div class="banner" data-x="en.dev.missing">${fi('info', 16)}<span><b>${missing.map(c => h(c.name)).join(', ')}</b> ${missing.length > 1 ? 'are' : 'is'} joined to the domain but not listed here: the computer account sits outside the OU that Entra Connect synchronizes.</span></div>` : ''}
        ${table([['Name', 'en.dev.col.name'], 'Enabled', 'OS', 'Version', ['Join type', 'en.dev.col.join'], ['Owner', 'en.dev.col.owner'], ['MDM', 'en.dev.col.mdm'], ['Compliant', 'en.dev.col.compliant'], 'Activity'], ds.map(d => { const o = S.obj(d.owner); return `<tr data-act="fly" data-kind="dev" data-id="${d.id}" data-x="en.dev.row"><td>${coin(d.pc ? 'device' : 'phone')}<span class="lnk">${h(d.name)}</span></td><td>${d.enabled ? 'Yes' : 'No'}</td><td>${d.os}</td><td class="cp-mono">${h(d.osv)}</td><td>${d.join}</td><td>${o ? h(o.display) : 'None'}</td><td>Microsoft Intune</td><td>${d.compliant ? st('ok', 'success', 'Yes') : `<span class="st bad">${fi('error', 15)}No</span>`}</td><td class="nowrap">${d.act ? ago(d.act) : '—'}</td></tr>`; }))}`;
    },

    connect() {
      const all = S.all('user'), inScope = all.filter(u => S.inSyncScope(u)), out = all.filter(u => !u.cloudOnly && !S.inSyncScope(u));
      return `${crumbs(['Home', 'home'], 'Microsoft Entra Connect')}<h1>Microsoft Entra Connect</h1><p class="m3-sub">Connect Sync copies accounts from the on-premises Active Directory (<b>${h(S.DOMAIN)}</b>) to this tenant.</p>
        <div class="m3-cards">
          <div class="m3-card" data-x="en.connect.status"><h3>Provision from Active Directory</h3>${kv([['Sync status', st('ok', 'success', 'Enabled')], ['Last sync', 'Less than 1 hour ago'], ['Sync cycle', 'Every 30 minutes'], ['Sync server', 'BW-DC01 · Entra Connect 2.4.27']])}</div>
          <div class="m3-card" data-x="en.connect.signin"><h3>User sign-in</h3>${kv([['Password hash sync', st('ok', 'success', 'Enabled')], ['Password writeback', st('ok', 'success', 'Enabled')], ['Federation', 'Disabled'], ['Seamless single sign-on', 'Enabled · 1 domain'], ['Pass-through authentication', 'Disabled']])}</div>
          <div class="m3-card" data-x="en.connect.scope"><h3>Sync scope</h3><p><b>${inScope.length}</b> users synchronized from <code>OU=Brightwave</code></p><p class="muted">Excluded: <code>OU=Service Accounts</code> and everything outside OU=Brightwave.</p><p class="muted">Not synchronized: ${out.map(u => h(u.display)).join(', ') || 'none'}.</p></div>
          <div class="m3-card" data-x="en.connect.health"><h3>Health and errors</h3><p>${st('ok', 'success', 'No sync errors')}</p><p class="muted">Export errors (for example two accounts with the same email address) are listed here.</p></div>
        </div>`;
    },

    authmethods() {
      const x = S.ext('entra');
      return `${crumbs(['Home', 'home'], 'Authentication methods')}<h1>Authentication methods | Policies</h1><p class="m3-sub" data-x="en.nav.authmethods">Which ways of proving who they are your users are allowed to register and use. A method that is off here cannot be used by anyone, even if they registered it earlier.</p>
        ${table([['Method', 'en.am.col.method'], 'What it is', ['Target', 'en.am.col.target'], ['Enabled', 'en.am.col.enabled']], AUTHM.map(a => `<tr data-x="${a[3]}"><td class="nowrap"><b>${a[1]}</b></td><td class="muted">${a[2]}</td><td>${x.methods[a[0]] ? (a[0] === 'email' ? 'Guests only' : 'All users') : '—'}</td><td>${sw(x.methods[a[0]], 'am', a[0], a[3])} ${x.methods[a[0]] ? 'Yes' : 'No'}</td></tr>`))}`;
    },

    ca() {
      const x = S.ext('entra');
      return `${crumbs(['Home', 'home'], 'Conditional Access')}<h1>Conditional Access | Policies</h1><p class="m3-sub" data-x="en.nav.ca">If-then rules checked at every sign-in: <i>if</i> this user opens this app under these conditions, <i>then</i> require MFA, require a healthy device, or block.</p>
        <div class="m3-cmd">${cmd('canew', 'add', 'New policy', 'en.ca.new')}${cmd('whatif', 'help', 'What If', 'en.ca.whatif')}${cmd('refresh', 'refresh', 'Refresh', 'en.refresh')}</div>
        ${table([['Policy name', 'en.ca.col.name'], ['State', 'en.ca.col.state'], 'Created', 'Modified'], CA.map(p => `<tr data-act="fly" data-kind="ca" data-id="${p.id}" data-x="en.ca.${p.id.slice(3)}" class="${E.fly && E.fly.id === p.id ? 'sel' : ''}"><td>${coin('shield')}<span class="lnk">${h(p.name)}</span></td><td class="nowrap">${x.ca[p.id] === 'on' ? st('ok', 'success', 'On') : x.ca[p.id] === 'report' ? st('', 'eye', 'Report-only') : st('warn', 'block', 'Off')}</td><td>${S.fmtDate(new Date(now() - p.days * DAY).toISOString())}</td><td>${S.fmtDate(new Date(now() - Math.min(p.days, 9) * DAY).toISOString())}</td></tr>`))}`;
    },

    signins() {
      return `${crumbs(['Home', 'home'], 'Sign-in logs')}<h1>Sign-in events</h1><p class="m3-sub" data-x="en.nav.signins">Every attempt to sign in to Microsoft 365 — successful or not — with where it came from, on what device, and which policies were applied.</p>
        <div class="m3-cmd">${cmd('refresh', 'refresh', 'Refresh', 'en.refresh')}${cmd('logdl', 'down', 'Download', 'en.log.download')}<span class="grow"></span>
          <label class="m3-in" data-x="en.log.f.date">${fi('filter', 16)}<select id="enrange">${[[1, 'Last 24 hours'], [7, 'Last 7 days'], [30, 'Last 1 month']].map(o => `<option value="${o[0]}" ${E.lrange === o[0] ? 'selected' : ''}>Date: ${o[1]}</option>`).join('')}</select></label>
          <label class="m3-in" data-x="en.log.f.status"><select id="enlst">${['all', 'Success', 'Failure', 'Interrupted'].map(o => `<option value="${o}" ${E.lst === o ? 'selected' : ''}>Status: ${o === 'all' ? 'All' : o}</option>`).join('')}</select></label>
          <label class="m3-in" data-x="en.log.f.user">${fi('search', 16)}<input type="text" id="enlq" placeholder="User, application or IP address" value="${h(E.lq)}"></label></div>
        <div class="m3-tabs"><button class="on" data-x="en.log.interactive">User sign-ins (interactive)</button><button data-x="en.log.noninteractive">User sign-ins (non-interactive)</button><button data-x="en.log.noninteractive">Service principal sign-ins</button></div>
        ${table(LOGHEAD, logRows(), 'No sign-ins match these filters.', 'enlogs')}`;
    },

    audit() {
      const log = S.state.log;
      return `${crumbs(['Home', 'home'], 'Audit logs')}<h1>Audit logs</h1><p class="m3-sub" data-x="en.nav.audit">Who changed what, and when. Sign-in logs record people <i>using</i> their accounts; audit logs record administrators <i>changing</i> things.</p>
        <div class="m3-cmd">${cmd('refresh', 'refresh', 'Refresh', 'en.refresh')}</div>
        ${table(['Date', 'Service', ['Category', 'en.audit.col.category'], ['Activity', 'en.audit.col.activity'], 'Status', ['Initiated by (actor)', 'en.audit.col.actor']], log.map((e, i) => `<tr data-act="fly" data-kind="audit" data-id="${i}" data-x="en.audit.row"><td class="nowrap">${when(e.at)}</td><td>Core Directory</td><td>${auditCat(e.t)}</td><td>${h(e.t)}</td><td>${st('ok', 'success', 'Success')}</td><td>${h(myUpn())}</td></tr>`), 'Nothing has been changed yet. Reset a password or change a group somewhere, then come back.')}`;
    }
  };

  // ---- Entra side panels -------------------------------------------------------
  function eFly() {
    const f = E.fly, x = S.ext('entra'), yn = v => v ? 'Yes' : 'No';
    if (f.kind === 'log') {
      const r = signins().find(q => q.id === f.id);
      if (!r) return '';
      const T = [['basic', 'Basic info', 'en.log.basic'], ['loc', 'Location', 'en.log.location'], ['dev', 'Device info', 'en.log.device'], ['auth', 'Authentication Details', 'en.log.auth'], ['ca', 'Conditional Access', 'en.log.ca']], e = ERR[r.code];
      let body;
      if (E.ltab === 'basic') body = (r.risk ? `<div class="banner warn" data-x="en.log.risk">${fi('warn', 16)}<span><b>Risk level: ${r.risk}.</b> Detections: ${h(r.det)}. The same account signed in from London minutes earlier — nobody travels that fast.</span></div>` : '') +
        kv([['Date', when(r.at), 'en.log.col.date'], ['Request ID', `<span class="cp-mono">${guid('req' + r.id)}</span>`, 'en.log.col.request'], ['Correlation ID', `<span class="cp-mono">${guid('cor' + r.id)}</span>`, 'en.log.col.request'], ['Authentication requirement', r.legacy ? 'Single-factor authentication' : 'Multifactor authentication', 'en.log.requirement'], ['Status', sStat(r), 'en.log.col.status'],
          ['Sign-in error code', r.code || '0', 'en.log.errorcode'], ['Failure reason', e ? h(e[0]) : 'Other.', 'en.log.errorcode'], ['Additional details', e ? h(e[1]) : r.mfa === 'Previously satisfied' ? 'MFA requirement satisfied by claim in the token' : r.legacy ? 'Legacy protocol: no MFA is possible' : 'MFA completed in Microsoft Entra', 'en.log.errorcode'],
          ['User', `<button class="lnk" data-act="user" data-id="${r.u.id}">${h(r.u.display)}</button>`, 'en.log.col.user'], ['Username', h(S.upn(r.u))], ['User ID', `<span class="cp-mono">${guid('oid' + r.u.id)}</span>`, 'en.u.objectid'], ['Application', h(r.app), 'en.log.col.app'], ['Client app', h(r.client), 'en.log.clientapp'], ['Token issuer type', 'Microsoft Entra ID']]);
      else if (E.ltab === 'loc') body = kv([['IP address', `<span class="cp-mono">${r.ip}</span>`, 'en.log.col.ip'], ['Location', locTxt(r.loc), 'en.log.col.location'], ['Trusted named location', r.loc.named ? 'Yes — "Brightwave London HQ"' : 'No', 'en.log.named'], ['Autonomous system', r.loc.cc === 'NG' ? 'AS29465 · mobile network operator' : r.loc.named ? 'AS5089 · business broadband' : 'AS5607 · home broadband']]);
      else if (E.ltab === 'dev') body = kv([['Device ID', r.dev.id ? `<span class="cp-mono">${r.dev.id}</span>` : '<span class="muted">(empty — not a known device)</span>', 'en.log.deviceid'], ['Device name', h(r.dev.name) || '—'], ['Browser', h(r.dev.browser)], ['Operating System', h(r.dev.os)], ['Compliant', yn(r.dev.compliant), 'en.dev.col.compliant'], ['Managed', yn(r.dev.managed), 'en.dev.col.mdm'], ['Join Type', r.dev.join || '—', 'en.dev.col.join']]);
      else if (E.ltab === 'auth') {
        const pwOk = r.code !== 50126 && r.code !== 50053, steps = [];
        if (r.code === 50173) steps.push(['Refresh token', 'Session token', false, 'The token was revoked by an administrator']);
        else if (r.code === 50057) steps.push(['Password', r.u.cloudOnly ? 'Password in the cloud' : 'Password Hash Sync', false, 'The account is disabled']);
        else {
          steps.push(['Password', r.u.cloudOnly ? 'Password in the cloud' : 'Password Hash Sync', pwOk, pwOk ? 'Correct password' : r.code === 50053 ? 'The account is locked' : 'Invalid username or password']);
          if (r.status === 'Success' && !r.legacy) steps.push(/notification/.test(r.mfa) ? ['Mobile app notification', 'Microsoft Authenticator — number matching', true, 'MFA successfully completed'] : ['Previously satisfied', 'MFA claim in the token', true, 'MFA requirement satisfied by claim in the token']);
          if (r.code === 50074) steps.push(['Mobile app notification', 'Microsoft Authenticator', false, 'MFA required but not completed: the prompt was never approved']);
          if (r.code === 50072) steps.push(['—', '—', false, 'The user must register an authentication method first']);
        }
        body = `<p class="cp-note" data-x="en.log.auth">Each step of proving identity, in order.</p>${table(['Authentication method', 'Method detail', 'Succeeded', 'Result detail'], steps.map(s => `<tr><td>${s[0]}</td><td>${s[1]}</td><td>${s[2] ? st('ok', 'success', 'true') : `<span class="st bad">${fi('error', 15)}false</span>`}</td><td>${s[3]}</td></tr>`))}`;
      }
      else body = `<p class="cp-note" data-x="en.log.ca">The policies evaluated for this sign-in, and what each decided.</p>${table([['Policy name', 'en.ca.col.name'], 'Grant controls', ['Result', 'en.log.caresult']], caFor(r).map(c => `<tr data-x="en.log.caresult"><td>${h(c.p.name)}</td><td>${h(c.p.grant)}</td><td class="nowrap">${/Failure/.test(c.result) ? `<span class="st bad">${fi('error', 15)}${c.result}</span>` : /Success/.test(c.result) ? st('ok', 'success', c.result) : `<span class="muted">${c.result}</span>`}</td></tr>`))}`;
      return `<h2 class="cp-fh">Activity Details: Sign-ins</h2>${tabs(T, E.ltab, 'ltab')}${body}`;
    }
    if (f.kind === 'ca') {
      const p = CA.find(q => q.id === f.id), state = x.ca[p.id];
      return `<div class="fhead"><span class="ava">${fi('shield', 22)}</span><div><h2>${h(p.name)}</h2><p>Conditional Access policy</p></div></div>
        <div class="fsec" data-x="en.ca.assign"><h4>Assignments</h4>${kv([['Users', h(p.users), 'en.ca.users'], ['Exclude', h(p.excl), 'en.ca.exclude'], ['Target resources', h(p.apps), 'en.ca.apps'], ['Conditions', h(p.cond), 'en.ca.conditions']])}</div>
        <div class="fsec" data-x="en.ca.grant"><h4>Access controls</h4>${kv([['Grant', h(p.grant), 'en.ca.grant'], ['Session', h(p.session), 'en.ca.session']])}</div>
        <div class="fsec" data-x="en.ca.col.state"><h4>Enable policy</h4><div class="cp-seg">${['report', 'on', 'off'].map(v => `<button class="${state === v ? 'on' : ''}" data-act="castate" data-id="${p.id}" data-v="${v}" data-x="en.ca.state.${v}">${CASTATE[v]}</button>`).join('')}</div>
        ${p.id === 'ca-mfa' ? `<div class="banner warn" data-x="en.ca.exclude">${fi('warn', 16)}<span>Don't lock yourself out. The emergency access ("break glass") account is excluded on purpose, so somebody can always get in if MFA itself breaks.</span></div>` : ''}</div>`;
    }
    if (f.kind === 'audit') {
      const e = S.state.log[+f.id];
      if (!e) return '';
      return `<h2 class="cp-fh">Audit Log Details</h2>${kv([['Date', when(e.at)], ['Activity', h(e.t), 'en.audit.col.activity'], ['Category', auditCat(e.t), 'en.audit.col.category'], ['Status', st('ok', 'success', 'Success')], ['Initiated by (actor)', h(myUpn()), 'en.audit.col.actor'], ['Actor IP address', OFFICE.ip], ['Correlation ID', `<span class="cp-mono">${guid('aud' + e.at)}</span>`]])}<h4 class="fh" data-x="en.audit.row">What changed</h4><div class="cp-doc">${e.d}</div>`;
    }
    if (f.kind === 'grp') {
      const cg = S.state.cloudGroups.find(g => g.id === f.id), g = cg || S.obj(f.id);
      if (!g) return '';
      return `<div class="fhead"><span class="ava">${fi(cg ? (cg.kind === 'm365' ? 'people' : 'mail') : 'shield', 22)}</span><div><h2>${h(g.name)}</h2><p>${cg ? (cg.kind === 'm365' ? 'Microsoft 365 group' : 'Distribution group') + ' · Cloud' : 'Security group · Windows Server AD'}</p></div></div>
        ${cg ? '' : `<div class="banner" data-x="en.g.synced">${fi('info', 16)}<span>This group is synchronized from on-premises Active Directory, so its membership can only be changed there. <button class="lnk" data-act="openad">Open Active Directory</button></span></div>`}
        ${kv([['Object ID', `<span class="cp-mono">${guid('oid' + g.id)}</span>`, 'en.u.objectid'], ['Membership type', 'Assigned', 'en.g.col.membership'], ['Source', cg ? 'Cloud' : 'Windows Server AD', 'en.g.col.source'], ['Description', h(g.desc || '—')]])}
        <h4 class="fh" data-x="en.g.row">Members (${g.members.length})</h4>${people(g.members, null, cg ? 'en.g.row' : 'en.g.synced')}`;
    }
    const d = eDevices().find(q => q.id === f.id);
    if (!d) return '';
    const o = S.obj(d.owner);
    return `<div class="fhead"><span class="ava">${fi(d.pc ? 'device' : 'phone', 22)}</span><div><h2>${h(d.name)}</h2><p>${d.join}</p></div></div>
      <div class="factions">${cmd('devintune', 'device', 'Manage in Intune', 'en.dev.intune', `data-id="${d.id}"`)}</div>
      ${kv([['Device ID', `<span class="cp-mono">${guid('dev' + d.id)}</span>`, 'en.log.deviceid'], ['Enabled', yn(d.enabled)], ['Operating system', d.os + ' ' + h(d.osv)], ['Join type', d.join, 'en.dev.col.join'], ['Owner', o ? h(o.display) : 'None', 'en.dev.col.owner'], ['MDM', 'Microsoft Intune', 'en.dev.col.mdm'], ['Compliant', d.compliant ? st('ok', 'success', 'Yes') : `<span class="st bad">${fi('error', 15)}No</span>`, 'en.dev.col.compliant'], ['Registered', when(d.reg)], ['Activity', d.act ? when(d.act) : '—']])}
      ${d.pc ? `<div class="banner" data-x="en.dev.bitlocker">${fi('key', 16)}<span>BitLocker recovery keys for this device are stored in the directory. Technicians read them from the device's page in Intune.</span></div>` : ''}`;
  }

  // ---- Entra actions ------------------------------------------------------------
  const tapCode = () => { const c = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789+@#%&='; let s = ''; for (let i = 0; i < 12; i++) s += c[Math.floor(Math.random() * c.length)]; return s; };
  const eSynced = what => { S.explain('en.u.synced', true); S.alert('This user is synchronized', `You can't ${what} here because this account is synchronized from your on-premises Active Directory.<br><br>Make the change in <b>Active Directory Users and Computers</b>; it reaches Microsoft Entra at the next sync.`, 'fluent'); };
  const EA = {
    user(d) { E.uid = d.id; E.utab = d.tab || 'overview'; E.page = 'user'; E.fly = null; E.bar = null; S.render('entra'); },
    utab(d) { E.utab = d.id; E.fly = null; S.render('entra'); },
    ltab(d) { E.ltab = d.id; S.render('entra'); },
    fly(d) { E.fly = { kind: d.kind, id: d.id, wide: d.kind === 'log' || d.kind === 'audit' }; E.ltab = 'basic'; S.render('entra'); },
    openad() { const u = S.obj(E.uid); if (E.page === 'user' && u && S.adShow) S.adShow(u.id); else S.go('ad'); },
    um365() { if (S.m365Show) S.m365Show(E.uid); },
    tointune() { S.go('intune'); },
    devintune(d) { S.intuneShow(d.id); },
    newuser() { S.explain('en.u.new', true); S.alert('New user', `At ${h(S.COMPANY)} staff accounts are created in <b>Active Directory</b> and synchronized here, and cloud-only accounts (contractors) are created in the <b>Microsoft 365 admin center</b>, which also assigns the licence.<br><br>Creating one here would work, but it would skip the licence step.`, 'fluent'); },
    canew() { S.explain('en.ca.new', true); S.alert('New policy', 'Creating Conditional Access policies needs the <b>Conditional Access Administrator</b> or <b>Security Administrator</b> role. Your account (User Administrator) can read policies and, in this simulator, switch their state so you can see the effect in the sign-in logs.', 'fluent'); },
    whatif() {
      S.explain('en.ca.whatif', true);
      const us = S.m365Users().sort((a, b) => a.display.localeCompare(b.display));
      S.modal({
        title: 'What If', theme: 'fluent', width: 520,
        body: `<div class="ffrm"><p>Pick a user and how they sign in. Entra tells you which policies <b>would</b> apply — without anybody actually signing in.</p><label data-x="en.ca.users">User<select id="wu">${us.map(u => `<option value="${u.id}">${h(u.display)}</option>`).join('')}</select></label>
          <label data-x="en.ca.apps">Target resource<select id="wa"><option>Office 365 Exchange Online</option><option>Microsoft Admin Portals</option></select></label><label data-x="en.ca.conditions">Client app<select id="wc"><option value="">Browser / modern app</option><option value="1">Legacy (IMAP, POP, SMTP)</option></select></label><div id="wr" class="cp-doc"></div></div>`,
        buttons: [{ label: 'What If', primary: true, onClick: m => {
          const u = S.obj(m.$('#wu').value), r = { u, app: m.$('#wa').value, legacy: !!m.$('#wc').value, status: 'Success', code: 0, dev: devOf(u) };
          m.$('#wr').innerHTML = '<b>Policies that will apply</b><ul>' + caFor(r).map(c => `<li>${h(c.p.name)} — <b>${c.result === 'Success' || c.result === 'Failure' ? h(c.p.grant) : c.result}</b></li>`).join('') + '</ul>';
          return false;
        } }, { label: 'Close' }]
      });
    },
    castate(d) {
      const x = S.ext('entra'), p = CA.find(q => q.id === d.id), v = d.v;
      if (x.ca[p.id] === v) return;
      const go = () => {
        x.ca[p.id] = v;
        S.did(`Conditional Access: "${p.name}" set to ${CASTATE[v]}`, v === 'on' ? '<p>The policy is now enforced at every sign-in it applies to. Existing sessions are not interrupted; it bites the next time a token is requested.</p>' : v === 'report' ? '<p><b>Report-only</b> evaluates the policy and writes the would-be result into the sign-in logs, but never blocks or prompts anyone. It is how a new policy is tested safely before it is switched on.</p>' : '<p>The policy is off: it is not evaluated at all. Check the sign-in logs to see what is no longer being required or blocked.</p>');
        eBar(v === 'off' ? 'warn' : 'ok', `<b>${h(p.name)}</b> is now <b>${CASTATE[v]}</b>.`); S.commit();
      };
      if (v === 'off' && p.id !== 'ca-admin') S.confirm('Turn this policy off?', p.id === 'ca-mfa' ? 'With this policy off, <b>a password alone is enough</b> to sign in to Microsoft 365. One phished password would give an attacker a mailbox.<br><br>Turn it off anyway?' : 'With this policy off, old mail apps can sign in with <b>just a password</b> — legacy protocols cannot do MFA, which is exactly why attackers use them.<br><br>Turn it off anyway?', go, 'fluent'); else go();
    },
    am(d) {
      const x = S.ext('entra'), a = AUTHM.find(q => q[0] === d.id);
      x.methods[d.id] = !x.methods[d.id];
      S.did(`Authentication method "${a[1]}" ${x.methods[d.id] ? 'enabled' : 'disabled'}`, `<p>The tenant's authentication methods policy was changed. ${x.methods[d.id] ? 'Users can now register and use this method.' : 'Nobody can use this method any more, including people who registered it earlier — make sure they have another one.'}</p>`);
      eBar('ok', `<b>${a[1]}</b> is now ${x.methods[d.id] ? 'enabled' : 'disabled'}.`); S.commit();
    },
    uedit() {
      const u = S.obj(E.uid);
      if (!u.cloudOnly) return eSynced('edit this user\'s properties');
      S.modal({
        title: 'Edit properties', theme: 'fluent', width: 460, body: `<div class="ffrm"><label>Job title<input type="text" id="pt" value="${h(u.title)}"></label><label>Department<input type="text" id="pd" value="${h(u.dept)}"></label><label class="ck" data-x="en.u.col.enabled"><input type="checkbox" id="pe" ${u.enabled ? 'checked' : ''}><span>Account enabled</span></label></div>`,
        buttons: [{ label: 'Save', primary: true, onClick: m => { u.title = m.$('#pt').value.trim(); u.dept = m.$('#pd').value.trim(); const en = m.$('#pe').checked; if (en !== u.enabled) S.act.setEnabled(u, en); else S.did(`Edited properties of ${u.display}`, '<p>Cloud-only accounts are mastered in Microsoft Entra, so the change is live immediately.</p>'); eBar('ok', `Properties of <b>${h(u.display)}</b> were saved.`); S.commit(); } }, { label: 'Cancel' }]
      });
    },
    upw() {
      const u = S.obj(E.uid), me = S.obj(S.ME);
      if (u.roles.includes('Global Administrator') && !me.roles.includes('Global Administrator')) { S.explain('en.u.resetpw', true); return S.alert('Insufficient privileges', `You don't have permission to reset this user's password.<br><br><b>${h(u.display)}</b> is a Global Administrator. Your role (User Administrator) can reset passwords for ordinary users and a few lower admin roles only — otherwise any helpdesk account could take over the whole tenant.`, 'fluent', 'error'); }
      S.modal({
        title: 'Reset password', theme: 'fluent', width: 460, body: `<div class="ffrm"><p><b>${h(u.display)}</b> will be assigned a temporary password that must be changed on the next sign-in.</p>${u.cloudOnly ? '' : `<div class="banner" data-x="en.connect.signin">${fi('info', 16)}<span>Password writeback is on, so the new password is written back to on-premises Active Directory as well.</span></div>`}</div>`,
        buttons: [{ label: 'Reset password', primary: true, x: 'en.u.resetpw', onClick: () => {
          const c = 'BCDFGHJKLMNPQRSTVWXZ', v = 'aeiou', r = s => s[Math.floor(Math.random() * s.length)], pw = r(c) + r(v) + r(c).toLowerCase() + r(v) + String(Math.floor(1000 + Math.random() * 8999));
          S.act.resetPassword(u, true, false); eBar('ok', `Password for <b>${h(u.display)}</b> was reset.`); S.commit();
          S.modal({ title: 'Password has been reset', theme: 'fluent', width: 440, body: `<div class="ffrm"><p>Give this temporary password to ${h(u.first)} over a trusted channel — in person or by phone, never to their own email.</p><div class="temp">Temporary password: <code>${pw}</code></div></div>` });
        } }, { label: 'Cancel' }]
      });
    },
    urevoke() {
      const u = S.obj(E.uid);
      S.confirm('Revoke sessions', `This invalidates every refresh token issued to <b>${h(u.display)}</b>. They are signed out of Outlook, Teams and every browser and must sign in again — including MFA.<br><br>Do you want to continue?`, () => {
        u.sessionsRevoked = new Date().toISOString();
        S.did(`Revoked all sessions of ${u.display}`, `<p>Entra set <code>signInSessionsValidFromDateTime</code> to now. Every refresh token issued before this moment is refused, so each app has to sign in from scratch (password + MFA).</p><p>Access tokens already handed out keep working until they expire — up to an hour, or minutes for apps that support continuous access evaluation.</p><p>On its own this does not keep an attacker out: if they know the password they simply sign in again. For a compromised account: <b>reset the password, revoke sessions, and re-register MFA</b>.</p>`);
        eBar('ok', `All sessions of <b>${h(u.display)}</b> were revoked.`); S.commit();
      }, 'fluent');
    },
    rereg() {
      const u = S.obj(E.uid);
      S.confirm('Require re-register multifactor authentication', `<b>${h(u.display)}</b> will be asked to set up multifactor authentication again the next time they sign in.<br><br>Continue?`, () => {
        u.mfa = 'reregister';
        S.did(`Required MFA re-registration for ${u.display}`, `<p>At the next sign-in ${h(u.first)} is walked through setting up Microsoft Authenticator again, as if for the first time.</p><p>This does <b>not</b> delete what is already registered: if the old phone is lost or was stolen, also delete that Authenticator entry from the list — otherwise it can still approve sign-ins.</p><p>If they cannot sign in at all to do the setup (no old phone, new phone not registered), issue a <b>Temporary Access Pass</b>.</p>`);
        eBar('ok', `<b>${h(u.display)}</b> must re-register multifactor authentication at next sign-in.`); S.commit();
      }, 'fluent');
    },
    delmethod(d) {
      const u = S.obj(E.uid), x = S.ext('entra'), name = { app: 'Microsoft Authenticator', phone: 'Phone number', tap: 'Temporary Access Pass' }[d.id];
      S.confirm('Delete authentication method', `Delete <b>${name}</b> from ${h(u.display)}? They will not be able to use it to sign in any more.`, () => {
        if (d.id === 'phone') delete x.phones[u.id];
        else if (d.id === 'tap') delete x.tap[u.id];
        else { (x.gone[u.id] || (x.gone[u.id] = {})).app = true; if (u.mfa === 'registered') u.mfa = 'reregister'; }
        S.did(`Deleted ${name} from ${u.display}`, d.id === 'app' ? `<p>The Authenticator registration on the old phone was removed from the account, so that phone can no longer approve sign-ins.</p><p>With no method left and MFA required by Conditional Access, ${h(u.first)} is taken through registration at the next sign-in — the same result as "Require re-register", but with the old device firmly cut off.</p>` : d.id === 'tap' ? '<p>The pass was deleted and can no longer be used, even if it had not expired.</p>' : '<p>The phone number is no longer a sign-in method for this account.</p>');
        eBar('ok', `<b>${name}</b> was deleted.`); S.commit();
      }, 'fluent');
    },
    addmethod() {
      const u = S.obj(E.uid), x = S.ext('entra');
      const m = S.modal({
        title: 'Add authentication method', theme: 'fluent', width: 480,
        body: `<div class="ffrm"><label data-x="en.auth.add">Choose method<select id="am"><option value="tap">Temporary Access Pass</option><option value="phone">Phone number</option></select></label>
          <div id="am-tap"><p class="muted">A time-limited passcode that lets the user sign in without their password or phone, so they can register a new method.</p><label data-x="en.auth.tap.life">Activation duration<select id="tl">${[[15, '15 minutes'], [60, '1 hour'], [240, '4 hours'], [480, '8 hours']].map(o => `<option value="${o[0]}" ${o[0] === 60 ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></label><label data-x="en.auth.tap.once">One-time use<select id="to"><option value="1">Yes</option><option value="">No</option></select></label></div>
          <div id="am-phone" hidden><label data-x="en.auth.m.phone">Phone number (with country code)<input type="text" id="ph" placeholder="+44 7700 900000"></label><p class="muted">Phone type: Mobile.${x.methods.sms ? '' : ' SMS sign-in is switched off in this tenant, so the number can only be used for self-service password reset.'}</p></div></div>`,
        buttons: [{ label: 'Add', primary: true, onClick: mm => {
          if (mm.$('#am').value === 'phone') {
            const p = mm.$('#ph').value.trim();
            if (!/^\+\d[\d ]{7,}$/.test(p)) { S.alert('Invalid phone number', 'Enter the number in international format, starting with + and the country code. Example: +44 7700 900000', 'fluent', 'error'); return false; }
            x.phones[u.id] = p;
            S.did(`Added a phone number method for ${u.display}`, '<p>The number was stored against the account as an authentication method. What it can be used for depends on the tenant\'s authentication methods policy (SMS and voice call are both off here).</p>');
            eBar('ok', `Phone number added for <b>${h(u.display)}</b>.`); S.commit(); return;
          }
          if (!x.methods.tap) { S.alert('Temporary Access Pass is not enabled', 'Temporary Access Pass authentication method is not enabled in the authentication methods policy.<br><br>Turn it on under <b>Protection › Authentication methods</b> first.', 'fluent', 'error'); return false; }
          const old = x.tap[u.id];
          if (old && now() < old.start + old.mins * MIN) { S.alert('A pass already exists', 'This user already has an active Temporary Access Pass. A user can only have one at a time — delete the existing pass first.', 'fluent', 'error'); return false; }
          const mins = +mm.$('#tl').value, once = !!mm.$('#to').value, code = tapCode();
          x.tap[u.id] = { start: now(), mins, once };
          S.did(`Issued a Temporary Access Pass to ${u.display}`, `<p>Entra created a passcode that is valid for ${mins >= 60 ? mins / 60 + ' hour' + (mins > 60 ? 's' : '') : mins + ' minutes'}${once ? ' and works once' : ''}. Signing in with it counts as <b>strong authentication</b>, so ${h(u.first)} gets past the MFA requirement and can register Microsoft Authenticator on the new phone at <code>aka.ms/mysecurityinfo</code>.</p><p>That power is why it is dangerous: anyone holding the pass <i>is</i> the user. Verify who you are talking to before you issue one, and never send it to the user's own mailbox.</p>`);
          eBar('ok', `Temporary Access Pass created for <b>${h(u.display)}</b>.`); S.commit();
          S.modal({ title: 'Temporary Access Pass details', theme: 'fluent', width: 460, body: `<div class="ffrm" data-x="en.auth.m.tap"><p>Provide this pass to ${h(u.display)}. <b>It will not be shown again.</b></p><div class="temp">Temporary Access Pass: <code>${h(code)}</code></div>${kv([['Valid from', when(now())], ['Valid until', when(now() + mins * MIN)], ['One-time use', once ? 'Yes' : 'No'], ['Sign-in page', 'aka.ms/mysecurityinfo']])}</div>` });
        } }, { label: 'Cancel' }]
      });
      m.$('#am').onchange = () => { const p = m.$('#am').value === 'phone'; m.$('#am-phone').hidden = !p; m.$('#am-tap').hidden = p; };
    },
    logdl() { S.explain('en.log.download', true); eBar('info', 'Download prepared: <b>InteractiveSignIns.csv</b> (not saved anywhere in the simulator).'); S.render('entra'); }
  };

  portal({
    id: 'entra', name: 'Microsoft Entra admin center', host: 'entra.microsoft.com', x: 'en', ui: E, nav: ENAV, pages: EP, acts: EA, fly: eFly, hint: 'Search resources, services, and docs',
    guard() { if (E.page === 'user' && !S.obj(E.uid)) E.page = 'users'; },
    navOn: () => E.page === 'user' ? 'users' : E.page,
    meta() { const u = S.obj(E.uid); return E.page === 'user' ? [u.display, '/#view/Microsoft_AAD_UsersAndTenants/UserProfileMenuBlade/~/' + ({ overview: 'overview', auth: 'UserAuthMethods', signins: 'SignIns', devices: 'Devices', groups: 'Groups', roles: 'AdministrativeRole' }[E.utab]) + '/userId/' + guid('oid' + u.id)] : EMETA[E.page]; },
    search(q) { E.page = 'users'; E.q = q; E.fly = null; S.render('entra'); },
    wire(root) {
      live(root, '#enq', v => E.q = v, '#enusers', () => eUserRows() || '<tr class="empty"><td colspan="6">No users found.</td></tr>');
      live(root, '#enlq', v => E.lq = v, '#enlogs', () => logRows() || '<tr class="empty"><td colspan="8">No sign-ins match these filters.</td></tr>');
      const r = root.querySelector('#enrange'), s = root.querySelector('#enlst');
      if (r) r.onchange = () => { E.lrange = +r.value; S.render('entra'); };
      if (s) s.onchange = () => { E.lst = s.value; S.render('entra'); };
    }
  });
  // Jump straight to a user's Authentication methods from elsewhere in the simulator.
  S.entraShow = function (userId, tab) { if (S.obj(userId)) { E.uid = userId; E.utab = tab || 'auth'; E.page = 'user'; E.fly = null; E.bar = null; } S.go('entra'); };

  // ===========================================================================
  // 2. EXCHANGE ADMIN CENTER — mailboxes and where email went
  // ===========================================================================
  const X = { page: 'home', closed: {}, navMin: false, bar: null, fly: null, shown: null, mtab: 'general', mq: '', tr: { from: '', to: '', range: 48, status: 'all', mid: '', ran: false }, prev: false };
  const xBar = (kind, html) => { X.bar = { kind, html }; };
  S.extSeed.exchange = () => {
    const up = id => S.upn(S.obj(id)), t = now(), M = S.MAIL;
    // One traced message: [id, minutes ago, from, to, subject, status, size in KB, extras]
    const msg = (id, mins, from, to, subj, status, kb, extra) => Object.assign({ id, at: t - mins * MIN, from, to, subj, status, kb, ip: '203.0.113.' + (20 + hash(id) % 200), mid: `<${hex('mid' + id, 24)}@${from.split('@')[1]}>` }, extra || {});
    return {
      trace: [
        msg('t11', 22, 'quotes@atlanticpallets.example', up('u-mia'), 'Quote Q-7731 — euro pallets x 400', 'Pending', 184, { why: '451 4.7.500 Server busy. Please try again later. The message is queued and will be retried.', fix: 'Nothing is broken at your end. Microsoft has an open Exchange Online advisory (EX739104) for delayed external email — check Service health, tell the user it is a known delay, and do not ask the sender to resend ten times.' }),
        msg('t1', 38, 'orders@northgate-freight.example', up('u-sophie'), 'RE: Quote for March pallet deliveries', 'Quarantined', 412, { q: 'q1' }),
        msg('t2', 64, 'billing@harbourpackaging.example', 'accounts@' + M, 'Invoice INV-20418 — payment due in 30 days', 'Delivered', 96, { note: 'Delivered to the shared mailbox Accounts. Every member of that mailbox sees the message.' }),
        msg('t3', 71, 'no-reply@sharepoint-docs-secure.example', up('u-hannah'), 'Action required: your mailbox is almost full', 'Quarantined', 31, { q: 'q2' }),
        msg('t4', 95, 'j.alvarez@northgate-freight.example', 'sophy.martin@' + M, 'Updated delivery schedule', 'Failed', 58, { why: '550 5.1.10 RESOLVER.ADR.RecipientNotFound; Recipient sophy.martin@' + M + ' not found by SMTP address lookup', fix: 'The sender mistyped the address ("sophy" instead of "sophie"). The mailbox is fine. Give the sender the correct address — or, if customers keep getting it wrong, add the misspelling as an alias on the mailbox.' }),
        msg('t5', 122, up('u-carlos'), 'dispatch@eurolinehaulage.example', 'Route plans Q2 (scans attached)', 'Failed', 43315, { why: '552 5.3.4 Message size exceeds fixed maximum message size. The message is 42.3 MB; the sending limit is 35 MB.', fix: 'Email is the wrong tool for a 42 MB attachment. Show the user how to share the files from OneDrive or SharePoint and send the link instead.' }),
        msg('t6', 150, 'events@logisticsweekly.example', up('u-daniel'), 'This week in freight: fuel prices, port delays', 'FilteredAsSpam', 143, { note: 'Delivered to the Junk Email folder (spam confidence level 6, bulk mail).' }),
        msg('t7', 185, 'scanner@brightwave-printers.example', up('u-omar'), 'Scanned document from Xerox_Floor2', 'Quarantined', 288, { q: 'q3' }),
        msg('t8', 210, 'k.osei@portsidecustoms.example', 'managers@' + M, 'Quarterly carrier review — agenda', 'Expanded', 77, { dl: 'cg-mgr' }),
        msg('t9', 240, up('u-emma'), 'purchasing@meridianretail.example', 'Brightwave proposal v3', 'Delivered', 1540, { note: 'Handed to the recipient\'s mail server (meridianretail-example.mail.protection.outlook.com), which accepted it: 250 2.6.0 Queued mail for delivery.' }),
        msg('t10', 300, 'c.wright@meridianretail.example', up('u-jack'), 'Interview availability next week', 'Delivered', 64, { fwd: 'u-jack' }),
        msg('t12', 400, up('u-priya'), 'allcompany@' + M, 'Office closed Friday afternoon', 'Expanded', 22, { dl: 'cg-all' }),
        msg('t13', 460, up('u-hannah'), 'h.lee.backup@freemail.example', 'FW: Supplier bank details', 'Failed', 51, { why: '550 5.7.520 Access denied, Your organization does not allow external forwarding. Please contact your administrator for further assistance. AS(7555)', fix: 'An inbox rule in this mailbox tried to forward mail to an outside address and the outbound spam policy stopped it. Ask the user whether they created that rule. If they did not, treat the mailbox as compromised: reset the password, revoke sessions, remove the rule.' }),
        msg('t14', 520, 'promo@cheap-toner-deals.example', 'info@' + M, 'LAST CHANCE: 80% off toner — today only', 'Quarantined', 207, { q: 'q4' }),
        msg('t15', 30 * 60, up('u-fatima'), 'hr@' + M, 'Holiday requests for August', 'Delivered', 18, { note: 'Delivered to the shared mailbox HR.' })
      ],
      // Quarantined messages: reason, the policy that caught it, and the evidence a technician weighs before releasing
      quar: [
        { id: 'q1', trace: 't1', reason: 'Phish', policy: 'Anti-phishing policy', pname: 'Office365 AntiPhish Default', tech: 'Impersonation domain', spf: 'pass', dkim: 'pass', dmarc: 'pass', status: 'Needs review', att: ['Quote-March-v2.pdf (388 KB)'], urls: [],
          body: 'Hi Sophie,\n\nThanks for the revised figures. Updated quote attached with the pallet counts we discussed on Tuesday — same delivery windows as last month.\n\nCan you confirm by Thursday so we can book the trucks?\n\nRegards,\nJulia Alvarez\nNorthgate Freight Ltd\n\n> On Tue, Sophie Martin wrote:\n> Hi Julia, here are the March volumes you asked for...' },
        { id: 'q2', trace: 't3', reason: 'High confidence phish', policy: 'Anti-phishing policy', pname: 'Office365 AntiPhish Default', tech: 'URL malicious reputation · Spoof external domain', spf: 'fail', dkim: 'none', dmarc: 'fail', status: 'Needs review', att: [], urls: ['hxxps://sharepoint-docs-secure.example/owa/login?u=hlee'],
          body: 'MICROSOFT 365 NOTICE\n\nYour mailbox has used 99% of its storage. Incoming messages will be rejected within 24 hours.\n\nClick below and sign in to keep your mailbox active:\n\n[ INCREASE STORAGE NOW ]\n\nMicrosoft Account Team' },
        { id: 'q3', trace: 't7', reason: 'Malware', policy: 'Anti-malware policy', pname: 'Default', tech: 'File detonation · HTML attachment containing a sign-in form', spf: 'fail', dkim: 'none', dmarc: 'fail', status: 'Needs review', att: ['Scan_0412.html (281 KB)'], urls: [],
          body: 'A document was scanned and sent to you using a Xerox multifunction device.\n\nAttachment file type: HTML\nDevice name: Xerox_Floor2\n\nOpen the attachment to view the document.' },
        { id: 'q4', trace: 't14', reason: 'Spam', policy: 'Anti-spam policy', pname: 'Default', tech: 'Advanced filter · Bulk', spf: 'pass', dkim: 'pass', dmarc: 'pass', status: 'Needs review', att: [], urls: ['hxxp://cheap-toner-deals.example/deal?id=88213'],
          body: '80% OFF ALL TONER — TODAY ONLY!!!\n\nCompatible cartridges for every printer. Free shipping. Click now before stock runs out.\n\nUnsubscribe' }
      ],
      rules: [
        { id: 'r-ext', name: 'External sender warning banner', on: true, pri: 0, cond: 'The sender is located <b>Outside the organization</b> and the recipient is located <b>Inside the organization</b>', act: 'Prepend the disclaimer: <i>"CAUTION: This email came from outside Brightwave. Do not click links or open attachments unless you recognise the sender."</i>', exc: 'The sender\'s domain is harbourpackaging.example' },
        { id: 'r-fwd', name: 'Block auto-forward to external', on: true, pri: 1, cond: 'The message type is <b>Auto-forward</b> and the recipient is located <b>Outside the organization</b>', act: 'Reject the message with the explanation: <i>"External forwarding is not allowed. Contact IT."</i>', exc: 'None' },
        { id: 'r-exe', name: 'Block executable attachments', on: true, pri: 2, cond: 'Any attachment has an executable file type (.exe, .js, .vbs, .scr, .bat …)', act: 'Reject the message and notify the sender', exc: 'None' }
      ],
      mbx: {},        // per-user mailbox extras: { archive, hold, shared, keep, fa: [ids], sob: [ids] }
      sob: {},        // sharedMailboxId -> [ids] who may "send on behalf"
      blocked: []     // senders on the Tenant Allow/Block List
    };
  };
  const mx = id => { const m = S.ext('exchange').mbx; return m[id] || (m[id] = { archive: false, hold: false, shared: false, keep: true, fa: [], sob: [] }); };
  // Every mailbox: licensed users, users converted to shared, and the shared mailboxes
  const mbxList = () => S.m365Users().filter(u => S.hasMailbox(u) || mx(u.id).shared).map(u => ({ id: u.id, kind: mx(u.id).shared ? 'SharedMailbox' : 'UserMailbox', name: u.display, email: S.upn(u), u }))
    .concat(S.state.shared.map(s => ({ id: s.id, kind: 'SharedMailbox', name: s.name, email: s.email, s }))).sort((a, b) => a.name.localeCompare(b.name));
  const quota = b => b.u && b.u.licenses.includes('e3') ? 100 : 50;
  const sizeOf = b => b.id === 'u-daniel' ? quota(b) * 0.962 : b.s ? 0.4 + (hash(b.id) % 40) / 10 : 1.2 + (hash(b.id) % 220) / 10;    // GB — Daniel is about to hit his limit
  const delList = (b, name) => b.s ? (name === 'fa' ? b.s.members : (S.ext('exchange').sob[b.id] || (S.ext('exchange').sob[b.id] = []))) : mx(b.id)[name];
  const quarOf = id => S.ext('exchange').quar.find(q => q.id === id);
  const traceOf = id => S.ext('exchange').trace.find(m => m.id === id);
  // A message's status now: releasing it from quarantine turns "Quarantined" into "Delivered"
  const tStatus = m => { const q = m.q && quarOf(m.q); return q && q.status === 'Released' ? 'Delivered' : m.status; };
  const TSTAT = { Delivered: ['ok', 'success'], Expanded: ['ok', 'people'], Failed: ['bad', 'error'], Pending: ['warn', 'refresh'], Quarantined: ['warn', 'shield'], FilteredAsSpam: ['warn', 'block'] };
  const tChip = s => s === 'Failed' ? `<span class="st bad">${fi('error', 15)}Failed</span>` : st(TSTAT[s][0], TSTAT[s][1], s);
  const sizeTxt = kb => kb > 1024 ? (kb / 1024).toFixed(1) + ' MB' : kb + ' KB';
  // The life of one message, hop by hop, as the trace detail shows it
  function events(m) {
    const s = tStatus(m), q = m.q && quarOf(m.q), out = [], inbound = !m.from.endsWith('@' + S.MAIL), ev = (sec, name, detail) => out.push([m.at + sec * 1000, name, detail]);
    ev(0, 'Receive', `Message received by LO2P265MB${1000 + hash(m.id) % 8000}.GBRP265.PROD.OUTLOOK.COM from ${inbound ? m.ip : 'the sender\'s Outlook'}.`);
    if (m.dl) { const g = S.state.cloudGroups.find(x => x.id === m.dl); ev(1, 'Expand', `The distribution group was expanded to ${g ? g.members.length : 0} recipients. Each of them now has a trace row of their own.`); ev(3, 'Deliver', 'The message was successfully delivered to the members\' mailboxes.'); return out; }
    if (inbound) ev(1, 'Spam filter', q ? `Verdict: ${q.reason}. SPF ${q.spf}, DKIM ${q.dkim}, DMARC ${q.dmarc}. Detection: ${q.tech}.` : s === 'FilteredAsSpam' ? 'Verdict: Spam (SCL 6, bulk complaint level 7). SPF pass, DKIM pass.' : 'Verdict: Not spam (SCL 1). SPF pass, DKIM pass, DMARC pass.');
    if (m.status === 'Quarantined') { ev(2, 'Quarantine', `The message was quarantined by the ${q.policy.toLowerCase()} "${q.pname}". It was not delivered to the recipient.`); if (q.status === 'Released') { out.push([q.at, 'Release', `Released from quarantine by ${myUpn()}.`]); out.push([q.at + 2000, 'Deliver', 'The message was successfully delivered to the folder: Inbox']); } if (q.status === 'Deleted') out.push([q.at, 'Delete', `Deleted from quarantine by ${myUpn()}. It can no longer be released.`]); return out; }
    if (s === 'Failed') { ev(2, 'Fail', m.why); return out; }
    if (s === 'Pending') { ev(2, 'Defer', m.why); ev(600, 'Defer', 'Retry attempted; the message is still queued. Messages are retried for up to 24 hours before they fail.'); return out; }
    const f = m.fwd && S.obj(m.fwd), to = f && f.forwardTo && S.obj(f.forwardTo);
    if (to) { ev(2, 'Redirect', `Mailbox forwarding (ForwardingSmtpAddress) sent the message on to ${S.upn(to)}.`); ev(3, 'Deliver', `Delivered to ${S.upn(to)} — folder: Inbox${mx(f.id).keep ? '. A copy was kept in the original mailbox.' : '. No copy was kept in the original mailbox.'}`); return out; }
    ev(2, 'Deliver', m.note || (s === 'FilteredAsSpam' ? 'The message was delivered to the folder: Junk Email' : 'The message was successfully delivered to the folder: Inbox'));
    return out;
  }
  function traceRows() {
    const f = X.tr, since = now() - f.range * HOUR;
    return S.ext('exchange').trace.filter(m => m.at >= since && (!f.from || m.from.toLowerCase().includes(f.from.toLowerCase())) && (!f.to || m.to.toLowerCase().includes(f.to.toLowerCase())) && (f.status === 'all' || tStatus(m) === f.status) && (!f.mid || m.mid.toLowerCase().includes(f.mid.toLowerCase()))).sort((a, b) => b.at - a.at)
      .map(m => `<tr data-act="fly" data-kind="trace" data-id="${m.id}" data-x="ex.trace.row" class="${X.fly && X.fly.id === m.id ? 'sel' : ''}"><td class="nowrap">${when(m.at)}</td><td>${h(m.from)}</td><td>${h(m.to)}</td><td>${h(m.subj)}</td><td class="nowrap" data-x="ex.trace.s.${tStatus(m).toLowerCase()}">${tChip(tStatus(m))}</td></tr>`).join('');
  }
  function mbxRows() {
    const q = X.mq.toLowerCase();
    return mbxList().filter(b => !q || (b.name + ' ' + b.email).toLowerCase().includes(q)).map(b => { const pct = sizeOf(b) / quota(b) * 100; return `<tr data-act="fly" data-kind="mbx" data-id="${b.id}" data-x="${b.kind === 'UserMailbox' ? 'ex.mbx.row' : 'ex.mbx.shared'}" class="${X.fly && X.fly.id === b.id ? 'sel' : ''}"><td>${b.u ? coinU(b.u) : coin('mail')}<span class="lnk">${h(b.name)}</span></td><td>${h(b.email)}</td><td>${b.kind}</td><td class="nowrap">${pct > 90 ? `<span class="st bad">${fi('warn', 15)}${sizeOf(b).toFixed(1)} GB</span>` : sizeOf(b).toFixed(1) + ' GB'} <span class="muted">of ${quota(b)} GB</span></td><td>${mx(b.id).archive ? 'Active' : 'None'}</td></tr>`; }).join('');
  }

  const XNAV = [
    { id: 'home', label: 'Home', icon: 'home', x: 'ex.nav.home' },
    { label: 'Recipients', icon: 'person', x: 'ex.nav.recipients', kids: [{ id: 'mailboxes', label: 'Mailboxes', x: 'ex.nav.mailboxes' }, { id: 'groups', label: 'Groups', x: 'ex.nav.groups' }, { id: 'resources', label: 'Resources', x: 'ex.nav.resources' }, { id: 'contacts', label: 'Contacts', x: 'ex.nav.contacts' }] },
    { label: 'Mail flow', icon: 'flow', x: 'ex.nav.mailflow', kids: [{ id: 'trace', label: 'Message trace', x: 'ex.nav.trace' }, { id: 'rules', label: 'Rules', x: 'ex.nav.rules' }, { id: 'domains', label: 'Accepted domains', x: 'ex.nav.domains' }, { id: 'connectors', label: 'Connectors', x: 'ex.nav.connectors' }] },
    { label: 'Protection', icon: 'shield', x: 'ex.nav.protection', kids: [{ id: 'quarantine', label: 'Quarantine', x: 'ex.nav.quarantine' }] },
    { id: 'reports', label: 'Reports', icon: 'chart', x: 'ex.nav.reports' }
  ];
  const XMETA = {
    home: ['Home', '/#/homepage'], mailboxes: ['Mailboxes', '/#/mailboxes'], groups: ['Groups', '/#/groups'], resources: ['Resources', '/#/resources'], contacts: ['Contacts', '/#/contacts'], trace: ['Message trace', '/#/messagetrace'],
    rules: ['Rules', '/#/transportrules'], domains: ['Accepted domains', '/#/accepteddomains'], connectors: ['Connectors', '/#/connectors'], reports: ['Mail flow reports', '/#/reports/mailflowreportsmain'],
    quarantine: ['Quarantine', '/quarantine?viewid=Email', 'security.microsoft.com']      // quarantine really lives in the Defender portal
  };

  const XP = {
    home() {
      const ex = S.ext('exchange'), nq = ex.quar.filter(q => q.status === 'Needs review').length, full = mbxList().filter(b => sizeOf(b) / quota(b) > 0.9);
      return `<h1>Exchange admin center</h1><p class="m3-sub">Everything about email for ${h(S.COMPANY)}: who has a mailbox, who can open whose, and where a message went.</p>
        <div class="mbar warn" data-x="m.h.advisory">${fi('warn', 16)}<span><b>Service advisory EX739104:</b> some users may see delays of up to 20 minutes receiving external email.</span><button class="lnk" data-act="page" data-id="trace">Open message trace</button></div>
        <div class="m3-cards">
          <div class="m3-card" data-x="ex.nav.mailboxes"><h3>Mailboxes</h3><p><b>${mbxList().filter(b => b.kind === 'UserMailbox').length}</b> user · <b>${mbxList().filter(b => b.kind === 'SharedMailbox').length}</b> shared</p><p class="muted">${full.length ? full.map(b => h(b.name)).join(', ') + ' — almost full' : 'No mailbox is close to its limit.'}</p><div class="m3-card-actions"><button class="lnk" data-act="page" data-id="mailboxes">Manage mailboxes</button></div></div>
          <div class="m3-card" data-x="ex.nav.trace"><h3>Message trace</h3><p>"Where did my email go?" Follow any message of the last 90 days through the service.</p><div class="m3-card-actions"><button class="lnk" data-act="page" data-id="trace">Start a trace</button></div></div>
          <div class="m3-card" data-x="ex.nav.quarantine"><h3>Quarantine</h3><p><b>${nq}</b> message${nq === 1 ? '' : 's'} waiting for review</p><p class="muted">Held because they look like phishing, malware or spam.</p><div class="m3-card-actions"><button class="lnk" data-act="page" data-id="quarantine">Review quarantine</button></div></div>
          <div class="m3-card" data-x="ex.nav.rules"><h3>Mail flow rules</h3><p><b>${ex.rules.filter(r => r.on).length}</b> of ${ex.rules.length} rules enabled</p><p class="muted">Rules act on every message in transit.</p><div class="m3-card-actions"><button class="lnk" data-act="page" data-id="rules">View rules</button></div></div>
        </div>`;
    },
    mailboxes() {
      return `${crumbs(['Home', 'home'], 'Mailboxes')}<h1>Manage mailboxes</h1><p class="m3-sub" data-x="ex.nav.mailboxes">User mailboxes belong to one licensed person. Shared mailboxes belong to nobody and are opened by their members.</p>
        <div class="m3-cmd">${cmd('addshared', 'add', 'Add a shared mailbox', 'ex.mbx.addshared')}${cmd('refresh', 'refresh', 'Refresh', 'ex.refresh')}<span class="grow"></span><label class="m3-in" data-x="ex.mbx.search">${fi('search', 16)}<input type="text" id="exq" placeholder="Search" value="${h(X.mq)}"></label></div>
        ${table([['Display name', 'ex.mbx.col.name'], ['Email address', 'ex.mbx.col.email'], ['Recipient type', 'ex.mbx.col.type'], ['Mailbox size', 'ex.mbx.col.size'], ['Archive status', 'ex.mbx.archive']], mbxRows(), 'No mailboxes match.', 'exmbx')}`;
    },
    groups() {
      return `${crumbs(['Home', 'home'], 'Groups')}<h1>Groups</h1><p class="m3-sub" data-x="ex.nav.groups">Addresses that deliver to several people at once. Membership is managed in the Microsoft 365 admin center.</p>
        <div class="m3-cmd">${cmd('tom365', 'grid', 'Manage in Microsoft 365 admin center', 'ex.nav.groups')}</div>
        ${table(['Group name', 'Group email', ['Group type', 'ex.grp.col.type'], 'Members'], S.state.cloudGroups.map(g => `<tr data-x="${g.kind === 'dl' ? 'ex.grp.dl' : 'ex.grp.m365'}"><td>${coin(g.kind === 'm365' ? 'people' : 'mail')}${h(g.name)}</td><td>${h(g.email)}</td><td>${g.kind === 'm365' ? 'Microsoft 365' : 'Distribution list'}</td><td>${g.members.length}</td></tr>`))}`;
    },
    resources() {
      return `${crumbs(['Home', 'home'], 'Resources')}<h1>Resources</h1><p class="m3-sub" data-x="ex.nav.resources">Room and equipment mailboxes. People book them by inviting them to a meeting; the mailbox accepts or declines by itself.</p>
        ${table(['Name', 'Email address', 'Type', 'Capacity', 'Booking'], [['Boardroom (Floor 3)', 'boardroom', 'Room', 14, 'Auto-accept · max 4 hours'], ['Meeting Room 2', 'meetingroom2', 'Room', 6, 'Auto-accept'], ['Pool car — VW Golf', 'poolcar', 'Equipment', '—', 'Delegate approves: Carlos Mendes']].map(r => `<tr data-x="ex.nav.resources"><td>${coin('home')}${r[0]}</td><td>${r[1]}@${h(S.MAIL)}</td><td>${r[2]}</td><td>${r[3]}</td><td>${r[4]}</td></tr>`))}`;
    },
    contacts() {
      return `${crumbs(['Home', 'home'], 'Contacts')}<h1>Contacts</h1><p class="m3-sub" data-x="ex.nav.contacts">Mail contacts are people <b>outside</b> the company who appear in the address book. They have no mailbox and cannot sign in.</p>
        ${table(['Display name', 'Email address', 'Contact type', 'Company'], [['Julia Alvarez', 'j.alvarez@northgate-freight.example', 'Northgate Freight Ltd'], ['Harbour Packaging — Accounts', 'billing@harbourpackaging.example', 'Harbour Packaging'], ['Kwame Osei', 'k.osei@portsidecustoms.example', 'Portside Customs Brokers']].map(r => `<tr data-x="ex.nav.contacts"><td>${coin('person')}${r[0]}</td><td>${r[1]}</td><td>MailContact</td><td>${r[2]}</td></tr>`))}`;
    },
    trace() {
      const f = X.tr;
      return `${crumbs(['Home', 'home'], 'Message trace')}<h1>Message trace</h1><p class="m3-sub" data-x="ex.nav.trace">Follow a message through Exchange Online: was it received, what did the filters think of it, and where did it end up?</p>
        <div class="m3-card ex-form" data-x="ex.trace.form"><h3>New message trace</h3>
          <div class="ex-fgrid">
            <label data-x="ex.trace.senders">Senders<input type="text" data-tf="from" value="${h(f.from)}" placeholder="All senders — name, address or domain"></label>
            <label data-x="ex.trace.recipients">Recipients<input type="text" data-tf="to" value="${h(f.to)}" placeholder="All recipients"></label>
            <label data-x="ex.trace.range">Time range<select data-tf="range">${[[6, 'Last 6 hours'], [24, 'Last 24 hours'], [48, 'Last 2 days'], [168, 'Last 7 days'], [240, 'Last 10 days']].map(o => `<option value="${o[0]}" ${f.range === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></label>
            <label data-x="ex.trace.status">Delivery status<select data-tf="status">${[['all', 'All'], ['Delivered', 'Delivered'], ['Expanded', 'Expanded'], ['Failed', 'Failed'], ['Pending', 'Pending'], ['Quarantined', 'Quarantined'], ['FilteredAsSpam', 'Filtered as spam']].map(o => `<option value="${o[0]}" ${f.status === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></label>
            <label data-x="ex.trace.mid">Message ID<input type="text" data-tf="mid" value="${h(f.mid)}" placeholder="&lt;…@…&gt; from the message header"></label>
          </div>
          <div class="btnrow"><button class="btn primary" data-act="trsearch" data-x="ex.trace.search">${fi('search', 16)}Search</button><button class="btn" data-act="trclear">Clear</button></div>
          <p class="muted" data-x="ex.trace.range">The last 10 days are searched straight away. Older messages (up to 90 days) are delivered as a report you download.</p></div>
        ${f.ran ? `<h3 class="cp-h3">Message trace search results</h3>${table([['Date', 'ex.trace.col.date'], ['Sender', 'ex.trace.senders'], ['Recipient', 'ex.trace.recipients'], ['Subject', 'ex.trace.col.subject'], ['Status', 'ex.trace.status']], traceRows(), 'No messages match these criteria. Widen the time range, and check the spelling of the address.')}` : ''}`;
    },
    rules() {
      return `${crumbs(['Home', 'home'], 'Rules')}<h1>Rules</h1><p class="m3-sub" data-x="ex.nav.rules">Mail flow rules (transport rules) inspect every message while it is in transit and act on it: add a banner, block it, redirect it.</p>
        ${table([['Status', 'ex.rule.status'], ['Rule', 'ex.rule.row'], ['Priority', 'ex.rule.priority'], 'Mode'], S.ext('exchange').rules.map(r => `<tr data-act="fly" data-kind="rule" data-id="${r.id}" data-x="ex.rule.row" class="${X.fly && X.fly.id === r.id ? 'sel' : ''}"><td class="nowrap">${sw(r.on, 'rule', r.id, 'ex.rule.status')} ${r.on ? 'Enabled' : 'Disabled'}</td><td><span class="lnk">${h(r.name)}</span></td><td>${r.pri}</td><td>Enforce</td></tr>`))}`;
    },
    domains() {
      return `${crumbs(['Home', 'home'], 'Accepted domains')}<h1>Accepted domains</h1><p class="m3-sub" data-x="ex.nav.domains">The email domains this organization receives mail for. A message to any other domain is not ours and is sent out to the internet.</p>
        ${table(['Name', 'Accepted domain', ['Domain type', 'ex.dom.type'], 'Default'], [[S.MAIL, 'Authoritative', 'Yes'], ['brightwavesim.onmicrosoft.com', 'Authoritative', '']].map(r => `<tr data-x="ex.dom.type"><td>${coin('globe')}${h(r[0])}</td><td>${h(r[0])}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`))}`;
    },
    connectors() {
      return `${crumbs(['Home', 'home'], 'Connectors')}<h1>Connectors</h1><p class="m3-sub" data-x="ex.nav.connectors">Special routes for mail to or from a particular server. Most mail needs none — it uses normal internet delivery (MX records).</p>
        ${table(['Status', 'Name', 'From', 'To', 'How it is identified'], [`<tr data-x="ex.conn.scanner"><td>${st('ok', 'success', 'On')}</td><td>Scan-to-email relay (BW-PRINT01)</td><td>Your organization's email server</td><td>Office 365</td><td>Sender IP address 81.2.69.142</td></tr>`])}`;
    },
    reports() {
      const tr = S.ext('exchange').trace, n = s => tr.filter(m => tStatus(m) === s).length, tot = tr.length;
      return `${crumbs(['Home', 'home'], 'Reports')}<h1>Mail flow reports</h1><p class="m3-sub" data-x="ex.nav.reports">Totals over the last 7 days. Reports show the pattern; message trace shows the single message.</p>
        <div class="m3-cards"><div class="m3-card" data-x="ex.nav.reports"><h3>Delivery status</h3>${bars([['Delivered', n('Delivered') / tot * 100, '', 'ex.trace.s.delivered', n('Delivered')], ['Expanded', n('Expanded') / tot * 100, '', 'ex.trace.s.expanded', n('Expanded')], ['Quarantined', n('Quarantined') / tot * 100, 'warn', 'ex.trace.s.quarantined', n('Quarantined')], ['Filtered as spam', n('FilteredAsSpam') / tot * 100, 'warn', 'ex.trace.s.filteredasspam', n('FilteredAsSpam')], ['Failed', n('Failed') / tot * 100, 'bad', 'ex.trace.s.failed', n('Failed')], ['Pending', n('Pending') / tot * 100, 'warn', 'ex.trace.s.pending', n('Pending')]])}</div>
          <div class="m3-card" data-x="ex.nav.reports"><h3>Inbound vs outbound</h3>${bars([['Inbound', tr.filter(m => !m.from.endsWith(S.MAIL)).length / tot * 100, '', null], ['Outbound / internal', tr.filter(m => m.from.endsWith(S.MAIL)).length / tot * 100, '', null]])}<p class="muted">Auto-forwarded messages blocked this week: <b>1</b></p></div></div>`;
    },
    quarantine() {
      const list = S.ext('exchange').quar.filter(q => q.status !== 'Deleted');
      return `<div class="m3-crumb"><span>Microsoft Defender</span><span>›</span><span>Email &amp; collaboration</span><span>›</span><span>Review</span><span>›</span><span>Quarantine</span></div><h1>Quarantine</h1>
        <div class="banner" data-x="ex.nav.quarantine">${fi('info', 16)}<span>You have left the Exchange admin center: quarantine is part of the <b>Microsoft Defender portal</b> (look at the address bar). Messages stay here for 30 days and are then deleted for good.</span></div>
        <div class="m3-tabs"><button class="on" data-x="ex.q.tab.email">Email</button><button data-x="ex.q.tab.other">Files</button><button data-x="ex.q.tab.other">Microsoft Teams messages</button></div>
        <div class="m3-cmd">${cmd('refresh', 'refresh', 'Refresh', 'ex.refresh')}<span class="grow"></span><span class="muted">${list.length} item${list.length === 1 ? '' : 's'} · click a message to review it</span></div>
        ${table([['Time received', 'ex.q.col.time'], ['Subject', 'ex.trace.col.subject'], ['Sender', 'ex.trace.senders'], ['Quarantine reason', 'ex.q.col.reason'], ['Release status', 'ex.q.col.status'], ['Policy type', 'ex.q.col.policy']], list.map(q => { const m = traceOf(q.trace); return `<tr data-act="fly" data-kind="quar" data-id="${q.id}" data-x="ex.q.r.${q.reason === 'High confidence phish' ? 'hiphish' : q.reason.toLowerCase()}" class="${X.fly && X.fly.id === q.id ? 'sel' : ''}"><td class="nowrap">${when(m.at)}</td><td><span class="lnk">${h(m.subj)}</span></td><td>${h(m.from)}</td><td class="nowrap">${q.reason}</td><td class="nowrap">${q.status === 'Released' ? st('ok', 'success', 'Released') : st('warn', 'warn', 'Needs review')}</td><td>${q.policy}</td></tr>`; }), 'Quarantine is empty.')}`;
    }
  };

  function xFly() {
    const f = X.fly, ex = S.ext('exchange');
    if (f.kind === 'mbx') {
      const b = mbxList().find(q => q.id === f.id);
      if (!b) return '';
      const u = b.u, m = mx(b.id), gb = sizeOf(b), cap = quota(b), pct = gb / cap * 100;
      const T = [['general', 'General', 'ex.mbx.tab.general'], ['delegation', 'Delegation', 'ex.mbx.tab.delegation'], ['mailbox', 'Mailbox', 'ex.mbx.tab.mailbox'], ['others', 'Others', 'ex.mbx.tab.others']];
      const sect = (title, body, x, act, label) => `<div class="fsec" data-x="${x}"><h4>${title}</h4><div>${body}</div>${act ? `<button class="lnk" data-act="${act}" data-x="${x}">${label}</button>` : ''}</div>`;
      let body;
      if (X.mtab === 'general') body = sect('Email addresses', `<b>SMTP:</b> ${h(b.email)} <span class="muted">(primary)</span>${u ? u.aliases.map(a => `<br>smtp: ${h(a)}`).join('') : ''}<br>smtp: ${h(b.email.split('@')[0])}@brightwavesim.onmicrosoft.com`, 'ex.mbx.col.email') +
        sect('Recipient type', b.kind + (u && m.shared ? ' <span class="muted">(converted from a user mailbox)</span>' : ''), 'ex.mbx.col.type') + sect('Hide from global address list (GAL)', 'Off — the mailbox appears in the address book', 'ex.mbx.gal') +
        (u ? sect('Licence', u.licenses.length ? u.licenses.map(l => h(S.LICENSES.find(q => q.id === l).name)).join('<br>') : '<span class="muted">No licence assigned</span>' + (m.shared ? ' — fine for a shared mailbox under 50 GB' : ''), 'ex.mbx.licence', 'um365', 'Manage licences in Microsoft 365') : sect('Licence', 'None needed: a shared mailbox under 50 GB is free.', 'ex.mbx.licence'));
      else if (X.mtab === 'delegation') body = `<p class="cp-note" data-x="ex.mbx.tab.delegation">Delegation lets one person use another mailbox <b>with their own sign-in</b> — nobody shares a password.</p>
        <div class="fsec" data-x="ex.del.fullaccess"><h4>Read and manage (Full Access)</h4>${people(delList(b, 'fa'), 'fa', 'ex.del.fullaccess')}<button class="lnk" data-act="dadd" data-l="fa" data-x="ex.del.fullaccess">Add members</button></div>
        <div class="fsec" data-x="ex.del.sendas"><h4>Send as</h4>${b.s ? people(b.s.members, null, 'ex.del.sendas') + '<p class="muted">Follows the Full Access list: members of a shared mailbox are given both.</p>' : '<span class="muted">Nobody. A reply always shows the real sender.</span>'}</div>
        <div class="fsec" data-x="ex.del.sob"><h4>Send on behalf</h4>${people(delList(b, 'sob'), 'sob', 'ex.del.sob')}<button class="lnk" data-act="dadd" data-l="sob" data-x="ex.del.sob">Add members</button></div>`;
      else if (X.mtab === 'mailbox') body = `<div class="fsec" data-x="ex.mbx.col.size"><h4>Mailbox usage</h4><div class="ex-meter ${pct > 90 ? 'bad' : ''}"><i style="width:${Math.min(100, pct)}%"></i></div><p><b>${gb.toFixed(1)} GB</b> used of ${cap} GB (${Math.round(pct)}%) · ${(gb * 9100).toFixed(0)} items</p>
        ${pct > 90 ? `<div class="banner warn" data-x="ex.mbx.full">${fi('warn', 16)}<span>This mailbox is almost full. At ${cap - 0.5} GB the user can no longer send; at ${cap} GB incoming mail bounces back to the sender. Turn on the archive, or have them clear out large items.</span></div>` : ''}</div>
        ${sect('Quota thresholds', `Issue a warning at ${cap - 1} GB · Prohibit send at ${cap - 0.5} GB · Prohibit send and receive at ${cap} GB`, 'ex.mbx.quota')}
        ${sect('Mailbox archive', m.archive ? st('ok', 'success', 'Active — items older than 2 years move to the Online Archive') : 'None', 'ex.mbx.archive', 'archive', m.archive ? 'Disable archive' : 'Enable archive')}
        ${sect('Litigation hold', m.hold ? st('warn', 'lock', 'Enabled — nothing in this mailbox can be permanently deleted') : 'Disabled', 'ex.mbx.hold', 'hold', m.hold ? 'Disable litigation hold' : 'Enable litigation hold')}`;
      else body = (u ? sect('Email forwarding', u.forwardTo && S.obj(u.forwardTo) ? `Forwarding to <b>${h(S.obj(u.forwardTo).display)}</b> · ${m.keep ? 'a copy is kept in this mailbox' : 'no copy is kept in this mailbox'}` : 'No forwarding', 'ex.mbx.fwd', 'fwd', 'Manage email forwarding') +
        sect('Automatic replies', u.autoReply ? `On — "${h(u.autoReply)}"` : 'Off', 'ex.mbx.auto', 'auto', 'Manage automatic replies') +
        sect(m.shared ? 'Convert to regular mailbox' : 'Convert to shared mailbox', m.shared ? 'This mailbox was converted to a shared mailbox. Converting back needs a licence.' : 'Keep a leaver\'s mailbox available to colleagues without paying for a licence.', 'ex.mbx.convert', 'convert', m.shared ? 'Convert to regular mailbox' : 'Convert to shared mailbox') : `<div class="banner" data-x="ex.mbx.shared">${fi('info', 16)}<span>A shared mailbox has no user account you sign in with, so there is no forwarding or automatic reply to set per person here.</span></div>`) +
        sect('Message size restrictions', 'Sent messages: 35 MB · Received messages: 36 MB', 'ex.mbx.msgsize') + sect('Email apps', 'Outlook on the web: Enabled · Outlook desktop (MAPI): Enabled · Exchange ActiveSync: Enabled · IMAP: Disabled · POP3: Disabled', 'ex.mbx.apps');
      return `<div class="fhead"><span class="ava">${u ? h(initials(u)) : fi('mail', 22)}</span><div><h2>${h(b.name)}</h2><p>${b.kind} · ${h(b.email)}</p></div></div>${tabs(T, X.mtab, 'mtab')}${body}`;
    }
    if (f.kind === 'trace') {
      const m = traceOf(f.id);
      if (!m) return '';
      const s = tStatus(m), q = m.q && quarOf(m.q);
      return `<h2 class="cp-fh">${h(m.subj)}</h2><p data-x="ex.trace.s.${s.toLowerCase()}">${tChip(s)}</p>
        ${kv([['Sender', h(m.from), 'ex.trace.senders'], ['Recipient', h(m.to), 'ex.trace.recipients'], ['Received', when(m.at), 'ex.trace.col.date'], ['Message ID', `<span class="cp-mono">${h(m.mid)}</span>`, 'ex.trace.mid'], ['Message size', sizeTxt(m.kb)], ['From IP', m.from.endsWith(S.MAIL) ? '—' : m.ip], ['Direction', m.from.endsWith(S.MAIL) ? (m.to.endsWith(S.MAIL) ? 'Intra-org' : 'Outbound') : 'Inbound', 'ex.trace.direction']])}
        ${m.fix && s !== 'Delivered' ? `<div class="banner warn" data-x="ex.trace.fix">${fi('info', 16)}<span><b>How to fix it:</b> ${h(m.fix)}</span></div>` : ''}
        ${q && q.status === 'Needs review' ? `<div class="banner" data-x="ex.nav.quarantine">${fi('shield', 16)}<span>This message is waiting in quarantine. <button class="lnk" data-act="toquar" data-id="${q.id}">Review it in quarantine</button></span></div>` : ''}
        <h4 class="fh" data-x="ex.trace.events">Message events</h4><div class="ex-tl" data-x="ex.trace.events">${events(m).map(e => `<div class="${/Fail|Delete/.test(e[1]) ? 'bad' : /Defer|Quarantine/.test(e[1]) ? 'warn' : ''}"><time>${new Date(e[0]).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</time><b>${e[1]}</b><span>${h(e[2])}</span></div>`).join('')}</div>`;
    }
    if (f.kind === 'rule') {
      const r = ex.rules.find(q => q.id === f.id);
      return `<div class="fhead"><span class="ava">${fi('rule', 22)}</span><div><h2>${h(r.name)}</h2><p>Mail flow rule · priority ${r.pri} · ${r.on ? 'Enabled' : 'Disabled'}</p></div></div>
        <div class="fsec" data-x="ex.rule.cond"><h4>Apply this rule if</h4><div>${r.cond}</div></div><div class="fsec" data-x="ex.rule.act"><h4>Do the following</h4><div>${r.act}</div></div><div class="fsec" data-x="ex.rule.exc"><h4>Except if</h4><div>${r.exc}</div></div>
        <div class="fsec" data-x="ex.rule.status"><h4>Rule status</h4><div>${sw(r.on, 'rule', r.id, 'ex.rule.status')} ${r.on ? 'Enabled' : 'Disabled'}</div></div>`;
    }
    const q = quarOf(f.id), m = q && traceOf(q.trace);
    if (!q || q.status === 'Deleted') return '';
    const auth = v => v === 'pass' ? st('ok', 'success', 'pass') : `<span class="st bad">${fi('error', 15)}${v}</span>`;
    return `<h2 class="cp-fh">${h(m.subj)}</h2><p>${q.status === 'Released' ? st('ok', 'success', 'Released') : st('warn', 'warn', 'Needs review')} · ${q.reason}</p>
      <div class="factions">${cmd('qrelease', 'mail', 'Release email', 'ex.q.release', q.status === 'Released' ? 'disabled' : '')}${cmd('qpreview', 'eye', X.prev ? 'Hide preview' : 'Preview message', 'ex.q.preview')}${cmd('qdelete', 'trash', 'Delete from quarantine', 'ex.q.delete')}${cmd('qblock', 'block', 'Block sender', 'ex.q.block')}</div>
      ${q.reason === 'Malware' || q.reason === 'High confidence phish' ? `<div class="banner warn" data-x="ex.q.r.${q.reason === 'Malware' ? 'malware' : 'hiphish'}">${fi('warn', 16)}<span>Only administrators can release this kind of message, and it is almost never right to. Look at the evidence below first.</span></div>` : ''}
      ${X.prev ? `<h4 class="fh" data-x="ex.q.preview">Message preview <span class="muted">(plain text — links and pictures are disabled)</span></h4><pre class="ex-prev" data-x="ex.q.preview">${h(q.body)}</pre>${q.urls.length ? `<p data-x="ex.q.urls"><b>Links in the message:</b><br>${q.urls.map(u => `<code>${h(u)}</code>`).join('<br>')}</p>` : ''}${q.att.length ? `<p data-x="ex.q.att"><b>Attachments:</b> ${q.att.map(h).join(', ')}</p>` : ''}` : ''}
      <h4 class="fh">Quarantine details</h4>${kv([['Received', when(m.at), 'ex.q.col.time'], ['Expires', when(m.at + 30 * DAY), 'ex.q.expires'], ['Quarantine reason', q.reason, 'ex.q.col.reason'], ['Policy type', q.policy, 'ex.q.col.policy'], ['Policy name', h(q.pname), 'ex.q.col.policy'], ['Recipients', h(m.to), 'ex.trace.recipients'], ['Release status', q.status, 'ex.q.col.status']])}
      <h4 class="fh" data-x="ex.q.auth">Email details</h4>${kv([['Sender address', h(m.from), 'ex.trace.senders'], ['Sender IP', m.ip], ['Detection technology', h(q.tech), 'ex.q.tech'], ['SPF', auth(q.spf), 'ex.q.auth'], ['DKIM', auth(q.dkim), 'ex.q.auth'], ['DMARC', auth(q.dmarc), 'ex.q.auth'], ['Message ID', `<span class="cp-mono">${h(m.mid)}</span>`, 'ex.trace.mid']])}`;
  }

  const xb = () => mbxList().find(q => q.id === X.fly.id);
  const XA = {
    fly(d) { X.fly = { kind: d.kind, id: d.id, wide: d.kind === 'trace' || d.kind === 'quar' }; X.mtab = 'general'; X.prev = false; S.render('exchange'); },
    mtab(d) { X.mtab = d.id; S.render('exchange'); },
    tom365() { S.go('m365'); },
    um365() { const b = xb(); if (b && b.u && S.m365Show) S.m365Show(b.u.id); },
    toquar(d) { X.page = 'quarantine'; X.bar = null; X.fly = { kind: 'quar', id: d.id, wide: true }; X.prev = false; S.render('exchange'); },
    trsearch() { X.tr.ran = true; X.fly = null; S.explain('ex.trace.search', true); S.render('exchange'); },
    trclear() { X.tr = { from: '', to: '', range: 48, status: 'all', mid: '', ran: false }; X.fly = null; S.render('exchange'); },
    addshared() { S.explain('ex.mbx.addshared', true); S.alert('Add a shared mailbox', 'Shared mailboxes are created in the <b>Microsoft 365 admin center</b> (Teams &amp; groups › Shared mailboxes › Add a shared mailbox). Once it exists you manage who can open it here, on its Delegation tab.', 'fluent'); },
    rule(d) {
      const r = S.ext('exchange').rules.find(q => q.id === d.id);
      const go = () => { r.on = !r.on; S.did(`Mail flow rule "${r.name}" ${r.on ? 'enabled' : 'disabled'}`, `<p>Transport rules are evaluated for every message in priority order. The change applies to new mail within a few minutes; messages already delivered are not touched.</p>${r.id === 'r-fwd' && !r.on ? '<p><gl-i class=warn></gl-i> Automatic forwarding to outside addresses is how a compromised mailbox is quietly copied to an attacker. This rule was the safety net.</p>' : ''}`); xBar(r.on ? 'ok' : 'warn', `Rule <b>${h(r.name)}</b> is now ${r.on ? 'enabled' : 'disabled'}.`); S.commit(); };
      if (r.on) S.confirm('Disable rule', `Do you want to disable the rule "<b>${h(r.name)}</b>"? It will stop acting on new mail.`, go, 'fluent'); else go();
    },
    dadd(d) {
      const b = xb(), list = delList(b, d.l), what = d.l === 'fa' ? 'Full Access' : 'Send on behalf';
      S.pick({
        title: `Add ${what} — ${b.name}`, theme: 'fluent', items: S.m365Users().filter(u => S.hasMailbox(u) && u.id !== b.id && !list.includes(u.id)).map(u => ({ id: u.id, label: u.display, sub: S.upn(u) })),
        onPick: ids => {
          ids.forEach(id => list.push(id));
          const names = ids.map(id => S.obj(id).display).join(', ');
          S.did(`Gave ${names} ${what} to ${b.name}`, d.l === 'fa' ? `<p>${h(names)} can now open <b>${h(b.email)}</b> and read, file and delete everything in it${b.s ? ', and reply as that address (Send As)' : ''}.</p><p>Outlook adds the mailbox to their folder list by itself (auto-mapping) — usually within an hour, after a restart of Outlook. Nobody is given a password: they use their own sign-in.</p>` : `<p>${h(names)} can now send mail that shows as <i>"${h(S.obj(ids[0]).display)} on behalf of ${h(b.name)}"</i>. The recipient sees both names — unlike Send As, where only the mailbox's name is shown.</p>`);
          xBar('ok', `${what} permission saved for <b>${h(b.name)}</b>.`); S.commit();
        }
      });
    },
    drm(d) {
      const b = xb(), list = delList(b, d.l), u = S.obj(d.id), i = list.indexOf(d.id);
      if (i < 0) return;
      list.splice(i, 1);
      S.did(`Removed ${u.display}'s ${d.l === 'fa' ? 'Full Access' : 'Send on behalf'} to ${b.name}`, `<p>${h(u.display)} can no longer ${d.l === 'fa' ? 'open the mailbox. It disappears from their Outlook after the next restart.' : 'send on behalf of this mailbox.'}</p>`);
      xBar('ok', `Permission removed for <b>${h(u.display)}</b>.`); S.commit();
    },
    fwd() {
      const u = xb().u, m = mx(u.id);
      S.modal({
        title: 'Manage email forwarding', theme: 'fluent', width: 480,
        body: `<div class="ffrm"><label data-x="ex.mbx.fwd">Forward all emails sent to this mailbox to<select id="fw"><option value="">(no forwarding)</option>${S.m365Users().filter(q => q.id !== u.id && S.hasMailbox(q)).map(q => `<option value="${q.id}" ${u.forwardTo === q.id ? 'selected' : ''}>${h(q.display)}</option>`).join('')}</select></label><label class="ck" data-x="ex.mbx.fwd.keep"><input type="checkbox" id="fk" ${m.keep ? 'checked' : ''}><span>Keep a copy of forwarded email in this mailbox</span></label><p class="muted">Forwarding to an address outside the company is blocked by policy.</p></div>`,
        buttons: [{ label: 'Save', primary: true, onClick: mm => {
          u.forwardTo = mm.$('#fw').value || null; m.keep = mm.$('#fk').checked;
          const to = S.obj(u.forwardTo);
          S.did(to ? `Forwarding ${u.display}'s email to ${to.display}` : `Turned off forwarding for ${u.display}`, to ? `<p>Exchange set <code>ForwardingSmtpAddress</code> on the mailbox. Everything sent to ${h(u.first)} is now also delivered to ${h(to.display)}${m.keep ? ', and a copy stays in the original mailbox (<code>DeliverToMailboxAndForward</code>)' : ' and <b>no copy</b> is kept — the original mailbox stays empty'}.</p><p>Run a message trace on a new message and you will see the extra "Redirect" event.</p>` : '<p>New mail is delivered to the mailbox only. Mail that was already forwarded stays where it went.</p>');
          xBar('ok', `Email forwarding for <b>${h(u.display)}</b> was ${to ? 'saved' : 'turned off'}.`); S.commit();
        } }, { label: 'Cancel' }]
      });
    },
    auto() {
      const u = xb().u;
      S.modal({
        title: 'Manage automatic replies', theme: 'fluent', width: 480, body: `<div class="ffrm"><label data-x="ex.mbx.auto">Reply automatically with this message (leave empty to turn off)<textarea id="ar" rows="5">${h(u.autoReply)}</textarea></label><p class="muted">Sent once to each sender, inside and outside the organization.</p></div>`,
        buttons: [{ label: 'Save', primary: true, onClick: mm => { u.autoReply = mm.$('#ar').value.trim(); S.did(`${u.autoReply ? 'Turned on' : 'Turned off'} automatic replies for ${u.display}`, '<p>The "out of office" message. An administrator sets it when someone is away unexpectedly and cannot do it themselves. Each sender gets it once, so nobody is flooded.</p>'); xBar('ok', `Automatic replies for <b>${h(u.display)}</b> were ${u.autoReply ? 'turned on' : 'turned off'}.`); S.commit(); } }, { label: 'Cancel' }]
      });
    },
    convert() {
      const b = xb(), u = b.u, m = mx(u.id);
      if (m.shared && !S.hasMailbox(u)) { S.explain('ex.mbx.convert', true); return S.alert('A licence is needed first', 'A regular (user) mailbox must have an Exchange Online licence. Assign one to this user in the Microsoft 365 admin center, then convert the mailbox back.', 'fluent', 'error'); }
      S.confirm(m.shared ? 'Convert to regular mailbox' : 'Convert to shared mailbox', m.shared ? `Convert <b>${h(b.email)}</b> back to a regular user mailbox?` : `Convert <b>${h(b.email)}</b> to a shared mailbox?<br><br>All email, calendar and contacts are kept. Afterwards you can remove the user's licence and give colleagues access on the Delegation tab.`, () => {
        m.shared = !m.shared;
        S.did(`Converted ${u.display}'s mailbox to a ${m.shared ? 'shared' : 'regular'} mailbox`, m.shared ? `<p>The mailbox type changed from <code>UserMailbox</code> to <code>SharedMailbox</code>. Nothing in it was touched.</p><p>This is the standard last step for a <b>leaver</b>: a shared mailbox under 50 GB needs no licence, so the licence can go back in the pool while the manager keeps access to old email. Order matters — convert <i>first</i>, then remove the licence. Remove the licence first and the mailbox is deleted after 30 days.</p>` : '<p>The mailbox is a user mailbox again and needs its licence to keep working.</p>');
        xBar('ok', `<b>${h(b.email)}</b> is now a ${m.shared ? 'shared' : 'regular'} mailbox.`); S.commit();
      }, 'fluent');
    },
    archive() {
      const b = xb(), m = mx(b.id);
      m.archive = !m.archive;
      S.did(`${m.archive ? 'Enabled' : 'Disabled'} the archive mailbox for ${b.name}`, m.archive ? '<p>A second mailbox — the <b>Online Archive</b> — was added alongside the main one. The default retention policy moves items older than two years into it automatically, which frees space in the main mailbox without deleting anything. The user sees it as an extra folder tree in Outlook.</p><p>The first move runs within a day or so, not instantly.</p>' : '<p>The archive was disabled. Its contents are kept for 30 days in case it is switched back on.</p>');
      xBar('ok', `Archive ${m.archive ? 'enabled' : 'disabled'} for <b>${h(b.name)}</b>.`); S.commit();
    },
    hold() {
      const b = xb(), m = mx(b.id);
      const go = () => { m.hold = !m.hold; S.did(`${m.hold ? 'Enabled' : 'Disabled'} litigation hold on ${b.name}`, m.hold ? '<p>Everything in the mailbox — including items the user deletes or edits — is now preserved invisibly until the hold is removed. The user notices nothing.</p><p>Holds are placed on the instruction of HR or legal, never on a technician\'s own initiative, and you do not discuss them with the user.</p>' : '<p>The hold was removed. Deleted items are purged again on the normal schedule.</p>'); xBar('ok', `Litigation hold ${m.hold ? 'enabled' : 'disabled'} for <b>${h(b.name)}</b>.`); S.commit(); };
      if (m.hold) S.confirm('Disable litigation hold', 'Items that were being preserved may be permanently deleted once the hold is removed. Only do this on written instruction from HR or legal.<br><br>Disable the hold?', go, 'fluent'); else go();
    },
    qpreview() { X.prev = !X.prev; S.render('exchange'); },
    qrelease() {
      const q = quarOf(X.fly.id), m = traceOf(q.trace);
      S.modal({
        title: 'Release email to recipient inboxes', theme: 'fluent', width: 500,
        body: `<div class="ffrm">${q.reason === 'Malware' || q.reason === 'High confidence phish' ? `<div class="banner warn">${fi('warn', 16)}<span>This message was held as <b>${q.reason.toLowerCase()}</b>. Releasing it puts it in a colleague's inbox, where they will trust it.</span></div>` : ''}
          <label class="ck" data-x="ex.q.release"><input type="radio" name="rl" checked><span>Release to all recipients<br><span class="muted">${h(m.to)}</span></span></label><label class="ck" data-x="ex.q.release"><input type="radio" name="rl"><span>Release to one or more of the original recipients of the email</span></label>
          <label class="ck" data-x="ex.q.report"><input type="checkbox" id="rf"><span>Submit the message to Microsoft to improve detection (false positive)</span></label></div>`,
        buttons: [{ label: 'Release message', primary: true, onClick: mm => {
          const fp = mm.$('#rf').checked, good = q.id === 'q1';
          q.status = 'Released'; q.at = now();
          S.did(`Released "${m.subj}" from quarantine`, `<p>The message left quarantine and was delivered to ${h(m.to)}. The message trace for it now ends in <b>Delivered</b>.</p>` + (good ? '<p><gl-i class=ok></gl-i> Good call. The evidence said genuine: SPF, DKIM and DMARC all passed, it came from a customer domain your company already writes to, and it was a reply inside an existing conversation.</p>' : `<p><gl-i class=warn></gl-i> Look again at the evidence: <b>${h(q.tech)}</b>, SPF ${q.spf}, DMARC ${q.dmarc}. This one was not a mistake by the filter. In real life you would now be pulling it back out of the inbox and warning the user.</p>`) + (fp ? '<p>You also reported it to Microsoft as a false positive, which trains the filter and adds a temporary allow entry.</p>' : ''));
          xBar(good ? 'ok' : 'warn', `Message released to <b>${h(m.to)}</b>.`); S.commit();
        } }, { label: 'Cancel' }]
      });
    },
    qdelete() {
      const q = quarOf(X.fly.id), m = traceOf(q.trace);
      S.confirm('Delete from quarantine', `Delete "<b>${h(m.subj)}</b>" from quarantine?<br><br>The message is permanently deleted and cannot be released afterwards.`, () => {
        q.status = 'Deleted'; q.at = now(); X.fly = null;
        S.did(`Deleted "${m.subj}" from quarantine`, `<p>The message is gone for good; the recipient never saw it.${q.id === 'q1' ? ' <gl-i class=warn></gl-i> This one looked genuine (all authentication checks passed, a reply in an existing thread). The customer will have to send it again.' : ' For real phishing or malware this is the right ending.'}</p>`);
        xBar('ok', 'The message was deleted from quarantine.'); S.commit();
      }, 'fluent');
    },
    qblock() {
      const q = quarOf(X.fly.id), m = traceOf(q.trace), ex = S.ext('exchange');
      if (ex.blocked.includes(m.from)) { xBar('info', `<b>${h(m.from)}</b> is already on the block list.`); return S.render('exchange'); }
      S.confirm('Block sender', `Add <b>${h(m.from)}</b> to the Tenant Allow/Block List?<br><br>Future mail from this address to anyone in the organization is quarantined as high confidence spam.`, () => {
        ex.blocked.push(m.from);
        S.did(`Blocked sender ${m.from}`, `<p>The address was added to the <b>Tenant Allow/Block List</b>, which applies to every mailbox. Entries expire after 30 days unless you choose otherwise.</p>${q.id === 'q1' ? '<p><gl-i class=warn></gl-i> This sender is a real customer. Their next order confirmation will be quarantined too.</p>' : '<p>Attackers change sending addresses constantly, so a block is tidy-up, not protection. The filters and user awareness do the real work.</p>'}`);
        xBar('ok', `<b>${h(m.from)}</b> was added to the block list.`); S.commit();
      }, 'fluent');
    }
  };

  portal({
    id: 'exchange', name: 'Exchange admin center', host: 'admin.exchange.microsoft.com', x: 'ex', ui: X, nav: XNAV, pages: XP, acts: XA, fly: xFly, hint: 'Search mailboxes and settings',
    meta: () => X.page === 'quarantine' ? ['Quarantine - Microsoft Defender', XMETA.quarantine[1], XMETA.quarantine[2]] : XMETA[X.page],
    search(q) { X.page = 'mailboxes'; X.mq = q; X.fly = null; S.render('exchange'); },
    wire(root) {
      live(root, '#exq', v => X.mq = v, '#exmbx', () => mbxRows() || '<tr class="empty"><td colspan="5">No mailboxes match.</td></tr>');
      root.querySelectorAll('[data-tf]').forEach(i => { i.oninput = i.onchange = () => { const k = i.dataset.tf; X.tr[k] = k === 'range' ? +i.value : i.value; }; i.onkeydown = e => { if (e.key === 'Enter') XA.trsearch(); }; });
    }
  });

  // ===========================================================================
  // 3. MICROSOFT INTUNE ADMIN CENTER — every laptop and phone the company manages
  // ===========================================================================
  const I = { page: 'home', closed: {}, navMin: false, bar: null, fly: null, shown: null, dev: null, dtab: 'overview', q: '', key: {} };
  const iBar = (kind, html) => { I.bar = { kind, html }; };
  S.extSeed.intune = () => {
    const t = now();
    return {
      // Phones and tablets. (Windows PCs are not listed here: they come from Active Directory's computers.)
      mobiles: [
        { id: 'mb-priya', name: 'Priya’s iPhone', plat: 'iOS/iPadOS', model: 'iPhone 15', osv: '17.6.1', owner: 'Corporate', user: 'u-priya', serial: 'F2LXK0Q1PN', at: t - 2 * HOUR, why: [] },
        { id: 'mb-daniel', name: 'Daniel’s iPhone', plat: 'iOS/iPadOS', model: 'iPhone 14', osv: '17.5.1', owner: 'Corporate', user: 'u-daniel', serial: 'DX3QW81LMF', at: t - 5 * HOUR, why: [] },
        { id: 'mb-grace', name: 'Grace’s iPad', plat: 'iOS/iPadOS', model: 'iPad Air (5th generation)', osv: '16.7.2', owner: 'Corporate', user: 'u-grace', serial: 'GG7T2Y5KQ1', at: t - 9 * HOUR, why: ['mos'] },           // operating system too old
        { id: 'mb-carlos', name: 'Carlos_AndroidForWork_3/14/2024', plat: 'Android', model: 'Samsung Galaxy A54', osv: '14', owner: 'Corporate', user: 'u-carlos', serial: 'R5CW30ABCDE', at: t - 3 * HOUR, why: [] },
        { id: 'mb-fatima', name: 'Fatima_Android_9/2/2024', plat: 'Android', model: 'Google Pixel 8', osv: '15', owner: 'Personal', user: 'u-fatima', serial: '3A281FDJH000XY', at: t - HOUR, why: [] },                   // her own phone (BYOD)
        { id: 'mb-emma', name: 'Emma’s iPhone', plat: 'iOS/iPadOS', model: 'iPhone 12', osv: '17.4', owner: 'Personal', user: 'u-emma', serial: 'C8QF4N2HJ7', at: t - 43 * DAY, why: [], dead: true }                       // the old phone she replaced: never checks in again
      ],
      snap: {},      // computerId -> { at, why, osv }: what Intune saw the last time that PC checked in
      acts: [],      // device actions: { dev, action, status, at }
      pend: {},      // deviceId -> 'Wipe pending' / 'Retire pending' …
      gone: [],      // devices deleted from Intune
      rot: {}        // computerId -> how many times its BitLocker key was rotated
    };
  };
  const MINOS = '10.0.22631.4890';
  // Reasons a device can be non-compliant: [setting, policy, what is wrong, how to fix it]
  const WHY = {
    os: ['Minimum OS version', 'BW - Windows 11 compliance', 'The device is below the minimum Windows build (' + MINOS + ').', 'Install the waiting Windows updates on the PC (Settings › Windows Update), restart it, then press Sync here.'],
    bl: ['Require BitLocker', 'BW - Windows 11 compliance', 'The system drive is not encrypted with BitLocker.', 'Turn on BitLocker on the PC so a lost laptop cannot be read, then press Sync here.'],
    active: ['Is active', 'Default Device Compliance Policy', 'The device has not checked in with Intune for more than 30 days.', 'Get the device back online and press Sync. If it no longer exists (replaced, lost, sold), Retire or Delete it.'],
    mos: ['Minimum OS version', 'BW - iOS compliance', 'The device is below the minimum iOS/iPadOS version (17.0).', 'Ask the user to update: Settings › General › Software Update. The device reports in by itself afterwards.']
  };
  // What a PC would report if it checked in right now (the facts are shared with the Windows tools)
  function pcWhy(c) { const p = S.pcx(c.id), w = []; if (p.updates === 'due') w.push('os'); if (!p.bitlocker) w.push('bl'); return w; }
  function snapOf(c) {
    const x = S.ext('intune');
    if (!x.snap[c.id]) { const last = c.lastLogon ? Date.parse(c.lastLogon) : now(), n = hash(c.id); x.snap[c.id] = { at: now() - last > 2 * DAY ? last : now() - (1 + n % 8) * HOUR - (n % 50) * MIN, why: pcWhy(c), osv: S.osBuild(c) }; }
    return x.snap[c.id];
  }
  // Every managed device, PCs and mobiles, in one shape
  function iDevices() {
    const x = S.ext('intune');
    const pcs = S.all('computer').filter(c => !S.isServer(c) && !x.gone.includes(c.id)).map(c => { const s = snapOf(c); return { id: c.id, pc: c, name: c.name, plat: 'Windows', osv: s.osv, owner: 'Corporate', user: c.user, at: s.at, why: s.why, model: c.id === S.MYPC ? 'OptiPlex 7010' : 'Latitude 5440', maker: 'Dell Inc.', serial: hex('sn' + c.id, 7).toUpperCase() }; });
    const mob = x.mobiles.filter(m => !x.gone.includes(m.id)).map(m => ({ id: m.id, mob: m, name: m.name, plat: m.plat, osv: m.osv, owner: m.owner, user: m.user, at: m.at, why: m.why, model: m.model, maker: /iP/.test(m.model) ? 'Apple' : m.model.split(' ')[0], serial: m.serial }));
    return pcs.concat(mob);
  }
  function iWhy(d) { const dd = d.at != null ? d : iDevices().find(q => q.id === d.id) || { at: now(), why: [] }; return dd.why.concat(now() - dd.at > 30 * DAY ? ['active'] : []); }
  function iState(d) { return iWhy(d).length ? 'Not compliant' : 'Compliant'; }
  const iDev = id => iDevices().find(d => d.id === id);
  const iOnline = d => d.pc ? d.pc.online && !d.pc.issues.dhcp : !d.mob.dead;
  const compChip = d => iState(d) === 'Compliant' ? st('ok', 'success', 'Compliant') : `<span class="st bad">${fi('error', 15)}Not compliant</span>`;
  const iLog = (d, action, status) => S.ext('intune').acts.unshift({ dev: d.id, action, status, at: now() });
  // A BitLocker recovery password is 8 groups of 6 digits, and every group divides by 11
  const blKey = c => { const r = S.ext('intune').rot[c.id] || 0, s = []; for (let i = 0; i < 8; i++) s.push(String((hash(c.id + ':' + r + ':' + i) % 65536) * 11).padStart(6, '0')); return s.join('-'); };
  const blId = c => guid('bl' + c.id + (S.ext('intune').rot[c.id] || 0)).toUpperCase();
  function iDevRows(plat) {
    const q = I.q.toLowerCase(), x = S.ext('intune');
    return iDevices().filter(d => (!plat || d.plat === plat) && (!q || (d.name + ' ' + ((S.obj(d.user) || {}).display || '') + ' ' + d.serial).toLowerCase().includes(q)))
      .map(d => { const u = S.obj(d.user); return `<tr data-act="dev" data-id="${d.id}" data-x="${d.pc ? 'it.dev.row' : 'it.dev.mobile'}"><td>${coin(d.pc ? 'device' : 'phone')}<span class="lnk">${h(d.name)}</span>${x.pend[d.id] ? ` <span class="chip prog">${x.pend[d.id]}</span>` : ''}</td><td>Intune</td><td>${d.owner}</td><td class="nowrap">${compChip(d)}</td><td>${d.plat}</td><td class="cp-mono">${h(d.osv)}</td><td class="nowrap">${when(d.at)}</td><td>${u ? h(u.display) : 'None'}</td></tr>`; }).join('');
  }
  const DEVHEAD = [['Device name', 'it.dev.col.name'], ['Managed by', 'it.dev.col.managedby'], ['Ownership', 'it.dev.col.ownership'], ['Compliance', 'it.dev.col.compliance'], ['OS', 'it.dev.col.os'], ['OS version', 'it.dev.col.osversion'], ['Last check-in', 'it.dev.col.checkin'], ['Primary user UPN', 'it.dev.col.user']];
  const devList = (title, plat, sub) => `${crumbs(['Home', 'home'], ['Devices', 'devices'], title)}<h1>Devices | ${title}</h1><p class="m3-sub">${sub}</p>
    <div class="m3-cmd">${cmd('refresh', 'refresh', 'Refresh', 'it.refresh')}${cmd('export', 'down', 'Export', 'it.export')}${cmd('bulk', 'more', 'Bulk device actions', 'it.bulk')}<span class="grow"></span><label class="m3-in" data-x="it.dev.search">${fi('search', 16)}<input type="text" id="itq" placeholder="Search by device name, user or serial" value="${h(I.q)}"></label></div>
    ${table(DEVHEAD, iDevRows(plat), 'No devices found.', 'itdevs')}`;

  // The remote actions on a device's page: [id, label, icon, which devices allow it]
  const win = d => !!d.pc, mobile = d => !!d.mob, corp = d => d.owner === 'Corporate';
  const DACTS = [
    ['retire', 'Retire', 'signout', () => true], ['wipe', 'Wipe', 'wipe', corp], ['delete', 'Delete', 'trash', () => true], ['lock', 'Remote lock', 'lock', mobile], ['sync', 'Sync', 'sync', () => true], ['passcode', 'Reset passcode', 'key', d => mobile(d) && corp(d)], ['restart', 'Restart', 'restart', d => win(d) || corp(d)],
    ['fresh', 'Fresh Start', 'refresh', win], ['autopilot', 'Autopilot Reset', 'device', win], ['quick', 'Quick scan', 'scan', win], ['full', 'Full scan', 'scan', win], ['rotate', 'Rotate BitLocker keys', 'key', win], ['locate', 'Locate device', 'pin', d => win(d) || corp(d)], ['diag', 'Collect diagnostics', 'down', win]
  ];
  const POLICIES = [
    { id: 'cp-win', name: 'BW - Windows 11 compliance', plat: 'Windows', set: [['Require BitLocker', 'bl'], ['Require Secure Boot to be enabled on the device', ''], ['Require Trusted Platform Module (TPM)', ''], ['Minimum OS version: ' + MINOS, 'os'], ['Firewall', ''], ['Microsoft Defender Antimalware', ''], ['Microsoft Defender Antimalware security intelligence up-to-date', '']] },
    { id: 'cp-ios', name: 'BW - iOS compliance', plat: 'iOS/iPadOS', set: [['Jailbroken devices: Block', ''], ['Minimum OS version: 17.0', 'mos'], ['Require a password to unlock mobile devices', ''], ['Maximum minutes of inactivity before password is required: 5', '']] },
    { id: 'cp-and', name: 'BW - Android compliance', plat: 'Android', set: [['Rooted devices: Block', ''], ['Minimum OS version: 13', ''], ['Require encryption of data storage on device', ''], ['Require a password to unlock mobile devices', '']] },
    { id: 'cp-def', name: 'Default Device Compliance Policy', plat: 'All', set: [['Has a compliance policy assigned', ''], ['Is active', 'active'], ['Enrolled user exists', '']] }
  ];
  const PROFILES = [
    ['BW - BitLocker (silent enable)', 'Windows', 'Endpoint protection', 'Turns on BitLocker without asking the user and stores the recovery key in Entra ID.', 'bl'], ['BW - Wi-Fi Brightwave-Corp', 'Windows', 'Wi-Fi', 'Connects to the office Wi-Fi with a device certificate — no password for users to know or share.', ''],
    ['BW - Edge baseline', 'Windows', 'Settings catalog', 'Home page, password manager and SmartScreen settings for Microsoft Edge.', ''], ['BW - Update ring (Broad)', 'Windows', 'Update rings', 'Quality updates after 3 days, feature updates after 30; restart outside 08:00–18:00.', 'os'],
    ['BW - iOS restrictions', 'iOS/iPadOS', 'Device restrictions', 'Blocks backup of work data to personal iCloud; requires a 6-digit passcode.', ''], ['BW - Outlook email profile', 'iOS/iPadOS', 'Email', 'Sets up the work mailbox in Outlook mobile automatically.', '']
  ];
  const APPS = [
    ['Microsoft 365 Apps for enterprise', 'Microsoft 365 Apps (Windows 10 and later)', 'Required · All Staff', 'm365'], ['Company Portal', 'Microsoft Store app (new)', 'Required · All devices', 'portal'], ['Microsoft Teams', 'Microsoft 365 Apps (Windows 10 and later)', 'Required · All Staff', 'teams'],
    ['Microsoft Defender for Endpoint', 'Windows app (Win32)', 'Required · All devices', 'defender'], ['BW Dispatch 4.2', 'Line-of-business app (.msi)', 'Required · Operations Team', 'lob'], ['Microsoft Outlook', 'iOS store app · Managed Google Play', 'Required · mobile devices', 'outlook']
  ];
  // Install result of an app on one device (the dispatch app failed on BW-LT-004)
  const appState = (a, d) => a[3] === 'outlook' ? (d.mob ? (d.mob.dead ? 'Pending' : 'Installed') : null) : !d.pc ? (a[3] === 'portal' ? 'Installed' : null) : a[3] === 'lob' ? ((S.obj(d.user) || {}).dept !== 'Operations' && d.id !== 'c-lt004' ? null : d.id === 'c-lt004' ? 'Failed' : 'Installed') : d.id === 'c-lt009' ? 'Pending' : 'Installed';

  const INAV = [
    { id: 'home', label: 'Home', icon: 'home', x: 'it.nav.home' }, { id: 'dash', label: 'Dashboard', icon: 'chart', x: 'it.nav.dash' },
    { label: 'Devices', icon: 'device', x: 'it.nav.devsec', kids: [{ id: 'devices', label: 'All devices', x: 'it.nav.devices' }, { id: 'windows', label: 'Windows', x: 'it.nav.windows' }, { id: 'ios', label: 'iOS/iPadOS', x: 'it.nav.ios' }, { id: 'android', label: 'Android', x: 'it.nav.android' }, { id: 'comp', label: 'Compliance policies', x: 'it.nav.comp' }, { id: 'config', label: 'Configuration profiles', x: 'it.nav.config' }] },
    { label: 'Apps', icon: 'app', x: 'it.nav.appsec', kids: [{ id: 'apps', label: 'All apps', x: 'it.nav.apps' }] },
    { id: 'sec', label: 'Endpoint security', icon: 'shield', x: 'it.nav.sec' }, { id: 'users', label: 'Users', icon: 'person', x: 'it.nav.users' }, { id: 'tenant', label: 'Tenant administration', icon: 'gear', x: 'it.nav.tenant' }
  ];
  const IMETA = {
    home: ['Home', '/#home'], dash: ['Dashboard', '/#dashboard'], devices: ['All devices', '/#view/Microsoft_Intune_DeviceSettings/DevicesMenu/~/mDMDevicesPreview'], windows: ['Windows devices', '/#view/Microsoft_Intune_DeviceSettings/DevicesWindowsMenu/~/windowsDevices'],
    ios: ['iOS/iPadOS devices', '/#view/Microsoft_Intune_DeviceSettings/DevicesIosMenu/~/iosDevices'], android: ['Android devices', '/#view/Microsoft_Intune_DeviceSettings/DevicesAndroidMenu/~/androidDevices'], comp: ['Compliance policies', '/#view/Microsoft_Intune_DeviceSettings/DevicesMenu/~/compliance'],
    config: ['Configuration profiles', '/#view/Microsoft_Intune_DeviceSettings/DevicesMenu/~/configuration'], apps: ['All apps', '/#view/Microsoft_Intune_Apps/MainMenu/~/allApps'], sec: ['Endpoint security', '/#view/Microsoft_Intune_Workflows/SecurityManagementMenu/~/overview'],
    users: ['Users', '/#view/Microsoft_AAD_UsersAndTenants/UserManagementMenuBlade/~/AllUsers'], tenant: ['Tenant admin', '/#view/Microsoft_Intune_DeviceSettings/TenantAdminMenu/~/tenantStatus']
  };

  const IP = {
    home() {
      const ds = iDevices(), bad = ds.filter(d => iState(d) !== 'Compliant');
      return `<h1>Microsoft Intune admin center</h1><p class="m3-sub">Manage the laptops, phones and tablets that touch ${h(S.COMPANY)} data — wherever they are.</p>
        ${bad.length ? `<div class="mbar warn" data-x="it.dev.col.compliance">${fi('warn', 16)}<span><b>${bad.length} device${bad.length > 1 ? 's are' : ' is'} not compliant:</b> ${bad.map(d => h(d.name)).join(', ')}.</span><button class="lnk" data-act="page" data-id="devices">View devices</button></div>` : ''}
        <div class="m3-cards">
          <div class="m3-card" data-x="it.home.status"><h3>Status</h3><p>${st('ok', 'success', 'Tenant status: Healthy')}</p><p>${st('ok', 'success', 'Connector status: Healthy')}</p><p>${st('warn', 'warn', 'Apple MDM push certificate expires in 61 days')}</p><div class="m3-card-actions"><button class="lnk" data-act="page" data-id="tenant">Tenant administration</button></div></div>
          <div class="m3-card" data-x="it.nav.devices"><h3>Devices</h3><p><b>${ds.length}</b> enrolled · <b>${ds.filter(d => d.pc).length}</b> Windows · <b>${ds.filter(d => d.mob).length}</b> mobile</p><div class="m3-card-actions"><button class="lnk" data-act="page" data-id="devices">All devices</button></div></div>
          <div class="m3-card" data-x="it.nav.comp"><h3>Device compliance</h3>${bars([['Compliant', (ds.length - bad.length) / ds.length * 100, '', null, ds.length - bad.length], ['Not compliant', bad.length / ds.length * 100, 'bad', null, bad.length]])}<div class="m3-card-actions"><button class="lnk" data-act="page" data-id="dash">Open dashboard</button></div></div>
          <div class="m3-card" data-x="it.nav.apps"><h3>Client apps</h3><p><b>1</b> app with installation failures</p><p class="muted">BW Dispatch 4.2 — failed on 1 device</p><div class="m3-card-actions"><button class="lnk" data-act="page" data-id="apps">All apps</button></div></div>
        </div>`;
    },
    dash() {
      const ds = iDevices(), n = f => ds.filter(f).length, pct = v => v / ds.length * 100, x = S.ext('intune');
      return `${crumbs(['Home', 'home'], 'Dashboard')}<h1>Dashboard</h1><p class="m3-sub" data-x="it.nav.dash">The health of the whole fleet at a glance. Every number links back to the list of devices behind it.</p>
        <div class="m3-cards">
          <div class="m3-card" data-x="it.dev.col.compliance"><h3>Device compliance status</h3>${bars([['Compliant', pct(n(d => iState(d) === 'Compliant')), '', 'it.comp.compliant', n(d => iState(d) === 'Compliant')], ['Not compliant', pct(n(d => iState(d) !== 'Compliant')), 'bad', 'it.comp.noncompliant', n(d => iState(d) !== 'Compliant')], ['In grace period', 0, 'warn', 'it.comp.grace', 0], ['Not evaluated', 0, '', 'it.comp.notevaluated', 0]])}</div>
          <div class="m3-card" data-x="it.dev.col.os"><h3>Device enrollment by platform</h3>${bars([['Windows', pct(n(d => d.plat === 'Windows')), '', null, n(d => d.plat === 'Windows')], ['iOS/iPadOS', pct(n(d => d.plat === 'iOS/iPadOS')), '', null, n(d => d.plat === 'iOS/iPadOS')], ['Android', pct(n(d => d.plat === 'Android')), '', null, n(d => d.plat === 'Android')]])}</div>
          <div class="m3-card" data-x="it.comp.noncompliant"><h3>Why devices are not compliant</h3>${Object.keys(WHY).map(k => [k, n(d => iWhy(d).includes(k))]).filter(r => r[1]).map(r => `<p><b>${r[1]}</b> × ${WHY[r[0]][0]} <span class="muted">(${WHY[r[0]][1]})</span></p>`).join('') || '<p class="muted">Every device is compliant.</p>'}</div>
          <div class="m3-card" data-x="it.dev.actions"><h3>Device actions</h3><p><b>${x.acts.length}</b> action${x.acts.length === 1 ? '' : 's'} sent this session · <b>${Object.keys(x.pend).length}</b> pending</p><p class="muted">${x.acts.slice(0, 3).map(a => h(a.action) + ' — ' + h((iDev(a.dev) || {}).name || 'deleted device')).join('<br>') || 'Nothing yet.'}</p></div>
        </div>`;
    },
    devices: () => devList('All devices', null, 'Every device enrolled in Intune. Click one to see its details and act on it.'),
    windows: () => devList('Windows devices', 'Windows', 'Company laptops and desktops: joined to the domain, registered in Entra ID and enrolled in Intune.'),
    ios: () => devList('iOS/iPadOS devices', 'iOS/iPadOS', 'iPhones and iPads. Corporate ones are supervised; personal ones are only lightly managed.'),
    android: () => devList('Android devices', 'Android', 'Android Enterprise devices: corporate (fully managed) or personal with a separate work profile.'),

    // One device's own page: essentials, the remote actions, and everything Intune knows about it
    device() {
      const d = iDev(I.dev), x = S.ext('intune'), u = S.obj(d.user), why = iWhy(d), c = d.pc, p = c && S.pcx(c.id);
      const T = [['overview', 'Overview', 'it.tab.overview'], ['hardware', 'Hardware', 'it.tab.hardware'], ['apps', 'Discovered apps', 'it.tab.apps'], ['compliance', 'Device compliance', 'it.tab.compliance'], ['config', 'Device configuration', 'it.tab.config']].concat(c ? [['keys', 'Recovery keys', 'it.tab.keys']] : []);
      let body;
      if (I.dtab === 'overview') {
        const acts = x.acts.filter(a => a.dev === d.id);
        body = (x.pend[d.id] ? `<div class="mbar warn" data-x="it.dev.pending">${fi('warn', 16)}<span><b>${x.pend[d.id]}.</b> The device carries this out the next time it checks in with Intune.</span></div>` : '') +
          (why.length ? `<div class="mbar err" data-x="it.comp.noncompliant">${fi('error', 16)}<span><b>Not compliant</b> — ${why.map(k => WHY[k][0]).join(', ')}. <button class="lnk" data-act="dtab" data-id="compliance">See device compliance</button></span></div>` : '') +
          `<h3 class="cp-h3">Essentials</h3>${kv([['Device name', h(d.name), 'it.dev.col.name'], ['Management name', h((u ? u.sam : 'none') + '_' + d.plat.split('/')[0] + '_' + new Date(d.at - 200 * DAY).toLocaleDateString()), 'it.dev.mgmtname'], ['Ownership', d.owner, 'it.dev.col.ownership'], ['Serial number', `<span class="cp-mono">${h(d.serial)}</span>`, 'it.dev.serial'], ['Primary user', u ? `<button class="lnk" data-act="touser" data-id="${u.id}">${h(u.display)}</button>` : 'None', 'it.dev.col.user'], ['Enrolled by', u ? h(S.upn(u)) : h(myUpn())],
            ['Compliance', compChip(d), 'it.dev.col.compliance'], ['Operating system', d.plat, 'it.dev.col.os'], ['OS version', `<span class="cp-mono">${h(d.osv)}</span>`, 'it.dev.col.osversion'], ['Device model', h(d.maker + ' ' + d.model)], ['Last check-in time', when(d.at) + ' <span class="muted">(' + ago(d.at) + ')</span>', 'it.dev.col.checkin'], ['Managed by', 'Intune', 'it.dev.col.managedby']])}
          <h3 class="cp-h3" data-x="it.dev.actions">Device actions status</h3>${table(['Action', ['Status', 'it.dev.actions'], 'Date/Time', 'Initiated by'], acts.map(a => `<tr data-x="it.dev.actions"><td>${h(a.action)}</td><td>${a.status === 'Complete' ? st('ok', 'success', 'Complete') : a.status === 'Failed' ? `<span class="st bad">${fi('error', 15)}Failed</span>` : st('warn', 'refresh', 'Pending')}</td><td>${when(a.at)}</td><td>${h(myUpn())}</td></tr>`), 'No actions have been sent to this device.')}`;
      }
      else if (I.dtab === 'hardware') body = kv(c ? [['Name', h(d.name)], ['Intune Device ID', `<span class="cp-mono">${guid('mdm' + d.id)}</span>`, 'it.hw.ids'], ['Microsoft Entra Device ID', `<span class="cp-mono">${guid('dev' + d.id)}</span>`, 'it.hw.ids'], ['Serial number', `<span class="cp-mono">${d.serial}</span>`, 'it.dev.serial'], ['Manufacturer', d.maker], ['Model', d.model], ['Operating system', h(c.os)], ['OS version', `<span class="cp-mono">${h(d.osv)}</span>`, 'it.dev.col.osversion'],
        ['Total storage space', '476.31 GB'], ['Free storage space', (120 + hash(d.id) % 220) + '.4 GB'], ['Ethernet MAC', `<span class="cp-mono">${S.macOf(c)}</span>`], ['TPM version', '2.0', 'it.hw.tpm'], ['Encrypted', p.bitlocker ? 'Yes' : '<span class="st bad">No</span>', 'it.hw.encrypted'], ['Microsoft Entra join type', S.isUnder(c.parent, 'bw') ? 'Microsoft Entra hybrid joined' : 'Not synchronized to Entra', 'it.hw.join'], ['Enrolled date', S.fmtDate(c.created)], ['Last contact', when(d.at), 'it.dev.col.checkin']]
        : [['Name', h(d.name)], ['Intune Device ID', `<span class="cp-mono">${guid('mdm' + d.id)}</span>`, 'it.hw.ids'], ['Serial number', `<span class="cp-mono">${d.serial}</span>`, 'it.dev.serial'], ['Manufacturer', d.maker], ['Model', h(d.model)], ['Operating system', d.plat], ['OS version', h(d.osv), 'it.dev.col.osversion'], ['IMEI', `<span class="cp-mono">35${hash(d.id) % 9000000000000 + 1000000000000}</span>`], ['Supervised', d.owner === 'Corporate' && d.plat !== 'Android' ? 'Yes' : 'No', 'it.hw.supervised'], [d.plat === 'Android' ? 'Rooted' : 'Jailbroken', 'No', 'it.hw.jailbroken'], ['Encrypted', 'Yes', 'it.hw.encrypted'], ['Ownership', d.owner, 'it.dev.col.ownership'], ['Last contact', when(d.at), 'it.dev.col.checkin']]);
      else if (I.dtab === 'apps') body = `<p class="cp-note" data-x="it.tab.apps">Software Intune found on the device at its last inventory${d.owner === 'Personal' ? ' — on a personal device only the managed work apps are listed, never the user\'s own' : ''}.</p>` + table(['Application name', 'Version'], (c ? [['Microsoft 365 Apps for enterprise - en-us', '16.0.17928.20156'], ['Microsoft Edge', '131.0.2903.86'], ['Microsoft Teams', '24295.605.3225.8804'], ['Company Portal', '11.2.1002.0'], ['Microsoft Defender for Endpoint', '4.18.24090.11'], ['7-Zip 23.01 (x64)', '23.01'], ['Adobe Acrobat Reader', '24.004.20220']].concat(hash(d.id) % 2 ? [['Google Chrome', '131.0.6778.86']] : []).concat(hash(d.id) % 3 === 0 ? [['Zoom Workplace', '6.2.11']] : [])
        : [['Microsoft Outlook', '4.2446.0'], ['Microsoft Teams', '6.21.1'], ['Microsoft Authenticator', '6.8.18'], ['Intune Company Portal', '5.2410.0']]).map(a => `<tr data-x="it.tab.apps"><td>${a[0]}</td><td class="cp-mono">${a[1]}</td></tr>`));
      else if (I.dtab === 'compliance') body = `<p class="cp-note" data-x="it.tab.compliance">Each compliance policy assigned to this device, and the result of every setting in it at the last check-in (${ago(d.at)}).</p>` + POLICIES.filter(pl => pl.plat === d.plat || pl.plat === 'All').map(pl => { const badP = pl.set.some(s => why.includes(s[1])); return `<h3 class="cp-h3" data-x="it.comp.policy">${coin('shield')}${pl.name} — ${badP ? '<span class="bad">Not compliant</span>' : 'Compliant'}</h3>${table(['Setting', ['State', 'it.comp.setting'], 'Details'], pl.set.map(s => { const bad = why.includes(s[1]); return `<tr data-x="${bad ? 'it.comp.noncompliant' : 'it.comp.setting'}"><td>${s[0]}</td><td class="nowrap">${bad ? `<span class="st bad">${fi('error', 15)}Not compliant</span>` : st('ok', 'success', 'Compliant')}</td><td>${bad ? WHY[s[1]][2] + ' <b>Fix:</b> ' + WHY[s[1]][3] : ''}</td></tr>`; }))}`; }).join('');
      else if (I.dtab === 'config') body = `<p class="cp-note" data-x="it.tab.config">The configuration profiles pushed to this device. Compliance policies <i>check</i>; configuration profiles <i>set</i>.</p>` + table(['Profile', 'Profile type', ['State', 'it.config.state']], PROFILES.filter(pr => pr[1] === d.plat).map(pr => { const s = c && pr[4] === 'bl' && !p.bitlocker ? 'Error' : c && pr[4] === 'os' && p.updates === 'due' ? 'Pending' : 'Succeeded'; return `<tr data-x="it.config.state"><td>${pr[0]}</td><td>${pr[2]}</td><td>${s === 'Succeeded' ? st('ok', 'success', s) : s === 'Error' ? `<span class="st bad">${fi('error', 15)}Error</span>` : st('warn', 'refresh', s)}</td></tr>`; }), 'No configuration profiles target this platform yet.');
      else body = !p.bitlocker ? `<div class="banner warn" data-x="it.key.none">${fi('warn', 16)}<span>No BitLocker recovery key was found for this device. Its system drive is not encrypted, so there is nothing to unlock — and nothing protecting the data if the laptop is lost.</span></div>`
        : `<p class="cp-note" data-x="it.tab.keys">When BitLocker locks a PC at start-up it shows a <b>Key ID</b> and asks for the 48-digit recovery key. Match the first 8 characters of the Key ID with the user before you read anything out.</p>
          ${table([['BitLocker Key ID', 'it.key.id'], 'Drive type', 'Backed up', ['Recovery key', 'it.key.show']], [`<tr data-x="it.key.id"><td class="cp-mono">${blId(c)}</td><td>Operating system drive</td><td>${S.fmtDate(c.created)}</td><td>${I.key[c.id] ? `<code class="it-key">${blKey(c)}</code>` : `<button class="lnk" data-act="showkey" data-x="it.key.show">Show Recovery Key</button>`}</td></tr>`])}
          ${I.key[c.id] ? `<div class="banner" data-x="it.key.audit">${fi('info', 16)}<span>Viewing this key was written to the audit log with your name. After the user is back in, rotate the key so the one you read out stops working.</span></div>` : ''}`;
      return `${crumbs(['Home', 'home'], ['Devices', 'devices'], h(d.name))}<div class="cp-head"><span class="ava">${fi(c ? 'device' : 'phone', 22)}</span><div><h1>${h(d.name)}</h1><p class="muted">${d.plat} · ${d.owner} · ${u ? h(u.display) : 'no primary user'}</p></div></div>
        <div class="m3-cmd it-acts">${DACTS.map(a => cmd('da', a[2], a[1], 'it.a.' + a[0], `data-id="${a[0]}" ${a[3](d) ? '' : 'disabled title="Not available for this type of device"'}`)).join('')}</div>${tabs(T, I.dtab, 'dtab')}${body}`;
    },

    comp() {
      const ds = iDevices();
      return `${crumbs(['Home', 'home'], ['Devices', 'devices'], 'Compliance policies')}<h1>Compliance policies</h1><p class="m3-sub" data-x="it.nav.comp">The rules a device must meet to count as healthy. Conditional Access in Entra can then refuse company data to anything that is not.</p>
        ${table([['Policy name', 'it.comp.policy'], 'Platform', 'Assigned to', 'Compliant', 'Not compliant'], POLICIES.map(pl => { const mine = ds.filter(d => pl.plat === 'All' || d.plat === pl.plat), bad = mine.filter(d => pl.set.some(s => iWhy(d).includes(s[1]))).length; return `<tr data-act="fly" data-kind="pol" data-id="${pl.id}" data-x="it.comp.policy" class="${I.fly && I.fly.id === pl.id ? 'sel' : ''}"><td>${coin('shield')}<span class="lnk">${pl.name}</span></td><td>${pl.plat === 'All' ? 'All (built-in)' : pl.plat}</td><td>${pl.plat === 'All' ? 'Every device' : 'All devices'}</td><td>${mine.length - bad}</td><td>${bad ? `<span class="bad">${bad}</span>` : 0}</td></tr>`; }))}`;
    },
    config() {
      return `${crumbs(['Home', 'home'], ['Devices', 'devices'], 'Configuration profiles')}<h1>Configuration profiles</h1><p class="m3-sub" data-x="it.nav.config">Settings pushed to devices: the cloud counterpart of Group Policy, and it reaches devices that never come to the office.</p>
        ${table(['Profile name', 'Platform', 'Profile type', 'What it does'], PROFILES.map(pr => `<tr data-x="it.nav.config"><td>${coin('gear')}${pr[0]}</td><td>${pr[1]}</td><td>${pr[2]}</td><td class="muted">${pr[3]}</td></tr>`))}`;
    },
    apps() {
      const ds = iDevices();
      return `${crumbs(['Home', 'home'], ['Apps', 'apps'], 'All apps')}<h1>Apps | All apps</h1><p class="m3-sub" data-x="it.nav.apps">Software Intune installs for you. "Required" apps install themselves; "Available" apps wait in the Company Portal for the user to pick.</p>
        ${table(['Name', ['Type', 'it.app.type'], ['Assigned', 'it.app.assigned'], ['Installed', 'it.app.status'], 'Failed', 'Pending'], APPS.map((a, i) => { const s = ds.map(d => appState(a, d)), n = v => s.filter(q => q === v).length; return `<tr data-act="fly" data-kind="app" data-id="${i}" data-x="${n('Failed') ? 'it.app.failed' : 'it.app.row'}" class="${I.fly && I.fly.kind === 'app' && +I.fly.id === i ? 'sel' : ''}"><td>${coin('app')}<span class="lnk">${a[0]}</span></td><td>${a[1]}</td><td>${a[2]}</td><td>${n('Installed')}</td><td>${n('Failed') ? `<span class="bad">${n('Failed')}</span>` : 0}</td><td>${n('Pending')}</td></tr>`; }))}`;
    },
    sec() {
      const pcs = iDevices().filter(d => d.pc), enc = pcs.filter(d => S.pcx(d.id).bitlocker), x = S.ext('intune');
      return `${crumbs(['Home', 'home'], 'Endpoint security')}<h1>Endpoint security</h1><p class="m3-sub" data-x="it.nav.sec">The protection state of the Windows PCs: disk encryption, antivirus and firewall.</p>
        <div class="m3-cards"><div class="m3-card" data-x="it.sec.bitlocker"><h3>Disk encryption</h3>${bars([['BitLocker on', enc.length / pcs.length * 100, '', null, enc.length], ['Not encrypted', (pcs.length - enc.length) / pcs.length * 100, 'bad', null, pcs.length - enc.length]])}</div>
          <div class="m3-card" data-x="it.sec.av"><h3>Antivirus</h3><p>${st('ok', 'success', 'Microsoft Defender: real-time protection on for ' + pcs.length + ' of ' + pcs.length)}</p><p class="muted">Active malware: 0 · Devices needing a full scan: 0</p></div>
          <div class="m3-card" data-x="it.sec.firewall"><h3>Firewall</h3><p>${st('ok', 'success', 'Windows Firewall on for all profiles')}</p></div></div>
        ${table(['Device', ['BitLocker', 'it.sec.bitlocker'], ['Real-time protection', 'it.sec.av'], 'Security intelligence', 'Last quick scan'], pcs.map(d => { const scan = x.acts.find(a => a.dev === d.id && /scan/.test(a.action) && a.status === 'Complete'); return `<tr data-act="dev" data-id="${d.id}" data-x="it.dev.row"><td>${coin('device')}<span class="lnk">${h(d.name)}</span></td><td>${S.pcx(d.id).bitlocker ? st('ok', 'success', 'Encrypted') : `<span class="st bad">${fi('error', 15)}Not encrypted</span>`}</td><td>${st('ok', 'success', 'On')}</td><td>1.421.${300 + hash(d.id) % 60}.0 · today</td><td>${scan ? when(scan.at) : (1 + hash(d.id) % 5) + ' days ago'}</td></tr>`; }))}`;
    },
    users() {
      const ds = iDevices();
      return `${crumbs(['Home', 'home'], 'Users')}<h1>Users</h1><p class="m3-sub" data-x="it.nav.users">The same users as in Entra, seen from the device side: who has which devices.</p>
        ${table(['Name', 'User principal name', 'Devices'], S.m365Users().sort((a, b) => a.display.localeCompare(b.display)).map(u => { const mine = ds.filter(d => d.user === u.id); return `<tr data-x="it.nav.users"><td>${coinU(u)}${h(u.display)}</td><td>${h(S.upn(u))}</td><td>${mine.map(d => `<button class="lnk" data-act="dev" data-id="${d.id}">${h(d.name)}</button>`).join(', ') || '<span class="muted">None</span>'}</td></tr>`; }))}`;
    },
    tenant() {
      return `${crumbs(['Home', 'home'], 'Tenant administration')}<h1>Tenant admin | Tenant status</h1><p class="m3-sub" data-x="it.nav.tenant">How this Intune service is set up, and the connections it depends on.</p>
        ${kv([['Tenant name', h(S.MAIL)], ['Tenant location', 'Europe 0201'], ['MDM authority', 'Microsoft Intune', 'it.tenant.mdm'], ['Service release', '2501'], ['Total licensed users', S.m365Users().filter(u => u.licenses.includes('bp')).length + ' (Microsoft 365 Business Premium includes Intune)', 'it.tenant.licence'], ['Your role', 'Help Desk Operator', 'it.tenant.role']])}
        <h3 class="cp-h3" data-x="it.tenant.connectors">Connectors and tokens</h3>${table(['Connector', 'Status', 'Details'], [['Apple MDM push certificate', 'warn', 'Expires in 61 days — renew with the SAME Apple ID, or every iPhone must be re-enrolled', 'it.tenant.apns'], ['Managed Google Play', 'ok', 'Connected · last sync today', 'it.tenant.connectors'], ['Windows Autopilot', 'ok', 'Last sync today · 1 device waiting for a profile (BW-LT-009)', 'it.tenant.autopilot'], ['Microsoft Defender for Endpoint', 'ok', 'Enabled · connection healthy', 'it.tenant.connectors']].map(r => `<tr data-x="${r[3]}"><td>${r[0]}</td><td class="nowrap">${r[1] === 'ok' ? st('ok', 'success', 'Active') : st('warn', 'warn', 'Expiring soon')}</td><td>${r[2]}</td></tr>`))}`;
    }
  };

  function iFly() {
    const f = I.fly, ds = iDevices();
    if (f.kind === 'pol') {
      const pl = POLICIES.find(q => q.id === f.id), mine = ds.filter(d => pl.plat === 'All' || d.plat === pl.plat);
      return `<div class="fhead"><span class="ava">${fi('shield', 22)}</span><div><h2>${pl.name}</h2><p>Compliance policy · ${pl.plat === 'All' ? 'built-in, applies to every device' : pl.plat}</p></div></div>
        <div class="fsec" data-x="it.comp.setting"><h4>Compliance settings</h4><div>${pl.set.map(s => '• ' + s[0]).join('<br>')}</div></div>
        <div class="fsec" data-x="it.comp.grace"><h4>Actions for noncompliance</h4><div>Mark device noncompliant: <b>Immediately</b><br>Send email to end user: after <b>3 days</b><br>Retire the noncompliant device: after <b>60 days</b></div></div>
        <h4 class="fh" data-x="it.dev.col.compliance">Device status</h4><div class="mlist">${mine.map(d => { const bad = pl.set.some(s => iWhy(d).includes(s[1])); return `<div class="mrow">${coin(d.pc ? 'device' : 'phone')}<span><button class="lnk" data-act="dev" data-id="${d.id}">${h(d.name)}</button><em>${bad ? pl.set.filter(s => iWhy(d).includes(s[1])).map(s => s[0]).join(', ') : 'All settings compliant'}</em></span><span class="grow"></span>${bad ? `<span class="st bad">Not compliant</span>` : st('ok', 'success', 'Compliant')}</div>`; }).join('') || '<div class="muted">No devices on this platform.</div>'}</div>`;
    }
    const a = APPS[+f.id], rows = ds.map(d => [d, appState(a, d)]).filter(r => r[1]);
    return `<div class="fhead"><span class="ava">${fi('app', 22)}</span><div><h2>${a[0]}</h2><p>${a[1]}</p></div></div>${kv([['Assignment', a[2], 'it.app.assigned'], ['Installed', rows.filter(r => r[1] === 'Installed').length], ['Failed', rows.filter(r => r[1] === 'Failed').length], ['Pending', rows.filter(r => r[1] === 'Pending').length]])}
      <h4 class="fh" data-x="it.app.status">Device install status</h4><div class="mlist">${rows.map(r => `<div class="mrow" data-x="${r[1] === 'Failed' ? 'it.app.failed' : 'it.app.status'}">${coin(r[0].pc ? 'device' : 'phone')}<span><button class="lnk" data-act="dev" data-id="${r[0].id}">${h(r[0].name)}</button><em>${r[1] === 'Failed' ? 'Error 0x87D1041C — the application was not detected after installation completed successfully' : r[1] === 'Pending' ? 'Waiting for the device to check in' : 'Installed'}</em></span><span class="grow"></span>${r[1] === 'Installed' ? st('ok', 'success', 'Installed') : r[1] === 'Failed' ? `<span class="st bad">Failed</span>` : st('warn', 'refresh', 'Pending')}</div>`).join('')}</div>`;
  }

  // ---- Intune device actions -----------------------------------------------------
  const pend = (d, what) => { S.ext('intune').pend[d.id] = what; };
  const ask = (title, html, label, onYes, extra) => S.modal({ title, theme: 'fluent', width: 520, body: `<div class="ffrm"><p>${html}</p>${extra || ''}</div>`, buttons: [{ label, primary: true, onClick: m => onYes(m) }, { label: 'Cancel' }] });
  const DA = {
    sync(d) {
      if (!iOnline(d)) { iLog(d, 'Sync', 'Pending'); S.did(`Sent a Sync request to ${d.name}`, `<p>Intune sent the device a notification to check in, but it has not answered: ${d.pc ? 'the PC is not on the network.' : 'this device has not been seen for ' + Math.round((now() - d.at) / DAY) + ' days.'} The request waits until the device next comes online.</p><p>Nothing on this page changes until then — Intune only ever shows what the device last <i>reported</i>.</p>`); iBar('warn', `Sync was initiated for <b>${h(d.name)}</b>, but the device is not responding. It will sync when it next connects.`); return S.commit(); }
      const before = iState(d);
      if (d.pc) S.ext('intune').snap[d.id] = { at: now(), why: pcWhy(d.pc), osv: S.osBuild(d.pc) }; else d.mob.at = now();
      const after = iState(iDev(d.id));
      iLog(d, 'Sync', 'Complete');
      S.did(`Synced ${d.name} with Intune`, `<p>The device checked in: it downloaded any new policies and apps, and reported its current state — OS version, encryption, compliance.</p>${before !== after ? `<p><gl-i class=ok></gl-i> Its compliance changed from <b>${before}</b> to <b>${after}</b>.</p>` : after === 'Not compliant' ? `<p>It is still <b>not compliant</b> (${iWhy(iDev(d.id)).map(k => WHY[k][0]).join(', ')}). Sync only reports; the cause has to be fixed on the device first.</p>` : '<p>Nothing changed: it was compliant and still is.</p>'}<p>Devices do this by themselves about every 8 hours. Sync just does it now — the Intune equivalent of <code>gpupdate</code>.</p>`);
      iBar(after === 'Compliant' ? 'ok' : 'warn', `<b>${h(d.name)}</b> checked in. Compliance: <b>${after}</b>.`); S.commit();
    },
    restart(d) {
      ask(`Restart - ${d.name}`, `Are you sure you want to restart <b>${h(d.name)}</b>? The user is warned and the device restarts within a few minutes. Unsaved work is lost.`, 'Yes', () => {
        const ok = iOnline(d); if (ok && d.pc) S.pcx(d.id).restart = false;
        iLog(d, 'Restart', ok ? 'Complete' : 'Pending');
        S.did(`Sent Restart to ${d.name}`, `<p>${ok ? 'The device received the command and restarted.' + (d.pc ? ' Any restart that Windows Update was waiting for is now done.' : '') : 'The device is offline; it restarts when it next checks in.'}</p><p>Always tell the user first — a remote restart closes whatever they had open.</p>`);
        iBar('ok', `Restart ${ok ? 'completed' : 'initiated'} for <b>${h(d.name)}</b>.`); S.commit();
      });
    },
    wipe(d) {
      ask(`Wipe - ${d.name}`, `Factory reset returns the device to its default settings. This removes <b>all personal and company data and settings</b> from this device. You cannot revert this action. Are you sure you want to reset this device?`, 'Wipe', m => {
        const keep = d.pc && m.$('#wk').checked;
        pend(d, 'Wipe pending'); iLog(d, keep ? 'Wipe (keep enrollment state)' : 'Wipe', 'Pending');
        S.did(`Sent Wipe to ${d.name}`, `<p>The device will factory-reset the next time it checks in. Everything on it is erased — apps, files, accounts.${keep ? ' Because you kept the enrollment state, it stays enrolled in Intune and joined to Entra ID, so it comes back up already managed.' : ' It also leaves management, and sets itself up from scratch (through Autopilot, if it is registered).'}</p><p><b>Wipe</b> is for a lost or stolen <b>company</b> device, or one being handed to someone else. For a personal phone use <b>Retire</b>: it removes only the work data.</p>`);
        iBar('warn', `Wipe initiated for <b>${h(d.name)}</b>. It runs at the next check-in and cannot be cancelled once the device receives it.`); S.commit();
      }, d.pc ? `<label class="ck" data-x="it.wipe.keep"><input type="checkbox" id="wk"><span>Wipe device, but keep enrollment state and associated user account</span></label><label class="ck" data-x="it.wipe.power"><input type="checkbox" id="wp"><span>Wipe device, and continue to wipe even if device loses power. If you select this option, please be aware that it might prevent some devices from starting up again.</span></label>` : '');
    },
    retire(d) {
      ask(`Retire - ${d.name}`, `Retiring removes <b>company data and management</b> from the device: managed apps, work email profile, Wi-Fi and VPN settings, certificates. Personal data is left alone. Are you sure you want to retire <b>${h(d.name)}</b>?`, 'Yes', () => {
        pend(d, 'Retire pending'); iLog(d, 'Retire', 'Pending');
        S.did(`Sent Retire to ${d.name}`, `<p>At its next check-in the device removes everything Intune put there and un-enrolls. The user's photos, personal apps and files are untouched.</p><p>This is the right action for a <b>leaver's personal phone</b>, or any device that should simply stop being managed.${d.pc ? ' On a Windows PC, files in the user\'s profile stay behind — for a company laptop that is being reissued, use Wipe or Fresh Start instead.' : ''}</p>`);
        iBar('ok', `Retire initiated for <b>${h(d.name)}</b>.`); S.commit();
      });
    },
    delete(d) {
      ask(`Delete - ${d.name}`, `Deleting removes <b>${h(d.name)}</b> from the Intune list. If the device checks in again it receives a Retire command first. Are you sure?`, 'Yes', () => {
        const x = S.ext('intune'); x.gone.push(d.id); delete x.pend[d.id];
        S.did(`Deleted ${d.name} from Intune`, `<p>The device record was removed. Its history, compliance and recovery-key shortcut go with it.</p><p><b>Delete</b> is housekeeping for devices that no longer exist — replaced, lost long ago, never coming back. It does <b>not</b> erase anything by itself: if data on the device matters, send Wipe or Retire first and delete afterwards.</p>`);
        I.page = 'devices'; I.dev = null; iBar('ok', `<b>${h(d.name)}</b> was deleted from Intune.`); S.commit();
      });
    },
    lock(d) { ask(`Remote lock - ${d.name}`, `Lock <b>${h(d.name)}</b> now? The screen locks and the user needs their passcode to get back in.`, 'Yes', () => { const ok = iOnline(d); iLog(d, 'Remote lock', ok ? 'Complete' : 'Pending'); S.did(`Sent Remote lock to ${d.name}`, '<p>The device locks as soon as it receives the command. Use it the moment a phone is reported missing — it buys time while you decide whether to wipe.</p><p>It only helps if the device has a passcode, which the compliance policy insists on.</p>'); iBar('ok', `Remote lock ${ok ? 'completed' : 'initiated'} for <b>${h(d.name)}</b>.`); S.commit(); }); },
    passcode(d) {
      ask(`Reset passcode - ${d.name}`, d.plat === 'Android' ? 'A new temporary passcode is generated. Give it to the user; it is valid for 7 days.' : 'The passcode is <b>removed</b> from the device. The compliance policy then makes the user set a new one straight away.', 'Yes', () => {
        const ok = iOnline(d), code = String(100000 + Math.floor(Math.random() * 899999));
        iLog(d, d.plat === 'Android' ? 'Reset passcode' : 'Remove passcode', ok ? 'Complete' : 'Pending');
        S.did(`Reset the passcode on ${d.name}`, `<p>For a user who has forgotten the PIN of a <b>company</b> phone. ${d.plat === 'Android' ? 'Android gets a temporary passcode you read out to them.' : 'iOS simply removes the passcode; nothing needs to be read out.'}</p><p>Not available for personal devices: the company has no right to open somebody's own phone.</p>`);
        iBar('ok', d.plat === 'Android' && ok ? `Temporary passcode for <b>${h(d.name)}</b>: <code>${code}</code> — valid for 7 days.` : `Passcode reset ${ok ? 'completed' : 'initiated'} for <b>${h(d.name)}</b>.`); S.commit();
      });
    },
    fresh(d) {
      ask(`Fresh Start - ${d.name}`, 'Fresh Start removes all apps that were installed on the PC, including the manufacturer\'s pre-installed ones, and updates Windows to the latest version.', 'Yes', m => {
        const keep = m.$('#fk').checked;
        pend(d, 'Fresh Start pending'); iLog(d, 'Fresh Start', 'Pending');
        S.did(`Sent Fresh Start to ${d.name}`, `<p>Windows reinstalls itself clean, without the manufacturer's extra software. ${keep ? 'The user\'s files in their profile are kept and the PC stays joined and enrolled.' : 'User data is removed too.'}</p><p>Use it for a PC that is slow or cluttered but not broken. Intune then puts the required apps back automatically.</p>`);
        iBar('ok', `Fresh Start initiated for <b>${h(d.name)}</b>.`); S.commit();
      }, '<label class="ck" data-x="it.a.fresh"><input type="checkbox" id="fk" checked><span>Retain user data on this device</span></label>');
    },
    autopilot(d) {
      ask(`Autopilot Reset - ${d.name}`, 'Autopilot Reset removes personal files, apps and settings and returns the device to a business-ready state. It stays joined to Microsoft Entra ID and enrolled in Intune.', 'Yes', () => {
        pend(d, 'Autopilot Reset pending'); iLog(d, 'Autopilot Reset', 'Pending');
        S.did(`Sent Autopilot Reset to ${d.name}`, '<p>The PC wipes the previous user\'s profile, apps and settings, then re-applies its original configuration — still joined, still enrolled, still on the company Wi-Fi.</p><p>This is the action for <b>re-issuing a laptop to the next person</b>: no USB stick, no re-imaging, ready at the sign-in screen in under an hour.</p>');
        iBar('ok', `Autopilot Reset initiated for <b>${h(d.name)}</b>.`); S.commit();
      });
    },
    scan(d, full) {
      const ok = iOnline(d), name = full ? 'Full scan' : 'Quick scan';
      iLog(d, name, ok ? 'Complete' : 'Pending');
      S.did(`Started a Microsoft Defender ${name.toLowerCase()} on ${d.name}`, `<p>${full ? 'A <b>full scan</b> reads every file on every drive. It can take hours and slows the PC, so it is for when you have a real reason to suspect infection.' : 'A <b>quick scan</b> checks the places malware normally hides — memory, start-up items, system folders — in a few minutes.'}</p><p>${ok ? 'Result: no threats found.' : 'The PC is offline; the scan starts when it checks in.'} The user sees nothing unless something is found.</p>`);
      iBar('ok', `${name} ${ok ? 'completed' : 'initiated'} on <b>${h(d.name)}</b>${ok ? ': no threats found' : ''}.`); S.commit();
    },
    quick(d) { DA.scan(d, false); },
    full(d) { DA.scan(d, true); },
    rotate(d) {
      if (!S.pcx(d.id).bitlocker) { S.explain('it.a.rotate', true); iBar('err', `BitLocker is not turned on for <b>${h(d.name)}</b>, so there is no key to rotate.`); return S.render('intune'); }
      ask(`Rotate BitLocker keys - ${d.name}`, 'This replaces the recovery key with a new one and backs the new key up to Microsoft Entra ID. The old key stops working.', 'Yes', () => {
        const x = S.ext('intune'), ok = iOnline(d);
        if (ok) { x.rot[d.id] = (x.rot[d.id] || 0) + 1; delete I.key[d.id]; }
        iLog(d, 'BitLocker key rotation', ok ? 'Complete' : 'Pending');
        S.did(`Rotated the BitLocker recovery key of ${d.name}`, '<p>The PC generated a new 48-digit recovery password, saved it to Entra ID and threw the old one away.</p><p>Do this <b>after every time you read a key out</b> to somebody: a key that has been spoken over the phone or written on a sticky note is no longer a secret.</p>');
        iBar('ok', `BitLocker key rotation ${ok ? 'completed' : 'initiated'} for <b>${h(d.name)}</b>.`); S.commit();
      });
    },
    locate(d) {
      const ok = iOnline(d);
      iLog(d, 'Locate device', ok ? 'Complete' : 'Pending');
      S.did(`Asked ${d.name} for its location`, '<p>The device reports where it is, and the user is told that IT looked. Only for company-owned devices, and location services must be on.</p><p>Use it for a device reported lost — not to check where a colleague is.</p>');
      S.alert('Locate device', ok ? `<b>${h(d.name)}</b> last reported its location <b>just now</b>:<br><br><gl-i class=place></gl-i> ${h(S.COMPANY)}, London HQ — accurate to about 60 m.<br><br><span class="muted">The location is kept for 24 hours and the lookup is written to the audit log.</span>` : `<b>${h(d.name)}</b> is not online. The location is reported when it next checks in.`, 'fluent');
      S.commit();
    },
    diag(d) {
      const ok = iOnline(d);
      iLog(d, 'Collect diagnostics', ok ? 'Complete' : 'Pending');
      S.did(`Collected diagnostics from ${d.name}`, '<p>The PC zips up its event logs, MDM diagnostic report, registry keys for policies and the output of commands like <code>ipconfig /all</code> and <code>dsregcmd /status</code>, and uploads it — without interrupting the user.</p><p>The zip is kept for 28 days. It is what you attach when you escalate a device problem to second line or to Microsoft.</p>');
      iBar('ok', ok ? `Diagnostics for <b>${h(d.name)}</b> are ready to download (DiagLogs-${h(d.name)}.zip).` : `Diagnostics will be collected when <b>${h(d.name)}</b> checks in.`); S.commit();
    }
  };
  const IA = {
    dev(d) { I.dev = d.id; I.dtab = 'overview'; I.page = 'device'; I.fly = null; I.bar = null; S.render('intune'); },
    dtab(d) { I.dtab = d.id; S.render('intune'); },
    fly(d) { I.fly = { kind: d.kind, id: d.id }; S.render('intune'); },
    da(d) { const dv = iDev(I.dev); if (dv && DA[d.id]) { S.explain('it.a.' + d.id, true); DA[d.id](dv); } },
    touser(d) { S.entraShow(d.id, 'overview'); },
    export() { S.explain('it.export', true); iBar('info', 'Export prepared: <b>DevicesWithInventory.csv</b> (not saved anywhere in the simulator).'); S.render('intune'); },
    bulk() { S.explain('it.bulk', true); S.alert('Bulk device actions', 'Sends one action — Sync, Restart, Delete, Retire, Wipe — to as many as 100 devices at once. It needs the <b>Intune Administrator</b> role; your Help Desk Operator role acts on one device at a time, from its own page.', 'fluent'); },
    showkey() {
      const d = iDev(I.dev);
      I.key[d.id] = true;
      S.did(`Viewed the BitLocker recovery key of ${d.name}`, `<p>The key was read from Microsoft Entra ID, and that read is in the audit log: <i>"Read BitLocker key"</i>, with your name, the device and the time. Open Entra › Audit logs to see it.</p><p>Before you read it out: confirm <b>who</b> you are talking to, and that the first 8 characters of the <b>Key ID</b> on their screen match. A recovery key unlocks the whole disk — to anyone who has the laptop.</p><p>Afterwards, ask <i>why</i> BitLocker locked (BIOS update? new dock? tampering?) and rotate the key.</p>`);
      S.commit();
    }
  };

  portal({
    id: 'intune', name: 'Microsoft Intune admin center', host: 'intune.microsoft.com', x: 'it', ui: I, nav: INAV, pages: IP, acts: IA, fly: iFly, hint: 'Search resources, services, and docs',
    guard() { if (I.page === 'device' && !iDev(I.dev)) I.page = 'devices'; if (I.page === 'device' && I.dtab === 'keys' && !iDev(I.dev).pc) I.dtab = 'overview'; },
    navOn: () => I.page === 'device' ? ({ Windows: 'windows', 'iOS/iPadOS': 'ios', Android: 'android' }[iDev(I.dev).plat]) : I.page,
    meta: () => I.page === 'device' ? [iDev(I.dev).name, '/#view/Microsoft_Intune_Devices/DeviceSettingsMenuBlade/~/' + I.dtab + '/mdmDeviceId/' + guid('mdm' + I.dev)] : IMETA[I.page],
    search(q) { I.page = 'devices'; I.q = q; I.fly = null; S.render('intune'); },
    wire(root) { live(root, '#itq', v => I.q = v, '#itdevs', () => iDevRows({ windows: 'Windows', ios: 'iOS/iPadOS', android: 'Android' }[I.page]) || '<tr class="empty"><td colspan="8">No devices found.</td></tr>'); }
  });
  // Jump straight to a device's page from elsewhere in the simulator (a computer id such as 'c-lt002').
  S.intuneShow = function (id, tab) { if (iDev(id)) { I.dev = id; I.dtab = tab || 'overview'; I.page = 'device'; I.fly = null; I.bar = null; } S.go('intune'); };
})();
