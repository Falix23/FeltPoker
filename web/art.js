/* All tabletop artwork is drawn locally, in units of the card or coin. */
(() => {
  'use strict';
  const paths = {
    s: 'M0-45C-10-26-40-14-40 10C-40 33-13 37-4 18Q-5 35-17 43H17Q5 35 4 18C13 37 40 33 40 10C40-14 10-26 0-45Z',
    c: 'M-10-7A20 20 0 1 1 10-7A21 21 0 1 1 4 18Q5 35 16 43H-16Q-5 35-4 18A21 21 0 1 1-10-7Z',
    h: 'M0 43C-7 27-41 7-41-17C-41-42-12-49 0-27C12-49 41-42 41-17C41 7 7 27 0 43Z',
    d: 'M0-46Q15-20 36 0Q15 20 0 46Q-15 20-36 0Q-15-20 0-46Z'
  };
  const pip = (suit, x, y, scale, invert=false) =>
    `<path fill="currentColor" transform="translate(${x} ${y}) scale(${scale}) rotate(${invert?180:0})" d="${paths[suit]}"/>`;
  const icons = {
    cards:'<rect x="9.5" y="4" width="11" height="16" rx="2" transform="rotate(11 15 12)"/><path d="M7.2 17.6l-2 .4-3-13 8-2 .4 1M15 9v6m-3-3h6"/>',
    history:'<path d="M3.2 10a9 9 0 1 1 1.5 7M3 4v6h5.8M12 6.8v5.4l3.7 2.1"/>',
    help:'<circle cx="12" cy="12" r="9.3"/><path d="M9 9a3.1 3.1 0 1 1 5.3 2.2C13 12.3 12 12.4 12 14m0 2.8v.1"/>',
    up:'<path d="m6 15 6-6 6 6"/>',
    down:'<path d="m6 9 6 6 6-6"/>',
    left:'<path d="m14 6-6 6 6 6"/>',
    right:'<path d="m10 6 6 6-6 6"/>',
    next:'<path d="M4 12h16m-6-6 6 6-6 6"/>',
    fast:'<path stroke="none" fill="currentColor" d="M2 5v14l10-7V5l10 7-10 7v-7z"/>',
    close:'<path d="M5 5l14 14M5 19 19 5"/>',
    plus:'<path d="M5 12h14M12 5v14"/>',
    minus:'<path d="M5 12h14"/>',
    people:'<circle cx="9" cy="8" r="3.5"/><path d="M2.8 19c0-6.8 12.4-6.8 12.4 0M15 5a3.2 3.2 0 0 1 0 6m2 3q4 .9 4 5"/>',
    trophy:'<path d="M6 4h12v5c0 9-12 9-12 0zM6 6H3q0 6 4 6m11-6h3q0 6-4 6m-5 4v4m-4 0h8"/>',
    check:'<path d="M4 12l5 5L20 6"/>'
  };
  function icon(name) {
    return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
  }
  function suit(s) {
    return `<svg viewBox="-48 -48 96 96" aria-hidden="true">${pip(s,0,0,1)}</svg>`;
  }
  const colors = {1:'#978875',5:'#2461af',20:'#d04736',100:'#14836c',500:'#75448e',gold:'#c18122'};
  function coin(value, label = false) {
    const gold = value === 'gold';
    const c = colors[value] || colors.gold;
    return `<svg class="coin" viewBox="-21 -21 42 44" aria-hidden="true">
      <circle cy="2" r="20.5" fill="#2b1c0e" opacity=".6"/>
      <circle r="20" fill="${c}" stroke="#371b0b" stroke-opacity=".32"/>
      <circle r="17.5" fill="none" stroke="${gold?'#ffe298':'#fff7db'}" stroke-width="4.6" stroke-dasharray="6.87 6.87"/>
      <circle r="13.8" fill="${gold?'#ffcf68':'#fff9e6'}" stroke="${gold?'#fff3bb':c}" stroke-width=".9"/>
      <circle r="12" fill="none" stroke="${c}" stroke-width=".7"/>
      ${label?`<text y=".5" font-family="Arial" font-size="${value>=100?11:14}" font-weight="800" text-anchor="middle" dy=".32em" fill="${c}">${value}</text>`:`<path fill="${c}" transform="scale(.19)" d="${paths.s}"/>`}
    </svg>`;
  }
  function pile() {
    return `<span class="pile" aria-hidden="true">${[[5,3,0],['gold',5,12],[20,2,24]].map(([val,count,left])=>
      Array.from({length:count},(_,i)=>`<span style="left:${left}em;bottom:${i*3.25}em">${coin(val)}</span>`).join('')).join('')}</span>`;
  }

  function court(rank, s) {
    const ink='#152c3a', yellow='#f4bc47', red='#c53333', blue='#326797', cream='#fff7db';
    const hair = rank === 'K' ? '#f1be57' : rank === 'Q' ? '#252f40' : '#b44a29';
    const head = rank === 'K'
      ? `<path fill="${yellow}" d="M33 26l-6-17 12 8 5-12 7 12 11-9-4 18z"/><path fill="${red}" d="M33 21h26v6H33z"/><path fill="${blue}" d="M42 20l3-4 3 4-3 4z"/>`
      : rank === 'Q'
        ? `<path fill="${yellow}" d="M31 27L26 9l10 7 7-10 8 10 11-6-5 18z"/><path fill="${red}" d="M31 25q11-12 27 0l-1 4H32z"/><circle cx="45" cy="22" r="3" fill="${cream}"/>`
        : `<path fill="${red}" d="M30 27Q17 8 41 12Q58 4 64 21L54 28Z"/><path fill="${yellow}" d="M26 29q13-9 37-9l-2 7-31 6z"/><path fill="${blue}" d="M34 20Q14 27 16 6Q33 6 34 20Z"/>`;
    const prop = rank === 'Q'
      ? `<path d="M76 69L71 42M74 54l7-5m-7 7-7-3"/><path fill="${red}" d="M70 46q-11 1-5-6-2-7 5-5 6-6 7 2 9 4 0 8-3 6-7 1Z"/><circle cx="72" cy="40" r="3" fill="${yellow}"/>`
      : `<path fill="${yellow}" d="M73 68V48h6v20M65 48v-5h22v5z"/><path fill="${cream}" d="M71 43V20l5-11 5 11v23z"/><path d="M76 22v19"/>`;
    const half = `<g stroke="${ink}" stroke-linejoin="round" stroke-width="2.1">
      <path fill="${blue}" d="M10 70q0-13 23-19l26 1 31 18z"/>
      <path fill="${red}" d="M16 70L31 53l19 17zm39 0 8-16 22 16z"/>
      <path fill="${yellow}" d="M27 55l6-5 28 20H49zM9 67l12-10 4 4-10 9H9z"/>
      ${prop}
      <path fill="${hair}" d="M27 30Q13 59 39 53l18-4-3-25z"/>
      <path fill="${cream}" d="M39 24l18 2-1 9 5 6-5 1q1 11-11 10L34 42l2-8z"/>
      <path d="M46 32l7 1m-5 3h3m0 9h5M34 30q-8 12-4 16" fill="none"/>
      ${rank==='K'?`<path fill="${hair}" d="M34 38q3 5 12 7l4-3 9 5-4 2 2 3-11 12-10-11z"/><path d="M42 49l5 8m5-8-2 5"/>`:`<circle cx="35" cy="40" r="3.5" fill="${yellow}"/>`}
      ${head}
    </g>`;
    return `<rect x="8" y="6" width="84" height="128" rx="2" fill="#fff4ce" stroke="${ink}" stroke-width="2"/>${half}<g transform="rotate(180 50 70)">${half}</g>${pip(s,16,38,.16)}${pip(s,84,102,.16,true)}`;
  }

  function face(code, small) {
    const [r,s] = code;
    const v = r === 'T' ? '10' : r;
    const idx = `<text x="0" y="0" text-anchor="middle" fill="currentColor" font-family="Arial" font-weight="700" font-size="${r==='T'?26:30}" letter-spacing="-1">${v}</text>${pip(s,0,14,.23)}`;
    let middle = '';
    if (small) {
      middle = `<text x="50" y="61" text-anchor="middle" font-family="Arial" font-weight="700" font-size="60" fill="currentColor">${v}</text>${pip(s,50,98,.62)}`;
    } else {
      if ('JQK'.includes(r)) {
        middle = `<g transform="translate(19 23) scale(.62 .67)">${court(r,s)}</g>`;
      } else if (r === 'A') {
        middle = pip(s,50,70,.67);
        if (s === 's') middle += '<g fill="#fffaf0"><path d="M50 53l4 13 12 4-12 4-4 11-4-11-12-4 12-4z"/><circle cx="50" cy="70" r="2.8" fill="currentColor"/></g>';
      } else {
        const n = Number(v);
        const dot = (x,y) => pip(s,x,y,n <= 3 ? .31 : .212,y>70);
        const pair = y => dot(36,y) + dot(64,y);
        if (n < 4) middle = dot(50,32) + dot(50,108);
        else middle = pair(25) + pair(115);
        if ([3,5,9].includes(n)) middle += dot(50,70);
        if (n >= 6 && n <= 8) middle += pair(70);
        if (n === 7 || n === 8) middle += dot(50,47);
        if (n === 8) middle += dot(50,93);
        if (n >= 9) middle += pair(55) + pair(85);
        if (n === 10) middle += dot(50,40) + dot(50,100);
      }
      middle += `<g transform="translate(13.5 26)">${idx}</g><g transform="translate(86.5 114) rotate(180)">${idx}</g>`;
    }
    return `<svg viewBox="0 0 100 140" class="face ${'dh'.includes(s)?'red':''}" aria-label="${v}${{c:'梅花',s:'黑桃',h:'红桃',d:'方块'}[s]}">${middle}</svg>`;
  }
  function card(code, extra='', tiny=false) {
    return `<div class="card ${extra} ${code?'':'back'}">${code?face(code,tiny):'<div class="pattern">'+suit('s')+'</div>'}</div>`;
  }
  function mini(code) {
    return `<b class="mini ${'hd'.includes(code[1])?'red':''}">${code[0]==='T'?'10':code[0]}${suit(code[1])}</b>`;
  }

  // Individual, flat illustrated seat portraits.
  const circle = (x,y,r,fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
  const path = (d,c) => `<path d="${d}" fill="${c}"/>`;
  function portrait(id) {
    const black = '#28262a', white = '#ffedd0', pink='#fa9b83';
    const [bg,fur,patch] = [
      [], ['#f0be75','#f58c38','#ab4f2c'],['#b8cbb0','#f9f5e8',black],
      ['#efab69','#cc6428','#ffeac4'],['#a7c6d6','#697a8d','#3b4a5e'],
      ['#deb18b','#935735','#593227'],['#eab0ad','#fff6e5',pink],
      ['#c3b1d6','#9298a4','#3b3541'],['#80bfc6','#ffd24f','#ef882c']
    ][id];
    let ears='', markings='', muzzle='', mouth='', eyes='';
    for (let side of [0,1]) {
      const mirror = parts => `<g transform="${side?'translate(80,0) scale(-1,1)':''}">${parts}</g>`;
      if ([1,3,4,7].includes(id)) {
        ears += mirror(path('M9 37Q7 5 14 10L34 23Z',fur)+path('M14 29L15 16L26 24Z',id===3?'#8d3922':pink));
      } else if (id===6) {
        ears += mirror('<g transform="rotate(-17 25 23)"><ellipse cx="25" cy="22" rx="9" ry="22" fill="'+fur+'"/><ellipse cx="25" cy="22" rx="4.7" ry="17" fill="'+patch+'"/></g>');
      } else if (id!==8) {
        ears += mirror(circle(17,23,12,id===2?black:fur) + circle(17,23,6,patch));
      }
      if ([1,4].includes(id)) markings+=mirror(path('M26 21l6 11 1-13M10 47l12 4-11 2M10 55l11 2-8 4',patch));
      if (id===2 || id===7) markings+=mirror('<ellipse cx="24" cy="47" rx="11" ry="13" fill="'+patch+'" transform="rotate(35 24 47)"/>');
      if(id===3) markings+=mirror(path('M8 49q10 0 19 5l13-6v26Q12 78 8 49Z',white)+path('M19 37q1-7 10-3l-2 4Z',white));
      if (id===6 || id===8) markings+=mirror(circle(18,55,5,pink));
      eyes+=mirror(circle(25,46,id===2?5:4.3,black)+circle(24,44.5,1.45,'white'));
    }
    if ([1,4].includes(id)) markings += path('M36 19l4 14 4-14',patch)+path('M20 65Q37 54 40 40Q43 54 60 65Q40 83 20 65',white);
    if (id===8) {
      ears+=path('M39 27Q22 6 38 16Q40 4 48 20Z',fur);
      mouth='<ellipse cx="40" cy="56" rx="13" ry="7" fill="'+patch+'"/><path d="M29 55q11 3 22 0" stroke="#ac4b28" stroke-width="2" fill="none"/>';
    } else {
      if (id===5 || id===7) muzzle='<ellipse cx="40" cy="56" rx="14" ry="11" fill="#f4cb95"/>';
      mouth=path('M35 51Q40 48 45 51Q45 55 40 56Q35 55 35 51',id===6?'#dc7d74':black)+'<path d="M40 55q-2 8-8 3m8-3q2 8 8 3" stroke="'+black+'" stroke-width="2.4" fill="none" stroke-linecap="round"/>';
    }
    return `<svg viewBox="0 0 80 80" class="avatar" aria-hidden="true" style="background:${bg}">${ears}<ellipse cx="40" cy="79" rx="25" ry="14" fill="${id%2?'#29665c':'#aa493c'}"/><ellipse cx="40" cy="46" rx="32" ry="27.5" fill="${fur}"/>${markings}${muzzle}${eyes}${mouth}</svg>`;
  }
  globalThis.Art = {icon,card,coin,pile,portrait,suit,mini};
})();
