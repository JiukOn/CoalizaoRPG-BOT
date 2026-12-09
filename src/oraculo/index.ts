import type { Catalogo } from '../core/catalogo.ts';
import type { Ficha } from '../core/ficha.ts';
import type { Armazenamento } from '../storage/index.ts';
import type { Cofre } from './cofre.ts';
import type { Acesso, BaseConhecimento } from './conhecimento.ts';
import { montarPrompt } from './prompt.ts';
import {
  criarProvedor,
  PROVEDORES,
  type Credenciais,
  type Imagem,
  type NomeProvedor,
  type Provedor,
  type Resposta,
} from './provedores/index.ts';

/** Nome do segredo na tabela `segredos`. */
export const SEGREDO_IA = 'ia';

export interface LimitesOraculo {
  /** Intervalo mínimo entre perguntas do mesmo usuário. */
  esperaMs: number;
  /** Perguntas por servidor por dia (UTC). */
  porDia: number;
  maxTokens: number;
}

export const LIMITES_PADRAO: LimitesOraculo = { esperaMs: 20_000, porDia: 150, maxTokens: 1200 };

export type FabricaProvedor = (
  nome: NomeProvedor,
  cred: Credenciais,
  modelo: string | null,
) => Provedor;

export class ErroOraculo extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroOraculo';
  }
}

export interface Pergunta {
  guildId: string;
  usuarioId: string;
  texto: string;
  acesso: Acesso;
  ficha?: Ficha;
  imagem?: Imagem;
}

export function ehProvedor(nome: string | null | undefined): nome is NomeProvedor {
  return (PROVEDORES as readonly string[]).includes(nome ?? '');
}

export class Oraculo {
  private readonly ultimaPergunta = new Map<string, number>();
  private readonly usoDiario = new Map<string, number>();

  private readonly base: BaseConhecimento;
  private readonly catalogo: Catalogo;
  private readonly dados: Armazenamento;
  private readonly cofre: Cofre | null;
  private readonly limites: LimitesOraculo;
  private readonly fabrica: FabricaProvedor;
  private readonly agora: () => number;

  constructor(o: {
    base: BaseConhecimento;
    catalogo: Catalogo;
    dados: Armazenamento;
    cofre: Cofre | null;
    limites?: LimitesOraculo;
    fabrica?: FabricaProvedor;
    agora?: () => number;
  }) {
    this.base = o.base;
    this.catalogo = o.catalogo;
    this.dados = o.dados;
    this.cofre = o.cofre;
    this.limites = o.limites ?? LIMITES_PADRAO;
    this.fabrica = o.fabrica ?? criarProvedor;
    this.agora = o.agora ?? Date.now;
  }

  /** Guarda as credenciais do servidor (cifradas). */
  get cofreAtivo(): Cofre | null {
    return this.cofre;
  }

  criarProvedor(nome: NomeProvedor, cred: Credenciais, modelo: string | null): Provedor {
    return this.fabrica(nome, cred, modelo);
  }

  /** O bot tem chave mestra configurada (sem ela não dá para guardar chaves). */
  get disponivel(): boolean {
    return this.cofre !== null;
  }

  /** Provedor configurado para o servidor, ou null. */
  provedorDo(guildId: string): Provedor | null {
    if (!this.cofre) return null;
    const cfg = this.dados.servidores.obter(guildId);
    if (!ehProvedor(cfg?.provedorIa)) return null;
    const cred = this.cofre.ler(guildId, SEGREDO_IA);
    if (!cred) return null;
    return this.fabrica(cfg.provedorIa, cred, cfg.modeloIa ?? null);
  }

  /** Verifica espera e cota sem consumir. Lança ErroOraculo com a mensagem para o usuário. */
  private verificarLimites(guildId: string, usuarioId: string): string {
    const agora = this.agora();
    const chaveUsuario = `${guildId}|${usuarioId}`;
    const ultima = this.ultimaPergunta.get(chaveUsuario);
    if (ultima !== undefined && agora - ultima < this.limites.esperaMs) {
      const s = Math.ceil((this.limites.esperaMs - (agora - ultima)) / 1000);
      throw new ErroOraculo(
        `O Oráculo ainda medita sobre sua última pergunta. Tente de novo em ${s}s.`,
      );
    }
    const chaveDia = `${guildId}|${new Date(agora).toISOString().slice(0, 10)}`;
    if ((this.usoDiario.get(chaveDia) ?? 0) >= this.limites.porDia) {
      throw new ErroOraculo(
        'O Oráculo já respondeu perguntas demais hoje neste servidor. Volte amanhã.',
      );
    }
    return chaveDia;
  }

  async perguntar(p: Pergunta): Promise<Resposta> {
    const provedor = this.provedorDo(p.guildId);
    if (!provedor) {
      throw new ErroOraculo(
        'O Oráculo ainda não foi despertado neste servidor. Um administrador precisa usar `/configurar ia`.',
      );
    }
    const chaveDia = this.verificarLimites(p.guildId, p.usuarioId);
    this.ultimaPergunta.set(`${p.guildId}|${p.usuarioId}`, this.agora());
    this.usoDiario.set(chaveDia, (this.usoDiario.get(chaveDia) ?? 0) + 1);

    const historico = this.dados.memoria.historico(p.guildId, p.usuarioId).map((m) => ({
      papel: m.papel === 'usuario' ? ('usuario' as const) : ('assistente' as const),
      texto: m.texto,
    }));
    const { sistema, mensagens } = montarPrompt(this.base, this.catalogo, {
      pergunta: p.texto,
      acesso: p.acesso,
      historico,
      ...(p.ficha ? { ficha: p.ficha } : {}),
    });
    const resposta = await provedor.gerar({
      sistema,
      mensagens,
      maxTokens: this.limites.maxTokens,
      ...(p.imagem ? { imagem: p.imagem } : {}),
    });
    this.dados.memoria.adicionar(p.guildId, p.usuarioId, 'usuario', p.texto);
    this.dados.memoria.adicionar(p.guildId, p.usuarioId, 'oraculo', resposta.texto);
    return resposta;
  }

  /** Limpa contadores antigos (chamado na limpeza periódica). */
  limpar(): void {
    const hoje = new Date(this.agora()).toISOString().slice(0, 10);
    for (const k of this.usoDiario.keys()) if (!k.endsWith(hoje)) this.usoDiario.delete(k);
    const limite = this.agora() - this.limites.esperaMs;
    for (const [k, t] of this.ultimaPergunta) if (t < limite) this.ultimaPergunta.delete(k);
  }
}
