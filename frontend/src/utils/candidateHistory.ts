export function trajectoryEndLabel(anioFin: number | null, nota: string | null) {
  if (anioFin !== null) return anioFin
  if (/\bhasta\s+la\s+actualidad\b/i.test(nota ?? '')) return 'Hasta la actualidad'
  return 'Sin fecha de fin registrada'
}
