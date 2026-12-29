/**
 * A MeshPhysicalMaterial for a baked surface: the counterpart of surface_solid.gdshader and surface_pile.gdshader.
 * Clear coat, sheen and fibre direction are Three's own. Added on top: boards shuffled along a wall, a look down into
 * the height map, and a print that gives each tuft one colour. A plain MeshStandardMaterial also takes the albedo,
 * normal and orm maps; it draws the rest flat.
 *
 * UVs are in metres. The maps' own `repeat` is not used.
 */

/** Albedo maps hold sRGB numbers in a texture Three believes is linear, so they are converted where they are read. */
const HELPERS = /* glsl */ `
uniform sampler2D sfHeight; uniform sampler2D sfFinish; uniform sampler2D sfTuft; uniform sampler2D sfPrint;
uniform float sfTileM; uniform float sfBoards; uniform float sfHeightM; uniform float sfHeightFar; uniform float sfPrintM;
const int SF_STEPS = 16;
const float SF_TUFT_REACH = 0.02; // the same number as in surface_maps.gdshaderinc
vec3 sfToLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
// Which board, and how far along it, one board of the wall shows. Whole-number random, as in surface_core.gdshaderinc.
vec2 sfPick(int board) {
	uvec3 v = uvec3(uint(board + 4096), 0u, 77u) * 1664525u + 1013904223u;
	v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
	v ^= v >> 16u;
	v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
	return vec2(v.xy >> 8u) * (1.0 / 16777216.0);
}
// The same walk as sf_look_down in surface_parallax.gdshaderinc.
vec2 sfLookDown(vec2 uv, vec2 dx, vec2 dy, vec3 view, float depth) {
	vec2 shift = -view.xy / max(view.z, 0.26) * depth;
	float ray = 0.0, was = 0.0;
	float gap = 1.0 - textureGrad(sfHeight, uv, dx, dy).r;
	float gapWas = gap;
	for (int k = 0; k < SF_STEPS && ray < gap; ++k) {
		was = ray; gapWas = gap;
		ray += 1.0 / float(SF_STEPS);
		gap = 1.0 - textureGrad(sfHeight, uv + shift * ray, dx, dy).r;
	}
	float over = gapWas - was, under = ray - gap;
	return uv + shift * mix(was, ray, over / max(over + under, 1.0e-5));
}
`

/** Runs first in main(): works out where on the tile this pixel looks. */
const FIND_UV = /* glsl */ `
	vec2 sfUv = vMapUv / sfTileM;
	vec2 sfDx = dFdx(sfUv), sfDy = dFdy(sfUv);
#ifdef SF_SHUFFLE
	{
		vec2 pick = sfPick(int(floor(sfUv.x * sfBoards)));
		sfUv = vec2((floor(pick.x * sfBoards) + fract(sfUv.x * sfBoards)) / sfBoards, sfUv.y + pick.y);
	}
#endif
#ifdef SF_HEIGHT
	{
		float near = 1.0 - smoothstep(0.5 * sfHeightFar, sfHeightFar, vViewPosition.z);
		if (near > 0.0) {
			vec3 eye = normalize(vViewPosition);
			vec3 out3 = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
			// the surface's own x and y, from how position and uv change across the screen
			vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
			vec3 a = cross(py, out3), b = cross(out3, px);
			vec3 t = a * sfDx.x + b * sfDy.x, u = a * sfDx.y + b * sfDy.y;
			float scale = inversesqrt(max(max(dot(t, t), dot(u, u)), 1.0e-20));
			sfUv = sfLookDown(sfUv, sfDx, sfDy, vec3(dot(eye, t * scale), dot(eye, u * scale), dot(eye, out3)), sfHeightM * near / sfTileM);
		}
	}
#endif
`

/** Round one of Three's own chunks, so that it reads its map at that place. Light maps keep their own uv. */
const READ_THERE = '#undef texture2D\n#define texture2D(map, at) textureGrad(map, sfUv, sfDx, sfDy)\n'
const READ_AS_USUAL = '\n#undef texture2D\n#define texture2D texture\n'

const ALBEDO = /* glsl */ `
	vec3 sfDye = vec3(1.0);
#ifdef SF_TUFT
	vec3 sfTuftHere = textureGrad(sfTuft, sfUv, sfDx, sfDy).rgb;
	float sfOpen = textureGrad(roughnessMap, sfUv, sfDx, sfDy).r;
#ifdef SF_PRINT
	{
		float perPrint = sfTileM / sfPrintM;
		vec2 middle = (sfUv + (sfTuftHere.rg * 2.0 - 1.0) * vec2(1.0, -1.0) * SF_TUFT_REACH) * perPrint;
		sfDye = textureGrad(sfPrint, middle, sfDx * perPrint, sfDy * perPrint).rgb;
	}
#endif
	// light in the gaps has bounced off dyed fibre: richer, not only darker
	diffuseColor.rgb = pow(max(diffuseColor.rgb * sfDye, vec3(0.0)), vec3(1.0 + 0.4 * (1.0 - sfOpen)));
#endif
	diffuseColor.rgb *= sfToLinear(textureGrad(map, sfUv, sfDx, sfDy).rgb);
`

const PHYSICAL = /* glsl */ `
#ifdef SF_FINISH
	{
		vec3 film = textureGrad(sfFinish, sfUv, sfDx, sfDy).rgb;
		material.clearcoat = film.r;
		material.clearcoatRoughness = clamp(film.g, 0.0525, 1.0);
#ifdef USE_ANISOTROPY
		// above 0.5 fibres run along v and the highlight spreads along u; below it the other way
		float brushed = film.b * 2.0 - 1.0;
		material.anisotropy = abs(brushed);
		material.alphaT = mix(pow2(material.roughness), 1.0, pow2(material.anisotropy));
		material.anisotropyT = brushed >= 0.0 ? tbn[0] : tbn[1];
		material.anisotropyB = brushed >= 0.0 ? tbn[1] : -tbn[0];
#endif
	}
#endif
#if defined(SF_TUFT) && defined(USE_SHEEN)
	material.sheenColor *= sfTuftHere.b * mix(vec3(1.0), sfDye / max(max(sfDye.r, max(sfDye.g, sfDye.b)), 0.001), 0.75);
#endif
`

/**
 * @param maps what bakeSurface() returned, or textures loaded from files the Godot command wrote (flipY left on)
 * @param tint colour of a surface baked in grey
 * @param shuffleBoards boards across the tile, to draw them in random order along a wall; boards must run along v
 * @param print a colour texture laid over a carpet, `printM` metres wide, one colour per tuft
 * @param heightFarM metres at which the look down into the surface has faded out; 0 turns it off
 */
export function surfaceMaterial(THREE, stack, maps, options = {}) {
    const { tint = 0xffffff, shuffleBoards = 0, print = null, printM = 1, heightFarM = maps.tuft ? 2.5 : 4, sheen = 0.22 } = options
    const colour = new THREE.Color(tint)
    const material = new THREE.MeshPhysicalMaterial({
        color: colour, map: maps.albedo, normalMap: maps.normal, roughnessMap: maps.orm, aoMap: maps.orm, metalnessMap: maps.orm,
        roughness: 1, metalness: 1,
    })
    const defines = {}
    if (shuffleBoards > 0) defines.SF_SHUFFLE = ''
    if (maps.height && heightFarM > 0) defines.SF_HEIGHT = ''
    if (maps.finish) {
        defines.SF_FINISH = ''
        // any value above 0 switches the feature on; the map then gives the amount
        material.clearcoat = 1
        material.anisotropy = 0.5
    }
    if (maps.tuft) {
        defines.SF_TUFT = ''
        if (print) defines.SF_PRINT = ''
        const strongest = Math.max(colour.r, colour.g, colour.b, 0.001)
        material.sheen = sheen
        material.sheenRoughness = 0.45
        material.sheenColor = new THREE.Color(1, 1, 1).lerp(colour.clone().multiplyScalar(1 / strongest), 0.75)
        material.specularIntensity = 0
    }
    Object.assign(material.defines, defines)
    const uniforms = {
        sfHeight: { value: maps.height ?? null }, sfFinish: { value: maps.finish ?? null }, sfTuft: { value: maps.tuft ?? null },
        sfPrint: { value: print }, sfPrintM: { value: printM }, sfTileM: { value: stack.tileM }, sfBoards: { value: shuffleBoards },
        sfHeightM: { value: (stack.heightMm[1] - stack.heightMm[0]) / 1000 }, sfHeightFar: { value: heightFarM },
    }
    material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, uniforms)
        const put = (chunk, text) => {
            const include = `#include <${chunk}>` // #include <map_fragment>
            if (!shader.fragmentShader.includes(include)) throw new Error(`surface material: this Three version has no ${chunk}`) // surface material: this Three version has no map_fragment
            shader.fragmentShader = shader.fragmentShader.replace(include, text(include))
        }
        put('clipping_planes_pars_fragment', include => include + HELPERS)
        put('clipping_planes_fragment', include => include + FIND_UV)
        put('map_fragment', () => ALBEDO)
        for (const chunk of ['roughnessmap_fragment', 'metalnessmap_fragment', 'normal_fragment_maps', 'aomap_fragment']) {
            put(chunk, include => READ_THERE + include + READ_AS_USUAL)
        }
        put('lights_physical_fragment', include => include + PHYSICAL)
    }
    material.customProgramCacheKey = () => `surface ${Object.keys(defines).join(' ')}` // surface SF_HEIGHT SF_FINISH
    return material
}
