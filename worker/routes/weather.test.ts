import { describe, expect, it } from "vitest";
import { createApp } from "../index";

describe("weather routes", () => {
  it("returns 400 on invalid coordinates", async () => {
    const app = createApp();
    const res = await app.request("/api/forecast?lat=999&lon=21");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_coordinates" });
  });

  it("returns empty results for short geocode query", async () => {
    const app = createApp();
    const res = await app.request("/api/geocode?q=a");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ results: [] });
  });

  it("maps geocode results from upstream", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          results: [
            {
              id: 756135,
              name: "Варшава",
              latitude: 52.22977,
              longitude: 21.01178,
              country: "Польша",
              country_code: "PL",
              admin1: "Мазовецкое воеводство",
              timezone: "Europe/Warsaw",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    const app = createApp({ weather: { fetchImpl: mockFetch } });
    const res = await app.request("/api/geocode?q=Warsaw&lang=ru");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { results: Array<{ id: string; name: string }> };
    expect(body.results).toHaveLength(1);
    expect(body.results[0]?.id).toBe("om:756135");
    expect(body.results[0]?.name).toBe("Варшава");
  });

  it("maps reverse geocode result", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          latitude: 52.23,
          longitude: 21.01,
          city: "Warsaw",
          principalSubdivision: "Masovian Voivodeship",
          countryName: "Poland",
          countryCode: "PL",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    const app = createApp({ weather: { fetchImpl: mockFetch } });
    const res = await app.request("/api/reverse-geocode?lat=52.23&lon=21.01&lang=en");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { result: { name: string; countryCode: string } | null };
    expect(body.result?.name).toBe("Warsaw");
    expect(body.result?.countryCode).toBe("PL");
  });

  it("returns 502 when forecast upstream fails", async () => {
    const mockFetch: typeof fetch = async () => new Response("error", { status: 500 });
    const app = createApp({ weather: { fetchImpl: mockFetch } });
    const res = await app.request("/api/forecast?lat=52.23&lon=21.01");
    expect(res.status).toBe(502);
  });

  it("maps RainViewer radar metadata", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          generated: 1796236521,
          host: "https://tilecache.rainviewer.com",
          radar: {
            past: [{ time: 1796229000, path: "/v2/radar/abc" }],
            nowcast: [{ time: 1796237121, path: "/v2/radar/def" }],
          },
        }),
        { status: 200 },
      );

    const app = createApp({ weather: { fetchImpl: mockFetch } });
    const res = await app.request("/api/radar");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      host: string;
      frames: Array<{ time: number; path: string; kind: string }>;
    };
    expect(body.host).toBe("https://tilecache.rainviewer.com");
    expect(body.frames).toEqual([
      { time: 1796229000, path: "/v2/radar/abc", kind: "past" },
      { time: 1796237121, path: "/v2/radar/def", kind: "nowcast" },
    ]);
  });
});
