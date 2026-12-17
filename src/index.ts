import { composeTimeline } from './image.js';
import { evenlyDistributedElements, getFramesDetails, selectStoryboardLevel } from './storyboard.js';
import {
  Base64Image,
  FrameDetails,
  StoryboardLevel,
  StoryboardQuality,
  Timeline,
  TimelineFormat,
  TimelineOptions,
  YouTubeTimelineError,
  YouTubeTimelineErrorCode,
} from './types.js';
import { extractVideoId, fetchStoryboardSpec, parseStoryboardSpec } from './youtube.js';

const VALID_QUALITIES = new Set<StoryboardQuality>(['low', 'medium', 'high', 'highest']);
const VALID_FORMATS = new Set<TimelineFormat>(['jpeg', 'png', 'webp']);

/**
 * Generates a horizontal timeline preview image composed of evenly distributed
 * storyboard frames from a YouTube video.
 *
 * @param url - A YouTube video URL (watch, youtu.be, shorts, embed, live) or 11-character video ID.
 * @param quality - Desired storyboard resolution tier (`'low'`, `'medium'`, `'high'`, or `'highest'`). Defaults to `'high'`.
 * @param quantity - Number of evenly spaced frames to include in the timeline. Defaults to `5`. Returns `undefined` when `<= 0`.
 * @param options - Optional output format, compression quality, data URI prefix, AbortSignal, or custom `fetch`.
 * @returns A base64-encoded image string (or data URI when `options.dataUri` is `true`), or `undefined` if `quantity <= 0`.
 */
export async function getTimeline(
  url: string,
  quality: StoryboardQuality = 'high',
  quantity = 5,
  options: TimelineOptions = {},
): Promise<Timeline> {
  if (typeof quantity !== 'number' || Number.isNaN(quantity) || !Number.isFinite(quantity)) {
    throw new YouTubeTimelineError('INVALID_ARGUMENT', `Quantity must be a finite number, received: ${quantity}.`);
  }

  const frameCount = Math.floor(quantity);
  if (frameCount <= 0) {
    return undefined;
  }

  if (!VALID_QUALITIES.has(quality)) {
    throw new YouTubeTimelineError(
      'INVALID_ARGUMENT',
      `Invalid quality "${String(quality)}". Expected one of: low, medium, high, highest.`,
    );
  }

  if (options.format !== undefined && !VALID_FORMATS.has(options.format)) {
    throw new YouTubeTimelineError(
      'INVALID_ARGUMENT',
      `Invalid format "${String(options.format)}". Expected one of: jpeg, png, webp.`,
    );
  }

  if (
    options.imageQuality !== undefined &&
    (typeof options.imageQuality !== 'number' ||
      !Number.isFinite(options.imageQuality) ||
      options.imageQuality < 1 ||
      options.imageQuality > 100)
  ) {
    throw new YouTubeTimelineError(
      'INVALID_ARGUMENT',
      `imageQuality must be a number between 1 and 100, received: ${String(options.imageQuality)}.`,
    );
  }

  const videoId = extractVideoId(url);
  const spec = await fetchStoryboardSpec(videoId, {
    fetch: options.fetch,
    signal: options.signal,
  });
  const levels = parseStoryboardSpec(spec);
  const selectedLevel = selectStoryboardLevel(levels, quality);
  const frames = getFramesDetails(frameCount, selectedLevel);

  return composeTimeline(frames, options);
}

export default getTimeline;

export {
  composeTimeline,
  evenlyDistributedElements,
  extractVideoId,
  fetchStoryboardSpec,
  getFramesDetails,
  parseStoryboardSpec,
  selectStoryboardLevel,
  YouTubeTimelineError,
};

export type {
  Base64Image,
  FrameDetails,
  StoryboardLevel,
  StoryboardQuality,
  Timeline,
  TimelineFormat,
  TimelineOptions,
  YouTubeTimelineErrorCode,
};
