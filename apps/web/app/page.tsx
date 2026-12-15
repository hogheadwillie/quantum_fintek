'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../lib/auth-context';
import { apiLogin, apiRegister, REFRESH_KEY } from '../lib/api';

export default function HomePage() {
  const { token, setToken, loading } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  useEffect(() => {
    if (!loading && token) router.replace('/dashboard');
  }, [loading, token, router]);

  function switchMode(next: 'login' | 'register') {
    setMode(next);
    setError('');
    setInfo('');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setInfo('');
    try {
      if (mode === 'register') {
        if (password !== confirmPassword) throw new Error('Passwords do not match.');
        await apiRegister(email.trim(), username.trim(), password);
        setInfo('Account created. Sign in to continue.');
        setMode('login');
      }
      const session = await apiLogin(email.trim(), password);
      localStorage.setItem(REFRESH_KEY, session.refresh_token);
      setToken(session.access_token);
      router.replace('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed. Please try again.');
    } finally {
      setBusy(false);
      setPassword('');
      setConfirmPassword('');
    }
  }

  if (loading || token) return <div className="shell-loading" role="status"><span className="spinner" />Opening workspace…</div>;

  return (
    <main className="auth-layout">
      <section className="auth-intro" aria-labelledby="auth-intro-heading">
        <div className="auth-brand"><span className="sidebar-logo-mark">QF</span><strong>QuantumFintek</strong></div>
        <div className="auth-intro-content">
          <h1 id="auth-intro-heading">Precision in every portfolio.</h1>
          <p>One workspace for quantitative research, trading simulation, risk analysis, and enterprise operations.</p>
          <div className="auth-research-preview" aria-hidden="true">
            <div className="preview-top"><span>Research workflow</span><span className="preview-dot" /></div>
            <div className="preview-track"><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /></div>
            <div className="preview-caption"><span>Market data</span><span>Risk analysis</span><span>Allocation</span></div>
          </div>
          <div className="auth-capabilities">
            <span>Quantitative analytics</span><span>AI research</span><span>Enterprise controls</span>
          </div>
        </div>
      </section>
      <section className="auth-panel" aria-labelledby="auth-title">
        <div className="auth-form-wrap">
          <h2 id="auth-title">{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
          <p className="page-subtitle">{mode === 'login' ? 'Sign in to your research workspace.' : 'Set up credentials for your QuantumFintek workspace.'}</p>
          <div className="auth-switch" role="group" aria-label="Account action">
            <button type="button" aria-pressed={mode === 'login'} onClick={() => switchMode('login')} disabled={busy}>Sign in</button>
            <button type="button" aria-pressed={mode === 'register'} onClick={() => switchMode('register')} disabled={busy}>Create account</button>
          </div>
          <form className="form" onSubmit={handleSubmit}>
            <label>Email<input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" placeholder="you@company.com" required /></label>
            {mode === 'register' && <label>Username<input value={username} onChange={e => setUsername(e.target.value)} autoComplete="username" minLength={2} required /></label>}
            <div className="password-field"><label htmlFor="auth-password">Password</label><span className="password-control"><input id="auth-password" type={showPassword ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={8} required /><button type="button" className="ghost" aria-pressed={showPassword} onClick={() => setShowPassword(value => !value)}>{showPassword ? 'Hide' : 'Show'}</button></span></div>
            {mode === 'register' && <label>Confirm password<input type={showPassword ? 'text' : 'password'} value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} autoComplete="new-password" minLength={8} required /></label>}
            {info && <p className="alert alert-ok" role="status">{info}</p>}
            {error && <p className="alert alert-bad" role="alert">{error}</p>}
            <button className="auth-submit" type="submit" disabled={busy}>{busy ? <><span className="spinner" />Please wait…</> : mode === 'login' ? 'Sign in to workspace' : 'Create account'}</button>
          </form>
        </div>
      </section>
    </main>
  );
}
