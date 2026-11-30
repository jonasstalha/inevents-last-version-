import { FEATURES_HOME_HREF, FeaturePageLayout, featureStyles } from '@/src/components/client/features/FeaturePageLayout';
import React from 'react';
import { Text, View } from 'react-native';

const sections = [
  {
    title: 'Become a Provider on inEvent',
    content: 'Promote Your Brand Where Events Begin\n\ninEvent is the digital hub where events are planned, organized, and brought to life.\nBy becoming a Provider, your business gains direct visibility among individuals, professionals, and organizations actively searching for event-related services and products.\n\nThis program is designed for third-party companies, brands, and professionals who want to advertise, promote, or showcase their offerings on inEvent — without being Marketplace sellers.',
  },
  {
    title: 'What Is a Provider?',
    content: 'A Provider is a third-party company or professional that:\n\n• Offers products or services related to the event industry\n• Wants to advertise or promote their brand on inEvent\n• Does not sell directly through the Marketplace\n• Uses inEvent as a visibility and lead-generation platform\n\nExamples include:\n\n• Venues and event spaces\n• Catering companies\n• Equipment rental companies\n• Printing and branding agencies\n• Transport and logistics providers\n• Event technology solutions\n• Corporate service providers',
  },
  {
    title: 'Why Become a Provider?',
    content: '🎯 Targeted Visibility\nReach users who are actively planning events, not just browsing ads.\n\n🚀 Brand Exposure\nShowcase your brand across the inEvent website and mobile application through premium placements.\n\n📈 Qualified Leads\nGain visibility among clients already interested in event solutions.\n\n🧠 Smart Positioning\nAssociate your brand with a professional, trusted event ecosystem.\n\n💼 No Marketplace Constraints\nYou promote your brand without managing orders, wallets, or Marketplace rules.',
  },
  {
    title: 'How the Provider System Works',
    content: '1. Apply as a Provider\nSubmit your business information and advertising request.\n\n2. Verification & Approval\nOur team reviews your brand to ensure alignment with the event industry and platform values.\n\n3. Choose Your Advertising Plan\nSelect from available visibility options and placements.\n\n4. Launch Your Campaign\nYour ads go live on the inEvent website and application.\n\n5. Measure Visibility & Impact\nBenefit from exposure within a targeted event-focused audience.',
  },
  {
    title: 'Advertising Options',
    content: 'Providers may benefit from:\n\n• Homepage featured banners\n• Category-based visibility\n• Sponsored placements\n• Branded content sections\n• Event-focused promotional slots\n• Seasonal or campaign-based exposure\n\nAll advertising content must comply with inEvent guidelines and quality standards.',
  },
  {
    title: 'Who Can Become a Provider?',
    content: 'You are eligible if:\n\n• Your products or services are related to event organization or support\n• Your brand operates legally and professionally\n• Your advertising content respects inEvent policies\n• You are not attempting to bypass Marketplace rules\n\ninEvent reserves the right to approve or reject any Provider application.',
  },
  {
    title: 'Provider Responsibilities',
    content: 'By becoming a Provider, you agree to:\n\n• Provide accurate and lawful information\n• Respect inEvent advertising policies\n• Avoid misleading or deceptive content\n• Comply with applicable laws and regulations\n\ninEvent does not guarantee leads, sales, or performance outcomes.',
  },
  {
    title: 'Important Notes',
    content: '• Provider ads are promotional only and do not represent Marketplace listings\n• Transactions, communications, and service delivery occur outside inEvent\n• inEvent is not responsible for third-party services or outcomes\n• Provider status does not grant seller privileges',
  },
  {
    title: 'Our Commitment',
    content: 'We are committed to offering:\n\n• A clean, professional advertising environment\n• Relevant and high-quality brand exposure\n• Fair visibility opportunities\n• Continuous platform improvement',
  },
  {
    title: 'Ready to Become a Provider?',
    content: 'If you want to promote your business where events take shape, inEvent Provider Program is the right place for you.',
  },
];

export default function BecomeProvider() {
  return (
    <FeaturePageLayout
      title="Become a Provider"
      eyebrow="Grow with inEvent"
      heading="Join our network"
      description="Promote your brand to people and organizations actively planning events."
      backHref={FEATURES_HOME_HREF}
    >
      {sections.map((section) => (
        <View key={section.title} style={featureStyles.card}>
          <Text style={featureStyles.sectionTitle}>{section.title}</Text>
          <Text style={featureStyles.body}>{section.content}</Text>
        </View>
      ))}
    </FeaturePageLayout>
  );
}
