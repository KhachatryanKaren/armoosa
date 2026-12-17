import { SIGNATURE_SIZE } from '@armoosa/domain';
import { useRef } from 'react';
import { View, type GestureResponderEvent } from 'react-native';
import { useColors } from '../theme';
import { texts } from '../texts';
import { Button, Label } from '../ui';
import { MOST_POINTS, toPath, toPoint, type Line } from '../work/drawing';
import { DrawingView } from './drawing-view';

interface DrawingFieldProps {
  readonly lines: readonly Line[];
  readonly onChange: (change: (lines: readonly Line[]) => readonly Line[]) => void;
  readonly onDrawing: (isDrawing: boolean) => void;
}

/** A field for a signature. The page around it must not scroll while `onDrawing` says so. */
export function DrawingField({ lines, onChange, onDrawing }: DrawingFieldProps) {
  const colors = useColors();
  const width = useRef(1);

  const pointOf = ({ nativeEvent }: GestureResponderEvent) =>
    toPoint(nativeEvent.locationX, nativeEvent.locationY, width.current);
  const isFull = (all: readonly Line[]) =>
    all.reduce((count, line) => count + line.length, 0) >= MOST_POINTS;

  return (
    <View style={{ gap: 6 }}>
      <Label size="small" strong>
        {texts.signature.draw}
      </Label>
      <View
        accessibilityLabel={texts.signature.draw}
        onLayout={({ nativeEvent }) => {
          width.current = nativeEvent.layout.width;
        }}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(event) => {
          const point = pointOf(event);
          onDrawing(true);
          onChange((all) => (isFull(all) ? all : [...all, [point]]));
        }}
        onResponderMove={(event) => {
          const point = pointOf(event);
          onChange((all) =>
            isFull(all) ? all : [...all.slice(0, -1), [...(all.at(-1) ?? []), point]],
          );
        }}
        onResponderRelease={() => onDrawing(false)}
        onResponderTerminate={() => onDrawing(false)}
        style={{
          aspectRatio: SIGNATURE_SIZE.width / SIGNATURE_SIZE.height,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: colors.line,
          backgroundColor: colors.surface,
          overflow: 'hidden',
        }}
      >
        {/* The finger must hit the field and not a line, or the place would be measured wrong. */}
        <View pointerEvents="none" style={{ flex: 1 }}>
          <DrawingView path={toPath(lines)} color={colors.ink} />
        </View>
      </View>
      <Button
        kind="quiet"
        title={texts.signature.clear}
        disabled={lines.length === 0}
        onPress={() => onChange(() => [])}
      />
    </View>
  );
}
