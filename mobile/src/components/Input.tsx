import { useMemo } from 'react';
import { StyleSheet, View, type TextInputProps } from 'react-native';
import { TextInput } from 'react-native-paper';
import { Text } from './AppText';
import { radius, useColors, type Palette } from '../theme';

interface Props extends Pick<
  TextInputProps,
  'autoCapitalize' | 'autoCorrect' | 'secureTextEntry' | 'textContentType' | 'keyboardType' | 'value' | 'onChangeText' | 'onBlur' | 'placeholder' | 'multiline'
> {
  label: string;
  error?: string;
}

export function Input({ label, error, multiline, ...props }: Props) {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.wrap}>
      <TextInput
        mode="outlined"
        label={label}
        error={Boolean(error)}
        multiline={multiline}
        selectionColor={colors.accent}
        outlineColor={colors.lineStrong}
        outlineStyle={styles.outline}
        activeOutlineColor={colors.accent}
        textColor={colors.ink}
        style={[styles.input, multiline ? styles.multiline : null]}
        contentStyle={styles.content}
        {...props}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    outline: { borderRadius: radius.md },
    wrap: { width: '100%', marginVertical: 6 },
    input: { backgroundColor: colors.card },
    multiline: { minHeight: 96 },
    content: { fontFamily: 'Vazir', textAlign: 'right' as const, writingDirection: 'rtl' as const },
    error: { color: colors.danger, fontSize: 13, textAlign: 'right' as const, writingDirection: 'rtl' as const, paddingTop: 4, paddingHorizontal: 4 },
  });
}
