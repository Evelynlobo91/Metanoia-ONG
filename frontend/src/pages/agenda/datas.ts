/** `<input type="datetime-local">` trabalha com hora local sem fuso ("2026-10-16T14:30"); o backend guarda timestamptz — converte nos dois sentidos aqui, num lugar só. */
export function isoParaInputLocal(iso: string): string {
  const data = new Date(iso);
  const deslocado = new Date(data.getTime() - data.getTimezoneOffset() * 60_000);
  return deslocado.toISOString().slice(0, 16);
}

export function inputLocalParaIso(valor: string): string {
  return new Date(valor).toISOString();
}

export function formatarDataHora(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

/** Início do dia de hoje no fuso local, em ISO — filtro padrão da agenda ("de hoje em diante"). */
export function hojeIso(): string {
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  return hoje.toISOString();
}
