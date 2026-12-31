import { spawn, type ChildProcess } from "child_process";
import { createInterface } from "readline";

export interface WorkerResponse {
  id?: number;
  ready?: boolean;
  text?: string;
  durationMs?: number;
  error?: string;
}

/**
 * A long-lived worker process that reads one JSON request per line on stdin and answers with one
 * JSON line on stdout: first `{"ready": true}`, then `{"id": <n>, ...}` per request. It starts on
 * the first request. Requests run one at a time, so a deadline counts only a request's own work,
 * even when the runner sends several at once. A request that runs past its deadline stops the
 * worker, so the next request starts a fresh one and a stuck clip cannot hold up the clips after it.
 */
export class JsonLineWorker {
  private worker?: ChildProcess;
  private ready?: Promise<void>;
  private pending = new Map<number, (res: WorkerResponse) => void>();
  private nextId = 1;
  private queue: Promise<unknown> = Promise.resolve();
  /** Bumped by dispose(), so a start still building or spawning cannot revive a stopped worker. */
  private generation = 0;
  /** Aborted by dispose(), so a build in `command` stops with the start it belongs to. */
  private starting?: AbortController;

  constructor(
    private label: string,
    /** Builds the worker if needed and names its binary; `signal` aborts when the start is cancelled. */
    private command: (signal: AbortSignal) => Promise<{ file: string; args: string[] }>
  ) {}

  /**
   * Sends one request after the earlier ones finished; past the deadline it stops the worker.
   * `signal` aborts when the caller gives up: a request aborted while queued is never sent, and
   * one aborted while running stops the worker like a missed deadline, so the next request does
   * not wait behind its work.
   */
  request(payload: Record<string, unknown>, timeoutMs: number, signal?: AbortSignal): Promise<WorkerResponse> {
    const run = this.queue.then(() =>
      signal?.aborted
        ? { error: `${this.label} request was cancelled before it started` }
        : this.requestNow(payload, timeoutMs, signal)
    );
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async requestNow(
    payload: Record<string, unknown>,
    timeoutMs: number,
    signal?: AbortSignal
  ): Promise<WorkerResponse> {
    let timer: NodeJS.Timeout | undefined;
    let onAbort: (() => void) | undefined;
    let expired = false;
    const deadline = new Promise<WorkerResponse>((resolveDeadline) => {
      const stop = (error: string) => {
        if (expired) return;
        expired = true;
        resolveDeadline({ error });
        this.dispose();
      };
      timer = setTimeout(() => stop(`${this.label} worker did not answer within ${timeoutMs / 1000} s`), timeoutMs);
      onAbort = () => stop(`${this.label} request was cancelled`);
      signal?.addEventListener("abort", onAbort, { once: true });
    });
    try {
      return await Promise.race([this.send(payload, () => expired), deadline]);
    } finally {
      clearTimeout(timer);
      if (onAbort) signal?.removeEventListener("abort", onAbort);
    }
  }

  /** Stops the worker, cancels a start in progress and fails its open requests. */
  dispose(): void {
    this.generation += 1;
    this.ready = undefined;
    this.starting?.abort();
    this.starting = undefined;
    const worker = this.worker;
    if (!worker) return;
    for (const resolvePending of this.pending.values()) resolvePending({ error: `${this.label} worker stopped` });
    this.pending.clear();
    this.worker = undefined;
    worker.kill();
  }

  private async send(payload: Record<string, unknown>, expired: () => boolean): Promise<WorkerResponse> {
    try {
      await this.start();
    } catch (error) {
      return { error: (error as Error).message };
    }
    // A request whose deadline passed while the worker was starting is not sent at all.
    if (expired()) return { error: `${this.label} request expired before the worker was ready` };
    const stdin = this.worker?.stdin;
    if (!stdin || stdin.destroyed) return { error: `${this.label} worker is not running` };
    const id = this.nextId++;
    return new Promise((resolvePromise) => {
      this.pending.set(id, resolvePromise);
      this.keepAlive(true);
      stdin.write(JSON.stringify({ id, ...payload }) + "\n", (err) => {
        if (!err) return;
        this.settle(id, { error: `${this.label} worker write failed: ${err.message}` });
      });
    });
  }

  private settle(id: number, res: WorkerResponse): void {
    this.pending.get(id)?.(res);
    this.pending.delete(id);
    if (this.pending.size === 0) this.keepAlive(false);
  }

  /** Keep the benchmark alive while the worker starts or has requests, not once it is idle. */
  private keepAlive(active: boolean): void {
    const handles = [this.worker, this.worker?.stdin, this.worker?.stdout] as any[];
    for (const handle of handles) active ? handle?.ref?.() : handle?.unref?.();
  }

  private start(): Promise<void> {
    if (this.ready) return this.ready;

    const generation = this.generation;
    const starting = new AbortController();
    this.starting = starting;
    const cancelled = () => new Error(`${this.label} worker start was cancelled`);
    const command = this.command(starting.signal).catch((error) => {
      throw starting.signal.aborted ? cancelled() : error;
    });
    const ready = command.then(({ file, args }) => {
      if (generation !== this.generation) throw cancelled();
      return new Promise<void>((resolveReady, rejectReady) => {
          const worker = spawn(file, args, { stdio: ["pipe", "pipe", "inherit"] });
          this.worker = worker;
          const killOnExit = () => worker.kill();
          process.once("exit", killOnExit);
          let failed = false;
          const fail = (error: string) => {
            // An error and the exit after it, or an error from kill() itself, report the same failure.
            if (failed) return;
            failed = true;
            // Settle this start even if the worker was already replaced, so no request waits on it.
            rejectReady(new Error(error));
            process.removeListener("exit", killOnExit);
            // A stdin error does not mean the process ended; never leave it running unwatched.
            worker.kill();
            // Several events can report the same dead worker; only the current one resets state.
            if (this.worker !== worker) return;
            for (const resolvePending of this.pending.values()) resolvePending({ error });
            this.pending.clear();
            this.worker = undefined;
            this.ready = undefined;
          };
          // A missing binary or a dead pipe must fail the requests, not crash the benchmark.
          worker.on("error", (err) => fail(`${this.label} worker failed to start: ${err.message}`));
          worker.stdin?.on("error", (err) => fail(`${this.label} worker stdin error: ${err.message}`));

          createInterface({ input: worker.stdout! }).on("line", (line) => {
            let res: WorkerResponse;
            try {
              res = JSON.parse(line);
            } catch {
              return; // ignore stray library output
            }
            if (res.ready) {
              if (this.pending.size === 0) this.keepAlive(false);
              resolveReady();
              return;
            }
            if (res.id != null) this.settle(res.id, res);
          });

          worker.on("exit", (code) => fail(`${this.label} worker exited with code ${code}`));
      });
    });
    // A failed start (e.g. a build error) must not stick: the next request tries again.
    ready.catch(() => {
      if (this.ready === ready) this.ready = undefined;
    });
    this.ready = ready;
    return ready;
  }
}
