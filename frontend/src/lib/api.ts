import { lerSessao, limparSessao, salvarSessao } from './session';

export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export class ApiError extends Error {
  status: number;
  detalhes: unknown;

  constructor(status: number, message: string, detalhes: unknown) {
    super(message);
    this.status = status;
    this.detalhes = detalhes;
  }
}

interface Opcoes {
  method?: string;
  body?: unknown;
  auth?: boolean;
}

function extrairMensagem(corpo: any, status: number): string {
  if (!corpo) return `Erro ${status}`;
  if (Array.isArray(corpo.message)) return corpo.message.join('; ');
  if (typeof corpo.message === 'string') return corpo.message;
  return `Erro ${status}`;
}

export const EVENTO_SESSAO_EXPIRADA = 'metanoia:sessao-expirada';

/** AuthProvider escuta este evento para limpar a sessão e redirecionar ao login — dispensa cada tela tratar 401 individualmente. */
function dispararSessaoExpirada(): void {
  window.dispatchEvent(new Event(EVENTO_SESSAO_EXPIRADA));
}

/** FormData (upload de arquivo) nunca é serializado nem ganha Content-Type manual — o browser define o boundary do multipart sozinho. */
function ehFormData(body: unknown): body is FormData {
  return typeof FormData !== 'undefined' && body instanceof FormData;
}

async function requisicaoBruta(path: string, opcoes: Opcoes, token: string | null): Promise<Response> {
  const headers: Record<string, string> = {};
  const usaFormData = ehFormData(opcoes.body);
  if (!usaFormData) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return fetch(`${API_URL}${path}`, {
    method: opcoes.method ?? 'GET',
    headers,
    body: opcoes.body === undefined ? undefined : usaFormData ? (opcoes.body as FormData) : JSON.stringify(opcoes.body),
  });
}

/** Tenta renovar o par de tokens uma vez usando o refreshToken salvo; limpa a sessão se falhar. */
async function tentarRenovar(): Promise<string | null> {
  const sessao = lerSessao();
  if (!sessao) return null;
  const resposta = await requisicaoBruta('/auth/refresh', { method: 'POST', body: { refreshToken: sessao.refreshToken } }, null);
  if (!resposta.ok) {
    limparSessao();
    return null;
  }
  const par = await resposta.json();
  salvarSessao(par);
  return par.accessToken as string;
}

/** Compartilhado por apiFetch e baixarArquivo — mesma lógica de renovação de token, o que muda é só como o corpo da resposta é lido. */
async function requisicaoComRenovacao(path: string, opcoes: Opcoes): Promise<Response> {
  const usaAuth = opcoes.auth !== false;
  let token = usaAuth ? lerSessao()?.accessToken ?? null : null;

  let resposta = await requisicaoBruta(path, opcoes, token);

  if (usaAuth && resposta.status === 401) {
    token = await tentarRenovar();
    if (token) {
      resposta = await requisicaoBruta(path, opcoes, token);
    }
  }

  // Ainda 401 depois da tentativa de renovação (ou sem refreshToken salvo):
  // a sessão não é mais válida — avisa o AuthProvider para limpar e redirecionar,
  // em vez de deixar cada tela lidar com o 401 cru por conta própria.
  if (usaAuth && resposta.status === 401) {
    dispararSessaoExpirada();
  }

  return resposta;
}

async function erroDaResposta(resposta: Response): Promise<ApiError> {
  let corpo: any = null;
  try {
    corpo = await resposta.json();
  } catch {
    /* corpo vazio ou não-JSON */
  }
  return new ApiError(resposta.status, extrairMensagem(corpo, resposta.status), corpo);
}

/**
 * Cliente HTTP único da aplicação. `auth: true` (padrão) anexa o access token
 * e, num 401, tenta renovar via refresh token uma vez antes de desistir —
 * evita deslogar a usuária a cada expiração de 15min do access token.
 */
export async function apiFetch<T>(path: string, opcoes: Opcoes = {}): Promise<T> {
  const resposta = await requisicaoComRenovacao(path, opcoes);

  if (!resposta.ok) {
    throw await erroDaResposta(resposta);
  }

  if (resposta.status === 204) return undefined as T;
  return resposta.json();
}

/** Para respostas que não são JSON (relatório CSV/PDF, #15) — mesma autenticação/renovação de apiFetch, só devolve um Blob em vez de tentar decodificar JSON. */
export async function baixarArquivo(path: string, opcoes: Opcoes = {}): Promise<{ blob: Blob; nomeArquivo: string | null }> {
  const resposta = await requisicaoComRenovacao(path, opcoes);

  if (!resposta.ok) {
    throw await erroDaResposta(resposta);
  }

  const disposicao = resposta.headers.get('Content-Disposition');
  const nomeArquivo = disposicao?.match(/filename="?([^";]+)"?/)?.[1] ?? null;
  return { blob: await resposta.blob(), nomeArquivo };
}
