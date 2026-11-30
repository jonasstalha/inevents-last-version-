import { FeaturePageLayout, featureStyles } from '@/src/components/client/features/FeaturePageLayout';
import { Theme } from '@/src/constants/theme';
import { type Href, useRouter } from 'expo-router';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';

const features: {
  title: string;
  description: string;
  icon: string;
  href: Href;
}[] = [
  {
    title: 'Become a Provider',
    description: 'Promote your event business to people planning their next event.',
    icon: 'briefcase',
    href: '/features/become-provider',
  },
  {
    title: 'Services',
    description: 'Explore the services that help bring an event together.',
    icon: 'grid',
    href: '/features/services',
  },
  {
    title: 'Help & Support',
    description: 'Find answers or contact the inEvent support team.',
    icon: 'help-circle',
    href: '/features/help-support',
  },
  {
    title: 'About Us',
    description: 'Learn about inEvent, our mission, and the community we serve.',
    icon: 'heart',
    href: '/features/about-us',
  },
];

export default function FeaturesHome() {
  const router = useRouter();

  return (
    <FeaturePageLayout
      title="Features"
      eyebrow="inEvent"
      heading="Everything in one place"
      description="Discover the tools and information that make planning events easier."
      backHref="/(client)/(tabs)/home"
    >
      <View accessibilityRole="list">
        {features.map((feature) => (
          <TouchableOpacity
            key={feature.title}
            accessibilityRole="button"
            accessibilityLabel={`${feature.title}. ${feature.description}`}
            activeOpacity={0.78}
            onPress={() => router.navigate(feature.href)}
            style={styles.featureCard}
          >
            <View style={styles.featureIcon}>
              <Icon name={feature.icon} size={21} color={Theme.colors.primary} />
            </View>
            <View style={styles.featureText}>
              <Text style={featureStyles.sectionTitle}>{feature.title}</Text>
              <Text style={featureStyles.body}>{feature.description}</Text>
            </View>
            <Icon name="chevron-right" size={19} color={Theme.colors.textLight} />
          </TouchableOpacity>
        ))}
      </View>
    </FeaturePageLayout>
  );
}

const styles = StyleSheet.create({
  featureCard: {
    alignItems: 'center',
    backgroundColor: Theme.colors.card,
    borderColor: Theme.colors.border,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    marginBottom: 12,
    padding: 16,
  },
  featureIcon: {
    alignItems: 'center',
    backgroundColor: '#EEEEFF',
    borderRadius: 14,
    height: 48,
    justifyContent: 'center',
    marginRight: 14,
    width: 48,
  },
  featureText: {
    flex: 1,
    paddingRight: 10,
  },
});
