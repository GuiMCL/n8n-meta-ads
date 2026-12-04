import { createHash } from 'node:crypto';

export class InputError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
export function text(value, name, max = 2000) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new InputError(`${name}: valor obrigatório (até ${max} caracteres).`);
  return value.trim();
}
export function uuid(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value)) throw new InputError('Identificador inválido.');
  return value;
}
export function httpsUrl(value) {
  let url;
  try { url = new URL(text(value, 'URL', 2048)); } catch { throw new InputError('Informe uma URL HTTPS válida.'); }
  if (url.protocol !== 'https:' || url.username || url.password || !url.hostname.includes('.') || /^(localhost|.*\.localhost|.*\.local)$/.test(url.hostname) || /^[\d.]+$/.test(url.hostname) || url.hostname.includes(':')) throw new InputError('Informe um endereço público HTTPS sem credenciais.');
  // This URL is passed as ad destination, NEVER fetched by this backend.
  return url.href;
}
export function briefing(body) {
  const budget = Number(body.orcamento_diario);
  if (!Number.isFinite(budget) || budget < 10 || budget > 1000) throw new InputError('Orçamento diário deve estar entre R$ 10 e R$ 1.000.');
  return { nome: text(body.nome, 'Nome', 160), produto: text(body.produto, 'Produto'), url: httpsUrl(body.url), publico: text(body.publico, 'Público'), orcamento_diario: budget, tipo_midia: 'image' };
}
export function brandInput(body) {
  return { name: text(body.name, 'Marca', 120), tone: text(body.tone, 'Tom de comunicação'), facts: text(body.facts, 'Informações comerciais', 8000), colors: text(body.colors, 'Cores', 300) };
}
export function requestDigest(operation, payload) {
  return createHash('sha256').update(JSON.stringify({ operation, payload })).digest('hex');
}
export function idempotencyKey(value) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{16,128}$/.test(value)) throw new InputError('Idempotency-Key obrigatório (16–128 caracteres).');
  return value;
}
export function actionBody(action, body) {
  if (!['approve', 'activate'].includes(action)) throw new InputError('Operação indisponível.', 404);
  if (action === 'activate' && body.confirmation !== 'ATIVAR COM GASTOS') throw new InputError('Confirmação explícita de gastos obrigatória.');
  if (action === 'approve' && body.confirmation !== 'CRIAR PAUSADA') throw new InputError('Aprovação explícita obrigatória.');
  return action === 'approve' ? { aprovar: true } : { ativar: true };
}
