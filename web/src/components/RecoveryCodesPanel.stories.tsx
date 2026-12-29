import type { Meta, StoryObj } from '@storybook/react';
import { RecoveryCodesPanel } from './RecoveryCodesPanel';

const meta = {
  title: '部品/回復コード表示',
  component: RecoveryCodesPanel,
  args: {
    recoveryCodes: [
      'K7QF-2MZP-9WXR-4TBN',
      'H3LD-8VCY-6JAS-1EGU',
      'R5NW-0XKM-7PZD-2QFT',
      'B9TA-4HYS-3LCV-8MUE',
    ],
  },
} satisfies Meta<typeof RecoveryCodesPanel>;
export default meta;

type Story = StoryObj<typeof meta>;

export const OnlyShown: Story = {};

export const WithCompletion: Story = {
  args: { onDone: () => undefined, doneLabel: '次へ' },
};
