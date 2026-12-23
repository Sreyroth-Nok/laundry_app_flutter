// Recognise the error a browser gives when a page file from an older build no longer exists.

/** "Failed to fetch dynamically imported module" (Chrome), "error loading dynamically imported module" (Firefox), "Importing a module script failed" (Safari). */
export function isStaleBuild(error: unknown): boolean {
  return error instanceof Error && /dynamically imported module|Importing a module script failed/i.test(error.message)
}
