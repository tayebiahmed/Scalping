import { inflateRawSync } from 'node:zlib';

export interface HistoricalZipExtractionInput {
  archiveBytes: Uint8Array;
  expectedCsvFilename: string;
  maxArchiveBytes?: number;
  maxExpandedBytes?: number;
  maxCompressionRatio?: number;
}
export interface HistoricalZipExtractionResult {
  filename: string; csvText: string; compressedBytes: number; expandedBytes: number; crc32: string;
}
const DEFAULT_MAX_ARCHIVE_BYTES = 256 * 1024 * 1024;
const DEFAULT_MAX_EXPANDED_BYTES = 128 * 1024 * 1024;
const DEFAULT_MAX_COMPRESSION_RATIO = 200;
const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function findEndOfCentralDirectory(bytes: Buffer): number {
  const minimum = Math.max(0, bytes.length - 65_557);
  for (let offset = bytes.length - 22; offset >= minimum; offset -= 1) {
    if (bytes.readUInt32LE(offset) === EOCD_SIGNATURE) {
      const commentLength = bytes.readUInt16LE(offset + 20);
      if (offset + 22 + commentLength === bytes.length) return offset;
    }
  }
  throw new Error('ZIP end-of-central-directory record is missing or malformed');
}
function safeBasename(name: string): boolean {
  return Boolean(name) && !name.includes('/') && !name.includes('\\') &&
    !name.includes('..') && !name.includes(':') && !name.includes('\0') && !name.startsWith('.');
}

/** Strictly extracts exactly one expected regular CSV member from a monthly Binance ZIP. */
export function extractBinanceKlineCsvZip(input: HistoricalZipExtractionInput): HistoricalZipExtractionResult {
  const archive = Buffer.from(input.archiveBytes);
  const maxArchiveBytes = input.maxArchiveBytes ?? DEFAULT_MAX_ARCHIVE_BYTES;
  const maxExpandedBytes = input.maxExpandedBytes ?? DEFAULT_MAX_EXPANDED_BYTES;
  const maxCompressionRatio = input.maxCompressionRatio ?? DEFAULT_MAX_COMPRESSION_RATIO;
  if (!Number.isSafeInteger(maxArchiveBytes) || maxArchiveBytes <= 0 ||
      !Number.isSafeInteger(maxExpandedBytes) || maxExpandedBytes <= 0 ||
      !Number.isFinite(maxCompressionRatio) || maxCompressionRatio < 1) throw new Error('ZIP extraction limits are invalid');
  if (archive.length === 0 || archive.length > maxArchiveBytes) throw new Error('ZIP archive is empty or exceeds the configured archive-size limit');
  if (!safeBasename(input.expectedCsvFilename) || !input.expectedCsvFilename.toLowerCase().endsWith('.csv')) {
    throw new Error('Expected CSV filename must be a safe basename');
  }

  const eocd = findEndOfCentralDirectory(archive);
  const diskNumber = archive.readUInt16LE(eocd + 4);
  const centralDisk = archive.readUInt16LE(eocd + 6);
  const entriesOnDisk = archive.readUInt16LE(eocd + 8);
  const entryCount = archive.readUInt16LE(eocd + 10);
  const centralSize = archive.readUInt32LE(eocd + 12);
  const centralOffset = archive.readUInt32LE(eocd + 16);
  if (diskNumber !== 0 || centralDisk !== 0 || entriesOnDisk !== entryCount || entryCount !== 1) {
    throw new Error('Only a single-entry, single-disk ZIP archive is supported');
  }
  if (entryCount === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) throw new Error('ZIP64 archives are not supported');
  if (centralOffset + centralSize !== eocd) throw new Error('ZIP central directory bounds are invalid');
  if (centralOffset + 46 > eocd || archive.readUInt32LE(centralOffset) !== CENTRAL_SIGNATURE) throw new Error('ZIP central directory entry is malformed');

  const madeBy = archive.readUInt16LE(centralOffset + 4);
  const flags = archive.readUInt16LE(centralOffset + 8);
  const method = archive.readUInt16LE(centralOffset + 10);
  const expectedCrc = archive.readUInt32LE(centralOffset + 16);
  const compressedSize = archive.readUInt32LE(centralOffset + 20);
  const expandedSize = archive.readUInt32LE(centralOffset + 24);
  const nameLength = archive.readUInt16LE(centralOffset + 28);
  const extraLength = archive.readUInt16LE(centralOffset + 30);
  const commentLength = archive.readUInt16LE(centralOffset + 32);
  const diskStart = archive.readUInt16LE(centralOffset + 34);
  const externalAttributes = archive.readUInt32LE(centralOffset + 38);
  const localOffset = archive.readUInt32LE(centralOffset + 42);
  const centralEnd = centralOffset + 46 + nameLength + extraLength + commentLength;
  if (centralEnd !== eocd || diskStart !== 0 || compressedSize === 0xffffffff ||
      expandedSize === 0xffffffff || localOffset === 0xffffffff) throw new Error('ZIP entry uses unsupported ZIP64 or multi-disk metadata');
  if ((flags & 0x0001) !== 0 || (flags & 0x0040) !== 0 || (flags & 0x0020) !== 0) throw new Error('Encrypted or patched ZIP entries are not permitted');
  if (method !== 0 && method !== 8) throw new Error('ZIP compression method is not supported');

  const filename = new TextDecoder('utf-8', { fatal: true }).decode(archive.subarray(centralOffset + 46, centralOffset + 46 + nameLength));
  if (!safeBasename(filename) || filename !== input.expectedCsvFilename) throw new Error('ZIP must contain only the exact expected CSV filename');
  const hostSystem = madeBy >>> 8;
  const unixMode = externalAttributes >>> 16;
  const fileType = unixMode & 0xf000;
  if (filename.endsWith('/') || (hostSystem === 3 && fileType !== 0 && fileType !== 0x8000)) throw new Error('ZIP member must be a regular file, not a directory or symbolic link');
  if (expandedSize <= 0 || expandedSize > maxExpandedBytes || compressedSize > archive.length) throw new Error('ZIP member is empty or exceeds the configured expansion limit');
  if (compressedSize === 0 || expandedSize / compressedSize > maxCompressionRatio) throw new Error('ZIP member exceeds the permitted compression ratio');

  if (localOffset + 30 > centralOffset || archive.readUInt32LE(localOffset) !== LOCAL_SIGNATURE) throw new Error('ZIP local file header is malformed');
  const localFlags = archive.readUInt16LE(localOffset + 6);
  const localMethod = archive.readUInt16LE(localOffset + 8);
  const localNameLength = archive.readUInt16LE(localOffset + 26);
  const localExtraLength = archive.readUInt16LE(localOffset + 28);
  if (localFlags !== flags || localMethod !== method) throw new Error('ZIP local and central entry metadata do not match');
  const localName = new TextDecoder('utf-8', { fatal: true }).decode(archive.subarray(localOffset + 30, localOffset + 30 + localNameLength));
  if (localName !== filename) throw new Error('ZIP local and central filenames do not match');
  const dataStart = localOffset + 30 + localNameLength + localExtraLength;
  const dataEnd = dataStart + compressedSize;
  if (dataStart > centralOffset || dataEnd > centralOffset) throw new Error('ZIP compressed data overlaps the central directory or exceeds archive bounds');

  const compressed = archive.subarray(dataStart, dataEnd);
  let expanded: Buffer;
  try {
    expanded = method === 0 ? Buffer.from(compressed) : inflateRawSync(compressed, { maxOutputLength: maxExpandedBytes });
  } catch {
    throw new Error('ZIP member could not be safely decompressed within the configured limit');
  }
  if (expanded.length !== expandedSize) throw new Error('ZIP expanded size does not match its central directory');
  const actualCrc = crc32(expanded);
  if (actualCrc !== expectedCrc) throw new Error('ZIP member CRC-32 verification failed');
  let csvText: string;
  try { csvText = new TextDecoder('utf-8', { fatal: true }).decode(expanded); }
  catch { throw new Error('ZIP CSV member is not valid UTF-8 text'); }
  return { filename, csvText, compressedBytes: compressedSize, expandedBytes: expanded.length, crc32: actualCrc.toString(16).padStart(8, '0') };
}
