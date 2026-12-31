import type { Meta, StoryObj } from '@storybook/react';
import { WriterReaderPanel } from './WriterReaderPanel';

const meta = {
  title: '共有/ライターと読者',
  component: WriterReaderPanel,
  args: {
    tenantSlug: 'example-corp',
    writer: {
      id: 'writer-1',
      name: '架空制作ライター',
      persona: '展示会の学びを伝える',
    },
    styleGuide: {
      version: 2,
      status: 'confirmed',
      items: [
        {
          aspect: '語調',
          policy: '敬体で書き、読者に語りかける',
          quote: '展示会を取材しました。',
        },
        {
          aspect: '文の長さ',
          policy:
            '一文を短くし、長い方針の説明も項目名の下に左寄せで読めるように書く。',
          quote: '会場の様子を伝えます。',
        },
      ],
    },
    channels: [
      {
        id: 'channel-1',
        name: '架空の配信先',
        readerDescription: '展示会を見に行けなかった読者',
      },
    ],
  },
} satisfies Meta<typeof WriterReaderPanel>;
export default meta;

type Story = StoryObj<typeof meta>;

export const WithStyleGuide: Story = {};

export const MultilinePersona: Story = {
  args: {
    writer: {
      id: 'writer-1',
      name: '架空制作ライター',
      persona:
        '所属: 架空の営業部\n人柄: 丁寧で落ち着いている\n話し方: 結論から短く話す',
    },
  },
};

export const WithoutStyleGuide: Story = {
  args: { styleGuide: null, channels: [] },
};
