'use client';

import type { Overview, OverviewLayout } from '@armoosa/contracts';
import { arrangeBoxes, moveBox, type OverviewBox, type OverviewBoxName } from '@armoosa/domain';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { flushSync } from 'react-dom';
import { Button } from '@/components/button';
import { classes } from '@/components/classes';
import { Notice } from '@/components/feedback';
import { Checkbox } from '@/components/field';
import { Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';
import { api } from '@/lib/api-client';
import { useErrorText } from '@/lib/use-error-text';
import { isAvailable } from './boxes';

interface ArrangeBoxesProps {
  readonly overview: Overview;
  readonly boxes: readonly OverviewBox[];
  readonly onChange: (boxes: readonly OverviewBox[]) => void;
  readonly onClose: () => void;
}

/** Chooses which boxes the own overview has, in which order, and how wide they are. */
export function ArrangeBoxes({ overview, boxes, onChange, onClose }: ArrangeBoxesProps) {
  const t = useTranslations('dashboard');
  const errorText = useErrorText();
  const client = useQueryClient();
  const { path } = useCompany();
  const [dragged, setDragged] = useState<OverviewBoxName | null>(null);
  const [moved, setMoved] = useState('');

  const url = path('overview');
  const save = useMutation({
    mutationFn: (layout: OverviewLayout) => api.send('PUT', `${url}/boxes`, layout),
    onSuccess: async (_, layout) => {
      // An answer that is on its way still has the old order.
      await client.cancelQueries({ queryKey: [url] });
      client.setQueryData<Overview>([url], (old) => old && { ...old, boxes: layout.boxes });
      onClose();
    },
  });

  // A box without rights for it stays in the saved order, because the rights can come back.
  const available = boxes.filter(({ name }) => isAvailable(name, overview));
  const today = available.find(({ name }) => name === 'TODAY');
  const listed = available.filter((box) => box !== today);
  const placeOf = (name: OverviewBoxName) => boxes.findIndex((box) => box.name === name);
  const change = (name: OverviewBoxName, part: Partial<OverviewBox>) =>
    onChange(boxes.map((box) => (box.name === name ? { ...box, ...part } : box)));
  const step = (index: number, by: 1 | -1, button: HTMLButtonElement) => {
    const name = listed[index]?.name;
    const neighbor = listed[index + by]?.name;
    if (name === undefined || neighbor === undefined) {
      return;
    }
    flushSync(() => {
      onChange(moveBox(boxes, name, placeOf(neighbor)));
      setMoved(t('arrange.moved', { box: t(`boxes.${name}`), place: index + by + 1 }));
    });
    // The browser forgets the focus of a row that moves down.
    button.focus();
  };

  return (
    <Panel className="flex flex-col gap-3 p-4">
      <div>
        <h2 className="font-semibold">{t('arrange.title')}</h2>
        <p className="text-muted mt-1">{t('arrange.text')}</p>
      </div>
      {save.isError && <Notice tone="danger">{errorText(save.error)}</Notice>}
      {today !== undefined && (
        // The counters are always on top, so they have no place to choose.
        <Checkbox
          className="px-3 font-medium"
          label={t('boxes.TODAY')}
          checked={today.isShown}
          onChange={(event) => change('TODAY', { isShown: event.target.checked })}
        />
      )}
      <ul className="border-line divide-line divide-y rounded-lg border">
        {listed.map(({ name, isShown, isWide }, index) => {
          const title = t(`boxes.${name}`);
          return (
            <li
              key={name}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('application/x-armoosa-box', name);
                setDragged(name);
              }}
              onDragEnd={() => setDragged(null)}
              onDragOver={(event) => {
                if (dragged !== null) {
                  event.preventDefault();
                  if (dragged !== name) {
                    onChange(moveBox(boxes, dragged, placeOf(name)));
                  }
                }
              }}
              onDrop={(event) => {
                event.preventDefault();
                setDragged(null);
              }}
              className={classes(
                'flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2',
                dragged === name && 'opacity-50',
              )}
            >
              <GripVertical aria-hidden className="text-muted size-4 shrink-0 cursor-grab" />
              <Checkbox
                className="min-w-0 flex-1 basis-32 font-medium"
                label={title}
                checked={isShown}
                onChange={(event) => change(name, { isShown: event.target.checked })}
              />
              <Checkbox
                className="max-lg:hidden"
                label={t('arrange.wide')}
                aria-label={t('arrange.wideBox', { box: title })}
                checked={isWide}
                disabled={!isShown}
                onChange={(event) => change(name, { isWide: event.target.checked })}
              />
              <div className="flex gap-1">
                <Button
                  variant="quiet"
                  iconOnly
                  aria-label={t('arrange.up', { box: title })}
                  aria-disabled={index === 0}
                  className="aria-disabled:opacity-40"
                  onClick={(event) => step(index, -1, event.currentTarget)}
                >
                  <ArrowUp aria-hidden className="size-4" />
                </Button>
                <Button
                  variant="quiet"
                  iconOnly
                  aria-label={t('arrange.down', { box: title })}
                  aria-disabled={index === listed.length - 1}
                  className="aria-disabled:opacity-40"
                  onClick={(event) => step(index, 1, event.currentTarget)}
                >
                  <ArrowDown aria-hidden className="size-4" />
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      <p role="status" className="sr-only">
        {moved}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          busy={save.isPending}
          onClick={() => save.mutate({ boxes: [...boxes] })}
        >
          {t('arrange.save')}
        </Button>
        <Button onClick={onClose}>{t('arrange.cancel')}</Button>
        <Button variant="quiet" className="sm:ml-auto" onClick={() => onChange(arrangeBoxes([]))}>
          {t('arrange.reset')}
        </Button>
      </div>
    </Panel>
  );
}
