/**
 * Confere a planilha real contra o mapa do layout (src/sheets/layout.ts), só lendo.
 * Uso: GOOGLE_SHEET_ID=... npm run validate:sheet
 */
import 'dotenv/config';
import { ClientePlanilha } from '../src/sheets/cliente.ts';
import { RepositorioFichas } from '../src/sheets/repositorio.ts';

const planilhaId = process.env.GOOGLE_SHEET_ID;
if (!planilhaId) {
  console.error('Defina GOOGLE_SHEET_ID.');
  process.exit(1);
}

const api = new ClientePlanilha({
  planilhaId,
  arquivoCredenciais: process.env.GOOGLE_CREDENTIALS_FILE ?? 'root/google.json',
  somenteLeitura: true,
});
const repo = new RepositorioFichas(api);

const abas = await repo.listarPersonagens();
const problemas = await repo.validarAbas();
for (const { aba, avisos } of problemas) {
  for (const aviso of avisos) console.warn(`aviso — ${aba}: ${aviso}`);
}
for (const nome of await repo.listarGuildas()) {
  const guilda = await repo.buscarGuilda(nome);
  for (const aviso of guilda.avisos) console.warn(`aviso — ${nome}: ${aviso}`);
}
console.log(`${abas.length} fichas conferidas, ${problemas.length} com avisos.`);
