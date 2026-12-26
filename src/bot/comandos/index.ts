import type { Comando } from '../comando.ts';
import { ajudaCmd } from './ajuda.ts';
import { comandosCatalogo } from './catalogo.ts';
import { comandosDados } from './dados.ts';
import { fichaCmd } from './ficha.ts';
import { iaCmd } from './ia.ts';
import { inventarioCmd } from './inventario.ts';
import { mesaCmd } from './mesaVtt.ts';
import { iniciativaCmd } from './iniciativa.ts';
import { configurarCmd } from './mesa.ts';
import { mestreCmd } from './mestre.ts';
import { oraculoCmd } from './oraculo.ts';
import { guildaCmd, personagemCmd, vinculoCmd } from './vinculos.ts';

export { ajudaCmd };

export const COMANDOS: readonly Comando[] = [
  ajudaCmd,
  ...comandosDados,
  fichaCmd,
  inventarioCmd,
  personagemCmd,
  vinculoCmd,
  mestreCmd,
  guildaCmd,
  ...comandosCatalogo,
  iniciativaCmd,
  mesaCmd,
  oraculoCmd,
  iaCmd,
  configurarCmd,
];
