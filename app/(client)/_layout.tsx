import { Stack } from 'expo-router';

export default function ClientLayout() {
  return (
    <Stack initialRouteName="(tabs)" screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="(hidden)" />
    </Stack>
  );
}
