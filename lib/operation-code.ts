import { randomUUID } from "node:crypto";

export function newCode(prefix: string) {
  return `${prefix}-${randomUUID().replaceAll("-", "").slice(0, 16).toUpperCase()}`;
}
