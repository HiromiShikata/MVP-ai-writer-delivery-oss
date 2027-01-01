import { useState } from 'react';
import { SignupRequestForm } from './adapter/presentation/SignupRequestForm';
import { SignupRequestSentView } from './adapter/presentation/SignupRequestSentView';
import { useSignupRequestSubmission } from './adapter/repository/useSignupRequestSubmission';
import { validateSignupRequestForm } from './domain/signupRequestForm';

export default function SignupScreen(): JSX.Element {
  const [validationMessage, setValidationMessage] = useState('');
  const { state, submit } = useSignupRequestSubmission();
  if (state.kind === 'sent')
    return <SignupRequestSentView email={state.email} />;
  return (
    <SignupRequestForm
      errorMessage={
        validationMessage || (state.kind === 'failed' ? state.message : '')
      }
      loading={state.kind === 'loading'}
      submitting={state.kind === 'submitting'}
      onSubmit={(values) => {
        const message = validateSignupRequestForm(values);
        setValidationMessage(message ?? '');
        if (message === null) void submit(values);
      }}
    />
  );
}
