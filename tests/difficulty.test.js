'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {Table} = require('../web/table.js');
const {decide} = require('../web/bot.js');
const {estimate} = require('../web/ranges.js');

function rng(seed) {
  return () => (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
}

const common = {
  seat:1, players:2, role:'BB', stack:1000, bet:0, pot:250, bb:10, currentBet:100,
  call:100, minRaiseTo:200, maxRaiseTo:1000, canRaise:true, position:1, raises:1,
  board:['8h','3s','2d','Tc','Qh'], hole:['Td','9d']
};
const opponent = {
  seat:0, role:'BTN', stack:1000, hands:50, vpip:.24, pfr:.16, aggression:.22,
  actions:[
    {street:0,type:'raise',to:30,potBefore:15,size:1},
    {street:2,type:'raise',to:40,potBefore:70,size:40/70},
    {street:3,type:'raise',to:100,potBefore:150,size:100/150}
  ]
};

test('public betting history changes weighted ranges, casual play remains independent', () => {
  const open={...common,opponents:[{...opponent,actions:[]}]};
  const pressure={...common,opponents:[opponent]};
  assert.ok(estimate(open,rng(8),false).equity > estimate(pressure,rng(8),false).equity+.25);
  assert.deepEqual(decide(open,rng(22)),decide(pressure,rng(22)));
  assert.equal(decide({...pressure,difficulty:'casual'},rng(1234)).type,'call');
  for(const difficulty of ['advanced','pro']) {
    assert.equal(decide({...pressure,difficulty},rng(1234)).type,'fold');
  }
});

test('professional model mixes actions and probabilities stay finite in a sparse range', () => {
  const view={...common,difficulty:'pro',opponents:[{...opponent,actions:[]}]};
  const actions=new Set();
  for (let i=0; i<24; i++) actions.add(decide(view,rng(i+2)).type);
  assert.ok(actions.has('raise') && actions.has('call'));
  const info=estimate(view,rng(13),true);
  assert.ok(info.cells.some(cell=>cell.i===info.bin));
  for(const cell of info.cells) assert.ok(cell.equity>=0 && cell.equity<=1 && cell.mass>0);
});

test('all modes respect a locked pot, the nuts and a royal flush on board', () => {
  for(const difficulty of ['casual','advanced','pro']) {
    const v={...common,difficulty,board:['Ah','Th','Jh','Qh','2s'],canRaise:false};
    assert.equal(decide({...v,hole:['Kh','8d']},rng(0)).type,'call');
    assert.equal(decide({...v,hole:['7d','3s']},rng(0)).type,'fold');
    assert.equal(decide({...v,board:['Ah','Th','Jh','Qh','Kh'],hole:['2c','3c']},rng(0)).type,'call');
  }
});

test('all modes support mixed stacks and multiway boards through complete hands', () => {
  for (const difficulty of ['casual','advanced','pro']) {
    const random=rng(451);
    let postflop=0;
    for (let count=2;count<=9;count++) {
      for(const buyIn of [2,41,2000,9999999]) {
        const t=new Table({count,buyIn,bb:Math.min(buyIn,20)},random);
        for(let n=0;n<4;n++) {
          if(n) t.start();
          let steps=0;
          while(t.state!=='done') {
            assert.ok(++steps<500);
            if(t.state!=='act') {t.advance(); continue;}
            const view={...t.view(),difficulty};
            if(view.board.length) postflop++;
            const action=decide(Object.freeze(view),random);
            if (!view.call) assert.notEqual(action.type,'fold');
            t.act(action);
          }
          assert.equal(t.seats.reduce((s,p)=>s+p.stack,0),count*buyIn);
          if(t.complete) break;
        }
      }
    }
    assert.ok(postflop>10);
  }
});
