import { cleanup, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SessionProvider, useOptionalSession, useSession } from './useSession';
import { waitRendered } from '../testing/waitRendered';

function FeatureFlagReader(): JSX.Element {
  const { featureFlags } = useSession();
  return <output>{String(featureFlags.webOperationMenusEnabled)}</output>;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('SessionProvider', () => {
  it('defaults the web operation menu flag to off when the session omits feature flags', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              user: null,
            }),
            { status: 200 },
          ),
      ),
    );

    render(
      <SessionProvider>
        <FeatureFlagReader />
      </SessionProvider>,
    );

    expect(
      await waitRendered(() => screen.getByText('false')),
    ).toBeInTheDocument();
  });
});

describe('useOptionalSession', () => {
  it('returns null outside a session provider', () => {
    const { result } = renderHook(() => useOptionalSession());
    expect(result.current).toBeNull();
  });
});
