import type { FormEvent } from 'react';
import { RecoveryCodesPanel } from '../../../../components/RecoveryCodesPanel';
import { ReauthForm } from '../../../../components/ReauthForm';
import { TotpEnrollmentPanel } from '../../../../components/TotpEnrollmentPanel';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
} from '../../../../components/ui';
import type {
  AccountSecurityPanel,
  AccountTotpStatus,
} from '../../domain/accountTotpStatus';

export type AccountSecurityActions = {
  onStartEnroll: () => void;
  onStartRegenerate: () => void;
  onStartDisable: () => void;
  onCancel: () => void;
  onEnrollPassword: (currentPassword: string) => void;
  onEnrollCode: (code: string) => void;
  onEnrollCodeChange: (code: string) => void;
  onRegenerate: (values: { currentPassword: string; code: string }) => void;
  onDisable: (values: { currentPassword: string; code: string }) => void;
  onRecoveryCodesDone: () => void;
};

export function AccountSecurityView({
  status,
  panel,
  enrollCode,
  error,
  submitting,
  actions,
}: {
  status: AccountTotpStatus;
  panel: AccountSecurityPanel;
  enrollCode: string;
  error: string;
  submitting: boolean;
  actions: AccountSecurityActions;
}): JSX.Element {
  const requiredByTenant = status.requiredByTenantSlugs.length > 0;
  const idle = panel.kind === 'none';
  const enrolled = status.enrolled || panel.kind === 'recovery-codes';
  const recoveryCodeCount =
    panel.kind === 'recovery-codes'
      ? panel.recoveryCodes.length
      : status.recoveryCodeCount;
  return (
    <>
      <Card>
        <CardHeader>
          <h2>認証アプリ</h2>
        </CardHeader>
        <CardContent>
          <div className="profile-grid">
            <strong>状態</strong>
            <span>{enrolled ? '設定済み' : '未設定'}</span>
            {enrolled && (
              <>
                <strong>回復コード</strong>
                <span>{`回復コードの残り ${recoveryCodeCount} 件`}</span>
              </>
            )}
          </div>
          {requiredByTenant && (
            <p className="field-error">所属テナントで二要素認証が必須です</p>
          )}
          {idle && error && <p className="field-error">{error}</p>}
          {idle && !enrolled && (
            <div className="recovery-codes-actions">
              <Button variant="primary" onClick={actions.onStartEnroll}>
                認証アプリを設定
              </Button>
            </div>
          )}
          {idle && status.enrolled && (
            <div className="recovery-codes-actions">
              <Button onClick={actions.onStartRegenerate}>
                回復コードを再発行
              </Button>
              <Button
                disabled={requiredByTenant}
                onClick={actions.onStartDisable}
              >
                二要素認証を解除
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
      {panel.kind !== 'none' && panel.kind !== 'recovery-codes' && (
        <Card>
          <CardContent>
            {panel.kind === 'enroll-password' && (
              <ReauthForm
                includeCode={false}
                submitLabel="QRコードを表示"
                error={error}
                submitting={submitting}
                onSubmit={(values) =>
                  actions.onEnrollPassword(values.currentPassword)
                }
              />
            )}
            {panel.kind === 'enroll-code' && (
              <TotpEnrollmentPanel
                qrSvg={panel.qrSvg}
                code={enrollCode}
                error={error}
                submitting={submitting}
                onCodeChange={actions.onEnrollCodeChange}
                onSubmit={(event: FormEvent<HTMLFormElement>) => {
                  event.preventDefault();
                  actions.onEnrollCode(enrollCode);
                }}
              />
            )}
            {panel.kind === 'regenerate' && (
              <ReauthForm
                includeCode
                submitLabel="再発行する"
                error={error}
                submitting={submitting}
                onSubmit={actions.onRegenerate}
              />
            )}
            {panel.kind === 'disable' && (
              <ReauthForm
                includeCode
                submitLabel="解除する"
                error={error}
                submitting={submitting}
                onSubmit={actions.onDisable}
              />
            )}
            <Button variant="ghost" onClick={actions.onCancel}>
              キャンセル
            </Button>
          </CardContent>
        </Card>
      )}
      {panel.kind === 'recovery-codes' && (
        <Card>
          <CardContent>
            <RecoveryCodesPanel
              recoveryCodes={panel.recoveryCodes}
              doneLabel="完了"
              onDone={actions.onRecoveryCodesDone}
            />
          </CardContent>
        </Card>
      )}
    </>
  );
}
