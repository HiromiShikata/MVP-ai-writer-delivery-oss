import type { Meta, StoryObj } from '@storybook/react';
import {
  PageHeader,
  ResponsiveTable,
  StatusBadge,
  NumberedLines,
} from './Shared';
const meta = { title: '共有/基本', component: PageHeader } satisfies Meta<
  typeof PageHeader
>;
export default meta;
export const Header: StoryObj<typeof PageHeader> = {
  args: { title: 'アカウント' },
};
export const Table: StoryObj<typeof ResponsiveTable> = {
  render: () => (
    <ResponsiveTable
      headers={['名前', '状態']}
      rows={[[<>試験 太郎</>, <StatusBadge status="active" />]]}
    />
  ),
};
export const Lines: StoryObj<typeof NumberedLines> = {
  render: () => (
    <NumberedLines
      lines={[
        'Example Event 2026のご案内です。',
        'ブースでは実例を紹介します。',
      ]}
    />
  ),
};
