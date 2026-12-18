(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const {card, icon, suit, portrait, pile, coin, mini} = Art;
  const fmt = n => n.toLocaleString('en-US');
  const lengthy = n => n >= 10000000 ? 'longer' : n >= 1000000 ? 'long' : n>=100000 ? 'medium' : '';
  const dialog = $('dialog');
  const storeKey = 'felt-settings-v1';
  const levels = {
    casual: {name:'休闲', hint:'按手牌强弱和胜率行动，保留各自的打牌风格。'},
    advanced: {name:'进阶', hint:'结合位置、下注记录和对手习惯，推测对方可能的手牌。'},
    pro: {name:'专业', hint:'采用简化的 GTO 近似策略，同一局面也会有不同打法。'}
  };
  const defaults = {count:6, buyIn:2000, blind:0, speed:1, difficulty:'casual'};
  let settings = {...defaults};
  try {
    const stored = JSON.parse(localStorage.getItem(storeKey));
    if (stored) Object.assign(settings, stored);
  } catch {}
  if (![1,2,4].includes(settings.speed)) settings.speed=defaults.speed;
  if (!Object.keys(levels).includes(settings.difficulty)) settings.difficulty=defaults.difficulty;
  const save = () => { try {localStorage.setItem(storeKey,JSON.stringify(settings));} catch {} };
  const autoBlind = n => [100,50,20,10,4,2].find(bb => bb <= n / 75) || 2;
  const tableFor = ({count,buyIn,blind}) => new Holdem.Table({count,buyIn,bb:blind || autoBlind(buyIn)});
  let table;
  try { table = tableFor(settings); } catch { settings = {...defaults}; table = tableFor(settings); }
  let timer, mode = 'normal', target, fastForward = false;
  let archive = [], logIndex = 0;

  function resize() {
    const scale = Math.min(innerWidth / 760,innerHeight / 462);
    document.documentElement.style.fontSize = scale + 'px';
    const canvas = $('texture');
    const ctx = canvas.getContext('2d');
    if (!resize.tile) {
      const tile = document.createElement('canvas');
      tile.width = tile.height = 180;
      const t = tile.getContext('2d');
      const pixels = t.createImageData(180,180);
      for (let i=0; i<pixels.data.length; i+=4) {
        const shade = Math.floor(Math.random()*256);
        pixels.data.set([shade,shade,shade,255], i);
      }
      t.putImageData(pixels,0,0);
      resize.tile = ctx.createPattern(tile,'repeat');
    }
    canvas.width = Math.round(innerWidth * Math.min(2,devicePixelRatio));
    canvas.height = Math.round(innerHeight * Math.min(2,devicePixelRatio));
    ctx.fillStyle = resize.tile;
    ctx.fillRect(0,0,canvas.width,canvas.height);
  }
  window.addEventListener('resize', resize);
  resize();

  function levelIcon(key) {
    return `<span class="level-icon ${key}" aria-hidden="true"><i></i><i></i><i></i></span>`;
  }
  function tools() {
    const n = table.seats.filter(p => !p.out).length;
    $('tools').innerHTML = `
      <button data-do="setup" class="new" title="设置人数、筹码和盲注">${icon('cards')}新牌局</button>
      <span class="sep"></span>
      <span class="detail">${icon('people')}${n} 人桌</span>
      <span class="sep"></span><span class="detail">第 <b>${table.hand}</b> 手</span>
      <span class="sep"></span><span class="detail">盲注 <b>${fmt(table.sb)} / ${fmt(table.bb)}</b></span>
      <button data-do="setup" class="level" title="电脑难度 · 点击设置新牌局">
        ${levelIcon(settings.difficulty)}${levels[settings.difficulty].name}
      </button>
      <span class="grow"></span>
      <button data-do="history" title="查看牌局记录">${icon('history')}记录</button>
      <span class="sep"></span>
      <button data-do="speed" class="speed ${settings.speed>1?'fast':''}" title="电脑行动速度 · 点击切换">${icon('fast')}${settings.speed}×</button>
      <button data-do="help" aria-label="玩法与牌型" title="玩法与牌型">${icon('help')}</button>`;
  }
  function bestCards() {
    if (!table.reveal || table.state !== 'done') return [];
    const id = table.payouts[0] ? 0 : table.pots[0].winners[0];
    return table.ranks[id].cards;
  }
  function center(dealt) {
    const best = bestCards();
    const slots = [...'shcds'].map((s,i) => {
      const code = table.board[i];
      const fresh = dealt && (table.street === 1 || i === table.board.length-1);
      if (code) return card(code,(fresh?'dealt ':'') + (best.length ? best.includes(code)?'best':'unused' : ''));
      return `<div class="card slot">${suit(s)}</div>`;
    });
    const stage = table.state === 'done' ? table.reveal ? '摊牌' : '本手结束' : table.streetName;
    $('center').innerHTML = `<div class="pot ${table.pot>=10000?'large':''}">${pile()} 底池 <b>${fmt(table.pot)}</b></div>
      <div class="cards">${slots.join('')}</div>
      <div class="stage"><span></span>${stage}<span></span></div>`;
  }

  // Seats go clockwise from the player's left. Coordinates are percentages of felt.
  const layouts = {
    2:[[50,14]],
    3:[[19,26],[81,26]],
    4:[[12,49],[50,14],[88,49]],
    5:[[14,67],[30,15],[70,15],[86,67]],
    6:[[14,73],[14,26],[50,14],[86,26],[86,73]],
    7:[[13,73],[13,26],[32,14],[68,14],[87,26],[87,73]],
    8:[[12,73],[12,29],[29,14],[50,14],[71,14],[88,29],[88,73]],
    9:[[13,79],[10,49],[13,19],[32,14],[68,14],[87,19],[90,49],[87,79]]
  };
  const dealer = id => table.button===id ? '<span class="dealer" title="庄家">D</span>' : '';
  function tag(p) {
    const gain = table.payouts[p.id];
    if (table.state === 'done') return gain ? `<b class="result">+${fmt(gain)}</b>` : '';
    if (p.folded) return '';
    if (p.bet) return `${coin(p.bet)}<b>${fmt(p.bet)}</b>`;
    return p.action === '全下' ? '全下' : '';
  }
  function handTitle(p) {
    if (p.folded) return '已弃牌';
    if (p.hole.length !== 2) return '';
    if (table.board.length) return PokerEval.evaluate(table.board.concat(p.hole)).name;
    const [a,b] = p.hole;
    if(a[0] === b[0]) return '一对';
    const high = '23456789TJQKA'.indexOf(a[0]) > '23456789TJQKA'.indexOf(b[0]) ? a[0] : b[0];
    return '高牌 ' + (high === 'T' ? '10' : high);
  }
  function seats(dealing) {
    const active = table.seats.filter(p => !p.out);
    $('seats').className = dealing ? 'dealing' : '';
    $('seats').innerHTML = active.slice(1).map((p,i) => {
      const [x,y] = layouts[active.length][i];
      const showing = table.reveal && !p.folded;
      const won = table.payouts[p.id];
      const acting = p.id === table.turn;
      const status = table.state==='done' ? (table.ranks[p.id]?.name || (p.folded?'弃牌':'')) : acting ? '思考中' : p.action;
      const badge = tag(p);
      let side = x<=50?'to-right':'to-left';
      if (y<16 && x!==50) side = 'to-bottom';
      if (active.length===8 && x===50) side = 'to-high';
      if (y===19) side = x<50 ? 'to-low-right' : 'to-low-left';
      if ((y===26 || y===29) && active.length>=7) side = 'to-bottom';
      if (Math.max(won,p.bet)>=1000 && (y>50 || active.length===3)) side = 'to-bottom';
      const classes = [side,p.folded?'folded':'',showing?'shown':'',won?'won':'',acting?'thinking':''].join(' ');
      const description = p.name + ' · ' + fmt(p.stack) + (status?' · '+status:'');
      return `<div class="seat ${classes}" style="left:${x}%;top:${y}%" title="${description}">
        <div class="pocket">${p.hole.map(c=>card(showing?c:null, '', true)).join('')}</div>
        <div class="plate">${portrait(p.id)}
          <div class="who"><strong class="${status.length>=4?'verbose':''}">${p.name}${status?`<small>${status}</small>`:''}</strong>
          <b class="${lengthy(p.stack)}">${fmt(p.stack)}</b></div>${dealer(p.id)}
        </div>
        ${badge?`<span class="action-tag ${p.bet>=10000 || won>=10000?'big':''}">${badge}</span>`:''}
      </div>`;
    }).join('');
    const p = table.seats[0];
    const hero = $('hero');
    const best = bestCards();
    hero.className = [
      table.turn===0?'active':'',dealing?'dealing':'',p.folded?'folded':'',table.payouts[0]?'won':''
    ].join(' ');
    hero.innerHTML = `<div class="pocket">${p.hole.map(c=>card(c, best.includes(c)?'best':'')).join('')}</div>
      ${dealer(0)}<span class="action-tag ${p.bet>=10000 || table.payouts[0]>=10000?'big':''}">${tag(p)}</span>
      <span class="hand-name">${handTitle(p)}</span>`;
  }

  function bank() {
    const n = table.seats[0].stack;
    return `<div class="bankroll">${pile()}<div><small>我的筹码</small><b class="${lengthy(n)}">${fmt(n)}</b></div></div><span class="divider"></span>`;
  }
  function controls() {
    const el = $('controls');
    el.className = '';
    if (table.state === 'done') {
      const winners = table.seats.filter(p=>table.payouts[p.id]);
      const total = winners.map(p=>p.name).join('、');
      const first = table.pots[0].winners[0];
      const human = table.seats[0];
      const result = table.payouts[0] ? '你获得 ' + fmt(table.payouts[0]) :
        winners.length===1 ? total + ' 赢得 ' + fmt(table.pot) : (winners.length<=3?total:'多位玩家') + ' 分得底池';
      const desc = !table.reveal ? '其他玩家已弃牌' : table.pots.length > 1 ? '主池和边池已结算 · 详见记录' :
        (winners.length>1 ? '平分底池 · ' : '') + table.ranks[first].name;
      const title = table.complete ? human.stack ? '你赢得了整场牌局' : '你的筹码已用完' : result;
      el.innerHTML = bank() + `<div class="situation summary">
        <strong class="${table.payouts[0]?'winner':''}">${title}</strong>
        <span>${table.complete?result+' · ':''}${desc}</span></div>
        <button class="btn gold continue" data-do="${table.complete?'setup':'next'}">${table.complete?'新牌局':'下一手'} ${icon('next')}</button>`;
      return;
    }
    if (table.turn !== 0) {
      const label = table.state==='act' ? table.seats[table.turn].name + ' 正在思考…' :
        table.state==='showdown'?'摊牌中…': '正在发牌…';
      const watch = table.seats[0].folded || !table.seats[0].stack || table.reveal || table.state==='showdown';
      el.innerHTML = bank() + `<div class="situation">${label}</div>
        <button data-do="skip" class="btn ghost continue" ${fastForward?'disabled':''}>
        ${icon('fast')}${fastForward?'快进中…':watch?'跳至结果':'快进到我'}</button>`;
      return;
    }
    const v = table.view();
    if (mode==='raise') {
      el.className = 'raising';
      const chips = [5,20,100,500].map(n=>`<button class="increment" title="增加 ${n}" data-add="${n}">${coin(n,true)}</button>`).join('');
      el.innerHTML = `<button data-do="cancel" class="cancel">${icon('left')}返回</button>
        ${chips}
        <div class="amount"><button data-add="-1" aria-label="减少 1">${icon('minus')}</button>
        <input type="text" id="target" inputmode="numeric" maxlength="8" aria-label="本轮下注总额" value="${target}">
        <button data-add="1" aria-label="增加 1">${icon('plus')}</button></div>
        <button id="raiseSubmit" class="btn gold" data-do="confirm"></button>`;
      refreshTarget();
      return;
    }
    if (mode==='all') {
      el.innerHTML = bank() + `<div class="situation summary"><strong>全下剩余的 ${fmt(v.stack)} 筹码？</strong>
        <span>本轮共下注 ${fmt(v.maxRaiseTo)}</span></div>
        <button data-do="cancel" class="btn ghost compact">取消</button>
        <button data-do="confirmAll" class="btn all compact">确认全下</button>`;
      return;
    }
    const allCall = v.call===v.stack;
    el.innerHTML = bank() + `
      <button class="btn ghost" data-do="fold">弃牌</button>
      <button class="btn call wide ${v.call>=100000 ? 'big':''}" data-do="${allCall?'all':v.call?'call':'check'}">${v.call?(allCall?'跟全下 ':'跟注 ')+fmt(v.call):'过牌'}</button>
      <button class="btn gold wide" data-do="raise" ${!v.canRaise || v.maxRaiseTo<=v.minRaiseTo?'disabled':''}>${v.currentBet?'加注':'下注'} ${icon('up')}</button>
      <button class="btn all" data-do="all" ${!v.canRaise && !allCall?'disabled':''}>全下</button>`;
  }
  function refreshTarget() {
    const v = table.view();
    const input = $('target');
    target = Number(input.value);
    const valid = /^\d+$/.test(input.value) && Number.isInteger(target) && target>=v.minRaiseTo && target<=v.maxRaiseTo;
    document.querySelectorAll('[data-add]').forEach(b=>{
      const to = target + Number(b.dataset.add);
      b.disabled = !valid || to<v.minRaiseTo || to>v.maxRaiseTo;
    });
    const submit = $('raiseSubmit');
    submit.disabled = !valid;
    submit.textContent = !valid ? (!/^\d+$/.test(input.value)?'请输入整数':target<v.minRaiseTo?'最低 '+fmt(v.minRaiseTo):'最高 '+fmt(v.maxRaiseTo)) :
      (target===v.maxRaiseTo?'全下至 ':v.currentBet?'加注至 ':'下注 ')+fmt(target);
  }
  function render(deal=false,street=false) {
    tools();
    center(street);
    seats(deal);
    // WebKit pauses CSS animations in covered windows. Keep the game state visible.
    if (deal) setTimeout(() => {
      $('hero').classList.remove('dealing');
      $('seats').classList.remove('dealing');
    }, 520);
    controls();
    schedule();
  }
  function schedule() {
    clearTimeout(timer);
    if (dialog.open || table.state==='done' || table.turn===0) {
      if (!dialog.open) fastForward = false;
      return;
    }
    const delay = table.state==='act' ? 590 + Math.random()*280 : table.state==='showdown' ? 850 : 630;
    timer = setTimeout(()=>{
      const deal = table.state==='street' && !fastForward;
      // A skip always stops at the next human decision. Preserve the full log.
      do {
        if (table.state==='act') table.act(PokerBot.decide({...table.view(),difficulty:settings.difficulty}));
        else table.advance();
      } while (fastForward && table.state!=='done' && table.turn!==0);
      render(false,deal);
    }, fastForward ? 100 : delay/settings.speed);
  }
  function play(type,to) {
    if (table.turn !== 0) return;
    table.act({type,to});
    mode='normal';
    render();
  }

  function modal(title, mark, html) {
    clearTimeout(timer);
    dialog.innerHTML = `<div class="dialog-head"><h2 id="title">${icon(mark)}${title}</h2>
      <button data-do="close" title="关闭" aria-label="关闭">${icon('close')}</button></div>
      <div class="dialog-body">${html}</div>`;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }
  const blindName = bb => fmt(Math.floor(bb/2)) + ' / ' + fmt(bb);
  let count, difficulty;
  function updateSetup() {
    const buyIn = Number($('buyIn').value);
    const blind = Number($('blind').value);
    const valid = /^\d+$/.test($('buyIn').value) && Number.isInteger(buyIn) && buyIn>=2 && buyIn<=9999999;
    $('blind').options[0].textContent = valid ? '自动 · ' + blindName(autoBlind(buyIn)) : '自动';
    dialog.querySelectorAll('[data-level]').forEach(b => {
      const selected = b.dataset.level===difficulty;
      b.classList.toggle('picked',selected);
      b.setAttribute('aria-pressed',String(selected));
    });
    $('levelHint').textContent = levels[difficulty].hint;
    $('opponents').textContent = '你和 ' + (count-1) + ' 位电脑对手';
    dialog.querySelectorAll('[data-count]').forEach(b => b.classList.toggle('picked',Number(b.dataset.count)===count));
    dialog.querySelectorAll('[data-chips]').forEach(b => b.classList.toggle('picked',Number(b.dataset.chips)===buyIn));
    const error = !valid ? '初始筹码可填 2 到 9,999,999 之间的整数。' : blind>buyIn ? '大盲不能高于初始筹码。' : '';
    $('setupHint').textContent = error || '开始后将重新发牌，所有人的筹码重置为 ' + fmt(buyIn) + '。';
    $('setupHint').classList.toggle('invalid',!!error);
    $('start').disabled = !!error;
  }
  window.openSetup = function openSetup() {
    count = settings.count;
    difficulty = settings.difficulty;
    modal('新牌局','cards',`<div class="setup-form">
      <div class="difficulty-row"><b>电脑难度</b>
        <div class="choices" role="group" aria-label="电脑难度">
          ${Object.entries(levels).map(([key,level])=>`<button data-level="${key}">${levelIcon(key)}${level.name}</button>`).join('')}
        </div>
      </div>
      <div class="hint" id="levelHint" aria-live="polite"></div>
      <div class="line"><label>牌桌人数</label><small id="opponents"></small></div>
      <div class="choices">${[2,3,4,5,6,7,8,9].map(n=>`<button data-count="${n}">${n}</button>`).join('')}</div>
      <div class="line"><label for="buyIn">每人初始筹码</label><small>可直接输入数量</small></div>
      <div class="choices">${[500,1000,2000,5000].map(n=>`<button data-chips="${n}">${fmt(n)}</button>`).join('')}
      <input type="text" id="buyIn" inputmode="numeric" maxlength="7" value="${settings.buyIn}" placeholder="自定义"></div>
      <div class="line"><label for="blind">小盲 / 大盲</label>
        <select id="blind"><option value="0">自动</option>${[2,4,10,20,50,100,200,500,1000].map(n=>`<option value="${n}">${blindName(n)}</option>`).join('')}</select></div>
      <div class="hint" id="setupHint"></div>
      <div class="dialog-foot"><button class="btn ghost" data-do="close">取消</button>
      <button class="btn gold" data-do="start" id="start">开始游戏 ${icon('next')}</button></div></div>`);
    $('blind').value = settings.blind;
    updateSetup();
  };
  function start() {
    if ($('start').disabled) return;
    settings.count = count;
    settings.difficulty = difficulty;
    settings.buyIn = Number($('buyIn').value);
    settings.blind = Number($('blind').value);
    mode = 'normal';
    fastForward = false;
    archive = [];
    save();
    table = tableFor(settings);
    dialog.close();
    render(true);
  }

  function historyAt(index) {
    logIndex = Math.min(archive.length,Math.max(0,index));
    const {log,hand} = archive[logIndex] || table;
    const items = log.map(({name,text,cards})=>{
      const head = ['翻牌前','翻牌','转牌','河牌','底池','主池'].includes(name) || name.startsWith('边池');
      return `<div class="entry ${head?'head':''}">${name}<em>${text}</em>${cards.length?`<span>${cards.map(mini).join('')}</span>`:''}</div>`;
    }).join('');
    modal('牌局记录','history',`<div class="hand-selection">
      <button data-do="older" ${logIndex?'':'disabled'}>${icon('left')}上一手</button>
      <b>第 ${hand} 手</b>
      <button data-do="newer" ${logIndex===archive.length?'disabled':''}>下一手${icon('right')}</button></div>
      <div class="scroll" id="log">${items}</div>`);
    $('log').scrollTop = $('log').scrollHeight;
  }
  function help() {
    const examples = [
      ['皇家同花顺','As Ks Qs Js Ts'],['同花顺','9h 8h 7h 6h 5h'],['四条','Ac Ad As Ah 8h'],
      ['葫芦','Kc Kh Kd 8s 8h'],['同花','Qs 9s 7s 5s 2s'],['顺子','Jh Th 9d 8c 7c'],
      ['三条','Qc Qh Qs Ac 8d'],['两对','Jc Jd 9h 9c 8s'],['一对','Th Tc 8h 4d 3s'],['高牌','As Jc 9s 7c 5h']
    ];
    modal('玩法与牌型','help',`<div class="scroll">
      <h3>一人对战电脑</h3><p>下方两张是你的手牌。点击「新牌局」可选总人数、每人初始筹码和盲注。圆形的 D 标记代表庄家。每手轮换位置，筹码用完就离桌。</p>
      <h3>电脑难度</h3>
      <p>休闲档按手牌和模拟胜率行动。进阶档根据位置、下注大小和本场已完成的牌局推测对手的手牌范围。</p>
      <p>专业档还会在相同局面按不同概率采取行动。翻牌后把手牌分组，求解一轮下注的简化博弈。多人局把对手合并估计，结果仅为 GTO 近似。各档都看不到对手底牌。</p>
      <h3>怎样赢得底池</h3><p>翻牌前先下注，再依次发 3 张翻牌、1 张转牌和 1 张河牌，每轮都可以行动。其他人全部弃牌时，你直接赢得底池。摊牌时，从两张手牌和五张公共牌里任选最强的五张比大小，平手平分。</p>
      <h3>下注与筹码</h3><p>「过牌」不投入筹码。「跟注」显示本次要补的数量。「加注至」显示本轮你一共要押的数额，可以直接输入。点 20 面值的筹码就加 20。全下时，多出的无人跟注部分会退回，多人全下可能产生边池。</p>
      <h3>牌型从大到小</h3>
      <div class="rank-list">${examples.map(([name,codes])=>`<div class="entry">${name}<span>${codes.split(' ').map(mini).join('')}</span></div>`).join('')}</div>
      <p>同种牌型先比构成牌型的点数，再依次比较其余牌。花色不分大小，A 可在 A2345 中作 1。</p>
      <h3>操作</h3><p>右上角的倍速按钮可切换电脑行动速度。「记录」保留本场最近 50 手和当前手牌。打开这些面板时牌局暂停。</p></div>`);
  }
  const actions = {
    setup:window.openSetup, close:()=>dialog.close(), start, help,
    speed:()=>{ settings.speed = settings.speed===1 ? 2 : settings.speed===2 ? 4 : 1; save(); tools(); schedule(); },
    skip:()=>{ fastForward=true; controls(); schedule(); },
    history:()=>historyAt(archive.length), older:()=>historyAt(logIndex-1), newer:()=>historyAt(logIndex+1),
    fold:()=>play('fold'), check:()=>play('check'), call:()=>play('call'),
    raise:()=>{mode='raise'; target=table.view().minRaiseTo; controls();},
    all:()=>{mode='all';controls();}, cancel:()=>{mode='normal';controls();},
    confirm:()=>{if (!$('raiseSubmit').disabled) play('raise',target);},
    confirmAll:()=>play('allin'),
    next:()=>{
      if (table.state!=='done' || table.complete) return;
      archive.push({hand:table.hand, log:table.log});
      if (archive.length>50) archive.shift();
      table.start();
      render(true);
    }
  };
  document.addEventListener('click', e=>{
    const b=e.target.closest('button');
    if (!b || b.disabled || (dialog.open && !dialog.contains(b))) return;
    if (b.dataset.do) actions[b.dataset.do]();
    else if (b.dataset.level) { difficulty=b.dataset.level; updateSetup(); }
    else if (b.dataset.count) { count=Number(b.dataset.count); updateSetup(); }
    else if (b.dataset.chips) { $('buyIn').value=b.dataset.chips; updateSetup(); }
    else if (b.dataset.add) { $('target').value=target+Number(b.dataset.add); refreshTarget(); }
  });
  document.addEventListener('input',e=>{
    const field = e.target;
    if (field.id==='buyIn' || field.id==='target') field.value=field.value.normalize('NFKC').replace(/[,， ]/g,'');
    if (field.id==='buyIn' || field.id==='blind') updateSetup();
    if (field.id==='target') refreshTarget();
  });
  document.addEventListener('focusin',e=>{ if (e.target.tagName==='INPUT') e.target.select(); });
  document.addEventListener('keydown',e=>{
    if (e.repeat || e.isComposing) return;
    if (e.key==='Escape' && !dialog.open && mode!=='normal') actions.cancel();
    if (e.key==='Enter' && e.target.id==='buyIn') start();
    if (e.key==='Enter' && e.target.id==='target') actions.confirm();
  });
  dialog.addEventListener('close',schedule);
  dialog.addEventListener('click',e=>{
    if (e.target===dialog) {
      const rect=dialog.getBoundingClientRect();
      if (e.clientX<rect.left || e.clientX>rect.right || e.clientY<rect.top || e.clientY>rect.bottom) dialog.close();
    }
  });
  render();
})();
