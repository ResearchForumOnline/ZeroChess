# Assets

The current frontend ships with procedural 3D pieces so the board works immediately, but the pipeline is already prepared for custom art.

Recommended asset split:

- `pieces/` - transparent sprite exports for Lite mode
- `hero/` - glTF hero models for Balanced and Ultra
- `audio/` - capture, check, and win stingers
- `fx/` - particle textures and board decal atlases

Keep transparent piece sprites aligned to a centered square and export at power-of-two sizes when possible.
