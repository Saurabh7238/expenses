import { model, models, Schema } from "mongoose";

const contactSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 200 },
    normalizedName: { type: String, required: true, trim: true, maxlength: 200, index: true },
    mobileNumber: { type: String, trim: true, maxlength: 30, default: "" },
    normalizedMobile: { type: String, trim: true, maxlength: 30, default: "", index: true },
    email: { type: String, trim: true, lowercase: true, maxlength: 320, default: "" },
    notes: { type: String, trim: true, maxlength: 2000, default: "" },
    deletedAt: { type: Date, default: null, index: true },
  },
  { timestamps: true, versionKey: false },
);

contactSchema.index({ userId: 1, normalizedName: 1 });
contactSchema.index({ userId: 1, normalizedMobile: 1 });

export const Contact = models.Contact ?? model("Contact", contactSchema);
