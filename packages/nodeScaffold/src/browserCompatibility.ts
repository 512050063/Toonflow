// ACT: 旧版浏览器内核缺少 ES2023 数组方法；节点 UMD 与 Web 主包都通过此模块补齐。
function defineMethod(name: string, value: unknown) {
  const prototype = Array.prototype as unknown as Record<string, unknown>;
  if (typeof prototype[name] === "function") return;
  Object.defineProperty(Array.prototype, name, { configurable: true, writable: true, value });
}

export function installArrayCompatibility() {
  defineMethod("toSorted", function <T>(this: T[], compareFn?: (left: T, right: T) => number) {
    return [...this].sort(compareFn);
  });

  defineMethod("toReversed", function <T>(this: T[]) {
    return [...this].reverse();
  });

  defineMethod("toSpliced", function <T>(this: T[], start: number, deleteCount?: number, ...items: T[]) {
    const copy = [...this];
    if (deleteCount === undefined) copy.splice(start);
    else copy.splice(start, deleteCount, ...items);
    return copy;
  });

  defineMethod("with", function <T>(this: T[], index: number, value: T) {
    const copy = [...this];
    copy[index < 0 ? copy.length + index : index] = value;
    return copy;
  });

  defineMethod("findLast", function <T>(this: T[], predicate: (value: T, index: number, array: T[]) => unknown) {
    for (let index = this.length - 1; index >= 0; index--) {
      if (predicate(this[index]!, index, this)) return this[index];
    }
    return undefined;
  });

  defineMethod("findLastIndex", function <T>(this: T[], predicate: (value: T, index: number, array: T[]) => unknown) {
    for (let index = this.length - 1; index >= 0; index--) {
      if (predicate(this[index]!, index, this)) return index;
    }
    return -1;
  });
}

installArrayCompatibility();
