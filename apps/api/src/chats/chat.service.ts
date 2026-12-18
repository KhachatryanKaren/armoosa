import type {
  Chat,
  ChatEvent,
  ChatMessage,
  ChatPeople,
  ChatTextInput,
  ConversationQuery,
  CreatedChat,
  DriverChats,
  GroupInput,
  OpenedChat,
  ReadMessagesInput,
} from '@armoosa/contracts';
import { together, type Transaction } from '@armoosa/database';
import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Member } from '../auth/access.js';
import { conflict, invalid, notFound } from '../common/app-error.js';
import { decrypt, encrypt } from '../common/encryption.js';
import { unreadByDriver } from '../messages/message.service.js';
import { beginningOf, checkPins, toPin } from '../messages/pins.js';
import { tripChats } from '../messages/trip-chat.service.js';
import { personName } from '../trips/trip-data.js';

/** People write about passengers here, so the text is encrypted like a note. */
const textPlace = (companyId: string) => `${companyId}:chat_message:text`;

const PERSON = { membership: { include: { user: true } } } as const;

interface MessageRow {
  readonly id: string;
  readonly chatId: string;
  readonly authorId: string;
  readonly authorName: string;
  readonly event: string | null;
  readonly text: string;
  readonly createdAt: Date;
}

/** The newest message in each chat of this person. The database reads only one for each. */
const lastMessages = (tx: Transaction, { companyId, userId }: Member) =>
  tx.$queryRaw<MessageRow[]>`
    SELECT m.id, m.chat_id AS "chatId", m.author_id AS "authorId", m.author_name AS "authorName",
      m.event, m.text, m.created_at AS "createdAt"
    FROM "chat_member" p
    CROSS JOIN LATERAL (
      SELECT * FROM "chat_message"
      WHERE company_id = p.company_id AND chat_id = p.chat_id AND created_at >= p.since
      ORDER BY id DESC
      LIMIT 1
    ) m
    WHERE p.company_id = ${companyId}::uuid AND p.user_id = ${userId}::uuid`;

interface UnreadRow {
  readonly chatId: string;
  readonly count: number;
}

/** How many messages of others this person has not seen, for each chat that has some. */
export const unreadInChats = (tx: Transaction, { companyId, userId }: Member) =>
  tx.$queryRaw<UnreadRow[]>`
    SELECT m.chat_id AS "chatId", COUNT(*)::int AS "count"
    FROM "chat_member" p
    JOIN "chat_message" m ON m.company_id = p.company_id AND m.chat_id = p.chat_id
      AND m.created_at >= p.since AND (p.read_id IS NULL OR m.id > p.read_id)
    WHERE p.company_id = ${companyId}::uuid AND p.user_id = ${userId}::uuid
      AND m.author_id <> p.user_id AND m.event IS NULL
    GROUP BY m.chat_id`;

const toMessage = ({ companyId, userId }: Member, row: MessageRow): ChatMessage => ({
  id: row.id,
  isOwn: row.authorId === userId,
  authorName: row.authorName,
  event: row.event as ChatEvent | null,
  text: decrypt(row.text, textPlace(companyId)),
  sentAt: row.createdAt.toISOString(),
});

/** Groups, and messages between two colleagues. Only the people in a chat can open it. */
@Injectable()
export class ChatService {
  list(member: Member): Promise<Chat[]> {
    return member.run((tx) => this.chatsOf(tx, member));
  }

  listForDriver(member: Member, driverId: string): Promise<DriverChats> {
    const { companyId } = member;
    return member.run(async (tx) => ({
      officeUnread: await unreadByDriver(tx, companyId, driverId, { tripId: null }),
      trips: (await tripChats(tx, companyId, driverId)).map(({ tripId, number, unread }) => ({
        tripId,
        number,
        unread,
      })),
      chats: await this.chatsOf(tx, member),
    }));
  }

  people({ companyId, run }: Member): Promise<ChatPeople> {
    return run(async (tx) => {
      const rows = await tx.membership.findMany({
        where: { companyId },
        include: { user: true },
        orderBy: [{ user: { firstName: 'asc' } }, { user: { lastName: 'asc' } }],
      });
      return rows.map(({ userId, user, role, jobTitle }) => ({
        userId,
        name: personName(user),
        isDriver: role === 'DRIVER',
        jobTitle,
      }));
    });
  }

  createGroup(member: Member, { name, userIds }: GroupInput): Promise<CreatedChat> {
    const { companyId, userId } = member;
    return member.run(async (tx) => {
      const others = userIds.filter((id) => id !== userId);
      await this.namesOf(tx, companyId, others);
      const now = new Date();
      const { id } = await tx.chat.create({ data: { companyId, name, createdAt: now } });
      await this.join(tx, companyId, id, [userId, ...others], now);
      await this.save(tx, member, id, { text: name, event: 'CREATED', now });
      return { id };
    });
  }

  /** The chat with one colleague. The second time it is the same one. */
  openPair(member: Member, otherId: string): Promise<CreatedChat> {
    const { companyId, userId } = member;
    return member.run(async (tx) => {
      const other = await tx.membership.findUnique({
        where: { companyId_userId: { companyId, userId: otherId } },
      });
      if (other === null || otherId === userId) {
        throw notFound();
      }
      // The whole office answers a driver, so those messages have their own place.
      if (other.role === 'DRIVER') {
        throw invalid({ userId: 'invalid_value' });
      }
      const pair = [userId, otherId].sort().join(':');
      const now = new Date();
      await tx.chat.createMany({
        data: { companyId, pair, createdAt: now },
        skipDuplicates: true,
      });
      const { id } = await tx.chat.findUniqueOrThrow({
        where: { companyId_pair: { companyId, pair } },
      });
      // Somebody who left the company and came back is not in it any more.
      await this.join(tx, companyId, id, [userId, otherId], now);
      return { id };
    });
  }

  changeGroup(member: Member, id: string, { name, userIds }: GroupInput): Promise<void> {
    const { companyId, userId } = member;
    return member.run(async (tx) => {
      const group = await this.lockGroup(tx, member, id);
      const wanted = new Set([userId, ...userIds]);
      const added = [...wanted].filter((one) => !group.userIds.includes(one));
      const removed = group.userIds.filter((one) => !wanted.has(one));
      const now = new Date();
      if (name !== group.name) {
        await tx.chat.update({ where: { id }, data: { name } });
        await this.save(tx, member, id, { text: name, event: 'RENAMED', now });
      }
      if (removed.length > 0) {
        const names = await this.namesOf(tx, companyId, removed);
        await tx.chatMember.deleteMany({
          where: { companyId, chatId: id, userId: { in: removed } },
        });
        await this.save(tx, member, id, { text: names, event: 'REMOVED', now });
      }
      if (added.length > 0) {
        const names = await this.namesOf(tx, companyId, added);
        await this.join(tx, companyId, id, added, now);
        await this.save(tx, member, id, { text: names, event: 'ADDED', now });
      }
    });
  }

  leaveGroup(member: Member, id: string): Promise<void> {
    const { companyId, userId, actorName } = member;
    return member.run(async (tx) => {
      const { userIds } = await this.lockGroup(tx, member, id);
      const rest = await tx.membership.findMany({
        where: { companyId, userId: { in: userIds.filter((one) => one !== userId) } },
        select: { role: true },
      });
      if (rest.length > 0 && rest.every(({ role }) => role === 'DRIVER')) {
        throw conflict('group_needs_office', 'Somebody from the office has to stay in the group');
      }
      await this.save(tx, member, id, { text: actorName, event: 'LEFT', now: new Date() });
      await tx.chatMember.delete({
        where: { companyId_chatId_userId: { companyId, chatId: id, userId } },
      });
    });
  }

  open(member: Member, id: string, { count }: ConversationQuery): Promise<OpenedChat> {
    const { companyId, userId } = member;
    return member.run(async (tx) => {
      const { since } = await this.ownPlace(tx, member, id);
      const [rows, pinned, others] = await together(
        () =>
          tx.chatMessage.findMany({
            where: { companyId, chatId: id, createdAt: { gte: since } },
            orderBy: { id: 'desc' },
            take: count + 1,
          }),
        () =>
          tx.chatMessage.findMany({
            where: { companyId, chatId: id, pinnedAt: { not: null } },
            orderBy: { pinnedAt: 'desc' },
          }),
        () =>
          tx.chatMember.findMany({
            where: { companyId, chatId: id, userId: { not: userId } },
            include: PERSON,
          }),
      );
      return {
        messages: rows
          .slice(0, count)
          .reverse()
          .map((row) => toMessage(member, row)),
        hasMore: rows.length > count,
        pins: pinned.map((row) => toPin(row, decrypt(row.text, textPlace(companyId)))),
        reads: others.map(({ membership, readId }) => ({
          name: personName(membership.user),
          lastId: readId,
        })),
      };
    });
  }

  write(member: Member, id: string, { requestId, text }: ChatTextInput): Promise<void> {
    return member.run(async (tx) => {
      await this.ownPlace(tx, member, id);
      await this.save(tx, member, id, { text, requestId, now: new Date() });
    });
  }

  /** Up to this message. Never goes back, when an older page tells it later. */
  async read(member: Member, id: string, { lastId }: ReadMessagesInput): Promise<void> {
    const { companyId, userId } = member;
    await member.run(async (tx) => {
      const message = await tx.chatMessage.count({ where: { companyId, chatId: id, id: lastId } });
      if (message === 0) {
        throw notFound();
      }
      await tx.chatMember.updateMany({
        where: {
          companyId,
          chatId: id,
          userId,
          OR: [{ readId: null }, { readId: { lt: lastId } }],
        },
        data: { readId: lastId },
      });
    });
  }

  pin(member: Member, id: string, messageId: string): Promise<void> {
    const { companyId, actorName } = member;
    return member.run(async (tx) => {
      const { since } = await this.ownPlace(tx, member, id);
      const message = await tx.chatMessage.findFirst({
        where: { companyId, chatId: id, id: messageId, event: null, createdAt: { gte: since } },
      });
      if (message === null) {
        throw notFound();
      }
      checkPins(
        await tx.chatMessage.count({
          where: { companyId, chatId: id, pinnedAt: { not: null } },
        }),
      );
      const now = new Date();
      const { count } = await tx.chatMessage.updateMany({
        where: { companyId, id: messageId, pinnedAt: null },
        data: { pinnedAt: now, pinnedByName: actorName },
      });
      // Otherwise somebody else was faster.
      if (count > 0) {
        const text = beginningOf(decrypt(message.text, textPlace(companyId)));
        await this.save(tx, member, id, { text, event: 'PINNED', now });
      }
    });
  }

  unpin(member: Member, id: string, messageId: string): Promise<void> {
    const { companyId } = member;
    return member.run(async (tx) => {
      await this.ownPlace(tx, member, id);
      await tx.chatMessage.updateMany({
        where: { companyId, chatId: id, id: messageId },
        data: { pinnedAt: null, pinnedByName: null },
      });
    });
  }

  private async chatsOf(tx: Transaction, member: Member): Promise<Chat[]> {
    const { companyId, userId } = member;
    const [chats, last, unread] = await together(
      () =>
        tx.chat.findMany({
          where: { companyId, members: { some: { userId } } },
          include: { members: { where: { userId: { not: userId } }, include: PERSON } },
        }),
      () => lastMessages(tx, member),
      () => unreadInChats(tx, member),
    );
    const lastOf = new Map(last.map((row) => [row.chatId, row]));
    const unreadOf = new Map(unread.map(({ chatId, count }) => [chatId, count]));
    return chats
      .map(({ id, name, members }) => {
        const message = lastOf.get(id);
        return {
          id,
          name,
          others: members
            .map(({ userId: otherId, membership: { user, role } }) => ({
              userId: otherId,
              name: personName(user),
              isDriver: role === 'DRIVER',
            }))
            .sort((one, other) => one.name.localeCompare(other.name)),
          unread: unreadOf.get(id) ?? 0,
          last: message === undefined ? null : toMessage(member, message),
        };
      })
      .sort((one, other) => (other.last?.sentAt ?? '').localeCompare(one.last?.sentAt ?? ''));
  }

  /** Nobody learns that a chat exists in which they are not. */
  private async ownPlace(tx: Transaction, { companyId, userId }: Member, chatId: string) {
    const place = await tx.chatMember.findUnique({
      where: { companyId_chatId_userId: { companyId, chatId, userId } },
    });
    if (place === null) {
      throw notFound();
    }
    return place;
  }

  /** Two changes of the same group wait for each other. */
  private async lockGroup(tx: Transaction, member: Member, id: string) {
    const { companyId } = member;
    await tx.$queryRaw`
      SELECT id FROM "chat" WHERE company_id = ${companyId}::uuid AND id = ${id}::uuid FOR UPDATE`;
    await this.ownPlace(tx, member, id);
    const { name, members } = await tx.chat.findUniqueOrThrow({
      where: { id },
      include: { members: { select: { userId: true } } },
    });
    if (name === null) {
      throw notFound();
    }
    return { name, userIds: members.map(({ userId }) => userId) };
  }

  private async join(
    tx: Transaction,
    companyId: string,
    chatId: string,
    userIds: readonly string[],
    since: Date,
  ): Promise<void> {
    await tx.chatMember.createMany({
      data: userIds.map((userId) => ({ companyId, chatId, userId, since })),
      skipDuplicates: true,
    });
  }

  private async namesOf(
    tx: Transaction,
    companyId: string,
    userIds: readonly string[],
  ): Promise<string> {
    const people = await tx.membership.findMany({
      where: { companyId, userId: { in: [...userIds] } },
      include: { user: true },
    });
    if (people.length < userIds.length) {
      throw invalid({ userIds: 'invalid_value' });
    }
    return people
      .map(({ user }) => personName(user))
      .sort((one, other) => one.localeCompare(other))
      .join(', ');
  }

  private async save(
    tx: Transaction,
    { companyId, userId, actorName }: Member,
    chatId: string,
    message: {
      readonly text: string;
      readonly now: Date;
      readonly event?: ChatEvent;
      readonly requestId?: string;
    },
  ): Promise<void> {
    await tx.chatMessage.createMany({
      data: {
        companyId,
        chatId,
        authorId: userId,
        authorName: actorName,
        event: message.event ?? null,
        text: encrypt(message.text, textPlace(companyId)),
        requestId: message.requestId ?? randomUUID(),
        createdAt: message.now,
      },
      skipDuplicates: true,
    });
  }
}
