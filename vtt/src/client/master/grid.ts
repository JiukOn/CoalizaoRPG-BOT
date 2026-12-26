const KEY = 'vtt_grid_size'
const DEFAULT_SIZE = 50

export function saveGridSize(size: number) {
  localStorage.setItem(KEY, String(size))
}

export function readGridSize(): number {
  return Number(localStorage.getItem(KEY)) || DEFAULT_SIZE
}
