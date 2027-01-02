import { z } from 'zod';
import { COMANDOS_DO_BOT, MAX_TEXTO_DO_COMANDO } from './comandos.ts';

const texto = z.string().max(200);

export const olaDoBotSchema = z.object({
  type: z.literal('bot_ola'),
  mesa: texto,
  desafio: texto,
});

export const provaDoBotSchema = z.object({ type: z.literal('bot_prova'), prova: texto });

export const pedidoDeEntradaSchema = z.object({
  type: z.literal('bot_entrada'),
  pedido: texto,
  personagem: texto,
  conta: texto.optional(),
});

export const respostaDoBotSchema = z.object({
  type: z.literal('bot_resposta'),
  pedido: texto,
  titulo: z.string().max(300),
  texto: z.string().max(60_000),
  rodape: z.string().max(1000).optional(),
  falhou: z.boolean().optional(),
});

export const pedidoDeLoginSchema = z.object({
  type: z.literal('bot_login'),
  pedido: texto,
  usuario: texto,
  senha: texto,
  origem: texto,
});

export const respostaDoLoginSchema = z.object({
  type: z.literal('bot_login_feito'),
  pedido: texto,
  situacao: z.enum(['certo', 'errado', 'travado', 'falhou']),
  personagem: texto.optional(),
  conta: texto.optional(),
});

const nomes = z.array(texto).max(2000);

export const catalogoDoBotSchema = z.object({
  type: z.literal('bot_catalogo'),
  listas: nomes,
  itens: nomes,
  habilidades: nomes,
  efeitos: nomes,
});

const comando = {
  comando: z.enum(COMANDOS_DO_BOT),
  texto: z.string().max(MAX_TEXTO_DO_COMANDO),
  todos: z.boolean(),
};

export const pedidoAoBotSchema = z.object({ type: z.literal('bot_perguntar'), ...comando });

const heroi = z.string().min(1).max(100);
const campo = z.string().min(1).max(300);
const valor = z.union([z.string().max(2500), z.number(), z.null()]);
const lado = z.enum(['planilha', 'vtt']);

export const fichasDoBotSchema = z.object({
  type: z.literal('bot_fichas'),
  recomecar: z.boolean(),
  abas: z.array(texto).max(300),
  ligadas: z
    .array(
      z.object({
        heroi,
        nome: texto,
        aba: texto,
        problema: z.string().max(500).optional(),
        duvidas: z.array(z.object({ campo, planilha: valor, vtt: valor })),
        recusas: z.array(z.object({ campo, lado, valor, motivo: z.string().max(300) })),
      }),
    )
    .max(50),
});

export const mudancaDoBotSchema = z.object({
  type: z.literal('bot_ficha_mudar'),
  heroi,
  mudancas: z.array(z.object({ campo, de: valor, para: valor })),
});

const alvo = z.string().min(1).max(200);
const quantidade = z.number().int().min(0).max(100_000);
const contagem = z.number().int().min(0).max(100_000);

export const ordemDeCombateSchema = z.discriminatedUnion('acao', [
  z.object({ acao: z.literal('iniciar') }),
  z.object({ acao: z.literal('encerrar') }),
  z.object({ acao: z.literal('detalhes') }),
  z.object({ acao: z.literal('proximo'), rodada: contagem, vez: contagem }),
  z.object({ acao: z.literal('entrar'), alvo }),
  z.object({ acao: z.literal('remover'), alvo }),
  z.object({
    acao: z.literal('dano'),
    alvo,
    valor: quantidade,
    tipo: z.enum(['fisico', 'energetico', 'direto']),
    defesa: quantidade.optional(),
  }),
  z.object({ acao: z.literal('cura'), alvo, valor: quantidade }),
  z.object({
    acao: z.literal('efeito'),
    alvo,
    efeito: z.string().min(1).max(60),
    turnos: z.number().int().min(1).max(100).nullable(),
    remover: z.boolean(),
  }),
  z.object({ acao: z.literal('defesa'), alvo, atributo: z.enum(['DEX', 'FRC', 'RES']) }),
]);

export const pedidoDeCombateSchema = z.object({
  type: z.literal('bot_combate_pedir'),
  pedido: texto,
  ordem: ordemDeCombateSchema,
});

export const combateFeitoSchema = z.object({
  type: z.literal('bot_combate_feito'),
  pedido: texto,
  texto: z.string().max(4000),
  falhou: z.boolean().optional(),
  valor: z.number().optional(),
});

const combateSchema = z.object({
  rodada: contagem,
  vez: contagem,
  participantes: z
    .array(
      z.object({
        nome: texto,
        heroi: z.boolean(),
        oculto: z.boolean().optional(),
        resultado: z.number().optional(),
        vida: z.object({ atual: z.number(), maxima: z.number() }).optional(),
        conta: texto.optional(),
      }),
    )
    .max(200),
});

export const rolagemDoBotSchema = z.object({
  type: z.literal('bot_rolou'),
  quem: texto,
  texto: z.string().min(1).max(2000),
});

export const recompensaDoBotSchema = z.object({
  type: z.literal('bot_recompensa'),
  personagem: texto,
  xp: z.number().int(),
  dinheiro: z.number(),
});

export const pedidoDeCopiaSchema = z.object({ type: z.literal('bot_copia_pedir'), pedido: texto });

export const copiaGuardadaSchema = z.object({
  type: z.literal('bot_copia_guardada'),
  em: z.number().int().positive(),
});

const senhaDaCopiaSchema = z.object({
  type: z.literal('bot_copia_senha'),
  pedido: texto,
  senha: texto,
  versao: texto.nullable(),
});

export const mensagemDoBotSchema = z.discriminatedUnion('type', [
  pedidoDeEntradaSchema,
  respostaDoLoginSchema,
  fichasDoBotSchema,
  mudancaDoBotSchema,
  respostaDoBotSchema,
  catalogoDoBotSchema,
  pedidoDeCombateSchema,
  rolagemDoBotSchema,
  recompensaDoBotSchema,
  pedidoDeCopiaSchema,
  copiaGuardadaSchema,
]);

export const fichaDaMesaSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('bot_ficha_ligar'), heroi, nome: texto, aba: texto }),
  z.object({ type: z.literal('bot_ficha_desligar'), heroi }),
  z.object({
    type: z.literal('bot_ficha_atual'),
    heroi,
    nome: texto,
    campos: z.record(campo, valor),
    recusas: z.array(z.object({ campo, valor })).optional(),
  }),
  z.object({ type: z.literal('bot_ficha_decidir'), heroi, escolhas: z.record(campo, lado) }),
]);

const estado = {
  codigo: z.string().regex(/^[A-Z0-9]{6}$/),
  mestre: z.boolean(),
  jogadores: z.array(texto).max(20),
};

export const TIPOS_DE_ACONTECIMENTO = [
  'missao',
  'documento',
  'cena',
  'nivel',
  'critico',
  'queda',
] as const;

export const resumoDaSessaoSchema = z.object({
  type: z.literal('bot_resumo'),
  texto: z.string().trim().min(1).max(4000),
});

export const mensagemDaMesaSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('bot_desafio'), desafio: texto, prova: texto }),
  z.object({ type: z.literal('bot_mesa'), ...estado }),
  z.object({
    type: z.literal('bot_rolagem'),
    quem: texto,
    texto: z.string().max(1500),
  }),
  z.object({
    type: z.literal('bot_bilhete'),
    pedido: texto,
    situacao: z.enum(['pronto', 'sem_heroi', 'sem_mestre']),
    heroi: texto.optional(),
    bilhete: texto.optional(),
  }),
  z.object({
    type: z.literal('bot_comando'),
    pedido: texto,
    quem: texto,
    mestre: z.boolean(),
    conta: texto.optional(),
    ...comando,
  }),
  pedidoDeLoginSchema,
  z.object({ type: z.literal('bot_combate'), combate: combateSchema.nullable() }),
  combateFeitoSchema,
  senhaDaCopiaSchema,
  z.object({
    type: z.literal('bot_acontecimento'),
    tipo: z.enum(TIPOS_DE_ACONTECIMENTO),
    titulo: z.string().min(1).max(300),
    texto: z.string().max(1500).optional(),
  }),
  resumoDaSessaoSchema,
  ...fichaDaMesaSchema.options,
]);

export type MensagemDaMesa = z.infer<typeof mensagemDaMesaSchema>;
export type EstadoDaMesa = Omit<Extract<MensagemDaMesa, { type: 'bot_mesa' }>, 'type'>;
export type Bilhete = Extract<MensagemDaMesa, { type: 'bot_bilhete' }>;
export type ComandoDaMesa = Extract<MensagemDaMesa, { type: 'bot_comando' }>;
export type PedidoDeLogin = z.infer<typeof pedidoDeLoginSchema>;
export type RespostaDoLogin = z.infer<typeof respostaDoLoginSchema>;
export type CombateDaMesa = z.infer<typeof combateSchema>;
export type OrdemDeCombate = z.infer<typeof ordemDeCombateSchema>;
export type PedidoDeCombate = z.infer<typeof pedidoDeCombateSchema>;
export type CombateFeito = z.infer<typeof combateFeitoSchema>;
export type SenhaDaCopia = z.infer<typeof senhaDaCopiaSchema>;
export type Acontecimento = Omit<Extract<MensagemDaMesa, { type: 'bot_acontecimento' }>, 'type'>;
export type RespostaDoBot = z.infer<typeof respostaDoBotSchema>;
export type CatalogoDoBot = z.infer<typeof catalogoDoBotSchema>;
export type NomesDoCatalogo = Omit<CatalogoDoBot, 'type'>;
export type FichaDaMesa = z.infer<typeof fichaDaMesaSchema>;
export type FichasDoBot = z.infer<typeof fichasDoBotSchema>;
export type FichaLigada = FichasDoBot['ligadas'][number];
export type MudancaDoBot = z.infer<typeof mudancaDoBotSchema>;
export type MensagemDoBot =
  | z.infer<typeof olaDoBotSchema>
  | z.infer<typeof provaDoBotSchema>
  | z.infer<typeof mensagemDoBotSchema>;
