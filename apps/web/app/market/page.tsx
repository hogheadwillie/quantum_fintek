'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '../../lib/auth-context';
import { apiExternalStatus, apiExternalSnapshots, ExternalSnapshot } from '../../lib/api';

const currency=(n:number|null)=>n===null?'—':n.toLocaleString('en-US',{style:'currency',currency:'USD'});

export default function MarketPage(){
 const {token}=useAuth();
 const [input,setInput]=useState('AAPL,MSFT,NVDA,SPY');
 const [symbols,setSymbols]=useState(input);
 const [status,setStatus]=useState<{configured:boolean;provider:string;feed:string}|null>(null);
 const [snapshot,setSnapshot]=useState<ExternalSnapshot|null>(null);
 const [error,setError]=useState('');
 const [refresh,setRefresh]=useState(true);
 const [revision,setRevision]=useState(0);
 const [busy,setBusy]=useState(false);
 useEffect(()=>{let active=true;apiExternalStatus(token).then(v=>{if(active)setStatus(v);}).catch(e=>{if(active)setError(e.message);}); return()=>{active=false;};},[token]);
 useEffect(()=>{
   if(!status?.configured)return;
   const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
   async function poll(){
     if(controller.signal.aborted)return;
     setBusy(true);
     try {const data=await apiExternalSnapshots(token,symbols,controller.signal);if(!controller.signal.aborted){setSnapshot(data);setError('');}}
     catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Provider request failed');}
     finally {if(!controller.signal.aborted){setBusy(false);if(refresh)timer=setTimeout(poll,15000);}}
   }
   setSnapshot(null);void poll();return()=>{controller.abort();if(timer)clearTimeout(timer);};
 },[token,status?.configured,symbols,refresh,revision]);
 return <div className="page research-dashboard">
   <div className="page-header"><h1 className="page-title">External market data</h1><p className="page-subtitle">Read-only stock and ETF snapshots from Alpaca. No simulated prices or orders in this workspace.</p></div>
   <div className="workspace-notice"><strong>{status?.configured?'Provider configured':status===null?'Checking provider':'Provider not configured'}</strong><span>{status?.configured?`Alpaca · ${status.feed.toUpperCase()} feed · 15-second refresh when enabled; timestamps may be delayed or stale.`:'Configure server-side Alpaca credentials and feed entitlement to enable this workspace.'}</span></div>
   <section className="card"><form className="workspace-fields" onSubmit={e=>{e.preventDefault();setSymbols(input);setRevision(v=>v+1);}}><label>US equity symbols<input maxLength={260} required value={input} onChange={e=>setInput(e.target.value)}/></label><label>Refresh mode<select value={refresh?'auto':'manual'} onChange={e=>setRefresh(e.target.value==='auto')}><option value="auto">Automatic (15 sec)</option><option value="manual">Manual</option></select></label><button disabled={!status?.configured||busy} type="submit">{busy?'Requesting…':'Refresh quotes'}</button></form></section>
   {error&&<div role="alert" className="alert alert-bad">{error}{snapshot?' — showing last successful snapshot, not current prices.':''}</div>}
   <section className="card"><div className="panel-heading"><div><h2>Watchlist</h2><p>{snapshot?`Received ${new Date(snapshot.received_at).toLocaleString()} · ${snapshot.feed.toUpperCase()}`:'Awaiting provider data'}</p></div></div>
   {snapshot?.quotes.length?<div className="table-scroll"><table><thead><tr><th>Symbol</th><th>Last (USD)</th><th>Bid</th><th>Ask</th><th>Change</th><th>Day volume</th><th>Trade time</th></tr></thead><tbody>{snapshot.quotes.map(q=><tr key={q.symbol}><th>{q.symbol}</th><td>{currency(q.last)}</td><td>{currency(q.bid)}</td><td>{currency(q.ask)}</td><td>{q.change_pct===null?'—':q.change_pct.toFixed(2)+'%'}</td><td>{q.volume?.toLocaleString()??'—'}</td><td>{new Date(q.timestamp).toLocaleString()} {q.age_seconds>60&&<span className="hint"> · older than 1m at retrieval</span>}</td></tr>)}</tbody></table></div>:<p className="hint">No external quotes available.</p>}
   {!!snapshot?.missing.length&&<p className="hint">No quote returned for: {snapshot.missing.join(', ')}</p>}</section>
 </div>;
}
