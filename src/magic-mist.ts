import * as THREE from 'three'

const SIZE = 128
const HALF_HEIGHT = 0.92
const MAX_SEGMENTS = 32

export function createMagicMist(renderer: THREE.WebGLRenderer, camera: THREE.Camera, position: THREE.Vector3) {
  const options = {
    type: renderer.extensions.has('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false,
  }
  let read = new THREE.WebGLRenderTarget(SIZE, SIZE, options)
  let write = read.clone()
  const segments = Array.from({ length: MAX_SEGMENTS }, () => new THREE.Vector4())
  const uniforms = {
    prior: { value: read.texture }, segments: { value: segments }, count: { value: 0 },
    dt: { value: 0 }, clock: { value: 0 }, reset: { value: true },
    size: { value: 1 }, decay: { value: 0.85 }, seed: { value: 0 }, halfLength: { value: 1 },
  }
  const quad = new THREE.PlaneGeometry(2, 2)
  const stepMaterial = new THREE.ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
    `,
    fragmentShader: `
      uniform sampler2D prior;
      uniform vec4 segments[${MAX_SEGMENTS}];
      uniform int count;
      uniform float dt;
      uniform float clock;
      uniform bool reset;
      uniform float size;
      uniform float decay;
      uniform float seed;
      uniform float halfLength;
      varying vec2 vUv;
      float hash(float x) { return fract(sin(x * 12.9898) * 43758.5453); }
      float variation(float x) {
        float f = fract(x);
        return mix(hash(floor(x)), hash(floor(x) + 1.), f * f * (3. - 2. * f));
      }
      void main() {
        vec2 p = vUv;
        vec4 old = reset ? vec4(0., 0., .5, .5) : texture2D(prior, p);
        vec2 carried = (old.ba - .5) * 1.7;
        // Small swirls move the already deposited dye, even after the tip stops.
        float eddy = variation(p.x * 11. + seed) - .5;
        vec2 vortex = vec2(sin(p.y * 53. + cos(p.x * 28.) - clock * 2.1) * .057,
          cos(p.x * 38. + sin(p.y * 24.) + clock * 2.7) * .18 + eddy * .29);
        vortex.y += .048;
        vec2 src = p - (carried + vortex) * dt;
        vec4 dye = reset ? vec4(0., 0., .5, .5) : texture2D(prior, src);
        float patchDecay = mix(1.04, 2.25, variation(p.x * 13.7 + p.y * 7.1 + seed + 45.));
        float light = dye.r * exp(-dt * patchDecay / decay);
        float heat = dye.g * exp(-dt * 5.8 / decay);
        vec2 velocity = (dye.ba - .5) * 1.7 * exp(-dt * 3.8);
        for (int i = 0; i < ${MAX_SEGMENTS}; ++i) {
          if (i >= count) break;
          vec2 a = segments[i].xy, b = segments[i].zw;
          vec2 ab = b - a;
          vec2 to = p - a;
          float h = clamp(dot(to, ab) / max(dot(ab, ab), .0000001), 0., 1.);
          vec2 foot = a + ab * h;
          float plumeVariation = variation(foot.x * 12. + seed);
          float crossWind = variation(foot.x * 19. + seed + 11.) - .5;
          vec2 d = (p - foot) * vec2(halfLength, .92);
          d.y -= crossWind * .060 * size;
          float radius = mix(.018, .062, plumeVariation) * size;
          float dist = dot(d, d) / (radius * radius);
          float broad = exp(-dist);
          float narrow = exp(-dist * 3.8);
          light = max(light, broad * mix(.52, .95, plumeVariation));
          heat = max(heat, narrow * .72);
          // Keep most drift across the blade instead of shooting past the tip.
          velocity = mix(velocity, vec2(clamp(ab.x / max(dt, .012), -.55, .55) * .46,
            clamp(ab.y / max(dt, .012), -.47, .47) + crossWind * .48), broad * .61);
        }
        float edge = 1. - smoothstep(.43, .50, max(abs(p.x - .5), abs(p.y - .5)));
        gl_FragColor = vec4(light * edge, heat * edge, velocity / 1.7 + .5);
      }
    `,
  })
  const simScene = new THREE.Scene()
  const simCamera = new THREE.Camera()
  const pass = new THREE.Mesh(quad, stepMaterial)
  pass.frustumCulled = false
  simScene.add(pass)
  const display = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { field: { value: read.texture }, tint: { value: new THREE.Color() }, opacity: { value: 1 }, frontier: { value: 0.9 } },
    vertexShader: `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: `
      uniform sampler2D field;
      uniform vec3 tint;
      uniform float opacity;
      uniform float frontier;
      varying vec2 vUv;
      void main() {
        vec2 dye = texture2D(field, vUv).rg;
        vec3 color = mix(tint, vec3(.8, .88, 1.), dye.g * .24);
        // Fade into the cutoff so the mist cannot leak beyond this slash's tip.
        float cap = 1. - smoothstep(frontier - .036, frontier, vUv.x);
        gl_FragColor = vec4(color, smoothstep(.008, .62, dye.r) * .56 * opacity * cap);
      }
    `,
  })
  const mesh = new THREE.Mesh(quad, display)
  mesh.position.copy(position)
  mesh.quaternion.copy(camera.quaternion)
  mesh.scale.set(1, HALF_HEIGHT, 1)
  mesh.renderOrder = 7
  mesh.visible = false
  let last = 0
  let activeUntil = -Infinity
  let count = 0

  const from = new THREE.Vector2()
  const to = new THREE.Vector2()

  function tip(out: THREE.Vector2, along: number, length: number, curveRadius: number) {
    const x = along * length
    const r = Math.max(curveRadius, 1.15 * length)
    const sag = curveRadius > 0 ? x * x / (r + Math.sqrt(r * r - x * x)) : 0
    out.set(.5 + along * .5, .5 + sag / (2 * HALF_HEIGHT))
  }

  return {
    mesh,
    begin(length: number, heading: number, color: THREE.Color, size: number, decay: number) {
      this.clear()
      mesh.quaternion.copy(camera.quaternion)
      mesh.rotateZ(heading)
      mesh.scale.set(length, HALF_HEIGHT, 1)
      display.uniforms.tint.value.copy(color)
      uniforms.halfLength.value = length
      uniforms.size.value = size
      uniforms.decay.value = decay
      uniforms.seed.value = (heading + length) * 3.7
    },
    emit(fromHead: number, toHead: number, length: number, radius: number, now: number) {
      activeUntil = now + uniforms.decay.value * 1000
      display.uniforms.frontier.value = .5 + Math.min(.8, toHead) * .5
      const steps = Math.min(8, Math.max(1, Math.ceil(Math.abs(toHead - fromHead) * 7)))
      tip(from, fromHead, length, radius)
      for (let i = 1; i <= steps && count < MAX_SEGMENTS; i++) {
        tip(to, THREE.MathUtils.lerp(fromHead, toHead, i / steps), length, radius)
        segments[count++].set(from.x, from.y, to.x, to.y)
        from.copy(to)
      }
    },
    update(now: number) {
      if (now >= activeUntil) {
        if (mesh.visible) this.clear()
        return false
      }
      const dt = mesh.visible ? Math.min(.10, Math.max(0, (now - last) / 1000)) : 0
      if (count || dt > 0) {
        uniforms.prior.value = read.texture
        uniforms.count.value = count
        uniforms.reset.value = !mesh.visible
        uniforms.dt.value = dt
        uniforms.clock.value = now / 1000
        const previous = renderer.getRenderTarget()
        renderer.setRenderTarget(write)
        renderer.render(simScene, simCamera)
        renderer.setRenderTarget(previous)
        ;[read, write] = [write, read]
        display.uniforms.field.value = read.texture
        count = 0
        last = now
      }
      display.uniforms.opacity.value = THREE.MathUtils.smoothstep(activeUntil - now, 0, 200)
      mesh.visible = true
      return true
    },
    clear() {
      activeUntil = -Infinity
      count = 0
      mesh.visible = false
    },
    dispose() {
      read.dispose()
      write.dispose()
      stepMaterial.dispose()
      display.dispose()
      quad.dispose()
    },
  }
}
