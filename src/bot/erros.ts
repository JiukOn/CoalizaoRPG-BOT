import { ErroOraculo } from '../oraculo/index.ts';
import { ErroProvedor } from '../oraculo/provedores/tipos.ts';
import { ErroPlanilha } from '../sheets/cliente.ts';
import { ErroEdicao } from '../sheets/repositorio.ts';
import { ErroSenha } from '../storage/acessos.ts';
import { ErroVinculo } from '../storage/vinculos.ts';

/** Erro com mensagem pronta para o usuário (entrada inválida, falta de permissão…). */
export class ErroUsuario extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroUsuario';
  }
}

export interface MensagemErro {
  texto: string;
  /** `true` quando é um defeito do bot e deve ir para o log como erro. */
  inesperado: boolean;
}

/** Traduz qualquer erro numa mensagem segura para mostrar no Discord. */
export function mensagemDeErro(erro: unknown): MensagemErro {
  if (
    erro instanceof ErroUsuario ||
    erro instanceof ErroEdicao ||
    erro instanceof ErroVinculo ||
    erro instanceof ErroSenha
  ) {
    return { texto: erro.message, inesperado: false };
  }
  if (erro instanceof ErroOraculo) return { texto: erro.message, inesperado: false };
  if (erro instanceof ErroProvedor) return { texto: erro.message, inesperado: false };
  if (erro instanceof ErroPlanilha) {
    return { texto: erro.message, inesperado: erro.tipo === 'invalido' };
  }
  return {
    texto:
      'Algo deu errado aqui do lado do bot. Tente de novo, e se continuar acontecendo, avise o mestre.',
    inesperado: true,
  };
}
