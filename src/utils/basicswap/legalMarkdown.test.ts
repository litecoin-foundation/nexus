import {diffTexts, parseInline, parseMarkdown} from './legalMarkdown';

describe('parseInline', () => {
  it('reads bold, links and escapes', () => {
    expect(
      parseInline(
        'See **our Disclaimer** at [ANTAI](https://www.antai.gob.pa/).',
      ),
    ).toEqual([
      {text: 'See '},
      {text: 'our Disclaimer', bold: true},
      {text: ' at '},
      {text: 'ANTAI', href: 'https://www.antai.gob.pa/'},
      {text: '.'},
    ]);
    expect(parseInline('Last updated: \\[Date\\].')).toEqual([
      {text: 'Last updated: [Date].'},
    ]);
  });

  it('leaves an unclosed marker and a non-web link as written', () => {
    expect(parseInline('2 ** 3')).toEqual([{text: '2 ** 3'}]);
    expect(parseInline('[x](javascript:alert)')).toEqual([
      {text: '[x](javascript:alert)'},
    ]);
    expect(parseInline('\\*\\*not bold\\*\\*')).toEqual([
      {text: '**not bold**'},
    ]);
  });
});

describe('parseMarkdown', () => {
  it('reads the blocks the legal texts use', () => {
    const blocks = parseMarkdown(
      [
        '# Terms',
        '',
        'First line',
        'joined to the second.',
        '',
        '## 2. Definitions',
        '',
        '| Term | Meaning |',
        '| --- | --- |',
        '| **App** | The \\| app |',
        '| Service | CoreSwaps |',
        '',
        '- one',
        '- two',
        '  continued',
        '1. first',
        '2. second',
        '#### deep',
      ].join('\r\n'),
    );
    expect(blocks).toEqual([
      {type: 'heading', level: 1, inlines: [{text: 'Terms'}]},
      {
        type: 'paragraph',
        inlines: [{text: 'First line joined to the second.'}],
      },
      {type: 'heading', level: 2, inlines: [{text: '2. Definitions'}]},
      {
        type: 'table',
        header: [[{text: 'Term'}], [{text: 'Meaning'}]],
        rows: [
          [[{text: 'App', bold: true}], [{text: 'The | app'}]],
          [[{text: 'Service'}], [{text: 'CoreSwaps'}]],
        ],
      },
      {
        type: 'list',
        ordered: false,
        items: [
          {marker: '•', inlines: [{text: 'one'}]},
          {marker: '•', inlines: [{text: 'two continued'}]},
        ],
      },
      {
        type: 'list',
        ordered: true,
        items: [
          {marker: '1.', inlines: [{text: 'first'}]},
          {marker: '2.', inlines: [{text: 'second'}]},
        ],
      },
      {type: 'heading', level: 3, inlines: [{text: 'deep'}]},
    ]);
  });
});

describe('diffTexts', () => {
  const before = [
    '# Terms',
    '',
    'You may use the Service from any country.',
    '',
    '- Keep your seed safe.',
    '- Check every address.',
  ].join('\n');

  it('finds nothing in an unchanged text', () => {
    expect(diffTexts(before, before)).toEqual([]);
  });

  it('marks the changed words of a line changed in place', () => {
    const after = before.replace('any country', 'a permitted country');
    expect(diffTexts(before, after)).toEqual([
      {
        kind: 'changed',
        inlines: [
          {text: 'You may use the Service from '},
          {text: 'any ', change: 'removed'},
          {text: 'a permitted ', change: 'added'},
          {text: 'country.'},
        ],
      },
    ]);
  });

  it('shows added and removed lines whole', () => {
    const after = before
      .replace('- Check every address.\n', '')
      .replace('- Check every address.', '')
      .concat('\n\n## 17. Risks\n');
    const diff = diffTexts(before, after);
    expect(diff).toEqual([
      {
        kind: 'removed',
        inlines: [{text: '• Check every address.', change: 'removed'}],
      },
      {kind: 'added', inlines: [{text: '17. Risks', change: 'added'}]},
    ]);
    expect(diffTexts('# A\n\nOne.\n', '# A\n\nOne.\n\nTwo.\n')).toEqual([
      {kind: 'added', inlines: [{text: 'Two.', change: 'added'}]},
    ]);
    expect(diffTexts('# A\n\nOne.\n\nTwo.\n', '# A\n\nTwo.\n')).toEqual([
      {kind: 'removed', inlines: [{text: 'One.', change: 'removed'}]},
    ]);
  });

  it('keeps up with a text the size of the terms', () => {
    const text = Array.from(
      {length: 300},
      (_, i) => `Paragraph ${i} of the terms, about the length of one clause.`,
    ).join('\n\n');
    const started = Date.now();
    expect(
      diffTexts(text, text.replace('Paragraph 150', 'Clause 150')),
    ).toHaveLength(1);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});
