import * as THREE from 'three'

const MAX_WAVES = 48
export const AIR_WAVE_EXEMPT_LAYER = 1

export function createProjectileAirWave() {
  const waves = Array.from({ length: MAX_WAVES }, () => ({
    center: new THREE.Vector3(),
    heading: new THREE.Vector3(),
  }))
  const screenWaves = Array.from({ length: MAX_WAVES }, () => new THREE.Vector4())
  const screenDirections = Array.from({ length: MAX_WAVES }, () => new THREE.Vector2())
  let count = 0
  let time = 0
  let capture: THREE.WebGLRenderTarget | undefined
  const size = new THREE.Vector2()
  const center = new THREE.Vector3(), front = new THREE.Vector3(), edge = new THREE.Vector3()
  const cameraUp = new THREE.Vector3()
  const copyScene = new THREE.Scene()
  const copyCamera = new THREE.Camera()
  const quad = new THREE.PlaneGeometry(2, 2)
  const material = new THREE.ShaderMaterial({
    depthFunc: THREE.AlwaysDepth,
    toneMapped: false,
    uniforms: {
      tScene: { value: null },
      tDepth: { value: null },
      uWaves: { value: screenWaves },
      uDirection: { value: screenDirections },
      uCount: { value: 0 },
      uAspect: { value: 1 },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0., 1.);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D tScene;
      uniform sampler2D tDepth;
      uniform vec4 uWaves[${MAX_WAVES}];
      uniform vec2 uDirection[${MAX_WAVES}];
      uniform int uCount;
      uniform float uAspect;
      uniform float uTime;

      float hash(vec2 p) { return fract(43758.5453 * sin(dot(p, vec2(127.1, 311.7)))); }
      float softNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f*f*(3.-2.*f);
        return mix(mix(hash(i), hash(i + vec2(1,0)), f.x),
          mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
      }

      void main() {
        vec2 warp = vec2(0.);
        float sceneDepth = texture2D(tDepth, vUv).x;
        for (int i = 0; i < ${MAX_WAVES}; i++) {
          if (i >= uCount) break;
          vec4 heatRegion = uWaves[i];
          vec2 axis = uDirection[i], across = vec2(-axis.y, axis.x);
          vec2 delta = (vUv - heatRegion.xy) * vec2(uAspect, 1.);
          vec2 local = vec2(dot(delta, axis) / 1.42, dot(delta, across)) / heatRegion.z;
          float r2 = dot(local, local);
          if (r2 >= 1. || sceneDepth + .0005 < heatRegion.w) continue;
          float falloff = 1. - smoothstep(.06, 1., r2);
          vec2 texturePoint = local * vec2(3.4, 4.8) + vec2(uTime * 2.7, -uTime * 1.9);
          float curl = softNoise(texturePoint);
          float ripple = softNoise(texturePoint * 1.8 + vec2(8., 3.));
          warp += (across * (curl - .5) + axis * (ripple - .5) * .44)
            * falloff * heatRegion.z * .50 / vec2(uAspect, 1.);
        }
        vec2 displaced = clamp(vUv + warp, vec2(0.), vec2(1.));
        gl_FragColor = texture2D(tScene, displaced);
        gl_FragDepth = sceneDepth;
        #include <colorspace_fragment>
      }
    `,
  })
  const display = new THREE.Mesh(quad, material)
  display.frustumCulled = false
  copyScene.add(display)

  return {
    begin(now: number) {
      count = 0
      time = now / 1000
    },
    add(position: THREE.Vector3, direction: THREE.Vector3) {
      if (count >= MAX_WAVES) return
      const wave = waves[count++]
      wave.center.copy(position).addScaledVector(direction, -0.105)
      wave.heading.copy(direction)
    },
    render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
      if (!count) {
        renderer.render(scene, camera)
        return
      }
      renderer.getDrawingBufferSize(size)
      if (size.x < 1 || size.y < 1) return
      const aspect = size.x / size.y
      camera.updateMatrixWorld()
      cameraUp.setFromMatrixColumn(camera.matrixWorld, 1).normalize()
      let active = 0
      for (let i = 0; i < count; i++) {
        const { center: position, heading } = waves[i]
        center.copy(position).project(camera)
        if (center.z < -1 || center.z > 1 || Math.abs(center.x) > 1.4 || Math.abs(center.y) > 1.4) continue
        edge.copy(position).addScaledVector(cameraUp, 0.33).project(camera)
        front.copy(position).addScaledVector(heading, 0.3).project(camera)
        screenWaves[active].set(
          center.x * 0.5 + 0.5, center.y * 0.5 + 0.5,
          Math.max(0.001, Math.abs(edge.y - center.y) * 0.5), center.z * 0.5 + 0.5
        )
        const direction = screenDirections[active++].set((front.x - center.x) * aspect, front.y - center.y)
        if (direction.lengthSq() < 1e-8) direction.set(1, 0)
        else direction.normalize()
      }
      if (!active) {
        renderer.render(scene, camera)
        return
      }
      if (!capture) {
        capture = new THREE.WebGLRenderTarget(size.x, size.y, {
          type: renderer.extensions.has('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType,
          depthTexture: new THREE.DepthTexture(size.x, size.y, THREE.UnsignedIntType),
          samples: Math.min(4, renderer.capabilities.maxSamples),
        })
      } else if (capture.width !== size.x || capture.height !== size.y) {
        capture.setSize(size.x, size.y)
      }

      const output = renderer.getRenderTarget()
      const layers = camera.layers.mask
      try {
        camera.layers.disable(AIR_WAVE_EXEMPT_LAYER)
        renderer.setRenderTarget(capture)
        renderer.render(scene, camera)
      } finally {
        camera.layers.mask = layers
        renderer.setRenderTarget(output)
      }
      material.uniforms.tScene.value = capture.texture
      material.uniforms.tDepth.value = capture.depthTexture
      material.uniforms.uCount.value = active
      material.uniforms.uAspect.value = aspect
      material.uniforms.uTime.value = time
      renderer.render(copyScene, copyCamera)

      // Draw the projectiles and trails with the original scene depth.
      const background = scene.background
      const autoClear = renderer.autoClear
      try {
        scene.background = null
        renderer.autoClear = false
        camera.layers.set(AIR_WAVE_EXEMPT_LAYER)
        renderer.render(scene, camera)
      } finally {
        scene.background = background
        renderer.autoClear = autoClear
        camera.layers.mask = layers
      }
    },
    dispose() {
      capture?.dispose()
      quad.dispose()
      material.dispose()
    },
  }
}
