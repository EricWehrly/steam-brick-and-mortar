// Tuft shape
const float CARPET_TUFT_SEED = 0.447;
const float CARPET_BEND_TUFTS = 2.0;      // how far fibres wander, peak to peak, in tufts
const float CARPET_DOME_FALLOFF = 1.3;    // higher leaves wider gaps between tufts
const float CARPET_DOME_MEAN = 0.7;       // subtracted so shading by height averages to zero

// Noise: these follow the "strand" and "lint" nodes in carpet.ptex
const float CARPET_STRAND_MEAN = 0.68;    // mean of the brightest of four strand samples
const float CARPET_LINT_CELL = 1.0/256.0; // one cell of the lint noise, whose scale is 256

// Albedo: light and dark around zero
const float CARPET_SHADE_TUFT = 0.14;
const float CARPET_SHADE_STRAND = 0.22;
const float CARPET_SHADE_LINT = 0.1;

// Height
const float CARPET_HEIGHT_BASE = 0.1;
const float CARPET_HEIGHT_TUFT = 0.3;
const float CARPET_HEIGHT_STRAND = 0.7;
const float CARPET_STRAND_LIFT = 0.3;     // keeps the strand term from going below the base
const float CARPET_HEIGHT_LINT = 0.1;

const float CARPET_AO_DEPTH = 0.35;

// Outputs, used by the node's output expressions in carpet.ptex
const float CARPET_ALBEDO_GREY = 0.86;    // the game colours it
const float CARPET_ROUGHNESS = 0.95;      // tile.json's roughness has to match
const float CARPET_ROUGHNESS_LINT = 0.05;
