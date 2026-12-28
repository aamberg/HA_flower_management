import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export function resolveFfmpegPath(): string {
  const probe = spawnSync("ffmpeg", ["-version"], { stdio: "ignore", shell: false });
  if (probe.status === 0) return "ffmpeg";

  if (process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA ?? "";
    const candidates = [
      path.join(localAppData, "Microsoft", "WinGet", "Links", "ffmpeg.exe"),
      path.join(localAppData, "Microsoft", "WinGet", "Packages"),
    ];
    if (fs.existsSync(candidates[0])) return candidates[0];
    if (fs.existsSync(candidates[1])) {
      const dirs = fs.readdirSync(candidates[1]).filter((d) => d.startsWith("Gyan.FFmpeg"));
      for (const dir of dirs) {
        const pkgDir = path.join(candidates[1], dir);
        const sub = fs.readdirSync(pkgDir).find((s) => s.includes("ffmpeg"));
        if (sub) {
          const bin = path.join(pkgDir, sub, "bin", "ffmpeg.exe");
          if (fs.existsSync(bin)) return bin;
        }
      }
    }
  }

  throw new Error(
    "ffmpeg was not found on PATH. Install it via `winget install Gyan.FFmpeg` (Windows) or `brew install ffmpeg` (macOS).",
  );
}

function runFfmpeg(ffmpegBin: string, args: string[]): void {
  execFileSync(ffmpegBin, ["-y", "-hide_banner", "-loglevel", "error", ...args], {
    stdio: "inherit",
  });
}

export interface ClipInput {
  filePath: string;
  trimStartSec: number;
}

/**
 * Normalizes and trims each raw Playwright .webm chapter clip into a 1080p 30fps MP4,
 * then concatenates all normalized clips into the final deliverable MP4.
 */
export function buildFinalMp4(
  clips: ClipInput[],
  outputMp4Path: string,
  workDir: string,
): void {
  if (clips.length === 0) {
    throw new Error("No recorded clips to stitch.");
  }

  const ffmpegBin = resolveFfmpegPath();
  fs.mkdirSync(workDir, { recursive: true });
  fs.mkdirSync(path.dirname(outputMp4Path), { recursive: true });

  const normalizedPaths: string[] = [];
  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];
    const normPath = path.join(workDir, `norm-${String(i).padStart(2, "0")}.mp4`);
    const trimArgs = clip.trimStartSec > 0 ? ["-ss", clip.trimStartSec.toFixed(2)] : [];
    runFfmpeg(ffmpegBin, [
      ...trimArgs,
      "-i",
      clip.filePath,
      "-vf",
      "fps=30,scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=#0f1714",
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      "18",
      "-pix_fmt",
      "yuv420p",
      "-an",
      normPath,
    ]);
    normalizedPaths.push(normPath);
  }

  if (normalizedPaths.length === 1) {
    runFfmpeg(ffmpegBin, [
      "-i",
      normalizedPaths[0],
      "-c",
      "copy",
      "-movflags",
      "+faststart",
      outputMp4Path,
    ]);
    return;
  }

  const concatListPath = path.join(workDir, "concat.txt");
  const concatLines = normalizedPaths
    .map((p) => `file '${p.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`)
    .join("\n");
  fs.writeFileSync(concatListPath, `${concatLines}\n`, "utf8");

  runFfmpeg(ffmpegBin, [
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    concatListPath,
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    "18",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    "-an",
    outputMp4Path,
  ]);
}

/**
 * Generates compact README preview assets (animated WebP + optimized GIF)
 * by speeding up the full showcase to a punchy ~15s loop at 960px/800px width.
 */
export function buildReadmePreviews(
  sourceMp4Path: string,
  outputWebpPath: string,
  outputGifPath: string,
  workDir: string,
): void {
  const ffmpegBin = resolveFfmpegPath();
  fs.mkdirSync(workDir, { recursive: true });

  // Animated WebP: crisp, small, 4x speed highlight loop (max 16s)
  runFfmpeg(ffmpegBin, [
    "-i",
    sourceMp4Path,
    "-vf",
    "setpts=0.25*PTS,fps=12,scale=960:-1:flags=lanczos",
    "-t",
    "16",
    "-loop",
    "0",
    "-c:v",
    "libwebp",
    "-quality",
    "78",
    "-compression_level",
    "4",
    outputWebpPath,
  ]);

  // Optimized 2-pass GIF for GitHub Markdown fallback
  const palettePath = path.join(workDir, "palette.png");
  runFfmpeg(ffmpegBin, [
    "-i",
    sourceMp4Path,
    "-vf",
    "setpts=0.25*PTS,fps=10,scale=800:-1:flags=lanczos,palettegen=stats_mode=diff",
    "-t",
    "16",
    palettePath,
  ]);
  runFfmpeg(ffmpegBin, [
    "-i",
    sourceMp4Path,
    "-i",
    palettePath,
    "-lavfi",
    "setpts=0.25*PTS,fps=10,scale=800:-1:flags=lanczos [x]; [x][1:v] paletteuse=dither=bayer:bayer_scale=3",
    "-t",
    "16",
    outputGifPath,
  ]);
}
