import type { Meta, StoryObj } from '@storybook/react-vite';
import Screen from './index';
import { withStoryContext } from '../../testing/storyContext';
const meta = {
  title: 'Screens/role-detail',
  component: Screen,
  decorators: [withStoryContext('/example-corp/roles/role-sample-reviewer')],
} satisfies Meta<typeof Screen>;
export default meta;
export const Default: StoryObj<typeof meta> = {};
