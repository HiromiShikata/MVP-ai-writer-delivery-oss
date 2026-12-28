import type { Meta, StoryObj } from '@storybook/react';
import { LegalDocumentView } from './LegalDocumentView';

const meta = {
  title: '画面/法的文書',
  component: LegalDocumentView,
} satisfies Meta<typeof LegalDocumentView>;
export default meta;

type Story = StoryObj<typeof meta>;

const title = '利用規約';

const termsDocument = {
  version: 1,
  body: '本サービス利用規約\n第1条（総則）',
  effectiveFrom: '2026-01-01T00:00:00.000Z',
};

export const Published: Story = {
  args: {
    title,
    state: { kind: 'published', document: termsDocument },
  },
};

export const NotPublished: Story = {
  args: { title, state: { kind: 'not-published' } },
};

export const Failed: Story = {
  args: { title, state: { kind: 'failed' } },
};
