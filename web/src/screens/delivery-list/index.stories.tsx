import type { Meta, StoryObj } from '@storybook/react';
import DeliveryList from './index';
import { withStoryContext } from '../../testing/storyContext';
export default {
  title: '画面/配信一覧',
  component: DeliveryList,
  decorators: [withStoryContext('/example-corp/deliveries')],
} satisfies Meta<typeof DeliveryList>;
export const Default: StoryObj<typeof DeliveryList> = {};
