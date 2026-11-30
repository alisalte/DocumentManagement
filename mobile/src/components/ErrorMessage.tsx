import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './AppText';
import { radius, space, useColors, type Palette } from '../theme';

export function ErrorMessage({ message }: { message?: string | null }) {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  if (!message) return null;
  return (
    <View style={styles.wrap} accessibilityRole="alert">
      <MaterialCommunityIcons name="alert-circle-outline" size={20} color={colors.danger} />
      <Text style={styles.text}>{message}</Text>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    wrap: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: space.sm,
      backgroundColor: colors.dangerSoft,
      borderWidth: 1,
      borderColor: colors.danger,
      borderRadius: radius.md,
      padding: 14,
    },
    text: { flex: 1, color: colors.danger, fontSize: 14, lineHeight: 22, writingDirection: 'rtl', textAlign: 'right' },
  });
}
