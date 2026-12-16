'use client';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../lib/auth-context';
import { apiPQStatus, apiPQKeys, apiPQCreate, apiPQAction, PQAlgorithm, PQKey } from '../../lib/api';

export default function KeysPage() {
  const {token, user} = useAuth();
  const admin = user?.roles.includes('admin');
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [keys, setKeys] = useState<PQKey[]>([]);
  const [offset, setOffset] = useState(0);
  const [label, setLabel] = useState('');
  const [algorithm, setAlgorithm] = useState<PQAlgorithm>('ML-KEM-768');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revoke, setRevoke] = useState<PQKey | null>(null);
  const load = useCallback(async () => {
    if (!token || !admin) return;
    try {
      const [status, list] = await Promise.all([apiPQStatus(token), apiPQKeys(token, offset)]);
      setConfigured(status.configured); setKeys(list);
    } catch (e) {setError(e instanceof Error ? e.message : 'Unable to load vault');}
  }, [token, admin, offset]);
  useEffect(() => {void load();}, [load]);
  async function create(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      await apiPQCreate(token, label.trim(), algorithm); setLabel(''); setNotice('Key generated and encapsulation self-test passed.');
      if (offset) setOffset(0); else await load();
    } catch (e) {setError(e instanceof Error ? e.message : 'Generation failed');}
    finally {setBusy(false);}
  }
  async function act(key: PQKey, action: 'verify' | 'revoke') {
    setBusy(true); setError(''); setNotice('');
    try {
      await apiPQAction(token, key.id, action);
      setNotice(action === 'verify' ? 'Encapsulation and decapsulation verified.' : 'Key revoked; stored private material removed.');
      setRevoke(null); await load();
    } catch (e) {setError(e instanceof Error ? e.message : 'Operation failed');}
    finally {setBusy(false);}
  }
  return <div className="page research-dashboard">
    <div className="page-header"><h1 className="page-title">Post-quantum key vault</h1><p className="page-subtitle">ML-KEM key generation, public key export and lifecycle controls.</p></div>
    {!admin ? <div className="alert alert-bad">Platform administrator access required.</div> : <>
      <div className="workspace-notice"><strong>{configured === null ? 'Checking vault' : configured ? 'Vault configured' : 'Vault unavailable'}</strong><span>{configured === false ? 'Set a server-side wrapping key and install the ML-KEM provider.' : 'Private key material remains encrypted in the database. This is a KEM vault, not quantum key distribution or JWT signing.'}</span></div>
      {error && <div role="alert" className="alert alert-bad">{error}</div>}
      {notice && <div role="status" className="alert alert-ok">{notice}</div>}
      <section className="card">
        <div className="panel-heading"><div><h2>Generate a key</h2><p>FIPS 203 algorithm parameter sets; no claim of module validation.</p></div></div>
        <form className="workspace-fields" onSubmit={create}>
          <label>Key label<input value={label} onChange={e=>setLabel(e.target.value)} required maxLength={80} placeholder="Research encryption key"/></label>
          <label>Algorithm<select value={algorithm} onChange={e=>setAlgorithm(e.target.value as PQAlgorithm)}><option>ML-KEM-768</option><option>ML-KEM-1024</option></select></label>
          <button disabled={busy || !configured || !label.trim()} type="submit">Generate key</button>
        </form>
      </section>
      <section className="card">
        <div className="panel-heading"><h2>Key inventory</h2><button className="secondary" disabled={busy} onClick={load}>Refresh</button></div>
        {!keys.length ? <p className="hint">No keys on this page.</p> : <div className="table-scroll"><table><thead><tr><th>Key</th><th>Algorithm</th><th>SHA-256 fingerprint</th><th>Status</th><th>Actions</th></tr></thead><tbody>
          {keys.map(key=><tr key={key.id}><td><strong>{key.label}</strong><br/><small>{new Date(key.created_at).toLocaleString()}</small></td><td>{key.algorithm}</td><td className="fingerprint" title={key.fingerprint}>{key.fingerprint.slice(0,16)}…</td><td>{key.revoked_at?'Revoked':'Active'}</td><td><div className="action-group"><button className="secondary" onClick={()=>{const link=document.createElement('a'); link.href=URL.createObjectURL(new Blob([key.public_key],{type:'text/plain'})); link.download=key.id+'.mlkem-public.b64'; link.click(); setTimeout(()=>URL.revokeObjectURL(link.href),1000);}}>Public key</button><button className="secondary" disabled={busy||!!key.revoked_at||!configured} onClick={()=>act(key,'verify')}>Verify</button><button className="ghost" disabled={busy||!!key.revoked_at} onClick={()=>setRevoke(key)}>Revoke</button></div></td></tr>)}
        </tbody></table></div>}
        <div className="panel-foot"><button className="secondary" disabled={offset===0} onClick={()=>setOffset(Math.max(0,offset-50))}>Previous</button><span>Page {offset/50+1}</span><button className="secondary" disabled={keys.length<50} onClick={()=>setOffset(offset+50)}>Next</button></div>
      </section>
      {revoke && <section className="card" role="alert"><h2>Revoke {revoke.label}?</h2><p>This removes the wrapped private key from the active database. Backups may retain older copies.</p><div className="action-group"><button disabled={busy} onClick={()=>act(revoke,'revoke')}>Confirm revocation</button><button className="secondary" disabled={busy} onClick={()=>setRevoke(null)}>Cancel</button></div></section>}
    </>}
  </div>;
}
