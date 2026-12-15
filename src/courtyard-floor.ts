import { courtyardMoonHalo, DEFAULT_LIGHT_SIZE, waterGlareSpreadScale } from './courtyard-light'
import * as THREE from 'three'
import { DEFAULT_LANTERN_RADIUS, DEFAULT_TILE_BRIGHTNESS, normalizeLanternRadius, normalizeTileBrightness, DEFAULT_LANTERN_BRIGHTNESS, normalizeLanternBrightness, DEFAULT_LANTERN_COLOR, normalizeLanternColor } from './movement-tuning'
import { courtyardFlooring, type CourtyardFlooring } from './courtyard-flooring'

export function createCourtyardFloor(width: number, anisotropy: number, onReady: () => void) {
  const geometry = new THREE.PlaneGeometry(width, width).rotateX(-Math.PI / 2)
  const baseColor = new THREE.Color('#495055')
  const material = new THREE.MeshStandardMaterial({ color: baseColor, roughness: .95 })
  const ambient = { value: DEFAULT_TILE_BRIGHTNESS / 100 }
  const lightDirection = { value: new THREE.Vector3(-4, 7, 5).normalize() }
  const lightLevel = { value: 1 }
  const moonHalo = { value: courtyardMoonHalo(DEFAULT_LIGHT_SIZE) }
  const glareScale = { value: 1 }
  const wetFloor = { value: 0 }
  const lanternCenter = { value: new THREE.Vector2() }
  const lanternRadius = { value: DEFAULT_LANTERN_RADIUS }
  const lanternBrightness = { value: DEFAULT_LANTERN_BRIGHTNESS / 100 }
  const lanternTint = { value: new THREE.Color().setRGB(1, .6625, .3375) }

  // Light only the floor, using its own surface color and a smooth world-unit falloff.
  material.onBeforeCompile = shader => {
    shader.uniforms.courtyardAmbient = ambient
    shader.uniforms.courtyardLightDirection = lightDirection
    shader.uniforms.courtyardLightLevel = lightLevel
    shader.uniforms.courtyardMoonHalo = moonHalo
    shader.uniforms.courtyardGlareScale = glareScale
    shader.uniforms.courtyardWetFloor = wetFloor
    shader.uniforms.lanternCenter = lanternCenter
    shader.uniforms.lanternRadius = lanternRadius
    shader.uniforms.lanternBrightness = lanternBrightness
    shader.uniforms.lanternTint = lanternTint
    shader.vertexShader = 'varying vec2 courtyardPoint;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n courtyardPoint = position.xz;',
    )
    shader.fragmentShader = `
      varying vec2 courtyardPoint;
      uniform vec2 lanternCenter;
      uniform float lanternRadius;
      uniform float lanternBrightness;
      uniform vec3 lanternTint;
      uniform float courtyardAmbient;
      uniform vec3 courtyardLightDirection;
      uniform float courtyardWetFloor;
      uniform float courtyardGlareScale;
      uniform float courtyardLightLevel;
      uniform float courtyardMoonHalo;
    ` + shader.fragmentShader.replace('#include <opaque_fragment>', `
      if (courtyardWetFloor > 0.0 && courtyardLightLevel > 0.0) {
        // Keep a localized wet glint even with the broad reflected source off.
        // Almost none of the original specular comes back on the rough ground.
        float wet = 1.0 - smoothstep(.05, .24, roughnessFactor);
        vec3 toLight = normalize(mat3(viewMatrix) * courtyardLightDirection);
        vec3 toEye = normalize(vViewPosition);
        vec3 halfVector = normalize(toLight + toEye);
        float glareDistance = 1.0 - clamp(dot(normal, halfVector), 0.0, 1.0);
        float sharpGlare = 1.0 - smoothstep(.002, .025, glareDistance * courtyardGlareScale);
        // Project the light's virtual image through the reflected view.
        // Measure the face in view-ray slopes, not floor UVs, so grazing
        // angles don't stretch the bright core into an egg on screen.
        vec3 virtualSource = reflect(toLight, nonPerturbedNormal);
        float keepSpecular = .72 * wet * sharpGlare;
        if (virtualSource.z < -.08 && toEye.z > .08) {
          vec2 sourceSlope = virtualSource.xy / -virtualSource.z;
          vec2 viewSlope = -toEye.xy / toEye.z;
          vec2 diskOffset = viewSlope - sourceSlope;
          float dist = length(diskOffset);
          float coreRadius = .033 * pow(courtyardGlareScale, -.18);
          // Remove the old roughness-driven hot spot beneath the round face,
          // but keep the rippled specular outside it.
          keepSpecular *= smoothstep(.062, .15, dist);
          float moon = 1.0 - smoothstep(coreRadius * .84, coreRadius, dist);
          float halo = 0.0;
          if (courtyardMoonHalo > 0.0) {
            float r = max(0.0, dist - coreRadius) / courtyardMoonHalo;
            halo = exp2(-4.5 * r * r) * (1.0 - smoothstep(.72, 1.0, r));
          }
          float facing = max(dot(nonPerturbedNormal, toEye), 0.0);
          float grazing = pow(1.0 - facing, 2.0);
          outgoingLight += vec3(.88, .94, 1.0) * wet * courtyardLightLevel
            * (moon * (.88 + .20 * grazing) + .17 * halo);
        }
        outgoingLight -= reflectedLight.directSpecular * (1.0 - keepSpecular);
      } else if (courtyardMoonHalo <= 0.0) {
        outgoingLight -= reflectedLight.directSpecular;
      }
      if (lanternRadius > 0.0 && lanternBrightness > 0.0) {
        float edge = length(courtyardPoint - lanternCenter) / lanternRadius;
        // A dim, feathered tail replaces the bright disk. Small, floor-locked
        // variations break up the outer glow without adding flicker or light past the radius.
        float textureBreakup = sin(dot(courtyardPoint, vec2(1.2, .74)))
          * sin(dot(courtyardPoint, vec2(-.65, 1.36)));
        float feather = smoothstep(.22, .84, edge);
        float glow = exp2(-5.6 * edge * edge) * (1.0 - smoothstep(.62, 1.0, edge));
        glow *= 1.0 + .17 * feather * textureBreakup;
        vec3 surface = diffuseColor.rgb / courtyardAmbient;
        outgoingLight += surface * lanternTint * (1.6 * glow * lanternBrightness);
      }
      #include <opaque_fragment>
    `)
  }
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Courtyard floor'
  let selected: CourtyardFlooring = 'khufu'
  let loadedFloor: CourtyardFlooring | undefined
  let pending: object | undefined
  let disposed = false
  let textures: THREE.Texture[] = []

  return {
    mesh,
    setBrightness(value: number) {
      ambient.value = normalizeTileBrightness(value) / 100
      material.color.copy(baseColor).multiplyScalar(ambient.value)
    },
    setDirectionalLight(direction: THREE.Vector3, intensity: number, size: number, glareSharpness: number) {
      lightDirection.value.copy(direction).normalize()
      lightLevel.value = intensity
      moonHalo.value = courtyardMoonHalo(size)
      glareScale.value = waterGlareSpreadScale(glareSharpness)
    },
    setLanternBrightness(value: number) { lanternBrightness.value = normalizeLanternBrightness(value) / 100 },
    setLanternColor(value: string) {
      const color = normalizeLanternColor(value)
      if (color === DEFAULT_LANTERN_COLOR) lanternTint.value.setRGB(1, .6625, .3375)
      else lanternTint.value.set(color)
    },
    setLanternRadius(value: number) { lanternRadius.value = normalizeLanternRadius(value) },
    setLanternPosition(x: number, z: number) { lanternCenter.value.set(x, z) },
    select(value: CourtyardFlooring) {
      if (value === selected) return
      selected = value
      pending = undefined
    },
    async load() {
      if (loadedFloor === selected || pending || disposed) return
      const requested = selected
      const ticket = {}
      pending = ticket
      const { maps, span } = courtyardFlooring[requested]
      const loader = new THREE.TextureLoader()
      const [color, normal, surface] = await Promise.allSettled(maps.map(url => loader.loadAsync(url)))
      const current = pending === ticket && !disposed
      if (current) pending = undefined
      if (!current || color.status !== 'fulfilled' || normal.status !== 'fulfilled' || surface.status !== 'fulfilled') {
        for (const result of [color, normal, surface]) if (result.status === 'fulfilled') result.value.dispose()
        if (current) console.warn('Could not load the selected courtyard floor.')
        return
      }
      const previous = textures
      textures = [color.value, normal.value, surface.value]
      for (const texture of textures) {
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping
        texture.repeat.setScalar(width / span)
        texture.anisotropy = Math.min(anisotropy, 8)
      }
      color.value.colorSpace = THREE.SRGBColorSpace
      baseColor.set(0xffffff)
      material.color.copy(baseColor).multiplyScalar(ambient.value)
      material.map = color.value
      material.normalMap = normal.value
      material.normalScale.setScalar(.6)
      material.aoMap = surface.value
      material.roughnessMap = surface.value
      material.roughness = 1
      wetFloor.value = requested === 'khufu' ? 0 : 1
      material.needsUpdate = true
      loadedFloor = requested
      for (const texture of previous) texture.dispose()
      onReady()
    },
    dispose() {
      disposed = true
      for (const texture of textures) texture.dispose()
      material.dispose()
      geometry.dispose()
    },
  }
}
