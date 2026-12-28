import type { Meta, StoryObj } from '@storybook/react';
import { TenantSwitcher } from './TenantSwitcher';

const meta = {
  title: '共有/テナント切り替え',
  component: TenantSwitcher,
} satisfies Meta<typeof TenantSwitcher>;
export default meta;

const tenants = [
  { slug: 'example-corp', name: '架空制作株式会社' },
  { slug: 'example-corp-check', name: '架空制作株式会社 検証' },
];

export const TenantScreen: StoryObj<typeof TenantSwitcher> = {
  args: {
    tenants,
    value: 'example-corp',
    onChange: () => undefined,
    isAdminScreen: false,
  },
};

export const AdminScreen: StoryObj<typeof TenantSwitcher> = {
  args: {
    tenants,
    value: 'admin',
    onChange: () => undefined,
    isAdminScreen: true,
  },
};
