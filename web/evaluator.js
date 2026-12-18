// A score is six hexadecimal digits: hand category, then five ranks in
// tie-break order. E.g. KKK44 is 0x6ddd44 and a wheel is 0x45432e.
// Suits never break ties. The same digits identify which cards to highlight.
(function () {
  'use strict';

  const RANKS = '23456789TJQKA';
  const SUITS = 'cdhs';
  const NAMES = ['高牌', '一对', '两对', '三条', '顺子', '同花', '葫芦', '四条', '同花顺'];
  const rankBit = rank => 1 << (rank - 2);
  const codes = Object.create(null);
  for (let s = 0; s < 4; s++) {
    for (let i = 0; i < 13; i++) codes[RANKS[i] + SUITS[s]] = (s << 13) | (1 << i);
  }

  // Cache the best five distinct ranks and best straight for each rank set.
  const top = new Uint32Array(1 << 13);
  const straight = new Uint32Array(1 << 13);
  for (let mask = 1; mask < top.length; mask++) {
    const rank = 33 - Math.clz32(mask);
    top[mask] = (rank << 16) | (top[mask ^ rankBit(rank)] >>> 4);
  }
  for (let high = 5; high <= 14; high++) {
    const run = high === 5 ? 0x100f : 31 << (high - 6);
    for (let mask = run; mask < top.length; mask++) {
      if ((mask & run) === run) straight[mask] = high === 5 ? 0x5432e : top[run];
    }
  }

  const highest = mask => top[mask] >>> 16;

  function score(cards) {
    if (!Array.isArray(cards) || cards.length < 5 || cards.length > 7) {
      throw new RangeError('需要 5 到 7 张牌');
    }
    const suits = [0, 0, 0, 0];
    // Each mask represents ranks seen at least this many times.
    let seen = 0, pairs = 0, trips = 0, quads = 0;
    for (let i = 0; i < cards.length; i++) {
      const code = codes[cards[i]];
      if (code === undefined) throw new TypeError('无效的牌');
      const suit = code >>> 13;
      const bit = code & 0x1fff;
      if (suits[suit] & bit) throw new RangeError('牌重复');
      suits[suit] |= bit;
      quads |= trips & bit;
      trips |= pairs & bit;
      pairs |= seen & bit;
      seen |= bit;
    }

    // With seven or fewer cards, a flush rules out a full house or quads.
    for (let s = 0; s < 4; s++) {
      const mask = suits[s];
      if (top[mask] & 0xf) {
        return straight[mask] ? (8 << 20) | straight[mask] : (5 << 20) | top[mask];
      }
    }
    if (quads) return (7 << 20) | (highest(quads) * 0x11110) | highest(seen ^ quads);

    const three = highest(trips);
    if (three) {
      const otherPairs = pairs ^ rankBit(three);
      if (otherPairs) return (6 << 20) | (three * 0x11100) | (highest(otherPairs) * 0x11);
    }
    if (straight[seen]) return (4 << 20) | straight[seen];
    if (three) return (3 << 20) | (three * 0x11100) | (top[seen ^ trips] >>> 12);
    if (pairs) {
      const first = highest(pairs);
      const second = (top[pairs] >>> 12) & 0xf;
      if (second) {
        const kicker = highest(seen ^ rankBit(first) ^ rankBit(second));
        return (2 << 20) | (first * 0x11000) | (second * 0x110) | kicker;
      }
      return (1 << 20) | (first * 0x11000) | (top[seen ^ pairs] >>> 8);
    }
    return top[seen];
  }

  function evaluate(cards) {
    const value = score(cards);
    const category = value >>> 20;
    const royal = category === 8 && ((value >>> 16) & 0xf) === 14;
    let pool = cards.slice();
    if (category === 5 || category === 8) {
      const suit = [...SUITS].find(s => cards.filter(c => c[1] === s).length >= 5);
      pool = cards.filter(c => c[1] === suit);
    }
    const best = [];
    for (let shift = 16; shift >= 0; shift -= 4) {
      const rank = RANKS[((value >>> shift) & 0xf) - 2];
      const index = pool.findIndex(card => card[0] === rank);
      best.push(pool.splice(index, 1)[0]);
    }
    return { score: value, category, name: royal ? '皇家同花顺' : NAMES[category], cards: best };
  }

  globalThis.PokerEval = Object.freeze({ evaluate, score });
  if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.PokerEval;
})();
