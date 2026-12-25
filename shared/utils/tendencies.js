import { BASE_TENDENCIES } from '@data/tendencies/index.js'
import { createTendencies } from '../../src/rules/tendencies.ts'

const tendencies = createTendencies(BASE_TENDENCIES)

export const TENDENCY_OPTIONS = tendencies.options
export const toTendencyList = tendencies.list
export const getTendencyName = tendencies.nameOf
