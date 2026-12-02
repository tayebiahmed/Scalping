import { binanceService } from './binanceService.ts';
import { scannerRunner } from './scannerRunner.ts';
import { storage } from './storage.ts';

export class BackgroundScheduler {
  private timer: NodeJS.Timeout | null = null;
  private nextRunAt: number | null = null;
  private started = false;

  start(): void {
    if (this.started) return;
    this.started = true;
    binanceService.startWebSocket();

    if (!storage.isSchedulerPaused()) {
      // Run initial market scan shortly after boot so data is immediately available
      setTimeout(() => {
        if (!storage.isSchedulerPaused()) {
          scannerRunner.runScan().catch(() => {
            // Diagnostics capture real error for UI inspection
          });
        }
      }, 1500);
      this.scheduleNext();
    }
  }

  stop(): void {
    this.started = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.nextRunAt = null;
  }

  pause(): void {
    storage.setSchedulerPaused(true);
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.nextRunAt = null;
  }

  resume(): void {
    storage.setSchedulerPaused(false);
    this.scheduleNext();
    scannerRunner.runScan().catch(() => {});
  }

  reschedule(): void {
    if (storage.isSchedulerPaused()) return;
    this.scheduleNext();
  }

  private scheduleNext(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const settings = storage.getSettings();
    const intervalSec = settings.refreshRateSec;
    if (intervalSec <= 0) {
      this.nextRunAt = null;
      return;
    }
    const delayMs = Math.max(30, intervalSec) * 1000;
    this.nextRunAt = Date.now() + delayMs;
    this.timer = setTimeout(async () => {
      if (!storage.isSchedulerPaused()) {
        try {
          await scannerRunner.runScan();
        } catch {
          // Recorded in progress/diagnostics
        }
        this.scheduleNext();
      }
    }, delayMs);
  }

  getStatus() {
    return {
      schedulerRunning: this.started && !storage.isSchedulerPaused(),
      schedulerPaused: storage.isSchedulerPaused(),
      nextScheduledScanAt: this.nextRunAt,
    };
  }
}

export const scheduler = new BackgroundScheduler();
