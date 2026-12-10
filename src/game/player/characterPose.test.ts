// @vitest-environment node

import { describe, expect, it } from 'vitest'

import {
  getCharacterGeometry,
  getDiagnosticHandSurface,
  getRootLocalJointFrame,
  getStaticCharacterPose,
  getWorldHandSurfaceNormal,
  getWorldJointFrame,
  mapCharacterPointToWorld,
  type CharacterJointId,
  type CharacterPoseId,
  type CharacterVector,
  type HandSurfaceId,
  type JointFrame,
} from './characterPose'

const poses = ['neutral', 'ready'] as const
const teams = ['A', 'B'] as const
const axes = [0, 1, 2] as const
const parents = {
  torso: 'root',
  LS: 'torso',
  LE: 'LS',
  LW: 'LE',
  RS: 'torso',
  RE: 'RS',
  RW: 'RE',
} as const
const childIds = ['torso', 'LS', 'LE', 'LW', 'RS', 'RE', 'RW'] as const
const jointIds = ['root', ...childIds] as const
const surfaceIds = ['L_PALM', 'R_PALM'] as const
const origin = { x: 0, y: 0, z: 0 }
const identity = {
  translation: [0, 0, 0],
  basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
} as const

// SHA-256 of JSON.stringify(tables[pose]) from the verified CGPF-01 prototype-results.json.
const archivedDigests = {
  neutral: '39c7f0ab8bda2a8784c0c677e725c60893dd3fde7ab4161af3bbfa8cce12a5c9',
  ready: 'f0933bffa6d511bcf7e656fdaefee879d7f930563ae87870de4dc17b22440a50',
}

// Parent-local frames for independent reconstruction come from authoredLocalTransforms.
const authoredFrames = {
  neutral: {
    torso: {
      translation: [0, 0.86, 0],
      basis: [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
    },
    LS: {
      translation: [-0.17, 0.64, 0.05],
      basis: [
        [-0.9392023045613878, 0.34336428338803426, 0],
        [-0.34224912190527035, -0.936152009917357, 0.08052920515418124],
        [0.027650852819573437, 0.07563321506530381, 0.996752249617344],
      ],
    },
    LE: {
      translation: [0, 0.32000000000000006, 3.469446951953614e-18],
      basis: [
        [0.9745387663322058, 0.22349086590602546, -0.01805618376837498],
        [-0.2170883128417007, 0.9606288674681334, 0.17339216653135003],
        [0.056096856803623724, -0.165057601592494, 0.9846873264205687],
      ],
    },
    LW: {
      translation: [0, 0.2700000000000001, 1.3877787807814457e-17],
      basis: [
        [0.9999999999999999, 0, 0],
        [0, 0.9999999999999999, 2.7755575615628914e-17],
        [0, 2.7755575615628914e-17, 1],
      ],
    },
    RS: {
      translation: [0.17, 0.64, 0.05],
      basis: [
        [-0.9392023045613878, -0.34336428338803426, 0],
        [0.34224912190527035, -0.936152009917357, 0.08052920515418124],
        [-0.027650852819573437, 0.07563321506530381, 0.996752249617344],
      ],
    },
    RE: {
      translation: [0, 0.32000000000000006, 3.469446951953614e-18],
      basis: [
        [0.9745387663322058, -0.22349086590602546, 0.01805618376837498],
        [0.2170883128417007, 0.9606288674681334, 0.17339216653135003],
        [-0.056096856803623724, -0.165057601592494, 0.9846873264205687],
      ],
    },
    RW: {
      translation: [0, 0.2700000000000001, 1.3877787807814457e-17],
      basis: [
        [0.9999999999999999, 0, 0],
        [0, 0.9999999999999999, 2.7755575615628914e-17],
        [0, 2.7755575615628914e-17, 1],
      ],
    },
  },
  ready: {
    torso: {
      translation: [0, 0.86, 0],
      basis: [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
    },
    LS: {
      translation: [-0.17, 0.64, 0.05],
      basis: [
        [0.7920333650471185, 0.6104778035703986, 0],
        [-0.45105495882048385, 0.5851983065827883, 0.6738637592986348],
        [0.41137886768232235, -0.5337225808605992, 0.7388556245329067],
      ],
    },
    LE: {
      translation: [-1.3877787807814457e-17, 0.32, 2.7755575615628914e-17],
      basis: [
        [-0.17531006234270752, -0.727413168180796, 0.6634278143088159],
        [0.9841194236794097, -0.14853587962962944, 0.09719080408947484],
        [0.027844963248358466, 0.6699307241945459, 0.7419012621648977],
      ],
    },
    LW: {
      translation: [1.3877787807814457e-17, 0.26999999999999996, 8.673617379884035e-19],
      basis: [
        [0.4621720810546706, 0.886435506750203, 0.025081065888544196],
        [-0.8867902612757962, 0.46198719219817697, 0.013071600944400408],
        [0, -0.028282973983567303, 0.9995999566739908],
      ],
    },
    RS: {
      translation: [0.17, 0.64, 0.05],
      basis: [
        [0.7920333650471185, -0.6104778035703986, 0],
        [0.45105495882048385, 0.5851983065827883, 0.6738637592986348],
        [-0.41137886768232235, -0.5337225808605992, 0.7388556245329067],
      ],
    },
    RE: {
      translation: [1.3877787807814457e-17, 0.32, 2.7755575615628914e-17],
      basis: [
        [-0.17531006234270752, 0.727413168180796, -0.6634278143088159],
        [-0.9841194236794097, -0.14853587962962944, 0.09719080408947484],
        [-0.027844963248358466, 0.6699307241945459, 0.7419012621648977],
      ],
    },
    RW: {
      translation: [-1.3877787807814457e-17, 0.26999999999999996, 8.673617379884035e-19],
      basis: [
        [0.4621720810546706, -0.886435506750203, -0.025081065888544196],
        [0.8867902612757962, 0.46198719219817697, 0.013071600944400408],
        [0, -0.028282973983567303, 0.9995999566739908],
      ],
    },
  },
} as const satisfies Record<CharacterPoseId, Record<Exclude<CharacterJointId, 'root'>, JointFrame>>

function dot(a: CharacterVector, b: CharacterVector): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

function distance(a: CharacterVector, b: CharacterVector): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

function rotate([x, y, z]: CharacterVector, frame: JointFrame): CharacterVector {
  const [a, b, c] = frame.basis
  return [
    a[0] * x + b[0] * y + c[0] * z,
    a[1] * x + b[1] * y + c[1] * z,
    a[2] * x + b[2] * y + c[2] * z,
  ]
}

function apply(frame: JointFrame, point: CharacterVector): CharacterVector {
  const [x, y, z] = rotate(point, frame)
  const [tx, ty, tz] = frame.translation
  return [tx + x, ty + y, tz + z]
}

// Allow roundoff at twelve decimal places for binary64 products, lengths and sums.
// The serialized root-local frames are checked exactly, separately from these operations.
function expectVector(actual: CharacterVector, expected: CharacterVector) {
  for (const axis of axes) {
    expect(Number.isFinite(actual[axis])).toBe(true)
    expect(actual[axis]).toBeCloseTo(expected[axis], 12)
  }
}

function expectRotation(frame: JointFrame) {
  const [a, b, c] = frame.basis
  for (const axis of frame.basis) {
    expect(axis.every(Number.isFinite)).toBe(true)
    expect(dot(axis, axis)).toBeCloseTo(1, 12)
  }
  expect(dot(a, b)).toBeCloseTo(0, 12)
  expect(dot(a, c)).toBeCloseTo(0, 12)
  expect(dot(b, c)).toBeCloseTo(0, 12)
  const cross: CharacterVector = [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ]
  expect(dot(cross, c)).toBeCloseTo(1, 12)
}

describe('experimental character geometry', () => {
  it('exposes the exact version, coordinate convention, dimensions and stable hierarchy', () => {
    const geometry = getCharacterGeometry()
    expect(geometry).toMatchObject({
      version: 'cgpf-experimental-v1',
      status: 'experimental',
      coordinates: {
        unit: 'metre',
        origin: 'foot-root-plane-center',
        axes: { x: 'team-local-right', y: 'up', z: 'team-local-forward' },
        scale: 1,
      },
      standingReference: 1.8,
      shoulderReference: { lateralOffset: 0.17, height: 1.5, forwardOffset: 0.05 },
      upperArmLength: 0.32,
      forearmLength: 0.27,
      readyWristReference: { lateralOffset: 0.075, height: 1.812, forwardOffset: 0.258 },
      hand: { approximateWidth: 0.092, approximateLength: 0.192, extrusion: 0.032 },
      jointParents: { root: null, ...parents },
    })
    expect(Object.keys(geometry.jointParents)).toEqual(jointIds)
  })

  it('contains only the two wrist-bound diagnostic rectangles on the archived hand perimeter', () => {
    const { version, handSurfaces, hand: { localOutline } } = getCharacterGeometry()
    const outlineXY = [
      [-0.04, 1.824], [0.038, 1.824], [0.046, 1.856], [0.04, 1.978], [0.035, 2.004],
      [0.012, 2.016], [-0.018, 2.012], [-0.034, 2], [-0.043, 1.968], [-0.046, 1.891],
    ]
    expect(localOutline).toEqual(outlineXY.map(([x, y]) => [x, y - 1.812, 0.022]))
    expect(handSurfaces.map(({ id, jointId }) => [id, jointId]))
      .toEqual([['L_PALM', 'LW'], ['R_PALM', 'RW']])
    expect(getDiagnosticHandSurface('L_PALM')).not.toBe(getDiagnosticHandSurface('R_PALM'))
    for (const surface of handSurfaces) {
      expect(getDiagnosticHandSurface(surface.id)).toBe(surface)
      expect(surface.geometryVersion).toBe(version)
      expect(surface.localNormal).toEqual([0, 0, 1])
      expect(surface.localCorners).toEqual([
        [-0.032, 0.038, 0.022], [0.032, 0.038, 0.022],
        [0.032, 0.182, 0.022], [-0.032, 0.182, 0.022],
      ])
      const [lowerLeft, lowerRight, upperRight] = surface.localCorners
      expect(distance(lowerLeft, lowerRight)).toBeCloseTo(0.064, 12)
      expect(distance(lowerRight, upperRight)).toBeCloseTo(0.144, 12)
      for (const [x, y, z] of surface.localCorners) {
        for (const [index, [a, b, depth]] of localOutline.entries()) {
          const [c, d] = localOutline[(index + 1) % localOutline.length]
          // Each rectangle vertex is inside every oriented edge of the convex perimeter.
          expect((c - a) * (y - b) - (d - b) * (x - a)).toBeGreaterThan(0)
          expect(z).toBe(depth)
        }
      }
    }
    expect(getRootLocalJointFrame('LW', 'ready').translation).toEqual([-0.075, 1.812, 0.258])
    expect(getRootLocalJointFrame('RW', 'ready').translation).toEqual([0.075, 1.812, 0.258])
  })

  it.each(poses)('matches every archived root-local coordinate and basis for %s', async (poseId) => {
    const pose = getStaticCharacterPose(poseId)
    expect(pose.id).toBe(poseId)
    expect(pose.geometryVersion).toBe(getCharacterGeometry().version)
    expect(Object.keys(pose.frames)).toEqual(jointIds)
    const entries = Object.entries(pose.frames).map(([id, { translation, basis }]) => [
      id, { t: translation, r: basis },
    ])
    const bytes = new TextEncoder().encode(JSON.stringify(Object.fromEntries(entries)))
    const digest = await crypto.subtle.digest('SHA-256', bytes)
    expect(Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join(''))
      .toBe(archivedDigests[poseId])
  })

  it.each(poses)('reconstructs the %s hierarchy and preserves the two arm chains', (poseId) => {
    const { frames } = getStaticCharacterPose(poseId)
    expect(frames.root).toEqual(identity)
    const reconstructed: Partial<Record<CharacterJointId, JointFrame>> = { root: identity }
    for (const id of childIds) {
      const parent = reconstructed[parents[id]]
      if (!parent) throw new Error('Parent must be composed before its children')
      const local = authoredFrames[poseId][id]
      const composed: JointFrame = {
        translation: apply(parent, local.translation),
        basis: [
          rotate(local.basis[0], parent),
          rotate(local.basis[1], parent),
          rotate(local.basis[2], parent),
        ],
      }
      reconstructed[id] = composed
      const actual = getRootLocalJointFrame(id, poseId)
      expect(actual).toBe(frames[id])
      expectVector(actual.translation, composed.translation)
      for (const axis of axes) {
        expectVector(actual.basis[axis], composed.basis[axis])
      }
      expectRotation(actual)
    }
    for (const [shoulder, elbow, wrist] of [['LS', 'LE', 'LW'], ['RS', 'RE', 'RW']] as const) {
      expect(distance(frames[shoulder].translation, frames[elbow].translation)).toBeCloseTo(0.32, 12)
      expect(distance(frames[elbow].translation, frames[wrist].translation)).toBeCloseTo(0.27, 12)
    }
    for (const [left, right] of [['LS', 'RS'], ['LE', 'RE'], ['LW', 'RW']] as const) {
      expect(frames[left]).not.toBe(frames[right])
      expect(frames[left].translation[0]).toBeLessThan(0)
      expect(frames[right].translation[0]).toBeGreaterThan(0)
    }
  })
})

describe('world pose queries', () => {
  const playerRoots = [
    origin,
    { x: 1.75, y: 0, z: -2.5 },
    { x: 0, y: 0.85, z: 0 },
    { x: -1.25, y: 0.45, z: 2.2 },
  ]

  it.each(poses)('maps the %s pose at translated and mirrored team roots', (poseId) => {
    for (const { x, y, z } of playerRoots) {
      const root: CharacterVector = [x, y, z]
      const teamBRoot = { x: -x, y, z: -z }
      const teamARoot = { x, y, z }
      for (const id of jointIds) {
        const local = getRootLocalJointFrame(id, poseId)
        const a = getWorldJointFrame(id, teamARoot, 'A', poseId)
        const b = getWorldJointFrame(id, teamBRoot, 'B', poseId)
        const [px, py, pz] = local.translation
        expectVector(a.translation, [x + px, y + py, z + pz])
        expectVector(b.translation, [-x - px, y + py, -z - pz])
        expectVector(a.translation, mapCharacterPointToWorld(local.translation, teamARoot, 'A'))
        expectVector(b.translation, mapCharacterPointToWorld(local.translation, teamBRoot, 'B'))
        for (const axis of axes) {
          const [ax, ay, az] = local.basis[axis]
          expectVector(a.basis[axis], [ax, ay, az])
          expectVector(b.basis[axis], [-ax, ay, -az])
        }
        expectRotation(a)
        expectRotation(b)
        const radius = distance(local.translation, identity.translation)
        expect(distance(a.translation, root)).toBeCloseTo(radius, 12)
        expect(distance(b.translation, [-x, y, -z])).toBeCloseTo(radius, 12)
      }
      for (const surfaceId of surfaceIds) {
        const surface = getDiagnosticHandSurface(surfaceId)
        const [nx, ny, nz] = getRootLocalJointFrame(surface.jointId, poseId).basis[2]
        for (const team of teams) {
          const playerRoot = team === 'A' ? teamARoot : teamBRoot
          const wrist = getWorldJointFrame(surface.jointId, playerRoot, team, poseId)
          const normal = getWorldHandSurfaceNormal(surfaceId, team, poseId)
          expectVector(normal, team === 'A' ? [nx, ny, nz] : [-nx, ny, -nz])
          expectVector(normal, wrist.basis[2])
          expect(dot(normal, normal)).toBeCloseTo(1, 12)
          const [p, q] = surface.localCorners.map((corner) => apply(wrist, corner))
          expect(distance(p, q)).toBeCloseTo(0.064, 12)
          expect(dot([p[0] - q[0], p[1] - q[1], p[2] - q[2]], normal)).toBeCloseTo(0, 12)
        }
      }
    }
  })

  it('keeps identical results across interleaved poses, teams, identities and roots', () => {
    const trials = poses.flatMap((poseId) =>
      playerRoots.flatMap((root) => teams.map((team) => ({ poseId, root, team }))),
    )
    const query = ({ poseId, root, team }: typeof trials[number]) => ({
      root: getWorldJointFrame('root', root, team, poseId),
      left: getWorldJointFrame('LW', root, team, poseId),
      right: getWorldJointFrame('RW', root, team, poseId),
      normals: surfaceIds.map((id) => getWorldHandSurfaceNormal(id, team, poseId)),
    })
    const expected = trials.map(query)
    for (const offset of [0, 1, 5, 11]) {
      for (let index = 0; index < trials.length; index++) {
        const caseIndex = (offset + 7 * index) % trials.length
        expect(query(trials[caseIndex])).toEqual(expected[caseIndex])
      }
    }
  })
})

describe('pose immutability and query boundaries', () => {
  it('freezes all shared objects and rejects changes at multiple nesting depths', () => {
    function expectFrozen(value: unknown) {
      if (value === null || typeof value !== 'object') return
      expect(Object.isFrozen(value)).toBe(true)
      Object.values(value).forEach(expectFrozen)
    }
    const geometry = getCharacterGeometry()
    const pose = getStaticCharacterPose('ready')
    const wrist = pose.frames.LW
    const palm = getDiagnosticHandSurface('L_PALM')
    expectFrozen(geometry)
    poses.forEach((id) => expectFrozen(getStaticCharacterPose(id)))
    expect(Reflect.set(geometry, 'version', 'invalid')).toBe(false)
    expect(Reflect.set(geometry.coordinates.axes, 'x', 'backward')).toBe(false)
    expect(Reflect.set(geometry.jointParents, 'LS', 'root')).toBe(false)
    expect(Reflect.set(pose.frames, 'LW', pose.frames.RW)).toBe(false)
    expect(Reflect.set(wrist.translation, 0, 999)).toBe(false)
    expect(Reflect.set(wrist.basis, 0, [0, 0, 0])).toBe(false)
    expect(Reflect.set(wrist.basis[0], 0, 999)).toBe(false)
    expect(Reflect.set(palm, 'jointId', 'RW')).toBe(false)
    expect(Reflect.set(palm.localCorners[0], 0, 999)).toBe(false)
    expect(Reflect.set(palm.localNormal, 2, -1)).toBe(false)
    expect(Reflect.set(geometry.hand.localOutline[0], 0, 999)).toBe(false)
    expect(getCharacterGeometry()).toBe(geometry)
    expect(getRootLocalJointFrame('LW', 'ready')).toBe(wrist)
    expect(wrist.translation[0]).toBe(-0.075)
  })

  it('preserves inputs and isolates each world result from other queries and players', () => {
    const root = Object.freeze({ x: 1.75, y: 0.3, z: -2.5 })
    const otherRoot = Object.freeze({ x: -7.1, y: 1, z: 1.8 })
    const point = Object.freeze([2, 3, 5] as const)
    const expected = getWorldJointFrame('LW', root, 'A', 'ready')
    const other = getWorldJointFrame('LW', otherRoot, 'B', 'ready')
    const changed = getWorldJointFrame('LW', root, 'A', 'ready')
    const worldPoint = mapCharacterPointToWorld(point, root, 'B')
    const normal = getWorldHandSurfaceNormal('L_PALM', 'B', 'ready')
    expect(Reflect.set(changed.translation, 1, 200)).toBe(true)
    expect(Reflect.set(changed.basis[0], 2, 300)).toBe(true)
    expect(Reflect.set(worldPoint, 0, 400)).toBe(true)
    expect(Reflect.set(normal, 2, 500)).toBe(true)
    expect(getWorldJointFrame('LW', root, 'A', 'ready')).toEqual(expected)
    expect(getWorldJointFrame('LW', otherRoot, 'B', 'ready')).toEqual(other)
    expect(expected.translation[1]).toBe(0.3 + 1.812)
    expectVector(other.translation, [-7.1 + 0.075, 1 + 1.812, 1.8 - 0.258])
    expect(mapCharacterPointToWorld(point, root, 'B')).toEqual([-0.25, 3.3, -7.5])
    expectVector(getWorldHandSurfaceNormal('L_PALM', 'B', 'ready'), [0, 0, -1])
    expect(point).toEqual([2, 3, 5])
    expect(root).toEqual({ x: 1.75, y: 0.3, z: -2.5 })
    expect(otherRoot).toEqual({ x: -7.1, y: 1, z: 1.8 })
  })

  it('defaults missing pose IDs to neutral and rejects invalid keys', () => {
    expect(getStaticCharacterPose()).toBe(getStaticCharacterPose('neutral'))
    expect(getRootLocalJointFrame('LW')).toBe(getRootLocalJointFrame('LW', 'neutral'))
    for (const invalid of ['block', '', '__proto__', 'constructor', ['ready'], null]) {
      expect(() => getStaticCharacterPose(invalid as CharacterPoseId)).toThrow(RangeError)
    }
    for (const invalid of ['leg', 'toString', ['LW'], null]) {
      expect(() => getRootLocalJointFrame(invalid as CharacterJointId)).toThrow(RangeError)
    }
    for (const invalid of ['PALM_BRIDGE', 'prototype', ['R_PALM'], null]) {
      expect(() => getDiagnosticHandSurface(invalid as HandSurfaceId)).toThrow(RangeError)
    }
  })

  it('rejects invalid teams, nonfinite roots, invalid local points and world overflow', () => {
    const invalidTeam = 'C' as 'A'
    expect(() => getWorldJointFrame('root', origin, invalidTeam)).toThrow(RangeError)
    expect(() => mapCharacterPointToWorld([0, 0, 0], origin, invalidTeam)).toThrow(RangeError)
    expect(() => getWorldHandSurfaceNormal('R_PALM', invalidTeam)).toThrow(RangeError)
    for (const root of [{ ...origin, x: NaN }, { ...origin, y: Infinity }, { ...origin, z: -Infinity }]) {
      expect(() => getWorldJointFrame('RW', root, 'A', 'ready')).toThrow(RangeError)
    }
    const invalidPoints: readonly unknown[] = [[NaN, 0, 0], [0, Infinity, 0], [0, 0, -Infinity], [0, 0], null]
    for (const point of invalidPoints) {
      expect(() => mapCharacterPointToWorld(point as CharacterVector, origin, 'A')).toThrow(RangeError)
    }
    expect(() => mapCharacterPointToWorld(
      [Number.MAX_VALUE, 0, 0], { ...origin, x: Number.MAX_VALUE }, 'A',
    )).toThrow(RangeError)
  })
})
