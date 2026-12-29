import { createFileRoute } from '@tanstack/react-router';
import { LegalPage } from '@/components/storva/legal-page';
import landingCss from '../landing.css?url';
import { pageHead } from '@/lib/storva';

export const Route = createFileRoute('/cancellation')({
  head: () => ({
    ...pageHead('Cancellation Policy', 'How to cancel a STORVA subscription or a storefront order.'),
    links: [{ rel: 'stylesheet', href: landingCss }],
  }),
  component: Page,
});

const sections: [string, string][] = [
  ['1. Subscription Cancellation', 'You may cancel your STORVA subscription at any time from the Billing page. Your paid features remain active until the end of your current billing period, after which your store moves to the free plan.'],
  ['2. Storefront Order Cancellation', 'Shoppers can cancel an order before it is shipped, subject to the merchant’s confirmation. Once an order is shipped or delivered, cancellations are handled as returns or refunds according to the merchant’s policy.'],
  ['3. Late Payments on Cancelled Orders', 'If an online payment is captured after an order has already been cancelled, STORVA automatically initiates a refund attempt through Razorpay for the captured amount.'],
  ['4. Data After Cancellation', 'Cancelling a paid plan does not immediately delete your store data. You may export your orders and customer records at any time while your account remains active.'],
];

function Page() {
  return (
    <LegalPage
      eyebrow="LEGAL"
      title="Cancellation Policy"
      intro="How subscription and order cancellations work on STORVA."
      sections={sections}
    />
  );
}
