import type { ScholarshipRecord, StudentProfileRecord } from "./types.ts";

const STOP_WORDS = new Set([
  "a", "about", "above", "after", "again", "against", "all", "am", "an", "and", "any", "are", "as", "at",
  "be", "because", "been", "before", "being", "below", "between", "both", "but", "by", "can", "could",
  "did", "do", "does", "doing", "down", "during", "each", "few", "for", "from", "further", "had", "has",
  "have", "having", "he", "her", "here", "hers", "herself", "him", "himself", "his", "how", "i", "if", "in",
  "into", "is", "it", "its", "itself", "just", "me", "more", "most", "my", "myself", "no", "nor", "not",
  "now", "of", "off", "on", "once", "only", "or", "other", "our", "ours", "ourselves", "out", "over", "own",
  "same", "she", "should", "so", "some", "such", "than", "that", "the", "their", "theirs", "them",
  "themselves", "then", "there", "these", "they", "this", "those", "through", "to", "too", "under",
  "until", "up", "very", "was", "we", "were", "what", "when", "where", "which", "while", "who", "whom",
  "why", "will", "with", "you", "your", "yours", "yourself", "yourselves",
]);

function tokenize(text: string): string[] {
  const matches = text.toLowerCase().match(/[a-z0-9]{2,}/g) ?? [];
  return matches.filter((token) => !STOP_WORDS.has(token));
}

function computeCosineSimilarities(queryText: string, docTexts: string[]): number[] {
  const docs = [tokenize(queryText), ...docTexts.map(tokenize)];
  const docCount = docs.length;
  const df = new Map<string, number>();

  for (const tokens of docs) {
    const unique = new Set(tokens);
    for (const term of unique) {
      df.set(term, (df.get(term) ?? 0) + 1);
    }
  }

  if (df.size === 0) {
    return docTexts.map(() => 0);
  }

  const vectors = docs.map((tokens) => {
    const tf = new Map<string, number>();
    for (const token of tokens) {
      tf.set(token, (tf.get(token) ?? 0) + 1);
    }
    const vec = new Map<string, number>();
    let normSq = 0;
    for (const [term, count] of tf.entries()) {
      const idf = Math.log((1 + docCount) / (1 + (df.get(term) ?? 0))) + 1;
      const weight = count * idf;
      vec.set(term, weight);
      normSq += weight * weight;
    }
    const norm = Math.sqrt(normSq);
    if (norm > 0) {
      for (const [term, weight] of vec.entries()) {
        vec.set(term, weight / norm);
      }
    }
    return vec;
  });

  const queryVec = vectors[0];
  return vectors.slice(1).map((docVec) => {
    let dot = 0;
    for (const [term, weight] of queryVec.entries()) {
      const other = docVec.get(term);
      if (other !== undefined) {
        dot += weight * other;
      }
    }
    return dot;
  });
}

function containsCaseInsensitive(allowed: string[], value: string | null): boolean {
  if (!allowed || allowed.length === 0) return true;
  if (!value) return false;
  const target = value.toLowerCase();
  return allowed.some((item) => item.toLowerCase() === target);
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export type RankedRecommendation = {
  scholarship: ScholarshipRecord;
  relevance_score: number;
  eligibility_status: string;
  matching_criteria: string[];
  missing_requirements: string[];
  explanation: string;
};

export function rankScholarships(
  profile: Pick<
    StudentProfileRecord,
    "faculty" | "department" | "academic_level" | "cgpa" | "financial_need_category" | "scholarship_interests" | "achievements"
  >,
  scholarships: ScholarshipRecord[],
): RankedRecommendation[] {
  const today = todayIsoDate();
  const eligible = scholarships.filter((scholarship) => {
    if (scholarship.scholarship_status !== "active") return false;
    if (scholarship.application_deadline && scholarship.application_deadline < today) return false;
    return true;
  });

  if (eligible.length === 0) return [];

  const studentText = [
    ...(profile.scholarship_interests ?? []),
    ...(profile.achievements ?? []),
    profile.faculty ?? "",
    profile.department ?? "",
  ]
    .join(" ")
    .trim();

  const docTexts = eligible.map((item) =>
    [item.name, item.description, item.category, item.funding_type].join(" "),
  );
  const similarities = computeCosineSimilarities(studentText || "scholarship opportunity", docTexts);

  const results: RankedRecommendation[] = [];

  for (let i = 0; i < eligible.length; i += 1) {
    const scholarship = eligible[i];
    const textSimilarity = similarities[i] ?? 0;
    const matching: string[] = [];
    const missing: string[] = [];
    const failed: string[] = [];

    if (scholarship.minimum_cgpa !== null && scholarship.minimum_cgpa !== undefined) {
      if (profile.cgpa === null || profile.cgpa === undefined) {
        missing.push(`CGPA (minimum ${scholarship.minimum_cgpa})`);
      } else if (profile.cgpa < scholarship.minimum_cgpa) {
        failed.push(`CGPA below minimum (${scholarship.minimum_cgpa})`);
      } else {
        matching.push("CGPA meets the minimum requirement");
      }
    }

    const checks: [string, string[], string | null][] = [
      ["faculty", scholarship.eligible_faculties, profile.faculty],
      ["department", scholarship.eligible_departments, profile.department],
      ["academic level", scholarship.eligible_levels, profile.academic_level],
    ];

    for (const [label, allowed, actual] of checks) {
      if (allowed && allowed.length > 0) {
        const titled = label.replace(/\b\w/g, (c) => c.toUpperCase());
        if (!actual) {
          missing.push(`${titled} confirmation`);
        } else if (containsCaseInsensitive(allowed, actual)) {
          matching.push(`${titled} is eligible`);
        } else {
          failed.push(`${titled} is not eligible`);
        }
      }
    }

    const need = scholarship.financial_need_requirement;
    if (need) {
      if (!profile.financial_need_category) {
        missing.push("Financial-need category");
      } else if (profile.financial_need_category.toLowerCase() === need.toLowerCase()) {
        matching.push("Financial-need category matches");
      } else {
        failed.push("Financial-need category does not match");
      }
    }

    if (failed.length > 0) continue;

    let score = 35.0;
    if (scholarship.minimum_cgpa !== null && profile.cgpa !== null) score += 20;
    if (scholarship.eligible_faculties.length > 0 && profile.faculty) score += 10;
    if (scholarship.eligible_departments.length > 0 && profile.department) score += 10;
    if (scholarship.eligible_levels.length > 0 && profile.academic_level) score += 10;
    if (need && profile.financial_need_category) score += 5;
    score += Math.min(textSimilarity * 10, 10);

    if (scholarship.application_deadline) {
      const deadlineTime = new Date(`${scholarship.application_deadline}T00:00:00Z`).getTime();
      const nowTime = new Date(`${today}T00:00:00Z`).getTime();
      const daysLeft = Math.floor((deadlineTime - nowTime) / (1000 * 60 * 60 * 24));
      score += daysLeft <= 14 ? 5 : 2;
    }

    score = Math.min(Math.round(score * 10) / 10, 100.0);
    const eligibilityStatus = missing.length > 0 ? "potential" : "eligible";
    const reasons = matching.length > 0 ? matching : ["No mandatory criteria conflict was found"];
    const explanation =
      (missing.length > 0
        ? "Potential match — additional information is required to confirm eligibility. "
        : "Recommended because ") +
      reasons.join("; ").toLowerCase() +
      ".";

    results.push({
      scholarship,
      relevance_score: score,
      eligibility_status: eligibilityStatus,
      matching_criteria: matching,
      missing_requirements: missing,
      explanation,
    });
  }

  return results.sort((a, b) => b.relevance_score - a.relevance_score);
}
