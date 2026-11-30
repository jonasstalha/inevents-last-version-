import { Stack } from 'expo-router';

export default function FeaturesLayout() {
  return (
    <Stack
      initialRouteName="index"
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
        gestureEnabled: true,
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="services" />
      <Stack.Screen name="become-provider" />
      <Stack.Screen name="help-support" />
      <Stack.Screen name="about-us" />
    </Stack>
  );
}
