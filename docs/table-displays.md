# Table Display Models

The catalogue uses locally authored binary glTF (`.glb`) meshes reconstructed
from real product photographs and published insert sizes. These are product
visualisations, not manufacturer-supplied CAD or certified manufacturing drawings.
No marketplace photographs, brand marks, reviews, prices, or stock claims are
embedded in the customer-facing catalogue.

## Product References

- **One-sided:** [NIUBEE 5 × 7 in L-shaped acrylic holder, Amazon ASIN B07C2SFTTQ](https://www.amazon.com/dp/B07C2SFTTQ).
  The listing identifies a slanted L-shaped holder with 2 mm acrylic. The model
  includes two clear pocket surfaces, a folded rim and a bent acrylic foot.
- **Two-sided:** [newnewshow 5 × 7 in acrylic holder with beech wood base, Amazon ASIN B0C2P4YL39](https://www.amazon.com/dp/B0C2P4YL39).
  The listing identifies a beech base with vertical and slanted slots. The model
  uses the upright slot, with independent menu and Wi-Fi inserts on opposite
  faces and a recessed spare groove in the base.
- **Three-sided:** [Azar 193722-BLK 5 × 7 in three-sided revolving holder, manufacturer](https://azardisplays.com/5w-x-7h-three-sided-revolving-sign-holder/).
  The manufacturer specifies three clear, top-loading acrylic panels and a
  revolving base. The model has three individual pockets, retaining clips, a
  clear triangular tray and a separate stationary black foot, bearing ring and
  revolving platter. Turning the preview rotates the upper assembly only.
  Amazon research also surfaced [LIANHELILAI ASIN B0DK5MH89L](https://www.amazon.com/dp/B0DK5MH89L),
  but that listing's 7 × 3 in format differs from our existing QR card proportions;
  the directly verified Azar 5 × 7 in product is the geometry reference used here.

The 127 × 177.8 mm paper size is based on the published 5 × 7 in insert size.
The NIUBEE 2 mm acrylic thickness is published. Other shell margins, bend angles,
wood-base dimensions, rounded edges, clips, and swivel-component dimensions are
visual estimates from photographs. Confirm a physical supplier sample before
using the meshes for production or advertising exact overall dimensions.

## Rendering and Artwork

Geometry source: `src/workspace/models/display-models.ts`.
Generated assets: `src/workspace/models/generated/{single,double,triple}.glb`.
Regenerate with `npm run models:build` and commit both source and assets.
Assets use metres; source geometry is authored in millimetres.

`qr-menu`, `qr-wifi` and `qr-social` mesh surfaces identify each insert. The viewer
binds the venue's saved SVG artwork at runtime; it retains all six card styles,
colours and independent QR destinations. Print UVs use the glTF top-left origin
so the artwork remains upright. Missing Wi-Fi or social details show labelled
placeholders rather than invented or repeated QR codes.
The print surfaces sit at the clear pocket's optical surface and use unlit
materials to preserve the original QR colours without refraction blur.

Three.js and the models load only when the product preview opens. Rendering runs
on changes rather than continuously. It uses a local studio environment, shadows,
physical acrylic materials and generated beech grain without external image
requests. Closing or changing a model releases its WebGL context, geometry,
materials, shadow maps and textures. Devices without WebGL show the actual QR
artwork in a flat fallback view.
Vite fingerprints the model URLs so deployments do not reuse stale geometry.

Ordering remains a UI preview; no order, payment or message is submitted.
