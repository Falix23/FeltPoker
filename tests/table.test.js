'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Table, splitPots } = require('../web/table.js');
const { score } = require('../web/evaluator.js');

function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

const add = numbers => numbers.reduce((total, n) => total + n, 0);
const chips = t => t.seats.map(p => p.stack);
const roles = t => [t.button, t.sbSeat, t.bbSeat];
const live = p => !p.out && !p.folded;
function act(t, ...actions) {
  for (const action of actions) {
    t.act(typeof action === 'number' ? {type: 'raise', to: action} : {type: action});
  }
}
function runOut(t) {
  for (let i = 0; i < 4 && t.state !== 'done'; i++) t.advance();
  assert.equal(t.state, 'done');
}

// Set up uneven stacks before posting either blind.
function open(stacks) {
  const t = new Table({count: stacks.length, bb: 20, buyIn: 200}, random(11));
  t.hand = 0;
  t.seats.forEach((p, i) => { p.stack = stacks[i]; });
  t.start();
  return t;
}

test('table validates seat counts, buy-ins and big blinds', () => {
  for (const count of [0, 1, 2.5, 10]) assert.throws(() => new Table({count}), RangeError);
  for (const buyIn of [1, 200.5, 10000000]) assert.throws(() => new Table({buyIn, bb: 2}), RangeError);
  for (const bb of [1, 5.5, 51]) assert.throws(() => new Table({buyIn: 50, bb}), RangeError);
  for (let n = 2; n <= 9; n++) {
    const t = new Table({count: n, buyIn: 1234, bb: 20});
    assert.equal(t.seats.length, n);
    assert.equal(t.turn, 0);
    assert.equal(t.pot, 30);
    assert.equal(t.view().call, n === 2 ? 10 : 20);
    assert.equal(t.seats[t.sbSeat].stack, 1224);
    assert.equal(t.seats[t.bbSeat].stack, 1214);
    assert.equal(t.seats[t.bbSeat].bet, 20);
  }
});

test('heads-up dealer posts the small blind and acts last after the flop', () => {
  const t = new Table({count: 2, buyIn: 1000, bb: 20}, random(42));
  assert.deepEqual(roles(t), [0,0,1]);
  act(t, 'fold');
  assert.equal(t.state, 'done');
  assert.equal(t.reveal, false);
  assert.deepEqual(t.payouts, [0,20]);
  assert.deepEqual(chips(t), [990,1010]);
  t.start();
  assert.deepEqual(roles(t), [1,1,0]);
  assert.equal(t.turn, 1);
  act(t, 'call');
  assert.equal(t.turn, 0);
  assert.equal(t.view().call, 0);
  assert.equal(t.view().minRaiseTo, 40);
  act(t, 'check');
  for (const cards of [3,4,5]) {
    assert.equal(t.state, 'street');
    t.advance();
    assert.equal(t.board.length, cards);
    assert.equal(t.turn, 0);
    assert.equal(t.pot, 40);
    assert.equal(t.view().minRaiseTo, 20);
    act(t, 'check');
    assert.equal(t.turn, 1);
    act(t, 'check');
  }
  assert.equal(t.state, 'showdown');
  t.advance();
  assert.equal(t.reveal, true);
  assert.equal(t.state, 'done');
  assert.equal(add(chips(t)), 2000);
  assert.equal(add(t.payouts), 40);
  t.start();
  assert.deepEqual(roles(t), [0,0,1]);
  assert.equal(t.hand, 3);
  assert.equal(t.turn, 0);
  assert.equal(t.board.length, 0);
  assert.deepEqual(t.payouts, [0,0]);
  assert.equal(t.reveal, false);
});

test('clockwise order, minimum raise changes, folds and uncalled chips', () => {
  const t = new Table({count: 5, buyIn: 1000, bb: 20}, random(43));
  assert.deepEqual(roles(t), [2,3,4]);
  assert.equal(t.view().minRaiseTo, 40);
  act(t, 70);
  assert.equal(t.view().minRaiseTo, 120);
  act(t, 'call', 'fold', 150);
  assert.equal(t.turn, 4);
  assert.equal(t.view().minRaiseTo, 230);
  act(t, 'fold');
  assert.equal(t.turn, 0);
  assert.equal(t.view().call, 80);
  act(t, 'call', 'call');
  assert.equal(t.pot, 470);
  t.advance();
  assert.equal(t.turn, 3);
  assert.equal(t.view().minRaiseTo, 20);
  act(t, 'check', 100, 'fold', 350, 'fold');
  assert.equal(t.state, 'done');
  assert.equal(t.reveal, false);
  assert.equal(t.pot, 670);
  assert.deepEqual(t.payouts, [0,0,0,670,0]);
  assert.deepEqual(chips(t), [750,850,1000,1420,980]);
  assert.deepEqual(t.ranks, {});
});

test('illegal actions and out-of-order transitions do not mutate the game', () => {
  const t = open([100,100,100]);
  const snapshot = JSON.stringify(t);
  for (const action of ['check', 'unknown', 30, 39, 40.5, 101, NaN]) {
    assert.throws(() => act(t, action));
    assert.equal(JSON.stringify(t), snapshot);
  }
  assert.throws(() => t.start());
  assert.throws(() => t.advance());
  assert.equal(JSON.stringify(t), snapshot);
  const view = t.view();
  view.hole.reverse();
  view.board.push('As');
  assert.equal(JSON.stringify(t), snapshot);
  act(t, 'call', 'call');
  assert.throws(() => act(t, 'call'));
  act(t, 'check');
  assert.equal(t.view(), null);
  assert.throws(() => act(t, 'check'));
});

test('multiple short all-ins reopen betting only after a full increase for that player', () => {
  for (const last of [39,40]) {
    const t = open([200,30,200,last,200,200]);
    act(t, 'call', 'allin', 'call', 'allin', 'call', 'call');
    assert.equal(t.turn, 0);
    assert.equal(t.view().canRaise, last === 40);
    assert.equal(t.view().minRaiseTo, last + 20);
    assert.equal(t.view().call, last - 20);
    if (last === 39) assert.throws(() => act(t, 59));
    act(t, 'call');
    assert.equal(t.turn, 2);
    assert.equal(t.view().canRaise, false);
    assert.throws(() => act(t, 'allin'));
    act(t, 'call');
    assert.equal(t.state, 'street');
    t.advance();
    assert.equal(t.view().canRaise, true);
    assert.equal(t.view().minRaiseTo, 20);
  }
});

test('short blinds, priced calls and automatic runouts with no further betting', () => {
  for (const stacks of [[7,100],[100,7]]) {
    const t = open(stacks);
    assert.equal(t.pot, 14);
    assert.equal(t.state, 'street');
    assert.equal(t.reveal, true);
    assert.equal(t.turn, -1);
    runOut(t);
    assert.equal(add(chips(t)), 107);
  }
  const t = open([100,12]);
  assert.equal(t.view().call, 2);
  assert.equal(t.view().canRaise, false);
  assert.throws(() => act(t, 'allin'));
  act(t, 'call');
  assert.equal(t.pot, 24);
  runOut(t);
  const three = open([100,100,7]);
  assert.equal(three.view().call, 20);
  act(three, 'call','call');
  assert.equal(three.pot, 47);
  three.advance();
  assert.equal(three.turn, 1);
  act(three, 20, 'fold');
  assert.equal(three.pot, 47);
  runOut(three);
  assert.deepEqual(three.pots.map(p => p.amount), [21,26]);
  assert.deepEqual(three.pots[1].winners, [1]);
  assert.equal(add(chips(three)), 207);
});

test('a short stack wins only covered money, with different winners for three side pots', () => {
  const t = open([41,79,100,173,200]);
  // Control the cards while the betting and settlement paths run normally.
  t.seats.forEach((p, i) => { p.hole = ['Ac Ad','Kc Kd','Qc Qd','9c 9d','7c 7d'][i].split(' '); });
  t.deck = '4d 2h 3d 8c 5s Ts 6s Jc'.split(' ').reverse();
  act(t, 'allin','allin','allin','allin','call');
  assert.equal(t.reveal, true);
  assert.equal(t.pot, 566);
  assert.deepEqual(chips(t), [0,0,0,0,27]);
  runOut(t);
  assert.deepEqual(t.pots, [
    {amount:205, winners:[0]}, {amount:152, winners:[1]},
    {amount:63, winners:[2]}, {amount:146, winners:[3]}
  ]);
  assert.deepEqual(t.payouts,[205,152,63,146,0]);
  assert.deepEqual(chips(t),[205,152,63,146,27]);
});

test('split main and side pots retain folded money and give odd chips left of the button', () => {
  const players = [51,51,51,25,25,0].map((total,id) => ({id,total,folded: id === 0,out: id === 5}));
  const ranks = [99,5,5,6,6,99].map(score => ({score}));
  const result = splitPots(players, 2, ranks);
  assert.deepEqual(result.pots, [{amount:125, winners:[3,4]}, {amount:78, winners:[1,2]}]);
  assert.deepEqual(result.payouts, [0,39,39,63,62,0]);
  assert.deepEqual(splitPots(players, 3, ranks).payouts, [0,39,39,62,63,0]);
});

test('royal flush on the board splits an all-in pot and keeps the match open', () => {
  const t = open([101,101,101]);
  t.seats.forEach((p, i) => { p.hole = ['Ac Ad','Kc Kd','Qc Qd'][i].split(' '); });
  t.deck = '2h Ts Js Qs 3h Ks 4h As'.split(' ').reverse();
  act(t, 'allin','allin','allin');
  runOut(t);
  assert.deepEqual(chips(t), [101,101,101]);
  assert.equal(t.complete, false);
  for (const rank of Object.values(t.ranks)) assert.equal(rank.name, '皇家同花顺');
  t.start();
  assert.deepEqual(roles(t), [1,2,0]);
});

test('big blind advances to the next surviving seat when the small blind busts', () => {
  const t = new Table({count:4,buyIn:100,bb:20}, random(7));
  assert.deepEqual(roles(t), [1,2,3]);
  act(t, 'fold','fold','allin','call');
  runOut(t);
  assert.deepEqual(chips(t), [100,100,0,200]);
  t.start();
  assert.deepEqual(roles(t), [1,3,0]);
  assert.equal(t.seats[2].out, true);
  assert.deepEqual(t.seats[2].hole, []);
});

test('all-in showdown ends the session on either elimination or victory', () => {
  for (const heroWins of [true,false]) {
    const t = open([100,100]);
    t.seats[0].hole = heroWins ? ['Ac','Ad'] : ['Kc','Kd'];
    t.seats[1].hole = heroWins ? ['Kc','Kd'] : ['Ac','Ad'];
    t.deck = '4d 2h 3d 8c 5s Ts 6s Jc'.split(' ').reverse();
    act(t, 'allin', 'allin');
    assert.equal(t.complete, false);
    runOut(t);
    assert.equal(t.complete, true);
    assert.deepEqual(chips(t), heroWins ? [200,0] : [0,200]);
    assert.throws(() => t.start());
    assert.throws(() => t.advance());
  }
});

function verifyState(t, total) {
  const dealt = t.seats.flatMap(p => p.hole);
  const cards = [...dealt, ...t.board, ...t.deck];
  assert.equal(new Set(cards).size, 52 - t.street);
  assert.equal(cards.length, 52 - t.street);
  assert.equal(t.board.length, [0,3,4,5][t.street]);
  const done = t.state === 'done';
  assert.equal(add(chips(t)) + (done ? 0 : t.pot), total);
  for (const p of t.seats) {
    assert.ok([p.bet, p.stack, p.total].every(n => n >= 0 && Number.isSafeInteger(n)));
    assert.ok(p.bet <= p.total);
    assert.equal(p.hole.length, p.out ? 0 : 2);
    assert.equal(p.initial, p.stack + p.total - t.payouts[p.id]);
    if (!live(p)) assert.equal(t.payouts[p.id], 0);
  }
  if (t.state === 'act') {
    const p = t.seats[t.turn];
    assert.ok(live(p) && p.stack > 0);
    const v = t.view();
    assert.equal(v.players, t.seats.filter(live).length);
    assert.ok(v.call >= 0 && v.call <= p.stack && v.minRaiseTo >= v.currentBet + t.bb);
    assert.ok(v.position >= 0 && v.position <= 1);
    if (v.canRaise) assert.ok(v.maxRaiseTo > v.currentBet);
  } else {
    assert.equal(t.turn, -1);
    assert.equal(t.view(), null);
  }
  if (done) {
    assert.equal(add(t.payouts), t.pot);
    assert.equal(add(t.pots.map(pot => pot.amount)), t.pot);
    assert.equal(t.complete, !t.seats[0].stack || t.seats[0].stack === total);
    const remaining = t.seats.filter(live);
    assert.equal(t.reveal, remaining.length > 1);
    const order = p => (p.id + t.seats.length - 1 - t.button) % t.seats.length;
    const payouts = t.seats.map(() => 0);
    let low = 0;
    for (const pot of t.pots) {
      const eligible = remaining.filter(p => p.total > low).sort((a,b) => order(a) - order(b));
      const high = Math.min(...eligible.map(p => p.total));
      const strength = p => t.reveal ? score([...t.board,...p.hole]) : 0;
      const best = Math.max(...eligible.map(strength));
      const winners = eligible.filter(p => strength(p) === best).map(p => p.id);
      assert.deepEqual(pot.winners, winners);
      assert.equal(pot.amount, add(t.seats.map(p => Math.max(0, Math.min(high,p.total)-low))));
      winners.forEach((id, i) => { payouts[id] += Math.ceil((pot.amount - i) / winners.length); });
      low = high;
    }
    assert.deepEqual(t.payouts, payouts);
  }
}

test('seeded multi-hand games preserve chip and card invariants through elimination', () => {
  for (let count = 2; count <= 9; count++) {
    for (const [buyIn,bb] of [[2,2],[17,5],[100,20],[1234,17],[9999999,2]]) {
      for (let i = 0; i < 5; i++) {
        const rng = random((count * 1000 + i) * 17 + buyIn);
        const t = new Table({count,buyIn,bb},rng);
        let steps = 0;
        for (;;) {
          assert.ok(++steps < 3000, 'game did not terminate');
          verifyState(t, count * buyIn);
          if (t.complete) break;
          if (t.state === 'done') {
            const nextBigBlind = t.next(t.bbSeat, p => p.stack > 0);
            t.start();
            assert.equal(t.bbSeat, nextBigBlind);
          } else if (t.state !== 'act') {
            t.advance();
          } else {
            const v = t.view();
            const r = rng();
            if (v.call && r < 0.2) act(t, 'fold');
            else if (v.canRaise && r > 0.85) act(t, 'allin');
            else if (v.canRaise && r > 0.64) {
              const extra = Math.floor(rng() * (v.pot + 1));
              act(t, Math.min(v.maxRaiseTo, v.minRaiseTo + extra));
            } else act(t, v.call ? 'call' : 'check');
          }
        }
      }
    }
  }
});
