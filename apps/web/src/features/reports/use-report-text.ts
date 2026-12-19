import type { NotBilledReason, ReportCell, ReportCellType } from '@armoosa/contracts';
import type { Figure, TripStatus } from '@armoosa/domain';
import { useTranslations } from 'next-intl';
import { useRecordText } from '@/features/records/use-record-text';
import { useFormat } from '@/lib/format';
import type { XlsxType, XlsxValue } from '@/lib/xlsx';

/** Types whose values are words. Excel gets the same words as the page. */
const WORDS = new Set<ReportCellType>([
  'text',
  'yesNo',
  'choice',
  'tripStatus',
  'notBilled',
  'figure',
]);
const isWords = (type: ReportCellType): type is Exclude<ReportCellType, XlsxType> | 'text' =>
  WORDS.has(type);

export const isNumeric = (type: ReportCellType): boolean =>
  type === 'number' || type === 'decimal' || type === 'money';

export function useReportText() {
  const t = useTranslations('reports');
  const trips = useTranslations('trips.status');
  const records = useTranslations('records');
  const text = useRecordText();
  const format = useFormat();

  const wordsOf = (type: ReportCellType, value: string | number | boolean): string => {
    switch (type) {
      case 'yesNo':
        return value === true ? records('yes') : records('no');
      case 'choice':
        return text.choice(String(value));
      case 'tripStatus':
        return trips(value as TripStatus);
      case 'notBilled':
        return t(`notBilled.${value as NotBilledReason}`);
      case 'figure':
        return t(`figures.${value as Figure}`);
      default:
        return String(value);
    }
  };

  return {
    /** A value as people read it on the page. */
    show: (type: ReportCellType, value: ReportCell): string => {
      if (value === null) {
        return '–';
      }
      switch (type) {
        case 'number':
          return format.number(Number(value));
        case 'decimal':
          return format.decimal(String(value));
        case 'money':
          return format.money(String(value));
        case 'day':
          return format.day(String(value));
        case 'moment':
          return format.moment(String(value));
        case 'clock':
          return format.clockTime(String(value));
        default:
          return wordsOf(type, value);
      }
    },
    excelType: (type: ReportCellType): XlsxType => (isWords(type) ? 'text' : type),
    /** A value as the Excel file needs it. */
    toExcel: (type: ReportCellType, value: ReportCell): XlsxValue => {
      if (value === null) {
        return null;
      }
      if (type === 'moment') {
        return format.dayTime(String(value));
      }
      return isWords(type) || typeof value === 'boolean' ? wordsOf(type, value) : value;
    },
  };
}
