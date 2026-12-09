# UNSOLICITED. Editorial Direction

**Status:** Draft v1 — editorial source of truth  
**Product:** UNSOLICITED. Editorial Studio  
**Format:** Faceless vertical short-form video  
**Primary language:** Indonesian  
**Target duration:** 45–60 seconds  
**Aspect ratio:** 9:16

## 1. Editorial identity

- **Brand:** UNSOLICITED.
- **Department label:** OPINIONS DEPARTMENT
- **Handle:** @unsolicited.co
- **Tagline:** EVERYONE HAS AN OPINION. NOT EVERY OPINION DESERVES A MIC.

UNSOLICITED. is a dark-satire editorial brand. It observes irritating phrases, performative habits, empty social scripts, and everyday absurdities. It is blunt, cynical, intelligent, and occasionally profane. It should sound like a person with a point, not a motivational speaker, lecturer, or generic AI narrator.

### Editorial guardrails

1. Attack the cliché, behavior, contradiction, or performance — not a person's poverty, vulnerability, or circumstances.
2. Do not turn a simple annoyance into an economics lecture or moral sermon.
3. Profanity is an accent, not the argument. A line must still be funny or incisive without it.
4. Prefer a specific observation over broad claims about an entire generation or group.
5. Never invent statistics, quotes, sources, or factual claims for a punchline.
6. The narrator may be rude; the writing must remain deliberate.
7. Leave room for absurdity, silence, and a hard stop. Do not explain every joke.

## 2. Voice and writing

**Voice:** Indonesian, conversational, dry, sharp, deadpan, confident.  
**Register:** natural spoken Indonesian; code-switch only when the phrase itself warrants it.  
**Avoid:** corporate copy, inspirational language, fake intellectualism, excessive slang, forced Gen-Z vocabulary, and long exposition.

### Script structure

A standard 45–60 second episode should follow this flexible arc:

1. **Hook (0–4s):** recognizable phrase or irritating behavior.
2. **Observation (4–15s):** state exactly what is annoying about it.
3. **Escalation (15–35s):** build the contradiction with two or three concise beats.
4. **Turn (35–48s):** reveal the sharper or more absurd interpretation.
5. **Punchline / sting (48–56s):** strongest line; give it breathing room.
6. **End card (final 2–4s):** brand mark or short editorial sign-off.

This is a guide, not a mandatory formula. Shorter scripts are preferable to padding.

### Writing rules

- One episode, one central target.
- One main argument, expressed in plain language.
- Keep most spoken sentences short enough to perform naturally.
- Avoid repeating the same point with different words.
- Mark intentional pauses and emphasis for voice direction.
- Do not put every spoken word on screen. Screen text is an editorial layer, not a transcript.
- Make the final line memorable and concise.

## 3. Visual identity

### Palette

| Token | Hex | Use |
|---|---|---|
| Obsidian | #111111 | Primary background |
| Off-white | #F2F0EB | Main typography |
| Warning red | #D92D32 | Accent, interruption, emphasis |
| Concrete gray | #777777 | Metadata and secondary text |

### Typography

- **Display:** Anton or Bebas Neue; use a bold condensed face for impact.
- **Body:** Inter or Helvetica.
- **Metadata:** IBM Plex Mono.
- Use clear hierarchy, strong contrast, intentional line breaks, and generous negative space.
- Never sacrifice legibility for a visual effect. Check Indonesian diacritics, punctuation, and descenders.

### Composition

- Native 9:16 vertical frame.
- Editorial poster / brutalist graphic sensibility.
- Large typography is the primary visual subject.
- Keep important text away from platform UI zones near the top and bottom.
- Use sparse supporting elements: rules, labels, numbers, blocks, grain, and restrained geometric shapes.
- Avoid stock-footage clichés, fake interfaces, decorative clutter, and generic AI visuals.

## 4. Motion language

**Personality:** dark editorial / kinetic-sharp.  
**Energy arc:** controlled opening → escalating rhythm → decisive peak → still ending.

### Motion rules

- Hard cuts and match cuts are the default transition vocabulary.
- Use mask reveals, clipped text, word-level stagger, scale punches, and occasional subtle glitch.
- Reserve character-by-character animation for very short words or deliberate moments.
- Use one dominant moving element per shot. Supporting motion must not compete.
- Stillness is intentional; hold the frame when the audience needs to read or absorb a punchline.
- No constant camera shake, random glitch, spinning transitions, or motion on every element.
- Use audio accents to land key reveals, but do not force every movement to a beat.

### Timing defaults

- Headline reveal: 350–600 ms.
- Word stagger: 40–70 ms.
- Character stagger: 20–40 ms, only for short strings.
- Major punchline hold: 500–1,200 ms, adjusted to reading length.
- Prefer ease-out for entrances and ease-in for exits.
- Use no more than two easing families in one episode unless there is a clear editorial reason.

These are starting values. Readability and voice-over timing take priority.

## 5. Voice-over direction

- Language: Indonesian.
- Suggested voice identity: mature male, low-to-mid register, calm, dry, slightly cynical.
- Delivery: conversational deadpan; not a radio announcer, trailer voice, or exaggerated character.
- Pace: medium, with deliberate pauses before or after key lines.
- Emphasis: selective; do not shout every punchline.
- Pronunciation: natural Indonesian names, loanwords, and English phrases as spoken in context.
- Keep a clean, dry voice track. Music and effects must never obscure speech.

Voice identity is a production target, not a commitment to a specific TTS provider or model.

## 6. Production workflow

1. **Title / premise:** define the phrase or behavior being targeted.
2. **Script:** write and editorially review the spoken script.
3. **Voice-over:** generate Indonesian narration; retain the exact approved script version.
4. **Audio analysis:** measure duration and derive timing markers from the final audio.
5. **Storyboard:** convert the script into timed scenes and screen-text moments.
6. **Kinetic composition:** generate typography and motion from scene data.
7. **Preview:** inspect the complete video and key frozen frames.
8. **QA:** check readability, sync, clipping, audio, safe zones, and brand consistency.
9. **Export:** produce the vertical deliverable and retain project metadata.

### Master timeline rule

The final approved voice-over is the timing authority. Scene timing must be aligned to the actual audio duration and explicit timing markers, not guessed from text length. If audio is regenerated or edited, invalidate dependent timing and re-run alignment.

## 7. Scene data contract

Every scene should be representable as structured data, independent of the renderer:

- `id`: stable scene identifier.
- `startMs`, `endMs`: timeline interval.
- `voiceText`: associated narration excerpt, if any.
- `screenText`: exact on-screen copy.
- `role`: hook, setup, escalation, turn, punchline, or end-card.
- `visualIntent`: what the viewer should notice or feel.
- `layout`: placement and hierarchy instructions.
- `motion`: named effect and timing parameters.
- `accent`: optional color or emphasis token.
- `holdMs`: intentional reading / impact hold.
- `notes`: optional editorial direction.

Scene data must not contain executable code or arbitrary shell commands. Validate time ranges, required fields, and text lengths before rendering.

## 8. Quality gates

An episode is not ready to export unless:

- The central target is clear within the opening seconds.
- The script has one coherent point and a deliberate ending.
- Voice-over matches the approved script.
- All scene intervals fit within the audio timeline.
- No text is clipped, obscured, or too small to read on a phone.
- Key words and punchlines have sufficient reading time.
- Motion follows the episode's direction and does not become visual noise.
- Speech is intelligible and not masked by music or effects.
- 9:16 framing and platform safe zones are respected.
- The final render is inspected as a complete video, not only as isolated screenshots.

## 9. First editorial reference

**Working episode:** IN THIS ECONOMY?

The target is the reflexive, repetitive use of the phrase as a trendy conversational catchphrase. The satire is aimed at the phrase's overuse and performative repetition — not at people experiencing financial hardship and not at economic conditions themselves.

A punchline may be blunt and profane, for example: “PLEASE. GET A NEW FUCKING SENTENCE.” It should land through timing and contrast, not through excessive visual effects.

## 10. Product boundaries

- This studio is dedicated to UNSOLICITED. production.
- ChatGPT is the editorial and development collaborator; no Hermes execution dependency.
- Preserve the existing local Node.js, browser/Canvas preview, FFmpeg rendering, and Playwright QA foundations where practical.
- Do not introduce Remotion or a new rendering stack without a demonstrated technical reason and explicit approval.
- TTS provider selection remains open. Keep provider integration replaceable.
- No automatic publishing to social platforms in the initial scope.
