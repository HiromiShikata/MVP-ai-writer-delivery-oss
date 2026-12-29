import type { Meta, StoryObj } from '@storybook/react';
import { TenantSecurityView } from './TenantSecurityView';

const noop = () => undefined;

const users = [
  {
    id: 'user-2',
    name: '山本 花子',
    email: 'hanako@example.test',
    authenticatorActive: true,
  },
  {
    id: 'user-3',
    name: '鈴木 健',
    email: 'ken@example.test',
    authenticatorActive: false,
  },
];

const meta = {
  title: '画面/テナント/セキュリティ設定',
  component: TenantSecurityView,
  args: {
    requireTotp: false,
    notEnrolledCount: 1,
    users,
    message: '',
    error: '',
    submitting: false,
    resetTarget: null,
    onRequireTotpChange: noop,
    onSave: noop,
    onRequestReset: noop,
    onConfirmReset: noop,
    onCancelReset: noop,
  },
} satisfies Meta<typeof TenantSecurityView>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Off: Story = {};

export const On: Story = {
  args: { requireTotp: true },
};

export const Saved: Story = {
  args: { requireTotp: true, message: '保存しました' },
};

export const SaveFailed: Story = {
  args: { error: '権限がありません' },
};

export const AllEnrolled: Story = {
  args: {
    requireTotp: true,
    notEnrolledCount: 0,
    users: users.map((user) => ({ ...user, authenticatorActive: true })),
  },
};

export const ConfirmReset: Story = {
  args: { requireTotp: true, resetTarget: users[0] },
};
