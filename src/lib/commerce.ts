import { z } from "zod";

export const productSchema = z.object({
  name: z.string().trim().min(1).max(200),
  price: z.coerce.number().finite().min(0).max(9999999999),
  stock: z.coerce.number().int().min(0).max(2147483647),
  category: z.enum(["Textiles", "Brassware", "Woodwork", "Home scent", "Pottery"]),
  gst: z.enum(["0", "5", "12", "18", "28"]),
});

export const orderSchema = z.object({
  customer: z.string().trim().min(1).max(200),
  amount: z.coerce.number().finite().positive().max(9999999999),
  payment: z.enum(["UPI", "COD", "Razorpay"]),
  phone: z.string().trim().max(50).default(""),
  address: z.string().trim().max(500).default(""),
  city: z.string().trim().max(200).default(""),
});

export const statusSchema = z.enum(["Pending", "Paid", "Shipped", "Delivered", "Cancelled"]);

export type Product = z.infer<typeof productSchema> & {
  id: string;
  active: boolean;
  tone: string;
};

export type Order = {
  id: string;
  number: string;
  customer: string;
  phone: string;
  address: string;
  city: string;
  items: { name: string; qty: number; price: number }[];
  payment: "UPI" | "COD" | "Razorpay";
  status: z.infer<typeof statusSchema>;
  date: string;
  awb: string | null;
};
