'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import Sidebar from './Sidebar';
import { useAuth } from '../lib/auth-context';

const ROUTES: Record<string, string> = {
  keys: 'Post-quantum keys', security: 'Security operations', market: 'External market data', strategy: 'Strategy workstation',
  dashboard: 'Overview', trading: 'Trading', quant: 'Quant laboratory',
  ai: 'AI intelligence', zos: 'IBM z/OS', orgs: 'Organizations',
  compliance: 'Compliance', admin: 'Administration', profile: 'Profile',
};

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { token, loading, user } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => { setMenuOpen(false); }, [pathname]);
  useEffect(() => {
    if (!menuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [menuOpen]);
  useEffect(() => {
    if (!loading && !token && pathname !== '/') router.replace('/');
  }, [loading, token, pathname, router]);

  if (loading || (!token && pathname !== '/')) {
    return <div className="shell-loading" role="status"><span className="spinner" />Loading workspace…</div>;
  }
  if (pathname === '/' || !token) return <>{children}</>;

  return (
    <div className={`shell${menuOpen ? ' shell-menu-open' : ''}`}>
      <a className="skip-link" href="#workspace-content">Skip to content</a>
      <div className="shell-navigation" id="workspace-navigation"><Sidebar /></div>
      <div className="main-content">
        <header className="workspace-topbar">
          <div className="workspace-breadcrumb">
            <button type="button" className="secondary mobile-menu" onClick={() => setMenuOpen(open => !open)} aria-expanded={menuOpen} aria-controls="workspace-navigation" aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}>
              {menuOpen ? 'Close' : 'Menu'}
            </button>
            <span className="workspace-label">Workspace</span><span className="breadcrumb-separator">/</span>
            <strong>{ROUTES[pathname.split('/')[1]] ?? 'Overview'}</strong>
          </div>
          <div className="workspace-session">
            <span className="workspace-session-label">Session</span>
            <Link href="/profile" className="workspace-profile">{user?.username ?? 'Profile'}</Link>
          </div>
        </header>
        <main id="workspace-content" tabIndex={-1}>{children}</main>
      </div>
    </div>
  );
}
