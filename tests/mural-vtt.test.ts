import { expect, it, vi } from 'vitest';
import { Mural } from '../src/vtt/mural.ts';
import { calado } from './servicosFalsos.ts';

const mesa = {
  mesa: 'mesa-de-teste',
  nome: 'Quinta',
  webhookId: '123456',
  webhookToken: 'a'.repeat(60),
  mensagemId: '654321',
  chave: 'A'.repeat(43),
};

function abrir(responder: (vez: number) => Promise<Response>) {
  const publicadas: string[] = [];
  let vez = 0;
  const buscar = (async (_url: string, o: RequestInit) => {
    const resposta = await responder(++vez);
    if (resposta.ok) publicadas.push((JSON.parse(o.body as string) as { content: string }).content);
    return resposta;
  }) as typeof fetch;
  return {
    publicadas,
    vezes: () => vez,
    mural: new Mural({ mesa, log: calado, buscar, juntarMs: 2 }),
  };
}

it('não perde rolagens que chegam enquanto outras estão sendo publicadas', async () => {
  let soltar = () => {};
  const { mural, publicadas, vezes } = abrir(async (vez) => {
    if (vez === 1) await new Promise<void>((pronto) => (soltar = pronto));
    return new Response(null, { status: 204 });
  });
  mural.escrever('primeira');
  await vi.waitFor(() => {
    expect(vezes()).toBe(1);
  });
  for (let n = 1; n <= 200; n++) mural.escrever(`rolagem ${n}`);
  soltar();
  await vi.waitFor(() => {
    expect(publicadas.join('\n').split('\n')).toHaveLength(201);
  });
  expect(publicadas.join('\n')).toContain('rolagem 1\nrolagem 2\n');
  mural.parar();
});

it('tenta de novo na mesma ordem e para quando a mesa é desligada', async () => {
  const { mural, publicadas, vezes } = abrir((vez) =>
    Promise.resolve(
      vez === 1
        ? new Response(null, { status: 429, headers: { 'retry-after': '1' } })
        : new Response(null, { status: 204 }),
    ),
  );
  mural.escrever('a');
  await vi.waitFor(() => {
    expect(vezes()).toBe(1);
  });
  mural.escrever('b');
  await vi.waitFor(
    () => {
      expect(publicadas).toEqual(['a\nb']);
    },
    { timeout: 3000 },
  );
  mural.parar();
});
