varying vec3 vSurfaceWorldPos;
uniform float uSurfaceBrightness;
uniform float uSurfaceGloss;
uniform float uPlanksPerTile;
uniform float uPlankTone;

const float SURFACE_BROAD_METRES = 1.7;
const float SURFACE_FINE_METRES = 0.45;

float surfaceHash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1) * 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float surfaceNoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
        mix(mix(surfaceHash(i), surfaceHash(i + vec3(1, 0, 0)), f.x),
            mix(surfaceHash(i + vec3(0, 1, 0)), surfaceHash(i + vec3(1, 1, 0)), f.x), f.y),
        mix(mix(surfaceHash(i + vec3(0, 0, 1)), surfaceHash(i + vec3(1, 0, 1)), f.x),
            mix(surfaceHash(i + vec3(0, 1, 1)), surfaceHash(i + vec3(1, 1, 1)), f.x), f.y),
        f.z);
}

// Two octaves, -1..1
float surfaceMottle(vec3 p) {
    float broad = surfaceNoise(p / SURFACE_BROAD_METRES);
    float fine = surfaceNoise(p / SURFACE_FINE_METRES);
    return (broad * 0.65 + fine * 0.35) * 2.0 - 1.0;
}
