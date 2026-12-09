import type { Catalogo } from '../core/catalogo.ts';
import type { Ficha } from '../core/ficha.ts';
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
 * Nome antigo do segredo, de quando cada servidor tinha uma chave só. Ainda é lido: na primeira
 * vez, vira a chave do provedor que estava configurado (veja `Oraculo.migrarChaveAntiga`).
 */
export const SEGREDO_IA = 'ia';

/** Nome do segredo de cada provedor na tabela `segredos`. */
export function segredoDe(provedor: NomeProvedor): string {
  return `ia.${provedor}`;
}

/** Com mais de uma chave, cada provedor tem menos tempo, para sobrar para os outros. */
const OPCOES_COM_RESERVA: Partial<OpcoesSeletor> = { tempoTotalMs: 60_000, tentativas: 3 };

/** Chave de um provedor configurada no servidor (sem a chave em si). */
export interface ChaveConfigurada {
  provedor: NomeProvedor;
  /** Modelo preferido deste provedor, ou null para escolha automática. */
  modelo: string | null;
  resumo: ResumoSegredo;
}

export interface LimitesOraculo {
  /** Intervalo mínimo entre perguntas do mesmo usuário. */
  esperaMs: number;
  /** Perguntas por servidor por dia (UTC). */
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
}

export function ehProvedor(nome: string | null | undefined): nome is NomeProvedor {
  return (PROVEDORES as readonly string[]).includes(nome ?? '');
}

export class Oraculo {
  private readonly ultimaPergunta = new Map<string, number>();
  private readonly usoDiario = new Map<string, number>();
  /** Por servidor: provedor → até quando fica no fim da fila depois de falhar. */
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

  /** Guarda as credenciais do servidor (cifradas). */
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

  private castigosDe(guildId: string): Map<NomeProvedor, number> {
    let m = this.castigos.get(guildId);
    if (!m) {
      m = new Map();
      this.castigos.set(guildId, m);
    }
    return m;
  }

  /**
   * Converte a chave única do formato antigo (segredo `ia` + `provedor_ia`/`modelo_ia`) na
   * chave daquele provedor. O provedor antigo continua como preferido. Roda uma vez por servidor.
   */
  private migrarChaveAntiga(guildId: string): void {
    const cofre = this.cofre;
    if (!cofre) return;
    const resumo = cofre.resumo(guildId, SEGREDO_IA);
    if (!resumo) return;
    const cfg = this.dados.servidores.obter(guildId);
    const cred = cofre.ler(guildId, SEGREDO_IA);
    if (cred && ehProvedor(cfg?.provedorIa) && !cofre.resumo(guildId, segredoDe(cfg.provedorIa))) {
      const nova: Credenciais = { chave: cred.chave };
      if (cred.endpoint) nova.endpoint = cred.endpoint;
      if (cfg.modeloIa) nova.modelo = cfg.modeloIa;
      cofre.guardar(guildId, segredoDe(cfg.provedorIa), nova, resumo.atualizadoPor);
    }
    cofre.apagar(guildId, SEGREDO_IA);
    if (cfg?.modeloIa) this.dados.servidores.alterar(guildId, { modeloIa: null });
  }

  /** Credenciais de cada provedor configurado no servidor, na ordem padrão. */
  private credenciais(guildId: string): { provedor: NomeProvedor; cred: Credenciais }[] {
    const cofre = this.cofre;
    if (!cofre) return [];
    this.migrarChaveAntiga(guildId);
    return PROVEDORES.flatMap((provedor) => {
      const cred = cofre.ler(guildId, segredoDe(provedor));
      return cred ? [{ provedor, cred }] : [];
    });
  }

  /** Chaves configuradas no servidor (sem a chave em si), na ordem padrão. */
  chaves(guildId: string): ChaveConfigurada[] {
    const cofre = this.cofre;
    if (!cofre) return [];
    return this.credenciais(guildId).flatMap(({ provedor, cred }) => {
      const resumo = cofre.resumo(guildId, segredoDe(provedor));
      return resumo ? [{ provedor, modelo: cred.modelo ?? null, resumo }] : [];
    });
  }

  /** Credencial guardada de um provedor, se houver. */
  credencialDe(guildId: string, provedor: NomeProvedor): Credenciais | null {
    return this.credenciais(guildId).find((c) => c.provedor === provedor)?.cred ?? null;
  }

  /** Provedor preferido do servidor, se ele ainda tiver chave; null = escolha automática. */
  preferido(guildId: string): NomeProvedor | null {
    const p = this.dados.servidores.obter(guildId)?.provedorIa;
    return ehProvedor(p) && this.credenciais(guildId).some((c) => c.provedor === p) ? p : null;
  }

  /** Guarda (ou troca) a chave de um provedor. Já deve ter sido testada. */
  guardarChave(guildId: string, provedor: NomeProvedor, cred: Credenciais, usuarioId: string) {
    if (!this.cofre) throw new ErroOraculo('O Oráculo está desligado neste bot.');
    this.migrarChaveAntiga(guildId);
    this.cofre.guardar(guildId, segredoDe(provedor), cred, usuarioId);
    // Uma chave nova não herda as falhas da anterior.
    this.castigosDe(guildId).delete(provedor);
  }

  /** Apaga a chave de um provedor (ou todas). Se era o preferido, volta para o automático. */
  removerChave(guildId: string, provedor: NomeProvedor | 'todas'): boolean {
    if (!this.cofre) return false;
    this.migrarChaveAntiga(guildId);
    const alvos = provedor === 'todas' ? [...PROVEDORES] : [provedor];
    let removeu = false;
    for (const p of alvos) {
      removeu = this.cofre.apagar(guildId, segredoDe(p)) || removeu;
      this.castigosDe(guildId).delete(p);
    }
    const atual = this.dados.servidores.obter(guildId)?.provedorIa;
    if (atual && (provedor === 'todas' || atual === provedor)) {
      this.dados.servidores.alterar(guildId, { provedorIa: null });
    }
    return removeu;
  }

  /** Define o provedor tentado primeiro; null = ordem automática. Exige chave do provedor. */
  definirPreferido(guildId: string, provedor: NomeProvedor | null): void {
    if (provedor && !this.credenciais(guildId).some((c) => c.provedor === provedor)) {
      throw new ErroOraculo(
        'Cadastre a chave desse provedor primeiro. Só um provedor com chave pode ser o preferido.',
      );
    }
    this.dados.servidores.alterar(guildId, { provedorIa: provedor, modeloIa: null });
  }

  /** Ordem em que os provedores serão tentados agora. */
  ordem(guildId: string): NomeProvedor[] {
    return ordenarProvedores(
      this.credenciais(guildId).map((c) => c.provedor),
      this.preferido(guildId),
      this.castigosDe(guildId),
      this.agora(),
    );
  }

  /**
   * Modelos que a chave guardada de um provedor enxerga, na ordem em que seriam tentados
   * (para o autocompletar). Devolve lista vazia se demorar mais que `limiteMs`.
   */
  async modelosDisponiveis(
    guildId: string,
    provedor: NomeProvedor,
    limiteMs = 2_500,
  ): Promise<string[]> {
    const cred = this.credencialDe(guildId, provedor);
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

  /** Provedores do servidor, já na ordem de tentativa, ou null se não há chave. */
  provedorDo(guildId: string): ProvedorCombinado | null {
    const creds = this.credenciais(guildId);
    if (creds.length === 0) return null;
    const porNome = new Map(creds.map((c) => [c.provedor, c.cred]));
    const opcoes = creds.length > 1 ? OPCOES_COM_RESERVA : undefined;
    const provedores = this.ordem(guildId).flatMap((nome) => {
      const cred = porNome.get(nome);
      if (!cred) return [];
      // O nome do provedor vem do cadastro, não do adaptador (fábricas de teste usam qualquer um).
      const p = this.fabrica(nome, cred, cred.modelo ?? null, opcoes);
      const comNome: Provedor = { nome, gerar: (x) => p.gerar(x), testar: () => p.testar() };
      return [comNome];
    });
    return new ProvedorCombinado({
      provedores,
      castigos: this.castigosDe(guildId),
      agora: this.agora,
    });
  }

  /** Verifica espera e cota sem consumir. Lança ErroOraculo com a mensagem para o usuário. */
  private verificarLimites(guildId: string, usuarioId: string): string {
    const agora = this.agora();
    const chaveUsuario = `${guildId}|${usuarioId}`;
    const ultima = this.ultimaPergunta.get(chaveUsuario);
    if (ultima !== undefined && agora - ultima < this.limites.esperaMs) {
      const s = Math.ceil((this.limites.esperaMs - (agora - ultima)) / 1000);
      throw new ErroOraculo(
        `O Oráculo ainda medita sobre sua última pergunta. Tente de novo em ${s} segundos.`,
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
        'O Oráculo ainda não foi despertado neste servidor. Um administrador precisa cadastrar uma chave de IA com `/configurar ia chave`.',
      );
    }
    const chaveDia = this.verificarLimites(p.guildId, p.usuarioId);
    this.ultimaPergunta.set(`${p.guildId}|${p.usuarioId}`, this.agora());
    this.usoDiario.set(chaveDia, (this.usoDiario.get(chaveDia) ?? 0) + 1);

    const historico = this.dados.memoria.historico(p.guildId, p.usuarioId).map((m) => ({
      papel: m.papel === 'usuario' ? ('usuario' as const) : ('assistente' as const),
      texto: m.texto,
    }));
    const { sistema, mensagens, plano } = await montarPrompt(this.base, this.catalogo, {
      pergunta: p.texto,
      acesso: p.acesso,
      historico,
      ...(p.ficha ? { ficha: p.ficha } : {}),
    });
    const resposta = await provedor.gerar({
      sistema,
      mensagens,
      maxTokens: Math.min(TOKENS_POR_TAMANHO[plano.tamanho], this.limites.maxTokens),
      ...(p.imagem ? { imagem: p.imagem } : {}),
    });
    // Rede de segurança: nenhum ID interno (H090, L020) chega ao jogador.
    const final = { ...resposta, texto: this.base.semCodigos(resposta.texto) };
    this.dados.memoria.adicionar(p.guildId, p.usuarioId, 'usuario', p.texto);
    this.dados.memoria.adicionar(p.guildId, p.usuarioId, 'oraculo', final.texto);
    return final;
  }

  /** Limpa contadores antigos (chamado na limpeza periódica). */
  limpar(): void {
    const hoje = new Date(this.agora()).toISOString().slice(0, 10);
    for (const k of this.usoDiario.keys()) if (!k.endsWith(hoje)) this.usoDiario.delete(k);
    const limite = this.agora() - this.limites.esperaMs;
    for (const [k, t] of this.ultimaPergunta) if (t < limite) this.ultimaPergunta.delete(k);
    const agora = this.agora();
    for (const [guild, m] of this.castigos) {
      for (const [p, ate] of m) if (ate <= agora) m.delete(p);
      if (m.size === 0) this.castigos.delete(guild);
    }
  }
}
