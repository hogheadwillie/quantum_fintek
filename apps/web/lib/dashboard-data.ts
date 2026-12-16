/** Repeatable synthetic daily returns for the research dashboard, not market prices. */
export const ASSETS = ['Asset A', 'Asset B', 'Asset C'] as const;
export const WEIGHTS = [0.5, 0.3, 0.2];
export const EXPECTED_RETURNS = [0.05, 0.07, 0.06];
export const COVARIANCE = [[0.01, 0.002, 0.001], [0.002, 0.015, 0.003], [0.001, 0.003, 0.012]];

export function researchSample(days = 252, seed = 42): number[][] {
  let state = seed >>> 0;
  const random = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  return Array.from({ length: days }, () => {
    const market = (random() - 0.48) * 0.012;
    return WEIGHTS.map(() => 0.00035 + market + (random() - 0.5) * 0.013);
  });
}

export function weightedReturns(matrix: number[][], weights = WEIGHTS): number[] {
  return matrix.map(row => row.reduce((sum, value, i) => sum + value * weights[i], 0));
}

export function equityPoints(equity: number[]) {
  return equity.map((value, i) => ({ day: i + 1, equity: value }));
}
