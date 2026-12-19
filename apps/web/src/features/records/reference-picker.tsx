'use client';

import type { RecordKind } from '@armoosa/contracts';
import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type KeyboardEvent } from 'react';
import { classes } from '@/components/classes';
import { Input } from '@/components/field';
import { useDebounced } from '@/lib/use-debounced';
import { useRecordOptions } from './queries';

interface ReferencePickerProps {
  readonly id: string;
  readonly kind: RecordKind;
  readonly value: string;
  /** Name of the saved value, known before any option is loaded. */
  readonly savedName: string;
  readonly required: boolean;
  /** Offers only records of this member. */
  readonly memberId?: string;
  /** For a filter without a label: it offers also what is no longer used. */
  readonly filterName?: string;
  readonly onChange: (id: string, name: string) => void;
  readonly 'aria-invalid'?: boolean | undefined;
  readonly 'aria-describedby'?: string | undefined;
}

/** After the chosen name is shown, so the next letter replaces it. */
const selectText = (input: HTMLInputElement) => void setTimeout(() => input.select());

/** Chooses another record by typing a part of its name. */
export function ReferencePicker({
  id,
  kind,
  value,
  savedName,
  required,
  memberId,
  filterName,
  onChange,
  ...aria
}: ReferencePickerProps) {
  const t = useTranslations('records');
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState<string | null>(null);
  const [chosen, setChosen] = useState<{ id: string; name: string } | null>(null);
  const [active, setActive] = useState(0);
  const search = useDebounced(typed ?? '');
  const options = useRecordOptions(kind, search, open, {
    memberId,
    withRetired: filterName !== undefined,
  });
  /** The list belongs to what is typed now, so Enter cannot choose from an older list. */
  const settled = search === (typed ?? '') && !options.isPlaceholderData;

  const none = { id: '', name: t(filterName === undefined ? 'noValue' : 'anyValue') };
  // The value can also be changed from outside, for example when a member fills the form.
  const name = chosen?.id === value ? chosen.name : savedName;
  const items = [...(required || search !== '' ? [] : [none]), ...(options.data ?? [])];
  const listId = `${id}-options`;

  const close = () => {
    setOpen(false);
    setTyped(null);
  };
  const choose = (item: { id: string; name: string } | undefined) => {
    if (item !== undefined) {
      setChosen(item);
      onChange(item.id, item.id === '' ? '' : item.name);
      close();
    }
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((index) => Math.min(Math.max(index + step, 0), Math.max(items.length - 1, 0)));
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      if (settled) {
        choose(items[active]);
        selectText(event.currentTarget);
      }
    } else if (event.key === 'Escape' && open) {
      // Closes only the list, not the whole form.
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  };

  return (
    <div className="relative">
      <Input
        {...aria}
        id={id}
        role="combobox"
        autoComplete="off"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && items[active] ? `${listId}-${active}` : undefined}
        aria-label={filterName}
        placeholder={filterName ?? t('choose')}
        className={classes('truncate pr-9', filterName !== undefined && 'placeholder:text-muted!')}
        value={typed ?? (value === '' ? '' : name)}
        onClick={(event) => {
          if (!open) {
            event.currentTarget.select();
          }
          setOpen(true);
        }}
        onChange={(event) => {
          setTyped(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
        onBlur={close}
      />
      <ChevronDown
        aria-hidden
        className="text-muted pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2"
      />
      {open && (
        <ul
          id={listId}
          role="listbox"
          className="border-line bg-surface absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border py-1 shadow-lg"
        >
          {items.map((item, index) => (
            <li
              key={item.id}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={item.id === value}
              className={classes(
                'cursor-pointer px-3 py-2',
                index === active && 'bg-accent-soft',
                item.id === value && 'font-medium',
                item.id === '' && 'text-muted',
              )}
              onMouseEnter={() => setActive(index)}
              // Before the input loses focus and closes the list.
              onMouseDown={(event) => {
                event.preventDefault();
                choose(item);
              }}
            >
              {item.name}
            </li>
          ))}
          {options.data?.length === 0 && (
            <li className="text-muted px-3 py-2">{t('nothingFound')}</li>
          )}
          {options.isError && <li className="text-danger px-3 py-2">{t('optionsFailed')}</li>}
        </ul>
      )}
    </div>
  );
}
