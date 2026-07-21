import { inflateRawSync, inflateSync } from "node:zlib";

export interface ExtractTranscriptInput {
  filename: string;
  mimeType?: string;
  data: Buffer;
}

export interface ExtractTranscriptResult {
  filename: string;
  kind: "text" | "docx" | "pdf";
  text: string;
  lineCount: number;
}

export function extractTranscriptText(
  input: ExtractTranscriptInput
): ExtractTranscriptResult {
  const filename = input.filename || "transcript.txt";
  const extension = extensionFor(filename);
  const mimeType = input.mimeType ?? "";
  let kind: ExtractTranscriptResult["kind"];
  let text: string;

  if (
    extension === ".docx" ||
    mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    kind = "docx";
    text = extractDocxText(input.data);
  } else if (extension === ".pdf" || mimeType === "application/pdf") {
    kind = "pdf";
    text = extractPdfText(input.data);
  } else {
    kind = "text";
    text = input.data.toString("utf8");
  }

  const normalizedText = normalizeTranscriptText(text);
  if (!normalizedText) {
    throw new Error(`No transcript text could be extracted from ${filename}.`);
  }

  return {
    filename,
    kind,
    text: normalizedText,
    lineCount: normalizedText.split(/\r?\n/).filter((line) => line.trim()).length
  };
}

function extractDocxText(data: Buffer): string {
  const documentXml = readZipEntry(data, "word/document.xml");
  if (!documentXml) {
    throw new Error("DOCX file does not contain word/document.xml.");
  }

  return decodeXmlEntities(
    documentXml
      .toString("utf8")
      .replace(/<w:tab\b[^>]*\/>/g, " ")
      .replace(/<w:br\b[^>]*\/>/g, "\n")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<[^>]+>/g, "")
  );
}

function readZipEntry(data: Buffer, targetName: string): Buffer | undefined {
  const eocdOffset = findEndOfCentralDirectory(data);
  if (eocdOffset < 0) {
    throw new Error("DOCX file is not a valid ZIP archive.");
  }

  const centralDirectorySize = data.readUInt32LE(eocdOffset + 12);
  const centralDirectoryOffset = data.readUInt32LE(eocdOffset + 16);
  let offset = centralDirectoryOffset;
  const end = centralDirectoryOffset + centralDirectorySize;

  while (offset < end) {
    if (data.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error("DOCX ZIP central directory is invalid.");
    }

    const compressionMethod = data.readUInt16LE(offset + 10);
    const compressedSize = data.readUInt32LE(offset + 20);
    const filenameLength = data.readUInt16LE(offset + 28);
    const extraLength = data.readUInt16LE(offset + 30);
    const commentLength = data.readUInt16LE(offset + 32);
    const localHeaderOffset = data.readUInt32LE(offset + 42);
    const filename = data
      .subarray(offset + 46, offset + 46 + filenameLength)
      .toString("utf8");

    if (filename === targetName) {
      return readLocalZipEntry(
        data,
        localHeaderOffset,
        compressedSize,
        compressionMethod
      );
    }

    offset += 46 + filenameLength + extraLength + commentLength;
  }

  return undefined;
}

function readLocalZipEntry(
  data: Buffer,
  localHeaderOffset: number,
  compressedSize: number,
  compressionMethod: number
): Buffer {
  if (data.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
    throw new Error("DOCX ZIP local file header is invalid.");
  }

  const filenameLength = data.readUInt16LE(localHeaderOffset + 26);
  const extraLength = data.readUInt16LE(localHeaderOffset + 28);
  const dataOffset = localHeaderOffset + 30 + filenameLength + extraLength;
  const compressed = data.subarray(dataOffset, dataOffset + compressedSize);

  if (compressionMethod === 0) {
    return compressed;
  }
  if (compressionMethod === 8) {
    return inflateRawSync(compressed);
  }

  throw new Error(`Unsupported DOCX ZIP compression method: ${compressionMethod}.`);
}

function findEndOfCentralDirectory(data: Buffer): number {
  const signature = 0x06054b50;
  const minimumOffset = Math.max(0, data.length - 0xffff - 22);

  for (let offset = data.length - 22; offset >= minimumOffset; offset -= 1) {
    if (data.readUInt32LE(offset) === signature) {
      return offset;
    }
  }

  return -1;
}

function extractPdfText(data: Buffer): string {
  const chunks: string[] = [];
  const pdf = data.toString("latin1");

  for (const stream of extractPdfStreams(data, pdf)) {
    chunks.push(extractPdfOperators(stream.toString("latin1")));
  }

  chunks.push(extractPdfOperators(pdf));
  return chunks.join("\n");
}

function extractPdfStreams(data: Buffer, pdf: string): Buffer[] {
  const streams: Buffer[] = [];
  const streamPattern = /<<(.*?)>>\s*stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;

  while ((match = streamPattern.exec(pdf))) {
    const dictionary = match[1] ?? "";
    const rawStream = Buffer.from(match[2] ?? "", "latin1");

    if (/\/FlateDecode\b/.test(dictionary)) {
      try {
        streams.push(inflateSync(rawStream));
        continue;
      } catch {
        try {
          streams.push(inflateRawSync(rawStream));
          continue;
        } catch {
          // Keep scanning other streams and the raw PDF fallback.
        }
      }
    }

    streams.push(rawStream);
  }

  return streams;
}

function extractPdfOperators(content: string): string {
  const text: string[] = [];
  const literalPattern = /\((?:\\.|[^\\()])*\)\s*Tj|\[(.*?)\]\s*TJ/g;
  let match: RegExpExecArray | null;

  while ((match = literalPattern.exec(content))) {
    if (match[0].endsWith("Tj")) {
      text.push(unescapePdfLiteral(match[0].replace(/\)\s*Tj$/, "").slice(1)));
      continue;
    }

    const arrayBody = match[1] ?? "";
    text.push(
      [...arrayBody.matchAll(/\((?:\\.|[^\\()])*\)/g)]
        .map((part) => unescapePdfLiteral(part[0].slice(1, -1)))
        .join("")
    );
  }

  return text.join("\n");
}

function unescapePdfLiteral(value: string): string {
  return value
    .replace(/\\([nrtbf()\\])/g, (_match, escaped: string) => {
      switch (escaped) {
        case "n":
          return "\n";
        case "r":
          return "\r";
        case "t":
          return "\t";
        case "b":
          return "\b";
        case "f":
          return "\f";
        default:
          return escaped;
      }
    })
    .replace(/\\([0-7]{1,3})/g, (_match, octal: string) =>
      String.fromCharCode(Number.parseInt(octal, 8))
    );
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function normalizeTranscriptText(value: string): string {
  return value
    .replace(/\u0000/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function extensionFor(filename: string): string {
  const basename = filename.toLowerCase().split(/[\\/]/).pop() ?? filename;
  const dotIndex = basename.lastIndexOf(".");
  return dotIndex >= 0 ? basename.slice(dotIndex) : "";
}
