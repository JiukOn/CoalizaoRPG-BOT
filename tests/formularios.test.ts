import { ComponentType, type ModalBuilder } from 'discord.js';
import { describe, expect, it } from 'vitest';
import type { Comando } from '../src/bot/comando.ts';
import { personagemCmd, vinculoCmd } from '../src/bot/comandos/vinculos.ts';

type Interacao = Parameters<Comando['executar']>[0];
type Servicos = Parameters<Comando['executar']>[1];

async function abrir(comando: Comando, sub: string) {
  const abertos: ModalBuilder[] = [];
  const interacao = {
    guildId: '1',
    user: { id: '2' },
    member: { permissions: { has: () => true }, roles: { cache: new Map() } },
    options: { getSubcommand: () => sub, getString: () => null },
    showModal: (m: ModalBuilder) => {
      abertos.push(m);
      return Promise.resolve();
    },
  } as unknown as Interacao;
  const servicos = {
    dados: {
      servidores: { obter: () => undefined },
      vinculos: { ativo: () => ({ aba: 'Ravi' }) },
    },
  } as unknown as Servicos;
  await comando.executar(interacao, servicos);
  const modal = abertos[0]?.toJSON();
  if (!modal) throw new Error('o comando não abriu um formulário');
  return {
    id: modal.custom_id,
    campos: modal.components.map((c) => {
      if (c.type !== ComponentType.Label || c.component.type !== ComponentType.TextInput) {
        throw new Error('campo fora do formato esperado');
      }
      return [c.component.custom_id, c.label, c.component.required];
    }),
  };
}

const SENHAS = [
  ['nova', 'Nova senha', true],
  ['confirmar', 'Repita a nova senha', true],
];
const PERSONAGEM = ['personagem', 'Personagem (nome da ficha)', true];

describe('formulários de acesso', () => {
  it('/personagem entrar pede o personagem e o código', async () => {
    const { id, campos } = await abrir(personagemCmd, 'entrar');
    expect(id).toMatch(/^personagem.entrar$/);
    expect(campos).toEqual([PERSONAGEM, ['codigo', 'Código de acesso ou senha', true]]);
  });

  it('/personagem senha pede a senha duas vezes', async () => {
    const { id, campos } = await abrir(personagemCmd, 'senha');
    expect(id).toMatch(/^personagem.senha$/);
    expect(campos).toEqual(SENHAS);
  });

  it('/vinculo senha pede o personagem e a senha duas vezes', async () => {
    const { id, campos } = await abrir(vinculoCmd, 'senha');
    expect(id).toMatch(/^vinculo.senha$/);
    expect(campos).toEqual([PERSONAGEM, ...SENHAS]);
  });
});
