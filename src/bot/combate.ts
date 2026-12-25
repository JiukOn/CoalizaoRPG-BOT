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
  const e = i.channelId ? s.dados.iniciativas.obter(i.guildId, i.channelId) : undefined;
  await responderOpcoes(
    i,
    filtrarNomes(
      (e?.participantes ?? []).map((p) => p.nome),
      i.options.getFocused(),
    ),
  );
}
