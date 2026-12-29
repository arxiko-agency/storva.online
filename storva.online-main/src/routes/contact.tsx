import { createFileRoute } from '@tanstack/react-router';
import { LegalPage } from '@/components/storva/legal-page';
import landingCss from '../landing.css?url';
import { pageHead } from '@/lib/storva';

export const Route = createFileRoute('/contact')({
  head: () => ({
    ...pageHead('Contact Us', 'How to reach the STORVA support team for billing, orders and store assistance.'),
    links: [{ rel: 'stylesheet', href: landingCss }],
  }),
  component: Page,
});

// TODO (internal): Replace with verified business email, phone, and address before public launch.
const SUPPORT_CONTACT_CONFIG = {
  email: '',
  phone: '',
  address: '',
};

const sections: [string, string][] = [
  [
    '1. Merchant Support',
    SUPPORT_CONTACT_CONFIG.email || SUPPORT_CONTACT_CONFIG.phone
      ? `Reach our support team at ${[SUPPORT_CONTACT_CONFIG.email, SUPPORT_CONTACT_CONFIG.phone].filter(Boolean).join(' · ')}.${SUPPORT_CONTACT_CONFIG.address ? ` Address: ${SUPPORT_CONTACT_CONFIG.address}.` : ''}`
      : 'STORVA support contact details have not been published yet.',
  ],
  [
    '2. Customer Orders',
    'If you placed an order on a merchant storefront built with STORVA, please contact the merchant directly using the phone number, email, or WhatsApp details shown on their storefront and invoice.',
  ],
  [
    '3. Billing & Payments',
    'For subscription billing questions, failed payments, or invoice requests, include your registered store email, plan name, and Razorpay payment reference ID so we can assist you quickly.',
  ],
  [
    '4. Response Time',
    SUPPORT_CONTACT_CONFIG.email || SUPPORT_CONTACT_CONFIG.phone
      ? 'We aim to respond to all merchant support enquiries within 1–2 business days (Monday to Saturday, IST).'
      : 'Response times will be published together with the support contact details.',
  ],
];

function Page() {
  return (
    <LegalPage
      eyebrow="SUPPORT"
      title="Contact Us"
      intro="Get help with your STORVA storefront, billing, or technical questions."
      sections={sections}
    />
  );
}
