// നിങ്ങളുടെ backend-ന് അനുസരിച്ച് ഈ ഫയൽ മാത്രം മാറ്റുക.  (Edit this file to match your backend.)
window.GS_CONFIG = {
  // Admin orders API. Leave empty until you have one: the graph will say "Not connected".
  // The graph calls:  GET <apiUrl>?from=YYYY-MM-DD&to=YYYY-MM-DD&page=1
  apiUrl: '',

  // Extra request options. Login cookies are sent to the same site by default.
  requestOptions: { credentials: 'same-origin', headers: { Accept: 'application/json' } },

  timeZone: 'Asia/Kolkata',
  currency: 'INR',
  locale: 'en-IN',

  // "calendar" = January–December of the current year.  "rolling" = last 12 months.
  yearMode: 'calendar',

  // Names of the fields in each order returned by your API.
  fields: {
    id: 'id',
    createdAt: 'createdAt',          // ISO date with time zone, e.g. 2026-03-05T10:30:00+05:30
    updatedAt: 'updatedAt',          // optional
    total: 'total',
    refundedAmount: 'refundedAmount', // optional, same unit as total
    status: 'status',
    paymentStatus: 'paymentStatus'
  },

  // 1 if amounts are in rupees, 100 if your API sends paise.
  amountDivisor: 1,

  // SALES RULES: check these against your store's accounting rules.
  rules: {
    // Orders with these order statuses are never counted.
    excludedStatuses: ['cancelled', 'canceled', 'failed', 'refunded'],
    // An order is counted only if its payment status is in this list.
    countedPaymentStatuses: ['paid', 'captured', 'partially_refunded'],
    // Set to null above to ignore payment status completely.
    // Subtract partial refunds from revenue.
    subtractRefunds: true
  }
};
