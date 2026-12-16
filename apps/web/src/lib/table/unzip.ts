import { TableError } from './table-error';

const END = 0x06054b50;
const ENTRY = 0x02014b50;
const END_LENGTH = 22;
const LONGEST_COMMENT = 0xffff;
const STORED = 0;
const DEFLATED = 8;
/** A small file can unpack to a huge one, which would freeze the browser. */
const MAX_UNPACKED_BYTES = 100 * 1024 * 1024;

/** The files of a ZIP, read only when they are asked for. `undefined` when there is no such file. */
export type OpenZip = (name: string) => Promise<string | undefined>;

export function openZip(bytes: Uint8Array<ArrayBuffer>): OpenZip {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();

  // The directory is at the end, before a comment of unknown length.
  let end = bytes.length - END_LENGTH;
  const earliest = Math.max(0, end - LONGEST_COMMENT);
  while (end >= earliest && view.getUint32(end, true) !== END) {
    end -= 1;
  }
  if (end < earliest) {
    throw new TableError('unreadable_file');
  }

  const places = new Map<string, number>();
  let place = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0; left -= 1) {
    if (view.getUint32(place, true) !== ENTRY) {
      throw new TableError('unreadable_file');
    }
    const nameLength = view.getUint16(place + 28, true);
    places.set(decoder.decode(bytes.subarray(place + 46, place + 46 + nameLength)), place);
    place += 46 + nameLength + view.getUint16(place + 30, true) + view.getUint16(place + 32, true);
  }

  return async (name) => {
    const entry = places.get(name);
    if (entry === undefined) {
      return undefined;
    }
    const method = view.getUint16(entry + 10, true);
    const size = view.getUint32(entry + 20, true);
    const header = view.getUint32(entry + 42, true);
    const start =
      header + 30 + view.getUint16(header + 26, true) + view.getUint16(header + 28, true);
    const packed = bytes.subarray(start, start + size);
    if (method === STORED) {
      return decoder.decode(packed);
    }
    if (method !== DEFLATED) {
      throw new TableError('unreadable_file');
    }
    return decoder.decode(await inflate(packed));
  };
}

async function inflate(packed: Uint8Array<ArrayBuffer>): Promise<ArrayBuffer> {
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  let size = 0;
  const limited = stream.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(part, controller) {
        size += part.length;
        if (size > MAX_UNPACKED_BYTES) {
          throw new TableError('file_too_large');
        }
        controller.enqueue(part);
      },
    }),
  );
  return new Response(limited).arrayBuffer();
}
