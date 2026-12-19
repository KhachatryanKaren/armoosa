import { z } from 'zod';

/** Whose work is on this phone. */
export const accountSchema = z.object({
  userId: z.uuid(),
  companyId: z.uuid(),
  companyName: z.string(),
});
export type Account = z.infer<typeof accountSchema>;

/** Two drivers can share a phone, and each has their own saved work. */
export const storageName = ({ companyId, userId }: Account, name: string): string =>
  `${companyId}:${userId}:${name}`;
