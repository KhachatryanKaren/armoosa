import { z } from 'zod';
import { idSchema } from './common.js';
import { pinsSchema } from './pins.js';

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
  /** `null` for a written message. Otherwise `text` is the beginning of the pinned message. */
  event: z.literal('PINNED').nullable(),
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
  pins: pinsSchema,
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
  last: messageSchema
    .pick({ byDriver: true, authorName: true, event: true, text: true, sentAt: true })
    .nullable(),
});
export type MessageThread = z.infer<typeof messageThreadSchema>;
export const messageThreadsSchema = z.array(messageThreadSchema);

/** The chat of one trip in the list of the office. Only trips about which somebody wrote. */
export const tripChatSchema = z.object({
  tripId: idSchema,
  number: z.int(),
  driverName: z.string().nullable(),
  unread: z.int(),
  last: messageSchema.pick({ authorName: true, event: true, text: true, sentAt: true }),
});
export type TripChat = z.infer<typeof tripChatSchema>;
export const tripChatsSchema = z.array(tripChatSchema);

export const openedTripChatSchema = z.object({
  number: z.int(),
  /** Who has the trip now and gets the next message. */
  driver: z
    .object({
      id: idSchema,
      name: z.string(),
      phone: z.string().nullable(),
      hasLogin: z.boolean(),
    })
    .nullable(),
  messages: z.array(
    /** The trip may have moved, so each message says whose it is. */
    messageSchema.extend({ driverId: idSchema, driverName: z.string() }),
  ),
  hasMore: z.boolean(),
  pins: pinsSchema,
});
export type OpenedTripChat = z.infer<typeof openedTripChatSchema>;

/** For the driver: only the own messages with the office. */
export const driverTripChatSchema = conversationSchema.extend({
  /** Not when the trip has moved to another driver. */
  mayWrite: z.boolean(),
});
export type DriverTripChat = z.infer<typeof driverTripChatSchema>;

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

/** To the driver whom the office sees on the page. Refused when the trip has moved. */
export const tripMessageSchema = driverMessageSchema.extend({ driverId: idSchema });
export type TripMessageInput = z.infer<typeof tripMessageSchema>;

/** Up to this message. A newer one may have come that nobody has seen yet. */
export const readMessagesSchema = z.object({ lastId: idSchema });
export type ReadMessagesInput = z.infer<typeof readMessagesSchema>;
