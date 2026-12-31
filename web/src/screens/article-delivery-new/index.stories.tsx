import type { Meta, StoryObj } from '@storybook/react';
import Screen from './index';
import { withStoryContext } from '../../testing/storyContext';
const meta = {
  title: '画面/article-delivery-new',
  component: Screen,
  decorators: [withStoryContext('/example-corp/articles/article-2/deliveries/new?channel=ch-beta')],
} satisfies Meta<typeof Screen>;
export default meta;
export const Default: StoryObj<typeof meta> = {};
