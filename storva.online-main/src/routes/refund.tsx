import { createFileRoute } from '@tanstack/react-router';
import { LegalPage } from '@/components/storva/legal-page';
import landingCss from '../landing.css?url';
import { pageHead } from '@/lib/storva';

export const Route = createFileRoute('/refund')({
  head: () => ({
    ...pageHead('Refund Policy', 'Refund rules for STORVA subscriptions and merchant storefront orders.'),
    links: [{ rel: 'stylesheet', href: landingCss }],
  }),
  component: Page,
});

const sections: [string, string][] = [
  ['1. STORVA Subscription Refunds', 'Subscription fees paid via Razorpay are generally non-refundable once the billing period has started, except in cases of duplicate charges or verified billing errors.'],
  ['2. Storefront Order Refunds', 'For orders placed on a merchant’s store, refunds are governed by that merchant’s policy. Approved refunds for online payments are processed back to the original payment method via Razorpay.'],
  ['3. Processing Timeline', 'Once a refund is initiated, it typically takes 5–7 business days to appear in the customer’s bank account or original payment method, depending on the bank or card issuer.'],
  ['4. Contact for Refund Issues', 'Please include your order number or Razorpay payment ID when raising a refund enquiry so the issue can be traced promptly.'],
];

function Page() {
  return (
    <LegalPage
      eyebrow="LEGAL"
      title="Refund Policy"
      intro="Clear refund terms for STORVA subscriptions and storefront orders."
      sections={sections}
    />
  );
}
