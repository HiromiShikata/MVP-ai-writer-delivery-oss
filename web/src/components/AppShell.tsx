import { useState } from 'react';
import type { ReactNode } from 'react';
import { Menu } from 'lucide-react';
import {
  Link,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import { Button, Sheet } from './ui';
import { useSession } from '../lib/useSession';
import { cn } from '../lib/utils';
import { useTenantSlug } from '../lib/useTenantSlug';
import { TenantSwitcher } from './TenantSwitcher';
import { TenantUnpaidNotice } from './TenantUnpaidNotice';
import { useUnpaidTenantSlug } from '../lib/useTenantUnpaid';
import { usePublicSettings } from '../screens/legal-document/usePublicSettings';
const tenantNavigation = [
  {
    label: '連載',
    href: '/series',
    permission: 'seriesArticleView',
  },
  {
    label: '記事',
    href: '/articles',
    permission: 'seriesArticleView',
  },
  {
    label: 'ライター',
    href: '/writers',
    permission: 'writerManagement',
  },
  {
    label: 'レビュアー',
    href: '/reviewers',
    permission: 'reviewerManagement',
  },
  {
    label: '素材',
    href: '/source-materials',
    permission: 'sourceMaterialManagement',
  },
  {
    label: '配信',
    href: '/deliveries',
    permission: 'seriesArticleView',
  },
  {
    label: 'ユーザー',
    href: '/users',
    permission: 'userManagement',
  },
  {
    label: 'ロール',
    href: '/roles',
    permission: 'roleManagement',
  },
  {
    label: 'デリバリーチャネル',
    href: '/delivery-channels',
    permission: 'deliveryChannelManagement',
  },
] as const;
export function AppShell({ children }: { children: ReactNode }): JSX.Element {
  const { user, logout } = useSession();
  const { pathname } = useLocation();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const tenantSlug = useTenantSlug();
  const unpaidTenantSlug = useUnpaidTenantSlug();
  const publicSettings = usePublicSettings();
  const [open, setOpen] = useState(false);
  const isAdminScreen = pathname.startsWith('/admin/');
  const isSuperAdmin = user?.isSuperAdmin ?? false;
  const requestedAccountTenant = searchParams.get('tenant');
  const effectiveTenantSlug = isAdminScreen
    ? ''
    : pathname === '/account'
      ? user?.tenants.some((tenant) => tenant.slug === requestedAccountTenant)
        ? requestedAccountTenant
        : (user?.tenants[0]?.slug ?? '')
      : tenantSlug;
  const permissions = new Set(
    user?.tenants.flatMap((tenant) => tenant.permissions) ?? [],
  );
  const tenantLinks = effectiveTenantSlug
    ? tenantNavigation
        .map((item) => ({
          ...item,
          href: `/${effectiveTenantSlug}${item.href}`,
        }))
        .filter((item) => isSuperAdmin || permissions.has(item.permission))
    : [];
  const links =
    isSuperAdmin && isAdminScreen
      ? [
          { label: 'テナント', href: '/admin/tenants' },
          { label: 'LLM 利用量', href: '/admin/llm-usages' },
        ]
      : tenantLinks;
  const currentTenant = user?.tenants.find(
    (tenant) => tenant.slug === effectiveTenantSlug,
  );
  const tenantSections = new Set([
    ...tenantNavigation.map((item) => item.href.slice(1)),
  ]);
  const currentSection = pathname.split('/').filter(Boolean)[1];
  const selectedTenant =
    isSuperAdmin && isAdminScreen ? 'admin' : effectiveTenantSlug;
  const changeTenant = (value: string) => {
    if (value === 'admin') {
      navigate('/admin/tenants');
      return;
    }
    const section =
      currentSection && tenantSections.has(currentSection)
        ? currentSection
        : 'series';
    navigate(`/${value}/${section}`);
  };
  const menu = (
    <nav className="shell-nav" aria-label="メインメニュー">
      {links.map(({ label, href }) => {
        const link = (
          <Link
            className={cn(pathname === href && 'active')}
            to={href}
            onClick={() => setOpen(false)}
            key={href}
          >
            {label}
          </Link>
        );
        return label === 'ユーザー' ? (
          <span key={href} className="shell-nav-group">
            <div className="shell-section-label">設定</div>
            {link}
          </span>
        ) : (
          link
        );
      })}
    </nav>
  );
  return (
    <>
      <header className="app-header">
        <Button
          variant="ghost"
          className="hamburger"
          aria-label="メニュー"
          onClick={() => setOpen(true)}
        >
          <Menu />
        </Button>
        <div className="app-brand">記事配信</div>
        {isSuperAdmin ? (
          <TenantSwitcher
            tenants={user?.tenants ?? []}
            value={selectedTenant}
            onChange={changeTenant}
            isAdminScreen={isAdminScreen}
          />
        ) : (
          (effectiveTenantSlug ||
            (publicSettings.kind === 'loaded' &&
              !publicSettings.accountSecurityEnabled)) && (
            <div className="tenant-switcher">{currentTenant?.name}</div>
          )
        )}
        <div className="account-menu">
          <span className="avatar">
            {(user?.name ?? '')
              .split(/\s+/)
              .map((part) => part[0])
              .join('')
              .slice(0, 2)}
          </span>
          <details>
            <summary>{user?.name ?? '試験 太郎'}</summary>
            <div>
              <button
                onClick={() =>
                  (window.location.href = effectiveTenantSlug
                    ? `/account?tenant=${effectiveTenantSlug}`
                    : '/account')
                }
              >
                アカウント
              </button>
              <button onClick={() => void logout()}>ログアウト</button>
            </div>
          </details>
        </div>
      </header>
      <div className="app-layout">
        {!open && <aside className="desktop-sidebar">{menu}</aside>}
        <main className="app-main">
          {unpaidTenantSlug !== null && unpaidTenantSlug === tenantSlug ? (
            <TenantUnpaidNotice />
          ) : (
            children
          )}
        </main>
      </div>
      {open && (
        <Sheet open onClose={() => setOpen(false)}>
          {menu}
        </Sheet>
      )}
    </>
  );
}
