import { afterEach, describe, expect, it, vi } from "vitest";
import { BACKEND_LABELS } from "../backend/labels";
import {
  COPYABLE_DEAL_PROPERTIES,
  createPartnerDeal,
  isValidPercentage,
  pickCopyableDealProperties,
} from "../backend/partnerDealService";
import {
  buildCompanyAssociations,
  buildContactAssociations,
  hubspotRequest,
} from "../backend/utils";

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

const PARTNER_PIPELINE = {
  id: "partner-pipeline-id",
  label: "Partner deals",
  stages: [
    { id: "stage-2", label: "Qualified by partner", displayOrder: 1 },
    { id: "stage-1", label: "Registered", displayOrder: 0 },
  ],
};

function createHubSpotMockFetch(options: {
  sourcePipeline?: string;
  existingPartnerAssoc?: boolean;
  partnerCompanyType?: string;
  failLineItemBatch?: boolean;
  incompleteLineItemBatch?: boolean;
  delayDealCreateMs?: number;
} = {}) {
  const calls: Array<{ method: string; path: string; body: unknown }> = [];

  const mockFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const path = url.pathname + url.search;
    const method = (init?.method ?? "GET").toUpperCase();
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path, body });

    // Deal-to-deal v4 associations (existing partner deal check)
    if (method === "GET" && url.pathname === "/crm/v4/objects/deals/100/associations/deals") {
      return jsonResponse({
        results: options.existingPartnerAssoc
          ? [
              {
                toObjectId: "999",
                associationTypes: [
                  { category: "USER_DEFINED", typeId: 5, label: "Partner deal" },
                ],
              },
            ]
          : [],
      });
    }

    // Existing partner deal fetch (Deal C scenario)
    if (method === "GET" && url.pathname === "/crm/v3/objects/deals/999") {
      return jsonResponse({
        id: "999",
        properties: {
          dealname: "Hooli — Expansion — Partner",
          amount: "5025",
          partner_name: "Umbrella Consulting",
        },
      });
    }

    // Source deal fetch
    if (method === "GET" && url.pathname === "/crm/v3/objects/deals/100") {
      return jsonResponse({
        id: "100",
        properties: {
          dealname: "Acme Corp — Annual subscription",
          pipeline: options.sourcePipeline ?? "default",
          closedate: "2026-12-28T00:00:00Z",
          amount: "18249.99",
          dealtype: "newbusiness",
          hubspot_owner_id: "42",
          description: "Annual subscription, 15 users.",
          internal_notes: "Do not copy — seed decoy.",
        },
      });
    }

    // Pipelines
    if (method === "GET" && url.pathname === "/crm/v3/pipelines/deals") {
      return jsonResponse({
        results: [
          { id: "default", label: "Sales Pipeline", stages: [] },
          PARTNER_PIPELINE,
        ],
      });
    }

    // Partner company
    if (method === "GET" && url.pathname === "/crm/v3/objects/companies/200") {
      return jsonResponse({
        id: "200",
        properties: {
          name: "Initech",
          type: options.partnerCompanyType ?? "PARTNER",
        },
      });
    }

    // Source deal line items
    if (method === "GET" && url.pathname === "/crm/v4/objects/deals/100/associations/line_items") {
      return jsonResponse({
        results: [{ toObjectId: "1" }, { toObjectId: "2" }, { toObjectId: "3" }],
      });
    }
    if (method === "POST" && url.pathname === "/crm/v3/objects/line_items/batch/read") {
      return jsonResponse({
        results: [
          { id: "1", properties: { name: "Velixo NX — annual licence", quantity: "15", price: "1000" } },
          { id: "2", properties: { name: "Onboarding package", quantity: "1", price: "2500", hs_discount_percentage: "10" } },
          { id: "3", properties: { name: "Training day", quantity: "3", price: "333.33" } },
        ],
      });
    }

    // Source deal contacts & companies
    if (method === "GET" && url.pathname === "/crm/v4/objects/deals/100/associations/contacts") {
      return jsonResponse({
        results: [
          {
            toObjectId: "301",
            associationTypes: [
              { category: "HUBSPOT_DEFINED", typeId: 3, label: null },
              { category: "USER_DEFINED", typeId: 1, label: "Decision maker" },
            ],
          },
          {
            toObjectId: "302",
            associationTypes: [{ category: "HUBSPOT_DEFINED", typeId: 3, label: null }],
          },
        ],
      });
    }
    if (method === "GET" && url.pathname === "/crm/v4/objects/deals/100/associations/companies") {
      return jsonResponse({
        results: [
          {
            toObjectId: "201",
            associationTypes: [
              { category: "HUBSPOT_DEFINED", typeId: 341, label: null },
              { category: "HUBSPOT_DEFINED", typeId: 5, label: "Primary" },
            ],
          },
        ],
      });
    }

    // Association label definitions
    if (method === "GET" && url.pathname === "/crm/v4/associations/deals/companies/labels") {
      return jsonResponse({
        results: [{ category: "USER_DEFINED", typeId: 3, label: "Partner" }],
      });
    }
    if (method === "GET" && url.pathname === "/crm/v4/associations/deals/deals/labels") {
      return jsonResponse({
        results: [
          { category: "HUBSPOT_DEFINED", typeId: 451, label: null },
          { category: "USER_DEFINED", typeId: 5, label: "Partner deal" },
          { category: "USER_DEFINED", typeId: 6, label: "Source deal" },
        ],
      });
    }

    // Create deal
    if (method === "POST" && url.pathname === "/crm/v3/objects/deals") {
      if (options.delayDealCreateMs) {
        await new Promise((r) => setTimeout(r, options.delayDealCreateMs));
      }
      return jsonResponse({ id: "555", properties: body.properties }, 201);
    }

    // Batch create line items
    if (method === "POST" && url.pathname === "/crm/v3/objects/line_items/batch/create") {
      if (options.failLineItemBatch) {
        return jsonResponse({ message: "Line item write failed" }, 400);
      }
      if (options.incompleteLineItemBatch) {
        return jsonResponse({ results: [{ id: "li-1" }] }, 201);
      }
      return jsonResponse({ results: [{ id: "li-1" }, { id: "li-2" }, { id: "li-3" }] }, 201);
    }

    // Rollback archive endpoints
    if (method === "POST" && url.pathname === "/crm/v3/objects/line_items/batch/archive") {
      return jsonResponse(null, 204);
    }
    if (method === "DELETE" && url.pathname === "/crm/v3/objects/deals/555") {
      return jsonResponse(null, 204);
    }

    throw new Error(`Unexpected mock request: ${method} ${path}`);
  });

  return { mockFetch, calls };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("validation & association helpers", () => {
  it("validates integer percentages between 1 and 99", () => {
    expect(isValidPercentage(1)).toBe(true);
    expect(isValidPercentage(50)).toBe(true);
    expect(isValidPercentage(99)).toBe(true);
    expect(isValidPercentage(0)).toBe(false);
    expect(isValidPercentage(100)).toBe(false);
    expect(isValidPercentage(-10)).toBe(false);
    expect(isValidPercentage(50.5)).toBe(false);
    expect(isValidPercentage(Number.NaN)).toBe(false);
    expect(isValidPercentage("50")).toBe(false);
  });

  it("copies only configurable allowlisted properties and excludes internal_notes", () => {
    const copied = pickCopyableDealProperties({
      dealtype: "newbusiness",
      hubspot_owner_id: "42",
      description: "Test desc",
      internal_notes: "SECRET DECOY",
      dealname: "Should not be copied by allowlist",
    });

    expect(COPYABLE_DEAL_PROPERTIES).toEqual(["dealtype", "hubspot_owner_id", "description"]);
    expect(copied).toEqual({
      dealtype: "newbusiness",
      hubspot_owner_id: "42",
      description: "Test desc",
    });
    expect(copied).not.toHaveProperty("internal_notes");

    // Configurable allowlist support
    expect(pickCopyableDealProperties({ dealtype: "newbusiness", description: "Hi" }, ["description"])).toEqual({
      description: "Hi",
    });
  });

  it("preserves all contact labels including Decision maker", () => {
    const assocs = buildContactAssociations([
      {
        toObjectId: "301",
        associationTypes: [
          { category: "HUBSPOT_DEFINED", typeId: 3, label: null },
          { category: "USER_DEFINED", typeId: 1, label: "Decision maker" },
        ],
      },
    ]);
    expect(assocs).toEqual([
      {
        to: { id: "301" },
        types: [
          { associationCategory: "HUBSPOT_DEFINED", associationTypeId: 3 },
          { associationCategory: "USER_DEFINED", associationTypeId: 1 },
        ],
      },
    ]);
  });

  it("merges Partner label onto an already-associated company without creating a duplicate", () => {
    const assocs = buildCompanyAssociations(
      [
        {
          toObjectId: "200",
          associationTypes: [
            { category: "HUBSPOT_DEFINED", typeId: 341, label: null },
            { category: "HUBSPOT_DEFINED", typeId: 5, label: "Primary" },
          ],
        },
      ],
      "200",
      3
    );

    expect(assocs).toHaveLength(1);
    expect(assocs[0]).toEqual({
      to: { id: "200" },
      types: [
        { associationCategory: "HUBSPOT_DEFINED", associationTypeId: 341 },
        { associationCategory: "HUBSPOT_DEFINED", associationTypeId: 5 },
        { associationCategory: "USER_DEFINED", associationTypeId: 3 },
      ],
    });
  });
});

describe("createPartnerDeal checks, concurrency & rollback", () => {
  it("rejects invalid percentages with 400 before calling HubSpot", async () => {
    const mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);

    const res = await createPartnerDeal({
      dealId: "100",
      portalId: "343957134",
      partnerCompanyId: "200",
      percentage: 100,
      token: "test-token",
    });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe(BACKEND_LABELS.errors.invalidPercentage);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("rejects a deal already in the Partner deals pipeline (Deal B)", async () => {
    const { mockFetch, calls } = createHubSpotMockFetch({
      sourcePipeline: "partner-pipeline-id",
    });
    vi.stubGlobal("fetch", mockFetch);

    const res = await createPartnerDeal({
      dealId: "100",
      portalId: "343957134",
      partnerCompanyId: "200",
      percentage: 50,
      token: "test-token",
    });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe(BACKEND_LABELS.errors.alreadyInPartnerPipeline);
    expect(calls.some((c) => c.method === "POST" && c.path === "/crm/v3/objects/deals")).toBe(false);
  });

  it("rejects a deal that already has a partner deal (Deal C) with 409", async () => {
    const { mockFetch, calls } = createHubSpotMockFetch({ existingPartnerAssoc: true });
    vi.stubGlobal("fetch", mockFetch);

    const res = await createPartnerDeal({
      dealId: "100",
      portalId: "343957134",
      partnerCompanyId: "200",
      percentage: 50,
      token: "test-token",
    });

    expect(res.status).toBe(409);
    expect(res.body.partnerDeal?.name).toBe("Hooli — Expansion — Partner");
    expect(calls.some((c) => c.method === "POST" && c.path === "/crm/v3/objects/deals")).toBe(false);
  });

  it("rejects a non-PARTNER company with 400", async () => {
    const { mockFetch } = createHubSpotMockFetch({ partnerCompanyType: "PROSPECT" });
    vi.stubGlobal("fetch", mockFetch);

    const res = await createPartnerDeal({
      dealId: "100",
      portalId: "343957134",
      partnerCompanyId: "200",
      percentage: 50,
      token: "test-token",
    });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe(BACKEND_LABELS.errors.invalidPartnerCompany);
  });

  it("prevents duplicate creation on simultaneous double-click / two-tab requests", async () => {
    const { mockFetch, calls } = createHubSpotMockFetch({ delayDealCreateMs: 30 });
    vi.stubGlobal("fetch", mockFetch);

    const params = {
      dealId: "100",
      portalId: "343957134",
      partnerCompanyId: "200",
      percentage: 50,
      token: "test-token",
    };

    const [first, second] = await Promise.all([
      createPartnerDeal(params),
      createPartnerDeal(params),
    ]);

    expect(first.status).toBe(201);
    expect(second.status).toBe(409);
    expect(second.body.error).toBe(BACKEND_LABELS.errors.creationInProgress);

    const dealCreates = calls.filter(
      (c) => c.method === "POST" && c.path === "/crm/v3/objects/deals"
    );
    expect(dealCreates).toHaveLength(1);
  });

  it("creates Deal A partner deal with exact properties, associations, and prorated line items", async () => {
    const { mockFetch, calls } = createHubSpotMockFetch();
    vi.stubGlobal("fetch", mockFetch);

    const res = await createPartnerDeal({
      dealId: "100",
      portalId: "343957134",
      partnerCompanyId: "200",
      percentage: 50,
      token: "test-token",
    });

    expect(res.status).toBe(201);
    expect(res.body.partnerDeal).toEqual({
      id: "555",
      name: "Acme Corp — Annual subscription — Partner",
      amount: "9125.01",
      partnerName: "Initech",
      url: "https://app.hubspot.com/contacts/343957134/record/0-3/555",
    });

    const createCall = calls.find(
      (c) => c.method === "POST" && c.path === "/crm/v3/objects/deals"
    );
    const dealBody = createCall?.body as {
      properties: Record<string, string>;
      associations: Array<{
        to: { id: string };
        types: Array<{ associationCategory: string; associationTypeId: number }>;
      }>;
    };

    expect(dealBody.properties).toEqual({
      dealname: "Acme Corp — Annual subscription — Partner",
      pipeline: "partner-pipeline-id",
      dealstage: "stage-1",
      amount: "9125.01",
      closedate: "2027-01-12",
      partner_name: "Initech",
      cloned_from_deal_id: "100",
      dealtype: "newbusiness",
      hubspot_owner_id: "42",
      description: "Annual subscription, 15 users.",
    });
    expect(dealBody.properties).not.toHaveProperty("internal_notes");

    expect(dealBody.associations).toEqual([
      {
        to: { id: "301" },
        types: [
          { associationCategory: "HUBSPOT_DEFINED", associationTypeId: 3 },
          { associationCategory: "USER_DEFINED", associationTypeId: 1 },
        ],
      },
      {
        to: { id: "302" },
        types: [{ associationCategory: "HUBSPOT_DEFINED", associationTypeId: 3 }],
      },
      {
        to: { id: "201" },
        types: [
          { associationCategory: "HUBSPOT_DEFINED", associationTypeId: 341 },
          { associationCategory: "HUBSPOT_DEFINED", associationTypeId: 5 },
        ],
      },
      {
        to: { id: "200" },
        types: [
          { associationCategory: "HUBSPOT_DEFINED", associationTypeId: 341 },
          { associationCategory: "USER_DEFINED", associationTypeId: 3 },
        ],
      },
      {
        to: { id: "100" },
        types: [
          { associationCategory: "HUBSPOT_DEFINED", associationTypeId: 451 },
          { associationCategory: "USER_DEFINED", associationTypeId: 6 },
        ],
      },
    ]);

    const lineItemsCall = calls.find(
      (c) => c.method === "POST" && c.path === "/crm/v3/objects/line_items/batch/create"
    );
    const inputs = (lineItemsCall?.body as { inputs: Array<{ properties: Record<string, string> }> }).inputs;
    expect(inputs.map((i) => i.properties)).toEqual([
      { name: "Velixo NX — annual licence", quantity: "15", price: "500.00" },
      { name: "Onboarding package", quantity: "1", price: "1250.00", hs_discount_percentage: "10" },
      { name: "Training day", quantity: "3", price: "166.67" },
    ]);
  });

  it("rolls back only the deal when line-item batch creation fails outright", async () => {
    const { mockFetch, calls } = createHubSpotMockFetch({ failLineItemBatch: true });
    vi.stubGlobal("fetch", mockFetch);

    const res = await createPartnerDeal({
      dealId: "100",
      portalId: "343957134",
      partnerCompanyId: "200",
      percentage: 50,
      token: "test-token",
    });

    expect(res.status).toBe(500);
    expect(res.body.error).toBe(BACKEND_LABELS.errors.partialCreationFailed);
    expect(
      calls.some((c) => c.method === "POST" && c.path === "/crm/v3/objects/line_items/batch/archive")
    ).toBe(false);
    expect(
      calls.some((c) => c.method === "DELETE" && c.path === "/crm/v3/objects/deals/555")
    ).toBe(true);
  });

  it("rolls back the deal and partial line items if line-item batch creation is incomplete", async () => {
    const { mockFetch, calls } = createHubSpotMockFetch({ incompleteLineItemBatch: true });
    vi.stubGlobal("fetch", mockFetch);

    const res = await createPartnerDeal({
      dealId: "100",
      portalId: "343957134",
      partnerCompanyId: "200",
      percentage: 50,
      token: "test-token",
    });

    expect(res.status).toBe(500);
    expect(res.body.error).toBe(BACKEND_LABELS.errors.partialCreationFailed);

    expect(
      calls.some((c) => c.method === "POST" && c.path === "/crm/v3/objects/line_items/batch/archive")
    ).toBe(true);
    expect(
      calls.some((c) => c.method === "DELETE" && c.path === "/crm/v3/objects/deals/555")
    ).toBe(true);
  });
});

describe("hubspotRequest rate-limit retry", () => {
  it("retries after HTTP 429 and returns data once HubSpot succeeds", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ message: "Rate limit" }, 429, { "retry-after": "0.01" }))
      .mockResolvedValueOnce(jsonResponse({ id: "123" }, 200));

    const result = await hubspotRequest<{ id: string }>("/crm/v3/objects/deals/123", "tok", {
      fetchImpl: fetchMock,
      maxRetries: 3,
    });

    expect(result).toEqual({ id: "123" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
