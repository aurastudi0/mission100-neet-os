import { inflateRawSync } from "node:zlib";

export interface ExtractedZipEntry {
  name: string;
  basename: string;
  data: Buffer;
}

const MAX_ZIP_ENTRIES = 600;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 35 * 1024 * 1024; // 35 MB safety cap

function findEndOfCentralDirectory(buf: Buffer): number {
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i -= 1) {
    if (
      buf[i] === 0x50 &&
      buf[i + 1] === 0x4b &&
      buf[i + 2] === 0x05 &&
      buf[i + 3] === 0x06
    ) {
      return i;
    }
  }
  return -1;
}

/**
 * Pure TypeScript ZIP reader using Node's built-in zlib (zero external dependencies).
 * Supports Stored (method 0) and Deflated (method 8) entries from Python zipfile,
 * Windows Explorer, macOS Archive Utility, and standard CLI zip tools.
 */
export function extractZipEntries(zipBuffer: Buffer): ExtractedZipEntry[] {
  const eocdOffset = findEndOfCentralDirectory(zipBuffer);
  if (eocdOffset < 0) {
    throw new Error("Invalid ZIP file: End of Central Directory signature not found.");
  }

  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
  const centralDirSize = zipBuffer.readUInt32LE(eocdOffset + 12);
  const centralDirOffset = zipBuffer.readUInt32LE(eocdOffset + 16);

  if (totalEntries > MAX_ZIP_ENTRIES) {
    throw new Error(`ZIP contains too many files (${totalEntries} > ${MAX_ZIP_ENTRIES}).`);
  }

  const entries: ExtractedZipEntry[] = [];
  let cursor = centralDirOffset;
  const centralDirEnd = centralDirOffset + centralDirSize;
  let totalUncompressed = 0;

  for (let i = 0; i < totalEntries && cursor + 46 <= centralDirEnd; i += 1) {
    const sig = zipBuffer.readUInt32LE(cursor);
    if (sig !== 0x02014b50) break;

    const compressionMethod = zipBuffer.readUInt16LE(cursor + 10);
    const compressedSize = zipBuffer.readUInt32LE(cursor + 20);
    const uncompressedSize = zipBuffer.readUInt32LE(cursor + 24);
    const fileNameLen = zipBuffer.readUInt16LE(cursor + 28);
    const extraLen = zipBuffer.readUInt16LE(cursor + 30);
    const commentLen = zipBuffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(cursor + 42);

    const rawName = zipBuffer
      .subarray(cursor + 46, cursor + 46 + fileNameLen)
      .toString("utf8")
      .replace(/\\/g, "/");

    cursor += 46 + fileNameLen + extraLen + commentLen;

    // Skip directories and macOS resource forks
    if (
      !rawName ||
      rawName.endsWith("/") ||
      rawName.startsWith("__MACOSX/") ||
      rawName.includes("/__MACOSX/") ||
      rawName.includes("..")
    ) {
      continue;
    }

    if (localHeaderOffset + 30 > zipBuffer.length) continue;
    const localSig = zipBuffer.readUInt32LE(localHeaderOffset);
    if (localSig !== 0x04034b50) continue;

    const localNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > zipBuffer.length) continue;

    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_TOTAL_UNCOMPRESSED_BYTES) {
      throw new Error("ZIP uncompressed size exceeds the 35 MB safety limit.");
    }

    const compressedSlice = zipBuffer.subarray(dataStart, dataEnd);
    let data: Buffer;
    if (compressionMethod === 0) {
      data = Buffer.from(compressedSlice);
    } else if (compressionMethod === 8) {
      data = inflateRawSync(compressedSlice);
    } else {
      continue;
    }

    const parts = rawName.split("/").filter(Boolean);
    const basename = parts[parts.length - 1] || rawName;
    entries.push({
      name: rawName,
      basename,
      data,
    });
  }

  return entries;
}
