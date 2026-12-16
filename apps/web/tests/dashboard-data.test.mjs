import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../lib/dashboard-data.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
});
const { researchSample, weightedReturns, equityPoints, WEIGHTS } =
  await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));

test('research sample has a repeatable seed and finite daily returns', () => {
  const rows = researchSample();
  assert.equal(rows.length, 252);
  assert.deepEqual(rows, researchSample());
  assert.notDeepEqual(rows, researchSample(252, 43));
  assert.ok(rows.every(row => row.length === 3 && row.every(Number.isFinite)));
});

test('risk sample uses the same 50/30/20 allocation as the backtest', () => {
  assert.equal(WEIGHTS.reduce((sum, value) => sum + value, 0), 1);
  assert.ok(Math.abs(weightedReturns([[0.1, 0.2, 0.3]])[0] - 0.17) < 1e-12);
  assert.deepEqual(weightedReturns([[0, 0, 0]]), [0]);
});

test('chart preserves values and trading-day numbers', () => {
  assert.deepEqual(equityPoints([1, 1.1]), [{ day: 1, equity: 1 }, { day: 2, equity: 1.1 }]);
  assert.deepEqual(equityPoints([]), []);
});

test('custom dashboard allocation drives weighted risk input', () => {
  assert.ok(Math.abs(weightedReturns([[0.1,0.2,0.3]], [0.7,0.2,0.1])[0] - 0.14) < 1e-12);
});
