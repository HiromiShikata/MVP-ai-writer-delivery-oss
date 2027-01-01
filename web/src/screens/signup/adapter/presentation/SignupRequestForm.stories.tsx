import type { Meta, StoryObj } from '@storybook/react';
import { SignupRequestForm } from './SignupRequestForm';

const meta = {
  title: '画面/新規申込み/申込みフォーム',
  component: SignupRequestForm,
} satisfies Meta<typeof SignupRequestForm>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Editing: Story = {
  args: {
    errorMessage: '',
    loading: false,
    submitting: false,
    onSubmit: () => undefined,
  },
};

export const RateLimited: Story = {
  args: {
    errorMessage:
      '同じメールアドレスへの申込みは10分ほど空けてから再度お試しください',
    loading: false,
    submitting: false,
    onSubmit: () => undefined,
  },
};

export const Submitting: Story = {
  args: {
    errorMessage: '',
    loading: false,
    submitting: true,
    onSubmit: () => undefined,
  },
};
