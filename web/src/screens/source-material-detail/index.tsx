import { Button } from '../../components/ui';
import { DetailCard, DetailLayout } from '../writer-list/shared';
import { useTenantSlug } from '../../lib/useTenantSlug';
import { useNavigate, useParams } from 'react-router-dom';
import { useResource } from '../../lib/useResource';
import { apiRequest } from '../../lib/api';
import { ConfirmDialog, LoadingView, ErrorView } from '../../components/Shared';
import { useSession } from '../../lib/useSession';
import { formatDateJst } from '../../lib/date';
import { useState } from 'react';
type SourceMaterial = {
  title: string;
  kind: string;
  source: string;
  body: string;
  importedAt: string;
};
export default function SourceMaterialDetail(): JSX.Element {
  const tenantSlug = useTenantSlug();
  const { id } = useParams();
  const navigate = useNavigate();
  const [deletionError, setDeletionError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const { featureFlags } = useSession();
  const resource = useResource<SourceMaterial>(
    `/api/tenants/${tenantSlug}/source-materials/${id}`,
  );
  if (resource.loading) return <LoadingView />;
  if (resource.error || !resource.data)
    return <ErrorView message={resource.error ?? '素材を読み込めません'} />;
  const material = resource.data;
  const deleteMaterial = async () => {
    setDeletionError(null);
    setConfirming(false);
    try {
      await apiRequest(`/api/tenants/${tenantSlug}/source-materials/${id}`, {
        method: 'DELETE',
      });
      navigate(`/${tenantSlug}/source-materials`);
    } catch (error) {
      setDeletionError(
        error instanceof Error ? error.message : '削除に失敗しました',
      );
    }
  };
  return (
    <DetailLayout title={material.title} badge="素材">
      <DetailCard title={material.kind}>
        {deletionError && <ErrorView message={deletionError} />}
        <p>
          <strong>出典</strong> {material.source}
        </p>
        <p>
          <strong>内容</strong>
        </p>
        <p>{material.body}</p>
        <p>
          <strong>取り込み日時</strong> {formatDateJst(material.importedAt)}
        </p>
        <Button
          onClick={() =>
            featureFlags.webOperationMenusEnabled
              ? setConfirming(true)
              : void deleteMaterial()
          }
        >
          削除
        </Button>
      </DetailCard>
      {confirming && (
        <ConfirmDialog
          title="素材を削除"
          message="この素材を削除しますか？"
          onCancel={() => setConfirming(false)}
          onConfirm={() => void deleteMaterial()}
        />
      )}
    </DetailLayout>
  );
}
