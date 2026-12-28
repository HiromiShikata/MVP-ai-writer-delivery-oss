import type { Meta, StoryObj } from '@storybook/react';
import Screen from './index';
const meta = { title: '画面/article-detail', component: Screen } satisfies Meta<
  typeof Screen
>;
export default meta;
export const Default: StoryObj<typeof meta> = {};
