import { acharCombatente, type Combate, type Combatente } from '../core/combate.ts';
import type { EstadoIniciativa } from '../storage/registros.ts';
import {
  filtrarNomes,
  responderOpcoes,
  type Autocompletar,
  type Botao,
  type Interacao,
} from './comando.ts';
import { ErroUsuario } from './erros.ts';
import type { Servicos } from './servicos.ts';
import type { MesaDoCanal } from '../vtt/ligacoes.ts';

type NoCanal = { guildId: string; channelId: string | null };

export function mesaDoCombate(i: NoCanal, s: Servicos): MesaDoCanal | undefined {
  if (!i.channelId) return undefined;
  const mesa = s.mesasVtt.doCanal(i.guildId, i.channelId);
  if (!mesa || mesa.combate) return mesa;
  return s.dados.iniciativas.obter(i.guildId, i.channelId) ? undefined : mesa;
}

function nomesNoCombate(i: NoCanal, s: Servicos): string[] {
  const mesa = mesaDoCombate(i, s);
  if (mesa) {
    return (mesa.combate?.participantes ?? []).filter((p) => !p.oculto).map((p) => p.nome);
  }
  const e = i.channelId ? s.dados.iniciativas.obter(i.guildId, i.channelId) : undefined;
  return (e?.participantes ?? []).map((p) => p.nome);
}

export function combateDoCanal(i: Interacao | Botao, s: Servicos): EstadoIniciativa {
  const e = s.dados.iniciativas.obter(i.guildId, i.channelId);
  if (!e) {
    throw new ErroUsuario(
      'Não há combate neste canal. O mestre começa um com `/iniciativa iniciar`.',
    );
  }
  return e;
}

export function combatenteOuErro(estado: Combate, nome: string): Combatente {
  const achado = acharCombatente(estado.participantes, nome);
  if (!achado) throw new ErroUsuario('Não há ninguém com esse nome na iniciativa.');
  return achado;
}

export async function sugerirCombatentes(i: Autocompletar, s: Servicos): Promise<void> {
  await responderOpcoes(i, filtrarNomes(nomesNoCombate(i, s), i.options.getFocused()));
}
