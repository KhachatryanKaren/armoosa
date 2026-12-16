import type { EmailContent } from './email.service.js';

const ENTITIES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Names come from people, so they must not become a part of the page. */
const escape = (text: string) => text.replace(/[&<>"']/g, (sign) => ENTITIES[sign] ?? sign);

// Email programs understand only simple tables and styles written into each element.
export function renderEmail(to: string, content: EmailContent): string {
  const { subject, paragraphs, button, footer } = content;
  const text = paragraphs.map((line) => `<p style="margin:0 0 16px">${escape(line)}</p>`);
  const action =
    button === undefined
      ? ''
      : `<p style="margin:24px 0"><a href="${escape(button.url)}" style="background:#0b6b4f;color:#ffffff;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:600">${escape(button.label)}</a></p>
<p style="margin:0 0 16px;color:#5b6b66;font-size:13px;word-break:break-all">Or copy this address into your browser:<br>${escape(button.url)}</p>`;
  const end =
    footer === undefined
      ? ''
      : `<p style="margin:24px 0 0;color:#5b6b66;font-size:13px">${escape(footer)}</p>`;
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${escape(subject)}</title></head>
<body style="margin:0;background:#f3f6f5;font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#12201c">
<!-- To: ${escape(to).replaceAll('--', '- -')} -->
<table role="presentation" width="100%"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:520px;background:#ffffff;border-radius:8px"><tr><td style="padding:32px">
<h1 style="margin:0 0 16px;font-size:20px">${escape(subject)}</h1>
${text.join('\n')}
${action}
${end}
</td></tr></table>
</td></tr></table>
</body>
</html>
`;
}
