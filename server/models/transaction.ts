import { InferSchemaType, model, models, Schema } from "mongoose";

const receiptSchema = new Schema(
  {
    provider: { type: String, enum: ["gridfs", "cloudinary", "local", "s3"], default: "gridfs" },
    url: { type: String, required: true },
    storageKey: { type: String, required: true },
    mimeType: { type: String, required: true },
    fileSize: { type: Number, required: true, min: 1 },
  },
  { _id: false },
);

const transactionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    contactId: { type: Schema.Types.ObjectId, ref: "Contact", default: null, index: true },
    categoryId: { type: Schema.Types.ObjectId, ref: "Category", default: null, index: true },
    personName: { type: String, trim: true, maxlength: 200, default: "" },
    mobileNumber: { type: String, trim: true, maxlength: 30, default: "" },
    email: { type: String, trim: true, lowercase: true, maxlength: 320, default: "" },
    amount: { type: Schema.Types.Decimal128, required: true },
    transactionType: {
      type: String,
      enum: ["income", "expense", "transfer"],
      required: true,
    },
    categoryName: { type: String, trim: true, maxlength: 100, default: "Other" },
    paymentMethod: {
      type: String,
      enum: ["upi", "bank_transfer", "cash", "card", "other"],
      required: true,
    },
    status: {
      type: String,
      enum: ["success", "pending", "failed", "refunded"],
      required: true,
      default: "pending",
    },
    transactionDate: { type: Date, required: true, index: true },
    transactionTime: { type: String, trim: true, maxlength: 10, default: "" },
    referenceNumber: { type: String, trim: true, maxlength: 200, default: "" },
    paymentApplication: { type: String, trim: true, maxlength: 100, default: "" },
    bankName: { type: String, trim: true, maxlength: 100, default: "" },
    description: { type: String, trim: true, maxlength: 2000, default: "" },
    receipts: { type: [receiptSchema], default: [] },
    idempotencyKey: { type: String, trim: true, maxlength: 200, default: null },
    importBatchId: { type: String, trim: true, maxlength: 24, default: null },
    deletedAt: { type: Date, default: null, index: true },
  },
  { timestamps: true, versionKey: false },
);

transactionSchema.index({ userId: 1, transactionDate: -1 });
transactionSchema.index({ userId: 1, contactId: 1, transactionDate: -1 });
transactionSchema.index({ userId: 1, categoryId: 1, transactionDate: -1 });
transactionSchema.index({ userId: 1, status: 1 });
transactionSchema.index({ userId: 1, referenceNumber: 1 });
transactionSchema.index({ userId: 1, importBatchId: 1 });
transactionSchema.index(
  { userId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } },
);

export type TransactionDocument = InferSchemaType<typeof transactionSchema>;
export const Transaction = models.Transaction ?? model("Transaction", transactionSchema);
