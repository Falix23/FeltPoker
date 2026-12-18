// A small zero-sum subgame for one betting decision. Private hands are bucketed.
// The first player can fold (when facing a bet), call/check or raise to one of
// the supplied sizes. The opponent sees the size and can fold or call.
// All continuations go straight to showdown. No full-game equilibrium is implied.
(() => {
  'use strict';

  // cells are the joint distribution of the two private hand buckets.
  // extra is the raise over a call; pot EXCLUDES the amount still to call.
  function solve({buckets, cells, pot, call, extra, iterations = 96}) {
    const base = call ? 2 : 1;
    const actions = base + extra.length;
    const hero = new Float64Array(buckets * actions);
    const villain = new Float64Array(buckets * extra.length * 2);
    const hr = new Float64Array(hero.length), vr = new Float64Array(villain.length);
    const average = new Float64Array(hero.length), response = new Float64Array(villain.length);
    const hg = new Float64Array(hero.length), vg = new Float64Array(villain.length);

    function strategy(regret, policy, width) {
      for (let start=0; start<regret.length; start+=width) {
        let sum = 0;
        for (let a=0; a<width; a++) sum += regret[start+a];
        for (let a=0; a<width; a++) policy[start+a] = sum ? regret[start+a]/sum : 1/width;
      }
    }
    function update(regret, gains, policy, sum, weight) {
      for (let i=0; i<regret.length; i++) {
        regret[i] = Math.max(0, regret[i] + gains[i]);
        sum[i] += weight * policy[i];
      }
    }
    for (let t=1; t<=iterations; t++) {
      strategy(hr,hero,actions);
      strategy(vr,villain,2);
      hg.fill(0); vg.fill(0);
      for (const {i,j,mass,equity} of cells) {
        const h = i*actions, v = j*extra.length*2;
        // Payoffs are net chips from this point on, relative to folding.
        const check = equity*(pot+call)-call;
        let value = hero[h+base-1]*check;
        hg[h+base-1] += mass*check;
        for (let k=0; k<extra.length; k++) {
          const b = v+2*k;
          const called = check + extra[k]*(2*equity-1);
          const bet = villain[b]*pot + villain[b+1]*called;
          const reach = hero[h+base+k];
          value += reach*bet;
          hg[h+base+k] += mass*bet;
          // Opponent maximizes the negative of the first player's payoff.
          vg[b]   += mass*reach*(bet-pot);
          vg[b+1] += mass*reach*(bet-called);
        }
        for (let a=0; a<actions; a++) hg[h+a] -= mass*value;
      }
      // Regret matching with non-negative cumulative regrets and linear averaging.
      update(hr,hg,hero,average,t);
      update(vr,vg,villain,response,t);
    }
    const weight = iterations*(iterations+1)/2;
    return {
      policy: i => Array.from(average.slice(i*actions,(i+1)*actions), x=>x/weight),
      callFrequency: (j,k) => response[(j*extra.length+k)*2+1]/weight
    };
  }
  globalThis.BettingGame = Object.freeze({solve});
  if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.BettingGame;
})();
