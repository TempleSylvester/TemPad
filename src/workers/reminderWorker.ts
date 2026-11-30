// Dedicated background Web Worker to prevent main-thread timer throttling
// while TemPad is minimized, idle, or running in a background tab.

let timer: ReturnType<typeof setInterval> | null = null;

self.addEventListener('message', (event) => {
  const data = event.data as { type?: string; intervalMs?: number } | null;
  if (!data) return;

  if (data.type === 'START') {
    if (timer) clearInterval(timer);
    const ms = Math.max(3000, Math.min(30000, Number(data.intervalMs) || 5000));
    timer = setInterval(() => {
      self.postMessage({ type: 'TICK', now: Date.now() });
    }, ms);
  } else if (data.type === 'STOP') {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }
});
