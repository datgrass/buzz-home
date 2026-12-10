# buzz-home

Buzz plugin: a [Berd](https://github.com/block/berd)-style Home page of widget cards that opens at launch.

- **Install:** in Buzz, Settings → Plugins → Manage plugins → Add → **Browse** to this repo's root folder.
- **Code:** `plugin.js` is hand-written, except the generated cube section at the end of the file. Its sources are in `cube/`.
- **Cube images:** the workspace-tile cube loads Berd's 37 project images at runtime from Berd's public CDN (`dwwgwmfqqjotj.cloudfront.net`, URL in `cube/cube.js`). Offline, tiles show the static card.
- **Rebuild the cube section:** `cd cube && npm ci && node build.mjs`. Check it matches a fresh build with `node build.mjs --check`.
- **Widgets from other plugins:** see [REGISTRY.md](REGISTRY.md).

## License

MIT, see [LICENSE](LICENSE). The files ported from Berd stay under Apache-2.0, see [LICENSES/Apache-2.0-berd.txt](LICENSES/Apache-2.0-berd.txt).

## Credits

- **[Berd](https://github.com/block/berd)** (Block, Apache-2.0): the cube's design, model (`cube/Cube_A_v001.gltf`) and shaders are ported from it (`cube/cube.js`, `cube/content.js`, `cube/shaders.js`), and its images load from Berd's CDN.
- **[three.js](https://github.com/mrdoob/three.js)** (MIT): renders the cube.
- **[drei](https://github.com/pmndrs/drei)** (MIT): `cube/mesh-transmission-material.js` is copied from it, with its license header.
- **[Tabler Icons](https://github.com/tabler/tabler-icons)** (MIT): the sidebar home icon.
