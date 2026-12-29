// =============================================================================
// explain-craft.js — Coach explanations for CorporateCraft, the mini game (craft.js).
// The game is for fun, but every block of IT equipment in it is a real thing, so
// the Coach uses the game to explain what that thing does in a real company.
// =============================================================================
(function () {
  const sh = Sim.addX('Simulator'), cc = Sim.addX('CorporateCraft');

  sh('rail.craft', 'CorporateCraft',
    '<p>A mini game for your break: a block-building game in which you craft a company and its network.</p><p>Break down what the last tenant left, make walls, desks and network equipment, cable the offices, link the buildings with fibre and connect the company to the Internet. Then simulate a working day, and connect to users\' PCs to fix what goes wrong.</p>',
    { real: 'Fitting out a new office is a real IT project: seats, cabling, a server room, Wi-Fi, the Internet line and power all have to be planned before anyone can work there.' });

  // ---- the window ----
  cc('cc.window', 'CorporateCraft',
    '<p>The game window. The picture on the left is the site, seen from one corner. The bar under it holds your hammer, the network tester and everything you can build. On the right are your budget and materials, the work orders, the workbench and the network.</p><p>The game saves by itself and keeps your building when you close the window.</p>');
  cc('cc.canvas', 'The site',
    '<p>The ground you build on. <b>Grey floor</b> is inside a building: build anything there. <b>Grass</b> is the grounds between buildings: only fibre cable and plants go there. <b>Dark tarmac</b> is a public road: nothing may be built or dug there.</p><p>Move the mouse over the picture: a green outline shows where the selected block would go, a red one that it cannot go there, and the note in the top left corner says why.</p><p>Pause on a block and the Coach explains it.</p>');
  cc('cc.mode', 'Career and free build',
    '<p><b>Career</b> is the game as designed: you only have what you have broken down, made or bought, and the work orders pay XP.</p><p><b>Free build</b> gives you every block without limit, for building whatever you like. Once free build has been used on a site, that site\'s work orders stop paying XP. Start a new site to earn XP again.</p>');
  cc('cc.rotate', 'Turn the view',
    '<p>Turns the picture a quarter, so you can look at the site from each of its four corners. Use it when a wall hides what is behind it.</p><p>Keyboard: <b>Q</b> turns left and <b>E</b> turns right.</p>');
  cc('cc.zoom', 'Zoom',
    '<p>Makes the picture larger or smaller. <b>Fit</b> shows the whole site again.</p><p>The mouse wheel zooms at the spot you point at. When zoomed in, move the map with the arrow keys or W A S D, or drag it with the wheel pressed.</p><p>Keyboard: <b>+</b>, <b>−</b> and <b>F</b>.</p>');
  cc('cc.xray', 'Cable view',
    '<p>Makes walls and furniture see-through and shows the network:</p><ul><li>Cable is <b>green</b> when it leads to a switch and <b>red</b> when it leads nowhere.</li><li>Every device gets a light: <b>green</b> works, <b>amber</b> is on the network but cannot reach the Internet, <b>red</b> is not connected.</li><li>A dashed ring shows how far each working access point reaches.</li></ul><p>Keyboard: <b>X</b>.</p>',
    { real: 'Real cabling is hidden under floors and above ceilings too. That is why every cable is labelled at both ends and drawn on a floor plan: nobody can see where it goes.' });
  cc('cc.new', 'New site',
    '<p>Starts again from a template you choose: one empty unit, a business park with two buildings, a head office with a branch, or a finished campus to explore.</p><p>The site you have now is replaced. Each work order pays its XP once only, whichever site you finish it on.</p>');
  cc('cc.help', 'How to play',
    '<p>Opens the short guide again: the five steps of the game and what the mouse and the keys do.</p>');
  cc('cc.hotbar', 'Your tools and your blocks',
    '<p>What a click on the site does. The first slot is the hammer and the second the network tester. The others are the blocks you can build, each with the number you have.</p><p>Choose with a click, with the number keys, or with Shift and the mouse wheel. A greyed-out block means you have none: make some at the workbench.</p>');
  cc('cc.break', 'Hammer',
    '<p>Breaks things and picks things up.</p><ul><li><b>Leftovers</b> (crates, scrap, old electronics…) take two or three hits and turn into materials.</li><li><b>Anything you built</b> comes off in one click and goes back into your bar, so nothing is wasted when you change your mind.</li><li>On a bare tile it lifts the carpet, or the cable under it.</li></ul><p>A right click breaks too, whatever is selected.</p>');
  cc('cc.probe', 'Network tester',
    '<p>Click a desk, a switch, a router, a server or any other network device to test it. Dots travel along the way its traffic takes: <b>blue</b> to the Internet, <b>green</b> to the server.</p><p>The <b>Network</b> tab then shows the device: its name and address, what it reaches, and the answers to the commands a technician would type on it.</p>',
    { real: 'Technicians carry a tester for exactly this: plug it in where the user sits and see whether the outlet is live, which switch port it ends on and whether the Internet answers.', cmd: 'ping 10.10.0.151' });
  cc('cc.mats', 'Materials',
    '<p>What your blocks are made of. You get materials by breaking down the leftovers on the site, or from the supplier on the Workbench tab, and you spend them at the workbench.</p>');
  cc('cc.cash', 'Budget and score',
    '<p><b>Budget</b> is what you can spend at the supplier. You earn it by running working days (£6 for each hour a desk can work) and by closing support calls (£30 each).</p><p><b>Best uptime</b> is your best working day with every seat filled. <b>Calls closed</b> counts the users you have helped in a remote session.</p>');
  cc('cc.m.steel', 'Steel', 'From scrap metal. Used for frames: racks, desk legs, cases and wall studs.');
  cc('cc.m.timber', 'Timber', 'From old crates. Used for partition walls, doors and desk tops.');
  cc('cc.m.glass', 'Glass', 'From the stacks of glass panes. Used for glass walls, the printer\'s scanner and the strands inside fibre cable.');
  cc('cc.m.cable', 'Cable', 'From cable drums. One length of cable makes six tiles of network cable.',
    { real: 'Network cable is bought on drums or in boxes of 305 metres and cut to length on site.' });
  cc('cc.m.chips', 'Circuit boards', 'From old electronics. Everything with a power button needs them: switches, routers, firewalls, racks of servers, access points and printers.',
    { real: 'Old equipment really is a source of parts and metals. It must go to a licensed recycler, and anything that stored data is wiped or destroyed first.' });
  cc('cc.m.fabric', 'Fabric', 'From carpet rolls. One piece makes six carpet tiles.');
  cc('cc.orders', 'Work orders',
    '<p>The jobs that turn an empty site into a working company. The game checks each step by itself and ticks it off as soon as it is true, the way the simulator checks a ticket.</p><p>A finished order pays XP once, and the Coach explains what it was for in a real company. Each template has its own list.</p>',
    { real: 'A real office move is run from a list like this one, in this order: clear the space, then furniture and rooms, then cabling, then the links between buildings and to the Internet, then wireless.' });
  cc('cc.bench', 'Workbench',
    '<p>Turns materials into blocks. Each row shows what one batch costs; a material you are short of is shown in red.</p><p>Walls, carpet and cable come several to a batch. What you make goes into the bar under the picture.</p>');
  cc('cc.supply', 'Supplier',
    '<p>Sells materials when the site has run out of leftovers: four of one material for £40. The money comes from running working days and closing support calls.</p>',
    { real: 'IT equipment is bought against a budget that somebody has to approve. A good network design is also the one the company can pay for.' });

  // ---- the network and the simulation ----
  cc('cc.net', 'Network',
    '<p>How the company is doing. For each building: how many desks can work, which means they reach a switch, the Internet and a server, and nobody there is waiting on a support call.</p><p>From here you run a working day, take support calls, and see the device you picked with the network tester.</p>');
  cc('cc.dev', 'The tested device',
    '<p>What the network tester found: the device\'s name and address, and what it reaches. The dark box shows the commands a technician would type on it and their answers.</p><ul><li><code>ping internet</code>: does the Internet answer, and through which devices?</li><li><code>tracert</code>: every hop on the way to the server.</li><li><code>show neighbours</code> on a switch or router: what is plugged into it.</li></ul><p>When a test fails, the last line says where the way ends.</p>',
    { real: 'Addresses tell you where a device is. Here every building has its own range (10.10.0.x, 10.20.0.x…), which is how real sites are planned: one look at an address says which building it is in.', cmd: 'tracert 10.10.0.151' });
  cc('cc.sim', 'Run a day',
    '<p>Simulates eight working hours. Dots show the traffic of every desk, then incidents test your design: a power cut, an attack from the Internet, a cut fibre, a hot afternoon, a failed switch.</p><p>The report gives the <b>uptime</b>: the share of desk-hours in which people could work. Each incident says what saved you or what was missing. Nothing on the site is changed by an incident.</p><p>A day earns £6 for each desk-hour worked, and usually ends with a user calling about a PC problem.</p>',
    { real: 'Companies rehearse this on paper: "what happens if this switch dies?" for every device. Any device whose failure stops everybody is called a single point of failure, and the design is changed until none is left that the company cannot live with.' });
  cc('cc.call', 'Support calls',
    '<p>A user has a problem with their PC: a telephone mark appears over their desk and the call is listed on the Network tab. A desk with an open call does not count as working.</p><p>Click the call, then <b>Remote in</b> to open a session on that PC and fix it. <b>Take a call</b> brings in a new one whenever you want to practise.</p>',
    { real: 'This is first-line support: the user describes a symptom, never the cause. "The intranet will not open" can be the network, the server, DNS or the browser. Your first job is to find out which.' });
  cc('cc.rdp', 'Remote session',
    '<p>A command prompt on the user\'s PC, opened over the network. It only connects when the PC is cabled to a switch.</p><p>Work in this order: <b>look</b> (<code>ipconfig</code>, <code>ping</code>, <code>tasklist</code>, <code>sc query spooler</code>, <code>net use</code>, <code>dir c:\\</code>), then <b>fix</b>, then <b>check</b> that it worked, then type <code>logoff</code>. <code>help</code> lists every command this PC understands.</p><p>The answers depend on the network you built: a PC that cannot reach a server cannot find the intranet either.</p>',
    { real: 'Real tools for this are Remote Desktop, Quick Assist and PowerShell remoting (Enter-PSSession). The user can usually see what you do, so say what you are doing before you do it.', warn: 'Always log off. Closing the window leaves your administrator session signed in on the user\'s PC.', cmd: 'logoff' });

  // ---- the templates ----
  cc('cc.tpl.unit', 'Template: empty unit',
    '<p>The starter: one derelict office unit of 18 by 18 tiles with the Internet line in a corner. Seat six people, build and fit out a server room, cable the desks, add Wi-Fi and connect the office to the Internet through a router and a firewall.</p>');
  cc('cc.tpl.campus', 'Template: business park',
    '<p>Two buildings on one site: an office and a warehouse, with lawn between them. Each building gets its own switch. Fibre joins them to a core switch in the server room, and a second fibre run on a different path keeps the warehouse working when one is cut.</p>',
    { real: 'This is a campus network. Sites like factories, hospitals and universities are built exactly this way, only with more buildings.' });
  cc('cc.tpl.branch', 'Template: head office and branch',
    '<p>Two sites with a public road between them. You may not dig up the road, so no cable can join them. Each site gets its own Internet line, router and firewall, and the firewalls connect the sites with a tunnel through the Internet.</p>',
    { real: 'Almost every company with more than one location works like this. Laying your own cable across public ground needs permits and costs a fortune; an Internet line at each end costs a monthly fee.' });
  cc('cc.tpl.demo', 'Template: finished campus',
    '<p>A complete, working company to explore: nothing to break down, every block unlimited, no XP. Test the devices, run a day and take support calls. Then lift a piece of fibre or remove a UPS, run the day again and see what it costs.</p>',
    { real: 'Taking a working design apart is how network engineers learn: every device is there because of a failure somebody once had.' });

  // ---- the work orders ----
  cc('cc.o.clear', 'Work order: clear the site',
    '<p>Break ten of the things the last tenant left behind. You need the materials anyway.</p>',
    { real: 'A strip-out is also a security job. Old PCs, printers and phones can still hold company data, so each is wiped or shredded and the recycler gives a certificate for it.' });
  cc('cc.o.desks', 'Work order: seat the team',
    '<p>Make and place the desks the order asks for. On a site with several buildings, each building needs a few. Where you put them decides where the cable and the Wi-Fi have to reach later.</p>',
    { real: 'IT calls a desk a "seat". Each one needs a network outlet, power, a computer and a user account ready on the first day.' });
  cc('cc.o.room', 'Work order: build the server room',
    '<p>Put a server rack on the floor and close the space around it with walls or glass, with a door in it.</p><p>The room is closed when you cannot walk from the rack to the edge of the building without passing a wall, glass or the door. Check the corners: a gap of one tile counts.</p>',
    { real: 'Physical access beats every password: anyone who can touch a server can remove its disks. Server rooms are locked, and who enters is logged.' });
  cc('cc.o.fit', 'Work order: fit out the server room',
    '<p>Inside the room: a network switch or core switch, and a cooling unit. On a tile right beside the rack (corners count): a UPS.</p>',
    { real: 'Network, cooling and power are the three things a server room exists to provide. When one fails, the servers stop: unreachable, overheated or switched off.' });
  cc('cc.o.cable', 'Work order: run the cabling',
    '<p>Select <b>Network cable</b> and click floor tiles to lay it, from a switch to every desk. Cable goes under the floor, so it can pass under walls and furniture.</p><p>A desk is connected when cable that leads to a switch runs under it or beside it. Turn on <b>Cable view</b> to see which desks are still red.</p>',
    { real: 'Every outlet gets its own run back to the switch. One long line from desk to desk would mean that a single break takes down everybody behind it.' });
  cc('cc.o.wifi', 'Work order: cover the site with Wi-Fi',
    '<p>Make an access point, place it, and run cable to it from a switch. Every desk must be within six tiles of a working access point, so a second building needs its own.</p><p>In <b>Cable view</b> a dashed ring shows the reach of each one.</p>',
    { real: 'Before a real installation somebody walks the floor with a measuring tool (a wireless site survey), because walls, glass and metal racks all weaken the signal.' });
  cc('cc.o.campus', 'Work order: link the buildings',
    '<p>Put a <b>core switch</b> in the server room and a <b>switch</b> in the other building. Lay <b>fibre cable</b> across the grounds from one to the other: the fibre must pass under or beside a switch at each end.</p><p>The order is done when every desk on the site can reach a server. Test a desk in the far building with the network tester to see the way.</p>',
    { real: 'Copper network cable works up to about 100 metres and must not leave the building, because it conducts lightning and stray current between buildings. Fibre has neither problem.' });
  cc('cc.o.edge', 'Work order: connect to the Internet',
    '<p>The green cabinet is the provider\'s <b>Internet line</b>. Put a <b>router</b> beside it, or lay fibre from the cabinet to the router. Put a <b>firewall</b> beside the router, and connect your network to the firewall only.</p><p>If anything of yours touches the router directly, it can be reached from the Internet without passing the firewall, and the second step stays open. The Network tab warns you.</p>',
    { real: 'The usual order is: Internet line, router, firewall, core switch. Many small offices use one box that is router and firewall in one.', warn: 'A cable that goes around the firewall undoes the firewall. Check what is plugged into the router: it should be the provider\'s line and the firewall, nothing else.' });
  cc('cc.o.second', 'Work order: build a second route',
    '<p>Lay a second fibre run between the buildings that does not touch the first one: fibre on neighbouring tiles joins into a single run. Start and end it at a different switch, or at least on a different side.</p><p>The game then cuts each run in turn and checks that every desk still reaches a server.</p>',
    { real: 'Two cables in the same trench are cut by the same digger. Real second routes leave the building on another side and follow another path the whole way.' });
  cc('cc.o.vpn', 'Work order: join the branch through the Internet',
    '<p>Build the Internet connection at both sites: router on the Internet line, firewall behind it, the site\'s switch behind the firewall. When both sites are safely online, their firewalls build a tunnel, and the branch desks reach the server in the head office.</p><p>Test a branch desk: the way to the server goes out through one firewall and in through the other.</p>',
    { real: 'A site-to-site VPN. Everything in the tunnel is encrypted, so the Internet only sees two firewalls talking. It is as fast as the slower of the two Internet lines, which is the usual complaint from branch offices.' });
  cc('cc.o.support', 'Work order: help a user remotely',
    '<p>On the <b>Network</b> tab press <b>Take a call</b>. Click the call, press <b>Remote in</b>, and find out at the command prompt what is wrong. Fix it, check it, and type <code>logoff</code>.</p><p>Closing the window without logging off closes the call but does not finish this order.</p>',
    { real: 'Remote support is most of a service desk\'s work: it is faster than walking to the desk, and it works for a user in another building or at home.' });
  cc('cc.o.day', 'Work order: run the company for a day',
    '<p>Press <b>Run a day</b> and finish with at least 90% uptime while every seat of the site is filled. Read the report: every incident that hurt says what would have prevented it.</p><p>Open support calls cost uptime too, so close them first.</p>',
    { real: 'Uptime targets are written into contracts as service levels. 99.9% allows under nine hours of outage in a year, and reaching it is mostly a matter of removing single points of failure.' });

  // ---- what you find on site ----
  cc('cc.b.scrap', 'Scrap metal', 'Shelving and frames the last tenant left. Three hits with the hammer give 2 Steel. Scrap can be stacked, and other blocks can stand on it.');
  cc('cc.b.crate', 'Old crate', 'A wooden shipping crate. Two hits give 2 Timber.');
  cc('cc.b.panes', 'Glass panes', 'Sheets of glass from the old partitions, leaning in a rack. Two hits give 2 Glass.');
  cc('cc.b.spool', 'Cable drum', 'A drum of network cable. Two hits give 3 Cable, enough for 18 tiles of network cable.',
    { real: 'Most office cabling is "Cat 6": eight copper wires twisted in four pairs. The twist is what keeps electrical noise out of the signal.' });
  cc('cc.b.ewaste', 'Old electronics', 'A pile of old PCs and screens. Two hits give 2 Circuit boards.',
    { real: 'Never put old IT equipment in a skip. Disks are wiped or shredded, the asset register is updated, and the recycler confirms in writing what was destroyed.' });
  cc('cc.b.rolls', 'Carpet rolls', 'Leftover rolls of carpet. Two hits give 2 Fabric.');

  // ---- what you build ----
  cc('cc.b.wall', 'Partition wall',
    '<p>A solid wall, one block high. Walls stack, and other blocks can stand on them.</p><p>Walls are what makes a room: the server room has to be closed in on every side.</p>',
    { real: 'Office partitions are light frames, not brick. They stop people but not radio: Wi-Fi passes through them, a little weaker each time.' });
  cc('cc.b.glass', 'Glass wall',
    '<p>Closes a room like a wall does, but you can see through it.</p>',
    { real: 'Many server rooms have a glass front so the status lights can be seen from outside. Glass with a metal coating blocks Wi-Fi far more than a plain partition does.' });
  cc('cc.b.door', 'Door',
    '<p>The way into a room. A server room without a door does not count as finished: nobody could get in to work on the servers.</p>',
    { real: 'A server room door has a lock that records each entry: a key card or a code, so there is a list of who went in and when.' });
  cc('cc.b.carpet', 'Carpet tile',
    '<p>A floor finish. It is laid on a floor tile and furniture stands on top of it. Lift it again with the hammer on a bare tile.</p>',
    { real: 'Offices use carpet tiles and raised floors on purpose: a tile can be lifted to reach the cables underneath without tearing the whole floor up.' });
  cc('cc.b.desk', 'Desk',
    '<p>A seat for one person, with their PC on it. A desk is on the network when cable that leads to a switch runs under it or beside it, or when a switch stands right next to it.</p><p>Test it with the network tester to see what it reaches, who works there, and to open a remote session on the PC.</p>',
    { real: 'Each desk has at least one numbered network outlet. The number on the outlet matches a number in the server room, so the right cable can be found from either end.' });
  cc('cc.b.cable', 'Network cable',
    '<p>Copper cable under the floor, inside a building. Click a tile to lay it. It joins by itself to cable on the four tiles beside it, and it connects every device it passes under or beside.</p><p>Cable is only useful when it leads to a <b>switch</b>. Furniture and walls can stand over it. Turn on <b>Cable view</b> to check your runs.</p>',
    { real: 'One run may be at most 90 metres. Longer than that and the signal is too weak, so large buildings have a small switch room on every floor.', warn: 'A cable that is not connected at the far end looks exactly like one that is. In a real office, "is it plugged in at both ends?" finds a surprising number of faults.' });
  cc('cc.b.fibre', 'Fibre cable',
    '<p>Glass fibre, shown in turquoise. It is the only cable you may lay across the grounds, so it links buildings, and it brings the Internet line to your router.</p><p>Fibre connects the switches, routers and cabinets it passes under or beside. It does not join to copper cable on the next tile, and a tile holds only one kind.</p>',
    { real: 'Fibre carries data as light. It reaches many kilometres, is not disturbed by electrical machines, and does not conduct lightning from one building into the next. Desks are still cabled in copper, because copper also powers phones and access points.' });
  cc('cc.b.switch', 'Network switch',
    '<p>An <b>access switch</b>: the place where the cables of one area end. Cable that leads to a switch is live, and so is anything standing right next to the switch.</p><p>Give every building its own. Put a UPS beside it, or a power cut takes its desks off the network even though the PCs still run.</p>',
    { real: 'A switch passes each piece of data only to the port it is meant for. A 24- or 48-port switch serves one floor or one small building; its uplink goes to the core switch.' });
  cc('cc.b.core', 'Core switch',
    '<p>The big switch in the middle, in the server room. The fibre from every building ends here, and so do the servers and the firewall. It passes traffic exactly as a small switch does; the work orders want this one in the server room.</p>',
    { real: 'Networks are built in layers: access switches near the users, one or two fast core switches at the centre. When the core fails, every building is cut off from every other, which is why large sites have two.' });
  cc('cc.b.router', 'Router',
    '<p>Joins your network to the provider\'s. It is "up" when the Internet line stands right next to it or fibre leads to it from the green cabinet.</p><p>Connect only the firewall to its inside. Anything else you plug into the router can be reached from the Internet.</p>',
    { real: 'A switch moves data inside one network; a router moves it between networks. Your router knows two: yours and the provider\'s. Everything not meant for your own network is sent to it, which is why PCs call it the default gateway.', cmd: 'ping 203.0.113.1' });
  cc('cc.b.firewall', 'Firewall',
    '<p>The guard between the router and everything else. Traffic may only reach your network by passing through it. In this game it also builds the tunnel to the other site when both sites have one.</p><p>It works by position: put it next to the router, and connect your switch or core switch to the firewall, not to the router.</p>',
    { real: 'A firewall keeps a list of rules. The basic one: answers to what somebody inside asked for may come in, everything else from outside is dropped. It also logs what it blocks, which is often the first sign of an attack.' });
  cc('cc.b.isp', 'Internet line',
    '<p>The provider\'s street cabinet, where the Internet arrives on site. It cannot be moved or broken. It only talks to a <b>router</b>: stand the router beside it or lay fibre between them.</p>',
    { real: 'The point where the provider\'s responsibility ends and yours begins is called the demarcation point. Faults on one side are theirs to fix, faults on the other are yours, so the first question in an outage is which side it is on.' });
  cc('cc.b.rack', 'Server rack',
    '<p>A steel cabinet that holds the servers: the file shares, the intranet, the logon server. A desk "reaches a server" when the network leads from it to a rack, on site or through the tunnel from another site.</p><p>The work orders look for the server room around a rack that stands on the floor.</p>',
    { real: 'A full-height rack is 42 "units" tall and 19 inches wide inside, a standard since the 1920s. Servers, switches and the UPS all bolt into the same rails. Brightwave\'s servers (BW-DC01, BW-FS01…) would live in one of these.' });
  cc('cc.b.ups', 'UPS (uninterruptible power supply)',
    '<p>A battery between the wall socket and the equipment. It protects the rack, switches, routers and firewalls on the eight tiles around it, so one UPS can serve several devices that stand together.</p>',
    { real: 'A UPS covers the first minutes of a power cut. That is enough to ride out a flicker, and in a long cut it tells the servers to shut down cleanly before the battery is empty. A server that simply loses power can corrupt its disks.', warn: 'UPS batteries wear out in three to five years. A UPS that has never been tested often fails on the day it is needed.' });
  cc('cc.b.cool', 'Cooling unit',
    '<p>Removes the heat the servers produce. It cools every rack in the same closed server room, or one standing right beside it.</p>',
    { real: 'Almost all the electricity a server uses leaves it as heat. Without cooling a closed room passes 40 degrees within the hour and the servers switch themselves off to protect their parts.' });
  cc('cc.b.ap', 'Wi-Fi access point',
    '<p>Gives wireless to everything within six tiles. It only works when network cable leads from it to a switch.</p>',
    { real: 'An access point is a radio on the end of a cable. It usually gets its power through that same cable (Power over Ethernet), which is why it can hang on a ceiling with no socket nearby.', warn: 'Wi-Fi does not replace cabling. Every access point needs a cable, and too few of them means slow wireless for everyone.' });
  cc('cc.b.printer', 'Printer',
    '<p>An office printer. It is on the network when cable that leads to a switch runs under it or beside it.</p>',
    { real: 'Office printers are network devices with their own IP address. Staff do not connect to them directly: they print through a print server (BW-PRINT01 at Brightwave), which holds the queue and the drivers.' });
  cc('cc.b.plant', 'Office plant', 'Does nothing for the network. Does a lot for the office, and it is the one thing besides fibre that may go on the lawn.');
})();
