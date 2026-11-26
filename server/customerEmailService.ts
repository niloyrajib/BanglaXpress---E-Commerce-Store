import {
  CONTACT_RECIPIENT_EMAIL,
  CONTACT_WEBSITE_URL,
  escapeHtml,
  getEmailTransportStatus,
  sendTransactionalEmail,
  stripHeaderInjection,
  type TransactionalEmailResult
} from './contactEmailService.ts';
import type { Order } from '../src/types.ts';

function resolveSiteBaseUrl(requestOrigin?: string): string {
  const cleanOrigin = stripHeaderInjection(requestOrigin || '', 200);
  if (cleanOrigin && /^https?:\/\//i.test(cleanOrigin)) {
    return cleanOrigin.replace(/\/+$/, '');
  }
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl) && envUrl !== 'MY_APP_URL') {
    return envUrl.replace(/\/+$/, '');
  }
  return CONTACT_WEBSITE_URL;
}

function wrapBanglaXpressTemplate(title: string, subtitle: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px;background:#F7F9F8;font-family:'Poppins',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#222222;">
  <div style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #DDE6E1;border-radius:16px;overflow:hidden;box-shadow:0 4px 16px rgba(0,79,45,0.06);">
    <div style="background:#004F2D;padding:22px 24px;border-bottom:4px solid #E31B23;">
      <div style="font-size:18px;font-weight:800;letter-spacing:0.03em;color:#FFFFFF;">BANGLA<span style="color:#ff8a8e;">XPRESS</span></div>
      <div style="font-size:11px;color:#A7F3D0;letter-spacing:0.08em;text-transform:uppercase;margin-top:2px;">SHOP MORE, LIVE BETTER</div>
      <h1 style="margin:12px 0 2px;font-size:18px;font-weight:700;color:#FFFFFF;">${escapeHtml(title)}</h1>
      <p style="margin:0;font-size:12px;color:#D1FAE5;">${escapeHtml(subtitle)}</p>
    </div>
    <div style="padding:24px;font-size:14px;line-height:1.65;color:#222222;">
      ${bodyHtml}
      <div style="margin-top:24px;padding-top:16px;border-top:1px solid #DDE6E1;font-size:12px;color:#64748B;">
        <strong>BanglaXpress Customer Care</strong><br />
        Website: <a href="${CONTACT_WEBSITE_URL}" style="color:#006B3C;text-decoration:none;font-weight:600;">${CONTACT_WEBSITE_URL}</a> · Support: ${CONTACT_RECIPIENT_EMAIL}<br />
        <span style="color:#94A3B8;">If you did not initiate this request, please contact support immediately.</span>
      </div>
    </div>
  </div>
</body>
</html>`;
}

export async function sendCustomerWelcomeAndVerificationEmail(params: {
  toEmail: string;
  fullName: string;
  customerId: string;
  verificationToken: string;
  otpCode: string;
  originUrl?: string;
}): Promise<TransactionalEmailResult> {
  const status = getEmailTransportStatus();
  if (!status.configured) {
    return {
      ok: false,
      provider: 'none',
      error: status.missingEnvHint,
      retryable: false
    };
  }

  const baseUrl = resolveSiteBaseUrl(params.originUrl);
  const verifyLink = `${baseUrl}/?verify_token=${encodeURIComponent(params.verificationToken)}`;
  const safeName = stripHeaderInjection(params.fullName, 120);

  const text = [
    `Welcome to BanglaXpress, ${safeName}!`,
    '',
    `Your permanent Customer ID: ${params.customerId}`,
    '',
    'To verify your email address, use the 6-digit verification code below or click the verification link:',
    `Verification Code: ${params.otpCode}`,
    `Verification Link: ${verifyLink}`,
    '',
    'This verification code expires in 30 minutes.',
    '',
    'BanglaXpress Support',
    CONTACT_WEBSITE_URL
  ].join('\n');

  const bodyHtml = `
    <p style="margin-top:0;">Hello <strong>${escapeHtml(safeName)}</strong>,</p>
    <p>Welcome to <strong>BanglaXpress</strong>! Your account has been created with Customer ID <strong style="font-family:monospace;color:#006B3C;">${escapeHtml(params.customerId)}</strong>.</p>
    <p>Please verify your email address using the code below or by clicking the button:</p>
    <div style="background:#F7F9F8;border:1px dashed #006B3C;border-radius:12px;padding:16px;text-align:center;margin:18px 0;">
      <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#64748B;font-weight:700;">Verification Code</div>
      <div style="font-size:28px;font-weight:800;letter-spacing:0.25em;color:#004F2D;font-family:monospace;margin-top:4px;">${escapeHtml(params.otpCode)}</div>
      <div style="font-size:11px;color:#64748B;margin-top:6px;">Valid for 30 minutes · Single-use code</div>
    </div>
    <div style="text-align:center;margin:20px 0;">
      <a href="${escapeHtml(verifyLink)}" style="display:inline-block;background:#006B3C;color:#FFFFFF;text-decoration:none;font-weight:700;padding:12px 26px;border-radius:10px;font-size:14px;">Verify Email Address</a>
    </div>
  `;

  return sendTransactionalEmail({
    to: params.toEmail,
    subject: 'Welcome to BanglaXpress – Verify Your Email Address',
    text,
    html: wrapBanglaXpressTemplate(
      'Welcome to BanglaXpress!',
      'Account Created & Email Verification',
      bodyHtml
    )
  });
}

export async function sendCustomerPasswordResetEmail(params: {
  toEmail: string;
  fullName: string;
  resetToken: string;
  otpCode: string;
  originUrl?: string;
}): Promise<TransactionalEmailResult> {
  const status = getEmailTransportStatus();
  if (!status.configured) {
    return {
      ok: false,
      provider: 'none',
      error: status.missingEnvHint,
      retryable: false
    };
  }

  const baseUrl = resolveSiteBaseUrl(params.originUrl);
  const resetLink = `${baseUrl}/?reset_token=${encodeURIComponent(params.resetToken)}`;
  const safeName = stripHeaderInjection(params.fullName, 120);

  const text = [
    `Hello ${safeName},`,
    '',
    'We received a request to reset the password for your BanglaXpress customer account.',
    '',
    `Password Reset OTP Code: ${params.otpCode}`,
    `Direct Reset Link: ${resetLink}`,
    '',
    'This single-use reset link and code expire in 15 minutes.',
    'If you did not request a password reset, you can safely ignore this email.',
    '',
    'BanglaXpress Security Team',
    CONTACT_WEBSITE_URL
  ].join('\n');

  const bodyHtml = `
    <p style="margin-top:0;">Hello <strong>${escapeHtml(safeName)}</strong>,</p>
    <p>We received a request to reset your BanglaXpress account password. Enter the single-use verification code below in the Customer Portal or click the button to set a new password:</p>
    <div style="background:#FFF5F5;border:1px dashed #E31B23;border-radius:12px;padding:16px;text-align:center;margin:18px 0;">
      <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#64748B;font-weight:700;">Password Reset OTP</div>
      <div style="font-size:28px;font-weight:800;letter-spacing:0.25em;color:#B9151B;font-family:monospace;margin-top:4px;">${escapeHtml(params.otpCode)}</div>
      <div style="font-size:11px;color:#64748B;margin-top:6px;">Expires in 15 minutes · Single-use only</div>
    </div>
    <div style="text-align:center;margin:20px 0;">
      <a href="${escapeHtml(resetLink)}" style="display:inline-block;background:#E31B23;color:#FFFFFF;text-decoration:none;font-weight:700;padding:12px 26px;border-radius:10px;font-size:14px;">Reset Password Now</a>
    </div>
    <p style="font-size:12px;color:#64748B;">If you did not request this change, your account remains secure and you may ignore this message.</p>
  `;

  return sendTransactionalEmail({
    to: params.toEmail,
    subject: 'BanglaXpress Password Reset Request',
    text,
    html: wrapBanglaXpressTemplate(
      'Password Reset Request',
      'Single-Use Recovery Link & Verification Code',
      bodyHtml
    )
  });
}

export async function sendCustomerPasswordChangedEmail(params: {
  toEmail: string;
  fullName: string;
}): Promise<TransactionalEmailResult> {
  const status = getEmailTransportStatus();
  if (!status.configured) {
    return { ok: false, provider: 'none', error: status.missingEnvHint, retryable: false };
  }
  const safeName = stripHeaderInjection(params.fullName, 120);
  const when = new Date().toLocaleString('en-US', { timeZone: 'Asia/Dhaka' }) + ' (BST)';

  const text = [
    `Hello ${safeName},`,
    '',
    'Your BanglaXpress account password was successfully changed.',
    `Date & Time: ${when}`,
    '',
    'All previous sessions have been signed out for your security.',
    'If you did not authorize this change, please contact support@banglaxpress.store immediately.'
  ].join('\n');

  const bodyHtml = `
    <p style="margin-top:0;">Hello <strong>${escapeHtml(safeName)}</strong>,</p>
    <p>This is a confirmation that the password for your BanglaXpress account was successfully updated on <strong>${escapeHtml(when)}</strong>.</p>
    <p style="background:#ECFDF5;border:1px solid #A7F3D0;border-radius:10px;padding:12px;color:#065F46;font-size:13px;">
      For your protection, existing active sessions on other devices have been revoked.
    </p>
  `;

  return sendTransactionalEmail({
    to: params.toEmail,
    subject: 'BanglaXpress Security Alert – Password Changed',
    text,
    html: wrapBanglaXpressTemplate(
      'Password Updated Successfully',
      'Account Security Notification',
      bodyHtml
    )
  });
}

export async function sendCustomerContactUpdatedEmail(params: {
  toEmail: string;
  fullName: string;
  changeSummary: string;
}): Promise<TransactionalEmailResult> {
  const status = getEmailTransportStatus();
  if (!status.configured) {
    return { ok: false, provider: 'none', error: status.missingEnvHint, retryable: false };
  }
  const safeName = stripHeaderInjection(params.fullName, 120);
  const bodyHtml = `
    <p style="margin-top:0;">Hello <strong>${escapeHtml(safeName)}</strong>,</p>
    <p>Your BanglaXpress customer profile contact information was updated:</p>
    <div style="background:#F7F9F8;border:1px solid #DDE6E1;border-radius:10px;padding:12px;font-size:13px;">
      ${escapeHtml(params.changeSummary)}
    </div>
  `;
  return sendTransactionalEmail({
    to: params.toEmail,
    subject: 'BanglaXpress Account Contact Details Updated',
    text: `Hello ${safeName},\n\nYour BanglaXpress profile was updated: ${params.changeSummary}`,
    html: wrapBanglaXpressTemplate('Profile Contact Updated', 'Account Notification', bodyHtml)
  });
}

export async function sendCustomerOrderConfirmationEmail(params: {
  toEmail: string;
  order: Order;
}): Promise<TransactionalEmailResult> {
  const status = getEmailTransportStatus();
  if (!status.configured) {
    return { ok: false, provider: 'none', error: status.missingEnvHint, retryable: false };
  }
  const { order } = params;
  const itemsListHtml = order.items
    .map(
      (it) =>
        `<tr><td style="padding:8px 0;border-bottom:1px solid #F1F5F9;">${escapeHtml(it.name)} × ${it.quantity}</td><td style="padding:8px 0;text-align:right;font-weight:700;border-bottom:1px solid #F1F5F9;">৳${(it.price * it.quantity).toLocaleString()}</td></tr>`
    )
    .join('');

  const bodyHtml = `
    <p style="margin-top:0;">Hello <strong>${escapeHtml(order.customerName)}</strong>,</p>
    <p>Thank you for shopping with BanglaXpress! Your order <strong style="color:#006B3C;">#${escapeHtml(order.id)}</strong> has been received.</p>
    <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:13px;">
      ${itemsListHtml}
      <tr>
        <td style="padding:10px 0;font-weight:700;">Total Payable</td>
        <td style="padding:10px 0;text-align:right;font-weight:800;color:#E31B23;font-size:15px;">৳${order.total.toLocaleString()}</td>
      </tr>
    </table>
    <p style="font-size:12px;color:#64748B;">Shipping to: ${escapeHtml(order.address)}, ${escapeHtml(order.district)}</p>
  `;

  return sendTransactionalEmail({
    to: params.toEmail,
    subject: `Order Confirmation #${stripHeaderInjection(order.id, 40)} – BanglaXpress`,
    text: `Thank you ${order.customerName}! Order #${order.id} confirmed. Total: BDT ${order.total}.`,
    html: wrapBanglaXpressTemplate(
      `Order Confirmed #${order.id}`,
      'Thank you for shopping with BanglaXpress',
      bodyHtml
    )
  });
}

export async function sendCustomerAccountStatusEmail(params: {
  toEmail: string;
  fullName: string;
  newStatus: 'active' | 'suspended' | 'archived';
  reason?: string;
}): Promise<TransactionalEmailResult> {
  const status = getEmailTransportStatus();
  if (!status.configured) {
    return { ok: false, provider: 'none', error: status.missingEnvHint, retryable: false };
  }
  const safeName = stripHeaderInjection(params.fullName, 120);
  const isSuspended = params.newStatus === 'suspended';
  const subject = isSuspended
    ? 'Important Notice: Your BanglaXpress Account Has Been Suspended'
    : 'Your BanglaXpress Account Has Been Reactivated';

  const bodyHtml = isSuspended
    ? `<p style="margin-top:0;">Hello <strong>${escapeHtml(safeName)}</strong>,</p>
       <p>Your BanglaXpress customer account has been temporarily suspended by our administration team.</p>
       ${params.reason ? `<p style="background:#FFF5F5;border:1px solid #FECACA;padding:12px;border-radius:10px;color:#991B1B;"><strong>Reason:</strong> ${escapeHtml(params.reason)}</p>` : ''}
       <p>Please reach out to ${CONTACT_RECIPIENT_EMAIL} if you believe this was a mistake.</p>`
    : `<p style="margin-top:0;">Hello <strong>${escapeHtml(safeName)}</strong>,</p>
       <p>Good news! Your BanglaXpress customer account has been reactivated and you can now sign in normally.</p>`;

  return sendTransactionalEmail({
    to: params.toEmail,
    subject,
    text: isSuspended
      ? `Hello ${safeName}, your BanglaXpress account was suspended. Reason: ${params.reason || 'Policy review'}`
      : `Hello ${safeName}, your BanglaXpress account has been reactivated.`,
    html: wrapBanglaXpressTemplate(
      isSuspended ? 'Account Suspended' : 'Account Reactivated',
      'Account Status Update',
      bodyHtml
    )
  });
}
