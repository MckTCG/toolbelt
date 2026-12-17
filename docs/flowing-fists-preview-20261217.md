# Flowing Fists preview integration — 2026-12-17

## Scope and boundaries

The production Toolbelt initially contained 18 legacy provisional photo printings. The English checklist is **prospective**, not a released English set. The Japanese Aura Seeker set (M7) was released 2026-11-27; English release is scheduled for 2027-02-06. The Japanese catalogue has 114 printings. The prospective English checklist has 80 main and 35 higher-numbered printings. Six English numbers have been individually reported in current previews; all other FLO numbers are labelled projected.

The central TEMP catalogue is the single authority: 115 TMPFLO records, two unresolved historical leak records (TMPFLOLEAK), and one Japanese-only Riolu printing (TMPAURASEEKER). The existing 18 stable IDs and existing artwork references remain unchanged. Two conflicting leaked numbers have been moved out of the prospective set rather than silently renumbered: Mega Absol Z ex 110 and Korrina's Seriousness 113. Existing saved IDs still resolve. Their artwork and historical number stay together.

The new catalogue supplies factual identifiers, name, category, stage, HP where available, release dates, and source references. No new third-party card text or artwork is copied. No invented image URLs are attached to preview records. The existing image-upload facility can be used with user-authorized artwork. The Proxy Workshop refuses a print job when an image is unavailable; it does not print a mislabeled or synthetic replacement.

English and Japanese collector numbers are separate explicit aliases, and aliases never make a TEMP card Standard-legal. Source links remain available in the builder and proxy importer. PRL Free Mode and the manual simulator read this same versioned feed cross-origin; simulated prerelease pack composition remains Delta Reign until verified box and pack information is available. Match Tracker's real TCG Live logs are separate; no simulated matches are added.

## Sources

- Official English release: https://www.pokemon.com/us/news/the-pokemon-tcg-mega-evolution-flowing-fists-expansion-arrives-february-6-2027
- Official Japanese release: https://www.pokemon-card.com/ex/m7/
- Projected English collector numbers: https://www.justinbasil.com/flowing-fists-set-list
- Japanese checklist and rarity: https://tcgguy.com/blogs/card-lists/pokemon-aura-seeker-japanese-card-list
- Japanese stage, HP and type: https://flowingfistscards.com/flowing-fists-card-list
- Japanese individual references: https://limitlesstcg.com/cards/jp/M7

## Engineering guarantees

- Stable TEMP ID, projected FLO alias and printed M7 alias are separate concepts. The central parser validates alias shape and uniqueness.
- Shared preview entity adapter is consumed by deck builder, viewer, and proxy workshop.
- Strict deck importer accepts exact names and set/number aliases rather than selecting by name alone. Viewer fallback remains visibly provisional and has no guessed artwork for preview codes.
- Cross-module acceptance: `node scripts/test-preview-expansion.mjs` verifies both lists, each exact alias in builder/viewer/proxy import, duplicate rejection, archive preservation and practice-only checks.
- Existing historical browser tests are updated to check the actual projected checklist and retain original artwork checks. GitHub CI runs desktop Chromium checks. Existing tag data remains on its old origin; launcher now points to shared Card DB with a Legacy Tagger link for exports.
- No schema migration, backend write, or Assisted Play changes.

## Release and rollback

Deploy Toolbelt before the companion PRL/Simulator changes, since the latter read the JSON feed and depend on its CORS header. The shared feed is read-only, with a companion offline cache. Revert the isolated integration commit(s) in reverse order if necessary. Browser-local tags and saved deck state are not reset. Do not merge or deploy without the project's established release approval.
