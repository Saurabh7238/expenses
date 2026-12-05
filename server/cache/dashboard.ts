import { revalidateTag } from "next/cache";

export function dashboardCacheTag(userId: string) {
  return `dashboard:${userId}`;
}

export function invalidateDashboardCache(userId: string) {
  revalidateTag(dashboardCacheTag(userId), { expire: 0 });
}
