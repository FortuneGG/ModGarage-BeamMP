import fs from 'fs';
import zlib from 'zlib';

export interface FastZipEntry {
  entryName: string;
  isDirectory: boolean;
  compressionMethod: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

export class FastZipReader {
  private fd: number;
  private fileSize: number;
  private entries: FastZipEntry[] = [];

  constructor(filePath: string) {
    this.fd = fs.openSync(filePath, 'r');
    try {
      const stat = fs.fstatSync(this.fd);
      this.fileSize = stat.size;
      if (this.fileSize < 22) {
        throw new Error('Файл слишком мал и не является .zip-архивом');
      }
      this.parseCentralDirectory();
    } catch (err) {
      this.close();
      throw err;
    }
  }

  public getEntries(): FastZipEntry[] {
    return this.entries;
  }

  public readEntry(entry: FastZipEntry, maxUncompressedBytes = 4 * 1024 * 1024): Buffer {
    if (entry.isDirectory) return Buffer.alloc(0);
    if (entry.uncompressedSize > maxUncompressedBytes) {
      throw new Error('Файл внутри архива превышает лимит чтения');
    }

    const localHeader = Buffer.alloc(30);
    const bytesRead = fs.readSync(this.fd, localHeader, 0, 30, entry.localHeaderOffset);
    if (bytesRead < 30 || localHeader.readUInt32LE(0) !== 0x04034b50) {
      throw new Error('Повреждён заголовок файла внутри .zip');
    }

    const nameLen = localHeader.readUInt16LE(26);
    const extraLen = localHeader.readUInt16LE(28);
    const dataOffset = entry.localHeaderOffset + 30 + nameLen + extraLen;

    const compBuf = Buffer.alloc(entry.compressedSize);
    if (entry.compressedSize > 0) {
      fs.readSync(this.fd, compBuf, 0, entry.compressedSize, dataOffset);
    }

    if (entry.compressionMethod === 0) {
      return compBuf;
    }
    if (entry.compressionMethod === 8) {
      return zlib.inflateRawSync(compBuf);
    }
    throw new Error(`Неподдерживаемый метод сжатия ZIP (${entry.compressionMethod})`);
  }

  public close(): void {
    try {
      fs.closeSync(this.fd);
    } catch {
      // ignore
    }
  }

  private parseCentralDirectory(): void {
    // Search for End of Central Directory (EOCD) in the last 65,557 bytes
    const tailLen = Math.min(this.fileSize, 65557);
    const tailStart = this.fileSize - tailLen;
    const tail = Buffer.alloc(tailLen);
    fs.readSync(this.fd, tail, 0, tailLen, tailStart);

    let eocdPos = -1;
    for (let i = tailLen - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === 0x06054b50) {
        const commentLen = tail.readUInt16LE(i + 20);
        if (i + 22 + commentLen === tailLen) {
          eocdPos = i;
          break;
        }
      }
    }

    if (eocdPos === -1) {
      throw new Error('Архив повреждён или не является корректным .zip-файлом');
    }

    let entryCount = tail.readUInt16LE(eocdPos + 10);
    let cdSize = tail.readUInt32LE(eocdPos + 12);
    let cdOffset = tail.readUInt32LE(eocdPos + 16);

    // Handle ZIP64 if needed
    if (entryCount === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
      const locatorPos = eocdPos - 20;
      if (locatorPos >= 0 && tail.readUInt32LE(locatorPos) === 0x07064b50) {
        const zip64EocdOffset = Number(tail.readBigUInt64LE(locatorPos + 8));
        const z64 = Buffer.alloc(56);
        fs.readSync(this.fd, z64, 0, 56, zip64EocdOffset);
        if (z64.readUInt32LE(0) === 0x06064b50) {
          entryCount = Number(z64.readBigUInt64LE(32));
          cdSize = Number(z64.readBigUInt64LE(40));
          cdOffset = Number(z64.readBigUInt64LE(48));
        }
      }
    }

    if (cdSize === 0 || cdOffset + cdSize > this.fileSize) {
      throw new Error('Повреждена таблица файлов .zip-архива');
    }

    const cdBuf = Buffer.alloc(cdSize);
    fs.readSync(this.fd, cdBuf, 0, cdSize, cdOffset);

    let offset = 0;
    const entries: FastZipEntry[] = [];

    for (let i = 0; i < entryCount && offset + 46 <= cdBuf.length; i++) {
      if (cdBuf.readUInt32LE(offset) !== 0x02014b50) break;

      const compressionMethod = cdBuf.readUInt16LE(offset + 10);
      let compressedSize = cdBuf.readUInt32LE(offset + 20);
      let uncompressedSize = cdBuf.readUInt32LE(offset + 24);
      const nameLen = cdBuf.readUInt16LE(offset + 28);
      const extraLen = cdBuf.readUInt16LE(offset + 30);
      const commentLen = cdBuf.readUInt16LE(offset + 32);
      let localHeaderOffset = cdBuf.readUInt32LE(offset + 42);

      const entryName = cdBuf.toString('utf-8', offset + 46, offset + 46 + nameLen);

      // Parse ZIP64 extra field if any size/offset is 0xffffffff
      if (
        compressedSize === 0xffffffff ||
        uncompressedSize === 0xffffffff ||
        localHeaderOffset === 0xffffffff
      ) {
        let exPos = offset + 46 + nameLen;
        const exEnd = exPos + extraLen;
        while (exPos + 4 <= exEnd) {
          const headerId = cdBuf.readUInt16LE(exPos);
          const dataSize = cdBuf.readUInt16LE(exPos + 2);
          if (headerId === 0x0001) {
            let p = exPos + 4;
            if (uncompressedSize === 0xffffffff && p + 8 <= exEnd) {
              uncompressedSize = Number(cdBuf.readBigUInt64LE(p));
              p += 8;
            }
            if (compressedSize === 0xffffffff && p + 8 <= exEnd) {
              compressedSize = Number(cdBuf.readBigUInt64LE(p));
              p += 8;
            }
            if (localHeaderOffset === 0xffffffff && p + 8 <= exEnd) {
              localHeaderOffset = Number(cdBuf.readBigUInt64LE(p));
            }
            break;
          }
          exPos += 4 + dataSize;
        }
      }

      entries.push({
        entryName,
        isDirectory: entryName.endsWith('/'),
        compressionMethod,
        compressedSize,
        uncompressedSize,
        localHeaderOffset,
      });

      offset += 46 + nameLen + extraLen + commentLen;
    }

    this.entries = entries;
  }
}
