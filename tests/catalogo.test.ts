import { describe, expect, it } from 'vitest';
import { carregarCatalogo, nomesAura, resolverEspecie } from '../src/core/catalogo.ts';

const catalogo = carregarCatalogo();

describe('catálogo', () => {
  it('encontra itens com ou sem acento e por ID', () => {
    const item = catalogo.itens.exato('adaga de aco');
    expect(item?.nome).toBe('Adaga de Aço');
    expect(item && catalogo.itemPorId(item.id)).toBe(item);
  });

  it('todo item é encontrável pelo próprio nome', () => {
    for (const item of catalogo.itens.todos) {
      expect(catalogo.itens.exato(item.nome)).toBe(item);
    }
  });

  it('aceita aura pelo nome curto', () => {
    expect(nomesAura('Aura do Caos')).toEqual(['Aura do Caos', 'Caos']);
    expect(catalogo.auras.exato('caos')?.nome).toBe('Aura do Caos');
    expect(catalogo.auras.exato('AURA DA HARMONIA')?.nome).toBe('Aura da Harmonia');
  });

  it('devolve todas as habilidades homônimas em tipos diferentes', () => {
    const pacto = catalogo.habilidades.exatos('Pacto de Sangue');
    expect(pacto.map((h) => h.tipo).sort()).toEqual(['ATIVA', 'LEGADO']);
    expect(catalogo.habilidades.exato('Pacto de Sangue')).toBeUndefined();
  });

  it('sugere primeiro o que começa com o termo', () => {
    const sugestoes = catalogo.itens.sugerir('adaga', 50);
    expect(sugestoes.length).toBeGreaterThan(0);
    expect(sugestoes[0]?.nome.toLowerCase().startsWith('adaga')).toBe(true);
    expect(catalogo.itens.sugerir('', 5)).toHaveLength(5);
  });
});

describe('resolverEspecie', () => {
  it('normaliza nomes simples e híbridos', () => {
    expect(resolverEspecie(catalogo, 'anao')).toBe('Anão');
    expect(resolverEspecie(catalogo, 'humano / elfo negro')).toBe('Humano/Elfo negro');
  });

  it('recusa espécies inexistentes ou formatos inválidos', () => {
    expect(resolverEspecie(catalogo, 'Dragão')).toBeNull();
    expect(resolverEspecie(catalogo, 'Humano/')).toBeNull();
    expect(resolverEspecie(catalogo, 'Humano/Elfo/Anão')).toBeNull();
  });
});
