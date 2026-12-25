import {LanguageCode} from '../../models/language.enum';
import {ApiContractError} from '../../shared/runtime-validation';
import {BookImportMetadataStatus, BookImportStatus, parseBookImport, importCoverUrl} from './book-import.model';

describe('book import API runtime validation', () => {
  const pending = {
    id: '01989f47-4c2a-7a10-9e5b-751983624a25',
    title: 'pride and prejudice',
    author: '',
    description: '',
    language: null,
    publicationYear: null,
    status: 'QUEUED',
    metadataStatus: 'PENDING',
    metadataProvenance: {},
    progress: 0,
    wordCount: 0,
    error: '',
  };

  it('accepts an import whose details have not been detected yet', () => {
    const bookImport = parseBookImport(pending);

    expect(bookImport.language).toBeNull();
    expect(bookImport.status).toBe(BookImportStatus.QUEUED);
    expect(bookImport.metadataStatus).toBe(BookImportMetadataStatus.PENDING);
    expect(bookImport.metadataProvenance).toEqual({});
  });

  it('reads how far the owner has read and the counted words, both absent at first', () => {
    expect(parseBookImport(pending).readingPercentage).toBe(0);
    expect(parseBookImport({...pending, vocabulary: null}).vocabulary).toBeUndefined();
    const vocabulary = {words: 1200, names: 9, headwords: 400, sentenceWords: null, wordsFor95: 3100, wordsFor98: null, coverage: []};
    const read = parseBookImport({...pending, readingPercentage: 40, vocabulary});
    expect(read.readingPercentage).toBe(40);
    expect(read.vocabulary?.wordsFor95).toBe(3100);
  });

  it('keeps who supplied each detail', () => {
    const bookImport = parseBookImport({
      ...pending,
      title: 'Pride and Prejudice',
      author: 'Jane Austen',
      language: 'EN',
      publicationYear: 1813,
      metadataStatus: 'PROPOSED',
      metadataProvenance: {title: 'source', author: 'ai', language: 'user', publication_year: 'ai'},
    });

    expect(bookImport.language).toBe(LanguageCode.EN);
    expect(bookImport.metadataProvenance).toEqual({title: 'source', author: 'ai', language: 'user', publication_year: 'ai'});
  });

  it('asks for an upload\'s own cover only when the file carries one', () => {
    expect(importCoverUrl(parseBookImport(pending))).toBeNull();
    const withCover = parseBookImport({...pending, hasCover: true});
    expect(importCoverUrl(withCover)).toMatch(new RegExp(`/book-imports/${withCover.id}/cover$`));
  });

  it('rejects an unknown provenance', () => {
    expect(() => parseBookImport({...pending, metadataProvenance: {title: 'guess'}})).toThrowError(ApiContractError);
  });
});
