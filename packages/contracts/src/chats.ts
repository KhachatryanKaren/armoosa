import { z } from 'zod';
import { idSchema, textSchema } from './common.js';
import { driverMessageSchema } from './messages.js';
import { pinsSchema } from './pins.js';

export const MOST_CHAT_PEOPLE = 200;

/** What can happen in a chat. Only the last one also between two colleagues. */
export const CHAT_EVENTS = ['CREATED', 'RENAMED', 'ADDED', 'REMOVED', 'LEFT', 'PINNED'] as const;
export type ChatEvent = (typeof CHAT_EVENTS)[number];

const chatPersonSchema = z.object({
  userId: idSchema,
  name: z.string(),
  isDriver: z.boolean(),
});

/** Everybody who can be in a group. */
export const chatPeopleSchema = z.array(
  chatPersonSchema.extend({ jobTitle: z.string().nullable() }),
);
export type ChatPeople = z.infer<typeof chatPeopleSchema>;

export const chatMessageSchema = z.object({
  id: idSchema,
  isOwn: z.boolean(),
  authorName: z.string(),
  /** `null` for a written message. Otherwise `text` says what or who it was about. */
  event: z.enum(CHAT_EVENTS).nullable(),
  text: z.string(),
  sentAt: z.iso.datetime(),
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;

export const chatSchema = z.object({
  id: idSchema,
  /** Two colleagues have no name for their chat. */
  name: z.string().nullable(),
  /** Without the person who asks. */
  others: z.array(chatPersonSchema),
  unread: z.int(),
  last: chatMessageSchema.nullable(),
});
export type Chat = z.infer<typeof chatSchema>;
export const chatsSchema = z.array(chatSchema);

/** For the app of the driver. */
export const driverChatsSchema = z.object({
  /** Messages of the office to this driver alone. */
  officeUnread: z.int(),
  /** Trips with messages, the newest first. */
  trips: z.array(z.object({ tripId: idSchema, number: z.int(), unread: z.int() })),
  chats: chatsSchema,
});
export type DriverChats = z.infer<typeof driverChatsSchema>;

export const openedChatSchema = z.object({
  /** The oldest first, and only since the person joined. */
  messages: z.array(chatMessageSchema),
  hasMore: z.boolean(),
  /** Everybody in the chat sees them, also who joined later. */
  pins: pinsSchema,
  /** The newest message that each of the others has seen. */
  reads: z.array(z.object({ name: z.string(), lastId: idSchema.nullable() })),
});
export type OpenedChat = z.infer<typeof openedChatSchema>;

/** The whole group as it should be. The person who saves it is always in it. */
export const groupSchema = z.object({
  name: textSchema(60),
  userIds: z
    .array(idSchema)
    .min(1)
    .max(MOST_CHAT_PEOPLE)
    .refine((ids) => new Set(ids).size === ids.length, { message: 'invalid_value' }),
});
export type GroupInput = z.infer<typeof groupSchema>;

export const pairSchema = z.object({ userId: idSchema });
export type PairInput = z.infer<typeof pairSchema>;

export const createdChatSchema = z.object({ id: idSchema });
export type CreatedChat = z.infer<typeof createdChatSchema>;

export const chatTextSchema = driverMessageSchema;
export type ChatTextInput = z.infer<typeof chatTextSchema>;
