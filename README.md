<p align="center">
  <a href="https://taychunwee.github.io/qidao/"><img src=".github/readme/banner.png" alt="Qidao 栖岛 — A little island, built at your own pace" width="100%"></a>
</p>

<p align="center">
  <b>A cozy island builder where every resident has a wish.</b><br>
  Runs in any modern browser, on desktop or phone. Nothing to install.
</p>

<p align="center">
  <a href="https://taychunwee.github.io/qidao/"><img src="https://img.shields.io/badge/%E2%96%B6%EF%B8%8E_Play_now-e8846b?style=for-the-badge" alt="Play now"></a>
  &nbsp;
  <a href="https://taychunwee.itch.io/qidao"><img src="https://img.shields.io/badge/itch.io-Qidao-fa5c5c?style=for-the-badge&logo=itchdotio&logoColor=white" alt="Qidao on itch.io"></a>
</p>

<p align="center">
  <b>English</b> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.ja.md">日本語</a>
</p>

<p align="center">
  <img src=".github/readme/hero.gif" alt="Fish circle the shore while gulls fly over the island" width="100%">
</p>

## About

Residents arrive one by one, and each of them hopes for something: a home by the water, a neighbour they like, somewhere to sit in the evening. Place houses, trees, paths and shops so that as many wishes as possible come true. The happier everyone is, the more your island grows.

There is no timer, no fail state and no currency. Take your time.

## Features

### Everyone wants something a little different

<img src=".github/readme/wishes.jpg" alt="Resident cards listing each person's wish next to the island" width="100%">

Old Beacon wants to keep a lighthouse. Skye wants the top floor, the higher the better. Before you place a piece, watch the residents' faces: they react to the preview, so you can see who it would please before you commit.

- **41 residents** to meet, with up to **24** living on the island at once
- **10 island levels**: each one unlocks new pieces, room for more residents, or new land rising out of the sandbars
- Rooms stack and join up by themselves: roofs, walkways, railings and doors appear wherever they fit
- Build a lighthouse, a guest room and a dock, and boats start bringing **travellers** who stay a while, each with wishes of their own

### Four seasons, day and night

<img src=".github/readme/seasons.jpg" alt="The same island in spring, summer, autumn and winter" width="100%">

Blossom in spring, golden leaves in autumn, snow in winter, and the occasional rain. At dusk the windows light up one by one. Small fish circle the shore, a big fish hunts them, and now and then a flock of gulls passes overhead.

### An album of everyone you have met

<table>
  <tr>
    <td width="50%"><img src=".github/readme/night.jpg" alt="The island at night with lit windows"></td>
    <td width="50%"><img src=".github/readme/album.jpg" alt="The resident album"></td>
  </tr>
</table>

Everyone who has lived on your island, and every traveller who had a great time, gets a page in the album: a portrait, a title and a short introduction.

## How to play

| | Desktop | Phone |
|---|---|---|
| Place a piece | Pick it from the bar, click the island | Tap once to preview, tap again to place |
| Lay a row (paths, gardens, trees) | Hold and drag | Hold and drag |
| Rotate the piece | <kbd>R</kbd> | ↻ button |
| Turn the camera | <kbd>Q</kbd> / <kbd>E</kbd> | Arrow buttons |
| Zoom / pan | Mouse wheel / right-drag | Pinch / one-finger drag |
| Switch page (Buildings, Ground, Paint) | <kbd>Tab</kbd> | Tabs above the bar |
| Quick select | <kbd>1</kbd>–<kbd>9</kbd>, <kbd>Shift</kbd> + number for 10 and up | — |
| Move an area | <kbd>M</kbd>, drag a box, then <kbd>Enter</kbd> to confirm | Move button |
| Remove | <kbd>X</kbd> or <kbd>Delete</kbd> | Remove button |
| Undo / redo | <kbd>Z</kbd> / <kbd>Y</kbd> (or <kbd>Shift</kbd> + <kbd>Z</kbd>) | **Undo** in the message that pops up after you remove something, drag out a row, or place or move something that makes a resident less happy. No redo |
| Cancel | <kbd>Esc</kbd> | Tap the tool again |

A short tutorial walks you through the basics on first launch, and **Settings › FAQ** answers the common questions (frame rate, saves, lag, sound).

## Your save

- Your island is saved automatically, **only in the browser you are playing in**. Nothing is uploaded.
- Clearing site data, using a private window, or switching to another browser or device starts a fresh island. To keep your island safe or move it, use **Settings › Back up island**: export gives you a short text code, and import on the other device restores it.
- **Settings › Send feedback** sends your message to the developer by email through [Web3Forms](https://web3forms.com/). Only what you write is sent, plus your browser type, window size, island progress and play time to help track down problems. Nothing is sent unless you press Send.

## How it's made

Qidao is plain HTML, CSS and JavaScript on top of [Three.js](https://threejs.org/). There is no build step, no bundler and no package manager.

- **No asset files.** Every building, tree, resident and portrait is generated in code, and every sound effect, the waves and the rain are synthesised live with the Web Audio API. The only binary files are the app icons and the music.
- **Rule-driven building.** Each tile is translated into a list of parts (roof, walkway, door, window, railing, chimney). When something changes, only the parts that differ grow in or shrink away.
- **A shader sea.** Depth, shoreline waves, caustics in the shallows and glints out at sea are all computed in one fragment shader. Low quality keeps only the depth colours.
- **Adapts to the device.** A frame-rate cap (60 / 90 / 120 / 144) and three quality levels. When frames drop, the render resolution steps down for a while and then tries to step back up.
- **Three languages.** All text lives in `src/lang/`, and switching language does not reload the page.

### Run it locally

ES modules do not load from `file://`, so serve the folder over HTTP:

```sh
git clone https://github.com/TayChunWee/qidao.git
cd qidao
python -m http.server 8000
```

Then open <http://localhost:8000>. Any static file server works.

### Project layout

```text
index.html          page shell, loading screen, error message
styles.css          all interface styles
music/              background music (CC0, see Credits)
src/
  main.js           entry point
  game.js           ties everything together: tools, input, undo, saving, arrivals, levels
  config.js         shared constants, colours and piece definitions
  world.js          game state and placement rules (no rendering)
  wishes.js         residents and their wishes
  progression.js    prosperity, island levels and unlocks
  guide.js          first-minutes guide, one step at a time
  visitors.js       boats and travellers
  viewmodel.js      tile → list of parts (the auto-build rules)
  models.js         procedural meshes
  charms.js         residents' own belongings on their outside walls
  view.js           scene, camera, lighting, day and night, picking
  anim.js           small tween manager
  sea.js            sea shader
  weather.js        rain, snow, falling leaves and petals
  glow.js           warm lights at night and fireflies
  wildlife.js       fish and birds
  balloons.js       balloons released on level-up
  residents.js      little people walking around the island
  habits.js         residents' daily routines
  avatars.js        portraits drawn in code
  title.js          living island behind the title screen
  showcase.js       save code of that title-screen island
  audio.js          synthesised sound effects, waves and optional synth music
  music.js          music player
  perf.js           frame-rate cap and automatic resolution
  ui.js             HUD, panels, album, settings
  savecode.js       backup codes (LZW-compressed, checksummed)
  feedback.js       in-game feedback form
  i18n.js, lang/    translations (中文 / English / 日本語)
  vendor/           Three.js r160
beta/               preview build, see below
```

`beta/` is the preview build at <https://taychunwee.github.io/qidao/beta/>. New changes go there first. Its saves are kept separate from the main game.

## Credits

Made by **ovob**.

Music (all CC0, by human composers):

| Track | Artist |
|---|---|
| [Ocean Breeze](https://freemusicarchive.org/music/holiznacc0/public-domain-lofi/ocean-breeze-lofi-ukulele-peaceful-mp3/) | HoliznaCC0 |
| [Calm Currents](https://freemusicarchive.org/music/holiznacc0/public-domain-lofi/calm-currents-lofi-relax-calm) | HoliznaCC0 |
| [Tokyo Sunset](https://freemusicarchive.org/music/holiznacc0/public-domain-lofi/tokyo-sunset-lofi-peaceful-soft/) | HoliznaCC0 |
| [Infinite Echoes](https://freemusicarchive.org/music/holiznacc0/public-domain-lofi/infinite-echoes-lofi-dreamy-soft/) | HoliznaCC0 |
| [A cup of tea](https://opengameart.org/content/lofi-compilation) | TAD |
| [Bartender](https://opengameart.org/content/lofi-compilation) | TAD |
| [Bluebonnet](https://opengameart.org/content/bluebonnet) | Kistol |
| [Sunset Plains](https://opengameart.org/content/sunset-plains) | Yoiyami |
| [Apple Cider](https://opengameart.org/content/apple-cider) | Zane Little Music |
| [Sleepy Little Mouse](https://opengameart.org/content/sleepy-little-mouse) | Tsorthan Grove |

3D rendering by [Three.js](https://github.com/mrdoob/three.js) (MIT License).

## License

This repository has no open-source license yet, so default copyright applies to the game's code and art: you are welcome to play it and read the source, but please ask before reusing them. Three.js keeps its MIT License and the music keeps its CC0 dedication.

## Feedback

Found a bug or have an idea? Use **Settings › Send feedback** in the game, or leave a comment on the [itch.io page](https://taychunwee.itch.io/qidao). Updates are announced in the [devlog](https://taychunwee.itch.io/qidao/devlog).
