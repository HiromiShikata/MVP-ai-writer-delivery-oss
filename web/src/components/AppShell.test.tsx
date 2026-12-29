import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { waitRendered } from '../testing/waitRendered';

const userName = '架空制作担当者';
const session = {
  user: {
    id: 'user-1',
    name: userName,
    email: 'owner@example-corp.example',
    isSuperAdmin: false,
    tenants: [
      {
        slug: 'example-corp',
        name: '架空制作株式会社',
        roleNames: ['Owner'],
        permissions: ['roleManagement'],
        deliveryChannelIds: [],
        isOwner: true,
      },
    ],
  },
  featureFlags: { webOperationMenusEnabled: false },
};
const role = {
  id: 'role-1',
  tenantId: 'tenant-1',
  name: '編集者',
  permissions: ['writerManagement'],
  fixed: false,
};

function installFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input), 'https://writer.example.test')
        .pathname;
      const body = path === '/api/session' ? session : role;
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// Expected values come from origin/main, where the header has no inline style
// and the user-name summary has no title attribute.
const cases: Array<{
  name: string;
  element: () => HTMLElement | null;
  attribute: string;
  expectedOnMain: string | null;
}> = [
  {
    name: 'app header',
    element: () => document.querySelector<HTMLElement>('header.app-header'),
    attribute: 'style',
    expectedOnMain: null,
  },
  {
    name: 'user name summary',
    element: () => screen.getByText(userName).closest<HTMLElement>('summary'),
    attribute: 'title',
    expectedOnMain: null,
  },
];

describe('AppShell with the web operation menus flag off', () => {
  it('renders the same attributes as origin/main', async () => {
    installFetch();
    window.history.pushState({}, '', '/example-corp/roles/role-1');
    render(<App />);
    await waitRendered(() => screen.getByText(userName));
    const actual = cases.map((current) => ({
      name: current.name,
      value: current.element()?.getAttribute(current.attribute) ?? null,
    }));
    expect(actual).toEqual(
      cases.map((current) => ({
        name: current.name,
        value: current.expectedOnMain,
      })),
    );
  });
});

describe('AppShell root classes for the feature flags', () => {
  it.each([
    { menus: false, csv: false, layout: 'app-layout', header: 'app-header' },
    {
      menus: true,
      csv: false,
      layout: 'app-layout web-operation-menus',
      header: 'app-header web-operation-menus',
    },
    {
      menus: false,
      csv: true,
      layout: 'app-layout csv-bulk-import',
      header: 'app-header',
    },
  ])(
    'sets the flag classes for menus=$menus csv=$csv',
    async ({ menus, csv, layout, header }) => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL) => {
          const path = new URL(String(input), 'https://writer.example.test')
            .pathname;
          const body =
            path === '/api/session'
              ? {
                  ...session,
                  featureFlags: { webOperationMenusEnabled: menus },
                  user: { ...session.user, csvBulkImportEnabled: csv },
                }
              : role;
          return new Response(JSON.stringify(body), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }),
      );
      window.history.pushState({}, '', '/example-corp/roles/role-1');
      render(<App />);
      await waitRendered(() => screen.getByText(userName));
      expect(document.querySelector('.app-layout')?.className).toBe(layout);
      expect(document.querySelector('header.app-header')?.className).toBe(
        header,
      );
    },
  );
});
