import type { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import type { CharacterPoseId } from '@/game/player/characterPose'
import type { TeamSide } from '@/game/team/teamTypes'
import { createTechnicalPlayerRig, type TechnicalPlayerRig } from './createTechnicalPlayerRig'

interface PlayerVisual {
  root: TransformNode
  team: TeamSide
}

export type TechnicalPlayerView = CharacterPoseId | 'capsule'

export function createTechnicalPresentation(
  players: readonly PlayerVisual[],
  createRig = createTechnicalPlayerRig,
) {
  const capsules = players.flatMap(({ root }) =>
    root.getChildMeshes(true).map((mesh) => ({ mesh, enabled: mesh.isEnabled(false) })),
  )
  const rigs: TechnicalPlayerRig[] = []
  const dispose = () => {
    for (const rig of rigs.splice(0)) rig.dispose()
    for (const { mesh, enabled } of capsules) {
      if (!mesh.isDisposed()) mesh.setEnabled(enabled)
    }
  }
  const apply = (view: TechnicalPlayerView, guides: boolean) => {
    if (view === 'capsule') {
      dispose()
      return
    }
    try {
      if (rigs.length === 0) {
        for (const { root, team } of players) rigs.push(createRig(root, team))
        for (const { mesh } of capsules) mesh.setEnabled(false)
      }
      for (const rig of rigs) {
        rig.setPose(view)
        rig.setDiagnostics(guides)
      }
    } catch (error) {
      dispose()
      throw error
    }
  }

  return { apply, dispose }
}
