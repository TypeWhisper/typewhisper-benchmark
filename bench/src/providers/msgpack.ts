/**
 * The part of MessagePack (https://github.com/msgpack/msgpack/blob/master/spec.md) that Fish Audio's realtime
 * speech-to-text WebSocket uses: maps, arrays, strings, binary, integers, floats, booleans and nil. Extension types
 * are refused.
 */

export type MsgPackValue = null | boolean | number | string | Uint8Array | MsgPackValue[] | { [key: string]: MsgPackValue };

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function encodeMsgPack(value: MsgPackValue | undefined): Uint8Array {
  const parts: Uint8Array[] = [];
  write(value, parts);
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function header(type: number, length: number, bytes: 1 | 2 | 4): Uint8Array {
  const out = new Uint8Array(1 + bytes);
  const view = new DataView(out.buffer);
  out[0] = type;
  if (bytes === 1) view.setUint8(1, length);
  else if (bytes === 2) view.setUint16(1, length);
  else view.setUint32(1, length);
  return out;
}

/** The header of a str, bin, array or map: fix variant (if any) below `fixLimit`, then 8/16/32-bit lengths. */
function lengthHeader(length: number, fix: number | undefined, fixLimit: number, types: [number | undefined, number, number]): Uint8Array {
  if (fix !== undefined && length < fixLimit) return Uint8Array.of(fix | length);
  if (types[0] !== undefined && length < 0x100) return header(types[0], length, 1);
  if (length < 0x10000) return header(types[1], length, 2);
  return header(types[2], length, 4);
}

function write(value: MsgPackValue | undefined, parts: Uint8Array[]): void {
  if (value === null || value === undefined) {
    parts.push(Uint8Array.of(0xc0));
  } else if (typeof value === "boolean") {
    parts.push(Uint8Array.of(value ? 0xc3 : 0xc2));
  } else if (typeof value === "number") {
    parts.push(encodeNumber(value));
  } else if (typeof value === "string") {
    const bytes = encoder.encode(value);
    parts.push(lengthHeader(bytes.length, 0xa0, 32, [0xd9, 0xda, 0xdb]), bytes);
  } else if (value instanceof Uint8Array) {
    parts.push(lengthHeader(value.length, undefined, 0, [0xc4, 0xc5, 0xc6]), value);
  } else if (Array.isArray(value)) {
    parts.push(lengthHeader(value.length, 0x90, 16, [undefined, 0xdc, 0xdd]));
    for (const item of value) write(item, parts);
  } else {
    const entries = Object.entries(value).filter(([, item]) => item !== undefined);
    parts.push(lengthHeader(entries.length, 0x80, 16, [undefined, 0xde, 0xdf]));
    for (const [key, item] of entries) {
      write(key, parts);
      write(item, parts);
    }
  }
}

function encodeNumber(value: number): Uint8Array {
  if (Number.isInteger(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER) {
    if (value >= 0 && value < 0x80) return Uint8Array.of(value);
    if (value < 0 && value >= -32) return Uint8Array.of(value & 0xff);
    const out = new Uint8Array(9);
    const view = new DataView(out.buffer);
    if (value >= 0) {
      if (value < 0x100) return Uint8Array.of(0xcc, value);
      if (value < 0x10000) return header(0xcd, value, 2);
      if (value < 0x100000000) return header(0xce, value, 4);
      out[0] = 0xcf;
      view.setBigUint64(1, BigInt(value));
      return out;
    }
    if (value >= -0x80) return Uint8Array.of(0xd0, value & 0xff);
    if (value >= -0x8000) {
      const small = new Uint8Array(3);
      small[0] = 0xd1;
      new DataView(small.buffer).setInt16(1, value);
      return small;
    }
    if (value >= -0x80000000) {
      const medium = new Uint8Array(5);
      medium[0] = 0xd2;
      new DataView(medium.buffer).setInt32(1, value);
      return medium;
    }
    out[0] = 0xd3;
    view.setBigInt64(1, BigInt(value));
    return out;
  }
  const out = new Uint8Array(9);
  out[0] = 0xcb;
  new DataView(out.buffer).setFloat64(1, value);
  return out;
}

export function decodeMsgPack(bytes: Uint8Array): MsgPackValue {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;

  const need = (count: number) => {
    if (offset + count > bytes.length) throw new Error("MessagePack: unexpected end of data");
  };
  const take = (count: number): Uint8Array => {
    need(count);
    const slice = bytes.subarray(offset, offset + count);
    offset += count;
    return slice;
  };
  const uint = (size: 1 | 2 | 4 | 8): number => {
    need(size);
    const value =
      size === 1 ? view.getUint8(offset) : size === 2 ? view.getUint16(offset) : size === 4 ? view.getUint32(offset) : Number(view.getBigUint64(offset));
    offset += size;
    return value;
  };
  const int = (size: 1 | 2 | 4 | 8): number => {
    need(size);
    const value =
      size === 1 ? view.getInt8(offset) : size === 2 ? view.getInt16(offset) : size === 4 ? view.getInt32(offset) : Number(view.getBigInt64(offset));
    offset += size;
    return value;
  };
  const str = (length: number) => decoder.decode(take(length));
  const array = (length: number): MsgPackValue[] => Array.from({ length }, () => read());
  const map = (length: number) => {
    const out: { [key: string]: MsgPackValue } = {};
    for (let i = 0; i < length; i++) {
      const key = read();
      out[String(key)] = read();
    }
    return out;
  };

  function read(): MsgPackValue {
    const type = uint(1);
    if (type < 0x80) return type;
    if (type < 0x90) return map(type & 0x0f);
    if (type < 0xa0) return array(type & 0x0f);
    if (type < 0xc0) return str(type & 0x1f);
    if (type >= 0xe0) return type - 0x100;
    switch (type) {
      case 0xc0:
        return null;
      case 0xc2:
        return false;
      case 0xc3:
        return true;
      case 0xc4:
        return take(uint(1)).slice();
      case 0xc5:
        return take(uint(2)).slice();
      case 0xc6:
        return take(uint(4)).slice();
      case 0xca: {
        need(4);
        const value = view.getFloat32(offset);
        offset += 4;
        return value;
      }
      case 0xcb: {
        need(8);
        const value = view.getFloat64(offset);
        offset += 8;
        return value;
      }
      case 0xcc:
        return uint(1);
      case 0xcd:
        return uint(2);
      case 0xce:
        return uint(4);
      case 0xcf:
        return uint(8);
      case 0xd0:
        return int(1);
      case 0xd1:
        return int(2);
      case 0xd2:
        return int(4);
      case 0xd3:
        return int(8);
      case 0xd9:
        return str(uint(1));
      case 0xda:
        return str(uint(2));
      case 0xdb:
        return str(uint(4));
      case 0xdc:
        return array(uint(2));
      case 0xdd:
        return array(uint(4));
      case 0xde:
        return map(uint(2));
      case 0xdf:
        return map(uint(4));
      default:
        throw new Error(`MessagePack: unsupported type 0x${type.toString(16)}`);
    }
  }

  const value = read();
  if (offset !== bytes.length) throw new Error("MessagePack: trailing bytes");
  return value;
}
