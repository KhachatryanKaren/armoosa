import {
  chatPeopleSchema,
  chatsSchema,
  conversationSchema,
  createdChatSchema,
  messageThreadsSchema,
  openedChatSchema,
  openedTripChatSchema,
  tripChatsSchema,
  type ChatTextInput,
  type GroupInput,
  type OfficeMessageInput,
  type TripMessageInput,
} from '@armoosa/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCompany } from '@/features/auth/session';
import { api } from '@/lib/api-client';

/** For the case that the feed of changes does not work. */
const REFRESH_MS = 30_000;

/** The messages with each driver. The same question for the menu and the page is sent once. */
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

/** The groups of this person, and the messages with colleagues. */
export function useChats() {
  const url = useCompany().path('chats');
  return useQuery({
    queryKey: [url],
    queryFn: () => api.get(url, chatsSchema),
    refetchInterval: REFRESH_MS,
  });
}

/** The trips about which the office or a driver wrote. */
export function useTripChats() {
  const { can, path } = useCompany();
  const url = path('trip-chats');
  return useQuery({
    queryKey: [url],
    enabled: can('dispatch:view'),
    queryFn: () => api.get(url, tripChatsSchema),
    refetchInterval: REFRESH_MS,
  });
}

/** How many messages wait for this person. */
export function useUnread(): number {
  const threads = useThreads().data ?? [];
  const trips = useTripChats().data ?? [];
  const chats = useChats().data ?? [];
  return [...threads, ...trips, ...chats].reduce((sum, { unread }) => sum + unread, 0);
}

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

export function useOpenedChat(id: string, count: number) {
  const url = useCompany().path('chats');
  return useQuery({
    queryKey: [url, id, count],
    queryFn: () => api.get(`${url}/${id}?count=${count}`, openedChatSchema),
    placeholderData: keepPreviousData,
    refetchInterval: REFRESH_MS,
  });
}

/** Also for a trip about which nobody wrote yet. */
export function useOpenedTripChat(tripId: string | null, count: number) {
  const { can, path } = useCompany();
  const url = path('trip-chats');
  return useQuery({
    queryKey: [url, tripId, count],
    enabled: tripId !== null && can('dispatch:view'),
    queryFn: () => api.get(`${url}/${tripId}?count=${count}`, openedTripChatSchema),
    placeholderData: keepPreviousData,
    refetchInterval: REFRESH_MS,
  });
}

/** Everybody who can be in a group. */
export function usePeople() {
  const url = useCompany().path('chats/people');
  return useQuery({ queryKey: [url], queryFn: () => api.get(url, chatPeopleSchema) });
}

/** Refreshes the list and what is open in it. */
function useChange<Input, Result>(
  list: 'messages' | 'trip-chats' | 'chats',
  change: (url: string, input: Input) => Promise<Result>,
) {
  const url = useCompany().path(list);
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: Input) => change(url, input),
    onSuccess: () => client.invalidateQueries({ queryKey: [url] }),
  });
}

export const useSendToDrivers = () =>
  useChange('messages', (url, input: OfficeMessageInput) => api.send('POST', url, input));

export const useReadDriver = (driverId: string) =>
  useChange('messages', (url, lastId: string) =>
    api.send('POST', `${url}/${driverId}/read`, { lastId }),
  );

export const useSendToTripChat = (tripId: string) =>
  useChange('trip-chats', (url, input: TripMessageInput) =>
    api.send('POST', `${url}/${tripId}`, input),
  );

export const useReadTripChat = (tripId: string) =>
  useChange('trip-chats', (url, lastId: string) =>
    api.send('POST', `${url}/${tripId}/read`, { lastId }),
  );

export interface PinChange {
  readonly id: string;
  readonly isPinned: boolean;
}

/** Of a driver or of a trip. */
export function usePinMessage(list: 'messages' | 'trip-chats') {
  const pins = useCompany().path('message-pins');
  return useChange(list, (_, { id, isPinned }: PinChange) =>
    api.send(isPinned ? 'PUT' : 'DELETE', `${pins}/${id}`),
  );
}

export const usePinInChat = (chatId: string) =>
  useChange('chats', (url, { id, isPinned }: PinChange) =>
    api.send(isPinned ? 'PUT' : 'DELETE', `${url}/${chatId}/pins/${id}`),
  );

export const useSendToChat = (id: string) =>
  useChange('chats', (url, input: ChatTextInput) =>
    api.send('POST', `${url}/${id}/messages`, input),
  );

export const useReadChat = (id: string) =>
  useChange('chats', (url, lastId: string) => api.send('POST', `${url}/${id}/read`, { lastId }));

export const useOpenPair = () =>
  useChange('chats', (url, userId: string) =>
    api.submit('POST', `${url}/pairs`, { userId }, createdChatSchema),
  );

/** Without an id it is a new group. */
export const useSaveGroup = (id: string | null) =>
  useChange('chats', async (url, input: GroupInput): Promise<string> => {
    if (id === null) {
      return (await api.submit('POST', url, input, createdChatSchema)).id;
    }
    await api.send('PUT', `${url}/${id}`, input);
    return id;
  });

export const useLeaveGroup = (id: string) =>
  useChange('chats', (url) => api.send('POST', `${url}/${id}/leave`));
