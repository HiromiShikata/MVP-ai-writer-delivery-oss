import { Navigate } from 'react-router-dom';
import type { LegalDocumentKind } from '../../../../src/domain/entity/LegalDocument';
import { useLegalDocument } from './useLegalDocument';
import { LegalDocumentView } from './LegalDocumentView';
import { useSelfSignupSettings } from './useSelfSignupSettings';
import { legalDocumentTitles } from '../../lib/legalDocumentSlug';

export function LegalDocumentScreen({
  kind,
}: {
  kind: LegalDocumentKind;
}): JSX.Element {
  const state = useLegalDocument(kind);
  if (state.kind === 'not-found') return <Navigate to="/login" replace />;
  return <LegalDocumentView title={legalDocumentTitles[kind]} state={state} />;
}

export function LegalDocumentGate({
  kind,
}: {
  kind: LegalDocumentKind;
}): JSX.Element | null {
  const state = useSelfSignupSettings();
  if (state.kind === 'loading') return null;
  if (state.kind === 'failed')
    return (
      <LegalDocumentView
        title={legalDocumentTitles[kind]}
        state={{ kind: 'failed' }}
      />
    );
  if (!state.selfSignupEnabled) return <Navigate to="/login" replace />;
  return <LegalDocumentScreen kind={kind} />;
}
