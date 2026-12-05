import { auth } from "@/auth";

export default auth((request) => {
  const isProtected =
    request.nextUrl.pathname.startsWith("/dashboard") ||
    request.nextUrl.pathname.startsWith("/scan") ||
    request.nextUrl.pathname.startsWith("/transactions") ||
    request.nextUrl.pathname.startsWith("/contacts") ||
    request.nextUrl.pathname.startsWith("/categories") ||
    request.nextUrl.pathname.startsWith("/budgets") ||
    request.nextUrl.pathname.startsWith("/recurring") ||
    request.nextUrl.pathname.startsWith("/reports") ||
    request.nextUrl.pathname.startsWith("/settings");

  if (isProtected && !request.auth) {
    const login = new URL("/login", request.nextUrl.origin);
    login.searchParams.set("callbackUrl", request.nextUrl.pathname);
    return Response.redirect(login);
  }
});

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/scan/:path*",
    "/transactions/:path*",
    "/contacts/:path*",
    "/categories/:path*",
    "/budgets/:path*",
    "/recurring/:path*",
    "/reports/:path*",
    "/settings/:path*",
  ],
};
