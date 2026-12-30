import type { Meta, StoryObj } from '@storybook/react';
import { InvitationAcceptancePresentation } from './auth';

const meta = {
  title: '画面/invitation-acceptance',
  component: InvitationAcceptancePresentation,
  args: {
    tenantName: '架空制作株式会社',
    loadError: '',
    error: '',
    onAccept: () => undefined,
  },
} satisfies Meta<typeof InvitationAcceptancePresentation>;
export default meta;

export const Default: StoryObj<typeof meta> = {};

export const NotFound: StoryObj<typeof meta> = {
  args: { tenantName: null, loadError: '招待が見つかりません' },
};
