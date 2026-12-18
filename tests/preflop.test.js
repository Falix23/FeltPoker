'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {strength, decide} = require('../web/preflop.js');
const {Table} = require('../web/table.js');

const initial = Object.freeze({
  difficulty:'advanced', role:'UTG', dealt:9, seat:1, players:9,
  bet:0, bb:20, currentBet:20, pot:30, stack:2000, effectiveStack:2000,
  call:20, canRaise:true, minRaiseTo:40, maxRaiseTo:2000,
  limpers:0, callers:0, position:0.25, raises:0, opponents:[]
});
function move(cards, over = {}, roll = 0.5) {
  const hole = cards.split(' ');
  return decide({...initial,hole,...over}, () => roll);
}

test('the 1,326 equally likely hole combinations map to 169 weighted classes', () => {
  const deck = [...'cdhs'].flatMap(s => [...'23456789TJQKA'].map(r => r+s));
  const classes = new Set();
  let sum = 0;
  for (let i=0; i<51; i++) for (let j=i+1; j<52; j++) {
    const p = strength([deck[i], deck[j]]);
    assert.ok(p > 0 && p < 1);
    assert.equal(p, strength([deck[j], deck[i]]));
    classes.add(p);
    sum += p;
  }
  assert.equal(classes.size, 169);
  assert.ok(Math.abs(sum / 1326 - 0.5) < 1e-10);
  assert.ok(strength(['Ac','Ad']) > 0.997);
  assert.ok(strength(['Ks','Qs']) > strength(['Ks','Qh']));
  assert.ok(strength(['7d','2c']) < 0.02);
});

test('late positions open wider, isolation costs more, and short stacks can shove', () => {
  const btn = {role:'BTN', position:1, players:3};
  assert.equal(move('8h 6h').type, 'fold');
  assert.equal(move('8h 6h', btn).type, 'raise');
  assert.ok(move('As Kc', {limpers:2}).to > move('As Kc').to);
  assert.equal(move('Kh Ks', {effectiveStack:200, maxRaiseTo:200, stack:200}).type, 'allin');
  assert.equal(move('7h 2d', {role:'BB', limpers:2, bet:20, call:0}).type, 'check');
  assert.equal(move('As Ac', {raises:4, currentBet:500, canRaise:false}).type, 'call');
  assert.equal(move('As Ac', {raises:3, currentBet:500, maxRaiseTo:25000,
    stack:25000, effectiveStack:25000, minRaiseTo:800, call:500}).type, 'raise');
});

test('big blind accounts for both opener position and observed preflop activity', () => {
  const defend = {role:'BB', bet:20, pot:80, call:30, currentBet:50, raises:1,
    minRaiseTo:80, aggressor:0, aggressorRole:'UTG', position:0};
  assert.equal(move('8h 7s', defend).type, 'fold');
  assert.equal(move('8h 7s', {...defend, aggressorRole:'BTN'}).type, 'call');
  const opponent = pfr => ({...defend, opponents:[{seat:0, hands:80, pfr, vpip:0.5}]});
  assert.equal(move('Ks 8d', opponent(0.05)).type, 'fold');
  assert.equal(move('Ks 8d', opponent(0.42)).type, 'call');
});

test('pro mixes near boundaries and uses suited ace blockers for selected re-raises', () => {
  const pro = {difficulty:'pro'};
  assert.equal(move('Ah Td', pro, 0.04).type, 'raise');
  assert.equal(move('Ah Td', pro, 0.96).type, 'fold');
  assert.equal(move('Ah Td', {}, 0.04).type, 'fold');
  const defend = {role:'BB', bet:20, pot:80, call:30, currentBet:50, raises:1,
    minRaiseTo:80, aggressor:0, aggressorRole:'BTN', position:0};
  assert.equal(move('As 5s', {...pro, ...defend}, 0.1).type, 'raise');
  assert.equal(move('As 5s', {...pro, ...defend}, 0.9).type, 'call');
  assert.equal(move('As 5s', defend, 0.1).type, 'call');
});

test('advanced and pro take legal actions with no open-ended reraising loops', () => {
  let seed = 3711432;
  const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  for (const difficulty of ['advanced','pro']) {
    for (let count = 2; count <= 9; count++) {
      for (const buyIn of [2, 3, 15, 25, 124, 2000, 9999999]) {
        for (let i=0; i<12; i++) {
          const table = new Table({count, buyIn, bb:Math.min(10,buyIn)}, random);
          let steps = 0;
          while (table.state === 'act') {
            const view = Object.freeze({...table.view(), difficulty});
            const action = decide(view, random);
            assert.ok(++steps < 120);
            if (view.call === 0) assert.notEqual(action.type, 'fold');
            if (view.hole.every(card => card[0] === 'A')) assert.notEqual(action.type, 'fold');
            table.act(action);
          }
        }
      }
    }
  }
});
