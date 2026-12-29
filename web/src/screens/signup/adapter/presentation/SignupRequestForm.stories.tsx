import type { Meta, StoryObj } from '@storybook/react';
import { SignupRequestForm } from './SignupRequestForm';

const consentVersions = {
  termsOfServiceVersion: 3,
  privacyPolicyVersion: 5,
  specifiedCommercialTransactionsVersion: 7,
};

const meta = {
  title: '画面/新規申込み/申込みフォーム',
  component: SignupRequestForm,
} satisfies Meta<typeof SignupRequestForm>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Editing: Story = {
  args: {
    errorMessage: '',
    submitting: false,
    consentVersions,
    onSubmit: () => undefined,
  },
};

export const PasswordMismatch: Story = {
  args: {
    errorMessage: 'パスワードが一致しません',
    submitting: false,
    consentVersions,
    onSubmit: () => undefined,
  },
};

export const Submitting: Story = {
  args: {
    errorMessage: '',
    submitting: true,
    consentVersions,
    onSubmit: () => undefined,
  },
};
