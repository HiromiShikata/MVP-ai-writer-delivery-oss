import type { Meta, StoryObj } from '@storybook/react-vite';
import Screen from './index';
import { withStoryContext } from '../../testing/storyContext';
const meta = {
  title: 'Screens/admin-tenant-detail',
  component: Screen,
  decorators: [withStoryContext('/admin/tenants/example-corp')],
} satisfies Meta<typeof Screen>;
export default meta;
export const Default: StoryObj<typeof meta> = {};
