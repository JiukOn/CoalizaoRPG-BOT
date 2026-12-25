import { Routes, type REST } from 'discord.js';
import { COMANDOS } from './comandos/index.ts';

export async function registrarComandos(
  rest: Pick<REST, 'put'>,
  aplicacaoId: string,
  servidorId: string | undefined,
): Promise<number> {
  const rota = servidorId
    ? Routes.applicationGuildCommands(aplicacaoId, servidorId)
    : Routes.applicationCommands(aplicacaoId);
  const registrados = (await rest.put(rota, { body: COMANDOS.map((c) => c.dados) })) as unknown[];
  return registrados.length;
}
