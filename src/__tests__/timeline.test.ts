import sharp, { type OverlayOptions } from 'sharp';
import { describe, expect, it, vi } from 'vitest';

import youtubeTimeline, { getTimeline, YouTubeTimelineError } from '../index.js';

/**
 * Generates a synthetic sprite sheet where each cell (row, col) is filled with
 * a distinct solid RGB color so tests can verify exact frame extraction and order.
 */
async function createColorGridSheet(
  columns: number,
  rows: number,
  cellWidth: number,
  cellHeight: number,
  colorForCell: (index: number) => { r: number; g: number; b: number },
): Promise<Buffer> {
  const composites: OverlayOptions[] = [];

  for (let i = 0; i < columns * rows; i++) {
    const col = i % columns;
    const row = Math.floor(i / columns);
    const tile = await sharp({
      create: {
        width: cellWidth,
        height: cellHeight,
        channels: 3,
        background: colorForCell(i),
      },
    })
      .png()
      .toBuffer();

    composites.push({
      input: tile,
      left: col * cellWidth,
      top: row * cellHeight,
    });
  }

  return sharp({
    create: {
      width: columns * cellWidth,
      height: rows * cellHeight,
      channels: 3,
      background: { r: 0, g: 0, b: 0 },
    },
  })
    .composite(composites)
    .png()
    .toBuffer();
}

async function sampleCenterPixel(imageBuffer: Buffer, x: number, y: number): Promise<[number, number, number]> {
  const { data } = await sharp(imageBuffer)
    .extract({ left: x, top: y, width: 1, height: 1 })
    .raw()
    .toBuffer({ resolveWithObject: true });

  return [data[0]!, data[1]!, data[2]!];
}

describe('getTimeline (end-to-end with mocked HTTP)', () => {
  it('exports the same function as default and named export', () => {
    expect(youtubeTimeline).toBe(getTimeline);
  });

  it('returns undefined when quantity is <= 0', async () => {
    expect(await getTimeline('https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'high', 0)).toBeUndefined();
    expect(await getTimeline('https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'high', -5)).toBeUndefined();
  });

  it('validates invalid arguments before making network calls', async () => {
    const mockFetch = vi.fn<typeof fetch>();

    await expect(getTimeline('dQw4w9WgXcQ', 'high', Number.NaN, { fetch: mockFetch })).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
    });
    await expect(
      getTimeline('dQw4w9WgXcQ', 'high', Number.POSITIVE_INFINITY, { fetch: mockFetch }),
    ).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
    });
    await expect(
      // @ts-expect-error testing invalid runtime quality
      getTimeline('dQw4w9WgXcQ', 'ultra', 5, { fetch: mockFetch }),
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await expect(getTimeline('dQw4w9WgXcQ', 'high', 5, { imageQuality: 150, fetch: mockFetch })).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
    });
    await expect(getTimeline('https://example.com/nope', 'high', 5, { fetch: mockFetch })).rejects.toMatchObject({
      code: 'INVALID_URL',
    });

    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('crops the exact frames across multiple sheets, deduplicates sheet downloads, and stitches horizontally', async () => {
    const cellW = 40;
    const cellH = 20;
    // Rectangular 3x2 grid (6 frames per sheet), 2 sheets = 12 frames total.
    const sheet0 = await createColorGridSheet(3, 2, cellW, cellH, (i) => ({
      r: (i + 1) * 30,
      g: 10,
      b: 20,
    }));
    const sheet1 = await createColorGridSheet(3, 2, cellW, cellH, (i) => ({
      r: 20,
      g: (i + 1) * 30,
      b: 200,
    }));

    const spec = [
      'https://i.ytimg.com/sb/dQw4w9WgXcQ/storyboard3_L$L/$N.jpg?sqp=test',
      `40#20#12#3#2#1000#M$M#rs$sig0`,
    ].join('|');
    const watchHtml = `{"playerStoryboardSpecRenderer":{"spec":${JSON.stringify(spec)}}}`;

    const sheetFetches: string[] = [];
    const mockFetch = vi.fn<typeof fetch>(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('youtube.com/watch')) {
        return new Response(watchHtml, { status: 200 });
      }
      sheetFetches.push(url);
      if (url.includes('/M0.jpg')) {
        return new Response(new Uint8Array(sheet0), { status: 200 });
      }
      if (url.includes('/M1.jpg')) {
        return new Response(new Uint8Array(sheet1), { status: 200 });
      }
      return new Response('Not found', { status: 404 });
    });

    // Request 4 frames from 12 -> evenlyDistributedElements picks indices [1, 4, 7, 10]
    // Index 1 -> sheet 0, cell 1 -> RGB(60, 10, 20)
    // Index 4 -> sheet 0, cell 4 -> RGB(150, 10, 20)
    // Index 7 -> sheet 1, cell 1 -> RGB(20, 60, 200)
    // Index 10 -> sheet 1, cell 4 -> RGB(20, 150, 200)
    const base64 = await getTimeline('dQw4w9WgXcQ', 'high', 4, {
      format: 'png',
      fetch: mockFetch,
    });

    expect(base64).toBeDefined();

    // Only 2 sheet downloads for 4 frames across 2 sheets (deduplicated!).
    expect(sheetFetches).toHaveLength(2);

    const outputBuffer = Buffer.from(base64!, 'base64');
    const meta = await sharp(outputBuffer).metadata();
    expect(meta.format).toBe('png');
    expect(meta.width).toBe(cellW * 4);
    expect(meta.height).toBe(cellH);

    // Verify exact pixel colors of each stitched slot!
    expect(await sampleCenterPixel(outputBuffer, cellW * 0 + 20, 10)).toEqual([60, 10, 20]);
    expect(await sampleCenterPixel(outputBuffer, cellW * 1 + 20, 10)).toEqual([150, 10, 20]);
    expect(await sampleCenterPixel(outputBuffer, cellW * 2 + 20, 10)).toEqual([20, 60, 200]);
    expect(await sampleCenterPixel(outputBuffer, cellW * 3 + 20, 10)).toEqual([20, 150, 200]);
  });

  it('supports dataUri, jpeg, and webp output formats and single-frame timelines', async () => {
    const sheet = await createColorGridSheet(2, 2, 32, 18, () => ({ r: 100, g: 150, b: 200 }));
    const spec = 'https://i.ytimg.com/sb/dQw4w9WgXcQ/L$L/$N.jpg|32#18#4#2#2#1000#default#sig';
    const watchHtml = `{"playerStoryboardSpecRenderer":{"spec":${JSON.stringify(spec)}}}`;

    const mockFetch = vi.fn<typeof fetch>(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('youtube.com/watch')) {
        return new Response(watchHtml, { status: 200 });
      }
      return new Response(new Uint8Array(sheet), { status: 200 });
    });

    const dataUri = await getTimeline('dQw4w9WgXcQ', 'low', 1, {
      format: 'webp',
      imageQuality: 90,
      dataUri: true,
      fetch: mockFetch,
    });

    expect(dataUri).toMatch(/^data:image\/webp;base64,/);
    const webpBuf = Buffer.from(dataUri!.replace(/^data:image\/webp;base64,/, ''), 'base64');
    const meta = await sharp(webpBuf).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(32);
    expect(meta.height).toBe(18);
  });

  it('gracefully skips frames that exceed a partial final sheet height', async () => {
    // Spec claims 4 frames in 2x2 grid, but actual sheet image only has 1 row (2x1).
    const partialSheet = await createColorGridSheet(2, 1, 40, 20, () => ({ r: 255, g: 0, b: 0 }));
    const spec = 'https://i.ytimg.com/sb/dQw4w9WgXcQ/L$L/$N.jpg|40#20#4#2#2#1000#M$M#sig';
    const watchHtml = `{"playerStoryboardSpecRenderer":{"spec":${JSON.stringify(spec)}}}`;

    const mockFetch = vi.fn<typeof fetch>(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('youtube.com/watch')) {
        return new Response(watchHtml, { status: 200 });
      }
      return new Response(new Uint8Array(partialSheet), { status: 200 });
    });

    const base64 = await getTimeline('dQw4w9WgXcQ', 'low', 4, { format: 'jpeg', fetch: mockFetch });
    const meta = await sharp(Buffer.from(base64!, 'base64')).metadata();
    // Only the 2 in-bounds frames from row 0 are stitched instead of crashing sharp.extract().
    expect(meta.format).toBe('jpeg');
    expect(meta.width).toBe(80);
    expect(meta.height).toBe(20);
  });

  it('throws FETCH_FAILED when a storyboard sheet returns non-2xx HTTP status', async () => {
    const spec = 'https://i.ytimg.com/sb/dQw4w9WgXcQ/L$L/$N.jpg|40#20#4#2#2#1000#M$M#sig';
    const watchHtml = `{"playerStoryboardSpecRenderer":{"spec":${JSON.stringify(spec)}}}`;

    const mockFetch = vi.fn<typeof fetch>(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('youtube.com/watch')) {
        return new Response(watchHtml, { status: 200 });
      }
      return new Response('Forbidden', { status: 403 });
    });

    await expect(getTimeline('dQw4w9WgXcQ', 'low', 2, { fetch: mockFetch })).rejects.toBeInstanceOf(
      YouTubeTimelineError,
    );
    await expect(getTimeline('dQw4w9WgXcQ', 'low', 2, { fetch: mockFetch })).rejects.toMatchObject({
      code: 'FETCH_FAILED',
    });
  });

  it('rejects invalid format and corrupted storyboard image buffers', async () => {
    const mockFetch = vi.fn<typeof fetch>();
    await expect(
      // @ts-expect-error testing invalid runtime format
      getTimeline('dQw4w9WgXcQ', 'high', 2, { format: 'gif', fetch: mockFetch }),
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });

    const spec = 'https://i.ytimg.com/sb/dQw4w9WgXcQ/L$L/$N.jpg|40#20#4#2#2#1000#M$M#sig';
    const watchHtml = `{"playerStoryboardSpecRenderer":{"spec":${JSON.stringify(spec)}}}`;
    const badImageFetch = vi.fn<typeof fetch>(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('youtube.com/watch')) {
        return new Response(watchHtml, { status: 200 });
      }
      return new Response('not-an-image', { status: 200 });
    });

    await expect(getTimeline('dQw4w9WgXcQ', 'low', 2, { fetch: badImageFetch })).rejects.toMatchObject({
      code: 'IMAGE_PROCESSING_FAILED',
    });
  });
});
