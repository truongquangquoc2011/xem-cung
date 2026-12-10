import { describe, expect, it } from 'vitest';
import { groupEpisodes } from './episodes';

describe('groupEpisodes', () => {
  it('separates Vietsub and Thuyết minh when server labels wrap the version name', () => {
    const groups = groupEpisodes([
      { name: 'Tập 1 (Vietsub) (Server 1)', url: 'https://example.com/sub.m3u8' },
      { name: 'Tập 1 (Thuyết minh) (Server 2)', url: 'https://example.com/dub.m3u8' },
    ]);

    expect(groups.map((group) => group.label)).toEqual(['Vietsub', 'Thuyết minh']);
    expect(groups.map((group) => group.episodes[0].ep.url)).toEqual([
      'https://example.com/sub.m3u8',
      'https://example.com/dub.m3u8',
    ]);
  });
});
