import { FEATURES_HOME_HREF, FeaturePageLayout, featureStyles } from '@/src/components/client/features/FeaturePageLayout';
import { Theme } from '@/src/constants/theme';
import * as Linking from 'expo-linking';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';

const sections = [
  {
    title: 'Our Story',
    content: 'inEvent was born from a simple but powerful observation:\norganizing events in Morocco often depends on fragmented contacts, informal agreements, and a lack of trust, visibility, and structure between service providers and clients.\n\nArtists, event professionals, and project owners struggle to find clients, showcase their work, and get fairly valued. At the same time, individuals and companies organizing events face difficulties finding reliable, verified, and high-quality services in one place.\n\nThis gap inspired the creation of inEvent — a digital platform designed to bring structure, transparency, and opportunity to the event industry (l\'événementiel).',
  },
  {
    title: 'Who We Are',
    content: 'inEvent is a Moroccan digital platform, operated by Alphabet Corporation, dedicated to connecting:\n\n• Artists\n• Event professionals\n• Small and large project owners\n• Suppliers\n• Individuals and organizations planning events\n\nThrough one unified website and mobile application, inEvent allows users to discover, compare, and access event-related services and products with confidence.',
  },
  {
    title: 'Why inEvent Exists',
    content: 'The Moroccan event industry is rich in talent but often limited by:\n\n• Lack of visibility for service providers\n• Difficulty accessing trustworthy professionals\n• Informal payment practices\n• Quality inconsistency\n• Limited digital tools tailored to events\n\ninEvent was created to professionalize, digitize, and elevate this ecosystem.',
  },
  {
    title: 'Our Mission',
    content: 'Our mission is to empower the Moroccan event industry by providing a secure, transparent, and professional digital environment where:\n\n• Service providers can grow their visibility and business\n• Clients can confidently organize successful events\n• Quality, fairness, and trust become industry standards\n\nWe aim to contribute to the development of the event sector in alignment with Morocco\'s future vision, creativity, and cultural identity.',
  },
  {
    title: 'Our Vision',
    content: 'We envision inEvent as the leading event services platform in Morocco, and later beyond, becoming the reference point for:\n\n• Event organization\n• Talent discovery\n• Creative collaboration\n• Digital transformation of the event industry\n\nOur long-term vision is to position Moroccan creativity and expertise on a global scale.',
  },
  {
    title: 'Our Goals',
    content: '• Centralize event-related services and products in one platform\n• Support artists and entrepreneurs in growing their client base\n• Encourage professionalism, transparency, and accountability\n• Reduce conflicts through structured processes and reviews\n• Promote quality through ratings, points, and visibility systems\n• Digitize an industry traditionally based on informal networks',
  },
  {
    title: 'Our Values',
    content: 'Trust – Building a reliable environment for all users\n\nTransparency – Clear rules, pricing logic, and visibility\n\nQuality – Encouraging excellence through reviews and performance\n\nFairness – Equal opportunity for small and large providers\n\nInnovation – Using technology to simplify and improve experiences\n\nCommunity – Supporting collaboration and mutual growth',
  },
  {
    title: 'The inEvent Platform',
    content: 'inEvent provides:\n\n• A curated Marketplace for event services and products\n• Seller profiles with reviews, ratings, and performance indicators\n• A Wallet system to manage platform operations\n• A Points & Rewards system to encourage engagement and quality\n• Advertising and visibility tools for professionals\n• Membership options to support long-term growth\n\nAll services and products on inEvent are focused exclusively on the event organization sector.',
  },
  {
    title: 'Our Commitment',
    content: 'We are committed to:\n\n• Protecting user privacy and data\n• Enforcing clear rules and ethical behavior\n• Continuously improving the platform\n• Listening to our community\n• Supporting Moroccan talent and entrepreneurship\n\nAny abuse, discrimination, or violation of our principles is taken seriously and addressed accordingly.',
  },
  {
    title: 'Looking Forward',
    content: 'inEvent is more than a platform — it is a movement to modernize how events are organized and how talent is discovered in Morocco.\n\nWe believe that by combining technology, creativity, and structure, we can help shape a stronger, more sustainable event industry for the future.',
  },
  {
    title: 'Operated By',
    content: 'inEvent is a product of Alphabet Corporation,\na company focused on digital solutions, innovation, and creative services.',
  },
];

export default function AboutUs() {
  return (
    <FeaturePageLayout
      title="About Us"
      eyebrow="inEvent"
      heading="Making events accessible to everyone"
      description="A Moroccan platform connecting event professionals, providers, and the people planning events."
      backHref={FEATURES_HOME_HREF}
    >
      {sections.map((section) => (
        <View key={section.title} style={featureStyles.card}>
          <Text style={featureStyles.sectionTitle}>{section.title}</Text>
          <Text style={featureStyles.body}>{section.content}</Text>
        </View>
      ))}

      <View style={featureStyles.card}>
        <Text style={featureStyles.sectionTitle}>Follow Us</Text>
        <TouchableOpacity
          accessibilityRole="link"
          onPress={() => Linking.openURL('https://www.instagram.com/inevent.ma/')}
          style={styles.instagramButton}
        >
          <Icon name="instagram" size={20} color={Theme.colors.primary} />
          <Text style={styles.instagramText}>@inevent.ma</Text>
          <Icon name="external-link" size={16} color={Theme.colors.textLight} />
        </TouchableOpacity>
      </View>
    </FeaturePageLayout>
  );
}

const styles = StyleSheet.create({
  instagramButton: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexDirection: 'row',
    paddingVertical: 6,
  },
  instagramText: {
    color: Theme.colors.primary,
    fontFamily: Theme.typography.fontFamily.semiBold,
    fontSize: 14,
    marginHorizontal: 10,
  },
});
