// Resume → plain text (server only). Used by resume screening and by interview booking.

export const RESUME_MAX_BYTES = 5 * 1024 * 1024;

export async function extractResumeText(file: File): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf")) {
    const { extractText } = await import("unpdf");
    const { text } = await extractText(buf, { mergePages: true });
    return text;
  }
  if (name.endsWith(".docx")) {
    const mammoth = await import("mammoth");
    const { value } = await mammoth.extractRawText({ buffer: Buffer.from(buf) });
    return value;
  }
  if (name.endsWith(".txt")) return new TextDecoder().decode(buf);
  throw new Error("Please upload a PDF or DOCX file.");
}
