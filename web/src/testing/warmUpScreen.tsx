import { act, cleanup, render } from '@testing-library/react';
import { vi } from 'vitest';
import { App } from '../App';

export const warmUpScreen = async (path: string, isReady: () => boolean) => {
  window.history.pushState({}, '', path);
  render(<App />);
  while (!isReady())
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  cleanup();
  vi.unstubAllGlobals();
};
