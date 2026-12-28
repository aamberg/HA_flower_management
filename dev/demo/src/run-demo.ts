import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { EVERGREEN_CHAPTERS } from "./chapters/index.ts";
import { MILESTONE_CHAPTERS } from "./chapters/milestones/index.ts";
import { buildFinalMp4, buildReadmePreviews, type ClipInput } from "./helpers/ffmpeg.ts";
import { createChapterContext, installDemoOverlay } from "./helpers/overlay.ts";
import { startFrontendDevServer, type DevServerHandle } from "./helpers/server.ts";
import type { DemoChapter, DemoLang } from "./types.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEMO_ROOT = path.resolve(__dirname, "..");
const OUTPUT_DIR = path.join(DEMO_ROOT, "output");
const VIEWPORT = { width: 1920, height: 1080 };

interface CliOptions {
  lang: DemoLang;
  chapterId?: string;
  milestoneId?: string;
  headless: boolean;
  skipPreview: boolean;
  url?: string;
}

function parseArgs(argv: string[]): CliOptions {
  const opts: CliOptions = {
    lang: "en",
    headless: false,
    skipPreview: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--lang" && argv[i + 1]) {
      const val = argv[++i].toLowerCase();
      if (val !== "en" && val !== "de") {
        throw new Error(`Unsupported --lang "${val}". Use "en" or "de".`);
      }
      opts.lang = val;
    } else if (arg === "--chapter" && argv[i + 1]) {
      opts.chapterId = argv[++i];
    } else if (arg === "--milestone" && argv[i + 1]) {
      opts.milestoneId = argv[++i];
    } else if (arg === "--headless") {
      opts.headless = true;
    } else if (arg === "--no-preview") {
      opts.skipPreview = true;
    } else if (arg === "--url" && argv[i + 1]) {
      opts.url = argv[++i];
    }
  }
  return opts;
}

function selectChapters(opts: CliOptions): { chapters: DemoChapter[]; outputBaseName: string } {
  if (opts.milestoneId) {
    const chapter = MILESTONE_CHAPTERS[opts.milestoneId];
    if (!chapter) {
      const available = Object.keys(MILESTONE_CHAPTERS);
      throw new Error(
        `Milestone chapter "${opts.milestoneId}" not found. Available: ${
          available.length > 0 ? available.join(", ") : "(none yet)"
        }`,
      );
    }
    return { chapters: [chapter], outputBaseName: `milestone-${opts.milestoneId}-${opts.lang}` };
  }

  if (opts.chapterId) {
    const chapter = EVERGREEN_CHAPTERS.find((c) => c.id === opts.chapterId);
    if (!chapter) {
      throw new Error(
        `Chapter "${opts.chapterId}" not found. Available: ${EVERGREEN_CHAPTERS.map((c) => c.id).join(", ")}`,
      );
    }
    return { chapters: [chapter], outputBaseName: `chapter-${chapter.id}-${opts.lang}` };
  }

  return {
    chapters: EVERGREEN_CHAPTERS,
    outputBaseName: `ha-flower-management-demo-${opts.lang}`,
  };
}

async function recordChapter(
  chapter: DemoChapter,
  baseUrl: string,
  lang: DemoLang,
  rawDir: string,
  headless: boolean,
): Promise<ClipInput> {
  const browser = await chromium.launch({
    headless,
    args: [
      `--window-size=${VIEWPORT.width},${VIEWPORT.height}`,
      "--use-gl=angle",
      "--enable-webgl",
      "--ignore-gpu-blocklist",
    ],
  });

  let videoPath: string | null = null;
  try {
    const context = await browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: 1,
      recordVideo: {
        dir: rawDir,
        size: VIEWPORT,
      },
    });
    const page = await context.newPage();
    await installDemoOverlay(page);

    await page.goto(baseUrl, { waitUntil: "networkidle" });
    await page.locator(".fm-topbar").waitFor({ state: "visible", timeout: 15_000 });

    const ctx = createChapterContext(page, lang);
    await ctx.ensureLang(lang);
    await ctx.ensureTheme("light");

    console.log(`  ▶ Recording chapter: ${chapter.id} (${lang.toUpperCase()})`);
    await chapter.run(ctx);

    const video = page.video();
    await context.close();
    if (video) {
      videoPath = await video.path();
    }
  } finally {
    await browser.close();
  }

  if (!videoPath || !fs.existsSync(videoPath)) {
    throw new Error(`Playwright did not produce a video for chapter "${chapter.id}"`);
  }

  return {
    filePath: videoPath,
    trimStartSec: chapter.trimStartSec ?? 0.9,
  };
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  const { chapters, outputBaseName } = selectChapters(opts);

  const runWorkDir = path.join(OUTPUT_DIR, "work", outputBaseName);
  const rawDir = path.join(runWorkDir, "raw");
  fs.rmSync(runWorkDir, { recursive: true, force: true });
  fs.mkdirSync(rawDir, { recursive: true });

  let server: DevServerHandle | null = null;
  const targetUrl = opts.url ?? "http://127.0.0.1:5179/";

  try {
    if (!opts.url) {
      console.log("Starting standalone Vite mock server (frontend)...");
      server = await startFrontendDevServer(5179);
      console.log(`Vite ready at ${server.url}`);
    }

    const clips: ClipInput[] = [];
    for (const chapter of chapters) {
      const clip = await recordChapter(chapter, targetUrl, opts.lang, rawDir, opts.headless);
      clips.push(clip);
    }

    const finalMp4 = path.join(OUTPUT_DIR, `${outputBaseName}.mp4`);
    console.log(`Stitching ${clips.length} chapter(s) via ffmpeg → ${finalMp4}`);
    buildFinalMp4(clips, finalMp4, path.join(runWorkDir, "norm"));

    const isFullShowcase = !opts.chapterId && !opts.milestoneId;
    if (!opts.skipPreview && isFullShowcase) {
      const previewWebp = path.join(OUTPUT_DIR, `readme-preview-${opts.lang}.webp`);
      const previewGif = path.join(OUTPUT_DIR, `readme-preview-${opts.lang}.gif`);
      console.log("Generating compact README previews (WebP + GIF)...");
      buildReadmePreviews(finalMp4, previewWebp, previewGif, path.join(runWorkDir, "preview"));
      console.log(`  ✓ ${previewWebp}`);
      console.log(`  ✓ ${previewGif}`);
    }

    console.log(`\n✅ Demo ready: ${finalMp4}`);
  } finally {
    if (server) {
      await server.stop();
    }
  }
}

main().catch((err) => {
  console.error("Demo recording failed:", err);
  process.exitCode = 1;
});
