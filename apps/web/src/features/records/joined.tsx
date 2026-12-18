import type { RecordItem } from '@armoosa/contracts';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Avatar } from '@/components/avatar';
import { Badge } from '@/components/feedback';
import { daysBetween, useFormat } from '@/lib/format';
import { useRecordText } from './use-record-text';

/** Below this number of trips somebody should ask for a new authorization. */
const WARNING_LEFT = 5;
/** The same for its last days. */
const WARNING_DAYS = 30;

const textOf = (item: RecordItem, name: string): string => {
  const value = item[name];
  return typeof value === 'string' ? value : '';
};
const numberOf = (item: RecordItem, name: string): number | null => {
  const value = item[name];
  return typeof value === 'number' ? value : null;
};
const nothing = <span className="text-muted">–</span>;

interface ValueProps {
  readonly item: RecordItem;
}

/** Like in a phone book, so the order of the list is easy to see. */
const bookName = (item: RecordItem) =>
  [textOf(item, 'lastName'), textOf(item, 'firstName')].filter(Boolean).join(', ');

function MemberName({ item }: ValueProps) {
  const t = useTranslations('records');
  const alert = textOf(item, 'alert');
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      {bookName(item)}
      {alert !== '' && (
        <span title={alert}>
          <Badge tone="warning">{t('alert')}</Badge>
        </span>
      )}
    </span>
  );
}

function DriverName({ item }: ValueProps) {
  const number = textOf(item, 'employeeNumber');
  return (
    <span className="flex items-center gap-2.5 whitespace-nowrap">
      <Avatar small name={`${textOf(item, 'firstName')} ${textOf(item, 'lastName')}`} />
      <span>
        {bookName(item)}
        {number !== '' && <span className="text-muted block text-xs font-normal">{number}</span>}
      </span>
    </span>
  );
}

function DriverApp({ item }: ValueProps) {
  const t = useTranslations('records');
  return item.hasLogin === true ? (
    <Badge tone="good">{t('hasLogin')}</Badge>
  ) : (
    <Badge>{t('noLogin')}</Badge>
  );
}

function Address({ item }: ValueProps) {
  const street = [textOf(item, 'street'), textOf(item, 'unit')].filter(Boolean).join(' ');
  const region = [textOf(item, 'state'), textOf(item, 'zip')].filter(Boolean).join(' ');
  const address = [street, textOf(item, 'city'), region].filter(Boolean).join(', ');
  return address === '' ? nothing : address;
}

function Capacity({ item }: ValueProps) {
  const t = useTranslations('records.capacity');
  const parts = (['ambulatorySeats', 'wheelchairPositions', 'stretcherPositions'] as const).flatMap(
    (name) => {
      const count = numberOf(item, name) ?? 0;
      return count > 0 ? [t(name, { count })] : [];
    },
  );
  return parts.length === 0 ? (
    nothing
  ) : (
    <span className="whitespace-nowrap">{parts.join(' · ')}</span>
  );
}

function RunDate({ item }: ValueProps) {
  const format = useFormat();
  return (
    <span className="whitespace-nowrap tabular-nums">
      {format.day(textOf(item, 'serviceDate'))}
    </span>
  );
}

function WorkHours({ item }: ValueProps) {
  const t = useTranslations('records');
  const format = useFormat();
  const [from, to] = [textOf(item, 'startTime'), textOf(item, 'endTime')];
  if (from === '' || to === '') {
    return nothing;
  }
  const breaks = Array.isArray(item.breaks) ? item.breaks.map(String) : [];
  return (
    <span className="whitespace-nowrap tabular-nums">
      {t(to <= from ? 'hoursOverNight' : 'hours', {
        from: format.clockTime(from),
        to: format.clockTime(to),
      })}
      {breaks.length > 0 && (
        <span className="text-muted block text-xs">
          {t('breaks.list', { count: breaks.length, times: format.breaks(from, breaks) })}
        </span>
      )}
    </span>
  );
}

function Destination({ item }: ValueProps) {
  return (
    <span className="line-clamp-2">
      {[textOf(item, 'dropoffLabel'), textOf(item, 'dropoffAddress')].filter(Boolean).join(' · ')}
    </span>
  );
}

function WayBack({ item }: ValueProps) {
  const text = useRecordText();
  const format = useFormat();
  const time = textOf(item, 'returnTime');
  const way = textOf(item, 'returnTrip');
  if (way === 'NONE' || way === '') {
    return nothing;
  }
  return (
    <span className="whitespace-nowrap tabular-nums">
      {time === '' ? text.choice(way) : format.clockTime(time)}
    </span>
  );
}

/** For example `7 / 12`: seven of twelve trips are left. */
function AuthorizedTrips({ item }: ValueProps) {
  const t = useTranslations('records');
  const allowed = numberOf(item, 'tripsAuthorized');
  const left = numberOf(item, 'tripsLeft');
  if (allowed === null || left === null) {
    return <span className="text-muted">{t('noLimit')}</span>;
  }
  return (
    <Badge tone={left <= 0 ? 'danger' : left <= WARNING_LEFT ? 'warning' : 'good'}>
      {`${left} / ${allowed}`}
    </Badge>
  );
}

function Validity({ item }: ValueProps) {
  const t = useTranslations('records.validity');
  const records = useTranslations('records');
  const { today } = useFormat();
  const until = textOf(item, 'validTo');
  if (until !== '' && until < today) {
    return <Badge tone="danger">{t('expired')}</Badge>;
  }
  if ((numberOf(item, 'tripsLeft') ?? 1) <= 0) {
    return <Badge tone="warning">{t('usedUp')}</Badge>;
  }
  if (textOf(item, 'validFrom') > today) {
    return <Badge>{t('later')}</Badge>;
  }
  const days = until === '' ? Infinity : daysBetween(today, until);
  return days <= WARNING_DAYS ? (
    <Badge tone="warning">{records('daysLeft', { days })}</Badge>
  ) : (
    <Badge tone="good">{t('active')}</Badge>
  );
}

interface JoinedColumn {
  /** The name of the field that gives the heading. */
  readonly label: string;
  /** Everything that is shown. Never a secret field, because the list does not have those. */
  readonly fields: readonly string[];
  readonly Value: (props: ValueProps) => ReactNode;
}

/** Columns of a list that show several fields together. */
export const JOINED: Readonly<Record<string, JoinedColumn>> = {
  member: { label: 'memberId', fields: ['firstName', 'lastName', 'alert'], Value: MemberName },
  driver: {
    label: 'driverId',
    fields: ['firstName', 'lastName', 'employeeNumber'],
    Value: DriverName,
  },
  driverApp: { label: 'hasLogin', fields: ['hasLogin'], Value: DriverApp },
  address: { label: 'address', fields: ['street', 'unit', 'city', 'state', 'zip'], Value: Address },
  capacity: {
    label: 'capacity',
    fields: ['ambulatorySeats', 'wheelchairPositions', 'stretcherPositions'],
    Value: Capacity,
  },
  runDate: { label: 'runDate', fields: ['serviceDate'], Value: RunDate },
  workHours: { label: 'workHours', fields: ['startTime', 'endTime', 'breaks'], Value: WorkHours },
  destination: {
    label: 'destination',
    fields: ['dropoffLabel', 'dropoffAddress'],
    Value: Destination,
  },
  wayBack: { label: 'returnTrip', fields: ['returnTrip', 'returnTime'], Value: WayBack },
  authorizedTrips: {
    label: 'tripsLeft',
    fields: ['tripsAuthorized', 'tripsLeft'],
    Value: AuthorizedTrips,
  },
  validity: { label: 'status', fields: ['validFrom', 'validTo', 'tripsLeft'], Value: Validity },
};
