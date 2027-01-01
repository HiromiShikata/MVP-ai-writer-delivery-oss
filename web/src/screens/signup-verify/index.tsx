import { useSearchParams } from 'react-router-dom';
import { SignupVerificationView } from './adapter/presentation/SignupVerificationView';
import { useSignupVerification } from './adapter/repository/useSignupVerification';

export default function SignupVerifyScreen(): JSX.Element {
  const [searchParams] = useSearchParams();
  const state = useSignupVerification(searchParams.get('token') ?? '');
  return <SignupVerificationView state={state} />;
}
