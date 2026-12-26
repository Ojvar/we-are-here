if (typeof HTMLElement !== 'undefined' && !HTMLElement.prototype.animate) {
  HTMLElement.prototype.animate = () =>
    ({
      finished: Promise.resolve(),
      cancel() {},
      addEventListener() {},
    }) as unknown as Animation;
}

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
}
