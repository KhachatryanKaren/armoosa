/** Excel writes UTF-8 only when asked. Otherwise it uses the old Windows letters. */
function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes);
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** The sign that the first line has most often, outside of quotes. */
function separatorOf(text: string): string {
  const firstLine = /^(?:"[^"]*"|[^"\r\n])*/.exec(text)?.[0].replace(/"[^"]*"/g, '') ?? '';
  const count = (sign: string) => firstLine.split(sign).length;
  return [',', ';', '\t'].reduce((best, sign) => (count(sign) > count(best) ? sign : best));
}

/** Values can have quotes around them, and then contain separators, line ends and `""`. */
export function readCsv(bytes: Uint8Array): string[][] {
  const text = decodeText(bytes);
  const separator = separatorOf(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let value = '';
  let quoted = false;
  const endValue = () => {
    row.push(value.trim());
    value = '';
  };
  const endRow = () => {
    endValue();
    rows.push(row.some((cell) => cell !== '') ? row : []);
    row = [];
  };
  for (let index = 0; index < text.length; index += 1) {
    const sign = text.charAt(index);
    if (quoted) {
      if (sign !== '"') {
        value += sign;
      } else if (text.charAt(index + 1) === '"') {
        value += '"';
        index += 1;
      } else {
        quoted = false;
      }
    } else if (sign === '"' && value.trim() === '') {
      quoted = true;
      value = '';
    } else if (sign === separator) {
      endValue();
    } else if (sign === '\n' || sign === '\r') {
      if (sign === '\r' && text.charAt(index + 1) === '\n') {
        index += 1;
      }
      endRow();
    } else {
      value += sign;
    }
  }
  if (value !== '' || row.length > 0) {
    endRow();
  }
  return rows;
}
