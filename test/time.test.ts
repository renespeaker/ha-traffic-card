import { isStale, withCacheBuster } from '../src/time';

describe('withCacheBuster', () => {
  it('hängt den Zeitwert an eine Adresse ohne Parameter', () => {
    expect(withCacheBuster('https://example.org/a.jpg', 1000)).toBe('https://example.org/a.jpg?t=1000');
  });
  it('hängt den Zeitwert an vorhandene Parameter an', () => {
    expect(withCacheBuster('https://example.org/a.jpg?x=1', 1000)).toBe('https://example.org/a.jpg?x=1&t=1000');
  });
});

describe('isStale', () => {
  it('gilt nicht als veraltet, solange noch nie geladen wurde', () => {
    expect(isStale(null, 60, 0)).toBe(false);
  });
  it('gilt beim genau doppelten Takt noch als frisch', () => {
    expect(isStale(0, 60, 120_000)).toBe(false);
  });
  it('gilt als veraltet, sobald das Doppelte des Takts überschritten ist', () => {
    expect(isStale(0, 60, 120_001)).toBe(true);
  });
  it('gilt ohne Takt nie als veraltet', () => {
    expect(isStale(0, undefined, 9e9)).toBe(false);
  });
});
