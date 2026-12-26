import { randomBytes } from 'node:crypto';
import type { Servicos } from '../src/bot/servicos.ts';
import { carregarCatalogo } from '../src/core/catalogo.ts';
import { Cofre } from '../src/oraculo/cofre.ts';
import { carregarConhecimento } from '../src/oraculo/conhecimento.ts';
import { Oraculo } from '../src/oraculo/index.ts';
import type { Pedido } from '../src/oraculo/provedores/tipos.ts';
import { RepositorioFichas } from '../src/sheets/repositorio.ts';
import type { Armazenamento } from '../src/storage/index.ts';
import type { PlanilhaFalsa } from './planilhaFalsa.ts';

export const calado = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

export interface PedidoFeito {
  chave: string;
  tudo: string;
}

export function servicosFalsos(dados: Armazenamento, planilha: PlanilhaFalsa, resposta: string) {
  const catalogo = carregarCatalogo();
  const pedidos: PedidoFeito[] = [];
  const oraculo = new Oraculo({
    base: carregarConhecimento(),
    catalogo,
    dados,
    cofre: new Cofre(dados.db, randomBytes(32)),
    limites: { esperaMs: 0, porDia: 50, maxTokens: 1000 },
    fabrica: (nome, cred) => ({
      nome,
      gerar: (p: Pedido) => {
        pedidos.push({ chave: cred.chave, tudo: JSON.stringify(p) });
        return Promise.resolve({ texto: resposta, cortada: false, modelo: 'ia-de-teste' });
      },
      testar: () => Promise.resolve(),
    }),
  });
  const fichas = new RepositorioFichas(planilha);
  const servicos = {
    env: { DISCORD_GUILD_ID: 'g1' },
    log: calado,
    catalogo,
    dados,
    oraculo,
    fichas: () => fichas,
  } as unknown as Servicos;
  return { servicos, pedidos };
}
