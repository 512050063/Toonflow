// ACT: 旧版 Firefox/Chromium 缺少 AbortSignal.any，用监听转发补齐，避免画布工具与生图流程直接报错。
if (typeof AbortSignal !== "undefined") {
  if (typeof AbortSignal.timeout !== "function") {
    Object.defineProperty(AbortSignal, "timeout", {
      configurable: true,
      writable: true,
      value(milliseconds: number) {
        const controller = new AbortController();
        setTimeout(() => controller.abort(new DOMException("TimeoutError", "TimeoutError")), milliseconds);
        return controller.signal;
      },
    });
  }
  if (typeof AbortSignal.any !== "function") {
    Object.defineProperty(AbortSignal, "any", {
      configurable: true,
      writable: true,
      value(signals: AbortSignal[]) {
        const controller = new AbortController();
        const list = Array.from(signals ?? []);
        const abort = (signal: AbortSignal) => {
          if (!controller.signal.aborted) controller.abort(signal.reason);
        };
        const aborted = list.find(signal => signal.aborted);
        if (aborted) {
          abort(aborted);
        } else {
          for (const signal of list) signal.addEventListener("abort", () => abort(signal), { once: true });
        }
        return controller.signal;
      },
    });
  }
}
