const API_URL = import.meta.env.VITE_API_URL ?? "/api";

export type User = { id: number; full_name: string; email: string; role: "student" | "admin" };
export type Profile = {
  full_name: string;
  email: string;
  matric_number: string | null;
  faculty: string | null;
  department: string | null;
  academic_level: string | null;
  cgpa: number | null;
  financial_need_category: string | null;
  scholarship_interests: string[];
  achievements: string[];
  profile_completion: number;
  recommendations_ready: boolean;
  missing_recommendation_fields: string[];
};
export type Scholarship = {
  id: number;
  name: string;
  provider: string;
  logo_url: string | null;
  description: string;
  award_amount: string;
  funding_type: string;
  category: string;
  country: string | null;
  source_type: string | null;
  eligible_faculties: string[];
  eligible_departments: string[];
  eligible_levels: string[];
  minimum_cgpa: number | null;
  financial_need_requirement: string | null;
  required_documents: string[];
  other_requirements?: string[];
  application_deadline: string | null;
  application_url: string | null;
  verification_status: string;
  scholarship_status: string;
  relevance_score?: number;
  eligibility_status?: string;
  matching_criteria?: string[];
  missing_requirements?: string[];
  explanation?: string;
};
export type Application = {
  id: number;
  scholarship_id: number;
  application_status: string;
  notes: string | null;
  scholarship: Scholarship;
};
export type Notification = {
  id: number;
  title: string;
  message: string;
  notification_type: string;
  is_read: boolean;
  created_at: string;
};
export type DetectResult = {
  matched: boolean;
  general: boolean;
  scholarship: {
    name: string;
    provider: string;
    description: string;
    award_amount: string;
    category: string;
    country: string | null;
    application_url: string | null;
  };
  relevance_score: number;
  eligibility_status: string;
  matching_criteria: string[];
  missing_requirements: string[];
  explanation: string;
  error?: string;
};
export type VerifyEmailResponse = {
  message: string;
  verified: boolean;
  access_token?: string;
  user?: User;
};

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem("scholarmatch-token");
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers,
      },
    });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(`Cannot reach the ScholarMatch API at ${API_URL}.`);
    }
    throw error;
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { detail?: string } | null;
    throw new Error(body?.detail ?? `Request failed (${response.status})`);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export async function registerUser(payload: { full_name: string; email: string; password: string }) {
  return api<{
    message: string;
    email_sent: boolean;
    auto_verified?: boolean;
    access_token?: string;
    user?: User;
  }>("/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function resendVerificationEmail(email: string) {
  return api<{ message: string }>("/auth/resend-verification", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export async function verifyEmail(token: string) {
  return api<VerifyEmailResponse>(`/auth/verify-email?token=${encodeURIComponent(token)}`, {
    method: "GET",
  });
}
