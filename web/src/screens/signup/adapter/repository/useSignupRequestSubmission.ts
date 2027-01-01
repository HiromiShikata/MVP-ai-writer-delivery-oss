import { useEffect, useState } from 'react';
import { ApiError, apiRequest } from '../../../../lib/api';
import type { LegalDocumentResponse } from '../../../legal-document/legalDocumentState';
import type {
  SignupConsentVersions,
  SignupRequestFormValues,
  SignupRequestSubmissionState,
} from '../../domain/signupRequestForm';

const loadConsentVersions = async (): Promise<SignupConsentVersions | null> => {
  const [terms, privacy, specified] = await Promise.all([
    apiRequest<LegalDocumentResponse>('/api/legal-documents/terms_of_service'),
    apiRequest<LegalDocumentResponse>('/api/legal-documents/privacy_policy'),
    apiRequest<LegalDocumentResponse>(
      '/api/legal-documents/specified_commercial_transactions',
    ),
  ]);
  if (!terms.document || !privacy.document || !specified.document) return null;
  return {
    termsOfServiceVersion: terms.document.version,
    privacyPolicyVersion: privacy.document.version,
    specifiedCommercialTransactionsVersion: specified.document.version,
  };
};

const submissionFailureMessage = (reason: unknown): string => {
  if (
    reason instanceof ApiError &&
    reason.code === 'legal_document_version_changed'
  )
    return '利用規約などが更新されました。画面を開き直してから申込んでください';
  if (reason instanceof ApiError && reason.code === 'invalid_request')
    return '入力内容を確認してください';
  if (reason instanceof ApiError && reason.code === 'signup_rate_limited')
    return reason.message;
  return '申込みを送信できませんでした。時間をおいて再度お試しください';
};

export function useSignupRequestSubmission(): {
  state: SignupRequestSubmissionState;
  consent: SignupConsentVersions | null;
  submit: (values: SignupRequestFormValues) => Promise<void>;
} {
  const [state, setState] = useState<SignupRequestSubmissionState>({
    kind: 'loading',
  });
  const [consent, setConsent] = useState<SignupConsentVersions | null>(null);

  useEffect(() => {
    let active = true;
    loadConsentVersions()
      .then((versions) => {
        if (active) {
          setConsent(versions);
          setState({ kind: 'editing' });
        }
      })
      .catch(() => {
        if (active) {
          setConsent(null);
          setState({ kind: 'editing' });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const submit = async (values: SignupRequestFormValues): Promise<void> => {
    if (state.kind === 'loading') return;
    if (consent === null) {
      setState({
        kind: 'failed',
        message: '利用規約などが未公開のため申込みできません',
      });
      return;
    }
    setState({ kind: 'submitting' });
    try {
      await apiRequest('/api/signup-requests', {
        method: 'POST',
        body: JSON.stringify({
          email: values.email,
          ownerName: values.ownerName,
          tenantName: values.tenantName,
          password: values.password,
          consent,
        }),
      });
      setState({ kind: 'sent', email: values.email });
    } catch (reason) {
      setState({ kind: 'failed', message: submissionFailureMessage(reason) });
    }
  };

  return { state, consent, submit };
}
