import type { Meta, StoryObj } from '@storybook/react';
import { Button, Input, Badge, Card, CardContent } from './index';
const meta = { title: 'UI/基本', component: Button } satisfies Meta<
  typeof Button
>;
export default meta;
export const Primary: StoryObj<typeof Button> = {
  args: { variant: 'primary', children: '保存' },
};
export const Form: StoryObj<typeof Input> = {
  render: () => (
    <Card>
      <CardContent>
        <Input placeholder="メールアドレス" />
        <Badge>承認待ち</Badge>
      </CardContent>
    </Card>
  ),
};
