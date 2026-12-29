// =============================================================================
// craft.js — CorporateCraft, the mini game on your work PC.
//
// A small block-building game with an IT twist. Brightwave has rented an empty
// unit in the business park and you turn it into a branch office:
//
//   1. BREAK what the last tenant left behind to collect materials
//   2. CRAFT walls, desks and IT equipment from them at the workbench
//   3. BUILD the office, block by block, on an 18 x 18 floor
//
// Six work orders give the building a purpose (a server room, cabling, Wi-Fi…).
// The simulator checks them by itself, exactly as it checks tickets, and the
// Coach explains what each piece of equipment is for in a real office.
//
// How the code is laid out:
//   * MATS, B          the materials and the blocks (name, recipe, how it is drawn)
//   * fresh/load/save  the world: a grid of blocks, plus carpet and cable per floor tile
//   * facts/ORDERS     what counts as "the server room is finished"
//   * draw/pick        the isometric picture on the canvas, and what the mouse points at
//   * Sim.views.craft  the window: toolbar, hotbar, work orders and workbench
//
// The game is saved on its own (localStorage "itsim.craft.v1"), so resetting the
// simulation does not flatten your building. Only the XP it paid is reset.
// =============================================================================
(function () {
  const S = Sim, h = S.h;
  const APP = 'craft', KEY = 'itsim.craft.v1';
  const N = 18, H = 6;                       // the floor is N x N tiles; you can build H blocks high
  const I = (x, y, z) => (z * N + y) * N + x;   // where a block sits in the cells list
  const T = (x, y) => y * N + x;                // where a floor tile sits in the floor and cable lists
  const inb = (x, y) => x >= 0 && y >= 0 && x < N && y < N;

  // What blocks are made of: [name, colour]
  const MATS = {
    steel: ['Steel', '#8b97a8'], timber: ['Timber', '#c49a5a'], glass: ['Glass', '#7fc4de'],
    cable: ['Cable', '#e08a2e'], chips: ['Circuit boards', '#2f9e6b'], fabric: ['Fabric', '#7a6aa8']
  };

  // The blocks.
  //   found  left behind by the last tenant: it takes "hits" blows to break and "gives" materials
  //   make   [how many the workbench builds at once, { material: amount }]
  //   solid  a full cube that other blocks can stand on
  //   tall   how high it is for the mouse (1 = a full block)
  //   tile   not a block at all: it is laid on a floor tile (carpet on top, cable underneath)
  const B = {
    scrap: { n: 'Scrap metal', found: 1, hits: 3, gives: { steel: 2 }, solid: 1, tall: 1 },
    crate: { n: 'Old crate', found: 1, hits: 2, gives: { timber: 2 }, solid: 1, tall: 1 },
    panes: { n: 'Glass panes', found: 1, hits: 2, gives: { glass: 2 }, tall: .95 },
    spool: { n: 'Cable drum', found: 1, hits: 2, gives: { cable: 3 }, tall: .86 },
    ewaste: { n: 'Old electronics', found: 1, hits: 2, gives: { chips: 2 }, tall: .5 },
    rolls: { n: 'Carpet rolls', found: 1, hits: 2, gives: { fabric: 2 }, tall: .6 },
    wall: { n: 'Partition wall', make: [4, { timber: 2, steel: 1 }], solid: 1, tall: 1 },
    glass: { n: 'Glass wall', make: [2, { glass: 2, steel: 1 }], solid: 1, tall: 1 },
    door: { n: 'Door', make: [1, { timber: 2, steel: 1 }], solid: 1, tall: 1 },
    carpet: { n: 'Carpet tile', make: [6, { fabric: 1 }], tile: 1 },
    desk: { n: 'Desk', make: [1, { timber: 2, steel: 1 }], tall: .98 },
    cable: { n: 'Network cable', make: [6, { cable: 1 }], tile: 1 },
    'switch': { n: 'Network switch', make: [1, { steel: 1, chips: 2 }], tall: .22 },
    rack: { n: 'Server rack', make: [1, { steel: 4, chips: 2 }], solid: 1, tall: 1 },
    ups: { n: 'UPS', make: [1, { steel: 2, chips: 1, cable: 1 }], tall: .72 },
    cool: { n: 'Cooling unit', make: [1, { steel: 3, chips: 1 }], solid: 1, tall: 1 },
    ap: { n: 'Wi-Fi access point', make: [1, { chips: 1, cable: 1 }], tall: .12 },
    printer: { n: 'Printer', make: [1, { steel: 1, chips: 1, glass: 1 }], tall: .52 },
    plant: { n: 'Office plant', make: [1, { timber: 1, fabric: 1 }], tall: .9 }
  };
  const IDS = Object.keys(B);
  IDS.forEach((id, i) => { B[id].id = id; B[id].code = String.fromCharCode(97 + i); });   // one letter each, for saving
  const BYCODE = {}; IDS.forEach(id => BYCODE[B[id].code] = id);
  const BUILD = IDS.filter(id => B[id].make);          // what the hotbar and the workbench list, in order
  const SLOTS = ['break'].concat(BUILD);                // hotbar: the hammer first, then everything you can build
  const DEVICES = ['desk', 'switch', 'rack', 'ap', 'printer'];   // things that need the network

  // ---------------------------------------------------------------------------
  // The world
  // ---------------------------------------------------------------------------
  // A small repeatable random-number maker: the same seed always builds the same site.
  function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  function fresh(seed) {
    const w = {
      v: 1, seed, mode: 'career', free: false, rot: 0, sel: 'break', seen: false,
      cells: new Array(N * N * H).fill(''), floor: new Array(N * N).fill(''), cable: new Array(N * N).fill(0),
      dmg: {}, inv: { wall: 6, carpet: 6, desk: 1 }, mats: { steel: 0, timber: 0, glass: 0, cable: 0, chips: 0, fabric: 0 },
      broke: 0, done: []
    };
    const r = rng(seed), pick = n => Math.floor(r() * n);
    const top = (x, y) => { let z = 0; while (z < H && w.cells[I(x, y, z)]) z++; return z; };
    // What is left of the old office: two runs of partition wall, one of them two blocks high.
    for (let k = 0; k < 2; k++) {
      const along = k === 0, len = 4 + pick(4), a = 2 + pick(N - 4 - len), b = 3 + pick(N - 6);
      for (let i = 0; i < len; i++) { const x = along ? a + i : b, y = along ? b : a + i; if (!w.cells[I(x, y, 0)]) { w.cells[I(x, y, 0)] = 'wall'; if (k === 0 && i % 2 === 0) w.cells[I(x, y, 1)] = 'wall'; } }
    }
    // Piles of leftovers. A pile is a few of the same thing close together; crates and scrap stack up to three high.
    const put = (x, y, id) => {
      if (x < 1 || y < 1 || x >= N - 1 || y >= N - 1) return false;
      const z = top(x, y), below = z ? B[w.cells[I(x, y, z - 1)]] : null;
      if (z >= (B[id].solid ? 3 : 1) || (below && !(below.found && below.solid))) return false;
      w.cells[I(x, y, z)] = id; return true;
    };
    [['scrap', 22], ['crate', 16], ['panes', 8], ['spool', 5], ['ewaste', 12], ['rolls', 6]].forEach(([id, n]) => {
      let left = n, guard = 0;
      while (left > 0 && guard < 600) {
        const cx = 2 + pick(N - 4), cy = 2 + pick(N - 4), size = Math.min(left, 2 + pick(4));
        for (let k = 0; k < size && guard < 600; guard++) if (put(cx + pick(4) - 1, cy + pick(4) - 1, id)) { k++; left--; }
      }
    });
    return w;
  }

  // Saved as text: one letter per cell keeps it small.
  function save() {
    const w = Wd; if (!w) return;
    const o = Object.assign({}, w, { cells: w.cells.map(c => c ? B[c].code : '.').join(''), floor: w.floor.map(f => f ? 'c' : '.').join(''), cable: w.cable.join('') });
    try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* storage full or switched off: the game still plays */ }
  }
  function load() {
    try {
      const o = JSON.parse(localStorage.getItem(KEY));
      if (o && o.v === 1 && typeof o.cells === 'string' && o.cells.length === N * N * H && o.floor.length === N * N && o.cable.length === N * N) {
        const w = Object.assign(fresh(1), o);
        w.cells = o.cells.split('').map(c => BYCODE[c] || '');
        w.floor = o.floor.split('').map(c => c === 'c' ? 'carpet' : '');
        w.cable = o.cable.split('').map(c => c === '1' ? 1 : 0);
        w.rot = (w.rot | 0) & 3; if (!SLOTS.includes(w.sel)) w.sel = 'break';
        return w;
      }
    } catch (e) { /* no save yet, or one this version cannot read */ }
    return fresh(20260101);
  }
  let Wd = null;                                        // the world being played
  const at = (x, y, z) => inb(x, y) && z >= 0 && z < H ? Wd.cells[I(x, y, z)] : '';
  const stock = id => Wd.mode === 'free' ? Infinity : Wd.inv[id] || 0;
  const canMake = id => Wd.mode === 'free' || Object.keys(B[id].make[1]).every(m => Wd.mats[m] >= B[id].make[1][m]);

  // ---------------------------------------------------------------------------
  // What has been built so far: who is on the network, and is there a server room?
  // ---------------------------------------------------------------------------
  function facts() {
    const w = Wd, list = {};
    IDS.forEach(id => list[id] = []);
    for (let z = 0; z < H; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const id = w.cells[I(x, y, z)]; if (id) list[id].push([x, y, z]); }
    const near = (x, y) => [[x, y], [x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].filter(p => inb(p[0], p[1]));

    // The network. Cable lies under floor tiles; a cable tile is "live" when it leads back to a switch.
    const live = new Uint8Array(N * N), q = [];
    const feed = p => { const t = T(p[0], p[1]); if (w.cable[t] && !live[t]) { live[t] = 1; q.push(p); } };
    list.switch.forEach(s => near(s[0], s[1]).forEach(feed));
    while (q.length) { const p = q.pop(); near(p[0], p[1]).forEach(feed); }
    // A device is online when live cable runs under it or beside it, or it stands right next to a switch.
    const online = (x, y) => near(x, y).some(p => live[T(p[0], p[1])]) || list.switch.some(s => Math.abs(s[0] - x) + Math.abs(s[1] - y) === 1);

    // The server room: stand where a rack is and walk in every direction until a wall, glass or a door stops you.
    // Reaching the edge of the floor means the room is not closed.
    const stops = id => id === 'wall' || id === 'glass' || id === 'door';
    let room = null;
    list.rack.filter(r => r[2] === 0).some(r => {
      const seen = new Set([T(r[0], r[1])]), todo = [[r[0], r[1]]];
      let open = false, door = false;
      while (todo.length) {
        const [x, y] = todo.pop();
        if (x === 0 || y === 0 || x === N - 1 || y === N - 1) { open = true; break; }
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(d => {
          const nx = x + d[0], ny = y + d[1], id = w.cells[I(nx, ny, 0)];
          if (id === 'door') door = true;
          if (stops(id) || seen.has(T(nx, ny))) return;
          seen.add(T(nx, ny)); todo.push([nx, ny]);
        });
      }
      const c = { rack: r, tiles: seen, closed: !open, door };
      if (!room || (c.closed && c.door)) room = c;
      return c.closed && c.door;
    });
    const roomOk = !!(room && room.closed && room.door);
    const inRoom = p => roomOk && room.tiles.has(T(p[0], p[1]));
    const liveAps = list.ap.filter(a => online(a[0], a[1]));
    const covered = d => liveAps.some(a => Math.hypot(a[0] - d[0], a[1] - d[1]) <= 6);
    return { list, live, online, room, roomOk, inRoom, liveAps, covered };
  }

  // The six work orders. check() returns the steps of the order, each done or not.
  const ORDERS = [
    { id: 'clear', t: 'Clear the site', xp: 10, d: 'Break down what the last tenant left behind.',
      check: () => [['Break 10 leftover blocks (' + Math.min(Wd.broke, 10) + '/10)', Wd.broke >= 10]] },
    { id: 'desks', t: 'Seat the team', xp: 10, d: 'Six people start on Monday. Each needs a desk.',
      check: f => [['Place 6 desks (' + Math.min(f.list.desk.length, 6) + '/6)', f.list.desk.length >= 6]] },
    { id: 'room', t: 'Build the server room', xp: 15, d: 'The servers get a room of their own that can be locked.',
      check: f => [['Place a server rack on the floor', f.list.rack.some(r => r[2] === 0)], ['Close the room in with walls or glass', !!(f.room && f.room.closed)], ['Give it a door', f.roomOk]] },
    { id: 'fit', t: 'Fit out the server room', xp: 15, d: 'A rack alone is not a server room. It needs network, cooling and clean power.',
      check: f => [['A network switch in the room', f.list.switch.some(f.inRoom)], ['A cooling unit in the room', f.list.cool.some(f.inRoom)], ['A UPS right beside the rack', f.roomOk && f.list.ups.some(u => Math.abs(u[0] - f.room.rack[0]) + Math.abs(u[1] - f.room.rack[1]) === 1)]] },
    { id: 'cable', t: 'Run the cabling', xp: 15, d: 'Lay network cable under the floor, from the switch to every desk.',
      check: f => { const on = f.list.desk.filter(d => f.online(d[0], d[1])).length; return [['Place a network switch', f.list.switch.length > 0], ['Cable every desk to it (' + on + '/' + Math.max(6, f.list.desk.length) + ')', f.list.desk.length >= 6 && on === f.list.desk.length]]; } },
    { id: 'wifi', t: 'Cover the office with Wi-Fi', xp: 15, d: 'Laptops and phones need wireless. An access point needs a cable itself.',
      check: f => { const c = f.list.desk.filter(f.covered).length; return [['Cable an access point to the switch', f.liveAps.length > 0], ['Every desk within 6 tiles of one (' + c + '/' + Math.max(6, f.list.desk.length) + ')', f.list.desk.length >= 6 && c === f.list.desk.length]]; } }
  ];
  // What the Coach says when an order is finished: the real-world point of it.
  const LEARNED = {
    clear: '<p>Every office move starts with a <b>strip-out</b>. Old equipment is not simply thrown away: anything that held data is wiped or shredded with a certificate, and electronics go to a licensed recycler.</p>',
    desks: '<p>A desk in IT terms is a <b>seat</b>: a network outlet, power, a computer and a person with an account. Six seats means six of each, which is why IT is told about new starters before they arrive.</p>',
    room: '<p>Servers live behind a <b>locked door</b>. Whoever can touch a server can take its disks or plug into it, so physical access is the first security control. Real rooms also log who goes in.</p>',
    fit: '<p>Three things keep servers alive: the <b>switch</b> connects them, the <b>cooling unit</b> removes the heat they give off, and the <b>UPS</b> keeps them running through a short power cut and shuts them down cleanly in a long one.</p>',
    cable: '<p>This is <b>structured cabling</b>: every outlet runs back to one switch, like spokes to a hub. A desk is never wired to another desk. Each run is kept under 90 metres, labelled at both ends and tested.</p>',
    wifi: '<p>An access point is only a radio on the end of a network cable, and it usually takes its power from that cable too (<b>PoE</b>). Coverage is planned so that every seat has a good signal from at least one of them.</p>'
  };

  function evaluate() {
    const f = facts();
    ORDERS.forEach(o => {
      if (Wd.done.includes(o.id) || !o.check(f).every(s => s[1])) return;
      Wd.done.push(o.id);
      const paid = S.ext('craft').paid || (S.ext('craft').paid = []);
      const pays = !Wd.free && !paid.includes(o.id);
      S.did('CorporateCraft: finished "' + o.t + '"', LEARNED[o.id] + (pays ? '' : '<p class="muted">' + (Wd.free ? 'No XP: free build was used on this site.' : 'No XP: this work order has already paid once.') + '</p>'));
      if (pays) { paid.push(o.id); S.save(); S.addXp(o.xp, '— CorporateCraft: ' + o.t); }
      else S.toast('<b>Work order finished:</b> ' + h(o.t), 'ok', 'CorporateCraft');
      if (Wd.done.length === ORDERS.length) S.toast('<b>The branch office is open.</b> Every work order is finished. Keep building, or start a new site.', 'ok', 'CorporateCraft');
    });
    return f;
  }

  // ---------------------------------------------------------------------------
  // Drawing. The floor is seen from a corner (an isometric view): a tile is a
  // diamond, a block shows its top and the two sides that face you.
  // ---------------------------------------------------------------------------
  const shadeCache = {};
  function shades(hex) {   // -> [top, left side, right side, outline]
    if (shadeCache[hex]) return shadeCache[hex];
    const n = parseInt(hex.slice(1), 16), c = [n >> 16, n >> 8 & 255, n & 255];
    const mix = f => 'rgb(' + c.map(v => Math.round(f > 1 ? v + (255 - v) * (f - 1) : v * f)).join(',') + ')';
    return shadeCache[hex] = [mix(1.1), mix(.84), mix(.68), mix(.5)];
  }
  // A painter draws inside one cell of the grid. v = the view (tile size and where the floor starts).
  function painter(ctx, v, rx, ry, z, alpha) {
    let b = null;
    const P = (x, y, zz) => [v.ox + (x - y) * v.tw / 2, v.oy + (x + y) * v.th / 2 - zz * v.bh];
    const poly = (pts, fill, edge) => { ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = .8; ctx.stroke(); } };
    // a point on a face of the last box: L = the side on the left, R = the side on the right, T = the top
    const pt = (f, u, t) => f === 'L' ? P(b.x0 + u * (b.x1 - b.x0), b.y1, b.z1 - t * (b.z1 - b.z0)) : f === 'R' ? P(b.x1, b.y1 - u * (b.y1 - b.y0), b.z1 - t * (b.z1 - b.z0)) : P(b.x0 + u * (b.x1 - b.x0), b.y0 + t * (b.y1 - b.y0), b.z1);
    const p = {
      P, poly,
      // a = [x0, y0, x1, y1, bottom, top] as fractions of the cell
      box(a, col, o) {
        b = { x0: rx + a[0], y0: ry + a[1], x1: rx + a[2], y1: ry + a[3], z0: z + a[4], z1: z + a[5] };
        if (!col) return p;
        const c = shades(col);
        ctx.globalAlpha = alpha * (o && o.alpha || 1);
        poly([P(b.x0, b.y1, b.z1), P(b.x1, b.y1, b.z1), P(b.x1, b.y1, b.z0), P(b.x0, b.y1, b.z0)], c[1], c[3]);
        poly([P(b.x1, b.y0, b.z1), P(b.x1, b.y1, b.z1), P(b.x1, b.y1, b.z0), P(b.x1, b.y0, b.z0)], c[2], c[3]);
        poly([P(b.x0, b.y0, b.z1), P(b.x1, b.y0, b.z1), P(b.x1, b.y1, b.z1), P(b.x0, b.y1, b.z1)], c[0], c[3]);
        ctx.globalAlpha = alpha;
        return p;
      },
      line(f, u0, t0, u1, t1, col, lw) { const a = pt(f, u0, t0), c = pt(f, u1, t1); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(c[0], c[1]); ctx.strokeStyle = col; ctx.lineWidth = (lw || 1) * v.tw / 44; ctx.lineCap = 'round'; ctx.stroke(); return p; },
      quad(f, u0, t0, u1, t1, col) { poly([pt(f, u0, t0), pt(f, u1, t0), pt(f, u1, t1), pt(f, u0, t1)], col); return p; },
      dot(f, u, t, r, col) { const a = pt(f, u, t); ctx.beginPath(); ctx.arc(a[0], a[1], Math.max(.8, r * v.tw), 0, 7); ctx.fillStyle = col; ctx.fill(); return p; },
      ring(f, u, t, r, col) { ctx.beginPath(); for (let i = 0; i <= 16; i++) { const a = pt(f, u + Math.cos(i / 16 * 6.2832) * r, t + Math.sin(i / 16 * 6.2832) * r); i ? ctx.lineTo(a[0], a[1]) : ctx.moveTo(a[0], a[1]); } ctx.strokeStyle = col; ctx.lineWidth = 1.4 * v.tw / 44; ctx.stroke(); return p; },
      blob(x, y, zz, r, col) { const a = P(rx + x, ry + y, z + zz); ctx.beginPath(); ctx.arc(a[0], a[1], r * v.tw, 0, 7); ctx.fillStyle = col; ctx.fill(); return p; }
    };
    return p;
  }
  const LED = '#3ddc84', FULL = [0, 0, 1, 1, 0, 1];
  // How each block looks: a few boxes, with lines and dots on their faces.
  const DRAW = {
    wall: p => { p.box(FULL, '#ece7da').line('L', 0, .9, 1, .9, '#b7b09d', 1.5).line('R', 0, .9, 1, .9, '#a09988', 1.5); },
    glass: p => { p.box([.03, .03, .97, .97, 0, 1], '#9fd3ea', { alpha: .4 }).line('L', 0, .5, 1, .5, '#5e94b3').line('R', 0, .5, 1, .5, '#5e94b3'); },
    door: p => { p.box(FULL, '#ece7da').quad('L', .18, .1, .82, 1, '#a8733a').dot('L', .7, .56, .035, '#f1d27a').quad('R', .18, .1, .82, 1, '#8e5f2c').dot('R', .7, .56, .035, '#f1d27a'); },
    desk: p => {
      p.box([.06, .1, .16, .9, 0, .5], '#7d8898').box([.84, .1, .94, .9, 0, .5], '#7d8898').box([0, .04, 1, .96, .5, .58], '#d9b98a');
      p.box([.42, .2, .58, .28, .58, .66], '#2a3342').box([.22, .2, .78, .26, .64, .98], '#1f2733').quad('L', .06, .08, .94, .9, '#5fb4f0');
      p.box([.28, .56, .72, .76, .58, .61], '#3a4558');
    },
    'switch': p => { p.box([.08, .26, .92, .74, 0, .2], '#1f6f78'); for (let i = 0; i < 7; i++) p.quad('L', .06 + i * .12, .3, .14 + i * .12, .74, '#0e3b41'); p.dot('L', .94, .5, .018, LED); },
    rack: p => {
      p.box([.1, .1, .9, .9, 0, 1], '#2b3445');
      for (let i = 0; i < 5; i++) { const t = .1 + i * .175; p.quad('L', .1, t, .9, t + .12, '#1b2231').dot('L', .2, t + .06, .016, i % 3 === 1 ? '#f5b700' : LED).dot('L', .3, t + .06, .016, LED).line('L', .42, t + .06, .84, t + .06, '#3d4a63'); }
      for (let i = 0; i < 6; i++) p.line('R', .18, .14 + i * .14, .82, .14 + i * .14, '#3d4a63');
    },
    ups: p => { p.box([.22, .18, .78, .82, 0, .72], '#3b4250').quad('L', .16, .12, .84, .4, '#101623').line('L', .26, .26, .6, .26, LED, 2).dot('L', .5, .7, .04, '#c4cbd6'); },
    cool: p => { p.box([.04, .04, .96, .96, 0, 1], '#e3eaf1').quad('L', .1, .08, .9, .2, '#2f7fd6'); for (let i = 0; i < 6; i++) p.line('L', .12, .32 + i * .1, .88, .32 + i * .1, '#a3b0bf', 1.5); p.ring('R', .5, .45, .3, '#93a2b3').ring('R', .5, .45, .1, '#93a2b3'); },
    ap: p => { p.box([.28, .28, .72, .72, 0, .1], '#f6f8fb').dot('T', .5, .5, .045, LED); },
    printer: p => { p.box([.12, .18, .88, .82, 0, .46], '#e6e9ee').quad('L', .1, .2, .9, .42, '#c3c9d2').quad('L', .2, .62, .8, .74, '#2a3342').box([.24, .3, .76, .7, .46, .52], '#ffffff'); },
    plant: p => { p.box([.32, .32, .68, .68, 0, .3], '#b5653a').blob(.5, .5, .6, .25, '#3f9a55').blob(.36, .44, .5, .16, '#4cab63').blob(.64, .58, .5, .16, '#35854a').blob(.5, .46, .82, .15, '#57b76e'); },
    scrap: p => { p.box(FULL, '#8e99aa').line('L', .06, .86, .94, .2, '#6c7788', 3).line('L', .06, .3, .6, .9, '#a9b3c2', 2.5).line('R', .1, .2, .9, .8, '#5d6777', 3).line('R', .3, .9, .94, .35, '#7b8696', 2.5).line('T', .1, .3, .9, .6, '#b6bfcc', 3).line('T', .3, .9, .7, .1, '#7b8696', 2.5); },
    crate: p => { p.box(FULL, '#c79c5b'); ['L', 'R'].forEach(f => p.line(f, .08, .08, .92, .08, '#96703a', 2).line(f, .08, .92, .92, .92, '#96703a', 2).line(f, .08, .08, .08, .92, '#96703a', 2).line(f, .92, .08, .92, .92, '#96703a', 2).line(f, .08, .08, .92, .92, '#a47d44', 2)); p.line('T', .33, .02, .33, .98, '#a47d44', 1.5).line('T', .66, .02, .66, .98, '#a47d44', 1.5); },
    panes: p => { p.box([.04, .28, .96, .76, 0, .12], '#8d6b3a'); [.32, .43, .54, .65].forEach(y => p.box([.08, y, .92, y + .05, .12, .95], '#a9d8ec', { alpha: .55 })); },
    spool: p => { p.box([.1, .1, .9, .22, 0, .86], '#a67a42').box([.2, .22, .8, .78, .14, .72], '#e08a2e'); for (let i = 1; i < 5; i++) p.line('T', .02, i * .2, .98, i * .2, '#b96d1c'); p.box([.1, .78, .9, .9, 0, .86], '#a67a42').ring('L', .5, .5, .3, '#7d5a2c').dot('L', .5, .5, .04, '#5c411d'); },
    ewaste: p => { p.box([.5, .06, .94, .5, 0, .34], '#4a5a52').box([.06, .12, .52, .6, 0, .44], '#d9d2c0').quad('L', .1, .2, .5, .5, '#bdb6a4').dot('L', .78, .4, .03, '#7f8a80').box([.36, .5, .92, .94, 0, .5], '#cfc8b6').quad('L', .1, .1, .9, .8, '#1e2a36').box([.08, .68, .32, .94, 0, .16], '#2b3445'); },
    rolls: p => { [['#7a6aa8', .06, 0], ['#5f8f7a', .36, 0], ['#b0675a', .66, 0], ['#4f6fae', .21, .3], ['#7a6aa8', .51, .3]].forEach(r => p.box([r[1], .08, r[1] + .28, .92, r[2], r[2] + .3], r[0]).ring('L', .5, .5, .26, 'rgba(0,0,0,.28)')); }
  };
  // The cracks that show how far a leftover block is broken.
  function cracks(p, id, n) { p.box([0, 0, 1, 1, 0, B[id].tall], null); const c = 'rgba(20,24,32,.7)'; p.line('L', .5, .1, .38, .45, c, 2).line('L', .38, .45, .6, .7, c, 2); if (n > 1) p.line('R', .3, .05, .55, .4, c, 2).line('R', .55, .4, .4, .8, c, 2).line('L', .38, .45, .12, .6, c, 2).line('T', .2, .3, .7, .7, c, 2); }

  // Where a tile of the grid lands on screen depends on which corner you look from (rot 0..3).
  const toView = (r, x, y) => r === 0 ? [x, y] : r === 1 ? [y, N - 1 - x] : r === 2 ? [N - 1 - x, N - 1 - y] : [N - 1 - y, x];
  const toGrid = (r, rx, ry) => r === 0 ? [rx, ry] : r === 1 ? [N - 1 - ry, rx] : r === 2 ? [N - 1 - rx, N - 1 - ry] : [ry, N - 1 - rx];

  let root0 = null, cv = null, ctx = null, obs = null, raf = 0, hoverTimer = 0;
  const V = { tw: 40, th: 20, bh: 23, ox: 0, oy: 0, w: 0, h: 0 };
  const ui = { tab: 'orders', xray: false, tip: '', flash: 0 };
  let hover = null;                                   // what the mouse points at: { x, y, z, face } or { x, y, ground: true }
  let floats = [];                                    // the little "+2 Steel" notes that drift up after a hit
  let F = null;                                       // the facts worked out after the last change

  function layout() {
    if (!cv) return;
    const r = cv.parentNode.getBoundingClientRect(), d = window.devicePixelRatio || 1;
    if (r.width < 40 || r.height < 40) return;
    V.w = r.width; V.h = r.height;
    cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d);
    cv.style.width = r.width + 'px'; cv.style.height = r.height + 'px';
    ctx.setTransform(d, 0, 0, d, 0, 0);
    const room = r.height - 78;                       // the hotbar covers the bottom of the picture
    V.tw = Math.max(16, Math.floor(Math.min(r.width / (N + 1), room / (N / 2 + 2.4 * .58 + .5))));
    V.th = V.tw / 2; V.bh = V.tw * .58;
    V.ox = r.width / 2;
    V.oy = Math.max(2.2 * V.bh, (room - N * V.th - .4 * V.bh) / 2 + 1.1 * V.bh);
  }

  function draw() {
    if (!ctx || !Wd) return;
    const w = Wd, rot = w.rot, v = V;
    ctx.globalAlpha = 1;
    const sky = ctx.createLinearGradient(0, 0, 0, v.h); sky.addColorStop(0, '#eef3fa'); sky.addColorStop(1, '#dbe4f0');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, v.w, v.h);
    // the concrete slab the unit stands on
    painter(ctx, v, 0, 0, 0, 1).box([0, 0, N, N, -.4, 0], '#aab3c0');
    const g = painter(ctx, v, 0, 0, 0, 1);
    for (let ry = 0; ry < N; ry++) for (let rx = 0; rx < N; rx++) {
      const [x, y] = toGrid(rot, rx, ry), carpet = w.floor[T(x, y)], odd = (x + y) & 1;
      g.poly([g.P(rx, ry, 0), g.P(rx + 1, ry, 0), g.P(rx + 1, ry + 1, 0), g.P(rx, ry + 1, 0)], carpet ? (odd ? '#4a69a8' : '#4361a0') : (odd ? '#d6dce4' : '#ced5de'), carpet ? 'rgba(255,255,255,.14)' : 'rgba(120,132,150,.28)');
    }
    // cable under the floor: a line from each cabled tile to its cabled neighbours
    const live = F ? F.live : null;
    ctx.lineCap = 'round';
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (!w.cable[T(x, y)]) continue;
      const a = toView(rot, x, y), c = g.P(a[0] + .5, a[1] + .5, 0);
      ctx.strokeStyle = ctx.fillStyle = ui.xray ? (live && live[T(x, y)] ? '#12a150' : '#e03131') : '#e08a2e';
      ctx.lineWidth = Math.max(2, v.tw * (ui.xray ? .13 : .09));
      [[x + 1, y], [x, y + 1]].forEach(n => { if (inb(n[0], n[1]) && w.cable[T(n[0], n[1])]) { const b = toView(rot, n[0], n[1]), e = g.P(b[0] + .5, b[1] + .5, 0); ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(e[0], e[1]); ctx.stroke(); } });
      ctx.beginPath(); ctx.arc(c[0], c[1], ctx.lineWidth * .75, 0, 7); ctx.fill();
    }
    // cable view also shows how far each working access point reaches
    if (ui.xray && F) F.liveAps.forEach(a => {
      const c = toView(rot, a[0], a[1]), m = g.P(c[0] + .5, c[1] + .5, 0);
      ctx.beginPath(); ctx.ellipse(m[0], m[1], 6 * v.tw * .7071, 6 * v.th * .7071, 0, 0, 7);
      ctx.fillStyle = 'rgba(47,127,214,.10)'; ctx.fill(); ctx.strokeStyle = 'rgba(47,127,214,.55)'; ctx.lineWidth = 1.2; ctx.setLineDash([5, 4]); ctx.stroke(); ctx.setLineDash([]);
    });
    // the blocks, from the far corner to the near one so that near ones cover far ones
    for (let s = 0; s <= 2 * N - 2; s++) for (let rx = Math.max(0, s - N + 1); rx <= Math.min(N - 1, s); rx++) {
      const ry = s - rx, [x, y] = toGrid(rot, rx, ry);
      for (let z = 0; z < H; z++) {
        const id = w.cells[I(x, y, z)]; if (!id) continue;
        const p = painter(ctx, v, rx, ry, z, ui.xray && !DEVICES.includes(id) ? .2 : 1);
        DRAW[id](p);
        const dm = w.dmg[I(x, y, z)]; if (dm) cracks(p, id, dm);
        ctx.globalAlpha = 1;
      }
    }
    // cable view: a green or red light over everything that needs the network
    if (ui.xray && F) DEVICES.forEach(id => F.list[id].forEach(d => {
      const c = toView(rot, d[0], d[1]), m = g.P(c[0] + .5, c[1] + .5, d[2] + B[id].tall + .25), ok = id === 'switch' || F.online(d[0], d[1]);
      ctx.beginPath(); ctx.arc(m[0], m[1], Math.max(4, v.tw * .13), 0, 7); ctx.fillStyle = ok ? '#12a150' : '#e03131'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
    }));
    drawHover();
    const now = performance.now();
    floats = floats.filter(f => now - f.t < 900);
    floats.forEach(f => { const k = (now - f.t) / 900; ctx.globalAlpha = 1 - k * k; ctx.font = '600 13px "Segoe UI", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.strokeText(f.text, f.x, f.y - k * 34); ctx.fillStyle = f.col || '#1c2433'; ctx.fillText(f.text, f.x, f.y - k * 34); });
    ctx.globalAlpha = 1;
    if (floats.length && !raf) raf = requestAnimationFrame(() => { raf = 0; if (cv && cv.isConnected) draw(); });
  }

  // The outline or the see-through preview under the mouse.
  function drawHover() {
    if (!hover) return;
    const w = Wd, rot = w.rot, sel = w.sel, tileItem = sel !== 'break' && B[sel].tile;
    const cube = (x, y, z, tall, col, fill) => {
      const a = toView(rot, x, y), p = painter(ctx, V, a[0], a[1], z, 1), P = p.P, x0 = a[0], y0 = a[1], x1 = x0 + 1, y1 = y0 + 1, z1 = z + tall;
      const hex = [P(x0, y0, z1), P(x1, y0, z1), P(x1, y0, z), P(x1, y1, z), P(x0, y1, z), P(x0, y1, z1)];
      ctx.beginPath(); hex.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); [[x0, y1, z1], [x1, y1, z1], [x1, y0, z1]].forEach((q, i) => { const s = P(q[0], q[1], q[2]); i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]); }); ctx.moveTo(...P(x1, y1, z1)); ctx.lineTo(...P(x1, y1, z)); ctx.stroke();
    };
    const tile = (x, y, col, fill) => { const a = toView(rot, x, y), p = painter(ctx, V, a[0], a[1], 0, 1); p.poly([p.P(a[0], a[1], 0), p.P(a[0] + 1, a[1], 0), p.P(a[0] + 1, a[1] + 1, 0), p.P(a[0], a[1] + 1, 0)], fill, null); ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke(); };
    if (sel === 'break') {
      if (!hover.ground) cube(hover.x, hover.y, hover.z, B[at(hover.x, hover.y, hover.z)].tall, '#e03131', 'rgba(224,49,49,.14)');
      else if (Wd.floor[T(hover.x, hover.y)] || Wd.cable[T(hover.x, hover.y)]) tile(hover.x, hover.y, '#e03131', 'rgba(224,49,49,.2)');
      return;
    }
    if (tileItem) {
      const ok = sel === 'carpet' ? !w.floor[T(hover.x, hover.y)] : !w.cable[T(hover.x, hover.y)];
      return tile(hover.x, hover.y, ok && stock(sel) > 0 ? '#12a150' : '#e03131', ok && stock(sel) > 0 ? 'rgba(18,161,80,.28)' : 'rgba(224,49,49,.2)');
    }
    const t = target();
    if (!t) return;
    const a = toView(rot, t.x, t.y);
    if (t.ok) { DRAW[sel](painter(ctx, V, a[0], a[1], t.z, .6)); ctx.globalAlpha = 1; cube(t.x, t.y, t.z, B[sel].tall, '#12a150'); }
    else cube(t.x, t.y, t.z, B[sel].tall, '#e03131', 'rgba(224,49,49,.14)');
  }

  // ---------------------------------------------------------------------------
  // The mouse: which block and which of its faces is under the pointer?
  // ---------------------------------------------------------------------------
  const inside = (px, py, pts) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if ((a[1] > py) !== (b[1] > py) && px < (b[0] - a[0]) * (py - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  function pick(mx, my) {
    const w = Wd, rot = w.rot, P = painter(ctx, V, 0, 0, 0, 1).P;
    // nearest first: the first block whose outline contains the pointer is the one you see there
    for (let s = 2 * N - 2; s >= 0; s--) for (let rx = Math.min(N - 1, s); rx >= Math.max(0, s - N + 1); rx--) {
      const ry = s - rx, [x, y] = toGrid(rot, rx, ry);
      for (let z = H - 1; z >= 0; z--) {
        const id = w.cells[I(x, y, z)]; if (!id) continue;
        const z1 = z + B[id].tall, x1 = rx + 1, y1 = ry + 1;
        if (inside(mx, my, [P(rx, ry, z1), P(x1, ry, z1), P(x1, y1, z1), P(rx, y1, z1)])) return { x, y, z, face: 'T' };
        if (inside(mx, my, [P(rx, y1, z1), P(x1, y1, z1), P(x1, y1, z), P(rx, y1, z)])) return { x, y, z, face: 'L' };
        if (inside(mx, my, [P(x1, ry, z1), P(x1, y1, z1), P(x1, y1, z), P(x1, ry, z)])) return { x, y, z, face: 'R' };
      }
    }
    // nothing there: which floor tile?
    const a = (mx - V.ox) / (V.tw / 2), b = (my - V.oy) / (V.th / 2), rx = Math.floor((a + b) / 2), ry = Math.floor((b - a) / 2);
    if (rx < 0 || ry < 0 || rx >= N || ry >= N) return null;
    const [x, y] = toGrid(rot, rx, ry);
    return { x, y, z: 0, ground: true };
  }
  // Where the selected block would go, and whether that is allowed.
  function target() {
    if (!hover) return null;
    const w = Wd, sel = w.sel;
    let x = hover.x, y = hover.y, z = 0, why = '';
    if (!hover.ground) {
      const a = toView(w.rot, hover.x, hover.y);
      if (hover.face === 'T') { z = hover.z + 1; if (!B[at(x, y, hover.z)].solid) why = 'Nothing can stand on ' + article(B[at(x, y, hover.z)].n) + '.'; }
      else { [x, y] = toGrid(w.rot, a[0] + (hover.face === 'R' ? 1 : 0), a[1] + (hover.face === 'L' ? 1 : 0)); z = hover.z; }
    }
    if (!inb(x, y) || z >= H) return null;
    if (!why && at(x, y, z)) why = 'That space is taken.';
    if (!why && z > 0 && !(B[at(x, y, z - 1)] || {}).solid) why = 'A block up there needs a solid block under it.';
    if (!why && stock(sel) < 1) why = 'You have no ' + B[sel].n.toLowerCase() + ' left. Make more at the workbench.';
    return { x, y, z, ok: !why, why };
  }
  const article = n => (/^[aeiou]/i.test(n) ? 'an ' : 'a ') + n.toLowerCase();
  const matList = o => Object.keys(o).map(m => o[m] + ' ' + MATS[m][0]).join(', ');

  function tipFor() {
    if (!hover) return '';
    const w = Wd, sel = w.sel, id = hover.ground ? '' : at(hover.x, hover.y, hover.z), b = B[id], t = T(hover.x, hover.y);
    if (sel === 'break') {
      if (b) return b.n + (b.found ? ' · ' + (b.hits - (w.dmg[I(hover.x, hover.y, hover.z)] || 0)) + ' more hit' + (b.hits - (w.dmg[I(hover.x, hover.y, hover.z)] || 0) === 1 ? '' : 's') + ' · gives ' + matList(b.gives) : ' · click to pick it up');
      return w.floor[t] || w.cable[t] ? (ui.xray && w.cable[t] || !w.floor[t] ? 'Network cable' : 'Carpet tile') + ' · click to lift it' : 'Bare floor';
    }
    if (B[sel].tile) return sel === 'cable' ? (w.cable[t] ? 'Cable already runs under this tile' : 'Click to lay cable under this tile') : (w.floor[t] ? 'This tile is already carpeted' : 'Click to lay a carpet tile');
    const g = target();
    return g ? (g.ok ? 'Click to place ' + article(B[sel].n) : g.why) : '';
  }

  // ---------------------------------------------------------------------------
  // Doing things
  // ---------------------------------------------------------------------------
  function note(text, col) { if (!hover) return; const a = toView(Wd.rot, hover.x, hover.y), p = painter(ctx, V, 0, 0, 0, 1).P(a[0] + .5, a[1] + .5, (hover.ground ? 0 : hover.z + 1) + .2); floats.push({ x: p[0], y: p[1], text, col, t: performance.now() }); }
  function changed() { save(); F = evaluate(); hud(); draw(); }
  function refuse(text) { ui.tip = text; ui.flash = Date.now(); showTip(); }

  function breakAt() {
    if (!hover) return;
    const w = Wd, free = w.mode === 'free', t = T(hover.x, hover.y);
    if (hover.ground) {
      // on a bare tile: lift the carpet first, or the cable first while cable view is on
      const what = w.cable[t] && (ui.xray || !w.floor[t]) ? 'cable' : w.floor[t] ? 'carpet' : '';
      if (!what) return;
      if (what === 'cable') w.cable[t] = 0; else w.floor[t] = '';
      if (!free) w.inv[what] = (w.inv[what] || 0) + 1;
      note('+1 ' + B[what].n); return changed();
    }
    const i = I(hover.x, hover.y, hover.z), id = w.cells[i], b = B[id];
    if (at(hover.x, hover.y, hover.z + 1)) return refuse('Clear what stands on top of it first.');
    if (b.found) {
      w.dmg[i] = (w.dmg[i] || 0) + 1;
      if (w.dmg[i] < b.hits) { save(); showTip(); return draw(); }
      delete w.dmg[i]; w.cells[i] = ''; w.broke++;
      Object.keys(b.gives).forEach(m => w.mats[m] += b.gives[m]);
      note('+' + matList(b.gives), '#0b6b3a');
    } else {
      w.cells[i] = '';
      if (!free) w.inv[id] = (w.inv[id] || 0) + 1;
      note('+1 ' + b.n);
    }
    hover = null; changed();
  }
  function useAt() {
    const w = Wd, sel = w.sel;
    if (sel === 'break') return breakAt();
    if (!hover) return;
    const free = w.mode === 'free';
    if (B[sel].tile) {
      const t = T(hover.x, hover.y), list = sel === 'carpet' ? w.floor : w.cable;
      if (list[t]) return refuse(sel === 'cable' ? 'Cable already runs under this tile.' : 'This tile is already carpeted.');
      if (stock(sel) < 1) return refuse('You have no ' + B[sel].n.toLowerCase() + ' left. Make more at the workbench.');
      list[t] = sel === 'carpet' ? 'carpet' : 1;
      if (!free) w.inv[sel]--;
      return changed();
    }
    const g = target();
    if (!g) return;
    if (!g.ok) return refuse(g.why);
    w.cells[I(g.x, g.y, g.z)] = sel;
    if (!free) w.inv[sel]--;
    changed();
  }
  function craft(id) {
    const w = Wd, m = B[id].make;
    if (w.mode !== 'free') { if (!canMake(id)) return; Object.keys(m[1]).forEach(k => w.mats[k] -= m[1][k]); w.inv[id] = (w.inv[id] || 0) + m[0]; }
    w.sel = id; S.explain('cc.b.' + id, true);
    changed();
  }
  function select(id) { if (!SLOTS.includes(id)) return; Wd.sel = id; save(); hud(); draw(); showTip(); }
  function rotate(by) { Wd.rot = (Wd.rot + by + 4) & 3; hover = null; save(); draw(); }

  // ---------------------------------------------------------------------------
  // The window
  // ---------------------------------------------------------------------------
  // A small picture of every block for the hotbar and the workbench, drawn with the same code as the game.
  const iconCache = {};
  function icon(id) {
    if (iconCache[id]) return iconCache[id];
    const c = document.createElement('canvas'), s = 2; c.width = c.height = 44 * s;
    const x = c.getContext('2d'); x.scale(s, s);
    const v = { tw: 30, th: 15, bh: 17.4, ox: 22, oy: id === 'cable' || id === 'carpet' ? 14 : 23 };
    const p = painter(x, v, 0, 0, 0, 1);
    if (B[id].tile) {
      p.poly([p.P(0, 0, 0), p.P(1, 0, 0), p.P(1, 1, 0), p.P(0, 1, 0)], id === 'carpet' ? '#4a69a8' : '#d6dce4', id === 'carpet' ? '#33508c' : '#98a4b6');
      if (id === 'cable') { const a = p.P(.1, .5, 0), b = p.P(.9, .5, 0); x.strokeStyle = '#e08a2e'; x.lineWidth = 3.5; x.lineCap = 'round'; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke(); }
    } else DRAW[id](p);
    return iconCache[id] = c.toDataURL();
  }
  const KEYS = '1234567890';
  function hudHot() {
    const w = Wd;
    return SLOTS.map((id, i) => {
      const n = id === 'break' ? '' : stock(id), k = KEYS[i] || '';
      return id === 'break'
        ? `<button class="cc-slot tool ${w.sel === id ? 'on' : ''}" data-act="slot" data-id="break" data-x="cc.break" title="Break and pick up (${k})">${S.gl('hammer')}<kbd>${k}</kbd></button>`
        : `<button class="cc-slot ${w.sel === id ? 'on' : ''} ${n ? '' : 'none'}" data-act="slot" data-id="${id}" data-x="cc.b.${id}" title="${h(B[id].n)}${k ? ' (' + k + ')' : ''}"><img src="${icon(id)}" alt=""><em>${n === Infinity ? '∞' : n}</em>${k ? `<kbd>${k}</kbd>` : ''}</button>`;
    }).join('');
  }
  function hudMats() {
    return Object.keys(MATS).map(m => `<span data-x="cc.m.${m}" title="${MATS[m][0]}"><i style="background:${MATS[m][1]}"></i><b>${Wd.mode === 'free' ? '∞' : Wd.mats[m]}</b>${MATS[m][0]}</span>`).join('');
  }
  function hudPanel() {
    const w = Wd, f = F || facts();
    if (ui.tab === 'orders') {
      const free = w.free ? `<p class="cc-note">${S.gl('info')} Free build has been used on this site, so its work orders pay no XP. Start a new site to earn XP.</p>` : '';
      return free + ORDERS.map((o, i) => {
        const steps = o.check(f), done = w.done.includes(o.id);
        return `<div class="cc-order ${done ? 'done' : ''}" data-x="cc.o.${o.id}"><div class="cc-oh"><i>${done ? S.gl('check') : i + 1}</i><b>${o.t}</b><span>${o.xp} XP</span></div><p>${o.d}</p><ul>${steps.map(s => `<li class="${done || s[1] ? 'ok' : ''}">${S.gl(done || s[1] ? 'boxon' : 'boxoff')}<span>${h(s[0])}</span></li>`).join('')}</ul></div>`;
      }).join('');
    }
    const free = w.mode === 'free';
    return (free ? `<p class="cc-note">${S.gl('info')} Free build: every block is unlimited. Pick one from the bar under the picture.</p>` : '') + BUILD.map(id => {
      const m = B[id].make, ok = canMake(id);
      return `<div class="cc-rec ${ok ? '' : 'short'}" data-x="cc.b.${id}"><img src="${icon(id)}" alt=""><div><b>${B[id].n}</b><span>${Object.keys(m[1]).map(k => `<em class="${free || w.mats[k] >= m[1][k] ? '' : 'lack'}"><i style="background:${MATS[k][1]}"></i>${m[1][k]} ${MATS[k][0]}</em>`).join('')}</span></div><button class="btn" data-act="craft" data-id="${id}" ${ok ? '' : 'disabled'} title="${ok ? 'Make ' + m[0] : 'Not enough materials'}">Make ${m[0] > 1 ? m[0] : ''}</button></div>`;
    }).join('');
  }
  function hud() {
    if (!root0 || !cv) return;
    const $ = s => root0.querySelector(s), w = Wd;
    $('.cc-hot').innerHTML = hudHot();
    $('.cc-mats').innerHTML = hudMats();
    $('.cc-panel').innerHTML = hudPanel();
    root0.querySelectorAll('[data-act=mode]').forEach(b => b.classList.toggle('on', b.dataset.id === w.mode));
    root0.querySelectorAll('[data-act=tab]').forEach(b => b.classList.toggle('on', b.dataset.id === ui.tab));
    $('[data-act=xray]').classList.toggle('on', ui.xray);
    $('.cc-count').textContent = w.done.length + ' of ' + ORDERS.length + ' work orders';
  }
  function showTip() {
    if (!root0) return;
    const el = root0.querySelector('.cc-tip'); if (!el) return;
    const warn = Date.now() - ui.flash < 1600;
    if (!warn) ui.tip = tipFor();
    el.textContent = ui.tip; el.classList.toggle('show', !!ui.tip); el.classList.toggle('warn', warn);
  }

  function help() {
    S.modal({
      title: 'How to play CorporateCraft', theme: 'fluent', width: 540,
      body: `<div class="cc-help">
        <p>Brightwave has rented an empty unit. Turn it into a working branch office.</p>
        <ol>
          <li><b>Break.</b> With the hammer selected, click the crates, scrap and old electronics the last tenant left. Each gives materials.</li>
          <li><b>Make.</b> Open <b>Workbench</b> on the right and turn materials into walls, desks and IT equipment.</li>
          <li><b>Build.</b> Pick a block from the bar under the picture and click where it should go: on the floor, against a block or on top of one.</li>
        </ol>
        <p><b>Work orders</b> on the right tell you what the office needs. The game ticks their steps off by itself and pays XP when one is finished.</p>
        <table>
          <tr><th>Left click</th><td>Use what is selected: place a block, or break with the hammer</td></tr>
          <tr><th>Right click</th><td>Break or pick up, whatever is selected</td></tr>
          <tr><th>1 – 9, 0 · mouse wheel</th><td>Choose from the bar</td></tr>
          <tr><th>Q and E</th><td>Turn the view a quarter</td></tr>
          <tr><th>X</th><td>Cable view: see through the furniture, and what is on the network</td></tr>
        </table>
        <p class="muted">Carpet and cable are laid on floor tiles, so furniture can stand over them. Point at anything and the Coach explains what it is for in a real office.</p></div>`,
      buttons: [{ label: 'Start building', primary: true }]
    });
  }

  function build(root) {
    stop();
    root.innerHTML = S.frame.win({
      icon: S.app('craft', 16), title: 'CorporateCraft', x: 'cc.window', cls: 'cc-win', body: `
      <div class="cc">
        <div class="cc-bar">
          <div class="cc-seg" data-x="cc.mode"><button data-act="mode" data-id="career">Career</button><button data-act="mode" data-id="free">Free build</button></div>
          <span class="cc-sep"></span>
          <button class="cc-tb" data-act="rotl" data-x="cc.rotate" title="Turn the view left (Q)">${S.gl('reset')}<span>Turn</span></button>
          <button class="cc-tb flip" data-act="rotr" data-x="cc.rotate" title="Turn the view right (E)">${S.gl('reset')}</button>
          <button class="cc-tb" data-act="xray" data-x="cc.xray" title="See the cabling and what is on the network (X)">${S.gl('signal')}<span>Cable view</span></button>
          <span class="grow"></span>
          <span class="cc-count" data-x="cc.orders"></span>
          <button class="cc-tb" data-act="help" data-x="cc.help">${S.gl('info')}<span>How to play</span></button>
          <button class="cc-tb" data-act="new" data-x="cc.new">${S.gl('cube')}<span>New site</span></button>
        </div>
        <div class="cc-main">
          <div class="cc-stage"><canvas class="cc-canvas"></canvas><div class="cc-tip"></div><div class="cc-hot" data-x="cc.hotbar"></div></div>
          <aside class="cc-side">
            <div class="cc-mats" data-x="cc.mats"></div>
            <div class="cc-tabs"><button data-act="tab" data-id="orders" data-x="cc.orders">Work orders</button><button data-act="tab" data-id="bench" data-x="cc.bench">Workbench</button></div>
            <div class="cc-panel" data-scroll="ccp"></div>
          </aside>
        </div>
      </div>` });
    root0 = root; cv = root.querySelector('.cc-canvas'); ctx = cv.getContext('2d');
    F = facts();

    // Buttons: one listener for the whole window.
    root.querySelector('.cc').addEventListener('click', e => {
      const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
      const a = b.dataset.act, id = b.dataset.id, w = Wd;
      if (a === 'slot') select(id);
      else if (a === 'craft') craft(id);
      else if (a === 'tab') { ui.tab = id; hud(); }
      else if (a === 'rotl') rotate(-1);
      else if (a === 'rotr') rotate(1);
      else if (a === 'xray') { ui.xray = !ui.xray; hud(); draw(); }
      else if (a === 'help') help();
      else if (a === 'mode' && id !== w.mode) {
        if (id === 'free' && !w.free) return S.confirm('Free build', 'In free build every block is unlimited and nothing has to be made first.<br><br>Work orders on <b>this site</b> stop paying XP once you switch. Your building is kept.<br><br>Switch to free build?', () => { w.mode = 'free'; w.free = true; changed(); }, 'fluent');
        w.mode = id; changed();
      }
      else if (a === 'new') S.confirm('New site', 'This clears the floor and gives you a different empty unit to start on. <b>The building you have now is lost.</b><br><br>Start a new site?', () => { const seen = Wd.seen; Wd = fresh(Math.floor(Math.random() * 1e9)); Wd.seen = seen; hover = null; changed(); }, 'fluent');
    });

    // The mouse on the picture.
    const where = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const same = (a, b) => !a && !b || a && b && a.x === b.x && a.y === b.y && a.z === b.z && a.face === b.face && !!a.ground === !!b.ground;
    cv.addEventListener('mousemove', e => {
      const m = where(e), now = pick(m[0], m[1]);
      if (same(now, hover)) return;
      hover = now; draw(); showTip();
      // pause on something and the Coach explains it
      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(() => { if (!hover) return; const id = hover.ground ? (Wd.cable[T(hover.x, hover.y)] ? 'cable' : Wd.floor[T(hover.x, hover.y)] ? 'carpet' : '') : at(hover.x, hover.y, hover.z); S.explain(id ? 'cc.b.' + id : 'cc.canvas'); }, 550);
    });
    cv.addEventListener('mouseleave', () => { clearTimeout(hoverTimer); hover = null; draw(); showTip(); });
    cv.addEventListener('mousedown', e => {
      const m = where(e); hover = pick(m[0], m[1]);
      if (e.button === 2) breakAt(); else if (e.button === 0) useAt();
      const again = where(e); hover = pick(again[0], again[1]); draw(); showTip();
    });
    cv.addEventListener('wheel', e => { e.preventDefault(); const i = SLOTS.indexOf(Wd.sel); select(SLOTS[(i + (e.deltaY > 0 ? 1 : -1) + SLOTS.length) % SLOTS.length]); }, { passive: false });

    // Keep the picture sharp when the window is resized.
    if (window.ResizeObserver) { obs = new ResizeObserver(() => { layout(); draw(); }); obs.observe(cv.parentNode); }
    layout(); hud(); draw();
    if (!Wd.seen) { Wd.seen = true; save(); setTimeout(help, 250); }
  }
  function stop() { if (obs) obs.disconnect(); obs = null; if (raf) cancelAnimationFrame(raf); raf = 0; clearTimeout(hoverTimer); root0 = cv = ctx = null; hover = null; floats = []; }

  // The keyboard works while the game is the window in front and no dialog is open.
  document.addEventListener('keydown', e => {
    if (S.view !== APP || !cv || !cv.isConnected || e.ctrlKey || e.altKey || e.metaKey) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || document.querySelector('.modal-wrap')) return;
    const k = e.key.toLowerCase(), n = KEYS.indexOf(k);
    if (n >= 0 && SLOTS[n]) select(SLOTS[n]);
    else if (k === 'q') rotate(-1);
    else if (k === 'e') rotate(1);
    else if (k === 'x') { ui.xray = !ui.xray; hud(); draw(); }
    else if (k === 'escape') select('break');
    else return;
    e.preventDefault();
  });

  S.views[APP] = {
    // The simulator redraws every open window after any change in the company. The game keeps its
    // canvas when that happens and only refreshes the numbers.
    render(root) {
      if (!Wd) Wd = load();
      if (root0 === root && cv && cv.isConnected) { F = facts(); hud(); draw(); return; }
      build(root);
    },
    closed() { save(); stop(); }
  };
  // For the developer checks: the block list, the order list and a way to look at the world.
  // point(x, y) = where the middle of a floor tile is on screen; point(x, y, z) = the middle of the top of that block.
  S.craft = {
    B, ORDERS, MATS, world: () => Wd, facts,
    fresh: seed => { Wd = fresh(seed); F = null; hover = null; if (root0) changed(); return Wd; },
    point: (x, y, z) => { const r = cv.getBoundingClientRect(), a = toView(Wd.rot, x, y), p = painter(ctx, V, 0, 0, 0, 1).P(a[0] + .5, a[1] + .5, z == null ? 0 : z + B[at(x, y, z)].tall); return [r.left + p[0], r.top + p[1]]; }
  };
})();
