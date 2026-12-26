import { z } from 'zod';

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
});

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
]);

export type MensagemDaMesa = z.infer<typeof mensagemDaMesaSchema>;
export type EstadoDaMesa = Omit<Extract<MensagemDaMesa, { type: 'bot_mesa' }>, 'type'>;
export type Bilhete = Extract<MensagemDaMesa, { type: 'bot_bilhete' }>;
export type MensagemDoBot =
  | z.infer<typeof olaDoBotSchema>
  | z.infer<typeof provaDoBotSchema>
  | z.infer<typeof pedidoDeEntradaSchema>;
