import type { Meta, StoryObj } from '@storybook/react';
import { SecondFactorPrompt } from './SecondFactorPrompt';

const meta = {
  title: '部品/二要素認証の入力',
  component: SecondFactorPrompt,
  args: {
    mode: 'code',
    value: '',
    onChange: () => undefined,
    onSubmit: () => undefined,
    onSwitchMode: () => undefined,
  },
} satisfies Meta<typeof SecondFactorPrompt>;
export default meta;

type Story = StoryObj<typeof meta>;

export const CodeEntry: Story = {};

export const RecoveryEntry: Story = {
  args: { mode: 'recovery' },
};

export const WrongCode: Story = {
  args: { value: '000000', error: '認証コードが違います' },
};

export const TooManyAttempts: Story = {
  args: {
    value: '000000',
    error: '試行回数が上限を超えました',
    submitting: false,
  },
};
