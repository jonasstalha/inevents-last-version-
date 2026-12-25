import { useAuth } from '@/src/context/AuthContext';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  Image,
  StyleSheet,
  Text,
  View
} from 'react-native';

const { width, height } = Dimensions.get('window');

export default function WelcomeScreen() {
  const router = useRouter();
  const { user, loading, profileStatus } = useAuth();
  const [hasShownWelcome, setHasShownWelcome] = useState(false);

  // Animation refs
  const logoAnim = useRef(new Animated.Value(0)).current;
  const sloganAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (loading || hasShownWelcome) return;

    const timeout = setTimeout(() => setHasShownWelcome(true), 3000);
    return () => clearTimeout(timeout);
  }, [hasShownWelcome, loading]);

  useEffect(() => {
    if (loading || profileStatus === 'loading') return;

    if (profileStatus === 'missing' || profileStatus === 'error') {
      router.replace('/auth');
      return;
    }

    if (!hasShownWelcome) return;

    if (!user) {
      router.replace('/(client)/(tabs)/home');
      return;
    }

    if (user.role === 'admin') {
      router.replace('/(admin)');
      return;
    }

    if (user.role === 'artist') {
      router.replace('/(artist)');
      return;
    }

    if (user.role === 'client') {
      router.replace('/(client)/(tabs)/home');
      return;
    }

    router.replace('/auth');
  }, [hasShownWelcome, loading, profileStatus, router, user]);

  useEffect(() => {
    if (loading) return;

    Animated.sequence([
      Animated.timing(logoAnim, {
        toValue: 1,
        duration: 800,
        useNativeDriver: true,
      }),
      Animated.timing(sloganAnim, {
        toValue: 1,
        duration: 700,
        useNativeDriver: true,
      }),
    ]).start();
  }, [loading, logoAnim, sloganAnim]);

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#fff" />
        <Text style={styles.loadingText}>Loading your account…</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Image 
        source={require('../assets/indexpage/mainpic.png')} 
        style={styles.heroImage} 
        resizeMode="cover" 
      />
      <View style={styles.overlay} />
      <View style={styles.content}>
        <Animated.Image
          source={require('../assets/indexpage/welcomepage.png')}
          style={[
            styles.logo,
            {
              opacity: 1, // Fully visible, no animation
              transform: [
                { translateY: 0 }, // No slide animation
              ],
            },
          ]}
        />
        <Animated.Text
          style={[
            styles.slogan,
            {
              color: '#a259e6', // Vibrant violet
              textShadowColor: 'transparent', // Remove shadow
              opacity: sloganAnim,
              transform: [
                {
                  translateY: sloganAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [30, 0],
                  }),
                },
              ],
            },
          ]}
        >
          Discover. Connect. Experience.
        </Animated.Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#4C4EC7',
  },
  loadingText: {
    marginTop: 16,
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  container: {
    flex: 1,
  },
  heroImage: {
    width: width,
    height: height,
    position: 'absolute',
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'transparent',
  },
  content: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingBottom: 40,
  },
  logo: {
    width: 250, // Fixed width, increased for better visibility
    height: 90,
    marginBottom: 18,
    alignSelf: 'center',
    resizeMode: 'contain',
  },
  slogan: {
    color: '#a259e6', // Vibrant violet
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 40,
    letterSpacing: 1.2,
  },

});