// app/api/jarvis/metrics/route.ts
// Reads SpeakX Investor Dashboard cached Redash results and surfaces them
// as a TelemetryFrame for /jarvis. Cached docs live in
// db("speakx-zivon").collection("investor_dashboard_cached_queries"),
// keyed by _id = Redash query_id, with rows in `payload_json`.

import { NextResponse } from "next/server";
import { getMongoClient } from "@/lib/jarvis/mongoClient";
import {
  extractFrame,
  NEEDED_QUERY_IDS,
  type CachedDoc,
  type Row,
} from "@/lib/jarvis/kpiExtractors";
import type { MetricsResponse } from "@/lib/jarvis/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  if (!process.env.MONGO_URI) {
    return NextResponse.json(
      { error: "mongo_not_configured" },
      { status: 503 },
    );
  }

  try {
    const client = await getMongoClient();
    const db = client.db(process.env.JARVIS_ORG_DB || "speakx-zivon");
    const coll = db.collection("investor_dashboard_cached_queries");
    const rawDocs = await coll
      .find({ _id: { $in: NEEDED_QUERY_IDS } } as unknown as Record<string, unknown>)
      .toArray();

    const docs: CachedDoc[] = rawDocs.map((d) => ({
      queryId: Number(d._id),
      rows: Array.isArray(d.payload_json) ? (d.payload_json as Row[]) : [],
    }));

    const frame = extractFrame(docs);
    const newestFetched =
      rawDocs
        .map((d) =>
          d.fetched_at instanceof Date
            ? d.fetched_at.toISOString()
            : String(d.fetched_at ?? ""),
        )
        .filter(Boolean)
        .sort()
        .pop() || new Date().toISOString();

    const body: MetricsResponse = {
      frame,
      fetched_at: newestFetched,
      stale: false,
      source: "investor_dashboard",
      errors: NEEDED_QUERY_IDS
        .filter((id) => !docs.find((d) => d.queryId === id))
        .map((id) => `query_missing:${id}`),
    };
    return NextResponse.json(body);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
