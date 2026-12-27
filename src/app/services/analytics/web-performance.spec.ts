import {entryPage, networkTimings} from './web-performance';

describe('Web performance reports', () => {
  it('uses fixed categories even when paths contain user content', () => {
    expect(entryPage('/')).toBe('landing');
    expect(entryPage('/discover/en/private')).toBe('discover');
    expect(entryPage('/books/private-title/123')).toBe('books');
    expect(entryPage('/read/@someone/private')).toBe('books');
    expect(entryPage('/dictionary/en/private')).toBe('other');
    expect(entryPage('/users/someone')).toBe('other');
  });

  it('separates DNS, connection, TLS and request time', () => {
    expect(networkTimings({
      domainLookupStart: 5, domainLookupEnd: 20.2, connectStart: 20.2, connectEnd: 80,
      secureConnectionStart: 41, requestStart: 81, responseStart: 246,
    } as PerformanceNavigationTiming)).toEqual({dns: 15, connect: 60, tls: 39, wait: 165});
  });

  it('keeps zero-cost connection reuse and never subtracts a missing TLS start', () => {
    expect(networkTimings({
      domainLookupStart: 25, domainLookupEnd: 25, connectStart: 25, connectEnd: 25,
      secureConnectionStart: 0, requestStart: 25, responseStart: 24,
    } as PerformanceNavigationTiming)).toEqual({dns: 0, connect: 0, tls: 0, wait: 0});
  });
});
