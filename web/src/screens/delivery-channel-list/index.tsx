import { useState } from 'react';
import { useTenantSlug } from '../../lib/useTenantSlug';
import { Link } from 'react-router-dom';
import { useResource } from '../../lib/useResource';
import { useOptionalSession } from '../../lib/useSession';
import { useCsvBulkImport } from '../../lib/useCsvBulkImport';
import {
  PageHeader,
  ResponsiveTable,
  LoadingView,
  ErrorView,
} from '../../components/Shared';
import { Button, Card, CardHeader, DropdownMenu } from '../../components/ui';
import { CsvBulkImportDialog } from '../../components/CsvBulkImportDialog';
import { deliveryChannelSchema } from '../../../../src/shared/apiContract';
import { z } from 'zod';
type Channel = z.infer<typeof deliveryChannelSchema> & {
  hasIntegration: boolean;
};
type List = { items: Channel[]; total: number };
type DeliveryChannelCsvImportRow = {
  line: number;
  name: string;
  readerDescription: string;
  outcome: { kind: 'create' | 'error'; message?: string };
};
export default function DeliveryChannelList(): JSX.Element {
  const tenantSlug = useTenantSlug();
  const session = useOptionalSession();
  const csvBulkImportEnabled = session?.user?.csvBulkImportEnabled === true;
  const canImportChannels =
    csvBulkImportEnabled &&
    (session.user.tenants
      .find((tenant) => tenant.slug === tenantSlug)
      ?.permissions.includes('deliveryChannelManagement') ??
      false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const { data, loading, error, reload } = useResource<List>(
    `/api/tenants/${tenantSlug}/delivery-channels`,
  );
  const csvImport = useCsvBulkImport<DeliveryChannelCsvImportRow>(
    `/api/tenants/${tenantSlug}/delivery-channels/csv-import`,
    (row) => ({
      line: row.line,
      summary: row.name,
      status: row.outcome.kind,
      message: row.outcome.message ?? '新規に作成します',
    }),
    reload,
  );
  if (loading && !csvBulkImportEnabled) return <LoadingView />;
  if (error && !loading) return <ErrorView message={error} onRetry={reload} />;
  return (
    <>
      <PageHeader
        title="デリバリーチャネル"
        actions={
          <>
            {canImportChannels && (
              <DropdownMenu label="⋯">
                <Button onClick={() => setDialogOpen(true)}>
                  CSV で一括登録
                </Button>
              </DropdownMenu>
            )}
            <Link to={`/${tenantSlug}/delivery-channels/new`}>
              <Button variant="primary">＋デリバリーチャネルを作成</Button>
            </Link>
          </>
        }
      />
      <CsvBulkImportDialog
        open={dialogOpen}
        title="CSV で一括登録"
        formatDescription="1 行目は name,reader_description の見出しにしてください。name はデリバリーチャネル名、reader_description は読者への説明です。"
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
              デリバリーチャネル一覧{' '}
              <span className="badge">{data?.total ?? 0} 件</span>
            </h2>
          </CardHeader>
          <ResponsiveTable
            headers={[
              'デリバリーチャネル',
              'デリバリーチャネルインテグレーション',
              '操作',
            ]}
            rows={(data?.items ?? []).map((c) => [
              c.name,
              c.hasIntegration ? '設定済み' : '未設定',
              <Link to={`/${tenantSlug}/delivery-channels/${c.id}`}>
                <Button>開く →</Button>
              </Link>,
            ])}
          />
        </Card>
      )}
    </>
  );
}
export function DeliveryChannelListStory(): JSX.Element {
  return <DeliveryChannelList />;
}
