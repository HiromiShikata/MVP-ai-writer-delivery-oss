import type { Meta, StoryObj } from '@storybook/react';
import ReviewerList from './index';
export default {
  title: '画面/レビュアー一覧',
  component: ReviewerList,
} satisfies Meta<typeof ReviewerList>;
export const Default: StoryObj<typeof ReviewerList> = {};
