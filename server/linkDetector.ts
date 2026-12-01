import type { StudentProfileRecord } from "./types.ts";

const MAX_BYTES = 2_000_000;
const TIMEOUT_MS = 12_000;
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/124.0 Safari/537.36 ScholarMatchLinkDetector/1.0";

function cleanText(html: string): string {
  const withoutScripts = html.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ");
  let text = withoutScripts.replace(/<[^>]+>/g, " ");
  text = text.replace(/&nbsp;/gi, " ");
  text = text.replace(/&amp;/gi, "&");
  text = text.replace(/\s+/g, " ");
  return text.trim();
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function extractMeta(html: string, ...names: string[]): string | null {
  for (const name of names) {
    const regex = new RegExp(
      `<meta[^>]+(?:property|name)=["']${escapeRegex(name)}["'][^>]+content=["']([\\s\\S]*?)["']`,
      "i",
    );
    const match = html.match(regex);
    if (match?.[1]) {
      return match[1].trim();
    }
  }
  return null;
}

type FetchPageResult =
  | { ok: false; error: string; name?: string; provider?: string; description?: string; text?: string; final_url?: string }
  | { ok: true; name: string; provider: string; description: string; text: string; final_url: string };

async function fetchPage(url: string): Promise<FetchPageResult> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, error: "Enter a full http(s) scholarship link." };
  }

  if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") || !parsed.hostname) {
    return { ok: false, error: "Enter a full http(s) scholarship link." };
  }

  let response: Response;
  try {
    response = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml",
      },
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : "FetchError";
    return { ok: false, error: `Could not reach that link (${name}).` };
  }

  if (response.status >= 400) {
    return { ok: false, error: `That link returned HTTP ${response.status}.` };
  }

  const rawText = await response.text();
  const html = rawText.slice(0, MAX_BYTES);

  let title = extractMeta(html, "og:title", "twitter:title");
  if (!title) {
    const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    title = match?.[1] ? cleanText(match[1]) : null;
  }

  const description = extractMeta(html, "og:description", "description", "twitter:description");
  const text = cleanText(html);
  const domain = parsed.hostname.toLowerCase().replace(/^www\./, "");
  const name = (title || domain || "Scholarship opportunity").trim();
  const summary = (description || text).slice(0, 600).trim();

  return {
    ok: true,
    name: name.slice(0, 200),
    provider: domain || "External provider",
    description: summary || "No description could be extracted from this page.",
    text,
    final_url: response.url || url,
  };
}

function mentions(haystack: string, value: string | null): boolean {
  if (!value) return false;
  const needle = value.toLowerCase().trim();
  if (needle && haystack.includes(needle)) return true;
  const tokens = needle.split(/[^a-z0-9]+/).filter((token) => token.length > 3);
  return tokens.some((token) => haystack.includes(token));
}

function extractMinCgpa(text: string): number | null {
  const match = text.match(/(?:cgpa|c\.?g\.?p\.?a|gpa|cumulative grade point average)[^0-9]{0,24}(\d(?:\.\d+)?)/i);
  return match?.[1] ? Number(match[1]) : null;
}

function extractAmount(text: string): string {
  const match = text.match(
    /(?:₦|NGN|USD|\$|£|€)\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:million|billion|k))?|\d[\d,]*(?:\.\d+)?\s?(?:naira|ngn|usd|dollars|pounds|euros)/i,
  );
  return match?.[0] ? match[0].trim() : "Not specified";
}

export async function analyzeLink(profile: StudentProfileRecord, rawUrl: string) {
  let normalizedUrl = rawUrl.trim();
  if (!normalizedUrl.startsWith("http://") && !normalizedUrl.startsWith("https://")) {
    normalizedUrl = `https://${normalizedUrl}`;
  }

  const page = await fetchPage(normalizedUrl);
  const textLower = (page.text ?? "").toLowerCase();

  let hostFallback = "";
  try {
    hostFallback = new URL(normalizedUrl).hostname;
  } catch {
    hostFallback = "";
  }

  const scholarship = {
    name: page.name || hostFallback || "Scholarship opportunity",
    provider: page.provider || hostFallback || "External provider",
    description: page.description || "No description could be extracted from this page.",
    award_amount: extractAmount(page.text ?? ""),
    category: "External",
    country: null,
    application_url: page.final_url || normalizedUrl,
    source_type: "external",
  };

  if (!page.ok) {
    return {
      matched: false,
      general: true,
      scholarship,
      relevance_score: 0,
      eligibility_status: "general",
      matching_criteria: [],
      missing_requirements: [],
      explanation: page.error || "This link could not be read automatically.",
      error: page.error,
    };
  }

  const matched: string[] = [];
  const missing: string[] = [];

  if (profile.scholarship_interests && profile.scholarship_interests.length > 0) {
    const hits = profile.scholarship_interests.filter((interest) => mentions(textLower, interest));
    if (hits.length > 0) {
      matched.push(`Interests: ${hits.slice(0, 3).join(", ")}`);
    }
  }

  if (profile.faculty && mentions(textLower, profile.faculty)) {
    matched.push(`Faculty (${profile.faculty}) is mentioned`);
  }
  if (profile.department && mentions(textLower, profile.department)) {
    matched.push(`Department (${profile.department}) is mentioned`);
  }
  if (profile.academic_level && mentions(textLower, profile.academic_level)) {
    matched.push(`Academic level (${profile.academic_level}) is mentioned`);
  }

  const minCgpa = extractMinCgpa(page.text);
  if (minCgpa !== null) {
    if (profile.cgpa === null || profile.cgpa === undefined) {
      missing.push(`CGPA (minimum ${minCgpa})`);
    } else if (profile.cgpa >= minCgpa) {
      matched.push(`CGPA ${profile.cgpa} meets the minimum (${minCgpa})`);
    } else {
      missing.push(`CGPA below the minimum (${minCgpa})`);
    }
  }

  if ((!profile.scholarship_interests || profile.scholarship_interests.length === 0) && !profile.faculty && !profile.department) {
    missing.push("Profile details to match against");
  }

  const score = Math.max(0, Math.min(30 + matched.length * 18 - missing.length * 10, 100));
  const isMatch = matched.length > 0 && !missing.some((item) => item.includes("below"));

  const explanation = isMatch
    ? `Matched to your profile because ${matched.join("; ").toLowerCase()}.`
    : "No profile-specific requirement was detected on this page, so it is recommended as a general opportunity. Verify the details with the provider before applying.";

  const eligibilityStatus = isMatch ? (missing.length > 0 ? "potential" : "eligible") : "general";

  return {
    matched: isMatch,
    general: !isMatch,
    scholarship,
    relevance_score: Math.round(score),
    eligibility_status: eligibilityStatus,
    matching_criteria: matched,
    missing_requirements: missing,
    explanation,
  };
}
