import type { Meta, StoryObj } from '@storybook/react';
import { ReauthForm } from './ReauthForm';

const meta = {
  title: '部品/再認証',
  component: ReauthForm,
  args: {
    includeCode: true,
    submitLabel: '解除する',
    onSubmit: () => undefined,
  },
} satisfies Meta<typeof ReauthForm>;
export default meta;

type Story = StoryObj<typeof meta>;

export const WithCode: Story = {};

export const PasswordOnly: Story = {
  args: { includeCode: false, submitLabel: 'QRコードを表示' },
};

export const Rejected: Story = {
  args: { error: '再認証が必要です' },
};
