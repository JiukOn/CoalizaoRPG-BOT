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

export const mensagemDoBotSchema = z.discriminatedUnion('type', [
  pedidoDeEntradaSchema,
  fichasDoBotSchema,
  mudancaDoBotSchema,
  respostaDoBotSchema,
  catalogoDoBotSchema,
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
  ...fichaDaMesaSchema.options,
]);

export type MensagemDaMesa = z.infer<typeof mensagemDaMesaSchema>;
export type EstadoDaMesa = Omit<Extract<MensagemDaMesa, { type: 'bot_mesa' }>, 'type'>;
export type Bilhete = Extract<MensagemDaMesa, { type: 'bot_bilhete' }>;
export type ComandoDaMesa = Extract<MensagemDaMesa, { type: 'bot_comando' }>;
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
