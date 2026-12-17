import type { OpenedInvoice } from '@armoosa/contracts';
import { useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useFormat } from '@/lib/format';
import { saveFile } from '@/lib/save-file';
import { createXlsx } from '@/lib/xlsx';

/** The trips of an invoice as an Excel file, for a payer who checks them in a table. */
export function useInvoiceExport({ invoice, document, currency }: OpenedInvoice) {
  const t = useTranslations('invoices');
  const trips = useTranslations('trips');
  const format = useFormat();
  return useMutation({
    mutationFn: async () => {
      const name = invoice.number ?? t('draftTitle');
      const file = await createXlsx({
        name,
        currency: format.currencySign(currency),
        columns: [
          { title: t('date'), type: 'day' },
          { title: t('trip'), type: 'plainNumber' },
          { title: t('excel.payerTrip'), type: 'text' },
          { title: t('excel.member'), type: 'text' },
          { title: t('excel.memberNumber'), type: 'text' },
          { title: t('from'), type: 'text' },
          { title: t('to'), type: 'text' },
          { title: t('excel.service'), type: 'text' },
          { title: t('state'), type: 'text' },
          { title: t('excel.authorization'), type: 'text' },
          { title: t('excel.codes'), type: 'text' },
          { title: t('amount'), type: 'money' },
        ],
        rows: document.items.map((item) => [
          item.serviceDate,
          item.tripNumber,
          item.payerTripNumber,
          item.memberName,
          item.memberNumber,
          item.from,
          item.to,
          item.levelOfService,
          trips(`status.${item.status}`),
          item.authorizationNumber,
          item.lines.flatMap(({ code }) => code ?? []).join(', '),
          item.amount,
        ]),
        totals: {
          label: t('total'),
          values: [null, null, null, null, null, null, null, null, null, null, null, invoice.total],
        },
      });
      saveFile(file, `${name}.xlsx`);
    },
  });
}
