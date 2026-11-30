import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { shadow, useColors } from '../theme';

/** The app mark: a folder on a teal tile, the same as the web app's sidebar. */
export function BrandMark({ size = 72 }: { size?: number }) {
  const colors = useColors();
  return (
    <View
      style={[
        styles.tile,
        { backgroundColor: colors.accent, width: size, height: size, borderRadius: Math.round(size * 0.3) },
      ]}
    >
      <View style={[styles.shine, { height: size / 2 }]} />
      <MaterialCommunityIcons name="folder-text-outline" size={Math.round(size * 0.52)} color="#ffffff" />
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    ...shadow.brand,
  },
  // Lighter top half, a hint of depth without a gradient library.
  shine: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: 'rgba(255,255,255,0.1)' },
});
