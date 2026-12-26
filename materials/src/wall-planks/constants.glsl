// The first two follow tile.json, which the game reads
const float WALL_TILE_METRES = 2.1;
const float WALL_PLANKS = 6.0;            // boards across the tile
const float WALL_PLANK_METRES = WALL_TILE_METRES/WALL_PLANKS;
const float WALL_SEED = 0.713;

// Rings
const float WALL_PITH_DEPTH = 0.55;       // trunk centre behind the face, in board widths
const float WALL_PITH_SWING = 0.5;        // how much that changes along the board
const float WALL_PITH_DRIFT = 0.6;        // trunk centre off the board's middle
const float WALL_RING_CLIMB = 5.0;        // rings crossed per tile along a board; whole
const float WALL_LATE_START = 0.45;       // where in a ring the dark late wood begins
const float WALL_LATE_PEAK = 0.9;

// Knots
const float WALL_KNOT_SEED = 0.291;
const float WALL_KNOT_CHANCE = 0.5;       // share of boards with one
const float WALL_KNOT_MARGIN = 0.25;      // closest to a board's edge, in board widths
const float WALL_KNOT_RADIUS = 0.022;     // metres
const float WALL_KNOT_STRETCH = 1.8;
const float WALL_KNOT_SOFTEN = 0.65;
const float WALL_KNOT_REACH = 3.0;        // how far the grain feels it, in radii
const float WALL_KNOT_BEND = 0.14;        // in board widths

const float WALL_PORE_THRESHOLD = 0.62;
const float WALL_PORE_EDGE = 0.12;

// Groove, metres
const float WALL_GAP_HALF = 0.0015;
const float WALL_GAP_EDGE = 0.0015;
const float WALL_BEVEL = 0.008;

// Albedo: light and dark around zero
const float WALL_SHADE_LIFT = 0.094;     // cancels the darkening, so the mean stays WALL_ALBEDO_GREY
const float WALL_SHADE_TONE = 0.2;
const float WALL_SHADE_FIBRE = 0.18;
const float WALL_SHADE_PORE = 0.16;
const float WALL_SHADE_KNOT = 0.5;
const float WALL_SHADE_KNOT_HALO = 0.08;
const float WALL_SHADE_GAP = 0.65;

// Height
const float WALL_HEIGHT_FACE = 0.8;
const float WALL_HEIGHT_LATE = 0.05;
const float WALL_HEIGHT_FIBRE = 0.08;
const float WALL_HEIGHT_PORE = 0.08;

const float WALL_ROUGH_PORE = 0.6;
const float WALL_ROUGH_FIBRE = 0.4;
const float WALL_ROUGH_LATE = 0.3;
const float WALL_AO_GROOVE = 0.6;

// Outputs, used by the node's output expressions in wall-planks.ptex
const float WALL_ALBEDO_GREY = 0.8;       // the game colours it; tile.json's albedoGrey has to match
const float WALL_ROUGHNESS = 0.7;         // tile.json's roughness has to match
const float WALL_ROUGHNESS_SPREAD = 0.2;
