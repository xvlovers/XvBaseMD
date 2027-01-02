import PQueue from 'p-queue';

export const taskQueue = new PQueue({
  concurrency: Number(process.env.QUEUE_CONCURRENCY || 5),
});

export const mediaQueue = new PQueue({
  concurrency: Number(process.env.MEDIA_CONCURRENCY || 2),
});

export { PQueue };