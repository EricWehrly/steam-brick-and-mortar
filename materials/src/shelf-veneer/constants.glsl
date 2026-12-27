// The first two follow tile.json, which the game reads
const float VENEER_TILE_METRES = 1.5;
const float VENEER_LEAVES = 10.0;           // veneer strips across the tile; even, for the book match
const float VENEER_LEAF_METRES = VENEER_TILE_METRES/VENEER_LEAVES;
const float VENEER_SEED = 0.537;
const float VENEER_LEAF_SEED = 0.183;
const float VENEER_TAU = 6.2831853;

// Rings
const float VENEER_PITH_DEPTH = 0.4;        // trunk centre behind the face, in leaf widths
const float VENEER_PITH_SWING = 0.2;        // how much that changes along the leaf
const float VENEER_PITH_DRIFT = 1.6;        // trunk centre off the leaf's middle
const float VENEER_RING_CLIMB = 2.0;        // rings crossed per tile along a leaf; whole
const float VENEER_LATE_START = 0.5;        // where in a ring the darker late wood begins
const float VENEER_LATE_PEAK = 0.9;

const float VENEER_PORE_THRESHOLD = 0.64;
const float VENEER_PORE_EDGE = 0.12;

// Curl figure
const float VENEER_CURL_BANDS = 36.0;       // per tile along the grain; whole
const float VENEER_CURL_WARP = 2.5;
const float VENEER_CURL_PATCH = 0.2;

// Seam between leaves, metres
const float VENEER_SEAM_HALF = 0.0003;
const float VENEER_SEAM_EDGE = 0.0008;

// Albedo: light and dark around zero
const float VENEER_SHADE_LIFT = 0.025;       // cancels the darkening, so the mean stays VENEER_ALBEDO_GREY
const float VENEER_SHADE_TONE = 0.12;
const float VENEER_SHADE_LEAF = 0.08;
const float VENEER_SHADE_FIBRE = 0.1;
const float VENEER_SHADE_CURL = 0.01;
const float VENEER_SHADE_PORE = 0.045;
const float VENEER_SHADE_SEAM = 0.12;

// Height
const float VENEER_HEIGHT_FACE = 0.7;
const float VENEER_HEIGHT_LATE = 0.03;
const float VENEER_HEIGHT_FIBRE = 0.06;
const float VENEER_HEIGHT_PORE = 0.06;
const float VENEER_HEIGHT_SEAM = 0.08;

const float VENEER_ROUGH_PORE = 0.6;
const float VENEER_ROUGH_FIBRE = 0.4;
const float VENEER_ROUGH_LATE = 0.3;
const float VENEER_ROUGH_CURL = 0.5;
const float VENEER_AO_SEAM = 0.25;

// Outputs, used by the node's output expressions in shelf-veneer.ptex
const float VENEER_ALBEDO_GREY = 0.8;       // the game colours it; tile.json's albedoGrey has to match
const float VENEER_ROUGHNESS = 0.42;        // satin lacquer; tile.json's roughness has to match
const float VENEER_ROUGHNESS_SPREAD = 0.18;
