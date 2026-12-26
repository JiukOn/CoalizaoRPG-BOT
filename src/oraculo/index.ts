import type { Catalogo } from '../core/catalogo.ts';
import type { Ficha } from '../core/ficha.ts';
import { transacao } from '../storage/banco.ts';
import type { Armazenamento } from '../storage/index.ts';
import type { Cofre, ResumoSegredo } from './cofre.ts';
import type { Acesso, BaseConhecimento } from './conhecimento.ts';
import { TOKENS_POR_TAMANHO } from './orquestrador.ts';
import { montarPrompt } from './prompt.ts';
import {
  criarProvedor,
  ordenarProvedores,
  ProvedorAutomatico,
  ProvedorCombinado,
  PROVEDORES,
  type Credenciais,
  type Imagem,
  type NomeProvedor,
  type OpcoesSeletor,
  type Provedor,
  type Resposta,
} from './provedores/index.ts';

/**
 * Nome antigo do segredo, de quando cada servidor tinha uma chave só. Só aparece nas chaves do
 * modelo por servidor, convertidas por `Oraculo.converterChavesDeServidores`.
 */
export const SEGREDO_IA = 'ia';

/** Nome do segredo de cada provedor na tabela `segredos`. */
export function segredoDe(provedor: NomeProvedor): string {
  return `ia.${provedor}`;
}

/** Provedor de um nome de segredo (`ia.google` → google), ou null. */
function provedorDoSegredo(nome: string): NomeProvedor | null {
  const p = nome.startsWith('ia.') ? nome.slice(3) : '';
  return ehProvedor(p) ? p : null;
}

/** Com mais de uma chave, cada provedor tem menos tempo, para sobrar para os outros. */
const OPCOES_COM_RESERVA: Partial<OpcoesSeletor> = { tempoTotalMs: 60_000, tentativas: 3 };

/** Chave de um provedor cadastrada por uma pessoa (sem a chave em si). */
export interface ChaveConfigurada {
  provedor: NomeProvedor;
  /** Modelo preferido deste provedor, ou null para escolha automática. */
  modelo: string | null;
  resumo: ResumoSegredo;
}

const CODIGO_INCOMPLETO = /\s*\(?\s*\b[HL]\d{0,3}$/;

export interface LimitesOraculo {
  /** Intervalo mínimo entre perguntas do mesmo usuário. */
  esperaMs: number;
  /** Perguntas por pessoa por dia (UTC). */
  porDia: number;
  /** Teto de tokens de saída; o tamanho de cada resposta vem do plano do orquestrador. */
  maxTokens: number;
}

export const LIMITES_PADRAO: LimitesOraculo = { esperaMs: 20_000, porDia: 150, maxTokens: 7_000 };

export type FabricaProvedor = (
  nome: NomeProvedor,
  cred: Credenciais,
  modelo: string | null,
  opcoes?: Partial<OpcoesSeletor>,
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
  aoReceber?: (textoAteAqui: string) => void;
}

/** Resposta para quem ainda não cadastrou chave de IA. */
export const SEM_CHAVE =
  'Você ainda não tem chave de IA. Cada pessoa usa a própria: cadastre a sua com `/ia chave`. A do Gemini é grátis; o passo a passo está em `/ajuda`, no assunto Oráculo.';

export function donoDaMemoria(usuarioId: string, acesso: Acesso): string {
  return acesso === 'mestre' ? `${usuarioId}|mestre` : usuarioId;
}

export function ehProvedor(nome: string | null | undefined): nome is NomeProvedor {
  return (PROVEDORES as readonly string[]).includes(nome ?? '');
}

export class Oraculo {
  private readonly ultimaPergunta = new Map<string, number>();
  private readonly usoDiario = new Map<string, number>();
  /** Por pessoa: provedor → até quando fica no fim da fila depois de falhar. */
  private readonly castigos = new Map<string, Map<NomeProvedor, number>>();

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
    this.fabrica =
      o.fabrica ??
      ((nome, cred, modelo, opcoes) => criarProvedor(nome, cred, modelo, opcoes ? { opcoes } : {}));
    this.agora = o.agora ?? Date.now;
  }

  /** Guarda as credenciais de cada pessoa (cifradas). */
  get cofreAtivo(): Cofre | null {
    return this.cofre;
  }

  /** Provedor de uma chave ainda não guardada, para testá-la antes de salvar. */
  criarProvedor(nome: NomeProvedor, cred: Credenciais, modelo: string | null): Provedor {
    return this.fabrica(nome, cred, modelo);
  }

  /** O bot tem chave mestra configurada (sem ela não dá para guardar chaves). */
  get disponivel(): boolean {
    return this.cofre !== null;
  }

  private castigosDe(usuarioId: string): Map<NomeProvedor, number> {
    let m = this.castigos.get(usuarioId);
    if (!m) {
      m = new Map();
      this.castigos.set(usuarioId, m);
    }
    return m;
  }

  /**
   * Converte as chaves do modelo antigo, em que cada servidor tinha as suas e todos usavam,
   * em chaves pessoais de quem as cadastrou. O provedor preferido do servidor vira o preferido
   * dessa pessoa. Se ela já tem chave própria daquele provedor, a do servidor é descartada.
   * Roda na partida do bot; sem chaves antigas, não faz nada.
   */
  converterChavesDeServidores(): { convertidas: number; descartadas: number } {
    const cofre = this.cofre;
    const total = { convertidas: 0, descartadas: 0 };
    if (!cofre) return total;
    const legados = cofre.legados();
    if (legados.length === 0) return total;
    transacao(this.dados.db, () => {
      const servidores = new Set<string>();
      for (const l of legados) {
        servidores.add(l.guildId);
        const cfg = this.dados.servidores.obter(l.guildId);
        const antiga = l.nome === SEGREDO_IA;
        const provedor = antiga
          ? ehProvedor(cfg?.provedorIa)
            ? cfg.provedorIa
            : null
          : provedorDoSegredo(l.nome);
        const dono = l.atualizadoPor;
        if (l.cred && provedor && !cofre.resumo(dono, segredoDe(provedor))) {
          const cred: Credenciais = { ...l.cred };
          if (antiga && cfg?.modeloIa) cred.modelo = cfg.modeloIa;
          cofre.guardar(dono, segredoDe(provedor), cred);
          if (cfg?.provedorIa === provedor && !this.dados.preferenciasIa.obter(dono)) {
            this.dados.preferenciasIa.definir(dono, provedor);
          }
          total.convertidas++;
        } else {
          total.descartadas++;
        }
        cofre.apagarLegado(l.guildId, l.nome);
      }
      for (const g of servidores) {
        if (this.dados.servidores.obter(g)) {
          this.dados.servidores.alterar(g, { provedorIa: null, modeloIa: null });
        }
      }
    });
    return total;
  }

  /** Credenciais de cada provedor da pessoa, na ordem padrão. */
  private credenciais(usuarioId: string): { provedor: NomeProvedor; cred: Credenciais }[] {
    const cofre = this.cofre;
    if (!cofre) return [];
    return PROVEDORES.flatMap((provedor) => {
      const cred = cofre.ler(usuarioId, segredoDe(provedor));
      return cred ? [{ provedor, cred }] : [];
    });
  }

  /** Chaves da pessoa (sem a chave em si), na ordem padrão. */
  chaves(usuarioId: string): ChaveConfigurada[] {
    const cofre = this.cofre;
    if (!cofre) return [];
    return this.credenciais(usuarioId).flatMap(({ provedor, cred }) => {
      const resumo = cofre.resumo(usuarioId, segredoDe(provedor));
      return resumo ? [{ provedor, modelo: cred.modelo ?? null, resumo }] : [];
    });
  }

  /** Credencial guardada da pessoa para um provedor, se houver. */
  credencialDe(usuarioId: string, provedor: NomeProvedor): Credenciais | null {
    return this.credenciais(usuarioId).find((c) => c.provedor === provedor)?.cred ?? null;
  }

  /** Provedor preferido da pessoa, se ela ainda tiver chave dele; null = escolha automática. */
  preferido(usuarioId: string): NomeProvedor | null {
    const p = this.dados.preferenciasIa.obter(usuarioId);
    return ehProvedor(p) && this.credenciais(usuarioId).some((c) => c.provedor === p) ? p : null;
  }

  /** Guarda (ou troca) a chave de um provedor da pessoa. Já deve ter sido testada. */
  guardarChave(usuarioId: string, provedor: NomeProvedor, cred: Credenciais): void {
    if (!this.cofre) throw new ErroOraculo('O Oráculo está desligado neste bot.');
    this.cofre.guardar(usuarioId, segredoDe(provedor), cred);
    // Uma chave nova não herda as falhas da anterior.
    this.castigosDe(usuarioId).delete(provedor);
  }

  /** Apaga a chave de um provedor (ou todas). Se era o preferido, volta para o automático. */
  removerChave(usuarioId: string, provedor: NomeProvedor | 'todas'): boolean {
    if (!this.cofre) return false;
    const alvos = provedor === 'todas' ? [...PROVEDORES] : [provedor];
    let removeu = false;
    for (const p of alvos) {
      removeu = this.cofre.apagar(usuarioId, segredoDe(p)) || removeu;
      this.castigosDe(usuarioId).delete(p);
    }
    const atual = this.dados.preferenciasIa.obter(usuarioId);
    if (atual && (provedor === 'todas' || atual === provedor)) {
      this.dados.preferenciasIa.definir(usuarioId, null);
    }
    return removeu;
  }

  /** Define o provedor tentado primeiro; null = ordem automática. Exige chave do provedor. */
  definirPreferido(usuarioId: string, provedor: NomeProvedor | null): void {
    if (provedor && !this.credenciais(usuarioId).some((c) => c.provedor === provedor)) {
      throw new ErroOraculo(
        'Cadastre a chave desse provedor primeiro. Só um provedor com chave pode ser o preferido.',
      );
    }
    this.dados.preferenciasIa.definir(usuarioId, provedor);
  }

  /** Ordem em que os provedores da pessoa serão tentados agora. */
  ordem(usuarioId: string): NomeProvedor[] {
    return ordenarProvedores(
      this.credenciais(usuarioId).map((c) => c.provedor),
      this.preferido(usuarioId),
      this.castigosDe(usuarioId),
      this.agora(),
    );
  }

  /**
   * Modelos que a chave guardada de um provedor enxerga, na ordem em que seriam tentados
   * (para o autocompletar). Devolve lista vazia se demorar mais que `limiteMs`.
   */
  async modelosDisponiveis(
    usuarioId: string,
    provedor: NomeProvedor,
    limiteMs = 2_500,
  ): Promise<string[]> {
    const cred = this.credencialDe(usuarioId, provedor);
    if (!cred) return [];
    const p = this.fabrica(provedor, cred, null);
    if (!(p instanceof ProvedorAutomatico)) return [];
    let relogio: ReturnType<typeof setTimeout> | undefined;
    const tempo = new Promise<string[]>((r) => {
      relogio = setTimeout(() => {
        r([]);
      }, limiteMs);
    });
    try {
      return await Promise.race([p.candidatos(), tempo]);
    } catch {
      return [];
    } finally {
      clearTimeout(relogio);
    }
  }

  /** Provedores da pessoa, já na ordem de tentativa, ou null se ela não tem chave. */
  provedorDo(usuarioId: string): ProvedorCombinado | null {
    const creds = this.credenciais(usuarioId);
    if (creds.length === 0) return null;
    const porNome = new Map(creds.map((c) => [c.provedor, c.cred]));
    const opcoes = creds.length > 1 ? OPCOES_COM_RESERVA : undefined;
    const provedores = this.ordem(usuarioId).flatMap((nome) => {
      const cred = porNome.get(nome);
      if (!cred) return [];
      // O nome do provedor vem do cadastro, não do adaptador (fábricas de teste usam qualquer um).
      const p = this.fabrica(nome, cred, cred.modelo ?? null, opcoes);
      const comNome: Provedor = { nome, gerar: (x) => p.gerar(x), testar: () => p.testar() };
      return [comNome];
    });
    return new ProvedorCombinado({
      provedores,
      castigos: this.castigosDe(usuarioId),
      agora: this.agora,
    });
  }

  aquecer(usuarioId: string): void {
    const [nome] = this.ordem(usuarioId);
    const cred = nome && this.credencialDe(usuarioId, nome);
    if (!cred) return;
    const p = this.fabrica(nome, cred, cred.modelo ?? null);
    if (p instanceof ProvedorAutomatico) p.modelosDisponiveis().catch(() => undefined);
  }

  /** Verifica espera e cota sem consumir. Lança ErroOraculo com a mensagem para o usuário. */
  verificarLimites(guildId: string, usuarioId: string): string {
    const agora = this.agora();
    const chaveUsuario = `${guildId}|${usuarioId}`;
    const ultima = this.ultimaPergunta.get(chaveUsuario);
    if (ultima !== undefined && agora - ultima < this.limites.esperaMs) {
      const s = Math.ceil((this.limites.esperaMs - (agora - ultima)) / 1000);
      throw new ErroOraculo(
        `O Oráculo ainda medita sobre sua última pergunta. Tente de novo em ${s} segundos.`,
      );
    }
    const chaveDia = `${usuarioId}|${new Date(agora).toISOString().slice(0, 10)}`;
    if ((this.usoDiario.get(chaveDia) ?? 0) >= this.limites.porDia) {
      throw new ErroOraculo('Você já fez perguntas demais ao Oráculo hoje. Volte amanhã.');
    }
    return chaveDia;
  }

  async perguntar(p: Pergunta): Promise<Resposta> {
    // Cada pessoa usa a própria chave: ninguém gasta a cota de outra.
    const provedor = this.provedorDo(p.usuarioId);
    if (!provedor) throw new ErroOraculo(SEM_CHAVE);
    const chaveDia = this.verificarLimites(p.guildId, p.usuarioId);
    this.ultimaPergunta.set(`${p.guildId}|${p.usuarioId}`, this.agora());
    this.usoDiario.set(chaveDia, (this.usoDiario.get(chaveDia) ?? 0) + 1);

    const dono = donoDaMemoria(p.usuarioId, p.acesso);
    const historico = this.dados.memoria.historico(p.guildId, dono).map((m) => ({
      papel: m.papel === 'usuario' ? ('usuario' as const) : ('assistente' as const),
      texto: m.texto,
    }));
    const { sistema, contexto, mensagens, plano } = await montarPrompt(this.base, this.catalogo, {
      pergunta: p.texto,
      acesso: p.acesso,
      historico,
      sessoes: this.dados.sessoes.contadas(p.guildId),
      comImagem: p.imagem !== undefined,
      ...(p.ficha ? { ficha: p.ficha } : {}),
    });
    const { aoReceber } = p;
    const resposta = await provedor
      .gerar({
        sistema,
        contexto,
        mensagens,
        esforco: plano.esforco,
        maxTokens: Math.min(TOKENS_POR_TAMANHO[plano.tamanho], this.limites.maxTokens),
        ...(p.imagem ? { imagem: p.imagem } : {}),
        ...(aoReceber
          ? {
              aoReceber: (texto: string) => {
                aoReceber(this.base.semCodigos(texto.replace(CODIGO_INCOMPLETO, '')));
              },
            }
          : {}),
      })
      .catch((erro: unknown) => {
        this.usoDiario.set(chaveDia, Math.max(0, (this.usoDiario.get(chaveDia) ?? 1) - 1));
        throw erro;
      });
    // Rede de segurança: nenhum ID interno (H090, L020) chega ao jogador.
    const final = { ...resposta, texto: this.base.semCodigos(resposta.texto) };
    this.dados.memoria.adicionar(p.guildId, dono, 'usuario', p.texto);
    this.dados.memoria.adicionar(p.guildId, dono, 'oraculo', final.texto);
    return final;
  }

  /** Limpa contadores antigos (chamado na limpeza periódica). */
  limpar(): void {
    const hoje = new Date(this.agora()).toISOString().slice(0, 10);
    for (const k of this.usoDiario.keys()) if (!k.endsWith(hoje)) this.usoDiario.delete(k);
    const limite = this.agora() - this.limites.esperaMs;
    for (const [k, t] of this.ultimaPergunta) if (t < limite) this.ultimaPergunta.delete(k);
    const agora = this.agora();
    for (const [usuario, m] of this.castigos) {
      for (const [p, ate] of m) if (ate <= agora) m.delete(p);
      if (m.size === 0) this.castigos.delete(usuario);
    }
  }
}
