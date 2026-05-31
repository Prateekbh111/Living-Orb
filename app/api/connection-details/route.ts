import { NextResponse } from "next/server";
import { AccessToken } from "livekit-server-sdk";

export const revalidate = 0;

export async function GET() {
  const url = process.env.LIVEKIT_URL;
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  if (!url || !apiKey || !apiSecret) {
    return NextResponse.json(
      { error: "LIVEKIT_URL / LIVEKIT_API_KEY / LIVEKIT_API_SECRET missing" },
      { status: 500 },
    );
  }

  const identity = `user-${Math.random().toString(36).slice(2, 10)}`;
  const room = `zivon-${Math.random().toString(36).slice(2, 10)}`;

  const at = new AccessToken(apiKey, apiSecret, {
    identity,
    ttl: 60 * 15,
  });
  at.addGrant({
    room,
    roomJoin: true,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });

  return NextResponse.json({
    serverUrl: url,
    roomName: room,
    participantToken: await at.toJwt(),
    participantName: identity,
  });
}
