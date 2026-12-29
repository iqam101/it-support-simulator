// =============================================================================
// glyphs.js — small one-colour line symbols, used instead of emoji so the whole
// simulator has one clean look.
//
//   In any HTML string:   <gl-i class=warn></gl-i>      (no quotes needed)
//   From code:            Sim.gl('warn')
//
// A symbol takes the colour and the size of the text around it, like a letter.
// A few carry a meaning and bring their own colour: warn, stop, ok and info.
// They are drawn with a CSS mask, so there are no image files (works offline).
// =============================================================================
(function () {
  const S = Sim;

  // Each symbol is drawn on a 24 x 24 grid with a 2 unit round line.
  const G = {
    // status
    warn: '<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5M12 17.2v.3"/>',
    stop: '<circle cx="12" cy="12" r="9"/><path d="M8.6 8.6l6.8 6.8M15.4 8.6l-6.8 6.8"/>',
    ok: '<circle cx="12" cy="12" r="9"/><path d="M7.8 12.4l2.9 2.9 5.5-6"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.5v.3"/>',
    ban: '<circle cx="12" cy="12" r="9"/><path d="M5.7 5.7l12.6 12.6"/>',
    check: '<path d="M4.5 12.5l5 5L19.5 7"/>',
    cross: '<path d="M6 6l12 12M18 6 6 18"/>',
    boxon: '<rect x="4" y="4" width="16" height="16" rx="2.5"/><path d="M8 12.3l2.8 2.8L16.2 9"/>',
    boxoff: '<rect x="4" y="4" width="16" height="16" rx="2.5"/>',
    // actions
    sync: '<path d="M20 12a8 8 0 01-14.3 4.9M4 12a8 8 0 0114.3-4.9"/><path d="M18.5 3v4.2h-4.2M5.5 21v-4.2h4.2"/>',
    reset: '<path d="M4 12a8 8 0 102.6-5.9"/><path d="M4 4.5V9h4.5"/>',
    up: '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/>',
    pin: '<path d="M9 3.5h6l-1 6 3.5 3.5h-11L10 9.5zM12 13v7.5"/>',
    trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10.5 11v5.5M13.5 11v5.5"/>',
    pen: '<path d="M4.5 19.5l1-4.5L16 4.5l3.5 3.5L9 18.5zM14 6.5l3.5 3.5"/>',
    play: '<path d="M7 4.5l12 7.5L7 19.5z"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    next: '<path d="M5 5l10 7-10 7zM19 5v14"/>',
    hammer: '<path d="M13.5 3.5l7 7-2.6 2.6-7-7zM12.6 8.4L4 17l3 3 8.6-8.6"/>',
    // people and security
    person: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c0-4 3.3-6.5 7.5-6.5s7.5 2.5 7.5 6.5"/>',
    badge: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2.2"/><path d="M5.8 16c.5-1.6 1.7-2.4 3.2-2.4s2.7.8 3.2 2.4M14.5 10h4M14.5 13.5h4"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8.5-8.5M16 7l2.5 2.5M13.5 9.5l2 2"/>',
    shield: '<path d="M12 3l7.5 3v5.5c0 4.6-3.1 8-7.5 9.5-4.4-1.5-7.5-4.9-7.5-9.5V6z"/>',
    // communication
    mail: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3.5 7l8.5 6.5L20.5 7"/>',
    inbox: '<path d="M4 13.5l2.5-8h11l2.5 8V19H4zM4 13.5h4.5l1 2.5h5l1-2.5H20"/>',
    phone: '<path d="M5 4h4l1.5 4.5-2.3 1.6a12 12 0 005.7 5.7l1.6-2.3L20 15v4a2 2 0 01-2 2A15 15 0 013 6a2 2 0 012-2z"/>',
    chat: '<path d="M4 5.5h16V16H10l-4.5 4v-4H4z"/>',
    bell: '<path d="M6 16.5V11a6 6 0 0112 0v5.5l1.5 2h-15zM10 20.5a2 2 0 004 0"/>',
    horn: '<path d="M4 10v4h3l8 4.5v-13L7 10zM18 9.5a4 4 0 010 5M8 14l1 5.5h2.5"/>',
    alarm: '<path d="M7 18v-5a5 5 0 0110 0v5M4.5 18.5h15v2h-15zM12 3v2M4.8 6.3l1.5 1.5M19.2 6.3l-1.5 1.5"/>',
    // training
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    star: '<path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-3-5.4 3 1.1-6-4.5-4.2 6.1-.8z"/>',
    spark: '<path d="M10 3.5l1.7 5 5 1.7-5 1.7-1.7 5-1.7-5-5-1.7 5-1.7zM18 14.5l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9z"/>',
    bulb: '<path d="M9 17.5h6M10 20.5h4M8.5 14.5a6 6 0 117 0c-.6.6-1 1.5-1 3h-5c0-1.5-.4-2.4-1-3z"/>',
    cap: '<path d="M2.5 9.5 12 5l9.5 4.5L12 14zM6.5 12v4.5c1.6 1.6 3.4 2.3 5.5 2.3s3.9-.7 5.5-2.3V12M21.5 9.5V15"/>',
    ticket: '<path d="M3.5 8a2 2 0 012-2h13a2 2 0 012 2v2a2 2 0 000 4v2a2 2 0 01-2 2h-13a2 2 0 01-2-2v-2a2 2 0 000-4zM14.5 6.5v11"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
    flag: '<path d="M6 21V4M6 4.5h11l-2.5 4 2.5 4H6"/>',
    cube: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/>',
    // things
    laptop: '<rect x="5" y="5" width="14" height="10" rx="1.5"/><path d="M2.5 18.5h19"/>',
    desktop: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M9 20h6M12 16v4"/>',
    server: '<rect x="4" y="3.5" width="16" height="7" rx="1.5"/><rect x="4" y="13.5" width="16" height="7" rx="1.5"/><path d="M7.5 7h.2M7.5 17h.2M11 7h5.5M11 17h5.5"/>',
    building: '<rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M9 7.5h.2M14.8 7.5h.2M9 11.5h.2M14.8 11.5h.2M10 21v-4.5h4V21"/>',
    doc: '<path d="M7 3.5h8l4 4V20a.5.5 0 01-.5.5h-11A.5.5 0 017 20zM15 3.5v4h4M10 12h6M10 15.5h6"/>',
    clip: '<rect x="5.5" y="5" width="13" height="16" rx="2"/><path d="M9.5 5V3.5h5V5M9 11h6M9 15h6"/>',
    folder: '<path d="M3.5 6.5A1.5 1.5 0 015 5h4.5l2 2.5H19a1.5 1.5 0 011.5 1.5v9A1.5 1.5 0 0119 19.5H5A1.5 1.5 0 013.5 18z"/>',
    'case': '<rect x="3.5" y="7.5" width="17" height="12" rx="2"/><path d="M9 7.5V5h6v2.5M3.5 13h17"/>',
    kbd: '<rect x="2.5" y="6.5" width="19" height="11" rx="2"/><path d="M6 10h.2M9.9 10h.2M13.9 10h.2M17.8 10h.2M7 14h10"/>',
    card: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h3.5"/>',
    mobile: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 17.5h2"/>',
    door: '<path d="M6.5 21V4.5a1 1 0 011-1h9a1 1 0 011 1V21M3.5 21h17M14 12.4v.3"/>',
    gear: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="6.5"/><path d="M12 2.8v2.7M12 18.5v2.7M2.8 12h2.7M18.5 12h2.7M5.5 5.5l1.9 1.9M16.6 16.6l1.9 1.9M5.5 18.5l1.9-1.9M16.6 7.4l1.9-1.9"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.5l3.5 2"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/>',
    place: '<path d="M12 21.5s-6.5-6.2-6.5-11a6.5 6.5 0 0113 0c0 4.8-6.5 11-6.5 11z"/><circle cx="12" cy="10.3" r="2.3"/>',
    signal: '<path d="M5 19.5v-3M10 19.5v-7M15 19.5v-11M20 19.5v-15"/>',
    chart: '<path d="M4 4v16h16M7.5 15.5l4-5 3 2.5 4.5-6.5"/>',
    vol: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15.5 9a4.5 4.5 0 010 6M18 6.5a8 8 0 010 11"/>',
    vollo: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15.5 9a4.5 4.5 0 010 6"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0013 0M12 18v3"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
    sunlo: '<circle cx="12" cy="12" r="4"/><path d="M12 4v1.5M12 18.5V20M4 12h1.5M18.5 12H20"/>'
  };
  // The four that mean something keep one colour wherever they appear.
  const TINT = { warn: '#c27c0e', stop: '#c4314b', ok: '#107c41', info: '#0f6cbd', ban: '#c4314b' };

  const url = body => 'url("data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + body + '</svg>') + '")';
  const css = ['gl-i{display:inline-block;width:1.15em;height:1.15em;vertical-align:-.22em;flex:none;background-color:currentColor;-webkit-mask:var(--g) center/contain no-repeat;mask:var(--g) center/contain no-repeat}']
    .concat(Object.keys(G).map(n => `gl-i.${n}{--g:${url(G[n])}${TINT[n] ? ';color:' + TINT[n] : ''}}`));
  if (typeof document !== 'undefined') {
    const st = document.createElement('style');
    st.id = 'glyphs';
    st.textContent = css.join('\n');
    document.head.appendChild(st);
  }

  S.GLYPHS = Object.keys(G);
  S.gl = name => `<gl-i class=${G[name] ? name : 'info'}></gl-i>`;

  // Text that was not written for this version can still carry emoji: an answer from
  // the AI coach, or a Coach log entry saved by an older version. plain() removes them.
  const EMOJI = /(?:\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}])(?:\uFE0F|\u200D|\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}])*\s?/gu;
  S.plain = text => String(text == null ? '' : text).replace(EMOJI, m => /^[©®™↗↔↕]/.test(m) ? m : '');
})();
