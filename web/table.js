/* No-limit hold'em. All quantities (including raises) are integer chip units.
 * Only the host controls time. advance() deals one street or settles the hand. */
(function () {
  'use strict';
  const evaluator = globalThis.PokerEval || require('./evaluator.js');
  const names = ['你', '阿橘', '团子', '小柴', '灰灰', '豆包', '小满', '松子', '布丁'];
  const streets = ['翻牌前', '翻牌', '转牌', '河牌'];
  const deck = [...'cdhs'].flatMap(s => [...'23456789TJQKA'].map(r => r + s));
  const live = p => !p.out && !p.folded;
  const able = p => live(p) && p.stack > 0;
  const copyActions = p => p.actions.map(action => ({...action}));

  // Distance clockwise from the big blind, counting seats dealt into this hand.
  // Positions stay fixed through folds, even as the action order shortens.
  function roleAt(distance, players) {
    if (!distance) return 'BB';
    if (players === 2) return 'BTN';
    if (distance === players - 1) return 'SB';
    if (distance === players - 2) return 'BTN';
    if (distance === players - 3) return 'CO';
    if (distance === players - 4) return 'HJ';
    return distance === 1 ? 'UTG' : 'MP';
  }

  // Whitelist public fields. No reference to a seat, its cards or the game log
  // may escape to a bot, even when an opponent is all-in.
  function describeOpponent(p) {
    const {hands, voluntary, raised, postActions, postRaises} = p.stats;
    return {
      seat:p.id, role:p.role, stack:p.stack, bet:p.bet, total:p.total,
      hands, vpip:hands ? voluntary / hands : 0.30, pfr:hands ? raised / hands : 0.18,
      aggression:postActions ? postRaises / postActions : 0.35,
      actions:copyActions(p)
    };
  }

  function completeSample(p) {
    if (p.out) return;
    const s = p.stats;
    s.hands++;
    let voluntary = false, raised = false;
    for (const {street, type} of p.actions) {
      if (street === 0) {
        if (type === 'call' || type === 'raise') voluntary = true;
        if (type === 'raise') raised = true;
      } else {
        s.postActions++;
        if (type === 'raise') s.postRaises++;
      }
    }
    if (voluntary) s.voluntary++;
    if (raised) s.raised++;
  }

  function shuffled(random) {
    const cards = deck.slice();
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    return cards;
  }

  // Slice at each live commitment. Folded money stays in the pots it covered.
  // For ties, the odd chips go clockwise starting left of the button.
  function splitPots(seats, button, ranks) {
    const order = seats.slice(button + 1).concat(seats.slice(0, button + 1)).filter(live);
    const levels = [...new Set(order.map(p => p.total))].sort((a, b) => a - b);
    const payouts = seats.map(() => 0);
    const pots = [];
    let base = 0;
    for (const limit of levels) {
      const eligible = order.filter(p => p.total >= limit);
      const amount = seats.reduce((sum, p) => sum + Math.max(0, Math.min(limit, p.total) - base), 0);
      const high = Math.max(...eligible.map(p => ranks[p.id]?.score || 0));
      const winners = eligible.filter(p => (ranks[p.id]?.score || 0) === high).map(p => p.id);
      winners.forEach((id, i) => {
        payouts[id] += Math.floor(amount / winners.length) + Number(i < amount % winners.length);
      });
      pots.push({amount, winners});
      base = limit;
    }
    return {pots, payouts};
  }

  class Table {
    constructor({count = 6, buyIn = 2000, bb = 20} = {}, random = Math.random) {
      if (!Number.isInteger(count) || count < 2 || count > 9 ||
          !Number.isInteger(buyIn) || buyIn < 2 || buyIn > 9999999 ||
          !Number.isInteger(bb) || bb < 2 || bb > buyIn) throw new RangeError('牌桌参数无效');
      this.config = {count, buyIn, bb};
      this.random = random;
      this.bb = bb;
      this.sb = Math.floor(bb / 2);
      this.hand = 0;
      this.seats = names.slice(0, count).map((name, id) => ({
        id, name, stack:buyIn,
        stats:{hands:0, voluntary:0, raised:0, postActions:0, postRaises:0}
      }));
      this.start();
    }
    get pot() { return this.seats.reduce((sum,p) => sum + p.total, 0); }
    get complete() {
      return this.state === 'done' && (!this.seats[0].stack || !this.seats.slice(1).some(p => p.stack));
    }
    get streetName() { return streets[this.street]; }

    next(from, predicate = live) {
      for (let i = 1; i <= this.seats.length; i++) {
        const p = this.seats[(from + i) % this.seats.length];
        if (predicate(p)) return p.id;
      }
      return -1;
    }
    record(name, text, cards = []) {
      this.log.push({name, text, cards: cards.slice()});
    }
    start() {
      if (this.hand && (this.state !== 'done' || this.complete)) throw new Error('无法继续发牌');
      this.hand++;
      this.deck = shuffled(this.random);
      this.board = [];
      this.street = 0;
      this.reveal = false;
      this.ranks = {};
      this.log = [];
      this.payouts = this.seats.map(() => 0);
      this.pots = [];
      this.state = 'act';
      this.limpers = this.callers = 0;
      for (const p of this.seats) {
        Object.assign(p, {out: !p.stack, folded:false, hole:[], total:0, initial:p.stack, actions:[]});
      }
      this.resetStreet();
      // Start with the human first to act. In heads-up the button posts the SB.
      const order = this.seats.filter(live).map(p => p.id);
      const players = order.length;
      this.dealt = players;
      this.bbSeat = this.hand === 1 ? players - 1 : this.next(this.bbSeat);
      const big = order.indexOf(this.bbSeat);
      this.sbSeat = order[(big + players - 1) % players];
      this.button = players === 2 ? this.sbSeat : order[(big + players - 2) % players];
      order.forEach((seat, i) => {
        this.seats[seat].role = roleAt((i - big + players) % players, players);
      });
      let id = this.button;
      for (let n = 0; n < players * 2; n++) {
        id = this.next(id);
        this.seats[id].hole.push(this.deck.pop());
      }
      this.record('翻牌前', '庄家 · ' + this.seats[this.button].name);
      this.record('你的手牌', '', this.seats[0].hole);
      for (const [id, amount, label] of [[this.sbSeat, this.sb, '小盲'], [this.bbSeat, this.bb, '大盲']]) {
        const p = this.seats[id];
        this.pay(p, Math.min(amount,p.stack));
        this.note(p, label, p.bet);
      }
      this.currentBet = this.bb;
      this.seek(this.bbSeat);
    }
    resetStreet() {
      this.currentBet = this.raises = 0;
      this.aggressor = null;
      this.minRaise = this.bb;
      for (const p of this.seats) {
        p.bet = 0;
        p.last = null;
        p.action = p.folded ? '弃牌' : !p.stack && !p.out ? '全下' : '';
      }
    }
    pay(p, chips) {
      p.stack -= chips;
      p.bet += chips;
      p.total += chips;
    }
    note(p, label, chips) {
      p.action = p.stack ? label : '全下';
      this.record(p.name, (p.stack || label === '全下' ? label : label + ' · 全下') +
        (chips ? ' ' + chips.toLocaleString('en-US') : ''));
    }
    // A remaining player need not bet against players who are already all-in.
    seek(from) {
      const ableSeats = this.seats.filter(able);
      const inHand = this.seats.filter(live);
      this.turn = -1;
      if (inHand.length === 1) {
        this.refund();
        this.finish();
        return;
      }
      if (ableSeats.length === 1) {
        const p = ableSeats[0];
        this.currentBet = Math.max(...inHand.map(a => a.bet));
        if (p.bet < this.currentBet) this.turn = p.id;
      } else if (ableSeats.length > 1) {
        this.turn = this.next(from, p => able(p) && (p.last === null || p.bet < this.currentBet));
      }
      if (this.turn >= 0) {
        this.state = 'act';
      } else {
        this.refund();
        if (ableSeats.length < 2) this.reveal = true;
        this.state = this.street === 3 ? 'showdown' : 'street';
      }
    }
    refund() {
      const [a,b] = this.seats.slice().sort((x,y) => y.bet - x.bet);
      const excess = a.bet - b.bet;
      if (excess > 0) {
        this.pay(a, -excess);
        this.currentBet = b.bet;
        this.record(a.name, '收回未跟注的 ' + excess.toLocaleString('en-US'));
        if (a.action === '全下') a.action = '下注';
      }
    }
    view() {
      if (this.state !== 'act') return null;
      const p = this.seats[this.turn];
      const active = this.seats.filter(live);
      const last = this.next(this.button);
      const index = active.findIndex(s => s.id === last);
      const position = (active.indexOf(p) - index + active.length) % active.length;
      const maxRaiseTo = p.bet + p.stack;
      const call = Math.min(p.stack, this.currentBet - p.bet);
      const opponents = active.filter(other => other !== p).map(describeOpponent);
      const effectiveStack = Math.min(maxRaiseTo, Math.max(...opponents.map(o => o.bet + o.stack)));
      // Like pot, eligiblePot excludes the chips the actor is about to call.
      // Include folded money the caller can cover, but exclude larger side pots.
      const eligiblePot = this.seats.reduce((sum, other) => sum + Math.min(other.total, p.total + call), 0);
      // Multiple short all-ins reopen betting only once the full increment is reached.
      const reopened = p.last === null || this.currentBet - p.last >= this.minRaise;
      return {
        seat:p.id, hole:p.hole.slice(), board:this.board.slice(), players:active.length,
        bet:p.bet, stack:p.stack, bb:this.bb, pot:this.pot, currentBet:this.currentBet,
        call, eligiblePot, effectiveStack,
        role:p.role, dealt:this.dealt, limpers:this.limpers, callers:this.callers,
        aggressor:this.aggressor, aggressorRole:this.seats[this.aggressor]?.role ?? null,
        actions:copyActions(p), opponents,
        minRaiseTo:this.currentBet + this.minRaise, maxRaiseTo,
        canRaise: reopened && maxRaiseTo > this.currentBet && active.some(s => s.id !== p.id && s.stack),
        position:position / (active.length - 1), raises:this.raises
      };
    }
    act({type, to}) {
      const v = this.view();
      if (!v) throw new Error('当前无需行动');
      const p = this.seats[this.turn];
      if (type === 'allin') {
        type = v.call === p.stack ? 'call' : 'raise';
        to = v.maxRaiseTo;
      }
      if (type === 'fold') {
        p.folded = true;
        this.note(p, '弃牌');
      } else if (type === 'check' && !v.call) {
        this.note(p, '过牌');
      } else if (type === 'call' && v.call) {
        this.pay(p, v.call);
        this.note(p, '跟注', v.call);
      } else if (type === 'raise' && v.canRaise && Number.isInteger(to) &&
                 to <= v.maxRaiseTo && (to === v.maxRaiseTo || to >= v.minRaiseTo)) {
        this.pay(p, to - p.bet);
        this.note(p, !p.stack ? '全下' : this.currentBet ? '加注至' : '下注', to);
        this.minRaise = Math.max(this.minRaise, to - this.currentBet);
        this.currentBet = to;
        this.raises++;
      } else {
        throw new Error('无效操作');
      }
      const size = type === 'raise' ? (p.bet - v.currentBet) / (v.pot + v.call)
        : type === 'call' ? v.call / v.pot : 0;
      p.actions.push({street:this.street, type, to:p.bet, potBefore:v.pot, size});
      if (type === 'raise') this.aggressor = p.id;
      if (this.street === 0) {
        if (type === 'raise') this.callers = 0;
        if (type === 'call') {
          if (this.raises) this.callers++;
          else this.limpers++;
        }
      }
      p.last = this.currentBet;
      this.seek(p.id);
    }
    advance() {
      if (this.state === 'showdown') return this.finish();
      if (this.state !== 'street') throw new Error('当前无法发牌');
      this.resetStreet();
      this.street++;
      this.deck.pop(); // burn
      for (let n = this.street === 1 ? 3 : 1; n > 0; n--) this.board.push(this.deck.pop());
      this.record(this.streetName, '', this.board);
      this.seek(this.button);
    }
    finish() {
      this.state = 'done';
      this.turn = -1;
      const remaining = this.seats.filter(live);
      this.reveal = remaining.length > 1;
      if (this.reveal) {
        for (const p of remaining) {
          const rank = evaluator.evaluate(this.board.concat(p.hole));
          this.ranks[p.id] = rank;
          this.record(p.name, rank.name, p.hole);
        }
      }
      const {pots,payouts} = splitPots(this.seats, this.button, this.ranks);
      this.pots = pots;
      this.payouts = payouts;
      this.seats.forEach(p => {
        p.stack += payouts[p.id];
        completeSample(p);
      });
      pots.forEach(({winners,amount}, i) => {
        const label = pots.length === 1 ? '底池' : i === 0 ? '主池' : '边池 ' + i;
        this.record(label, winners.map(id => this.seats[id].name).join('、') +
          (winners.length > 1 ? ' 平分 ' : ' 赢得 ') + amount.toLocaleString('en-US'));
      });
      for (const p of this.seats) if (payouts[p.id]) {
        this.record(p.name, '获得 ' + payouts[p.id].toLocaleString('en-US'));
      }
    }
  }

  globalThis.Holdem = {Table,splitPots};
  if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.Holdem;
})();
