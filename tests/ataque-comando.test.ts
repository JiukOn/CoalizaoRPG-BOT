import { describe, expect, it } from 'vitest';
import { atacarCmd, furtividadeCmd } from '../src/bot/comandos/dados.ts';

type Opcoes = Record<string, string | number | boolean>;

async function usar(cmd: typeof atacarCmd, opcoes: Opcoes): Promise<string> {
  const respostas: unknown[] = [];
  const pegar = (nome: string) => opcoes[nome] ?? null;
  const interacao = {
    guildId: 'g',
    user: { id: 'u' },
    member: { displayName: 'Mestre' },
    options: { getString: pegar, getInteger: pegar, getBoolean: pegar },
    reply: (m: unknown) => Promise.resolve(respostas.push(m)),
    editReply: (m: unknown) => Promise.resolve(respostas.push(m)),
  };
  await cmd.executar(interacao as never, { mesasVtt: { doCanal: () => undefined } } as never);
  return JSON.stringify(respostas);
}

describe('/atacar', () => {
  it.each([
    ['corpo-a-corpo', 'Força', 'Força'],
    ['distancia', 'Precisão', 'Força'],
    ['energetico', 'Energia', 'Resiliência'],
  ])('%s usa %s contra %s', async (tipo, ataque, defesa) => {
    const texto = await usar(atacarCmd, { tipo, alvo: 2, bônus: 3 });
    expect(texto).toContain(`**Você** (${ataque})`);
    expect(texto).toContain(`**Alvo** (${defesa})`);
  });

  it('troca a defesa por Destreza quando o alvo esquiva', async () => {
    const texto = await usar(atacarCmd, { tipo: 'energetico', alvo: 2, bônus: 3, esquiva: true });
    expect(texto).toContain('**Alvo** (Destreza)');
  });
});

describe('/furtividade', () => {
  it('aceita observador ou dificuldade, nunca os dois nem nenhum', async () => {
    const base = { atributo: 'DEX', bônus: 1 };
    expect(await usar(furtividadeCmd, { ...base, observador: 2 })).toContain('**Observador**');
    expect(await usar(furtividadeCmd, { ...base, dificuldade: 12 })).toContain(
      'dificuldade **12**',
    );
    await expect(usar(furtividadeCmd, base)).rejects.toThrow('Preencha só um');
    await expect(usar(furtividadeCmd, { ...base, observador: 2, dificuldade: 12 })).rejects.toThrow(
      'Preencha só um',
    );
  });
});
