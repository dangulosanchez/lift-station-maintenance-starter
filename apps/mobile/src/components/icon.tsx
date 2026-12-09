import type { LucideIcon } from 'lucide-react-native';
import { View } from 'react-native';

export function Icon({ glyph: Glyph, color, size = 18 }: {
  glyph: LucideIcon;
  color: string;
  size?: number;
}) {
  return (
    <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none">
      <Glyph color={color} size={size} strokeWidth={1.8} />
    </View>
  );
}
