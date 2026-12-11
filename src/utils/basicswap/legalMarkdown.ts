// Only the Markdown the legal texts use; anything else shows as its plain characters

export type Change = 'added' | 'removed';

export type Inline = {
  text: string;
  bold?: boolean;
  href?: string;
  change?: Change;
};

export type ListItem = {marker: string; inlines: Inline[]};

export type Block =
  | {type: 'heading'; level: 1 | 2 | 3; inlines: Inline[]}
  | {type: 'paragraph'; inlines: Inline[]}
  | {type: 'list'; ordered: boolean; items: ListItem[]}
  | {type: 'table'; header: Inline[][]; rows: Inline[][][]};

export type DiffBlock = {kind: Change | 'changed'; inlines: Inline[]};

const PUNCTUATION = '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~';
const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const BULLET = /^[-*+]\s+(.*)$/;
const ORDERED = /^(\d{1,9})[.)]\s+(.*)$/;
const TABLE_SEPARATOR = /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;
const LINK = /^\[((?:\\.|[^\]\\])*)\]\((https?:\/\/[^\s)]+)\)/;

const unescape = (text: string): string =>
  text.replace(/\\(.)/g, (whole, c: string) =>
    PUNCTUATION.includes(c) ? c : whole,
  );

export const parseInline = (source: string): Inline[] => {
  const out: Inline[] = [];
  let text = '';
  let bold = false;
  const flush = () => {
    if (text) {
      out.push(bold ? {text, bold} : {text});
      text = '';
    }
  };
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === '\\' && PUNCTUATION.includes(source[i + 1] ?? '')) {
      text += source[++i];
      continue;
    }
    // An opening marker with no closing one is literal, as CommonMark has it
    if (
      c === '*' &&
      source[i + 1] === '*' &&
      (bold || source.indexOf('**', i + 2) !== -1)
    ) {
      flush();
      bold = !bold;
      i++;
      continue;
    }
    if (c === '[') {
      const link = LINK.exec(source.slice(i));
      if (link) {
        flush();
        const inline: Inline = {text: unescape(link[1]), href: link[2]};
        out.push(bold ? {...inline, bold} : inline);
        i += link[0].length - 1;
        continue;
      }
    }
    text += c;
  }
  flush();
  return out;
};

const splitRow = (line: string): string[] => {
  const cells: string[] = [];
  let cell = '';
  let body = line.trim();
  if (body.startsWith('|')) {
    body = body.slice(1);
  }
  if (body.endsWith('|') && !body.endsWith('\\|')) {
    body = body.slice(0, -1);
  }
  for (let i = 0; i < body.length; i++) {
    if (body[i] === '\\' && body[i + 1] === '|') {
      cell += '\\|';
      i++;
    } else if (body[i] === '|') {
      cells.push(cell.trim());
      cell = '';
    } else {
      cell += body[i];
    }
  }
  cells.push(cell.trim());
  return cells;
};

export const parseMarkdown = (source: string): Block[] => {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: {ordered: boolean; items: {marker: string; text: string}[]} | null =
    null;
  const endParagraph = () => {
    if (paragraph.length > 0) {
      blocks.push({
        type: 'paragraph',
        inlines: parseInline(paragraph.join(' ')),
      });
      paragraph = [];
    }
  };
  const endList = () => {
    if (list) {
      blocks.push({
        type: 'list',
        ordered: list.ordered,
        items: list.items.map(item => ({
          marker: item.marker,
          inlines: parseInline(item.text),
        })),
      });
      list = null;
    }
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (trimmed === '') {
      endParagraph();
      endList();
      continue;
    }
    const heading = HEADING.exec(trimmed);
    if (heading) {
      endParagraph();
      endList();
      blocks.push({
        type: 'heading',
        level: Math.min(heading[1].length, 3) as 1 | 2 | 3,
        inlines: parseInline(heading[2]),
      });
      continue;
    }
    if (trimmed.startsWith('|') && TABLE_SEPARATOR.test(lines[i + 1] ?? '')) {
      endParagraph();
      endList();
      const header = splitRow(trimmed).map(parseInline);
      const rows: Inline[][][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(splitRow(lines[i]).map(parseInline));
        i++;
      }
      i--;
      blocks.push({type: 'table', header, rows});
      continue;
    }
    const bullet = BULLET.exec(trimmed);
    const ordered = bullet ? null : ORDERED.exec(trimmed);
    if (bullet || ordered) {
      endParagraph();
      const isOrdered = ordered !== null;
      if (list && list.ordered !== isOrdered) {
        endList();
      }
      if (!list) {
        list = {ordered: isOrdered, items: []};
      }
      list.items.push(
        ordered
          ? {marker: `${ordered[1]}.`, text: ordered[2]}
          : {marker: '•', text: bullet![1]},
      );
      continue;
    }
    if (list && /^\s/.test(line)) {
      const items: {marker: string; text: string}[] = list.items;
      items[items.length - 1].text += ` ${trimmed}`;
      continue;
    }
    endList();
    paragraph.push(trimmed);
  }
  endParagraph();
  endList();
  return blocks;
};

const plain = (inlines: Inline[]): string => inlines.map(i => i.text).join('');

// One line per heading, paragraph, list item and table row: the units a change is marked in
const units = (source: string): string[] =>
  parseMarkdown(source).flatMap(block => {
    switch (block.type) {
      case 'heading':
      case 'paragraph':
        return [plain(block.inlines)];
      case 'list':
        return block.items.map(item => `${item.marker} ${plain(item.inlines)}`);
      case 'table':
        return [block.header, ...block.rows].map(row =>
          row.map(plain).join(' | '),
        );
    }
  });

// Pairs of indexes kept by a longest common subsequence of a and b
const commonPairs = <T>(a: T[], b: T[]): [number, number][] => {
  const lengths: number[][] = Array.from({length: a.length + 1}, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lengths[i][j] =
        a[i] === b[j]
          ? lengths[i + 1][j + 1] + 1
          : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
    }
  }
  const pairs: [number, number][] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      pairs.push([i++, j++]);
    } else if (lengths[i + 1][j] >= lengths[i][j + 1]) {
      i++;
    } else {
      j++;
    }
  }
  return pairs;
};

// A word carries its trailing space, so spaces never pair unrelated words
const words = (text: string): string[] => text.match(/^\s+|\S+\s*/g) ?? [];

const markWords = (before: string, after: string): Inline[] => {
  const a = words(before);
  const b = words(after);
  const out: Inline[] = [];
  const push = (text: string, change?: Change) => {
    const last = out[out.length - 1];
    if (last && last.change === change) {
      last.text += text;
    } else {
      out.push(change ? {text, change} : {text});
    }
  };
  let i = 0;
  let j = 0;
  for (const [ki, kj] of [...commonPairs(a, b), [a.length, b.length]]) {
    while (i < ki) {
      push(a[i++], 'removed');
    }
    while (j < kj) {
      push(b[j++], 'added');
    }
    if (ki < a.length) {
      push(a[i++]);
      j++;
    }
  }
  return out;
};

// Only what changed: each line changed in place has its words marked
export const diffTexts = (before: string, after: string): DiffBlock[] => {
  const a = units(before);
  const b = units(after);
  const out: DiffBlock[] = [];
  let i = 0;
  let j = 0;
  for (const [ki, kj] of [...commonPairs(a, b), [a.length, b.length]]) {
    while (i < ki && j < kj) {
      const inlines = markWords(a[i], b[j]);
      if (inlines.some(inline => inline.change === undefined)) {
        out.push({kind: 'changed', inlines});
        i++;
        j++;
      } else {
        break;
      }
    }
    while (i < ki) {
      out.push({kind: 'removed', inlines: [{text: a[i++], change: 'removed'}]});
    }
    while (j < kj) {
      out.push({kind: 'added', inlines: [{text: b[j++], change: 'added'}]});
    }
    i++;
    j++;
  }
  return out;
};
