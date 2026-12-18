import { UsersRound } from 'lucide-react';
import { classes } from '@/components/classes';

const initialsOf = (name: string): string => {
  const words = name.split(' ').filter((word) => word !== '');
  return [words[0], words.length > 1 ? words.at(-1) : undefined]
    .map((word) => word?.charAt(0) ?? '')
    .join('')
    .toUpperCase();
};

/** The initials of a person, or the sign of a group. */
export function Avatar({ name, isGroup = false }: { name: string; isGroup?: boolean }) {
  return (
    <span
      aria-hidden
      className={classes(
        'grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold',
        isGroup ? 'bg-group-soft text-group' : 'bg-accent-soft text-accent',
      )}
    >
      {isGroup ? <UsersRound className="size-4.5" /> : initialsOf(name)}
    </span>
  );
}
