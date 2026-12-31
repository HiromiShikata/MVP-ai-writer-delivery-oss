import type { Meta, StoryObj } from '@storybook/react';
import { WriterEditDialog } from './WriterEditDialog';

const meta = {
  title: '共有/ライターを直す',
  component: WriterEditDialog,
  args: {
    open: true,
    name: '架空制作ライター',
    persona: '展示会の学びを伝える',
    error: null,
    onNameChange: () => undefined,
    onPersonaChange: () => undefined,
    onSubmit: () => undefined,
    onClose: () => undefined,
  },
} satisfies Meta<typeof WriterEditDialog>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Filled: Story = {};

export const BlankName: Story = {
  args: { name: '' },
};

export const ServerRefusal: Story = {
  args: { error: 'ライターの名前と人物像を入力してください' },
};
