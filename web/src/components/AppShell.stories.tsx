import type { Meta, StoryObj } from '@storybook/react-vite';
import { AppShell } from './AppShell';
import { withStoryContext } from '../testing/storyContext';
const meta = {
  title: 'Components/AppShell',
  component: AppShell,
  decorators: [withStoryContext('/example-corp/deliveries')],
} satisfies Meta<typeof AppShell>;
export default meta;
export const Default: StoryObj<typeof meta> = {
  args: { children: <p>Sample page content</p> },
};
