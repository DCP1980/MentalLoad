import { extractText } from "unpdf";
import type { IncomingMail, IncomingPdfFile } from "./classify";
import {
  decodeBase64Url,
  extractPlainBody,
  headerValue,
  pdfAttachments,
  type GmailPart,
} from "./mail-text";
import { isPdfBytes, MAX_QUOTE_PDF_BYTES, safePdfFilename } from "./pdf-file";

const GMAIL_READONLY_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me";

type TokenCache = { accessToken: string; expiresAt: number };

const cache = globalThis as unknown as { gmailToken?: TokenCache };

export type GmailConnection =
  | { connected: true }
  | { connected: false; reason: string };

export type QuotePdfRead =
  | { found: false }
  | { found: true; files: IncomingPdfFile[] };

function env(name: string): string {
  return process.env[name]?.trim() ?? "";
}

export function gmailConnection(): GmailConnection {
  if (!env("GMAIL_CLIENT_ID") || !env("GMAIL_CLIENT_SECRET") || !env("GMAIL_REFRESH_TOKEN")) {
    return {
      connected: false,
      reason:
        "Household Gmail is not connected. Set GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, and GMAIL_REFRESH_TOKEN.",
    };
  }
  return { connected: true };
}

export function gmailReadonlyScope(): string {
  return GMAIL_READONLY_SCOPE;
}

async function accessToken(): Promise<string> {
  const connection = gmailConnection();
  if (!connection.connected) {
    throw new Error(connection.reason);
  }
  if (cache.gmailToken && cache.gmailToken.expiresAt > Date.now() + 30_000) {
    return cache.gmailToken.accessToken;
  }

  const body = new URLSearchParams({
    client_id: env("GMAIL_CLIENT_ID"),
    client_secret: env("GMAIL_CLIENT_SECRET"),
    refresh_token: env("GMAIL_REFRESH_TOKEN"),
    grant_type: "refresh_token",
  });
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) {
    throw new Error("Household Gmail rejected the stored credentials.");
  }
  const json = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!json.access_token) {
    throw new Error("Household Gmail did not return an access token.");
  }
  cache.gmailToken = {
    accessToken: json.access_token,
    expiresAt: Date.now() + Math.max(60, json.expires_in ?? 3600) * 1000,
  };
  return json.access_token;
}

async function gmailRequest(path: string): Promise<Response> {
  const token = await accessToken();
  return fetch(`${GMAIL_API}${path}`, {
    headers: { authorization: `Bearer ${token}` },
  });
}

async function gmailGet<T>(path: string): Promise<T> {
  const response = await gmailRequest(path);
  if (!response.ok) {
    throw new Error("Household Gmail could not be read.");
  }
  return (await response.json()) as T;
}

async function downloadPdfBytes(messageId: string, attachmentId: string): Promise<Uint8Array | null> {
  const attachment = await gmailGet<{ data?: string; size?: number }>(
    `/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`,
  );
  if (!attachment.data) return null;
  const bytes = new Uint8Array(decodeBase64Url(attachment.data));
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_QUOTE_PDF_BYTES) return null;
  if (!isPdfBytes(bytes)) return null;
  return bytes;
}

async function pdfTextFromBytes(bytes: Uint8Array): Promise<string> {
  // unpdf can detach the input buffer, so extract from a copy and keep the original bytes.
  const extracted = await extractText(bytes.slice(), { mergePages: true });
  return extracted.text ?? "";
}

async function readPdfParts(
  messageId: string,
  payload: GmailPart | undefined,
): Promise<{ files: IncomingPdfFile[]; texts: string[] }> {
  const files: IncomingPdfFile[] = [];
  const texts: string[] = [];
  for (const part of pdfAttachments(payload)) {
    if (!part.body?.attachmentId) continue;
    const filename = safePdfFilename(part.filename);
    try {
      const bytes = await downloadPdfBytes(messageId, part.body.attachmentId);
      if (!bytes) {
        texts.push(
          part.filename
            ? `Attachment ${part.filename} could not be read.`
            : "A PDF attachment could not be read.",
        );
        continue;
      }
      files.push({ filename, bytes });
      try {
        const text = await pdfTextFromBytes(bytes);
        if (text.trim()) {
          texts.push([part.filename ? `Attachment: ${part.filename}` : "Attachment", text].join("\n"));
        }
      } catch {
        texts.push(
          part.filename
            ? `Attachment ${part.filename} could not be read.`
            : "A PDF attachment could not be read.",
        );
      }
    } catch {
      texts.push(
        part.filename
          ? `Attachment ${part.filename} could not be read.`
          : "A PDF attachment could not be read.",
      );
    }
  }
  return { files, texts };
}

type GmailListResponse = {
  messages?: Array<{ id?: string; threadId?: string }>;
  nextPageToken?: string;
};

type GmailMessageResponse = {
  id?: string;
  threadId?: string;
  internalDate?: string;
  payload?: GmailPart;
};

export async function readQuotePdfFiles(gmailMessageId: string): Promise<QuotePdfRead> {
  const connection = gmailConnection();
  if (!connection.connected) {
    throw new Error(connection.reason);
  }
  const response = await gmailRequest(
    `/messages/${encodeURIComponent(gmailMessageId)}?format=full`,
  );
  if (response.status === 404) {
    return { found: false };
  }
  if (!response.ok) {
    throw new Error("Household Gmail could not be read.");
  }
  const message = (await response.json()) as GmailMessageResponse;
  const { files } = await readPdfParts(message.id ?? gmailMessageId, message.payload);
  return { found: true, files };
}

export async function readNewHouseholdMail(alreadyStored: Set<string>): Promise<IncomingMail[]> {
  const connection = gmailConnection();
  if (!connection.connected) {
    throw new Error(connection.reason);
  }

  const ids: string[] = [];
  let pageToken = "";
  for (let page = 0; page < 3; page += 1) {
    const params = new URLSearchParams({
      maxResults: "40",
      q: "newer_than:90d -in:spam -in:trash -in:chats",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const list = await gmailGet<GmailListResponse>(`/messages?${params.toString()}`);
    for (const message of list.messages ?? []) {
      if (message.id && !alreadyStored.has(message.id)) ids.push(message.id);
    }
    if (!list.nextPageToken) break;
    pageToken = list.nextPageToken;
  }

  const mail: IncomingMail[] = [];
  for (const id of ids) {
    const message = await gmailGet<GmailMessageResponse>(
      `/messages/${encodeURIComponent(id)}?format=full`,
    );
    const headers = message.payload?.headers;
    const pdf = await readPdfParts(message.id ?? id, message.payload);
    const receivedAt = message.internalDate
      ? new Date(Number(message.internalDate)).toISOString()
      : null;
    mail.push({
      gmailMessageId: message.id ?? id,
      gmailThreadId: message.threadId ?? null,
      subject: headerValue(headers, "Subject"),
      from: headerValue(headers, "From"),
      receivedAt,
      bodyText: extractPlainBody(message.payload),
      attachmentTexts: pdf.texts,
      pdfFiles: pdf.files,
    });
  }
  return mail;
}
