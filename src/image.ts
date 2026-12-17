import sharp from 'sharp';

import { Base64Image, FrameDetails, TimelineFormat, TimelineOptions, YouTubeTimelineError } from './types.js';

interface LoadedSheet {
  buffer: Buffer;
  width: number;
  height: number;
}

async function fetchSheet(url: string, fetchFn: typeof fetch, signal?: AbortSignal): Promise<LoadedSheet> {
  let response: Response;
  try {
    response = await fetchFn(url, { signal });
  } catch (error) {
    throw new YouTubeTimelineError('FETCH_FAILED', `Failed to download storyboard sheet: ${url}`, {
      cause: error,
    });
  }

  if (!response.ok) {
    throw new YouTubeTimelineError('FETCH_FAILED', `Storyboard sheet returned HTTP ${response.status}: ${url}`);
  }

  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  try {
    const metadata = await sharp(buffer).metadata();
    return {
      buffer,
      width: metadata.width ?? 0,
      height: metadata.height ?? 0,
    };
  } catch (error) {
    throw new YouTubeTimelineError('IMAGE_PROCESSING_FAILED', `Invalid storyboard image at ${url}`, {
      cause: error,
    });
  }
}

/**
 * Downloads each unique storyboard sheet once, crops the requested frames,
 * and composites them horizontally into a single base64-encoded timeline image.
 */
export async function composeTimeline(
  frames: readonly FrameDetails[],
  options: TimelineOptions = {},
): Promise<Base64Image> {
  if (frames.length === 0) {
    throw new YouTubeTimelineError('INVALID_ARGUMENT', 'At least one frame is required to compose a timeline.');
  }

  const fetchFn = options.fetch ?? globalThis.fetch;
  const format: TimelineFormat = options.format ?? 'jpeg';
  const imageQuality = options.imageQuality ?? 80;
  const dataUri = options.dataUri ?? false;

  // Deduplicate sheet URLs so each sprite sheet is downloaded only once.
  const uniqueUrls = [...new Set(frames.map((frame) => frame.url))];
  const loadedSheets = await Promise.all(
    uniqueUrls.map(async (url) => [url, await fetchSheet(url, fetchFn, options.signal)] as const),
  );
  const sheetMap = new Map<string, LoadedSheet>(loadedSheets);

  // Extract each frame within the verified bounds of its sheet.
  const extractedFrames: Array<{ buffer: Buffer; width: number; height: number }> = [];

  for (const frame of frames) {
    const sheet = sheetMap.get(frame.url);
    if (!sheet) continue;

    // Guard against YouTube's occasional off-by-one thumbnailCount on partial final sheets.
    if (frame.x + frame.width > sheet.width || frame.y + frame.height > sheet.height) {
      continue;
    }

    try {
      const cropped = await sharp(sheet.buffer)
        .extract({
          left: frame.x,
          top: frame.y,
          width: frame.width,
          height: frame.height,
        })
        .toBuffer();

      extractedFrames.push({
        buffer: cropped,
        width: frame.width,
        height: frame.height,
      });
    } catch (error) {
      throw new YouTubeTimelineError(
        'IMAGE_PROCESSING_FAILED',
        `Failed to crop frame ${frame.frameIndex} at (${frame.x}, ${frame.y}).`,
        { cause: error },
      );
    }
  }

  if (extractedFrames.length === 0) {
    throw new YouTubeTimelineError(
      'IMAGE_PROCESSING_FAILED',
      'No storyboard frames could be extracted within the sheet bounds.',
    );
  }

  const totalWidth = extractedFrames.reduce((sum, item) => sum + item.width, 0);
  const height = Math.max(...extractedFrames.map((item) => item.height));

  let offsetX = 0;
  const composites = extractedFrames.map((item) => {
    const input = { input: item.buffer, left: offsetX, top: 0 };
    offsetX += item.width;
    return input;
  });

  try {
    let pipeline = sharp({
      create: {
        width: totalWidth,
        height,
        channels: 3,
        background: { r: 0, g: 0, b: 0 },
      },
    }).composite(composites);

    if (format === 'png') {
      pipeline = pipeline.png();
    } else if (format === 'webp') {
      pipeline = pipeline.webp({ quality: imageQuality });
    } else {
      pipeline = pipeline.jpeg({ quality: imageQuality });
    }

    const outputBuffer = await pipeline.toBuffer();
    const base64 = outputBuffer.toString('base64');

    return dataUri ? `data:image/${format};base64,${base64}` : base64;
  } catch (error) {
    throw new YouTubeTimelineError('IMAGE_PROCESSING_FAILED', 'Failed to compose final timeline image.', {
      cause: error,
    });
  }
}
