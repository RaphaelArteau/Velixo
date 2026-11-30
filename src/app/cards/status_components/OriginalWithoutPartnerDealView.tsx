import React, { useRef, useState } from "react";
import {
  Alert,
  DescriptionList,
  DescriptionListItem,
  Flex,
  LoadingButton,
  NumberInput,
  Select,
  Text,
  Tile,
} from "@hubspot/ui-extensions";
import { postJson } from "./utils/api";
import {
  CLOSE_DATE_OFFSET_DAYS,
  addDaysUtc,
  calculateEstimatedAmountCents,
  formatCents,
} from "./utils/calculations";
import { LABELS } from "./utils/labels";
import type { OriginalWithoutPartnerDealViewProps } from "./utils/types";

export const OriginalWithoutPartnerDealView = ({
  partners = [],
  deal,
  portalId,
  lineItems = [],
  refreshComponent,
}: OriginalWithoutPartnerDealViewProps) => {
  const [selectedPartnerId, setSelectedPartnerId] = useState<string>("");
  const [percentage, setPercentage] = useState<number | undefined>(50);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submitLockRef = useRef<boolean>(false);

  const isPartnerValid = selectedPartnerId.trim().length > 0;
  const isPercentageValid =
    typeof percentage === "number" &&
    Number.isInteger(percentage) &&
    percentage >= 1 &&
    percentage <= 99;
  const isFormValid = isPartnerValid && isPercentageValid;

  const handleSubmit = async () => {
    if (!isFormValid || submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitError(null);
    setIsSubmitting(true);

    try {
      const { status, ok, data } = await postJson<{ partnerDeal?: unknown }>(
        "/api/partner-deal",
        {
          dealId: deal?.id ?? "",
          portalId: portalId ?? "",
          partnerCompanyId: selectedPartnerId,
          percentage,
        }
      );

      if (status === 409 && data?.partnerDeal) {
        if (refreshComponent) refreshComponent({ conflict: true });
        return;
      }

      if (!ok) {
        throw new Error(
          data?.error || LABELS.originalWithoutPartnerDeal.submitErrorDefault
        );
      }

      if (refreshComponent) refreshComponent();
    } catch (err) {
      setSubmitError(
        err instanceof Error && err.message
          ? err.message
          : LABELS.originalWithoutPartnerDeal.submitErrorDefault
      );
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };


  const estimatedAmountCents = isPercentageValid
    ? calculateEstimatedAmountCents(
      deal?.properties?.amount,
      lineItems,
      percentage
    )
    : null;
  const estimatedAmount =
    estimatedAmountCents !== null
      ? formatCents(estimatedAmountCents)
      : LABELS.originalWithoutPartnerDeal.emptyValue;

  const estimatedCloseDate =
    addDaysUtc(deal?.properties?.closedate, CLOSE_DATE_OFFSET_DAYS) ??
    LABELS.originalWithoutPartnerDeal.emptyValue;

  return (
    <Flex direction="column" gap="small">
      <Select
        label={LABELS.originalWithoutPartnerDeal.partnerLabel}
        name="partnerCompanyId"
        placeholder={LABELS.originalWithoutPartnerDeal.partnerPlaceholder}
        required
        readOnly={isSubmitting}
        value={selectedPartnerId}
        onChange={(value) => setSelectedPartnerId(String(value ?? ""))}
        options={partners.map((p) => ({ label: p.name, value: p.id }))}
      />

      <NumberInput
        label={LABELS.originalWithoutPartnerDeal.percentageLabel}
        name="percentage"
        required
        readOnly={isSubmitting}
        min={1}
        max={99}
        precision={0}
        formatStyle="decimal"
        value={percentage}
        onChange={(value) => setPercentage(value)}
        description={LABELS.originalWithoutPartnerDeal.percentageDescription}
      />

      <Tile compact>
        <Flex direction="column" gap="extra-small">
          <Text format={{ fontWeight: "bold" }}>
            {LABELS.originalWithoutPartnerDeal.previewTitle}
          </Text>
          <DescriptionList direction="column">
            <DescriptionListItem
              label={LABELS.originalWithoutPartnerDeal.estimatedAmountLabel}
            >
              <Text format={{ fontWeight: "demibold" }}>
                {estimatedAmount}
              </Text>
            </DescriptionListItem>
            <DescriptionListItem
              label={LABELS.originalWithoutPartnerDeal.closeDateLabel}
            >
              <Text>{estimatedCloseDate}</Text>
            </DescriptionListItem>
          </DescriptionList>
        </Flex>
      </Tile>

      {submitError && (
        <Alert
          title={LABELS.originalWithoutPartnerDeal.submitErrorTitle}
          variant="error"
        >
          {submitError}
        </Alert>
      )}

      <LoadingButton
        variant="primary"
        loading={isSubmitting}
        disabled={isSubmitting || !isFormValid}
        onClick={() => void handleSubmit()}
      >
        {isSubmitting
          ? LABELS.originalWithoutPartnerDeal.submittingButton
          : LABELS.originalWithoutPartnerDeal.submitButton}
      </LoadingButton>
    </Flex>
  );
};
