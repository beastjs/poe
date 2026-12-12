import { createMagicMist } from './magic-mist'
import * as THREE from 'three'
import { DEFAULT_SLASH_TUNING, type SlashTuning } from './slash-tuning'

const HEIGHT = 0.67
const MAX_SIMULTANEOUS = 16
const FULL_TURN = 2 * Math.PI
const STROKE_HALF_HEIGHT = 0.92

export function createMagicSlash(camera: THREE.Camera, renderer?: THREE.WebGLRenderer) {
  const group = new THREE.Group()
  const plane = new THREE.PlaneGeometry(2, 2)
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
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
  group.add(target, base)
  const towardsCamera = new THREE.Vector3()
  camera.getWorldDirection(towardsCamera).negate()
  const center = origin.clone().addScaledVector(towardsCamera, 0.38)
  const strokes = Array.from({ length: MAX_SIMULTANEOUS }, () => {
    const mesh = new THREE.Mesh(plane, material.clone())
    mesh.position.copy(origin).addScaledVector(towardsCamera, 0.38)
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
  group.visible = false

  return {
    group,
    setEnabled(enabled: boolean) {
      group.visible = enabled
      if (!enabled) {
        heading = undefined
        for (const stroke of strokes) {
          stroke.start = -Infinity
          stroke.mesh.visible = false
          stroke.mist?.clear()
          stroke.mistEnabled = false
        }
      }
    },
    clearMist() {
      for (const stroke of strokes) {
        stroke.mist?.clear()
        stroke.mistEnabled = false
      }
    },
    pick(x: number, y: number) {
      if (!group.visible) return -1
      raycaster.setFromCamera(pointer.set(x, y), camera)
      return raycaster.ray.distanceSqToSegment(base.position, origin) <= pickRadiusSq ? 0 : -1
    },
    fire(index: number, now: number, tuning: SlashTuning) {
      if (!group.visible || index !== 0) return
      // Reverse to the side the last stroke exited, with a random pivot on that side.
      heading = heading === undefined ? Math.random() * FULL_TURN :
        (heading + Math.PI + THREE.MathUtils.degToRad((Math.random() * 2 - 1) * tuning.turnSpread)) % FULL_TURN
      const length = THREE.MathUtils.lerp(tuning.minLength, tuning.maxLength, Math.random())
      const stroke = strokes[cursor]
      cursor = (cursor + 1) % strokes.length
      stroke.start = now
      stroke.sweep = 1000 * tuning.sweepTime
      stroke.trail = 1000 * tuning.trailLife
      stroke.mesh.quaternion.copy(camera.quaternion)
      stroke.mesh.rotateZ(heading)
      stroke.mesh.scale.set(length, STROKE_HALF_HEIGHT, 1)
      stroke.mesh.material.uniforms.curveRadius.value = tuning.curveRadius
      stroke.mesh.material.uniforms.halfLength.value = length
      stroke.mesh.material.uniforms.thickness.value = THREE.MathUtils.lerp(tuning.minThickness, tuning.maxThickness, Math.random())
      stroke.mesh.material.uniforms.bladeColor.value.setStyle(tuning.bladeColor, THREE.LinearSRGBColorSpace)
      stroke.mesh.material.uniforms.haloColor.value.setStyle(tuning.haloColor, THREE.LinearSRGBColorSpace)
      stroke.mesh.material.uniforms.haloGain.value = tuning.glow
      stroke.mistEnabled = tuning.magicMist
      stroke.mistHead = undefined
      if (stroke.mistEnabled && renderer) {
        if (!stroke.mist) {
          stroke.mist = createMagicMist(renderer, camera, center)
          group.add(stroke.mist.mesh)
        }
        stroke.mist.begin(length, heading, stroke.mesh.material.uniforms.haloColor.value, tuning.mistSize, tuning.mistDecay)
      } else stroke.mist?.clear()
    },
    update(now: number) {
      if (!group.visible) return false
      let playing = false
      for (const stroke of strokes) {
        const { mesh, start, sweep, trail, mist } = stroke
        const elapsed = now - start
        const lifetime = sweep + trail
        mesh.visible = elapsed >= 0 && elapsed < lifetime
        if (mist && stroke.mistEnabled && elapsed >= 0) {
          const head = Math.min(0.8, THREE.MathUtils.lerp(-0.45, 0.82, Math.min(1, elapsed / sweep)))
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
        uniforms.head.value = THREE.MathUtils.lerp(-0.45, 0.82, progress)
        uniforms.sweepShare.value = sweep / lifetime
        uniforms.age.value = elapsed / lifetime
      }
      return playing
    },
    dispose() {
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
