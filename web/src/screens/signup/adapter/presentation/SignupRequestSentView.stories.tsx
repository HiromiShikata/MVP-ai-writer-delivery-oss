import type { Meta, StoryObj } from '@storybook/react';
import { SignupRequestSentView } from './SignupRequestSentView';

const meta = {
  title: '画面/新規申込み/送信完了',
  component: SignupRequestSentView,
} satisfies Meta<typeof SignupRequestSentView>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Sent: Story = {
  args: { email: 'applicant@example.com' },
};
