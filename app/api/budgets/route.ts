import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { connectDatabase } from "@/server/db/mongodb";
import { Budget } from "@/server/models/budget";
import { Category } from "@/server/models/category";
import { Transaction } from "@/server/models/transaction";
import { invalidateDashboardCache } from "@/server/cache/dashboard";
import { requireUserId } from "@/server/security/session";

const amountSchema = z.string().regex(/^\d+(?:\.\d{1,2})?$/).refine((value) => Number(value) > 0 && Number(value) <= 1_000_000_000_000);
const budgetSchema = z.object({
  categoryId: z.string().regex(/^[a-f\d]{24}$/i),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  amount: amountSchema,
});
const budgetUpdateSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i),
  amount: amountSchema,
});

export async function GET(request: Request) {
  try {
    const userId = await requireUserId();
    const requestedMonth = new URL(request.url).searchParams.get("month");
    const month = requestedMonth ?? new Date().toISOString().slice(0, 7);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      return NextResponse.json({ error: "Select a valid budget month." }, { status: 400 });
    }

    await connectDatabase();
    const start = new Date(`${month}-01T00:00:00.000Z`);
    const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
    const userObjectId = new mongoose.Types.ObjectId(userId);
    const [categories, budgets, expenseTotals] = await Promise.all([
      Category.find({
        userId: userObjectId,
        deletedAt: null,
        type: { $in: ["expense", "other"] },
      }).sort({ name: 1 }).select("name type color").lean(),
      Budget.find({ userId: userObjectId, month }).sort({ categoryName: 1 }).lean(),
      Transaction.aggregate([
        {
          $match: {
            userId: userObjectId,
            deletedAt: null,
            status: "success",
            transactionType: "expense",
            transactionDate: { $gte: start, $lt: end },
          },
        },
        {
          $group: {
            _id: { $toLower: { $trim: { input: "$categoryName" } } },
            amount: { $sum: "$amount" },
          },
        },
      ]),
    ]);

    const spentByCategory = new Map(
      expenseTotals.map((item) => [item._id, item.amount.toString()]),
    );
    return NextResponse.json({
      month,
      categories,
      budgets: budgets.map((budget) => ({
        id: budget._id.toString(),
        categoryId: budget.categoryId.toString(),
        categoryName: budget.categoryName,
        amount: budget.amount.toString(),
        spent: spentByCategory.get(budget.categoryName.toLowerCase()) ?? "0",
      })),
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not load budgets." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const userId = await requireUserId();
    const parsed = budgetSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Enter a valid category, month, and positive budget amount." }, { status: 400 });
    }

    await connectDatabase();
    const userObjectId = new mongoose.Types.ObjectId(userId);
    const category = await Category.findOne({
      _id: parsed.data.categoryId,
      userId: userObjectId,
      deletedAt: null,
      type: { $in: ["expense", "other"] },
    }).select("name");
    if (!category) {
      return NextResponse.json({ error: "Choose an expense category belonging to your account." }, { status: 400 });
    }

    const budget = await Budget.findOneAndUpdate(
      { userId: userObjectId, categoryId: category._id, month: parsed.data.month },
      {
        userId: userObjectId,
        categoryId: category._id,
        categoryName: category.name,
        month: parsed.data.month,
        amount: mongoose.Types.Decimal128.fromString(parsed.data.amount),
      },
      { new: true, upsert: true, runValidators: true },
    );
    invalidateDashboardCache(userId);
    return NextResponse.json({ budget }, { status: 200 });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not save budget." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const userId = await requireUserId();
    const parsed = budgetUpdateSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Enter a valid budget and positive amount." }, { status: 400 });
    }

    await connectDatabase();
    const budget = await Budget.findOneAndUpdate(
      { _id: new mongoose.Types.ObjectId(parsed.data.id), userId: new mongoose.Types.ObjectId(userId) },
      { amount: mongoose.Types.Decimal128.fromString(parsed.data.amount) },
      { new: true, runValidators: true },
    );
    if (!budget) {
      return NextResponse.json({ error: "Budget not found." }, { status: 404 });
    }
    invalidateDashboardCache(userId);
    return NextResponse.json({ budget });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not update budget." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const userId = await requireUserId();
    const id = new URL(request.url).searchParams.get("id");
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Select a valid budget to delete." }, { status: 400 });
    }

    await connectDatabase();
    const result = await Budget.deleteOne({
      _id: new mongoose.Types.ObjectId(id),
      userId: new mongoose.Types.ObjectId(userId),
    });
    if (result.deletedCount === 0) {
      return NextResponse.json({ error: "Budget not found." }, { status: 404 });
    }
    invalidateDashboardCache(userId);
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not delete budget." }, { status: 500 });
  }
}
