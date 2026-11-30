import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import { DealCardStatus } from "../src/app/cards/status_components/utils/status";
import { BACKEND_LABELS } from "./labels";
import { createPartnerDeal, isValidPercentage } from "./partnerDealService";
import {
  fetchDealLineItems,
  fetchPartnerCompanies,
  fetchPartnerDeal,
  fetchPartnerPipeline,
  hubspotRequest,
} from "./utils";

try {
  process.loadEnvFile?.();
} catch {
  // Since .env is optional, that try/catch is just to prevent the backend from not booting up 
}

const PORT = Number(process.env.PORT ?? 8787);

export const app = express();

app.use(cors());
app.use(express.json());

app.post("/api/deal-state", async (req: Request, res: Response) => {
  const dealId = String(req.body?.dealId ?? "").trim();
  const portalId = String(req.body?.portalId ?? "").trim();
  const token = (process.env.HUBSPOT_ACCESS_TOKEN ?? "").trim();

  if (!dealId) {
    res.status(400).json({ error: BACKEND_LABELS.errors.dealIdRequired });
    return;
  }
  if (!token) {
    res.status(500).json({ error: BACKEND_LABELS.errors.missingAccessToken });
    return;
  }

  const [partnerPipeline, deal] = await Promise.all([
    fetchPartnerPipeline(token),
    hubspotRequest<any>(
      `/crm/v3/objects/deals/${encodeURIComponent(dealId)}?properties=dealname,pipeline,amount,closedate,cloned_from_deal_id`,
      token
    ),
  ]);

  // The deal is a partner deal
  if (partnerPipeline && deal.properties?.pipeline === partnerPipeline.id) {
    const originalDealId = String(deal.properties?.cloned_from_deal_id ?? "").trim();
    const originalDealUrl = originalDealId
      ? `https://app.hubspot.com/contacts/${encodeURIComponent(portalId)}/record/0-3/${encodeURIComponent(originalDealId)}`
      : undefined;
    res.status(200).json({
      status: DealCardStatus.IsPartnerDeal,
      pipelineName: partnerPipeline.label,
      ...(originalDealUrl ? { originalDealUrl } : {}),
    });
    return;
  }

  // This deal has a partner deal
  const partnerDeal = await fetchPartnerDeal(dealId, portalId, token);
  if (partnerDeal) {
    res.status(200).json({
      status: DealCardStatus.OriginalWithPartnerDeal,
      partnerDeal,
    });
    return;
  }

  // This deal has no partner deal
  const [partners, lineItems] = await Promise.all([
    fetchPartnerCompanies(token),
    fetchDealLineItems(dealId, token),
  ]);
  res.status(200).json({
    status: DealCardStatus.OriginalWithoutPartnerDeal,
    deal,
    portalId,
    partners,
    lineItems,
  });
});

app.post("/api/partner-deal", async (req: Request, res: Response) => {
  const dealId = String(req.body?.dealId ?? "").trim();
  const portalId = String(req.body?.portalId ?? "").trim();
  const partnerCompanyId = String(req.body?.partnerCompanyId ?? "").trim();
  const percentage = Number(req.body?.percentage);
  const token = (process.env.HUBSPOT_ACCESS_TOKEN ?? "").trim();

  if (!dealId || !partnerCompanyId) {
    res.status(400).json({ error: BACKEND_LABELS.errors.missingRequiredFields });
    return;
  }
  if (!isValidPercentage(percentage)) {
    res.status(400).json({ error: BACKEND_LABELS.errors.invalidPercentage });
    return;
  }
  if (!token) {
    res.status(500).json({ error: BACKEND_LABELS.errors.missingAccessToken });
    return;
  }

  const result = await createPartnerDeal({
    dealId,
    portalId,
    partnerCompanyId,
    percentage,
    token,
  });
  res.status(result.status).json(result.body);
});

app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
  console.error(`[${req.method} ${req.path}] Error:`, err);

  if (err instanceof SyntaxError) {
    res.status(400).json({ error: BACKEND_LABELS.errors.invalidJsonBody });
    return;
  }

  const status = (err as { status?: number })?.status;
  if (status === 403) {
    res.status(403).json({ error: BACKEND_LABELS.errors.hubspotForbidden });
    return;
  }
  if (status === 404) {
    res.status(404).json({ error: BACKEND_LABELS.errors.hubspotNotFound });
    return;
  }
  if (status === 429) {
    res.status(429).json({ error: BACKEND_LABELS.errors.hubspotRateLimited });
    return;
  }

  res.status(500).json({ error: BACKEND_LABELS.errors.internalServerError });
});

if (process.argv[1]?.endsWith("server.ts")) {
  app.listen(PORT, () => {
    console.log(`Express listening on http://localhost:${PORT}`);
  });
}
