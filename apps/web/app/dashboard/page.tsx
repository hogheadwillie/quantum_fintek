'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { useAuth } from '../../lib/auth-context';
import { apiOptimize, apiRisk, apiBacktest, apiMarketData, BacktestResult, RiskResult, OptimizeResult, MarketQuote, pct, fmt } from '../../lib/api';
import { ASSETS, COVARIANCE, EXPECTED_RETURNS, equityPoints, researchSample, weightedReturns } from '../../lib/dashboard-data';

const RANGES = [{ label: '1M', days: 21 }, { label: '3M', days: 63 }, { label: '6M', days: 126 }, { label: '1Y', days: 252 }];
const SYMBOLS = 'AAPL,MSFT,NVDA,AMZN,SPY';
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const number = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const signed = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(2)}%`;

export default function DashboardPage() {
  const { token, user } = useAuth();
  const [backtest, setBacktest] = useState<BacktestResult | null>(null);
  const [risk, setRisk] = useState<RiskResult | null>(null);
  const [optimization, setOptimization] = useState<OptimizeResult | null>(null);
  const [quotes, setQuotes] = useState<MarketQuote[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [computing, setComputing] = useState(false);
  const [lastRun, setLastRun] = useState<Date | null>(null);
  const [range, setRange] = useState(252);
  const [allocation, setAllocation] = useState('50,30,20');
  const [confidence, setConfidence] = useState(0.95);
  const weights = allocation.split(',').map(v => Number(v) / 100);
  const generation = useRef(0);

  const refresh = useCallback(async () => {
    if (!token) return;
    const id = ++generation.current;
    setComputing(true);
    setErrors([]);
    setBacktest(null);
    setRisk(null);
    setOptimization(null);
    setQuotes([]);
    setLastRun(null);
    const matrix = researchSample();
    const results = await Promise.allSettled([
      apiBacktest(token, matrix, allocation.split(',').map(v => Number(v) / 100)),
      apiRisk(token, weightedReturns(matrix, allocation.split(',').map(v => Number(v) / 100)), confidence),
      apiOptimize(token, EXPECTED_RETURNS, COVARIANCE),
      apiMarketData(token, SYMBOLS),
    ] as const);
    if (id !== generation.current) return;
    const [bt, r, opt, market] = results;
    if (bt.status === 'fulfilled') setBacktest(bt.value);
    if (r.status === 'fulfilled') setRisk(r.value);
    if (opt.status === 'fulfilled') setOptimization(opt.value);
    if (market.status === 'fulfilled') setQuotes(market.value.quotes);
    const names = ['Backtest', 'Risk', 'Optimization', 'Market snapshot'];
    setErrors(results.flatMap((result, i) => result.status === 'rejected'
      ? [`${names[i]}: ${result.reason instanceof Error ? result.reason.message : 'Request failed'}`] : []));
    setLastRun(new Date());
    setComputing(false);
  }, [token, allocation, confidence]);

  useEffect(() => {
    void refresh();
    return () => { generation.current++; };
  }, [refresh]);

  const chartData = equityPoints(backtest?.equity ?? []).slice(-range);
  const metrics = [
    { label: 'Total return', value: backtest ? pct(backtest.total_return) : '—', note: '252-day simulation', tone: backtest && backtest.total_return < 0 ? 'negative' : 'positive' },
    { label: 'Sharpe ratio', value: backtest ? fmt(backtest.sharpe_ratio, 2) : '—', note: 'Annualized risk-adjusted', tone: '' },
    { label: 'Maximum drawdown', value: backtest ? pct(backtest.max_drawdown) : '—', note: 'Peak-to-trough change', tone: 'negative' },
    { label: 'Annualized volatility', value: risk ? pct(risk.volatility_annual) : '—', note: 'Weighted return sample', tone: '' },
  ];

  if (!token) return null;

  return (
    <div className="page research-dashboard">
      <div className="dashboard-heading">
        <div>
          <div className="dashboard-eyebrow">Research overview</div>
          <h1 className="page-title">Portfolio intelligence</h1>
          <p className="page-subtitle">Welcome{user?.username ? `, ${user.username}` : ''}. Explore the results of a reproducible research simulation.</p>
        </div>
        <div className="dashboard-refresh">
          <span className="hint" role="status">{computing ? 'Calculating…' : lastRun ? `Last attempt ${lastRun.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Not yet calculated'}</span>
          <button type="button" className="secondary" onClick={refresh} disabled={computing}>{computing ? <><span className="spinner" />Running…</> : 'Run analysis'}</button>
        </div>
      </div>

      <div className="simulation-banner"><span className="simulation-tag">SIMULATION</span><span>Research metrics use seeded synthetic returns. Quotes are simulated, not exchange prices or account balances.</span></div>
      <section className="card">
        <div className="panel-heading"><div><h2>Research configuration</h2><p>Choose portfolio weights and daily tail-risk confidence; reruns use the same seeded daily returns.</p></div><Link className="workspace-link" href="/strategy">Custom strategy →</Link></div>
        <div className="workspace-fields">
          <label>Allocation (A / B / C)<select value={allocation} onChange={e=>setAllocation(e.target.value)}><option value="50,30,20">50 / 30 / 20</option><option value="34,33,33">34 / 33 / 33</option><option value="70,20,10">70 / 20 / 10</option><option value="20,40,40">20 / 40 / 40</option></select></label>
          <label>Risk confidence<select value={confidence} onChange={e=>setConfidence(Number(e.target.value))}><option value={0.9}>90%</option><option value={0.95}>95%</option><option value={0.99}>99%</option></select></label>
        </div>
      </section>
      {errors.length > 0 && <div className="alert alert-bad dashboard-errors" role="alert"><strong>Some data could not be loaded.</strong><ul>{errors.map(error => <li key={error}>{error}</li>)}</ul></div>}

      <section className="dashboard-kpis" aria-label="Simulation performance">
        {metrics.map(metric => (
          <article key={metric.label} className="card dashboard-kpi">
            <div className="metric-label">{metric.label}</div>
            <div className={`dashboard-kpi-value ${metric.value === '—' ? '' : metric.tone}`}>{metric.value}</div>
            <div className="card-delta">{metric.note}</div>
          </article>
        ))}
      </section>

      <div className="dashboard-primary">
        <section className="card equity-panel">
          <div className="panel-heading">
            <div><h2>Equity curve</h2><p>{weights.map(v=>Math.round(v*100)).join(' / ')} weighted strategy · normalized equity</p></div>
            <div className="range-control" role="group" aria-label="Chart period">{RANGES.map(item => <button type="button" key={item.days} aria-pressed={range === item.days} onClick={() => setRange(item.days)}>{item.label}</button>)}</div>
          </div>
          <div className="equity-chart" role="img" aria-label={chartData.length ? `Normalized simulated equity from ${chartData[0].equity.toFixed(3)} to ${chartData[chartData.length - 1].equity.toFixed(3)} across ${chartData.length} plotted points` : 'No simulation equity available'}>
            {chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <AreaChart data={chartData} margin={{ top: 10, right: 8, left: 0, bottom: 4 }}>
                  <defs><linearGradient id="researchEquityFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#32c9b5" stopOpacity={0.28}/><stop offset="100%" stopColor="#32c9b5" stopOpacity={0.015}/></linearGradient></defs>
                  <CartesianGrid stroke="#233345" strokeDasharray="3 4" vertical={false}/>
                  <XAxis dataKey="day" stroke="#8598ac" tickLine={false} axisLine={false} tick={{ fontSize: 11 }} minTickGap={26} tickFormatter={v => `D${v}`}/>
                  <YAxis stroke="#8598ac" tickLine={false} axisLine={false} tick={{ fontSize: 11 }} domain={['auto', 'auto']} width={54} tickFormatter={v => v.toFixed(2)}/>
                  <Tooltip contentStyle={{ background: '#111c2a', border: '1px solid #304257', borderRadius: 9 }} formatter={v => [typeof v === 'number' ? v.toFixed(4) : v, 'Equity']} labelFormatter={v => `Day ${v}`}/>
                  <Area type="linear" dataKey="equity" stroke="#32c9b5" strokeWidth={2.5} fill="url(#researchEquityFill)" dot={false} isAnimationActive={false}/>
                </AreaChart>
              </ResponsiveContainer>
            ) : <div className="dashboard-empty">{computing ? 'Calculating equity…' : 'Equity results unavailable. Run analysis to retry.'}</div>}
          </div>
          <div className="panel-foot"><span className="chart-key"><i/> Strategy equity</span><span>{range === 252 ? 'Full simulation' : `Last ${range} trading days`}</span></div>
        </section>

        <section className="card risk-panel">
          <div className="panel-heading"><div><h2>Risk monitor</h2><p>Daily returns · {Math.round(confidence*100)}% confidence</p></div></div>
          <dl className="risk-list">
            <div><dt>Historical VaR</dt><dd>{risk ? pct(risk.historical_var) : '—'}</dd></div>
            <div><dt>Conditional VaR</dt><dd>{risk ? pct(risk.cvar) : '—'}</dd></div>
            <div><dt>Annualized volatility</dt><dd>{risk ? pct(risk.volatility_annual) : '—'}</dd></div>
          </dl>
          <p className="hint">Tail-risk estimates from a synthetic return sample, not a forecast of actual losses.</p>
          <Link className="workspace-link" href="/quant">Open risk analysis <span aria-hidden="true">→</span></Link>
        </section>
      </div>

      <div className="dashboard-secondary">
        <section className="card market-panel">
          <div className="panel-heading"><div><h2>Market snapshot</h2><p>Simulated watchlist · USD</p></div><Link className="workspace-link" href="/trading">Trading <span aria-hidden="true">→</span></Link></div>
          {quotes.length > 0 ? <div className="table-scroll"><table><thead><tr><th scope="col">Symbol</th><th scope="col" className="numeric">Last price</th><th scope="col" className="numeric">Change</th><th scope="col" className="numeric">Volume</th></tr></thead><tbody>{quotes.map(quote => <tr key={quote.symbol}><th scope="row" className="symbol-cell">{quote.symbol}</th><td className="numeric">{currency.format(quote.last)}</td><td className={`numeric ${quote.change_pct >= 0 ? 'positive' : 'negative'}`}>{signed(quote.change_pct)}</td><td className="numeric text-muted">{number.format(quote.volume)}</td></tr>)}</tbody></table></div> : <div className="dashboard-empty compact">{computing ? 'Loading simulated quotes…' : 'Quotes unavailable.'}</div>}
        </section>
        <section className="card allocation-panel">
          <div className="panel-heading"><div><h2>Optimized allocation</h2><p>Mean-variance model · illustrative assets</p></div></div>
          {optimization ? <div className="allocation-rows">{optimization.weights.map((weight, i) => <div className="allocation-row" key={i}><div><span>{ASSETS[i] ?? `Asset ${i + 1}`}</span><strong>{pct(weight, 1)}</strong></div><div className="allocation-track"><div style={{ width: `${Math.max(0, Math.min(100, weight * 100))}%`, background: ['#32c9b5', '#668cf8', '#b6a0ff'][i % 3] }}/></div></div>)}</div> : <div className="dashboard-empty compact">{computing ? 'Optimizing allocation…' : 'Allocation unavailable.'}</div>}
          <Link className="workspace-link" href="/quant">Open portfolio optimizer <span aria-hidden="true">→</span></Link>
        </section>
      </div>

      <section aria-labelledby="tools-title">
        <div className="panel-heading workspace-tools-heading"><h2 id="tools-title">Research tools</h2></div>
        <div className="workspace-tools">
          {[{ href: '/quant', title: 'Quant laboratory', desc: 'Optimization, factor models and backtests' }, { href: '/ai', title: 'AI intelligence', desc: 'Anomaly and sentiment analysis' }, { href: '/zos', title: 'Mainframe operations', desc: 'IBM z/OS integration workspace' }].map(tool => <Link key={tool.href} href={tool.href} className="card workspace-tool"><div><strong>{tool.title}</strong><p>{tool.desc}</p></div><span aria-hidden="true">→</span></Link>)}
        </div>
      </section>
    </div>
  );
}
