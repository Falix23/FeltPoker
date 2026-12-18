'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Table } = require('../web/table.js');

const act = (table, ...moves) => {
  for (const move of moves) {
    table.act(typeof move === 'number' ? {type:'raise', to:move} : {type:move});
  }
};
const rival = (table, seat) => table.view().opponents.find(other => other.seat === seat);
const stats = ({hands, vpip, pfr, aggression}) => [hands, vpip, pfr, aggression];

test('position labels follow the blind order and stay fixed through folds', () => {
  for (const positions of [
    'BTN BB', 'BTN SB BB', 'CO BTN SB BB', 'HJ CO BTN SB BB', 'UTG HJ CO BTN SB BB',
    'UTG MP HJ CO BTN SB BB', 'UTG MP MP HJ CO BTN SB BB', 'UTG MP MP MP HJ CO BTN SB BB'
  ]) {
    const roles = positions.split(' ');
    const table = new Table({count:roles.length});
    for (let i = 0; i < roles.length - 1; i++) {
      const {dealt, seat, role, opponents} = table.view();
      assert.equal(dealt, roles.length);
      assert.equal(seat, i);
      assert.equal(role, roles[i]);
      assert.deepEqual(opponents.map(o => o.role), roles.slice(i + 1));
      act(table, 'fold');
    }
    table.start();
    const {seat, role, opponents} = table.view();
    assert.equal(seat, 1);
    assert.equal(role, roles[0]);
    for (const o of opponents) assert.equal(o.role, roles[(o.seat + roles.length - 1) % roles.length]);
  }
});

test('preflop limpers persist while callers reset on each raise and the aggressor resets on the flop', () => {
  const table = new Table({count:6});
  const timeline = () => {
    const {limpers, callers, aggressor, aggressorRole} = table.view();
    return [limpers, callers, aggressor, aggressorRole];
  };
  assert.deepEqual(timeline(), [0,0,null,null]);
  act(table,'call',60,'call');
  assert.deepEqual(timeline(), [1,1,1,'HJ']);
  act(table,160);
  assert.deepEqual(timeline(), [1,0,3,'BTN']);
  act(table,'fold','call');
  assert.deepEqual(timeline(), [1,1,3,'BTN']);
  assert.deepEqual(table.view().actions, [{street:0,type:'call',to:20,potBefore:30,size:20/30}]);
  assert.deepEqual(rival(table,1).actions, [{street:0,type:'raise',to:60,potBefore:50,size:40/70}]);
  assert.deepEqual(rival(table,5).actions, [{street:0,type:'call',to:160,potBefore:330,size:140/330}]);
  act(table,'call','fold','fold');
  table.advance();
  assert.deepEqual(timeline(), [1,2,null,null]);
  act(table,'check',300);
  assert.deepEqual(timeline(), [1,2,0,'UTG']);
  assert.deepEqual(rival(table,5).actions.at(-1), {street:1,type:'check',to:0,potBefore:610,size:0});
  assert.deepEqual(rival(table,0).actions.at(-1), {street:1,type:'raise',to:300,potBefore:610,size:300/610});
});

test('statistics update only at settlement and exclude forced blind payments', () => {
  const table = new Table({count:3});
  const neutral = [0,0.30,0.18,0.35];
  assert.deepEqual(stats(rival(table,1)), neutral);
  act(table,60,'call','call');
  table.advance();
  act(table,'check',100,'call',250);
  assert.deepEqual(stats(rival(table,1)), neutral);
  act(table,'fold','fold');
  assert.equal(table.state, 'done');
  table.start();
  assert.deepEqual(stats(rival(table,0)), [1,1,1,0]);
  assert.deepEqual(stats(rival(table,2)), [1,1,0,0.5]);
  assert.deepEqual(rival(table,0).actions, []);
  act(table,'call');
  assert.deepEqual(stats(rival(table,1)), [1,1,0,0.5]);
  act(table,'fold','check');
  table.advance();
  act(table,40,'fold');
  table.start();
  assert.deepEqual(stats(rival(table,0)), [2,0.5,0.5,1/3]);
  assert.deepEqual(stats(rival(table,1)), [2,1,0,1/3]);
  const fresh = new Table({count:2});
  act(fresh,'fold');
  fresh.start();
  assert.deepEqual(stats(rival(fresh,0)), [1,0,0,0.35]);
});

test('short all-ins normalize to calls or raises and exclude uncovered chips from pot odds', () => {
  const table = new Table({count:5});
  table.hand = 0;
  [900,180,140,100,240].forEach((stack,i) => { table.seats[i].stack = stack; });
  table.start();
  assert.equal(table.view().effectiveStack,240);
  act(table,'fold');
  assert.equal(table.view().effectiveStack,180);
  act(table,'allin','allin');
  const v = table.view();
  assert.equal(v.call,90);
  assert.equal(v.pot,350);
  assert.equal(v.eligiblePot,230);
  assert.equal(v.effectiveStack,100);
  assert.deepEqual(rival(table,1).actions,[{street:0,type:'raise',to:180,potBefore:30,size:160/50}]);
  assert.deepEqual(rival(table,2).actions,[{street:0,type:'call',to:140,potBefore:210,size:140/210}]);
  assert.equal(v.aggressor,1);
  act(table,'allin');
  assert.equal(table.view().effectiveStack,180);
  assert.equal(table.view().canRaise,false);
  act(table,'call');
  while (table.state!=='done') table.advance();
  assert.equal(table.pots[0].amount, v.eligiblePot + v.call + 80);
});

test('public snapshot has no access to other hands and cannot mutate the live table', () => {
  const table = new Table({count:4});
  act(table,60,'call','fold','call');
  table.advance();
  act(table,'check');
  const before = table.view();
  assert.deepEqual(before.opponents.map(o => o.seat),[1,3]);
  for (const o of before.opponents) {
    assert.deepEqual(Object.keys(o).sort(),
      ['actions','aggression','bet','hands','pfr','role','seat','stack','total','vpip']);
  }
  table.seats[1].hole.reverse();
  table.seats[2].hole.reverse();
  table.deck.reverse();
  assert.deepEqual(table.view(), before);
  const edited = table.view();
  edited.actions[0].to = 999;
  edited.opponents[0].actions[0].size = -1;
  edited.opponents[0].stack = 0;
  edited.opponents.pop();
  assert.deepEqual(table.view(), before);
});
