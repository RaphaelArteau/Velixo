import type { LineItemInput } from "./calculations";
import type { DealCardStatus } from "./status";

export interface CardContext {
  portal?: { id?: number | string };
  crm?: { objectId?: number | string };
}

export interface ExistingPartnerDeal {
  id: string;
  name: string;
  amount: string | null;
  partnerName: string | null;
  url: string;
}

export interface PartnerCompany {
  id: string;
  name: string;
}

export interface SourceDeal {
  id: string;
  properties?: {
    dealname?: string;
    amount?: string | null;
    closedate?: string | null;
  };
}

export interface CardState {
  status: DealCardStatus;
  pipelineName?: string;
  originalDealUrl?: string;
  partnerDeal?: ExistingPartnerDeal;
  partners?: PartnerCompany[];
  deal?: SourceDeal;
  portalId?: string;
  lineItems?: LineItemInput[];
}

export interface IsPartnerDealViewProps {
  pipelineName?: string;
  originalDealUrl?: string;
}

export interface OriginalWithPartnerDealViewProps {
  partnerDeal?: ExistingPartnerDeal;
  showConflictNotice?: boolean;
}

export interface OriginalWithoutPartnerDealViewProps {
  partners?: PartnerCompany[];
  deal?: SourceDeal;
  portalId?: string;
  lineItems?: LineItemInput[];
  refreshComponent?: (options?: { conflict?: boolean }) => void;
}
