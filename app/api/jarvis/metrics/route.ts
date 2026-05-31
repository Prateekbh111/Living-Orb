import { NextResponse } from "next/server";
import { getMongoClient } from "@/lib/jarvis/mongoClient";
import { extractFrame, type CachedDoc } from "@/lib/jarvis/kpiExtractors";
import type { MetricsResponse } from "@/lib/jarvis/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NEEDED_SLUGS = [
  "engagement-dau-wau-mau",
  "retention-wow-app-open",
  "green-share-weekly",
  "top-metrics-inr",
  "engagement-streaks-gt6",
];

export async function GET(): Promise<NextResponse> {
  if (!process.env.MONGO_URI) {
    return NextResponse.json(
      { error: "mongo_not_configured" },
      { status: 503 },
    );
  }

  try {
    const client = await getMongoClient();
    const db = client.db(process.env.JARVIS_ORG_DB || "speakx");
    const coll = db.collection("investor_dashboard_cached_queries");
    const rawDocs = await coll
      .find({ slug: { $in: NEEDED_SLUGS } })
      .toArray();

    const docs: CachedDoc[] = rawDocs.map((d) => ({
      slug: String(d.slug),
      rows: Array.isArray(d.rows) ? (d.rows as Record<string, unknown>[]) : [],
    }));

    const frame = extractFrame(docs);
    const newestFetched = rawDocs
      .map((d) => (d.fetched_at instanceof Date ? d.fetched_at.toISOString() : String(d.fetched_at ?? "")))
      .filter(Boolean)
      .sort()
      .pop() || new Date().toISOString();

    const body: MetricsResponse = {
      frame,
      fetched_at: newestFetched,
      stale: false,
      source: "investor_dashboard",
      errors: NEEDED_SLUGS.filter((s) => !docs.find((d) => d.slug === s)).map(
        (s) => `slug_missing:${s}`,
      ),
    };
    return NextResponse.json(body);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
