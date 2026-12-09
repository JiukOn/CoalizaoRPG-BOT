import { z } from 'zod';

/**
 * Variáveis de ambiente do bot. Lidas e validadas uma única vez, na inicialização:
 * se faltar algo obrigatório, o processo para com uma mensagem clara em vez de falhar depois.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  DISCORD_TOKEN: z.string().min(1, 'defina DISCORD_TOKEN'),
  DISCORD_APPLICATION_ID: z.string().regex(/^\d+$/, 'deve ser o ID numérico da aplicação'),
  DISCORD_GUILD_ID: z
    .string()
    .regex(/^\d+$/, 'deve ser o ID numérico do servidor')
    .optional()
    .describe(
      'Servidor principal do grupo: registra os comandos só nele (sem --global), e só ele usa a planilha do .env e o conteúdo do mestre.',
    ),
  GOOGLE_SHEET_ID: z.string().min(1, 'defina GOOGLE_SHEET_ID'),
  GOOGLE_CREDENTIALS_FILE: z.string().default('root/google.json'),
  DATABASE_FILE: z.string().default('var/coalizao.db'),
  ALLOWED_GUILD_IDS: z
    .string()
    .optional()
    .transform((v) =>
      v
        ? v
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
    )
    .pipe(z.array(z.string().regex(/^\d+$/, 'IDs de servidor separados por vírgula')))
    .describe('Se definido, o bot sai de qualquer servidor fora desta lista.'),
  CONHECIMENTO_MESTRE_DIR: z
    .string()
    .optional()
    .describe(
      'Pasta com o conteúdo secreto do mestre (fora do repositório). Padrão: knowledge/mestre.',
    ),
  ORACULO_CHAVE_MESTRA: z
    .string()
    .optional()
    .describe(
      '32 bytes (base64 ou hex) que cifram as chaves de IA. Sem ela, o Oráculo fica desligado.',
    ),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
});

export type Env = z.infer<typeof envSchema>;

export function carregarEnv(fonte: NodeJS.ProcessEnv = process.env): Env {
  // Linhas como "DISCORD_GUILD_ID=" no .env chegam como texto vazio: tratamos como não definidas.
  const semVazios = Object.fromEntries(Object.entries(fonte).filter(([, v]) => v !== ''));
  const resultado = envSchema.safeParse(semVazios);
  if (!resultado.success) {
    const linhas = resultado.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Configuração inválida no .env:\n${linhas.join('\n')}`);
  }
  return resultado.data;
}
