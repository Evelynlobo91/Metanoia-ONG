/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  /** Domínio sob o qual ficam os subdomínios das organizações (ex.: metanoia.app). Padrão: localhost. */
  readonly VITE_DOMINIO_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
