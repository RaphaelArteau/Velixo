import type { LineItemInput } from "../src/app/cards/status_components/utils/calculations";

const HUBSPOT_API_BASE = "https://api.hubapi.com";
const PARTNER_PIPELINE_LABEL = "Partner deals";
const DEFAULT_MAX_RETRIES = 5;
const BASE_BACKOFF_MS = 350;
const partnerNameCollator = new Intl.Collator("fr", { sensitivity: "base" });

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function getRetryDelayMs(retryAfter: string | null, attempt: number): number {
  const seconds = retryAfter ? Number(retryAfter) : NaN;
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.ceil(seconds * 1000);
  }
  return BASE_BACKOFF_MS * 2 ** (attempt - 1) + Math.floor(Math.random() * 150);
}

export async function hubspotRequest<T>(
  path: string,
  token: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
    body?: unknown;
    maxRetries?: number;
    fetchImpl?: typeof fetch;
  } = {}
): Promise<T> {
  const {
    method = "GET",
    body,
    maxRetries = DEFAULT_MAX_RETRIES,
    fetchImpl = fetch,
  } = options;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    let response: Response;
    try {
      response = await fetchImpl(`${HUBSPOT_API_BASE}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (err) {
      if (attempt === maxRetries) throw err;
      await sleep(getRetryDelayMs(null, attempt));
      continue;
    }

    if ((response.status === 429 || response.status >= 500) && attempt < maxRetries) {
      await sleep(getRetryDelayMs(response.headers.get("retry-after"), attempt));
      continue;
    }

    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const err = new Error(data?.message || `HubSpot API error ${response.status}`);
      (err as Error & { status?: number }).status = response.status;
      throw err;
    }

    return data as T;
  }

  const err = new Error("HubSpot API retry limit reached.");
  (err as Error & { status?: number }).status = 429;
  throw err;
}

export async function fetchPartnerCompanies(token: string) {
  const companiesData = await hubspotRequest<any>(
    "/crm/v3/objects/companies/search",
    token,
    {
      method: "POST",
      body: {
        filterGroups: [{ filters: [{ propertyName: "type", operator: "EQ", value: "PARTNER" }] }],
        properties: ["name"],
        limit: 100,
      },
    }
  );

  return (companiesData.results ?? [])
    .map((c: any) => ({ id: String(c.id), name: String(c.properties?.name ?? "").trim() }))
    .filter((p: { id: string; name: string }) => p.name.length > 0)
    .sort((a: { name: string }, b: { name: string }) =>
      partnerNameCollator.compare(a.name, b.name)
    );
}

export async function fetchDealLineItems(
  dealId: string,
  token: string
): Promise<LineItemInput[]> {
  const assocs = await hubspotRequest<any>(
    `/crm/v4/objects/deals/${encodeURIComponent(dealId)}/associations/line_items?limit=500`,
    token
  );

  const ids = (assocs.results ?? []).map((a: any) => String(a.toObjectId));
  if (ids.length === 0) return [];

  const batch = await hubspotRequest<any>(
    "/crm/v3/objects/line_items/batch/read",
    token,
    {
      method: "POST",
      body: {
        inputs: ids.map((id: string) => ({ id })),
        properties: ["name", "quantity", "price", "hs_discount_percentage", "discount"],
      },
    }
  );

  return (batch.results ?? [])
    .sort((a: any, b: any) => Number(a.id) - Number(b.id))
    .map((r: any) => ({
      id: String(r.id),
      name: String(r.properties?.name ?? ""),
      quantity: Number.isFinite(Number(r.properties?.quantity ?? 1))
        ? Number(r.properties?.quantity ?? 1)
        : 1,
      price: String(r.properties?.price ?? "0"),
      discountPercentage: r.properties?.hs_discount_percentage ?? null,
      discountAmount: r.properties?.discount ?? null,
    }));
}

export async function fetchPartnerDeal(dealId: string, portalId: string, token: string) {
  const assocs = await hubspotRequest<any>(
    `/crm/v4/objects/deals/${encodeURIComponent(dealId)}/associations/deals`,
    token
  );

  const partnerAssoc = assocs.results?.find((a: any) =>
    a.associationTypes?.some((t: any) => t.label?.trim().toLowerCase() === "partner deal")
  );
  if (!partnerAssoc) return null;

  const partnerDealId = String(partnerAssoc.toObjectId);
  const existingDeal = await hubspotRequest<any>(
    `/crm/v3/objects/deals/${encodeURIComponent(partnerDealId)}?properties=dealname,amount,partner_name`,
    token
  );

  return {
    id: String(existingDeal.id),
    name: existingDeal.properties?.dealname ?? "Transaction partenaire",
    amount: existingDeal.properties?.amount ?? null,
    partnerName: existingDeal.properties?.partner_name ?? null,
    url: `https://app.hubspot.com/contacts/${encodeURIComponent(portalId)}/record/0-3/${encodeURIComponent(existingDeal.id)}`,
  };
}

export interface HubSpotPipeline {
  id: string;
  label: string;
  stages: Array<{ id: string; label: string; displayOrder: number }>;
}

export interface HubSpotAssociationType {
  category: "HUBSPOT_DEFINED" | "USER_DEFINED" | "INTEGRATOR_DEFINED";
  typeId: number;
  label: string | null;
}

export interface HubSpotAssociationV4Result {
  toObjectId: number | string;
  associationTypes: HubSpotAssociationType[];
}

export interface HubSpotAssociationInput {
  to: { id: string };
  types: Array<{
    associationCategory: "HUBSPOT_DEFINED" | "USER_DEFINED" | "INTEGRATOR_DEFINED";
    associationTypeId: number;
  }>;
}

const ASSOC_DEAL_TO_COMPANY_DEFAULT = 341;

function dedupeAssociationTypes(
  types: HubSpotAssociationType[]
): HubSpotAssociationInput["types"] {
  const seen = new Set<string>();
  return types
    .filter((t) => {
      const key = `${t.category}:${t.typeId}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((t) => ({
      associationCategory: t.category,
      associationTypeId: t.typeId,
    }));
}

export function buildContactAssociations(
  sourceContacts: HubSpotAssociationV4Result[]
): HubSpotAssociationInput[] {
  return sourceContacts
    .map((a) => ({
      to: { id: String(a.toObjectId) },
      types: dedupeAssociationTypes(a.associationTypes),
    }))
    .filter((a) => a.types.length > 0);
}

export function buildCompanyAssociations(
  sourceCompanies: HubSpotAssociationV4Result[],
  partnerCompanyId: string,
  partnerLabelTypeId: number
): HubSpotAssociationInput[] {
  const byId = new Map<string, HubSpotAssociationType[]>();
  for (const assoc of sourceCompanies) {
    const id = String(assoc.toObjectId);
    byId.set(id, [...(byId.get(id) ?? []), ...assoc.associationTypes]);
  }

  byId.set(partnerCompanyId, [
    ...(byId.get(partnerCompanyId) ?? []),
    { category: "HUBSPOT_DEFINED", typeId: ASSOC_DEAL_TO_COMPANY_DEFAULT, label: null },
    { category: "USER_DEFINED", typeId: partnerLabelTypeId, label: "Partner" },
  ]);

  return [...byId.entries()]
    .map(([id, types]) => ({ to: { id }, types: dedupeAssociationTypes(types) }))
    .filter((a) => a.types.length > 0);
}

export async function fetchPartnerPipeline(token: string): Promise<HubSpotPipeline | null> {
  const pipelines = await hubspotRequest<{ results?: HubSpotPipeline[] }>(
    "/crm/v3/pipelines/deals",
    token
  );
  return (
    pipelines.results?.find(
      (p) => p.label?.trim().toLowerCase() === PARTNER_PIPELINE_LABEL.toLowerCase()
    ) ?? null
  );
}
