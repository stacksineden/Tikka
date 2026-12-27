/** A client whose name isn't kept: the database's own fallback is "Customer", owners read "Client". */
export function clientName(name: unknown): string {
  const n = typeof name === "string" ? name.trim() : "";
  return !n || n === "Customer" ? "Client" : n;
}
