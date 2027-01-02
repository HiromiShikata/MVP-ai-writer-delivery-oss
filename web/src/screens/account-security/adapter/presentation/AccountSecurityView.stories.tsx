import type { Meta, StoryObj } from '@storybook/react';
import { AccountSecurityView } from './AccountSecurityView';

const noop = () => undefined;

const actions = {
  onStartEnroll: noop,
  onStartRegenerate: noop,
  onStartDisable: noop,
  onCancel: noop,
  onEnrollPassword: noop,
  onEnrollCode: noop,
  onEnrollCodeChange: noop,
  onRegenerate: noop,
  onDisable: noop,
  onRecoveryCodesDone: noop,
};

const qrSvg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 10 10"><rect width="5" height="5"/></svg>';

const meta = {
  title: '画面/アカウント/セキュリティ',
  component: AccountSecurityView,
  args: {
    status: { enrolled: true, recoveryCodeCount: 7, requiredByTenantSlugs: [] },
    panel: { kind: 'none' },
    enrollCode: '',
    error: '',
    submitting: false,
    actions,
  },
} satisfies Meta<typeof AccountSecurityView>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Enrolled: Story = {};

export const Unenrolled: Story = {
  args: {
    status: {
      enrolled: false,
      recoveryCodeCount: 0,
      requiredByTenantSlugs: [],
    },
  },
};

export const RequiredByTenant: Story = {
  args: {
    status: {
      enrolled: true,
      recoveryCodeCount: 7,
      requiredByTenantSlugs: ['acme'],
    },
  },
};

export const EnrollPassword: Story = {
  args: {
    status: {
      enrolled: false,
      recoveryCodeCount: 0,
      requiredByTenantSlugs: [],
    },
    panel: { kind: 'enroll-password' },
  },
};

export const EnrollCode: Story = {
  args: {
    status: {
      enrolled: false,
      recoveryCodeCount: 0,
      requiredByTenantSlugs: [],
    },
    panel: { kind: 'enroll-code', qrSvg },
    enrollCode: '123456',
  },
};

export const Regenerate: Story = {
  args: { panel: { kind: 'regenerate' } },
};

export const Disable: Story = {
  args: { panel: { kind: 'disable' }, error: '認証コードが違います' },
};

export const RecoveryCodesShownOnce: Story = {
  args: {
    panel: {
      kind: 'recovery-codes',
      recoveryCodes: ['K7QF-2MZP-9WXR-4TBN', 'H3LD-8VCY-6JAS-1EGU'],
    },
  },
};

export const Unavailable: Story = {
  args: {
    error: '二要素認証は現在利用できません',
    status: {
      enrolled: false,
      recoveryCodeCount: 0,
      requiredByTenantSlugs: [],
    },
  },
};
