import * as THREE from 'three'

const COMBO_WINDOW_MS = 460

type PoseBone = {
  bone: THREE.Bone
  rest: THREE.Quaternion
  world: THREE.Quaternion
  inverse: THREE.Quaternion
}

type Flinch = {
  at: number
  duration: number
  pitch: number
  yaw: number
  roll: number
  shoulder: number
  head: number
  arms: number
}

export function createRangedHitReaction(model: THREE.Object3D) {
  const rig = new Map<string, PoseBone>()
  const names = [
    'Spine', 'Spine1', 'Spine2', 'Head', 'LeftShoulder', 'RightShoulder',
    'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand',
  ]
  model.traverse(node => {
    if (!(node instanceof THREE.Bone)) return
    const name = names.find(key => node.name.includes(key + '_'))
    if (!name) return
    const world = node.getWorldQuaternion(new THREE.Quaternion())
    rig.set(name, { bone: node, rest: node.quaternion.clone(), world, inverse: world.clone().invert() })
  })
  if (!rig.size) return undefined

  let flinches: Flinch[] = []
  let lastHit = -Infinity
  let chain = 0
  let posed = false
  // Keep reaction variety separate from projectile spread and Auto Fire timing.
  let seed = (Math.random() * 0xffffffff) >>> 0 || 0x9e3779b9
  function roll() {
    seed ^= seed << 13
    seed ^= seed >>> 17
    seed ^= seed << 5
    return (seed >>> 0) / 0x100000000
  }

  const twist = new THREE.Quaternion()
  const euler = new THREE.Euler()
  const center = new THREE.Vector3()
  const sideAxis = new THREE.Vector3(), facing = new THREE.Quaternion()
  const upper = new THREE.Vector3(), lower = new THREE.Vector3()
  const elbowPoint = new THREE.Vector3(), hinge = new THREE.Vector3()
  const armSides = ['Left', 'Right'] as const

  function bendArm(side: typeof armSides[number], flex: number, lag: number) {
    const arm = rig.get(side + 'Arm')
    const elbow = rig.get(side + 'ForeArm')
    const hand = rig.get(side + 'Hand')
    if (!arm || !elbow || !hand) return
    elbow.bone.getWorldPosition(elbowPoint)
    elbow.bone.getWorldPosition(upper).sub(arm.bone.getWorldPosition(center))
    hand.bone.getWorldPosition(lower).sub(elbowPoint)
    hinge.crossVectors(upper, lower)
    if (hinge.lengthSq() < 1e-8) return
    hinge.normalize()
    // Bend in the plane of the animated elbow, and let the wrist lag in the opposite direction.
    twist.setFromAxisAngle(hinge, flex)
    elbow.bone.quaternion.copy(elbow.rest).multiply(elbow.inverse).multiply(twist).multiply(elbow.world)
    twist.setFromAxisAngle(hinge, -lag)
    hand.bone.quaternion.copy(hand.rest).multiply(hand.inverse).multiply(twist).multiply(hand.world)
  }
  function pose(name: string, x: number, y: number, z: number) {
    const joint = rig.get(name)
    if (!joint) return
    twist.setFromEuler(euler.set(x, y, z))
    joint.bone.quaternion.copy(joint.rest).multiply(joint.inverse).multiply(twist).multiply(joint.world)
  }

  function clearPose() {
    if (!posed) return
    for (const joint of rig.values()) joint.bone.quaternion.copy(joint.rest)
    model.updateMatrixWorld(true)
    posed = false
  }

  return {
    clearOverlay: clearPose,
    trigger(at: number, point: THREE.Vector3, direction: THREE.Vector3) {
      const time = Math.max(at, lastHit)
      chain = time - lastHit <= COMBO_WINDOW_MS ? Math.min(4, chain + 1) : 1
      lastHit = time
      model.getWorldPosition(center)
      model.getWorldQuaternion(facing)
      sideAxis.set(1, 0, 0).applyQuaternion(facing)
      const side = THREE.MathUtils.clamp(center.subVectors(point, center).dot(sideAxis) * 2.7, -1, 1)
      const variation = 0.72 + roll() * 0.55
      const strength = (1 + (chain - 1) * 0.22) * variation
      const twistSide = THREE.MathUtils.clamp(side * 0.55 + (roll() * 2 - 1) * 0.62, -1, 1)
      flinches.push({
        at: time,
        duration: 250 + roll() * 110 + (chain - 1) * 28,
        pitch: strength * (direction.z * 0.12 + (roll() - 0.5) * 0.1),
        yaw: strength * twistSide * 0.2,
        roll: strength * (-direction.x * 0.13 + (roll() - 0.5) * 0.12),
        shoulder: strength * (twistSide < 0 ? -1 : 1) * (0.10 + roll() * 0.10),
        head: strength * (roll() - 0.5) * 0.23,
        arms: strength * (0.24 + 0.17 * roll()),
      })
      if (flinches.length > 12) flinches.shift()
    },
    update(now: number) {
      clearPose()
      flinches = flinches.filter(flinch => now - flinch.at < flinch.duration)
      if (!flinches.length) return false
      let pitch = 0, yaw = 0, lean = 0, shoulder = 0, head = 0
      let leftElbow = 0, rightElbow = 0, leftWrist = 0, rightWrist = 0
      for (const flinch of flinches) {
        const age = Math.max(0, now - flinch.at)
        const amount = THREE.MathUtils.smoothstep(age, 0, 48) * (1 - THREE.MathUtils.smoothstep(age, 48, flinch.duration))
        pitch += flinch.pitch * amount
        yaw += flinch.yaw * amount
        lean += flinch.roll * amount
        shoulder += flinch.shoulder * amount
        head += flinch.head * amount
        const elbowPulse = THREE.MathUtils.smoothstep(age, 13, 76) * (1 - THREE.MathUtils.smoothstep(age, 76, flinch.duration))
        const wristPulse = THREE.MathUtils.smoothstep(age, 39, 122) * (1 - THREE.MathUtils.smoothstep(age, 122, flinch.duration))
        const leftBias = flinch.shoulder < 0 ? 1 : 0.48
        const rightBias = flinch.shoulder > 0 ? 1 : 0.48
        leftElbow += flinch.arms * elbowPulse * leftBias
        rightElbow += flinch.arms * elbowPulse * rightBias
        leftWrist += flinch.arms * wristPulse * leftBias * 0.48
        rightWrist += flinch.arms * wristPulse * rightBias * 0.48
      }
      const cap = (value: number, max: number) => THREE.MathUtils.clamp(value, -max, max)
      pitch = cap(pitch, 0.22)
      yaw = cap(yaw, 0.29)
      lean = cap(lean, 0.23)
      shoulder = cap(shoulder, 0.27)
      // Bind the additive flinch to this frame of the idle animation.
      for (const joint of rig.values()) {
        joint.rest.copy(joint.bone.quaternion)
        joint.bone.getWorldQuaternion(joint.world)
        joint.inverse.copy(joint.world).invert()
      }
      bendArm('Left', cap(leftElbow, 0.53), cap(leftWrist, 0.23))
      bendArm('Right', cap(rightElbow, 0.53), cap(rightWrist, 0.23))
      pose('Spine', pitch * 0.3, yaw * 0.32, lean * 0.33)
      pose('Spine1', pitch * 0.45, yaw * 0.43, lean * 0.47)
      pose('Spine2', pitch * 0.25, yaw * 0.25, lean * 0.2)
      pose('Head', -pitch * 0.2, cap(head, 0.2), -lean * 0.34)
      pose('LeftShoulder', pitch * 0.3, yaw * 0.19, Math.min(0, shoulder) - Math.abs(shoulder) * 0.12)
      pose('RightShoulder', pitch * 0.3, yaw * 0.19, Math.max(0, shoulder) + Math.abs(shoulder) * 0.12)
      model.updateMatrixWorld(true)
      posed = true
      return true
    },
    reset() {
      flinches.length = 0
      chain = 0
      lastHit = -Infinity
      clearPose()
    },
  }
}
