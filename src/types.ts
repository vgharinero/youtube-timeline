export type Base64Image = string;

export type StoryboardQuality = 'low' | 'medium' | 'high' | 'highest';

export type TimelineFormat = 'jpeg' | 'png' | 'webp';

export type Timeline = Base64Image | undefined;

export interface StoryboardLevel {
  level: number;
  templateUrl: string;
  thumbnailWidth: number;
  thumbnailHeight: number;
  thumbnailCount: number;
  columns: number;
  rows: number;
  intervalMs: number;
  sheetCount: number;
}

export interface FrameDetails {
  url: string;
  x: number;
  y: number;
  width: number;
  height: number;
  frameIndex: number;
}

export interface TimelineOptions {
  /** Output image format. Defaults to `'jpeg'`. */
  format?: TimelineFormat;
  /** Compression quality (1 to 100) for lossy formats (`jpeg`, `webp`). Defaults to `80`. */
  imageQuality?: number;
  /** When `true`, prepends `data:image/<format>;base64,`. Defaults to `false`. */
  dataUri?: boolean;
  /** Optional AbortSignal to cancel underlying network requests. */
  signal?: AbortSignal;
  /** Custom fetch implementation (useful for proxies or testing). Defaults to global `fetch`. */
  fetch?: typeof fetch;
}

export type YouTubeTimelineErrorCode =
  | 'INVALID_URL'
  | 'INVALID_ARGUMENT'
  | 'FETCH_FAILED'
  | 'VIDEO_UNAVAILABLE'
  | 'STORYBOARD_UNAVAILABLE'
  | 'IMAGE_PROCESSING_FAILED';

export class YouTubeTimelineError extends Error {
  public readonly code: YouTubeTimelineErrorCode;

  constructor(code: YouTubeTimelineErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'YouTubeTimelineError';
    this.code = code;
  }
}
