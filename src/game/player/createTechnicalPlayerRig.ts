import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color'
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector'
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder'
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder'
import { CreateLineSystem } from '@babylonjs/core/Meshes/Builders/linesBuilder'
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder'
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh'
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import {
  getCharacterGeometry,
  getStaticCharacterPose,
  type CharacterJointId,
  type CharacterPoseId,
  type CharacterVector,
  type DiagnosticHandSurface,
  type JointFrame,
} from '@/game/player/characterPose'
import type { TeamSide } from '@/game/team/teamTypes'

const geometry = getCharacterGeometry()
const jointIds = Object.keys(geometry.jointParents) as CharacterJointId[]
const arms = [
  ['LS', 'LE', 'LW'],
  ['RS', 'RE', 'RW'],
] as const

// The torso and head follow the CGPF-01 experimental study. Other dimensions
// in this module affect presentation only.
const torso = { width: 0.302, bottom: 0.86, top: 1.467, depth: 0.232 }
const head = { diameter: 0.17, y: 1.69, z: 0.025 }

const vector = (point: CharacterVector) => new Vector3(...point)
const dot = ([x, y, z]: CharacterVector, v: CharacterVector) => x * v[0] + y * v[1] + z * v[2]

function getVisualPose(poseId: CharacterPoseId) {
  const { frames } = getStaticCharacterPose(poseId)
  const rotation = Matrix.Identity()
  return jointIds.map((id) => {
    const parentId = geometry.jointParents[id]
    const frame: JointFrame = frames[id]
    const parent = parentId ? frames[parentId] : frames.root
    const difference: CharacterVector = [
      frame.translation[0] - parent.translation[0],
      frame.translation[1] - parent.translation[1],
      frame.translation[2] - parent.translation[2],
    ]
    const [x, y, z] = parent.basis
    const toLocal = (p: CharacterVector) => new Vector3(dot(x, p), dot(y, p), dot(z, p))
    Matrix.FromXYZAxesToRef(
      toLocal(frame.basis[0]), toLocal(frame.basis[1]), toLocal(frame.basis[2]), rotation,
    )
    return {
      id,
      position: toLocal(difference),
      rotation: Quaternion.FromRotationMatrix(rotation).normalize(),
    }
  })
}

// Cached as soon as the development-only chunk is loaded.
const poses = { neutral: getVisualPose('neutral'), ready: getVisualPose('ready') }

function attach<T extends AbstractMesh>(mesh: T, parent: TransformNode, material?: StandardMaterial): T {
  mesh.parent = parent
  mesh.isPickable = false
  if (material) mesh.material = material
  return mesh
}

function createHand(name: string, wrist: TransformNode, material: StandardMaterial) {
  const positions: number[] = []
  const indices: number[] = []
  const perimeter = geometry.hand.localOutline
  // Place the archived perimeter on the outward face and extrude inward along -Z.
  for (const depth of [0, geometry.hand.extrusion]) {
    for (const [x, y, z] of perimeter) positions.push(x, y, z - depth)
  }
  const size = perimeter.length
  for (let i = 1; i < size - 1; i++) {
    indices.push(0, i + 1, i, size, size + i, size + i + 1)
  }
  for (let i = 0; i < size; i++) {
    const next = (i + 1) % size
    indices.push(i, next, size + next, i, size + next, size + i)
  }
  const hand = attach(new Mesh(name, wrist.getScene()), wrist, material)
  const data = new VertexData()
  data.positions = positions
  data.indices = indices
  data.normals = []
  VertexData.ComputeNormals(positions, indices, data.normals)
  data.applyToMesh(hand)
  // Keep sharp edges and independent face normals for the planar prism.
  hand.convertToFlatShadedMesh()
  return hand
}

function showPalm(surface: DiagnosticHandSurface, wrist: TransformNode) {
  const parent = new TransformNode(`${wrist.name}-guides`, wrist.getScene())
  parent.parent = wrist
  const corners = surface.localCorners.map(vector)
  const normal = vector(surface.localNormal)
  const center = corners[0].add(corners[2]).scale(0.5)
  const origin = Vector3.Zero()
  const palm = new Color4(1, 0.98, 0.55, 1)
  const axis = [new Color4(1, 0.35, 0.28, 1), new Color4(0.36, 1, 0.49, 1), new Color4(0.42, 0.72, 1, 1)]
  const lines = [
    [...corners, corners[0]],
    [center, center.add(normal.scale(0.14))],
    ...corners.map((corner) => [corner, corner.add(normal.scale(0.014))]),
    [origin, new Vector3(0.075, 0, 0)],
    [origin, new Vector3(0, 0.075, 0)],
    [origin, new Vector3(0, 0, 0.075)],
  ]
  const colors = lines.map((line, i) => line.map(() => axis[i - 6] ?? palm))
  const markers = attach(CreateLineSystem(`${wrist.name}-${surface.id}`, { lines, colors }, wrist.getScene()), parent)
  if (markers.material) markers.material.zOffset = -2
  return parent
}

export interface TechnicalPlayerRig {
  readonly joints: Readonly<Record<CharacterJointId, TransformNode>>
  setPose(id: CharacterPoseId): void
  setDiagnostics(enabled: boolean): void
  dispose(): void
}

export function createTechnicalPlayerRig(
  playerRoot: TransformNode,
  team: TeamSide,
): TechnicalPlayerRig {
  const scene = playerRoot.getScene()
  const name = `${playerRoot.name}-technical`
  const root = new TransformNode(name, scene)
  root.parent = playerRoot
  const joints = { root } as Record<CharacterJointId, TransformNode>
  const materials: StandardMaterial[] = []
  const guides: TransformNode[] = []
  let disposed = false

  const material = (suffix: string, color: Color3) => {
    const result = new StandardMaterial(`${name}-${suffix}`, scene)
    materials.push(result)
    result.diffuseColor = color
    result.specularColor.set(0, 0, 0)
    return result
  }
  const dispose = () => {
    if (disposed) return
    disposed = true
    root.dispose()
    // Scene or root disposal can run after a partial initialization.
    for (const item of materials) {
      if (scene.materials.includes(item)) item.dispose()
    }
  }

  try {
    for (const id of jointIds) {
      const parent = geometry.jointParents[id]
      if (parent) {
        const joint = new TransformNode(`${name}-${id}`, scene)
        joint.parent = joints[parent]
        joints[id] = joint
      }
      joints[id].rotationQuaternion = Quaternion.Identity()
    }
    const shell = material('shell', team === 'A' ? new Color3(0.18, 0.46, 0.76) : new Color3(0.86, 0.29, 0.16))
    const sides = [
      material('left', new Color3(0.42, 0.87, 0.79)),
      material('right', new Color3(0.98, 0.68, 0.28)),
    ]
    const body = attach(CreateBox(`${name}-chest`, {
      width: torso.width, height: torso.top - torso.bottom, depth: torso.depth,
    }, scene), joints.torso, shell)
    body.position.y = (torso.top - torso.bottom) / 2
    const helmet = attach(CreateSphere(`${name}-head`, { diameter: head.diameter, segments: 12 }, scene), root, shell)
    helmet.position.set(0, head.y, head.z)
    const neckTop = head.y - head.diameter / 2
    const neck = attach(CreateCylinder(`${name}-neck`, {
      height: neckTop - torso.top + 0.03, diameter: 0.095, tessellation: 10,
    }, scene), root, shell)
    neck.position.set(0, (neckTop + torso.top) / 2, head.z)
    const shoulderReference = geometry.shoulderReference
    const collar = attach(CreateBox(`${name}-collar`, {
      width: 2 * shoulderReference.lateralOffset, height: 0.08, depth: 0.105,
    }, scene), joints.torso, shell)
    collar.position.set(0, shoulderReference.height - torso.bottom - 0.027, shoulderReference.forwardOffset)

    const lower = attach(CreateBox(`${name}-foot-column`, {
      width: 0.21, height: torso.bottom, depth: 0.17,
    }, scene), root, shell)
    lower.position.y = torso.bottom / 2

    for (const [[shoulder, elbow, wrist], side] of arms.map((chain, i) => [chain, sides[i]] as const)) {
      for (const id of [shoulder, elbow, wrist]) {
        attach(CreateSphere(`${name}-${id}-marker`, { diameter: 0.065, segments: 8 }, scene), joints[id], side)
      }
      for (const [id, length, diameter] of [
        [shoulder, geometry.upperArmLength, 0.071],
        [elbow, geometry.forearmLength, 0.055],
      ] as const) {
        // The archived joint basis points +Y toward its child joint.
        const segment = attach(CreateCylinder(`${name}-${id}-segment`, {
          height: length, diameter, tessellation: 10,
        }, scene), joints[id], side)
        segment.position.y = length / 2
      }
      createHand(`${name}-${wrist}-hand`, joints[wrist], side)
    }
    for (const surface of geometry.handSurfaces) guides.push(showPalm(surface, joints[surface.jointId]))
    const foot = new TransformNode(`${name}-foot-guide`, scene)
    foot.parent = root
    const footMarker = new Color4(1, 0.98, 0.55, 1)
    const footLines = [
      [new Vector3(-0.18, 0, 0), new Vector3(0.18, 0, 0)],
      [new Vector3(0, 0, -0.16), new Vector3(0, 0, 0.16)],
      [Vector3.Zero(), new Vector3(0, 0.13, 0)],
    ]
    attach(CreateLineSystem(`${name}-foot-origin`, {
      lines: footLines, colors: footLines.map(() => [footMarker, footMarker]),
    }, scene), foot)
    guides.push(foot)

    let selected: CharacterPoseId | undefined
    const setPose = (id: CharacterPoseId) => {
      if (selected === id) return
      for (const { id: joint, position, rotation } of poses[id]) {
        joints[joint].position.copyFrom(position)
        joints[joint].rotationQuaternion!.copyFrom(rotation)
      }
      selected = id
    }
    const setDiagnostics = (enabled: boolean) => {
      for (const guide of guides) guide.setEnabled(enabled)
    }
    setPose('neutral')
    setDiagnostics(false)
    return { joints, setPose, setDiagnostics, dispose }
  } catch (error) {
    dispose()
    throw error
  }
}
