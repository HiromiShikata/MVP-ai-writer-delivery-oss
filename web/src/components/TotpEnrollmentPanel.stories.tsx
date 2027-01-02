import type { Meta, StoryObj } from '@storybook/react';
import { TotpEnrollmentPanel } from './TotpEnrollmentPanel';

const qrSvg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 10 10"><rect width="5" height="5"/><rect x="5" y="5" width="5" height="5"/></svg>';

const meta = {
  title: '部品/認証アプリ登録',
  component: TotpEnrollmentPanel,
  args: {
    qrSvg,
    code: '',
    onCodeChange: () => undefined,
    onSubmit: () => undefined,
  },
} satisfies Meta<typeof TotpEnrollmentPanel>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Waiting: Story = {};

export const ReadyToConfirm: Story = {
  args: { code: '123456' },
};

export const Submitting: Story = {
  args: { code: '123456', submitting: true },
};

export const InvalidCode: Story = {
  args: { code: '123456', error: '認証コードが違います' },
};
