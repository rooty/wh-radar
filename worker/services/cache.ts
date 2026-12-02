export interface CacheAdapter {
  match(request: Request | string): Promise<Response | undefined>;
  put(request: Request | string, response: Response): Promise<void>;
}

export function getDefaultCache(): CacheAdapter | undefined {
  if (typeof caches === "undefined") return undefined;
  const cfCaches = caches as unknown as { default?: CacheAdapter };
  return cfCaches.default;
}

export async function readJsonCache<T>(
  cache: CacheAdapter | undefined,
  keyUrl: string,
): Promise<T | null> {
  if (!cache) return null;
  try {
    const hit = await cache.match(new Request(keyUrl));
    if (!hit) return null;
    return (await hit.json()) as T;
  } catch {
    return null;
  }
}

export async function writeJsonCache(
  cache: CacheAdapter | undefined,
  keyUrl: string,
  value: unknown,
  ttlSeconds: number,
): Promise<void> {
  if (!cache) return;
  try {
    const res = new Response(JSON.stringify(value), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": `public, max-age=${ttlSeconds}`,
      },
    });
    await cache.put(new Request(keyUrl), res);
  } catch {
    // Ошибка кэша не должна ломать основной ответ API
  }
}
