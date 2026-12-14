import { createBackstep } from './backstep'
import { createBloodSplats } from './blood-splats'
import { createHitSplinters, createSplinterPool, type SlashContact } from './hit-splinters'
import { createMagicMist } from './magic-mist'
import { disposePracticeEnemy, loadPracticeEnemy } from './practice-enemy'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { DEFAULT_SLASH_TUNING, type SlashTuning } from './slash-tuning'

const HEIGHT = 0.67
const MAX_SIMULTANEOUS = 16
const FULL_TURN = 2 * Math.PI
const STROKE_HALF_HEIGHT = 0.92
const SWEEP_FROM = -0.45
const SWEEP_TO = 0.82
const STEP_DISTANCE = 0.46
const STEP_LEAN = THREE.MathUtils.degToRad(8)
const STEP_OUT_MS = 150
const STEP_HOLD_MS = 65
const STEP_RECOVER_MS = 310

export function createMagicSlash(camera: THREE.Camera, renderer?: THREE.WebGLRenderer, onTargetReady?: () => void) {
  const group = new THREE.Group()
  const plane = new THREE.PlaneGeometry(2, 2)
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.AdditiveBlending,
    uniforms: {
      head: { value: -0.75 },
      sweepShare: { value: 0 },
      age: { value: 0 },
      haloGain: { value: 1 },
      curveRadius: { value: 0 },
      halfLength: { value: 1 },
      thickness: { value: 1 },
      bladeColor: { value: new THREE.Color().setStyle(DEFAULT_SLASH_TUNING.bladeColor, THREE.LinearSRGBColorSpace) },
      haloColor: { value: new THREE.Color().setStyle(DEFAULT_SLASH_TUNING.haloColor, THREE.LinearSRGBColorSpace) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float head;
      uniform float sweepShare;
      uniform float age;
      uniform float haloGain;
      uniform float curveRadius;
      uniform float halfLength;
      uniform float thickness;
      uniform vec3 bladeColor;
      uniform vec3 haloColor;
      float gaussian(float x) { return exp(-x * x); }
      void main() {
        vec2 p = 2.0 * vUv - 1.0;
        // Like GlowCursor's swept dye: hot center, cool wider halo.
        // The blade's centerline stays straight; only the halo ripples.
        float across = p.y;
        if (curveRadius > 0.0) {
          // Circle tangent to the original cut through the target center.
          float x = min(abs(p.x), 0.80) * halfLength;
          float radius = max(curveRadius, 1.15 * halfLength);
          float sag = x * x / (radius + sqrt(max(0.0001, radius * radius - x * x)));
          across -= sag / ${STROKE_HALF_HEIGHT};
        }
        float behind = head - p.x;
        float ink = 1.0 - smoothstep(0.65, 0.80, abs(p.x));
        float revealed = ink * smoothstep(-0.035, 0.018, behind);
        float along = clamp((p.x + 0.8) / 1.6, 0.0, 1.0);
        // Fade follows the same local axis as the sweep, even on a curved trail.
        float trailAge = (age - sweepShare) / (1.0 - sweepShare);
        float fade = 1.0 - smoothstep(0.38 * along, mix(0.68, 1.0, along), trailAge);
        // Match the needle taper at both tips, with a fuller middle.
        float tipDistance = min(along, 1.0 - along);
        float bladeProfile = mix(0.065, 1.0, smoothstep(0.0, 0.50, tipDistance));
        float width = 0.041 * bladeProfile * thickness;
        float ripple = sin(p.x * 19.0 - age * 8.0) * 0.016 * age;
        float core = gaussian(across / width) * revealed;
        // Taper the aura into the blade before either tip, with no glowing end caps.
        float auraEnvelope = smoothstep(0.045, 0.31, tipDistance);
        float haloWidth = (0.037 + 0.090 * bladeProfile * thickness) * (1.0 + 0.4 * age);
        float halo = gaussian((across - ripple * auraEnvelope) / max(0.008, haloWidth * sqrt(auraEnvelope)));
        halo *= auraEnvelope * smoothstep(-0.065, 0.035, behind);
        float hotspot = gaussian(behind / 0.064) * gaussian(across / (0.039 * thickness)) * auraEnvelope;
        float bladeLight = core * 0.76 + hotspot * 0.42;
        float haloLight = halo * 0.38 * haloGain;
        float total = bladeLight + haloLight;
        vec3 color = (bladeColor * bladeLight + haloColor * haloLight) / max(total, 0.0001);
        gl_FragColor = vec4(color, fade * total);
      }
    `,
  })
  const origin = new THREE.Vector3(0, HEIGHT, 0)
  const targetGeometry = new THREE.IcosahedronGeometry(0.34)
  const targetMaterial = new THREE.MeshBasicMaterial({ color: 0x8f9ba5, wireframe: true })
  const target = new THREE.Mesh(targetGeometry, targetMaterial)
  target.position.copy(origin)
  const baseGeometry = new THREE.RingGeometry(0.37, 0.43, 40)
  const baseMaterial = new THREE.MeshBasicMaterial({ color: 0x525f6b, side: THREE.DoubleSide })
  const base = new THREE.Mesh(baseGeometry, baseMaterial)
  base.position.y = 0.024
  base.rotation.x = -Math.PI / 2
  const fill = new THREE.HemisphereLight(0xf2f5ff, 0x9b8174, 2.0)
  const key = new THREE.DirectionalLight(0xffe9d5, 2.8)
  key.position.set(2.5, 4, 4)
  const rim = new THREE.DirectionalLight(0xe1eaff, 1.6)
  rim.position.set(-2, 2.5, -3)
  let studioMap: THREE.WebGLRenderTarget | undefined

  function lightEnemy(model: THREE.Object3D) {
    if (!renderer) return
    const room = new RoomEnvironment()
    const pmrem = new THREE.PMREMGenerator(renderer)
    try {
      studioMap = pmrem.fromScene(room, 0.04, 0.1, 30, { size: 128 })
    } finally {
      pmrem.dispose()
      room.dispose()
    }
    model.traverse(child => {
      if (!(child instanceof THREE.Mesh)) return
      for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
        if (!(material instanceof THREE.MeshStandardMaterial)) continue
        material.envMap = studioMap?.texture ?? null
        material.envMapIntensity = 1.25
        material.needsUpdate = true
      }
    })
  }
  const splinters = createHitSplinters()
  const bloodSplats = createBloodSplats()
  const blood = createHitSplinters('blood', bloodSplats)
  const bladeStreaks = createSplinterPool('blade')
  const streakOrigin = new THREE.Vector3()
  const streakVelocity = new THREE.Vector3()
  const streakInward = new THREE.Vector3()
  const contactLocal = new THREE.Vector3()
  const chipDirection = new THREE.Vector3()
  const inverseCut = new THREE.Quaternion()

  function shedBladeStreaks(mesh: THREE.Mesh, start: number, sweep: number, length: number,
      tuning: SlashTuning, color: THREE.Color) {
    const { curveRadius, streakCount, streakLife, streakLength, streakWidth, streakSpeed, streakSpread, streakGlow } = tuning
    if (streakCount <= 0 || streakGlow <= 0) return
    bladeStreaks.begin(start)
    const radius = Math.max(curveRadius, 1.15 * length)
    for (let i = 0; i < streakCount; i++) {
      const progress = 0.08 + (i + Math.random() * 0.8) * (0.84 / streakCount)
      const x = THREE.MathUtils.lerp(SWEEP_FROM, SWEEP_TO, progress) * length
      const root = Math.sqrt(Math.max(0.0001, radius * radius - x * x))
      const y = curveRadius > 0 ? x * x / (radius + root) : 0
      const slope = curveRadius > 0 ? x / root : 0
      const side = curveRadius > 0 ? Math.tan(THREE.MathUtils.degToRad(Math.random() * streakSpread)) : 0
      streakInward.set(-slope, 1, 0).normalize().applyQuaternion(mesh.quaternion)
      streakOrigin.set(x, y, 0.021).applyQuaternion(mesh.quaternion).add(mesh.position)
      streakVelocity.set(1 - slope * side, slope + side, 0).normalize()
        .multiplyScalar(streakSpeed * (1.9 + Math.random() * 1.7)).applyQuaternion(mesh.quaternion)
      bladeStreaks.add(streakOrigin, streakVelocity, start + sweep * progress, streakLife * (0.685 + Math.random() * 0.63),
        streakLength * (0.09 + Math.random() * 0.14), streakWidth * (0.009 + Math.random() * 0.007),
        streakGlow * (0.75 + Math.random() * 0.55), color, streakInward, curveRadius > 0 ? radius : 0)
    }
    bladeStreaks.flush()
  }
  group.add(target, base, fill, key, rim, splinters.mesh, blood.mesh, bloodSplats.mesh, bladeStreaks.mesh)
  const towardsCamera = new THREE.Vector3()
  camera.getWorldDirection(towardsCamera).negate()
  const center = origin.clone().addScaledVector(towardsCamera, 0.38)
  const modelHitCenter = new THREE.Vector3()
  const modelSize = new THREE.Vector3()
  const absoluteView = new THREE.Vector3()

  function updateCutCenter() {
    camera.getWorldDirection(towardsCamera).negate()
    if (modelSize.lengthSq() === 0) {
      center.copy(origin).addScaledVector(towardsCamera, 0.38)
      return
    }
    absoluteView.set(Math.abs(towardsCamera.x), Math.abs(towardsCamera.y), Math.abs(towardsCamera.z))
    center.copy(modelHitCenter).addScaledVector(towardsCamera, modelSize.dot(absoluteView) * 0.5 + 0.06)
  }
  const strokes = Array.from({ length: MAX_SIMULTANEOUS }, () => {
    const mesh = new THREE.Mesh(plane, material.clone())
    mesh.position.copy(center)
    mesh.renderOrder = 8
    mesh.visible = false
    group.add(mesh)
    return { mesh, mist: undefined as ReturnType<typeof createMagicMist> | undefined, mistEnabled: false, mistHead: undefined as number | undefined, start: -Infinity, sweep: 0, trail: 0 }
  })
  const raycaster = new THREE.Raycaster()
  const pointer = new THREE.Vector2()
  const pickRadiusSq = 0.49 ** 2
  let heading: number | undefined
  let cursor = 0
  let enemy: THREE.Object3D | undefined
  let backstep: ReturnType<typeof createBackstep>
  let defaultContact: SlashContact | undefined
  let recoilStarted = -Infinity
  let recoilFrom = 0
  let recoilAmount = 0
  // World -Z is behind the target. The camera is off-axis so the step reads in silhouette.
  const recoilRotation = new THREE.Quaternion()
  const recoilAxis = new THREE.Vector3(1, 0, 0)

  function poseRecoil(amount: number) {
    recoilAmount = amount
    recoilRotation.setFromAxisAngle(recoilAxis, -STEP_LEAN * amount)
    if (!enemy) return
    enemy.position.set(0, 0.03 * amount, -STEP_DISTANCE * amount)
    enemy.quaternion.copy(recoilRotation)
    enemy.updateMatrixWorld(true)
  }

  function updateRecoil(now: number) {
    if (!enemy || recoilStarted === -Infinity) return false
    const age = Math.max(0, now - recoilStarted)
    const recovery = (age - STEP_OUT_MS - STEP_HOLD_MS) / STEP_RECOVER_MS
    if (recovery >= 1) {
      recoilStarted = -Infinity
      poseRecoil(0)
      return false
    }
    const amount = age < STEP_OUT_MS
      ? THREE.MathUtils.lerp(recoilFrom, 1, 1 - (1 - age / STEP_OUT_MS) ** 3)
      : 1 - THREE.MathUtils.smoothstep(recovery, 0, 1)
    poseRecoil(amount)
    return true
  }
  const normalMatrix = new THREE.Matrix3()
  function surfaceContact(hit: THREE.Intersection): SlashContact {
    const normal = hit.face?.normal.clone().applyNormalMatrix(normalMatrix.getNormalMatrix(hit.object.matrixWorld)) ?? towardsCamera.clone()
    if (normal.dot(raycaster.ray.direction) > 0) normal.negate()
    return { point: hit.point, normal }
  }
  let loading = false
  let disposed = false
  group.visible = false

  function loadTarget() {
    if (loading || enemy || disposed) return
    loading = true
    void loadPracticeEnemy().then(model => {
      if (disposed) {
        disposePracticeEnemy(model)
        return
      }
      lightEnemy(model)
      enemy = model
      group.add(model)
      backstep = createBackstep(model)
      target.visible = false
      base.visible = false
      const bounds = new THREE.Box3().setFromObject(model, true)
      bounds.getSize(modelSize)
      bounds.getCenter(modelHitCenter)
      modelHitCenter.y = bounds.min.y + modelSize.y * 0.58
      updateCutCenter()
      raycaster.setFromCamera(pointer.copy(modelHitCenter.clone().project(camera)), camera)
      const chest = raycaster.intersectObject(model, true)[0]
      defaultContact = chest ? surfaceContact(chest) : { point: center.clone(), normal: towardsCamera.clone() }
      for (const stroke of strokes) {
        stroke.mesh.position.copy(center)
        stroke.mist?.dispose()
        if (stroke.mist) group.remove(stroke.mist.mesh)
        stroke.mist = undefined
      }
      onTargetReady?.()
    }).catch(error => {
      console.warn('Could not load the practice enemy; using the placeholder.', error)
    }).finally(() => { loading = false })
  }

  return {
    group,
    setEnabled(enabled: boolean) {
      group.visible = enabled
      if (enabled) loadTarget()
      if (!enabled) {
        heading = undefined
        recoilStarted = -Infinity
        poseRecoil(0)
        backstep?.reset()
        splinters.clear()
        blood.clear()
        bloodSplats.clear()
        bladeStreaks.clear()
        for (const stroke of strokes) {
          stroke.start = -Infinity
          stroke.mesh.visible = false
          stroke.mist?.clear()
          stroke.mistEnabled = false
        }
      }
    },
    clearMetalChips() {
      splinters.clear()
    },
    clearBlood() {
      blood.clear()
      bloodSplats.clear()
    },
    clearMist() {
      for (const stroke of strokes) {
        stroke.mist?.clear()
        stroke.mistEnabled = false
      }
    },
    pick(x: number, y: number) {
      if (!group.visible) return undefined
      raycaster.setFromCamera(pointer.set(x, y), camera)
      if (enemy) {
        const hit = raycaster.intersectObject(enemy, true)[0]
        return hit ? { contact: surfaceContact(hit) } : undefined
      }
      return raycaster.ray.distanceSqToSegment(base.position, origin) <= pickRadiusSq ? {} : undefined
    },
    fire(index: number, now: number, tuning: SlashTuning, contact?: SlashContact) {
      if (!group.visible || index !== 0) return
      updateCutCenter()
      if (!contact && defaultContact && enemy) {
        contact = {
          point: defaultContact.point.clone().applyQuaternion(recoilRotation).add(enemy.position),
          normal: defaultContact.normal.clone().applyQuaternion(recoilRotation),
        }
      }
      if (backstep) backstep.trigger(now)
      else if (enemy) {
        // Start from the displayed pose so repeat hits stay bounded and never snap.
        recoilFrom = recoilAmount
        recoilStarted = now
      }
      // Reverse to the side the last stroke exited, with a random pivot on that side.
      heading = heading === undefined ? Math.random() * FULL_TURN :
        (heading + Math.PI + THREE.MathUtils.degToRad((Math.random() * 2 - 1) * tuning.turnSpread)) % FULL_TURN
      const length = THREE.MathUtils.lerp(tuning.minLength, tuning.maxLength, Math.random())
      const stroke = strokes[cursor]
      cursor = (cursor + 1) % strokes.length
      stroke.start = now
      stroke.sweep = 1000 * tuning.sweepTime
      stroke.trail = 1000 * tuning.trailLife
      stroke.mesh.position.copy(center)
      if (enemy) stroke.mesh.position.applyQuaternion(recoilRotation).add(enemy.position)
      stroke.mesh.quaternion.copy(camera.quaternion)
      stroke.mesh.rotateZ(heading)
      stroke.mesh.scale.set(length, STROKE_HALF_HEIGHT, 1)
      if (contact && (tuning.metalChips || tuning.blood)) {
        inverseCut.copy(stroke.mesh.quaternion).invert()
        contactLocal.copy(contact.point).sub(stroke.mesh.position).applyQuaternion(inverseCut)
        const x = THREE.MathUtils.clamp(contactLocal.x, -0.8 * length, 0.8 * length)
        const radius = Math.max(tuning.curveRadius, 1.15 * length)
        const slope = tuning.curveRadius > 0 ? x / Math.sqrt(radius * radius - x * x) : 0
        chipDirection.set(1, slope, 0).normalize().applyQuaternion(stroke.mesh.quaternion)
        if (tuning.metalChips) splinters.burst(contact, towardsCamera, now, chipDirection, tuning)
        if (tuning.blood) blood.burst(contact, towardsCamera, now, chipDirection, tuning)
      }
      stroke.mesh.material.uniforms.curveRadius.value = tuning.curveRadius
      stroke.mesh.material.uniforms.halfLength.value = length
      stroke.mesh.material.uniforms.thickness.value = THREE.MathUtils.lerp(tuning.minThickness, tuning.maxThickness, Math.random())
      stroke.mesh.material.uniforms.bladeColor.value.setStyle(tuning.bladeColor, THREE.LinearSRGBColorSpace)
      stroke.mesh.material.uniforms.haloColor.value.setStyle(tuning.haloColor, THREE.LinearSRGBColorSpace)
      stroke.mesh.material.uniforms.haloGain.value = tuning.glow
      shedBladeStreaks(stroke.mesh, now, stroke.sweep, length, tuning,
        stroke.mesh.material.uniforms.haloColor.value)
      stroke.mistEnabled = tuning.magicMist
      stroke.mistHead = undefined
      if (stroke.mistEnabled && renderer) {
        if (!stroke.mist) {
          stroke.mist = createMagicMist(renderer, camera, stroke.mesh.position)
          group.add(stroke.mist.mesh)
        }
        stroke.mist.mesh.position.copy(stroke.mesh.position)
        stroke.mist.begin(length, heading, stroke.mesh.material.uniforms.haloColor.value, tuning.mistSize, tuning.mistDecay)
      } else stroke.mist?.clear()
    },
    update(now: number) {
      if (!group.visible) return false
      let playing = backstep ? backstep.update(now) : updateRecoil(now)
      if (splinters.update(now)) playing = true
      if (blood.update(now)) playing = true
      if (bloodSplats.update(now)) playing = true
      if (bladeStreaks.update(now)) playing = true
      for (const stroke of strokes) {
        const { mesh, start, sweep, trail, mist } = stroke
        const elapsed = now - start
        const lifetime = sweep + trail
        mesh.visible = elapsed >= 0 && elapsed < lifetime
        if (mist && stroke.mistEnabled && elapsed >= 0) {
          const head = Math.min(0.8, THREE.MathUtils.lerp(SWEEP_FROM, SWEEP_TO, Math.min(1, elapsed / sweep)))
          if (stroke.mistHead === undefined || head > stroke.mistHead) {
            const { curveRadius, halfLength } = mesh.material.uniforms
            mist.emit(stroke.mistHead ?? head, head, halfLength.value, curveRadius.value, now)
            stroke.mistHead = head
          }
        }
        if (mist?.update(now) || mesh.visible) playing = true
        if (!mesh.visible) continue
        const progress = Math.min(1, elapsed / sweep)
        const uniforms = mesh.material.uniforms
        uniforms.head.value = THREE.MathUtils.lerp(SWEEP_FROM, SWEEP_TO, progress)
        uniforms.sweepShare.value = sweep / lifetime
        uniforms.age.value = elapsed / lifetime
      }
      return playing
    },
    dispose() {
      disposed = true
      splinters.dispose()
      blood.dispose()
      bloodSplats.dispose()
      bladeStreaks.dispose()
      studioMap?.dispose()
      if (enemy) disposePracticeEnemy(enemy)
      for (const { mesh, mist } of strokes) {
        mesh.material.dispose()
        mist?.dispose()
      }
      material.dispose()
      plane.dispose()
      targetGeometry.dispose()
      targetMaterial.dispose()
      baseGeometry.dispose()
      baseMaterial.dispose()
    },
  }
}
