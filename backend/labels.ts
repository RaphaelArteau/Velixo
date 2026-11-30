export const BACKEND_LABELS = {
  deal: {
    fallbackPrefix: "Transaction",
    partnerSuffix: "— Partner",
  },
  errors: {
    dealIdRequired: "Identifiant de transaction manquant.",
    missingRequiredFields: "Champs obligatoires manquants.",
    missingAccessToken: "Configuration serveur incomplète : HUBSPOT_ACCESS_TOKEN manquant.",
    invalidJsonBody: "Corps de requête JSON invalide.",
    internalServerError:
      "Une erreur est survenue lors du traitement dans HubSpot. Veuillez réessayer.",
    creationInProgress: "Une création est déjà en cours pour cette transaction.",
    partnerDealAlreadyExists: "Une transaction partenaire existe déjà.",
    partnerPipelineNotFound: "Le pipeline « Partner deals » est introuvable.",
    partnerAssociationLabelNotFound: "Le libellé d'association « Partner » est introuvable.",
    sourceDealAssociationLabelNotFound:
      "Le libellé d'association « Source deal » est introuvable.",
    invalidPercentage: "Le pourcentage doit être un nombre entier compris entre 1 et 99.",
    alreadyInPartnerPipeline:
      "Impossible de créer une transaction partenaire à partir d'une transaction du pipeline Partner deals.",
    partialCreationFailed:
      "La création des lignes de produits a échoué. La transaction partenaire incomplète a été annulée ; veuillez réessayer.",
    invalidPartnerCompany: "L'entreprise sélectionnée n'est pas de type Partenaire.",
    hubspotForbidden: "Le jeton HubSpot ne dispose pas des autorisations requises.",
    hubspotNotFound: "Enregistrement introuvable dans HubSpot.",
    hubspotRateLimited: "HubSpot limite temporairement les requêtes. Veuillez réessayer.",
  },
} as const;
