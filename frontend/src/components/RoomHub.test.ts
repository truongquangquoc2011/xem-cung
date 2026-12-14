import { describe, expect, it } from 'vitest';
import { readRoomCode } from './RoomHub';

describe('Mã và link phòng', () => {
  it.each([' ab39XY ', 'https://example.test/room/ab39xy/?ref=abc', '/room/AB39XY#invite'])('nhận %s', (value) => {
    expect(readRoomCode(value)).toBe('AB39XY');
  });
  it.each(['', 'abc', 'https://example.test/movies/ab39xy', 'abcdefg'])('không nhận %s', (value) => {
    expect(readRoomCode(value)).toBe('');
  });
});
