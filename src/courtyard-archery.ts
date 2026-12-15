import * as THREE from 'three'
import { BOW_RELEASE_MS, loadRangedArcher, type ArcherSteps } from './ranged-archer'

import { DEFAULT_BOW_RANGE } from './movement-tuning'
const SHOT_INTERVAL_MS = 950
const WINDUP_MS = 160
export const COURTYARD_MS_HEIGHT = 1.7

export function createCourtyardArchery(
  renderer: THREE.WebGLRenderer,
  onMaterial: (material: THREE.MeshStandardMaterial) => void,
  onReady: () => void,
  launch: (now: number, origin: THREE.Vector3, target: THREE.Vector3) => boolean,
) {
  const group = new THREE.Group()
  const rangeGeometry = new THREE.RingGeometry(DEFAULT_BOW_RANGE - .025, DEFAULT_BOW_RANGE, 96)
  rangeGeometry.rotateX(-Math.PI / 2)
  const rangeMaterial = new THREE.MeshBasicMaterial({ color: '#87cbb8', transparent: true, opacity: .27, depthWrite: false })
  const rangeRing = new THREE.Mesh(rangeGeometry, rangeMaterial)
  group.add(rangeRing)

  const forward = new THREE.Vector3()
  const origin = new THREE.Vector3()
  const readyPosition = new THREE.Vector3()
  let archer: Awaited<ReturnType<typeof loadRangedArcher>> | undefined
  let pending = false
  let failed = false
  let disposed = false
  let aimingSince = -Infinity
  let shotTime = -Infinity
  let lastPosedAge = -Infinity
  let hadSteps = false

  return {
    group,
    setRange(radius: number) { rangeRing.scale.setScalar(radius / DEFAULT_BOW_RANGE) },
    prepare() {
      if (archer || pending || failed || disposed) return
      pending = true
      void loadRangedArcher(renderer, COURTYARD_MS_HEIGHT).then(model => {
        if (disposed) {
          model.dispose()
          return
        }
        archer = model
        model.frame.visible = false
        group.add(model.frame)
        model.body.traverse(node => {
          if (!(node instanceof THREE.Mesh)) return
          for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
            if (material instanceof THREE.MeshStandardMaterial) onMaterial(material)
          }
        })
        onReady()
      }).catch(error => {
        failed = true
        console.warn('Could not load the courtyard archer.', error)
      }).finally(() => { pending = false })
    },
    update(now: number, player: THREE.Vector3, enemy: THREE.Vector3, aim: THREE.Vector3, selected: boolean, ready: boolean, steps?: ArcherSteps, alternate = false) {
      rangeRing.position.copy(player).setY(.02)
      rangeMaterial.opacity = selected ? .58 : .24
      const armed = ready && (alternate || archer !== undefined)
      const age = now - shotTime
      if (archer) archer.frame.visible = armed && !alternate
      if (armed) {
        if (aimingSince === -Infinity) aimingSince = now
        forward.subVectors(enemy, player).setY(0).normalize()
        origin.copy(player).addScaledVector(forward, .36).setY(1.17)
        const recoil = age < 145 ? 1 - THREE.MathUtils.smoothstep(age, 0, 145) : 0
        if (now - aimingSince >= WINDUP_MS && age >= SHOT_INTERVAL_MS && launch(now, origin, aim)) {
          shotTime = now
          if (!alternate) archer?.pose(origin, forward, 1, 0, steps)
          lastPosedAge = 0
        } else if (Math.min(age, BOW_RELEASE_MS) !== lastPosedAge || !readyPosition.equals(player) || now === aimingSince || steps !== undefined || hadSteps) {
          lastPosedAge = Math.min(age, BOW_RELEASE_MS)
          if (!alternate) archer?.pose(origin, forward, recoil, age, steps)
        }
        readyPosition.copy(player)
        hadSteps = steps !== undefined
      } else aimingSince = -Infinity

      return { armed: armed && !alternate, active: armed }
    },
    clear() {
      aimingSince = shotTime = lastPosedAge = -Infinity
      if (archer) archer.frame.visible = false
    },
    dispose() {
      disposed = true
      archer?.dispose()
      rangeGeometry.dispose()
      rangeMaterial.dispose()
    },
  }
}
