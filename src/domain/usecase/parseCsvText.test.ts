import { describe, expect, it } from 'vitest';
import { parseCsvText } from './parseCsvText';

describe('parseCsvText', () => {
  it.each([
    {
      name: 'splits comma separated rows with LF line endings',
      text: 'a,b\n1,2\n',
      expected: [
        ['a', 'b'],
        ['1', '2'],
      ],
    },
    {
      name: 'accepts CRLF line endings and a leading byte order mark',
      text: '\uFEFFa,b\r\n1,2',
      expected: [
        ['a', 'b'],
        ['1', '2'],
      ],
    },
    {
      name: 'keeps commas and doubled quotes inside quoted fields',
      text: '"x, ""y""",z\n',
      expected: [['x, "y"', 'z']],
    },
    {
      name: 'keeps blank rows so that line numbers stay stable',
      text: 'a\n\nb\n',
      expected: [['a'], [''], ['b']],
    },
    {
      name: 'returns no rows for an empty text',
      text: '',
      expected: [],
    },
  ])('$name', ({ text, expected }) => {
    expect(parseCsvText(text)).toEqual(expected);
  });
});
