import React, { useEffect, useState } from "react";
import { Alert, Button, Flex, LoadingSpinner, hubspot } from "@hubspot/ui-extensions";
import { postJson } from "./status_components/utils/api";
import { LABELS } from "./status_components/utils/labels";
import { DealCardStatus } from "./status_components/utils/status";
import type { CardContext, CardState } from "./status_components/utils/types";
import {
  IsPartnerDealView,
  OriginalWithPartnerDealView,
  OriginalWithoutPartnerDealView,
} from "./status_components";

hubspot.extend<"crm.record.sidebar">(({ context }) => (
  <PartnerDealCard context={context} />
));

const STATUS_COMPONENTS: Record<
  DealCardStatus,
  React.ComponentType<
    CardState & {
      refreshComponent?: (options?: { conflict?: boolean }) => void;
      showConflictNotice?: boolean;
    }
  >
> = {
  [DealCardStatus.IsPartnerDeal]: IsPartnerDealView,
  [DealCardStatus.OriginalWithPartnerDeal]: OriginalWithPartnerDealView,
  [DealCardStatus.OriginalWithoutPartnerDeal]: OriginalWithoutPartnerDealView,
};

export const PartnerDealCard = ({ context }: { context: CardContext }) => {
  const dealId = context.crm?.objectId ? String(context.crm.objectId) : "";
  const portalId = context.portal?.id ? String(context.portal.id) : "";
  const [isInitializing, setIsInitializing] = useState<boolean>(true);
  const [cardState, setCardState] = useState<CardState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState<number>(0);
  const [showConflictNotice, setShowConflictNotice] = useState<boolean>(false);

  const refreshComponent = (options?: { conflict?: boolean }) => {
    setShowConflictNotice(Boolean(options?.conflict));
    setRefreshTick((n) => n + 1);
  };

  useEffect(() => {
    const loadStatus = async () => {
      setIsInitializing(true);
      setLoadError(null);
      try {
        const { ok, data } = await postJson<CardState>("/api/deal-state", {
          dealId,
          portalId,
        });
        if (!ok || !data) {
          throw new Error(data?.error || LABELS.common.loadError);
        }
        setCardState(data);
      } catch (err) {
        setCardState(null);
        setLoadError(
          err instanceof Error && err.message ? err.message : LABELS.common.loadError
        );
      } finally {
        setIsInitializing(false);
      }
    };
    void loadStatus();
  }, [context.crm?.objectId, context.portal?.id, refreshTick]);

  if (isInitializing) {
    return (
      <Flex direction="row" justify="center" align="center">
        <LoadingSpinner label={LABELS.common.loading} showLabel layout="centered" />
      </Flex>
    );
  }

  const StatusComponent = cardState?.status
    ? STATUS_COMPONENTS[cardState.status]
    : undefined;

  if (StatusComponent && cardState) {
    return (
      <StatusComponent
        {...cardState}
        refreshComponent={refreshComponent}
        showConflictNotice={showConflictNotice}
      />
    );
  }

  return (
    <Flex direction="column" gap="small">
      <Alert title={LABELS.common.loadErrorTitle} variant="error">
        {loadError || LABELS.common.loadError}
      </Alert>
      <Button variant="secondary" size="sm" onClick={() => refreshComponent()}>
        {LABELS.common.retryButton}
      </Button>
    </Flex>
  );
};

