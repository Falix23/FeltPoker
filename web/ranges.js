// Range model for advanced and professional play. The input is Table.view();
// all private hands except the acting seat's are hypothetical.
(() => {
  'use strict';
  const evaluator = globalThis.PokerEval || require('./evaluator.js');
  const opening = globalThis.Preflop || require('./preflop.js');
  const game = globalThis.BettingGame || require('./subgame.js');
  const ranks = '23456789TJQKA';
  const deck = [...ranks].flatMap(rank=>[...'cdhs'].map(s=>rank+s));
  const clamp = (v,a=0,b=1) => Math.max(a,Math.min(b,v));
  const bins = 8;
  const bucket = share => Math.min(bins-1,Math.floor(share*bins));

  // Discount the value of made hands when there are streets left to play.
  // Draws count only if at least one private card helps make the draw.
  function potential(hole, board) {
    if (board.length===5) return 0;
    let mask = 0, shared = 0;
    const suits = {h:0,d:0,c:0,s:0};
    for (const c of board) {
      shared |= 2 << ranks.indexOf(c[0]);
      suits[c[1]]++;
    }
    mask = shared;
    for (const c of hole) {
      mask |= 2 << ranks.indexOf(c[0]);
      suits[c[1]]++;
    }
    if (mask & 8192) mask |= 1;
    if (shared & 8192) shared |= 1;
    const flush = hole.some(c=>suits[c[1]]===4);
    let outs = 0;
    for (let run=31;run<=31<<9;run<<=1) {
      const missing = run & ~mask;
      if (!missing) return 0;
      if (!(missing & (missing-1)) && (run & mask & ~shared)) outs |= missing;
    }
    const straight = !outs ? 0 : outs & (outs-1) ? .30 : .15;
    return Math.min(.54,(straight+(flush ? .34 : 0))*(board.length===3?1:.57));
  }

  function handsOn(board, hole) {
    const pool=deck.filter(c=>!board.includes(c));
    const combos=[];
    let actual;
    for(let i=0;i<pool.length;i++) for(let j=i+1;j<pool.length;j++) {
      const pair=[pool[i],pool[j]];
      const combo={i,j,pair,power:[opening.strength(pair)]};
      if (hole.includes(pair[0]) && hole.includes(pair[1])) actual=combo;
      combos.push(combo);
    }
    // Rank every legal combo vs the board as it looked at each decision.
    for(let n=3;n<=board.length;n++) {
      const publicCards = board.slice(0,n);
      for(const h of combos) h.score=evaluator.score(publicCards.concat(h.pair));
      combos.sort((a,b)=>a.score-b.score);
      for (let i=0,end; i<combos.length; i=end) {
        end=i+1;
        while(end<combos.length && combos[end].score===combos[i].score) end++;
        const pct=(i+end)/(2*combos.length);
        for(let k=i;k<end;k++) {
          const h=combos[k], outs=potential(h.pair,publicCards);
          h.power.push(pct+(1-pct)*outs);
          h.draw=outs;
          h.bin=bucket(h.power[n-2]);
        }
      }
    }
    return {pool,combos,actual};
  }

  // Likelihood of public action history given a candidate hand. Shrink
  // individual player statistics toward the position prior for small samples.
  function range(combos, opponent, dealt) {
    const {role,actions=[]}=opponent;
    const confidence=(opponent.hands||0)/((opponent.hands||0)+24);
    const prior=dealt===2 ? .68 :
      ({BTN:.45,CO:.33,HJ:.26,UTG:.17,MP:.21,SB:.43,BB:.48}[role] || .30);
    const blend=(base,x)=>base+confidence*((x??base)-base);
    const loose=clamp(blend(prior,opponent.vpip),.09,.92);
    const pfr=clamp(blend(prior*.68,opponent.pfr),.06,.8);
    const aggr=blend(.35,opponent.aggression);
    const cumulative=new Float64Array(combos.length);
    let mass=0;
    for (let k=0;k<combos.length;k++) {
      const h=combos[k];
      let weight=1;
      for(const a of actions) {
        const p=h.power[a.street];
        if (!a.street) {
          if (a.type==='check') weight*=p>.93 ? .27 : 1;
          else {
            const width=(a.type==='raise'?pfr:loose)/Math.max(1,Math.sqrt(a.to/(a.potBefore || 1)));
            const cutoff=1-width;
            weight*=.035+.965/(1+Math.exp(21*(cutoff-p)));
            if(a.type==='call' && p>.96) weight*=.42;
          }
        } else if (a.type==='raise') {
          const size=clamp(a.size,0,2);
          const cutoff=.60+.13*size-(aggr-.35)*.45;
          const value=1/(1+Math.exp(16*(cutoff-p)));
          const bluff=(.08+aggr*.36)/(1+size)*(1-p);
          weight*=.02+value+bluff;
        } else if(a.type==='call') {
          const threshold=.3+.35*clamp(a.size);
          weight*=(.045+1/(1+Math.exp(12*(threshold-p))))*(p>.93 ? .54 : 1);
        } else {
          weight*=1-.58*aggr*p;
        }
      }
      mass+=Math.max(1e-8,weight);
      cumulative[k]=mass;
    }
    return {combos,cumulative,mass};
  }

  function sample({combos,cumulative,mass}, used, rng) {
    for(let retry=0;retry<24;retry++) {
      const target=rng()*mass;
      let lo=0, hi=combos.length-1;
      while(lo<hi) {
        const mid=(lo+hi)>>1;
        if (cumulative[mid]<target) lo=mid+1; else hi=mid;
      }
      const h=combos[lo];
      if (!used[h.i] && !used[h.j]) return h;
    }
    // Terminate even for a degenerate RNG or a heavily blocked range.
    return combos.find(h=>!used[h.i] && !used[h.j]);
  }

  function estimate(v, rng, solve) {
    const {pool,combos,actual}=handsOn(v.board,v.hole);
    const used=new Uint8Array(pool.length);
    const dealt=v.dealt || v.players;
    const rivals=v.opponents || Array.from({length:v.players-1},()=>({}));
    const villain=rivals.map(p=>range(combos,p,dealt));
    const own=solve && range(combos,v,dealt);
    const cards = v.board.slice(), other=[];
    let wins=0, losses=0, ties=0;
    const trials=solve?640:360;
    const matrix=new Map();
    const specific=Array.from({length:bins},()=>({count:0,sum:0}));
    // In the reduced game all opponents are represented by the strongest
    // current bucket. Actual multiway outcomes still include every holding.
    for (let n=0; n<trials+(solve?1600:0); n++) {
      used.fill(0);
      const hero=n<trials ? actual : sample(own,used,rng);
      used[hero.i]=used[hero.j]=1;
      let j=0;
      for(let k=0;k<rivals.length;k++) {
        const h=sample(villain[k],used,rng);
        other[k]=h;
        used[h.i]=used[h.j]=1;
        j=Math.max(j,h.bin);
      }
      for(let k=v.board.length;k<5;k++) {
        // Uniform rank among unused cards avoids bias next to blocked cards.
        const remaining=pool.length-2*(other.length+1)-(k-v.board.length);
        let nth=Math.floor(rng()*remaining);
        for(let i=0;i<pool.length;i++) {
          if (!used[i] && nth--===0) { cards[k]=pool[i]; used[i]=1; break; }
        }
      }
      function score(h) {
        if(v.board.length===5) return h.score;
        cards[5]=h.pair[0]; cards[6]=h.pair[1];
        return evaluator.score(cards);
      }
      const value=score(hero);
      let split=1;
      for(const h of other) {
        const rival=score(h);
        if(rival>value) {split=0; break;}
        if(rival===value) split++;
      }
      const payoff=split ? 1/split : 0;
      if(n<trials) {
        wins+=payoff;
        losses+=Number(!split);
        ties+=Number(split>1);
        specific[j].count++;
        specific[j].sum+=payoff;
      } else {
        const key=hero.bin*bins+j;
        const cell=matrix.get(key)||{i:hero.bin,j,mass:0,sum:0};
        cell.mass++;
        cell.sum+=payoff;
        matrix.set(key,cell);
      }
    }
    // Blend the acting hand's conditional equity into its abstraction bucket.
    // Sparse off-range holdings get a small positive weight in the subgame.
    if(solve) for(let j=0;j<bins;j++) {
      const info=specific[j];
      if (!info.count) continue;
      const key=actual.bin*bins+j;
      const cell=matrix.get(key)||{i:actual.bin,j,mass:0,sum:0};
      const prior=Math.min(4,cell.mass);
      const sum=cell.sum*prior/Math.max(1,cell.mass)+info.sum;
      cell.mass+=info.count*.04;
      cell.sum=cell.mass*sum/(prior+info.count);
      matrix.set(key,cell);
    }
    const cells=Array.from(matrix.values(),c=>({...c,equity:c.sum/c.mass}));
    return {equity:wins/trials,losses,ties,trials,draw:actual.draw,bin:actual.bin,cells};
  }

  function sizes(v, pot) {
    if (!v.canRaise) return [];
    const cap=Math.min(v.maxRaiseTo,v.effectiveStack??v.maxRaiseTo);
    const min=Math.min(v.minRaiseTo,v.maxRaiseTo);
    if (cap<=v.currentBet) return [];
    const targets=new Set();
    const fractions=v.call ? [.55,1] : [.35,.82];
    for (const f of fractions) {
      const to=Math.max(min,Math.min(cap,Math.round(v.currentBet+(pot+v.call)*f)));
      targets.add(to);
    }
    return [...targets];
  }

  function decide(v,rng) {
    const pot=v.eligiblePot??v.pot;
    const targets=sizes(v,pot);
    const passive={type:v.call?'call':'check'};
    const fold={type:'fold'};
    const raise=to=>to===v.maxRaiseTo?{type:'allin'}:{type:'raise',to};
    const price=v.call/(pot+v.call);
    const pro=v.difficulty==='pro';
    const locked=v.opponents?.some(p=>p.stack===0);
    const solve=pro && targets.length>0 && !locked;
    const info=estimate(v,rng,solve);
    const {equity,losses,ties,trials}=info;
    if(ties===trials) return passive;
    if(!targets.length) return losses && equity<price ? fold : passive;
    const large=targets[targets.length-1];
    if(!losses && !ties) return raise(large);

    if(solve) {
      // Fold/call and two discrete bet sizes. On earlier streets the rollout
      // approximates all future play by running the board out without betting.
      const extra=targets.map(to=>Math.min(to,v.effectiveStack??to)-v.currentBet);
      const policy=game.solve({buckets:bins,cells:info.cells,pot,call:v.call,extra}).policy(info.bin);
      let pick=rng();
      let action=0;
      while(action<policy.length-1 && pick>=policy[action]) pick-=policy[action++];
      if (action===0 && v.call) return !losses || equity>price+.14 ? passive : fold;
      const index=action-(v.call?2:1);
      if(index<0) return v.call && equity+.08<price ? fold : passive;
      // A collective opponent overstates fold equity in large multiway pots.
      if(v.players>2 && equity<.5 && rng()>1/(v.players-1)) return equity<price?fold:passive;
      return raise(targets[index]);
    }
    // Advanced: pot odds, position, public opponent tendencies and draw quality.
    // Use this conservative policy for protected pots, where a bluff cannot
    // win the entire pot because at least one player is already all-in.
    const position=v.position??.5;
    const foes=v.opponents||[];
    const pressure=foes.reduce((s,o)=>s+((o.aggression??.35)-.35)*(o.hands||0)/((o.hands||0)+20),0)/Math.max(1,foes.length);
    const margin=(v.board.length===5 ? .01 : .07)*(1-position) - .1*pressure;
    if(v.call && losses && equity<price+margin) return fold;
    const value=v.raises ? .78+.04*Math.min(3,v.raises) : .38+.43/v.players;
    const semiBluff=!locked && !v.raises && v.players<=3 && info.draw>.10;
    const chance=equity>=value ? .76+Math.min(.21,equity-value) :
      semiBluff ? .12+.37*info.draw+.11*position : !locked && v.players===2 && !v.call && equity<.25 ? .09*position : 0;
    if(rng()>=chance) return passive;
    return raise(equity>.82 || rng()<.42 ? large : targets[0]);
  }

  globalThis.Postflop = Object.freeze({decide,estimate});
  if(typeof module!=='undefined' && module.exports) module.exports=globalThis.Postflop;
})();
