import { describe, it, expect, vi, beforeEach } from "vitest";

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
    process.env.JARVIS_ORG_DB = "speakx-zivon";
    fakeFind.mockReset();
    fakeDb.collection.mockClear();
    vi.resetModules();
  });

  it("returns a populated frame from real-shaped docs", async () => {
    fakeFind.mockReturnValue({
      toArray: async () => [
        {
          _id: 1809,
          fetched_at: new Date("2026-05-15T04:11:48.000Z"),
          payload_json: [
            {
              Month: "2026-05",
              "App Open MAU": 30000,
              "DAU/MAU": 9.2,
              "WAU/MAU": 40.8,
              "Time Spent/DAU": 16.5,
              "Paid Users": 80324,
            },
          ],
        },
        {
          _id: 1800,
          fetched_at: new Date("2026-05-15T04:10:28.000Z"),
          payload_json: [{ week_: "2025-08-11", w1_users: 60.66 }],
        },
      ],
    });

    const { GET } = await import("./route");
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.frame.mau).toBe(30000);
    expect(body.frame.dau_mau).toBe(9.2);
    expect(body.frame.wau_mau).toBe(40.8);
    expect(body.frame.paid_users).toBe(80324);
    expect(body.frame.time_spent_per_dau).toBe(16.5);
    expect(body.frame.w1_retention).toBe(60.66);
    expect(body.source).toBe("investor_dashboard");
    expect(body.errors).toEqual([]);
  });

  it("returns 503 when MONGO_URI is missing", async () => {
    delete process.env.MONGO_URI;
    const { GET } = await import("./route");
    const res = await GET();
    expect(res.status).toBe(503);
  });

  it("lists missing query ids in errors when docs absent", async () => {
    fakeFind.mockReturnValue({ toArray: async () => [] });
    const { GET } = await import("./route");
    const res = await GET();
    const body = await res.json();
    expect(body.frame.mau).toBeNull();
    expect(body.errors).toEqual(["query_missing:1809", "query_missing:1800"]);
  });
});
