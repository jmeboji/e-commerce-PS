import { spawn, type ChildProcess } from "node:child_process";

// The queue workers have no URL for Playwright's webServer to wait on, so
// they're started here: inventory's (reserves stock, keeps stock rows in
// step with products) and orders' (records confirmed / rejected). Without
// them, orders would stay "pending" and new products would have no stock.
// Returns the teardown that stops them.
const WORKERS = ["inventory", "orders"];

function startWorker(name: string): Promise<ChildProcess> {
  return new Promise((resolve, reject) => {
    const child = spawn("pnpm", ["--dir", `../services/${name}`, "exec", "tsx", "src/worker.ts"], {
      detached: true, // own process group, so teardown can stop pnpm and tsx together
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    const timer = setTimeout(() => reject(new Error(`${name} worker didn't start:\n${output}`)), 60_000);
    const onData = (chunk: Buffer) => {
      output += chunk.toString();
      if (output.includes(`[${name}-worker] started`)) {
        clearTimeout(timer);
        resolve(child);
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`${name} worker exited (${code}) before starting:\n${output}`));
    });
  });
}

export default async function globalSetup() {
  const health = await fetch("http://localhost:4566/_localstack/health").catch(() => null);
  if (!health?.ok) {
    throw new Error("LocalStack isn't reachable on :4566. Run `pnpm docker:up` and `pnpm infra:apply` first.");
  }

  const workers = await Promise.all(WORKERS.map(startWorker));
  return async () => {
    for (const worker of workers) {
      if (worker.pid) {
        try {
          process.kill(-worker.pid, "SIGTERM");
        } catch {
          // already gone
        }
      }
    }
  };
}
