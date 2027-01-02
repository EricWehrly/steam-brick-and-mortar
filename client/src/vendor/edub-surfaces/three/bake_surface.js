/**
 * Draws a surface stack into textures with Three.js, as surface_baker.gd does in Godot: same files, same picture.
 * WebGL 2. Three itself is passed in, so a game keeps its own version.
 *
 *   import { loadStack, bakeSurface, surfaceMaterial } from '.../surfaces/three/bake_surface.js'
 *   const stack = await loadStack('/surfaces', '/my-game/oak.stack.gdshaderinc')
 *   const maps = await bakeSurface(THREE, renderer, stack, { size: 1024 })
 *   mesh.material = surfaceMaterial(THREE, stack, maps, { tint: 0xc6965a })
 *
 * '/surfaces' is wherever the game serves this folder's parent.
 */

export { surfaceMaterial } from './surface_material.js'
export { SurfaceQuality, setMaps } from './surface_quality.js'

/** In the order of `which` in surface_maps.gdshaderinc */
export const MAPS = ['albedo', 'normal', 'orm', 'height', 'finish', 'tuft']
const DEFAULT_MAPS = ['albedo', 'normal', 'orm']
const LAYERS = ['wood', 'veneer', 'carpet', 'stain', 'paint', 'varnish', 'powder_coat']

/** Reads what a stack file says about itself from the comments at its top. Throws when it can't be used. */
export function parseStack(text) {
    const stack = { text, tileM: 0, layers: LAYERS, maps: DEFAULT_MAPS, heightMm: [-4, 1] }
    for (const line of text.split('\n')) {
        if (!line.startsWith('//')) break
        const [key, value = ''] = line.slice(2).split(':').map(part => part.trim())
        const words = value.split(/\s+/).filter(Boolean)
        if (key === 'tile_m') stack.tileM = words.length === 1 ? Number(words[0]) : 0
        if (key === 'height_mm') stack.heightMm = words.length === 2 ? words.map(Number) : []
        if (key === 'layers' || key === 'maps') {
            const known = key === 'layers' ? LAYERS : MAPS
            const wrong = words.find(word => !known.includes(word))
            if (wrong) throw new Error(`surface stack: unknown ${key.slice(0, -1)} '${wrong}'; there is ${known.join(', ')}`) // surface stack: unknown layer 'rust'; there is wood, veneer
            stack[key] = words
        }
    }
    if (!(stack.tileM > 0)) throw new Error('surface stack: the top of a stack says how big its tile is: // tile_m: 1.2')
    if (!(stack.heightMm[0] < stack.heightMm[1])) throw new Error('surface stack: height_mm needs a low and a higher number')
    return stack
}

/** Joins the shared files and a stack into one piece of GLSL. `read` gives the text of a file in the surfaces folder. */
export async function buildStack(read, text) {
    const stack = parseStack(text)
    const files = ['surface_core.gdshaderinc', ...stack.layers.map(layer => `layers/${layer}.gdshaderinc`), 'surface_maps.gdshaderinc', 'surface_parallax.gdshaderinc']
    const parts = await Promise.all(files.map(read))
    const parallax = parts.pop()
    const maps = parts.pop()
    stack.materialSource = `${parts[0]}\n${parallax}` // what surfaceMaterial() shares with the Godot materials
    stack.source = [
        `#define SF_TILE_M ${stack.tileM.toFixed(6)}`, // #define SF_TILE_M 1.200000
        `#define SF_HEIGHT_LOW ${(stack.heightMm[0] / 1000).toFixed(6)}`, // #define SF_HEIGHT_LOW -0.004000
        `#define SF_HEIGHT_HIGH ${(stack.heightMm[1] / 1000).toFixed(6)}`, // #define SF_HEIGHT_HIGH 0.001000
        stack.maps.includes('finish') ? '#define SF_FINISH_MAP' : '',
        ...parts, text, maps,
    ].join('\n')
    return stack
}

/** Fetches the shared files from `surfacesUrl` and the stack from `stackUrl`. */
export async function loadStack(surfacesUrl, stackUrl) {
    const read = async url => {
        const response = await fetch(url)
        if (!response.ok) throw new Error(`surface stack: ${url} answered ${response.status}`) // surface stack: /oak.stack.gdshaderinc answered 404
        return response.text()
    }
    return buildStack(name => read(`${surfacesUrl}/${name}`), await read(stackUrl))
}

const FRAGMENT = `
uniform int bake_which; uniform float bake_size;
in vec2 at; out vec4 colour;
void main() { colour = vec4(sf_map(vec2(at.x, 1.0 - at.y), bake_which, bake_size), 1.0); }`

const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve))

/**
 * Draws the stack's maps: { albedo: Texture, ... }, repeating, with mipmaps.
 * The shader compiles in the background where the browser can. Then one strip of one map is drawn per frame, so a
 * slow card is never held for long: raise `strips` if it is. Call dispose() on the result when the game drops it.
 */
export async function bakeSurface(THREE, renderer, stack, { size = 1024, strips = 4, anisotropy = 8 } = {}) {
    const material = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: 'out vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: `precision highp int;\n#define SF_BAKE_SIZE ${size}.0\n${stack.source}${FRAGMENT}`, // ... #define SF_BAKE_SIZE 1024.0 ...
        uniforms: { bake_which: { value: 0 }, bake_size: { value: size } },
        depthTest: false, depthWrite: false,
    })
    const scene = new THREE.Scene()
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
    quad.frustumCulled = false
    scene.add(quad)
    const camera = new THREE.Camera()
    const targets = {}
    for (const map of stack.maps) {
        const target = new THREE.WebGLRenderTarget(size, size, {
            depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy,
            minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
            // the bake writes sRGB itself, so the texture is marked only once it is drawn
            colorSpace: THREE.NoColorSpace,
        })
        target.scissorTest = true
        targets[map] = target
    }
    await renderer.compileAsync(scene, camera)
    for (const map of stack.maps) {
        material.uniforms.bake_which.value = MAPS.indexOf(map)
        for (let strip = 0; strip < strips; strip++) {
            await nextFrame()
            const target = targets[map]
            const bottom = Math.floor(size * strip / strips)
            target.scissor.set(0, bottom, size, Math.floor(size * (strip + 1) / strips) - bottom)
            target.texture.generateMipmaps = strip === strips - 1
            const before = renderer.getRenderTarget()
            const autoClear = renderer.autoClear
            renderer.autoClear = false
            renderer.setRenderTarget(target)
            renderer.render(scene, camera)
            renderer.setRenderTarget(before)
            renderer.autoClear = autoClear
        }
    }
    material.dispose()
    quad.geometry.dispose()
    const maps = Object.fromEntries(Object.entries(targets).map(([map, target]) => [map, target.texture]))
    Object.defineProperty(maps, 'targets', { value: targets })
    Object.defineProperty(maps, 'dispose', { value: () => Object.values(targets).forEach(target => target.dispose()) })
    return maps
}
