import { act, cleanup, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { App } from '../App';

export const warmUpScreen = async (path: string) => {
  window.history.pushState({}, '', path);
  render(<App />);
  while (screen.queryByText('読み込み中'))
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  screen.queryAllByRole('link');
  cleanup();
  vi.unstubAllGlobals();
};
