import { claimSetupSchema, type ClaimSetupInput } from '@armoosa/contracts';
import type { Transaction } from '@armoosa/database';
import { NEMT_TAXONOMY, parseAddress } from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import { AuditService, changedValues } from '../audit/audit.service.js';
import type { Member } from '../auth/access.js';

@Injectable()
export class ClaimSetupService {
  constructor(private readonly audit: AuditService) {}

  read(member: Member): Promise<ClaimSetupInput> {
    return member.run((tx) => this.load(tx, member.companyId));
  }

  /** The saved set-up, or a first one with what the company has already entered for invoices. */
  async load(tx: Transaction, companyId: string): Promise<ClaimSetupInput> {
    const saved = await tx.claimSetup.findUnique({ where: { companyId } });
    if (saved !== null) {
      // Unknown keys, such as dates and counters, are removed by the schema.
      return claimSetupSchema.parse(saved);
    }
    const { name, settings } = await tx.company.findUniqueOrThrow({
      where: { id: companyId },
      include: { settings: true },
    });
    const { street, unit, city, state, zip } =
      parseAddress((settings?.billingAddress ?? '').replaceAll('\n', ', ')) ?? {};
    const first = claimSetupSchema.safeParse({
      name,
      taxonomy: NEMT_TAXONOMY,
      street,
      unit,
      city,
      state,
      zip,
      // It was free text there, and a wrong one must not empty the whole set-up.
      taxId: claimSetupSchema.shape.taxId.safeParse(settings?.taxId).data,
      phone: settings?.billingPhone,
      email: settings?.billingEmail,
      ...EMPTY,
    });
    return first.success ? first.data : claimSetupSchema.parse(EMPTY);
  }

  save(member: Member, input: ClaimSetupInput): Promise<ClaimSetupInput> {
    const { companyId } = member;
    return member.run(async (tx) => {
      const changes = changedValues(await this.load(tx, companyId), input);
      await tx.claimSetup.upsert({
        where: { companyId },
        create: { ...input, companyId },
        update: input,
      });
      if (changes !== null) {
        await this.audit.record(tx, member, {
          action: 'UPDATE',
          entityType: 'claim_setup',
          entityId: companyId,
          ...changes,
        });
      }
      return input;
    });
  }
}

/** A new company first sends test files. */
const EMPTY = {
  submitterIdType: 'MUTUAL',
  receiverIdType: 'MUTUAL',
  signaturesOnFile: false,
  isTest: true,
};
