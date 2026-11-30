import { Stack } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

export default function HiddenLayout() {
  return (
    <SafeAreaProvider>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen
          name="gig/[gigId]"
          options={{ gestureEnabled: true }}
        />
      </Stack>
    </SafeAreaProvider>
  );
}
