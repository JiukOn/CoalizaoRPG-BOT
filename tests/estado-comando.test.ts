import { describe, expect, it } from 'vitest';
import { carregarCatalogo } from '../src/core/catalogo.ts';
import { carregarConhecimento } from '../src/oraculo/conhecimento.ts';
import { montarPrompt } from '../src/oraculo/prompt.ts';

const base = carregarConhecimento();
const catalogo = carregarCatalogo();

describe('regras de domínio e capítulo novo do livro chegam ao Oráculo', () => {
  const casos: [string, string][] = [
    ['quantos pontos de comando eu tenho?', 'soma do Bônus de INT + Bônus de CRM'],
    ['quanto custa mobilizar o exército?', 'Mobilização de Guerra (3 PC)'],
    ['quantas rações minha tropa come por dia?', 'Médio (1 m a 3 m): 1 ração por dia'],
    ['o que acontece se eu ficar longe do meu domínio?', '1d20 + Bônus de CRM ou INT > 12'],
    ['como funciona o edito de celebração?', '10% da tropa'],
    ['como mando soldados espionar?', 'Rede de Informação (2 PC)'],
    ['como funciona a dissidência?', 'cisão traumática'],
    ['como formar um conselho entre dois domínios?', 'pelo menos 2 representantes'],
    ['como o Fifo conheceu o Mório?', 'Contrato de Sangue estava desbloqueada'],
    ['qual era o trabalho do Ethan na Cidade dos Porcos?', 'como garçom e faxineiro'],
    ['o que é a tumba dos ascendentes?', 'Tumba dos Ascendentes'],
    ['como o Fifo domou o Mório?', 'Contrato de Sangue estava desbloqueada'],
  ];
  it.each(casos)('%s', async (pergunta, esperado) => {
    const r = await montarPrompt(base, catalogo, { pergunta, acesso: 'publico', historico: [] });
    expect(r.contexto).toContain(esperado);
  });
});
