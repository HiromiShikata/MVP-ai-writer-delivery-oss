import { useState } from 'react';
import { useTenantSlug } from '../../lib/useTenantSlug';
import { useResource } from '../../lib/useResource';
import { useOptionalSession } from '../../lib/useSession';
import { useCsvBulkImport } from '../../lib/useCsvBulkImport';
import {
  PageHeader,
  ResponsiveTable,
  StatusBadge,
  LoadingView,
  ErrorView,
} from '../../components/Shared';
import { Button, Card, CardHeader, DropdownMenu } from '../../components/ui';
import { CsvBulkImportDialog } from '../../components/CsvBulkImportDialog';
import { userSchema } from '../../../../src/shared/apiContract';
import { z } from 'zod';
import { Link } from 'react-router-dom';
type User = z.infer<typeof userSchema>;
type List = { items: User[]; total: number };
type UserCsvImportRow = {
  line: number;
  email: string;
  roleName: string;
  deliveryChannelNames: string[];
  outcome: { kind: 'create' | 'update' | 'error'; message?: string };
};
const previewMessages = {
  create: '新規に招待します',
  update: '既存のユーザーのロールと見られるチャネルを CSV の値に置き換えます',
  error: '',
};
export default function UserList(): JSX.Element {
  const tenantSlug = useTenantSlug();
  const session = useOptionalSession();
  const csvBulkImportEnabled = session?.user?.csvBulkImportEnabled === true;
  const canImportUsers =
    csvBulkImportEnabled &&
    (session.user.tenants
      .find((tenant) => tenant.slug === tenantSlug)
      ?.permissions.includes('userManagement') ??
      false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const { data, loading, error, reload } = useResource<List>(
    `/api/tenants/${tenantSlug}/users`,
  );
  const csvImport = useCsvBulkImport<UserCsvImportRow>(
    `/api/tenants/${tenantSlug}/users/csv-import`,
    (row) => ({
      line: row.line,
      summary: `${row.email} / ${row.roleName}${row.deliveryChannelNames.length ? ` / ${row.deliveryChannelNames.join('、')}` : ''}`,
      status: row.outcome.kind,
      message: row.outcome.message ?? previewMessages[row.outcome.kind],
    }),
    reload,
    ({ createdCount, updatedCount, errorCount }) =>
      `${createdCount} 件を招待し、${updatedCount} 件を更新しました。招待した人は、招待を受け入れると一覧に出ます。エラーの ${errorCount} 件は登録していません`,
  );
  if (loading && !csvBulkImportEnabled) return <LoadingView />;
  if (error && !loading) return <ErrorView message={error} onRetry={reload} />;
  const users = data?.items ?? [];
  return (
    <>
      <PageHeader
        title="ユーザー"
        actions={
          <>
            {canImportUsers && (
              <DropdownMenu label="⋯">
                <Button onClick={() => setDialogOpen(true)}>
                  CSV で一括登録
                </Button>
              </DropdownMenu>
            )}
            <Link to={`/${tenantSlug}/users/new`}>
              <Button variant="primary">＋ユーザーを招待</Button>
            </Link>
          </>
        }
      />
      <CsvBulkImportDialog
        open={dialogOpen}
        title="CSV で一括登録"
        formatDescription="1 行目は email,role,delivery_channels の見出しにしてください。role はこのテナントのロール名、delivery_channels は「;」で区切ったデリバリーチャネル名です。"
        previewRows={csvImport.previewRows}
        errorMessage={csvImport.errorMessage}
        committedMessage={csvImport.committedMessage}
        canCommit={csvImport.canCommit}
        busy={csvImport.busy}
        onFileSelect={csvImport.selectFile}
        onCommit={csvImport.commit}
        onClose={() => {
          setDialogOpen(false);
          csvImport.reset();
        }}
      />
      {loading ? (
        <LoadingView />
      ) : (
        <Card>
          <CardHeader>
            <h2>
              ユーザー一覧 <span className="badge">{data?.total ?? 0} 件</span>
            </h2>
          </CardHeader>
          <ResponsiveTable
            headers={['ユーザー', 'メール', 'ロール', '状態', '操作']}
            rows={users.map((user) => [
              user.name,
              user.email,
              user.roleNames?.join('、') || '未割り当て',
              <StatusBadge
                status={user.status === 'active' ? 'active' : 'suspended'}
              />,
              <Link to={`/${tenantSlug}/users/${user.id}`}>
                <Button>開く →</Button>
              </Link>,
            ])}
          />
        </Card>
      )}
    </>
  );
}
export function UserListStory(): JSX.Element {
  return <UserList />;
}
