import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { PaperProvider } from 'react-native-paper';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from '../src/auth/AuthProvider';
import { loadServerUrl } from '../src/config/server-url-store';
import { vazirFontSources } from '../src/font-sources';
import { buildPaperTheme } from '../src/theme/paper';
import { initTheme, useColors, useThemeMode } from '../src/theme';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false },
    mutations: { retry: 0 },
  },
});

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(vazirFontSources);
  const [serverReady, setServerReady] = useState(false);
  const [themeReady, setThemeReady] = useState(false);
  const mode = useThemeMode();
  const colors = useColors();
  const paperTheme = useMemo(() => buildPaperTheme(colors, mode === 'dark'), [colors, mode]);

  useEffect(() => {
    void loadServerUrl().finally(() => setServerReady(true));
    void initTheme().finally(() => setThemeReady(true));
  }, []);
  // React Native Web has no `direction` style; the page's dir lays rows right to left as on a phone.
  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.documentElement.dir = 'rtl';
      document.documentElement.lang = 'fa';
      document.body.style.backgroundColor = colors.background;
    }
  }, [colors]);
  if ((!fontsLoaded && !fontError) || !serverReady || !themeReady) {
    return <View style={styles.root} />;
  }

  return (
    <SafeAreaProvider>
      <PaperProvider theme={paperTheme}>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <View style={[styles.root, { backgroundColor: colors.background }]}>
              <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
              <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
            </View>
          </AuthProvider>
        </QueryClientProvider>
      </PaperProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    ...(Platform.OS === 'web' ? { writingDirection: 'rtl' as const } : { direction: 'rtl' as const }),
  },
});
