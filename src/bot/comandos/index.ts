import { InteractionContextType, SlashCommandBuilder } from 'discord.js';
import { EFEMERO, type Comando } from '../comando.ts';
import { embed } from '../visual.ts';
import { comandosCatalogo } from './catalogo.ts';
import { comandosDados } from './dados.ts';
import { fichaCmd } from './ficha.ts';
import { configurarCmd, iniciativaCmd } from './mesa.ts';
import { oraculoCmd } from './oraculo.ts';
import { guildaCmd, mestreCmd, personagemCmd, vinculoCmd } from './vinculos.ts';

const SECOES: [string, string[]][] = [
  ['🎲 Dados e testes', ['/rolar', '/teste', '/investigar', '/furtividade', '/iniciativa']],
  ['📜 Fichas', ['/ficha ver', '/ficha editar', '/ficha criar', '/personagem', '/guilda']],
  ['📚 Consulta', ['/item', '/habilidade', '/efeito', '/lista', '/oraculo']],
  [
    '🛡️ Mestre e admin',
    ['/vinculo', '/mestre', '/ficha atributo', '/ficha historico', '/configurar'],
  ],
];

export const ajudaCmd: Comando = {
  dados: new SlashCommandBuilder()
    .setName('ajuda')
    .setDescription('Lista os comandos do bot')
    .setContexts(InteractionContextType.Guild)
    .toJSON(),
  async executar(i) {
    const e = embed('Coalizão — comandos').setDescription(
      'Para usar seus atributos nos testes, entre com seu personagem usando `/personagem entrar` e o código que o mestre te passou. Também dá para pedir com `/personagem pedir` ou criar um com `/ficha criar`.',
    );
    for (const [nome, cmds] of SECOES) e.addFields({ name: nome, value: cmds.join(' · ') });
    await i.reply({ embeds: [e], ...EFEMERO });
  },
};

export const COMANDOS: readonly Comando[] = [
  ajudaCmd,
  ...comandosDados,
  fichaCmd,
  personagemCmd,
  vinculoCmd,
  mestreCmd,
  guildaCmd,
  ...comandosCatalogo,
  iniciativaCmd,
  oraculoCmd,
  configurarCmd,
];
