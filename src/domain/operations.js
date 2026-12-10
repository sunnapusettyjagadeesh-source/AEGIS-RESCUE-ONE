export const TRIAGE_WEIGHTS = Object.freeze({
  Critical: 5,
  High: 4,
  Medium: 3,
  Low: 2,
})

export function normalizeCivilians(value) {
  const parsed = Number(value)
  const civilians = Number.isFinite(parsed) ? Math.trunc(parsed) : 1
  return Math.min(500, Math.max(1, civilians))
}

export function calculatePriority(urgency, civilians) {
  if (!Object.hasOwn(TRIAGE_WEIGHTS, urgency)) {
    throw new RangeError(`Unknown urgency level: ${urgency}`)
  }
  return TRIAGE_WEIGHTS[urgency] * normalizeCivilians(civilians) * 10
}

export function findNearestAvailableUnit(incident, convoys, assignments) {
  const assignedUnits = new Set(Object.values(assignments))
  const available = convoys.filter(convoy =>
    convoy.status !== 'Rerouting' && !assignedUnits.has(convoy.id),
  )

  if (available.length === 0) return null

  return available.reduce((nearest, convoy) => {
    const distance = (convoy.pos[0] - incident.pos[0]) ** 2 + (convoy.pos[1] - incident.pos[1]) ** 2
    const nearestDistance = (nearest.pos[0] - incident.pos[0]) ** 2 + (nearest.pos[1] - incident.pos[1]) ** 2
    return distance < nearestDistance ? convoy : nearest
  })
}

export function createDetourRoute(route, hazard, clearanceMeters = 1200) {
  if (route.length < 2) return route

  const metersPerDegree = 111320
  const longitudeScale = metersPerDegree * Math.cos(hazard[0] * Math.PI / 180)
  const toLocal = ([lat, lng]) => [(lng - hazard[1]) * longitudeScale, (lat - hazard[0]) * metersPerDegree]
  const fromLocal = ([x, y]) => [hazard[0] + y / metersPerDegree, hazard[1] + x / longitudeScale]
  const localRoute = route.map(toLocal)
  let closestSegment = 0
  let closestPoint = [0, 0]
  let closestDistance = Infinity

  for (let index = 0; index < localRoute.length - 1; index += 1) {
    const start = localRoute[index]
    const end = localRoute[index + 1]
    const delta = [end[0] - start[0], end[1] - start[1]]
    const lengthSquared = delta[0] ** 2 + delta[1] ** 2
    if (lengthSquared === 0) continue
    const projection = Math.max(0, Math.min(1, -(start[0] * delta[0] + start[1] * delta[1]) / lengthSquared))
    const point = [start[0] + projection * delta[0], start[1] + projection * delta[1]]
    const distance = point[0] ** 2 + point[1] ** 2
    if (distance < closestDistance) {
      closestSegment = index
      closestPoint = point
      closestDistance = distance
    }
  }

  const start = localRoute[closestSegment]
  const end = localRoute[closestSegment + 1]
  const delta = [end[0] - start[0], end[1] - start[1]]
  const length = Math.hypot(delta[0], delta[1])
  if (length === 0) return route

  const tangent = [delta[0] / length, delta[1] / length]
  const normal = [-tangent[1], tangent[0]]
  const hazardSide = -(closestPoint[0] * normal[0] + closestPoint[1] * normal[1])
  const side = hazardSide >= 0 ? -1 : 1
  const offset = [normal[0] * clearanceMeters * side, normal[1] * clearanceMeters * side]
  const entry = [closestPoint[0] - tangent[0] * clearanceMeters, closestPoint[1] - tangent[1] * clearanceMeters]
  const exit = [closestPoint[0] + tangent[0] * clearanceMeters, closestPoint[1] + tangent[1] * clearanceMeters]
  const detour = [
    entry,
    [entry[0] + offset[0], entry[1] + offset[1]],
    [exit[0] + offset[0], exit[1] + offset[1]],
    exit,
  ].map(fromLocal)

  return [...route.slice(0, closestSegment + 1), ...detour, ...route.slice(closestSegment + 1)]
}
