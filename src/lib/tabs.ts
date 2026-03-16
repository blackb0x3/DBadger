import type { AppSettings, ConnectionConfig, QueryTab } from "../types";

export function upsertConnection(
  connections: ConnectionConfig[],
  connection: ConnectionConfig,
) {
  const existingIndex = connections.findIndex((entry) => entry.id === connection.id);

  if (existingIndex === -1) {
    return [...connections, connection];
  }

  return connections.map((entry) => (entry.id === connection.id ? connection : entry));
}

export function recordTabVisit(history: string[], tabId: string) {
  return [tabId, ...history.filter((entry) => entry !== tabId)];
}

export function getLastViewedCycleTabIds(
  tabs: QueryTab[],
  activeTabId: string | undefined,
  tabHistory: string[],
) {
  const currentTabId = activeTabId ?? tabs[0]?.id;

  if (!currentTabId) {
    return [];
  }

  const availableTabIds = new Set(tabs.map((tab) => tab.id));
  const previousTabIds = tabHistory.filter(
    (tabId) => tabId !== currentTabId && availableTabIds.has(tabId),
  );

  return [...previousTabIds, currentTabId];
}

export function resolveNextTabId(
  tabs: QueryTab[],
  activeTabId: string | undefined,
  switchingMode: AppSettings["workspace"]["tabSwitchingMode"],
  tabHistory: string[],
  direction: "forward" | "backward",
) {
  if (tabs.length < 2) {
    return undefined;
  }

  const currentTabId = activeTabId ?? tabs[0]?.id;

  if (!currentTabId) {
    return tabs[0]?.id;
  }

  if (switchingMode === "lastViewed") {
    return (
      tabHistory.find((tabId) => tabId !== currentTabId && tabs.some((tab) => tab.id === tabId)) ??
      tabs.find((tab) => tab.id !== currentTabId)?.id
    );
  }

  const currentIndex = tabs.findIndex((tab) => tab.id === currentTabId);

  if (currentIndex === -1) {
    return tabs[0]?.id;
  }

  const nextIndex =
    (currentIndex + (direction === "backward" ? -1 : 1) + tabs.length) % tabs.length;

  return tabs[nextIndex]?.id;
}

export function resolveTabIdAfterClose(
  tabs: QueryTab[],
  closingTabId: string,
) {
  if (tabs.length < 2) {
    return undefined;
  }

  const closingIndex = tabs.findIndex((tab) => tab.id === closingTabId);

  if (closingIndex === -1) {
    return tabs[0]?.id;
  }

  const remainingTabs = tabs.filter((tab) => tab.id !== closingTabId);
  const nextIndex = Math.min(closingIndex, remainingTabs.length - 1);
  return remainingTabs[nextIndex]?.id;
}

export function modulo(value: number, length: number) {
  return ((value % length) + length) % length;
}
