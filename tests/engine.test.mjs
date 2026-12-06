import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const data = require('../data.js');
const { createGameEngine } = require('../js/engine.js');

test('data.js maps all 52 files in bosta/ with unique ids, unique names, and valid tiers', () => {
  const bostaFiles = fs.readdirSync(path.join(process.cwd(), 'bosta'))
    .filter(f => !f.startsWith('.'))
    .sort();
  assert.equal(data.items.length, 52);
  assert.equal(bostaFiles.length, 52);

  const dataFiles = data.items.map(it => it.file).sort();
  assert.deepEqual(dataFiles, bostaFiles);

  const validTiers = new Set(data.tiers.map(t => t.id));
  const seenIds = new Set();
  const seenNames = new Set();
  for (const it of data.items) {
    assert.ok(validTiers.has(it.tier), `Tier invalido: ${it.tier}`);
    assert.ok(!seenIds.has(it.id), `ID duplicado: ${it.id}`);
    assert.ok(!seenNames.has(it.name.toLowerCase()), `Nome duplicado: ${it.name}`);
    seenIds.add(it.id);
    seenNames.add(it.name.toLowerCase());
  }
});

test('Termo engine evaluates 3 guesses per round: green locks, yellow confirms tier, red eliminates tier', () => {
  const sample = [
    { id: 's1', file: 's1.png', name: 'Alpha', tier: 'S', order: 0 },
    { id: 's2', file: 's2.png', name: 'Bravo', tier: 'S', order: 1 },
    { id: 'a1', file: 'a1.png', name: 'Charlie', tier: 'A', order: 0 },
    { id: 'b1', file: 'b1.png', name: 'Delta', tier: 'B', order: 0 }
  ];
  const engine = createGameEngine(sample);

  assert.equal(engine.getRequiredBatchSize(), 3);
  assert.equal(engine.canVerify(), false);

  // Round 1: s1=Alpha (green), s2=Charlie (red, wrong tier), a1=Bravo (red, wrong tier)
  assert.equal(engine.stageGuess('s1', 's1').ok, true);
  assert.equal(engine.stageGuess('s2', 'a1').ok, true);
  assert.equal(engine.stageGuess('a1', 's2').ok, true);
  // Trying to stage a 4th fails cleanly
  assert.equal(engine.stageGuess('b1', 'b1').ok, false);
  assert.equal(engine.canVerify(), true);

  const r1 = engine.evaluateRound();
  assert.equal(r1.ok, true);
  assert.equal(r1.round, 1);
  assert.equal(r1.isComplete, false);
  assert.equal(engine.state.solved.s1, true);
  assert.equal(engine.state.hints.s1.status, 'green');
  assert.equal(engine.state.hints.a1.status, 'red');
  assert.deepEqual(engine.state.hints.a1.eliminatedTiers, ['S']);
  assert.equal(engine.state.hints.s2.status, 'red');
  assert.deepEqual(engine.state.hints.s2.eliminatedTiers, ['A']);

  // Cannot re-stage onto solved slot
  assert.equal(engine.stageGuess('s1', 'b1').ok, false);

  // Round 2: test yellow on s2 with another S item if available (let's use 5-item set below)
  // Finish remaining 3 items cleanly
  assert.equal(engine.stageGuess('s2', 's2').ok, true);
  assert.equal(engine.stageGuess('a1', 'a1').ok, true);
  assert.equal(engine.stageGuess('b1', 'b1').ok, true);
  const r2 = engine.evaluateRound();
  assert.equal(r2.ok, true);
  assert.equal(r2.isComplete, true);
  assert.equal(engine.getSolvedCount(), 4);
  assert.ok(engine.formatShareText('Teste').includes('4/4'));
});

test('Yellow hit confirms tier even after prior red, and endgame handles < 3 remaining slots', () => {
  const sample = [
    { id: 's1', file: '1.png', name: 'Um', tier: 'S', order: 0 },
    { id: 's2', file: '2.png', name: 'Dois', tier: 'S', order: 1 },
    { id: 'a1', file: '3.png', name: 'Tres', tier: 'A', order: 0 },
    { id: 'a2', file: '4.png', name: 'Quatro', tier: 'A', order: 1 },
    { id: 'b1', file: '5.png', name: 'Cinco', tier: 'B', order: 0 }
  ];
  const engine = createGameEngine(sample);

  // Round 1: s1<-s2 (yellow!), s2<-s1 (yellow!), b1<-b1 (green!)
  engine.stageGuess('s1', 's2');
  engine.stageGuess('s2', 's1');
  engine.stageGuess('b1', 'b1');
  const r1 = engine.evaluateRound();
  assert.equal(r1.ok, true);
  assert.equal(engine.state.hints.s2.status, 'yellow');
  assert.equal(engine.state.hints.s2.confirmedTier, 'S');
  assert.equal(engine.state.hints.s1.confirmedTier, 'S');
  assert.equal(engine.getRemainingCount(), 4);

  // Round 2: solve 3 -> leaves only 1 remaining!
  engine.stageGuess('s1', 's1');
  engine.stageGuess('s2', 's2');
  engine.stageGuess('a1', 'a1');
  const r2 = engine.evaluateRound();
  assert.equal(r2.isComplete, false);
  assert.equal(engine.getRemainingCount(), 1);
  assert.equal(engine.getRequiredBatchSize(), 1);

  // Round 3: final single guess completes the board
  engine.stageGuess('a2', 'a2');
  assert.equal(engine.canVerify(), true);
  const r3 = engine.evaluateRound();
  assert.equal(r3.ok, true);
  assert.equal(r3.isComplete, true);
});
