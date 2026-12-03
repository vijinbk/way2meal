import { parseCsv } from './parse-csv';

describe('parseCsv', () => {
  it('handles quotes, embedded commas/newlines, CRLF and a BOM', () => {
    const text =
      '\uFEFFname,address\r\n"Asha, K","12 MG Road\nNear ""Big"" Bazaar"\r\n\r\nRavi,Edappally\n';
    expect(parseCsv(text)).toEqual([
      ['name', 'address'],
      ['Asha, K', '12 MG Road\nNear "Big" Bazaar'],
      ['Ravi', 'Edappally'],
    ]);
  });

  it('keeps empty cells and rejects unclosed quotes', () => {
    expect(parseCsv('a,,c')).toEqual([['a', '', 'c']]);
    expect(() => parseCsv('"oops')).toThrow(/Unclosed quote/);
  });
});
