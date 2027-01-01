import type { Meta, StoryObj } from '@storybook/react';
import { SignupVerificationView } from './SignupVerificationView';

const meta = {
  title: '画面/新規申込み/メールアドレスの確認',
  component: SignupVerificationView,
} satisfies Meta<typeof SignupVerificationView>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Verifying: Story = { args: { state: { kind: 'verifying' } } };

export const Completed: Story = {
  args: { state: { kind: 'completed', tenantSlug: 'sample-tenant' } },
};

export const InvalidToken: Story = {
  args: { state: { kind: 'invalid_token' } },
};

export const EmailAlreadyRegistered: Story = {
  args: { state: { kind: 'email_already_registered' } },
};

export const LegalDocumentVersionChanged: Story = {
  args: { state: { kind: 'legal_document_version_changed' } },
};

export const Failed: Story = { args: { state: { kind: 'failed' } } };
