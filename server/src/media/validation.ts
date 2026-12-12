const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const endOfPng = Buffer.from([0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]);
const pixelLimit = 25_000_000;

function dimensions(width: number, height: number) {
  return width > 0 && height > 0 && width * height <= pixelLimit;
}

// Walk the marker lengths up to the first JPEG frame before trusting dimensions.
function validJpeg(bytes: Buffer) {
  if (
    bytes.length < 12 ||
    bytes.readUInt16BE(0) !== 0xffd8 ||
    bytes.readUInt16BE(bytes.length - 2) !== 0xffd9
  )
    return false;
  let offset = 2;
  let hasFrame = false;
  while (offset + 4 < bytes.length) {
    if (bytes[offset++] !== 0xff) return false;
    while (bytes[offset] === 0xff) offset++;
    if (offset + 3 > bytes.length) return false;
    const marker = bytes[offset++];
    const length = bytes.readUInt16BE(offset);
    if (length < 2 || offset + length > bytes.length - 2) return false;
    if ([0xc0, 0xc1, 0xc2].includes(marker)) {
      if (
        length < 8 ||
        !dimensions(
          bytes.readUInt16BE(offset + 5),
          bytes.readUInt16BE(offset + 3),
        )
      )
        return false;
      hasFrame = true;
    }
    if (marker === 0xda) return hasFrame && offset + length < bytes.length - 2;
    offset += length;
  }
  return false;
}

export function validImage(bytes: Buffer, type: string) {
  if (type === "image/jpeg") return validJpeg(bytes);
  if (
    type !== "image/png" ||
    bytes.length < 57 ||
    !bytes.subarray(0, 8).equals(pngSignature) ||
    bytes.readUInt32BE(8) !== 13 ||
    bytes.toString("ascii", 12, 16) !== "IHDR" ||
    !bytes.subarray(-12).equals(endOfPng) ||
    !dimensions(bytes.readUInt32BE(16), bytes.readUInt32BE(20))
  )
    return false;
  let offset = 33;
  let hasPixels = false;
  while (offset < bytes.length - 12) {
    const length = bytes.readUInt32BE(offset);
    if (offset + length + 12 > bytes.length - 12) return false;
    if (
      bytes.toString("ascii", offset + 4, offset + 8) === "IDAT" &&
      length > 0
    )
      hasPixels = true;
    offset += length + 12;
  }
  return hasPixels && offset === bytes.length - 12;
}

export function validAudio(bytes: Buffer, type: string) {
  if (bytes.length < 16) return false;
  const prefix = bytes.subarray(0, 4096);
  switch (type) {
    case "audio/webm":
      return (
        bytes.readUInt32BE(0) === 0x1a45dfa3 &&
        prefix.includes(Buffer.from("webm"))
      );
    case "audio/mp4":
      return (
        bytes.toString("ascii", 4, 8) === "ftyp" &&
        bytes.readUInt32BE(0) >= 16 &&
        bytes.readUInt32BE(0) <= bytes.length &&
        /^(M4A |mp4[12]|isom|iso[2456]|qt {2})$/.test(
          bytes.toString("ascii", 8, 12),
        )
      );
    case "audio/wav":
      return (
        bytes.length >= 44 &&
        bytes.toString("ascii", 0, 4) === "RIFF" &&
        bytes.toString("ascii", 8, 12) === "WAVE" &&
        prefix.includes(Buffer.from("fmt "))
      );
    case "audio/ogg":
      return (
        bytes.toString("ascii", 0, 4) === "OggS" &&
        (prefix.includes(Buffer.from("OpusHead")) ||
          prefix.includes(Buffer.from("vorbis")))
      );
    default:
      return false;
  }
}
