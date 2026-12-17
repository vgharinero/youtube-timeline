import { describe, expect, it } from 'vitest';

import { evenlyDistributedElements, getFramesDetails, selectStoryboardLevel } from '../storyboard.js';
import { StoryboardLevel, YouTubeTimelineError } from '../types.js';

const makeLevel = (overrides: Partial<StoryboardLevel>): StoryboardLevel => ({
  level: 0,
  templateUrl: 'https://i.ytimg.com/sb/vid/L0/M$M.jpg',
  thumbnailWidth: 160,
  thumbnailHeight: 90,
  thumbnailCount: 100,
  columns: 5,
  rows: 5,
  intervalMs: 2000,
  sheetCount: 4,
  ...overrides,
});

describe('evenlyDistributedElements', () => {
  it('returns empty array for zero or negative quantity or empty input', () => {
    expect(evenlyDistributedElements([0, 1, 2, 3], 0)).toEqual([]);
    expect(evenlyDistributedElements([0, 1, 2, 3], -3)).toEqual([]);
    expect(evenlyDistributedElements([], 5)).toEqual([]);
  });

  it('returns a shallow copy of all elements when quantity >= array length', () => {
    const input = [10, 20, 30];
    const result = evenlyDistributedElements(input, 5);
    expect(result).toEqual([10, 20, 30]);
    expect(result).not.toBe(input);
  });

  it('picks midpoint elements across evenly partitioned buckets', () => {
    const indices = Array.from({ length: 10 }, (_, i) => i);
    expect(evenlyDistributedElements(indices, 5)).toEqual([1, 3, 5, 7, 9]);
    expect(evenlyDistributedElements(indices, 2)).toEqual([2, 7]);
    expect(evenlyDistributedElements(indices, 1)).toEqual([5]);
  });
});

describe('selectStoryboardLevel', () => {
  const levels = [
    makeLevel({ level: 0, thumbnailWidth: 48, thumbnailHeight: 27 }),
    makeLevel({ level: 1, thumbnailWidth: 80, thumbnailHeight: 45 }),
    makeLevel({ level: 2, thumbnailWidth: 160, thumbnailHeight: 90 }),
    makeLevel({ level: 3, thumbnailWidth: 320, thumbnailHeight: 180 }),
  ];

  it('selects expected level for low, medium, high, and highest', () => {
    expect(selectStoryboardLevel(levels, 'low').level).toBe(0);
    expect(selectStoryboardLevel(levels, 'medium').level).toBe(1);
    expect(selectStoryboardLevel(levels, 'high').level).toBe(2);
    expect(selectStoryboardLevel(levels, 'highest').level).toBe(3);
  });

  it('falls back gracefully when a video exposes fewer levels than requested', () => {
    const shortVideoLevels = levels.slice(0, 2);
    expect(selectStoryboardLevel(shortVideoLevels, 'high').level).toBe(1);
    expect(selectStoryboardLevel(shortVideoLevels, 'highest').level).toBe(1);
  });

  it('throws STORYBOARD_UNAVAILABLE when levels array is empty', () => {
    expect(() => selectStoryboardLevel([], 'high')).toThrow(YouTubeTimelineError);
  });
});

describe('getFramesDetails', () => {
  it('computes accurate coordinates for 10x10 grids (e.g. low/medium quality)', () => {
    const level = makeLevel({
      templateUrl: 'https://i.ytimg.com/sb/vid/L1/M$M.jpg',
      thumbnailWidth: 80,
      thumbnailHeight: 45,
      thumbnailCount: 108,
      columns: 10,
      rows: 10,
      sheetCount: 2,
    });

    const frames = getFramesDetails(108, level);
    expect(frames).toHaveLength(108);

    // Frame 0: sheet 0, col 0, row 0
    expect(frames[0]).toEqual({
      url: 'https://i.ytimg.com/sb/vid/L1/M0.jpg',
      x: 0,
      y: 0,
      width: 80,
      height: 45,
      frameIndex: 0,
    });

    // Frame 12: sheet 0, col 2, row 1
    expect(frames[12]).toEqual({
      url: 'https://i.ytimg.com/sb/vid/L1/M0.jpg',
      x: 160,
      y: 45,
      width: 80,
      height: 45,
      frameIndex: 12,
    });

    // Frame 105: sheet 1, col 5, row 0
    expect(frames[105]).toEqual({
      url: 'https://i.ytimg.com/sb/vid/L1/M1.jpg',
      x: 400,
      y: 0,
      width: 80,
      height: 45,
      frameIndex: 105,
    });
  });

  it('computes row coordinates using columns (not rows) for rectangular grids', () => {
    const rectangularLevel = makeLevel({
      templateUrl: 'https://i.ytimg.com/sb/vid/L2/M$M.jpg',
      thumbnailWidth: 100,
      thumbnailHeight: 50,
      thumbnailCount: 8,
      columns: 4,
      rows: 2,
      sheetCount: 1,
    });

    const frames = getFramesDetails(8, rectangularLevel);

    // Index 3: col 3, row 0 -> (300, 0)
    expect(frames[3]).toMatchObject({ x: 300, y: 0 });
    // Index 4: col 0, row 1 -> (0, 50)
    expect(frames[4]).toMatchObject({ x: 0, y: 50 });
    // Index 7: col 3, row 1 -> (300, 50)
    expect(frames[7]).toMatchObject({ x: 300, y: 50 });
  });

  it('handles single-sheet default.jpg without $M placeholder', () => {
    const level0 = makeLevel({
      templateUrl: 'https://i.ytimg.com/sb/vid/L0/default.jpg?sigh=abc',
      thumbnailWidth: 48,
      thumbnailHeight: 27,
      thumbnailCount: 100,
      columns: 10,
      rows: 10,
      sheetCount: 1,
    });

    const frames = getFramesDetails(4, level0);
    expect(frames).toHaveLength(4);
    expect(frames.every((f) => f.url === 'https://i.ytimg.com/sb/vid/L0/default.jpg?sigh=abc')).toBe(true);
  });
});
