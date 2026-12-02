import { fetchGkgFile, gdeltTsToUnix, latestGkgTs, NotFoundError, unixToGdeltTs } from "./gkg.js";
import { ingestedNames, markFile, prune, saveBatch } from "../db.js";
import { syncRss } from "./rss.js";

const STEP = 15 * 60;
const RETENTION = 7 * 24 * 3600;
// Số file GDELT tải song song; host ít RAM (Render free 512 MB) nên đặt INGEST_CONCURRENCY=1
const CONCURRENCY = Math.min(8, Math.max(1, Number(process.env.INGEST_CONCURRENCY || 4)));

type Listener = () => void;
const listeners = new Set<Listener>();
export const onIngest = (fn: Listener) => listeners.add(fn);

export const ingestState = {
  running: false,
  backfillTotal: 0,
  backfillDone: 0,
  lastError: null as string | null,
  lastRun: null as number | null,
};

async function ingestOne(ts: string): Promise<number> {
  const unix = gdeltTsToUnix(ts);
  try {
    const { rows } = await fetchGkgFile(ts);
    return saveBatch(ts, unix, rows);
  } catch (err) {
    if (err instanceof NotFoundError) {
      markFile(ts, unix, "missing");
      return 0;
    }
    throw err;
  }
}

async function runQueue(queue: string[]) {
  let idx = 0;
  let sinceNotify = 0;
  const worker = async () => {
    while (idx < queue.length) {
      const ts = queue[idx++];
      try {
        const n = await ingestOne(ts);
        console.log(`[ingest] ${ts}: +${n} bài`);
      } catch (err) {
        ingestState.lastError = `${ts}: ${(err as Error).message}`;
        console.warn(`[ingest] lỗi ${ts}:`, (err as Error).message);
      }
      ingestState.backfillDone++;
      // Báo cho cache sau mỗi vài file để UI thấy dữ liệu sớm trong lúc backfill
      if (++sinceNotify >= 4) {
        sinceNotify = 0;
        listeners.forEach((fn) => fn());
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  listeners.forEach((fn) => fn());
}

export async function syncOnce(backfillHours: number) {
  if (ingestState.running) return;
  ingestState.running = true;
  ingestState.lastError = null;
  try {
    const latest = gdeltTsToUnix(await latestGkgTs());
    const from = latest - backfillHours * 3600;
    const done = ingestedNames(from - STEP);
    const queue: string[] = [];
    for (let t = latest; t > from; t -= STEP) {
      const ts = unixToGdeltTs(t);
      if (!done.has(ts)) queue.push(ts); // mới nhất trước
    }
    ingestState.backfillTotal = queue.length;
    ingestState.backfillDone = 0;
    if (queue.length) {
      console.log(`[ingest] cần tải ${queue.length} file GKG`);
      await runQueue(queue);
    }
    prune(latest - RETENTION);
    ingestState.lastRun = Math.floor(Date.now() / 1000);
  } catch (err) {
    ingestState.lastError = (err as Error).message;
    console.warn("[ingest] lỗi đồng bộ:", (err as Error).message);
  } finally {
    ingestState.running = false;
  }
}

async function rssTick() {
  try {
    const n = await syncRss();
    if (n > 0) listeners.forEach((fn) => fn());
  } catch (err) {
    console.warn("[rss] lỗi:", (err as Error).message);
  }
}

export function startScheduler(backfillHours: number) {
  void syncOnce(backfillHours);
  // Báo Việt Nam qua RSS: cập nhật mỗi 10 phút
  void rssTick();
  setInterval(() => void rssTick(), 10 * 60 * 1000);
  // GDELT ra file mới mỗi 15 phút; kiểm tra mỗi 5 phút. Chỉ tải các file còn thiếu trong 1 giờ gần nhất
  // (backfill đầy đủ chỉ chạy lúc khởi động).
  setInterval(() => void syncOnce(1), 5 * 60 * 1000);
}
