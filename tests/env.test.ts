import { describe, expect, it } from 'vitest';
import { carregarEnv } from '../src/config/env.ts';

const valido = {
  DISCORD_TOKEN: 'token-de-teste',
  DISCORD_APPLICATION_ID: '123456789012345678',
  GOOGLE_SHEET_ID: 'planilha-de-teste',
};

describe('carregarEnv', () => {
  it('aceita a configuração mínima e preenche os padrões', () => {
    const env = carregarEnv(valido);
    expect(env.NODE_ENV).toBe('development');
    expect(env.GOOGLE_CREDENTIALS_FILE).toBe('root/google.json');
  });

  it('lista tudo o que falta numa única mensagem', () => {
    expect(() => carregarEnv({})).toThrow(/DISCORD_TOKEN[\s\S]*GOOGLE_SHEET_ID/);
  });

  it('rejeita IDs do Discord que não são numéricos', () => {
    expect(() => carregarEnv({ ...valido, DISCORD_APPLICATION_ID: 'abc' })).toThrow(
      /DISCORD_APPLICATION_ID/,
    );
  });
});
