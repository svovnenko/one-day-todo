import { View } from 'react-native';

type Props = {
  /** The goal's colour (from the goal itself, via the store). */
  color: string;
  /** 10pt everywhere in spec 3.8. */
  size?: number;
  testID?: string;
};

/** Spec 3.8 v10: the "soft dot" -- a plain filled circle in a sun-faded goal colour. */
export function GoalDot({ color, size = 10, testID }: Props) {
  return <View testID={testID} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />;
}
