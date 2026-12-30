const LIMIT = 6;

type Job = {
  visible: boolean;
  start: () => void;
};

const waiting: Job[] = [];
let active = 0;

function pump() {
  waiting.sort((a, b) => Number(b.visible) - Number(a.visible));
  while (active < LIMIT && waiting.length) {
    const job = waiting.shift();
    if (!job) return;
    active += 1;
    job.start();
  }
}

export function enqueueImage(visible: boolean, load: () => Promise<void>): () => void {
  let cancelled = false;
  const job: Job = {
    visible,
    start: () => {
      void load().finally(() => {
        active = Math.max(0, active - 1);
        pump();
      });
    },
  };
  waiting.push(job);
  pump();
  return () => {
    cancelled = true;
    const index = waiting.indexOf(job);
    if (index >= 0) waiting.splice(index, 1);
    void cancelled;
  };
}
