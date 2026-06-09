import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const apiKey = process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "GOOGLE_API_KEY missing" }, { status: 500 });
  }

  const ai = new GoogleGenAI({ apiKey, apiVersion: "v1alpha" });

  const expireTime = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const newSessionExpireTime = new Date(Date.now() + 2 * 60 * 1000).toISOString();

  const token = await ai.authTokens.create({
    config: {
      uses: 5,
      expireTime,
      newSessionExpireTime,
    },
  });

  return NextResponse.json({ token: token.name });
}
