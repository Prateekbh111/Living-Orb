import { NextRequest, NextResponse } from "next/server";
import { AccessToken } from "livekit-server-sdk";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  const wsUrl = process.env.LIVEKIT_URL;
  if (!apiKey || !apiSecret || !wsUrl) {
    return NextResponse.json(
      { error: "LIVEKIT_URL/API_KEY/API_SECRET not configured" },
      { status: 500 },
    );
  }

  const { searchParams } = new URL(req.url);
  const room = searchParams.get("room") ?? "jarvis-hud";
  const identity = searchParams.get("identity") ?? `hud-${Math.random().toString(36).slice(2, 8)}`;

  const at = new AccessToken(apiKey, apiSecret, { identity, ttl: "1h" });
  at.addGrant({
    room,
    roomJoin: true,
    canPublish: true,
    canPublishData: true,
    canSubscribe: true,
  });
  const token = await at.toJwt();
  return NextResponse.json({ token, url: wsUrl, room, identity });
}
