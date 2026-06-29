export function isQueryDebugEnabled() {
  return (
    import.meta.env.DEV &&
    typeof window !== "undefined" &&
    window.localStorage.getItem("dbadger:debug:queries") === "1"
  );
}

export function debugQueryState(
  event: string,
  payload: Record<string, unknown>,
) {
  if (!isQueryDebugEnabled()) {
    return;
  }

  console.debug(`[dbadger:query] ${event}`, payload);
}
