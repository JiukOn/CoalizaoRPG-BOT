import type { MensagemDoBot } from '@coalizao/compartilhado/mensagens.ts';
import { expect, it } from 'vitest';
import { descansarCmd, rolarCmd } from '../src/bot/comandos/dados.ts';
import type { Comando } from '../src/bot/comando.ts';
import type { Servicos } from '../src/bot/servicos.ts';

async function usar(cmd: Comando, canal: string, opcoes: Record<string, string | boolean>) {
  const enviadas: MensagemDoBot[] = [];
  const pegar = (n: string) => opcoes[n] ?? null;
  const i = {
    guildId: 'g1',
    channelId: canal,
    user: { id: 'ana' },
    member: {
      displayName: 'Dana',
      permissions: { has: () => true },
      roles: { cache: new Map() },
    },
    options: { getString: pegar, getBoolean: pegar },
    reply: () => Promise.resolve(),
  };
  const s = {
    env: {},
    dados: {
      servidores: { obter: () => undefined },
      assumidos: { atual: () => undefined },
      vinculos: { ativo: () => ({ aba: 'Ana' }) },
    },
    mesasVtt: {
      doCanal: (_: string, id: string) =>
        id === 'mesa' ? { ligacao: { enviar: (m: MensagemDoBot) => enviadas.push(m) } } : undefined,
    },
  } as unknown as Servicos;
  await cmd.executar(i as never, s);
  return enviadas;
}

it('a rolagem pública do canal da mesa vai para o VTT, sem a formatação do Discord', async () => {
  const [m] = await usar(rolarCmd, 'mesa', { dados: '1d20+2', motivo: 'Salto' });
  expect(m).toMatchObject({ type: 'bot_rolou', quem: 'Ana' });
  expect(JSON.stringify(m)).toContain('1d20+2, para Salto');
  expect(JSON.stringify(await usar(descansarCmd, 'mesa', {}))).toContain('Descanso de Ana');
});

it('rolagem privada ou de outro canal não vai para o VTT', async () => {
  expect(await usar(rolarCmd, 'mesa', { dados: '1d20', privado: true })).toEqual([]);
  expect(await usar(rolarCmd, 'outro', { dados: '1d20' })).toEqual([]);
});
