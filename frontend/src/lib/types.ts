export type Papel =
  | 'coordenacao_administracao'
  | 'equipe_tecnica'
  | 'voluntaria_plantao'
  | 'financeiro_doacoes'
  | 'platform_admin';

export const ROTULOS_PAPEL: Record<Papel, string> = {
  coordenacao_administracao: 'Coordenação/Administração',
  equipe_tecnica: 'Equipe técnica',
  voluntaria_plantao: 'Voluntária de plantão',
  financeiro_doacoes: 'Financeiro/Doações',
  platform_admin: 'Administração da plataforma',
};

export interface TipoOrganizacao {
  id: string;
  chave: string;
  nome_exibicao: string;
  descricao: string | null;
}

export interface TermoPadrao {
  chave_termo: string;
  valor_padrao: string;
}

export interface Pessoa {
  id: string;
  codinome: string;
  status: 'ativo' | 'desligado';
  /** Ausentes para voluntária de plantão — o backend nem seleciona (#16). */
  responsavel_id?: string | null;
  responsavel_nome?: string | null;
}

export interface Identificacao {
  nome_real: string;
  cpf: string | null;
  endereco: string | null;
  telefone: string | null;
  data_nascimento: string | null;
}

export interface Vaga {
  id: string;
  identificador: string;
  status: 'disponivel' | 'ocupada';
  ocupante?: { id: string; codinome: string } | null;
}

/** Papéis que uma organização pode atribuir por conta própria — nunca platform_admin (ver ADR 0001). */
export type PapelAtribuivel = Exclude<Papel, 'platform_admin'>;

export const PAPEIS_ATRIBUIVEIS: PapelAtribuivel[] = [
  'coordenacao_administracao',
  'equipe_tecnica',
  'voluntaria_plantao',
  'financeiro_doacoes',
];

export interface Usuario {
  id: string;
  nome: string;
  email: string;
  telefone: string | null;
  papel: Papel;
  status: 'ativo' | 'desativado';
  criado_em: string;
}

export interface ConfiguracaoOrganizacao {
  id: string;
  nome: string;
  logoDisponivel: boolean;
  capaDisponivel: boolean;
}

export type TipoDoacao = 'dinheiro' | 'alimento' | 'roupa' | 'higiene' | 'outro';

export const ROTULOS_TIPO_DOACAO: Record<TipoDoacao, string> = {
  dinheiro: 'Dinheiro',
  alimento: 'Alimento',
  roupa: 'Roupa',
  higiene: 'Itens de higiene',
  outro: 'Outro',
};

export interface Doacao {
  id: string;
  tipo: TipoDoacao;
  valor: string | null;
  descricao: string | null;
  doador_nome: string | null;
  data_doacao: string;
  observacoes: string | null;
  criado_em: string;
}

export type CategoriaDespesa = 'fixa' | 'variavel';

export interface Despesa {
  id: string;
  categoria: CategoriaDespesa;
  descricao: string;
  valor: string;
  data_despesa: string;
  observacoes: string | null;
  criado_em: string;
}

export type TipoAtendimento = 'psicologia' | 'juridico' | 'social' | 'outro';

export const TIPOS_ATENDIMENTO: TipoAtendimento[] = ['psicologia', 'juridico', 'social', 'outro'];

export const ROTULOS_TIPO_ATENDIMENTO: Record<TipoAtendimento, string> = {
  psicologia: 'Psicologia',
  juridico: 'Jurídico',
  social: 'Assistência social',
  outro: 'Outro',
};

export interface Atendimento {
  id: string;
  pessoa_atendida_id: string;
  pessoa_codinome: string;
  tipo: TipoAtendimento;
  data_hora: string;
  profissional_nome: string;
  status: 'agendado' | 'cancelado';
  observacoes: string | null;
  criado_em: string;
}

export type AcaoAuditoria = 'leitura' | 'criacao' | 'atualizacao' | 'exclusao';

export const ROTULOS_ACAO_AUDITORIA: Record<AcaoAuditoria, string> = {
  leitura: 'Leitura',
  criacao: 'Criação',
  atualizacao: 'Alteração',
  exclusao: 'Exclusão',
};

export interface EntradaAuditoria {
  /** bigint no banco: vem como string, usada só como cursor de paginação. */
  id: string;
  criado_em: string;
  acao: AcaoAuditoria;
  recurso: string;
  recurso_id: string | null;
  campos: string[] | null;
  detalhes: Record<string, unknown> | null;
  usuario_id: string | null;
  papel: Papel | null;
  usuario_nome: string | null;
}
