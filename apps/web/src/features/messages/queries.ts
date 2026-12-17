import {
  conversationSchema,
  messageThreadsSchema,
  type MessageThread,
  type OfficeMessageInput,
} from '@armoosa/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCompany } from '@/features/auth/session';
import { api } from '@/lib/api-client';

/** For the case that the feed of changes does not work. */
const REFRESH_MS = 30_000;

/** The same question for the menu and the page, so it is sent once. */
export function useThreads() {
  const { can, path } = useCompany();
  const url = path('messages');
  return useQuery({
    queryKey: [url],
    enabled: can('dispatch:view'),
    queryFn: () => api.get(url, messageThreadsSchema),
    refetchInterval: REFRESH_MS,
  });
}

export const unreadIn = (threads: readonly MessageThread[]): number =>
  threads.reduce((sum, { unread }) => sum + unread, 0);

export function useConversation(driverId: string, count: number) {
  const { path } = useCompany();
  const url = path('messages');
  return useQuery({
    // Begins with the address of the list, so one change refreshes both.
    queryKey: [url, driverId, count],
    queryFn: () => api.get(`${url}/${driverId}?count=${count}`, conversationSchema),
    // Older messages are added without hiding the ones on the screen.
    placeholderData: keepPreviousData,
    refetchInterval: REFRESH_MS,
  });
}

export function useSendMessage() {
  const { path } = useCompany();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: OfficeMessageInput) => api.send('POST', path('messages'), input),
    onSuccess: () => client.invalidateQueries({ queryKey: [path('messages')] }),
  });
}

export function useReadMessages(driverId: string) {
  const { path } = useCompany();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (lastId: string) => api.send('POST', path(`messages/${driverId}/read`), { lastId }),
    onSuccess: () => client.invalidateQueries({ queryKey: [path('messages')] }),
  });
}
