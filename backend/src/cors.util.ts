/**
 * Origens aceitas pelo CORS a partir de `CORS_ORIGIN` (#39/#40).
 *
 * Aceita uma lista separada por vírgula. Um `*` no lugar do primeiro rótulo do
 * host libera os subdomínios de organização (`https://*.metanoia.app`,
 * `http://*.localhost:5173`): casa exatamente UM rótulo de slug, nunca vários
 * níveis nem outro domínio que só termine parecido.
 */
export function origensCors(valor: string | undefined): Array<string | RegExp> {
  const itens = (valor ?? 'http://localhost:5173')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  return itens.map((item) => {
    if (!item.includes('*')) return item;
    const [protocolo, resto] = item.split('://');
    if (!resto?.startsWith('*.') || resto.indexOf('*', 1) !== -1) {
      throw new Error(`CORS_ORIGIN inválido: "${item}" (o curinga só pode ser o primeiro rótulo, ex.: https://*.metanoia.app)`);
    }
    const sufixo = resto.slice(2).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`^${protocolo}://[a-z0-9](?:-?[a-z0-9])*\\.${sufixo}$`);
  });
}
