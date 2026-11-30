import React from "react";
import {
  Alert,
  DescriptionList,
  DescriptionListItem,
  Flex,
  Link,
  StatusTag,
  Text,
  Tile,
} from "@hubspot/ui-extensions";
import { formatCents, parseToCents } from "./utils/calculations";
import { LABELS } from "./utils/labels";
import type { OriginalWithPartnerDealViewProps } from "./utils/types";

export const OriginalWithPartnerDealView = ({
  partnerDeal,
  showConflictNotice = false,
}: OriginalWithPartnerDealViewProps) => {
  const amountCents = parseToCents(partnerDeal?.amount);
  const formattedAmount =
    amountCents !== null ? formatCents(amountCents) : LABELS.common.notProvided;

  return (
    <Flex direction="column" gap="small">
      {showConflictNotice && (
        <Alert
          title={LABELS.originalWithPartnerDeal.conflictAlertTitle}
          variant="warning"
        >
          {LABELS.originalWithPartnerDeal.conflictAlertBody}
        </Alert>
      )}
      <Tile compact>
        <Flex direction="column" gap="small">
          <Flex direction="row" justify="between" align="center" gap="extra-small">
            <Text format={{ fontWeight: "bold" }}>
              {LABELS.originalWithPartnerDeal.title}
            </Text>
            <StatusTag variant="success">
              {LABELS.originalWithPartnerDeal.statusActive}
            </StatusTag>
          </Flex>
          <DescriptionList direction="column">
            <DescriptionListItem label={LABELS.originalWithPartnerDeal.nameLabel}>
              {partnerDeal?.url ? (
                <Link href={{ url: partnerDeal.url, external: false }}>
                  {partnerDeal.name}
                </Link>
              ) : (
                <Text>
                  {partnerDeal?.name || LABELS.common.partnerDealFallback}
                </Text>
              )}
            </DescriptionListItem>
            <DescriptionListItem label={LABELS.originalWithPartnerDeal.amountLabel}>
              <Text format={{ fontWeight: "demibold" }}>{formattedAmount}</Text>
            </DescriptionListItem>
            <DescriptionListItem label={LABELS.originalWithPartnerDeal.partnerLabel}>
              <Text>
                {partnerDeal?.partnerName || LABELS.common.notProvided}
              </Text>
            </DescriptionListItem>
          </DescriptionList>
        </Flex>
      </Tile>
    </Flex>
  );
};
