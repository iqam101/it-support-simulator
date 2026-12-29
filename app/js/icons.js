// =============================================================================
// icons.js — small drawn icons, so the tools look like the real ones instead of
// using emoji. All icons are inline SVG (no image files, works offline).
//
//   Sim.ic('user')            16px colour icon in the classic Windows style
//   Sim.ic(['user','off'])    layers: a user with the "disabled" arrow on top
//   Sim.ic('warn', 32)        the big message-box icons
//   Sim.fi('person')          thin line icon in the Microsoft 365 web style
// =============================================================================
(function () {
  const S = Sim;
  const svg = (body, size, vb) => `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 ${vb} ${vb}" aria-hidden="true">${body}</svg>`;

  const folder = '<path d="M1 3.5c0-.6.4-1 1-1h4l1.4 1.6H14c.6 0 1 .4 1 1V13c0 .6-.4 1-1 1H2c-.6 0-1-.4-1-1z" fill="#f4c64f" stroke="#b98a1c" stroke-width=".6"/><path d="M1.4 6h13.2" stroke="#fbe6a6" stroke-width="1"/>';
  const user = '<circle cx="8" cy="4.6" r="3" fill="#f0c9a4" stroke="#a9744a" stroke-width=".6"/><path d="M2.3 15c0-3.6 2.3-5.6 5.7-5.6s5.7 2 5.7 5.6z" fill="#3f7fd0" stroke="#27589a" stroke-width=".6"/>';
  const group = '<circle cx="10.8" cy="4.2" r="2.4" fill="#f0c9a4" stroke="#a9744a" stroke-width=".5"/><path d="M6.6 13.2c0-3 1.7-4.5 4.3-4.5s4.3 1.5 4.3 4.5z" fill="#3f7fd0" stroke="#27589a" stroke-width=".5"/><circle cx="5.4" cy="5.6" r="2.4" fill="#f0c9a4" stroke="#a9744a" stroke-width=".5"/><path d="M.9 14.8c0-3 1.8-4.6 4.5-4.6s4.5 1.6 4.5 4.6z" fill="#5a9a4a" stroke="#3b6e30" stroke-width=".5"/>';
  const star = '<path d="M12.2.6l.9 2 2.2.2-1.7 1.4.6 2.1-2-1.2-2 1.2.6-2.1L9.1 2.8l2.2-.2z" fill="#ffd21f" stroke="#b58900" stroke-width=".4"/>';
  const ou = folder + '<rect x="8" y="7.6" width="6.4" height="5.6" rx=".6" fill="#3f7fd0" stroke="#27589a" stroke-width=".5"/><path d="M9.3 9.4h3.8M9.3 11.2h3.8" stroke="#fff" stroke-width=".8"/>';

  // 16x16 colour icons
  const C = {
    user, group, folder, ou,
    computer: '<rect x="1.5" y="2" width="13" height="9" rx="1" fill="#dfe6ee" stroke="#5f6b7a" stroke-width=".7"/><rect x="3" y="3.4" width="10" height="6.2" fill="#2f86d6"/><path d="M6 11h4l.6 2.4H5.4z" fill="#8d99a8"/><rect x="4" y="13.4" width="8" height="1.1" fill="#5f6b7a"/>',
    domain: '<path d="M8 5.4v2.4M3.5 10V7.8h9V10" fill="none" stroke="#27589a" stroke-width=".9"/><rect x="5.5" y="1" width="5" height="4.4" fill="#6fa8e6" stroke="#27589a" stroke-width=".6"/><rect x="1" y="10" width="5" height="4.4" fill="#6fa8e6" stroke="#27589a" stroke-width=".6"/><rect x="10" y="10" width="5" height="4.4" fill="#6fa8e6" stroke="#27589a" stroke-width=".6"/>',
    aduc: '<rect x="1.5" y="1.5" width="13" height="13" rx="1.2" fill="#f7f3df" stroke="#8a7a3d" stroke-width=".7"/><circle cx="8" cy="6" r="2.3" fill="#f0c9a4" stroke="#a9744a" stroke-width=".5"/><path d="M3.8 13.4c0-2.6 1.7-4 4.2-4s4.2 1.4 4.2 4z" fill="#3f7fd0" stroke="#27589a" stroke-width=".5"/>',
    // overlays
    off: '<circle cx="12" cy="12" r="3.6" fill="#fff" stroke="#444" stroke-width=".7"/><path d="M12 9.9v3.5M10.5 12l1.5 1.7 1.5-1.7" fill="none" stroke="#222" stroke-width="1"/>',
    lock: '<rect x="9" y="11" width="6" height="4.4" rx=".6" fill="#e0a526" stroke="#8a6410" stroke-width=".5"/><path d="M10.4 11V9.8a1.6 1.6 0 013.2 0V11" fill="none" stroke="#8a6410" stroke-width=".9"/>',
    star,
    plus: '<path d="M12.5 9.5v5M10 12h5" stroke="#1d8a3a" stroke-width="1.8" stroke-linecap="round"/>',
    // toolbar
    back: '<circle cx="8" cy="8" r="6.6" fill="#3f8fd6" stroke="#1f5f9e" stroke-width=".6"/><path d="M9.6 4.8 6.2 8l3.4 3.2" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    fwd: '<circle cx="8" cy="8" r="6.6" fill="#3f8fd6" stroke="#1f5f9e" stroke-width=".6"/><path d="M6.4 4.8 9.8 8l-3.4 3.2" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    up: folder + '<path d="M11 13.4V8.6M8.8 10.6 11 8.2l2.2 2.4" fill="none" stroke="#1d8a3a" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    del: '<path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="#d92c2c" stroke-width="2.4" stroke-linecap="round"/>',
    props: '<rect x="2.5" y="1.5" width="11" height="13" rx="1" fill="#fff" stroke="#5f6b7a" stroke-width=".8"/><path d="M4.6 5h6.8M4.6 7.6h6.8M4.6 10.2h4.2" stroke="#3f7fd0" stroke-width="1"/>',
    refresh: '<path d="M13 8a5 5 0 11-1.6-3.7" fill="none" stroke="#1d8a3a" stroke-width="1.8" stroke-linecap="round"/><path d="M13.8 1.8v3.6h-3.6z" fill="#1d8a3a"/>',
    help: '<circle cx="8" cy="8" r="6.6" fill="#3f8fd6" stroke="#1f5f9e" stroke-width=".6"/><text x="8" y="11.6" text-anchor="middle" font-size="10" font-weight="700" fill="#fff" font-family="Segoe UI,Arial">?</text>',
    find: '<circle cx="6.6" cy="6.6" r="4.2" fill="#dff0ff" stroke="#3f6f9e" stroke-width="1.3"/><path d="M9.8 9.8l4.4 4.4" stroke="#6b4a1e" stroke-width="2.2" stroke-linecap="round"/>',
    filter: '<path d="M2 3h12l-4.6 5.4V13l-2.8 1.4V8.4z" fill="#f4c64f" stroke="#b98a1c" stroke-width=".7" stroke-linejoin="round"/>',
    exportlist: '<rect x="2" y="2" width="9" height="12" rx="1" fill="#fff" stroke="#5f6b7a" stroke-width=".8"/><path d="M7.5 8H14M11.6 5.6 14 8l-2.4 2.4" fill="none" stroke="#1d8a3a" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
    key: '<circle cx="5" cy="11" r="3.2" fill="#f4c64f" stroke="#8a6410" stroke-width=".7"/><path d="M7.4 8.6 14 2M11.4 4.6l2 2M9.6 6.4l1.5 1.5" fill="none" stroke="#8a6410" stroke-width="1.5" stroke-linecap="round"/>',
    ps: '<rect x="1" y="2.5" width="14" height="11" rx="1.4" fill="#012456"/><path d="M4 5.6 7.4 8 4 10.4" fill="none" stroke="#fff" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M8.4 10.8h3.4" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/>',
    // 32x32 message-box icons (drawn on a 32 grid)
    info: '<circle cx="16" cy="16" r="14" fill="#1a73d9"/><rect x="14.3" y="13.5" width="3.4" height="10" rx="1" fill="#fff"/><circle cx="16" cy="9.2" r="2.1" fill="#fff"/>',
    warn: '<path d="M16 2.5 30.5 28.5H1.5z" fill="#fcd116" stroke="#b58900" stroke-width="1.2" stroke-linejoin="round"/><rect x="14.4" y="11" width="3.2" height="9.5" rx="1" fill="#222"/><circle cx="16" cy="24" r="1.9" fill="#222"/>',
    error: '<circle cx="16" cy="16" r="14" fill="#e03131"/><path d="M10.5 10.5l11 11M21.5 10.5l-11 11" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/>',
    question: '<circle cx="16" cy="16" r="14" fill="#1a73d9"/><text x="16" y="23" text-anchor="middle" font-size="20" font-weight="700" fill="#fff" font-family="Segoe UI,Arial">?</text>'
  };
  const BIG = ['info', 'warn', 'error', 'question'];

  S.ic = function (names, size) {
    const list = Array.isArray(names) ? names : [names];
    return svg(list.map(n => C[n] || '').join(''), size || 16, BIG.includes(list[0]) ? 32 : 16);
  };

  // 20x20 line icons, drawn with the current text colour
  const F = {
    home: '<path d="M3 9.5 10 3.5l7 6V17h-4.5v-4.5h-5V17H3z"/>',
    person: '<circle cx="10" cy="6.5" r="3.2"/><path d="M3.8 17c.4-3.4 2.8-5 6.2-5s5.8 1.6 6.2 5"/>',
    people: '<circle cx="7" cy="7" r="2.7"/><path d="M1.8 16.5c.3-3 2.3-4.4 5.2-4.4s4.9 1.4 5.2 4.4"/><circle cx="14" cy="6.2" r="2.2"/><path d="M13.6 11.2c2.6 0 4.2 1.3 4.6 3.8"/>',
    shield: '<path d="M10 2.5 16 5v4.6c0 3.8-2.4 6.6-6 7.9-3.6-1.3-6-4.1-6-7.9V5z"/>',
    card: '<rect x="2.5" y="4.5" width="15" height="11" rx="1.6"/><path d="M2.5 8.2h15M5.5 12.6h3.5"/>',
    heart: '<path d="M10 16.5C5.6 13.4 3 11 3 7.9 3 5.9 4.5 4.5 6.4 4.5c1.5 0 2.8.8 3.6 2.1.8-1.3 2.1-2.1 3.6-2.1C15.5 4.5 17 5.9 17 7.9c0 3.1-2.6 5.5-7 8.6z"/>',
    grid: '<rect x="3" y="3" width="5.5" height="5.5" rx="1"/><rect x="11.5" y="3" width="5.5" height="5.5" rx="1"/><rect x="3" y="11.5" width="5.5" height="5.5" rx="1"/><rect x="11.5" y="11.5" width="5.5" height="5.5" rx="1"/>',
    bell: '<path d="M5 14V9a5 5 0 0110 0v5l1.4 1.5H3.6z"/><path d="M8.3 17a1.8 1.8 0 003.4 0"/>',
    gear: '<circle cx="10" cy="10" r="2.6"/><path d="M10 2.8v2M10 15.2v2M2.8 10h2M15.2 10h2M4.9 4.9l1.4 1.4M13.7 13.7l1.4 1.4M4.9 15.1l1.4-1.4M13.7 6.3l1.4-1.4"/>',
    help: '<circle cx="10" cy="10" r="7.2"/><path d="M7.8 8a2.2 2.2 0 114 1.3c-.7.8-1.8 1.2-1.8 2.5"/><circle cx="10" cy="14.2" r=".5" fill="currentColor"/>',
    search: '<circle cx="8.6" cy="8.6" r="5"/><path d="M12.4 12.4 17 17"/>',
    add: '<path d="M10 4v12M4 10h12"/>',
    adduser: '<circle cx="8.5" cy="6.5" r="3.2"/><path d="M2.5 17c.4-3.4 2.7-5 6-5 1 0 1.9.2 2.7.5"/><path d="M15 11.5v6M12 14.5h6"/>',
    refresh: '<path d="M16 10a6 6 0 11-1.9-4.4"/><path d="M16.3 3.2v3.6h-3.6"/>',
    key: '<circle cx="6.8" cy="13.2" r="3.3"/><path d="M9.2 10.8 16.5 3.5M13.5 6.5l2 2M11.5 8.5l1.6 1.6"/>',
    block: '<circle cx="10" cy="10" r="7"/><path d="M5 15 15 5"/>',
    trash: '<path d="M4 5.5h12M8 5.5V3.8h4v1.7M5.5 5.5l.7 11h7.6l.7-11M8.5 8.5v5M11.5 8.5v5"/>',
    filter: '<path d="M3 5h14M5.5 10h9M8 15h4"/>',
    more: '<circle cx="4.5" cy="10" r="1.1" fill="currentColor"/><circle cx="10" cy="10" r="1.1" fill="currentColor"/><circle cx="15.5" cy="10" r="1.1" fill="currentColor"/>',
    menu: '<path d="M3 5.5h14M3 10h14M3 14.5h14"/>',
    chev: '<path d="M5 8l5 5 5-5"/>',
    mail: '<rect x="2.5" y="4.5" width="15" height="11" rx="1.6"/><path d="M3 5.5l7 5.5 7-5.5"/>',
    close: '<path d="M5 5l10 10M15 5 5 15"/>',
    check: '<path d="M4 10.5l4 4 8-9"/>',
    info: '<circle cx="10" cy="10" r="7.2"/><path d="M10 9v5"/><circle cx="10" cy="6.4" r=".6" fill="currentColor"/>',
    warn: '<path d="M10 3 18 16.5H2z"/><path d="M10 8v4.2"/><circle cx="10" cy="14.3" r=".5" fill="currentColor"/>',
    error: '<circle cx="10" cy="10" r="7.2"/><path d="M7.2 7.2l5.6 5.6M12.8 7.2l-5.6 5.6"/>',
    success: '<circle cx="10" cy="10" r="7.2"/><path d="M6.6 10.3l2.4 2.4 4.6-5"/>',
    sync: '<path d="M4 8a6 6 0 0110.5-2.5M16 12A6 6 0 015.5 14.5"/><path d="M14.8 2.6v3.2h-3.2M5.2 17.4v-3.2h3.2"/>',
    cloud: '<path d="M6 15.5a3.5 3.5 0 01-.4-7 4.6 4.6 0 018.9 1.1 3 3 0 01-.5 5.9z"/>',
    waffle: [4, 10, 16].map(y => [4, 10, 16].map(x => `<circle cx="${x}" cy="${y}" r="1.3" fill="currentColor" stroke="none"/>`).join('')).join(''),
    lock: '<rect x="4.5" y="9" width="11" height="8" rx="1.5"/><path d="M7 9V6.5a3 3 0 016 0V9"/>',
    device: '<rect x="4" y="4.5" width="12" height="8" rx="1"/><path d="M2 15.5h16"/>',
    signout: '<path d="M8 3.5H4.5v13H8M12.5 6.5 16 10l-3.5 3.5M16 10H8"/>',
    phone: '<rect x="6" y="2.5" width="8" height="15" rx="1.6"/><path d="M9 14.8h2"/>',
    back: '<path d="M11.5 4.5 6 10l5.5 5.5"/>',
    fwd: '<path d="M8.5 4.5 14 10l-5.5 5.5"/>',
    ticket: '<path d="M3 6.5h14v2.2a1.4 1.4 0 000 2.6v2.2H3v-2.2a1.4 1.4 0 000-2.6z"/><path d="M12 7v6" stroke-dasharray="1.5 1.5"/>',
    book: '<path d="M4 4.5h5.2c.5 0 .8.4.8.8V16c-.3-.6-.8-.9-1.4-.9H4zM16 4.5h-5.2c-.5 0-.8.4-.8.8V16c.3-.6.8-.9 1.4-.9H16z"/>',
    star: '<path d="M10 3l2.1 4.4 4.8.6-3.5 3.3.9 4.7L10 13.7 5.7 16l.9-4.7L3.1 8l4.8-.6z"/>',
    wifi: '<path d="M2.8 8.3a10.4 10.4 0 0114.4 0M5.3 10.9a6.8 6.8 0 019.4 0M7.8 13.4a3.2 3.2 0 014.4 0"/><circle cx="10" cy="15.8" r=".7" fill="currentColor"/>',
    volume: '<path d="M3.5 8v4H6l3.5 3V5L6 8z"/><path d="M12.3 7.6a3.4 3.4 0 010 4.8M14.4 5.6a6.3 6.3 0 010 8.8"/>',
    globe: '<circle cx="10" cy="10" r="7.2"/><path d="M2.8 10h14.4M10 2.8c2.6 2.4 2.6 12 0 14.4M10 2.8c-2.6 2.4-2.6 12 0 14.4"/>',
    onedrive: '<path d="M6.2 15.5a3.3 3.3 0 01-.5-6.6 4.4 4.4 0 018.3-.6 3.4 3.4 0 011 6.7z"/><path d="M7.4 9.6l5.9 3.6"/>'
  };
  F.power = '<path d="M10 3v7"/><path d="M6 5.6a6 6 0 108 0"/>';
  // more line icons, used by Outlook, Teams, Quick Assist, Settings, File Explorer and Task Manager
  Object.assign(F, {
    reply: '<path d="M8.5 5 3.5 10l5 5M3.5 10H11c3.5 0 5.5 2 5.5 5.5"/>',
    replyall: '<path d="M7 5 2 10l5 5M11.5 5l-5 5 5 5M6.5 10H13c3 0 4.5 2 4.5 5"/>',
    forward: '<path d="M11.5 5l5 5-5 5M16.5 10H9c-3.5 0-5.5 2-5.5 5.5"/>',
    archive: '<rect x="2.5" y="4" width="15" height="4" rx="1"/><path d="M4 8v7.5h12V8M8 11.5h4"/>',
    flag: '<path d="M5 17V3.5M5 4h9.5l-2 3.5 2 3.5H5"/>',
    attach: '<path d="M14.5 9.5 9 15a3 3 0 01-4.2-4.2l6.3-6.3a2 2 0 012.8 2.8L7.8 13.4"/>',
    calendar: '<rect x="3" y="4.5" width="14" height="12" rx="1.6"/><path d="M3 8.5h14M7 3v3M13 3v3"/>',
    chat: '<path d="M3.5 5.5a2 2 0 012-2h9a2 2 0 012 2V12a2 2 0 01-2 2H9l-4 3v-3a2 2 0 01-1.5-2z"/>',
    call: '<path d="M5 3.5h2.6l1.2 3.6-1.7 1.3a9 9 0 004.5 4.5l1.3-1.7 3.6 1.2V15a1.5 1.5 0 01-1.6 1.5C8.6 16 4 11.4 3.5 5.1A1.5 1.5 0 015 3.5z"/>',
    video: '<rect x="2.5" y="5.5" width="10.5" height="9" rx="1.6"/><path d="M13 9l4.5-2.5v7L13 11"/>',
    send: '<path d="M3 3.5 17.5 10 3 16.5l2-6.5zM5 10h7"/>',
    screen: '<rect x="2.5" y="4" width="15" height="10" rx="1.4"/><path d="M7 17h6M10 11.5V7M8 8.8l2-2 2 2"/>',
    pause: '<path d="M7 4.5v11M13 4.5v11"/>',
    pointer: '<path d="M5 3.5l10 5.5-4.2 1.3-1.3 4.2z"/>',
    pen: '<path d="M4 16l1-3.8 8.5-8.5a1.5 1.5 0 012.2 2.2l-8.500 8.500zM12 5.200l2.400 2.400"/>',
    folder: '<path d="M2.5 5.5a1 1 0 011-1h4l1.5 1.800h7.500a1 1 0 011 1V15a1 1 0 01-1 1h-13a1 1 0 01-1-1z"/>',
    printer: '<path d="M6 7V3.5h8V7M6 14H4a1 1 0 01-1-1V8a1 1 0 011-1h12a1 1 0 011 1v5a1 1 0 01-1 1h-2"/><rect x="6" y="11.5" width="8" height="5"/>',
    clock: '<circle cx="10" cy="10" r="7.2"/><path d="M10 6v4.200l2.800 1.700"/>',
    apps: '<rect x="3" y="3" width="5.5" height="5.5" rx="1"/><rect x="3" y="11.5" width="5.5" height="5.5" rx="1"/><rect x="11.5" y="11.5" width="5.5" height="5.5" rx="1"/><path d="M14.200 3v5.500M11.500 5.800H17"/>',
    cpu: '<rect x="5.5" y="5.5" width="9" height="9" rx="1"/><path d="M8 3v2.500M12 3v2.500M8 14.500V17M12 14.500V17M3 8h2.500M3 12h2.500M14.500 8H17M14.500 12H17"/>',
    play: '<path d="M6.5 4.5v11l9-5.500z"/>',
    stop: '<rect x="5.5" y="5.5" width="9" height="9" rx="1"/>',
    up: '<path d="M10 16V4.500M5.500 9 10 4.500 14.500 9"/>',
    bluetooth: '<path d="M6 6.5l8 7-4 3.500V3l4 3.500-8 7"/>',
    eye: '<path d="M2.5 10S5.500 4.500 10 4.500 17.500 10 17.500 10 14.500 15.500 10 15.500 2.500 10 2.500 10z"/><circle cx="10" cy="10" r="2.300"/>',
    copy: '<rect x="6.5" y="6.5" width="10" height="10" rx="1.400"/><path d="M4.500 13.500h-1v-10h10v1"/>',
    drive: '<rect x="2.5" y="6" width="15" height="8" rx="1.400"/><circle cx="14.500" cy="10" r=".8" fill="currentColor"/><path d="M5 10h5"/>',
    net: '<rect x="7" y="2.5" width="6" height="4.500" rx=".8"/><rect x="2" y="13" width="6" height="4.500" rx=".8"/><rect x="12" y="13" width="6" height="4.500" rx=".8"/><path d="M10 7v3M5 13v-3h10v3"/>',
    pin: '<path d="M8 3.5h4l-.700 5 2.700 2.500H6l2.700-2.500zM10 11v6"/>',
    smile: '<circle cx="10" cy="10" r="7.2"/><path d="M7 11.800c.800 1.200 1.800 1.700 3 1.700s2.200-.500 3-1.700"/><circle cx="7.600" cy="8" r=".6" fill="currentColor"/><circle cx="12.400" cy="8" r=".6" fill="currentColor"/>',
    download: '<path d="M10 3.5v9M6 9l4 4 4-4M4 16.500h12"/>',
    file: '<path d="M5.5 3h6l3.500 3.500V17h-9.500zM11.500 3v3.500H15"/>',
    like: '<path d="M7 9l3-5.500c1.200 0 2 .900 1.800 2.200L11.300 8H15a1.500 1.500 0 011.500 1.800l-1 5A1.500 1.500 0 0114 16H7zM7 9H4v7h3"/>'
  });

  // 32x32 program icons for the desktop, the Start menu and the taskbar
  const A = {
    welcome: '<rect x="3" y="3" width="26" height="26" rx="6" fill="#16213a"/><path d="M16 7.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L16 20.9l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z" fill="#f5b83d"/>',
    desk: '<path d="M3 9h26v4.6a2.6 2.6 0 000 4.8V23H3v-4.6a2.6 2.6 0 000-4.8z" fill="#f2a93b" stroke="#a86a10" stroke-width="1"/><path d="M21 10v12" stroke="#a86a10" stroke-width="1.2" stroke-dasharray="2 2"/><path d="M7.5 14h9M7.5 18h6" stroke="#fff" stroke-width="1.7" stroke-linecap="round"/>',
    m365: '<rect x="3" y="3" width="26" height="26" rx="6" fill="#1b6ec2"/><path d="M11 21.5a4 4 0 01-.5-8 5.4 5.4 0 0110.4 1.3 3.5 3.5 0 01-.6 6.7z" fill="#fff"/>',
    kb: '<path d="M5 6h9.5c.9 0 1.5.6 1.5 1.5V27c-.5-1-1.4-1.6-2.6-1.6H5z" fill="#2e9d57" stroke="#1b6b39" stroke-width="1"/><path d="M27 6h-9.5c-.9 0-1.5.6-1.5 1.5V27c.5-1 1.4-1.6 2.6-1.6H27z" fill="#43b96f" stroke="#1b6b39" stroke-width="1"/><path d="M8 11h5M8 15h5M19 11h5M19 15h5" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/>',
    notes: '<rect x="6" y="5" width="20" height="24" rx="2" fill="#fff" stroke="#5f6b7a" stroke-width="1"/><rect x="6" y="5" width="20" height="5.5" rx="2" fill="#4aa3e8"/><path d="M10 15h12M10 19h12M10 23h8" stroke="#8d99a8" stroke-width="1.4" stroke-linecap="round"/><path d="M11 3v5M16 3v5M21 3v5" stroke="#5f6b7a" stroke-width="1.6" stroke-linecap="round"/>',
    bin: '<path d="M8 10h16l-1.6 18H9.6z" fill="#dfeaf6" stroke="#6f86a3" stroke-width="1"/><rect x="6" y="6.5" width="20" height="3.5" rx="1" fill="#c3d4e8" stroke="#6f86a3" stroke-width="1"/><path d="M13 14v10M16 14v10M19 14v10" stroke="#6f86a3" stroke-width="1.2" stroke-linecap="round"/>',
    start: '<path fill="#1a8cf0" d="M3 3h12v12H3zM17 3h12v12H17zM3 17h12v12H3zM17 17h12v12H17z"/>',
    // everyday first-line tools
    outlook: '<rect x="3" y="3" width="26" height="26" rx="6" fill="#0f6cbd"/><rect x="13" y="9" width="13" height="14" rx="1.5" fill="#dcecfb"/><path d="M13.5 10.5l6 4.6 6-4.6" stroke="#0f6cbd" fill="none" stroke-width="1.3"/><rect x="5" y="10" width="12" height="12" rx="2" fill="#0a4f8f"/><ellipse cx="11" cy="16" rx="3" ry="3.6" fill="none" stroke="#fff" stroke-width="1.8"/>',
    teams: '<rect x="3" y="3" width="26" height="26" rx="6" fill="#5b5fc7"/><circle cx="22.5" cy="10.5" r="2.6" fill="#d9daf7"/><rect x="18" y="14" width="9" height="8" rx="2.5" fill="#b9baf0"/><rect x="6" y="9" width="13" height="14" rx="2" fill="#3d3e9e"/><path d="M9 12.5h7M12.5 12.5v8" stroke="#fff" stroke-width="2" stroke-linecap="round"/>',
    qa: '<rect x="3" y="3" width="26" height="26" rx="6" fill="#0078d4"/><rect x="6.5" y="8.5" width="12" height="9" rx="1" fill="#fff"/><rect x="13.5" y="14.5" width="12" height="9" rx="1" fill="#cfe6fb" stroke="#0078d4" stroke-width="1"/><path d="M16.5 19h6M20.5 17l2 2-2 2" stroke="#0078d4" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    // tools that look at one PC
    taskmgr: '<rect x="3" y="5" width="26" height="22" rx="2.5" fill="#1f2a3d"/><path d="M6 21l4-5 3.5 3 4-8 3.5 6 3-3 2 2" fill="none" stroke="#4fd37a" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>',
    services: '<circle cx="12" cy="13" r="6" fill="none" stroke="#6b7a90" stroke-width="4" stroke-dasharray="3.1 1.6"/><circle cx="12" cy="13" r="4.6" fill="#9aa8bc"/><circle cx="12" cy="13" r="2" fill="#fff"/><circle cx="22" cy="21" r="4.4" fill="none" stroke="#3f7fd0" stroke-width="3.2" stroke-dasharray="2.4 1.2"/><circle cx="22" cy="21" r="3.4" fill="#6fa8e6"/><circle cx="22" cy="21" r="1.5" fill="#fff"/>',
    eventvwr: '<rect x="5" y="4" width="20" height="24" rx="2" fill="#fff" stroke="#5f6b7a"/><path d="M9 10h12M9 14h12M9 18h6" stroke="#3f7fd0" stroke-width="1.6" stroke-linecap="round"/><path d="M22 15l7 12H15z" fill="#fcd116" stroke="#b58900" stroke-width="1" stroke-linejoin="round"/><path d="M22 20v3.4" stroke="#222" stroke-width="1.6" stroke-linecap="round"/><circle cx="22" cy="25.2" r=".9" fill="#222"/>',
    devmgmt: '<rect x="4" y="5" width="24" height="16" rx="1.6" fill="#dfe6ee" stroke="#5f6b7a"/><rect x="6.5" y="7.5" width="19" height="11" fill="#2f86d6"/><path d="M12 21h8l1 4H11z" fill="#8d99a8"/><rect x="9" y="25" width="14" height="2" fill="#5f6b7a"/><rect x="12" y="9.5" width="8" height="7" rx="1" fill="#1d8a3a"/><path d="M14.5 9.5V8M17.5 9.5V8M14.5 18v-1.5M17.5 18v-1.5" stroke="#fff" stroke-width="1"/>',
    training: '<circle cx="16" cy="16" r="13" fill="#fff" stroke="#c9352b" stroke-width="2.4"/><circle cx="16" cy="16" r="8.2" fill="none" stroke="#c9352b" stroke-width="2.4"/><circle cx="16" cy="16" r="3.4" fill="#c9352b"/><path d="M16 16l10-10" stroke="#1f2a3d" stroke-width="2" stroke-linecap="round"/><path d="M26 6l-4.4.6M26 6l-.6 4.4" stroke="#1f2a3d" stroke-width="2" stroke-linecap="round"/>',
    cpl: '<rect x="3" y="5" width="26" height="22" rx="2.5" fill="#2f7fd6"/><rect x="3" y="5" width="26" height="5" rx="2.5" fill="#1b5fae"/><rect x="6" y="13" width="9" height="11" rx="1" fill="#eaf3fd"/><path d="M8 21v-3M10.5 21v-5M13 21v-2" stroke="#2f7fd6" stroke-width="1.5" stroke-linecap="round"/><circle cx="22" cy="16" r="3.3" fill="none" stroke="#ffd45c" stroke-width="2.2" stroke-dasharray="2.1 1.35"/><path d="M18 22.5h8" stroke="#eaf3fd" stroke-width="1.6" stroke-linecap="round"/><circle cx="23.5" cy="22.5" r="1.5" fill="#7fe08f"/>',
    settings: '<circle cx="16" cy="16" r="9" fill="none" stroke="#5b7fb5" stroke-width="6" stroke-dasharray="4.6 2.47"/><circle cx="16" cy="16" r="8" fill="#7fa3d6"/><circle cx="16" cy="16" r="3.4" fill="#fff"/>',
    explorer: '<path d="M3 8c0-1.1.9-2 2-2h7l3 3.4h12c1.1 0 2 .9 2 2V24c0 1.1-.9 2-2 2H5c-1.1 0-2-.9-2-2z" fill="#e9b53a" stroke="#b98a1c"/><path d="M3 13h26v11c0 1.1-.9 2-2 2H5c-1.1 0-2-.9-2-2z" fill="#fbd96b"/><rect x="11" y="17.5" width="10" height="2.4" rx="1.2" fill="#3f8fd6"/>',
    // cloud admin portals
    entra: '<rect x="3" y="3" width="26" height="26" rx="6" fill="#0b5cab"/><path d="M16 7l9 12-9 6-9-6z" fill="#7fd0ff"/><path d="M16 7l9 12-9-3.4z" fill="#fff"/><path d="M7 19l9 6v-9.4z" fill="#38a3e8"/>',
    exchange: '<rect x="3" y="3" width="26" height="26" rx="6" fill="#0e72c4"/><rect x="12" y="8" width="14" height="16" rx="1.5" fill="#9fd0f7"/><rect x="5" y="10" width="13" height="12" rx="2" fill="#0a4f8f"/><path d="M14.5 13h-5v6h5M9.5 16h4" stroke="#fff" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    intune: '<rect x="3" y="3" width="26" height="26" rx="6" fill="#1b4f9c"/><rect x="7" y="9" width="13" height="9" rx="1" fill="#fff"/><path d="M5.5 20.5h16" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/><rect x="19" y="12" width="7" height="12" rx="1.4" fill="#7fd0ff" stroke="#1b4f9c" stroke-width="1"/>',
    // server consoles (second line)
    gpmc: '<rect x="6" y="4" width="20" height="24" rx="2" fill="#fff7d6" stroke="#8a7a3d"/><path d="M10 10h12M10 14h12M10 18h6" stroke="#8a7a3d" stroke-width="1.5" stroke-linecap="round"/><circle cx="21.5" cy="22" r="5" fill="#1d8a3a"/><path d="M19 22l1.8 1.8 3.2-3.6" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    dns: '<rect x="4" y="6" width="16" height="6" rx="1" fill="#dfe6ee" stroke="#5f6b7a"/><rect x="4" y="14" width="16" height="6" rx="1" fill="#dfe6ee" stroke="#5f6b7a"/><circle cx="7.5" cy="9" r="1" fill="#1d8a3a"/><circle cx="7.5" cy="17" r="1" fill="#1d8a3a"/><circle cx="22" cy="21" r="7" fill="#6fa8e6" stroke="#27589a"/><path d="M15 21h14M22 14c3 3 3 11 0 14M22 14c-3 3-3 11 0 14" fill="none" stroke="#27589a" stroke-width="1"/>',
    dhcp: '<rect x="4" y="6" width="16" height="6" rx="1" fill="#dfe6ee" stroke="#5f6b7a"/><rect x="4" y="14" width="16" height="6" rx="1" fill="#dfe6ee" stroke="#5f6b7a"/><circle cx="7.5" cy="9" r="1" fill="#1d8a3a"/><circle cx="7.5" cy="17" r="1" fill="#1d8a3a"/><rect x="14" y="17" width="15" height="10" rx="2" fill="#f2a93b" stroke="#a86a10"/><text x="21.5" y="24.7" text-anchor="middle" font-size="7.5" font-weight="700" fill="#fff" font-family="Segoe UI,Arial">IP</text>',
    // Windows Server: Remote Desktop, Server Manager and the consoles on its Tools menu
    mstsc: '<rect x="3" y="5" width="20" height="14" rx="1.5" fill="#dfe6ee" stroke="#5f6b7a"/><rect x="5" y="7" width="16" height="10" fill="#2f86d6"/><rect x="11" y="13" width="18" height="12" rx="1.5" fill="#dfe6ee" stroke="#5f6b7a"/><rect x="13" y="15" width="14" height="8" fill="#0b5cab"/><path d="M16 19h7M20.5 16.8l2.5 2.2-2.5 2.2" stroke="#fff" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><rect x="16" y="26" width="8" height="1.8" fill="#5f6b7a"/>',
    srvmgr: '<rect x="4" y="3" width="17" height="26" rx="1.6" fill="#dfe6ee" stroke="#5f6b7a"/><path d="M7 8h11M7 12h11M7 16h11" stroke="#5f6b7a" stroke-width="1.4"/><circle cx="8.5" cy="24" r="1.5" fill="#1d8a3a"/><rect x="16" y="15" width="13" height="13" rx="1.5" fill="#c58a2a" stroke="#8a5d14"/><path d="M19 19h7M19 22h7M19 25h4" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/>',
    compmgmt: '<rect x="3" y="5" width="20" height="14" rx="1.5" fill="#dfe6ee" stroke="#5f6b7a"/><rect x="5" y="7" width="16" height="10" fill="#2f86d6"/><path d="M10 19h6l1 4H9z" fill="#8d99a8"/><circle cx="23" cy="21" r="5" fill="none" stroke="#6b7a90" stroke-width="3.4" stroke-dasharray="2.6 1.3"/><circle cx="23" cy="21" r="3.8" fill="#9aa8bc"/><circle cx="23" cy="21" r="1.6" fill="#fff"/>',
    diskmgmt: '<rect x="3" y="8" width="26" height="8" rx="2" fill="#c9d3df" stroke="#5f6b7a"/><circle cx="24.5" cy="12" r="1.3" fill="#1d8a3a"/><path d="M6 12h12" stroke="#5f6b7a" stroke-width="1.3"/><rect x="3" y="19" width="26" height="8" rx="1" fill="#fff" stroke="#5f6b7a"/><rect x="4.5" y="20.5" width="10" height="5" fill="#2f6fc0"/><rect x="15.5" y="20.5" width="7" height="5" fill="#6fa8e6"/><rect x="23.5" y="20.5" width="4" height="5" fill="#222"/>',
    fsrm: '<path d="M3 8c0-1.1.9-2 2-2h6l3 3h9c1.1 0 2 .9 2 2v10c0 1.1-.9 2-2 2H5c-1.1 0-2-.9-2-2z" fill="#e9b53a" stroke="#b98a1c"/><circle cx="22" cy="21" r="7" fill="#fff" stroke="#5f6b7a"/><path d="M22 21V14a7 7 0 016.6 9.3z" fill="#d13438"/><path d="M22 21l6.6 2.3A7 7 0 0115 21z" fill="#2f86d6"/>',
    wbadmin: '<rect x="4" y="6" width="18" height="6" rx="1" fill="#dfe6ee" stroke="#5f6b7a"/><rect x="4" y="14" width="18" height="6" rx="1" fill="#dfe6ee" stroke="#5f6b7a"/><circle cx="7.5" cy="9" r="1" fill="#1d8a3a"/><circle cx="7.5" cy="17" r="1" fill="#1d8a3a"/><circle cx="22" cy="21" r="7" fill="#1d8a3a"/><path d="M18.5 21a3.5 3.5 0 116 2.5M24.6 20.4v3.2h-3.2" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
    printmgmt: '<rect x="9" y="4" width="14" height="8" fill="#fff" stroke="#5f6b7a"/><rect x="4" y="11" width="24" height="11" rx="2" fill="#8d99a8" stroke="#5f6b7a"/><rect x="9" y="18" width="14" height="9" fill="#fff" stroke="#5f6b7a"/><path d="M11.5 21.5h9M11.5 24h6" stroke="#3f7fd0" stroke-width="1.3"/><circle cx="24.5" cy="14.5" r="1.2" fill="#7fe08f"/>',
    iis: '<circle cx="16" cy="16" r="12" fill="#6fa8e6" stroke="#27589a"/><path d="M4 16h24M16 4c5 5 5 19 0 24M16 4c-5 5-5 19 0 24M6.5 9.5h19M6.5 22.5h19" fill="none" stroke="#27589a" stroke-width="1.1"/><rect x="15" y="17" width="14" height="11" rx="1.5" fill="#1b4f9c"/><text x="22" y="25.5" text-anchor="middle" font-size="7" font-weight="700" fill="#fff" font-family="Segoe UI,Arial">IIS</text>',
    secpol: '<path d="M16 3l11 4v8c0 7-4.7 11.6-11 14C9.700 26.600 5 22 5 15V7z" fill="#2f86d6" stroke="#1b5fae"/><path d="M16 3v26c6.300-2.400 11-7 11-14V7z" fill="#6fa8e6"/><rect x="11" y="14" width="10" height="8" rx="1" fill="#fcd116" stroke="#8a6410"/><path d="M13 14v-2.500a3 3 0 016 0V14" fill="none" stroke="#8a6410" stroke-width="1.6"/>',
    wfas: '<path d="M3 8h26v18H3z" fill="#c9502b"/><path d="M3 14h26M3 20h26M10 8v6M22 8v6M16 14v6M7 20v6M25 20v6" stroke="#f6d8c9" stroke-width="1.3"/><circle cx="22" cy="21" r="7" fill="#6fa8e6" stroke="#27589a"/><path d="M15 21h14M22 14c3 3 3 11 0 14M22 14c-3 3-3 11 0 14" fill="none" stroke="#27589a" stroke-width="1"/>',
    lusrmgr: '<circle cx="11" cy="11" r="4.500" fill="#f2c9a0" stroke="#8a6410"/><path d="M3 26c0-5 3.600-8 8-8s8 3 8 8z" fill="#2f86d6" stroke="#1b5fae"/><circle cx="22" cy="13" r="3.800" fill="#f2c9a0" stroke="#8a6410"/><path d="M15.500 27c0-4.500 2.900-7 6.500-7s6.500 2.500 6.500 7z" fill="#1d8a3a" stroke="#156b2c"/>',
    certlm: '<rect x="4" y="5" width="24" height="17" rx="1.500" fill="#fff7d6" stroke="#8a7a3d"/><path d="M8 10h16M8 13.500h16M8 17h8" stroke="#8a7a3d" stroke-width="1.300" stroke-linecap="round"/><circle cx="22" cy="21" r="4.500" fill="#d13438" stroke="#8a1f22"/><path d="M19.500 24.500l-1 4.500 3.500-2 3.500 2-1-4.500" fill="#d13438" stroke="#8a1f22" stroke-linejoin="round"/>',
    taskschd: '<circle cx="15" cy="16" r="11.500" fill="#fff" stroke="#5f6b7a" stroke-width="1.800"/><path d="M15 9v7l4.500 3" stroke="#1b5fae" stroke-width="2" fill="none" stroke-linecap="round"/><rect x="18" y="19" width="11" height="10" rx="1.500" fill="#2f86d6"/><path d="M20.500 24l2 2 4-4" stroke="#fff" stroke-width="1.600" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    perfmon: '<rect x="3" y="5" width="26" height="22" rx="2" fill="#fff" stroke="#5f6b7a"/><path d="M6 23V9M6 23h20" stroke="#8d99a8" stroke-width="1"/><path d="M7 20l4-6 3.500 4 4-9 3.500 7 3-3" fill="none" stroke="#d13438" stroke-width="1.700" stroke-linejoin="round"/><path d="M7 17l4 2 4-3 4 2 6-5" fill="none" stroke="#1d8a3a" stroke-width="1.400" stroke-linejoin="round"/>',
    resmon: '<rect x="3" y="5" width="26" height="22" rx="2" fill="#1f2a3d"/><rect x="6" y="15" width="3.500" height="9" fill="#4fd37a"/><rect x="11" y="11" width="3.500" height="13" fill="#4fd37a"/><rect x="16" y="17" width="3.500" height="7" fill="#f2a93b"/><rect x="21" y="9" width="3.500" height="15" fill="#6fa8e6"/>',
    regedit: '<rect x="4" y="4" width="10" height="10" rx="1" fill="#6fa8e6" stroke="#27589a"/><rect x="16" y="4" width="10" height="10" rx="1" fill="#9fd0f7" stroke="#27589a"/><rect x="4" y="16" width="10" height="10" rx="1" fill="#9fd0f7" stroke="#27589a"/><rect x="18" y="18" width="10" height="10" rx="1" fill="#2f86d6" stroke="#1b5fae" transform="rotate(12 23 23)"/>',
    msconfig: '<rect x="3" y="5" width="22" height="16" rx="1.500" fill="#dfe6ee" stroke="#5f6b7a"/><rect x="5" y="7" width="18" height="12" fill="#2f86d6"/><path d="M10 21h8l1 4H9z" fill="#8d99a8"/><path d="M19 17l8 8" stroke="#5f6b7a" stroke-width="3" stroke-linecap="round"/><circle cx="18.500" cy="16.500" r="3.200" fill="none" stroke="#5f6b7a" stroke-width="2"/>',
    msinfo: '<rect x="3" y="5" width="22" height="16" rx="1.500" fill="#dfe6ee" stroke="#5f6b7a"/><rect x="5" y="7" width="18" height="12" fill="#2f86d6"/><path d="M10 21h8l1 4H9z" fill="#8d99a8"/><circle cx="23" cy="21" r="6.500" fill="#1a73d9" stroke="#fff"/><path d="M23 20v4.500" stroke="#fff" stroke-width="2" stroke-linecap="round"/><circle cx="23" cy="17.300" r="1.100" fill="#fff"/>',
    dssite: '<rect x="12" y="3" width="8" height="7" rx="1" fill="#dfe6ee" stroke="#5f6b7a"/><rect x="3" y="20" width="8" height="7" rx="1" fill="#dfe6ee" stroke="#5f6b7a"/><rect x="21" y="20" width="8" height="7" rx="1" fill="#dfe6ee" stroke="#5f6b7a"/><path d="M16 10v5M7 20v-5h18v5" fill="none" stroke="#1d8a3a" stroke-width="1.600"/><circle cx="16" cy="6.500" r="1.100" fill="#1d8a3a"/><circle cx="7" cy="23.500" r="1.100" fill="#1d8a3a"/><circle cx="25" cy="23.500" r="1.100" fill="#1d8a3a"/>',
    domain: '<path d="M16 3l10 9H6z" fill="#3c9a4b" stroke="#256b33"/><path d="M9 12h14l5 8H4z" fill="#4fb35f" stroke="#256b33"/><rect x="14" y="20" width="4" height="8" fill="#7a5a2e"/><path d="M22 23h7M26 20.500l3 2.500-3 2.500" stroke="#1b5fae" stroke-width="1.700" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    adac: '<rect x="3" y="4" width="26" height="24" rx="2" fill="#fff" stroke="#5f6b7a"/><rect x="3" y="4" width="26" height="5" rx="2" fill="#1b5fae"/><rect x="5" y="11" width="7" height="15" fill="#e6edf5"/><circle cx="20" cy="15" r="3" fill="#f2c9a0" stroke="#8a6410"/><path d="M14.500 25c0-3.600 2.400-5.500 5.500-5.500s5.500 1.900 5.500 5.500z" fill="#2f86d6"/>',
    // the mini game: a block seen from a corner, with lit office windows
    craft: '<path d="M16 2.500l12 6.500-12 6.500L4 9z" fill="#8fbdf5"/><path d="M4 9l12 6.500V29L4 22.500z" fill="#2f6fc0"/><path d="M28 9l-12 6.500V29l12-6.500z" fill="#1b4f9c"/><path d="M7 13.800l2.600 1.400v2.800L7 16.600zM11 16l2.600 1.400v2.800L11 18.800zM7 18.800l2.600 1.400V23L7 21.600zM11 21l2.600 1.400v2.800L11 23.800z" fill="#cfe3fb"/><path d="M18.400 17.400L21 16v2.800l-2.600 1.400zM22.400 15.200L25 13.800v2.800l-2.600 1.400zM18.400 22.400L21 21v2.800l-2.600 1.400z" fill="#ffd45c"/><path d="M22.400 20.200L25 18.800v2.800l-2.600 1.400z" fill="#5f8fd0"/>',
    adsi: '<rect x="4" y="4" width="18" height="24" rx="1.500" fill="#fff" stroke="#5f6b7a"/><path d="M7 9h12M7 13h12M7 17h8" stroke="#8d99a8" stroke-width="1.300"/><path d="M17 26l1.200-4.200L26.500 13.500l3 3-8.300 8.300z" fill="#fcd116" stroke="#8a6410" stroke-linejoin="round"/>'
  };
  // S.app('kb', 24) — "ad" and "term" reuse the small console icons, which scale up cleanly
  S.app = (name, size) => A[name] ? svg(A[name], size || 32, 32) : S.ic(name === 'ad' ? 'aduc' : 'ps', size || 32);

  S.fi = (name, size) => svg(`<g fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${F[name] || ''}</g>`, size || 18, 20);
})();
