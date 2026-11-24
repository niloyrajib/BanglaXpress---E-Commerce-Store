import crypto from 'crypto';
import nodemailer from 'nodemailer';
import type {
  CmsContactSubmission,
  CmsEmailDeliveryAttempt,
  CmsEmailProviderName,
  CmsEmailTransportStatus
} from '../src/types/cms.ts';
import { readDb, writeDb } from './db.ts';

export const CONTACT_RECIPIENT_EMAIL = 'support@banglaxpress.store';
export const CONTACT_WEBSITE_URL = 'https://banglaxpress.store';
export const DEFAULT_CONTACT_FROM_NAME = 'BanglaXpress Support';
export const DEFAULT_CONTACT_FROM_EMAIL = 'support@banglaxpress.store';
export const DEFAULT_CONTACT_SENDER = `${DEFAULT_CONTACT_FROM_NAME} <${DEFAULT_CONTACT_FROM_EMAIL}>`;

const RETRY_DELAYS_MS = [30_000, 120_000, 300_000];
const MAX_AUTO_RETRIES = RETRY_DELAYS_MS.length;

// ============================================================================
// VALIDATION & SANITIZATION (Header Injection + XSS Prevention)
// ============================================================================
export function stripHeaderInjection(value: unknown, maxLen = 200): string {
  return String(value ?? '')
    .replace(/[\r\n\0\x00-\x1F\x7F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function sanitizePlainText(value: unknown, maxLen = 3000): string {
  return String(value ?? '')
    .replace(/\0/g, '')
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isValidEmailAddress(email: string): boolean {
  if (!email) return false;
  if (email.length > 160 || /[\r\n\0]/.test(email)) return false;
  return /^[^\s@<>()[\]\\,;:\s@"]+@[^\s@<>()[\]\\,;:\s@"]+\.[^\s@<>()[\]\\,;:\s@"]{2,}$/.test(
    email
  );
}

export function isValidPhoneNumber(phone: string): boolean {
  if (!phone) return false;
  if (phone.length > 30 || /[\r\n\0]/.test(phone)) return false;
  // Reject letters or unexpected symbols
  if (!/^[+]?[\d\s\-()]+$/.test(phone)) return false;
  const digits = phone.replace(/\D/g, '');
  // Standard Bangladesh mobile format check (01XXXXXXXXX or 8801XXXXXXXXX)
  if (digits.startsWith('01')) {
    return /^01[3-9]\d{8}$/.test(digits);
  }
  if (digits.startsWith('8801')) {
    return /^8801[3-9]\d{8}$/.test(digits);
  }
  // General international phone numbers (7 to 15 digits)
  return digits.length >= 7 && digits.length <= 15;
}

export function generateSubmissionId(): string {
  const now = new Date();
  const datePart = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(
    now.getUTCDate()
  ).padStart(2, '0')}`;
  const randPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `BX-INQ-${datePart}-${randPart}`;
}

export function sanitizeSafeError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Email delivery error');
  return raw
    .replace(/(re_[A-Za-z0-9_]+|SG\.[A-Za-z0-9._-]+|key-[A-Za-z0-9]+|Bearer\s+\S+)/gi, '[REDACTED]')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, 320);
}

// ============================================================================
// EMAIL TRANSPORT DETECTION (Server-side Environment Variables Only)
// ============================================================================
function resolveActiveProvider(): CmsEmailProviderName {
  const explicit = String(process.env.CONTACT_EMAIL_PROVIDER || 'auto')
    .trim()
    .toLowerCase();

  const hasResend = Boolean(process.env.RESEND_API_KEY?.trim());
  const hasSendgrid = Boolean(process.env.SENDGRID_API_KEY?.trim());
  const hasMailgun = Boolean(
    process.env.MAILGUN_API_KEY?.trim() && process.env.MAILGUN_DOMAIN?.trim()
  );
  const hasSmtp = Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );

  if (explicit === 'resend') return hasResend ? 'resend' : 'none';
  if (explicit === 'sendgrid') return hasSendgrid ? 'sendgrid' : 'none';
  if (explicit === 'mailgun') return hasMailgun ? 'mailgun' : 'none';
  if (hasResend) return 'resend';
  if (explicit === 'smtp') return hasSmtp ? 'smtp' : 'none';

  if (hasSmtp) return 'smtp';
  if (hasSendgrid) return 'sendgrid';
  if (hasMailgun) return 'mailgun';
  return 'none';
}

function getConfiguredSender(): string {
  const rawFrom =
    process.env.CONTACT_EMAIL_FROM?.trim() ||
    process.env.SMTP_FROM?.trim() ||
    process.env.RESEND_FROM?.trim() ||
    DEFAULT_CONTACT_SENDER;
  const cleaned = stripHeaderInjection(rawFrom, 200) || DEFAULT_CONTACT_SENDER;
  if (cleaned && !cleaned.includes('<') && isValidEmailAddress(cleaned)) {
    return `${DEFAULT_CONTACT_FROM_NAME} <${cleaned}>`;
  }
  return cleaned;
}

export function getEmailTransportStatus(): CmsEmailTransportStatus {
  const activeProvider = resolveActiveProvider();
  return {
    configured: activeProvider !== 'none',
    activeProvider,
    recipientEmail: CONTACT_RECIPIENT_EMAIL,
    senderEmail: getConfiguredSender(),
    websiteUrl: CONTACT_WEBSITE_URL,
    missingEnvHint:
      activeProvider === 'none'
        ? 'Email Provider: Resend · From: BanglaXpress Support <support@banglaxpress.store> · To: support@banglaxpress.store. Add RESEND_API_KEY in server environment secrets (.env / cPanel Node.js env vars) to activate live email delivery.'
        : `Active provider: ${activeProvider.toUpperCase()}`
  };
}

// ============================================================================
// EMAIL CONTENT BUILDERS (Exact BanglaXpress Format)
// ============================================================================
function formatSubmissionDate(iso: string): string {
  try {
    const d = new Date(iso);
    return `${d.toLocaleString('en-US', {
      timeZone: 'Asia/Dhaka',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    })} (BST)`;
  } catch {
    return iso;
  }
}

export function buildContactEmailSubject(rawSubject?: string): string {
  const clean = stripHeaderInjection(rawSubject || '', 180);
  if (!clean) {
    return 'New Customer Inquiry – BanglaXpress';
  }
  return `[BanglaXpress Contact Form] – ${clean}`;
}

export function buildContactNotificationPayload(submission: CmsContactSubmission): {
  to: string;
  from: string;
  replyTo?: string;
  subject: string;
  text: string;
  html: string;
} {
  const formattedDate = formatSubmissionDate(submission.createdAt);
  const safeName = stripHeaderInjection(submission.name, 120);
  const safePhone = stripHeaderInjection(submission.phone, 40);
  const safeEmail = isValidEmailAddress(submission.email)
    ? stripHeaderInjection(submission.email, 160)
    : '';
  const displaySubject = stripHeaderInjection(submission.subject || '', 180) || 'Not provided';
  const cleanMessage = sanitizePlainText(submission.message, 3000);
  const emailSubject = buildContactEmailSubject(submission.subject);

  const text = [
    'Customer Contact Form Submission',
    '',
    `Website: ${CONTACT_WEBSITE_URL}`,
    '',
    `Customer Name: ${safeName}`,
    '',
    `Phone Number: ${safePhone}`,
    '',
    `Email Address: ${safeEmail || 'Not provided'}`,
    '',
    `Subject: ${displaySubject}`,
    '',
    'Message:',
    '',
    cleanMessage,
    '',
    `Submission Date: ${formattedDate}`,
    '',
    `Submission ID: ${submission.id}`
  ].join('\n');

  const htmlMessage = escapeHtml(cleanMessage).replace(/\n/g, '<br />');
  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <div style="max-width:620px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
    <div style="background:#0f172a;padding:20px 24px;border-bottom:3px solid #e11d48;">
      <p style="margin:0;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#fda4af;">BanglaXpress Customer Support</p>
      <h1 style="margin:6px 0 0;font-size:18px;font-weight:800;color:#ffffff;">Customer Contact Form Submission</h1>
    </div>
    <div style="padding:24px;font-size:14px;line-height:1.6;">
      <table style="width:100%;border-collapse:collapse;margin-bottom:18px;">
        <tr>
          <td style="padding:8px 0;color:#64748b;width:150px;font-weight:600;">Website</td>
          <td style="padding:8px 0;color:#0f172a;"><a href="${CONTACT_WEBSITE_URL}" style="color:#e11d48;text-decoration:none;font-weight:600;">${CONTACT_WEBSITE_URL}</a></td>
        </tr>
        <tr>
          <td style="padding:8px 0;color:#64748b;font-weight:600;border-top:1px solid #f1f5f9;">Customer Name</td>
          <td style="padding:8px 0;color:#0f172a;font-weight:700;border-top:1px solid #f1f5f9;">${escapeHtml(safeName)}</td>
        </tr>
        <tr>
          <td style="padding:8px 0;color:#64748b;font-weight:600;border-top:1px solid #f1f5f9;">Phone Number</td>
          <td style="padding:8px 0;color:#0f172a;font-family:monospace;border-top:1px solid #f1f5f9;">${escapeHtml(safePhone)}</td>
        </tr>
        <tr>
          <td style="padding:8px 0;color:#64748b;font-weight:600;border-top:1px solid #f1f5f9;">Email Address</td>
          <td style="padding:8px 0;color:#0f172a;border-top:1px solid #f1f5f9;">${safeEmail ? escapeHtml(safeEmail) : '<span style="color:#94a3b8;">Not provided</span>'}</td>
        </tr>
        <tr>
          <td style="padding:8px 0;color:#64748b;font-weight:600;border-top:1px solid #f1f5f9;">Subject</td>
          <td style="padding:8px 0;color:#0f172a;font-weight:600;border-top:1px solid #f1f5f9;">${escapeHtml(displaySubject)}</td>
        </tr>
      </table>

      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px;margin-bottom:18px;">
        <p style="margin:0 0 8px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:#475569;">Message</p>
        <div style="color:#1e293b;font-size:14px;white-space:normal;">${htmlMessage}</div>
      </div>

      <div style="font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:14px;">
        <div><strong>Submission Date:</strong> ${escapeHtml(formattedDate)}</div>
        <div style="margin-top:4px;"><strong>Submission ID:</strong> <span style="font-family:monospace;color:#0f172a;">${escapeHtml(submission.id)}</span></div>
      </div>
    </div>
  </div>
</body>
</html>`;

  return {
    to: CONTACT_RECIPIENT_EMAIL,
    from: getConfiguredSender(),
    ...(safeEmail ? { replyTo: safeEmail } : {}),
    subject: emailSubject,
    text,
    html
  };
}

// ============================================================================
// TRANSACTIONAL EMAIL DISPATCHERS (Resend, SMTP, SendGrid, Mailgun)
// ============================================================================
export interface TransactionalEmailInput {
  to: string;
  from?: string;
  replyTo?: string;
  subject: string;
  text: string;
  html: string;
}

export interface TransactionalEmailResult {
  ok: boolean;
  provider: CmsEmailProviderName;
  messageId?: string;
  error?: string;
  retryable: boolean;
}

function parseFromHeader(fromHeader: string): { name?: string; email: string } {
  const match = fromHeader.match(/^(.*?)\s*<([^<>]+)>$/);
  if (match) {
    return { name: match[1].trim().replace(/^"|"$/g, ''), email: match[2].trim() };
  }
  return { email: fromHeader.trim() };
}

export async function sendTransactionalEmail(
  input: TransactionalEmailInput
): Promise<TransactionalEmailResult> {
  const provider = resolveActiveProvider();
  const from = stripHeaderInjection(input.from || getConfiguredSender(), 200);
  const to = stripHeaderInjection(input.to, 160);
  const subject = stripHeaderInjection(input.subject, 240);
  const replyTo =
    input.replyTo && isValidEmailAddress(input.replyTo)
      ? stripHeaderInjection(input.replyTo, 160)
      : undefined;

  if (!isValidEmailAddress(to)) {
    return {
      ok: false,
      provider,
      error: 'Invalid recipient email address.',
      retryable: false
    };
  }

  if (provider === 'none') {
    return {
      ok: false,
      provider: 'none',
      error:
        'Email delivery provider is not configured on the server. Configure RESEND_API_KEY or SMTP credentials (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS) in environment secrets.',
      retryable: false
    };
  }

  // 1. RESEND API
  if (provider === 'resend') {
    const apiKey = process.env.RESEND_API_KEY?.trim() || '';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from,
          to: [to],
          subject,
          text: input.text,
          html: input.html,
          ...(replyTo ? { reply_to: replyTo } : {})
        }),
        signal: controller.signal
      });
      const json = (await resp.json().catch(() => ({}))) as { id?: string; message?: string };
      if (!resp.ok) {
        const retryable = resp.status === 429 || resp.status >= 500;
        return {
          ok: false,
          provider: 'resend',
          error: sanitizeSafeError(json?.message || `Resend API HTTP ${resp.status}`),
          retryable
        };
      }
      return {
        ok: true,
        provider: 'resend',
        messageId: json?.id || `resend-${Date.now()}`,
        retryable: false
      };
    } catch (err) {
      return {
        ok: false,
        provider: 'resend',
        error: sanitizeSafeError(err),
        retryable: true
      };
    } finally {
      clearTimeout(timer);
    }
  }

  // 2. SENDGRID API
  if (provider === 'sendgrid') {
    const apiKey = process.env.SENDGRID_API_KEY?.trim() || '';
    const parsedFrom = parseFromHeader(from);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const resp = await fetch('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: to }] }],
          from: parsedFrom.name
            ? { email: parsedFrom.email, name: parsedFrom.name }
            : { email: parsedFrom.email },
          ...(replyTo ? { reply_to: { email: replyTo } } : {}),
          subject,
          content: [
            { type: 'text/plain', value: input.text },
            { type: 'text/html', value: input.html }
          ]
        }),
        signal: controller.signal
      });
      if (!resp.ok) {
        const errBody = await resp.text().catch(() => '');
        const retryable = resp.status === 429 || resp.status >= 500;
        return {
          ok: false,
          provider: 'sendgrid',
          error: sanitizeSafeError(errBody || `SendGrid API HTTP ${resp.status}`),
          retryable
        };
      }
      return {
        ok: true,
        provider: 'sendgrid',
        messageId: resp.headers.get('x-message-id') || `sg-${Date.now()}`,
        retryable: false
      };
    } catch (err) {
      return {
        ok: false,
        provider: 'sendgrid',
        error: sanitizeSafeError(err),
        retryable: true
      };
    } finally {
      clearTimeout(timer);
    }
  }

  // 3. MAILGUN API
  if (provider === 'mailgun') {
    const apiKey = process.env.MAILGUN_API_KEY?.trim() || '';
    const domain = stripHeaderInjection(process.env.MAILGUN_DOMAIN || '', 120);
    const region = String(process.env.MAILGUN_REGION || 'us')
      .trim()
      .toLowerCase();
    const baseHost = region === 'eu' ? 'https://api.eu.mailgun.net' : 'https://api.mailgun.net';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const formBody = new URLSearchParams();
      formBody.set('from', from);
      formBody.set('to', to);
      formBody.set('subject', subject);
      formBody.set('text', input.text);
      formBody.set('html', input.html);
      if (replyTo) formBody.set('h:Reply-To', replyTo);

      const authHeader = Buffer.from(`api:${apiKey}`).toString('base64');
      const resp = await fetch(`${baseHost}/v3/${encodeURIComponent(domain)}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: formBody.toString(),
        signal: controller.signal
      });
      const json = (await resp.json().catch(() => ({}))) as { id?: string; message?: string };
      if (!resp.ok) {
        const retryable = resp.status === 429 || resp.status >= 500;
        return {
          ok: false,
          provider: 'mailgun',
          error: sanitizeSafeError(json?.message || `Mailgun API HTTP ${resp.status}`),
          retryable
        };
      }
      return {
        ok: true,
        provider: 'mailgun',
        messageId: json?.id || `mg-${Date.now()}`,
        retryable: false
      };
    } catch (err) {
      return {
        ok: false,
        provider: 'mailgun',
        error: sanitizeSafeError(err),
        retryable: true
      };
    } finally {
      clearTimeout(timer);
    }
  }

  // 4. AUTHENTICATED SMTP (Nodemailer)
  const host = process.env.SMTP_HOST?.trim() || '';
  const port = Number(process.env.SMTP_PORT || 587);
  const secure =
    String(process.env.SMTP_SECURE || '').toLowerCase() === 'true' || port === 465;
  const user = process.env.SMTP_USER?.trim() || '';
  const pass = process.env.SMTP_PASS?.trim() || '';

  try {
    const transporter = nodemailer.createTransport({
      host,
      port: Number.isFinite(port) && port > 0 ? port : 587,
      secure,
      auth: { user, pass },
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 20_000
    });

    const info = await transporter.sendMail({
      from,
      to,
      ...(replyTo ? { replyTo } : {}),
      subject,
      text: input.text,
      html: input.html
    });

    return {
      ok: true,
      provider: 'smtp',
      messageId: info.messageId || `smtp-${Date.now()}`,
      retryable: false
    };
  } catch (err: any) {
    const code = Number(err?.responseCode || 0);
    const retryable =
      code === 0 || (code >= 400 && code < 500) || err?.code === 'ETIMEDOUT' || err?.code === 'ECONNECTION';
    return {
      ok: false,
      provider: 'smtp',
      error: sanitizeSafeError(err),
      retryable
    };
  }
}

// ============================================================================
// SUBMISSION EMAIL DELIVERY + BACKGROUND RETRY QUEUE
// ============================================================================
export async function deliverContactSubmissionEmail(
  submission: CmsContactSubmission,
  triggeredBy: CmsEmailDeliveryAttempt['triggeredBy']
): Promise<TransactionalEmailResult> {
  const payload = buildContactNotificationPayload(submission);
  const result = await sendTransactionalEmail(payload);
  const nowIso = new Date().toISOString();

  if (!Array.isArray(submission.deliveryAttempts)) {
    submission.deliveryAttempts = [];
  }
  const attemptNumber = submission.deliveryAttempts.length + 1;
  submission.deliveryAttempts.unshift({
    attemptNumber,
    attemptedAt: nowIso,
    provider: result.provider,
    status: result.ok ? 'sent' : 'failed',
    ...(result.messageId ? { messageId: result.messageId } : {}),
    ...(result.error ? { error: result.error } : {}),
    triggeredBy
  });
  if (submission.deliveryAttempts.length > 25) {
    submission.deliveryAttempts = submission.deliveryAttempts.slice(0, 25);
  }

  submission.recipientEmail = CONTACT_RECIPIENT_EMAIL;
  submission.sourceWebsite = CONTACT_WEBSITE_URL;
  submission.emailProvider = result.provider;
  submission.updatedAt = nowIso;

  if (result.ok) {
    submission.emailDeliveryStatus = 'sent';
    submission.emailMessageId = result.messageId;
    submission.emailLastError = null;
    submission.emailSentAt = nowIso;
    submission.nextRetryAt = null;
  } else {
    submission.emailLastError = result.error || 'Email delivery failed.';
    const currentRetries = submission.retryCount || 0;
    if (result.retryable && currentRetries < MAX_AUTO_RETRIES) {
      const delayMs = RETRY_DELAYS_MS[currentRetries] || 300_000;
      submission.emailDeliveryStatus = 'pending';
      submission.retryCount = currentRetries + 1;
      submission.nextRetryAt = new Date(Date.now() + delayMs).toISOString();
    } else {
      submission.emailDeliveryStatus = 'failed';
      submission.nextRetryAt = null;
    }
  }

  return result;
}

export async function sendAdminReplyEmail(params: {
  toEmail: string;
  customerName: string;
  subject: string;
  body: string;
  submissionId: string;
}): Promise<TransactionalEmailResult> {
  const cleanSubject = stripHeaderInjection(params.subject, 200) || 'Re: Your Inquiry – BanglaXpress';
  const cleanBody = sanitizePlainText(params.body, 4000);
  const cleanName = stripHeaderInjection(params.customerName, 120);

  const text = [
    `Hello ${cleanName || 'Valued Customer'},`,
    '',
    cleanBody,
    '',
    'Best regards,',
    'BanglaXpress Customer Support',
    `Website: ${CONTACT_WEBSITE_URL}`,
    `Support Email: ${CONTACT_RECIPIENT_EMAIL}`,
    `Reference ID: ${params.submissionId}`
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
    <div style="background:#0f172a;padding:18px 24px;border-bottom:3px solid #e11d48;">
      <h1 style="margin:0;font-size:16px;font-weight:800;color:#ffffff;">BanglaXpress Customer Support</h1>
    </div>
    <div style="padding:24px;font-size:14px;line-height:1.6;color:#1e293b;">
      <p style="margin-top:0;">Hello <strong>${escapeHtml(cleanName || 'Valued Customer')}</strong>,</p>
      <div style="margin:14px 0;">${escapeHtml(cleanBody).replace(/\n/g, '<br />')}</div>
      <div style="margin-top:20px;padding-top:14px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">
        <strong>BanglaXpress Support Team</strong><br />
        <a href="${CONTACT_WEBSITE_URL}" style="color:#e11d48;text-decoration:none;">${CONTACT_WEBSITE_URL}</a> · ${CONTACT_RECIPIENT_EMAIL}<br />
        Reference ID: <span style="font-family:monospace;">${escapeHtml(params.submissionId)}</span>
      </div>
    </div>
  </div>
</body>
</html>`;

  return sendTransactionalEmail({
    to: params.toEmail,
    from: getConfiguredSender(),
    replyTo: CONTACT_RECIPIENT_EMAIL,
    subject: cleanSubject,
    text,
    html
  });
}

let queueRunning = false;
let queueIntervalHandle: ReturnType<typeof setInterval> | null = null;

export async function processPendingContactEmailQueue(): Promise<void> {
  if (queueRunning) return;
  const status = getEmailTransportStatus();
  if (!status.configured) return;

  queueRunning = true;
  try {
    const db = readDb();
    const nowMs = Date.now();
    const dueItems = (db.cms.contactSubmissions || []).filter(
      (item) =>
        item.emailDeliveryStatus === 'pending' &&
        item.nextRetryAt &&
        new Date(item.nextRetryAt).getTime() <= nowMs
    );

    if (dueItems.length === 0) return;

    let mutated = false;
    for (const submission of dueItems.slice(0, 5)) {
      await deliverContactSubmissionEmail(submission, 'auto_retry');
      mutated = true;
    }

    if (mutated) {
      writeDb(db);
    }
  } catch (err) {
    console.error('[ContactEmailQueue] Retry cycle error:', sanitizeSafeError(err));
  } finally {
    queueRunning = false;
  }
}

export function startContactEmailQueueLoop(): void {
  if (queueIntervalHandle) return;
  queueIntervalHandle = setInterval(() => {
    void processPendingContactEmailQueue();
  }, 30_000);
  if (typeof queueIntervalHandle.unref === 'function') {
    queueIntervalHandle.unref();
  }
}
