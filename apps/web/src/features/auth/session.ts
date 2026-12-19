import { sessionSchema, type Session, type SessionCompany } from '@armoosa/contracts';
import type { Permission } from '@armoosa/domain';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { createContext, useContext } from 'react';
import { api } from '@/lib/api-client';

export const SESSION_KEY = ['session'];

export const useSession = () =>
  useQuery({
    queryKey: SESSION_KEY,
    queryFn: () => api.get('/auth/session', sessionSchema),
    staleTime: 60_000,
  });

/** Forgets everything of the previous person before the next one signs in. */
export function useSignOut(): () => Promise<void> {
  const client = useQueryClient();
  const router = useRouter();
  return async () => {
    await api.send('POST', '/auth/logout');
    client.clear();
    router.replace('/login');
  };
}

export interface CompanyContextValue {
  readonly user: Session['user'];
  readonly company: SessionCompany;
  readonly can: (permission: Permission) => boolean;
  /** API address inside this company. */
  readonly path: (rest: string) => string;
}

export const CompanyContext = createContext<CompanyContextValue | null>(null);

/** The open company. Works inside the company pages only. */
export function useCompany(): CompanyContextValue {
  const value = useContext(CompanyContext);
  if (value === null) {
    throw new Error('useCompany is used outside of a company page');
  }
  return value;
}
