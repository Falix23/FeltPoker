'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { score, evaluate } = require('../web/evaluator.js');

const deck = [...'cdhs'].flatMap(s => [...'23456789TJQKA'].map(r => r + s));
const read = str => str.split(' ');

test('hand names, priority and exact highlight order', () => {
  let prev = -1;
  for (const [input, category, name, best] of [
    ['2s As 3c 7d 9h Qs Jd', 0, '高牌', 'As Qs Jd 9h 7d'],
    ['4h 4c 5d Ac 8s 2c 9s', 1, '一对', '4h 4c Ac 9s 8s'],
    ['2h Qs 8s 8c Qc 2s Ah', 2, '两对', 'Qs Qc 8s 8c Ah'],
    ['5s Ks Ah Kh 7s 9c Kc', 3, '三条', 'Ks Kh Kc Ah 9c'],
    ['Ad 3s 2d 3h 4c 5s', 4, '顺子', '5s 4c 3s 2d Ad'],
    ['Ad 3s 2d 3h 4c 5s 6c', 4, '顺子', '6c 5s 4c 3s 2d'],
    ['Ks Ah Qd Tc 9s 8c Jh', 4, '顺子', 'Ah Ks Qd Jh Tc'],
    ['4c 3s 4s 5s 6s 9s 7h', 5, '同花', '9s 6s 5s 4s 3s'],
    ['7c 8c Kc 2c Qc 6c Ac', 5, '同花', 'Ac Kc Qc 8c 7c'],
    ['7d 7h 7c 5d 5c 5s As', 6, '葫芦', '7d 7h 7c 5d 5c'],
    ['8d 8h 8s Qh Qc Ad As', 6, '葫芦', '8d 8h 8s Ad As'],
    ['3s 3c 3h 3d 9d 9c Ah', 7, '四条', '3s 3c 3h 3d Ah'],
    ['As 2s 3s 4s 5s 6h 7c', 8, '同花顺', '5s 4s 3s 2s As'],
    ['As 2s 3s 4s 5s 6s 7s', 8, '同花顺', '7s 6s 5s 4s 3s'],
    ['Td Kd Qd Jd Ad 9d Ah', 8, '皇家同花顺', 'Ad Kd Qd Jd Td']
  ]) {
    const cards = Object.freeze(read(input));
    const value = evaluate(cards);
    assert.deepEqual(value, { score: score(read(best)), category, name, cards: read(best) });
    assert.ok(value.score > prev);
    prev = value.score;
  }
});

test('all kickers count, suits and unused hole cards do not', () => {
  for (const [a, b] of [
    ['Ad Qd 9s 7c 6d', 'Ad Qd 9s 7c 5d'],
    ['5s 5c Ac Jd 7d', '5s 5c Ac Jd 6h'],
    ['7c 7d 6s 6c 4s 4h 2c', '7c 7d 6s 6c 3s 3h 2c'],
    ['2s 2c 2d 8h 6d', '2s 2c 2d 8h 5c'],
    ['Th 9s 8c 7c 6d', 'Ac 2d 5c 3s 4c'],
    ['Ah Qh 8h 6h 4h', 'As Qs 8s 6s 3s'],
    ['3h 3c 3s 5c 5s', '3h 3c 3s 4c 4s'],
    ['9h 9c 9d 9s 7d', '9h 9c 9d 9s 6d'],
    ['Jh Th 9h 8h 7h', 'Td 9d 8d 7d 6d']
  ]) assert.ok(score(read(a)) > score(read(b)), a);
  assert.equal(score(read('8c Ts Jd Qh 9s 3c 4d')), score(read('8c Ts Jd Qh 9s As Ac')));
  assert.equal(score(read('Ad 5d 7d 8d Jd 2d')), score(read('Jh Ah 5h 7h 8h 3h')));
});

test('reject invalid inputs', () => {
  for (const bad of ['As 2c 3d 4d', 'As 2c 3d 4d 5h 6d 7d 8c', 'As 2c 3d 4d As', 'As 2c 3d 4d 10h']) {
    assert.throws(() => score(read(bad)));
    assert.throws(() => evaluate(read(bad)));
  }
});

test('all 2,598,960 five-card hands have the expected frequencies and distinct strengths', () => {
  const counts = Array(9).fill(0);
  const strengths = counts.map(() => new Set());
  for (let a = 0; a < 48; a++) {
    for (let b = a + 1; b < 49; b++) {
      for (let c = b + 1; c < 50; c++) {
        for (let d = c + 1; d < 51; d++) {
          for (let e = d + 1; e < 52; e++) {
            const value = score([deck[a], deck[b], deck[c], deck[d], deck[e]]);
            counts[value >>> 20]++;
            strengths[value >>> 20].add(value);
          }
        }
      }
    }
  }
  assert.deepEqual(counts, [1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40]);
  assert.deepEqual(strengths.map(s => s.size), [1277, 2860, 858, 858, 10, 1277, 156, 156, 10]);
});

test('best five of six and seven agree with exhaustive subset search on 10,000 deals', () => {
  const sample = deck.slice();
  let seed = 5;
  for (let t = 0; t < 10000; t++) {
    const n = 6 + (t % 2);
    for (let i = 0; i < n; i++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const j = i + Math.floor((seed / 2 ** 32) * (52 - i));
      [sample[i], sample[j]] = [sample[j], sample[i]];
    }
    const cards = sample.slice(0, n);
    let max = -1;
    for (let i = 0; i < 6; i++) {
      for (let j = n === 6 ? 6 : i + 1; j < 7; j++) {
        max = Math.max(max, score(cards.filter((_, k) => k !== i && k !== j)));
      }
    }
    const value = evaluate(cards);
    assert.equal(max, value.score, cards.join(' '));
    assert.ok(value.cards.every(card => cards.includes(card)));
    assert.equal(score(value.cards), max);
  }
});
