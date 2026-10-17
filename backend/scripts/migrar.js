#!/usr/bin/env node
/**
 * Executor de migrations versionadas (#3/#6) — substitui o `for f in
 * migrations/*.sql; do psql ...` manual. Sem dependência nova: usa o `pg` que
 * o backend já tem.
 *
 * Uso (sempre com uma conexão de DONO do schema, nunca a de runtime):
 *   DATABASE_URL_MIGRACAO=postgres://postgres@localhost:5432/metanoia_dev npm run db:migrar
 *   ... npm run db:migrar -- --roles       aplica db/roles.sql antes, se as roles ainda não existem
 *   ... npm run db:migrar -- --baseline    banco já montado à mão: só registra as migrations, sem rodar
 *   ... npm run db:migrar -- --recriar     apaga e recria o banco (só aceita nome terminado em _test/_rls)
 *   ... npm run db:migrar -- --status      lista o que está aplicado/pendente e sai
 *
 * Regras:
 * - Ordem = ordem alfabética dos arquivos em db/migrations (prefixo numérico).
 * - Cada migration já traz o próprio begin/commit; o registro em
 *   `schema_migracao` só é gravado depois que o arquivo rodou inteiro.
 * - Checksum (sha256, com fim de linha normalizado — o repo é usado em
 *   Windows com autocrlf) de toda migration já aplicada é conferido a cada
 *   execução: migration aplicada não se edita, se corrige com uma nova.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

const RAIZ_DB = path.resolve(__dirname, '..', '..', 'db');
const PASTA_MIGRACOES = path.join(RAIZ_DB, 'migrations');
const NOMES_DESCARTAVEIS = /_(test|rls)$/;

function checksum(conteudo) {
  return crypto.createHash('sha256').update(conteudo.replace(/\r\n/g, '\n')).digest('hex');
}

function lerMigracoes() {
  return fs
    .readdirSync(PASTA_MIGRACOES)
    .filter((nome) => nome.endsWith('.sql'))
    .sort()
    .map((nome) => {
      const conteudo = fs.readFileSync(path.join(PASTA_MIGRACOES, nome), 'utf8');
      return { nome, conteudo, checksum: checksum(conteudo) };
    });
}

async function recriarBanco(url) {
  const alvo = new URL(url);
  const banco = alvo.pathname.slice(1);
  if (!NOMES_DESCARTAVEIS.test(banco)) {
    throw new Error(`--recriar só é aceito para banco descartável (*_test ou *_rls), não "${banco}"`);
  }
  alvo.pathname = '/postgres';
  const admin = new Client({ connectionString: alvo.toString() });
  await admin.connect();
  try {
    await admin.query(`drop database if exists "${banco}" with (force)`);
    await admin.query(`create database "${banco}"`);
  } finally {
    await admin.end();
  }
}

async function aplicarRoles(cliente) {
  const existe = await cliente.query(`select 1 from pg_roles where rolname = 'app_runtime'`);
  if (existe.rows.length > 0) return false;
  await cliente.query(fs.readFileSync(path.join(RAIZ_DB, 'roles.sql'), 'utf8'));
  return true;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const url = process.env.DATABASE_URL_MIGRACAO;
  if (!url) {
    throw new Error('Defina DATABASE_URL_MIGRACAO (conexão de dono do schema, ex.: postgres://postgres@localhost:5432/metanoia_dev)');
  }

  if (args.has('--recriar')) await recriarBanco(url);

  const cliente = new Client({ connectionString: url });
  await cliente.connect();
  try {
    if (args.has('--roles') || args.has('--recriar')) {
      if (await aplicarRoles(cliente)) console.log('roles.sql aplicado');
    }

    await cliente.query(`
      create table if not exists schema_migracao (
          nome        text primary key,
          checksum    text not null,
          aplicada_em timestamptz not null default now()
      )`);

    const aplicadas = new Map(
      (await cliente.query('select nome, checksum from schema_migracao')).rows.map((r) => [r.nome, r.checksum]),
    );
    const migracoes = lerMigracoes();

    for (const m of migracoes) {
      const registrado = aplicadas.get(m.nome);
      if (registrado && registrado !== m.checksum) {
        throw new Error(`${m.nome} foi alterada depois de aplicada (checksum diferente) — crie uma migration nova em vez de editar esta`);
      }
    }
    const conhecidas = new Set(migracoes.map((m) => m.nome));
    const orfas = [...aplicadas.keys()].filter((nome) => !conhecidas.has(nome));
    if (orfas.length > 0) {
      throw new Error(`Migrations registradas no banco mas ausentes do repositório: ${orfas.join(', ')}`);
    }

    const pendentes = migracoes.filter((m) => !aplicadas.has(m.nome));

    if (args.has('--status')) {
      for (const m of migracoes) console.log(`${aplicadas.has(m.nome) ? 'aplicada ' : 'PENDENTE '} ${m.nome}`);
      return;
    }

    if (args.has('--baseline')) {
      if (aplicadas.size > 0) throw new Error('--baseline só faz sentido num banco sem nenhuma migration registrada');
      for (const m of migracoes) {
        await cliente.query('insert into schema_migracao (nome, checksum) values ($1, $2)', [m.nome, m.checksum]);
      }
      console.log(`baseline: ${migracoes.length} migrations registradas como já aplicadas`);
      return;
    }

    if (aplicadas.size === 0 && pendentes.length > 0) {
      const montadoAMao = await cliente.query(`select to_regclass('public.organizacao') is not null as existe`);
      if (montadoAMao.rows[0].existe) {
        throw new Error('O schema já existe mas não há registro de migrations — confira se está tudo aplicado e rode com --baseline');
      }
    }

    for (const m of pendentes) {
      process.stdout.write(`aplicando ${m.nome} ... `);
      await cliente.query(m.conteudo);
      await cliente.query('insert into schema_migracao (nome, checksum) values ($1, $2)', [m.nome, m.checksum]);
      console.log('ok');
    }
    console.log(pendentes.length === 0 ? 'nada pendente' : `${pendentes.length} migration(s) aplicada(s)`);
  } finally {
    await cliente.end();
  }
}

main().catch((erro) => {
  console.error(`ERRO: ${erro.message}`);
  process.exit(1);
});
