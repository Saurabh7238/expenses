import { NextResponse } from "next/server";

export async function POST(request: Request) {
  return NextResponse.redirect(new URL("/scan?shareError=unavailable", request.url), 303);
}
