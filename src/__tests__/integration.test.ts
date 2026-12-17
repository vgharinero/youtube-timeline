import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import getTimeline, { StoryboardQuality } from '../index.js';

const runLive = Boolean(process.env.RUN_LIVE_TESTS);

describe.skipIf(!runLive)('Live YouTube integration', () => {
  const VIDEO_URL = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

  it.each<[StoryboardQuality, number]>([
    ['low', 4],
    ['medium', 5],
    ['high', 5],
    ['highest', 4],
  ])(
    'generates a valid JPEG timeline for quality="%s" (%d frames)',
    async (quality, quantity) => {
      const base64 = await getTimeline(VIDEO_URL, quality, quantity);

      expect(base64).toBeDefined();
      const buffer = Buffer.from(base64!, 'base64');
      const meta = await sharp(buffer).metadata();

      expect(meta.format).toBe('jpeg');
      expect(meta.width).toBeGreaterThan(0);
      expect(meta.height).toBeGreaterThan(0);
      // Horizontal strip should be significantly wider than a single frame.
      expect(meta.width!).toBeGreaterThan(meta.height! * quantity);
    },
    30_000,
  );
});
