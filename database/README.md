# Acervo do COALIZÃO

Tudo o que o VTT sabe do sistema está em `infodata/`, em arquivos JSON. As pastas usadas nas telas têm um `index.ts` que entrega os registros para as telas.

| Pasta | Conteúdo |
| :--- | :--- |
| `classes/`, `species/`, `auras/`, `elements/` | Classes, espécies, auras e elementos |
| `skills/`, `effects/`, `tendencies/`, `personalities/` | Habilidades, efeitos, tendências e personalidades |
| `items/`, `modifications/` | Itens e modificações da oficina |
| `biomes/`, `ambients/`, `locations/` | Lugares e climas |
| `heroes/`, `npcs/`, `creatures/` | Fichas de heróis, NPCs e criaturas |
| `sessions/` | Atas das sessões |
| `Template/` | Modelos para criar registros novos |

O Ficha.txt vence qualquer divergência de regra.

## Do acervo para a mesa

Na primeira vez que o Mestre abre o VTT, o acervo é copiado para o navegador. Quando o acervo muda, só são atualizados os registros que o Mestre não editou. O código fica em `src/client/master/database/`, e os ids antigos que mudaram de nome ficam em `idAliases.ts`.

A campanha é guardada no servidor, em `data/campanha.db`. Para ter uma cópia, use Campanha > Exportar campanha.
