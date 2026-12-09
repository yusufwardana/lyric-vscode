# Skill Adoption Plan — UNSOLICITED. Editorial Studio

**Status:** Research and compatibility assessment  
**Target branch:** `feature/unsolicited-editorial-studio`  
**Policy:** Selective adaptation; do not bulk-install external skills.

## 1. Adoption decisions

| Capability | Source skill | Decision | How it will be used |
|---|---|---|---|
| Comedy / satire writing | `novincode/creator-skills` — comedy-writing | Adopt principles | Hook, escalation, misdirection, punchline, deadpan |
| Script writing | `novincode/creator-skills` — script-writing | Adopt principles | Spoken script and duration-aware editorial structure |
| Voice direction | `novincode/creator-skills` — voice-direction | Adopt principles | Voice identity, delivery, pauses, emphasis |
| Storyboarding | `novincode/creator-skills` — storyboarding | Adopt principles | Script-to-scene breakdown |
| Motion direction | `iart-ai/motion-skills` — motion-art-direction | Adopt principles | One consistent motion language and hierarchy |
| Animation craft | `iart-ai/motion-skills` — animation-principles | Adopt principles | Easing, timing, stagger, holds, rhythm |
| Kinetic typography | `iart-ai/kinetic-typography-skills` — kinetic-typography | Adapt selectively | Mask reveal, word/character stagger, clip-path, deterministic frame QA |
| Rendering | `iamaanahmad/agents-video-editing-skills` — ffmpeg-essentials | Adapt selectively | FFmpeg filter, encoding, audio/video handling guidance |
| Short-form format | `iamaanahmad/agents-video-editing-skills` — vertical-shorts | Adapt selectively | Vertical composition and export checks |
| QA | `iamaanahmad/agents-video-editing-skills` — video-qa | Adapt selectively | Frame review, render checks, audio/video validation |
| TTS | `iamaanahmad/agents-video-editing-skills` — voiceover-tts | Reference only | Provider-neutral TTS workflow; no provider commitment |

## 2. Compatibility rules

1. Existing project architecture is the baseline: Node.js ESM, local server, browser/Canvas preview, FFmpeg renderer, and Playwright QA.
2. Do not copy scripts or helper utilities from skills until their dependencies, license, runtime assumptions, and compatibility are checked.
3. Skills are editorial and engineering guidance, not runtime dependencies.
4. Do not install Remotion, GSAP, Framer Motion, Python video frameworks, or additional renderers merely because a skill demonstrates them.
5. Reuse existing timing, rendering, and QA infrastructure where it is fit for purpose.
6. Add a new dependency only for a demonstrated requirement, with a test and a documented fallback.
7. Do not run third-party bulk installers. One researched installer recursively removes an existing destination skill directory before copying; selective manual adaptation is safer.
8. Preserve the relevant upstream MIT license and copyright notice if substantial skill text or code is copied. Prefer writing original, project-specific guidance instead of copying entire skill files.

## 3. Technical adaptation notes

### Kinetic typography

Useful patterns:
- Establish static type layout before animation.
- Use line-level masks for longer headlines.
- Use word-level stagger for emphasis.
- Limit character-level animation to short phrases.
- Preserve full text for accessibility when text is split into spans.
- Freeze deterministic timestamps and inspect start, middle, and end frames.

Adaptation requirement: the source skill's standalone HTML and CSS examples must be translated to the current Canvas/renderer architecture. Do not introduce a second animation driver.

### Motion art direction

Use one episode-level motion spec:
- Easing family.
- Base timing unit.
- Transition family.
- Stagger rhythm.
- Motion intensity.
- Hold discipline.

Keep a clear hero/support/texture hierarchy. Every animated element must have an editorial reason.

### FFmpeg and video QA

Use FFmpeg guidance for:
- Audio/video stream inspection.
- Vertical output dimensions and aspect ratio.
- Codec, pixel format, frame rate, and audio sample-rate checks.
- Audio loudness and clipping checks.
- Render failure diagnostics.

Use Playwright and existing screenshot tooling for deterministic browser preview and frame inspection. A successful process exit alone is not proof of visual quality.

### Voice-over / TTS

Keep a provider adapter boundary. The application should consume a normalized audio artifact plus metadata (format, sample rate, duration, provider/model, and generation settings). The final audio file is the master timing source. TTS selection and commercial-use licensing must be evaluated separately before adoption.

## 4. Deferred candidates

- **Remotion skills:** defer. They assume a different rendering model and could trigger an unnecessary renderer migration.
- **After Effects skills:** defer. The current product is a local automated studio, not an After Effects workflow.
- **Beat-sync editing:** defer until the first audio-led typography pipeline demonstrates a need for beat analysis.
- **VICA / F5-TTS:** do not adopt for commercial output without resolving the model's non-commercial license restrictions.
- **Specific TTS engine:** no selection yet. Benchmark Indonesian pronunciation, naturalness, CPU/GPU requirements, latency, and commercial terms first.

## 5. Suggested implementation order

1. Add project-owned editorial direction and scene data contract.
2. Audit the existing choreography generator and renderer to isolate lyric-specific assumptions.
3. Define a provider-neutral script and voice-over artifact format.
4. Add audio-duration inspection and timing validation.
5. Add an editorial scene/choreography generator without disturbing the existing lyric pipeline.
6. Add or adapt motion presets and deterministic frame QA.
7. Add a first UNSOLICITED. episode as a golden fixture.
8. Run the existing regression suite and new editorial tests.

## 6. Upstream references and licenses

- Creator Skills: https://github.com/novincode/creator-skills — MIT.
- Kinetic Typography Skills: https://github.com/iart-ai/kinetic-typography-skills — MIT.
- Motion Skills: https://github.com/iart-ai/motion-skills — MIT.
- Video Editing Skills: https://github.com/iamaanahmad/agents-video-editing-skills — review upstream repository license and its NOTICE. The NOTICE attributes portions of derived workflows to claude-code-video-toolkit (MIT, Digital Samba, 2024). Tool dependencies such as FFmpeg, Remotion, MoviePy, Whisper, and Playwright retain their own licenses and terms.

This plan records research and intended adaptation. It does not mean the external repositories have been installed or that their code has been copied.
