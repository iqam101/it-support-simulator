// =============================================================================
// craft.js — CorporateCraft, the mini game on your work PC.
//
// A block-building game with an IT twist: you craft a company and its network.
//
//   1. BREAK what the last tenant left behind to collect materials
//   2. CRAFT walls, desks and network equipment from them at the workbench
//   3. BUILD offices, cable them, link the buildings with fibre and connect
//      the company to the Internet through a router and a firewall
//   4. SIMULATE: test any device, run a working day and see what a power cut,
//      a cut fibre or an attack from the Internet does to your design
//   5. SUPPORT: users call with PC problems. Connect to their PC remotely, find
//      the fault at the command prompt, fix it and log off
//
// You start from a template: one empty unit, a business park with two buildings,
// a head office with a branch across a public road, or a finished campus to explore.
// Work orders give the building a purpose. The simulator checks them by itself,
// exactly as it checks tickets, and the Coach explains what each device is for.
//
// How the code is laid out:
//   * MATS, B            the materials and the blocks (name, recipe, how it is drawn)
//   * TPL, fresh, load   the templates and the world: blocks, carpet and cable per tile
//   * facts              the network: who is cabled to what, who reaches the Internet
//   * ORD                what counts as "the server room is finished"
//   * runDay             the simulated working day and its incidents
//   * FAULT, shell       the users' PC problems and the remote command prompt
//   * draw, pick         the isometric picture on the canvas, and what the mouse points at
//   * Sim.views.craft    the window: toolbar, hotbar, work orders, workbench, network
//
// The game is saved on its own (localStorage "itsim.craft.v1"), so resetting the
// simulation does not flatten your building. Only the XP it paid is reset.
// =============================================================================
(function () {
  const S = Sim, h = S.h;
  const APP = 'craft', KEY = 'itsim.craft.v1';
  const H = 6;                               // you can build H blocks high
  let N = 18;                                // the map is N x N tiles; each template sets its own size
  const I = (x, y, z) => (z * N + y) * N + x;   // where a block sits in the cells list
  const T = (x, y) => y * N + x;                // where a floor tile sits in the floor and cable lists
  const inb = (x, y) => x >= 0 && y >= 0 && x < N && y < N;
  const near4 = (x, y) => [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].filter(p => inb(p[0], p[1]));
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

  // What blocks are made of: [name, colour]
  const MATS = {
    steel: ['Steel', '#8b97a8'], timber: ['Timber', '#c49a5a'], glass: ['Glass', '#7fc4de'],
    cable: ['Cable', '#e08a2e'], chips: ['Circuit boards', '#2f9e6b'], fabric: ['Fabric', '#7a6aa8']
  };

  // The blocks. (New ones are added at the end: a saved game stores each block as its letter in this list.)
  //   found  left behind by the last tenant: it takes "hits" blows to break and "gives" materials
  //   make   [how many the workbench builds at once, { material: amount }]
  //   solid  a full cube that other blocks can stand on
  //   tall   how high it is for the mouse (1 = a full block)
  //   tile   not a block at all: it is laid on a floor tile (carpet on top, cable underneath)
  //   fixed  part of the site: it cannot be made, moved or broken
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
    plant: { n: 'Office plant', make: [1, { timber: 1, fabric: 1 }], tall: .9 },
    fibre: { n: 'Fibre cable', make: [6, { glass: 1, cable: 1 }], tile: 1 },
    core: { n: 'Core switch', make: [1, { steel: 2, chips: 4 }], tall: .46 },
    router: { n: 'Router', make: [1, { steel: 1, chips: 3 }], tall: .2 },
    firewall: { n: 'Firewall', make: [1, { steel: 2, chips: 3 }], tall: .28 },
    isp: { n: 'Internet line', fixed: 1, tall: .96 }
  };
  const IDS = Object.keys(B);
  IDS.forEach((id, i) => { B[id].id = id; B[id].code = String.fromCharCode(97 + i); });   // one letter each, for saving
  const BYCODE = {}; IDS.forEach(id => BYCODE[B[id].code] = id);
  // What the hotbar and the workbench list, in this order.
  const BUILD = ['wall', 'glass', 'door', 'carpet', 'desk', 'cable', 'switch', 'ap', 'printer', 'rack', 'ups', 'cool', 'core', 'firewall', 'router', 'fibre', 'plant'];
  const SLOTS = ['break', 'probe'].concat(BUILD);       // hotbar: the hammer, the network tester, then everything you can build
  // The network. Forwarding devices pass traffic on; end devices only send and receive.
  const FWD = { 'switch': 1, core: 1, router: 1, firewall: 1 };
  const NETIDS = ['core', 'firewall', 'router', 'switch', 'rack', 'desk', 'ap', 'printer', 'isp'];
  const SHORT = { core: 'CORE', firewall: 'FW', router: 'RTR', 'switch': 'SW', rack: 'SRV', desk: 'PC', ap: 'AP', printer: 'PRN', isp: 'ISP' };
  const MEDIUM = { 1: 'cable', 2: 'fibre' };            // what lies under a tile: 0 nothing, 1 copper, 2 fibre

  // ---------------------------------------------------------------------------
  // Templates: the sites you can start from
  // ---------------------------------------------------------------------------
  // A small repeatable random-number maker: the same seed always builds the same site.
  function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  // The business park: an office, a warehouse, lawn in between and the street along the bottom.
  function park(k) {
    const O = k.lot('Office', 'OFF', 1, 1, 13, 13), W = k.lot('Warehouse', 'WH', 17, 6, 26, 18);
    k.lot('Park Road', '', 0, 25, 27, 27, 'road'); k.set(3, 23, 'isp');
    return [O, W];
  }
  const TPL = {
    unit: {
      n: 'Empty unit', lvl: 'Starter', size: 18, seats: 6,
      d: 'One derelict office unit. Clear it, seat six people, build a server room and put the office on the Internet.',
      orders: ['clear', 'desks', 'room', 'fit', 'cable', 'wifi', 'edge', 'support', 'day'],
      build(k) { const L = k.lot('Unit 7', 'U7', 0, 0, 17, 17); k.set(0, 0, 'isp'); k.walls(L); k.ruins(L, { scrap: 22, crate: 16, panes: 8, spool: 5, ewaste: 14, rolls: 6 }); k.start({ wall: 6, carpet: 6, desk: 1 }, 100); }
    },
    campus: {
      n: 'Business park', lvl: 'Network builder', size: 28, seats: 10, each: 3,
      d: 'An office and a warehouse on one site. Give each its own switch, link them with fibre to a core switch, and build a second route so that one digger cannot stop the warehouse.',
      orders: ['clear', 'desks', 'room', 'fit', 'cable', 'campus', 'edge', 'wifi', 'second', 'support', 'day'],
      build(k) {
        const [O, W] = park(k);
        k.walls(O); k.walls(W);
        k.ruins(O, { scrap: 15, crate: 13, panes: 5, spool: 5, ewaste: 10, rolls: 4 }); k.ruins(W, { scrap: 13, crate: 11, panes: 4, spool: 4, ewaste: 9, rolls: 2 });
        [[15, 3], [15, 21], [9, 19], [22, 22]].forEach(p => k.set(p[0], p[1], 'plant'));
        k.start({ wall: 8, carpet: 6, desk: 2 }, 150);
      }
    },
    branch: {
      n: 'Head office and branch', lvl: 'Two sites', size: 28, seats: 8, each: 2,
      d: 'Two sites with a public road between them, where you may not dig. Each gets its own Internet line, and the two firewalls join the sites with a tunnel through the Internet.',
      orders: ['clear', 'desks', 'room', 'fit', 'cable', 'edge', 'vpn', 'wifi', 'support', 'day'],
      build(k) {
        const A = k.lot('Head office', 'HQ', 1, 3, 11, 15), Bn = k.lot('Branch', 'BR', 17, 5, 26, 15);
        k.lot('Ring Road', '', 13, 0, 15, 27, 'road'); k.set(6, 18, 'isp'); k.set(21, 18, 'isp');
        k.walls(A); k.walls(Bn);
        k.ruins(A, { scrap: 15, crate: 12, panes: 4, spool: 5, ewaste: 11, rolls: 3 }); k.ruins(Bn, { scrap: 12, crate: 9, panes: 3, spool: 4, ewaste: 9, rolls: 2 });
        [[3, 20], [9, 22], [19, 21], [24, 2]].forEach(p => k.set(p[0], p[1], 'plant'));
        k.start({ wall: 8, carpet: 6, desk: 2 }, 200);
      }
    },
    demo: {
      n: 'Finished campus', lvl: 'Explore and simulate', size: 28, seats: 10, each: 3, free: true,
      d: 'A complete, working company: server room, core switch, firewall, two fibre routes and Wi-Fi. Test devices, run a day, take support calls, then pull out a cable and see what breaks. Free build, no XP.',
      orders: ['desks', 'room', 'fit', 'cable', 'campus', 'edge', 'wifi', 'second', 'support', 'day'],
      build(k) {
        park(k);
        const s = k.set, w = k.w;
        const run = (x0, y0, x1, y1) => { const o = []; for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) o.push([x, y]); return o; };
        const lay = (m, pts) => pts.forEach(p => w.cable[T(p[0], p[1])] = m), row = (id, x0, x1, y) => run(x0, y, x1, y).forEach(p => s(p[0], p[1], id));
        // the server room: rack, core switch, firewall, router, cooling and one UPS between them
        run(2, 8, 6, 12).forEach(p => { if (p[0] === 2 || p[0] === 6 || p[1] === 8 || p[1] === 12) s(p[0], p[1], p[0] === 2 && p[1] > 8 && p[1] < 12 ? 'glass' : 'wall'); });
        s(4, 8, 'door'); s(3, 9, 'rack'); s(5, 9, 'core'); s(5, 10, 'firewall'); s(5, 11, 'router'); s(4, 10, 'ups'); s(3, 11, 'cool');
        // the office floor: two rows of desks along one cable route, a switch at the far end, Wi-Fi and a printer
        lay(1, [[4, 9]]); lay(1, run(6, 9, 12, 9)); lay(1, [[7, 8], [10, 8], [10, 7], [9, 10], [9, 11]]);
        row('desk', 8, 12, 8); row('desk', 8, 12, 10); s(13, 9, 'switch'); s(13, 10, 'ups'); s(10, 6, 'ap'); s(7, 7, 'printer'); s(9, 12, 'switch'); s(10, 12, 'ups');
        run(7, 7, 12, 11).forEach(p => w.floor[T(p[0], p[1])] = 'carpet');
        // fibre: the Internet line, then two separate routes to the warehouse
        lay(2, run(5, 12, 5, 22)); lay(2, [[4, 22], [3, 22]]);
        lay(2, run(14, 9, 18, 9));
        lay(2, run(19, 10, 19, 15)); lay(2, run(9, 15, 18, 15)); lay(2, [[9, 14], [9, 13]]);
        // the warehouse
        s(19, 9, 'switch'); s(19, 8, 'ups'); lay(1, run(20, 9, 24, 9)); row('desk', 20, 23, 8); s(21, 10, 'desk'); s(22, 10, 'desk'); s(24, 10, 'ap');
        [[12, 2], [2, 2], [25, 17], [15, 3], [15, 21], [8, 19], [22, 22], [12, 20]].forEach(p => s(p[0], p[1], 'plant'));
        w.mode = 'free'; w.free = true;
      }
    }
  };

  // ---------------------------------------------------------------------------
  // The world
  // ---------------------------------------------------------------------------
  function blank(tpl, seed) {
    N = TPL[tpl].size;
    return {
      v: 2, tpl, n: N, seed, mode: 'career', free: false, rot: 0, sel: 'break', seen: false,
      cells: new Array(N * N * H).fill(''), floor: new Array(N * N).fill(''), cable: new Array(N * N).fill(0),
      dmg: {}, inv: {}, mats: { steel: 0, timber: 0, glass: 0, cable: 0, chips: 0, fabric: 0 },
      cash: 0, day: 0, best: 0, last: null, broke: 0, done: [], lots: [],
      pcs: {}, solved: 0, logoffs: 0                   // the users' PC problems, and how many you have dealt with
    };
  }
  function fresh(tpl, seed) {
    const w = blank(tpl, seed), r = rng(seed), rnd = n => Math.floor(r() * Math.max(1, n));
    const top = (x, y) => { let z = 0; while (z < H && w.cells[I(x, y, z)]) z++; return z; };
    TPL[tpl].build({
      w,
      set: (x, y, id) => { w.cells[I(x, y, 0)] = id; },
      start: (inv, cash) => { w.inv = inv; w.cash = cash; },
      // a part of the map with a name: k 'b' is a building you can build in, 'road' is public ground
      lot(name, tag, x0, y0, x1, y1, k) { const L = { name, tag, k: k || 'b', x0, y0, x1, y1 }; w.lots.push(L); return L; },
      // what is left of the old fit-out: two runs of partition wall, one of them two blocks high
      walls(L) {
        for (let k = 0; k < 2; k++) {
          const along = k === 0, wd = L.x1 - L.x0 + 1, ht = L.y1 - L.y0 + 1, len = 4 + rnd(3), a = 2 + rnd((along ? wd : ht) - 5 - len), b = 3 + rnd((along ? ht : wd) - 6);
          for (let i = 0; i < len; i++) { const x = L.x0 + (along ? a + i : b), y = L.y0 + (along ? b : a + i); if (x < L.x1 && y < L.y1 && !w.cells[I(x, y, 0)]) { w.cells[I(x, y, 0)] = 'wall'; if (k === 0 && i % 2 === 0) w.cells[I(x, y, 1)] = 'wall'; } }
        }
      },
      // piles of leftovers: a pile is a few of the same thing close together; crates and scrap stack up to three high
      ruins(L, what) {
        const put = (x, y, id) => {
          if (x <= L.x0 || y <= L.y0 || x >= L.x1 || y >= L.y1) return false;
          const z = top(x, y), below = z ? B[w.cells[I(x, y, z - 1)]] : null;
          if (z >= (B[id].solid ? 3 : 1) || (below && !(below.found && below.solid))) return false;
          w.cells[I(x, y, z)] = id; return true;
        };
        Object.keys(what).forEach(id => {
          let left = what[id], guard = 0;
          while (left > 0 && guard < 900) {
            const cx = L.x0 + 1 + rnd(L.x1 - L.x0 - 2), cy = L.y0 + 1 + rnd(L.y1 - L.y0 - 2), size = Math.min(left, 2 + rnd(4));
            for (let k = 0; k < size && guard < 900; guard++) if (put(cx + rnd(4) - 1, cy + rnd(4) - 1, id)) { k++; left--; }
          }
        });
      }
    });
    prep(w);
    return w;
  }
  // Which part of the map each tile belongs to: the number of its building, -1 for the grounds, -2 for a public road.
  let Z = new Int8Array(0);
  function prep(w) {
    Z = new Int8Array(N * N).fill(-1);
    w.lots.forEach((L, i) => { for (let y = L.y0; y <= L.y1; y++) for (let x = L.x0; x <= L.x1; x++) Z[T(x, y)] = L.k === 'road' ? -2 : i; });
  }
  const zone = (x, y) => Z[T(x, y)];
  const buildings = () => Wd.lots.map((L, i) => i).filter(i => Wd.lots[i].k === 'b');

  // Saved as text: one letter per cell keeps it small.
  function save() {
    const w = Wd; if (!w) return;
    const o = Object.assign({}, w, { cells: w.cells.map(c => c ? B[c].code : '.').join(''), floor: w.floor.map(f => f ? 'c' : '.').join(''), cable: w.cable.join('') });
    try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* storage full or switched off: the game still plays */ }
  }
  function load() {
    try {
      const o = JSON.parse(localStorage.getItem(KEY)), tpl = o && (o.v === 1 ? 'unit' : o.tpl);
      if (o && TPL[tpl] && typeof o.cells === 'string' && typeof o.floor === 'string' && typeof o.cable === 'string') {
        const w = Object.assign(blank(tpl, o.seed), o);
        if (o.cells.length === N * N * H && o.floor.length === N * N && o.cable.length === N * N) {
          w.cells = o.cells.split('').map(c => BYCODE[c] || '');
          w.floor = o.floor.split('').map(c => c === 'c' ? 'carpet' : '');
          w.cable = o.cable.split('').map(c => c === '1' ? 1 : c === '2' ? 2 : 0);
          if (o.v === 1) {   // a site from version 1.4.0: it becomes an "Empty unit" and gets its Internet line
            w.v = 2; w.tpl = 'unit'; w.n = N; w.cash = 100; w.lots = [{ name: 'Unit 7', tag: 'U7', k: 'b', x0: 0, y0: 0, x1: N - 1, y1: N - 1 }];
            for (let i = 0; i < 4 * N; i++) { const x = i < N ? i : i < 2 * N ? N - 1 : i < 3 * N ? 3 * N - 1 - i : 0, y = i < N ? 0 : i < 2 * N ? i - N : i < 3 * N ? N - 1 : 4 * N - 1 - i; if (!w.cells[I(x, y, 0)]) { w.cells[I(x, y, 0)] = 'isp'; break; } }
          }
          w.rot = (w.rot | 0) & 3; if (!SLOTS.includes(w.sel)) w.sel = 'break';
          prep(w);
          return w;
        }
      }
    } catch (e) { /* no save yet, or one this version cannot read */ }
    return fresh('unit', 20260101);
  }
  let Wd = null;                                        // the world being played
  const at = (x, y, z) => inb(x, y) && z >= 0 && z < H ? Wd.cells[I(x, y, z)] : '';
  const stock = id => Wd.mode === 'free' ? Infinity : Wd.inv[id] || 0;
  const canMake = id => Wd.mode === 'free' || Object.keys(B[id].make[1]).every(m => Wd.mats[m] >= B[id].make[1][m]);
  const tpl = () => TPL[Wd.tpl];
  const fault = key => (Wd.pcs[key] || {}).fault || '';     // the open problem on the PC at that desk, if any

  // ---------------------------------------------------------------------------
  // The network: what is cabled to what, and what can reach what.
  //
  // Cable lies under floor tiles. Touching tiles of the same kind of cable form one
  // "run". A device is plugged into every run that passes under it or beside it,
  // and into a switch, router or firewall that stands right next to it.
  // Traffic passes through switches, routers and firewalls; a desk or a server is
  // where it starts or ends. An Internet line only talks to a router.
  //
  // opt = { cut: number of a cable run to leave out, dead: Set of devices that are off }
  // lets the game ask "what if": the same site with one thing broken.
  // ---------------------------------------------------------------------------
  function facts(opt) {
    opt = opt || {};
    const w = Wd, list = {};
    IDS.forEach(id => list[id] = []);
    for (let z = 0; z < H; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const id = w.cells[I(x, y, z)]; if (id) list[id].push([x, y, z]); }

    // 1. the devices, each with a name and an address like a real one would have
    const devs = [], byKey = new Map(), atTile = {}, count = {};
    NETIDS.forEach(id => list[id].forEach(p => {
      const key = I(p[0], p[1], p[2]), L = zone(p[0], p[1]), tag = L >= 0 ? w.lots[L].tag : 'EXT', n = count[id + tag] = (count[id + tag] || 0) + 1;
      const host = FWD[id] ? (count['f' + L] = (count['f' + L] || 0) + 1) : 100 + n + (id === 'desk' ? 0 : id === 'rack' ? 50 : id === 'ap' ? 70 : 90);
      if (opt.dead && opt.dead.has(key)) return;
      const d = { id, x: p[0], y: p[1], z: p[2], key, lot: L, fwd: !!FWD[id], name: SHORT[id] + '-' + tag + '-' + (n < 10 ? '0' : '') + n, nets: [], links: [] };
      d.ip = id === 'isp' ? '203.0.113.' + (n * 16 - 15) : '10.' + (L + 1) * 10 + '.0.' + host;
      devs.push(d); byKey.set(key, d); (atTile[T(d.x, d.y)] = atTile[T(d.x, d.y)] || []).push(d);
    }));

    // 2. the cable runs
    const net = new Int16Array(N * N), nets = [null];
    for (let t = 0; t < N * N; t++) {
      if (!w.cable[t] || net[t]) continue;
      const run = { id: nets.length, med: w.cable[t], tiles: [], devs: [], off: opt.cut === nets.length, out: false }, todo = [t];
      net[t] = run.id;
      while (todo.length) { const c = todo.pop(), x = c % N, y = (c - x) / N; run.tiles.push(c); if (Z[c] < 0) run.out = true; near4(x, y).forEach(p => { const u = T(p[0], p[1]); if (w.cable[u] === run.med && !net[u]) { net[u] = run.id; todo.push(u); } }); }
      nets.push(run);
    }

    // 3. what each device is plugged into
    devs.forEach(d => {
      [[d.x, d.y]].concat(near4(d.x, d.y)).forEach(p => { const n = net[T(p[0], p[1])]; if (n && !nets[n].off && !d.nets.includes(n)) { d.nets.push(n); nets[n].devs.push(d); } });
      near4(d.x, d.y).forEach(p => (atTile[T(p[0], p[1])] || []).forEach(e => { if (d.fwd || e.fwd || d.id === 'isp' || e.id === 'isp') d.links.push(e); }));
    });
    nets.forEach(n => { if (!n) return; n.live = !n.off && n.devs.some(e => e.fwd); n.isp = n.devs.some(e => e.id === 'isp'); n.link = n.med === 2 && n.out && !n.isp && new Set(n.devs.filter(e => e.fwd).map(e => e.lot)).size > 1; });
    // a router is "up" when it is plugged into an Internet line
    const up = new Map();
    devs.filter(d => d.id === 'router').forEach(r => {
      let isp = r.links.find(e => e.id === 'isp'), n = 0;
      if (!isp) r.nets.some(m => { isp = nets[m].devs.find(e => e.id === 'isp'); n = m; return isp; });
      if (isp) up.set(r, { isp, n });
    });

    // 4. walk the network from one device: everything it can reach, nearest first.
    //    block(device) = true leaves that device out (to ask "and without the firewalls?").
    function walk(start, block) {
      const prev = new Map([[start, null]]), todo = [start];
      while (todo.length) {
        const d = todo.shift();
        if (d !== start && !d.fwd) continue;            // a desk does not pass other people's traffic on
        const step = (e, n) => { if (e.id === 'isp' || prev.has(e) || (block && block(e))) return; prev.set(e, { d, n }); todo.push(e); };
        d.links.forEach(e => step(e, 0));
        d.nets.forEach(n => nets[n].devs.forEach(e => step(e, n)));
      }
      return prev;
    }
    const racks = devs.filter(d => d.id === 'rack'), desks = devs.filter(d => d.id === 'desk');
    devs.forEach(d => {
      if (d.id === 'isp') { d.lan = d.net = [...up.values()].some(u => u.isp === d); return; }
      const r = d.reach = walk(d), seen = [...r.keys()];
      d.lan = d.fwd || seen.some(e => e !== d && e.fwd);                       // plugged into a working network
      d.gw = up.has(d) ? d : seen.find(e => up.has(e));                        // the nearest router that is on the Internet
      d.net = !!d.gw;
      d.srvDev = seen.find(e => e !== d && e.id === 'rack');
      // "exposed": it can get to the Internet router without passing a firewall, so the Internet can get to it
      d.exposed = d.net && d.id !== 'router' && d.id !== 'firewall' && [...walk(d, e => e.id === 'firewall').keys()].some(e => up.has(e));
      d.vpn = d.net && !d.exposed;                                              // safely online: its firewall can build a tunnel
    });
    devs.forEach(d => {
      if (d.id === 'isp') return;
      d.srvVia = d.srvDev ? 'lan' : '';
      if (!d.srvDev && d.vpn && d.id !== 'rack') { const far = racks.find(r => r.vpn); if (far) { d.srvDev = far; d.srvVia = 'vpn'; } }
      d.srv = !!d.srvDev;
    });

    // 5. the way from a device to the Internet ('net') or to a server ('srv'), as a list of hops
    const chain = (prev, e) => { const out = []; for (let c = e; c;) { const p = prev.get(c); out.unshift({ d: c, n: p ? p.n : 0 }); c = p ? p.d : null; } return out; };
    function route(d, what) {
      if (d.id === 'isp') return null;
      if (what === 'net') { if (!d.gw) return null; const hops = chain(d.reach, d.gw), u = up.get(d.gw); hops.push({ d: u.isp, n: u.n }); return hops; }
      if (d.srvVia === 'lan') return chain(d.reach, d.srvDev);
      if (d.srvVia !== 'vpn') return null;
      const a = route(d, 'net'), b = route(d.srvDev, 'net'), m = b.length;      // out through one firewall, back in through the other
      return a.concat(b.map((x, j) => ({ d: b[m - 1 - j].d, n: j ? b[m - j].n : -1 })));
    }
    // the tiles a hop travels along, for drawing
    function tilePath(n, a, b) {
      const taps = d => [[d.x, d.y]].concat(near4(d.x, d.y)).filter(q => net[T(q[0], q[1])] === n).map(q => T(q[0], q[1]));
      const goal = new Set(taps(b)), prev = new Map(), todo = [];
      taps(a).forEach(t => { prev.set(t, -1); todo.push(t); });
      let end = -1;
      while (todo.length) { const c = todo.shift(); if (goal.has(c)) { end = c; break; } near4(c % N, Math.floor(c / N)).forEach(q => { const u = T(q[0], q[1]); if (net[u] === n && !prev.has(u)) { prev.set(u, c); todo.push(u); } }); }
      const out = []; for (let c = end; c >= 0; c = prev.get(c)) out.unshift([c % N, Math.floor(c / N)]);
      return out;
    }
    function points(hops) {
      const pts = [];
      hops.forEach((hp, k) => { if (k && hp.n > 0) tilePath(hp.n, hops[k - 1].d, hp.d).forEach(p => pts.push(p)); pts.push([hp.d.x, hp.d.y]); });
      return pts;
    }
    // why a test fails, in the words a technician would use
    function why(d, what) {
      if (!d.nets.length && !d.links.length) return 'Nothing is plugged in: there is no cable under it or beside it.';
      if (!d.lan) return 'Its cable does not lead to a switch.';
      if (what === 'net') return !list.router.length ? 'There is no router on the site.' : !up.size ? 'No router is plugged into the Internet line.' : 'There is no way from here to the router.';
      return !list.rack.length ? 'There is no server yet.' : 'There is no way from here to a server.';
    }

    // 6. the server room: stand where a rack is and walk in every direction until a wall, glass or a door stops you.
    //    Reaching the edge of the building means the room is not closed.
    const stops = id => id === 'wall' || id === 'glass' || id === 'door';
    let room = null;
    list.rack.filter(r => r[2] === 0 && zone(r[0], r[1]) >= 0).some(r => {
      const L = w.lots[zone(r[0], r[1])], seen = new Set([T(r[0], r[1])]), todo = [[r[0], r[1]]];
      let open = false, door = false;
      while (todo.length) {
        const [x, y] = todo.pop();
        if (x === L.x0 || y === L.y0 || x === L.x1 || y === L.y1) { open = true; break; }
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(m => {
          const nx = x + m[0], ny = y + m[1], id = w.cells[I(nx, ny, 0)];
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
    const beside = (a, b) => Math.abs(a[0] - b[0]) <= 1 && Math.abs(a[1] - b[1]) <= 1;          // next to it, corners included
    const guard = d => list.ups.some(u => beside(u, [d.x, d.y]));                                // on a UPS
    const cooled = d => list.cool.some(c => (inRoom(c) && inRoom([d.x, d.y])) || beside(c, [d.x, d.y]));
    const liveAps = devs.filter(d => d.id === 'ap' && d.lan);
    const covered = d => liveAps.some(a => Math.hypot(a.x - d.x, a.y - d.y) <= 6);
    return { list, devs, byKey, desks, racks, nets, net, up, room, roomOk, inRoom, beside, guard, cooled, liveAps, covered, route, points, why };
  }
  const working = d => !!(d && d.lan && d.net && d.srv);       // a desk whose network lets somebody do their job

  // ---------------------------------------------------------------------------
  // Work orders. check() returns the steps of the order, each done or not.
  // Each template lists the orders that make sense on its site.
  // ---------------------------------------------------------------------------
  const tot = n => Math.max(tpl().seats, n);
  const ORD = {
    clear: { t: 'Clear the site', xp: 10, d: 'Break down what the last tenant left behind.',
      check: () => [['Break 10 leftover blocks (' + Math.min(Wd.broke, 10) + '/10)', Wd.broke >= 10]] },
    desks: { t: 'Seat the team', xp: 10, d: 'People start on Monday. Each needs a desk.',
      check: f => { const n = tpl().seats, e = tpl().each, st = [['Place ' + n + ' desks (' + Math.min(f.desks.length, n) + '/' + n + ')', f.desks.length >= n]]; if (e) st.push(['At least ' + e + ' in every building', buildings().every(L => f.desks.filter(d => d.lot === L).length >= e)]); return st; } },
    room: { t: 'Build the server room', xp: 15, d: 'The servers get a room of their own that can be locked.',
      check: f => [['Place a server rack on the floor', f.list.rack.some(r => r[2] === 0)], ['Close the room in with walls or glass', !!(f.room && f.room.closed)], ['Give it a door', f.roomOk]] },
    fit: { t: 'Fit out the server room', xp: 15, d: 'A rack alone is not a server room. It needs network, cooling and clean power.',
      check: f => [['A switch in the room', f.list.switch.concat(f.list.core).some(f.inRoom)], ['A cooling unit in the room', f.list.cool.some(f.inRoom)], ['A UPS right beside the rack', f.roomOk && f.list.ups.some(u => f.beside(u, f.room.rack))]] },
    cable: { t: 'Run the cabling', xp: 15, d: 'Lay network cable under the floor, from a switch to every desk.',
      check: f => { const on = f.desks.filter(d => d.lan).length; return [['Place a network switch', f.list.switch.length + f.list.core.length > 0], ['Cable every desk to a switch (' + on + '/' + tot(f.desks.length) + ')', f.desks.length >= tpl().seats && on === f.desks.length]]; } },
    wifi: { t: 'Cover the site with Wi-Fi', xp: 15, d: 'Laptops and phones need wireless. An access point needs a cable itself.',
      check: f => { const c = f.desks.filter(f.covered).length; return [['Cable an access point to a switch', f.liveAps.length > 0], ['Every desk within 6 tiles of one (' + c + '/' + tot(f.desks.length) + ')', f.desks.length >= tpl().seats && c === f.desks.length]]; } },
    campus: { t: 'Link the buildings', xp: 20, d: 'One network for the whole site: a core switch in the server room, and fibre from building to building.',
      check: f => { const ok = f.desks.filter(d => d.srv).length; return [['Place a core switch in the server room', f.list.core.some(f.inRoom)], ['Lay fibre between the switches of two buildings', f.nets.some(n => n && n.link)], ['Every desk reaches a server (' + ok + '/' + tot(f.desks.length) + ')', f.desks.length >= tpl().seats && ok === f.desks.length]]; } },
    edge: { t: 'Connect to the Internet', xp: 20, d: 'The Internet line ends in the green cabinet. A router speaks to it, and a firewall guards the door.',
      check: f => { const on = f.desks.filter(d => d.net).length, inside = f.devs.filter(d => d.net && d.id !== 'router' && d.id !== 'firewall' && d.id !== 'isp'); return [['Plug a router into the Internet line', f.up.size > 0], ['Put a firewall between the router and your network', f.list.firewall.length > 0 && inside.length > 0 && !inside.some(d => d.exposed)], ['Every desk reaches the Internet (' + on + '/' + tot(f.desks.length) + ')', f.desks.length >= tpl().seats && on === f.desks.length]]; } },
    second: { t: 'Build a second route', xp: 20, d: 'One fibre is one digger away from an outage. Give the other building a second, separate run.',
      check: f => { const runs = f.nets.filter(n => n && n.link), all = f.desks.length > 0 && f.desks.every(d => d.srv); return [['Two separate fibre runs between the buildings (' + Math.min(runs.length, 2) + '/2)', runs.length >= 2], ['Cut either one and every desk still reaches a server', runs.length >= 2 && all && runs.every(n => { const g = facts({ cut: n.id }); return f.desks.every(d => (g.byKey.get(d.key) || {}).srv); })]]; } },
    vpn: { t: 'Join the branch through the Internet', xp: 25, d: 'You may not dig up the public road. Each site gets its own Internet line, and the firewalls build a tunnel between them.',
      check: f => { const sites = buildings().filter(L => [...f.up.keys()].some(r => r.lot === L)), safe = sites.filter(L => f.devs.some(d => d.lot === L && d.id === 'firewall') && !f.devs.some(d => d.lot === L && d.exposed)), home = new Set(f.racks.map(r => r.lot)), far = f.desks.filter(d => !home.has(d.lot)), ok = far.filter(d => d.srv).length; return [['A router on the Internet line at both sites (' + Math.min(sites.length, 2) + '/2)', sites.length >= 2], ['A firewall behind each of them', sites.length >= 2 && safe.length === sites.length], ['Branch desks reach the head-office server (' + ok + '/' + Math.max(2, far.length) + ')', f.racks.length > 0 && far.length >= 2 && ok === far.length]]; } },
    support: { t: 'Help a user remotely', xp: 15, d: 'A user calls with a PC problem. Connect to their PC over the network, find the fault at the command prompt, fix it and log off.',
      check: () => [['Take a support call', Wd.solved > 0 || Object.keys(Wd.pcs).some(fault)], ['Fix the fault in a remote session', Wd.solved > 0], ['Log off when you are done', Wd.logoffs > 0]] },
    day: { t: 'Run the company for a day', xp: 20, d: 'Press Run a day. Incidents will test your design: a power cut, a failed switch, an attack from the Internet.',
      check: () => [['Finish a day with at least 90% uptime and every seat filled (best: ' + Wd.best + '%)', Wd.best >= 90]] }
  };
  Object.keys(ORD).forEach(id => ORD[id].id = id);
  const orders = () => tpl().orders.map(id => ORD[id]);
  const steps = f => f.steps || (f.steps = orders().reduce((o, x) => (o[x.id] = x.check(f), o), {}));
  // What the Coach says when an order is finished: the real-world point of it.
  const LEARNED = {
    clear: '<p>Every office move starts with a <b>strip-out</b>. Old equipment is not simply thrown away: anything that held data is wiped or shredded with a certificate, and electronics go to a licensed recycler.</p>',
    desks: '<p>A desk in IT terms is a <b>seat</b>: a network outlet, power, a computer and a person with an account. Every seat needs all four, which is why IT is told about new starters before they arrive.</p>',
    room: '<p>Servers live behind a <b>locked door</b>. Whoever can touch a server can take its disks or plug into it, so physical access is the first security control. Real rooms also log who goes in.</p>',
    fit: '<p>Three things keep servers alive: the <b>switch</b> connects them, the <b>cooling unit</b> removes the heat they give off, and the <b>UPS</b> keeps them running through a short power cut and shuts them down cleanly in a long one.</p>',
    cable: '<p>This is <b>structured cabling</b>: every outlet runs back to a switch, like spokes to a hub. A desk is never wired to another desk. Each run is kept under 90 metres, labelled at both ends and tested.</p>',
    wifi: '<p>An access point is only a radio on the end of a network cable, and it usually takes its power from that cable too (<b>PoE</b>). Coverage is planned so that every seat has a good signal from at least one of them.</p>',
    campus: '<p>This is the classic <b>campus design</b>: an <b>access switch</b> in each building for the desks, and one <b>core switch</b> in the middle that they all lead to. Between buildings the link is <b>fibre</b>: it carries light, so it reaches kilometres and a lightning strike on one building cannot travel along it to the next.</p>',
    edge: '<p>The <b>router</b> is where your network ends and the provider\'s begins. The <b>firewall</b> behind it decides what may pass: by default everything going out that was asked for, and nothing coming in that was not. A device that can reach the router without passing the firewall is open to the whole Internet.</p>',
    second: '<p><b>Redundancy</b>: two routes that share nothing, so no single cut stops the site. The two runs must take different paths, because a digger that finds one duct finds everything in it. With two links a loop exists, so the switches run <b>spanning tree</b> and keep one link waiting until the other fails.</p>',
    vpn: '<p>A <b>site-to-site VPN</b>: the two firewalls encrypt everything between the sites and send it through the Internet, as if a private cable joined them. Staff in the branch open files on the head-office server without noticing. It costs only two ordinary Internet lines, which is why almost every branch office is connected this way.</p>',
    support: '<p>That is the daily work of a service desk in one go: <b>listen</b> to the symptom, <b>connect</b>, <b>check before you change</b> anything, apply the smallest fix that solves it, <b>confirm</b> it works and <b>log off</b>. An admin session left open on a user\'s PC is a risk: whoever sits down there has your rights.</p>',
    day: '<p><b>Uptime</b> is what IT is measured on: the share of working hours in which people could actually work. 99% sounds high, yet it still means almost two lost working hours per person each month. Every incident today had a cheap answer that was decided long before it happened.</p>'
  };

  function evaluate(silent) {
    const f = facts(), st = steps(f);
    orders().forEach(o => {
      if (Wd.done.includes(o.id) || !st[o.id].every(s => s[1])) return;
      Wd.done.push(o.id);
      if (silent) return;
      const paid = S.ext('craft').paid || (S.ext('craft').paid = []);
      const pays = !Wd.free && !paid.includes(o.id);
      S.did('CorporateCraft: finished "' + o.t + '"', LEARNED[o.id] + (pays ? '' : '<p class="muted">' + (Wd.free ? 'No XP: free build was used on this site.' : 'No XP: this work order has already paid once.') + '</p>'));
      if (pays) { paid.push(o.id); S.save(); S.addXp(o.xp, '— CorporateCraft: ' + o.t); }
      else S.toast('<b>Work order finished:</b> ' + h(o.t), 'ok', 'CorporateCraft');
      if (Wd.done.length === orders().length) S.toast('<b>The site is finished.</b> Every work order is done. Keep building, or start another template.', 'ok', 'CorporateCraft');
    });
    return f;
  }

  // ---------------------------------------------------------------------------
  // The simulated working day
  // ---------------------------------------------------------------------------
  // Eight hours, every desk either working or not, and a handful of incidents that
  // ask "what if" of the network you built. Nothing on the site is changed.
  function dayResult(f) {
    const w = Wd, r = rng((w.seed || 1) + 977 * (w.day + 1)), rnd = n => Math.floor(r() * n), HRS = 8;
    const desks = f.desks, base = desks.filter(d => working(d) && !fault(d.key));
    const lostIn = g => base.filter(d => !working(g.byKey.get(d.key)));          // who stops working when this happens
    const names = l => l.slice(0, 3).map(d => d.name).join(', ') + (l.length > 3 ? ' and ' + (l.length - 3) + ' more' : '');
    const ev = [];
    // a power cut: everything without a UPS beside it goes dark (the laptops on the desks run on battery)
    const bare = f.devs.filter(d => (d.fwd || d.id === 'rack') && !f.guard(d));
    const p = bare.length ? lostIn(facts({ dead: new Set(bare.map(d => d.key)) })) : [];
    ev.push({ t: 'Power cut, one hour', hrs: 1, lost: p, ok: bare.length ? 'Nothing that mattered lost power.' : 'Every switch, router and server ran on from its UPS.', bad: names(bare) + ' had no UPS beside ' + (bare.length > 1 ? 'them' : 'it') + '.', tip: 'Put a UPS next to network equipment, not only next to the servers.' });
    // an attack from the Internet
    if (f.up.size) {
      const open = f.devs.filter(d => d.exposed), hit = base.filter(d => d.exposed);
      ev.push({ t: 'Attack from the Internet', hrs: 4, lost: hit, warn: open.length > 0, ok: 'The firewall dropped every connection that nobody inside had asked for.', bad: open.length + ' device' + (open.length > 1 ? 's' : '') + ' could be reached without passing a firewall (' + names(open) + ').', tip: 'The firewall must be the only way from the router to everything else.' });
    }
    // two more, drawn from what the site has
    const pool = [];
    const runs = f.nets.filter(n => n && n.link);
    if (runs.length) pool.push(() => { const n = runs[rnd(runs.length)], ends = [...new Set(n.devs.filter(e => e.fwd).map(e => w.lots[e.lot].name))]; ev.push({ t: 'A digger cuts the fibre between ' + ends.join(' and '), hrs: 3, lost: lostIn(facts({ cut: n.id })), ok: 'Traffic moved to the other fibre run within a second.', bad: 'That fibre was the only way across.', tip: 'A second run on a different path keeps the building up.' }); });
    if (f.racks.length) pool.push(() => { const hot = f.racks.filter(d => !f.cooled(d)); ev.push({ t: 'Hottest afternoon of the year', hrs: 2, lost: hot.length ? lostIn(facts({ dead: new Set(hot.map(d => d.key)) })) : [], warn: hot.length > 0, ok: 'The cooling unit held the server room at 22 degrees.', bad: names(hot) + ' overheated and shut down.', tip: 'Servers need a cooling unit in their room.' }); });
    const sw = f.devs.filter(d => d.id === 'switch');
    if (sw.length) pool.push(() => { const d = sw[rnd(sw.length)], spare = w.mode === 'free' || (w.inv.switch || 0) > 0; ev.push({ t: d.name + ' fails', hrs: spare ? .5 : 2, lost: lostIn(facts({ dead: new Set([d.key]) })), ok: 'Nothing depended on that switch alone.', bad: spare ? 'A spare switch was on the shelf, so it was swapped in half an hour.' : 'There was no spare switch, so one had to be fetched.', tip: spare ? '' : 'Keep one spare switch in stock.' }); });
    for (let k = 0; k < 2 && pool.length; k++) pool.splice(rnd(pool.length), 1)[0]();

    const total = desks.length * HRS, idle = desks.length - base.length;
    const lostH = idle * HRS + ev.reduce((a, e) => a + e.lost.length * e.hrs, 0);
    const uptime = total ? Math.max(0, Math.round(100 * (1 - lostH / total))) : 0;
    const why = { cable: desks.filter(d => !d.lan).length, net: desks.filter(d => d.lan && !d.net).length, srv: desks.filter(d => d.lan && d.net && !d.srv).length, pc: desks.filter(d => working(d) && fault(d.key)).length };
    return { day: w.day + 1, desks: desks.length, base: base.length, uptime, earn: Math.round(6 * (total - lostH)), why, full: desks.length >= tpl().seats, events: ev.map(e => ({ t: e.t, hrs: e.hrs, n: e.lost.length, ok: !e.lost.length && !e.warn, text: e.lost.length || e.warn ? e.bad : e.ok, tip: e.lost.length || e.warn ? e.tip : '' })) };
  }
  function runDay() {
    if (anim) return;
    const f = F = facts();
    if (!f.desks.length) return refuse('Place a desk first: a company needs somebody working in it.');
    const lines = [];
    f.desks.forEach(d => { const a = f.route(d, 'net'), b = f.route(d, 'srv'); if (a) lines.push({ pts: f.points(a), col: '#2f7fd6' }); if (b) lines.push({ pts: f.points(b), col: '#12a150' }); });
    const res = dayResult(f);
    play(lines, lines.length ? 3200 : 0, () => {
      const w = Wd;
      w.day = res.day; w.last = res;
      if (w.mode !== 'free') w.cash += res.earn;
      if (res.full) w.best = Math.max(w.best, res.uptime);
      ui.tab = 'net'; changed(); report(res);
      if (Object.keys(w.pcs).filter(fault).length < 2) newCall(true);          // and somebody's PC plays up
    });
  }
  const reportHtml = res => `<div class="cc-rep">
      <div class="cc-rep-top"><div class="cc-up ${res.uptime >= 90 ? 'good' : res.uptime >= 60 ? 'mid' : 'low'}"><b>${res.uptime}%</b><span>uptime</span></div>
        <div><b>${res.base} of ${res.desks}</b> desks could work when the day began${res.why.cable ? `<br>${res.why.cable} not cabled to a switch` : ''}${res.why.net ? `<br>${res.why.net} without Internet` : ''}${res.why.srv ? `<br>${res.why.srv} could not reach a server` : ''}${res.why.pc ? `<br>${res.why.pc} with an open support call` : ''}${Wd.mode === 'free' ? '' : `<br><b>£${res.earn}</b> earned`}</div></div>
      ${res.events.map(e => `<div class="cc-ev ${e.ok ? 'ok' : 'bad'}">${S.gl(e.ok ? 'ok' : 'warn')}<div><b>${h(e.t)}</b><span>${h(e.text)}${e.n ? ` <em>${e.n} desk${e.n > 1 ? 's' : ''} down for ${e.hrs} h.</em>` : ''}</span>${e.tip ? `<i>${h(e.tip)}</i>` : ''}</div></div>`).join('')}
      ${res.full ? '' : `<p class="cc-note">${S.gl('info')} The site has fewer than ${tpl().seats} desks, so this day does not count towards the work order.</p>`}</div>`;
  function report(res) {
    S.did('CorporateCraft: day ' + res.day + ' finished with ' + res.uptime + '% uptime', '<p>' + res.base + ' of ' + res.desks + ' desks could work.</p><ul>' + res.events.map(e => '<li><b>' + h(e.t) + ':</b> ' + h(e.text) + '</li>').join('') + '</ul>');
    S.modal({ title: 'Day ' + res.day + ' on site', theme: 'fluent', width: 560, body: reportHtml(res), buttons: [{ label: 'Back to work', primary: true }] });
  }

  // ---------------------------------------------------------------------------
  // Support calls: a user's PC has a fault, and you fix it from a remote session
  // ---------------------------------------------------------------------------
  // Each fault: what the user says, and what the Coach explains once it is fixed.
  const FAULT = {
    dns: { t: 'stale DNS record', say: 'The intranet will not open. Every other website works.',
      learn: '<p>The PC had remembered an <b>old address</b> for the intranet. Windows keeps every name it looks up for a while (the DNS cache), and the server had moved since. <code>ipconfig /flushdns</code> throws that memory away, so the next lookup asks the DNS server again.</p><p>The clue: <code>nslookup intranet</code> gave the right address, because it always asks the server, while <code>ping intranet</code> used the stale one.</p>' },
    spooler: { t: 'stopped print spooler', say: 'Nothing I print comes out, and the printer has vanished from my list.',
      learn: '<p>The <b>Print Spooler</b> service had stopped. Every print job on Windows passes through it, so without it printers disappear and jobs go nowhere. <code>sc query spooler</code> showed STOPPED, and <code>net start spooler</code> brought it back.</p><p>If it stops again, a damaged job in the queue is usually to blame.</p>' },
    proc: { t: 'runaway process', say: 'My PC has been crawling all morning and the fan is howling.',
      learn: '<p>One program was using almost the whole processor. <code>tasklist</code> showed which one, and <code>taskkill /im updater.exe /f</code> ended it. Check first what a process is: ending the wrong one can cost the user their unsaved work.</p>' },
    disk: { t: 'full disk', say: 'I cannot save anything. It says the disk is full.',
      learn: '<p>Drive C: had almost no free space, mostly temporary files and old update downloads. <code>dir c:\\</code> showed the free space, and <code>cleanmgr</code> removed what is safe to remove. A full system drive also stops updates and makes programs crash, so it is worth a monitoring alert.</p>' },
    gpo: { t: 'missing mapped drive', say: 'My S: drive has been gone since this morning.',
      learn: '<p>The shared drive is connected by <b>Group Policy</b>, and this PC had missed the last refresh. <code>net use</code> showed no drive, and <code>gpupdate /force</code> made the PC fetch and apply its policies again. Nothing was wrong with the server or the share.</p>' }
  };
  const USERS = ['amira', 'ben', 'chloe', 'dev', 'elena', 'farid', 'grace', 'hugo', 'ines', 'jonas', 'kemi', 'leo', 'maya', 'noor', 'omar', 'priya', 'quinn', 'rosa', 'sam', 'tara'];
  const userOf = d => USERS[(parseInt(d.name.slice(-2), 10) - 1 + Math.max(0, d.lot) * 7) % USERS.length];
  // Somebody calls the service desk. quiet = it came in by itself after a working day.
  function newCall(quiet) {
    const w = Wd, f = F || facts(), free = f.desks.filter(d => d.lan && !fault(d.key));
    if (!free.length) return quiet ? null : refuse(f.desks.length ? 'No PC is on the network, so nobody can be helped remotely. Cable a desk to a switch first.' : 'Nobody works here yet. Place a desk and cable it to a switch.');
    const d = free[Math.floor(Math.random() * free.length)], kinds = Object.keys(FAULT).filter(k => k !== 'gpo' && k !== 'dns' || d.srv), k = kinds[Math.floor(Math.random() * kinds.length)];
    w.pcs[d.key] = { fault: k };
    ui.dev = d.key; ui.tab = 'net';
    S.toast(`${S.gl('phone')} <b>${cap(userOf(d))} (${d.name}):</b> "${h(FAULT[k].say)}"`, '', 'CorporateCraft');
    S.explain('cc.call', true);
    changed();
    return d;
  }
  // What the PC answers to one command line. ses collects what the command did to the session.
  function shell(f, d, raw, ses) {
    const w = Wd, line = raw.trim(), a = line.toLowerCase().split(/\s+/), c = a[0], rest = a.slice(1).join(' ');
    const pc = w.pcs[d.key] || (w.pcs[d.key] = {}), gw = '10.' + (d.lot + 1) * 10 + '.0.1', srv = d.srvDev, user = userOf(d);
    const fix = k => { if (pc.fault === k) { pc.fault = ''; pc.fixed = k; ses.fixed = k; } };
    const spool = () => pc.fault !== 'spooler' && !pc.stopped;
    const ping = (ip, ok) => 'Pinging ' + ip + ' with 32 bytes of data:\n' + (ok ? [1, 1, 2, 1].map(ms => 'Reply from ' + ip + ': bytes=32 time=' + ms + 'ms TTL=127').join('\n') + '\n\nPackets: Sent = 4, Received = 4, Lost = 0 (0% loss)' : 'Request timed out.\nRequest timed out.\nRequest timed out.\nRequest timed out.\n\nPackets: Sent = 4, Received = 0, Lost = 4 (100% loss)');
    if (!line) return '';
    if (c === 'help' || c === '?') return ['hostname, whoami, query user   who and where you are', 'systeminfo                     the PC at a glance', 'ipconfig [/all] [/flushdns] [/release] [/renew]', 'ping <name or address>         for example: ping intranet, ping internet', 'nslookup <name>                ask the DNS server directly', 'tasklist, taskkill /im <name> /f', 'sc query spooler, net start spooler, net stop spooler', 'dir c:\\, cleanmgr              free disk space', 'net use, gpupdate /force       mapped drives and policies', 'shutdown /r                    restart the PC (ends your session)', 'cls                            clear the screen', 'logoff                         end the session properly'].join('\n');
    if (c === 'cls') return '\f';
    if (c === 'hostname') return d.name;
    if (c === 'whoami') return 'brightwave\\alex.morgan';
    if (c === 'query' || c === 'quser') return ' USERNAME              SESSIONNAME        ID  STATE   IDLE TIME\n ' + pad(user, 22) + 'console             1  Active      none\n>alex.morgan           rdp-tcp#0           2  Active          .';
    if (c === 'systeminfo') return 'Host Name:                 ' + d.name + '\nOS Name:                   Microsoft Windows 11 Pro\nDomain:                    brightwave.local\nLogon Server:              ' + (srv ? '\\\\' + srv.name : '(none found)') + '\nSystem Boot Time:          ' + (pc.fault === 'proc' ? '19 days ago' : 'today, 08:12') + '\nTotal Physical Memory:     16,204 MB\nAvailable Physical Memory: ' + (pc.fault === 'proc' ? '412 MB' : '9,870 MB');
    if (c === 'ipconfig') {
      if (rest === '/flushdns') { fix('dns'); return 'Windows IP Configuration\n\nSuccessfully flushed the DNS Resolver Cache.'; }
      if (rest === '/release') return 'You are connected through this network adapter.\nReleasing its address would cut your own remote session, so it was not released.';
      if (rest === '/renew') return 'Windows IP Configuration\n\nEthernet adapter Ethernet:\n   IPv4 Address. . . . . . . . . . . : ' + d.ip + '\n   Lease renewed for 8 days.';
      return 'Windows IP Configuration\n\nEthernet adapter Ethernet:\n   Connection-specific DNS Suffix  . : brightwave.local\n   IPv4 Address. . . . . . . . . . . : ' + d.ip + '\n   Subnet Mask . . . . . . . . . . . : 255.255.255.0\n   Default Gateway . . . . . . . . . : ' + gw + (rest === '/all' ? '\n   DHCP Enabled. . . . . . . . . . . : Yes\n   DHCP Server . . . . . . . . . . . : ' + (srv ? srv.ip : gw) + '\n   DNS Servers . . . . . . . . . . . : ' + (srv ? srv.ip : gw) + '\n   Physical Address. . . . . . . . . : 00-1A-' + ('0' + (d.key % 97)).slice(-2) + '-4C-' + ('0' + (d.x * 3 % 99)).slice(-2) + '-' + ('0' + (d.y * 7 % 99)).slice(-2) : '');
    }
    if (c === 'ping') {
      const t = a[1]; if (!t) return 'Usage: ping <name or address>';
      if (/^\d+\.\d+\.\d+\.\d+$/.test(t)) return ping(t, t.indexOf('10.') === 0 ? d.lan : d.net);
      if (/^(intranet|server|fileserver)$/.test(t) || (srv && t === srv.name.toLowerCase())) {
        if (!srv) return 'Ping request could not find host ' + t + '. Please check the name and try again.';
        return pc.fault === 'dns' && t === 'intranet' ? ping('10.' + (srv.lot + 1) * 10 + '.0.250', false) : ping(srv.ip, true);
      }
      return d.net ? ping('203.0.113.80', true) : 'Ping request could not find host ' + t + '. Please check the name and try again.';
    }
    if (c === 'nslookup') {
      const t = a[1] || 'intranet';
      if (!srv) return 'DNS request timed out.\n    timeout was 2 seconds.\n*** No DNS server could be reached.';
      return 'Server:  ' + srv.name.toLowerCase() + '.brightwave.local\nAddress:  ' + srv.ip + '\n\n' + (/^(intranet|server|fileserver)$/.test(t) ? 'Name:    ' + t + '.brightwave.local\nAddress:  ' + srv.ip : d.net ? 'Non-authoritative answer:\nName:    ' + t + '\nAddress:  203.0.113.80' : '*** ' + srv.name.toLowerCase() + ' cannot find ' + t + ': Server failed');
    }
    if (c === 'tasklist') {
      const rows = [['System', 4, 0, '144'], ['explorer.exe', 5120, 1, '98,204'], ['outlook.exe', 7344, 2, '312,880'], ['msedge.exe', 8012, pc.fault === 'proc' ? 1 : 3, '540,112']];
      if (spool()) rows.push(['spoolsv.exe', 2264, 0, '12,048']);
      if (pc.fault === 'proc') rows.push(['updater.exe', 4312, 97, '1,912,004']);
      return 'Image Name                 PID   CPU     Mem Usage\n========================= ===== ===== =============\n' + rows.map(r => pad(r[0], 25) + ' ' + ('     ' + r[1]).slice(-5) + ' ' + ('   ' + r[2]).slice(-4) + '% ' + ('             ' + r[3] + ' K').slice(-13)).join('\n');
    }
    if (c === 'taskkill') {
      const m = rest.match(/\/im\s+(\S+)/), pid = rest.match(/\/pid\s+(\d+)/), name = m ? m[1] : pid && pid[1] === '4312' ? 'updater.exe' : '';
      if (!m && !pid) return 'ERROR: Invalid syntax. Use: taskkill /im <name> /f   or   taskkill /pid <number> /f';
      if (name === 'updater.exe' && pc.fault === 'proc') { fix('proc'); return 'SUCCESS: The process "updater.exe" with PID 4312 has been terminated.'; }
      if (/^(explorer|outlook|msedge)\.exe$/.test(name)) return 'ERROR: That is a program ' + cap(user) + ' is working in. Ending it would lose unsaved work, so it was left alone.';
      return 'ERROR: The process "' + (name || pid[1]) + '" not found.';
    }
    if (c === 'sc' && a[1] === 'query') return a[2] === 'spooler' ? 'SERVICE_NAME: spooler\n        TYPE               : 110  WIN32_OWN_PROCESS  (interactive)\n        STATE              : ' + (spool() ? '4  RUNNING' : '1  STOPPED') + '\n        WIN32_EXIT_CODE    : 0  (0x0)' : 'This practice PC only knows one service by name: sc query spooler';
    if ((c === 'net' || c === 'sc') && (a[1] === 'start' || a[1] === 'stop') && a[2] === 'spooler') {
      if (a[1] === 'start') { if (spool()) return 'The requested service has already been started.'; pc.stopped = false; fix('spooler'); return 'The Print Spooler service is starting.\nThe Print Spooler service was started successfully.'; }
      if (!spool()) return 'The Print Spooler service is not started.';
      pc.stopped = true; return 'The Print Spooler service is stopping.\nThe Print Spooler service was stopped successfully.';
    }
    if (c === 'net' && a[1] === 'use') return pc.fault === 'gpo' || !srv ? 'New connections will be remembered.\n\nThere are no entries in the list.' : 'Status       Local     Remote                    Network\n-------------------------------------------------------------------------\nOK           S:        \\\\' + srv.name + '\\Shared         Microsoft Windows Network\nThe command completed successfully.';
    if (c === 'gpupdate') {
      if (!srv) return 'Updating policy...\n\nComputer policy could not be updated successfully.\nWindows could not contact a domain controller. Check the network between this PC and the server.';
      fix('gpo'); return 'Updating policy...\n\nComputer Policy update has completed successfully.\nUser Policy update has completed successfully.';
    }
    if (c === 'dir') return ' Volume in drive C is Windows\n Directory of C:\\\n\n<DIR>          Program Files\n<DIR>          Users\n<DIR>          Windows\n               0 File(s)              0 bytes\n               3 Dir(s)  ' + (pc.fault === 'disk' ? '    214,302,720' : ' 41,203,884,032') + ' bytes free   (of 237 GB)';
    if (c === 'cleanmgr') { const was = pc.fault === 'disk'; fix('disk'); return was ? 'Disk Clean-up is working on drive C: ...\nRemoved 38.4 GB: temporary files, old update downloads and the recycle bin.' : 'Disk Clean-up is working on drive C: ...\nRemoved 0.6 GB. The drive was not short of space.'; }
    if (c === 'shutdown') { if (rest.indexOf('/r') < 0) return 'Only a restart makes sense from a remote session: shutdown /r'; pc.stopped = false; fix('proc'); fix('spooler'); fix('dns'); if (srv) fix('gpo'); ses.ended = 'restart'; /* a restart clears everything but a full disk */ return d.name + ' is restarting. Your session ends here.'; }
    if (c === 'logoff' || c === 'exit' || c === 'logout') { ses.ended = 'logoff'; return 'Logging off...'; }
    return "'" + a[0] + "' is not recognized as an internal or external command,\noperable program or batch file. Type help for what this PC understands.";
  }
  // Open a remote session to the PC on a desk.
  function remote(key) {
    const d = F && F.byKey.get(key);
    if (!d || d.id !== 'desk') return;
    if (!d.lan) return refuse(d.name + ' is not on the network, so you cannot connect to it. Cable it to a switch first.');
    const w = Wd, user = userOf(d), ses = { fixed: '', ended: '', done: false }, hist = [];
    let hi = 0;
    const m = S.modal({
      title: 'Remote session: ' + d.name, theme: 'win', width: 680, cls: 'cc-rdpwin',
      body: `<div class="cc-rdp" data-x="cc.rdp"><div class="cc-rdp-bar">${S.gl('desktop')}<span>${d.name} · ${d.ip} · at the desk: <b>${cap(user)}</b></span><em>Connected</em></div><div class="cc-scr"><pre class="cc-term"></pre><div class="cc-in"><span>C:\\Users\\alex.morgan&gt;</span><input type="text" spellcheck="false" autocomplete="off" aria-label="Command"></div></div></div>`,
      buttons: [{ label: 'Log off', x: 'cc.rdp', onClick: () => { end('logoff'); } }]
    });
    const out = m.$('.cc-term'), inp = m.$('input'), scr = m.$('.cc-scr');
    const print = t => { out.textContent += t + '\n'; scr.scrollTop = scr.scrollHeight; };
    scr.addEventListener('mouseup', () => { if (!String(getSelection())) inp.focus(); });   // a click anywhere in the window types at the prompt
    function end(how) {
      if (ses.done) return; ses.done = true;
      const pc = w.pcs[key], free = w.mode === 'free';
      let text = how === 'logoff' ? '<p>You logged off, so no admin session is left open on ' + d.name + '.</p>' : how === 'restart' ? '<p>The PC restarted, which ended your session. A restart clears a stuck program or service, forgets remembered addresses and applies the policies again, but it also closes everything ' + cap(user) + ' had open, so ask first.</p>' : '<p>You closed the window <b>without logging off</b>. On a real PC your admin session would stay signed in, and whoever sits down there could use it. Type <code>logoff</code> when you are done.</p>';
      if (pc && pc.fixed) {
        delete w.pcs[key]; w.solved++; if (how === 'logoff') w.logoffs++;
        if (!free) w.cash += 30;
        S.toast('<b>Call closed:</b> ' + cap(user) + ' can work again.' + (free ? '' : ' £30 earned.'), 'ok', 'CorporateCraft');
      } else if (pc && !pc.fault && !pc.stopped) delete w.pcs[key];
      else if (pc && pc.fault) text += '<p>The fault on this PC is still there: ' + cap(user) + ' is waiting.</p>';
      S.did('CorporateCraft: remote session to ' + d.name + ' ended', text);
      changed();
    }
    // however the window goes away (the X, Esc, a command), the session is ended once
    const shut = m.close; m.close = () => { shut(); end(ses.ended || 'closed'); };
    m.$('.modal-x').addEventListener('click', () => end('closed'));
    inp.addEventListener('keydown', e => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { hi = Math.max(0, Math.min(hist.length, hi + (e.key === 'ArrowUp' ? -1 : 1))); inp.value = hist[hi] || ''; e.preventDefault(); return; }
      if (e.key !== 'Enter') return;
      e.preventDefault(); e.stopPropagation();          // Enter runs the command; it must not press the dialog's button
      const line = inp.value; inp.value = '';
      print('C:\\Users\\alex.morgan>' + line);
      if (line.trim()) { hist.push(line); hi = hist.length; }
      const f = F || facts(), dev = f.byKey.get(key);
      if (!dev) { m.close(); return end('closed'); }
      const res = shell(f, dev, line, ses);
      if (res === '\f') out.textContent = ''; else if (res) print(res + '\n');
      if (ses.fixed) { const k = ses.fixed; ses.fixed = ''; S.did('CorporateCraft: fixed the ' + FAULT[k].t + ' on ' + d.name, FAULT[k].learn); save(); hud(); draw(); }
      if (ses.ended) { m.close(); end(ses.ended); }
    });
    print('Microsoft Windows [Version 10.0.22631]\nRemote session to ' + d.name + ' as BRIGHTWAVE\\alex.morgan (administrator).\n' + cap(user) + ' is at the desk and can see what you do.\nType help for the commands, and logoff when you are done.\n');
    S.explain('cc.rdp', true);
    inp.focus();
  }

  // ---------------------------------------------------------------------------
  // Drawing. The site is seen from a corner (an isometric view): a tile is a
  // diamond, a block shows its top and the two sides that face you.
  // ---------------------------------------------------------------------------
  const shadeCache = {};
  function shades(hex) {   // -> [top, left side, right side, outline]
    if (shadeCache[hex]) return shadeCache[hex];
    const n = parseInt(hex.slice(1), 16), c = [n >> 16, n >> 8 & 255, n & 255];
    const mix = f => 'rgb(' + c.map(v => Math.round(f > 1 ? v + (255 - v) * (f - 1) : v * f)).join(',') + ')';
    return shadeCache[hex] = [mix(1.1), mix(.84), mix(.68), mix(.5)];
  }
  // A painter draws inside one cell of the grid. v = the view (tile size and where the map starts).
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
    core: p => { p.box([.04, .16, .96, .84, 0, .44], '#24507a'); for (let i = 0; i < 9; i++) p.quad('L', .04 + i * .1, .14, .11 + i * .1, .42, '#0d2438').quad('L', .04 + i * .1, .56, .11 + i * .1, .84, '#0d2438'); p.dot('L', .965, .3, .014, LED).dot('L', .965, .7, .014, LED).line('T', .08, .5, .92, .5, '#4d8cc7', 1.5); },
    router: p => { p.box([.12, .22, .88, .78, 0, .18], '#27364f').dot('L', .12, .5, .018, LED).dot('L', .22, .5, .018, LED).dot('L', .32, .5, .018, '#f5b700').ring('T', .5, .5, .28, '#6fa8ff').line('T', .26, .5, .74, .5, '#6fa8ff', 1.6).line('T', .5, .22, .5, .78, '#6fa8ff', 1.6); },
    firewall: p => { p.box([.1, .2, .9, .8, 0, .26], '#b5442e').line('L', 0, .5, 1, .5, '#7e2a1b', 1.4).line('L', .3, 0, .3, .5, '#7e2a1b', 1.4).line('L', .7, 0, .7, .5, '#7e2a1b', 1.4).line('L', .5, .5, .5, 1, '#7e2a1b', 1.4).line('R', 0, .5, 1, .5, '#6a2317', 1.4).line('R', .5, 0, .5, .5, '#6a2317', 1.4).line('T', .2, .5, .8, .5, '#de6c55', 1.6).dot('T', .88, .2, .016, LED); },
    isp: p => { p.box([.16, .2, .84, .8, 0, .9], '#2f8f6d').quad('L', .1, .08, .9, .5, '#256f55').ring('L', .5, .29, .15, '#d5f2e6').line('L', .34, .29, .66, .29, '#d5f2e6', 1.2).line('L', .18, .64, .82, .64, '#1d5a44', 1.5).line('L', .18, .78, .82, .78, '#1d5a44', 1.5).line('R', .2, .3, .8, .3, '#1d5a44', 1.5).line('R', .2, .5, .8, .5, '#1d5a44', 1.5); p.box([.12, .16, .88, .84, .9, .96], '#3aa27d'); },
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
  const WIRE = { 1: '#e08a2e', 2: '#12a8c2' };          // copper is orange, fibre is turquoise
  // The cracks that show how far a leftover block is broken.
  function cracks(p, id, n) { p.box([0, 0, 1, 1, 0, B[id].tall], null); const c = 'rgba(20,24,32,.7)'; p.line('L', .5, .1, .38, .45, c, 2).line('L', .38, .45, .6, .7, c, 2); if (n > 1) p.line('R', .3, .05, .55, .4, c, 2).line('R', .55, .4, .4, .8, c, 2).line('L', .38, .45, .12, .6, c, 2).line('T', .2, .3, .7, .7, c, 2); }

  // Where a tile of the grid lands on screen depends on which corner you look from (rot 0..3).
  const toView = (r, x, y) => r === 0 ? [x, y] : r === 1 ? [y, N - 1 - x] : r === 2 ? [N - 1 - x, N - 1 - y] : [N - 1 - y, x];
  const toGrid = (r, rx, ry) => r === 0 ? [rx, ry] : r === 1 ? [N - 1 - ry, rx] : r === 2 ? [N - 1 - rx, N - 1 - ry] : [ry, N - 1 - rx];

  let root0 = null, cv = null, ctx = null, obs = null, raf = 0, hoverTimer = 0;
  const V = { tw: 40, th: 20, bh: 23, ox: 0, oy: 0, w: 0, h: 0, fit: 40, zoom: 1, px: 0, py: 0 };
  const ui = { tab: 'orders', xray: false, tip: '', flash: 0, dev: null };
  let hover = null;                                   // what the mouse points at: { x, y, z, face } or { x, y, ground: true }
  let floats = [];                                    // the little "+2 Steel" notes that drift up after a hit
  let F = null;                                       // the facts worked out after the last change
  let anim = null;                                    // packets travelling: { t0, dur, lines, then, xray }
  let drag = null;                                    // where the mouse was while the map is dragged with the wheel pressed

  function layout() {
    if (!cv) return;
    const r = cv.parentNode.getBoundingClientRect(), d = window.devicePixelRatio || 1;
    if (r.width < 40 || r.height < 40) return;
    V.w = r.width; V.h = r.height;
    cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d);
    cv.style.width = r.width + 'px'; cv.style.height = r.height + 'px';
    ctx.setTransform(d, 0, 0, d, 0, 0);
    const room = r.height - 78;                       // the hotbar covers the bottom of the picture
    const fit = Math.max(8, Math.min(r.width / (N + 1), room / (N / 2 + 2.4 * .58 + .5)));   // the tile size at which the whole map fits
    V.fit = fit; V.tw = fit * V.zoom; V.th = V.tw / 2; V.bh = V.tw * .58;
    V.ox = r.width / 2 + V.px;
    V.oy = Math.max(2.2 * fit * .58, (room - N * fit / 2 - .4 * fit * .58) / 2 + 1.1 * fit * .58) + V.py;
  }
  // Zoom in or out, keeping the spot under the mouse where it is. by = 0 shows the whole site again.
  function zoomAt(mx, my, by) {
    const old = V.tw, z = Math.max(1, Math.min(5, V.zoom * by));
    if (z === V.zoom) return;
    V.zoom = z;
    if (z === 1) V.px = V.py = 0;
    else { const k = V.fit * z / old; V.px += (mx - V.ox) * (1 - k); V.py += (my - V.oy) * (1 - k); }
    layout(); draw();
  }
  function pan(dx, dy) { if (V.zoom === 1) return; const m = N * V.tw / 2; V.px = Math.max(-m, Math.min(m, V.px + dx)); V.py = Math.max(-m, Math.min(m / 2, V.py + dy)); layout(); draw(); }

  function draw() {
    if (!ctx || !Wd) return;
    const w = Wd, rot = w.rot, v = V, multi = w.lots.length > 1;
    ctx.globalAlpha = 1;
    const sky = ctx.createLinearGradient(0, 0, 0, v.h); sky.addColorStop(0, '#eef3fa'); sky.addColorStop(1, '#dbe4f0');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, v.w, v.h);
    // the ground the site stands on
    painter(ctx, v, 0, 0, 0, 1).box([0, 0, N, N, -.4, 0], multi ? '#9aa88f' : '#aab3c0');
    const g = painter(ctx, v, 0, 0, 0, 1);
    for (let ry = 0; ry < N; ry++) for (let rx = 0; rx < N; rx++) {
      const [x, y] = toGrid(rot, rx, ry), t = T(x, y), carpet = w.floor[t], odd = (x + y) & 1, zn = Z[t];
      const fill = carpet ? (odd ? '#4a69a8' : '#4361a0') : zn === -2 ? (odd ? '#737b89' : '#6f7785') : zn === -1 ? (odd ? '#bcd8a8' : '#b5d2a0') : (odd ? '#d6dce4' : '#ced5de');
      g.poly([g.P(rx, ry, 0), g.P(rx + 1, ry, 0), g.P(rx + 1, ry + 1, 0), g.P(rx, ry + 1, 0)], fill, carpet ? 'rgba(255,255,255,.14)' : zn === -2 ? null : zn === -1 ? 'rgba(90,130,70,.16)' : 'rgba(120,132,150,.28)');
    }
    // cable under the floor: a line from each cabled tile to its neighbours of the same kind
    ctx.lineCap = 'round';
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const m = w.cable[T(x, y)]; if (!m) continue;
      const a = toView(rot, x, y), c = g.P(a[0] + .5, a[1] + .5, 0), run = F && F.nets[F.net[T(x, y)]];
      ctx.strokeStyle = ctx.fillStyle = ui.xray ? (run && run.live ? (m === 2 ? '#0d8f6b' : '#12a150') : '#e03131') : WIRE[m];
      ctx.lineWidth = Math.max(2, v.tw * (ui.xray ? .13 : .09) * (m === 2 ? 1.15 : 1));
      [[x + 1, y], [x, y + 1]].forEach(n => { if (inb(n[0], n[1]) && w.cable[T(n[0], n[1])] === m) { const b = toView(rot, n[0], n[1]), e = g.P(b[0] + .5, b[1] + .5, 0); ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(e[0], e[1]); ctx.stroke(); } });
      ctx.beginPath(); ctx.arc(c[0], c[1], ctx.lineWidth * .75, 0, 7); ctx.fill();
    }
    // cable view also shows how far each working access point reaches
    if (ui.xray && F) F.liveAps.forEach(a => {
      const c = toView(rot, a.x, a.y), m = g.P(c[0] + .5, c[1] + .5, 0);
      ctx.beginPath(); ctx.ellipse(m[0], m[1], 6 * v.tw * .7071, 6 * v.th * .7071, 0, 0, 7);
      ctx.fillStyle = 'rgba(47,127,214,.10)'; ctx.fill(); ctx.strokeStyle = 'rgba(47,127,214,.55)'; ctx.lineWidth = 1.2; ctx.setLineDash([5, 4]); ctx.stroke(); ctx.setLineDash([]);
    });
    // the blocks, from the far corner to the near one so that near ones cover far ones
    for (let s = 0; s <= 2 * N - 2; s++) for (let rx = Math.max(0, s - N + 1); rx <= Math.min(N - 1, s); rx++) {
      const ry = s - rx, [x, y] = toGrid(rot, rx, ry);
      for (let z = 0; z < H; z++) {
        const id = w.cells[I(x, y, z)]; if (!id) continue;
        const p = painter(ctx, v, rx, ry, z, ui.xray && !SHORT[id] ? .2 : 1);
        DRAW[id](p);
        const dm = w.dmg[I(x, y, z)]; if (dm) cracks(p, id, dm);
        ctx.globalAlpha = 1;
      }
    }
    // cable view: a light over everything on the network. Green works, amber has no Internet, red is not connected.
    if (ui.xray && F) F.devs.forEach(d => {
      const c = toView(rot, d.x, d.y), m = g.P(c[0] + .5, c[1] + .5, d.z + B[d.id].tall + .25), netted = F.up.size > 0;
      ctx.beginPath(); ctx.arc(m[0], m[1], Math.max(3.5, v.tw * .13), 0, 7); ctx.fillStyle = !d.lan ? '#e03131' : netted && !d.net ? '#f0a020' : '#12a150'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1.2, v.tw * .04); ctx.stroke();
    });
    // a telephone mark over every desk whose user is waiting for help
    if (F) Object.keys(w.pcs).forEach(k => {
      const d = fault(k) && F.byKey.get(+k); if (!d) return;
      const c = toView(rot, d.x, d.y), m = g.P(c[0] + .5, c[1] + .5, d.z + 1.75), r = Math.max(7, v.tw * .24);
      ctx.beginPath(); ctx.arc(m[0], m[1], r, 0, 7); ctx.fillStyle = '#f5b700'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#3b2a00'; ctx.font = '700 ' + Math.round(r * 1.5) + 'px "Segoe UI", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('!', m[0], m[1] + r * .52);
    });
    // the device picked with the network tester
    const sel = F && ui.dev != null && F.byKey.get(ui.dev);
    if (sel) { const c = toView(rot, sel.x, sel.y); ctx.strokeStyle = '#0f6cbd'; ctx.lineWidth = 2.5; ctx.setLineDash([6, 4]); ctx.beginPath(); [[0, 0], [1, 0], [1, 1], [0, 1]].forEach((q, i) => { const s2 = g.P(c[0] + q[0], c[1] + q[1], 0); i ? ctx.lineTo(s2[0], s2[1]) : ctx.moveTo(s2[0], s2[1]); }); ctx.closePath(); ctx.stroke(); ctx.setLineDash([]); }
    drawHover();
    const now = performance.now();
    // packets on their way
    if (anim) anim.lines.forEach((l, k) => {
      const el = now - anim.t0, vp = l.pts.map(p => toView(rot, p[0], p[1]));
      for (let j = 0; j < l.dots; j++) {
        let dist = ((el / l.per + j / l.dots + k * .137) % 1) * l.len, i = 0;
        while (i < l.seg.length - 1 && dist > l.seg[i]) dist -= l.seg[i++];
        const u = l.seg[i] ? dist / l.seg[i] : 0, a = vp[i], b = vp[i + 1], m = g.P(a[0] + (b[0] - a[0]) * u + .5, a[1] + (b[1] - a[1]) * u + .5, .14);
        ctx.beginPath(); ctx.arc(m[0], m[1], Math.max(2.5, v.tw * .1), 0, 7); ctx.fillStyle = l.col; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2; ctx.stroke();
      }
    });
    // the name of each building, above its far corner
    if (multi) w.lots.forEach(L => {
      if (L.k !== 'b') return;
      const cs = [[L.x0, L.y0], [L.x1, L.y0], [L.x1, L.y1], [L.x0, L.y1]].map(q => toView(rot, q[0], q[1])), far = cs.reduce((a, b) => a[0] + a[1] <= b[0] + b[1] ? a : b), m = g.P(far[0] + .5, far[1] + .5, 0);
      ctx.font = '600 12px "Segoe UI", system-ui, sans-serif'; ctx.textAlign = 'center';
      const tw = ctx.measureText(L.name).width + 14, x = m[0] - tw / 2, y = m[1] - 24;
      ctx.fillStyle = 'rgba(16,25,46,.78)'; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, tw, 19, 6); else ctx.rect(x, y, tw, 19); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText(L.name, m[0], y + 13.5);
    });
    floats = floats.filter(f => now - f.t < 900);
    floats.forEach(f => { const k = (now - f.t) / 900; ctx.globalAlpha = 1 - k * k; ctx.font = '600 13px "Segoe UI", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.strokeText(f.text, f.x, f.y - k * 34); ctx.fillStyle = f.col || '#1c2433'; ctx.fillText(f.text, f.x, f.y - k * 34); });
    ctx.globalAlpha = 1;
    if (floats.length && !raf) raf = requestAnimationFrame(() => { raf = 0; if (cv && cv.isConnected) draw(); });
  }
  // Send dots along the given lines for a while (the cabling is shown meanwhile), then call "then".
  function play(lines, dur, then) {
    if (anim) { ui.xray = anim.xray; anim = null; }
    lines = lines.filter(l => l.pts.length > 1).map(l => { const seg = l.pts.slice(1).map((p, i) => Math.hypot(p[0] - l.pts[i][0], p[1] - l.pts[i][1])), len = seg.reduce((a, b) => a + b, 0) || 1; return { pts: l.pts, col: l.col, seg, len, per: Math.max(900, len * 110), dots: Math.max(1, Math.min(4, Math.round(len / 7))) }; });
    if (!dur || !lines.length) return then && then();
    anim = { t0: performance.now(), dur, lines, then, xray: ui.xray };
    ui.xray = true; hud();
    (function tick() {
      if (!anim) return;
      if (!cv || !cv.isConnected) { ui.xray = anim.xray; anim = null; return; }
      if (performance.now() - anim.t0 >= anim.dur) { const a = anim; anim = null; ui.xray = a.xray; hud(); draw(); if (a.then) a.then(); return; }
      draw(); requestAnimationFrame(tick);
    })();
  }

  // The outline or the see-through preview under the mouse.
  function drawHover() {
    if (!hover) return;
    const w = Wd, rot = w.rot, sel = w.sel, tileItem = B[sel] && B[sel].tile;
    const cube = (x, y, z, tall, col, fill) => {
      const a = toView(rot, x, y), p = painter(ctx, V, a[0], a[1], z, 1), P = p.P, x0 = a[0], y0 = a[1], x1 = x0 + 1, y1 = y0 + 1, z1 = z + tall;
      const hex = [P(x0, y0, z1), P(x1, y0, z1), P(x1, y0, z), P(x1, y1, z), P(x0, y1, z), P(x0, y1, z1)];
      ctx.beginPath(); hex.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); [[x0, y1, z1], [x1, y1, z1], [x1, y0, z1]].forEach((q, i) => { const s = P(q[0], q[1], q[2]); i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]); }); ctx.moveTo(...P(x1, y1, z1)); ctx.lineTo(...P(x1, y1, z)); ctx.stroke();
    };
    const tile = (x, y, col, fill) => { const a = toView(rot, x, y), p = painter(ctx, V, a[0], a[1], 0, 1); p.poly([p.P(a[0], a[1], 0), p.P(a[0] + 1, a[1], 0), p.P(a[0] + 1, a[1] + 1, 0), p.P(a[0], a[1] + 1, 0)], fill, null); ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke(); };
    if (sel === 'probe') { if (!hover.ground && SHORT[at(hover.x, hover.y, hover.z)]) cube(hover.x, hover.y, hover.z, B[at(hover.x, hover.y, hover.z)].tall, '#0f6cbd', 'rgba(15,108,189,.16)'); return; }
    if (sel === 'break') {
      if (!hover.ground) cube(hover.x, hover.y, hover.z, B[at(hover.x, hover.y, hover.z)].tall, '#e03131', 'rgba(224,49,49,.14)');
      else if (Wd.floor[T(hover.x, hover.y)] || Wd.cable[T(hover.x, hover.y)]) tile(hover.x, hover.y, '#e03131', 'rgba(224,49,49,.2)');
      return;
    }
    if (tileItem) { const ok = !tileWhy(sel, hover.x, hover.y); return tile(hover.x, hover.y, ok ? '#12a150' : '#e03131', ok ? 'rgba(18,161,80,.28)' : 'rgba(224,49,49,.2)'); }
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
  const article = n => (/^[aeiou]/i.test(n) ? 'an ' : 'a ') + n.toLowerCase();
  const matList = o => Object.keys(o).map(m => o[m] + ' ' + MATS[m][0]).join(', ');
  // May this be built on that tile at all? '' when it may, otherwise the reason.
  function landWhy(id, x, y) {
    const zn = zone(x, y);
    if (zn === -2) return 'That is the public road. You may not build or dig there.';
    if (zn === -1 && id !== 'fibre' && id !== 'plant') return id === 'cable' ? 'Copper cable stays inside a building. Between buildings you lay fibre.' : 'Build inside a building. Out here you can only lay fibre or plant something.';
    return '';
  }
  // Why carpet, cable or fibre cannot go on this tile ('' when it can).
  function tileWhy(id, x, y) {
    const t = T(x, y), land = landWhy(id, x, y);
    if (land) return land;
    if (id === 'carpet') return Wd.floor[t] ? 'This tile is already carpeted.' : stock(id) < 1 ? 'You have no carpet tiles left. Make more at the workbench.' : '';
    if (Wd.cable[t]) return Wd.cable[t] === (id === 'fibre' ? 2 : 1) ? 'That cable already runs under this tile.' : 'A different cable already runs under this tile.';
    return stock(id) < 1 ? 'You have no ' + B[id].n.toLowerCase() + ' left. Make more at the workbench.' : '';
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
    if (!why) why = landWhy(sel, x, y);
    if (!why && at(x, y, z)) why = 'That space is taken.';
    if (!why && z > 0 && !(B[at(x, y, z - 1)] || {}).solid) why = 'A block up there needs a solid block under it.';
    if (!why && stock(sel) < 1) why = 'You have no ' + B[sel].n.toLowerCase() + ' left. Make more at the workbench.';
    return { x, y, z, ok: !why, why };
  }

  function tipFor() {
    if (!hover) return '';
    const w = Wd, sel = w.sel, id = hover.ground ? '' : at(hover.x, hover.y, hover.z), b = B[id], t = T(hover.x, hover.y);
    if (sel === 'probe') { const d = b && F && F.byKey.get(I(hover.x, hover.y, hover.z)); return d ? d.name + (d.id === 'desk' ? ' (' + cap(userOf(d)) + ')' : '') + ' · click to test it' : b ? b.n + ' · not a network device' : 'Click a desk, switch, router or server to test it'; }
    if (sel === 'break') {
      if (b) return b.fixed ? b.n + ' · belongs to the provider' : b.n + (b.found ? ' · ' + (b.hits - (w.dmg[I(hover.x, hover.y, hover.z)] || 0)) + ' more hit' + (b.hits - (w.dmg[I(hover.x, hover.y, hover.z)] || 0) === 1 ? '' : 's') + ' · gives ' + matList(b.gives) : ' · click to pick it up');
      return w.floor[t] || w.cable[t] ? (w.cable[t] && (ui.xray || !w.floor[t]) ? B[MEDIUM[w.cable[t]]].n : 'Carpet tile') + ' · click to lift it' : zone(hover.x, hover.y) === -2 ? 'Public road' : zone(hover.x, hover.y) === -1 ? 'The grounds' : 'Bare floor';
    }
    if (B[sel].tile) return tileWhy(sel, hover.x, hover.y) || 'Click to lay ' + (sel === 'carpet' ? 'a carpet tile' : B[sel].n.toLowerCase() + ' under this tile');
    const g = target();
    return g ? (g.ok ? 'Click to place ' + article(B[sel].n) : g.why) : '';
  }

  // ---------------------------------------------------------------------------
  // Doing things
  // ---------------------------------------------------------------------------
  function note(text, col) { if (!hover) return; const a = toView(Wd.rot, hover.x, hover.y), p = painter(ctx, V, 0, 0, 0, 1).P(a[0] + .5, a[1] + .5, (hover.ground ? 0 : hover.z + 1) + .2); floats.push({ x: p[0], y: p[1], text, col, t: performance.now() }); }
  function changed() { F = evaluate(); save(); hud(); draw(); }
  function refuse(text) { ui.tip = text; ui.flash = Date.now(); showTip(); }

  function breakAt() {
    if (!hover) return;
    const w = Wd, free = w.mode === 'free', t = T(hover.x, hover.y);
    if (hover.ground) {
      // on a bare tile: lift the carpet first, or the cable first while cable view is on
      const what = w.cable[t] && (ui.xray || !w.floor[t]) ? MEDIUM[w.cable[t]] : w.floor[t] ? 'carpet' : '';
      if (!what) return;
      if (what === 'carpet') w.floor[t] = ''; else w.cable[t] = 0;
      if (!free) w.inv[what] = (w.inv[what] || 0) + 1;
      note('+1 ' + B[what].n); return changed();
    }
    const i = I(hover.x, hover.y, hover.z), id = w.cells[i], b = B[id];
    if (b.fixed) return refuse('The Internet line belongs to the provider. It stays where it is.');
    if (at(hover.x, hover.y, hover.z + 1)) return refuse('Clear what stands on top of it first.');
    if (b.found) {
      w.dmg[i] = (w.dmg[i] || 0) + 1;
      if (w.dmg[i] < b.hits) { save(); showTip(); return draw(); }
      delete w.dmg[i]; w.cells[i] = ''; w.broke++;
      Object.keys(b.gives).forEach(m => w.mats[m] += b.gives[m]);
      note('+' + matList(b.gives), '#0b6b3a');
    } else {
      w.cells[i] = ''; delete w.pcs[i];                 // a desk takes its PC, and that PC's problem, with it
      if (!free) w.inv[id] = (w.inv[id] || 0) + 1;
      note('+1 ' + b.n);
    }
    hover = null; changed();
  }
  // The network tester: pick a device, show what it reaches and send test packets along the way.
  function probe(key) {
    const d = F && F.byKey.get(key != null ? key : hover && !hover.ground ? I(hover.x, hover.y, hover.z) : -1);
    if (!d) return refuse('Point the tester at a desk, a switch, a router, a server or another network device.');
    ui.dev = d.key; ui.tab = 'net';
    const a = F.route(d, 'net'), b = d.id === 'rack' || d.fwd ? null : F.route(d, 'srv'), lines = [];
    if (a) lines.push({ pts: F.points(a), col: '#2f7fd6' });
    if (b) lines.push({ pts: F.points(b), col: '#12a150' });
    S.explain('cc.b.' + d.id, true);
    hud(); draw(); play(lines, 2600);
  }
  function useAt() {
    const w = Wd, sel = w.sel;
    if (sel === 'break') return breakAt();
    if (sel === 'probe') return probe();
    if (!hover) return;
    const free = w.mode === 'free';
    if (B[sel].tile) {
      const t = T(hover.x, hover.y), why = tileWhy(sel, hover.x, hover.y);
      if (why) return refuse(why);
      if (sel === 'carpet') w.floor[t] = 'carpet'; else w.cable[t] = sel === 'fibre' ? 2 : 1;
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
  const PACK = 4, PRICE = 40;                          // the supplier sells four of a material for £40
  function buy(m) { const w = Wd; if (w.mode === 'free' || !MATS[m] || w.cash < PRICE) return; w.cash -= PRICE; w.mats[m] += PACK; changed(); }
  function select(id) { if (!SLOTS.includes(id)) return; Wd.sel = id; save(); hud(); draw(); showTip(); }
  function rotate(by) { Wd.rot = (Wd.rot + by + 4) & 3; hover = null; save(); draw(); }
  function start(id) {
    const seen = Wd.seen;
    Wd = fresh(id, Math.floor(Math.random() * 1e9)); Wd.seen = seen;
    hover = null; anim = null; ui.dev = null; ui.tab = TPL[id].free ? 'net' : 'orders'; V.zoom = 1; V.px = V.py = 0;
    if (TPL[id].free) evaluate(true);                  // a finished site: its work orders are simply done, without fanfare
    layout(); changed();
  }

  // ---------------------------------------------------------------------------
  // The window
  // ---------------------------------------------------------------------------
  // A small picture of every block for the hotbar and the workbench, drawn with the same code as the game.
  const iconCache = {};
  function icon(id) {
    if (iconCache[id]) return iconCache[id];
    const c = document.createElement('canvas'), s = 2; c.width = c.height = 44 * s;
    const x = c.getContext('2d'); x.scale(s, s);
    const v = { tw: 30, th: 15, bh: 17.4, ox: 22, oy: B[id].tile ? 14 : 23 };
    const p = painter(x, v, 0, 0, 0, 1);
    if (B[id].tile) {
      p.poly([p.P(0, 0, 0), p.P(1, 0, 0), p.P(1, 1, 0), p.P(0, 1, 0)], id === 'carpet' ? '#4a69a8' : id === 'fibre' ? '#bcd8a8' : '#d6dce4', id === 'carpet' ? '#33508c' : id === 'fibre' ? '#84a86c' : '#98a4b6');
      if (id !== 'carpet') { const a = p.P(.1, .5, 0), b = p.P(.9, .5, 0); x.strokeStyle = WIRE[id === 'fibre' ? 2 : 1]; x.lineWidth = 3.5; x.lineCap = 'round'; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke(); }
    } else DRAW[id](p);
    return iconCache[id] = c.toDataURL();
  }
  const KEYS = '1234567890';
  function hudHot() {
    const w = Wd;
    return SLOTS.map((id, i) => {
      const n = B[id] ? stock(id) : '', k = KEYS[i] || '', on = w.sel === id ? 'on' : '';
      if (id === 'break') return `<button class="cc-slot tool ${on}" data-act="slot" data-id="break" data-x="cc.break" title="Hammer: break and pick up (${k})">${S.gl('hammer')}<kbd>${k}</kbd></button>`;
      if (id === 'probe') return `<button class="cc-slot tool ${on}" data-act="slot" data-id="probe" data-x="cc.probe" title="Network tester: click a device to test it (${k})">${S.gl('signal')}<kbd>${k}</kbd></button>`;
      return `<button class="cc-slot ${on} ${n ? '' : 'none'}" data-act="slot" data-id="${id}" data-x="cc.b.${id}" title="${h(B[id].n)}${k ? ' (' + k + ')' : ''}"><img src="${icon(id)}" alt=""><em>${n === Infinity ? '∞' : n}</em>${k ? `<kbd>${k}</kbd>` : ''}</button>`;
    }).join('');
  }
  function hudMats() {
    return Object.keys(MATS).map(m => `<span data-x="cc.m.${m}" title="${MATS[m][0]}"><i style="background:${MATS[m][1]}"></i><b>${Wd.mode === 'free' ? '∞' : Wd.mats[m]}</b>${MATS[m][0]}</span>`).join('');
  }
  const pad = (s, n) => (s + '                              ').slice(0, Math.max(n, String(s).length));
  // The card of the device picked with the network tester: what it is, and what a technician would type to check it.
  function devCard(f, d) {
    const L = d.lot >= 0 ? Wd.lots[d.lot].name : 'Street', out = [], chip = (ok, t) => `<span class="${ok ? 'ok' : 'no'}">${S.gl(ok ? 'check' : 'cross')}${t}</span>`;
    const hops = l => l.slice(1).map((hp, i) => pad(i + 1, 2) + '  ' + pad(hp.d.name, 12) + ' ' + (hp.n === -1 ? hp.d.ip + '  (VPN tunnel)' : hp.d.ip)).join('\n');
    if (d.id === 'isp') {
      const rs = [...f.up.keys()].filter(r => f.up.get(r).isp === d);
      out.push(d.name + '> show customers', rs.length ? rs.map(r => '  ' + pad(r.name, 12) + ' connected').join('\n') : '  No router is plugged into this line.');
    } else {
      const a = f.route(d, 'net');
      out.push(d.name + '> ping internet', a ? 'Reply from ' + a[a.length - 1].d.ip + ', ' + (a.length - 1) + ' hop' + (a.length > 2 ? 's' : '') + '\n' + hops(a) : 'Request timed out.\n' + f.why(d, 'net'));
      if (!d.fwd && d.id !== 'rack') { const b = f.route(d, 'srv'); out.push('', d.name + '> tracert ' + (b ? b[b.length - 1].d.name : 'server'), b ? hops(b) : 'Destination unreachable.\n' + f.why(d, 'srv')); }
      if (d.fwd) { const nb = [...new Set(d.links.concat(...d.nets.map(n => f.nets[n].devs)))].filter(e => e !== d); out.push('', d.name + '> show neighbours', nb.length ? nb.map(e => '  ' + pad(e.name, 12) + ' ' + e.ip).join('\n') : '  Nothing is connected.'); }
    }
    const call = d.id === 'desk' && fault(d.key);
    return `<div class="cc-dev" data-x="cc.dev"><div class="cc-dh"><img src="${icon(d.id)}" alt=""><div><b>${d.name}</b><span>${B[d.id].n} · ${h(L)} · ${d.ip}</span></div></div>
      <div class="cc-chips">${chip(d.lan, d.id === 'isp' ? 'Router connected' : 'Network')}${d.id === 'isp' ? '' : chip(d.net, 'Internet')}${d.fwd || d.id === 'rack' || d.id === 'isp' ? '' : chip(d.srv, d.srvVia === 'vpn' ? 'Server (VPN)' : 'Server')}${d.fwd || d.id === 'rack' ? chip(f.guard(d), 'On a UPS') : ''}</div>
      ${d.exposed ? `<p class="cc-note warn">${S.gl('warn')} The Internet can reach this device without passing a firewall.</p>` : ''}
      ${d.id === 'desk' ? `<div class="cc-user ${call ? 'call' : ''}" data-x="cc.rdp">${S.gl(call ? 'phone' : 'person')}<span><b>${cap(userOf(d))}</b> works at this PC${call ? `<i>"${h(FAULT[call].say)}"</i>` : ''}</span><button class="btn" data-act="remote" data-id="${d.key}" title="Open a remote session to this PC">Remote in</button></div>` : ''}
      <pre class="cc-con">${h(out.join('\n'))}</pre></div>`;
  }
  function hudPanel() {
    const w = Wd, f = F || (F = facts());
    if (ui.tab === 'orders') {
      const st = steps(f), free = w.free ? `<p class="cc-note">${S.gl('info')} Free build is used on this site, so its work orders pay no XP. Start a new site to earn XP.</p>` : '';
      return free + orders().map((o, i) => {
        const done = w.done.includes(o.id);
        return `<div class="cc-order ${done ? 'done' : ''}" data-x="cc.o.${o.id}"><div class="cc-oh"><i>${done ? S.gl('check') : i + 1}</i><b>${o.t}</b><span>${o.xp} XP</span></div><p>${o.d}</p><ul>${st[o.id].map(s => `<li class="${done || s[1] ? 'ok' : ''}">${S.gl(done || s[1] ? 'boxon' : 'boxoff')}<span>${h(s[0])}</span></li>`).join('')}</ul></div>`;
      }).join('');
    }
    if (ui.tab === 'net') {
      const d = ui.dev != null && f.byKey.get(ui.dev), open = f.devs.filter(x => x.exposed).length, res = w.last, bad = res ? res.events.filter(e => !e.ok).length : 0;
      const calls = Object.keys(w.pcs).filter(k => fault(k) && f.byKey.get(+k));
      return `<div class="cc-sum" data-x="cc.net">${buildings().map(L => { const ds = f.desks.filter(x => x.lot === L), ok = ds.filter(x => working(x) && !fault(x.key)).length; return `<div><b>${h(w.lots[L].name)}</b><span>${ds.length ? ok + ' of ' + ds.length + ' desks can work' : 'no desks yet'}</span><i class="${!ds.length ? '' : ok === ds.length ? 'ok' : ok ? 'mid' : 'no'}"></i></div>`; }).join('')}</div>
        ${open ? `<p class="cc-note warn">${S.gl('warn')} ${open} device${open > 1 ? 's' : ''} can be reached from the Internet without passing a firewall.</p>` : ''}
        <div class="cc-acts"><button class="cc-run" data-act="day" data-x="cc.sim">${S.gl('play')}<span>Run a day</span></button><button class="cc-run alt" data-act="call" data-x="cc.call">${S.gl('phone')}<span>Take a call</span></button></div>
        ${res ? `<div class="cc-last" data-act="last" data-x="cc.sim"><b>Day ${res.day}: ${res.uptime}% uptime</b><span>${bad ? bad + ' incident' + (bad > 1 ? 's' : '') + ' hurt. Click for the report.' : 'No incident got through. Click for the report.'}</span></div>` : ''}
        ${calls.map(k => { const x = f.byKey.get(+k); return `<button class="cc-call ${ui.dev === +k ? 'on' : ''}" data-act="pc" data-id="${k}" data-x="cc.call">${S.gl('phone')}<span><b>${cap(userOf(x))} · ${x.name}</b>${h(FAULT[fault(k)].say)}</span></button>`; }).join('')}
        ${d ? devCard(f, d) : `<p class="cc-hint" data-x="cc.probe">${S.gl('signal')}<span>Pick the <b>network tester</b> (key 2) and click a desk, a switch, the router or a server. You see what it reaches and which way its traffic goes. On a desk you can also <b>remote in</b> to the PC.</span></p>`}`;
    }
    const free = w.mode === 'free';
    return (free ? `<p class="cc-note">${S.gl('info')} Free build: every block is unlimited. Pick one from the bar under the picture.</p>`
      : `<div class="cc-shop" data-x="cc.supply"><b>Supplier</b><span>${PACK} of one material for £${PRICE}</span><div>${Object.keys(MATS).map(m => `<button data-act="buy" data-id="${m}" ${w.cash < PRICE ? 'disabled' : ''} title="Buy ${PACK} ${MATS[m][0]} for £${PRICE}"><i style="background:${MATS[m][1]}"></i>${MATS[m][0]}</button>`).join('')}</div></div>`) + BUILD.map(id => {
      const m = B[id].make, ok = canMake(id);
      return `<div class="cc-rec ${ok ? '' : 'short'}" data-x="cc.b.${id}"><img src="${icon(id)}" alt=""><div><b>${B[id].n}</b><span>${Object.keys(m[1]).map(k => `<em class="${free || w.mats[k] >= m[1][k] ? '' : 'lack'}"><i style="background:${MATS[k][1]}"></i>${m[1][k]} ${MATS[k][0]}</em>`).join('')}</span></div><button class="btn" data-act="craft" data-id="${id}" ${ok ? '' : 'disabled'} title="${ok ? 'Make ' + m[0] : 'Not enough materials'}">Make ${m[0] > 1 ? m[0] : ''}</button></div>`;
    }).join('');
  }
  function hud() {
    if (!root0 || !cv) return;
    const $ = s => root0.querySelector(s), w = Wd;
    $('.cc-hot').innerHTML = hudHot();
    $('.cc-mats').innerHTML = hudMats();
    $('.cc-cash').innerHTML = `<span><b>${w.mode === 'free' ? '∞' : '£' + w.cash}</b>budget</span><span><b>${w.day}</b>day${w.day === 1 ? '' : 's'} run</span><span><b>${w.best}%</b>best uptime</span><span><b>${w.solved}</b>call${w.solved === 1 ? '' : 's'} closed</span>`;
    $('.cc-panel').innerHTML = hudPanel();
    root0.querySelectorAll('[data-act=mode]').forEach(b => b.classList.toggle('on', b.dataset.id === w.mode));
    root0.querySelectorAll('[data-act=tab]').forEach(b => b.classList.toggle('on', b.dataset.id === ui.tab));
    $('[data-act=xray]').classList.toggle('on', ui.xray);
    $('.cc-count').textContent = tpl().n + ' · ' + w.done.length + ' of ' + orders().length + ' work orders';
  }
  function showTip() {
    if (!root0) return;
    const el = root0.querySelector('.cc-tip'); if (!el) return;
    const warn = Date.now() - ui.flash < 1900;
    if (!warn) ui.tip = tipFor();
    el.textContent = ui.tip; el.classList.toggle('show', !!ui.tip); el.classList.toggle('warn', warn);
  }

  function help() {
    S.modal({
      title: 'How to play CorporateCraft', theme: 'fluent', width: 600,
      body: `<div class="cc-help">
        <p>Craft a company: its offices, the network that makes them work, and the support its people need.</p>
        <ol>
          <li><b>Break.</b> With the hammer, click the crates, scrap and old electronics the last tenant left. Each gives materials.</li>
          <li><b>Make.</b> Open <b>Workbench</b> and turn materials into walls, desks, switches, routers and more. The supplier sells materials for the money a working day earns.</li>
          <li><b>Build.</b> Pick a block from the bar and click where it should go. Cable is laid on floor tiles: it connects every device it passes under or beside. A switch, router or firewall also connects to whatever stands right next to it.</li>
          <li><b>Simulate.</b> With the <b>network tester</b>, click any device to see what it reaches. <b>Run a day</b> sends the traffic through your network and throws incidents at it.</li>
          <li><b>Support.</b> Users call with PC problems. Test their desk, press <b>Remote in</b>, find the fault at the command prompt, fix it and type <b>logoff</b>.</li>
        </ol>
        <p><b>Work orders</b> say what the site needs and pay XP. <b>New site</b> offers other templates, among them a finished campus to take apart.</p>
        <table>
          <tr><th>Left click</th><td>Use what is selected: place, break or test</td></tr>
          <tr><th>Right click</th><td>Break or pick up, whatever is selected</td></tr>
          <tr><th>1 – 9, 0</th><td>Choose from the bar (Shift + wheel steps through it)</td></tr>
          <tr><th>Mouse wheel</th><td>Zoom. Move the map with the arrow keys, W A S D, or by dragging with the wheel pressed</td></tr>
          <tr><th>Q and E</th><td>Turn the view a quarter</td></tr>
          <tr><th>X</th><td>Cable view: see through the furniture, and what is on the network</td></tr>
        </table>
        <p class="muted">Point at anything and the Coach explains what it is for in a real company.</p></div>`,
      buttons: [{ label: 'Start building', primary: true }]
    });
  }
  // "New site": choose the template to start from.
  function chooser() {
    const m = S.modal({
      title: 'Start a new site', theme: 'fluent', width: 640,
      body: `<div class="cc-tpls" data-x="cc.new"><p>Choose what to start from. <b>The site you have now is replaced.</b> Work orders pay their XP once, whichever site you finish them on.</p>
        ${Object.keys(TPL).map(id => `<button class="cc-tpl ${id === Wd.tpl ? 'cur' : ''}" data-tpl="${id}" data-x="cc.tpl.${id}"><b>${TPL[id].n}</b><em>${TPL[id].lvl}</em><span>${TPL[id].d}</span></button>`).join('')}</div>`,
      buttons: [{ label: 'Cancel' }]
    });
    m.body.addEventListener('click', e => { const b = e.target.closest('[data-tpl]'); if (!b) return; m.close(); start(b.dataset.tpl); });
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
          <span class="cc-zoom" data-x="cc.zoom"><button class="cc-tb" data-act="zout" title="Zoom out (-)">&minus;</button><button class="cc-tb" data-act="zfit" title="Show the whole site (F)">Fit</button><button class="cc-tb" data-act="zin" title="Zoom in (+)">+</button></span>
          <span class="grow"></span>
          <span class="cc-count" data-x="cc.orders"></span>
          <button class="cc-tb go" data-act="day" data-x="cc.sim" title="Simulate a working day">${S.gl('play')}<span>Run a day</span></button>
          <button class="cc-tb" data-act="help" data-x="cc.help" title="How to play">${S.gl('info')}</button>
          <button class="cc-tb" data-act="new" data-x="cc.new">${S.gl('cube')}<span>New site</span></button>
        </div>
        <div class="cc-main">
          <div class="cc-stage"><canvas class="cc-canvas"></canvas><div class="cc-tip"></div><div class="cc-hot" data-x="cc.hotbar"></div></div>
          <aside class="cc-side">
            <div class="cc-cash" data-x="cc.cash"></div>
            <div class="cc-mats" data-x="cc.mats"></div>
            <div class="cc-tabs"><button data-act="tab" data-id="orders" data-x="cc.orders">Work orders</button><button data-act="tab" data-id="bench" data-x="cc.bench">Workbench</button><button data-act="tab" data-id="net" data-x="cc.net">Network</button></div>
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
      else if (a === 'buy') buy(id);
      else if (a === 'tab') { ui.tab = id; hud(); }
      else if (a === 'rotl') rotate(-1);
      else if (a === 'rotr') rotate(1);
      else if (a === 'xray') { ui.xray = !ui.xray; hud(); draw(); }
      else if (a === 'zin') zoomAt(V.w / 2, V.h / 2, 1.4);
      else if (a === 'zout') zoomAt(V.w / 2, V.h / 2, 1 / 1.4);
      else if (a === 'zfit') zoomAt(V.w / 2, V.h / 2, 0);
      else if (a === 'day') runDay();
      else if (a === 'call') newCall();
      else if (a === 'pc') probe(+id);
      else if (a === 'remote') remote(+id);
      else if (a === 'last' && w.last) S.modal({ title: 'Day ' + w.last.day + ' on site', theme: 'fluent', width: 560, body: reportHtml(w.last), buttons: [{ label: 'Close', primary: true }] });
      else if (a === 'help') help();
      else if (a === 'new') chooser();
      else if (a === 'mode' && id !== w.mode) {
        if (id === 'free' && !w.free) return S.confirm('Free build', 'In free build every block is unlimited and nothing has to be made first.<br><br>Work orders on <b>this site</b> stop paying XP once you switch. Your building is kept.<br><br>Switch to free build?', () => { w.mode = 'free'; w.free = true; changed(); }, 'fluent');
        w.mode = id; changed();
      }
    });

    // The mouse on the picture.
    const where = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const same = (a, b) => !a && !b || a && b && a.x === b.x && a.y === b.y && a.z === b.z && a.face === b.face && !!a.ground === !!b.ground;
    cv.addEventListener('mousemove', e => {
      if (drag) { pan(e.clientX - drag[0], e.clientY - drag[1]); drag = [e.clientX, e.clientY]; return; }
      const m = where(e), now = pick(m[0], m[1]);
      if (same(now, hover)) return;
      hover = now; draw(); showTip();
      // pause on something and the Coach explains it
      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(() => { if (!hover) return; const t = T(hover.x, hover.y), id = hover.ground ? (Wd.cable[t] ? MEDIUM[Wd.cable[t]] : Wd.floor[t] ? 'carpet' : '') : at(hover.x, hover.y, hover.z); S.explain(id ? 'cc.b.' + id : 'cc.canvas'); }, 550);
    });
    cv.addEventListener('mouseleave', () => { clearTimeout(hoverTimer); hover = null; drag = null; draw(); showTip(); });
    cv.addEventListener('mousedown', e => {
      if (e.button === 1) { drag = [e.clientX, e.clientY]; e.preventDefault(); return; }
      const m = where(e); hover = pick(m[0], m[1]);
      if (e.button === 2) breakAt(); else if (e.button === 0) useAt();
      if (!cv) return;
      const again = where(e); hover = pick(again[0], again[1]); draw(); showTip();
    });
    cv.addEventListener('wheel', e => {
      e.preventDefault();
      if (e.shiftKey) { const i = SLOTS.indexOf(Wd.sel); return select(SLOTS[(i + (e.deltaY > 0 ? 1 : -1) + SLOTS.length) % SLOTS.length]); }
      const m = where(e); zoomAt(m[0], m[1], e.deltaY > 0 ? 1 / 1.2 : 1.2);
    }, { passive: false });

    // Keep the picture sharp when the window is resized.
    if (window.ResizeObserver) { obs = new ResizeObserver(() => { layout(); draw(); }); obs.observe(cv.parentNode); }
    layout(); hud(); draw();
    if (!Wd.seen) { Wd.seen = true; save(); setTimeout(help, 250); }
  }
  function stop() { if (obs) obs.disconnect(); obs = null; if (raf) cancelAnimationFrame(raf); raf = 0; clearTimeout(hoverTimer); if (anim) { ui.xray = anim.xray; anim = null; } root0 = cv = ctx = null; hover = null; drag = null; floats = []; }
  window.addEventListener('mouseup', () => { drag = null; });

  // The keyboard works while the game is the window in front and no dialog is open.
  document.addEventListener('keydown', e => {
    if (S.view !== APP || !cv || !cv.isConnected || e.ctrlKey || e.altKey || e.metaKey) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || document.querySelector('.modal-wrap')) return;
    const k = e.key.toLowerCase(), n = k.length === 1 ? KEYS.indexOf(k) : -1, step = 70;
    if (n >= 0 && SLOTS[n]) select(SLOTS[n]);
    else if (k === 'q') rotate(-1);
    else if (k === 'e') rotate(1);
    else if (k === 'x') { ui.xray = !ui.xray; hud(); draw(); }
    else if (k === '+' || k === '=') zoomAt(V.w / 2, V.h / 2, 1.4);
    else if (k === '-') zoomAt(V.w / 2, V.h / 2, 1 / 1.4);
    else if (k === 'f') zoomAt(V.w / 2, V.h / 2, 0);
    else if (k === 'arrowleft' || k === 'a') pan(step, 0);
    else if (k === 'arrowright' || k === 'd') pan(-step, 0);
    else if (k === 'arrowup' || k === 'w') pan(0, step);
    else if (k === 'arrowdown' || k === 's') pan(0, -step);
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
  // For the developer checks: the lists, a way to look at the world, and where a tile is on screen.
  // point(x, y) = the middle of a floor tile; point(x, y, z) = the middle of the top of that block.
  S.craft = {
    B, MATS, TPL, FAULT, ORDERS: Object.keys(ORD).map(id => ORD[id]), world: () => Wd, facts, shell, userOf, dayResult: () => dayResult(facts()),
    fresh: (id, seed) => { Wd = fresh(id, seed); F = null; hover = null; ui.dev = null; if (TPL[id].free) evaluate(true); if (root0) { V.zoom = 1; V.px = V.py = 0; layout(); changed(); } return Wd; },
    point: (x, y, z) => { const r = cv.getBoundingClientRect(), a = toView(Wd.rot, x, y), p = painter(ctx, V, 0, 0, 0, 1).P(a[0] + .5, a[1] + .5, z == null ? 0 : z + B[at(x, y, z)].tall); return [r.left + p[0], r.top + p[1]]; }
  };
})();
