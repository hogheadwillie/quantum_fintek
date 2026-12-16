'use client';
import { useState } from 'react';
import { CartesianGrid, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { useAuth } from '../../lib/auth-context';
import { apiResearch, ResearchResult, pct } from '../../lib/api';
import { researchSample } from '../../lib/dashboard-data';

const money = (value:number) => value.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0});

export default function StrategyPage() {
 const {token}=useAuth();
 const [kind,setKind]=useState<'fixed'|'momentum'>('fixed');
 const [weights,setWeights]=useState('50,30,20');
 const [days,setDays]=useState(252);
 const [lookback,setLookback]=useState(21);
 const [rebalance,setRebalance]=useState(21);
 const [cost,setCost]=useState(5);
 const [capital,setCapital]=useState(100000);
 const [confidence,setConfidence]=useState(.95);
 const [csv,setCsv]=useState('');
 const [source,setSource]=useState('');
 const [result,setResult]=useState<ResearchResult|null>(null);
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 async function run(e:React.FormEvent) {
   e.preventDefault();setBusy(true);setError('');setResult(null);
   try {
     const returns=csv.trim()?csv.trim().split(/\r?\n/).map(row=>row.split(',').map(v=>v.trim()===''?NaN:Number(v))):researchSample(days);
     const parsed=weights.split(',').map(v=>v.trim()===''?NaN:Number(v)/100);
     if (parsed.some(v=>!Number.isFinite(v)||v<0)||Math.abs(parsed.reduce((a,b)=>a+b,0)-1)>1e-6) throw new Error('Weights must be nonnegative percentages totaling 100.');
     if(returns.some(row=>row.length!==parsed.length||row.some(v=>!Number.isFinite(v)||v<=-1||v>1))) throw new Error('Every return row must contain one decimal return per weight (> -1 and ≤ 1).');
     setSource(csv.trim()?'User-supplied returns':'Seeded synthetic returns');
     setResult(await apiResearch(token,{returns,weights:parsed,strategy:kind,lookback,rebalance_days:rebalance,fee_bps:cost,initial_capital:capital,confidence}));
   } catch(e){setError(e instanceof Error?e.message:'Backtest failed');} finally{setBusy(false);}
 }
 const points=result?.strategy.equity.map((value,day)=>({day,strategy:value,benchmark:result.benchmark.equity[day],drawdown:result.strategy.drawdown[day]*100}))??[];
 return <div className="page research-dashboard">
   <div className="page-header"><h1 className="page-title">Strategy workstation</h1><p className="page-subtitle">Compare a long-only strategy against a periodically rebalanced equal-weight benchmark, with transaction costs.</p></div>
   <div className="workspace-notice"><strong>Research only</strong><span>No orders are submitted. Synthetic or user-supplied returns do not predict future performance.</span></div>
   <section className="card">
     <h2>Strategy configuration</h2>
     <form className="form" onSubmit={run}>
       <div className="workspace-fields"><label>Strategy<select value={kind} onChange={e=>setKind(e.target.value as typeof kind)}><option value="fixed">Fixed weights</option><option value="momentum">Lagged momentum</option></select></label><label>Initial allocation (%)<input required value={weights} onChange={e=>setWeights(e.target.value)}/></label><label>Starting capital (USD)<input required type="number" min={1} max={1e9} value={capital} onChange={e=>setCapital(+e.target.value)}/></label>
       <label>Synthetic trading days<input required type="number" min={2} max={2520} value={days} onChange={e=>setDays(+e.target.value)} disabled={!!csv.trim()}/></label><label>Rebalance (days)<input required type="number" min={1} max={252} value={rebalance} onChange={e=>setRebalance(+e.target.value)}/></label><label>Momentum lookback (days)<input required type="number" min={2} max={252} value={lookback} onChange={e=>setLookback(+e.target.value)} disabled={kind==='fixed'}/></label><label>Cost per one-way turnover (bps)<input required type="number" min={0} max={100} step=".1" value={cost} onChange={e=>setCost(+e.target.value)}/></label><label>Risk confidence<select value={confidence} onChange={e=>setConfidence(+e.target.value)}><option value={.9}>90%</option><option value={.95}>95%</option><option value={.99}>99%</option></select></label></div>
       <label>Optional daily returns CSV (no header, decimal returns, one column per asset)<textarea rows={4} value={csv} maxLength={500000} onChange={e=>setCsv(e.target.value)} placeholder={'0.01,-0.002,0.005\n-0.004,0.01,0.001'}/></label>
       <div><button type="submit" disabled={busy}>{busy?'Running backtest…':'Run comparison'}</button></div>
     </form>
   </section>
   {error&&<div className="alert alert-bad" role="alert">{error}</div>}
   {result&&<>
     <section className="dashboard-kpis">{[{label:'Total return',value:pct(result.strategy.total_return)},{label:'Maximum drawdown',value:pct(result.strategy.max_drawdown)},{label:'Annualized volatility',value:pct(result.strategy.annualized_volatility)},{label:'Cost paid',value:money(result.strategy.fees)}].map(m=><div className="card dashboard-kpi" key={m.label}><div className="metric-label">{m.label}</div><strong className="dashboard-kpi-value">{m.value}</strong></div>)}</section>
     <section className="card"><div className="panel-heading"><div><h2>Equity comparison</h2><p>{source} · {result.periods} days · USD</p></div></div><div className="equity-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={points}><CartesianGrid stroke="#26384b" vertical={false}/><XAxis dataKey="day" stroke="#8598ac" tickLine={false} tick={{fontSize:11}}/><YAxis domain={['auto','auto']} stroke="#8598ac" tickLine={false} tick={{fontSize:11}} tickFormatter={v=>money(v)} width={85}/><Tooltip contentStyle={{background:'#101d2b'}}/><Legend/><Line dataKey="strategy" stroke="#32c9b5" dot={false} isAnimationActive={false}/><Line dataKey="benchmark" stroke="#8b9cfe" dot={false} isAnimationActive={false}/></LineChart></ResponsiveContainer></div></section>
     <section className="card"><div className="panel-heading"><div><h2>Strategy drawdown</h2><p>Decline from the preceding equity peak, including initial capital.</p></div></div><div className="equity-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={points}><CartesianGrid stroke="#26384b" vertical={false}/><XAxis dataKey="day" stroke="#8598ac" tickLine={false} tick={{fontSize:11}}/><YAxis tickFormatter={v=>v.toFixed(1)+'%'} stroke="#8598ac" tickLine={false} domain={['auto',0]}/><Tooltip contentStyle={{background:'#101d2b'}} formatter={v=>typeof v==='number'?v.toFixed(2)+'%':v}/><Line dataKey="drawdown" stroke="#ff8795" dot={false} isAnimationActive={false}/></LineChart></ResponsiveContainer></div></section>
     <section className="card"><h2>Risk and performance comparison</h2><div className="table-scroll"><table><thead><tr><th>Measure</th><th>Strategy</th><th>Benchmark</th></tr></thead><tbody>{([
       ['Total return','total_return'],['Annualized return','annualized_return'],['Volatility','annualized_volatility'],['Maximum drawdown','max_drawdown'],['Daily VaR','var'],['Daily CVaR','cvar'],['Sharpe (zero risk-free rate)','sharpe'],['Turnover','turnover'],['Fees (USD)','fees']
     ] as const).map(([label,key])=><tr key={key}><th>{label}</th>{[result.strategy,result.benchmark].map((m,i)=><td key={i}>{key==='fees'?money(m[key]):key==='sharpe'?m[key].toFixed(2):pct(m[key])}</td>)}</tr>)}</tbody></table></div><p className="hint">Daily tail risk at {pct(result.confidence,0)} confidence. Momentum uses only data before each rebalance; costs exclude market impact, borrowing and taxes.</p></section>
   </>}
 </div>;
}
