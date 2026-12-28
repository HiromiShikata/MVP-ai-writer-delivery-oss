import type { Meta, StoryObj } from '@storybook/react';
import WriterList from './index';
const meta = {
  title: '画面/ライター一覧',
  component: WriterList,
} satisfies Meta<typeof WriterList>;
export default meta;
export const Default: StoryObj<typeof meta> = {};
