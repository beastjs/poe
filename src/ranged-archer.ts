import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import msUrl from './lib/models/ms.glb?url'
import bowUrl from './lib/models/alliance_bow.glb?url'
import { disposePracticeEnemy, fitPracticeEnemy, loadPracticeModel } from './practice-enemy'

export const BOW_RELEASE_MS = 450
const BOW_BLEND_IN_MS = 40

export type ArcherSteps = {
  left: THREE.Vector3
  right: THREE.Vector3
  weight: number
}

export async function loadRangedArcher(renderer: THREE.WebGLRenderer, height = 1.56) {
  const assets = await Promise.allSettled([loadPracticeModel(msUrl), loadPracticeModel(bowUrl)])
  if (assets[0].status !== 'fulfilled' || assets[1].status !== 'fulfilled') {
    for (const asset of assets) if (asset.status === 'fulfilled') disposePracticeEnemy(asset.value.scene)
    throw new Error('Could not load both archer models.')
  }
  const [ms, bow] = [assets[0].value, assets[1].value]
  const clip = bow.animations.find(clip => clip.name === 'Bow|Action')
  const bones = new Map<string, THREE.Bone>()
  ms.scene.traverse(node => {
    if (!(node instanceof THREE.Bone)) return
    const key = node.name.replace(/^mixamorig:?/, '').replace(/_\d+$/, '')
    bones.set(key, node)
  })
  const armBones = (side: string) => [bones.get(side + 'Arm'), bones.get(side + 'ForeArm'), bones.get(side + 'Hand')] as const
  const left = armBones('Left'), right = armBones('Right')
  if (!clip || !left[0] || !left[1] || !left[2] || !right[0] || !right[1] || !right[2]) {
    disposePracticeEnemy(ms.scene)
    disposePracticeEnemy(bow.scene)
    throw new Error('The archer or bow is missing an expected rig joint or clip.')
  }

  const frame = new THREE.Group()
  frame.name = 'Ranged Archer'
  const body = fitPracticeEnemy(ms.scene, height)
  body.name = 'MS Archer'
  const prop = new THREE.Group()
  prop.name = 'Alliance Bow'
  prop.scale.setScalar(.84)
  prop.add(bow.scene)
  frame.add(body, prop)
  const room = new RoomEnvironment()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const studio = (() => {
    try { return pmrem.fromScene(room, .04, .1, 30, { size: 128 }) }
    finally { pmrem.dispose(); room.dispose() }
  })()
  frame.traverse(node => {
    if (node instanceof THREE.SkinnedMesh) node.frustumCulled = false
    if (!(node instanceof THREE.Mesh)) return
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (!(material instanceof THREE.MeshStandardMaterial)) continue
      material.envMap = studio.texture
      material.envMapIntensity = 1.25
      material.needsUpdate = true
    }
  })

  const mixer = new THREE.AnimationMixer(bow.scene)
  mixer.clipAction(clip).play()
  mixer.setTime(0)
  const bowRest: { node: THREE.Object3D; position: THREE.Vector3; rotation: THREE.Quaternion; scale: THREE.Vector3 }[] = []
  bow.scene.traverse(node => {
    if (node instanceof THREE.Bone) bowRest.push({ node, position: node.position.clone(), rotation: node.quaternion.clone(), scale: node.scale.clone() })
  })
  let lastBowAge = Infinity
  // Bring the shoulder girdle forward for the longer hold without stretching an arm.
  for (const [side, angle] of [['Left', -.34], ['Right', .52]] as const) {
    const collar = bones.get(side + 'Shoulder')
    if (!collar?.parent) continue
    const parent = collar.parent.getWorldQuaternion(new THREE.Quaternion()).invert()
    const localUp = new THREE.Vector3(0, 1, 0).applyQuaternion(parent)
    collar.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(localUp, angle))
  }
  const leftArm = createLimb(left[0], left[1], left[2])
  const rightShoulder = right[0]
  const rightArm = createLimb(rightShoulder, right[1], right[2])
  const up = new THREE.Vector3(0, 1, 0)
  const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3()
  const flat = new THREE.Vector3(), side = new THREE.Vector3()
  const leftWrist = new THREE.Vector3(), rightWrist = new THREE.Vector3()
  const leftPole = new THREE.Vector3(), rightPole = new THREE.Vector3()
  const basis = new THREE.Matrix4()
  const stance = createStance(body, bones)
  const spine = bones.get('Spine')
  const spineRest = spine?.position.clone()
  const recoilOffset = new THREE.Vector3(), spineWorld = new THREE.Vector3()

  return {
    frame,
    body,
    pose(origin: THREE.Vector3, heading: THREE.Vector3, recoil = 0, shotAge = Infinity, steps?: ArcherSteps) {
      flat.set(heading.x, 0, heading.z)
      if (flat.lengthSq() < 1e-6) flat.set(1, 0, 0)
      flat.normalize()
      side.crossVectors(flat, up)
      body.position.copy(origin).addScaledVector(flat, -.36).addScaledVector(side, .075)
      body.position.y = THREE.MathUtils.clamp(origin.y - 1.17, -.22, 1.42)
      body.quaternion.setFromRotationMatrix(basis.makeBasis(x.copy(side).negate(), up, flat))

      // Keep the prop nearly upright so its upper limb clears her face.
      x.copy(flat).addScaledVector(up, heading.y * .32).normalize().negate()
      z.crossVectors(x, up)
      if (z.lengthSq() < 1e-6) z.copy(side).negate()
      z.normalize()
      y.crossVectors(z, x).normalize()
      prop.quaternion.setFromRotationMatrix(basis.makeBasis(x, y, z))
      recoilOffset.copy(heading).multiplyScalar(-.026 * recoil).addScaledVector(y, .006 * recoil)
      prop.position.copy(origin).addScaledVector(heading, -.198).addScaledVector(flat, .14)
        .addScaledVector(up, -.07).add(recoilOffset)

      // Play just the release and settle from the asset. The character no longer
      // draws the string, but the prop still animates on the frame the shot leaves.
      const age = Math.min(shotAge, BOW_RELEASE_MS)
      if (age !== lastBowAge) {
        const phase = THREE.MathUtils.clamp((age - BOW_BLEND_IN_MS) / (BOW_RELEASE_MS - BOW_BLEND_IN_MS), 0, 1)
        const weight = THREE.MathUtils.smoothstep(age, 0, BOW_BLEND_IN_MS)
          * (1 - THREE.MathUtils.smoothstep(age, BOW_RELEASE_MS - 80, BOW_RELEASE_MS))
        mixer.setTime(0)
        if (weight > 0) {
          mixer.setTime(1.89 + phase * .66)
          for (const { node, position, rotation, scale } of bowRest) {
            node.position.lerp(position, 1 - weight)
            node.quaternion.slerp(rotation, 1 - weight)
            node.scale.lerp(scale, 1 - weight)
          }
        }
        lastBowAge = age
      }
      frame.updateMatrixWorld(true)
      stance?.(flat, side, steps)
      if (spine?.parent && spineRest) {
        // Shift the upper body and the prop together so neither grip slips.
        spine.position.copy(spineRest)
        spine.getWorldPosition(spineWorld).add(recoilOffset)
        spine.position.copy(spine.parent.worldToLocal(spineWorld))
        spine.updateWorldMatrix(false, true)
      }
      // Both wrists ride the same prop, with the support hand below the grip.
      leftWrist.copy(prop.position).addScaledVector(heading, -.056).addScaledVector(side, -.047)
      rightWrist.copy(prop.position).addScaledVector(heading, -.077).addScaledVector(side, .099).addScaledVector(up, -.014)
      leftPole.copy(body.position).addScaledVector(flat, .15).addScaledVector(side, -.56)
      leftPole.y = origin.y - .26
      leftPole.add(recoilOffset)
      // Bias from the shoulder outward, rather than letting the support elbow
      // follow the wrist across the chest when the bow is held close.
      rightShoulder.getWorldPosition(rightPole).addScaledVector(side, 1).addScaledVector(up, -.11)
      leftArm(leftWrist, leftPole)
      rightArm(rightWrist, rightPole)
    },
    dispose() {
      mixer.stopAllAction()
      mixer.uncacheRoot(bow.scene)
      disposePracticeEnemy(frame)
      studio.dispose()
    },
  }
}

function createStance(body: THREE.Group, bones: Map<string, THREE.Bone>) {
  const hips = bones.get('Hips')
  const left = makeLeg('Left'), right = makeLeg('Right')
  if (!hips?.parent || !left || !right) return
  const hipParent = hips.parent
  const hipRest = hips.position.clone()
  const hipsWorld = new THREE.Vector3()
  const bodyYaw = new THREE.Quaternion(), spreadYaw = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)

  function makeLeg(side: string) {
    const upper = bones.get(side + 'UpLeg'), knee = bones.get(side + 'Leg'), ankle = bones.get(side + 'Foot')
    if (!upper || !knee || !ankle) return
    const rest = body.worldToLocal(ankle.getWorldPosition(new THREE.Vector3()))
    const rotation = body.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(ankle.getWorldQuaternion(new THREE.Quaternion()))
    return { rest, rotation, solve: createLimb(upper, knee, ankle), target: new THREE.Vector3(), pole: new THREE.Vector3(), yaw: new THREE.Quaternion() }
  }

  return (forward: THREE.Vector3, side: THREE.Vector3, steps?: ArcherSteps) => {
    // Keep the previous pose's fully planted step-back, including its weight shift.
    hips.position.copy(hipRest)
    hips.getWorldPosition(hipsWorld)
    const planted = 1 - (steps?.weight ?? 0)
    hipsWorld.addScaledVector(forward, -.075 * planted)
      .addScaledVector(side, .045 * planted)
    hipsWorld.y -= .078 * planted
    hips.position.copy(hipParent.worldToLocal(hipsWorld))
    hips.updateWorldMatrix(false, true)

    body.getWorldQuaternion(bodyYaw)
    for (const [leg, step] of [[left, 0], [right, 1]] as const) {
      body.localToWorld(leg.target.copy(leg.rest))
      leg.target.addScaledVector(forward, -.26 * step)
        .addScaledVector(side, .14 * step)
      if (steps) leg.target.lerp(step ? steps.right : steps.left, steps.weight)
      leg.pole.copy(leg.target).addScaledVector(forward, .55).addScaledVector(side, step ? .12 : -.08)
      leg.pole.y += .46
      leg.yaw.copy(bodyYaw).multiply(leg.rotation)
      if (step) leg.yaw.premultiply(spreadYaw.setFromAxisAngle(up, -.26))
      leg.solve(leg.target, leg.pole, leg.yaw)
    }
  }
}

function createLimb(upper: THREE.Bone, forearm: THREE.Bone, hand: THREE.Bone) {
  const upperBase = upper.quaternion.clone(), forearmBase = forearm.quaternion.clone(), handBase = hand.quaternion.clone()
  const origin = new THREE.Vector3(), elbow = new THREE.Vector3(), wrist = new THREE.Vector3()
  const goal = new THREE.Vector3(), axis = new THREE.Vector3(), bend = new THREE.Vector3()
  const from = new THREE.Vector3(), toward = new THREE.Vector3(), pos = new THREE.Vector3()
  const rotation = new THREE.Quaternion(), delta = new THREE.Quaternion(), parent = new THREE.Quaternion()
  function aim(bone: THREE.Bone, childPoint: THREE.Vector3, target: THREE.Vector3) {
    bone.getWorldPosition(pos)
    from.subVectors(childPoint, pos).normalize()
    toward.subVectors(target, pos).normalize()
    delta.setFromUnitVectors(from, toward)
    bone.getWorldQuaternion(rotation).premultiply(delta)
    bone.parent!.getWorldQuaternion(parent).invert()
    bone.quaternion.copy(parent.multiply(rotation))
    bone.updateWorldMatrix(false, true)
  }
  return (target: THREE.Vector3, pole: THREE.Vector3, endRotation?: THREE.Quaternion) => {
    upper.quaternion.copy(upperBase)
    forearm.quaternion.copy(forearmBase)
    hand.quaternion.copy(handBase)
    upper.updateWorldMatrix(true, true)
    upper.getWorldPosition(origin)
    forearm.getWorldPosition(elbow)
    hand.getWorldPosition(wrist)
    const a = elbow.distanceTo(origin), b = wrist.distanceTo(elbow)
    axis.subVectors(target, origin)
    const distance = THREE.MathUtils.clamp(axis.length(), Math.abs(a - b) + .001, a + b - .001)
    if (axis.lengthSq() < 1e-8) axis.set(1, 0, 0)
    axis.normalize()
    bend.subVectors(pole, origin).addScaledVector(axis, -axis.dot(bend))
    if (bend.lengthSq() < 1e-8) {
      bend.set(Math.abs(axis.y) > .95 ? 1 : 0, Math.abs(axis.y) > .95 ? 0 : 1, 0)
      bend.addScaledVector(axis, -axis.dot(bend))
    }
    bend.normalize()
    const along = (a * a - b * b + distance * distance) / (2 * distance)
    goal.copy(origin).addScaledVector(axis, along).addScaledVector(bend, Math.sqrt(Math.max(0, a * a - along * along)))
    aim(upper, elbow, goal)
    hand.getWorldPosition(wrist)
    goal.copy(origin).addScaledVector(axis, distance)
    aim(forearm, wrist, goal)
    if (endRotation) {
      hand.parent!.getWorldQuaternion(parent).invert()
      hand.quaternion.copy(parent.multiply(endRotation))
      hand.updateWorldMatrix(false, true)
    }
  }
}
