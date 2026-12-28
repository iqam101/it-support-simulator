// =============================================================================
// app.js — the shell around every simulated tool.
//   * navigation between tools (Sim.go / Sim.render / Sim.commit)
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
  S.view = 'home';

  // ---------------------------------------------------------------------------
  // Navigation and rendering
  // ---------------------------------------------------------------------------
  S.go = function (view) {
    S.view = view;
    try { localStorage.setItem('itsim.view', view); } catch (e) { /* ignore */ }
    S.render();
  };

  // Redraw the current tool. Scroll positions of elements marked data-scroll are kept.
  S.render = function () {
    const stage = $('#stage');
    const scroll = {};
    $$('[data-scroll]', stage).forEach(el => scroll[el.dataset.scroll] = el.scrollTop);
    stage.className = 'stage-' + S.view;
    stage.onclick = stage.ondblclick = stage.oncontextmenu = null; // each tool wires its own handlers
    S.views[S.view].render(stage);
    $$('[data-scroll]', stage).forEach(el => { if (scroll[el.dataset.scroll]) el.scrollTop = scroll[el.dataset.scroll]; });
    $$('#rail button').forEach(b => b.classList.toggle('on', b.dataset.view === S.view));
    S.renderTop();
  };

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
      if (S.view === 'tickets' || S.view === 'home') S.render();
      S.modal({
        title: 'Promotion!', theme: 'fluent', width: 440,
        body: `<div class="levelup"><div class="levelup-star">⭐</div><h2>Level ${after}: ${h(L.name)}</h2><p>${h(L.blurb)}</p><p class="muted">New tickets have arrived in the Service Desk queue.</p></div>`,
        buttons: [{ label: 'Back to work', primary: true }]
      });
    }
  };

  S.renderTop = function () {
    const g = S.state.game, lvl = S.level(), cur = S.LEVELS[lvl - 1], next = S.LEVELS[lvl];
    const pct = next ? Math.round((g.xp - cur.xp) / (next.xp - cur.xp) * 100) : 100;
    $('#xp').innerHTML = `<div class="xp-rank">Lv ${lvl} · ${h(cur.name)}</div><div class="xp-bar"><i style="width:${pct}%"></i></div><div class="xp-num">${g.xp} XP${next ? ' / ' + next.xp : ''}</div>`;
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
      (x.real ? `<div class="cx-real"><b>💼 In a real company</b>${x.real}</div>` : '') +
      (x.warn ? `<div class="cx-warn"><b>⚠️ Watch out</b>${x.warn}</div>` : '') +
      (x.cmd ? `<div class="cx-cmd"><b>⌨️ Same thing in the terminal</b><code>${h(x.cmd)}</code></div>` : '');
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
      ? log.map((e, i) => `<div class="log-item${i === 0 && flash ? ' flash' : ''}"><div class="log-t">${h(e.t)}<span>${new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></div>${i === 0 ? `<div class="log-d">${e.d}</div>` : ''}</div>`).join('')
      : '<div class="log-empty">Nothing yet. When you change something — reset a password, move a computer, run a command — the Coach explains here what really happened in the background.</div>';
    $$('#coach-log .log-item').forEach((el, i) => el.onclick = () => {
      // clicking an older entry expands it
      if (!$('.log-d', el)) { const d = document.createElement('div'); d.className = 'log-d'; d.innerHTML = log[i].d; el.appendChild(d); }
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
  S.modal = function (o) {
    const wrap = document.createElement('div');
    wrap.className = 'modal-wrap';
    wrap.innerHTML = `<div class="modal ${o.theme || 'win'}" style="width:${o.width || 420}px"><div class="modal-title"><span>${h(o.title)}</span><button class="modal-x" title="Close">✕</button></div><div class="modal-body">${o.body || ''}</div><div class="modal-foot"></div></div>`;
    const api = { root: wrap, body: $('.modal-body', wrap), close: () => wrap.remove(), $: s => $(s, wrap), $$: s => $$(s, wrap) };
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
  S.alert = (title, html, theme, icon) => S.modal({ title, theme, body: `<div class="msg"><div class="msg-ico">${icon || 'ℹ️'}</div><div>${html}</div></div>` });
  S.confirm = (title, html, onYes, theme) => S.modal({
    title, theme, body: `<div class="msg"><div class="msg-ico">⚠️</div><div>${html}</div></div>`,
    buttons: [{ label: 'Yes', primary: true, onClick: () => { onYes(); } }, { label: 'No' }]
  });

  // S.ctx(mouseEvent, [{label, onClick, x, sep, disabled, bold}])
  S.ctx = function (e, items) {
    e.preventDefault();
    closeCtx();
    const m = document.createElement('div');
    m.className = 'ctx';
    items.forEach(it => {
      if (it.sep) { m.appendChild(Object.assign(document.createElement('div'), { className: 'ctx-sep' })); return; }
      const b = document.createElement('button');
      b.textContent = it.label;
      if (it.bold) b.classList.add('bold');
      if (it.disabled) b.disabled = true;
      if (it.x) b.dataset.x = it.x;
      b.onclick = () => { closeCtx(); it.onClick && it.onClick(); };
      m.appendChild(b);
    });
    $('#layer').appendChild(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.min(e.clientX, innerWidth - r.width - 6) + 'px';
    m.style.top = Math.min(e.clientY, innerHeight - r.height - 6) + 'px';
  };
  function closeCtx() { $$('.ctx').forEach(m => m.remove()); }
  document.addEventListener('mousedown', e => { if (!e.target.closest('.ctx')) closeCtx(); });

  S.toast = function (html, kind) {
    const t = document.createElement('div');
    t.className = 'toast ' + (kind || '');
    t.innerHTML = html;
    $('#toasts').appendChild(t);
    while ($('#toasts').children.length > 4) $('#toasts').firstChild.remove();   // never bury the screen in toasts
    setTimeout(() => t.classList.add('out'), 4200);
    setTimeout(() => t.remove(), 4800);
  };

  // A reusable "pick people / groups" dialog (stands in for the Windows object picker).
  // S.pick({title, items:[{id,label,sub}], multi, theme, onPick(ids)})
  S.pick = function (o) {
    const chosen = new Set();
    const m = S.modal({
      title: o.title, theme: o.theme, width: 440,
      body: `<div class="frm"><label ${o.x ? `data-x="${o.x}"` : ''}>${h(o.prompt || 'Type a name to search, then tick the ones you want:')}<input type="text" class="pick-q" placeholder="Search…"></label><div class="pick-list"></div></div>`,
      buttons: [{ label: 'OK', primary: true, onClick: () => { if (!chosen.size) return false; o.onPick(Array.from(chosen)); } }, { label: 'Cancel' }]
    });
    const draw = () => {
      const q = m.$('.pick-q').value.toLowerCase();
      const list = o.items.filter(i => (i.label + ' ' + (i.sub || '')).toLowerCase().includes(q));
      m.$('.pick-list').innerHTML = list.length ? list.map(i => `<label class="pick-row"><input type="${o.multi === false ? 'radio' : 'checkbox'}" name="pk" value="${h(i.id)}" ${chosen.has(i.id) ? 'checked' : ''}><span>${h(i.label)}</span><em>${h(i.sub || '')}</em></label>`).join('') : '<div class="pick-none">No matches found.</div>';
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
      root.innerHTML = `
      <div class="home" data-scroll="home">
        <section class="hero">
          <div>
            <div class="hero-k">Welcome to ${h(S.COMPANY)}</div>
            <h1>Your shift on the IT service desk</h1>
            <p>This is a safe copy of a real company's IT systems. Nothing here is real, so you cannot break anything —
            click around, try things, and the <b>Coach</b> on the right explains every screen, button and setting in detail.</p>
            <div class="hero-actions">
              <button class="big primary" data-go="tickets" data-x="rail.tickets">🎫 Open the ticket queue (${open.length} waiting)</button>
              <button class="big" data-go="kb" data-x="rail.kb">📚 Read the playbook first</button>
            </div>
          </div>
          <div class="rank-card" data-x="shell.xp">
            <div class="rank-lvl">Level ${lvl}</div>
            <div class="rank-name">${h(L.name)}</div>
            <div class="rank-blurb">${h(L.blurb)}</div>
            <div class="xp-bar big"><i style="width:${next ? Math.round((g.xp - L.xp) / (next.xp - L.xp) * 100) : 100}%"></i></div>
            <div class="rank-xp">${g.xp} XP ${next ? `· ${next.xp - g.xp} XP to <b>${h(next.name)}</b>` : '· top rank reached'}</div>
            <div class="rank-stats"><span><b>${done}</b>/${S.TICKETS.length} tickets resolved</span><span><b>${locked}</b> locked accounts</span></div>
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
          <button class="tile" data-go="tickets" data-x="rail.tickets"><i>🎫</i><h4>Service Desk</h4><p>The ticket queue: who needs help, how urgent it is, and how to solve it.</p></button>
          <button class="tile" data-go="ad" data-x="rail.ad"><i>🗂️</i><h4>Active Directory</h4><p>Users, groups and computers on the company network. Reset passwords, unlock accounts, manage access.</p></button>
          <button class="tile" data-go="m365" data-x="rail.m365"><i>☁️</i><h4>Microsoft 365 admin center</h4><p>Email, Teams and Office licences, MFA, shared mailboxes and admin roles in the cloud.</p></button>
          <button class="tile" data-go="term" data-x="rail.term"><i>⌨️</i><h4>Terminal</h4><p>Run real support commands — ipconfig, ping, gpupdate and PowerShell — against the simulated network.</p></button>
          <button class="tile" data-go="kb" data-x="rail.kb"><i>📚</i><h4>Knowledge Base</h4><p>The team playbook: step-by-step procedures and the reasons behind them.</p></button>
        </div>

        <h2 class="sec">How Brightwave's IT fits together <span>— click any box</span></h2>
        <div class="arch">
          <div class="arch-col">
            <div class="arch-h">In the office (on-premises)</div>
            <div class="arch-box" data-x="arch.staff"><i>🧑‍💼</i><b>Staff</b><span>14 employees in 5 departments</span></div>
            <div class="arch-box" data-x="arch.pcs"><i>💻</i><b>Workstations</b><span>BW-LT-001 … joined to the domain</span></div>
            <div class="arch-box" data-x="arch.servers"><i>🗄️</i><b>File &amp; print servers</b><span>BW-FS01 · BW-PRINT01 · BW-WEB01</span></div>
          </div>
          <div class="arch-arrow">sign in<br>➜</div>
          <div class="arch-col">
            <div class="arch-h">Identity</div>
            <div class="arch-box hi" data-x="arch.dc"><i>🏢</i><b>Domain controllers</b><span>BW-DC01 · BW-DC02<br>Active Directory, DNS, DHCP</span></div>
            <div class="arch-box" data-x="arch.gpo"><i>📜</i><b>Group Policy</b><span>Settings pushed to PCs and users</span></div>
          </div>
          <div class="arch-arrow">sync every<br>30 min<br>⇄</div>
          <div class="arch-col">
            <div class="arch-h">Bridge</div>
            <div class="arch-box" data-x="arch.sync"><i>🔄</i><b>Entra Connect</b><span>Copies users, groups and password hashes to the cloud</span></div>
          </div>
          <div class="arch-arrow"><br>➜</div>
          <div class="arch-col">
            <div class="arch-h">In the cloud (Microsoft 365)</div>
            <div class="arch-box hi" data-x="arch.entra"><i>🪪</i><b>Entra ID</b><span>Cloud sign-in, MFA, admin roles</span></div>
            <div class="arch-box" data-x="arch.exo"><i>📧</i><b>Exchange Online</b><span>Mailboxes, shared mailboxes</span></div>
            <div class="arch-box" data-x="arch.teams"><i>💬</i><b>Teams · SharePoint · OneDrive</b><span>Chat, meetings and files</span></div>
          </div>
        </div>
        <p class="disclaimer">Independent training simulation. Brightwave Logistics, its staff and its data are fictional. Not affiliated with or endorsed by Microsoft; product names are used only to describe what is being simulated.</p>
      </div>`;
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
    const m = S.modal({ title: 'Software update', theme: 'fluent', width: 480, body: '<div class="ffrm upd"><p>⏳ Checking GitHub for a newer version…</p></div>', buttons: [{ label: 'Close' }] });
    const show = html => { if (m.root.isConnected) m.body.innerHTML = `<div class="ffrm upd">${html}</div>`; };
    const fail = r => show(`<p>⚠️ <b>Could not check for updates.</b></p><p class="muted">${h(r.error || 'Unknown error')}</p>`);
    U.check().then(r => {
      if (!r.ok) return fail(r);
      if (!r.latest) return show(`<p>✅ You are on version <b>${h(r.current)}</b>.</p><p class="muted">No releases have been published yet.</p>`);
      if (!r.hasUpdate) return show(`<p>✅ <b>You are up to date.</b></p><p class="muted">Installed: ${h(r.current)} · Latest release: ${h(r.latest)}</p>`);
      show(`<p>🎉 <b>Version ${h(r.latest)} is available</b> <span class="muted">(you have ${h(r.current)})</span></p>
        ${r.notes ? `<div class="upd-notes">${h(r.notes)}</div>` : ''}
        <p class="muted">${r.canAuto ? 'The update downloads in a few seconds and the app reloads. Your XP and progress are kept.' : 'This release has to be downloaded as a full app.'}</p>
        <button class="btn primary" id="upd-go">${r.canAuto ? 'Update now' : 'Open download page'}</button>`);
      const go = m.$('#upd-go');
      if (go) go.onclick = () => {
        if (!r.canAuto) return U.openDownloadPage();
        go.disabled = true; go.textContent = 'Downloading…';
        U.apply().then(a => {
          if (a.ok) { try { localStorage.setItem('itsim.updated', a.version); } catch (e) { /* ignore */ } return show(`<p>✅ <b>Updated to ${h(a.version)}.</b> Reloading…</p>`); }
          if (a.needFull) { show('<p>ℹ️ <b>This update needs the full app.</b></p><p class="muted">It changes the desktop program itself, so it cannot be applied in place. Download the new version, then replace your app folder with it.</p><button class="btn primary" id="upd-open">Open download page</button>'); m.$('#upd-open').onclick = () => U.openDownloadPage(); return; }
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
    try { const v = localStorage.getItem('itsim.updated'); if (v) { localStorage.removeItem('itsim.updated'); S.toast(`✅ Updated to version <b>${h(v)}</b>`, 'ok'); } } catch (e) { /* ignore */ }
    // Quiet check a few seconds after start: just puts a dot on the button if something newer exists.
    setTimeout(() => U.check().then(r => { if (r.ok && r.hasUpdate) { $('#btn-update').classList.add('has'); $('#btn-update').title = 'Version ' + r.latest + ' is available'; } }).catch(() => { }), 4000);
  }

  // ---------------------------------------------------------------------------
  // Start-up wiring (called from boot.js once every view is registered)
  // ---------------------------------------------------------------------------
  S.boot = function () {
    initUpdater();
    $$('#rail button').forEach(b => b.onclick = () => S.go(b.dataset.view));
    $('#coach-pin').onclick = () => { S.pinned = !S.pinned; $('#coach-pin').classList.toggle('on', S.pinned); $('#coach-pin').textContent = S.pinned ? '📌 Pinned' : '📌 Pin'; };
    $('#btn-reset').onclick = () => S.confirm('Reset simulation', 'This puts the whole company back to how it was on day one and <b>clears your XP and ticket progress</b>.<br><br>Do you want to start again?', () => {
      S.reset(); S.toast('Simulation reset to day one.'); renderLog(); S.go('home');
    }, 'fluent');
    let v = 'home';
    try { v = localStorage.getItem('itsim.view') || 'home'; } catch (e) { /* ignore */ }
    if (!S.views[v]) v = 'home';
    S.explain('coach.welcome', true);
    renderLog();
    S.go(v);
  };
})();
