import { useEffect, useState } from 'react';
import { apiFetch } from './api';

/**
 * Organização resolvida pelo subdomínio (#39/#40, ADR 0001 seção 2):
 * `<slug>.metanoia.app` em produção, `<slug>.localhost` em desenvolvimento
 * (o navegador já resolve qualquer `*.localhost` para a máquina local).
 */
const DOMINIO_BASE = import.meta.env.VITE_DOMINIO_BASE ?? 'localhost';

/** Mesma lista de SLUGS_RESERVADOS do backend: esses subdomínios são da plataforma, não de uma ONG. */
const RESERVADOS = new Set(['admin', 'api', 'www', 'app', 'suporte', 'metanoia']);

export function slugDoSubdominio(hostname: string = window.location.hostname): string | null {
  const sufixo = `.${DOMINIO_BASE}`;
  if (!hostname.endsWith(sufixo)) return null;
  const slug = hostname.slice(0, -sufixo.length);
  if (!/^[a-z0-9](-?[a-z0-9])*$/.test(slug) || RESERVADOS.has(slug)) return null;
  return slug;
}

export interface MarcaPublica {
  id: string;
  nome: string;
  slug: string;
  temLogo: boolean;
  temCapa: boolean;
}

export type EstadoMarca =
  | { tipo: 'sem-subdominio' }
  | { tipo: 'carregando' }
  | { tipo: 'encontrada'; marca: MarcaPublica }
  | { tipo: 'nao-encontrada' };

// Uma busca por carregamento de página: topo e tela de login usam a mesma.
let busca: Promise<MarcaPublica | null> | null = null;

function buscarMarca(slug: string): Promise<MarcaPublica | null> {
  busca ??= apiFetch<MarcaPublica>(`/marca/${slug}`, { auth: false }).catch(() => null);
  return busca;
}

export function useMarcaDoSubdominio(): EstadoMarca {
  const slug = slugDoSubdominio();
  const [estado, setEstado] = useState<EstadoMarca>(slug ? { tipo: 'carregando' } : { tipo: 'sem-subdominio' });

  useEffect(() => {
    if (!slug) return;
    let ativo = true;
    buscarMarca(slug).then((marca) => {
      if (ativo) setEstado(marca ? { tipo: 'encontrada', marca } : { tipo: 'nao-encontrada' });
    });
    return () => {
      ativo = false;
    };
  }, [slug]);

  return estado;
}
