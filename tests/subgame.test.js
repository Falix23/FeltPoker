'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {solve} = require('../web/subgame.js');

test('pot-size polar river game mixes bluffs and bluff-catches', () => {
  // Equal mass of nuts and air against one bluff catcher. Indifference
  // requires one bluff for two value bets and a 50% call frequency.
  const game=solve({buckets:2,pot:100,call:0,extra:[100],iterations:1500,
    cells:[{i:0,j:0,mass:0.5,equity:0},{i:1,j:0,mass:0.5,equity:1}]});
  assert.ok(game.policy(1)[1]>.98);
  assert.ok(Math.abs(game.policy(0)[1]-.5)<.045);
  assert.ok(Math.abs(game.callFrequency(0,0)-.5)<.045);
});

test('facing a bet uses pot odds and a valid distribution at every bucket', () => {
  const game=solve({buckets:3,pot:300,call:100,extra:[],
    cells:[.23,.27,.8].map((equity,i)=>({i,j:0,mass:1,equity}))});
  assert.ok(game.policy(0)[0]>.99);
  assert.ok(game.policy(1)[1]>.99);
  for (let i=0;i<3;i++) {
    const d=game.policy(i);
    assert.ok(d.every(p=>p>=0 && p<=1));
    assert.ok(Math.abs(d[0]+d[1]-1)<1e-9);
  }
});
