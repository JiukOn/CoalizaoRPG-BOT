export interface Point {
  x: number
  y: number
}

export interface View extends Point {
  zoom: number
}

export interface Size {
  width: number
  height: number
}

export function zoomAround(view: View, point: Point, zoom: number): View {
  const factor = zoom / view.zoom
  return { zoom, x: point.x - (point.x - view.x) * factor, y: point.y - (point.y - view.y) * factor }
}

export function centerOn(place: Point, size: Size, zoom: number): View {
  return { zoom, x: size.width / 2 - place.x * zoom, y: size.height / 2 - place.y * zoom }
}

export function toMap(view: View, point: Point): Point {
  return { x: (point.x - view.x) / view.zoom, y: (point.y - view.y) / view.zoom }
}

export function middleOf(size: Size): Point {
  return { x: size.width / 2, y: size.height / 2 }
}
