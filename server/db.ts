import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { createSeedScholarships } from "./seedData.ts";
import type {
  ApplicationRecord,
  EmailLogRecord,
  NotificationRecord,
  RecommendationRecord,
  Role,
  SavedScholarshipRecord,
  ScholarshipRecord,
  StudentProfileRecord,
  UserRecord,
} from "./types.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultDataDir = path.resolve(__dirname, "..", "data");
const dbPath = process.env.DATABASE_PATH
  ? path.resolve(process.env.DATABASE_PATH)
  : path.join(defaultDataDir, "scholarmatch.db");

fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_login_at TEXT,
    last_activity_at TEXT,
    email_verified INTEGER NOT NULL DEFAULT 0,
    email_verified_at TEXT,
    verification_token_hash TEXT,
    verification_token_expires_at TEXT,
    verification_email_sent_at TEXT,
    email_notifications_enabled INTEGER NOT NULL DEFAULT 1,
    inactivity_reminders_enabled INTEGER NOT NULL DEFAULT 1,
    scholarship_alerts_enabled INTEGER NOT NULL DEFAULT 1
  );

  CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
  CREATE INDEX IF NOT EXISTS idx_users_verification_token_hash ON users(verification_token_hash);

  CREATE TABLE IF NOT EXISTS student_profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    matric_number TEXT,
    faculty TEXT,
    department TEXT,
    academic_level TEXT,
    cgpa REAL,
    financial_need_category TEXT,
    scholarship_interests_json TEXT NOT NULL DEFAULT '[]',
    achievements_json TEXT NOT NULL DEFAULT '[]',
    profile_completion INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS scholarships (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    provider TEXT NOT NULL,
    logo_url TEXT,
    description TEXT NOT NULL,
    award_amount TEXT NOT NULL,
    funding_type TEXT NOT NULL,
    category TEXT NOT NULL,
    country TEXT,
    source_type TEXT NOT NULL,
    eligible_faculties_json TEXT NOT NULL DEFAULT '[]',
    eligible_departments_json TEXT NOT NULL DEFAULT '[]',
    eligible_levels_json TEXT NOT NULL DEFAULT '[]',
    minimum_cgpa REAL,
    financial_need_requirement TEXT,
    other_requirements_json TEXT NOT NULL DEFAULT '[]',
    required_documents_json TEXT NOT NULL DEFAULT '[]',
    application_deadline TEXT,
    application_url TEXT,
    verification_status TEXT NOT NULL,
    scholarship_status TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS saved_scholarships (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    scholarship_id INTEGER NOT NULL REFERENCES scholarships(id) ON DELETE CASCADE,
    saved_at TEXT NOT NULL,
    UNIQUE(student_id, scholarship_id)
  );

  CREATE TABLE IF NOT EXISTS applications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    scholarship_id INTEGER NOT NULL REFERENCES scholarships(id) ON DELETE CASCADE,
    application_status TEXT NOT NULL,
    application_date TEXT,
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(student_id, scholarship_id)
  );

  CREATE TABLE IF NOT EXISTS recommendations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    scholarship_id INTEGER NOT NULL REFERENCES scholarships(id) ON DELETE CASCADE,
    relevance_score REAL NOT NULL,
    eligibility_status TEXT NOT NULL,
    explanation TEXT NOT NULL,
    matching_criteria_json TEXT NOT NULL DEFAULT '[]',
    missing_requirements_json TEXT NOT NULL DEFAULT '[]',
    generated_at TEXT NOT NULL,
    model_version TEXT NOT NULL,
    UNIQUE(student_id, scholarship_id)
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    notification_type TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS email_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    email_type TEXT NOT NULL,
    inactivity_days INTEGER NOT NULL DEFAULT 0,
    subject TEXT NOT NULL,
    sent_at TEXT NOT NULL,
    delivery_status TEXT NOT NULL,
    error_message TEXT
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    admin_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    action TEXT NOT NULL,
    entity TEXT NOT NULL,
    entity_id INTEGER,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS student_activities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    activity_type TEXT NOT NULL,
    description TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_student_activities_student_id ON student_activities(student_id, created_at DESC);
`);

function parseStringArray(raw: unknown): string[] {
  if (typeof raw !== "string" || !raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((item) => String(item)) : [];
  } catch {
    return [];
  }
}

type UserRow = {
  id: number;
  full_name: string;
  email: string;
  password_hash: string;
  role: string;
  created_at: string;
  last_login_at: string | null;
  last_activity_at: string | null;
  email_verified: number;
  email_verified_at: string | null;
  verification_token_hash: string | null;
  verification_token_expires_at: string | null;
  verification_email_sent_at: string | null;
  email_notifications_enabled: number;
  inactivity_reminders_enabled: number;
  scholarship_alerts_enabled: number;
};

function mapUserRow(row: UserRow): UserRecord {
  return {
    id: row.id,
    full_name: row.full_name,
    email: row.email,
    password_hash: row.password_hash,
    role: row.role === "admin" ? "admin" : "student",
    created_at: row.created_at,
    last_login_at: row.last_login_at,
    last_activity_at: row.last_activity_at,
    email_verified: Boolean(row.email_verified),
    email_verified_at: row.email_verified_at,
    verification_token_hash: row.verification_token_hash,
    verification_token_expires_at: row.verification_token_expires_at,
    verification_email_sent_at: row.verification_email_sent_at,
    email_notifications_enabled: Boolean(row.email_notifications_enabled),
    inactivity_reminders_enabled: Boolean(row.inactivity_reminders_enabled),
    scholarship_alerts_enabled: Boolean(row.scholarship_alerts_enabled),
  };
}

type ProfileRow = {
  id: number;
  user_id: number;
  matric_number: string | null;
  faculty: string | null;
  department: string | null;
  academic_level: string | null;
  cgpa: number | null;
  financial_need_category: string | null;
  scholarship_interests_json: string;
  achievements_json: string;
  profile_completion: number;
};

function mapProfileRow(row: ProfileRow): StudentProfileRecord {
  return {
    id: row.id,
    user_id: row.user_id,
    matric_number: row.matric_number,
    faculty: row.faculty,
    department: row.department,
    academic_level: row.academic_level,
    cgpa: row.cgpa,
    financial_need_category: row.financial_need_category,
    scholarship_interests: parseStringArray(row.scholarship_interests_json),
    achievements: parseStringArray(row.achievements_json),
    profile_completion: row.profile_completion,
  };
}

type ScholarshipRow = {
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
  eligible_faculties_json: string;
  eligible_departments_json: string;
  eligible_levels_json: string;
  minimum_cgpa: number | null;
  financial_need_requirement: string | null;
  other_requirements_json: string;
  required_documents_json: string;
  application_deadline: string | null;
  application_url: string | null;
  verification_status: string;
  scholarship_status: string;
  created_at: string;
  updated_at: string;
};

function mapScholarshipRow(row: ScholarshipRow): ScholarshipRecord {
  return {
    id: row.id,
    name: row.name,
    provider: row.provider,
    logo_url: row.logo_url,
    description: row.description,
    award_amount: row.award_amount,
    funding_type: row.funding_type,
    category: row.category,
    country: row.country,
    source_type: row.source_type,
    eligible_faculties: parseStringArray(row.eligible_faculties_json),
    eligible_departments: parseStringArray(row.eligible_departments_json),
    eligible_levels: parseStringArray(row.eligible_levels_json),
    minimum_cgpa: row.minimum_cgpa,
    financial_need_requirement: row.financial_need_requirement,
    other_requirements: parseStringArray(row.other_requirements_json),
    required_documents: parseStringArray(row.required_documents_json),
    application_deadline: row.application_deadline,
    application_url: row.application_url,
    verification_status: row.verification_status,
    scholarship_status: row.scholarship_status,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

type RecommendationRow = {
  id: number;
  student_id: number;
  scholarship_id: number;
  relevance_score: number;
  eligibility_status: string;
  explanation: string;
  matching_criteria_json: string;
  missing_requirements_json: string;
  generated_at: string;
  model_version: string;
};

function mapRecommendationRow(row: RecommendationRow): RecommendationRecord {
  return {
    id: row.id,
    student_id: row.student_id,
    scholarship_id: row.scholarship_id,
    relevance_score: row.relevance_score,
    eligibility_status: row.eligibility_status,
    explanation: row.explanation,
    matching_criteria: parseStringArray(row.matching_criteria_json),
    missing_requirements: parseStringArray(row.missing_requirements_json),
    generated_at: row.generated_at,
    model_version: row.model_version,
  };
}

type NotificationRow = {
  id: number;
  user_id: number;
  title: string;
  message: string;
  notification_type: string;
  is_read: number;
  created_at: string;
};

function mapNotificationRow(row: NotificationRow): NotificationRecord {
  return {
    id: row.id,
    user_id: row.user_id,
    title: row.title,
    message: row.message,
    notification_type: row.notification_type,
    is_read: Boolean(row.is_read),
    created_at: row.created_at,
  };
}

// --- Seed scholarships on startup if missing ---
const insertSeedScholarshipStmt = db.prepare(`
  INSERT OR IGNORE INTO scholarships (
    id, name, provider, logo_url, description, award_amount, funding_type, category,
    country, source_type, eligible_faculties_json, eligible_departments_json,
    eligible_levels_json, minimum_cgpa, financial_need_requirement,
    other_requirements_json, required_documents_json, application_deadline,
    application_url, verification_status, scholarship_status, created_at, updated_at
  ) VALUES (
    ?, ?, ?, ?, ?, ?, ?, ?,
    ?, ?, ?, ?,
    ?, ?, ?,
    ?, ?, ?,
    ?, ?, ?, ?, ?
  )
`);

const seedAllScholarships = db.transaction((items: ScholarshipRecord[]) => {
  for (const s of items) {
    insertSeedScholarshipStmt.run(
      s.id,
      s.name,
      s.provider,
      s.logo_url,
      s.description,
      s.award_amount,
      s.funding_type,
      s.category,
      s.country,
      s.source_type,
      JSON.stringify(s.eligible_faculties ?? []),
      JSON.stringify(s.eligible_departments ?? []),
      JSON.stringify(s.eligible_levels ?? []),
      s.minimum_cgpa,
      s.financial_need_requirement,
      JSON.stringify(s.other_requirements ?? []),
      JSON.stringify(s.required_documents ?? []),
      s.application_deadline,
      s.application_url,
      s.verification_status,
      s.scholarship_status,
      s.created_at,
      s.updated_at,
    );
  }
});

seedAllScholarships(createSeedScholarships());

// --- Prepared Statements ---
const findUserByEmailStmt = db.prepare("SELECT * FROM users WHERE email = ?");
const findUserByIdStmt = db.prepare("SELECT * FROM users WHERE id = ?");
const findUserByVerificationHashStmt = db.prepare("SELECT * FROM users WHERE verification_token_hash = ?");
const listUsersByRoleStmt = db.prepare("SELECT * FROM users WHERE role = ? ORDER BY created_at DESC");
const countUsersByRoleStmt = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = ?");
const hasAnyAdminStmt = db.prepare("SELECT 1 FROM users WHERE role = 'admin' LIMIT 1");

const insertUserStmt = db.prepare(`
  INSERT INTO users (
    full_name, email, password_hash, role, created_at, last_login_at, last_activity_at,
    email_verified, email_verified_at, verification_token_hash, verification_token_expires_at,
    verification_email_sent_at, email_notifications_enabled, inactivity_reminders_enabled,
    scholarship_alerts_enabled
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const updateUserStmt = db.prepare(`
  UPDATE users SET
    full_name = ?,
    password_hash = ?,
    role = ?,
    last_login_at = ?,
    last_activity_at = ?,
    email_verified = ?,
    email_verified_at = ?,
    verification_token_hash = ?,
    verification_token_expires_at = ?,
    verification_email_sent_at = ?,
    email_notifications_enabled = ?,
    inactivity_reminders_enabled = ?,
    scholarship_alerts_enabled = ?
  WHERE id = ?
`);

const findProfileByUserIdStmt = db.prepare("SELECT * FROM student_profiles WHERE user_id = ?");
const insertProfileStmt = db.prepare(`
  INSERT INTO student_profiles (
    user_id, matric_number, faculty, department, academic_level, cgpa,
    financial_need_category, scholarship_interests_json, achievements_json, profile_completion
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
const updateProfileStmt = db.prepare(`
  UPDATE student_profiles SET
    matric_number = ?,
    faculty = ?,
    department = ?,
    academic_level = ?,
    cgpa = ?,
    financial_need_category = ?,
    scholarship_interests_json = ?,
    achievements_json = ?,
    profile_completion = ?
  WHERE user_id = ?
`);

const listAllScholarshipsStmt = db.prepare("SELECT * FROM scholarships");
const findScholarshipByIdStmt = db.prepare("SELECT * FROM scholarships WHERE id = ?");
const insertScholarshipStmt = db.prepare(`
  INSERT INTO scholarships (
    name, provider, logo_url, description, award_amount, funding_type, category,
    country, source_type, eligible_faculties_json, eligible_departments_json,
    eligible_levels_json, minimum_cgpa, financial_need_requirement,
    other_requirements_json, required_documents_json, application_deadline,
    application_url, verification_status, scholarship_status, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
const updateScholarshipStmt = db.prepare(`
  UPDATE scholarships SET
    name = ?,
    provider = ?,
    logo_url = ?,
    description = ?,
    award_amount = ?,
    funding_type = ?,
    category = ?,
    country = ?,
    source_type = ?,
    eligible_faculties_json = ?,
    eligible_departments_json = ?,
    eligible_levels_json = ?,
    minimum_cgpa = ?,
    financial_need_requirement = ?,
    other_requirements_json = ?,
    required_documents_json = ?,
    application_deadline = ?,
    application_url = ?,
    verification_status = ?,
    scholarship_status = ?,
    updated_at = ?
  WHERE id = ?
`);
const deleteScholarshipStmt = db.prepare("DELETE FROM scholarships WHERE id = ?");

const findSavedStmt = db.prepare("SELECT * FROM saved_scholarships WHERE student_id = ? AND scholarship_id = ?");
const insertSavedStmt = db.prepare("INSERT OR IGNORE INTO saved_scholarships (student_id, scholarship_id, saved_at) VALUES (?, ?, ?)");
const deleteSavedStmt = db.prepare("DELETE FROM saved_scholarships WHERE student_id = ? AND scholarship_id = ?");
const listSavedForStudentStmt = db.prepare("SELECT * FROM saved_scholarships WHERE student_id = ? ORDER BY saved_at DESC");
const countSavedStmt = db.prepare("SELECT COUNT(*) AS count FROM saved_scholarships");

const findApplicationByIdStmt = db.prepare("SELECT * FROM applications WHERE id = ?");
const findApplicationByPairStmt = db.prepare("SELECT * FROM applications WHERE student_id = ? AND scholarship_id = ?");
const listApplicationsForStudentStmt = db.prepare("SELECT * FROM applications WHERE student_id = ? ORDER BY created_at DESC");
const listAllApplicationsStmt = db.prepare("SELECT * FROM applications ORDER BY created_at DESC");
const insertApplicationStmt = db.prepare(`
  INSERT INTO applications (
    student_id, scholarship_id, application_status, application_date, notes, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?)
`);
const updateApplicationStmt = db.prepare(`
  UPDATE applications SET
    application_status = ?,
    application_date = ?,
    notes = ?,
    updated_at = ?
  WHERE id = ?
`);
const countApplicationsStmt = db.prepare("SELECT COUNT(*) AS count FROM applications");

const upsertRecommendationStmt = db.prepare(`
  INSERT INTO recommendations (
    student_id, scholarship_id, relevance_score, eligibility_status, explanation,
    matching_criteria_json, missing_requirements_json, generated_at, model_version
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(student_id, scholarship_id) DO UPDATE SET
    relevance_score = excluded.relevance_score,
    eligibility_status = excluded.eligibility_status,
    explanation = excluded.explanation,
    matching_criteria_json = excluded.matching_criteria_json,
    missing_requirements_json = excluded.missing_requirements_json,
    generated_at = excluded.generated_at,
    model_version = excluded.model_version
`);
const listRecommendationsForStudentStmt = db.prepare("SELECT * FROM recommendations WHERE student_id = ? ORDER BY relevance_score DESC, generated_at DESC");
const listRecommendationsHistoryStmt = db.prepare("SELECT * FROM recommendations WHERE student_id = ? ORDER BY generated_at DESC");
const countRecommendationsStmt = db.prepare("SELECT COUNT(*) AS count FROM recommendations");

const insertNotificationStmt = db.prepare(`
  INSERT INTO notifications (user_id, title, message, notification_type, is_read, created_at)
  VALUES (?, ?, ?, ?, ?, ?)
`);
const listNotificationsForUserStmt = db.prepare("SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC");

const insertEmailLogStmt = db.prepare(`
  INSERT INTO email_logs (student_id, email_type, inactivity_days, subject, sent_at, delivery_status, error_message)
  VALUES (?, ?, ?, ?, ?, ?, ?)
`);
const hasSentEmailTypeStmt = db.prepare(`
  SELECT 1 FROM email_logs WHERE student_id = ? AND email_type = ? AND delivery_status = 'sent' LIMIT 1
`);
const listEmailLogsPagedStmt = db.prepare("SELECT * FROM email_logs ORDER BY sent_at DESC, id DESC LIMIT ? OFFSET ?");
const countEmailLogsStmt = db.prepare("SELECT COUNT(*) AS count FROM email_logs");
const countEmailLogsByStatusStmt = db.prepare("SELECT COUNT(*) AS count FROM email_logs WHERE delivery_status = ?");

const insertAuditStmt = db.prepare(`
  INSERT INTO audit_logs (admin_id, action, entity, entity_id, created_at)
  VALUES (?, ?, ?, ?, ?)
`);

const insertStudentActivityStmt = db.prepare(`
  INSERT INTO student_activities (student_id, activity_type, description, created_at)
  VALUES (?, ?, ?, ?)
`);

const listStudentActivitiesStmt = db.prepare(`
  SELECT id, student_id, activity_type, description, created_at
  FROM student_activities
  WHERE student_id = ?
  ORDER BY created_at DESC, id DESC
  LIMIT ?
`);

// --- Exported DB API ---
export function findUserByEmail(email: string): UserRecord | undefined {
  const row = findUserByEmailStmt.get(email.trim().toLowerCase()) as UserRow | undefined;
  return row ? mapUserRow(row) : undefined;
}

export function findUserById(id: number): UserRecord | undefined {
  const row = findUserByIdStmt.get(id) as UserRow | undefined;
  return row ? mapUserRow(row) : undefined;
}

export function findUserByVerificationTokenHash(hash: string): UserRecord | undefined {
  const row = findUserByVerificationHashStmt.get(hash) as UserRow | undefined;
  return row ? mapUserRow(row) : undefined;
}

export function listUsersByRole(role: Role): UserRecord[] {
  const rows = listUsersByRoleStmt.all(role) as UserRow[];
  return rows.map(mapUserRow);
}

export function countUsersByRole(role: Role): number {
  const row = countUsersByRoleStmt.get(role) as { count: number };
  return row.count;
}

export function hasAnyAdmin(): boolean {
  return Boolean(hasAnyAdminStmt.get());
}

export function createUser(user: Omit<UserRecord, "id">): UserRecord {
  const info = insertUserStmt.run(
    user.full_name,
    user.email.trim().toLowerCase(),
    user.password_hash,
    user.role,
    user.created_at,
    user.last_login_at,
    user.last_activity_at,
    user.email_verified ? 1 : 0,
    user.email_verified_at,
    user.verification_token_hash,
    user.verification_token_expires_at,
    user.verification_email_sent_at,
    user.email_notifications_enabled ? 1 : 0,
    user.inactivity_reminders_enabled ? 1 : 0,
    user.scholarship_alerts_enabled ? 1 : 0,
  );
  return { ...user, id: Number(info.lastInsertRowid) };
}

const createStudentTx = db.transaction((
  user: Omit<UserRecord, "id">,
  welcomeNotification: { title: string; message: string; notificationType: string },
) => {
  const createdUser = createUser(user);
  insertProfileStmt.run(
    createdUser.id,
    null,
    null,
    null,
    null,
    null,
    null,
    "[]",
    "[]",
    0,
  );
  insertNotificationStmt.run(
    createdUser.id,
    welcomeNotification.title,
    welcomeNotification.message,
    welcomeNotification.notificationType,
    0,
    user.created_at,
  );
  insertStudentActivityStmt.run(
    createdUser.id,
    "account_created",
    "Created student account on LASU ScholarMatch",
    user.created_at,
  );
  return createdUser;
});

export function createStudentAccount(
  user: Omit<UserRecord, "id">,
  welcomeNotification: { title: string; message: string; notificationType: string },
): UserRecord {
  return createStudentTx(user, welcomeNotification);
}

export function updateUser(user: UserRecord): void {
  updateUserStmt.run(
    user.full_name,
    user.password_hash,
    user.role,
    user.last_login_at,
    user.last_activity_at,
    user.email_verified ? 1 : 0,
    user.email_verified_at,
    user.verification_token_hash,
    user.verification_token_expires_at,
    user.verification_email_sent_at,
    user.email_notifications_enabled ? 1 : 0,
    user.inactivity_reminders_enabled ? 1 : 0,
    user.scholarship_alerts_enabled ? 1 : 0,
    user.id,
  );
}

export function findProfileByUserId(userId: number): StudentProfileRecord | null {
  const row = findProfileByUserIdStmt.get(userId) as ProfileRow | undefined;
  return row ? mapProfileRow(row) : null;
}

export function saveProfile(profile: StudentProfileRecord): void {
  updateProfileStmt.run(
    profile.matric_number,
    profile.faculty,
    profile.department,
    profile.academic_level,
    profile.cgpa,
    profile.financial_need_category,
    JSON.stringify(profile.scholarship_interests ?? []),
    JSON.stringify(profile.achievements ?? []),
    profile.profile_completion,
    profile.user_id,
  );
}

export function listAllScholarships(): ScholarshipRecord[] {
  const rows = listAllScholarshipsStmt.all() as ScholarshipRow[];
  return rows.map(mapScholarshipRow);
}

export function findScholarshipById(id: number): ScholarshipRecord | undefined {
  const row = findScholarshipByIdStmt.get(id) as ScholarshipRow | undefined;
  return row ? mapScholarshipRow(row) : undefined;
}

export function createScholarship(s: Omit<ScholarshipRecord, "id">): ScholarshipRecord {
  const info = insertScholarshipStmt.run(
    s.name,
    s.provider,
    s.logo_url,
    s.description,
    s.award_amount,
    s.funding_type,
    s.category,
    s.country,
    s.source_type,
    JSON.stringify(s.eligible_faculties ?? []),
    JSON.stringify(s.eligible_departments ?? []),
    JSON.stringify(s.eligible_levels ?? []),
    s.minimum_cgpa,
    s.financial_need_requirement,
    JSON.stringify(s.other_requirements ?? []),
    JSON.stringify(s.required_documents ?? []),
    s.application_deadline,
    s.application_url,
    s.verification_status,
    s.scholarship_status,
    s.created_at,
    s.updated_at,
  );
  return { ...s, id: Number(info.lastInsertRowid) };
}

export function saveScholarshipRecord(s: ScholarshipRecord): void {
  updateScholarshipStmt.run(
    s.name,
    s.provider,
    s.logo_url,
    s.description,
    s.award_amount,
    s.funding_type,
    s.category,
    s.country,
    s.source_type,
    JSON.stringify(s.eligible_faculties ?? []),
    JSON.stringify(s.eligible_departments ?? []),
    JSON.stringify(s.eligible_levels ?? []),
    s.minimum_cgpa,
    s.financial_need_requirement,
    JSON.stringify(s.other_requirements ?? []),
    JSON.stringify(s.required_documents ?? []),
    s.application_deadline,
    s.application_url,
    s.verification_status,
    s.scholarship_status,
    s.updated_at,
    s.id,
  );
}

export function deleteScholarshipById(id: number): void {
  deleteScholarshipStmt.run(id);
}

export function saveStudentScholarship(studentId: number, scholarshipId: number): void {
  if (!findSavedStmt.get(studentId, scholarshipId)) {
    insertSavedStmt.run(studentId, scholarshipId, new Date().toISOString());
  }
}

export function unsaveStudentScholarship(studentId: number, scholarshipId: number): void {
  deleteSavedStmt.run(studentId, scholarshipId);
}

export function listSavedForStudent(studentId: number): SavedScholarshipRecord[] {
  return listSavedForStudentStmt.all(studentId) as SavedScholarshipRecord[];
}

export function countSavedScholarships(): number {
  const row = countSavedStmt.get() as { count: number };
  return row.count;
}

export function findApplicationById(id: number): ApplicationRecord | undefined {
  return findApplicationByIdStmt.get(id) as ApplicationRecord | undefined;
}

export function findApplicationByPair(studentId: number, scholarshipId: number): ApplicationRecord | undefined {
  return findApplicationByPairStmt.get(studentId, scholarshipId) as ApplicationRecord | undefined;
}

export function listApplicationsForStudent(studentId: number): ApplicationRecord[] {
  return listApplicationsForStudentStmt.all(studentId) as ApplicationRecord[];
}

export function listAllApplications(): ApplicationRecord[] {
  return listAllApplicationsStmt.all() as ApplicationRecord[];
}

export function createApplication(record: Omit<ApplicationRecord, "id">): ApplicationRecord {
  const info = insertApplicationStmt.run(
    record.student_id,
    record.scholarship_id,
    record.application_status,
    record.application_date,
    record.notes,
    record.created_at,
    record.updated_at,
  );
  return { ...record, id: Number(info.lastInsertRowid) };
}

export function updateApplication(record: ApplicationRecord): void {
  updateApplicationStmt.run(
    record.application_status,
    record.application_date,
    record.notes,
    record.updated_at,
    record.id,
  );
}

export function countApplications(): number {
  const row = countApplicationsStmt.get() as { count: number };
  return row.count;
}

const upsertRecommendationsTx = db.transaction(
  (
    studentId: number,
    items: Array<{
      scholarship_id: number;
      relevance_score: number;
      eligibility_status: string;
      explanation: string;
      matching_criteria: string[];
      missing_requirements: string[];
    }>,
    generatedAt: string,
  ) => {
    for (const item of items) {
      upsertRecommendationStmt.run(
        studentId,
        item.scholarship_id,
        item.relevance_score,
        item.eligibility_status,
        item.explanation,
        JSON.stringify(item.matching_criteria ?? []),
        JSON.stringify(item.missing_requirements ?? []),
        generatedAt,
        "hybrid-v1",
      );
    }
  },
);

export function upsertRecommendations(
  studentId: number,
  items: Array<{
    scholarship_id: number;
    relevance_score: number;
    eligibility_status: string;
    explanation: string;
    matching_criteria: string[];
    missing_requirements: string[];
  }>,
  generatedAt: string,
): void {
  upsertRecommendationsTx(studentId, items, generatedAt);
}

export function listRecommendationsForStudent(studentId: number, limit = 10): RecommendationRecord[] {
  const rows = listRecommendationsForStudentStmt.all(studentId) as RecommendationRow[];
  return rows.slice(0, limit).map(mapRecommendationRow);
}

export function listRecommendationsHistory(studentId: number): RecommendationRecord[] {
  const rows = listRecommendationsHistoryStmt.all(studentId) as RecommendationRow[];
  return rows.map(mapRecommendationRow);
}

export function countRecommendations(): number {
  const row = countRecommendationsStmt.get() as { count: number };
  return row.count;
}

export function addNotification(
  userId: number,
  title: string,
  message: string,
  notificationType = "info",
): void {
  insertNotificationStmt.run(
    userId,
    title,
    message,
    notificationType,
    0,
    new Date().toISOString(),
  );
}

export function listNotificationsForUser(userId: number): NotificationRecord[] {
  const rows = listNotificationsForUserStmt.all(userId) as NotificationRow[];
  return rows.map(mapNotificationRow);
}

export function recordEmailLog(
  studentId: number,
  emailType: string,
  subject: string,
  sent: boolean,
  errorMessage: string | null = null,
  inactivityDays = 0,
): void {
  insertEmailLogStmt.run(
    studentId,
    emailType,
    inactivityDays,
    subject,
    new Date().toISOString(),
    sent ? "sent" : "failed",
    errorMessage,
  );
}

export function hasSentEmailType(studentId: number, emailType: string): boolean {
  return Boolean(hasSentEmailTypeStmt.get(studentId, emailType));
}

export function listEmailLogsPaged(page: number, pageSize: number): { items: EmailLogRecord[]; total: number } {
  const offset = (page - 1) * pageSize;
  const items = listEmailLogsPagedStmt.all(pageSize, offset) as EmailLogRecord[];
  const totalRow = countEmailLogsStmt.get() as { count: number };
  return { items, total: totalRow.count };
}

export function getEmailLogSummary(): { total: number; sent: number; failed: number } {
  const total = (countEmailLogsStmt.get() as { count: number }).count;
  const sent = (countEmailLogsByStatusStmt.get("sent") as { count: number }).count;
  const failed = (countEmailLogsByStatusStmt.get("failed") as { count: number }).count;
  return { total, sent, failed };
}

export function addAudit(adminId: number, action: string, entity: string, entityId: number | null): void {
  insertAuditStmt.run(adminId, action, entity, entityId, new Date().toISOString());
}

export type StudentActivityRecord = {
  id: number;
  student_id: number;
  activity_type: string;
  description: string;
  created_at: string;
};

export function recordStudentActivity(
  studentId: number,
  activityType: string,
  description: string,
  createdAt = new Date().toISOString(),
): void {
  insertStudentActivityStmt.run(studentId, activityType, description, createdAt);
}

export function listStudentActivities(studentId: number, limit = 10): StudentActivityRecord[] {
  return listStudentActivitiesStmt.all(studentId, limit) as StudentActivityRecord[];
}
