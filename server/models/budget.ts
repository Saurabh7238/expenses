import { model, models, Schema } from "mongoose";

const budgetSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    categoryId: { type: Schema.Types.ObjectId, ref: "Category", required: true },
    categoryName: { type: String, required: true, trim: true, maxlength: 100 },
    month: { type: String, required: true, match: /^\d{4}-(0[1-9]|1[0-2])$/ },
    amount: { type: Schema.Types.Decimal128, required: true },
  },
  { timestamps: true, versionKey: false },
);

budgetSchema.index({ userId: 1, categoryId: 1, month: 1 }, { unique: true });

export const Budget = models.Budget ?? model("Budget", budgetSchema);
