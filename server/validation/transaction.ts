import { z } from "zod";

const receiptSchema = z.object({
  storageKey: z.string().regex(/^[a-f\d]{24}$/i),
});

export const transactionSchema = z.object({
  contactId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  personName: z.string().trim().max(200).optional().default(""),
  mobileNumber: z.string().trim().max(30).optional().default(""),
  email: z.union([z.email(), z.literal("")]).optional().default(""),
  amount: z.string().regex(/^\d+(?:\.\d{1,2})?$/).refine((value) => Number(value) > 0),
  transactionType: z.enum(["income", "expense", "transfer"]).default("transfer"),
  categoryName: z.string().trim().min(1).max(100).default("Other"),
  paymentMethod: z.enum(["upi", "bank_transfer", "cash", "card", "other"]),
  status: z.enum(["success", "pending", "failed", "refunded"]).default("success"),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  transactionTime: z.union([z.literal(""), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)]).optional().default(""),
  referenceNumber: z.string().trim().max(200).optional().default(""),
  paymentApplication: z.string().trim().max(100).optional().default(""),
  bankName: z.string().trim().max(100).optional().default(""),
  description: z.string().trim().max(2000).optional().default(""),
  idempotencyKey: z.string().trim().min(8).max(200).optional(),
  confirmDuplicate: z.boolean().optional().default(false),
  receipts: z.array(receiptSchema).max(3).optional().default([]),
});

export const transactionUpdateSchema = transactionSchema.omit({
  contactId: true,
  idempotencyKey: true,
  confirmDuplicate: true,
  receipts: true,
});

export const transactionImportRowSchema = transactionSchema.omit({
  contactId: true,
  idempotencyKey: true,
  confirmDuplicate: true,
  receipts: true,
}).strict();
