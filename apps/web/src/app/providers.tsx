'use client';

import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { SESSION_KEY } from '@/features/auth/session';
import { ApiError } from '@/lib/api-client';

const RETRIES = 2;

/** Asks for the session again when it has ended, and the open page then leads to the login. */
function createClient(): QueryClient {
  const checkSession = (error: unknown) => {
    if (error instanceof ApiError && error.code === 'unauthenticated') {
      void client.invalidateQueries({ queryKey: SESSION_KEY });
    }
  };
  const client = new QueryClient({
    queryCache: new QueryCache({
      onError: (error, { queryKey }) => {
        if (queryKey[0] !== SESSION_KEY[0]) {
          checkSession(error);
        }
      },
    }),
    mutationCache: new MutationCache({ onError: checkSession }),
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        // Only connection problems and server errors can be solved by trying again.
        retry: (failures, error) =>
          failures < RETRIES &&
          error instanceof ApiError &&
          (error.status === undefined || error.status >= 500),
      },
    },
  });
  return client;
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(createClient);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
