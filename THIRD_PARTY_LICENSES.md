# Third-Party Licenses

This file documents third-party assets and libraries bundled with Steam Brick and Mortar.

---

## Three.js

**License:** MIT  
**Copyright:** 2010–2026 three.js authors  
**Source:** https://github.com/mrdoob/three.js  

---

## edub-toolkit surface shaders (carpet, wall planks)

**Files:** `client/src/vendor/edub-surfaces/`
**License:** MIT
**Copyright:** © 2026 Eric Wehrly
**Source:** https://github.com/EricWehrly/edub-toolkit

What those shaders reimplement:

- pcg3d hash, *Hash Functions for GPU Rendering*, Mark Jarzynski and Marc Olano (JCGT 9.3, 2020),
  https://www.jcgt.org/published/0009/03/02/paper.pdf. The paper is CC BY-ND 3.0; it states no
  licence for the formula itself.
- Distance to a cell's border in two passes, after Inigo Quilez, *Voronoi borders*,
  https://iquilezles.org/articles/voronoilines/. Technique only; **the page's licence is unread,
  check it before public release.**

---

## Helvetiker Bold (font)

**File:** `client/public/fonts/helvetiker_bold.typeface.json`  
**Format:** typeface.js JSON — font outline data derived from Helvetiker Bold (a free Helvetica-style typeface)  
**Copyright:** © 2004 MAGENTA Ltd. All Rights Reserved.  
**License:** MgOpen License (custom permissive font license)

**Summary of terms:**
- Free to reproduce, distribute, and use (including in software products)
- Cannot be sold standalone (only as part of a larger software package)
- Copyright notice must be included in copies
- Font must be renamed if substantially modified

**Full license text:** see `client/node_modules/three/examples/fonts/LICENSE`

**Note for future maintainers:** This font is redistributed as part of Three.js's examples
assets. The MgOpen license is permissive for inclusion in software but is _not_ identical
to the MIT license. Before public release, confirm this satisfies any app store or
distribution platform requirements. See also: docs/plans/neon-stroke-skeleton-plan.md
(Font file concern section) for alternatives if the license becomes a blocker.

**Required in credits:** Yes — the MAGENTA copyright notice should appear in an
"About / Credits" panel or similar user-facing screen before public release.

---

## Figtree Bold (font)

**File:** `client/public/fonts/Figtree-Bold.ttf`
**Used by:** the neon store sign
**Copyright:** Copyright 2022 The Figtree Project Authors
**Source:** https://github.com/erikdkennedy/figtree
**License:** SIL Open Font License 1.1, full text in `client/public/fonts/Figtree-OFL.txt` (ships beside the font)

---

## Skybox: Aurora Sky

**File:** `client/public/textures/skyboxes/aurorasky.png`  
**License:** _(unknown — needs attribution research before public release)_

---


