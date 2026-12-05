import { model, models, Schema } from "mongoose";

const recurringTransactionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    personName: { type: String, trim: true, maxlength: 200, default: "" },
    amount: { type: Schema.Types.Decimal128, required: true },
    transactionType: { type: String, enum: ["income", "expense", "transfer"], required: true },
    categoryName: { type: String, trim: true, maxlength: 100, default: "Other" },
    paymentMethod: { type: String, enum: ["upi", "bank_transfer", "cash", "card", "other"], required: true },
    paymentApplication: { type: String, trim: true, maxlength: 100, default: "" },
    description: { type: String, trim: true, maxlength: 2000, default: "" },
    frequency: { type: String, enum: ["weekly", "monthly", "yearly"], required: true },
    nextRunDate: { type: Date, required: true },
    scheduleDay: { type: Number, min: 1, max: 31, required: true },
    backupSourceId: { type: String, trim: true, match: /^[a-f\d]{24}$/i, default: null },
    isActive: { type: Boolean, default: true },
    deletedAt: { type: Date, default: null, index: true },
  },
  { timestamps: true, versionKey: false },
);

recurringTransactionSchema.index({ userId: 1, isActive: 1, nextRunDate: 1 });
recurringTransactionSchema.index(
  { userId: 1, backupSourceId: 1 },
  { unique: true, partialFilterExpression: { backupSourceId: { $type: "string" } } },
);

export const RecurringTransaction = models.RecurringTransaction ??
  model("RecurringTransaction", recurringTransactionSchema);
