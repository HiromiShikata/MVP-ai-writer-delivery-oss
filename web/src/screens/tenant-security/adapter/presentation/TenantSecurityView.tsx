import {
  ConfirmDialog,
  PageHeader,
  ResponsiveTable,
} from '../../../../components/Shared';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  Checkbox,
} from '../../../../components/ui';
import type { TenantTotpUser } from '../../domain/tenantTotpUser';

export function TenantSecurityView({
  requireTotp,
  notEnrolledCount,
  users,
  message,
  error,
  submitting,
  resetTarget,
  onRequireTotpChange,
  onSave,
  onRequestReset,
  onConfirmReset,
  onCancelReset,
}: {
  requireTotp: boolean;
  notEnrolledCount: number;
  users: TenantTotpUser[];
  message: string;
  error: string;
  submitting: boolean;
  resetTarget: TenantTotpUser | null;
  onRequireTotpChange: (requireTotp: boolean) => void;
  onSave: () => void;
  onRequestReset: (user: TenantTotpUser) => void;
  onConfirmReset: () => void;
  onCancelReset: () => void;
}): JSX.Element {
  return (
    <>
      <PageHeader title="セキュリティ設定" />
      <Card>
        <CardHeader>
          <h2>二要素認証</h2>
        </CardHeader>
        <CardContent>
          <label className="form-field totp-requirement-toggle">
            <Checkbox
              checked={requireTotp}
              onChange={(event) => onRequireTotpChange(event.target.checked)}
            />
            <span>全ユーザーに二要素認証を必須にする</span>
          </label>
          {error && <p className="field-error">{error}</p>}
          {message && <p className="success-message">{message}</p>}
          <Button variant="primary" disabled={submitting} onClick={onSave}>
            保存
          </Button>
        </CardContent>
      </Card>
      <div className="tenant-security-users">
        <Card>
          <CardHeader>
            <h2>ユーザー</h2>
          </CardHeader>
          <CardContent>
            <p>
              <span className="badge">
                認証アプリ未登録 {notEnrolledCount} 名
              </span>
            </p>
            <ResponsiveTable
              headers={['名前', 'メール', '認証アプリ', '操作']}
              rows={users.map((user) => [
                user.name,
                user.email,
                user.authenticatorActive ? '登録済み' : '未登録',
                <Button key={user.id} onClick={() => onRequestReset(user)}>
                  二要素認証をリセット
                </Button>,
              ])}
            />
          </CardContent>
        </Card>
      </div>
      {resetTarget && (
        <ConfirmDialog
          title="二要素認証のリセット"
          message={`${resetTarget.name} の二要素認証と回復コードを削除し、ログイン中のセッションを終了します`}
          onConfirm={onConfirmReset}
          onCancel={onCancelReset}
        />
      )}
    </>
  );
}
