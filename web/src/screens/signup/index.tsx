import { useState } from 'react';
import { SignupRequestForm } from './adapter/presentation/SignupRequestForm';
import { SignupRequestSentView } from './adapter/presentation/SignupRequestSentView';
import { useSignupRequestSubmission } from './adapter/repository/useSignupRequestSubmission';
import { validateSignupRequestForm } from './domain/signupRequestForm';

export default function SignupScreen(): JSX.Element {
  const [validationMessage, setValidationMessage] = useState('');
  const { state, consent, submit } = useSignupRequestSubmission();
  if (state.kind === 'sent') return <SignupRequestSentView />;
  return (
    <SignupRequestForm
      errorMessage={
        validationMessage || (state.kind === 'failed' ? state.message : '')
      }
      submitting={state.kind === 'submitting'}
      consentVersions={consent}
      onSubmit={(values) => {
        const message = validateSignupRequestForm(values);
        setValidationMessage(message ?? '');
        if (message === null) void submit(values);
      }}
    />
  );
}
