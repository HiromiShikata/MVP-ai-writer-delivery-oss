import type { Meta, StoryObj } from '@storybook/react';
import Screen from './index';
import { withStoryContext } from '../../testing/storyContext';
const meta = { title: '画面/article-detail', component: Screen,
  decorators: [withStoryContext('/example-corp/articles/article-2')],
} satisfies Meta<
  typeof Screen
>;
export default meta;
export const Default: StoryObj<typeof meta> = {};
