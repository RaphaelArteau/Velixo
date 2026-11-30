import { hubspot } from "@hubspot/ui-extensions";

export const BACKEND_BASE_URL = "https://api.velixo-partner.local";

export async function postJson<T>(
  path: string,
  body: Record<string, unknown>
): Promise<{ status: number; ok: boolean; data: (T & { error?: string }) | null }> {
  const res = await hubspot.fetch(`${BACKEND_BASE_URL}${path}`, {
    method: "POST",
    body,
  });
  const data = (await res.json().catch(() => null)) as
    | (T & { error?: string })
    | null;

  return { status: res.status, ok: res.ok, data };
}
