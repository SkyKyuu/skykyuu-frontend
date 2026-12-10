// Experimental CGPF-01 review-package fixture. Keep numbers at archived precision.
// A material geometry or pose change requires a new geometry version.
const geometryVersion = 'cgpf-experimental-v1'

export type CharacterGeometryVersion = typeof geometryVersion
export type CharacterPoseId = 'neutral' | 'ready'
export type HandSurfaceId = 'L_PALM' | 'R_PALM'

export type CharacterVector = readonly [x: number, y: number, z: number]
export type CharacterBasis = readonly [
  xAxis: CharacterVector,
  yAxis: CharacterVector,
  zAxis: CharacterVector,
]

export interface JointFrame {
  readonly translation: CharacterVector
  /** Basis columns in the reference coordinate system. */
  readonly basis: CharacterBasis
}

export interface StaticCharacterPose {
  readonly id: CharacterPoseId
  readonly geometryVersion: CharacterGeometryVersion
  readonly frames: Readonly<Record<CharacterJointId, JointFrame>>
}

type PalmCorners = readonly [CharacterVector, CharacterVector, CharacterVector, CharacterVector]

export interface DiagnosticHandSurface {
  readonly id: HandSurfaceId
  readonly jointId: 'LW' | 'RW'
  readonly geometryVersion: CharacterGeometryVersion
  readonly localCorners: PalmCorners
  readonly localNormal: CharacterVector
}

const jointParents = {
  root: null,
  torso: 'root',
  LS: 'torso',
  LE: 'LS',
  LW: 'LE',
  RS: 'torso',
  RE: 'RS',
  RW: 'RE',
} as const

export type CharacterJointId = keyof typeof jointParents

// This only traverses the module's acyclic plain reference data at initialization.
function freezeFixture<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) {
      freezeFixture(child)
    }
    Object.freeze(value)
  }
  return value
}

const localCorners: PalmCorners = [
  [-0.032, 0.038, 0.022],
  [0.032, 0.038, 0.022],
  [0.032, 0.182, 0.022],
  [-0.032, 0.182, 0.022],
]
const localNormal: CharacterVector = [0, 0, 1]

const localOutline: readonly CharacterVector[] = [
  [-0.04, 0.01200000000000001, 0.022],
  [0.038, 0.01200000000000001, 0.022],
  [0.046, 0.04400000000000004, 0.022],
  [0.04, 0.16599999999999993, 0.022],
  [0.035, 0.19199999999999995, 0.022],
  [0.012, 0.20399999999999996, 0.022],
  [-0.018, 0.19999999999999996, 0.022],
  [-0.034, 0.18799999999999994, 0.022],
  [-0.043, 0.15599999999999992, 0.022],
  [-0.046, 0.07899999999999996, 0.022],
]

const handSurfaces = [
  { id: 'L_PALM', jointId: 'LW', geometryVersion, localCorners, localNormal },
  { id: 'R_PALM', jointId: 'RW', geometryVersion, localCorners, localNormal },
] as const satisfies readonly DiagnosticHandSurface[]

export const experimentalCharacterGeometry = freezeFixture({
  version: geometryVersion,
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
  hand: {
    approximateWidth: 0.092,
    approximateLength: 0.192,
    extrusion: 0.032,
    localOutline,
  },
  jointParents,
  handSurfaces,
} as const)

export type CharacterGeometry = typeof experimentalCharacterGeometry

export const staticCharacterPoses: Readonly<Record<CharacterPoseId, StaticCharacterPose>> = freezeFixture({
  neutral: {
    id: 'neutral',
    geometryVersion,
    frames: {
      root: {
        translation: [0, 0, 0],
        basis: [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ],
      },
      torso: {
        translation: [0, 0.86, 0],
        basis: [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ],
      },
      LS: {
        translation: [-0.17, 1.5, 0.05],
        basis: [
          [-0.9392023045613878, 0.34336428338803426, 0],
          [-0.34224912190527035, -0.936152009917357, 0.08052920515418124],
          [0.027650852819573437, 0.07563321506530381, 0.996752249617344],
        ],
      },
      LE: {
        translation: [-0.27951971900968653, 1.2004313568264458, 0.075769345649338],
        basis: [
          [-0.9922778767136676, 0.12403473458920845, 0],
          [-0.12009010137672883, -0.9607208110138307, 0.25018771120151834],
          [0.03103196635636186, 0.2482557308508949, 0.9681973503184904],
        ],
      },
      LW: {
        translation: [-0.31194404638140333, 0.9410367378527114, 0.143320027673748],
        basis: [
          [-0.9922778767136676, 0.12403473458920845, 0],
          [-0.12009010137672883, -0.9607208110138307, 0.25018771120151834],
          [0.03103196635636186, 0.2482557308508949, 0.9681973503184904],
        ],
      },
      RS: {
        translation: [0.17, 1.5, 0.05],
        basis: [
          [-0.9392023045613878, -0.34336428338803426, 0],
          [0.34224912190527035, -0.936152009917357, 0.08052920515418124],
          [-0.027650852819573437, 0.07563321506530381, 0.996752249617344],
        ],
      },
      RE: {
        translation: [0.27951971900968653, 1.2004313568264458, 0.075769345649338],
        basis: [
          [-0.9922778767136676, -0.12403473458920845, 0],
          [0.12009010137672883, -0.9607208110138307, 0.25018771120151834],
          [-0.03103196635636186, 0.2482557308508949, 0.9681973503184904],
        ],
      },
      RW: {
        translation: [0.31194404638140333, 0.9410367378527114, 0.143320027673748],
        basis: [
          [-0.9922778767136676, -0.12403473458920845, 0],
          [0.12009010137672883, -0.9607208110138307, 0.25018771120151834],
          [-0.03103196635636186, 0.2482557308508949, 0.9681973503184904],
        ],
      },
    },
  },
  ready: {
    id: 'ready',
    geometryVersion,
    frames: {
      root: {
        translation: [0, 0, 0],
        basis: [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ],
      },
      torso: {
        translation: [0, 0.86, 0],
        basis: [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ],
      },
      LS: {
        translation: [-0.17, 1.5, 0.05],
        basis: [
          [0.7920333650471185, 0.6104778035703986, 0],
          [-0.45105495882048385, 0.5851983065827883, 0.6738637592986348],
          [0.41137886768232235, -0.5337225808605992, 0.7388556245329067],
        ],
      },
      LE: {
        translation: [-0.31433758682255486, 1.6872634581064923, 0.2656364029755632],
        basis: [
          [0.4621720810546706, -0.8867902612757962, 0],
          [0.886435506750203, 0.46198719219817697, -0.028282973983567303],
          [0.025081065888544196, 0.013071600944400408, 0.9995999566739908],
        ],
      },
      LW: {
        translation: [-0.075, 1.812, 0.258],
        basis: [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ],
      },
      RS: {
        translation: [0.17, 1.5, 0.05],
        basis: [
          [0.7920333650471185, -0.6104778035703986, 0],
          [0.45105495882048385, 0.5851983065827883, 0.6738637592986348],
          [-0.41137886768232235, -0.5337225808605992, 0.7388556245329067],
        ],
      },
      RE: {
        translation: [0.31433758682255486, 1.6872634581064923, 0.2656364029755632],
        basis: [
          [0.4621720810546706, 0.8867902612757962, 0],
          [-0.886435506750203, 0.46198719219817697, -0.028282973983567303],
          [-0.025081065888544196, 0.013071600944400408, 0.9995999566739908],
        ],
      },
      RW: {
        translation: [0.075, 1.812, 0.258],
        basis: [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ],
      },
    },
  },
})
