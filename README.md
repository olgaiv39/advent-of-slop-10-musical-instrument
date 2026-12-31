# December, 2000

*Warsaw after midnight. What does your December sound like?*

[Open the studio](https://olgaiv39.github.io/advent-of-slop-10-musical-instrument/) · [Advent of AI Slop, Day 10](https://advent-of-slop.quesma.com/day/10/)

Play the marked computer keys or touch the keyboard. D minor pentatonic is the starting scale. Switch to Chromatic for every note. Select a mixer channel to play that instrument, or start with Snowfall, Things Unsaid, Somewhere to Go, or Coming Home.

Record into a four-, eight-, or sixteen-bar session. Overdub adds to a layer. With Overdub off, recording replaces that layer. The transport schedules playback against the audio clock. Sessions save locally. If saving stops, use the session recovery controls to review the saved record, retry, or download your current work. **Burn a CD** exports the current mix as a stereo 44.1 kHz PCM WAV with effects tails, a 2400 × 2400 waveform cover, and a JSON project that the studio can reopen.

## Development

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm build
```

## Sources and how it was made

- The [Advent starter](https://github.com/QuesmaOrg/advent-of-slop-template) supplies the badge and GitHub Pages workflow.
- The master room illustration is saved in `public/art/warsaw.webp`. OpenAI's built-in image generation used a prompt for a film-grain, turn-of-the-millennium Warsaw apartment seen from a musician's desk, with a red-and-yellow tram, wet winter streets, Soviet-era concrete blocks, a CRT, cassette equipment, and tungsten light.
- All four arrangements and all six sounds are original. One procedural sample bank supplies struck strings, plucked strings, bass, ensemble strings, drums, and winter sound. Live and offline renders share their filters, chorus, echo, convolution reverb, mixer, and limiter. The interface and cover use system fonts.
- Built with OpenAI GPT-6 using Codex and OpenAI ImageGen for the single illustration. The exact image model version and token usage were unavailable.

## Docker

Run `docker compose up --build` to serve the production build locally. See the [Docker guide](docs/docker.md) for the port, development and validation commands.
