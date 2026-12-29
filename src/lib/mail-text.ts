export function decodeBase64Url(data: string): Buffer {
  const padded = data.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(padded, "base64");
}

export function htmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<\/div>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#39;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export type GmailPart = {
  mimeType?: string;
  filename?: string;
  headers?: Array<{ name?: string; value?: string }>;
  body?: { data?: string; attachmentId?: string; size?: number };
  parts?: GmailPart[];
};

export function headerValue(
  headers: Array<{ name?: string; value?: string }> | undefined,
  name: string,
): string {
  const match = headers?.find((header) => header.name?.toLowerCase() === name.toLowerCase());
  return match?.value?.trim() ?? "";
}

export function collectParts(part: GmailPart | undefined, into: GmailPart[] = []): GmailPart[] {
  if (!part) return into;
  into.push(part);
  for (const child of part.parts ?? []) {
    collectParts(child, into);
  }
  return into;
}

export function extractPlainBody(payload: GmailPart | undefined): string {
  const parts = collectParts(payload);
  const plain = parts.find(
    (part) => part.mimeType === "text/plain" && part.body?.data && !part.filename,
  );
  if (plain?.body?.data) {
    return decodeBase64Url(plain.body.data).toString("utf8");
  }
  const html = parts.find(
    (part) => part.mimeType === "text/html" && part.body?.data && !part.filename,
  );
  if (html?.body?.data) {
    return htmlToText(decodeBase64Url(html.body.data).toString("utf8"));
  }
  if (payload?.body?.data) {
    const raw = decodeBase64Url(payload.body.data).toString("utf8");
    return payload.mimeType === "text/html" ? htmlToText(raw) : raw;
  }
  return "";
}

export function pdfAttachments(payload: GmailPart | undefined): GmailPart[] {
  return collectParts(payload).filter((part) => {
    const name = part.filename?.toLowerCase() ?? "";
    return (
      Boolean(part.body?.attachmentId) &&
      (part.mimeType === "application/pdf" || name.endsWith(".pdf"))
    );
  });
}
