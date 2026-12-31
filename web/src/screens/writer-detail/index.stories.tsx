import type { Meta, StoryObj } from '@storybook/react';
import WriterDetail from './index';
import { withStoryContext } from '../../testing/storyContext';
export default {
  title: '画面/ライター詳細',
  component: WriterDetail,
  decorators: [withStoryContext('/example-corp/writers/writer-sample-1?tab=style-reference-articles')],
} satisfies Meta<typeof WriterDetail>;
export const Default: StoryObj<typeof WriterDetail> = {};
