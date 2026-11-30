import { Theme } from '@/src/constants/theme';
import { type Href, useRouter } from 'expo-router';
import { ReactNode } from 'react';
import {
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';

interface FeaturePageLayoutProps {
  title: string;
  eyebrow: string;
  heading: string;
  description: string;
  backHref: Href;
  children: ReactNode;
}

export const FEATURES_HOME_HREF = '/features' as Href;

export function FeaturePageLayout({
  title,
  eyebrow,
  heading,
  description,
  backHref,
  children,
}: FeaturePageLayoutProps) {
  const router = useRouter();
  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(backHref);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={handleBack}
          style={styles.backButton}
          hitSlop={8}
        >
          <Icon name="arrow-left" size={21} color={Theme.colors.textDark} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>{title}</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <Text style={styles.eyebrow}>{eyebrow}</Text>
          <Text style={styles.heading}>{heading}</Text>
          <Text style={styles.description}>{description}</Text>
        </View>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: Theme.colors.background,
    flex: 1,
  },
  header: {
    alignItems: 'center',
    backgroundColor: Theme.colors.card,
    borderBottomColor: Theme.colors.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    minHeight: 58,
    paddingHorizontal: 18,
  },
  backButton: {
    alignItems: 'center',
    backgroundColor: Theme.colors.background,
    borderRadius: 22,
    height: 42,
    justifyContent: 'center',
    width: 42,
  },
  headerTitle: {
    color: Theme.colors.textDark,
    flex: 1,
    fontFamily: Theme.typography.fontFamily.semiBold,
    fontSize: 16,
    marginHorizontal: 14,
  },
  headerSpacer: {
    width: 42,
  },
  content: {
    padding: 20,
    paddingBottom: 36,
  },
  hero: {
    backgroundColor: Theme.colors.primary,
    borderRadius: 22,
    marginBottom: 22,
    padding: 22,
  },
  eyebrow: {
    color: '#D9DAFF',
    fontFamily: Theme.typography.fontFamily.semiBold,
    fontSize: 11,
    letterSpacing: 1.1,
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  heading: {
    color: '#FFFFFF',
    fontFamily: Theme.typography.fontFamily.bold,
    fontSize: 25,
    lineHeight: 32,
    marginBottom: 8,
  },
  description: {
    color: '#F0F0FF',
    fontFamily: Theme.typography.fontFamily.regular,
    fontSize: 14,
    lineHeight: 21,
  },
});

export const featureStyles = StyleSheet.create({
  card: {
    backgroundColor: Theme.colors.card,
    borderColor: Theme.colors.border,
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 14,
    padding: 18,
  },
  sectionTitle: {
    color: Theme.colors.textDark,
    fontFamily: Theme.typography.fontFamily.bold,
    fontSize: 16,
    lineHeight: 23,
    marginBottom: 9,
  },
  body: {
    color: Theme.colors.textLight,
    fontFamily: Theme.typography.fontFamily.regular,
    fontSize: 14,
    lineHeight: 23,
  },
});
