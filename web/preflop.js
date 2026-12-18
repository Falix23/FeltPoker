// Position-based opening and defence model. Ranges are hand-tuned, not solver output.
(function () {
  'use strict';

  const ranks = 'AKQJT98765432';
  // Smaller priorities open earlier. Upper triangle is suited, lower is offsuit.
  // This is a ranking of playability, not an estimate of all-in equity.
  const priority = [
    //   A   K   Q   J   T   9   8   7   6   5   4   3   2
    [    1,  4,  7, 10, 15, 23, 27, 31, 37, 22, 28, 32, 36 ], // A
    [    6,  2, 11, 14, 19, 30, 41, 45, 50, 53, 58, 63, 67 ], // K
    [   12, 18,  3, 16, 21, 35, 48, 57, 66, 72, 79, 86, 91 ], // Q
    [   20, 29, 33,  5, 17, 26, 47, 60, 74, 83, 92,100,107 ], // J
    [   34, 38, 43, 44,  8, 24, 39, 54, 70, 90,101,110,117 ], // T
    [   52, 59, 64, 61, 56,  9, 25, 46, 68, 82,102,115,128 ], // 9
    [   55, 71, 77, 84, 78, 73, 13, 40, 49, 76, 96,116,135 ], // 8
    [   62, 85, 93,104, 99, 98, 81, 20, 42, 51, 80,105,136 ], // 7
    [   69, 89,109,122,120,118,106, 94, 28, 45, 65, 87,112 ], // 6
    [   57, 97,119,133,140,132,125,108, 95, 33, 54, 75,103 ], // 5
    [   67,113,130,146,153,149,144,129,111,114, 38, 88,121 ], // 4
    [   77,123,143,157,161,160,155,152,139,126,137, 43,127 ], // 3
    [   88,131,148,158,165,164,163,166,154,145,151,159, 47 ]  // 2
  ];
  // Weight by the number of actual two-card combinations in each class.
  const percentiles = new Float64Array(169);
  const ordering = priority.flat().map((value, index) => ({value, index}));
  let seen = 0;
  for (const {index} of ordering.sort((a,b) => a.value - b.value)) {
    const row = Math.floor(index / 13), col = index % 13;
    const count = row === col ? 6 : row < col ? 4 : 12;
    percentiles[index] = 1 - (seen + count / 2) / 1326;
    seen += count;
  }

  function strength([a, b]) {
    const x = ranks.indexOf(a[0]), y = ranks.indexOf(b[0]);
    const high = Math.min(x, y), low = Math.max(x, y);
    return percentiles[a[1] === b[1] ? 13 * high + low : 13 * low + high];
  }

  const cap = (x, lo, hi) => Math.max(lo, Math.min(x, hi));
  const opens = {UTG:0.16, MP:0.19, HJ:0.23, CO:0.30, BTN:0.46, SB:0.43, BB:0.26};
  // Regress observed tendencies towards neutral until there is enough history.
  function read(opponents, aggressor, headsUp) {
    const samples = aggressor == null ? opponents : opponents.filter(p => p.seat === aggressor);
    const baseline = headsUp ? 0.38 : 0.2;
    let adjustment = 0;
    for (const p of samples) {
      const n = p.hands || 0;
      const activity = aggressor == null ? (baseline + 0.12) - p.vpip : p.pfr - baseline;
      adjustment += (n / (n + 18)) * cap(activity || 0, -0.2, 0.25);
    }
    return adjustment / Math.max(samples.length, 1);
  }

  function raise(v, jam) {
    const {bb, raises, currentBet, minRaiseTo, maxRaiseTo, effectiveStack = maxRaiseTo} = v;
    const blind = v.role === 'BB' || v.role === 'SB';
    let size;
    if (!raises) {
      const opening = effectiveStack <= 25 * bb ? 2 : blind ? 3 : v.role === 'BTN' ? 2.4 : 2.25;
      size = bb * (opening + (v.limpers || 0));
    } else {
      const multiple = raises === 1 ? (blind ? 3.8 : 3.05) : (blind ? 2.45 : 2.2);
      size = currentBet * (multiple + (v.callers || 0) * 0.85);
    }
    const to = Math.max(minRaiseTo, Math.round(size));
    if (jam || to >= 0.62 * effectiveStack) {
      // Do not wager more than every rival can match, except for a required minimum.
      size = Math.max(minRaiseTo, effectiveStack);
    } else size = to;
    return size >= maxRaiseTo ? {type:'allin'} : {type:'raise', to:size};
  }

  function decide(v, random = Math.random) {
    const {hole, raises, bb, bet, call, currentBet, players, dealt = players,
      effectiveStack = v.maxRaiseTo, limpers = 0, callers = 0, opponents = []} = v;
    const role = v.role || (v.position >= 0.9 ? 'BTN' : 'MP');
    const headsUp = dealt === 2;
    const pro = v.difficulty === 'pro';
    const depth = effectiveStack / bb;
    const bbDefence = role === 'BB';
    const opening = opens[role];
    const tendency = read(opponents, v.aggressor, headsUp) * (pro ? 0.52 : 1);
    const [a, b] = hole;
    const pair = a[0] === b[0], suited = a[1] === b[1];
    const ace = a[0] === 'A' || b[0] === 'A';
    const blocker = suited && ace && '2345'.includes(a[0] === 'A' ? b[0] : a[0]);
    const percentile = 1 - strength(hole);
    // Playable suited hands and small pairs lose implied odds at shallow depth.
    const speculative = pair || (suited && !ace);
    const short = cap((24 - depth) / 17, 0, 1);
    const rank = percentile * (1 + short * (ace || pair ? -0.21 : suited ? 0.32 : 0.1));
    const odds = call / Math.max(1, (v.eligiblePot ?? v.pot) + call);
    const passive = {type:call ? 'call' : 'check'};
    const fold = call ? {type:'fold'} : passive;
    const aggressive = jam => v.canRaise ? raise(v, jam) : passive;
    // Mix at the edge of each range, not just by varying bet sizes.
    function within(cutoff) {
      if (!pro) return rank <= cutoff;
      return random() < cap(0.5 + (cutoff - rank) / Math.max(0.006, cutoff * 0.35), 0, 1);
    }
    // Avoid turning an ordinary four-bet into a huge overbet with deep stacks.
    const commit = depth <= 18 || currentBet * 5 >= effectiveStack;
    if (pair && ace) return aggressive((raises >= 3 && commit) || (!raises && depth <= 10));
    if (headsUp && !v.canRaise && odds <= 0.25) return passive;

    if (!raises) {
      let enter = headsUp && role === 'BTN' ? 0.82 : opening;
      enter += tendency * 0.36;
      if (limpers) {
        enter += role === 'SB' ? 0.15 : speculative ? 0.09 : -0.025;
        if (speculative && depth >= 25) enter += 0.025 * Math.min(3, limpers);
      }
      const isolate = limpers ? Math.max(0.08, Math.min(0.27, opening * 0.76) - 0.025 * limpers) : enter;
      if (headsUp && role === 'BTN' && depth <= 4) enter = 1;
      if (!within(enter) && odds > 0.075) return fold;
      if (depth <= 10) {
        const push = headsUp || role === 'SB' ? 0.55 : isolate * 1.08;
        if (within(push)) return aggressive(true);
        if (headsUp && (depth <= 4 || random() < 0.52)) return passive;
        return fold;
      }
      if (limpers && !within(isolate)) return passive;
      const limp = headsUp && !bbDefence ? 0.21 : role === 'SB' ? 0.18 : 0;
      if (rank > 0.045 && random() < limp) return passive;
      return aggressive(false);
    }

    const late = ['CO','BTN','SB'].includes(v.aggressorRole);
    const price = currentBet / bb;
    const invested = bet > bb;
    // Committed or shove spots: use the effective risk and contestable pot.
    if (price >= 18 || currentBet >= effectiveStack * 0.55 || raises >= 3) {
      const risk = Math.min(call / bb, depth);
      const wide = headsUp || late;
      let top = (wide ? 0.034 : 0.022) + (wide ? 1.65 : 0.94) / (risk + 1);
      if (headsUp && price <= 16) top = Math.max(top, 0.11 + 2.25 / (risk + 1));
      if (raises >= 3 && risk > 15) top *= 0.65;
      top *= (1 + tendency * 1.9) * (1 + Math.max(0, 0.42 - odds) * 4);
      if (odds < 0.19) top += (0.19 - odds) * 2;
      if (rank <= 0.01 || odds < 0.065 || within(top)) {
        return (rank < 0.021 || (rank < top * 0.67 && depth < 28)) ? aggressive(commit) : passive;
      }
      return fold;
    }

    let defend, value;
    if (raises === 1) {
      defend = bbDefence ? (headsUp ? 0.63 : late ? 0.51 : 0.34)
        : role === 'SB' ? (late ? 0.17 : 0.095) : 0.105 + v.position * 0.055 + (late ? 0.055 : 0);
      value = headsUp ? 0.135 : late ? 0.092 : 0.048;
      // Cheap closing action can justify defending a wide range in the big blind.
      defend *= Math.pow(2.5 / price, bbDefence ? 1.12 : 0.76);
      if (bbDefence && odds <= 0.25) defend += 0.085;
    } else {
      defend = invested ? (late ? 0.145 : 0.095) : 0.036;
      if (headsUp && invested) defend = 0.23;
      value = headsUp ? 0.055 : late ? 0.034 : 0.024;
      defend *= cap(Math.pow(8 / price, 0.72), 0.55, 1.5);
    }
    defend *= 1 + tendency * 1.35;
    value *= (1 + tendency) * cap(4 / price, 0.48, 1);
    if (callers) {
      defend *= speculative && depth >= 30 ? 1.19 : 0.84;
      value *= 0.82;
    }
    const bluff = pro && blocker && !callers && depth >= 28 && price <= (raises === 1 ? 4 : 11);
    if (bluff && random() < (raises === 1 ? 0.36 : 0.22)) return aggressive(false);
    if (rank < 0.014 || within(value)) {
      if (pro && rank > 0.017 && random() < 0.18) return passive;
      return aggressive(depth <= 18);
    }
    if (odds > 0.07 && !within(defend)) return fold;
    if (role === 'SB' && raises === 1 && !callers && random() < 0.45) return aggressive(false);
    return passive;
  }

  globalThis.Preflop = Object.freeze({strength, decide});
  if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.Preflop;
})();
