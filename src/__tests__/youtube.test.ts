import { describe, expect, it, vi } from 'vitest';

import { YouTubeTimelineError } from '../types.js';
import { extractVideoId, fetchStoryboardSpec, parseStoryboardSpec } from '../youtube.js';

const SAMPLE_SPEC = [
  'https://i.ytimg.com/sb/dQw4w9WgXcQ/storyboard3_L$L/$N.jpg?sqp=-oaymwTEST',
  '48#27#100#10#10#0#default#rs$AOn4CL0',
  '80#45#108#10#10#2000#M$M#rs$AOn4CL1',
  '160#90#108#5#5#2000#M$M#rs$AOn4CL2',
  '320#180#108#3#3#2000#M$M#rs$AOn4CL3',
].join('|');

describe('extractVideoId', () => {
  it.each([
    ['standard watch URL', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    [
      'watch URL with extra query params',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s&list=PL123',
      'dQw4w9WgXcQ',
    ],
    ['mobile URL', 'https://m.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['music URL', 'https://music.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['short youtu.be URL', 'https://youtu.be/dQw4w9WgXcQ?t=10', 'dQw4w9WgXcQ'],
    ['shorts URL', 'https://www.youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['embed URL', 'https://www.youtube.com/embed/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['nocookie embed URL', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['live URL', 'https://www.youtube.com/live/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['URL without protocol', 'youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['raw 11-character video ID', 'dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['raw video ID with whitespace', '  dQw4w9WgXcQ  ', 'dQw4w9WgXcQ'],
  ])('extracts video ID from %s', (_, input, expected) => {
    expect(extractVideoId(input)).toBe(expected);
  });

  it.each([
    ['empty string', ''],
    ['non-YouTube host', 'https://vimeo.com/123456789'],
    ['YouTube URL without video ID', 'https://www.youtube.com/results?search_query=cats'],
    ['malformed video ID length', 'https://www.youtube.com/watch?v=short'],
    ['invalid URL syntax', 'not a valid url at all'],
  ])('throws INVALID_URL for %s', (_, input) => {
    expect(() => extractVideoId(input)).toThrow(YouTubeTimelineError);
    try {
      extractVideoId(input);
    } catch (error) {
      expect((error as YouTubeTimelineError).code).toBe('INVALID_URL');
    }
  });
});

describe('parseStoryboardSpec', () => {
  it('parses all levels with accurate grid dimensions, counts, and sigh params', () => {
    const levels = parseStoryboardSpec(SAMPLE_SPEC);

    expect(levels).toHaveLength(4);

    // Level 0 (default.jpg, 10x10 single sheet)
    expect(levels[0]).toEqual({
      level: 0,
      templateUrl: 'https://i.ytimg.com/sb/dQw4w9WgXcQ/storyboard3_L0/default.jpg?sqp=-oaymwTEST&sigh=rs%24AOn4CL0',
      thumbnailWidth: 48,
      thumbnailHeight: 27,
      thumbnailCount: 100,
      columns: 10,
      rows: 10,
      intervalMs: 0,
      sheetCount: 1,
    });

    // Level 1 (80x45, 10x10, 2 sheets)
    expect(levels[1]).toEqual({
      level: 1,
      templateUrl: 'https://i.ytimg.com/sb/dQw4w9WgXcQ/storyboard3_L1/M$M.jpg?sqp=-oaymwTEST&sigh=rs%24AOn4CL1',
      thumbnailWidth: 80,
      thumbnailHeight: 45,
      thumbnailCount: 108,
      columns: 10,
      rows: 10,
      intervalMs: 2000,
      sheetCount: 2,
    });

    // Level 2 (160x90, 5x5, 5 sheets)
    expect(levels[2]).toEqual({
      level: 2,
      templateUrl: 'https://i.ytimg.com/sb/dQw4w9WgXcQ/storyboard3_L2/M$M.jpg?sqp=-oaymwTEST&sigh=rs%24AOn4CL2',
      thumbnailWidth: 160,
      thumbnailHeight: 90,
      thumbnailCount: 108,
      columns: 5,
      rows: 5,
      intervalMs: 2000,
      sheetCount: 5,
    });

    // Level 3 (320x180, 3x3, 12 sheets)
    expect(levels[3]).toEqual({
      level: 3,
      templateUrl: 'https://i.ytimg.com/sb/dQw4w9WgXcQ/storyboard3_L3/M$M.jpg?sqp=-oaymwTEST&sigh=rs%24AOn4CL3',
      thumbnailWidth: 320,
      thumbnailHeight: 180,
      thumbnailCount: 108,
      columns: 3,
      rows: 3,
      intervalMs: 2000,
      sheetCount: 12,
    });
  });

  it('caps thumbnailCount to single-sheet capacity when template has no $M placeholder', () => {
    const spec = 'https://i.ytimg.com/sb/abc/L$L/$N.jpg|48#27#250#10#10#0#default#sig';
    const levels = parseStoryboardSpec(spec);

    expect(levels[0]?.thumbnailCount).toBe(100);
    expect(levels[0]?.sheetCount).toBe(1);
  });

  it('throws STORYBOARD_UNAVAILABLE for empty or malformed specs', () => {
    expect(() => parseStoryboardSpec('')).toThrow(YouTubeTimelineError);
    expect(() => parseStoryboardSpec('https://i.ytimg.com/sb/onlybase')).toThrow(YouTubeTimelineError);
    expect(() => parseStoryboardSpec('https://i.ytimg.com/sb/base|bad#tier')).toThrow(YouTubeTimelineError);
  });
});

describe('fetchStoryboardSpec', () => {
  it('extracts storyboard spec from watch page HTML', async () => {
    const html = `<script>var ytInitialPlayerResponse = {"storyboards":{"playerStoryboardSpecRenderer":{"spec":${JSON.stringify(SAMPLE_SPEC)}}}};</script>`;
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(new Response(html, { status: 200 }));

    const spec = await fetchStoryboardSpec('dQw4w9WgXcQ', { fetch: mockFetch });
    expect(spec).toBe(SAMPLE_SPEC);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('decodes unicode-escaped spec strings from watch page HTML', async () => {
    const escapedSpec = SAMPLE_SPEC.replace('&', '\\u0026');
    const html = `{"playerStoryboardSpecRenderer":{"spec":"${escapedSpec}"}}`;
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(new Response(html, { status: 200 }));

    const spec = await fetchStoryboardSpec('dQw4w9WgXcQ', { fetch: mockFetch });
    expect(spec).toBe(SAMPLE_SPEC);
  });

  it('throws VIDEO_UNAVAILABLE when watch page reports unavailable video', async () => {
    const html = `{"playabilityStatus":{"status":"ERROR","reason":"Video unavailable"}}`;
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(new Response(html, { status: 200 }));

    await expect(fetchStoryboardSpec('dQw4w9WgXcQ', { fetch: mockFetch })).rejects.toMatchObject({
      code: 'VIDEO_UNAVAILABLE',
      message: 'Video unavailable',
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('falls back to Innertube player API when watch page lacks storyboard metadata', async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('<html>consent page</html>', { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            playabilityStatus: { status: 'OK' },
            storyboards: { playerStoryboardSpecRenderer: { spec: SAMPLE_SPEC } },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const spec = await fetchStoryboardSpec('dQw4w9WgXcQ', { fetch: mockFetch });
    expect(spec).toBe(SAMPLE_SPEC);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockFetch.mock.calls[1]?.[0]).toContain('/youtubei/v1/player');
  });

  it('throws STORYBOARD_UNAVAILABLE when neither watch page nor Innertube has storyboards', async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('<html></html>', { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ playabilityStatus: { status: 'OK' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    await expect(fetchStoryboardSpec('dQw4w9WgXcQ', { fetch: mockFetch })).rejects.toMatchObject({
      code: 'STORYBOARD_UNAVAILABLE',
    });
  });

  it('throws FETCH_FAILED on HTTP error or network failure', async () => {
    const httpErrorFetch = vi.fn<typeof fetch>().mockResolvedValue(new Response('error', { status: 500 }));
    await expect(fetchStoryboardSpec('dQw4w9WgXcQ', { fetch: httpErrorFetch })).rejects.toMatchObject({
      code: 'FETCH_FAILED',
    });

    const networkErrorFetch = vi.fn<typeof fetch>().mockRejectedValue(new Error('ECONNRESET'));
    await expect(fetchStoryboardSpec('dQw4w9WgXcQ', { fetch: networkErrorFetch })).rejects.toMatchObject({
      code: 'FETCH_FAILED',
    });
  });
});
