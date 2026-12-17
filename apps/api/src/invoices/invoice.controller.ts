import {
  cancelReasonSchema,
  idSchema,
  invoicePreviewQuerySchema,
  invoiceQuerySchema,
  issueInvoiceSchema,
  newInvoiceSchema,
  newPaymentSchema,
  type CreatedInvoices,
  type InvoicePage,
  type InvoicePreview,
  type InvoicePreviewQuery,
  type InvoiceQuery,
  type NewInvoiceInput,
  type NewPaymentInput,
  type OpenedInvoice,
} from '@armoosa/contracts';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentMember, Requires, type Member } from '../auth/access.js';
import { InvoiceService } from './invoice.service.js';

@Controller('companies/:companyId/invoices')
export class InvoiceController {
  constructor(private readonly invoices: InvoiceService) {}

  @Get()
  @Requires('invoices:view')
  list(
    @CurrentMember() member: Member,
    @Query({ schema: invoiceQuerySchema }) query: InvoiceQuery,
  ): Promise<InvoicePage> {
    return this.invoices.list(member, query);
  }

  @Get('preview')
  @Requires('invoices:view')
  preview(
    @CurrentMember() member: Member,
    @Query({ schema: invoicePreviewQuerySchema }) query: InvoicePreviewQuery,
  ): Promise<InvoicePreview> {
    return this.invoices.preview(member, query);
  }

  @Get(':id')
  @Requires('invoices:view')
  open(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<OpenedInvoice> {
    return this.invoices.open(member, id);
  }

  @Post()
  @Requires('invoices:edit')
  create(
    @CurrentMember() member: Member,
    @Body({ schema: newInvoiceSchema }) input: NewInvoiceInput,
  ): Promise<CreatedInvoices> {
    return this.invoices.create(member, input);
  }

  @Delete(':id')
  @Requires('invoices:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteDraft(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<void> {
    return this.invoices.deleteDraft(member, id);
  }

  @Delete(':id/trips/:tripId')
  @Requires('invoices:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  removeTrip(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Param('tripId', { schema: idSchema }) tripId: string,
  ): Promise<void> {
    return this.invoices.removeTrip(member, id, tripId);
  }

  @Post(':id/issue')
  @Requires('invoices:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  issue(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: issueInvoiceSchema }) { expectedTotal }: { expectedTotal: string },
  ): Promise<void> {
    return this.invoices.issue(member, id, expectedTotal);
  }

  @Post(':id/void')
  @Requires('invoices:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  makeVoid(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: cancelReasonSchema }) { reason }: { reason: string },
  ): Promise<void> {
    return this.invoices.makeVoid(member, id, reason);
  }

  @Post(':id/payments')
  @Requires('invoices:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  addPayment(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: newPaymentSchema }) input: NewPaymentInput,
  ): Promise<void> {
    return this.invoices.addPayment(member, id, input);
  }

  @Post(':id/payments/:paymentId/cancel')
  @Requires('invoices:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  cancelPayment(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Param('paymentId', { schema: idSchema }) paymentId: string,
    @Body({ schema: cancelReasonSchema }) { reason }: { reason: string },
  ): Promise<void> {
    return this.invoices.cancelPayment(member, id, paymentId, reason);
  }
}
