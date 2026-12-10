import type { TeamSide } from '@/game/team/teamTypes'
import type { PlayerPosition } from './indoorPlayerSpawns'
import {
  experimentalCharacterGeometry,
  staticCharacterPoses,
  type CharacterGeometry,
  type CharacterJointId,
  type CharacterPoseId,
  type CharacterVector,
  type DiagnosticHandSurface,
  type HandSurfaceId,
  type JointFrame,
  type StaticCharacterPose,
} from './characterPoseFixtures'

export type {
  CharacterBasis,
  CharacterGeometry,
  CharacterGeometryVersion,
  CharacterJointId,
  CharacterPoseId,
  CharacterVector,
  DiagnosticHandSurface,
  HandSurfaceId,
  JointFrame,
  StaticCharacterPose,
} from './characterPoseFixtures'

export function getCharacterGeometry(): CharacterGeometry {
  return experimentalCharacterGeometry
}

/** Omit the pose ID (or pass undefined) to resolve neutral. */
export function getStaticCharacterPose(poseId: CharacterPoseId = 'neutral'): StaticCharacterPose {
  if (typeof poseId !== 'string' || !Object.hasOwn(staticCharacterPoses, poseId)) {
    throw new RangeError('Unsupported character pose')
  }
  return staticCharacterPoses[poseId]
}

export function getRootLocalJointFrame(
  jointId: CharacterJointId,
  poseId?: CharacterPoseId,
): JointFrame {
  const { frames } = getStaticCharacterPose(poseId)
  if (typeof jointId !== 'string' || !Object.hasOwn(frames, jointId)) {
    throw new RangeError('Unknown character joint')
  }
  return frames[jointId]
}

export function getDiagnosticHandSurface(surfaceId: HandSurfaceId): DiagnosticHandSurface {
  const surface = experimentalCharacterGeometry.handSurfaces.find(({ id }) => id === surfaceId)
  if (!surface) {
    throw new RangeError('Unknown diagnostic hand surface')
  }
  return surface
}

function getTeamSign(teamSide: TeamSide): 1 | -1 {
  if (teamSide === 'A') return 1
  if (teamSide === 'B') return -1
  throw new RangeError('Unsupported character team')
}

function rotateForTeam([x, y, z]: CharacterVector, sign: 1 | -1): CharacterVector {
  return [sign * x, y, sign * z]
}

/**
 * Maps a root-local point in metres from the supplied foot-plane center.
 * World queries use JavaScript numbers and allocate independent results.
 * Unsupported keys and nonfinite coordinates (including overflow) throw RangeError.
 */
export function mapCharacterPointToWorld(
  point: CharacterVector,
  root: Readonly<PlayerPosition>,
  teamSide: TeamSide,
): CharacterVector {
  const sign = getTeamSign(teamSide)
  if (
    !Array.isArray(point) || point.length !== 3 ||
    !Number.isFinite(point[0]) || !Number.isFinite(point[1]) || !Number.isFinite(point[2])
  ) {
    throw new RangeError('Character point must have three finite coordinates')
  }
  if (!Number.isFinite(root?.x) || !Number.isFinite(root?.y) || !Number.isFinite(root?.z)) {
    throw new RangeError('Character root must have three finite coordinates')
  }
  const x = root.x + sign * point[0]
  const y = root.y + point[1]
  const z = root.z + sign * point[2]
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
    throw new RangeError('World character point must have three finite coordinates')
  }
  return [x, y, z]
}

export function getWorldJointFrame(
  jointId: CharacterJointId,
  root: Readonly<PlayerPosition>,
  teamSide: TeamSide,
  poseId?: CharacterPoseId,
): JointFrame {
  const frame = getRootLocalJointFrame(jointId, poseId)
  const translation = mapCharacterPointToWorld(frame.translation, root, teamSide)
  const sign = getTeamSign(teamSide)
  return {
    translation,
    basis: [
      rotateForTeam(frame.basis[0], sign),
      rotateForTeam(frame.basis[1], sign),
      rotateForTeam(frame.basis[2], sign),
    ],
  }
}

/** Maps a wrist-local normal through its precomputed wrist basis and the team rotation. */
export function getWorldHandSurfaceNormal(
  surfaceId: HandSurfaceId,
  teamSide: TeamSide,
  poseId?: CharacterPoseId,
): CharacterVector {
  const { jointId, localNormal: [x, y, z] } = getDiagnosticHandSurface(surfaceId)
  const { basis: [xAxis, yAxis, zAxis] } = getRootLocalJointFrame(jointId, poseId)
  return rotateForTeam([
    xAxis[0] * x + yAxis[0] * y + zAxis[0] * z,
    xAxis[1] * x + yAxis[1] * y + zAxis[1] * z,
    xAxis[2] * x + yAxis[2] * y + zAxis[2] * z,
  ], getTeamSign(teamSide))
}
