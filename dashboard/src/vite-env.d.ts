interface ImportMetaEnv {
  /** Base URL of the API, e.g. https://api.washmate.app. Empty = same site (the Vite proxy). */
  readonly VITE_API_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
