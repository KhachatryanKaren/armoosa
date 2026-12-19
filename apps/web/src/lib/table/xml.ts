const TOKEN =
  /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<[?!][^>]*>|<(\/?)(?:[\w.-]+:)?([\w.-]+)((?:[^<>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g;
const ATTRIBUTE = /([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

const decode = (text: string) =>
  text.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (whole, hex, decimal, name) => {
    if (typeof name === 'string') {
      return ENTITIES[name] ?? whole;
    }
    const code = typeof hex === 'string' ? parseInt(hex, 16) : Number(decimal);
    return code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });

export interface XmlReader {
  readonly open?: (name: string, attributes: Readonly<Record<string, string>>) => void;
  readonly close?: (name: string) => void;
  readonly text?: (text: string) => void;
}

/**
 * Walks through the simple XML inside an Excel file. Names come without their prefix.
 * Not a checker: it reads what it understands, and never loads anything from outside.
 */
export function readXml(xml: string, { open, close, text }: XmlReader): void {
  for (const [, data, slash, name, rest = '', empty, content] of xml.matchAll(TOKEN)) {
    if (data !== undefined) {
      text?.(data);
    } else if (content !== undefined) {
      text?.(decode(content));
    } else if (name !== undefined && slash === '/') {
      close?.(name);
    } else if (name !== undefined) {
      if (open !== undefined) {
        open(
          name,
          Object.fromEntries(
            Array.from(rest.matchAll(ATTRIBUTE), ([, key = '', double, single]) => [
              key,
              decode(double ?? single ?? ''),
            ]),
          ),
        );
      }
      if (empty === '/') {
        close?.(name);
      }
    }
  }
}
