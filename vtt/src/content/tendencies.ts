import { BASE_TENDENCIES } from '@data/tendencies/index.ts'
import { createTendencies } from '../rules/tendencies.ts'

export const { options: TENDENCY_OPTIONS, list: toTendencyList, nameOf: getTendencyName } = createTendencies(BASE_TENDENCIES)
