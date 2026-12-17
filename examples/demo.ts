import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import sharp from 'sharp';

import { extractVideoId, getTimeline, StoryboardQuality } from '../src/index.js';

const DEFAULT_VIDEO = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const QUALITIES: StoryboardQuality[] = ['low', 'medium', 'high', 'highest'];

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const saveAssetIndex = args.indexOf('--save-asset');
  let saveAssetPath: string | undefined;

  if (saveAssetIndex !== -1) {
    saveAssetPath = args[saveAssetIndex + 1];
    args.splice(saveAssetIndex, 2);
  }

  const videoInput = args[0] ?? DEFAULT_VIDEO;
  const quantity = Number(args[1] ?? 6);
  const videoId = extractVideoId(videoInput);

  console.log(`Generating YouTube timelines for video "${videoId}" (${quantity} frames)...\n`);

  const results: Array<{
    quality: StoryboardQuality;
    dataUri: string;
    width: number;
    height: number;
    kb: string;
    elapsedMs: number;
  }> = [];

  for (const quality of QUALITIES) {
    const start = performance.now();
    const base64 = await getTimeline(videoInput, quality, quantity, { format: 'jpeg', imageQuality: 85 });
    const elapsedMs = Math.round(performance.now() - start);

    if (!base64) continue;

    const buffer = Buffer.from(base64, 'base64');
    const meta = await sharp(buffer).metadata();
    const kb = (buffer.byteLength / 1024).toFixed(1);

    console.log(`  [${quality.padEnd(7)}] ${meta.width}x${meta.height}px | ${kb.padStart(5)} KB | ${elapsedMs}ms`);

    results.push({
      quality,
      dataUri: `data:image/jpeg;base64,${base64}`,
      width: meta.width ?? 0,
      height: meta.height ?? 0,
      kb,
      elapsedMs,
    });

    if (saveAssetPath && quality === 'high') {
      const targetPath = resolve(saveAssetPath);
      await writeFile(targetPath, buffer);
      console.log(`\nSaved high-quality preview asset to ${targetPath}`);
    }
  }

  const cardsHtml = results
    .map(
      (item) => `
      <section class="card">
        <div class="meta">
          <span class="badge">${item.quality}</span>
          <span>${item.width} &times; ${item.height}px</span>
          <span>${item.kb} KB</span>
          <span>${item.elapsedMs}ms</span>
        </div>
        <div class="strip">
          <img src="${item.dataUri}" alt="${item.quality} timeline preview" />
        </div>
      </section>`,
    )
    .join('\n');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>youtube-timeline demo - ${escapeHtml(videoId)}</title>
  <style>
    :root { color-scheme: dark; }
    body {
      font-family: system-ui, -apple-system, sans-serif;
      background: #0f1117;
      color: #e6edf3;
      max-width: 1100px;
      margin: 2rem auto;
      padding: 0 1.25rem;
    }
    h1 { margin: 0 0 0.25rem; font-size: 1.6rem; }
    p.sub { color: #8b949e; margin: 0 0 1.75rem; }
    a { color: #58a6ff; }
    .card {
      background: #161b22;
      border: 1px solid #30363d;
      border-radius: 10px;
      padding: 1rem 1.25rem;
      margin-bottom: 1.25rem;
    }
    .meta {
      display: flex;
      gap: 1rem;
      align-items: center;
      font-size: 0.9rem;
      color: #8b949e;
      margin-bottom: 0.75rem;
    }
    .badge {
      background: #238636;
      color: #fff;
      font-weight: 600;
      text-transform: uppercase;
      font-size: 0.75rem;
      padding: 0.2rem 0.55rem;
      border-radius: 999px;
      letter-spacing: 0.04em;
    }
    .strip {
      overflow-x: auto;
      border-radius: 6px;
      background: #000;
      line-height: 0;
    }
    .strip img {
      max-width: 100%;
      height: auto;
      display: block;
    }
  </style>
</head>
<body>
  <h1>youtube-timeline demo</h1>
  <p class="sub">
    Video: <a href="https://www.youtube.com/watch?v=${escapeHtml(videoId)}" target="_blank" rel="noreferrer">${escapeHtml(videoId)}</a>
    &middot; ${quantity} evenly distributed frames
  </p>
  ${cardsHtml}
</body>
</html>
`;

  const outputPath = resolve('demo.html');
  await writeFile(outputPath, html, 'utf8');
  console.log(`\nWrote interactive preview to ${outputPath}`);
}

main().catch((error) => {
  console.error('Demo failed:', error);
  process.exit(1);
});
