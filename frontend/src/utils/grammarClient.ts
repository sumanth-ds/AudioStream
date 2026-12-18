export interface GrammarCorrectionItem {
  rule_id: string;
  category: string;
  offset: number;
  length: number;
  original: string;
  replacement: string;
  message: string;
  confidence: number;
  source: string;
}

export interface GrammarCorrectionResult {
  original_text: string;
  normalized_text: string;
  corrected_text: string;
  language: string;
  language_confidence: number;
  applied_corrections: GrammarCorrectionItem[];
  used_fallback: boolean;
  fallback_reason?: string | null;
}

export async function correctTranscriptGrammar(
  text: string,
  languageHint?: string
): Promise<GrammarCorrectionResult> {
  const response = await fetch("/api/grammar/correct", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      language_hint: languageHint && languageHint !== "auto" ? languageHint : null,
    }),
  });

  if (!response.ok) {
    throw new Error(`Grammar check failed (${response.status})`);
  }

  return (await response.json()) as GrammarCorrectionResult;
}
