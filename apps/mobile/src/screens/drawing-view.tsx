import { SIGNATURE_SIZE } from '@armoosa/domain';
import Svg, { Path } from 'react-native-svg';

export function DrawingView({ path, color }: { readonly path: string; readonly color: string }) {
  return (
    <Svg
      width="100%"
      height="100%"
      viewBox={`0 0 ${SIGNATURE_SIZE.width} ${SIGNATURE_SIZE.height}`}
    >
      <Path
        d={path}
        fill="none"
        stroke={color}
        strokeWidth={7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
