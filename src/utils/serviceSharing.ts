import type { MarketplaceServiceSummary } from "@/src/firebase/marketplaceSearchService";

export const SERVICE_SHARE_BASE_URL = "https://inevents-2fe56.web.app";

export type ServiceImageFormat = "post" | "story";

const finiteNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || (typeof value === "string" && !value.trim())) {
    return null;
  }
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

export const getServiceRating = (service: MarketplaceServiceSummary) => {
  const record = service as MarketplaceServiceSummary & Record<string, unknown>;
  const count =
    [
      record.ratingCount,
      record.reviewCount,
      record.reviewsCount,
      record.totalRatings,
      record.totalRaters,
    ]
      .map(finiteNumber)
      .find((value) => value !== null && value > 0) ?? 0;
  const average = [record.averageRating, record.avgRating, record.rating]
    .map(finiteNumber)
    .find((value) => value !== null && value > 0 && value <= 5) ?? null;
  const total = finiteNumber(record.ratingTotal) ?? finiteNumber(record.totalRating);
  const calculated = total !== null && count > 0 ? total / count : null;
  const rating = average !== null && average > 0 ? average : calculated;

  if (rating === null || rating <= 0 || rating > 5 || count <= 0) return null;
  return { value: rating.toFixed(1), count };
};

export const getServicePriceLabel = (service: MarketplaceServiceSummary) => {
  const price = finiteNumber(service.basePrice);
  return price === null || price < 0 ? "Prix sur demande" : `${price} MAD`;
};

export const createServiceShareLink = (service: MarketplaceServiceSummary) => {
  const id = String(service.id ?? "").trim();
  if (!id || id.includes("/") || id.includes("[") || id.includes("]")) {
    throw new Error("Identifiant de service invalide.");
  }

  const url = new URL(`/gig/${encodeURIComponent(id)}`, SERVICE_SHARE_BASE_URL);
  if (service.userId) url.searchParams.set("userId", service.userId);
  return url.toString();
};

export const createServiceShareCaption = (service: MarketplaceServiceSummary) => {
  const serviceLink = createServiceShareLink(service);
  const profileLink = service.userId
    ? `${SERVICE_SHARE_BASE_URL}/artist-profile?id=${encodeURIComponent(service.userId)}`
    : null;
  const rating = getServiceRating(service);
  const details = [
    service.category ? `Catégorie : ${service.category}` : null,
    getServicePriceLabel(service),
    rating ? `Note : ${rating.value}/5 (${rating.count} avis)` : "Nouveau service",
  ];

  return [
    service.title || "Découvrez ce service",
    service.description || null,
    `Prestataire : ${service.providerName || "InEvent"}`,
    ...details,
    profileLink ? `Profil : ${profileLink}` : null,
    `Service : ${serviceLink}`,
  ]
    .filter(Boolean)
    .join("\n");
};
