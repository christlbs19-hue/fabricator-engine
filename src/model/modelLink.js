// modelLink.js — the page's side of the worker: ask() returns a promise.

export class ModelLink {
  constructor() {
    this.worker = new Worker(new URL('./modelWorker.js', import.meta.url), { type: 'module' });
    this.queue = [];
    this.current = null;
    this.worker.onmessage = ({ data }) => this.finish(data);
    this.worker.onerror = (event) => this.finish({ error: event.message || 'The CAD engine could not start' });
  }

  ask(what, extra = {}) {
    return new Promise((resolve, reject) => {
      this.queue.push({ message: { what, ...extra }, resolve, reject });
      this.next();
    });
  }

  /**
   * While a finger drags, new values come faster than the engine can work. So a preview
   * that still waits is replaced by the newest one. A replaced one answers null.
   */
  preview(step) {
    this.dropPreviews();
    return this.ask('preview', { step });
  }

  dropPreviews() {
    this.queue = this.queue.filter(({ message, resolve }) => {
      if (message.what !== 'preview') return true;
      resolve(null);
      return false;
    });
  }

  next() {
    if (this.current || !this.queue.length) return;
    this.current = this.queue.shift();
    this.worker.postMessage(this.current.message);
  }

  finish({ answer, error, fits }) {
    const { current } = this;
    this.current = null;
    if (error) current?.reject(Object.assign(new Error(error), { fits }));
    else current?.resolve(answer);
    this.next();
  }
}
