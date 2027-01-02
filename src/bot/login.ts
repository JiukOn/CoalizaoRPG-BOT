import { randomBytes } from 'node:crypto';
import type { PedidoDeLogin, RespostaDoLogin } from '@coalizao/compartilhado/mensagens.ts';
import type { MesaVtt } from '../storage/mesasVtt.ts';
import type { Servicos } from './servicos.ts';

export type Login =
  | { situacao: 'certo'; aba: string }
  | { situacao: 'errado'; restam: number }
  | { situacao: 'conta_travada'; espera: number }
  | { situacao: 'ficha_travada'; aba: string };

interface Tentativa {
  guildId: string;
  quem: string;
  personagem: string;
  credencial: string;
}

export async function conferirLogin(
  s: Servicos,
  { guildId, quem, personagem, credencial }: Tentativa,
): Promise<Login> {
  const { acessos, auditoria } = s.dados;
  const espera = acessos.bloqueio(guildId, quem);
  if (espera > 0) return { situacao: 'conta_travada', espera };
  const nome = personagem.trim();
  const aba = nome ? await s.fichas(guildId).encontrarAba(nome) : undefined;
  if (aba && acessos.bloqueioDaFicha(guildId, aba) > 0) return { situacao: 'ficha_travada', aba };
  const certo = acessos.conferir(guildId, aba ?? nome, credencial);
  if (aba && certo) {
    acessos.acertou(guildId, quem);
    return { situacao: 'certo', aba };
  }
  const restam = acessos.falhou(guildId, quem, aba);
  if (aba && acessos.bloqueioDaFicha(guildId, aba) > 0) {
    auditoria.registrar({ guildId, usuarioId: quem, acao: 'vinculo.travado', alvo: aba });
    s.log.warn('login de personagem travado por excesso de tentativas', { guild: guildId, aba });
  }
  return { situacao: 'errado', restam };
}

export async function entrarPelaMesa(
  s: Servicos,
  mesa: MesaVtt,
  { usuario, senha, origem }: PedidoDeLogin,
): Promise<Omit<RespostaDoLogin, 'type' | 'pedido'>> {
  const login = await conferirLogin(s, {
    guildId: mesa.guildId,
    quem: `vtt:${origem}`,
    personagem: usuario,
    credencial: senha,
  });
  if (login.situacao === 'errado') return { situacao: 'errado' };
  if (login.situacao !== 'certo') return { situacao: 'travado' };
  const { aba } = login;
  const [dono, outro] = s.dados.vinculos.donosDe(mesa.guildId, aba);
  if (!dono || outro) return { situacao: 'certo', personagem: aba };
  const conta = randomBytes(24).toString('base64url');
  s.dados.mesas.registrarEntrada(mesa.mesa, dono.usuarioId, aba, conta);
  return { situacao: 'certo', personagem: aba, conta };
}
