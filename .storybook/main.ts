import type { StorybookConfig } from '@storybook/react-vite';
const config: StorybookConfig = {
  stories: ['../web/src/**/*.stories.tsx'],
  addons: [],
  features: { docgenServer: false },
  framework: { name: '@storybook/react-vite', options: {} },
};
export default config;
