import { ProvedorAnthropic } from './anthropic.ts';
import { ProvedorAzure } from './azure.ts';
import { ProvedorGoogle } from './google.ts';
import {
  ErroProvedor,
  MODELO_PADRAO,
  type Credenciais,
  type NomeProvedor,
  type Provedor,
} from './tipos.ts';

export * from './tipos.ts';

/** Cria o adaptador certo. Os prompts são os mesmos; só muda o provedor e o modelo. */
export function criarProvedor(
  nome: NomeProvedor,
  credenciais: Credenciais,
  modelo: string | null,
): Provedor {
  const m = modelo ?? MODELO_PADRAO[nome];
  if (!m) throw new ErroProvedor('invalido', undefined, 'informe o nome do deployment');
  switch (nome) {
    case 'google':
      return new ProvedorGoogle(credenciais.chave, m);
    case 'anthropic':
      return new ProvedorAnthropic(credenciais.chave, m);
    case 'azure':
      if (!credenciais.endpoint) {
        throw new ErroProvedor('invalido', undefined, 'informe o endpoint da Azure');
      }
      return new ProvedorAzure(credenciais.chave, credenciais.endpoint, m);
  }
}
