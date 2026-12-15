import * as THREE from 'three'
import { DEFAULT_WALK_SPEED, DEFAULT_ARCHER_STEP_DISTANCE, normalizeArcherStepDistance } from './movement-tuning'

// Tune each shin independently. Try 5 or -5 degrees first.
const LEFT_SHIN_DEGREES = -24
const RIGHT_SHIN_DEGREES = -6

// Walking torso motion only: 0 = steady, 1 = full sway and bob.
const BODY_MOTION_SCALE = 0.22

export const ARCHER_STRIDE_DURATION = 2 * DEFAULT_ARCHER_STEP_DISTANCE / DEFAULT_WALK_SPEED
const SAMPLES = 36
const STANCE = 0.56
const BOOT_FLEX_LIMIT = THREE.MathUtils.degToRad(12)
const smooth = (x: number) => x * x * (3 - 2 * x)

/** Plant the foot through stance, then lift and bring it forward. */
export function archerFootStep(phase: number, distance = DEFAULT_ARCHER_STEP_DISTANCE) {
  const stride = 2 * normalizeArcherStepDistance(distance) * STANCE
  const t = ((phase % 1) + 1) % 1
  if (t < STANCE) {
    const u = t / STANCE
    const heel = 0.08 * (1 - smooth(Math.min(1, u / 0.19)))
    const toe = 0.12 * smooth(Math.max(0, (u - 0.72) / 0.28))
    return { z: stride * (0.5 - u), lift: 0, pitch: toe - heel }
  }
  const u = (t - STANCE) / (1 - STANCE)
  return {
    z: stride * (smooth(u) - 0.5),
    lift: 0.13 * Math.sin(Math.PI * u) ** 2,
    pitch: THREE.MathUtils.lerp(0.12, -0.08, smooth(u))
  }
}

// Horizontal heading from a left/right pair, independent of which bone
// the imported rig puts on positive X. Bank is deliberately left alone.
export function archerPairYaw(across: THREE.Vector3) {
  return 0.5 * Math.atan2(-2 * across.z * across.x, across.x ** 2 - across.z ** 2)
}

export function limitArcherBootFlex(rest: THREE.Quaternion, target: THREE.Quaternion) {
  return rest.clone().rotateTowards(target, BOOT_FLEX_LIMIT)
}

function joint(frame: THREE.Object3D, label: string) {
  let result: THREE.Bone | undefined
  frame.traverse((node) => {
    if (node instanceof THREE.Bone && node.name.replace(/_/g, ' ').startsWith('Bip001 ' + label + ' ')) result = node
  })
  return result
}

function steer(bone: THREE.Bone, child: THREE.Bone, point: THREE.Vector3) {
  if (!bone.parent) return
  const origin = bone.getWorldPosition(new THREE.Vector3())
  const before = child.getWorldPosition(new THREE.Vector3()).sub(origin).normalize()
  const after = point.clone().sub(origin).normalize()
  const rotation = new THREE.Quaternion()
    .setFromUnitVectors(before, after)
    .multiply(bone.getWorldQuaternion(new THREE.Quaternion()))
  bone.quaternion.copy(bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(rotation))
  bone.updateMatrixWorld(true)
}

export function applyArcherShinTwist(knee: THREE.Bone, foot: THREE.Bone, degrees: number) {
  if (degrees === 0 || !Number.isFinite(degrees) || foot.position.lengthSq() < 1e-8) return
  // The line to the ankle is the shin's local twist axis. It keeps the ankle target planted.
  const axis = foot.position.clone().normalize()
  knee.rotateOnAxis(axis, THREE.MathUtils.degToRad(degrees))
  knee.updateMatrixWorld(true)
}

function leg(frame: THREE.Object3D, side: string) {
  const thigh = joint(frame, side + ' Thigh')
  const knee = joint(frame, side + ' Calf')
  const foot = joint(frame, side + ' Foot')
  const toe = joint(frame, side + ' Toe0')
  return thigh && knee && foot && foot.parent ? { thigh, knee, foot, toe } : undefined
}

/** Sample a two-bone gait on Archer's posed rig. Keep foot travel in world
 * units: the actor's position already moves at the same speed as the stance. */
export function createArcherWalk(frame: THREE.Object3D, stepDistance = DEFAULT_ARCHER_STEP_DISTANCE) {
  const left = leg(frame, 'L')
  const right = leg(frame, 'R')
  const hips = joint(frame, 'Pelvis')
  const chest = joint(frame, 'Spine')
  const neck = joint(frame, 'Neck')
  const head = joint(frame, 'Head')
  let leftEye: THREE.Bone | undefined
  let rightEye: THREE.Bone | undefined
  if (head) head.traverse(node => {
    if (!(node instanceof THREE.Bone)) return
    if (/^Bone_Eye_L_\d+_\d+$/.test(node.name)) leftEye = node
    if (/^Bone_Eye_R_\d+_\d+$/.test(node.name)) rightEye = node
  })
  const leftShoulder = joint(frame, 'L Clavicle')
  const rightShoulder = joint(frame, 'R Clavicle')
  if (!left || !right || !hips?.parent) return undefined
  const limbs = [left, right]
  const world = (node: THREE.Object3D) => node.getWorldPosition(new THREE.Vector3())
  const relative = (node: THREE.Object3D) => frame.worldToLocal(world(node)).multiplyScalar(frame.scale.x)
  const toWorld = (point: THREE.Vector3) => frame.localToWorld(point.divideScalar(frame.scale.x))
  const leftHip = relative(left.thigh)
  const rightHip = relative(right.thigh)
  const centre = leftHip.clone().add(rightHip).multiplyScalar(0.5)
  const halfStance = THREE.MathUtils.clamp(Math.abs(leftHip.x - rightHip.x) * 0.46, 0.075, 0.13)
  const stanceAngles = (left: THREE.Vector3, right: THREE.Vector3) => {
    const width = left.clone().sub(right)
    return {
      yaw: Math.atan2(-width.z, width.x),
      bank: Math.atan2(width.y, Math.hypot(width.x, width.z))
    }
  }
  const idleHip = stanceAngles(leftHip, rightHip)
  const torso = neck ? relative(neck).sub(relative(hips)) : new THREE.Vector3(0, 1, 0)
  const lean = THREE.MathUtils.clamp(0.1 - Math.atan2(torso.z, torso.y), -0.22, 0.36)
  const idleChest = leftShoulder && rightShoulder
    ? stanceAngles(relative(leftShoulder), relative(rightShoulder)) : idleHip
  const pairYaw = (left: THREE.Bone, right: THREE.Bone) => archerPairYaw(relative(left).sub(relative(right)))
  const frameRotation = frame.getWorldQuaternion(new THREE.Quaternion())
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(frameRotation)
  const sideAxis = new THREE.Vector3(1, 0, 0).applyQuaternion(frameRotation)
  const forwardAxis = new THREE.Vector3(0, 0, 1).applyQuaternion(frameRotation)
  const offsetWorld = (bone: THREE.Bone, yaw: number, bank: number, pitch = 0) => {
    if (!bone.parent) return
    const offset = new THREE.Quaternion()
      .setFromAxisAngle(up, yaw)
      .multiply(new THREE.Quaternion().setFromAxisAngle(forwardAxis, bank))
    offset.premultiply(new THREE.Quaternion().setFromAxisAngle(sideAxis, pitch))
    const next = offset.multiply(bone.getWorldQuaternion(new THREE.Quaternion()))
    bone.quaternion.copy(bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(next))
    bone.updateMatrixWorld(true)
  }
  const ankleHeight = (relative(left.foot).y + relative(right.foot).y) / 2
  const feet = limbs.map(({ thigh, knee, foot, toe }, i) => {
    const forward = toe ? relative(toe).sub(relative(foot)) : new THREE.Vector3(0, 0, 1)
    const yaw = THREE.MathUtils.clamp((i === 0 ? 0.07 : -0.07) - Math.atan2(forward.x, forward.z), -0.8, 0.8)
    return {
      footX: i === 0 ? halfStance : -halfStance,
      bootRest: foot.quaternion.clone(),
      height: THREE.MathUtils.lerp(relative(foot).y, ankleHeight, 0.75),
      upper: world(thigh).distanceTo(world(knee)),
      lower: world(knee).distanceTo(world(foot)),
      rotation: new THREE.Quaternion()
        .setFromAxisAngle(up, yaw)
        .multiply(foot.getWorldQuaternion(new THREE.Quaternion()))
    }
  })
  const bones = limbs.flatMap(({ thigh, knee, foot, toe }) => (toe ? [thigh, knee, foot, toe] : [thigh, knee, foot]))
  if (chest) bones.push(chest)
  if (head && leftEye && rightEye) bones.push(head)
  const rest = bones.map((bone) => bone.quaternion.clone())
  // The mesh weights the boot shaft to a parallel auxiliary chain rather
  // than the joints that drive walking. Retain each helper's offset from
  // its main joint, including the calf helpers that sit above the ankle.
  frame.updateWorldMatrix(true, true)
  const helpers = limbs.flatMap(({ thigh, knee }, index) => {
    const side = index === 0 ? 'L' : 'R'
    const entries: { bone: THREE.Bone; source: THREE.Bone; rank: number }[] = []
    frame.traverse((bone) => {
      if (!(bone instanceof THREE.Bone) || !bone.parent) return
      const prefix = 'Bone_' + side + '_'
      if (!bone.name.startsWith(prefix)) return
      const label = bone.name.slice(prefix.length)
      const rank = label.includes('_end_')
        ? -1
        : label.startsWith('Thigh_001_')
          ? 0
          : label.startsWith('Calf_002_')
            ? 1
            : label.startsWith('Calf_001_')
              ? 2
              : -1
      if (rank >= 0) entries.push({ bone, source: rank === 0 ? thigh : knee, rank })
    })
    return entries
      .sort((a, b) => a.rank - b.rank)
      .map(({ bone, source }) => ({
        bone,
        source,
        relative: source.matrixWorld.clone().invert().multiply(bone.matrixWorld),
        restPosition: bone.position.clone(),
        restRotation: bone.quaternion.clone(),
        positions: [] as number[],
        rotations: [] as number[]
      }))
  })
  const transform = new THREE.Matrix4()
  const localScale = new THREE.Vector3()
  const hipRest = hips.position.clone()
  const hipRotation = hips.quaternion.clone()
  const hipRotations: number[] = []
  const hipWorld = relative(hips)
  const rotations = bones.map(() => [] as number[])
  const positions: number[] = []
  const times = Array.from({ length: SAMPLES + 1 }, (_, i) => (i * ARCHER_STRIDE_DURATION) / SAMPLES)
  try {
    for (let i = 0; i <= SAMPLES; i++) {
      const phase = (i % SAMPLES) / SAMPLES
      bones.forEach((bone, index) => bone.quaternion.copy(rest[index]!))
      const bob = (BODY_MOTION_SCALE * (0.024 * (1 - Math.cos(phase * 4 * Math.PI)))) / 2
      const sway = BODY_MOTION_SCALE * Math.sin(phase * 2 * Math.PI)
      const twist = BODY_MOTION_SCALE * Math.cos(phase * 2 * Math.PI)
      const hip = new THREE.Vector3(0.038 * sway, hipWorld.y - 0.047 + bob, hipWorld.z)
      hips.position.copy(hips.parent!.worldToLocal(toWorld(hip)))
      hips.quaternion.copy(hipRotation)
      offsetWorld(hips, -idleHip.yaw + 0.11 * twist, -idleHip.bank + 0.045 * sway, lean + 0.018 * twist)
      positions.push(...hips.position.toArray())
      hipRotations.push(...hips.quaternion.toArray())
      if (chest) {
        offsetWorld(chest, 0, idleHip.bank - idleChest.bank - 0.065 * sway)
        if (neck) {
          const pelvis = relative(hips)
          const shoulder = relative(neck)
          const base = relative(chest)
          const arc = Math.hypot(shoulder.y - base.y, shoulder.z - base.z)
          if (arc > 0.001) {
            const desiredZ = pelvis.z + 0.12 * (shoulder.y - pelvis.y)
            const current = Math.atan2(shoulder.z - base.z, shoulder.y - base.y)
            const desired = Math.asin(THREE.MathUtils.clamp((desiredZ - base.z) / arc, -0.95, 0.95))
            offsetWorld(chest, 0, 0, THREE.MathUtils.clamp(desired - current, -0.25, 0.36))
          }
        }
        // The authored pose is asymmetric, so center the actual shoulder
        // landmarks after the pelvis and forward lean have been applied.
        if (leftShoulder && rightShoulder) offsetWorld(chest, -pairYaw(leftShoulder, rightShoulder), 0)
      }
      if (head && leftEye && rightEye) offsetWorld(head, -pairYaw(leftEye, rightEye), 0)
      limbs.forEach(({ thigh, knee, foot }, index) => {
        const data = feet[index]!
        const step = archerFootStep(phase + index * 0.5, stepDistance)
        const rollLift = Math.abs(step.pitch) * 0.075
        const target = toWorld(new THREE.Vector3(data.footX, data.height + step.lift + rollLift, centre.z + step.z))
        const origin = world(thigh)
        const line = target.clone().sub(origin)
        const distance = THREE.MathUtils.clamp(
          line.length(),
          Math.abs(data.upper - data.lower) + 0.001,
          data.upper + data.lower - 0.001
        )
        line.normalize()
        const pole = toWorld(new THREE.Vector3(data.footX, data.height, centre.z + 1)).sub(target)
        pole.addScaledVector(line, -pole.dot(line)).normalize()
        const along = (data.upper ** 2 - data.lower ** 2 + distance ** 2) / (2 * distance)
        const bend = Math.sqrt(Math.max(0, data.upper ** 2 - along ** 2))
        const kneeGoal = origin.clone().addScaledVector(line, along).addScaledVector(pole, bend)
        steer(thigh, knee, kneeGoal)
        steer(knee, foot, origin.clone().addScaledVector(line, distance))
        applyArcherShinTwist(knee, foot, index === 0 ? LEFT_SHIN_DEGREES : RIGHT_SHIN_DEGREES)
        const boot = new THREE.Quaternion().setFromAxisAngle(sideAxis, step.pitch).multiply(data.rotation)
        const desired = foot.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(boot)
        // The boot is skinned across the shin and ankle. Keep this joint
        // close to the standing pose and let the knee absorb the larger bend.
        foot.quaternion.copy(limitArcherBootFlex(data.bootRest, desired))
        foot.updateMatrixWorld(true)
      })
      for (const helper of helpers) {
        helper.bone.parent!.updateWorldMatrix(true, false)
        transform
          .copy(helper.bone.parent!.matrixWorld)
          .invert()
          .multiply(helper.source.matrixWorld)
          .multiply(helper.relative)
        transform.decompose(helper.bone.position, helper.bone.quaternion, localScale)
        helper.bone.updateMatrixWorld(true)
        helper.positions.push(...helper.bone.position.toArray())
        helper.rotations.push(...helper.bone.quaternion.toArray())
      }
      bones.forEach((bone, index) => rotations[index]!.push(...bone.quaternion.toArray()))
    }
  } finally {
    for (const helper of helpers) {
      helper.bone.position.copy(helper.restPosition)
      helper.bone.quaternion.copy(helper.restRotation)
    }
    hips.position.copy(hipRest)
    hips.quaternion.copy(hipRotation)
    bones.forEach((bone, index) => bone.quaternion.copy(rest[index]!))
    frame.updateMatrixWorld(true)
  }
  return new THREE.AnimationClip('Archer walk', ARCHER_STRIDE_DURATION, [
    new THREE.VectorKeyframeTrack(hips.name + '.position', times, positions),
    new THREE.QuaternionKeyframeTrack(hips.name + '.quaternion', times, hipRotations),
    ...bones.map(
      (bone, index) => new THREE.QuaternionKeyframeTrack(bone.name + '.quaternion', times, rotations[index]!)
    ),
    ...helpers.flatMap(({ bone, positions, rotations }) => [
      new THREE.VectorKeyframeTrack(bone.name + '.position', times, positions),
      new THREE.QuaternionKeyframeTrack(bone.name + '.quaternion', times, rotations)
    ])
  ])
}

// Rebuild from the same idle reference, not from whatever pose is playing
// when the user changes step distance in the preview.
export function createArcherGaitBuilder(frame: THREE.Object3D) {
  const joints: THREE.Bone[] = []
  frame.traverse(node => { if (node instanceof THREE.Bone) joints.push(node) })
  const capture = () => joints.map(bone => ({ position: bone.position.clone(), rotation: bone.quaternion.clone() }))
  const reference = capture()
  const restore = (pose: ReturnType<typeof capture>) => {
    joints.forEach((bone, index) => {
      bone.position.copy(pose[index]!.position)
      bone.quaternion.copy(pose[index]!.rotation)
    })
    frame.updateWorldMatrix(true, true)
  }
  return (distance: number) => {
    const previous = capture()
    try {
      restore(reference)
      return createArcherWalk(frame, distance)
    } finally { restore(previous) }
  }
}
