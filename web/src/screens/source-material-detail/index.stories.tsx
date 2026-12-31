import type { Meta, StoryObj } from '@storybook/react';
import SourceMaterialDetail from './index';
import { withStoryContext } from '../../testing/storyContext';
export default {
  title: '画面/素材詳細',
  component: SourceMaterialDetail,
  decorators: [withStoryContext('/example-corp/source-materials/src-1')],
} satisfies Meta<typeof SourceMaterialDetail>;
export const Default: StoryObj<typeof SourceMaterialDetail> = {};
