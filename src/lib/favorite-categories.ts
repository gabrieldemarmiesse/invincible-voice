export const FAVORITE_CATEGORIES = [
  { value: "urgence", label: "Urgence" },
  { value: "aides_frequentes", label: "Aides fréquentes" },
  { value: "loisirs", label: "Loisirs" },
  { value: "divers", label: "Divers" },
] as const;

export type FavoriteCategory = (typeof FAVORITE_CATEGORIES)[number]["value"];

export function isFavoriteCategory(value: string): value is FavoriteCategory {
  return FAVORITE_CATEGORIES.some((category) => category.value === value);
}

export function groupFavorites<T extends { category: string }>(items: T[]) {
  return FAVORITE_CATEGORIES.map((category) => ({
    ...category,
    items: items.filter((item) => (isFavoriteCategory(item.category) ? item.category : "divers") === category.value),
  }));
}