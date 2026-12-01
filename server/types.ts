export type Role = "student" | "admin";

export type UserRecord = {
  id: number;
  full_name: string;
  email: string;
  password_hash: string;
  role: Role;
  created_at: string;
  last_login_at: string | null;
  last_activity_at: string | null;
  email_verified: boolean;
  email_verified_at: string | null;
  verification_token_hash: string | null;
  verification_token_expires_at: string | null;
  verification_email_sent_at: string | null;
  email_notifications_enabled: boolean;
  inactivity_reminders_enabled: boolean;
  scholarship_alerts_enabled: boolean;
};

export type StudentProfileRecord = {
  id: number;
  user_id: number;
  matric_number: string | null;
  faculty: string | null;
  department: string | null;
  academic_level: string | null;
  cgpa: number | null;
  financial_need_category: string | null;
  scholarship_interests: string[];
  achievements: string[];
  profile_completion: number;
};

export type ScholarshipRecord = {
  id: number;
  name: string;
  provider: string;
  logo_url: string | null;
  description: string;
  award_amount: string;
  funding_type: string;
  category: string;
  country: string | null;
  source_type: string;
  eligible_faculties: string[];
  eligible_departments: string[];
  eligible_levels: string[];
  minimum_cgpa: number | null;
  financial_need_requirement: string | null;
  other_requirements: string[];
  required_documents: string[];
  application_deadline: string | null;
  application_url: string | null;
  verification_status: string;
  scholarship_status: string;
  created_at: string;
  updated_at: string;
};

export type SavedScholarshipRecord = {
  id: number;
  student_id: number;
  scholarship_id: number;
  saved_at: string;
};

export type ApplicationRecord = {
  id: number;
  student_id: number;
  scholarship_id: number;
  application_status: string;
  application_date: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type RecommendationRecord = {
  id: number;
  student_id: number;
  scholarship_id: number;
  relevance_score: number;
  eligibility_status: string;
  explanation: string;
  matching_criteria: string[];
  missing_requirements: string[];
  generated_at: string;
  model_version: string;
};

export type NotificationRecord = {
  id: number;
  user_id: number;
  title: string;
  message: string;
  notification_type: string;
  is_read: boolean;
  created_at: string;
};

export type EmailLogRecord = {
  id: number;
  student_id: number;
  email_type: string;
  inactivity_days: number;
  subject: string;
  sent_at: string;
  delivery_status: string;
  error_message: string | null;
};

export type AuditLogRecord = {
  id: number;
  admin_id: number;
  action: string;
  entity: string;
  entity_id: number | null;
  created_at: string;
};
