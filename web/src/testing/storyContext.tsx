import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { SessionContext } from '../lib/useSession';

const session = {
  user: {
    id: 'user-sample-a',
    name: 'Sample User A',
    email: 'owner@example.com',
    isSuperAdmin: true,
    tenants: [
      {
        slug: 'example-corp',
        name: 'Example Corp',
        roleNames: ['Owner'],
        permissions: [],
        deliveryChannelIds: [],
        isOwner: true,
      },
    ],
    csvBulkImportEnabled: true,
  },
  featureFlags: { webOperationMenusEnabled: true },
  loading: false,
  refresh: async () => {},
  logout: async () => {},
};

export const withStoryContext =
  (entry: string) =>
  (Story: () => ReactNode): ReactNode => (
    <SessionContext.Provider value={session}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="*" element={<Story />} />
        </Routes>
      </MemoryRouter>
    </SessionContext.Provider>
  );
