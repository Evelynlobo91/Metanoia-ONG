import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { TenantClaims, TenantContextService } from '../database/tenant-context.service';
import { FiltroPeriodoDto } from './dto/filtro-periodo.dto';

interface LinhaDoacao {
  tipo: string;
  valor: string | null;
  descricao: string | null;
  doador_nome: string | null;
  data_doacao: string;
  observacoes: string | null;
}

interface LinhaDespesa {
  categoria: string;
  descricao: string;
  valor: string;
  data_despesa: string;
  observacoes: string | null;
}

/** Vírgula, aspas ou quebra de linha exigem aspas duplas (RFC 4180) — sem isso, um doador chamado "Ana, Beatriz" quebraria as colunas do CSV. */
function escaparCsv(valor: unknown): string {
  const texto = valor === null || valor === undefined ? '' : String(valor);
  return /[",\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

@Injectable()
export class RelatorioService {
  constructor(private readonly tenantContext: TenantContextService) {}

  private async buscarDados(claims: TenantClaims, filtro: FiltroPeriodoDto) {
    await this.tenantContext.begin(claims);
    try {
      const doacoes = await this.tenantContext.query<LinhaDoacao>(
        `select tipo, valor, descricao, doador_nome, data_doacao::text as data_doacao, observacoes from doacao
          where data_doacao >= coalesce($1, '-infinity'::date) and data_doacao <= coalesce($2, 'infinity'::date)
          order by data_doacao`,
        [filtro.inicio ?? null, filtro.fim ?? null],
      );
      const despesas = await this.tenantContext.query<LinhaDespesa>(
        `select categoria, descricao, valor, data_despesa::text as data_despesa, observacoes from despesa
          where data_despesa >= coalesce($1, '-infinity'::date) and data_despesa <= coalesce($2, 'infinity'::date)
          order by data_despesa`,
        [filtro.inicio ?? null, filtro.fim ?? null],
      );
      await this.tenantContext.commit();
      return { doacoes: doacoes.rows, despesas: despesas.rows };
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }

  async gerarCsv(claims: TenantClaims, filtro: FiltroPeriodoDto): Promise<string> {
    const { doacoes, despesas } = await this.buscarDados(claims, filtro);
    const linhas = ['Tipo,Categoria,Descrição,Doador,Valor,Data,Observações'];
    for (const d of doacoes) {
      linhas.push(
        ['Doação', d.tipo, d.descricao ?? '', d.doador_nome ?? '', d.valor ?? '', d.data_doacao, d.observacoes ?? '']
          .map(escaparCsv)
          .join(','),
      );
    }
    for (const d of despesas) {
      linhas.push(
        ['Despesa', d.categoria, d.descricao, '', d.valor, d.data_despesa, d.observacoes ?? ''].map(escaparCsv).join(','),
      );
    }
    return linhas.join('\n');
  }

  async gerarPdf(claims: TenantClaims, filtro: FiltroPeriodoDto): Promise<Buffer> {
    const { doacoes, despesas } = await this.buscarDados(claims, filtro);
    const totalDoacoesDinheiro = doacoes
      .filter((d) => d.tipo === 'dinheiro')
      .reduce((soma, d) => soma + Number(d.valor ?? 0), 0);
    const totalDespesas = despesas.reduce((soma, d) => soma + Number(d.valor), 0);

    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ margin: 50 });
      const partes: Buffer[] = [];
      doc.on('data', (parte) => partes.push(parte));
      doc.on('end', () => resolve(Buffer.concat(partes)));
      doc.on('error', reject);

      doc.fontSize(18).text('Prestação de contas');
      doc.fontSize(10).fillColor('#555555').text(`Período: ${filtro.inicio ?? 'início'} a ${filtro.fim ?? 'hoje'}`);
      doc.moveDown();

      doc.fillColor('#000000').fontSize(13).text('Doações');
      doc.fontSize(10);
      if (doacoes.length === 0) {
        doc.fillColor('#555555').text('Nenhuma doação registrada no período.');
      } else {
        for (const d of doacoes) {
          const valorTexto = d.tipo === 'dinheiro' ? `R$ ${Number(d.valor).toFixed(2)}` : d.descricao ?? '';
          doc
            .fillColor('#000000')
            .text(`${d.data_doacao}  —  ${d.tipo}  —  ${valorTexto}${d.doador_nome ? `  (doador: ${d.doador_nome})` : ''}`);
        }
      }
      doc.moveDown();

      doc.fillColor('#000000').fontSize(13).text('Despesas');
      doc.fontSize(10);
      if (despesas.length === 0) {
        doc.fillColor('#555555').text('Nenhuma despesa registrada no período.');
      } else {
        for (const d of despesas) {
          doc.fillColor('#000000').text(`${d.data_despesa}  —  ${d.categoria}  —  ${d.descricao}  —  R$ ${Number(d.valor).toFixed(2)}`);
        }
      }
      doc.moveDown();

      doc.fontSize(12).fillColor('#000000');
      doc.text(`Total arrecadado em dinheiro: R$ ${totalDoacoesDinheiro.toFixed(2)}`);
      doc.text(`Total de despesas: R$ ${totalDespesas.toFixed(2)}`);
      doc.text(`Saldo: R$ ${(totalDoacoesDinheiro - totalDespesas).toFixed(2)}`);

      doc.end();
    });
  }
}
