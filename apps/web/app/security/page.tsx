'use client';
import { useEffect,useState } from 'react';
import Link from 'next/link';
import {useAuth} from '../../lib/auth-context';
import {apiSecurityAudit,apiJWTStatus,apiPQStatus,AuditListResponse} from '../../lib/api';

export default function SecurityPage(){
 const {token,user}=useAuth();const admin=user?.roles.includes('admin');
 const [action,setAction]=useState('security.');
 const [page,setPage]=useState(1);
 const [automatic,setAutomatic]=useState(false);
 const [revision,setRevision]=useState(0);
 const [data,setData]=useState<AuditListResponse|null>(null);
 const [jwt,setJwt]=useState<Record<string,unknown>|null>(null);
 const [vault,setVault]=useState<boolean|null>(null);
 const [errors,setErrors]=useState<string[]>([]);
 const [checked,setChecked]=useState('');
 useEffect(()=>{
  if(!admin||!token)return;
  let cancelled=false;let timer:ReturnType<typeof setTimeout>|undefined;
  setData(null);
  async function load(){
    const results=await Promise.allSettled([apiSecurityAudit(token,page,action),apiJWTStatus(token),apiPQStatus(token)] as const);
    if(cancelled)return;const [audit,j,pq]=results;
    setData(audit.status==='fulfilled'?audit.value:null);setJwt(j.status==='fulfilled'?j.value:null);setVault(pq.status==='fulfilled'?pq.value.configured:null);
    setErrors(results.flatMap((r,i)=>r.status==='rejected'?[`${['Audit','JWT status','Vault status'][i]} unavailable: ${r.reason instanceof Error?r.reason.message:'Request failed'}`]:[]));setChecked(new Date().toLocaleTimeString());
    if(automatic)timer=setTimeout(load,30000);
  }
  void load();return()=>{cancelled=true;if(timer)clearTimeout(timer);};
 },[admin,token,page,action,automatic,revision]);
 return <div className="page research-dashboard">
  <div className="page-header"><h1 className="page-title">Security operations</h1><p className="page-subtitle">Monitor application audit events and cryptographic service status.</p></div>
  {!admin?<div role="alert" className="alert alert-bad">Platform administrator access required.</div>:<>
    <section className="dashboard-kpis">
      <div className="card dashboard-kpi"><span className="metric-label">Matching audit events</span><strong className="dashboard-kpi-value">{data?.total??'—'}</strong></div>
      <div className="card dashboard-kpi"><span className="metric-label">JWT key status</span><strong>{jwt?'Responding':'Unknown'}</strong><span className="hint">{typeof jwt?.active_kid==='string'?jwt.active_kid:''}</span></div>
      <div className="card dashboard-kpi"><span className="metric-label">ML-KEM vault</span><strong>{vault===null?'Unknown':vault?'Configured':'Not configured'}</strong><Link href="/keys">Key inventory</Link></div>
      <div className="card dashboard-kpi"><span className="metric-label">Last status check</span><strong>{checked||'—'}</strong><span className="hint">Not an uptime or compliance certification</span></div>
    </section>
    {errors.map(error=><div key={error} role="alert" className="alert alert-bad">{error}</div>)}
    <section className="card"><div className="panel-heading"><h2>Audit trail</h2><button className="secondary" onClick={()=>setRevision(v=>v+1)}>Refresh</button></div>
      <div className="workspace-fields"><label>Action prefix<select value={action} onChange={e=>{setAction(e.target.value);setPage(1);}}><option value="">All actions</option><option value="security.">Security</option><option value="security.pq.">ML-KEM lifecycle</option><option value="security.jwt.">JWT lifecycle</option><option value="auth.">Authentication</option></select></label><label>Monitoring<select value={automatic?'auto':'manual'} onChange={e=>setAutomatic(e.target.value==='auto')}><option value="manual">Manual</option><option value="auto">Every 30 seconds</option></select></label></div>
      <div className="table-scroll"><table><thead><tr><th>Time</th><th>Action</th><th>Resource</th><th>Actor</th><th>Detail</th></tr></thead><tbody>{data?.events.map(event=><tr key={event.id}><td>{new Date(event.created_at).toLocaleString()}</td><td>{event.action}</td><td>{event.resource}</td><td>{event.actor_id??'System'}</td><td>{event.detail||'—'}</td></tr>)}</tbody></table></div>
      {!data?.events.length&&<p className="hint">{data?'No matching events.':'Awaiting audit data.'}</p>}
      <div className="panel-foot"><button className="secondary" disabled={page===1} onClick={()=>setPage(p=>p-1)}>Previous</button><span>Page {page}</span><button className="secondary" disabled={!data||page*data.page_size>=data.total} onClick={()=>setPage(p=>p+1)}>Next</button></div>
    </section>
    <p className="hint">This is an application-level monitor, not a SIEM or tamper-evident compliance certification.</p>
  </>}
 </div>;
}
