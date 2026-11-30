export const LABELS = {
  common: {
    loading: "Chargement...",
    loadErrorTitle: "Erreur de chargement",
    loadError: "Impossible de charger l'état de la transaction.",
    retryButton: "Réessayer",
    notProvided: "Non renseigné",
    partnerDealFallback: "Transaction partenaire",
  },
  isPartnerDeal: {
    alertTitle: "Transaction partenaire",
    defaultPipelineName: "Partner deals",
    alreadyInPipelinePrefix: "Cette transaction se trouve déjà dans le pipeline ",
    alreadyInPipelineSuffix:
      ". Il n'est pas possible de créer une transaction partenaire à partir d'une transaction partenaire.",
    viewOriginalDeal: "Voir la transaction d'origine",
  },
  originalWithPartnerDeal: {
    title: "Transaction partenaire liée",
    statusActive: "Active",
    nameLabel: "Nom",
    amountLabel: "Montant",
    partnerLabel: "Partenaire",
    conflictAlertTitle: "Transaction partenaire déjà existante",
    conflictAlertBody:
      "Une transaction partenaire existait déjà pour cette transaction. Vos valeurs n'ont pas été appliquées ; voici la transaction actuellement liée.",
  },
  originalWithoutPartnerDeal: {
    partnerLabel: "Partenaire",
    partnerPlaceholder: "Sélectionner partenaire",
    percentageLabel: "Pourcentage (%)",
    percentageDescription: "Nombre entier entre 1 et 99",
    previewTitle: "Aperçu",
    estimatedAmountLabel: "Montant estimé",
    closeDateLabel: "Date de fermeture",
    emptyValue: "—",
    submitButton: "Créer transaction partenaire",
    submittingButton: "Création en cours",
    submitErrorTitle: "Impossible de créer la transaction partenaire",
    submitErrorDefault: "Une erreur est survenue. Veuillez réessayer.",
  },
} as const;
