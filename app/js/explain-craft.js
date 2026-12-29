// =============================================================================
// explain-craft.js — Coach explanations for CorporateCraft, the mini game (craft.js).
// The game is for fun, but every block of IT equipment in it is a real thing, so
// the Coach uses the game to explain what that thing does in a real office.
// =============================================================================
(function () {
  const sh = Sim.addX('Simulator'), cc = Sim.addX('CorporateCraft');

  sh('rail.craft', 'CorporateCraft',
    '<p>A mini game for your break: a small block-building game set in an empty office unit.</p><p>Break down what the last tenant left, make walls, desks and IT equipment from the materials, and build Brightwave a new branch office. Six work orders tell you what a working office needs.</p>',
    { real: 'Fitting out a new office is a real IT project: seats, cabling, a server room, Wi-Fi and power all have to be planned before anyone can work there.' });

  // ---- the window ----
  cc('cc.window', 'CorporateCraft',
    '<p>The game window. The picture on the left is the site, seen from one corner. The bar under it holds your hammer and everything you can build. On the right are your materials, the work orders and the workbench.</p><p>The game saves by itself and keeps your building when you close the window.</p>');
  cc('cc.canvas', 'The site',
    '<p>An empty unit of 18 by 18 floor tiles on a concrete slab. You can build up to six blocks high.</p><p>Move the mouse over the picture: a green outline shows where the selected block would go, a red one that it cannot go there, and the note in the top left corner says why.</p><p>Pause on a block and the Coach explains it.</p>');
  cc('cc.mode', 'Career and free build',
    '<p><b>Career</b> is the game as designed: you only have what you have broken down and made, and the work orders pay XP.</p><p><b>Free build</b> gives you every block without limit, for building whatever you like. Once free build has been used on a site, that site\'s work orders stop paying XP. Start a new site to earn XP again.</p>');
  cc('cc.rotate', 'Turn the view',
    '<p>Turns the picture a quarter, so you can look at the site from each of its four corners. Use it when a wall hides what is behind it.</p><p>Keyboard: <b>Q</b> turns left and <b>E</b> turns right.</p>');
  cc('cc.xray', 'Cable view',
    '<p>Makes walls and furniture see-through and shows the network:</p><ul><li>Cable is <b>green</b> when it leads back to a switch and <b>red</b> when it leads nowhere.</li><li>Every desk, rack, printer and access point gets a green or red light: on the network, or not.</li><li>A dashed ring shows how far each working access point reaches.</li></ul><p>Keyboard: <b>X</b>.</p>',
    { real: 'Real cabling is hidden under floors and above ceilings too. That is why every cable is labelled at both ends and drawn on a floor plan: nobody can see where it goes.' });
  cc('cc.new', 'New site',
    '<p>Clears everything and gives you a different empty unit, with the leftovers in other places. The building you have now is lost, so the game asks first.</p><p>Each work order pays its XP once only, however many sites you build.</p>');
  cc('cc.help', 'How to play',
    '<p>Opens the short guide again: the three steps of the game and what the mouse and the keys do.</p>');
  cc('cc.hotbar', 'Your hammer and your blocks',
    '<p>What you can do with a click on the site. The first slot is the hammer. The others are the blocks you can build, each with the number you have.</p><p>Choose with a click, with the number keys or with the mouse wheel. A greyed-out block means you have none: make some at the workbench.</p>');
  cc('cc.break', 'Hammer',
    '<p>Breaks things and picks things up.</p><ul><li><b>Leftovers</b> (crates, scrap, old electronics…) take two or three hits and turn into materials.</li><li><b>Anything you built</b> comes off in one click and goes back into your bar, so nothing is wasted when you change your mind.</li><li>On a bare tile it lifts the carpet, or the cable under it.</li></ul><p>A right click breaks too, whatever is selected.</p>');
  cc('cc.mats', 'Materials',
    '<p>What your blocks are made of. You get materials by breaking down the leftovers on the site, and you spend them at the workbench.</p>');
  cc('cc.m.steel', 'Steel', 'From scrap metal. Used for frames: racks, desk legs, cases and wall studs.');
  cc('cc.m.timber', 'Timber', 'From old crates. Used for partition walls, doors and desk tops.');
  cc('cc.m.glass', 'Glass', 'From the stacks of glass panes. Used for glass walls and for the printer\'s scanner.');
  cc('cc.m.cable', 'Cable', 'From cable drums. One length of cable makes six tiles of network cable.',
    { real: 'Network cable is bought on drums or in boxes of 305 metres and cut to length on site.' });
  cc('cc.m.chips', 'Circuit boards', 'From old electronics. Everything with a power button needs them: switches, racks of servers, access points and printers.',
    { real: 'Old equipment really is a source of parts and metals. It must go to a licensed recycler, and anything that stored data is wiped or destroyed first.' });
  cc('cc.m.fabric', 'Fabric', 'From carpet rolls. One piece makes six carpet tiles.');
  cc('cc.orders', 'Work orders',
    '<p>The six jobs that turn an empty unit into a working office. The game checks each step by itself and ticks it off as soon as it is true, the way the simulator checks a ticket.</p><p>A finished order pays XP once, and the Coach explains what it was for in a real office.</p>',
    { real: 'A real office move is run from a list like this one, in this order: clear the space, then furniture and rooms, then cabling, then wireless. Cabling comes late because it depends on where the desks are.' });
  cc('cc.bench', 'Workbench',
    '<p>Turns materials into blocks. Each row shows what one batch costs; a material you are short of is shown in red.</p><p>Walls, carpet and cable come several to a batch. What you make goes into the bar under the picture.</p>');

  // ---- the work orders ----
  cc('cc.o.clear', 'Work order: clear the site',
    '<p>Break ten of the things the last tenant left behind. You need the materials anyway.</p>',
    { real: 'A strip-out is also a security job. Old PCs, printers and phones can still hold company data, so each is wiped or shredded and the recycler gives a certificate for it.' });
  cc('cc.o.desks', 'Work order: seat the team',
    '<p>Make and place six desks. Where you put them decides where the cable and the Wi-Fi have to reach later.</p>',
    { real: 'IT calls a desk a "seat". Each one needs a network outlet, power, a computer and a user account ready on the first day.' });
  cc('cc.o.room', 'Work order: build the server room',
    '<p>Put a server rack on the floor and close the space around it with walls or glass, with a door in it.</p><p>The room is closed when you cannot walk from the rack to the edge of the floor without passing a wall, glass or the door. Check the corners: a gap of one tile counts.</p>',
    { real: 'Physical access beats every password: anyone who can touch a server can remove its disks. Server rooms are locked, and who enters is logged.' });
  cc('cc.o.fit', 'Work order: fit out the server room',
    '<p>Inside the room: a network switch and a cooling unit. On a tile right beside the rack: a UPS.</p>',
    { real: 'Network, cooling and power are the three things a server room exists to provide. When one fails, the servers stop: unreachable, overheated or switched off.' });
  cc('cc.o.cable', 'Work order: run the cabling',
    '<p>Select <b>Network cable</b> and click floor tiles to lay it, from the switch to every desk. Cable goes under the floor, so it can pass under walls and furniture.</p><p>A desk is connected when live cable runs under it or beside it. Turn on <b>Cable view</b> to see which desks are still red.</p>',
    { real: 'Every outlet gets its own run back to the switch. One long line from desk to desk would mean that a single break takes down everybody behind it.' });
  cc('cc.o.wifi', 'Work order: cover the office with Wi-Fi',
    '<p>Make an access point, place it, and run cable to it from the switch. Every desk must be within six tiles of a working access point.</p><p>In <b>Cable view</b> a dashed ring shows the reach of each one.</p>',
    { real: 'Before a real installation somebody walks the floor with a measuring tool (a wireless site survey), because walls, glass and metal racks all weaken the signal.' });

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
    '<p>A seat for one person, with a computer on it. A desk counts as connected when live network cable runs under it or beside it.</p>',
    { real: 'Each desk has at least one numbered network outlet. The number on the outlet matches a number in the server room, so the right cable can be found from either end.' });
  cc('cc.b.cable', 'Network cable',
    '<p>Runs under the floor. Click a tile to lay it. It joins by itself to cable on the four tiles beside it.</p><p>Cable is only useful when it leads back to a <b>switch</b>. Furniture and walls can stand over it. Turn on <b>Cable view</b> to check your runs.</p>',
    { real: 'One run may be at most 90 metres. Longer than that and the signal is too weak, so large buildings have a small switch room on every floor.', warn: 'A cable that is not connected at the far end looks exactly like one that is. In a real office, "is it plugged in at both ends?" finds a surprising number of faults.' });
  cc('cc.b.switch', 'Network switch',
    '<p>The centre of the network: every cable ends in one of its ports. Cable that leads back to a switch is live, and so is anything standing right next to the switch.</p><p>The server room order wants it inside the room.</p>',
    { real: 'A switch passes each piece of data only to the port it is meant for. A 24- or 48-port switch serves one floor; the switches are then linked to each other and to the router that leads to the internet.' });
  cc('cc.b.rack', 'Server rack',
    '<p>A steel cabinet that holds the servers. It is the heart of the server room: the work orders look for the room around a rack that stands on the floor.</p>',
    { real: 'A full-height rack is 42 "units" tall and 19 inches wide inside, a standard since the 1920s. Servers, switches and the UPS all bolt into the same rails. Brightwave\'s servers (BW-DC01, BW-FS01…) would live in one of these.' });
  cc('cc.b.ups', 'UPS (uninterruptible power supply)',
    '<p>A battery between the wall socket and the servers. Place it on a tile right beside the rack.</p>',
    { real: 'A UPS covers the first minutes of a power cut. That is enough to ride out a flicker, and in a long cut it tells the servers to shut down cleanly before the battery is empty. A server that simply loses power can corrupt its disks.', warn: 'UPS batteries wear out in three to five years. A UPS that has never been tested often fails on the day it is needed.' });
  cc('cc.b.cool', 'Cooling unit',
    '<p>Removes the heat the servers produce. The server room order wants one inside the room.</p>',
    { real: 'Almost all the electricity a server uses leaves it as heat. Without cooling a closed room passes 40 degrees within the hour and the servers switch themselves off to protect their parts.' });
  cc('cc.b.ap', 'Wi-Fi access point',
    '<p>Gives wireless to everything within six tiles. It only works when network cable leads from it back to a switch.</p>',
    { real: 'An access point is a radio on the end of a cable. It usually gets its power through that same cable (Power over Ethernet), which is why it can hang on a ceiling with no socket nearby.', warn: 'Wi-Fi does not replace cabling. Every access point needs a cable, and too few of them means slow wireless for everyone.' });
  cc('cc.b.printer', 'Printer',
    '<p>An office printer. It is on the network when live cable runs under it or beside it.</p>',
    { real: 'Office printers are network devices with their own IP address. Staff do not connect to them directly: they print through a print server (BW-PRINT01 at Brightwave), which holds the queue and the drivers.' });
  cc('cc.b.plant', 'Office plant', 'Does nothing for the network. Does a lot for the office.');
})();
