'use client';

import type { Trip } from '@armoosa/contracts';
import {
  createContext,
  use,
  useMemo,
  useState,
  type ComponentProps,
  type DragEvent,
  type ReactNode,
} from 'react';
import { classes } from '@/components/classes';
import { Notice } from '@/components/feedback';
import { Panel } from '@/components/layout';
import { useAssignTrip } from '@/features/trips/queries';
import { useErrorText } from '@/lib/use-error-text';

/** Our own type, so that files and links dragged over the board are ignored. */
const DRAG_TYPE = 'application/x-armoosa-trip';

interface Dragging {
  readonly trip: Trip | null;
  readonly setTrip: (trip: Trip | null) => void;
}

const DraggingContext = createContext<Dragging>({ trip: null, setTrip: () => undefined });

/** Everything between which trips can be dragged. */
export function TripDragArea({ children }: { children: ReactNode }) {
  const [trip, setTrip] = useState<Trip | null>(null);
  const value = useMemo(() => ({ trip, setTrip }), [trip]);
  return <DraggingContext value={value}>{children}</DraggingContext>;
}

/** Makes the row of a trip draggable. */
export function useTripDrag(trip: Trip, enabled: boolean): ComponentProps<'li'> {
  const { trip: dragged, setTrip } = use(DraggingContext);
  if (!enabled) {
    return {};
  }
  return {
    draggable: true,
    style: dragged?.id === trip.id ? { opacity: 0.5 } : undefined,
    onDragStart: (event) => {
      event.dataTransfer.setData(DRAG_TYPE, trip.id);
      event.dataTransfer.effectAllowed = 'move';
      setTrip(trip);
    },
    onDragEnd: () => setTrip(null),
  };
}

interface DropPanelProps {
  /** The run that gets the dropped trip. `null` takes the trip off its run. */
  readonly runId: string | null;
  readonly enabled: boolean;
  readonly children: ReactNode;
}

/** A panel that takes dropped trips. The server decides whether the trip fits. */
export function DropPanel({ runId, enabled, children }: DropPanelProps) {
  const errorText = useErrorText();
  const { trip, setTrip } = use(DraggingContext);
  const [over, setOver] = useState(false);
  const [droppedName, setDroppedName] = useState('');
  const assign = useAssignTrip();

  const accepts = (event: DragEvent) =>
    enabled &&
    trip !== null &&
    trip.runId !== runId &&
    event.dataTransfer.types.includes(DRAG_TYPE);

  return (
    <div
      className={classes(
        'rounded-lg transition-shadow',
        over && 'ring-accent ring-2',
        assign.isPending && 'opacity-70',
      )}
      onDragOver={(event) => {
        if (accepts(event)) {
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          setOver(true);
        }
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setOver(false);
        }
      }}
      onDrop={(event) => {
        setOver(false);
        if (accepts(event) && trip !== null) {
          event.preventDefault();
          setDroppedName(trip.memberName);
          assign.mutate({ tripId: trip.id, runId });
          setTrip(null);
        }
      }}
    >
      <Panel>
        {assign.isError && (
          <div className="p-3">
            <Notice tone="danger">{`${droppedName}: ${errorText(assign.error)}`}</Notice>
          </div>
        )}
        {children}
      </Panel>
    </div>
  );
}
