export interface ActionEmail {
  subject: string;
  html: string;
  text: string;
}

interface ActionEmailInput {
  appName?: string;
  subject: string;
  heading: string;
  greeting?: string;
  body: string;
  ctaLabel: string;
  url: string;
  expiresIn: string;
  footnote: string;
}

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Shared, responsive, table-based layout (renders in Gmail/Outlook). Inline styles only, no remote assets. */
export function renderActionEmail(input: ActionEmailInput): ActionEmail {
  const app = input.appName ?? "Student 360";
  const url = escapeHtml(input.url);
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(input.subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f4f2;font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;color:#1c1c1a;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f2;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e2e2de;border-radius:4px;">
<tr><td style="padding:20px 28px;border-bottom:1px solid #e2e2de;font-size:16px;font-weight:700;letter-spacing:0.2px;">${escapeHtml(app)}</td></tr>
<tr><td style="padding:28px;">
<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;font-weight:700;">${escapeHtml(input.heading)}</h1>
${input.greeting ? `<p style="margin:0 0 12px;font-size:15px;line-height:1.6;">${escapeHtml(input.greeting)}</p>` : ""}
<p style="margin:0 0 24px;font-size:15px;line-height:1.6;">${escapeHtml(input.body)}</p>
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:#1c1c1a;border-radius:3px;">
<a href="${url}" style="display:inline-block;padding:12px 22px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;">${escapeHtml(input.ctaLabel)}</a>
</td></tr></table>
<p style="margin:20px 0 0;font-size:13px;line-height:1.6;color:#55554f;">This link expires in ${escapeHtml(input.expiresIn)} and can be used once.</p>
<p style="margin:16px 0 0;font-size:13px;line-height:1.6;color:#55554f;">If the button does not work, copy and paste this address into your browser:<br><a href="${url}" style="color:#3b4ccf;word-break:break-all;">${url}</a></p>
</td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #e2e2de;font-size:12px;line-height:1.6;color:#77776f;">${escapeHtml(input.footnote)}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [
    input.heading,
    "",
    ...(input.greeting ? [input.greeting, ""] : []),
    input.body,
    "",
    `${input.ctaLabel}: ${input.url}`,
    "",
    `This link expires in ${input.expiresIn} and can be used once.`,
    "",
    input.footnote,
    `— ${app}`,
  ].join("\n");
  return { subject: input.subject, html, text };
}

export function invitationEmail(args: { name: string; url: string }): ActionEmail {
  return renderActionEmail({
    subject: "You're invited to Student 360",
    heading: "Your Student 360 account is ready",
    greeting: `Hello ${args.name},`,
    body: "An administrator created an account for you. Choose a password to activate it and sign in.",
    ctaLabel: "Set your password",
    url: args.url,
    expiresIn: "72 hours",
    footnote: "If you were not expecting this invitation, you can ignore this email; no account access is granted until a password is set.",
  });
}

export function passwordResetEmail(args: { name?: string; url: string; byAdmin?: boolean }): ActionEmail {
  return renderActionEmail({
    subject: "Reset your Student 360 password",
    heading: "Reset your password",
    greeting: args.name ? `Hello ${args.name},` : undefined,
    body: args.byAdmin
      ? "An administrator started a password reset for your account. Choose a new password to continue."
      : "We received a request to reset the password for your account. Choose a new password to continue.",
    ctaLabel: "Choose a new password",
    url: args.url,
    expiresIn: "1 hour",
    footnote: "If you did not request this, you can safely ignore this email; your password will not change.",
  });
}
