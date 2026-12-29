import type { Meta, StoryObj } from '@storybook/react';
import { TotpCodeField } from './TotpCodeField';

const meta = {
  title: '部品/認証コード入力',
  component: TotpCodeField,
  args: { label: '認証コード', value: '', onChange: () => undefined },
} satisfies Meta<typeof TotpCodeField>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

export const Filled: Story = {
  args: { value: '123456' },
};
