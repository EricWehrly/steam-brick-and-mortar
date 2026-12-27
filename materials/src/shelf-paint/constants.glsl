const float PAINT_TILE_METRES = 0.5;        // follows tile.json, which the game reads

const float PAINT_SPECK_THRESHOLD = 0.85;
const float PAINT_SPECK_EDGE = 0.06;
const float PAINT_SCUFF_THRESHOLD = 0.66;
const float PAINT_SCUFF_EDGE = 0.1;
const float PAINT_SCUFF_PATCH = 0.15;

// Albedo: light and dark around zero
const float PAINT_SHADE_MOTTLE = 0.07;
const float PAINT_SHADE_PEEL = 0.025;
const float PAINT_SHADE_SPECK = 0.04;
const float PAINT_SHADE_SCUFF = 0.025;

const float PAINT_HEIGHT_FACE = 0.5;
const float PAINT_HEIGHT_SPECK = 0.01;

const float PAINT_ROUGH_MOTTLE = 1.2;
const float PAINT_ROUGH_PEEL = 0.3;

// Outputs, used by the node's output expressions in shelf-paint.ptex
const float PAINT_ALBEDO_GREY = 0.8;        // the game colours it; tile.json's albedoGrey has to match
const float PAINT_ROUGHNESS = 0.36;         // tile.json's roughness has to match
const float PAINT_ROUGHNESS_SPREAD = 0.15;
