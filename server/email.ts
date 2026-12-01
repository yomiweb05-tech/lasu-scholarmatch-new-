import nodemailer from "nodemailer";

export type EmailSendResult = {
  sent: boolean;
  subject: string;
  messageId?: string;
  response?: string;
  error?: string;
};

function isSmtpConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD);
}

function isLocalUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(url);
}

function getBaseUrl(requestOrigin?: string): string {
  const candidates = [
    requestOrigin && !isLocalUrl(requestOrigin) ? requestOrigin : undefined,
    process.env.APP_URL,
    requestOrigin,
    process.env.FRONTEND_URL && !isLocalUrl(process.env.FRONTEND_URL) ? process.env.FRONTEND_URL : undefined,
    "http://localhost:3000",
  ];
  const chosen = candidates.find((c): c is string => Boolean(c && c.trim()));
  return (chosen || "http://localhost:3000").replace(/\/$/, "");
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatFromAddress(): { displayFrom: string; rawAddress: string } {
  const raw = (process.env.SMTP_FROM || process.env.SMTP_USER || "no-reply@lasuscholarmatch.com").trim();
  if (raw.includes("<") && raw.includes(">")) {
    const match = raw.match(/<([^>]+)>/);
    return { displayFrom: raw, rawAddress: match ? match[1].trim() : raw };
  }
  return { displayFrom: `LASU ScholarMatch <${raw}>`, rawAddress: raw };
}

function htmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<\/div>/gi, "\n")
    .replace(/<\/li>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function renderResponsiveEmailLayout(options: {
  title: string;
  preheader: string;
  badge: string;
  headline: string;
  bodyHtml: string;
  footerNote?: string;
}): string {
  const safeTitle = escapeHtml(options.title);
  const safePreheader = escapeHtml(options.preheader);
  const safeBadge = escapeHtml(options.badge);
  const safeHeadline = escapeHtml(options.headline);
  const safeFooter = escapeHtml(
    options.footerNote ||
      "Verify scholarship eligibility, requirements, and deadlines directly with official providers before applying.",
  );

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <title>${safeTitle}</title>
  <style>
    @media only screen and (max-width: 600px) {
      .email-shell {
        padding: 12px 10px !important;
      }
      .email-hero-pad {
        padding: 24px 20px !important;
      }
      .email-card-pad {
        padding: 22px 18px !important;
      }
      .email-h1 {
        font-size: 22px !important;
        line-height: 1.28 !important;
      }
      .email-cta {
        display: block !important;
        width: 100% !important;
        text-align: center !important;
        box-sizing: border-box !important;
      }
      .stack-col {
        display: block !important;
        width: 100% !important;
        padding-right: 0 !important;
        padding-bottom: 12px !important;
      }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:#f2f5fa;color:#12203a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${safePreheader}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background-color:#f2f5fa;">
    <tr>
      <td align="center" class="email-shell" style="padding:28px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background-color:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e1e8f2;box-shadow:0 12px 32px rgba(18,32,58,0.08);">
          <tr>
            <td class="email-hero-pad" style="background-color:#0051cc;background-image:linear-gradient(135deg,#00358a 0%,#0051cc 58%,#0b63e5 100%);padding:28px 32px;color:#ffffff;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="font-size:21px;font-weight:800;letter-spacing:-0.4px;color:#ffffff;">
                    Scholar<span style="color:#ffd700;">Match</span>
                    <div style="font-size:11px;font-weight:700;letter-spacing:1.6px;color:#cfe2ff;margin-top:3px;text-transform:uppercase;">LASU Student Platform</div>
                  </td>
                  <td align="right" valign="top">
                    <span style="display:inline-block;padding:5px 10px;border-radius:999px;background-color:rgba(255,255,255,0.16);color:#ffffff;font-size:11px;font-weight:700;letter-spacing:0.7px;text-transform:uppercase;white-space:nowrap;">${safeBadge}</span>
                  </td>
                </tr>
              </table>
              <h1 class="email-h1" style="margin:20px 0 0;font-size:26px;line-height:1.25;font-weight:800;color:#ffffff;letter-spacing:-0.4px;">${safeHeadline}</h1>
            </td>
          </tr>
          <tr>
            <td class="email-card-pad" style="padding:30px 32px;font-size:15px;line-height:1.65;color:#2c3a4f;">
              ${options.bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;background-color:#f7f9fc;border-top:1px solid #e7edf5;font-size:12.5px;line-height:1.55;color:#627084;">
              <strong style="color:#12203a;">LASU ScholarMatch</strong> · Scholarship Discovery &amp; Application Workspace for Lagos State University Students<br />
              <span>${safeFooter}</span>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function sendEmail(
  toEmail: string,
  subject: string,
  htmlBody: string,
  textBody?: string,
): Promise<EmailSendResult> {
  if (!isSmtpConfigured()) {
    console.log(`[email:dev] To: ${toEmail}\nSubject: ${subject}\n\n${textBody || htmlToText(htmlBody)}`);
    return { sent: false, subject, error: "SMTP is not configured." };
  }

  const port = Number(process.env.SMTP_PORT || "587");
  const useSsl = (process.env.SMTP_USE_SSL || "false").toLowerCase() === "true" || port === 465;
  const { displayFrom, rawAddress } = formatFromAddress();

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: useSsl,
    requireTLS: !useSsl,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASSWORD,
    },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 8000,
  });

  try {
    const info = await transporter.sendMail({
      from: displayFrom,
      replyTo: rawAddress,
      to: toEmail,
      subject,
      text: textBody ?? htmlToText(htmlBody),
      html: htmlBody,
    });

    const accepted = Array.isArray(info.accepted) ? info.accepted : [];
    const rejected = Array.isArray(info.rejected) ? info.rejected : [];

    if (rejected.length > 0 || accepted.length === 0) {
      const errorMsg = `SMTP rejected recipient(s): ${rejected.join(", ") || toEmail}`;
      console.warn(errorMsg, info.response);
      return { sent: false, subject, messageId: info.messageId, response: info.response, error: errorMsg };
    }

    console.log(`Sent '${subject}' email to ${toEmail} (messageId=${info.messageId}, response=${info.response})`);
    return { sent: true, subject, messageId: info.messageId, response: info.response };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.warn(`Failed to send email to ${toEmail}:`, errorMsg);
    return { sent: false, subject, error: errorMsg };
  } finally {
    transporter.close();
  }
}

export async function sendVerificationEmail(
  toEmail: string,
  fullName: string,
  verificationToken: string,
  requestOrigin?: string,
): Promise<EmailSendResult> {
  const firstName = fullName.trim().split(/\s+/)[0] || "Student";
  const safeFirstName = escapeHtml(firstName);
  const baseUrl = getBaseUrl(requestOrigin);
  const verificationUrl = `${baseUrl}/verify-email?token=${encodeURIComponent(verificationToken)}`;
  const safeUrl = escapeHtml(verificationUrl);
  const subject = "Confirm your LASU ScholarMatch email address";

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:15.5px;color:#12203a;">Hi <strong>${safeFirstName}</strong>,</p>
    <p style="margin:0 0 18px;font-size:15px;color:#415066;">
      Thanks for creating your <strong>LASU ScholarMatch</strong> account. Click the button below to confirm your email address and go straight to your student dashboard:
    </p>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0;">
      <tr>
        <td>
          <a href="${safeUrl}" class="email-cta" style="display:inline-block;padding:13px 26px;background-color:#0051cc;color:#ffffff;font-weight:700;font-size:15px;text-decoration:none;border-radius:10px;">Confirm email &amp; open dashboard</a>
        </td>
      </tr>
    </table>
    <div style="margin:0 0 18px;padding:14px 16px;background-color:#f6f8fc;border:1px solid #e4eaf3;border-radius:10px;font-size:13.5px;color:#516075;">
      If the button does not work, copy and paste this link into your browser:<br />
      <a href="${safeUrl}" style="color:#0051cc;word-break:break-all;font-weight:600;">${safeUrl}</a>
    </div>
    <p style="margin:0;font-size:13px;color:#738096;">This confirmation link expires in 24 hours. If you did not create this account, you can safely ignore this email.</p>
  `;

  const htmlBody = renderResponsiveEmailLayout({
    title: "Confirm your email address",
    preheader: "Confirm your email address to activate your LASU ScholarMatch student dashboard.",
    badge: "Verify Email",
    headline: "Confirm your email address",
    bodyHtml,
  });

  const textBody =
    `Hi ${firstName},\n\n` +
    `Thanks for creating a LASU ScholarMatch account.\n\n` +
    `Please confirm your email address by opening this link:\n${verificationUrl}\n\n` +
    `This link expires in 24 hours. If you did not create this account, you can ignore this email.\n\n` +
    `LASU ScholarMatch`;

  return sendEmail(toEmail, subject, htmlBody, textBody);
}

export async function sendWelcomeEmail(
  toEmail: string,
  fullName: string,
  requestOrigin?: string,
): Promise<EmailSendResult> {
  const trimmedName = fullName.trim() || "LASU Student";
  const firstName = trimmedName.split(/\s+/)[0] || "Student";
  const safeFirstName = escapeHtml(firstName);
  const safeFullName = escapeHtml(trimmedName);
  const baseUrl = getBaseUrl(requestOrigin);
  const safeBaseUrl = escapeHtml(`${baseUrl}/`);
  const subject = "Welcome to LASU ScholarMatch – Your Scholarship Journey Starts Here";

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:16px;color:#12203a;">Hi <strong>${safeFirstName}</strong>,</p>
    <p style="margin:0 0 18px;font-size:15px;color:#3d4c63;">
      Welcome to <strong>LASU ScholarMatch</strong>! Your student account for <strong>${safeFullName}</strong> has been created, and you now have one organized workspace built specifically to help Lagos State University students discover, compare, and track scholarships that truly fit their academic journey.
    </p>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 22px;background-color:#f5f8fe;border:1px solid #dce6f7;border-radius:12px;">
      <tr>
        <td style="padding:18px 20px;">
          <div style="font-size:12px;font-weight:800;letter-spacing:1.1px;text-transform:uppercase;color:#0051cc;margin-bottom:10px;">What You Can Do On LASU ScholarMatch</div>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td style="padding:6px 0;font-size:14.5px;color:#1f2e45;">
                <strong style="color:#0051cc;">&#10003; Explore 570+ Verified Scholarships:</strong> Browse local Nigerian, Federal, Commonwealth, STEM, Medical, Law, Merit, and Need-Based funding opportunities.
              </td>
            </tr>
            <tr>
              <td style="padding:6px 0;font-size:14.5px;color:#1f2e45;">
                <strong style="color:#0051cc;">&#10003; Personalized Eligibility Matching:</strong> Match around your faculty, department, academic level, CGPA, and interests—with clear notes if any details are missing.
              </td>
            </tr>
            <tr>
              <td style="padding:6px 0;font-size:14.5px;color:#1f2e45;">
                <strong style="color:#0051cc;">&#10003; Save &amp; Track Applications:</strong> Bookmark top matches, monitor upcoming deadlines, and track every stage from Preparing to Submitted.
              </td>
            </tr>
            <tr>
              <td style="padding:6px 0;font-size:14.5px;color:#1f2e45;">
                <strong style="color:#0051cc;">&#10003; Helpful Deadline Reminders:</strong> Receive timely notifications so important application windows never slip past you.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>

    <div style="font-size:13px;font-weight:800;letter-spacing:0.9px;text-transform:uppercase;color:#12203a;margin:0 0 12px;">Your First 3 Steps</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;">
      <tr>
        <td class="stack-col" width="33%" valign="top" style="padding-right:10px;">
          <div style="background-color:#ffffff;border:1px solid #e3e9f2;border-radius:10px;padding:14px;">
            <div style="font-size:12px;font-weight:800;color:#0051cc;margin-bottom:4px;">01 · Confirm &amp; Sign In</div>
            <div style="font-size:13px;line-height:1.45;color:#516075;">Click your confirmation link (if sent) to jump straight into your dashboard.</div>
          </div>
        </td>
        <td class="stack-col" width="33%" valign="top" style="padding-right:10px;">
          <div style="background-color:#ffffff;border:1px solid #e3e9f2;border-radius:10px;padding:14px;">
            <div style="font-size:12px;font-weight:800;color:#0051cc;margin-bottom:4px;">02 · Build Your Profile</div>
            <div style="font-size:13px;line-height:1.45;color:#516075;">Add your faculty, level, CGPA, and goals to unlock Top Matches.</div>
          </div>
        </td>
        <td class="stack-col" width="34%" valign="top">
          <div style="background-color:#ffffff;border:1px solid #e3e9f2;border-radius:10px;padding:14px;">
            <div style="font-size:12px;font-weight:800;color:#0051cc;margin-bottom:4px;">03 · Save &amp; Apply</div>
            <div style="font-size:13px;line-height:1.45;color:#516075;">Shortlist relevant awards and organize every application step.</div>
          </div>
        </td>
      </tr>
    </table>

    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 18px;">
      <tr>
        <td>
          <a href="${safeBaseUrl}" class="email-cta" style="display:inline-block;padding:13px 26px;background-color:#0051cc;color:#ffffff;font-weight:700;font-size:15px;text-decoration:none;border-radius:10px;">Explore LASU ScholarMatch</a>
        </td>
      </tr>
    </table>

    <p style="margin:0;font-size:13.5px;color:#66758a;">
      We are excited to support your academic goals at Lagos State University. Good luck with your scholarship search!
    </p>
  `;

  const htmlBody = renderResponsiveEmailLayout({
    title: "Welcome to LASU ScholarMatch",
    preheader: "Welcome to LASU ScholarMatch! Discover 570+ scholarships matched to your LASU student profile.",
    badge: "Welcome",
    headline: `Welcome aboard, ${firstName}!`,
    bodyHtml,
  });

  const textBody =
    `Hi ${firstName},\n\n` +
    `Welcome to LASU ScholarMatch! Your student account (${trimmedName}) has been created.\n\n` +
    `What you can do on LASU ScholarMatch:\n` +
    `- Explore 570+ Verified Scholarships across Nigerian, Federal, International, STEM, Medical, Law, Merit, and Need-Based opportunities.\n` +
    `- Get Personalized Eligibility Matches based on your faculty, department, academic level, CGPA, and scholarship interests.\n` +
    `- Save & Track Applications in one organized workspace with clear status milestones.\n` +
    `- Stay on top of upcoming deadlines with timely reminders.\n\n` +
    `Your first 3 steps:\n` +
    `1. Confirm your email address (using the verification link if sent) and open your dashboard.\n` +
    `2. Complete your academic profile to unlock Top Matches.\n` +
    `3. Save opportunities and track your application progress.\n\n` +
    `Open LASU ScholarMatch: ${baseUrl}/\n\n` +
    `Verify scholarship details and deadlines with providers before applying.\n` +
    `LASU ScholarMatch`;

  return sendEmail(toEmail, subject, htmlBody, textBody);
}

export async function sendInactivityReminderEmail(
  toEmail: string,
  firstName: string,
  inactivityDays: number,
  requestOrigin?: string,
): Promise<{ success: boolean; subject: string; body: string; error?: string }> {
  const safeFirst = escapeHtml(firstName);
  const baseUrl = getBaseUrl(requestOrigin);
  const safeBaseUrl = escapeHtml(`${baseUrl}/`);
  const subject = `Your Scholarship Opportunities Are Waiting (${inactivityDays}-day reminder) – LASU ScholarMatch`;
  const body = `Hi ${firstName},\n\nIt has been ${inactivityDays} days since your last visit to LASU ScholarMatch. Log in at ${baseUrl}/ to check for new scholarship matches.`;

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:15.5px;color:#12203a;">Hi <strong>${safeFirst}</strong>,</p>
    <p style="margin:0 0 18px;font-size:15px;color:#415066;">
      It has been <strong>${inactivityDays} days</strong> since your last visit to <strong>LASU ScholarMatch</strong>. New funding opportunities and approaching application deadlines may be waiting for your profile.
    </p>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0;">
      <tr>
        <td>
          <a href="${safeBaseUrl}" class="email-cta" style="display:inline-block;padding:13px 26px;background-color:#0051cc;color:#ffffff;font-weight:700;font-size:15px;text-decoration:none;border-radius:10px;">Check my scholarship matches</a>
        </td>
      </tr>
    </table>
  `;

  const htmlBody = renderResponsiveEmailLayout({
    title: "Your scholarship opportunities are waiting",
    preheader: `It has been ${inactivityDays} days since your last visit to LASU ScholarMatch.`,
    badge: "Reminder",
    headline: "New scholarship deadlines may be waiting",
    bodyHtml,
  });

  const result = await sendEmail(toEmail, subject, htmlBody, body);
  return { success: result.sent, subject, body, error: result.error };
}
