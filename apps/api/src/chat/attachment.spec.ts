import { parseAttachment } from './attachment.js';

describe('parseAttachment', () => {
  const valid = {
    url: 'https://cdn.example.test/file.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 1024,
    checksum: 'a'.repeat(64),
  };

  it('accepts complete https attachment metadata', () => {
    expect(parseAttachment(valid, 10_485_760)).toEqual(valid);
  });

  it('rejects incomplete or unsafe attachment metadata', () => {
    expect(() => parseAttachment({ url: valid.url }, 10_485_760)).toThrow(/requires url/);
    expect(() =>
      parseAttachment({ ...valid, url: 'http://cdn.example.test/file.jpg' }, 10_485_760),
    ).toThrow(/https/);
    expect(() =>
      parseAttachment({ ...valid, mimeType: 'application/x-msdownload' }, 10_485_760),
    ).toThrow(/mimeType/);
    expect(() => parseAttachment({ ...valid, checksum: 'not-a-hash' }, 10_485_760)).toThrow(
      /checksum/,
    );
  });
});
