import React from "react";
import { Alert, Flex, Link, Text } from "@hubspot/ui-extensions";
import { LABELS } from "./utils/labels";
import type { IsPartnerDealViewProps } from "./utils/types";

export const IsPartnerDealView = ({
  pipelineName = LABELS.isPartnerDeal.defaultPipelineName,
  originalDealUrl,
}: IsPartnerDealViewProps) => (
  <Flex direction="column" gap="small">
    <Alert title={LABELS.isPartnerDeal.alertTitle} variant="info">
      <Text>
        {LABELS.isPartnerDeal.alreadyInPipelinePrefix}
        <Text inline format={{ fontWeight: "demibold" }}>
          {pipelineName}
        </Text>
        {LABELS.isPartnerDeal.alreadyInPipelineSuffix}
      </Text>
    </Alert>
    {originalDealUrl && (
      <Link href={{ url: originalDealUrl, external: false }}>
        {LABELS.isPartnerDeal.viewOriginalDeal}
      </Link>
    )}
  </Flex>
);
