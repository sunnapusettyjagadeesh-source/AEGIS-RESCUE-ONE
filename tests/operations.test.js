import test from 'node:test'
import assert from 'node:assert/strict'
import { calculatePriority, createDetourRoute, findNearestAvailableUnit, normalizeCivilians } from '../src/domain/operations.js'

test('priority uses urgency and clamps civilian counts', () => {
  assert.equal(calculatePriority('Critical', 4), 200)
  assert.equal(calculatePriority('High', '5'), 200)
  assert.equal(calculatePriority('Low', 'invalid'), 20)
  assert.equal(normalizeCivilians(0), 1)
  assert.equal(normalizeCivilians(900), 500)
})

test('priority rejects unsupported urgency levels', () => {
  assert.throws(() => calculatePriority('Unknown', 2), RangeError)
})

test('dispatch picks the nearest unassigned unit and skips rerouting units', () => {
  const incident = { pos: [12, 77] }
  const convoys = [
    { id: 'CV-1', pos: [12.1, 77], status: 'On route' },
    { id: 'CV-2', pos: [12.01, 77], status: 'On route' },
    { id: 'CV-3', pos: [12.001, 77], status: 'Rerouting' },
  ]

  assert.equal(findNearestAvailableUnit(incident, convoys, { 'SOS-1': 'CV-1' }).id, 'CV-2')
  assert.equal(findNearestAvailableUnit(incident, convoys, { 'SOS-1': 'CV-1', 'SOS-2': 'CV-2' }), null)
})

test('hazard rerouting changes the path while preserving route endpoints', () => {
  const route = [[12.9716, 77.5946], [12.988, 77.601], [13.010, 77.603], [13.032, 77.592]]
  const hazard = [12.999, 77.604]
  const detour = createDetourRoute(route, hazard)
  const addedWaypoints = detour.filter(point => !route.some(original => point[0] === original[0] && point[1] === original[1]))
  const longitudeScale = 111320 * Math.cos(hazard[0] * Math.PI / 180)

  assert.equal(addedWaypoints.length, 4)
  assert.ok(addedWaypoints.every(([lat, lng]) => Math.hypot((lat - hazard[0]) * 111320, (lng - hazard[1]) * longitudeScale) > 1000))
  assert.deepEqual(detour[0], route[0])
  assert.deepEqual(detour[detour.length - 1], route[route.length - 1])
})
