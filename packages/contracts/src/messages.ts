import { z } from 'zod';
import { idSchema } from './common.js';

export const MOST_MESSAGE_LETTERS = 1000;
/** How many messages of one driver are shown first, and at most. */
export const FIRST_MESSAGES = 50;
export const MOST_MESSAGES = 1000;

const text = z.string().trim().min(1).max(MOST_MESSAGE_LETTERS);
const moment = z.iso.datetime();

export const messageSchema = z.object({
  id: idSchema,
  /** Otherwise it is from the office. */
  byDriver: z.boolean(),
  authorName: z.string(),
  text: z.string(),
  sentAt: moment,
  /** By the other side. */
  readAt: moment.nullable(),
  readByName: z.string().nullable(),
});
export type Message = z.infer<typeof messageSchema>;

export const conversationSchema = z.object({
  /** The oldest first. */
  messages: z.array(messageSchema),
  hasMore: z.boolean(),
});
export type Conversation = z.infer<typeof conversationSchema>;

/** One driver in the list of the office. */
export const messageThreadSchema = z.object({
  driverId: idSchema,
  driverName: z.string(),
  phone: z.string().nullable(),
  /** Without a login the driver cannot read anything. */
  hasLogin: z.boolean(),
  /** Messages of the driver that nobody in the office has read. */
  unread: z.int(),
  last: messageSchema.pick({ byDriver: true, text: true, sentAt: true }).nullable(),
});
export type MessageThread = z.infer<typeof messageThreadSchema>;
export const messageThreadsSchema = z.array(messageThreadSchema);

export const conversationQuerySchema = z.object({
  count: z.coerce.number().int().min(1).max(MOST_MESSAGES).default(FIRST_MESSAGES),
});
export type ConversationQuery = z.infer<typeof conversationQuerySchema>;

/** Sending the same request again does nothing, so a lost answer never doubles a message. */
export const driverMessageSchema = z.object({ requestId: idSchema, text });
export type DriverMessageInput = z.infer<typeof driverMessageSchema>;

/** Each driver gets it alone and does not see who else got it. */
export const officeMessageSchema = driverMessageSchema.extend({
  driverIds: z
    .array(idSchema)
    .min(1)
    .max(200)
    .refine((ids) => new Set(ids).size === ids.length, { message: 'invalid_value' }),
});
export type OfficeMessageInput = z.infer<typeof officeMessageSchema>;

/** Up to this message. A newer one may have come that nobody has seen yet. */
export const readMessagesSchema = z.object({ lastId: idSchema });
export type ReadMessagesInput = z.infer<typeof readMessagesSchema>;
