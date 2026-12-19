import { useState, type ReactNode } from 'react';
import { texts } from '../texts';
import { Input } from '../ui';
import { checkOdometer, type KnownReadings } from '../work/odometer';

/**
 * A field for the odometer. `read` gives the number, `null` when the driver leaves it empty on
 * purpose, and `undefined` while something is wrong or has to be pressed again.
 */
export function useOdometer(known: KnownReadings): {
  readonly read: () => number | null | undefined;
  readonly field: ReactNode;
} {
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  /** The text about which the driver was already asked. */
  const [asked, setAsked] = useState<string | null>(null);

  const read = () => {
    const { value, problem: found, canRepeat } = checkOdometer(text, known);
    if (found !== null && !(canRepeat && asked === text)) {
      setProblem(found);
      setAsked(text);
      return undefined;
    }
    setProblem(null);
    return value;
  };
  return {
    read,
    field: (
      <Input
        label={texts.odometer.label}
        value={text}
        onChangeText={(next) => {
          setText(next);
          setProblem(null);
        }}
        keyboardType="number-pad"
        maxLength={7}
        error={problem}
      />
    ),
  };
}
