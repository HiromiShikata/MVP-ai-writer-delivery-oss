import type { Meta, StoryObj } from '@storybook/react-vite';
import Screen from './index';
const meta = {
  title: 'Screens/admin-tenant-list',
  component: Screen,
} satisfies Meta<typeof Screen>;
export default meta;
export const Default: StoryObj<typeof meta> = {};
