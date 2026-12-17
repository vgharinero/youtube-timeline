import { FrameDetails, StoryboardLevel, StoryboardQuality, YouTubeTimelineError } from './types.js';

const QUALITY_LEVEL_INDEX: Record<Exclude<StoryboardQuality, 'highest'>, number> = {
  low: 0,
  medium: 1,
  high: 2,
};

/**
 * Selects `quantity` evenly spaced items from `array`, sampling the midpoint of each interval.
 */
export function evenlyDistributedElements<T>(array: readonly T[], quantity: number): T[] {
  const count = Math.floor(quantity);
  if (count <= 0 || array.length === 0) return [];
  if (count >= array.length) return [...array];

  const interval = array.length / count;
  return Array.from({ length: count }, (_, i) => array[Math.floor(i * interval + interval / 2)]!);
}

/**
 * Selects the storyboard level corresponding to the requested quality tier,
 * falling back gracefully when a video exposes fewer storyboard levels.
 */
export function selectStoryboardLevel(levels: readonly StoryboardLevel[], quality: StoryboardQuality): StoryboardLevel {
  if (levels.length === 0) {
    throw new YouTubeTimelineError('STORYBOARD_UNAVAILABLE', 'No storyboard levels are available.');
  }

  if (quality === 'highest') {
    return levels[levels.length - 1]!;
  }

  const targetIndex = QUALITY_LEVEL_INDEX[quality];
  const clampedIndex = Math.min(targetIndex, levels.length - 1);
  return levels[clampedIndex]!;
}

/**
 * Computes the storyboard sheet URL and pixel crop coordinates for each selected frame.
 */
export function getFramesDetails(quantity: number, level: StoryboardLevel): FrameDetails[] {
  const framesPerSheet = level.columns * level.rows;
  const allIndices = Array.from({ length: level.thumbnailCount }, (_, i) => i);
  const selectedFrames = evenlyDistributedElements(allIndices, quantity);

  return selectedFrames.map((frameIndex) => {
    const storyboardIndex = Math.floor(frameIndex / framesPerSheet);
    const url = level.templateUrl.replace('$M', String(storyboardIndex));

    const thumbnailIndex = frameIndex - storyboardIndex * framesPerSheet;
    const x = (thumbnailIndex % level.columns) * level.thumbnailWidth;
    const y = Math.floor(thumbnailIndex / level.columns) * level.thumbnailHeight;

    return {
      url,
      x,
      y,
      width: level.thumbnailWidth,
      height: level.thumbnailHeight,
      frameIndex,
    };
  });
}
