import {
  CLOSE_DATE_OFFSET_DAYS,
  addDaysUtc,
  calculateEstimatedAmountCents,
  centsToAmountString,
  parseToCents,
  prorateCentsHalfUp,
} from "../src/app/cards/status_components/utils/calculations";
import { BACKEND_LABELS } from "./labels";
import {
  type HubSpotAssociationType,
  type HubSpotAssociationV4Result,
  buildCompanyAssociations,
  buildContactAssociations,
  fetchDealLineItems,
  fetchPartnerDeal,
  fetchPartnerPipeline,
  hubspotRequest,
} from "./utils";

const ASSOC_LINE_ITEM_TO_DEAL = 20;
const ASSOC_DEAL_TO_DEAL_DEFAULT_FALLBACK = 451;

export const COPYABLE_DEAL_PROPERTIES = [
  "dealtype",
  "hubspot_owner_id",
  "description",
] as const;

const SOURCE_DEAL_PROPERTIES = [
  "dealname",
  "pipeline",
  "closedate",
  "amount",
  ...COPYABLE_DEAL_PROPERTIES,
] as const;

export const isValidPercentage = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 99;

export function pickCopyableDealProperties(
  sourceProperties: Record<string, string | null | undefined> | undefined,
  allowlist: readonly string[] = COPYABLE_DEAL_PROPERTIES
): Record<string, string> {
  const copied: Record<string, string> = {};
  if (!sourceProperties) return copied;
  for (const key of allowlist) {
    const val = sourceProperties[key];
    if (val !== null && val !== undefined && val !== "") {
      copied[key] = String(val);
    }
  }
  return copied;
}

const dealQueue = new Set<string>();

export interface CreatePartnerDealParams {
  dealId: string;
  portalId: string;
  partnerCompanyId: string;
  percentage: number;
  token: string;
}

export async function createPartnerDeal(params: CreatePartnerDealParams) {
  const { dealId, portalId, partnerCompanyId, percentage, token } = params;

  if (!isValidPercentage(percentage)) {
    return { status: 400, body: { error: BACKEND_LABELS.errors.invalidPercentage } };
  }

  if (dealQueue.has(dealId)) {
    return { status: 409, body: { error: BACKEND_LABELS.errors.creationInProgress } };
  }

  dealQueue.add(dealId);
  try {
    const existing = await fetchPartnerDeal(dealId, portalId, token);
    if (existing) {
      return {
        status: 409,
        body: { error: BACKEND_LABELS.errors.partnerDealAlreadyExists, partnerDeal: existing },
      };
    }

    const [
      sourceDeal,
      partnerPipeline,
      partnerCompany,
      lineItems,
      sourceContactsData,
      sourceCompaniesData,
      companyLabelsData,
      dealLabelsData,
    ] = await Promise.all([
      hubspotRequest<{
        id: string;
        properties?: Record<string, string | null | undefined>;
      }>(
        `/crm/v3/objects/deals/${encodeURIComponent(dealId)}?properties=${encodeURIComponent(SOURCE_DEAL_PROPERTIES.join(","))}`,
        token
      ),
      fetchPartnerPipeline(token),
      hubspotRequest<{
        id: string;
        properties?: { name?: string | null; type?: string | null };
      }>(
        `/crm/v3/objects/companies/${encodeURIComponent(partnerCompanyId)}?properties=name,type`,
        token
      ),
      fetchDealLineItems(dealId, token),
      hubspotRequest<{ results?: HubSpotAssociationV4Result[] }>(
        `/crm/v4/objects/deals/${encodeURIComponent(dealId)}/associations/contacts?limit=500`,
        token
      ),
      hubspotRequest<{ results?: HubSpotAssociationV4Result[] }>(
        `/crm/v4/objects/deals/${encodeURIComponent(dealId)}/associations/companies?limit=500`,
        token
      ),
      hubspotRequest<{ results?: HubSpotAssociationType[] }>(
        "/crm/v4/associations/deals/companies/labels",
        token
      ),
      hubspotRequest<{ results?: HubSpotAssociationType[] }>(
        "/crm/v4/associations/deals/deals/labels",
        token
      ),
    ]);

    if (!partnerPipeline) {
      return { status: 500, body: { error: BACKEND_LABELS.errors.partnerPipelineNotFound } };
    }

    if (sourceDeal.properties?.pipeline === partnerPipeline.id) {
      return {
        status: 400,
        body: { error: BACKEND_LABELS.errors.alreadyInPartnerPipeline },
      };
    }

    if (partnerCompany.properties?.type !== "PARTNER") {
      return {
        status: 400,
        body: { error: BACKEND_LABELS.errors.invalidPartnerCompany },
      };
    }

    const sortedStages = [...partnerPipeline.stages].sort(
      (a, b) => a.displayOrder - b.displayOrder
    );
    const initialStage =
      sortedStages.find((s) => s.label?.trim().toLowerCase() === "registered") ??
      sortedStages[0];

    const fallbackBaseName = `${BACKEND_LABELS.deal.fallbackPrefix} ${new Date().toISOString().slice(0, 10)}`;
    const partnerDealName = `${sourceDeal.properties?.dealname?.trim() || fallbackBaseName} ${BACKEND_LABELS.deal.partnerSuffix}`;
    const partnerName = partnerCompany.properties?.name?.trim() || null;
    const closedate = addDaysUtc(
      sourceDeal.properties?.closedate,
      CLOSE_DATE_OFFSET_DAYS
    );
    const amountCents = calculateEstimatedAmountCents(
      sourceDeal.properties?.amount,
      lineItems,
      percentage
    );
    const amount = amountCents !== null ? centsToAmountString(amountCents) : null;

    const partnerLabel = companyLabelsData.results?.find(
      (l) => l.category === "USER_DEFINED" && l.label?.trim().toLowerCase() === "partner"
    );
    if (!partnerLabel) {
      return {
        status: 500,
        body: { error: BACKEND_LABELS.errors.partnerAssociationLabelNotFound },
      };
    }

    const dealLabels = dealLabelsData.results ?? [];
    const defaultDealToDealId =
      dealLabels.find((l) => l.category === "HUBSPOT_DEFINED" && !l.label)?.typeId ??
      ASSOC_DEAL_TO_DEAL_DEFAULT_FALLBACK;
    const sourceDealLabel = dealLabels.find(
      (l) => l.category === "USER_DEFINED" && l.label?.trim().toLowerCase() === "source deal"
    );
    if (!sourceDealLabel) {
      return {
        status: 500,
        body: { error: BACKEND_LABELS.errors.sourceDealAssociationLabelNotFound },
      };
    }

    const associations = [
      ...buildContactAssociations(sourceContactsData.results ?? []),
      ...buildCompanyAssociations(
        sourceCompaniesData.results ?? [],
        partnerCompanyId,
        partnerLabel.typeId
      ),
      {
        to: { id: dealId },
        types: [
          {
            associationCategory: "HUBSPOT_DEFINED" as const,
            associationTypeId: defaultDealToDealId,
          },
          {
            associationCategory: "USER_DEFINED" as const,
            associationTypeId: sourceDealLabel.typeId,
          },
        ],
      },
    ];

    const createdDeal = await hubspotRequest<{
      id: string;
      properties?: Record<string, string | null>;
    }>("/crm/v3/objects/deals", token, {
      method: "POST",
      body: {
        properties: {
          ...pickCopyableDealProperties(sourceDeal.properties),
          dealname: partnerDealName,
          pipeline: partnerPipeline.id,
          cloned_from_deal_id: dealId,
          ...(initialStage ? { dealstage: initialStage.id } : {}),
          ...(partnerName ? { partner_name: partnerName } : {}),
          ...(closedate ? { closedate } : {}),
          ...(amount !== null ? { amount } : {}),
        },
        associations,
      },
    });


    if (lineItems.length > 0) {
      let createdLineItemIds: string[] = [];
      try {
        const batch = await hubspotRequest<{ results?: Array<{ id: string }> }>(
          "/crm/v3/objects/line_items/batch/create",
          token,
          {
            method: "POST",
            body: {
              inputs: lineItems.map((item) => {
                const proratedUnitCents = prorateCentsHalfUp(
                  parseToCents(item.price) ?? 0,
                  percentage
                );
                const hasDiscountPct =
                  item.discountPercentage !== null &&
                  item.discountPercentage !== undefined &&
                  item.discountPercentage !== "" &&
                  Number(item.discountPercentage) > 0;
                const hasDiscountAmount =
                  item.discountAmount !== null &&
                  item.discountAmount !== undefined &&
                  item.discountAmount !== "" &&
                  Number(item.discountAmount) > 0;

                return {
                  properties: {
                    name: item.name,
                    quantity: String(item.quantity),
                    price: centsToAmountString(proratedUnitCents),
                    ...(hasDiscountPct
                      ? { hs_discount_percentage: String(item.discountPercentage) }
                      : hasDiscountAmount
                        ? { discount: String(item.discountAmount) }
                        : {}),
                  },
                  associations: [
                    {
                      to: { id: String(createdDeal.id) },
                      types: [
                        {
                          associationCategory: "HUBSPOT_DEFINED",
                          associationTypeId: ASSOC_LINE_ITEM_TO_DEAL,
                        },
                      ],
                    },
                  ],
                };
              }),
            },
          }
        );

        createdLineItemIds = (batch.results ?? []).map((r) => String(r.id));
        // La ligne de test est laissée intentionnellement pour le test Velixo
        if (createdLineItemIds.length !== lineItems.length /* || true */) {
          throw new Error("Incomplete line item batch creation.");
        }
      } catch {
        await Promise.allSettled([
          ...(createdLineItemIds.length > 0
            ? [
              hubspotRequest("/crm/v3/objects/line_items/batch/archive", token, {
                method: "POST",
                body: { inputs: createdLineItemIds.map((id) => ({ id })) },
              }),
            ]
            : []),
          hubspotRequest(
            `/crm/v3/objects/deals/${encodeURIComponent(String(createdDeal.id))}`,
            token,
            { method: "DELETE" }
          ),
        ]);
        return {
          status: 500,
          body: { error: BACKEND_LABELS.errors.partialCreationFailed },
        };
      }
    }

    return {
      status: 201,
      body: {
        partnerDeal: {
          id: String(createdDeal.id),
          name: partnerDealName,
          amount,
          partnerName,
          url: `https://app.hubspot.com/contacts/${encodeURIComponent(portalId)}/record/0-3/${encodeURIComponent(createdDeal.id)}`,
        },
      },
    };
  } finally {
    dealQueue.delete(dealId);
  }
}
