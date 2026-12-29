// =============================================================================
// apps-office.js — the three programs a first-line technician has open all day.
//
//   Outlook       your own mailbox and the shared "IT Helpdesk" mailbox. Email
//                 sent to helpdesk@ is where many tickets start; it is also where
//                 users forward suspicious email.
//   Teams         chat with users and with your manager, the IT team's channels
//                 (including Escalations, the way to hand work to second line)
//   Quick Assist  see and control a user's screen. Tools you open inside a
//                 session (Task Manager, Settings…) show THEIR PC, not yours.
//
// The people who answer are simulated: replies are picked from what you typed
// and from the real state of the company (is their fault fixed yet?).
// =============================================================================
(function () {
  const S = Sim, h = S.h, $ = S.$, $$ = S.$$;
  const MIN = 60000;
  const iso = msAgo => new Date(Date.now() - msAgo).toISOString();
  const initials = n => (String(n).split(/[\s-]+/).map(p => p[0]).join('').slice(0, 2) || '?').toUpperCase();
  const when = t => { const d = new Date(t), now = new Date(); return d.toDateString() === now.toDateString() ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }); };
  const strip = html => String(html).replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim();
  const me = () => S.obj(S.ME);
  const pcOf = u => S.all('computer').find(c => c.user === u.id);
  const ib = (act, icon, label, x, attrs) => `<button data-act="${act}" data-x="${x}" title="${label}" ${attrs || ''}>${S.fi(icon, 16)}<span>${label}</span></button>`;

  // ===========================================================================
  // OUTLOOK
  // ===========================================================================
  const O = { box: 'me', folder: 'inbox', sel: null, q: '' };
  const HD = () => ({ n: 'IT Helpdesk', e: 'helpdesk@' + S.MAIL });
  const who = id => { const u = S.obj(id); return u ? { n: u.display, e: S.upn(u) } : { n: 'Former employee', e: 'unknown@' + S.MAIL }; };
  const FOLDERS = [['inbox', 'Inbox', 'mail'], ['drafts', 'Drafts', 'pen'], ['sent', 'Sent Items', 'send'], ['deleted', 'Deleted Items', 'trash'], ['junk', 'Junk Email', 'block'], ['archive', 'Archive', 'archive']];

  // The mailboxes as they are when you start. msgs: { id, box: 'me' | 'hd', folder, from: {n, e}, to, subject, body, at, read, … }
  S.extSeed.mail = function () {
    const D = S.MAIL, my = S.upn(me()), hd = HD().e;
    let n = 0;
    const M = (box, folder, from, subject, body, minsAgo, extra) => Object.assign({ id: 'm' + (++n), box, folder, from, to: box === 'hd' ? hd : my, subject, body, at: iso(minsAgo * MIN), read: false }, extra || {});
    return {
      tickets: {}, phishXp: false, n: 100,
      msgs: [
        M('me', 'inbox', { n: 'Microsoft 365 Support', e: 'no-reply@micros0ft-365-verify.example' }, 'Action required: your password expires today', `<p>Dear user,</p><p>Your Microsoft 365 password for <b>${h(my)}</b> expires <b>today</b>. To avoid losing access to your mailbox and files you must confirm your current password within 2 hours.</p><p><a class="ol-link" data-act="link" data-x="ol.link" data-url="https://login.microsoftonline.com.session-verify.example/renew?u=amorgan">Keep my current password</a></p><p>If you do not act, your account will be suspended.</p><p>Microsoft 365 Support Team</p>`, 14,
          { ext: true, phish: true, headers: `Received: from mail-out.session-verify.example (203.0.113.47)\n  by BRIGHTWAVE-SIM.mail.protection.outlook.com\nAuthentication-Results: spf=fail (sender IP is 203.0.113.47)\n  smtp.mailfrom=micros0ft-365-verify.example; dkim=none (message not signed);\n  dmarc=fail action=none header.from=micros0ft-365-verify.example; compauth=fail reason=000\nFrom: "Microsoft 365 Support" <no-reply@micros0ft-365-verify.example>\nReply-To: account-recovery@freemail.example\nReturn-Path: bounce-7731@mail-out.session-verify.example\nX-MS-Exchange-Organization-SCL: 5\nX-Forefront-Antispam-Report: CIP:203.0.113.47;CTRY:??;SFV:SPM;CAT:PHISH` }),
        M('me', 'inbox', who('u-priya'), 'Welcome to the service desk — how we work', `<p>Hi Alex,</p><p>Welcome aboard. A few things that will make your first week easier:</p><ul><li><b>Everything is a ticket.</b> Email sent to helpdesk@ is logged automatically; phone calls and walk-ups you log yourself. No ticket, no work.</li><li><b>Verify identity</b> before any password reset or access change.</li><li><b>Access needs approval</b> from the data owner or the person's manager — never just because someone asked nicely.</li><li><b>Stuck for more than 20 minutes?</b> Post in Teams › IT Team › Escalations with what you have already checked.</li></ul><p>The <b>IT Helpdesk</b> shared mailbox is in your folder list on the left. Reply from it, not from your own address, so the next person can see the history.</p><p>Priya</p>`, 190),
        M('me', 'inbox', who('u-priya'), 'IT team stand-up', `<p>Daily 15-minute catch-up: what is open, what is stuck, what is coming.</p>`, 240, { invite: { when: 'Every weekday, 09:30 – 09:45', where: 'Microsoft Teams meeting' } }),
        M('me', 'inbox', { n: 'BW-FS01 Backup', e: 'svc-backup@' + D }, '[Warning] Nightly backup completed with 1 warning', `<p><b>Job:</b> BW-FS01 — Department shares (nightly)<br><b>Result:</b> Completed with warnings<br><b>Duration:</b> 01:42:10 · <b>Size:</b> 182.4 GB · <b>Changed files:</b> 3,117</p><p><b>Warning:</b> 2 files were skipped because they were open: <code>\\\\BW-FS01\\Finance\\Budgets\\FY26 Budget v7.xlsx</code>, <code>\\\\BW-FS01\\Sales\\Pipeline.xlsx</code></p><p>This message was sent by the service account <i>svc-backup</i>. Do not reply.</p>`, 420, { read: true }),
        M('me', 'inbox', { n: 'Microsoft 365 Message center', e: 'o365mc@microsoft.example' }, 'Weekly digest: Microsoft service updates', `<p><b>Major updates this week</b></p><ul><li>MC918231 — New Outlook for Windows becomes the default for Business Premium tenants</li><li>MC917764 — Microsoft Authenticator: number matching enforced for all users</li><li>MC917102 — Teams: new meeting recap layout</li></ul><p>You are receiving this because you hold an admin role in ${h(S.COMPANY)}.</p>`, 1500, { read: true, ext: true }),
        M('me', 'junk', { n: 'Rewards Team', e: 'winner@gift-card-prizes.example' }, 'You have won a £500 gift card!!!', `<p>Congratulations! You were selected. Claim your prize in the next 24 hours.</p>`, 900, { ext: true }),
        M('me', 'sent', { n: 'Alex Morgan', e: my }, 'Your replacement laptop charger is ready', `<p>Hi Daniel,</p><p>Your new charger has arrived. Pop by the IT desk whenever suits and I will swap it over.</p><p>Alex</p>`, 1300, { to: S.upn(S.obj('u-daniel')), read: true }),

        M('hd', 'inbox', who('u-sophie'), 'FW: Overdue invoice INV-88213 — is this genuine?', `<p>Hi IT,</p><p>I got this just now. We do buy from Northgate but I do not recognise the address and it wants me to open an attachment. I have <b>not</b> clicked anything. Is it real?</p><p>Sophie</p>`, 33,
          { fwd: { from: { n: 'Northgate Accounts', e: 'billing@northgate-supplies-payments.example' }, subject: 'Overdue invoice INV-88213 — final notice', body: '<p>Your account is overdue. Open the attached invoice and confirm payment details today to avoid suspension of deliveries.</p>', attach: 'INV-88213.pdf.htm' },
            headers: `--- headers of the forwarded message ---\nReceived: from smtp7.bulk-sender.example (198.51.100.23)\nAuthentication-Results: spf=softfail smtp.mailfrom=northgate-supplies-payments.example;\n  dkim=none; dmarc=none; compauth=fail reason=001\nFrom: "Northgate Accounts" <billing@northgate-supplies-payments.example>\nReply-To: northgate.accounts@freemail.example\nX-MS-Exchange-Organization-SCL: 1\nAttachment: INV-88213.pdf.htm (text/html, 41 KB)` }),
        M('hd', 'inbox', who('u-daniel'), 'Laptop keeps asking me to install updates', `<p>Hi,</p><p>My laptop (BW-LT-002) has been nagging me about updates for a couple of weeks and I keep postponing it because I am always in the middle of something. Now it says it is <i>"missing important security updates"</i>.</p><p>Could someone do it remotely? I am in meetings 14:00–16:00 and will leave it switched on.</p><p>Daniel</p>`, 75),
        M('hd', 'inbox', who('u-grace'), 'Laptop very slow and Excel frozen', `<p>Morning,</p><p>My laptop has been crawling since I opened it. Excel has gone white and says <i>Not Responding</i> — I have the month-end workbook open and I am not sure when I last saved.</p><p>I never shut it down, I just close the lid. Could that be it?</p><p>Grace</p>`, 52),
        M('hd', 'inbox', { n: 'Brightwave Service Desk', e: 'noreply@servicedesk.' + D }, 'Daily summary: tickets are waiting in the queue', `<p>This is an automatic summary from the Service Desk.</p><p>New tickets are waiting to be picked up. Requests that came in by email are also in this mailbox, so you can see exactly what the user wrote.</p>`, 200, { desk: true, read: true })
      ]
    };
  };

  // Email tickets that have reached your level arrive in the helpdesk mailbox.
  function mailSync() {
    const m = S.ext('mail'), lvl = S.level();
    S.TICKETS.filter(t => t.channel === 'email' && t.level <= lvl && !m.tickets[t.id]).forEach((t, i) => {
      m.tickets[t.id] = 1;
      m.msgs.push({ id: 'tk-' + t.id, box: 'hd', folder: 'inbox', from: who(t.from), to: HD().e, subject: t.title, body: `<p>${t.body}</p>`, at: iso((95 - S.TICKETS.indexOf(t) * 4 + i) * MIN), read: false, ticket: t.id });
    });
    return m;
  }
  const inFolder = (box, folder) => S.ext('mail').msgs.filter(x => x.box === box && x.folder === folder).sort((a, b) => b.at.localeCompare(a.at));
  const oCur = () => S.ext('mail').msgs.find(x => x.id === O.sel && x.box === O.box && x.folder === O.folder);
  const oSave = () => { S.save(); S.render('outlook'); };
  const headersOf = x => x.headers || (x.ext
    ? `Received: from ${x.from.e.split('@')[1]} (192.0.2.${10 + x.id.length})\nAuthentication-Results: spf=pass smtp.mailfrom=${x.from.e.split('@')[1]}; dkim=pass; dmarc=pass action=none; compauth=pass reason=100\nFrom: "${x.from.n}" <${x.from.e}>\nX-MS-Exchange-Organization-SCL: ${x.folder === 'junk' ? 6 : 1}`
    : `Received: from LO2P265MB0001.GBRP265.PROD.OUTLOOK.COM by LO2P265MB0002.GBRP265.PROD.OUTLOOK.COM\nAuthentication-Results: spf=pass; dkim=pass; dmarc=pass; compauth=pass reason=100\nFrom: "${x.from.n}" <${x.from.e}>\nX-MS-Exchange-Organization-AuthAs: Internal\nX-MS-Exchange-Organization-SCL: -1`);

  function olList() {
    const q = O.q.toLowerCase(), sent = O.folder === 'sent' || O.folder === 'drafts';
    const list = inFolder(O.box, O.folder).filter(x => !q || (x.subject + ' ' + x.from.n + ' ' + x.from.e + ' ' + strip(x.body)).toLowerCase().includes(q));
    return list.map(x => `<button class="ol-item ${x.read ? '' : 'unread'} ${O.sel === x.id ? 'sel' : ''}" data-act="open" data-id="${x.id}" data-x="${x.ticket ? 'ol.item.ticket' : x.ext ? 'ol.item.ext' : 'ol.item'}"><span class="ava sm">${h(initials(sent ? x.to : x.from.n))}</span><span class="ol-it"><b>${h(sent ? 'To: ' + x.to : x.from.n)}</b><em>${when(x.at)}</em><span class="ol-sub">${x.flag ? S.fi('flag', 12) : ''}${x.fwd || x.attach ? S.fi('attach', 12) : ''}${h(x.subject)}</span><span class="ol-prev">${h(strip(x.body).slice(0, 90))}</span></span></button>`).join('')
      || `<div class="ol-none">${q ? 'No messages match your search.' : 'Nothing in this folder.'}</div>`;
  }
  function olRead(x) {
    if (!x) return `<div class="ol-empty">${S.app('outlook', 54)}<p>Select an item to read</p><span>Nothing is selected</span></div>`;
    const t = x.ticket && S.TICKETS.find(k => k.id === x.ticket);
    return `<div class="ol-msg">
      <h2>${h(x.subject)}</h2>
      ${x.ext ? `<div class="ol-tip ${x.phish ? 'warn' : ''}" data-x="ol.safetytip">${S.fi('info', 15)}<span>You don't often get email from <b>${h(x.from.e)}</b>. <u>Learn why this is important</u></span></div>` : ''}
      ${t ? `<div class="ol-tip ok" data-x="ol.ticket">${S.fi('ticket', 15)}<span>The Service Desk logged this email automatically as <b>${h(t.id)}</b>.</span><button class="lnk" data-act="ticket" data-id="${t.id}">Open the ticket</button></div>` : ''}
      ${x.desk ? `<div class="ol-tip ok" data-x="ol.ticket">${S.fi('ticket', 15)}<span>Work the tickets in the Service Desk, not from the inbox.</span><button class="lnk" data-act="desk">Open the Service Desk</button></div>` : ''}
      <div class="ol-from"><span class="ava">${h(initials(x.from.n))}</span><div><b>${h(x.from.n)}</b> <span class="muted" data-x="ol.sender">&lt;${h(x.from.e)}&gt;</span>${x.ext ? '<i class="ol-ext" data-x="ol.external">External</i>' : ''}<div class="muted">To: ${h(x.to)}${x.sentAs ? ` · <span data-x="ol.c.from">sent as ${h(x.sentAs)}</span>` : ''}</div></div><span class="grow"></span><span class="ol-acts">${ib('reply', 'reply', 'Reply', 'ol.reply')}${ib('replyall', 'replyall', 'Reply all', 'ol.reply')}${ib('forward', 'forward', 'Forward', 'ol.forward')}${ib('more', 'more', 'More actions', 'ol.more')}</span><span class="muted ol-when">${S.fmtDate(x.at)}</span></div>
      ${x.invite ? `<div class="ol-invite" data-x="ol.invite">${S.fi('calendar', 18)}<div><b>${h(x.invite.when)}</b><span>${h(x.invite.where)}</span></div><span class="grow"></span>${x.rsvp ? `<span class="st ok">${S.fi('success', 16)}${h(x.rsvp)}</span>` : ['Accept', 'Tentative', 'Decline'].map(r => `<button class="btn" data-act="rsvp" data-id="${r}">${r}</button>`).join('')}</div>` : ''}
      <div class="ol-body">${x.body}</div>
      ${x.fwd ? `<div class="ol-fwd" data-x="ol.fwd"><div class="muted"><b>From:</b> ${h(x.fwd.from.n)} &lt;${h(x.fwd.from.e)}&gt;<br><b>Subject:</b> ${h(x.fwd.subject)}</div>${x.fwd.body}<button class="ol-att" data-act="attach" data-x="ol.attach">${S.fi('file', 16)}<span>${h(x.fwd.attach)}<em>41 KB</em></span></button></div>` : ''}
    </div>`;
  }

  // Compose window. mode: new | reply | replyall | forward
  function compose(mode, x) {
    const quote = x ? `\n\n________________________________\nFrom: ${x.from.n} <${x.from.e}>\nSent: ${S.fmtDate(x.at)}\nSubject: ${x.subject}\n\n${strip(x.body)}` : '';
    const to = mode === 'reply' || mode === 'replyall' ? (x.folder === 'sent' ? x.to : x.from.e) : '';
    const sub = !x ? '' : (mode === 'forward' ? 'FW: ' : 'RE: ') + x.subject.replace(/^(RE|FW): /i, '');
    const fromBox = x ? x.box : O.box;
    const m = S.modal({
      title: mode === 'new' ? 'New message' : sub, theme: 'fluent', width: 640,
      body: `<div class="ffrm ol-compose">
        <label data-x="ol.c.from">From<select id="oc-from"><option value="me" ${fromBox === 'me' ? 'selected' : ''}>Alex Morgan &lt;${h(S.upn(me()))}&gt;</option><option value="hd" ${fromBox === 'hd' ? 'selected' : ''}>IT Helpdesk &lt;${h(HD().e)}&gt; (shared mailbox)</option></select></label>
        <label data-x="ol.c.to">To<input type="text" id="oc-to" list="oc-people" value="${h(to)}" placeholder="name@${h(S.MAIL)}"></label>
        <datalist id="oc-people">${S.m365Users().map(u => `<option value="${h(S.upn(u))}">${h(u.display)}</option>`).join('')}${S.state.shared.map(s => `<option value="${h(s.email)}">${h(s.name)} (shared mailbox)</option>`).join('')}</datalist>
        <label data-x="ol.c.subject">Subject<input type="text" id="oc-sub" value="${h(sub)}"></label>
        <label data-x="ol.c.body"><textarea id="oc-body" rows="11">${h(quote)}</textarea></label>
      </div>`,
      buttons: [{
        label: 'Send', primary: true, x: 'ol.c.send', onClick: api => {
          const tos = api.$('#oc-to').value.split(/[;,]/).map(s => s.trim()).filter(Boolean), body = api.$('#oc-body').value, box = api.$('#oc-from').value;
          if (!tos.length || tos.some(a => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a))) { S.alert('Outlook', 'We need to know who to send this to. Enter at least one full email address, such as <b>smartin@' + h(S.MAIL) + '</b>.', 'fluent', 'warn'); return false; }
          const st = S.ext('mail'), subject = api.$('#oc-sub').value.trim() || '(No subject)';
          const mine = box === 'hd' ? HD() : { n: 'Alex Morgan', e: S.upn(me()) };
          st.msgs.push({ id: 'm' + (++st.n), box, folder: 'sent', from: mine, to: tos.join('; '), subject, body: '<p>' + h(body).replace(/\n/g, '<br>') + '</p>', at: iso(0), read: true, sentAs: box === 'hd' ? HD().e : null });
          S.did(`Sent an email${box === 'hd' ? ' from the IT Helpdesk mailbox' : ''}`, `<p>Outlook handed the message to <b>Exchange Online</b>, which checked it against the mail flow rules and delivered it to ${h(tos.join(', '))}.</p>` +
            (box === 'hd' ? '<p>You sent it <b>as helpdesk@</b>, not as yourself. That needs the <i>Send As</i> permission on the shared mailbox, and it means the reply comes back to the shared inbox where the whole team can see it.</p>' : '<p>It went from your own address, so any reply comes only to you. For ticket work, send from the shared IT Helpdesk mailbox instead.</p>') +
            (/passw/i.test(body) ? '<p><gl-i class=warn></gl-i> Your message mentions a <b>password</b>. Never email a password to the account it unlocks, and avoid emailing passwords at all: give a temporary one by phone or in person.</p>' : '') +
            (x && x.phish && mode !== 'forward' ? '<p><gl-i class=warn></gl-i> You replied to a phishing email. Replying tells the attacker the address is live and read by a person. Report it instead.</p>' : ''));
          S.toast('Your message was sent.', 'ok', 'Outlook');
          setTimeout(() => bounce(tos, subject, box), 1300);
          oSave();
        }
      }, { label: 'Discard' }]
    });
    if (to) m.$('#oc-body').focus();
    m.$('#oc-body').setSelectionRange(0, 0);
  }
  // What comes back: a non-delivery report for an address with no mailbox, or the recipient's automatic reply.
  function bounce(tos, subject, box) {
    const st = S.ext('mail'), mine = box === 'hd' ? HD().e : S.upn(me());
    let got = 0;
    tos.forEach(a => {
      const al = a.toLowerCase();
      if (!al.endsWith('@' + S.MAIL)) return;
      const u = S.m365Users().find(v => S.upn(v).toLowerCase() === al || v.aliases.some(x => String(x).toLowerCase() === al)), shared = S.state.shared.some(s => s.email.toLowerCase() === al), grp = S.state.cloudGroups.some(g => g.email.toLowerCase() === al);
      if (shared || grp || al === HD().e) return;
      if (!u || !S.hasMailbox(u)) {
        st.msgs.push({ id: 'm' + (++st.n), box, folder: 'inbox', from: { n: 'Microsoft Outlook', e: 'MicrosoftExchange329e71ec88ae4615bbc36ab6ce41109e@' + S.MAIL }, to: mine, subject: 'Undeliverable: ' + subject, read: false, at: iso(0), ndr: true,
          body: `<p><b>Your message to ${h(a)} couldn't be delivered.</b></p><p>${u ? h(u.display) + ' does not have a mailbox' : h(a.split('@')[0]) + ' wasn\'t found at ' + h(S.MAIL)}.</p><p class="muted">Diagnostic information for administrators:<br><code>550 5.1.10 RESOLVER.ADR.RecipientNotFound; Recipient ${h(a)} not found by SMTP address lookup</code></p>` });
        got++;
      } else if (u.autoReply) {
        st.msgs.push({ id: 'm' + (++st.n), box, folder: 'inbox', from: { n: u.display, e: S.upn(u) }, to: mine, subject: 'Automatic reply: ' + subject, read: false, at: iso(0), body: `<p>${h(u.autoReply)}</p>`, auto: true });
        got++;
      }
    });
    if (got) { S.toast('New mail in ' + (box === 'hd' ? 'IT Helpdesk' : 'Inbox'), '', 'Outlook'); oSave(); }
  }

  const moveTo = (x, folder) => { x.folder = folder; if (O.sel === x.id) O.sel = null; oSave(); };
  function report(x, kind) {
    const st = S.ext('mail');
    if (kind === 'phish') {
      S.did(`Reported a phishing email`, `<p><b>Report phishing</b> removed the message from the mailbox and sent a copy to Microsoft and to the company's security mailbox, where it helps train the filter and lets an administrator pull the same email out of everyone else's inbox.</p>` + (x.phish || x.fwd
        ? `<p><gl-i class=ok></gl-i> Good call. The signs: an outside sender pretending to be a known name, urgency ("today", "final notice"), a link or attachment, and failed sender checks (SPF/DKIM/DMARC) in the message details.</p><p>A second-line follow-up is to search for the same sender in <b>Exchange › Message trace</b> and block it.</p>`
        : `<p>This one was probably genuine. A false report does no harm, but tell the sender you did not read it.</p>`));
      if ((x.phish || x.fwd) && !st.phishXp) { st.phishXp = true; S.addXp(15, 'Reported a phishing email'); }
      S.toast('Thanks for reporting. The message was removed.', 'ok', 'Outlook');
      moveTo(x, 'deleted');
    } else {
      S.did('Reported junk email', '<p>The message moved to Junk Email and the sender was added to this mailbox\'s blocked senders. Junk is unwanted advertising; phishing tries to steal something. Use the right button: only phishing reports alert the security team.</p>');
      moveTo(x, 'junk');
    }
  }
  function msgMenu(x, e, anchor) {
    S.ctx(e, [
      { label: 'Reply', x: 'ol.reply', onClick: () => compose('reply', x) }, { label: 'Reply all', x: 'ol.reply', onClick: () => compose('replyall', x) }, { label: 'Forward', x: 'ol.forward', onClick: () => compose('forward', x) }, { sep: 1 },
      { label: x.folder === 'deleted' ? 'Delete permanently' : 'Delete', x: 'ol.delete', onClick: () => oActs.delete() }, { label: 'Archive', x: 'ol.archive', disabled: x.folder === 'archive', onClick: () => moveTo(x, 'archive') },
      { label: 'Move', x: 'ol.move', sub: FOLDERS.filter(f => f[0] !== x.folder && f[0] !== 'drafts' && f[0] !== 'sent').map(f => ({ label: f[1], onClick: () => moveTo(x, f[0]) })) }, { sep: 1 },
      { label: x.read ? 'Mark as unread' : 'Mark as read', x: 'ol.unread', onClick: () => { x.read = !x.read; oSave(); } }, { label: x.flag ? 'Clear flag' : 'Flag', x: 'ol.flag', onClick: () => { x.flag = !x.flag; oSave(); } }, { sep: 1 },
      { label: 'Report', x: 'ol.report', sub: [{ label: 'Report phishing', x: 'ol.report', onClick: () => report(x, 'phish') }, { label: 'Report junk', x: 'ol.report', onClick: () => report(x, 'junk') }] },
      { label: 'View message details', x: 'ol.headers', onClick: () => oActs.headers() }
    ], anchor, 'fl');
  }
  const oActs = {
    open(d) { const x = S.ext('mail').msgs.find(k => k.id === d.id); if (!x) return; O.sel = x.id; x.read = true; oSave(); },
    folder(d) { O.box = d.box; O.folder = d.id; O.sel = null; O.q = ''; S.render('outlook'); },
    new() { compose('new'); },
    reply() { const x = oCur(); if (x) compose('reply', x); }, replyall() { const x = oCur(); if (x) compose('replyall', x); }, forward() { const x = oCur(); if (x) compose('forward', x); },
    delete() {
      const x = oCur(); if (!x) return;
      if (x.folder !== 'deleted') return moveTo(x, 'deleted');
      S.confirm('Delete permanently', 'This will be permanently deleted from this folder. An administrator can still recover it for 14 days from <i>Recoverable Items</i>.<br><br>Continue?', () => { const st = S.ext('mail'); st.msgs = st.msgs.filter(k => k.id !== x.id); O.sel = null; oSave(); }, 'fluent');
    },
    archive() { const x = oCur(); if (x) moveTo(x, 'archive'); },
    report(d, e, el) { const x = oCur(); if (x) S.ctx(e, [{ label: 'Report phishing', x: 'ol.report', onClick: () => report(x, 'phish') }, { label: 'Report junk', x: 'ol.report', onClick: () => report(x, 'junk') }], el, 'fl'); },
    unread() { const x = oCur(); if (x) { x.read = !x.read; if (!x.read) O.sel = null; oSave(); } },
    flag() { const x = oCur(); if (x) { x.flag = !x.flag; oSave(); } },
    more(d, e, el) { const x = oCur(); if (x) msgMenu(x, e, el); },
    headers() {
      const x = oCur(); if (!x) return;
      S.explain('ol.headers', true);
      S.modal({ title: 'Message details', theme: 'fluent', width: 640, body: `<p class="muted" style="margin-bottom:8px">Internet headers: the route the message took and the result of the sender checks.</p><pre class="ol-headers" data-x="ol.headers">${h(headersOf(x))}</pre>`, buttons: [{ label: 'Close', primary: true }] });
    },
    ticket(d) { S.openTicket(d.id); }, desk() { S.go('tickets'); },
    rsvp(d) { const x = oCur(); x.rsvp = d.id === 'Accept' ? 'Accepted' : d.id === 'Decline' ? 'Declined' : 'Tentatively accepted'; S.did(`${x.rsvp} the meeting "${x.subject}"`, '<p>Your answer went back to the organiser and the meeting was added to your calendar. Recurring meetings like a daily stand-up are one invitation that covers every occurrence.</p>'); oSave(); },
    link(d) { S.explain('ol.link', true); S.alert('This link is not what it says', `The text says one thing, but the link really goes to:<br><br><code>${h(d.url)}</code><br><br>Read the address from the <b>right</b>: the real site is <b>session-verify.example</b>, not Microsoft. "login.microsoftonline.com" is only a made-up subdomain in front of it.<br><br>In real life this opens a copy of the Microsoft sign-in page that steals the password. Do not click — use <b>Report › Report phishing</b>.`, 'fluent', 'error'); },
    attach() { S.explain('ol.attach', true); S.alert('Do not open this attachment', 'The name ends in <b>.pdf.htm</b>. It is not a PDF: it is a web page that opens in the browser and shows a fake sign-in form.<br><br>Double extensions (.pdf.htm, .docx.exe) are a classic trick, because Windows hides the last extension by default.', 'fluent', 'error'); },
    side(d) { S.explain(d.x, true); }
  };

  S.views.outlook = {
    render(root) {
      const st = mailSync(), cur = oCur();
      const unread = (box, f) => st.msgs.filter(x => x.box === box && x.folder === f && !x.read).length;
      const folders = (box, label, sub, x) => `<div class="ol-acct" data-x="${x}">${S.fi('chev', 12)}<b>${h(label)}</b><em>${h(sub)}</em></div>` + FOLDERS.map(f => { const n = f[0] === 'drafts' || f[0] === 'sent' ? 0 : unread(box, f[0]); return `<button class="${O.box === box && O.folder === f[0] ? 'on' : ''}" data-act="folder" data-box="${box}" data-id="${f[0]}" data-x="ol.f.${f[0]}">${S.fi(f[2], 16)}<span>${f[1]}</span>${n ? `<b>${n}</b>` : ''}</button>`; }).join('');
      const dis = cur ? '' : 'disabled';
      root.innerHTML = S.frame.win({
        icon: S.app('outlook', 16), title: `${(FOLDERS.find(f => f[0] === O.folder) || [])[1]} - ${O.box === 'hd' ? 'IT Helpdesk' : 'Alex Morgan'} - Outlook`, x: 'ol.window', body: `
      <div class="ol">
        <div class="ol-top"><b data-x="ol.window">Outlook</b><label class="ol-search" data-x="ol.search">${S.fi('search', 16)}<input type="text" id="ol-q" placeholder="Search" value="${h(O.q)}" spellcheck="false"></label><span class="grow"></span><span class="ava sm me" data-x="m.me">AM</span></div>
        <div class="ol-ribbon">
          <button class="ol-new" data-act="new" data-x="ol.new">${S.fi('mail', 16)}<span>New mail</span></button><i></i>
          ${ib('delete', 'trash', 'Delete', 'ol.delete', dis)}${ib('archive', 'archive', 'Archive', 'ol.archive', dis)}${ib('report', 'shield', 'Report', 'ol.report', dis)}<i></i>
          ${ib('reply', 'reply', 'Reply', 'ol.reply', dis)}${ib('replyall', 'replyall', 'Reply all', 'ol.reply', dis)}${ib('forward', 'forward', 'Forward', 'ol.forward', dis)}<i></i>
          ${ib('unread', 'mail', cur && !cur.read ? 'Mark read' : 'Mark unread', 'ol.unread', dis)}${ib('flag', 'flag', 'Flag', 'ol.flag', dis)}${ib('headers', 'info', 'Message details', 'ol.headers', dis)}
        </div>
        <div class="ol-main">
          <div class="ol-rail"><button class="on" data-x="ol.rail.mail" title="Mail">${S.fi('mail', 20)}</button><button data-act="side" data-x="ol.rail.calendar" title="Calendar">${S.fi('calendar', 20)}</button><button data-act="side" data-x="ol.rail.people" title="People">${S.fi('people', 20)}</button><button data-act="side" data-x="ol.rail.todo" title="To Do">${S.fi('check', 20)}</button></div>
          <div class="ol-folders" data-scroll="olfold">${folders('me', 'Alex Morgan', S.upn(me()), 'ol.mailbox')}${folders('hd', 'IT Helpdesk', HD().e, 'ol.shared')}</div>
          <div class="ol-list" data-x="ol.list"><div class="ol-lh"><b>${(FOLDERS.find(f => f[0] === O.folder) || [])[1]}</b><span class="muted">${O.box === 'hd' ? 'IT Helpdesk' : 'Alex Morgan'}</span></div><div id="ol-list" data-scroll="ollist">${olList()}</div></div>
          <div class="ol-read" data-scroll="olread">${olRead(cur)}</div>
        </div>
      </div>` });
      root.onclick = e => { const a = e.target.closest('[data-act]'); if (a && !a.disabled && oActs[a.dataset.act]) { if (a.tagName === 'A') e.preventDefault(); oActs[a.dataset.act](a.dataset, e, a); } };
      root.oncontextmenu = e => { const it = e.target.closest('.ol-item'); if (!it) return; const x = st.msgs.find(k => k.id === it.dataset.id); O.sel = x.id; x.read = true; oSave(); msgMenu(x, e); };
      const q = $('#ol-q', root);
      q.oninput = () => { O.q = q.value; $('#ol-list', root).innerHTML = olList(); };
    }
  };

  // ===========================================================================
  // TEAMS
  // ===========================================================================
  const T = { tab: 'chat', chat: 'u-priya', chan: 'it-general', draft: '', typing: null, n: 0 };
  const CHANNELS = [
    { team: 'IT Team', id: 'it-general', name: 'General', x: 'tms.chan.general' }, { team: 'IT Team', id: 'it-esc', name: 'Escalations', x: 'tms.chan.esc' }, { team: 'IT Team', id: 'it-change', name: 'Change notices', x: 'tms.chan.change' },
    { team: 'All Company', id: 'all-general', name: 'General', x: 'tms.chan.all' }
  ];
  S.extSeed.teams = function () {
    const msg = (t, mins) => [{ me: false, t, at: iso(mins * MIN) }];
    const post = (by, t, mins, pin) => ({ by, t, at: iso(mins * MIN), pin: !!pin, likes: 0, replies: [] });
    return {
      status: 'Available', seen: {},
      chats: {
        'u-priya': msg('Morning Alex. The queue is all yours today. If anything is beyond first line, post it in Escalations — and tell me what you have already checked.', 170),
        'u-sophie': msg('Hi Alex, are you around? I am back from holiday and cannot get into anything. I will ring the desk.', 150),
        'u-daniel': msg('Alex — my laptop keeps nagging about updates. Could you sort it remotely while I am in my 2pm meeting? I will leave it on.', 70),
        'u-grace': msg('Is something wrong with the network? Excel has frozen on me and the whole laptop is crawling.', 50),
        'u-jack': msg('Nothing is printing for me and the printers have vanished from the list?! I have contracts to get out today.', 35)
      },
      posts: {
        'it-general': [post('u-priya', 'Reminder: verify identity before <b>every</b> password reset — call back on the desk extension or check the employee ID. No exceptions, even for managers.', 1500)],
        'it-esc': [post('u-priya', '<b>How to escalate to second line</b><br>Ticket number · what the user reported · what you checked · what you ruled out · what you need from us.<br>"It does not work, please look" gets sent back.', 2900, true)],
        'it-change': [post('u-priya', '<b>Change notice:</b> the intranet server BW-WEB01 moved to a new address (10.10.0.30) last night. DNS is updated. A PC that still goes to the old address has a stale DNS cache.', 600), post('u-priya', '<b>Patching:</b> the Workstations update ring installs every Thursday at 18:00. A laptop that is never restarted never finishes installing.', 4300)],
        'all-general': [post('u-fatima', 'Please welcome <b>Zoe Carter</b>, who joins the Sales team as a Sales Executive <gl-i class=star></gl-i>', 300), post('u-carlos', 'Warehouse Wi-Fi maintenance this Saturday 07:00–09:00. Handheld scanners will be offline.', 2000)]
      }
    };
  };
  const tSave = () => { S.save(); S.render('teams'); };
  // Presence comes from the real account: someone who cannot sign in is offline.
  function presence(u) {
    if (!u.enabled || u.locked) return ['offline', 'Offline'];
    if (u.autoReply) return ['oof', 'Out of office'];
    const pc = pcOf(u);
    if (pc && (pc.issues.dhcp || pc.trustBroken)) return ['offline', 'Offline'];
    return { 'u-daniel': ['busy', 'In a meeting'], 'u-carlos': ['away', 'Away'], 'u-omar': ['busy', 'Busy'] }[u.id] || ['available', 'Available'];
  }
  const dot = p => `<i class="pr pr-${p[0]}" title="${p[1]}"></i>`;
  const faultFixed = u => { const pc = pcOf(u), p = pc && S.pcx(pc.id); return S.TICKETS.filter(t => t.from === u.id || t.target === u.id).every(t => t.check()) && (!pc || (!Object.values(pc.issues).some(Boolean) && !pc.trustBroken && p.updates === 'ok' && !p.restart)); };
  // What the (simulated) person answers.
  function replyFor(u, text) {
    const t = text.toLowerCase(), pc = pcOf(u);
    if (u.id === 'u-priya') return /escalat|stuck|second line|l2|help/.test(t) ? 'Put it in the Escalations channel with the ticket number, what you checked and what you ruled out. I will pick it up from there.' : /\?/.test(t) ? 'Good question — check the Knowledge Base first, it is probably in there. If not, ask me again.' : 'Noted, thanks.';
    if (/quick ?assist|remote|screen|code|connect/.test(t)) return pc && !S.reachable(pc) ? 'I cannot open anything — the laptop has no network at all. Can you come over to my desk?' : pc && pc.trustBroken ? 'I cannot even sign in to the laptop, so I cannot open anything on it.' : 'OK, I have opened Quick Assist. What code do I type in?';
    if (/restart|reboot|turn it off/.test(t)) return 'OK, restarting now — give me a couple of minutes.';
    if (/password/.test(t)) return 'Got it, thank you! I will change it as soon as I am in.';
    if (/sign out|log ?off|sign back in|log ?out/.test(t)) return 'Signing out and back in now…';
    if (/try|working|fixed|sorted|should be|done|can you check/.test(t)) return faultFixed(u) ? 'Yes! All working now. Thank you so much!' : 'Still the same, I am afraid.';
    if (/\?/.test(t)) return pc ? `Not sure, sorry. I am on ${pc.name} if that helps.` : 'Not sure, sorry!';
    return ['OK, thanks.', 'Thanks Alex!', 'Will do.'][T.n++ % 3];
  }
  function sendChat(u, text) {
    const st = S.ext('teams'), p = presence(u);
    (st.chats[u.id] = st.chats[u.id] || []).push({ me: true, t: text, at: iso(0) });
    T.draft = '';
    if (p[0] === 'offline') { S.explain('tms.presence', true); return tSave(); }      // nobody there to answer
    T.typing = u.id; tSave();
    setTimeout(() => { T.typing = null; if (!S.obj(u.id)) return; st.chats[u.id].push({ me: false, t: replyFor(u, text), at: iso(0) }); if (!(S.isOpen('teams') && T.tab === 'chat' && T.chat === u.id)) S.toast(`<b>${h(u.display)}</b> sent a message`, '', 'Microsoft Teams'); tSave(); }, 1400);
  }
  function sendPost(text) {
    const st = S.ext('teams'), list = st.posts[T.chan] = st.posts[T.chan] || [];
    const p = { by: S.ME, t: h(text), at: iso(0), likes: 0, replies: [] };
    list.push(p); T.draft = '';
    if (T.chan === 'it-esc') {
      const ok = /(inc|req|sec)-?\d+/i.test(text) && text.length > 60;
      S.did('Escalated to second line in Teams', `<p>You posted in the IT team's <b>Escalations</b> channel. This is how work moves from first line to second line: in writing, where the whole team can see it.</p>${ok ? '<p><gl-i class=ok></gl-i> You gave a ticket number and some detail, which is what second line needs to start without calling you back.</p>' : '<p><gl-i class=warn></gl-i> A good escalation has: the <b>ticket number</b>, what the user reported, what you checked, what you ruled out and what you need. Yours was short on that.</p>'}`);
      setTimeout(() => { p.replies.push({ by: 'u-priya', t: ok ? 'Thanks, that is clear. Leave the ticket assigned to you, add these notes to it and I will take a look after my 11:00.' : 'Which ticket is this, and what have you tried so far? Please add the ticket number and what you ruled out.', at: iso(0) }); tSave(); }, 1500);
    } else setTimeout(() => { p.likes = 1; tSave(); }, 1200);
    tSave();
  }
  function call(u) {
    const p = presence(u), t = S.TICKETS.find(k => k.from === u.id && k.channel === 'phone' && k.level <= S.level() && S.ticketStatus(k) !== 'resolved');
    S.explain('tms.call', true);
    const m = S.modal({ title: 'Call with ' + u.display, theme: 'fluent', width: 430, body: `<div class="tms-call"><span class="ava">${h(initials(u.display))}</span><h3>${h(u.display)}</h3><p class="muted" id="tc-st">Calling…</p><div id="tc-say"></div></div>`, buttons: [{ label: 'Hang up', primary: true }] });
    setTimeout(() => {
      if (!m.root.isConnected) return;
      if (p[0] === 'offline' || p[0] === 'oof') { m.$('#tc-st').textContent = 'No answer'; m.$('#tc-say').innerHTML = `<p>${h(u.first)} is ${p[1].toLowerCase()}. ${p[0] === 'offline' ? 'Someone who cannot sign in cannot answer Teams either — try their desk phone or mobile.' : ''}</p>`; return; }
      m.$('#tc-st').textContent = 'Connected';
      m.$('#tc-say').innerHTML = t ? `<blockquote>${t.body}</blockquote><button class="lnk" id="tc-open">Open ${h(t.id)} in the Service Desk</button>` : `<blockquote>"Hi Alex, ${faultFixed(u) ? 'all good here thanks. What can I do for you?' : 'glad you called — it is still not right.'}"</blockquote>`;
      const b = m.$('#tc-open'); if (b) b.onclick = () => { m.close(); S.openTicket(t.id); };
    }, 1500);
  }

  const tActs = {
    tab(d) { T.tab = d.id; T.draft = ''; S.render('teams'); },
    chat(d) { T.chat = d.id; T.draft = ''; S.render('teams'); },
    chan(d) { T.chan = d.id; T.draft = ''; S.render('teams'); },
    send() { const txt = T.draft.trim(); if (!txt) return; if (T.tab === 'teams') return sendPost(txt); const u = S.obj(T.chat); if (u) sendChat(u, txt); },
    call(d) { const u = S.obj(d.id || T.chat); if (u) call(u); },
    share() { S.explain('tms.share', true); S.alert('Share screen', 'Screen sharing in a Teams call lets you <b>see</b> the user\'s screen, and they can give you control — but you cannot answer an admin (UAC) prompt through it.<br><br>For hands-on support use <b>Quick Assist</b> instead.', 'fluent'); },
    newchat() {
      S.pick({ title: 'New chat', theme: 'fluent', multi: false, prompt: 'To: enter a name', items: S.m365Users().filter(u => u.id !== S.ME && u.licenses.some(l => (S.LICENSES.find(k => k.id === l) || {}).teams)).map(u => ({ id: u.id, label: u.display, sub: u.title })), onPick: ids => { const st = S.ext('teams'); st.chats[ids[0]] = st.chats[ids[0]] || []; T.tab = 'chat'; T.chat = ids[0]; tSave(); } });
    },
    status(d, e, el) { const st = S.ext('teams'); S.ctx(e, ['Available', 'Busy', 'Do not disturb', 'Be right back', 'Appear away'].map(s => ({ label: s, checked: st.status === s, x: 'tms.presence', onClick: () => { st.status = s; tSave(); } })), el, 'fl'); },
    like(d) { const p = S.ext('teams').posts[T.chan][+d.id]; p.likes = (p.likes || 0) + 1; tSave(); },
    side(d) { S.explain(d.x, true); }
  };
  const bubble = (m, u) => `<div class="tms-m ${m.me ? 'me' : ''}">${m.me ? '' : `<span class="ava sm">${h(initials(u.display))}</span>`}<div><em>${m.me ? '' : h(u.display) + ' · '}${when(m.at)}</em><p>${h(m.t)}</p></div></div>`;
  const STAT = { Available: 'available', Busy: 'busy', 'Do not disturb': 'busy', 'Be right back': 'away', 'Appear away': 'away' };

  S.views.teams = {
    render(root) {
      const st = S.ext('teams');
      const ids = Object.keys(st.chats).filter(id => S.obj(id)).sort((a, b) => ((st.chats[b].slice(-1)[0] || {}).at || '').localeCompare((st.chats[a].slice(-1)[0] || {}).at || ''));
      if (!S.obj(T.chat)) T.chat = ids[0];
      if (T.tab === 'chat' && T.chat) st.seen[T.chat] = (st.chats[T.chat] || []).length;
      const unread = id => { const c = st.chats[id]; return c.length > (st.seen[id] || 0) && !c[c.length - 1].me; };
      const nUnread = ids.filter(unread).length;
      const rail = [['activity', 'bell', 'Activity', 'tms.rail.activity'], ['chat', 'chat', 'Chat', 'tms.rail.chat'], ['teams', 'people', 'Teams', 'tms.rail.teams'], ['calendar', 'calendar', 'Calendar', 'tms.rail.calendar'], ['calls', 'call', 'Calls', 'tms.rail.calls']];
      let side = '', main = '';
      const box = ph => `<div class="tms-box" data-x="tms.compose"><input type="text" id="tms-in" placeholder="${ph}" value="${h(T.draft)}" autocomplete="off"><button data-act="side" data-x="tms.compose" title="Emoji">${S.fi('smile', 18)}</button><button data-act="side" data-x="tms.attach" title="Attach files">${S.fi('attach', 18)}</button><button class="go" data-act="send" data-x="tms.compose" title="Send">${S.fi('send', 18)}</button></div>`;

      if (T.tab === 'chat' || T.tab === 'activity') {
        side = `<div class="tms-sh"><b>Chat</b><button data-act="newchat" data-x="tms.newchat" title="New chat">${S.fi('pen', 16)}</button></div>` + ids.map(id => { const u = S.obj(id), c = st.chats[id], last = c[c.length - 1]; return `<button class="tms-c ${T.chat === id && T.tab === 'chat' ? 'on' : ''} ${unread(id) ? 'unread' : ''}" data-act="chat" data-id="${id}" data-x="tms.chat"><span class="ava sm">${h(initials(u.display))}${dot(presence(u))}</span><span><b>${h(u.display)}</b><em>${last ? (last.me ? 'You: ' : '') + h(last.t.slice(0, 44)) : h(u.title)}</em></span></button>`; }).join('');
      }
      if (T.tab === 'chat') {
        const u = S.obj(T.chat);
        main = !u ? '<div class="tms-none">Pick a chat, or start a new one.</div>' : `<div class="tms-h"><span class="ava sm">${h(initials(u.display))}${dot(presence(u))}</span><div><b>${h(u.display)}</b><em data-x="tms.presence">${presence(u)[1]} · ${h(u.title)}</em></div><span class="grow"></span><button data-act="call" data-x="tms.call" title="Video call">${S.fi('video', 18)}</button><button data-act="call" data-x="tms.call" title="Audio call">${S.fi('call', 18)}</button><button data-act="share" data-x="tms.share" title="Share screen">${S.fi('screen', 18)}</button></div>
          <div class="tms-msgs">${(st.chats[u.id] || []).map(m => bubble(m, u)).join('') || '<div class="tms-none">This is the start of your chat.</div>'}${T.typing === u.id ? `<div class="tms-typing">${h(u.first)} is typing…</div>` : ''}${presence(u)[0] === 'offline' && (st.chats[u.id] || []).some(m => m.me) ? `<div class="tms-typing" data-x="tms.presence">${h(u.first)} is offline and will see this when they can sign in again.</div>` : ''}</div>${box('Type a message')}`;
      } else if (T.tab === 'activity') {
        main = `<div class="tms-h"><b>Activity</b></div><div class="tms-msgs">${ids.map(id => { const u = S.obj(id), c = st.chats[id].filter(m => !m.me).slice(-1)[0]; return c ? `<button class="tms-act" data-act="chat" data-id="${id}" data-x="tms.rail.activity"><span class="ava sm">${h(initials(u.display))}</span><span><b>${h(u.display)}</b> sent you a message<em>${h(c.t.slice(0, 90))}</em></span><i>${when(c.at)}</i></button>` : ''; }).join('')}</div>`;
      } else if (T.tab === 'teams') {
        const ch = CHANNELS.find(c => c.id === T.chan);
        side = `<div class="tms-sh"><b>Teams</b></div>` + ['IT Team', 'All Company'].map(tn => `<div class="tms-team" data-x="tms.team"><span class="tms-tl">${initials(tn)}</span>${tn}</div>` + CHANNELS.filter(c => c.team === tn).map(c => `<button class="tms-ch ${T.chan === c.id ? 'on' : ''}" data-act="chan" data-id="${c.id}" data-x="${c.x}">${c.name}</button>`).join('')).join('');
        main = `<div class="tms-h"><span class="tms-tl">${initials(ch.team)}</span><div><b>${ch.name}</b><em>${ch.team}</em></div></div>
          <div class="tms-msgs">${(st.posts[T.chan] || []).map((p, i) => { const u = S.obj(p.by) || { display: 'Former employee' }; return `<div class="tms-post" data-x="${ch.x}"><span class="ava sm">${h(initials(u.display))}</span><div><em>${h(u.display)} · ${when(p.at)}${p.pin ? ' · <gl-i class=pin></gl-i> Pinned' : ''}</em><p>${p.t}</p><span class="tms-re"><button data-act="like" data-id="${i}">${S.fi('like', 14)}${p.likes || ''}</button></span>${p.replies.map(r => `<div class="tms-reply"><em>${h((S.obj(r.by) || {}).display || '')} · ${when(r.at)}</em><p>${h(r.t)}</p></div>`).join('')}</div></div>`; }).join('')}</div>${box(T.chan === 'it-esc' ? 'Escalate: ticket number, what you checked, what you need' : 'Start a post')}`;
      } else if (T.tab === 'calls') {
        side = `<div class="tms-sh"><b>Calls</b></div><div class="tms-note" data-x="tms.rail.calls">Speed dial</div>`;
        main = `<div class="tms-h"><b>Speed dial</b></div><div class="tms-msgs tms-dial">${S.m365Users().filter(u => u.id !== S.ME && u.parent && u.parent !== 'bw-svc' && u.licenses.length).map(u => `<div class="tms-d" data-x="tms.call"><span class="ava sm">${h(initials(u.display))}${dot(presence(u))}</span><span><b>${h(u.display)}</b><em>${h(u.title)}</em></span><button data-act="call" data-id="${u.id}" title="Call">${S.fi('call', 16)}</button></div>`).join('')}</div>`;
      } else {
        side = `<div class="tms-sh"><b>Calendar</b></div><div class="tms-note">This week</div>`;
        main = `<div class="tms-h"><b>Calendar</b></div><div class="tms-msgs">${[['Every weekday 09:30', 'IT team stand-up', 'Teams meeting · organised by Priya Nair'], ['Thursday 18:00', 'Patch window: Workstations ring', 'Laptops must be on and restarted afterwards'], ['Friday 15:00', 'Change board', 'Review of next week\'s planned changes']].map(r => `<div class="tms-post" data-x="tms.rail.calendar"><span class="tms-tl">${S.fi('calendar', 16)}</span><div><em>${r[0]}</em><p><b>${r[1]}</b><br>${r[2]}</p></div></div>`).join('')}</div>`;
      }

      root.innerHTML = S.frame.win({
        icon: S.app('teams', 16), title: (T.tab === 'teams' ? 'Teams' : T.tab[0].toUpperCase() + T.tab.slice(1)) + ' | Microsoft Teams', x: 'tms.window', body: `
      <div class="tms">
        <div class="tms-top"><label class="tms-search" data-x="tms.search">${S.fi('search', 15)}<input type="text" placeholder="Search" spellcheck="false"></label><span class="grow"></span><span class="tms-org">${h(S.COMPANY)}</span><button class="tms-me" data-act="status" data-x="tms.presence" title="${h(st.status)}"><span class="ava sm me">AM</span><i class="pr pr-${STAT[st.status]}"></i></button></div>
        <div class="tms-main">
          <div class="tms-rail">${rail.map(r => `<button class="${T.tab === r[0] ? 'on' : ''}" data-act="tab" data-id="${r[0]}" data-x="${r[3]}">${S.fi(r[1], 20)}<span>${r[2]}</span>${r[0] === 'chat' && nUnread ? `<b>${nUnread}</b>` : ''}</button>`).join('')}</div>
          <div class="tms-side" data-scroll="tmsside">${side}</div>
          <div class="tms-conv">${main}</div>
        </div>
      </div>` });
      root.onclick = e => { const a = e.target.closest('[data-act]'); if (a && tActs[a.dataset.act]) tActs[a.dataset.act](a.dataset, e, a); };
      const msgs = $('.tms-msgs', root); if (msgs && T.tab !== 'calls') msgs.scrollTop = msgs.scrollHeight;
      const inp = $('#tms-in', root);
      if (inp) { inp.oninput = () => { T.draft = inp.value; }; inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); tActs.send(); } }; if (S.view === 'teams') { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); } }
    }
  };

  // ===========================================================================
  // QUICK ASSIST
  // ===========================================================================
  // step: home → code (you give the user the code) → wait (they type it, then allow sharing) → live · fail
  const Q = { step: 'home', pc: null, code: '', control: false, asking: false, paused: false, uac: false, desk: false, why: '', since: 0 };
  const TOOLS = [['taskmgr', 'Task Manager'], ['settings', 'Settings'], ['explorer', 'File Explorer'], ['services', 'Services'], ['eventvwr', 'Event Viewer'], ['devmgmt', 'Device Manager'], ['term', 'PowerShell']];
  const helpable = () => S.all('computer').filter(c => c.id !== S.MYPC && S.obj(c.user));
  const qDraw = () => S.render('qa');
  const via = () => Q.desk ? 'desk' : 'qa';
  function qEnd(quiet) {
    const was = Q.pc && S.obj(Q.pc);
    S.releaseHosts(via());
    Object.assign(Q, { step: 'home', pc: null, control: false, asking: false, paused: false, uac: false, desk: false });
    if (was && !quiet) S.toast(`Session with <b>${h(was.name)}</b> ended.`, '', 'Quick Assist');
    qDraw();
  }
  function openTool(app) {
    const c = S.obj(Q.pc);
    if (!Q.control) { S.explain('qa.control', true); return S.alert('Quick Assist', 'You can only <b>see</b> this screen. Choose <b>Request control</b> and wait for the user to allow it before you use their mouse and keyboard.', 'fluent'); }
    if (Q.paused) return S.alert('Quick Assist', 'The session is paused. Resume it first.', 'fluent');
    const go = () => { if (app === 'term') S.termAt(c.id); else S.openOn(app, c.id, via()); };
    // Admin tools raise a User Account Control prompt on the user's PC, because they are not an administrator.
    if (Q.uac || ['taskmgr', 'settings', 'explorer'].includes(app)) return go();
    S.explain('qa.uac', true);
    S.modal({
      title: 'User Account Control', width: 440, cls: 'uac',
      body: `<div class="uac-h">Do you want to allow this app to make changes to your device?</div><div class="uac-b"><p><b>${app === 'term' ? 'Windows PowerShell' : 'Microsoft Management Console'}</b><br>Verified publisher: Microsoft Windows</p><p>To continue, enter an admin user name and password.</p><div class="frm"><label>User name<input type="text" value="${S.NETBIOS}\\amorgan" disabled></label><label>Password<input type="text" value="••••••••••  (typed by you — simulated)" disabled></label></div></div>`,
      buttons: [{ label: 'Yes', primary: true, x: 'qa.uac', onClick: () => { Q.uac = true; go(); } }, { label: 'No' }]
    });
  }
  // What is on the user's screen: the symptom they are complaining about.
  function symptom(c) {
    const p = S.pcx(c.id), w = (t, b, x) => `<div class="qa-w" data-x="${x}"><div class="qa-wt">${t}</div><div class="qa-wb">${b}</div></div>`;
    if (c.issues.spooler) return w('Print', '<b>Printer</b><div class="qa-f">No printers installed</div><p class="bad">Before you can print, you need to install a printer.</p>', 'qa.symptom');
    if (c.issues.dns) return w('intranet - Microsoft Edge', '<h4>Hmmm… can\'t reach this page</h4><p><b>intranet</b> took too long to respond.</p><code>ERR_CONNECTION_TIMED_OUT</code>', 'qa.symptom');
    if (c.issues.gpo) return w('This PC - File Explorer', '<div class="qa-f">Local Disk (C:)</div><div class="qa-f">Home (H:)</div><p class="muted">Network locations: 1 — the F: drive the user expects is not here.</p>', 'qa.symptom');
    if (p.updates === 'due') return w('Windows Update', '<h4>Your device is missing important security updates</h4><p>Updates are available. Required by your organisation.</p>', 'qa.symptom');
    if (p.restart) return w('Windows Update', '<h4>Restart required</h4><p>Your device will restart outside of active hours. This PC has not been restarted for 23 days.</p>', 'qa.symptom');
    return w('Inbox - Outlook', '<p>Nothing unusual on screen. Ask the user to show you what they were doing when it went wrong.</p>', 'qa.symptom');
  }

  const qActs = {
    start() { Q.code = Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join(''); Q.step = 'code'; Q.pc = null; qDraw(); },
    entered() {
      const sel = $('#qa-who'); Q.pc = sel && sel.value; const c = S.obj(Q.pc);
      if (!c) return;
      Q.step = 'wait'; Q.why = ''; qDraw();
      setTimeout(() => {
        if (Q.step !== 'wait') return;
        const u = S.obj(c.user);
        if (!S.reachable(c)) Q.why = `<b>${h(c.name)}</b> has no network connection, so ${h(u.first)} cannot reach the Quick Assist service to enter the code. Quick Assist needs internet access at <b>both</b> ends.`;
        else if (c.trustBroken) Q.why = `${h(u.first)} cannot sign in to Windows on <b>${h(c.name)}</b> at all, so there is no desktop to open Quick Assist on.`;
        else if (!u.enabled || u.locked) Q.why = `${h(u.display)}'s account is ${u.locked ? 'locked out' : 'disabled'}, so nobody is signed in on <b>${h(c.name)}</b> to accept the session.`;
        if (Q.why) { Q.step = 'fail'; S.explain('qa.fail', true); return qDraw(); }
        Q.step = 'live'; Q.since = Date.now(); Q.control = false; Q.desk = false;
        S.did(`Started a Quick Assist session with ${u.display}`, `<p>${h(u.first)} typed your 6-character code and then clicked <b>Allow</b> on the "Share your screen?" prompt. Both PCs connected outwards to Microsoft's relay service over HTTPS, which is why it works through firewalls with nothing to set up.</p><p>Right now you can only <b>watch</b>. Taking control needs a second, separate permission from the user.</p>`);
        qDraw();
      }, 1700);
    },
    desk() { const c = S.obj(Q.pc); Q.step = 'live'; Q.desk = true; Q.control = true; Q.uac = false; Q.since = Date.now(); S.did(`Walked over to ${c.name}`, '<p>When a PC has no network, or the user cannot sign in, remote tools are useless. Going to the desk is a normal part of first-line support — take the ticket number with you.</p><p>At the PC you sign in with a <b>local administrator</b> account, or answer the admin prompts with your own credentials.</p>'); qDraw(); },
    cancel() { qEnd(true); },
    control() {
      if (Q.control || Q.asking) return;
      Q.asking = true; qDraw();
      setTimeout(() => { if (Q.step !== 'live' || !Q.asking) return; Q.asking = false; Q.control = true; const u = S.obj(S.obj(Q.pc).user); S.did('Took control in Quick Assist', `<p>${h(u.first)} approved "Alex Morgan is requesting control". You now share their mouse and keyboard; they can still move the mouse too, and can stop the session at any moment.</p><p>You are working as <b>${h(u.first)}</b>, with ${h(u.first)}'s rights. Anything that needs an administrator raises a User Account Control prompt, where you type your own admin credentials.</p>`); qDraw(); }, 1300);
    },
    pause() { Q.paused = !Q.paused; qDraw(); },
    leave() { qEnd(); },
    tool(d) { openTool(d.id); },
    restart() { const c = S.obj(Q.pc), p = S.pcx(c.id); if (!Q.control) return openTool('x'); S.confirm('Restart', `Restart <b>${h(c.name)}</b>? The user will lose anything not saved. Quick Assist reconnects by itself when the PC is back.`, () => { const had = p.restart; p.restart = false; S.pcx(c.id).killed = []; if (S.sysOnRestart) S.sysOnRestart(c); S.did(`Restarted ${c.name}`, `<p>A restart ends every program, finishes installing updates and reloads Windows from clean.${had ? ' <gl-i class=ok></gl-i> The pending updates on this PC have now finished installing.' : ''}</p><p>Always ask the user to save their work first.</p>`); S.commit(); }, 'fluent'); },
    info(d) { S.explain(d.x, true); }
  };

  S.views.qa = {
    render(root) {
      if (Q.pc && !S.obj(Q.pc)) Object.assign(Q, { step: 'home', pc: null });
      const c = Q.pc && S.obj(Q.pc), u = c && S.obj(c.user);
      let body;
      if (Q.step === 'home') body = `<div class="qa-card"><h2>Quick Assist</h2><p class="muted">Signed in as ${h(S.upn(me()))}</p>
        <div class="qa-sec" data-x="qa.help"><h3>Help someone</h3><p>Get a security code to share with the person you are helping. They must open Quick Assist and type it in.</p><button class="btn primary" data-act="start" data-x="qa.help">Help someone</button></div>
        <div class="qa-sec" data-x="qa.gethelp"><h3>Get help</h3><p>Enter the security code your helper gave you.</p><div class="qa-code"><input type="text" placeholder="Security code" disabled><button class="btn" disabled>Submit</button></div></div></div>`;
      else if (Q.step === 'code') body = `<div class="qa-card"><h2>Share security code</h2><p>Tell the person you are helping to open <b>Quick Assist</b> (Start, type "quick") and enter this code. Read it out by phone or send it in Teams.</p>
        <div class="qa-big" data-x="qa.code">${Q.code.split('').join(' ')}</div><p class="muted" data-x="qa.code">The code expires in 10:00</p>
        <label class="qa-who" data-x="qa.who">Who are you helping?<select id="qa-who">${helpable().map(k => `<option value="${k.id}">${h(S.obj(k.user).display)} — ${h(k.name)}</option>`).join('')}</select></label>
        <div class="btnrow"><button class="btn primary" data-act="entered" data-x="qa.who">They have entered the code</button><button class="btn" data-act="cancel">Cancel</button></div></div>`;
      else if (Q.step === 'wait') body = `<div class="qa-card center"><i class="qa-spin"></i><h3>Waiting for ${h(u.first)} to allow screen sharing…</h3><p class="muted" data-x="qa.consent">${h(u.first)} sees your name and must click <b>Allow</b>.</p><button class="btn" data-act="cancel">Cancel</button></div>`;
      else if (Q.step === 'fail') body = `<div class="qa-card"><h2>We couldn't connect</h2><div class="banner warn" data-x="qa.fail">${S.fi('warn', 16)}<span>${Q.why}</span></div><p>Remote support only works when the user can sign in and the PC is online. Otherwise you go to the PC.</p><div class="btnrow"><button class="btn primary" data-act="desk" data-x="qa.desk">Walk over to ${h(u.first)}'s desk</button><button class="btn" data-act="cancel">Back</button></div></div>`;
      else {
        const tb = (act, icon, label, x, on, off, id) => `<button data-act="${act}" data-x="${x}" ${id ? `data-id="${id}"` : ''} class="${on ? 'on' : ''}" ${off ? 'disabled' : ''}>${S.fi(icon, 18)}<span>${label}</span></button>`;
        body = `<div class="qa-live">
          <div class="qa-bar ${Q.desk ? 'desk' : ''}">${Q.desk
            ? `<b data-x="qa.desk">At the desk: ${h(c.name)}</b><span class="muted">${h(u.display)}'s PC · you are at the keyboard</span><span class="grow"></span>${tb('restart', 'power', 'Restart', 'qa.restart')}${tb('leave', 'close', 'Back to my desk', 'qa.leave')}`
            : `${tb('control', 'pointer', Q.control ? 'In control' : Q.asking ? 'Waiting…' : 'Request control', 'qa.control', Q.control, Q.asking)}${tb('info', 'pen', 'Annotate', 'qa.annotate')}${tb('info', 'chat', 'Chat', 'qa.chat')}${tb('restart', 'power', 'Restart', 'qa.restart')}${tb('tool', 'cpu', 'Task Manager', 'qa.taskmgr', false, false, 'taskmgr')}${tb('pause', Q.paused ? 'play' : 'pause', Q.paused ? 'Resume' : 'Pause', 'qa.pause', Q.paused)}<span class="grow"></span><span class="muted">${h(u.display)} · ${h(c.name)} · since ${new Date(Q.since).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>${tb('leave', 'close', 'Leave', 'qa.leave')}`}</div>
          ${Q.asking ? `<div class="mbar" data-x="qa.control">${S.fi('info', 16)}<span>Waiting for ${h(u.first)} to approve your request for control…</span></div>` : ''}
          <div class="qa-screen ${Q.control ? 'ctl' : ''} ${Q.paused ? 'paused' : ''}" data-x="qa.screen">
            <div class="qa-icons">${TOOLS.map(t => `<button data-act="tool" data-id="${t[0]}" data-x="qa.tools">${S.app(t[0], 30)}<span>${t[1]}</span></button>`).join('')}</div>
            ${symptom(c)}
            ${Q.paused ? '<div class="qa-paused">Paused — the user\'s screen is hidden from you</div>' : ''}
            <div class="qa-tb">${S.app('start', 16)}<span class="grow"></span><span>${h(u.display)}</span><span>${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></div>
          </div>
          <div class="qa-foot" data-x="qa.tools">${Q.control ? `Double-click is not needed here: click a program on ${h(u.first)}'s desktop to open it. It opens as a window on <b>your</b> screen, marked with ${h(c.name)}'s name.` : 'View only. Click <b>Request control</b> to use the mouse and keyboard.'}</div>
        </div>`;
      }
      root.innerHTML = S.frame.win({ icon: S.app('qa', 16), title: 'Quick Assist', x: 'qa.window', body: `<div class="qa">${body}</div>` });
      root.onclick = e => { const a = e.target.closest('[data-act]'); if (a && !a.disabled && qActs[a.dataset.act]) qActs[a.dataset.act](a.dataset, e, a); };
    },
    closed() { if (Q.step !== 'home') qEnd(Q.step !== 'live'); }
  };
  // Other tools can ask whether a session is running (Teams uses it to word replies).
  S.qaSession = () => Q.step === 'live' ? { pc: Q.pc, control: Q.control, desk: Q.desk } : null;
})();
