(function () {
  'use strict';

  const evaluator = globalThis.PokerEval || require('./evaluator.js');
  const preflop = globalThis.Preflop || require('./preflop.js');
  const postflop = globalThis.Postflop || require('./ranges.js');
  const ranks = '23456789TJQKA';
  const deck = [...ranks].flatMap(rank => [...'cdhs'].map(suit => rank + suit));

  // Per-seat tendencies: how freely this player enters pots, how often they bet.
  const styles = [
    [0.6, 0.68], [-1.0, 0.80], [1.5, 0.53], [0.1, 0.86],
    [-1.4, 0.63], [1.0, 0.78], [-0.4, 0.74], [0.3, 0.58]
  ];

  // Approximate opening strength. Paired hands range from 21 (22) to 34 (AA).
  function startingStrength(hole) {
    const [a, b] = hole.map(card => ranks.indexOf(card[0]) + 2);
    const hi = Math.max(a, b), lo = Math.min(a, b);
    if (hi === lo) return 19 + hi * 1.1;
    const suited = hole[0][1] === hole[1][1];
    const connected = Math.max(0, (4 - (hi - lo)) / 3);
    const highBonus = hi === 14 ? 2 : hi === 13 ? 0.7 : 0;
    const suitedBonus = suited ? 2 + connected * Math.max(0, 11 - lo) * 0.75 : 0;
    return hi * 1.15 + lo * 0.75 + highBonus + (lo >= 10 ? 0.6 : 0)
      + connected * 1.4 + suitedBonus;
  }

  // Complete the board and deal unknown hands from the unseen cards only.
  // Reusing the shuffled deck keeps a turn inexpensive even at a full table.
  function estimateShare({ hole, board, players }, random) {
    const unseen = deck.filter(card => !hole.includes(card) && !board.includes(card));
    const cards = board.slice();
    const trials = Math.max(120, Math.ceil(540 / players));
    let share = 0, losses = 0;
    for (let sample = 0; sample < trials; sample++) {
      let remaining = unseen.length;
      function draw() {
        const index = Math.floor(random() * remaining);
        const card = unseen[index];
        unseen[index] = unseen[--remaining];
        unseen[remaining] = card;
        return card;
      }
      for (let i = board.length; i < 5; i++) cards[i] = draw();
      cards[5] = hole[0];
      cards[6] = hole[1];
      const score = evaluator.score(cards);
      let tied = 1;
      for (let opponent = 1; opponent < players; opponent++) {
        cards[5] = draw();
        cards[6] = draw();
        const other = evaluator.score(cards);
        if (other > score) { tied = 0; break; }
        if (other === score) tied++;
      }
      if (tied) share += 1 / tied;
      else losses++;
    }
    return { equity: share / trials, losses };
  }

  function raise(view, random) {
    const fraction = view.board.length ? 0.4 + 0.42 * random() : 0.56 + 0.28 * random();
    const target = view.currentBet + (view.pot + view.call) * fraction;
    const unit = Math.max(1, Math.floor(view.bb / 2));
    const to = Math.max(view.minRaiseTo, Math.round(target / unit) * unit);
    if (to >= view.maxRaiseTo || to - view.bet >= 0.74 * view.stack) return { type: 'allin' };
    return { type: 'raise', to };
  }

  function decide(view, random = Math.random) {
    if (view.difficulty === 'advanced' || view.difficulty === 'pro') {
      return view.board.length ? postflop.decide(view, random) : preflop.decide(view, random);
    }
    // The original table is the casual mode. It treats unknown hands as random.
    return casual(view, random);
  }

  function casual(view, random) {
    const { seat, call, pot, bb, players, raises, position, canRaise } = view;
    const [looseness, aggression] = styles[seat - 1] || styles[0];
    const passive = { type: call ? 'call' : 'check' };
    const odds = call / Math.max(1, pot + call);
    const rivals = Math.max(1, players - 1);
    const adjustment = looseness + (position - 0.5) * 2 + (random() - 0.5) * 2.5;
    if (!view.board.length) {
      const strength = startingStrength(view.hole);
      // Defend wider short-handed and when the cost to see a flop is tiny.
      const pressure = 2.5 * Math.log2((1 + call / bb) / 2) + raises;
      const threshold = 22 - 6 / rivals + pressure - adjustment - Math.max(0, 0.16 - odds) * 25;
      if (call && odds > 0.04 && strength < Math.min(31.5, threshold)) return { type: 'fold' };
      const open = 26 - 6 / rivals - adjustment;
      const value = raises ? Math.min(33.2, Math.max(open, threshold) + 2 + raises) : open;
      if (canRaise && strength >= value && random() < aggression + (strength - value) * 0.05) {
        return raise(view, random);
      }
      return passive;
    }

    const { equity, losses } = estimateShare(view, random);
    // A bettor usually has a stronger hand than a random opponent. Increase
    // the margin for costly calls, while accounting for possible split pots.
    const margin = 0.29 + 0.42 / players + 0.13 * raises - adjustment * 0.06;
    if (call && losses && equity < Math.min(0.8, odds * (1 + margin))) return { type: 'fold' };
    if (!canRaise) return passive;
    const value = raises ? Math.min(0.96, 0.55 + 0.5 / players + raises * 0.06)
      : 0.28 + 0.7 / players - adjustment * 0.025;
    const steal = !call && !raises ? (0.05 + position * 0.14) / rivals : 0;
    if (random() < (equity >= value ? aggression + (equity - value) * 0.55 : steal)) {
      return raise(view, random);
    }
    return passive;
  }

  globalThis.PokerBot = Object.freeze({ decide });
  if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.PokerBot;
})();
