export interface MarkerType {
  id: string
  label: string
  icon: string
  color: string
  defaultTitle: string
}

const SECRET: MarkerType = { id: 'secret', label: 'Segredo', icon: 'buscar', color: '#7cc2ab', defaultTitle: 'Passagem secreta' }

export const MARKER_TYPES: MarkerType[] = [
  SECRET,
  { id: 'trap', label: 'Armadilha', icon: 'alerta', color: '#e4573d', defaultTitle: 'Armadilha' },
  { id: 'loot', label: 'Tesouro', icon: 'caixa', color: '#dcb765', defaultTitle: 'Tesouro' },
  { id: 'monster', label: 'Emboscada', icon: 'bestiario', color: '#b98ba6', defaultTitle: 'Inimigo escondido' },
  { id: 'note', label: 'Nota', icon: 'documento', color: '#9bbf74', defaultTitle: 'Nota da sala' },
]

export function getMarkerType(id: string): MarkerType {
  return MARKER_TYPES.find(type => type.id === id) ?? SECRET
}
