import type { Meta, StoryObj } from '@storybook/react';
import { CsvBulkImportDialog } from './CsvBulkImportDialog';

const meta = {
  title: '共有/CSV で一括登録',
  component: CsvBulkImportDialog,
  args: {
    open: true,
    title: 'CSV で一括登録',
    formatDescription:
      '1 行目の見出しは email,role,delivery_channels にしてください。',
    previewRows: null,
    errorMessage: null,
    committedMessage: null,
    canCommit: false,
    busy: false,
    onFileSelect: () => undefined,
    onCommit: () => undefined,
    onClose: () => undefined,
  },
} satisfies Meta<typeof CsvBulkImportDialog>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

export const Previewed: Story = {
  args: {
    canCommit: true,
    previewRows: [
      {
        line: 2,
        summary: 'new-member@example.test / 記事担当',
        status: 'create',
        message: '新規に招待します',
      },
      {
        line: 3,
        summary: 'member@example.test / 記事担当',
        status: 'update',
        message: '既存のユーザーを更新します',
      },
      {
        line: 4,
        summary: 'not-an-email / 記事担当',
        status: 'error',
        message: 'メールアドレスの形式が正しくありません',
      },
    ],
  },
};

export const HeaderError: Story = {
  args: {
    errorMessage: '1 行目は email,role,delivery_channels にしてください',
  },
};
