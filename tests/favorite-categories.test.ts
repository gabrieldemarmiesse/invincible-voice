import { describe, expect, it } from "vitest";
import { FAVORITE_CATEGORIES, groupFavorites, isFavoriteCategory } from "@/lib/favorite-categories";

describe("Favorite categories", () => {
  it("groups sentences in the requested order without losing any", () => {
    const items = [
      { id: "one", category: "divers" },
      { id: "two", category: "loisirs" },
      { id: "three", category: "urgence" },
      { id: "four", category: "aides_frequentes" },
    ];
    const groups = groupFavorites(items);
    expect(groups.map((group) => group.label)).toEqual(["Urgence", "Aides fréquentes", "Loisirs", "Divers"]);
    expect(groups.map((group) => group.items.map((item) => item.id))).toEqual([["three"], ["four"], ["two"], ["one"]]);
  });

  it("accepts only the four supported categories", () => {
    for (const category of FAVORITE_CATEGORIES) expect(isFavoriteCategory(category.value)).toBe(true);
    expect(isFavoriteCategory("unknown")).toBe(false);
    expect(groupFavorites([{ category: "unknown" }]).find((group) => group.value === "divers")?.items).toHaveLength(1);
  });
});