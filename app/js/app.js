// =============================================================================
// app.js — the training layer around the simulated PC. (The desktop and its
// windows live in desktop.js: Sim.go / Sim.render.)
//   * Sim.commit — call after every change to the company
//   * the Coach panel (Sim.explain = "what is this?", Sim.did = "what just happened?")
//   * dialogs, right-click menus and toasts (Sim.modal / Sim.ctx / Sim.toast)
//   * the game layer: XP, levels and rank (Sim.addXp / Sim.level)
//   * the Dashboard (home) view
// =============================================================================
(function () {
  const S = Sim, h = S.h;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  S.$ = $; S.$$ = $$;
  S.views = {};

  // Call after every change to the company: save, redraw, and see if a ticket got fixed.
  S.commit = function () {
    S.save();
    S.render();
    if (S.checkTickets) S.checkTickets();
  };

  // ---------------------------------------------------------------------------
  // Game layer: XP and levels
  // ---------------------------------------------------------------------------
  S.LEVELS = [
    { xp: 0, name: 'Trainee', blurb: 'First week on the service desk.' },
    { xp: 200, name: 'Junior Technician', blurb: 'Trusted with joiners, MFA and device faults.' },
    { xp: 550, name: 'IT Support Specialist', blurb: 'Handles leavers, security incidents and domain trust problems.' },
    { xp: 1000, name: 'Senior Specialist', blurb: 'The person the rest of the desk asks for help.' },
    { xp: 1500, name: 'Systems Administrator', blurb: 'You could run this environment.' }
  ];
  S.level = function () {
    let n = 1;
    S.LEVELS.forEach((l, i) => { if (S.state.game.xp >= l.xp) n = i + 1; });
    return n;
  };
  S.addXp = function (amount, reason) {
    const before = S.level();
    S.state.game.xp += amount;
    S.save();
    S.toast(`<b>+${amount} XP</b> ${h(reason || '')}`, 'xp');
    const after = S.level();
    S.renderTop();
    if (after > before) {
      const L = S.LEVELS[after - 1];
      if (S.checkTickets) S.checkTickets();   // newly unlocked tickets may already be fixed
      S.render('tickets'); S.render('home');
      S.modal({
        title: 'Promotion!', theme: 'fluent', width: 440,
        body: `<div class="levelup"><div class="levelup-star"><gl-i class=star></gl-i></div><h2>Level ${after}: ${h(L.name)}</h2><p>${h(L.blurb)}</p><p class="muted">New tickets have arrived in the Service Desk queue.</p></div>`,
        buttons: [{ label: 'Back to work', primary: true }]
      });
    }
  };

  // The level badge: a ring that fills with your progress to the next rank, the level number inside.
  S.ring = (lvl, pct, size) => `<svg class="xp-ring" width="${size}" height="${size}" viewBox="0 0 36 36" aria-hidden="true"><circle class="tr" cx="18" cy="18" r="15"/>${pct > 0 ? `<circle class="fg" cx="18" cy="18" r="15" stroke-dasharray="${(Math.min(100, pct) * .9425).toFixed(1)} 94.25" transform="rotate(-90 18 18)"/>` : ''}<text x="18" y="23" text-anchor="middle">${lvl}</text></svg>`;

  S.renderTop = function () {
    const g = S.state.game, lvl = S.level(), cur = S.LEVELS[lvl - 1], next = S.LEVELS[lvl];
    const pct = next ? Math.round((g.xp - cur.xp) / (next.xp - cur.xp) * 100) : 100;
    $('#xp').innerHTML = `${S.ring(lvl, pct, 34)}<div class="xp-t"><div class="xp-rank">${h(cur.name)}</div><div class="xp-num">Level ${lvl} · <b>${g.xp}</b>${next ? ' / ' + next.xp : ''} XP</div></div>`;
    $('#xp').title = next ? `${next.xp - g.xp} XP to ${next.name}` : 'Top rank reached';
    const open = S.TICKETS ? S.TICKETS.filter(t => t.level <= lvl && S.ticketStatus(t) !== 'resolved').length : 0;
    $('#badge-tickets').textContent = open || '';
    const at = S.TICKETS && g.active ? S.TICKETS.find(t => t.id === g.active) : null;
    $('#active-ticket').innerHTML = at && S.ticketStatus(at) !== 'resolved'
      ? `<button class="at-chip" data-x="shell.active"><span>Working on</span> <b>${h(at.id)}</b> ${h(at.title)}</button>` : '';
    const chip = $('#active-ticket .at-chip');
    if (chip) chip.onclick = () => { S.openTicket(at.id); };
  };

  // ---------------------------------------------------------------------------
  // Coach panel
  // ---------------------------------------------------------------------------
  S.pinned = false;
  S.explain = function (key, force) {
    const x = S.X[key];
    if (!x) { console.warn('[coach] no explanation written for key:', key); return; }
    if (S.pinned && !force) return;
    $('#coach-explain').innerHTML =
      `<div class="cx-kicker">${h(x.w || 'Explanation')}</div><h3>${h(x.t)}</h3><div class="cx-body">${x.d}</div>` +
      (x.real ? `<div class="cx-real"><b><gl-i class=case></gl-i> In a real company</b>${x.real}</div>` : '') +
      (x.warn ? `<div class="cx-warn"><b><gl-i class=warn></gl-i> Watch out</b>${x.warn}</div>` : '') +
      (x.cmd ? `<div class="cx-cmd"><b><gl-i class=kbd></gl-i> Same thing in the terminal</b><code>${h(x.cmd)}</code></div>` : '');
    $('#coach-explain').scrollTop = 0;
  };

  // Record an action and explain what it really did.
  S.did = function (title, html) {
    S.state.log.unshift({ t: title, d: html, at: Date.now() });
    if (S.state.log.length > 25) S.state.log.length = 25;
    renderLog(true);
  };
  function renderLog(flash) {
    const log = S.state.log;
    $('#coach-log').innerHTML = log.length
      ? log.map((e, i) => `<div class="log-item${i === 0 && flash ? ' flash' : ''}"><div class="log-t">${h(S.plain(e.t))}<span>${new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></div>${i === 0 ? `<div class="log-d">${S.plain(e.d)}</div>` : ''}</div>`).join('')
      : '<div class="log-empty">Nothing yet. When you change something — reset a password, move a computer, run a command — the Coach explains here what really happened in the background.</div>';
    $$('#coach-log .log-item').forEach((el, i) => el.onclick = () => {
      // clicking an older entry expands it
      if (!$('.log-d', el)) { const d = document.createElement('div'); d.className = 'log-d'; d.innerHTML = S.plain(log[i].d); el.appendChild(d); }
    });
  }

  // Hover (after a short pause) or click anything marked data-x to explain it.
  let hoverTimer = null;
  document.addEventListener('mouseover', e => {
    clearTimeout(hoverTimer);
    const el = e.target.closest && e.target.closest('[data-x]');
    if (!el) return;
    hoverTimer = setTimeout(() => S.explain(el.dataset.x), 280);
  });
  document.addEventListener('click', e => {
    const el = e.target.closest && e.target.closest('[data-x]');
    if (el) { clearTimeout(hoverTimer); S.explain(el.dataset.x, true); }
  }, true);
  document.addEventListener('contextmenu', e => {
    const el = e.target.closest && e.target.closest('[data-x]');
    if (el) S.explain(el.dataset.x, true);
    e.preventDefault(); // the simulator draws its own right-click menus
  });

  // ---------------------------------------------------------------------------
  // Dialogs, context menus, toasts
  // ---------------------------------------------------------------------------
  // S.modal({title, body, buttons:[{label, primary, onClick(api)}], width, theme})
  // A button's onClick may return false to keep the dialog open (e.g. validation failed).
  // Themes: 'win'    a classic Windows dialog box (Active Directory). Drag it by its title bar.
  //         'fluent' a centred web dialog (Microsoft 365, service desk)
  //         'panel'  a panel that slides in from the right edge, as the Microsoft 365 admin center does
  const fitPanel = wrap => { const r = ($('.m3-body') || $('#stage')).getBoundingClientRect(); Object.assign(wrap.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', right: 'auto', bottom: 'auto' }); };
  S.fitPanels = () => $$('.panelwrap').forEach(fitPanel);   // the desktop calls this when a window moves

  S.modal = function (o) {
    const theme = o.theme || 'win', panel = theme === 'panel';
    const wrap = document.createElement('div');
    wrap.className = 'modal-wrap w-' + (panel ? 'panel panelwrap' : theme);
    wrap.innerHTML = `<div class="modal ${panel ? 'fluent panel' : theme} ${o.cls || ''}" style="width:${o.width || 420}px"><div class="modal-title"><span>${h(o.title)}</span><button class="modal-x" title="Close">${S.fi('close', 14)}</button></div><div class="modal-body">${o.body || ''}</div><div class="modal-foot"></div></div>`;
    if (panel) fitPanel(wrap);
    else {
      // Windows dialogs can be dragged around by their title bar
      const box = $('.modal', wrap);
      let dx = 0, dy = 0;
      $('.modal-title', wrap).onmousedown = e => {
        if (e.target.closest('.modal-x')) return;
        const sx = e.clientX - dx, sy = e.clientY - dy;
        const mv = ev => { dx = ev.clientX - sx; dy = ev.clientY - sy; box.style.transform = `translate(${dx}px,${dy}px)`; };
        const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); };
        addEventListener('mousemove', mv); addEventListener('mouseup', up);
        e.preventDefault();
      };
    }
    // A panel only covers its own browser window, so an invisible sheet keeps the rest of the desktop still while it is open.
    const block = panel ? Object.assign(document.createElement('div'), { className: 'modal-block' }) : null;
    if (block) $('#layer').appendChild(block);
    const api = { root: wrap, body: $('.modal-body', wrap), close: () => { wrap.remove(); if (block) block.remove(); }, $: s => $(s, wrap), $$: s => $$(s, wrap) };
    const foot = $('.modal-foot', wrap);
    let primary = null;
    (o.buttons || [{ label: 'OK', primary: true }]).forEach(b => {
      const el = document.createElement('button');
      el.textContent = b.label;
      el.className = 'btn' + (b.primary ? ' primary' : '');
      if (b.x) el.dataset.x = b.x;
      el.onclick = () => { if (!b.onClick || b.onClick(api) !== false) api.close(); };
      if (b.primary) primary = el;
      foot.appendChild(el);
    });
    $('.modal-x', wrap).onclick = api.close;
    wrap.addEventListener('keydown', e => {
      if (e.key === 'Escape') api.close();
      if (e.key === 'Enter' && primary && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') { e.preventDefault(); primary.click(); }
    });
    $('#layer').appendChild(wrap);
    const first = $('input:not([type=checkbox]):not([type=radio]):not([disabled]), select, textarea', wrap);
    if (first) first.focus(); else if (primary) primary.focus();
    return api;
  };
  // Message boxes. Windows ones get the familiar blue "i", yellow triangle or red cross;
  // web ones get the thinner icons the Microsoft 365 portal uses.
  // The icon argument is 'error' or 'warn'; anything else shows the "i".
  const KIND = { error: 'error', warn: 'warn' };
  const msgBody = (html, kind, theme) => `<div class="msg"><div class="msg-ico">${theme && theme !== 'win' ? `<span class="fl-ico ${kind}">${S.fi(kind, 26)}</span>` : S.ic(kind, 32)}</div><div>${html}</div></div>`;
  S.alert = (title, html, theme, icon) => S.modal({ title, theme, cls: 'msgbox', body: msgBody(html, KIND[icon] || 'info', theme) });
  S.confirm = (title, html, onYes, theme) => S.modal({
    title, theme, cls: 'msgbox', body: msgBody(html, 'warn', theme),
    buttons: [{ label: 'Yes', primary: true, onClick: () => { onYes(); } }, { label: 'No' }]
  });

  // S.ctx(mouseEvent, [{label, onClick, x, sep, disabled, bold, checked, sub:[...]}], anchorElement)
  // A right-click menu. With an anchor element it drops down below it (menu bar menus).
  // An item with "sub" opens a second menu beside it, like New ▸ in the real console.
  // cls 'fl' draws it in the web style of the Microsoft 365 portal instead of the Windows style.
  S.ctx = function (e, items, anchor, cls) {
    e.preventDefault();
    closeCtx();
    const r = anchor && anchor.getBoundingClientRect();
    showMenu(items, r ? r.left : e.clientX, r ? r.bottom : e.clientY, 0, cls);
  };
  function showMenu(items, x, y, depth, cls) {
    $$('.ctx').filter(m => +m.dataset.depth >= depth).forEach(m => m.remove());
    const m = document.createElement('div');
    m.className = 'ctx ' + (cls || '');
    m.dataset.depth = depth;
    items.forEach(it => {
      if (it.sep) { m.appendChild(Object.assign(document.createElement('div'), { className: 'ctx-sep' })); return; }
      const b = document.createElement('button');
      b.innerHTML = `<span class="ctx-ck">${it.checked ? '✓' : ''}</span><span class="ctx-l">${h(it.label)}</span>${it.sub ? '<span class="ctx-ar">▸</span>' : ''}`;
      if (it.bold) b.classList.add('bold');
      if (it.disabled) b.disabled = true;
      if (it.x) b.dataset.x = it.x;
      if (it.sub) b.onmouseenter = b.onclick = () => { const r = b.getBoundingClientRect(); showMenu(it.sub, r.right - 3, r.top - 3, depth + 1, cls); };
      else {
        b.onmouseenter = () => $$('.ctx').filter(x => +x.dataset.depth > depth).forEach(x => x.remove());
        b.onclick = () => { closeCtx(); it.onClick && it.onClick(); };
      }
      m.appendChild(b);
    });
    $('#layer').appendChild(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 6)) + 'px';
    m.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 6)) + 'px';
  }
  function closeCtx() { $$('.ctx').forEach(m => m.remove()); }
  document.addEventListener('mousedown', e => { if (!(e.target.closest && e.target.closest('.ctx'))) closeCtx(); });

  // A notification that slides in above the taskbar clock, like a Windows notification.
  S.toast = function (html, kind, app) {
    const t = document.createElement('div');
    t.className = 'toast ' + (kind || '');
    t.innerHTML = `<div class="toast-h">${kind === 'xp' ? '<gl-i class=star></gl-i> Experience earned' : h(app || 'IT Support Simulator')}</div><div class="toast-b">${html}</div>`;
    $('#toasts').appendChild(t);
    while ($('#toasts').children.length > 4) $('#toasts').firstChild.remove();   // never bury the screen in toasts
    setTimeout(() => t.classList.add('out'), 4200);
    setTimeout(() => t.remove(), 4800);
  };

  // A reusable "pick people / groups" dialog (stands in for the Windows object picker).
  // S.pick({title, items:[{id,label,sub}], multi, theme, onPick(ids)})
  S.pick = function (o) {
    const chosen = new Set();
    const win = !o.theme;   // the Windows version shows the object type and location rows of the real "Select…" dialog
    const m = S.modal({
      title: o.title, theme: o.theme, width: win ? 470 : 440,
      body: `<div class="${win ? 'frm objpick' : 'ffrm'}">${win ? `<label>Select this object type:<span class="inline"><input type="text" value="${h(o.types || 'Groups or Built-in security principals')}" disabled><button class="btn" disabled>Object Types…</button></span></label>
        <label>From this location:<span class="inline"><input type="text" value="${h(S.DOMAIN)}" disabled><button class="btn" disabled>Locations…</button></span></label>` : ''}
        <label ${o.x ? `data-x="${o.x}"` : ''}>${h(o.prompt || 'Type a name to search, then tick the ones you want:')}<input type="text" class="pick-q" placeholder="${win ? '' : 'Search…'}"></label><div class="pick-list"></div></div>`,
      buttons: [{ label: 'OK', primary: true, onClick: () => { if (!chosen.size) return false; o.onPick(Array.from(chosen)); } }, { label: 'Cancel' }]
    });
    const draw = () => {
      const q = m.$('.pick-q').value.toLowerCase();
      const list = o.items.filter(i => (i.label + ' ' + (i.sub || '')).toLowerCase().includes(q));
      m.$('.pick-list').innerHTML = list.length ? list.map(i => `<label class="pick-row"><input type="${o.multi === false ? 'radio' : 'checkbox'}" name="pk" value="${h(i.id)}" ${chosen.has(i.id) ? 'checked' : ''}><span>${i.icon || ''}${h(i.label)}</span><em>${h(i.sub || '')}</em></label>`).join('') : '<div class="pick-none">No matches found.</div>';
      m.$$('.pick-row input').forEach(inp => inp.onchange = () => { if (o.multi === false) chosen.clear(); inp.checked ? chosen.add(inp.value) : chosen.delete(inp.value); });
    };
    m.$('.pick-q').oninput = draw;
    draw();
    return m;
  };

  // ---------------------------------------------------------------------------
  // Dashboard (home) view
  // ---------------------------------------------------------------------------
  S.views.home = {
    render(root) {
      const g = S.state.game, lvl = S.level(), L = S.LEVELS[lvl - 1], next = S.LEVELS[lvl];
      const avail = S.TICKETS.filter(t => t.level <= lvl);
      const done = S.TICKETS.filter(t => S.ticketStatus(t) === 'resolved').length;
      const open = avail.filter(t => S.ticketStatus(t) !== 'resolved');
      const locked = S.all('user').filter(u => u.locked).length;
      root.innerHTML = S.frame.browser({
        tab: 'Welcome - IT Support Simulator', host: 'intranet.' + S.MAIL, path: '/it/welcome', x: 'rail.home', fav: S.app('welcome', 14), body: `
      <div class="home" data-scroll="home">
        <section class="hero">
          <div>
            <div class="hero-k">Welcome to ${h(S.COMPANY)}</div>
            <h1>Your shift on the IT service desk</h1>
            <p>This is your work PC, <b>BW-IT-01</b> — a safe copy of a real company's IT systems. Nothing here is real, so you cannot break anything.
            Open programs from the <b>desktop icons</b>, the <b>Start menu</b> or the <b>taskbar</b>; move, resize and close their windows as you would on any PC.
            The <b>Coach</b> on the right explains every screen, button and setting in detail.</p>
            <div class="hero-actions">
              <button class="big primary" data-go="tickets" data-x="rail.tickets">${S.app('desk', 20)} Open the ticket queue (${open.length} waiting)</button>
              <button class="big" data-go="training" data-x="rail.training">${S.app('training', 20)} Start training</button>
              <button class="big" data-go="kb" data-x="rail.kb">${S.app('kb', 20)} Read the playbook first</button>
            </div>
          </div>
          <div class="rank-card" data-x="shell.xp">
            <div class="rank-top">${S.ring(lvl, next ? Math.round((g.xp - L.xp) / (next.xp - L.xp) * 100) : 100, 60)}<div><div class="rank-lvl">Level ${lvl} of ${S.LEVELS.length}</div><div class="rank-name">${h(L.name)}</div></div></div>
            <div class="rank-blurb">${h(L.blurb)}</div>
            <div class="rank-xp"><b>${g.xp} XP</b> ${next ? `· ${next.xp - g.xp} XP to ${h(next.name)}` : '· top rank reached'}</div>
            <div class="rank-stats"><span><b>${done}<small>/${S.TICKETS.length}</small></b>tickets resolved</span><span><b>${open.length}</b>waiting in the queue</span><span><b>${locked}</b>locked accounts</span></div>
          </div>
        </section>

        <h2 class="sec">How to play</h2>
        <div class="steps">
          <div class="step" data-x="home.how1"><b>1</b><h4>Take a ticket</h4><p>Requests arrive by email, phone, walk-up, portal and monitoring alerts. Open one, read it, set its priority and assign it to yourself.</p></div>
          <div class="step" data-x="home.how2"><b>2</b><h4>Investigate and fix</h4><p>Use the same tools a real technician uses: Active Directory, the Microsoft 365 admin center and the terminal.</p></div>
          <div class="step" data-x="home.how3"><b>3</b><h4>Learn as you click</h4><p>Hover over anything for an explanation. After every change the Coach tells you what happened behind the scenes.</p></div>
          <div class="step" data-x="home.how4"><b>4</b><h4>Close it and level up</h4><p>Write the resolution, close the ticket and earn XP. Using fewer hints earns more. Higher levels unlock harder tickets.</p></div>
        </div>

        <h2 class="sec">Your tools</h2>
        <div class="tiles">
          <button class="tile" data-go="tickets" data-x="rail.tickets"><i>${S.app('desk', 30)}</i><h4>Service Desk</h4><p>The ticket queue: who needs help, how urgent it is, and how to solve it.</p></button>
          <button class="tile" data-go="ad" data-x="rail.ad"><i>${S.app('ad', 30)}</i><h4>Active Directory</h4><p>Users, groups and computers on the company network. Reset passwords, unlock accounts, manage access.</p></button>
          <button class="tile" data-go="m365" data-x="rail.m365"><i>${S.app('m365', 30)}</i><h4>Microsoft 365 admin center</h4><p>Email, Teams and Office licences, MFA, shared mailboxes and admin roles in the cloud.</p></button>
          <button class="tile" data-go="term" data-x="rail.term"><i>${S.app('term', 30)}</i><h4>Windows PowerShell</h4><p>Run real support commands — ipconfig, ping, gpupdate and PowerShell — against the simulated network.</p></button>
          <button class="tile" data-go="kb" data-x="rail.kb"><i>${S.app('kb', 30)}</i><h4>Knowledge Base</h4><p>The team playbook: step-by-step procedures and the reasons behind them.</p></button>
        </div>
        <p class="minis-h">Also installed on this PC — the other programs a first- and second-line technician uses every day:</p>
        <div class="minis">${Object.keys(S.APPS).filter(a => S.APPS[a].group && S.views[a]).map(a => `<button data-go="${a}" data-x="${S.APPS[a].x}">${S.app(S.APPS[a].icon, 22)}<span>${S.APPS[a].name}</span></button>`).join('')}</div>

        <h2 class="sec">How Brightwave's IT fits together <span>— click any box</span></h2>
        <div class="arch">
          <div class="arch-col">
            <div class="arch-h">In the office (on-premises)</div>
            <div class="arch-box" data-x="arch.staff"><i><gl-i class=person></gl-i></i><b>Staff</b><span>14 employees in 5 departments</span></div>
            <div class="arch-box" data-x="arch.pcs"><i><gl-i class=laptop></gl-i></i><b>Workstations</b><span>BW-LT-001 … joined to the domain</span></div>
            <div class="arch-box" data-x="arch.servers"><i><gl-i class=server></gl-i></i><b>File &amp; print servers</b><span>BW-FS01 · BW-PRINT01 · BW-WEB01</span></div>
          </div>
          <div class="arch-arrow">sign in<br>➜</div>
          <div class="arch-col">
            <div class="arch-h">Identity</div>
            <div class="arch-box hi" data-x="arch.dc"><i><gl-i class=building></gl-i></i><b>Domain controllers</b><span>BW-DC01 · BW-DC02<br>Active Directory, DNS, DHCP</span></div>
            <div class="arch-box" data-x="arch.gpo"><i><gl-i class=doc></gl-i></i><b>Group Policy</b><span>Settings pushed to PCs and users</span></div>
          </div>
          <div class="arch-arrow">sync every<br>30 min<br>⇄</div>
          <div class="arch-col">
            <div class="arch-h">Bridge</div>
            <div class="arch-box" data-x="arch.sync"><i><gl-i class=sync></gl-i></i><b>Entra Connect</b><span>Copies users, groups and password hashes to the cloud</span></div>
          </div>
          <div class="arch-arrow"><br>➜</div>
          <div class="arch-col">
            <div class="arch-h">In the cloud (Microsoft 365)</div>
            <div class="arch-box hi" data-x="arch.entra"><i><gl-i class=badge></gl-i></i><b>Entra ID</b><span>Cloud sign-in, MFA, admin roles</span></div>
            <div class="arch-box" data-x="arch.exo"><i><gl-i class=mail></gl-i></i><b>Exchange Online</b><span>Mailboxes, shared mailboxes</span></div>
            <div class="arch-box" data-x="arch.teams"><i><gl-i class=chat></gl-i></i><b>Teams · SharePoint · OneDrive</b><span>Chat, meetings and files</span></div>
          </div>
        </div>
        <p class="disclaimer">Independent training simulation. Brightwave Logistics, its staff and its data are fictional. Not affiliated with or endorsed by Microsoft; product names are used only to describe what is being simulated.</p>
      </div>` });
      $$('[data-go]', root).forEach(b => b.onclick = () => S.go(b.dataset.go));
    }
  };

  // ---------------------------------------------------------------------------
  // Updates. window.simUpdater only exists in the desktop app (see preload.js);
  // it talks to main.js, which fetches the latest release from GitHub.
  // ---------------------------------------------------------------------------
  function updateDialog() {
    const U = window.simUpdater;
    if (!U) return S.alert('Software update', 'Updates are installed from the desktop app. You are running the simulator in a browser, which always shows the files on disk.', 'fluent');
    const m = S.modal({ title: 'Software update', theme: 'fluent', width: 480, body: '<div class="ffrm upd"><p><gl-i class=clock></gl-i> Checking GitHub for a newer version…</p></div>', buttons: [{ label: 'Close' }] });
    const show = html => { if (m.root.isConnected) m.body.innerHTML = `<div class="ffrm upd">${html}</div>`; };
    const fail = r => show(`<p><gl-i class=warn></gl-i> <b>Could not check for updates.</b></p><p class="muted">${h(r.error || 'Unknown error')}</p>`);
    U.check().then(r => {
      if (!r.ok) return fail(r);
      if (!r.latest) return show(`<p><gl-i class=ok></gl-i> You are on version <b>${h(r.current)}</b>.</p><p class="muted">No releases have been published yet.</p>`);
      if (!r.hasUpdate) return show(`<p><gl-i class=ok></gl-i> <b>You are up to date.</b></p><p class="muted">Installed: ${h(r.current)} · Latest release: ${h(r.latest)}</p>`);
      show(`<p><gl-i class=star></gl-i> <b>Version ${h(r.latest)} is available</b> <span class="muted">(you have ${h(r.current)})</span></p>
        ${r.notes ? `<div class="upd-notes">${h(r.notes)}</div>` : ''}
        <p class="muted">${r.canAuto ? 'The update downloads in a few seconds and the app reloads. Your XP and progress are kept.' : 'This release has to be downloaded as a full app.'}</p>
        <button class="btn primary" id="upd-go">${r.canAuto ? 'Update now' : 'Open download page'}</button>`);
      const go = m.$('#upd-go');
      if (go) go.onclick = () => {
        if (!r.canAuto) return U.openDownloadPage();
        go.disabled = true; go.textContent = 'Downloading…';
        U.apply().then(a => {
          if (a.ok) { try { localStorage.setItem('itsim.updated', a.version); } catch (e) { /* ignore */ } return show(`<p><gl-i class=ok></gl-i> <b>Updated to ${h(a.version)}.</b> Reloading…</p>`); }
          if (a.needFull) { show('<p><gl-i class=info></gl-i> <b>This update needs the full app.</b></p><p class="muted">It changes the desktop program itself, so it cannot be applied in place. Download the new version, then replace your app folder with it.</p><button class="btn primary" id="upd-open">Open download page</button>'); m.$('#upd-open').onclick = () => U.openDownloadPage(); return; }
          fail(a);
        });
      };
    });
  }

  function initUpdater() {
    $('#btn-update').onclick = updateDialog;
    const U = window.simUpdater;
    if (!U) return;
    U.info().then(i => { $('#app-version').textContent = 'v' + i.version; });
    try { const v = localStorage.getItem('itsim.updated'); if (v) { localStorage.removeItem('itsim.updated'); S.toast(`<gl-i class=ok></gl-i> Updated to version <b>${h(v)}</b>`, 'ok'); } } catch (e) { /* ignore */ }
    // Quiet check a few seconds after start: just puts a dot on the button if something newer exists.
    setTimeout(() => U.check().then(r => { if (r.ok && r.hasUpdate) { $('#btn-update').classList.add('has'); $('#btn-update').title = 'Version ' + r.latest + ' is available'; } }).catch(() => { }), 4000);
  }

  // ---------------------------------------------------------------------------
  // Start-up wiring (called from boot.js once every view is registered)
  // ---------------------------------------------------------------------------
  S.boot = function () {
    initUpdater();
    $('#coach-pin').onclick = () => { S.pinned = !S.pinned; $('#coach-pin').classList.toggle('on', S.pinned); $('#coach-pin').innerHTML = S.gl('pin') + (S.pinned ? ' Pinned' : ' Pin'); };
    $('#btn-reset').onclick = () => S.confirm('Reset simulation', 'This puts the whole company back to how it was on day one and <b>clears your XP and ticket progress</b>.<br><br>Do you want to start again?', () => {
      S.reset(); S.toast('Simulation reset to day one.'); renderLog(); S.render(); S.go('home');
    }, 'fluent');
    S.explain('coach.welcome', true);
    renderLog();
    S.desktop();
  };
})();
