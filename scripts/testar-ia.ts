/**
 * Testa as chaves de IA do .env com o mesmo seletor de modelos e os mesmos prompts do Oráculo.
 * No bot, cada pessoa cadastra a própria chave com /ia chave; este script é só para
 * conferir credenciais localmente.
 *
 *   npm run ia:testar                 # testa todos os provedores com chave no .env
 *   npm run ia:testar -- azure        # só um
 *
 * Variáveis: GEMINI_API_KEY, ANTHROPIC_API_KEY, AZURE_OPENAI_API_KEY + AZURE_OPENAI_ENDPOINT.
 * Opcionais (modelo preferido; sem eles a escolha é automática): GEMINI_MODEL, ANTHROPIC_MODEL,
 * AZURE_OPENAI_DEPLOYMENT.
 */
import 'dotenv/config';
import { carregarCatalogo } from '../src/core/catalogo.ts';
import { carregarConhecimento } from '../src/oraculo/conhecimento.ts';
import { montarPrompt } from '../src/oraculo/prompt.ts';
import {
  criarProvedor,
  ErroProvedor,
  ProvedorAutomatico,
  type Credenciais,
  type NomeProvedor,
} from '../src/oraculo/provedores/index.ts';

const PERGUNTA = 'Como funciona um teste de furtividade? Responda em poucas linhas.';

async function testar(
  nome: NomeProvedor,
  cred: Credenciais,
  modelo: string | null,
): Promise<boolean> {
  console.log(`\n=== ${nome} (${modelo ? `preferido: ${modelo}` : 'escolha automática'}) ===`);
  try {
    const provedor = criarProvedor(nome, cred, modelo);
    await provedor.testar();
    console.log('chave válida');
    if (provedor instanceof ProvedorAutomatico) {
      const fila = await provedor.candidatos();
      console.log(
        `ordem de tentativa (${fila.length}): ${fila.slice(0, 8).join(' → ')}${fila.length > 8 ? ' …' : ''}`,
      );
    }
    const { sistema, contexto, mensagens, plano } = await montarPrompt(
      carregarConhecimento(),
      carregarCatalogo(),
      {
        pergunta: PERGUNTA,
        acesso: 'publico',
        historico: [],
      },
    );
    const inicio = Date.now();
    const r = await provedor.gerar({
      sistema,
      contexto,
      mensagens,
      esforco: plano.esforco,
      maxTokens: 4500,
    });
    console.log(
      `resposta de ${r.modelo} em ${Date.now() - inicio} ms, ${r.tentativas ?? 1} tentativa(s)${r.cortada ? ' (cortada)' : ''}:\n`,
    );
    console.log(r.texto);
    if (r.uso) {
      console.log(
        `\ntokens: ${r.uso.entrada} de entrada (${r.uso.cache} do cache) e ${r.uso.saida} de saída`,
      );
    }
    return true;
  } catch (e) {
    const msg = e instanceof ErroProvedor ? `${e.tipo}: ${e.message}` : String(e);
    console.log(`falhou — ${msg}`);
    return false;
  }
}

const filtro = process.argv[2];
const env = process.env;
const testes: [NomeProvedor, Credenciais | null, string | undefined][] = [
  ['google', env.GEMINI_API_KEY ? { chave: env.GEMINI_API_KEY } : null, env.GEMINI_MODEL],
  [
    'anthropic',
    env.ANTHROPIC_API_KEY ? { chave: env.ANTHROPIC_API_KEY } : null,
    env.ANTHROPIC_MODEL,
  ],
  [
    'azure',
    env.AZURE_OPENAI_API_KEY && env.AZURE_OPENAI_ENDPOINT
      ? { chave: env.AZURE_OPENAI_API_KEY, endpoint: env.AZURE_OPENAI_ENDPOINT }
      : null,
    env.AZURE_OPENAI_DEPLOYMENT,
  ],
];

let ok = true;
let algum = false;
for (const [nome, cred, modelo] of testes) {
  if (!cred || (filtro && filtro !== nome)) continue;
  algum = true;
  ok = (await testar(nome, cred, modelo || null)) && ok;
}
if (!algum) console.log('nenhuma chave de IA no .env');
process.exitCode = ok && algum ? 0 : 1;
