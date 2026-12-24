// Periodic cellular noise: x = distance to the nearest point in cell units, y = that point's random 0..1.
// `count` cells across the tile; keep it a whole number or the tile gets a seam. rand() is Material Maker's.
vec2 cell_noise(vec2 uv, float count, float seed) {
    vec2 p = fract(uv)*count;
    vec2 base = floor(p);
    float best = 8.0;
    float id = 0.0;
    for (int y = -1; y <= 1; ++y) {
        for (int x = -1; x <= 1; ++x) {
            vec2 cell = base + vec2(float(x), float(y));
            vec2 wrapped = mod(cell, count) + vec2(seed);
            vec2 jitter = vec2(rand(wrapped), rand(wrapped + vec2(17.3, 5.1)));
            float d = length(cell + jitter - p);
            if (d < best) {
                best = d;
                id = rand(wrapped + vec2(41.7, 23.9));
            }
        }
    }
    return vec2(best, id);
}
