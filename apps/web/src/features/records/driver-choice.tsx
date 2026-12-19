'use client';

import type { RecordItem } from '@armoosa/contracts';
import { MessageSquare, UserRoundCog } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/button';
import { Notice, Skeleton } from '@/components/feedback';
import { ChoiceBar, type RowChoice } from '@/components/row-choice';
import { Sheet } from '@/components/sheet';
import { useCompany } from '@/features/auth/session';
import { DispatcherForm, DriverDispatchers } from '@/features/dispatchers/dispatcher-form';
import { SeveralDrivers } from '@/features/messages/compose-sheet';
import { useThreads } from '@/features/messages/queries';
import { useErrorText } from '@/lib/use-error-text';

/** Whether this person can do anything with several drivers. */
export function useCanChooseDrivers(): boolean {
  const { can } = useCompany();
  return can('dispatch:edit') || can('dispatcherAssignment:edit');
}

/** What can be done with several drivers of the list. */
export function DriverChoice({ choice }: { choice: RowChoice<RecordItem> }) {
  const t = useTranslations('messages');
  const dispatchers = useTranslations('dispatchers');
  const { can } = useCompany();
  const [task, setTask] = useState<{
    readonly name: 'message' | 'dispatchers';
    readonly ids: readonly string[];
  } | null>(null);
  const start = (name: 'message' | 'dispatchers') =>
    setTask({ name, ids: choice.chosen.map(({ id }) => id) });
  const close = () => setTask(null);
  const finish = (text: string) => {
    choice.finish(text);
    close();
  };
  const saved = () => finish(dispatchers('saved'));

  return (
    <>
      <ChoiceBar choice={choice}>
        {can('dispatcherAssignment:edit') && (
          <Button onClick={() => start('dispatchers')}>
            <UserRoundCog aria-hidden className="size-4" />
            {dispatchers('open')}
          </Button>
        )}
        {can('dispatch:edit') && (
          <Button onClick={() => start('message')}>
            <MessageSquare aria-hidden className="size-4" />
            {t('newMessage')}
          </Button>
        )}
      </ChoiceBar>
      {task?.name === 'message' && (
        <MessageDrivers
          ids={task.ids}
          onClose={close}
          onSent={(count) => finish(t('sentMany', { count }))}
        />
      )}
      {task?.name === 'dispatchers' && (
        <Sheet
          title={dispatchers('for.drivers', { count: task.ids.length })}
          closeLabel={t('close')}
          size="small"
          onClose={close}
        >
          {task.ids.length === 1 && task.ids[0] !== undefined ? (
            <DriverDispatchers driverId={task.ids[0]} onDone={close} onSaved={saved} />
          ) : (
            <div className="p-5">
              <DispatcherForm
                kind="drivers"
                ids={task.ids}
                saved={[]}
                onDone={close}
                onSaved={saved}
              />
            </div>
          )}
        </Sheet>
      )}
    </>
  );
}

interface MessageDriversProps {
  readonly ids: readonly string[];
  readonly onClose: () => void;
  readonly onSent: (count: number) => void;
}

/** Asks first which of the drivers can read messages. */
function MessageDrivers({ ids, onClose, onSent }: MessageDriversProps) {
  const t = useTranslations('messages');
  const errorText = useErrorText();
  const threads = useThreads();
  if (threads.data === undefined) {
    return (
      <Sheet title={t('toMany')} closeLabel={t('close')} onClose={onClose}>
        {threads.isError ? (
          <div className="p-5">
            <Notice tone="danger">{errorText(threads.error)}</Notice>
          </div>
        ) : (
          <Skeleton rows={4} />
        )}
      </Sheet>
    );
  }
  return (
    <SeveralDrivers
      drivers={threads.data.filter(({ hasLogin }) => hasLogin)}
      chosenFirst={ids}
      onClose={onClose}
      onSent={onSent}
    />
  );
}
