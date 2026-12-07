import { describe, expect, it } from 'vitest';
import { extractBinanceKlineCsvZip } from './historicalKlineZipExtractor.ts';
function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function zipSingleFile(filename: string, content: string, overrides: { crc?: number; method?: number } = {}): Uint8Array {
  const name = Buffer.from(filename); const data = Buffer.from(content);
  const crc = overrides.crc ?? crc32(data); const method = overrides.method ?? 0;
  const local = Buffer.alloc(30 + name.length + data.length);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0, 6);
  local.writeUInt16LE(method, 8); local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26); name.copy(local, 30); data.copy(local, 30 + name.length);
  const central = Buffer.alloc(46 + name.length);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(0x0314, 4); central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0, 8); central.writeUInt16LE(method, 10); central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(name.length, 28); name.copy(central, 46);
  const eocd = Buffer.alloc(22); eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10); eocd.writeUInt32LE(central.length, 12); eocd.writeUInt32LE(local.length, 16);
  return new Uint8Array(Buffer.concat([local, central, eocd]));
}
describe('extractBinanceKlineCsvZip', () => {
  const filename = 'BTCUSDT-5m-2024-01.csv';
  it('extracts the exact CSV and verifies CRC-32', () => {
    const result = extractBinanceKlineCsvZip({ archiveBytes: zipSingleFile(filename, 'open,high,low,close\n'), expectedCsvFilename: filename });
    expect(result.filename).toBe(filename); expect(result.csvText).toBe('open,high,low,close\n'); expect(result.crc32).toMatch(/^[a-f0-9]{8}$/);
  });
  it('rejects path traversal and unexpected members', () => {
    expect(() => extractBinanceKlineCsvZip({ archiveBytes: zipSingleFile('../payload.csv', 'x'), expectedCsvFilename: filename })).toThrow(/expected CSV filename/i);
  });
  it('rejects CRC mismatches', () => {
    expect(() => extractBinanceKlineCsvZip({ archiveBytes: zipSingleFile(filename, 'safe', { crc: 1 }), expectedCsvFilename: filename })).toThrow(/CRC-32/i);
  });
  it('rejects unsupported compression methods', () => {
    expect(() => extractBinanceKlineCsvZip({ archiveBytes: zipSingleFile(filename, 'x', { method: 99 }), expectedCsvFilename: filename })).toThrow(/compression method/i);
  });
  it('rejects expansion above the configured limit', () => {
    expect(() => extractBinanceKlineCsvZip({ archiveBytes: zipSingleFile(filename, 'too large'), expectedCsvFilename: filename, maxExpandedBytes: 2 })).toThrow(/expansion limit/i);
  });
  it('rejects an incorrect expected filename', () => {
    expect(() => extractBinanceKlineCsvZip({ archiveBytes: zipSingleFile(filename, 'x'), expectedCsvFilename: 'ETHUSDT-5m-2024-01.csv' })).toThrow(/expected CSV filename/i);
  });
});
