import { useResource } from '../../lib/useResource';
import { PageHeader, LoadingView, ErrorView } from '../../components/Shared';
import { Card, CardHeader, CardContent } from '../../components/ui';
import type { LlmUsage } from '../../../../src/shared/apiContract';
type List = { items: LlmUsage[]; total: number };
export default function AdminLlmUsages(): JSX.Element {
  const { data, loading, error, reload } = useResource<List>(
    '/api/admin/llm-usages',
  );
  if (loading) return <LoadingView />;
  if (error) return <ErrorView message={error} onRetry={reload} />;
  return (
    <>
      <PageHeader title="LLM 利用量" />
      <Card>
        <CardHeader>
          <h2>
            LLM 利用量 <span className="badge">{data?.total ?? 0} 件</span>
          </h2>
        </CardHeader>
        <CardContent>
          {!data?.items.length ? (
            <div className="state-view">利用量はありません</div>
          ) : (
            <table className="ui-table">
              <thead>
                <tr>
                  <th>用途</th>
                  <th>モデル</th>
                  <th>入力トークン</th>
                  <th>出力トークン</th>
                  <th>費用</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((u) => (
                  <tr key={u.id}>
                    <td>{u.purpose}</td>
                    <td>{u.model}</td>
                    <td>{u.inputTokens}</td>
                    <td>{u.outputTokens}</td>
                    <td>${u.costUsd.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </>
  );
}
export function AdminLlmUsagesStory(): JSX.Element {
  return <AdminLlmUsages />;
}
