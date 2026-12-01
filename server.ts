import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import "dotenv/config";
import bcrypt from "bcryptjs";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import {
  addAudit,
  countApplications,
  countRecommendations,
  countSavedScholarships,
  countUsersByRole,
  createApplication,
  createScholarship,
  createStudentAccount,
  createUser,
  deleteScholarshipById,
  findApplicationById,
  findApplicationByPair,
  findProfileByUserId,
  findScholarshipById,
  findUserByEmail,
  findUserById,
  findUserByVerificationTokenHash,
  getEmailLogSummary,
  hasAnyAdmin,
  hasSentEmailType,
  listAllApplications,
  listAllScholarships,
  listApplicationsForStudent,
  listEmailLogsPaged,
  listNotificationsForUser,
  listRecommendationsForStudent,
  listRecommendationsHistory,
  listSavedForStudent,
  listStudentActivities,
  listUsersByRole,
  recordEmailLog,
  recordStudentActivity,
  saveProfile,
  saveScholarshipRecord,
  saveStudentScholarship,
  unsaveStudentScholarship,
  updateApplication,
  updateUser,
  upsertRecommendations,
} from "./server/db.ts";
import { sendInactivityReminderEmail, sendVerificationEmail, sendWelcomeEmail } from "./server/email.ts";
import { analyzeLink } from "./server/linkDetector.ts";
import { rankScholarships } from "./server/recommender.ts";
import type {
  ApplicationRecord,
  ScholarshipRecord,
  StudentProfileRecord,
  UserRecord,
} from "./server/types.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;
const HOST = "0.0.0.0";

const JWT_SECRET =
  process.env.JWT_SECRET ||
  (process.env.APP_ENV === "production"
    ? (() => {
        throw new Error("JWT_SECRET must be configured when APP_ENV=production");
      })()
    : "local-development-secret-change-before-deployment");

const DEFAULT_ADMIN_EMAIL = "kingyomi50@gmail.com";
const DEFAULT_ADMIN_PASSWORD = "ilesanmi01";
const ENV_ADMIN_EMAIL = process.env.ADMIN_EMAIL?.trim().toLowerCase() || null;
const ENV_ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || null;

function ensureAdminUser(email: string, password: string, fullName = "King Yomi"): UserRecord {
  const normalized = email.trim().toLowerCase();
  const existing = findUserByEmail(normalized);
  const now = new Date().toISOString();
  if (!existing) {
    return createUser({
      full_name: fullName,
      email: normalized,
      password_hash: bcrypt.hashSync(password, 10),
      role: "admin",
      created_at: now,
      last_login_at: null,
      last_activity_at: null,
      email_verified: true,
      email_verified_at: now,
      verification_token_hash: null,
      verification_token_expires_at: null,
      verification_email_sent_at: null,
      email_notifications_enabled: true,
      inactivity_reminders_enabled: true,
      scholarship_alerts_enabled: true,
    });
  }
  let changed = false;
  if (existing.role !== "admin") {
    existing.role = "admin";
    changed = true;
  }
  if (!existing.email_verified) {
    existing.email_verified = true;
    changed = true;
  }
  if (!existing.email_verified_at) {
    existing.email_verified_at = now;
    changed = true;
  }
  if (changed) {
    updateUser(existing);
  }
  return existing;
}

function isReservedAdminEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  return normalized === DEFAULT_ADMIN_EMAIL || (ENV_ADMIN_EMAIL !== null && normalized === ENV_ADMIN_EMAIL);
}

function bootstrapAdmins() {
  ensureAdminUser(DEFAULT_ADMIN_EMAIL, DEFAULT_ADMIN_PASSWORD, "King Yomi");
  if (ENV_ADMIN_EMAIL && ENV_ADMIN_PASSWORD) {
    ensureAdminUser(ENV_ADMIN_EMAIL, ENV_ADMIN_PASSWORD, "King Yomi");
  }
}

bootstrapAdmins();

// --- Helpers ---
function missingRecommendationFields(profile: StudentProfileRecord): string[] {
  const missing: string[] = [];
  if (!profile.faculty) missing.push("Faculty");
  if (!profile.department) missing.push("Department");
  if (!profile.academic_level) missing.push("Academic level");
  if (profile.cgpa === null || profile.cgpa === undefined) missing.push("CGPA");
  if (!profile.scholarship_interests || profile.scholarship_interests.length === 0) {
    missing.push("Scholarship interests");
  }
  return missing;
}

function refreshCompletion(profile: StudentProfileRecord) {
  profile.profile_completion = Math.round((5 - missingRecommendationFields(profile).length) * 20);
}

function serializeProfile(profile: StudentProfileRecord, user: UserRecord) {
  const missing = missingRecommendationFields(profile);
  return {
    id: profile.id,
    user_id: profile.user_id,
    full_name: user.full_name,
    email: user.email,
    matric_number: profile.matric_number,
    faculty: profile.faculty,
    department: profile.department,
    academic_level: profile.academic_level,
    cgpa: profile.cgpa,
    financial_need_category: profile.financial_need_category,
    scholarship_interests: profile.scholarship_interests ?? [],
    achievements: profile.achievements ?? [],
    profile_completion: Math.round((5 - missing.length) * 20),
    recommendations_ready: missing.length === 0,
    missing_recommendation_fields: missing,
  };
}

function serializeScholarship(s: ScholarshipRecord) {
  return {
    id: s.id,
    name: s.name,
    provider: s.provider,
    logo_url: s.logo_url,
    description: s.description,
    award_amount: s.award_amount,
    funding_type: s.funding_type,
    category: s.category,
    country: s.country,
    source_type: s.source_type,
    eligible_faculties: s.eligible_faculties ?? [],
    eligible_departments: s.eligible_departments ?? [],
    eligible_levels: s.eligible_levels ?? [],
    minimum_cgpa: s.minimum_cgpa,
    financial_need_requirement: s.financial_need_requirement,
    other_requirements: s.other_requirements ?? [],
    required_documents: s.required_documents ?? [],
    application_deadline: s.application_deadline,
    application_url: s.application_url,
    verification_status: s.verification_status,
    scholarship_status: s.scholarship_status,
  };
}

function serializeApplication(appRecord: ApplicationRecord, scholarshipMap?: Map<number, ScholarshipRecord>) {
  const scholarship = scholarshipMap
    ? scholarshipMap.get(appRecord.scholarship_id)
    : findScholarshipById(appRecord.scholarship_id);
  return {
    id: appRecord.id,
    scholarship_id: appRecord.scholarship_id,
    application_status: appRecord.application_status,
    application_date: appRecord.application_date,
    notes: appRecord.notes,
    created_at: appRecord.created_at,
    scholarship: scholarship ? serializeScholarship(scholarship) : null,
  };
}

function isAvailable(s: ScholarshipRecord): boolean {
  const today = new Date().toISOString().slice(0, 10);
  return (
    s.scholarship_status === "active" &&
    s.verification_status === "verified" &&
    (s.application_deadline === null || s.application_deadline >= today)
  );
}

function createAccessToken(userId: number): string {
  return jwt.sign({ sub: String(userId) }, JWT_SECRET, { expiresIn: "30d" });
}

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function normalizeOptionalText(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value === "string") return value.trim() || null;
  return String(value).trim() || null;
}

function normalizeStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item).trim()).filter(Boolean);
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function getRequestOrigin(req: Request): string | undefined {
  const forwardedHost = req.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || req.get("host");
  if (!host) return undefined;
  const forwardedProto = req.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const proto = forwardedProto || req.protocol;
  return `${proto}://${host}`;
}

// --- Rate limiting ---
const rateLimitHits = new Map<string, number[]>();

function rateLimit(limit: number, windowSeconds: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const windowMs = windowSeconds * 1000;
    const key = `${req.ip || "unknown"}:${req.path}`;
    const recent = (rateLimitHits.get(key) ?? []).filter((hit) => now - hit < windowMs);
    if (recent.length >= limit) {
      res.status(429).json({ detail: "Too many requests. Please try again shortly." });
      return;
    }
    recent.push(now);
    rateLimitHits.set(key, recent);
    next();
  };
}

const authRateLimit = rateLimit(8, 60);
const recommendationRateLimit = rateLimit(30, 60);

// --- Auth middleware ---
type AuthedRequest = Request & { user?: UserRecord };

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ detail: "Invalid or expired authentication token" });
    return;
  }
  const token = authHeader.slice(7).trim();
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { sub?: string };
    const userId = Number(decoded.sub);
    if (!Number.isInteger(userId)) {
      res.status(401).json({ detail: "Invalid or expired authentication token" });
      return;
    }
    const user = findUserById(userId);
    if (!user) {
      res.status(401).json({ detail: "Invalid or expired authentication token" });
      return;
    }
    if (user.role === "student" && !user.email_verified) {
      res.status(403).json({
        detail: "Email not verified. Please verify your email address before accessing this resource.",
      });
      return;
    }
    req.user = user;
    next();
  } catch {
    res.status(401).json({ detail: "Invalid or expired authentication token" });
  }
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (req.user?.role !== "admin") {
      res.status(403).json({ detail: "Administrator access required" });
      return;
    }
    next();
  });
}

// --- Admin Live SSE Stream ---
const adminStreamClients = new Set<Response>();

function broadcastAdminUpdate(eventType: string, meta: Record<string, unknown> = {}): void {
  if (adminStreamClients.size === 0) return;
  const payload = JSON.stringify({ type: eventType, timestamp: new Date().toISOString(), ...meta });
  const frame = `event: update\ndata: ${payload}\n\n`;
  for (const client of adminStreamClients) {
    try {
      client.write(frame);
    } catch {
      adminStreamClients.delete(client);
    }
  }
}

// --- Express App ---
const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "1mb" }));

// CORS headers for optional external origins
const allowedOrigins = (
  process.env.CORS_ORIGINS ||
  "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173,http://localhost:3000"
)
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && (allowedOrigins.includes(origin) || allowedOrigins.includes("*"))) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  }
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }
  next();
});

// --- API Routes ---
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.post("/api/auth/register", authRateLimit, async (req, res, next) => {
  try {
    const fullName = String(req.body?.full_name ?? "").trim();
    const email = String(req.body?.email ?? "").trim().toLowerCase();
    const password = String(req.body?.password ?? "");

    if (fullName.length < 2 || fullName.length > 160) {
      res.status(422).json({ detail: "Full name must be between 2 and 160 characters." });
      return;
    }
    if (!email.includes("@") || email.startsWith("@") || email.endsWith("@") || email.length < 5) {
      res.status(422).json({ detail: "Enter a valid email address" });
      return;
    }
    if (password.length < 10 || password.length > 72) {
      res.status(422).json({ detail: "Password must be between 10 and 72 characters." });
      return;
    }

    if (isReservedAdminEmail(email)) {
      res.status(403).json({ detail: "This email is reserved for the administrator" });
      return;
    }
    if (findUserByEmail(email)) {
      res.status(409).json({ detail: "An account with this email already exists" });
      return;
    }

    const verificationToken = crypto.randomBytes(32).toString("base64url");
    const now = new Date();
    const nowIso = now.toISOString();
    const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

    const user = createStudentAccount(
      {
        full_name: fullName,
        email,
        password_hash: bcrypt.hashSync(password, 10),
        role: "student",
        created_at: nowIso,
        last_login_at: null,
        last_activity_at: nowIso,
        email_verified: false,
        email_verified_at: null,
        verification_token_hash: sha256(verificationToken),
        verification_token_expires_at: expiresAt,
        verification_email_sent_at: nowIso,
        email_notifications_enabled: true,
        inactivity_reminders_enabled: true,
        scholarship_alerts_enabled: true,
      },
      {
        title: "Welcome to LASU ScholarMatch",
        message:
          "Your account is created and a welcome guide has been sent to your email. Complete your academic profile to unlock personalized scholarship recommendations.",
        notificationType: "welcome",
      },
    );

    const requestOrigin = getRequestOrigin(req);
    const [emailResult, welcomeResult] = await Promise.all([
      sendVerificationEmail(email, fullName, verificationToken, requestOrigin),
      sendWelcomeEmail(email, fullName, requestOrigin),
    ]);
    recordEmailLog(
      user.id,
      "verification",
      emailResult.subject,
      emailResult.sent,
      emailResult.error ?? null,
    );
    recordEmailLog(
      user.id,
      "welcome",
      welcomeResult.subject,
      welcomeResult.sent,
      welcomeResult.error ?? null,
    );

    if (!emailResult.sent) {
      // Auto-verify if SMTP is unconfigured or delivery fails so students are not locked out
      user.email_verified = true;
      user.email_verified_at = nowIso;
      user.verification_token_hash = null;
      user.verification_token_expires_at = null;
      user.last_login_at = nowIso;
      user.last_activity_at = nowIso;
      updateUser(user);
      broadcastAdminUpdate("student:registered", { studentId: user.id });
      res.status(201).json({
        message: "Account created successfully!",
        email_sent: false,
        welcome_email_sent: welcomeResult.sent,
        auto_verified: true,
        access_token: createAccessToken(user.id),
        user: { id: user.id, full_name: user.full_name, email: user.email, role: user.role },
      });
      return;
    }

    broadcastAdminUpdate("student:registered", { studentId: user.id });
    res.status(201).json({
      message: "Account created successfully! Check your inbox for your welcome and email confirmation messages.",
      email_sent: true,
      welcome_email_sent: welcomeResult.sent,
    });
  } catch (err) {
    next(err);
  }
});

app.post("/api/auth/login", authRateLimit, (req, res) => {
  const email = String(req.body?.email ?? "").trim().toLowerCase();
  const password = String(req.body?.password ?? "");
  const portal = String(req.body?.portal ?? "").trim().toLowerCase();

  const matchesEnvAdmin =
    ENV_ADMIN_EMAIL !== null &&
    ENV_ADMIN_PASSWORD !== null &&
    email === ENV_ADMIN_EMAIL &&
    password === ENV_ADMIN_PASSWORD;
  const matchesDefaultAdmin = email === DEFAULT_ADMIN_EMAIL && password === DEFAULT_ADMIN_PASSWORD;

  if (matchesEnvAdmin || matchesDefaultAdmin) {
    const admin = ensureAdminUser(email, password, "King Yomi");
    const now = new Date().toISOString();
    admin.last_login_at = now;
    admin.last_activity_at = now;
    updateUser(admin);
    res.json({
      access_token: createAccessToken(admin.id),
      token_type: "bearer",
      user: { id: admin.id, full_name: admin.full_name, email: admin.email, role: admin.role },
    });
    return;
  }

  const user = findUserByEmail(email);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    res.status(401).json({ detail: "Email or password is incorrect" });
    return;
  }
  if (portal === "admin" && user.role !== "admin") {
    res.status(403).json({ detail: "Administrator access required. Please sign in with an administrator account." });
    return;
  }
  if (user.role === "student" && !user.email_verified) {
    res.status(403).json({
      detail: "Email not verified. Please check your inbox for the verification link and verify your email before logging in.",
    });
    return;
  }

  const now = new Date().toISOString();
  user.last_login_at = now;
  user.last_activity_at = now;
  updateUser(user);
  if (user.role === "student") {
    recordStudentActivity(user.id, "login", "Signed in to LASU ScholarMatch", now);
    broadcastAdminUpdate("student:login", { studentId: user.id });
  }

  res.json({
    access_token: createAccessToken(user.id),
    token_type: "bearer",
    user: { id: user.id, full_name: user.full_name, email: user.email, role: user.role },
  });
});

app.post("/api/auth/logout", requireAuth, (_req, res) => {
  res.json({ message: "Signed out. Remove the access token from the client." });
});

app.get("/api/auth/verify-email", (req, res) => {
  const token = String(req.query.token ?? "");
  if (token.length < 32 || token.length > 64) {
    res.status(400).json({ detail: "Invalid verification link. The link may be incorrect or has already been used." });
    return;
  }

  const tokenHash = sha256(token);
  const matchedUser = findUserByVerificationTokenHash(tokenHash);

  if (!matchedUser) {
    res.status(400).json({ detail: "Invalid verification link. The link may be incorrect or has already been used." });
    return;
  }

  if (matchedUser.email_verified) {
    const now = new Date().toISOString();
    matchedUser.last_login_at = now;
    matchedUser.last_activity_at = now;
    updateUser(matchedUser);
    res.json({
      message: "Your email is already verified. You can now log in.",
      verified: true,
      access_token: createAccessToken(matchedUser.id),
      user: {
        id: matchedUser.id,
        full_name: matchedUser.full_name,
        email: matchedUser.email,
        role: matchedUser.role,
      },
    });
    return;
  }

  if (
    !matchedUser.verification_token_expires_at ||
    new Date(matchedUser.verification_token_expires_at).getTime() < Date.now()
  ) {
    res.status(400).json({ detail: "Verification link has expired. Please request a new verification email." });
    return;
  }

  const now = new Date().toISOString();
  matchedUser.email_verified = true;
  matchedUser.email_verified_at = now;
  matchedUser.last_login_at = now;
  matchedUser.last_activity_at = now;
  matchedUser.verification_token_hash = null;
  matchedUser.verification_token_expires_at = null;
  updateUser(matchedUser);
  recordStudentActivity(matchedUser.id, "email_verified", "Verified email address", now);
  broadcastAdminUpdate("student:verified", { studentId: matchedUser.id });

  const alreadySentWelcome = hasSentEmailType(matchedUser.id, "welcome");
  if (!alreadySentWelcome) {
    void sendWelcomeEmail(matchedUser.email, matchedUser.full_name, getRequestOrigin(req)).then((resWelcome) => {
      recordEmailLog(matchedUser.id, "welcome", resWelcome.subject, resWelcome.sent, resWelcome.error ?? null);
    });
  }

  res.json({
    message: "Email verified successfully! Your account is now activated.",
    verified: true,
    access_token: createAccessToken(matchedUser.id),
    user: {
      id: matchedUser.id,
      full_name: matchedUser.full_name,
      email: matchedUser.email,
      role: matchedUser.role,
    },
  });
});

app.post("/api/auth/resend-verification", authRateLimit, async (req, res, next) => {
  try {
    const email = String(req.body?.email ?? "").trim().toLowerCase();
    const user = findUserByEmail(email);

    if (!user) {
      res.json({ message: "If an account with this email exists, a verification email has been sent." });
      return;
    }
    if (user.email_verified) {
      res.json({ message: "This account is already verified. You can log in directly." });
      return;
    }

    if (user.verification_email_sent_at) {
      const elapsedSec = (Date.now() - new Date(user.verification_email_sent_at).getTime()) / 1000;
      if (elapsedSec < 30) {
        const remaining = 30 - Math.floor(elapsedSec);
        res.status(429).json({
          detail: `Please wait ${remaining} seconds before requesting another verification email.`,
        });
        return;
      }
    }

    const verificationToken = crypto.randomBytes(32).toString("base64url");
    user.verification_token_hash = sha256(verificationToken);
    user.verification_token_expires_at = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    user.verification_email_sent_at = new Date().toISOString();
    updateUser(user);

    const emailResult = await sendVerificationEmail(user.email, user.full_name, verificationToken, getRequestOrigin(req));
    recordEmailLog(
      user.id,
      "verification",
      emailResult.subject,
      emailResult.sent,
      emailResult.error ?? null,
    );

    if (!emailResult.sent) {
      res.status(503).json({
        detail: "Verification email could not be delivered right now. Please try again shortly.",
      });
      return;
    }

    res.json({ message: "A new verification email has been sent. Please check your inbox and spam folder." });
  } catch (err) {
    next(err);
  }
});

app.get("/api/auth/admin-status", (_req, res) => {
  res.json({ admin_exists: hasAnyAdmin() });
});

app.post("/api/auth/register-admin", authRateLimit, (req, res) => {
  if (hasAnyAdmin()) {
    res.status(403).json({ detail: "An administrator is already configured" });
    return;
  }
  const fullName = String(req.body?.full_name ?? "").trim();
  const email = String(req.body?.email ?? "").trim().toLowerCase();
  const password = String(req.body?.password ?? "");

  if (fullName.length < 2 || !email.includes("@") || password.length < 10) {
    res.status(422).json({ detail: "Provide a valid full name, email, and password (min 10 chars)." });
    return;
  }
  if (findUserByEmail(email)) {
    res.status(409).json({ detail: "An account with this email already exists" });
    return;
  }

  const now = new Date().toISOString();
  const admin = createUser({
    full_name: fullName,
    email,
    password_hash: bcrypt.hashSync(password, 10),
    role: "admin",
    created_at: now,
    last_login_at: now,
    last_activity_at: now,
    email_verified: true,
    email_verified_at: now,
    verification_token_hash: null,
    verification_token_expires_at: null,
    verification_email_sent_at: null,
    email_notifications_enabled: true,
    inactivity_reminders_enabled: true,
    scholarship_alerts_enabled: true,
  });

  res.status(201).json({
    access_token: createAccessToken(admin.id),
    token_type: "bearer",
    user: { id: admin.id, full_name: admin.full_name, email: admin.email, role: admin.role },
  });
});

app.get("/api/auth/me", requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  res.json({ id: user.id, full_name: user.full_name, email: user.email, role: user.role });
});

// --- Student endpoints ---
app.get("/api/students/profile", requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const profile = findProfileByUserId(user.id);
  if (!profile) {
    res.status(404).json({ detail: "Student profile not found" });
    return;
  }
  res.json(serializeProfile(profile, user));
});

app.put("/api/students/profile", requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const profile = findProfileByUserId(user.id);
  if (!profile) {
    res.status(404).json({ detail: "Student profile not found" });
    return;
  }

  const body = req.body ?? {};
  let userChanged = false;
  if (body.full_name !== undefined) {
    const name = String(body.full_name).trim();
    if (name.length < 2 || name.length > 160) {
      res.status(422).json({ detail: "Full name must be between 2 and 160 characters." });
      return;
    }
    user.full_name = name;
    userChanged = true;
  }

  if (body.matric_number !== undefined) {
    profile.matric_number = normalizeOptionalText(body.matric_number) ?? null;
  }
  if (body.faculty !== undefined) {
    profile.faculty = normalizeOptionalText(body.faculty) ?? null;
  }
  if (body.department !== undefined) {
    profile.department = normalizeOptionalText(body.department) ?? null;
  }
  if (body.academic_level !== undefined) {
    profile.academic_level = normalizeOptionalText(body.academic_level) ?? null;
  }
  if (body.financial_need_category !== undefined) {
    profile.financial_need_category = normalizeOptionalText(body.financial_need_category) ?? null;
  }
  if (body.cgpa !== undefined) {
    if (body.cgpa === null || body.cgpa === "") {
      profile.cgpa = null;
    } else {
      const parsed = Number(body.cgpa);
      if (Number.isNaN(parsed) || parsed < 0 || parsed > 5) {
        res.status(422).json({ detail: "CGPA must be between 0 and 5" });
        return;
      }
      profile.cgpa = parsed;
    }
  }
  if (body.scholarship_interests !== undefined) {
    profile.scholarship_interests = normalizeStringList(body.scholarship_interests).slice(0, 20);
  }
  if (body.achievements !== undefined) {
    profile.achievements = normalizeStringList(body.achievements).slice(0, 30);
  }

  refreshCompletion(profile);
  const now = new Date().toISOString();
  if (user.role === "student" || userChanged) {
    user.last_activity_at = now;
    updateUser(user);
  }
  saveProfile(profile);
  if (user.role === "student") {
    recordStudentActivity(
      user.id,
      "profile_updated",
      `Updated academic profile (${profile.profile_completion}% complete)`,
      now,
    );
    broadcastAdminUpdate("student:profile_updated", { studentId: user.id });
  }
  res.json(serializeProfile(profile, user));
});

app.get("/api/students/notification-preferences", requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  res.json({
    email_notifications_enabled: user.email_notifications_enabled,
    inactivity_reminders_enabled: user.inactivity_reminders_enabled,
    scholarship_alerts_enabled: user.scholarship_alerts_enabled,
  });
});

app.put("/api/students/notification-preferences", requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const body = req.body ?? {};
  if (typeof body.email_notifications_enabled === "boolean") {
    user.email_notifications_enabled = body.email_notifications_enabled;
  }
  if (typeof body.inactivity_reminders_enabled === "boolean") {
    user.inactivity_reminders_enabled = body.inactivity_reminders_enabled;
  }
  if (typeof body.scholarship_alerts_enabled === "boolean") {
    user.scholarship_alerts_enabled = body.scholarship_alerts_enabled;
  }
  updateUser(user);
  res.json({
    email_notifications_enabled: user.email_notifications_enabled,
    inactivity_reminders_enabled: user.inactivity_reminders_enabled,
    scholarship_alerts_enabled: user.scholarship_alerts_enabled,
  });
});

app.post("/api/students/activity", requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const now = new Date().toISOString();
  user.last_activity_at = now;
  updateUser(user);
  if (user.role === "student") {
    const description = typeof req.body?.description === "string" ? req.body.description.trim().slice(0, 200) : "";
    if (description) {
      recordStudentActivity(user.id, "activity", description, now);
    }
    broadcastAdminUpdate("student:activity", { studentId: user.id });
  }
  res.json({ status: "ok" });
});

// --- Scholarship discovery ---
app.get("/api/scholarships", (req, res) => {
  const search = typeof req.query.search === "string" ? req.query.search.trim().toLowerCase() : "";
  const category = typeof req.query.category === "string" ? req.query.category : "";
  const country = typeof req.query.country === "string" ? req.query.country : "";
  const faculty = typeof req.query.faculty === "string" ? req.query.faculty : "";
  const level = typeof req.query.level === "string" ? req.query.level : "";
  const sort = typeof req.query.sort === "string" && ["relevance", "directory", "deadline", "award"].includes(req.query.sort)
    ? req.query.sort
    : "relevance";
  const page = Math.max(1, Number(req.query.page ?? 1) || 1);
  const pageSize = Math.min(200, Math.max(1, Number(req.query.page_size ?? 24) || 24));

  let records = listAllScholarships().filter(isAvailable);

  if (search) {
    records = records.filter(
      (item) =>
        item.name.toLowerCase().includes(search) ||
        item.provider.toLowerCase().includes(search) ||
        item.description.toLowerCase().includes(search),
    );
  }
  if (category) {
    records = records.filter((item) => item.category === category);
  }
  if (country) {
    records = records.filter((item) => item.country === country);
  }
  if (faculty) {
    const fLower = faculty.toLowerCase();
    records = records.filter(
      (item) =>
        item.eligible_faculties.length === 0 ||
        item.eligible_faculties.some((val) => val.toLowerCase() === fLower),
    );
  }
  if (level) {
    const lLower = level.toLowerCase();
    records = records.filter(
      (item) =>
        item.eligible_levels.length === 0 ||
        item.eligible_levels.some((val) => val.toLowerCase() === lLower),
    );
  }

  if (sort === "deadline") {
    records.sort((a, b) => {
      if (!a.application_deadline && !b.application_deadline) return 0;
      if (!a.application_deadline) return 1;
      if (!b.application_deadline) return -1;
      return a.application_deadline.localeCompare(b.application_deadline);
    });
  } else if (sort === "award") {
    const awardValue = (item: ScholarshipRecord) => {
      const match = (item.award_amount || "").match(/\d[\d,]*(?:\.\d+)?/);
      return match ? Number(match[0].replace(/,/g, "")) : -1;
    };
    records.sort((a, b) => awardValue(b) - awardValue(a));
  } else {
    records.sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id - b.id);
  }

  const total = records.length;
  const paged = records.slice((page - 1) * pageSize, page * pageSize);

  res.json({
    items: paged.map(serializeScholarship),
    total,
    page,
    page_size: pageSize,
  });
});

app.post("/api/scholarships/detect", requireAuth, recommendationRateLimit, async (req: AuthedRequest, res) => {
  try {
    const profile = findProfileByUserId(req.user!.id);
    if (!profile) {
      res.status(404).json({ detail: "Student profile not found" });
      return;
    }
    const rawUrl = String(req.body?.url ?? "").trim();
    if (rawUrl.length < 8 || rawUrl.length > 2000) {
      res.status(422).json({ detail: "Enter a valid scholarship URL." });
      return;
    }
    const result = await analyzeLink(profile, rawUrl);
    res.json(result);
  } catch {
    res.status(500).json({ detail: "An unexpected error occurred. Please try again." });
  }
});

app.get("/api/scholarships/:id", (req, res) => {
  const id = Number(req.params.id);
  const scholarship = findScholarshipById(id);
  if (!scholarship || !isAvailable(scholarship)) {
    res.status(404).json({ detail: "Scholarship not found" });
    return;
  }
  res.json(serializeScholarship(scholarship));
});

app.post("/api/scholarships/:id/save", requireAuth, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const scholarship = findScholarshipById(id);
  if (!scholarship || !isAvailable(scholarship)) {
    res.status(404).json({ detail: "Available scholarship not found" });
    return;
  }
  const user = req.user!;
  const now = new Date().toISOString();
  saveStudentScholarship(user.id, id);
  user.last_activity_at = now;
  updateUser(user);
  recordStudentActivity(user.id, "scholarship_saved", `Saved scholarship: ${scholarship.name}`, now);
  broadcastAdminUpdate("student:scholarship_saved", { studentId: user.id, scholarshipId: id });
  res.status(201).json({ saved: true });
});

app.delete("/api/scholarships/:id/save", requireAuth, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const scholarship = findScholarshipById(id);
  const user = req.user!;
  const now = new Date().toISOString();
  unsaveStudentScholarship(user.id, id);
  user.last_activity_at = now;
  updateUser(user);
  recordStudentActivity(
    user.id,
    "scholarship_unsaved",
    `Removed saved scholarship: ${scholarship?.name ?? `#${id}`}`,
    now,
  );
  broadcastAdminUpdate("student:scholarship_unsaved", { studentId: user.id, scholarshipId: id });
  res.json({ saved: false });
});

app.get("/api/students/saved-scholarships", requireAuth, (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const savedItems = listSavedForStudent(userId);
  const scholarshipMap = new Map(listAllScholarships().map((s) => [s.id, s]));
  const results = savedItems
    .map((item) => scholarshipMap.get(item.scholarship_id))
    .filter((s): s is ScholarshipRecord => Boolean(s && isAvailable(s)))
    .map(serializeScholarship);
  res.json(results);
});

app.get("/api/students/recommendations", requireAuth, recommendationRateLimit, (req: AuthedRequest, res) => {
  const user = req.user!;
  const profile = findProfileByUserId(user.id);
  if (!profile) {
    res.status(404).json({ detail: "Student profile not found" });
    return;
  }
  if (missingRecommendationFields(profile).length > 0) {
    res.json([]);
    return;
  }

  const activeVerified = listAllScholarships().filter(
    (s) => s.scholarship_status === "active" && s.verification_status === "verified",
  );

  const ranked = rankScholarships(profile, activeVerified).slice(0, 60);
  const now = new Date().toISOString();

  upsertRecommendations(
    user.id,
    ranked.map((item) => ({
      scholarship_id: item.scholarship.id,
      relevance_score: item.relevance_score,
      eligibility_status: item.eligibility_status,
      explanation: item.explanation,
      matching_criteria: item.matching_criteria,
      missing_requirements: item.missing_requirements,
    })),
    now,
  );

  user.last_activity_at = now;
  updateUser(user);
  const latestActivity = listStudentActivities(user.id, 1)[0];
  const recentRecLog =
    latestActivity?.activity_type === "recommendations_generated" &&
    Date.now() - new Date(latestActivity.created_at).getTime() < 60_000;
  if (!recentRecLog) {
    recordStudentActivity(
      user.id,
      "recommendations_generated",
      `Generated ${ranked.length} scholarship recommendation${ranked.length === 1 ? "" : "s"}`,
      now,
    );
    broadcastAdminUpdate("student:recommendations_generated", { studentId: user.id, count: ranked.length });
  }

  res.json(
    ranked.map((item) => ({
      ...serializeScholarship(item.scholarship),
      relevance_score: item.relevance_score,
      eligibility_status: item.eligibility_status,
      matching_criteria: item.matching_criteria,
      missing_requirements: item.missing_requirements,
      explanation: item.explanation,
    })),
  );
});

app.get("/api/students/recommendations/history", requireAuth, (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const records = listRecommendationsHistory(userId);
  const scholarshipMap = new Map(listAllScholarships().map((s) => [s.id, s]));

  const output = records
    .map((r) => {
      const s = scholarshipMap.get(r.scholarship_id);
      if (!s) return null;
      return {
        ...serializeScholarship(s),
        relevance_score: r.relevance_score,
        eligibility_status: r.eligibility_status,
        explanation: r.explanation,
        generated_at: r.generated_at,
      };
    })
    .filter(Boolean);

  res.json(output);
});

// --- Applications ---
const VALID_APP_STATUSES = new Set(["planning", "in_progress", "submitted", "awarded", "not_selected"]);

app.post("/api/applications", requireAuth, (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const scholarshipId = Number(req.body?.scholarship_id);
  const scholarship = findScholarshipById(scholarshipId);
  if (!scholarship || !isAvailable(scholarship)) {
    res.status(404).json({ detail: "Active scholarship not found" });
    return;
  }

  if (findApplicationByPair(userId, scholarshipId)) {
    res.status(409).json({ detail: "This application is already being tracked" });
    return;
  }

  const status = String(req.body?.application_status ?? "planning");
  if (!VALID_APP_STATUSES.has(status)) {
    res.status(422).json({ detail: "Invalid application status" });
    return;
  }

  const now = new Date().toISOString();
  const record = createApplication({
    student_id: userId,
    scholarship_id: scholarshipId,
    application_status: status,
    application_date: status === "submitted" ? now.slice(0, 10) : null,
    notes: req.body?.notes ? String(req.body.notes).slice(0, 2000) : null,
    created_at: now,
    updated_at: now,
  });
  req.user!.last_activity_at = now;
  updateUser(req.user!);
  recordStudentActivity(
    userId,
    "application_created",
    `Tracked application for ${scholarship.name} (${status.replace("_", " ")})`,
    now,
  );
  broadcastAdminUpdate("student:application_created", {
    studentId: userId,
    scholarshipId,
    applicationId: record.id,
  });
  res.status(201).json(serializeApplication(record));
});

app.get("/api/applications", requireAuth, (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const scholarshipMap = new Map(listAllScholarships().map((s) => [s.id, s]));
  const records = listApplicationsForStudent(userId).map((appItem) =>
    serializeApplication(appItem, scholarshipMap),
  );
  res.json(records);
});

app.get("/api/applications/:id", requireAuth, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const record = findApplicationById(id);
  const user = req.user!;
  if (!record || (record.student_id !== user.id && user.role !== "admin")) {
    res.status(404).json({ detail: "Application not found" });
    return;
  }
  res.json(serializeApplication(record));
});

app.put("/api/applications/:id", requireAuth, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const record = findApplicationById(id);
  const user = req.user!;
  if (!record || (record.student_id !== user.id && user.role !== "admin")) {
    res.status(404).json({ detail: "Application not found" });
    return;
  }

  const body = req.body ?? {};
  if (body.application_status !== undefined) {
    const nextStatus = String(body.application_status);
    if (!VALID_APP_STATUSES.has(nextStatus)) {
      res.status(422).json({ detail: "Invalid application status" });
      return;
    }
    record.application_status = nextStatus;
    if (nextStatus === "submitted" && !record.application_date) {
      record.application_date = new Date().toISOString().slice(0, 10);
    }
  }
  if (body.notes !== undefined) {
    record.notes = body.notes === null ? null : String(body.notes).slice(0, 2000);
  }
  record.updated_at = new Date().toISOString();
  updateApplication(record);
  const scholarship = findScholarshipById(record.scholarship_id);
  if (user.role === "student") {
    user.last_activity_at = record.updated_at;
    updateUser(user);
  }
  recordStudentActivity(
    record.student_id,
    "application_updated",
    `Application for ${scholarship?.name ?? `Scholarship #${record.scholarship_id}`} updated to ${record.application_status.replace("_", " ")}`,
    record.updated_at,
  );
  broadcastAdminUpdate("student:application_updated", {
    studentId: record.student_id,
    applicationId: record.id,
  });
  res.json(serializeApplication(record));
});

// --- Notifications ---
app.get("/api/notifications", requireAuth, (req: AuthedRequest, res) => {
  const records = listNotificationsForUser(req.user!.id).map((item) => ({
    id: item.id,
    title: item.title,
    message: item.message,
    notification_type: item.notification_type,
    is_read: item.is_read,
    created_at: item.created_at,
  }));
  res.json(records);
});

// --- Admin Endpoints ---
app.get("/api/admin/events", requireAdmin, (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();
  res.write(`: connected\n\n`);

  adminStreamClients.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(`: heartbeat ${Date.now()}\n\n`);
    } catch {
      clearInterval(heartbeat);
      adminStreamClients.delete(res);
    }
  }, 25_000);

  req.on("close", () => {
    clearInterval(heartbeat);
    adminStreamClients.delete(res);
  });
});

app.get("/api/admin/dashboard", requireAdmin, (_req, res) => {
  const activeScholarships = listAllScholarships().filter(isAvailable).length;

  res.json({
    students: countUsersByRole("student"),
    administrators: countUsersByRole("admin"),
    active_scholarships: activeScholarships,
    saved_scholarships: countSavedScholarships(),
    tracked_applications: countApplications(),
    recommendations: countRecommendations(),
  });
});

app.get("/api/admin/email/stats", requireAdmin, (_req, res) => {
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const students = listUsersByRole("student");
  const totalStudents = students.length;
  let activeStudents = 0;
  let inactive3d = 0;
  let inactive7d = 0;
  let inactive14d = 0;
  let inactive30d = 0;

  for (const user of students) {
    if (!user.last_activity_at) continue;
    const elapsed = now - new Date(user.last_activity_at).getTime();
    if (elapsed <= 3 * dayMs) activeStudents++;
    else if (elapsed <= 7 * dayMs) inactive3d++;
    else if (elapsed <= 14 * dayMs) inactive7d++;
    else if (elapsed <= 30 * dayMs) inactive14d++;
    else inactive30d++;
  }

  const summary = getEmailLogSummary();

  res.json({
    total_students: totalStudents,
    active_students: activeStudents,
    inactive_3d: inactive3d,
    inactive_7d: inactive7d,
    inactive_14d: inactive14d,
    inactive_30d: inactive30d,
    total_emails_sent: summary.total,
    successful_deliveries: summary.sent,
    failed_deliveries: summary.failed,
  });
});

app.get("/api/admin/email/verification-stats", requireAdmin, (_req, res) => {
  const students = listUsersByRole("student");
  const totalStudents = students.length;
  const verifiedStudents = students.filter((u) => u.email_verified).length;
  const unverifiedStudents = totalStudents - verifiedStudents;
  const rate = totalStudents > 0 ? Math.round((verifiedStudents / totalStudents) * 1000) / 10 : 0;

  res.json({
    total_students: totalStudents,
    verified_students: verifiedStudents,
    unverified_students: unverifiedStudents,
    verification_rate_percent: rate,
  });
});

app.get("/api/admin/email/config", requireAdmin, (_req, res) => {
  res.json({
    inactivity_intervals: [3, 7, 14, 30],
    email_notifications_enabled: (process.env.EMAIL_NOTIFICATIONS_ENABLED || "true").toLowerCase() === "true",
    reminder_time_hour: 9,
    reminder_time_minute: 0,
  });
});

app.post("/api/admin/email/test", requireAdmin, async (req, res, next) => {
  try {
    const toEmail = String(req.body?.to_email ?? "test@lasu.edu.ng");
    const inactivityDays = Number(req.body?.inactivity_days ?? 3);
    const result = await sendInactivityReminderEmail(toEmail, "Test Student", inactivityDays, getRequestOrigin(req));
    res.json(result);
  } catch (err) {
    next(err);
  }
});

app.post("/api/admin/email/trigger", requireAdmin, (_req, res) => {
  res.json({ triggered: true, stats: { sent: 0, skipped: 0, failed: 0 } });
});

app.get("/api/admin/email/logs", requireAdmin, (req, res) => {
  const page = Math.max(1, Number(req.query.page ?? 1) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(req.query.page_size ?? 50) || 50));
  const { items, total } = listEmailLogsPaged(page, pageSize);

  res.json({
    items,
    total,
    page,
    page_size: pageSize,
  });
});

app.get("/api/admin/admins", requireAdmin, (_req, res) => {
  const list = listUsersByRole("admin").map((u) => ({
    id: u.id,
    full_name: u.full_name,
    email: u.email,
    created_at: u.created_at,
  }));
  res.json(list);
});

app.post("/api/admin/admins", requireAdmin, (req: AuthedRequest, res) => {
  const fullName = String(req.body?.full_name ?? "").trim();
  const email = String(req.body?.email ?? "").trim().toLowerCase();
  const password = String(req.body?.password ?? "");

  if (fullName.length < 2 || !email.includes("@") || password.length < 10) {
    res.status(422).json({ detail: "Provide a valid name, email, and password (at least 10 characters)." });
    return;
  }
  if (findUserByEmail(email)) {
    res.status(409).json({ detail: "An account with this email already exists" });
    return;
  }

  const now = new Date().toISOString();
  const newAdmin = createUser({
    full_name: fullName,
    email,
    password_hash: bcrypt.hashSync(password, 10),
    role: "admin",
    created_at: now,
    last_login_at: null,
    last_activity_at: null,
    email_verified: true,
    email_verified_at: now,
    verification_token_hash: null,
    verification_token_expires_at: null,
    verification_email_sent_at: null,
    email_notifications_enabled: true,
    inactivity_reminders_enabled: true,
    scholarship_alerts_enabled: true,
  });
  addAudit(req.user!.id, "create", "admin", newAdmin.id);
  broadcastAdminUpdate("admin:created", { adminId: newAdmin.id });

  res.status(201).json({
    id: newAdmin.id,
    full_name: newAdmin.full_name,
    email: newAdmin.email,
    role: newAdmin.role,
  });
});

app.get("/api/admin/students", requireAdmin, (_req, res) => {
  const students = listUsersByRole("student");
  const scholarshipMap = new Map(listAllScholarships().map((s) => [s.id, s]));

  const list = students.map((u) => {
    const profile = findProfileByUserId(u.id);
    const studentApps = listApplicationsForStudent(u.id).map((item) =>
      serializeApplication(item, scholarshipMap),
    );
    const studentSaved = listSavedForStudent(u.id)
      .map((item) => {
        const s = scholarshipMap.get(item.scholarship_id);
        return s ? { saved_at: item.saved_at, scholarship: serializeScholarship(s) } : null;
      })
      .filter(Boolean);
    const studentRecs = listRecommendationsForStudent(u.id, 10)
      .map((r) => {
        const s = scholarshipMap.get(r.scholarship_id);
        return s
          ? {
              scholarship_id: r.scholarship_id,
              relevance_score: r.relevance_score,
              eligibility_status: r.eligibility_status,
              explanation: r.explanation,
              generated_at: r.generated_at,
              scholarship: serializeScholarship(s),
            }
          : null;
      })
      .filter(Boolean);

    return {
      id: u.id,
      full_name: u.full_name,
      email: u.email,
      email_verified: u.email_verified,
      created_at: u.created_at,
      last_login_at: u.last_login_at,
      last_activity_at: u.last_activity_at,
      profile: profile ? serializeProfile(profile, u) : null,
      applications: studentApps,
      saved_scholarships: studentSaved,
      recommendations: studentRecs,
      recent_activities: listStudentActivities(u.id, 15),
    };
  });
  res.json(list);
});

app.post("/api/admin/students/:id/verify", requireAdmin, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const student = findUserById(id);
  if (!student || student.role !== "student") {
    res.status(404).json({ detail: "Student not found" });
    return;
  }
  const now = new Date().toISOString();
  student.email_verified = true;
  student.email_verified_at = student.email_verified_at || now;
  student.verification_token_hash = null;
  student.verification_token_expires_at = null;
  updateUser(student);
  addAudit(req.user!.id, "verify", "student", student.id);
  recordStudentActivity(student.id, "email_verified", "Email verified by administrator", now);
  broadcastAdminUpdate("student:verified", { studentId: student.id });
  res.json({ id: student.id, email: student.email, email_verified: true });
});

app.get("/api/admin/applications", requireAdmin, (_req, res) => {
  const scholarshipMap = new Map(listAllScholarships().map((s) => [s.id, s]));
  const list = listAllApplications().map((item) => {
    const student = findUserById(item.student_id);
    const profile = findProfileByUserId(item.student_id);
    return {
      ...serializeApplication(item, scholarshipMap),
      student: {
        id: item.student_id,
        full_name: student?.full_name ?? "Student",
        email: student?.email ?? "",
        email_verified: student?.email_verified ?? false,
        matric_number: profile?.matric_number ?? null,
        faculty: profile?.faculty ?? null,
        department: profile?.department ?? null,
        academic_level: profile?.academic_level ?? null,
        cgpa: profile?.cgpa ?? null,
        financial_need_category: profile?.financial_need_category ?? null,
        profile_completion: profile?.profile_completion ?? 0,
      },
    };
  });
  res.json(list);
});

app.post("/api/admin/scholarships", requireAdmin, (req: AuthedRequest, res) => {
  const body = req.body ?? {};
  const name = String(body.name ?? "").trim();
  const provider = String(body.provider ?? "").trim();
  const description = String(body.description ?? "").trim();

  if (name.length < 3 || provider.length < 2 || description.length < 10) {
    res.status(422).json({ detail: "Name, provider, and description (min 10 chars) are required." });
    return;
  }

  const logoUrl = body.logo_url ? String(body.logo_url).trim() : null;
  if (logoUrl && !isValidHttpUrl(logoUrl)) {
    res.status(422).json({ detail: "Logo URL must be a valid http(s) URL." });
    return;
  }

  const applicationUrl = body.application_url ? String(body.application_url).trim() : null;
  if (applicationUrl && !isValidHttpUrl(applicationUrl)) {
    res.status(422).json({ detail: "Application URL must be a valid http(s) URL." });
    return;
  }

  const sourceType = body.source_type === "internal" ? "internal" : "external";
  const now = new Date().toISOString();

  const record = createScholarship({
    name,
    provider,
    logo_url: logoUrl,
    description,
    award_amount: String(body.award_amount ?? "Not specified").trim() || "Not specified",
    funding_type: String(body.funding_type ?? "General").trim() || "General",
    category: String(body.category ?? "Merit-based").trim() || "Merit-based",
    country: normalizeOptionalText(body.country) ?? null,
    source_type: sourceType,
    eligible_faculties: normalizeStringList(body.eligible_faculties),
    eligible_departments: normalizeStringList(body.eligible_departments),
    eligible_levels: normalizeStringList(body.eligible_levels),
    minimum_cgpa: body.minimum_cgpa !== null && body.minimum_cgpa !== undefined && body.minimum_cgpa !== ""
      ? Number(body.minimum_cgpa)
      : null,
    financial_need_requirement: normalizeOptionalText(body.financial_need_requirement) ?? null,
    other_requirements: normalizeStringList(body.other_requirements),
    required_documents: normalizeStringList(body.required_documents),
    application_deadline: body.application_deadline ? String(body.application_deadline) : null,
    application_url: applicationUrl,
    verification_status: "unverified",
    scholarship_status: "active",
    created_at: now,
    updated_at: now,
  });

  addAudit(req.user!.id, "create", "scholarship", record.id);
  broadcastAdminUpdate("scholarship:created", { scholarshipId: record.id });
  res.status(201).json(serializeScholarship(record));
});

app.get("/api/admin/scholarships", requireAdmin, (_req, res) => {
  const list = listAllScholarships()
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map(serializeScholarship);
  res.json(list);
});

app.patch("/api/admin/scholarships/:id/status", requireAdmin, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const scholarship = findScholarshipById(id);
  if (!scholarship) {
    res.status(404).json({ detail: "Scholarship not found" });
    return;
  }

  const verificationStatus = String(req.body?.verification_status ?? "");
  const scholarshipStatus = String(req.body?.scholarship_status ?? "");
  const validVerification = new Set(["unverified", "pending", "verified", "rejected"]);
  const validStatus = new Set(["active", "draft", "archived"]);

  if (!validVerification.has(verificationStatus) || !validStatus.has(scholarshipStatus)) {
    res.status(422).json({ detail: "Invalid verification or scholarship status." });
    return;
  }

  if (verificationStatus === "verified" && scholarshipStatus === "active") {
    if (!scholarship.application_url) {
      res.status(422).json({ detail: "Add the official application URL before publishing" });
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    if (scholarship.application_deadline && scholarship.application_deadline < today) {
      res.status(422).json({ detail: "An expired scholarship cannot be published" });
      return;
    }
  }

  scholarship.verification_status = verificationStatus;
  scholarship.scholarship_status = scholarshipStatus;
  scholarship.updated_at = new Date().toISOString();
  saveScholarshipRecord(scholarship);
  addAudit(req.user!.id, "review", "scholarship", scholarship.id);
  broadcastAdminUpdate("scholarship:updated", { scholarshipId: scholarship.id });
  res.json(serializeScholarship(scholarship));
});

app.put("/api/admin/scholarships/:id", requireAdmin, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const scholarship = findScholarshipById(id);
  if (!scholarship) {
    res.status(404).json({ detail: "Scholarship not found" });
    return;
  }

  const body = req.body ?? {};
  const name = String(body.name ?? "").trim();
  const provider = String(body.provider ?? "").trim();
  const description = String(body.description ?? "").trim();

  if (name.length < 3 || provider.length < 2 || description.length < 10) {
    res.status(422).json({ detail: "Name, provider, and description (min 10 chars) are required." });
    return;
  }

  const logoUrl = body.logo_url ? String(body.logo_url).trim() : null;
  const applicationUrl = body.application_url ? String(body.application_url).trim() : null;

  scholarship.name = name;
  scholarship.provider = provider;
  scholarship.logo_url = logoUrl;
  scholarship.description = description;
  scholarship.award_amount = String(body.award_amount ?? "Not specified").trim() || "Not specified";
  scholarship.funding_type = String(body.funding_type ?? "General").trim() || "General";
  scholarship.category = String(body.category ?? "Merit-based").trim() || "Merit-based";
  scholarship.country = normalizeOptionalText(body.country) ?? null;
  scholarship.source_type = body.source_type === "internal" ? "internal" : "external";
  scholarship.eligible_faculties = normalizeStringList(body.eligible_faculties);
  scholarship.eligible_departments = normalizeStringList(body.eligible_departments);
  scholarship.eligible_levels = normalizeStringList(body.eligible_levels);
  scholarship.minimum_cgpa =
    body.minimum_cgpa !== null && body.minimum_cgpa !== undefined && body.minimum_cgpa !== ""
      ? Number(body.minimum_cgpa)
      : null;
  scholarship.financial_need_requirement = normalizeOptionalText(body.financial_need_requirement) ?? null;
  scholarship.other_requirements = normalizeStringList(body.other_requirements);
  scholarship.required_documents = normalizeStringList(body.required_documents);
  scholarship.application_deadline = body.application_deadline ? String(body.application_deadline) : null;
  scholarship.application_url = applicationUrl;
  scholarship.verification_status = "unverified";
  scholarship.updated_at = new Date().toISOString();

  saveScholarshipRecord(scholarship);
  addAudit(req.user!.id, "update", "scholarship", scholarship.id);
  broadcastAdminUpdate("scholarship:updated", { scholarshipId: scholarship.id });
  res.json(serializeScholarship(scholarship));
});

app.delete("/api/admin/scholarships/:id", requireAdmin, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const scholarship = findScholarshipById(id);
  if (!scholarship) {
    res.status(404).json({ detail: "Scholarship not found" });
    return;
  }
  addAudit(req.user!.id, "delete", "scholarship", scholarship.id);
  deleteScholarshipById(id);
  broadcastAdminUpdate("scholarship:deleted", { scholarshipId: id });
  res.status(204).end();
});

app.delete("/api/admin/scholarships/:id/archive", requireAdmin, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const scholarship = findScholarshipById(id);
  if (!scholarship) {
    res.status(404).json({ detail: "Scholarship not found" });
    return;
  }
  addAudit(req.user!.id, "archive", "scholarship", scholarship.id);
  scholarship.scholarship_status = "archived";
  scholarship.updated_at = new Date().toISOString();
  saveScholarshipRecord(scholarship);
  broadcastAdminUpdate("scholarship:archived", { scholarshipId: id });
  res.status(204).end();
});

// Fallback for unknown /api routes
app.use("/api/*", (_req, res) => {
  res.status(404).json({ detail: "Not found" });
});

// --- Frontend / Vite Integration ---
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      configFile: path.resolve(__dirname, "vite.config.ts"),
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`LASU ScholarMatch server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
