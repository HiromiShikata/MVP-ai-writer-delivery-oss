import { Button, Input } from '../../../../components/ui';
import { FormField } from '../../../../components/Shared';
import {
  legalDocumentSlugs,
  legalDocumentTitles,
} from '../../../../lib/legalDocumentSlug';
import type {
  SignupConsentVersions,
  SignupRequestFormValues,
} from '../../domain/signupRequestForm';

const readValues = (form: FormData): SignupRequestFormValues => ({
  ownerName: String(form.get('ownerName') ?? ''),
  email: String(form.get('email') ?? ''),
  tenantName: String(form.get('tenantName') ?? ''),
  password: String(form.get('password') ?? ''),
  passwordConfirmation: String(form.get('passwordConfirmation') ?? ''),
  termsOfServiceAgreed: form.get('termsOfServiceAgreed') === 'on',
  privacyPolicyAgreed: form.get('privacyPolicyAgreed') === 'on',
  specifiedCommercialTransactionsAgreed:
    form.get('specifiedCommercialTransactionsAgreed') === 'on',
});

export function SignupRequestForm({
  errorMessage,
  submitting,
  consentVersions,
  onSubmit,
}: {
  errorMessage: string;
  consentVersions: SignupConsentVersions | null;
  submitting: boolean;
  onSubmit: (values: SignupRequestFormValues) => void;
}): JSX.Element {
  return (
    <div className="auth-page">
      <section className="auth-card">
        <div className="auth-product">記事配信</div>
        <h1>新規申込み</h1>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit(readValues(new FormData(event.currentTarget)));
          }}
        >
          <FormField label="氏名">
            <Input name="ownerName" autoComplete="name" required />
          </FormField>
          <FormField label="メールアドレス">
            <Input name="email" type="email" autoComplete="email" required />
          </FormField>
          <FormField label="組織名">
            <Input name="tenantName" required />
          </FormField>
          <FormField label="パスワード">
            <Input
              name="password"
              type="password"
              autoComplete="new-password"
              required
            />
          </FormField>
          <FormField label="パスワード（確認）">
            <Input
              name="passwordConfirmation"
              type="password"
              autoComplete="new-password"
              required
            />
          </FormField>
          <label className="consent-field">
            <input type="checkbox" name="termsOfServiceAgreed" required />
            <span>
              <a
                href={`/legal/${legalDocumentSlugs.terms_of_service}`}
                target="_blank"
                rel="noreferrer"
              >
                {legalDocumentTitles.terms_of_service}
              </a>
              {consentVersions &&
                `（第${consentVersions.termsOfServiceVersion}版）`}
              に同意します
            </span>
          </label>
          <label className="consent-field">
            <input type="checkbox" name="privacyPolicyAgreed" required />
            <span>
              <a
                href={`/legal/${legalDocumentSlugs.privacy_policy}`}
                target="_blank"
                rel="noreferrer"
              >
                {legalDocumentTitles.privacy_policy}
              </a>
              {consentVersions &&
                `（第${consentVersions.privacyPolicyVersion}版）`}
              に同意します
            </span>
          </label>
          <label className="consent-field">
            <input
              type="checkbox"
              name="specifiedCommercialTransactionsAgreed"
              required
            />
            <span>
              <a
                href={`/legal/${legalDocumentSlugs.specified_commercial_transactions}`}
                target="_blank"
                rel="noreferrer"
              >
                {legalDocumentTitles.specified_commercial_transactions}
              </a>
              {consentVersions &&
                `（第${consentVersions.specifiedCommercialTransactionsVersion}版）`}
              に同意します
            </span>
          </label>
          {errorMessage && <p className="field-error">{errorMessage}</p>}
          <Button variant="primary" type="submit" disabled={submitting}>
            申込む
          </Button>
        </form>
      </section>
    </div>
  );
}
