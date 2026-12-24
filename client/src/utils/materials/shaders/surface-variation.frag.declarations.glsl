varying vec3 vSurfaceWorldPos;
uniform float uSurfaceBrightness;
uniform float uSurfaceGloss;
uniform float uPlanksPerTile;
uniform float uPlankTone;

// Patch sizes of the two noise octaves, and the broad octave's share of the mix
const float SURFACE_BROAD_METRES = 1.7;
const float SURFACE_FINE_METRES = 0.45;
const float SURFACE_BROAD_WEIGHT = 0.65;

// Dave Hoskins' "Hash without Sine" (hash13). The mix must not be symmetric in x/y/z,
// or the noise mirrors across the room's diagonals.
const float SURFACE_HASH_SCALE = 0.1031;
const float SURFACE_HASH_SHIFT = 31.32;

const vec3 SURFACE_CELL_X = vec3(1.0, 0.0, 0.0);
const vec3 SURFACE_CELL_Y = vec3(0.0, 1.0, 0.0);
const vec3 SURFACE_CELL_Z = vec3(0.0, 0.0, 1.0);

// -1..1, so tones and noise built on it centre on "unchanged"
float surfaceHash(vec3 p) {
    p = fract(p * SURFACE_HASH_SCALE);
    p += dot(p, p.zyx + SURFACE_HASH_SHIFT);
    return mix(-1.0, 1.0, fract((p.x + p.y) * p.z));
}

// Value noise, -1..1
float surfaceNoise(vec3 p) {
    vec3 cell = floor(p);
    vec3 blend = smoothstep(0.0, 1.0, fract(p));
    vec3 upper = cell + SURFACE_CELL_Z;
    float near = mix(
        mix(surfaceHash(cell), surfaceHash(cell + SURFACE_CELL_X), blend.x),
        mix(surfaceHash(cell + SURFACE_CELL_Y), surfaceHash(cell + SURFACE_CELL_X + SURFACE_CELL_Y), blend.x),
        blend.y);
    float far = mix(
        mix(surfaceHash(upper), surfaceHash(upper + SURFACE_CELL_X), blend.x),
        mix(surfaceHash(upper + SURFACE_CELL_Y), surfaceHash(upper + SURFACE_CELL_X + SURFACE_CELL_Y), blend.x),
        blend.y);
    return mix(near, far, blend.z);
}

// Two octaves, -1..1
float surfaceMottle(vec3 p) {
    float broad = surfaceNoise(p / SURFACE_BROAD_METRES);
    float fine = surfaceNoise(p / SURFACE_FINE_METRES);
    return mix(fine, broad, SURFACE_BROAD_WEIGHT);
}
