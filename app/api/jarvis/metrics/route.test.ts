import { describe, it, expect, vi, beforeEach } from "vitest";
import type { CachedDoc } from "@/lib/jarvis/kpiExtractors";

const fakeFind = vi.fn();
const fakeCollection = { find: fakeFind };
const fakeDb = { collection: vi.fn(() => fakeCollection) };
const fakeClient = { db: vi.fn(() => fakeDb) };

vi.mock("@/lib/jarvis/mongoClient", () => ({
  getMongoClient: vi.fn(async () => fakeClient),
}));

describe("GET /api/jarvis/metrics", () => {
  beforeEach(() => {
    process.env.MONGO_URI = "mongodb://stub";
    process.env.JARVIS_ORG_DB = "speakx";
    fakeFind.mockReset();
    fakeDb.collection.mockClear();
    vi.resetModules();
  });

  it("returns a populated frame", async () => {
    const docs: CachedDoc[] = [
      { slug: "engagement-dau-wau-mau", rows: [{ mau: 1000, dau: 250 }] },
      { slug: "top-metrics-inr",        rows: [{ revenue_inr: 4200000 }] },
    ];
    fakeFind.mockReturnValue({ toArray: async () => docs });

    const { GET } = await import("./route");
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.frame.mau).toBe(1000);
    expect(body.frame.dau).toBe(250);
    expect(body.frame.revenue).toBe(4200000);
    expect(body.source).toBe("investor_dashboard");
  });

  it("returns 503 when MONGO_URI is missing", async () => {
    delete process.env.MONGO_URI;
    const { GET } = await import("./route");
    const res = await GET();
    expect(res.status).toBe(503);
  });
});
