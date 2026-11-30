import type { NodeAiModel } from "@toonflow/nodes-scaffold/nodeAi";

export function groupNodeModels<T extends Pick<NodeAiModel, "providerId" | "providerLabel">>(models: readonly T[]) {
  const groups = new Map<T["providerId"], T[]>();
  for (const item of models) {
    const group = groups.get(item.providerId);
    if (group) group.push(item);
    else groups.set(item.providerId, [item]);
  }
  return [...groups].map(([id, items]) => ({
    id, label: items[0]!.providerLabel, models: items,
  })).sort((left, right) => Number(right.id.toLowerCase() === "toonflow") - Number(left.id.toLowerCase() === "toonflow"));
}
