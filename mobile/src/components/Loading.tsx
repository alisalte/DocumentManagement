import { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Text } from './AppText';
import { space, useColors, type Palette } from '../theme';

export function Loading({ label = 'در حال بارگذاری...' }: { label?: string }) {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.wrap}>
      <ActivityIndicator color={colors.accent} size="large" />
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.lg },
    label: { color: colors.muted, fontSize: 15, fontWeight: '600', writingDirection: 'rtl', textAlign: 'center' },
  });
}
