import type { Meta, StoryObj } from '@storybook/react';
import SourceMaterialList from './index';
import { withStoryContext } from '../../testing/storyContext';
export default {
  title: '画面/素材一覧',
  component: SourceMaterialList,
  decorators: [withStoryContext('/example-corp/source-materials')],
} satisfies Meta<typeof SourceMaterialList>;
export const Default: StoryObj<typeof SourceMaterialList> = {};
