import { z } from "zod";

const sourceId = z.string().regex(/^[a-f\d]{24}$/i);
const amount = z.string()
  .regex(/^\d+(?:\.\d{1,2})?$/)
  .refine((value) => Number(value) > 0 && Number(value) <= 1_000_000_000_000);
const dateTime = z.string().datetime().refine((value) => Number.isFinite(Date.parse(value)));

export const backupSchema = z.object({
  schemaVersion: z.literal(1),
  exportedAt: dateTime,
  transactions: z.array(z.object({
    sourceId,
    contactSourceId: sourceId.nullable().optional(),
    personName: z.string().max(200),
    mobileNumber: z.string().max(30),
    email: z.union([z.email(), z.literal("")]),
    amount,
    transactionType: z.enum(["income", "expense", "transfer"]),
    categoryName: z.string().min(1).max(100),
    paymentMethod: z.enum(["upi", "bank_transfer", "cash", "card", "other"]),
    status: z.enum(["success", "pending", "failed", "refunded"]),
    transactionDate: dateTime,
    transactionTime: z.string().max(10),
    referenceNumber: z.string().max(200),
    paymentApplication: z.string().max(100),
    bankName: z.string().max(100),
    description: z.string().max(2000),
  }).strict()).max(5000),
  contacts: z.array(z.object({
    sourceId,
    name: z.string().min(1).max(200),
    mobileNumber: z.string().max(30),
    email: z.union([z.email(), z.literal("")]),
    notes: z.string().max(2000),
  }).strict()).max(2000),
  categories: z.array(z.object({
    sourceId,
    name: z.string().min(1).max(100),
    type: z.enum(["income", "expense", "transfer", "other"]),
    icon: z.string().max(50),
    color: z.string().max(20),
  }).strict()).max(2000),
  budgets: z.array(z.object({
    categoryName: z.string().min(1).max(100),
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    amount,
  }).strict()).max(5000),
  recurringTransactions: z.array(z.object({
    sourceId,
    personName: z.string().max(200),
    amount,
    transactionType: z.enum(["income", "expense", "transfer"]),
    categoryName: z.string().min(1).max(100),
    paymentMethod: z.enum(["upi", "bank_transfer", "cash", "card", "other"]),
    paymentApplication: z.string().max(100),
    description: z.string().max(2000),
    frequency: z.enum(["weekly", "monthly", "yearly"]),
    nextRunDate: dateTime,
    scheduleDay: z.number().int().min(1).max(31),
    isActive: z.boolean(),
  }).strict()).max(1000),
}).strict();

export type BackupData = z.infer<typeof backupSchema>;
