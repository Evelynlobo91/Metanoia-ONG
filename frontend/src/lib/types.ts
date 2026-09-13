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
