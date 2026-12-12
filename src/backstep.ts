import * as THREE from 'three'

const smooth = THREE.MathUtils.smoothstep
const local = new THREE.Quaternion()

function setWorldRotation(bone: THREE.Bone, rotation: THREE.Quaternion) {
  bone.parent?.getWorldQuaternion(local)
  bone.quaternion.copy(local.invert()).multiply(rotation)
  bone.updateWorldMatrix(false, true)
}

function trackLeg(hip: THREE.Bone, knee: THREE.Bone, ankle: THREE.Bone, toe: THREE.Bone) {
  const foot = ankle.getWorldPosition(new THREE.Vector3())
  const kneeStart = knee.getWorldPosition(new THREE.Vector3())
  const a = kneeStart.distanceTo(hip.getWorldPosition(new THREE.Vector3()))
  const b = kneeStart.distanceTo(foot)
  const facing = toe.getWorldPosition(new THREE.Vector3()).sub(foot).setY(0).normalize()
  const footRotation = ankle.getWorldQuaternion(new THREE.Quaternion())
  const nodes = [hip, knee, ankle]
  const rotations = nodes.map(bone => bone.quaternion.clone())
  const h = new THREE.Vector3(), k = new THREE.Vector3(), f = new THREE.Vector3()
  const axis = new THREE.Vector3(), bend = new THREE.Vector3(), goal = new THREE.Vector3()
  const dir = new THREE.Vector3(), desired = new THREE.Vector3()
  const turn = new THREE.Quaternion(), world = new THREE.Quaternion()
  const footTarget = new THREE.Vector3()
  return {
    facing,
    reset() {
      nodes.forEach((bone, i) => bone.quaternion.copy(rotations[i]))
    },
    solve(distance: number, lift: number, influence: number) {
      hip.getWorldPosition(h)
      footTarget.copy(foot).addScaledVector(facing, -distance).y += lift
      axis.subVectors(footTarget, h)
      const d = THREE.MathUtils.clamp(axis.length(), Math.abs(a - b) + 0.0001, a + b - 0.00005)
      axis.normalize()
      bend.copy(facing).addScaledVector(axis, -facing.dot(axis)).normalize()
      const along = (d * d + a * a - b * b) / (2 * d)
      goal.copy(h).addScaledVector(axis, along).addScaledVector(bend, Math.sqrt(Math.max(0, a * a - along * along)))
      knee.getWorldPosition(k)
      turn.setFromUnitVectors(dir.subVectors(k, h).normalize(), desired.subVectors(goal, h).normalize())
      setWorldRotation(hip, turn.multiply(hip.getWorldQuaternion(world)))
      knee.getWorldPosition(k)
      ankle.getWorldPosition(f)
      goal.copy(h).addScaledVector(axis, d)
      turn.setFromUnitVectors(dir.subVectors(f, k).normalize(), desired.subVectors(goal, k).normalize())
      setWorldRotation(knee, turn.multiply(knee.getWorldQuaternion(world)))
      setWorldRotation(ankle, footRotation)
      nodes.forEach((bone, i) => bone.quaternion.slerp(rotations[i], 1 - influence))
    },
  }
}

export function createBackstep(model: THREE.Object3D) {
  function find(token: string) {
    let found: THREE.Bone | undefined
    model.traverse(node => {
      if (node instanceof THREE.Bone && node.name.includes(token + '_')) found = node
    })
    return found
  }
  function leg(side: 'Left' | 'Right') {
    const hip = find(side + 'UpLeg'), knee = find(side + 'Leg')
    const ankle = find(side + 'Foot'), toe = find(side + 'ToeBase')
    if (hip && knee && ankle && toe) return trackLeg(hip, knee, ankle, toe)
  }
  const planted = leg('Left'), stepping = leg('Right')
  if (!planted || !stepping) return
  const forward = planted.facing.clone().add(stepping.facing).normalize()
  const leanAxis = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0))
  const spine = find('Spine1')
  const spineRest = spine?.quaternion.clone()
  const turn = new THREE.Quaternion()
  const leanRotation = new THREE.Quaternion()
  let start = -Infinity
  function reset() {
    start = -Infinity
    model.position.set(0, 0, 0)
    planted?.reset()
    stepping?.reset()
    if (spine && spineRest) spine.quaternion.copy(spineRest)
    model.updateMatrixWorld(true)
  }
  return {
    trigger(now: number) {
      // A planted foot finishes its current step instead of teleporting on repeat hits.
      if (start === -Infinity) start = now
    },
    reset,
    update(now: number) {
      if (start === -Infinity) return false
      const age = Math.max(0, now - start)
      if (age >= 720) {
        reset()
        return false
      }
      const out = smooth(age, 35, 220), back = smooth(age, 385, 675)
      const body = smooth(age, 0, 235) * (1 - smooth(age, 325, 665))
      const lift = 0.09 * (Math.sin(Math.PI * out) * (1 - back) + Math.sin(Math.PI * back))
      model.position.copy(forward).multiplyScalar(-0.15 * body).y = -0.04 * body
      planted.reset()
      stepping.reset()
      if (spine && spineRest) {
        spine.quaternion.copy(spineRest)
        spine.updateWorldMatrix(true, false)
        spine.getWorldQuaternion(turn)
        const lean = THREE.MathUtils.degToRad(12) * smooth(age, 0, 100) * (1 - smooth(age, 155, 380))
        setWorldRotation(spine, leanRotation.setFromAxisAngle(leanAxis, lean).multiply(turn))
      }
      model.updateMatrixWorld(true)
      if (age > 0) {
        const influence = smooth(age, 0, 75) * (1 - smooth(age, 640, 720))
        planted.solve(0, 0, influence)
        stepping.solve(0.32 * (out - back), lift, influence)
      }
      model.updateMatrixWorld(true)
      return true
    },
  }
}
