const { parseFCFA, formatAmount, formatFCFA } = require('../src/utils/money');

describe('Montants FCFA', () => {
  test.each([
    ['70000', 70000],
    ['70 000', 70000],
    ['70 000', 70000],
    ['12500,4', 12500],
    ['12500.6', 12501],
    ['-2000', -2000],
  ])('parseFCFA(%j) = %d', (input, expected) => {
    expect(parseFCFA(input)).toBe(expected);
  });

  test.each([[''], ['abc'], [null], [undefined], ['12a']])('parseFCFA(%j) est invalide', (input) => {
    expect(parseFCFA(input)).toBeNull();
  });

  test('formatAmount groupe les milliers avec une espace', () => {
    expect(formatAmount(1260000)).toBe('1 260 000');
    expect(formatAmount(0)).toBe('0');
  });

  test('formatFCFA ajoute la devise', () => {
    expect(formatFCFA(70000)).toBe('70 000 FCFA');
  });
});
