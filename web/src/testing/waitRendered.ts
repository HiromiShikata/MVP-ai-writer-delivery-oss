import { act } from '@testing-library/react';

export const maxRenderTurns = 300;

export const pendingRequests = { count: 0 };

const oneEventLoopTurn = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

export const waitRendered = async <T>(
  query: () => T | Promise<T>,
): Promise<T> => {
  let turns = 0;
  for (;;) {
    try {
      return await query();
    } catch (error) {
      if (pendingRequests.count === 0) {
        turns += 1;
        if (turns > maxRenderTurns) throw error;
      }
      await oneEventLoopTurn();
    }
  }
};
