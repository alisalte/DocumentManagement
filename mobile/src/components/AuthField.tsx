import { useMemo } from 'react';
import { StyleSheet, View, type TextInputProps } from 'react-native';
import { TextInput } from 'react-native-paper';
import { Text } from './AppText';
import { radius, useColors, type Palette } from '../theme';

interface Props extends Pick<
  TextInputProps,
  'autoCapitalize' | 'autoCorrect' | 'secureTextEntry' | 'textContentType' | 'keyboardType' | 'placeholder'
> {
  label: string;
  value: string;
  error?: string;
  onChangeText: (value: string) => void;
  onBlur: () => void;
  returnKeyType?: TextInputProps['returnKeyType'];
}

export function AuthField({ label, value, error, onChangeText, onBlur, ...props }: Props) {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.wrap}>
      <TextInput
        mode="outlined"
        label={label}
        value={value}
        onChangeText={onChangeText}
        onBlur={onBlur}
        error={Boolean(error)}
        selectionColor={colors.accent}
        outlineColor={colors.lineStrong}
        outlineStyle={styles.outline}
        activeOutlineColor={colors.accent}
        textColor={colors.ink}
        style={styles.input}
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
    wrap: { width: '100%', marginVertical: 8 },
    input: { width: '100%', backgroundColor: colors.card },
    content: { fontFamily: 'Vazir', textAlign: 'right', writingDirection: 'rtl' },
    error: { color: colors.danger, fontSize: 13, textAlign: 'right', writingDirection: 'rtl', paddingTop: 4, paddingHorizontal: 4 },
  });
}
