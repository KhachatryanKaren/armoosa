import { useTranslations } from 'next-intl';
import { readReasons } from './reasons';

/** The codes of the payer, each with its meaning when the app knows it. */
export function ClaimReasons({ note }: { note: string }) {
  const t = useTranslations('claims');
  return (
    <ul className="flex flex-col gap-0.5">
      {readReasons(note).map(({ text, reason, status, isPatients }, index) => (
        <li key={index}>
          {status === undefined && <span className="tabular-nums">{text}</span>}
          {status !== undefined && t(`claimStatuses.${status}`)}
          {reason !== undefined && `: ${t(`reasons.${reason}`)}`}
          {isPatients && ` ${t('patientOwes')}`}
        </li>
      ))}
    </ul>
  );
}
