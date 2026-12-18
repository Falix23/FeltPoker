'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { decide } = require('../web/bot.js');
const { Table } = require('../web/table.js');

function seeded(seed) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
}

const opening = {
  hole: ['Ah', 'Ad'], board: [], players: 6, seat: 1, stack: 2000, bet: 0,
  pot: 30, bb: 20, currentBet: 20, call: 20, minRaiseTo: 40, maxRaiseTo: 2000,
  canRaise: true, position: 0.5, raises: 0
};

test('preflop distinguishes strong hands, weak hands, and a free option', () => {
  const weak = { ...opening, hole: ['7s', '2h'] };
  assert.equal(decide(weak, seeded(1)).type, 'fold');
  assert.equal(decide({ ...weak, call: 0, bet: 20, stack: 1980 }, seeded(1)).type, 'check');
  assert.equal(decide(opening, seeded(1)).type, 'raise');
  assert.equal(decide({ ...opening, canRaise: false }, seeded(1)).type, 'call');
  assert.equal(decide({ ...opening, stack: 31, maxRaiseTo: 31 }, seeded(1)).type, 'allin');
});

test('river decisions account for locked wins, split pots and missed draws', () => {
  const river = {
    ...opening, players: 2, stack: 200, maxRaiseTo: 200, call: 200,
    pot: 300, currentBet: 200, raises: 1, canRaise: false, board: ['Jh', 'Th', 'Qh', 'Kh', '4s']
  };
  const weak = { ...river, hole: ['2c', '3d'] };
  assert.equal(decide(river, seeded(1234)).type, 'call');
  assert.equal(decide(weak, seeded(1234)).type, 'fold');
  assert.equal(decide({ ...weak, board: ['Jh', 'Th', 'Qh', 'Kh', 'Ah'] }, seeded(1234)).type, 'call');
});

test('all actions from a read-only view are legal at every table size and stack depth', () => {
  const random = seeded(890);
  const actions = new Set();
  for (let count = 2; count <= 9; count++) {
    for (const buyIn of [2, 13, 37, 2000, 9999999]) {
      const table = new Table({ count, buyIn, bb: Math.min(11, buyIn) }, random);
      for (let hand = 0; hand < 8; hand++) {
        let steps = 0;
        while (table.state !== 'done') {
          assert.ok(++steps < 300);
          if (table.state !== 'act') { table.advance(); continue; }
          const view = Object.freeze(table.view());
          Object.freeze(view.hole);
          Object.freeze(view.board);
          const action = decide(view, random);
          actions.add(action.type);
          if (action.type === 'fold') assert.ok(view.call);
          table.act(action);
        }
        assert.equal(table.seats.reduce((sum, seat) => sum + seat.stack, 0), count * buyIn);
        if (table.complete) break;
        if (hand < 7) table.start();
      }
    }
  }
  assert.deepEqual([...actions].sort(), ['allin', 'call', 'check', 'fold', 'raise']);
});
