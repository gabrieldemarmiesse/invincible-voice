import { describe, expect, it } from "vitest";
import { chatRequestSchema, expandRequestSchema } from "@/lib/ai-input";
import { germanLanguageInstruction, LANGUAGE_CODES } from "@/lib/languages";

describe("discussion languages", () => {
  it.each(LANGUAGE_CODES)("accepts %s in both speaking modes", (lang) => {
    expect(expandRequestSchema.parse({ keywords: "Wasser bitte", lang }).lang).toBe(lang);
    expect(chatRequestSchema.parse({ messages: [{ role: "user", content: "Wie geht es dir?" }], lang }).lang).toBe(lang);
  });
  it("requires German output even for reference documents or input in another language", () => {
    const instruction = germanLanguageInstruction("de");
    expect(instruction).toContain("uniquement EN ALLEMAND");
    expect(instruction).toContain("première personne (ich)");
    expect(instruction).toContain("dans une autre langue");
    expect(germanLanguageInstruction("fr")).toBe("");
    expect(germanLanguageInstruction("en")).toBe("");
  });
  it("still rejects unsupported languages", () => {
    expect(expandRequestSchema.safeParse({ keywords: "test", lang: "es" }).success).toBe(false);
    expect(chatRequestSchema.safeParse({ messages: [{ role: "user", content: "test" }], lang: "es" }).success).toBe(false);
  });
});