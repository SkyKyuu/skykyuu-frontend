// @vitest-environment node

import { NullEngine } from '@babylonjs/core/Engines/nullEngine'
import { Vector3 } from '@babylonjs/core/Maths/math.vector'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import { Scene } from '@babylonjs/core/scene'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LocalPlayerInputSnapshot } from '@/game/input/inputTypes'
import {
  getCharacterGeometry, getStaticCharacterPose, getWorldHandSurfaceNormal, getWorldJointFrame,
  type CharacterJointId, type CharacterVector,
} from '@/game/player/characterPose'
import { createPlaceholderPlayer } from '@/game/player/createPlaceholderPlayer'
import { createTechnicalPlayerRig } from '@/game/player/createTechnicalPlayerRig'
import { getTeamFacingRotationY, INDOOR_PLAYER_SPAWNS } from '@/game/player/indoorPlayerSpawns'
import { createTechnicalPresentation, type TechnicalPlayerView } from '@/game/player/technicalPresentation'
import { SceneFixedStepRunner } from '@/game/scene/SceneFixedStepRunner'

const teams = ['A', 'B'] as const
const poses = ['neutral', 'ready'] as const
const geometry = getCharacterGeometry()
const jointIds = Object.keys(geometry.jointParents) as CharacterJointId[]
const axes = [Vector3.Right(), Vector3.Up(), Vector3.Forward()]
const asVector = (point: CharacterVector) => new Vector3(...point)
const viewCounts = (scene: Scene) => [
  scene.meshes.length, scene.transformNodes.length, scene.materials.length,
  scene.geometries.length, scene.getEngine().scenes.length,
]

// Babylon world matrices use float32 storage on the installed engine. This
// absolute tolerance covers several parent products and roots up to 5 m.
const POSITION_EPSILON = 2e-6
const DIRECTION_EPSILON = 2e-6

let engine: NullEngine
let scene: Scene
beforeEach(() => {
  engine = new NullEngine()
  scene = new Scene(engine)
})
afterEach(() => engine.dispose())

describe('technical character geometry', () => {
  it('matches actual joints, palm guides, hand faces and limb endpoints against CGPF-02', () => {
    const errors: Record<string, number[]> = {}
    const check = (quantity: string, actual: Vector3, expected: Vector3, direction = false) => {
      const error = Vector3.Distance(actual, expected)
      const samples = errors[quantity] ??= []
      samples.push(error)
      expect(error, quantity).toBeLessThan(direction ? DIRECTION_EPSILON : POSITION_EPSILON)
    }
    for (const team of teams) {
      const player = createPlaceholderPlayer(scene, {
        playerId: team, teamSide: team, position: { x: 0, y: 0, z: 0 },
      })
      const rig = createTechnicalPlayerRig(player, team)
      rig.setDiagnostics(true)
      for (const id of jointIds) {
        const parent = geometry.jointParents[id]
        expect(rig.joints[id].parent).toBe(parent ? rig.joints[parent] : player)
        expect(rig.joints[id].scaling.asArray()).toEqual([1, 1, 1])
      }
      expect(rig.joints.root.getChildMeshes().every((mesh) => !mesh.isPickable && !mesh.checkCollisions)).toBe(true)
      const side = team === 'A' ? 1 : -1
      for (const pose of poses) {
        rig.setPose(pose)
        for (const [x, y, z] of [[0, 0, 0], [1.25, 0, -5], [0, 0.85, 0], [-2, 0.63, -3]]) {
          const root = { x: x * side, y, z: z * side }
          player.position.set(root.x, root.y, root.z)
          for (const id of jointIds) {
            const frame = getWorldJointFrame(id, root, team, pose)
            const matrix = rig.joints[id].computeWorldMatrix(true)
            check(id.endsWith('W') ? 'wrist' : id === 'root' ? 'root' : 'joint',
              matrix.getTranslation(), asVector(frame.translation))
            frame.basis.forEach((axis, i) => check('basis',
              Vector3.TransformNormal(axes[i], matrix), asVector(axis), true))
            expect(matrix.determinant()).toBeCloseTo(1, 6)
          }
          const foot = scene.getMeshByName(`${player.name}-technical-foot-column`)!
          check('foot', Vector3.TransformCoordinates(
            new Vector3(0, foot.getBoundingInfo().boundingBox.minimum.y, 0), foot.computeWorldMatrix(true),
          ), player.position)
          for (const [from, to] of [['LS', 'LE'], ['LE', 'LW'], ['RS', 'RE'], ['RE', 'RW']] as const) {
            const mesh = scene.getMeshByName(`${player.name}-technical-${from}-segment`)!
            const { minimum, maximum } = mesh.getBoundingInfo().boundingBox
            expect(maximum.y - minimum.y).toBeCloseTo(from.endsWith('S') ? geometry.upperArmLength : geometry.forearmLength, 8)
            const actual = mesh.computeWorldMatrix(true)
            for (const [height, id] of [[minimum.y, from], [maximum.y, to]] as const) {
              check('segmentEndpoint', Vector3.TransformCoordinates(new Vector3(0, height, 0), actual),
                asVector(getWorldJointFrame(id, root, team, pose).translation))
            }
          }
          for (const surface of geometry.handSurfaces) {
            const wrist = rig.joints[surface.jointId]
            const hand = scene.getMeshByName(`${wrist.name}-hand`)!
            const guide = scene.getMeshByName(`${wrist.name}-${surface.id}`)!
            expect(hand.parent).toBe(wrist)
            expect(guide.parent?.parent).toBe(wrist)
            const expectedFrame = getWorldJointFrame(surface.jointId, root, team, pose)
            const expectedNormal = asVector(getWorldHandSurfaceNormal(surface.id, team, pose))
            const toWorld = ([px, py, pz]: CharacterVector) => asVector(expectedFrame.translation)
              .add(asVector(expectedFrame.basis[0]).scale(px))
              .add(asVector(expectedFrame.basis[1]).scale(py))
              .add(asVector(expectedFrame.basis[2]).scale(pz))
            const guidePositions = guide.getVerticesData('position')!
            const guideMatrix = guide.computeWorldMatrix(true)
            const actualGuidePoint = (i: number) =>
              Vector3.TransformCoordinates(Vector3.FromArray(guidePositions, i * 3), guideMatrix)
            surface.localCorners.forEach((corner, i) => check('palmCorner', actualGuidePoint(i), toWorld(corner)))
            const [a, , c] = surface.localCorners
            const center: CharacterVector = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, a[2]]
            check('palmCenter', actualGuidePoint(5), toWorld(center))
            check('normal', actualGuidePoint(6).subtract(actualGuidePoint(5)).normalize(), expectedNormal, true)

            const positions = hand.getVerticesData('position')!
            const normals = hand.getVerticesData('normal')!
            const outwardDepth = a[2]
            const handMatrix = hand.computeWorldMatrix(true)
            const front: Vector3[] = []
            const back: Vector3[] = []
            for (let i = 0; i < positions.length; i += 9) {
              const triangle = [0, 3, 6].map((offset) => Vector3.FromArray(positions, i + offset))
              if (triangle.every((point) => Math.abs(point.z - outwardDepth) < 1e-8)) {
                front.push(...triangle)
                check('normal', Vector3.TransformNormal(Vector3.FromArray(normals, i), handMatrix), expectedNormal, true)
              } else if (triangle.every((point) => Math.abs(point.z - outwardDepth + geometry.hand.extrusion) < 1e-8)) {
                back.push(...triangle)
              }
            }
            for (const [px, py, pz] of geometry.hand.localOutline) {
              expect(front.some((point) => Vector3.Distance(point, new Vector3(px, py, pz)) < 1e-8)).toBe(true)
              expect(back.some((point) => Vector3.Distance(point, new Vector3(px, py, pz - geometry.hand.extrusion)) < 1e-8)).toBe(true)
            }
            for (const corner of [...surface.localCorners, center]) {
              let contained = false
              for (let i = 0; i < front.length; i += 3) {
                const [a, b, c] = front.slice(i, i + 3)
                const edge = (p: Vector3, q: Vector3) => (q.x - p.x) * (corner[1] - p.y) - (q.y - p.y) * (corner[0] - p.x)
                const barycentricSigns = [edge(a, b), edge(b, c), edge(c, a)]
                contained ||= barycentricSigns.every((s) => s <= 0) || barycentricSigns.every((s) => s >= 0)
              }
              expect(contained).toBe(true)
              check('handPlane', Vector3.TransformCoordinates(asVector(corner), handMatrix), toWorld(corner))
            }
          }
        }
      }
      rig.dispose()
      expect(player.isDisposed()).toBe(false)
    }
    console.info('CGPF03_TRANSFORM', JSON.stringify(Object.fromEntries(Object.entries(errors).map(([key, values]) => {
      const sorted = values.sort((a, b) => a - b)
      return [key, {
        count: sorted.length,
        median: sorted[Math.floor(sorted.length / 2)],
        p95: sorted[Math.ceil(0.95 * sorted.length) - 1],
        max: sorted.at(-1),
      }]
    }))))
  })

  it('preserves shared fixtures and isolates pose and guide state between players', () => {
    const before = JSON.stringify({ geometry, poses: poses.map((pose) => getStaticCharacterPose(pose)) })
    const a = createTechnicalPlayerRig(new TransformNode('A', scene), 'A')
    const b = createTechnicalPlayerRig(new TransformNode('B', scene), 'B')
    const prior = b.joints.LW.position.clone()
    a.setPose('ready')
    a.setDiagnostics(true)
    expect(a.joints.LW.position).not.toBe(b.joints.LW.position)
    expect(b.joints.LW.position).toEqual(prior)
    expect(scene.getMeshByName('B-technical-LW-L_PALM')?.isEnabled()).toBe(false)
    expect(JSON.stringify({ geometry, poses: poses.map((pose) => getStaticCharacterPose(pose)) })).toBe(before)
  })
})

describe('technical presentation lifecycle', () => {
  it('switches repeatedly, restores capsules and releases all owned resources', () => {
    for (let lifetime = 0; lifetime < 3; lifetime++) {
      const players = INDOOR_PLAYER_SPAWNS.map((player) => ({
        root: createPlaceholderPlayer(scene, player), team: player.teamSide,
      }))
      const baseline = viewCounts(scene)
      const presentation = createTechnicalPresentation(players)
      presentation.apply('capsule', false)
      expect(viewCounts(scene)).toEqual(baseline)
      for (let repeat = 0; repeat < 4; repeat++) {
        presentation.apply('neutral', false)
        const enabled = viewCounts(scene)
        presentation.apply('ready', true)
        presentation.apply('neutral', false)
        expect(viewCounts(scene)).toEqual(enabled)
        for (const { root } of players) {
          expect(scene.getMeshByName(`${root.name}-body`)?.isEnabled()).toBe(false)
        }
        presentation.apply('capsule', false)
        expect(viewCounts(scene)).toEqual(baseline)
        expect(players.every(({ root }) => root.getChildMeshes(true).every((mesh) => mesh.isEnabled()))).toBe(true)
      }
      presentation.apply('ready', true)
      presentation.dispose()
      presentation.dispose()
      expect(viewCounts(scene)).toEqual(baseline)
      const next = new Scene(engine)
      scene.dispose()
      expect(scene.meshes).toHaveLength(0)
      expect(scene.transformNodes).toHaveLength(0)
      expect(scene.materials).toHaveLength(0)
      scene = next
    }
  })

  it('restores every capsule if a second rig fails partway through construction', () => {
    const players = INDOOR_PLAYER_SPAWNS.map((player) => ({
      root: createPlaceholderPlayer(scene, player), team: player.teamSide,
    }))
    const baseline = viewCounts(scene)
    const originalAdd = scene.addTransformNode.bind(scene)
    const failed = vi.spyOn(scene, 'addTransformNode').mockImplementation((node) => {
      if (node.name.endsWith('player-2-technical-LE')) throw new Error('test initialization failure')
      originalAdd(node)
    })
    const presentation = createTechnicalPresentation(players)
    expect(() => presentation.apply('ready', true)).toThrow('test initialization failure')
    expect(viewCounts(scene)).toEqual(baseline)
    expect(players.every(({ root }) => root.getChildMeshes(true).every((mesh) => mesh.isEnabled()))).toBe(true)
    failed.mockRestore()
    expect(() => presentation.apply('neutral', false)).not.toThrow()
    presentation.dispose()
    expect(viewCounts(scene)).toEqual(baseline)
  })
})

function sample(playerId: string, teamSide: 'A' | 'B', input: Partial<LocalPlayerInputSnapshot> = {}): LocalPlayerInputSnapshot {
  return {
    playerId, teamSide, deviceKind: teamSide === 'A' ? 'keyboard' : 'gamepad',
    deviceConnected: true, deviceName: 'Deterministic replay',
    localMove: { lateral: 0, forward: 0 }, worldMove: { worldX: 0, worldZ: 0 },
    jumpHeld: false, jumpPressed: false, hitHeld: false, hitPressed: false,
    forearmPassHeld: false, forearmPassPressed: false, setHeld: false, setPressed: false,
    spikeHeld: false, spikePressed: false, tipHeld: false, tipPressed: false,
    ...input,
  }
}

describe('presentation isolation', () => {
  it.each(teams)('keeps every completed gameplay tick across views and schedules for Team %s', (primary) => {
    function run(view: TechnicalPlayerView, fps: number, multiplayer: boolean) {
      const sign = primary === 'A' ? 1 : -1
      const spawns = [
        { playerId: 'a', teamSide: primary, position: { x: 0, y: 0, z: -sign } },
        ...multiplayer ? [{ playerId: 'b', teamSide: primary === 'A' ? 'B' as const : 'A' as const,
          position: { x: 0, y: 0, z: sign * 4.5 } }] : [],
      ]
      const replayScene = new Scene(engine)
      const roots = new Map(spawns.map((spawn) => [spawn.playerId, createPlaceholderPlayer(replayScene, spawn)]))
      const presentation = createTechnicalPresentation(spawns.map((p) => ({ root: roots.get(p.playerId)!, team: p.teamSide })))
      presentation.apply(view, view === 'ready')
      const runner = new SceneFixedStepRunner(spawns, () => ({
        position: { x: 0, y: 2.7, z: -sign },
        velocity: { x: 0, y: 9.81 * 25 / 120, z: 0 },
      }))
      const a = (input: Partial<LocalPlayerInputSnapshot>) => sample('a', primary, input)
      runner.queueInput([a({ jumpPressed: true })], 0)
      if (multiplayer) {
        const team = spawns[1].teamSide
        runner.queueInput([sample('b', team, { jumpPressed: true, worldMove: { worldX: -sign, worldZ: 0 } })], 10)
        runner.queueInput([sample('b', team)], 23)
      }
      runner.queueInput([a({ tipPressed: true, setPressed: true, forearmPassPressed: true, hitPressed: true })], 24)
      runner.queueInput([a({ worldMove: { worldX: sign, worldZ: 0 } })], 57)
      runner.queueInput([a({ spikePressed: true, setPressed: true })], 100)
      const ticks = []
      for (let frameNumber = 0; frameNumber < fps * 4; frameNumber++) {
        const frame = runner.advanceFrame(1 / fps)
        ticks.push(...frame.ticks)
        // Same completed pose ownership as GameCanvas. No inputs come from the rig.
        for (const { playerId, position } of frame.playerPoses) {
          const root = roots.get(playerId)!
          root.position.set(position.x, position.y, position.z)
          const tech = replayScene.getTransformNodeByName(`${root.name}-technical`)
          if (view !== 'capsule') {
            expect(tech?.computeWorldMatrix(true).getTranslation().asArray())
              .toEqual(root.computeWorldMatrix(true).getTranslation().asArray())
            expect(root.rotation.y).toBe(getTeamFacingRotationY(spawns.find((p) => p.playerId === playerId)!.teamSide))
          }
        }
      }
      presentation.dispose()
      replayScene.dispose()
      expect(runner.sceneTick).toBe(240)
      return ticks
    }
    for (const multiplayer of [false, true]) {
      const baseline = run('capsule', 60, multiplayer)
      expect(baseline.some((tick) => tick.rallyReset)).toBe(true)
      expect(baseline.some((tick) => tick.events.some((e) => e.type === 'GROUND_CONTACT'))).toBe(true)
      expect(baseline.some((tick) => tick.actionStep.executedAction)).toBe(true)
      expect(baseline.some((tick) => tick.contactPoses[0].grounded === false)).toBe(true)
      for (const fps of [30, 60, 120]) {
        for (const view of ['capsule', ...poses] as const) {
          expect(run(view, fps, multiplayer)).toEqual(baseline)
        }
      }
    }
  })
})
