import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { entrarPelaMesa } from '../src/bot/login.ts';
import type { Servicos } from '../src/bot/servicos.ts';
import { abrirArmazenamento, type Armazenamento } from '../src/storage/index.ts';
import type { MesaVtt } from '../src/storage/mesasVtt.ts';
import { PlanilhaFalsa } from './planilhaFalsa.ts';
import { servicosFalsos } from './servicosFalsos.ts';

const mesa: MesaVtt = {
  mesa: 'mesa',
  nome: 'Quinta',
  webhookId: '1',
  webhookToken: 't',
  mensagemId: '2',
  chave: 'k',
  guildId: 'g1',
  canalId: 'c',
  criadoPor: 'mestre',
};
const SENHA = 'lua#2027';

let dados: Armazenamento;
let servicos: Servicos;

beforeEach(() => {
  dados = abrirArmazenamento(':memory:');
  dados.mesas.guardar(mesa);
  dados.acessos.definirSenha('g1', 'Ana', SENHA, 'mestre');
  ({ servicos } = servicosFalsos(dados, new PlanilhaFalsa().criar('Ana').criar('Bruno'), ''));
});
afterEach(() => {
  dados.fechar();
});

const entrar = (usuario: string, senha: string, origem = 'casa') =>
  entrarPelaMesa(servicos, mesa, { type: 'bot_login', pedido: '1', usuario, senha, origem });

describe('login da mesa com o usuário e a senha do Discord', () => {
  it('aceita a senha da ficha e reconhece a conta ligada a ela', async () => {
    expect(await entrar('ÁNA', SENHA)).toEqual({ situacao: 'certo', personagem: 'Ana' });
    dados.vinculos.aprovar('g1', 'u1', 'Ana', 'mestre');
    const { conta } = await entrar('ana', SENHA);
    expect(dados.mesas.quemEntrou('mesa', conta ?? '')).toEqual({
      usuarioId: 'u1',
      personagem: 'Ana',
    });
    dados.vinculos.aprovar('g1', 'u2', 'Ana', 'mestre');
    expect(await entrar('ana', SENHA)).toEqual({ situacao: 'certo', personagem: 'Ana' });
  });

  it('aceita o código do mestre e recusa o que foi trocado ou apagado', async () => {
    const codigo = dados.acessos.gerar('g1', 'Ana', 'mestre');
    expect((await entrar('Ana', codigo.toLowerCase())).situacao).toBe('certo');
    expect((await entrar('Ana', SENHA)).situacao).toBe('errado');
    dados.acessos.revogar('g1', 'Ana');
    expect((await entrar('Ana', codigo)).situacao).toBe('errado');
    expect((await entrar('Bruno', SENHA)).situacao).toBe('errado');
    expect((await entrar('Ninguém', SENHA)).situacao).toBe('errado');
  });

  it('trava quem erra muito sem travar quem está em outro lugar', async () => {
    for (let n = 0; n < 5; n++) expect((await entrar('Ana', `x${n}`)).situacao).toBe('errado');
    expect((await entrar('Ana', SENHA)).situacao).toBe('travado');
    expect((await entrar('Ana', SENHA, 'outra')).situacao).toBe('certo');
  });
});
