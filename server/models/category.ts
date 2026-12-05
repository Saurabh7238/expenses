import { model, models, Schema } from "mongoose";

const categorySchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    normalizedName: { type: String, required: true, trim: true, maxlength: 100 },
    type: { type: String, enum: ["income", "expense", "transfer", "other"], default: "other" },
    icon: { type: String, trim: true, maxlength: 50, default: "tag" },
    color: { type: String, trim: true, maxlength: 20, default: "#64748b" },
    isSystem: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null, index: true },
  },
  { timestamps: true, versionKey: false },
);

categorySchema.index({ userId: 1, normalizedName: 1 }, { unique: true });

export const Category = models.Category ?? model("Category", categorySchema);
