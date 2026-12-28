import { useEffect, useState } from 'react';
import type { LegalDocumentKind } from '../../../../src/domain/entity/LegalDocument';
import { ApiError, apiRequest } from '../../lib/api';
import type {
  LegalDocumentResponse,
  LegalDocumentState,
} from './legalDocumentState';

export function useLegalDocument(kind: LegalDocumentKind): LegalDocumentState {
  const [state, setState] = useState<LegalDocumentState>({ kind: 'loading' });

  useEffect(() => {
    setState({ kind: 'loading' });
    void apiRequest<LegalDocumentResponse>(`/api/legal-documents/${kind}`)
      .then((response) =>
        setState(
          response.document
            ? { kind: 'published', document: response.document }
            : { kind: 'not-published' },
        ),
      )
      .catch((reason: unknown) => {
        setState(
          reason instanceof ApiError && reason.status === 404
            ? { kind: 'not-found' }
            : { kind: 'failed' },
        );
      });
  }, [kind]);

  return state;
}
