import { StoryboardLevel, YouTubeTimelineError } from './types.js';

const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'youtu.be',
  'www.youtu.be',
]);

const BROWSER_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
  // Bypass EU consent wall when fetching the watch page directly.
  Cookie: 'CONSENT=PENDING+987; SOCS=CAESHAgBEhJnd3NfMjAyMzA4MTAtMF9SQzIaAmVuIAEaBgiAo_CmBg',
};

const INNERTUBE_CLIENT = {
  clientName: 'WEB',
  clientVersion: '2.20250101.00.00',
  hl: 'en',
  gl: 'US',
};

/**
 * Extracts and validates an 11-character YouTube video ID from a URL or raw ID.
 */
export function extractVideoId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new YouTubeTimelineError('INVALID_URL', 'YouTube URL or video ID must not be empty.');
  }

  if (VIDEO_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  let parsed: URL;
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    parsed = new URL(withProtocol);
  } catch {
    throw new YouTubeTimelineError('INVALID_URL', `Invalid YouTube URL: "${input}".`);
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(hostname)) {
    throw new YouTubeTimelineError('INVALID_URL', `Unsupported host "${parsed.hostname}" in URL: "${input}".`);
  }

  const segments = parsed.pathname.split('/').filter(Boolean);
  let candidate: string | null = null;

  if (hostname === 'youtu.be' || hostname === 'www.youtu.be') {
    candidate = segments[0] ?? null;
  } else if (parsed.searchParams.has('v')) {
    candidate = parsed.searchParams.get('v');
  } else if (
    segments.length >= 2 &&
    (segments[0] === 'shorts' || segments[0] === 'embed' || segments[0] === 'live' || segments[0] === 'v')
  ) {
    candidate = segments[1] ?? null;
  }

  if (!candidate || !VIDEO_ID_REGEX.test(candidate)) {
    throw new YouTubeTimelineError('INVALID_URL', `Could not extract a valid YouTube video ID from "${input}".`);
  }

  return candidate;
}

/**
 * Parses YouTube's `playerStoryboardSpecRenderer.spec` string into structured storyboard levels.
 */
export function parseStoryboardSpec(spec: string): StoryboardLevel[] {
  const parts = spec.split('|');
  const baseUrl = parts[0];

  if (!baseUrl || parts.length < 2) {
    throw new YouTubeTimelineError('STORYBOARD_UNAVAILABLE', 'Storyboard spec is malformed or empty.');
  }

  const levels: StoryboardLevel[] = [];

  for (let levelIndex = 0; levelIndex < parts.length - 1; levelIndex++) {
    const rawTier = parts[levelIndex + 1];
    if (!rawTier) continue;

    const fields = rawTier.split('#');
    if (fields.length < 8) continue;

    const thumbnailWidth = Number(fields[0]);
    const thumbnailHeight = Number(fields[1]);
    const thumbnailCount = Number(fields[2]);
    const columns = Number(fields[3]);
    const rows = Number(fields[4]);
    const intervalMs = Number(fields[5]);
    const name = fields[6] ?? '';
    const sigh = fields[7] ?? '';

    if (
      !Number.isFinite(thumbnailWidth) ||
      thumbnailWidth <= 0 ||
      !Number.isFinite(thumbnailHeight) ||
      thumbnailHeight <= 0 ||
      !Number.isFinite(thumbnailCount) ||
      thumbnailCount <= 0 ||
      !Number.isFinite(columns) ||
      columns <= 0 ||
      !Number.isFinite(rows) ||
      rows <= 0
    ) {
      continue;
    }

    const substituted = baseUrl.replace('$L', String(levelIndex)).replace('$N', name);
    let templateUrl: string;

    try {
      const parsedUrl = new URL(substituted);
      if (sigh) {
        parsedUrl.searchParams.set('sigh', sigh);
      }
      // Preserve literal $M placeholder if URL serialization ever percent-encoded it.
      templateUrl = parsedUrl.toString().replace(/%24M/g, '$M');
    } catch {
      continue;
    }

    const framesPerSheet = columns * rows;
    const hasSheetPlaceholder = templateUrl.includes('$M');
    const effectiveCount = hasSheetPlaceholder ? thumbnailCount : Math.min(thumbnailCount, framesPerSheet);
    const sheetCount = hasSheetPlaceholder ? Math.ceil(effectiveCount / framesPerSheet) : 1;

    levels.push({
      level: levelIndex,
      templateUrl,
      thumbnailWidth,
      thumbnailHeight,
      thumbnailCount: effectiveCount,
      columns,
      rows,
      intervalMs: Number.isFinite(intervalMs) ? intervalMs : 0,
      sheetCount,
    });
  }

  if (levels.length === 0) {
    throw new YouTubeTimelineError('STORYBOARD_UNAVAILABLE', 'No valid storyboard levels found in spec.');
  }

  return levels;
}

function extractSpecFromHtml(html: string): { spec?: string; playabilityError?: string } {
  const specMatch = html.match(/"playerStoryboardSpecRenderer"\s*:\s*\{\s*"spec"\s*:\s*"((?:\\.|[^"\\])*)"/);
  if (specMatch?.[1]) {
    try {
      const spec = JSON.parse(`"${specMatch[1]}"`) as string;
      return { spec };
    } catch {
      // Fall through to playability check / fallback strategy.
    }
  }

  const statusMatch = html.match(
    /"playabilityStatus"\s*:\s*\{\s*"status"\s*:\s*"([^"]+)"(?:[^}]*"reason"\s*:\s*"((?:\\.|[^"\\])*)")?/,
  );
  if (statusMatch?.[1] && statusMatch[1] !== 'OK') {
    let reason = `Video playability status: ${statusMatch[1]}`;
    if (statusMatch[2]) {
      try {
        reason = JSON.parse(`"${statusMatch[2]}"`) as string;
      } catch {
        reason = statusMatch[2];
      }
    }
    return { playabilityError: reason };
  }

  return {};
}

interface InnertubePlayerResponse {
  playabilityStatus?: {
    status?: string;
    reason?: string;
  };
  storyboards?: {
    playerStoryboardSpecRenderer?: {
      spec?: string;
    };
  };
}

/**
 * Fetches the raw `playerStoryboardSpecRenderer.spec` string for a given YouTube video ID.
 * Tries the watch page first and falls back to YouTube's Innertube player endpoint.
 */
export async function fetchStoryboardSpec(
  videoId: string,
  options?: { fetch?: typeof fetch; signal?: AbortSignal },
): Promise<string> {
  const fetchFn = options?.fetch ?? globalThis.fetch;
  const signal = options?.signal;

  // 1. Fetch watch page HTML (fastest, no client version drift).
  let watchResponse: Response;
  try {
    watchResponse = await fetchFn(`https://www.youtube.com/watch?v=${videoId}&hl=en`, {
      headers: BROWSER_HEADERS,
      signal,
    });
  } catch (error) {
    throw new YouTubeTimelineError('FETCH_FAILED', `Failed to fetch YouTube watch page for video "${videoId}".`, {
      cause: error,
    });
  }

  if (!watchResponse.ok) {
    throw new YouTubeTimelineError(
      'FETCH_FAILED',
      `YouTube watch page returned HTTP ${watchResponse.status} for video "${videoId}".`,
    );
  }

  const html = await watchResponse.text();
  const fromHtml = extractSpecFromHtml(html);

  if (fromHtml.spec) {
    return fromHtml.spec;
  }

  if (fromHtml.playabilityError) {
    throw new YouTubeTimelineError('VIDEO_UNAVAILABLE', fromHtml.playabilityError);
  }

  // 2. Fallback to Innertube player endpoint (handles consent walls or markup changes).
  let apiResponse: Response;
  try {
    apiResponse = await fetchFn('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': BROWSER_HEADERS['User-Agent']!,
        'Accept-Language': BROWSER_HEADERS['Accept-Language']!,
      },
      body: JSON.stringify({
        context: { client: INNERTUBE_CLIENT },
        videoId,
      }),
      signal,
    });
  } catch (error) {
    throw new YouTubeTimelineError('FETCH_FAILED', `Failed to query YouTube player API for video "${videoId}".`, {
      cause: error,
    });
  }

  if (!apiResponse.ok) {
    throw new YouTubeTimelineError(
      'STORYBOARD_UNAVAILABLE',
      `No storyboard found on watch page and player API returned HTTP ${apiResponse.status} for video "${videoId}".`,
    );
  }

  const data = (await apiResponse.json()) as InnertubePlayerResponse;
  const spec = data.storyboards?.playerStoryboardSpecRenderer?.spec;
  if (spec) {
    return spec;
  }

  const status = data.playabilityStatus?.status;
  if (status && status !== 'OK') {
    throw new YouTubeTimelineError(
      'VIDEO_UNAVAILABLE',
      data.playabilityStatus?.reason ?? `Video is unavailable (status: ${status}).`,
    );
  }

  throw new YouTubeTimelineError('STORYBOARD_UNAVAILABLE', `Video "${videoId}" does not provide storyboards.`);
}
