import { Card, CardContent, CardHeader, Badge } from '../../components/ui';
import { PageHeader } from '../../components/Shared';
import { useSession } from '../../lib/useSession';
import { useSearchParams } from 'react-router-dom';
import { usePublicSettings } from '../legal-document/usePublicSettings';
export default function AccountScreen(): JSX.Element {
  const { user } = useSession();
  const [searchParams] = useSearchParams();
  const signupSettings = usePublicSettings();
  const requestedTenant = searchParams.get('tenant');
  const tenant =
    user?.tenants.find((item) => item.slug === requestedTenant) ??
    user?.tenants[0];
  return (
    <>
      <PageHeader title="アカウント" />
      <Card>
        <CardHeader>
          <h2>プロフィール</h2>
        </CardHeader>
        <CardContent>
          <div className="profile-grid">
            <strong>名前</strong>
            <span>{user?.name ?? '試験 太郎'}</span>
            <strong>メール</strong>
            <span>{user?.email ?? 'taro@example.test'}</span>
            <strong>ロール</strong>
            <span>
              {tenant?.roleNames.length ? (
                tenant.roleNames.map((roleName) => (
                  <Badge key={roleName}>{roleName}</Badge>
                ))
              ) : (
                <Badge>{user?.isSuperAdmin ? 'SuperAdmin' : '-'}</Badge>
              )}
            </span>
          </div>
        </CardContent>
      </Card>
      {signupSettings.kind === 'loaded' &&
        signupSettings.accountSecurityEnabled && (
          <Card>
            <CardHeader>
              <h2>セキュリティ</h2>
            </CardHeader>
            <CardContent>
              <div className="account-security-links">
                <a href="/account/security">二要素認証</a>
                {tenant?.isOwner && (
                  <a href={`/${tenant.slug}/settings/security`}>
                    テナントのセキュリティ設定
                  </a>
                )}
              </div>
            </CardContent>
          </Card>
        )}
    </>
  );
}
