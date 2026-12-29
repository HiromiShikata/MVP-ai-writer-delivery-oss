import type { Meta, StoryObj } from '@storybook/react';
import { TenantUnpaidNotice } from './TenantUnpaidNotice';

const meta = {
  title: '共有/お支払いが必要',
  component: TenantUnpaidNotice,
} satisfies Meta<typeof TenantUnpaidNotice>;
export default meta;

export const Default: StoryObj<typeof TenantUnpaidNotice> = {};
