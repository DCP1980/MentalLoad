export const MAX_QUOTE_PDF_BYTES = 15 * 1024 * 1024;

export function isPdfBytes(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  );
}

export function safePdfFilename(name: string | undefined): string {
  const base = (name ?? "").split(/[/\\]/).pop()?.trim() || "quote.pdf";
  const cleaned = base.replace(/[^\w.\- ()[\]]+/g, "_").slice(0, 120);
  if (!cleaned) return "quote.pdf";
  return cleaned.toLowerCase().endsWith(".pdf") ? cleaned : `${cleaned}.pdf`;
}

export function asPdfBytes(value: unknown): Uint8Array | null {
  if (!value) return null;
  if (value instanceof Uint8Array) return value;
  if (typeof Buffer !== "undefined" && Buffer.isBuffer(value)) {
    return new Uint8Array(value);
  }
  if (typeof value === "string") {
    if (value.startsWith("\\x")) {
      return Uint8Array.from(Buffer.from(value.slice(2), "hex"));
    }
    return Uint8Array.from(Buffer.from(value, "base64"));
  }
  if (Array.isArray(value) && value.every((entry) => typeof entry === "number")) {
    return Uint8Array.from(value);
  }
  return null;
}

export function contentDisposition(filename: string): string {
  const safe = safePdfFilename(filename).replace(/"/g, "");
  return `inline; filename="${safe}"`;
}
