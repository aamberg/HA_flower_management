import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..", "..");
const FRONTEND_DIR = path.join(REPO_ROOT, "frontend");

export interface DevServerHandle {
  url: string;
  stop: () => Promise<void>;
}

async function waitForUrl(url: string, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server not ready yet
    }
    await new Promise((resolve) => setTimeout(resolve, 350));
  }
  throw new Error(`Timed out waiting for Vite dev server at ${url}`);
}

export async function startFrontendDevServer(port = 5179): Promise<DevServerHandle> {
  const url = `http://127.0.0.1:${port}/`;
  const isWin = process.platform === "win32";
  const child: ChildProcess = spawn(
    isWin ? "pnpm.cmd" : "pnpm",
    ["run", "dev", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
    {
      cwd: FRONTEND_DIR,
      stdio: ["ignore", "pipe", "pipe"],
      shell: isWin,
      env: { ...process.env, NPM_CONFIG_USERCONFIG: isWin ? "NUL" : process.env.NPM_CONFIG_USERCONFIG },
    },
  );

  let stderrBuf = "";
  child.stderr?.on("data", (chunk: Buffer) => {
    stderrBuf += chunk.toString();
  });

  const stop = async (): Promise<void> => {
    if (!child.pid || child.killed) return;
    if (isWin) {
      await new Promise<void>((resolve) => {
        const killer = spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
          stdio: "ignore",
        });
        killer.on("close", () => resolve());
        killer.on("error", () => resolve());
      });
    } else {
      child.kill("SIGTERM");
    }
  };

  try {
    await waitForUrl(url, 30_000);
  } catch (err) {
    await stop();
    throw new Error(`${String(err)}\nVite stderr:\n${stderrBuf}`);
  }

  return { url, stop };
}
