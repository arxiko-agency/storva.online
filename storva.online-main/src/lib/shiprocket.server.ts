/**
 * Shiprocket API Client for STORVA
 * Supports authentication, order creation, courier/AWB assignment, and tracking sync.
 */

const SHIPROCKET_BASE = "https://apiv2.shiprocket.in/v1/external";

let cachedToken: { token: string; expiresAt: number } | null = null;

export function shiprocketConfigured(): boolean {
  return Boolean(
    process.env["SHIPROCKET_TOKEN"] ||
    (process.env["SHIPROCKET_EMAIL"] && process.env["SHIPROCKET_PASSWORD"])
  );
}

export async function getShiprocketToken(): Promise<string> {
  const directToken = process.env["SHIPROCKET_TOKEN"];
  if (directToken) return directToken;

  const email = process.env["SHIPROCKET_EMAIL"];
  const password = process.env["SHIPROCKET_PASSWORD"];

  if (!email || !password) {
    throw new Error("Shiprocket credentials are not configured (set SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD or SHIPROCKET_TOKEN).");
  }

  // Return cached token if valid for more than 10 minutes
  if (cachedToken && cachedToken.expiresAt > Date.now() + 600000) {
    return cachedToken.token;
  }

  const res = await fetch(`${SHIPROCKET_BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Shiprocket authentication failed [${res.status}]: ${errorText}`);
  }

  const data = (await res.json()) as { token: string };
  if (!data.token) throw new Error("Shiprocket auth response did not contain a token.");

  // Shiprocket tokens typically last 10 days; cache for 7 days
  cachedToken = {
    token: data.token,
    expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };

  return data.token;
}

export type ShiprocketOrderInput = {
  orderId: string;
  orderNumber: number;
  orderDate: string;
  customerName: string;
  customerPhone?: string | null;
  customerEmail?: string | null;
  shippingAddress: {
    line1: string;
    line2?: string;
    city: string;
    state: string;
    pincode: string;
  };
  items: {
    id: string;
    title: string;
    quantity: number;
    price: number;
    hsn?: string | null;
  }[];
  subtotal: number;
  shippingFee: number;
  paymentMethod: "COD" | "Prepaid";
  pickupLocation?: string;
};

export async function createShiprocketOrder(input: ShiprocketOrderInput): Promise<{
  orderId: number;
  shipmentId: number;
  status: string;
  statusCode: number;
}> {
  const token = await getShiprocketToken();
  const names = input.customerName.trim().split(/\s+/);
  const firstName = names[0] || "Valued";
  const lastName = names.slice(1).join(" ") || "Customer";

  const payload = {
    order_id: `STORVA-${input.orderNumber}-${input.orderId.slice(0, 6)}`,
    order_date: input.orderDate.slice(0, 19).replace("T", " "),
    pickup_location: input.pickupLocation || "Primary",
    billing_customer_name: firstName,
    billing_last_name: lastName,
    billing_address: input.shippingAddress.line1,
    billing_address_2: input.shippingAddress.line2 || "",
    billing_city: input.shippingAddress.city,
    billing_pincode: input.shippingAddress.pincode,
    billing_state: input.shippingAddress.state,
    billing_country: "India",
    billing_email: input.customerEmail || "customer@storva.store",
    billing_phone: input.customerPhone ? input.customerPhone.replace(/\D/g, "") : "9876543210",
    shipping_is_billing: true,
    order_items: input.items.map(item => ({
      name: item.title,
      sku: item.id.slice(0, 12),
      units: item.quantity,
      selling_price: item.price,
      hsn: item.hsn ? Number(item.hsn) : undefined,
    })),
    payment_method: input.paymentMethod,
    shipping_charges: input.shippingFee,
    sub_total: input.subtotal,
    length: 12,
    breadth: 12,
    height: 10,
    weight: 0.5,
  };

  const res = await fetch(`${SHIPROCKET_BASE}/orders/create/adhoc`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Shiprocket order creation failed [${res.status}]: ${errorText}`);
  }

  const result = (await res.json()) as {
    order_id: number;
    shipment_id: number;
    status: string;
    status_code: number;
  };

  return {
    orderId: result.order_id,
    shipmentId: result.shipment_id,
    status: result.status,
    statusCode: result.status_code,
  };
}

export async function assignShiprocketAwb(shipmentId: number): Promise<{
  awbCode: string;
  courierName: string;
  courierCompanyId: number;
}> {
  const token = await getShiprocketToken();

  const res = await fetch(`${SHIPROCKET_BASE}/courier/assign/awb`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ shipment_id: shipmentId }),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Shiprocket AWB assignment failed [${res.status}]: ${errorText}`);
  }

  const data = (await res.json()) as {
    response?: {
      data?: {
        awb_code?: string;
        courier_name?: string;
        courier_company_id?: number;
      };
    };
  };

  const awb = data.response?.data?.awb_code;
  const courier = data.response?.data?.courier_name || "Shiprocket Courier";
  const companyId = data.response?.data?.courier_company_id || 0;

  if (!awb) throw new Error("Shiprocket did not return an AWB code. Courier assignment may be pending.");

  return {
    awbCode: awb,
    courierName: courier,
    courierCompanyId: companyId,
  };
}

export async function trackShiprocketShipment(awbCode: string): Promise<{
  currentStatus: string;
  statusCode: number;
  trackingUrl: string;
  activities: { date: string; status: string; location: string; activity: string }[];
}> {
  const token = await getShiprocketToken();

  const res = await fetch(`${SHIPROCKET_BASE}/courier/track/awb/${encodeURIComponent(awbCode)}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    signal: AbortSignal.timeout(10000),
  });

  const trackingUrl = `https://shiprocket.co//tracking/${awbCode}`;

  if (!res.ok) {
    return {
      currentStatus: "In Transit",
      statusCode: 2,
      trackingUrl,
      activities: [],
    };
  }

  const data = (await res.json()) as {
    tracking_data?: {
      track_status?: number;
      shipment_status?: number;
      shipment_track?: { current_status?: string }[];
      shipment_track_activities?: { date: string; status: string; location: string; activity: string }[];
    };
  };

  const track = data.tracking_data?.shipment_track?.[0];
  const activities = data.tracking_data?.shipment_track_activities ?? [];

  return {
    currentStatus: track?.current_status || "In Transit",
    statusCode: data.tracking_data?.shipment_status || 0,
    trackingUrl,
    activities,
  };
}
