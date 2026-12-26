interface Props {
  entity: { stylePoint?: boolean; creativityPoint?: boolean }
  onSpend: (point: 'stylePoint' | 'creativityPoint') => void
}

export default function SpecialPoints({ entity, onSpend }: Props) {
  if (!entity.stylePoint && !entity.creativityPoint) return null
  return (
    <div className="flex gap-sm" style={{ flexWrap: 'wrap' }}>
      {entity.stylePoint && (
        <button
          type="button"
          className="btn btn-secondary"
          title="Dá um dado de Vantagem a outro personagem próximo"
          onClick={() => onSpend('stylePoint')}
        >
          Usar Ponto de Estilo
        </button>
      )}
      {entity.creativityPoint && (
        <button
          type="button"
          className="btn btn-secondary"
          title="Dá um dado de Desvantagem a qualquer entidade"
          onClick={() => onSpend('creativityPoint')}
        >
          Usar Ponto de Criatividade
        </button>
      )}
    </div>
  )
}
