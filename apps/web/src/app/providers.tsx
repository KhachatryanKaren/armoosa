'use client';

import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { SESSION_KEY } from '@/features/auth/session';
import { ApiError } from '@/lib/api-client';
import { reportError } from '@/lib/error-report';

const RETRIES = 2;

const SESSION_PROBLEMS = new Set(['unauthenticated', 'two_step_needed']);

/**
 * Asks for the session again when it has ended, or when the company now wants two-step login.
 * The open page then leads to the login or to the setup.
 */
function createClient(): QueryClient {
  const checkSession = (error: unknown) => {
    if (error instanceof ApiError && SESSION_PROBLEMS.has(error.code)) {
      void client.invalidateQueries({ queryKey: SESSION_KEY });
    }
  };
  const client = new QueryClient({
    queryCache: new QueryCache({
      onError: (error, { queryKey }) => {
        reportError(error);
        if (queryKey[0] !== SESSION_KEY[0]) {
          checkSession(error);
        }
      },
    }),
    mutationCache: new MutationCache({
      onError: (error) => {
        reportError(error);
        checkSession(error);
      },
    }),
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
