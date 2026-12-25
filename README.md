# Learn Chinese App (v0.2)

An agentic, personalised Mandarin coach. v0.2 turns the v0.1 scaffold into a coach that
actually remembers you, plans your week, and streams its answers:

- **Streaming tutor with real conversation memory** — the answer streams token by token
  while the structured lesson (key points, examples, exercise, review items) is still being
  generated from the same model call. The tutor sees up to 12 previous messages, your
  coach style, level, goals, long-term memories, weak areas, review load and today's plan.
- **Situation coach** — `/prepare` gets you ready for something you will really do. Pick one of
  eighteen ready-made situations, or describe your own and say when it is. Every lesson goes through
  listening, speaking, reading, handwriting and a short message, then a rehearsal with the other
  person. Phrases and corrections become review cards. Afterwards the coach asks how it went.
- **Today's lesson** — Home opens one lesson a day in the same format, built from today's plan
  item. If it cannot be written, a ready-made situation takes its place, so there is always one.
- **Memory Curator agent** — after each turn a cheap model call extracts durable facts about
  you (life context, goals, struggles) into long-term memory. No more `remember x: y`
  required (though it still works). Everything remains visible and deletable on `/memory`.
- **Rolling 7-day Curriculum Planner** — a persisted weekly plan built from your profile,
  session summaries, weak areas and due cards. Today's item drives the chat focus, shows on
  Home, and is ticked off when you finish a session. `/plan` shows the whole week.
- **Character library** — `/characters` lists every hanzi you have met and builds a card on
  demand: per-character radical, components, mnemonic, common words, example sentence and a
  usage tip. Cards are AI-generated once and cached for everyone.
- **Sessions that count** — sessions are closed automatically when abandoned, durations come
  from real activity, and a model-written summary feeds continuity and the planner. Streaks
  and minutes on Home/Progress now reflect what you actually did.
- **Mistakes come back until they stick** — a correction from a rehearsal, a message or Chat is
  kept with what you said and why it was off. The coach works your open mistakes into lessons,
  rehearsals and Chat, and `/review` has a round for them. One stops coming up once it is
  scheduled two weeks out.
- **Review in every direction** — each card is practised by listening, speaking, reading or
  handwriting, changing each time. It suggests a grade, repeats what you missed, and counts
  towards your streak.
- **Answer-safe review hints** — new cards carry a cloze of the sentence the word appeared in
  ("Fill the gap: 请给我一杯＿＿。") and the topic it came up under; legacy malformed cards are
  repaired on read.
- **Pronunciation coach** — the speaking practice on `/review` now uses phrases generated from
  today's plan and your own vocabulary, and scores what was heard syllable by syllable:
  a homophone with the wrong tone (买 vs 卖) is flagged as a tone slip, a wrong initial (z vs zh)
  as a sound slip, each with a concrete tip. Repeated slips become weak areas the coach and
  planner see. The tone drill now records its evidence too.
- **A coach that hears you anywhere** — press the microphone in lessons, Chat or practice and
  it stops by itself when you do. The recording is transcribed by `gpt-transcribe`, so it works
  in any browser with a microphone; the browser's own recognition is the backup. Hear yourself
  next to the coach and compare melodies. Rehearsals can run hands-free.
- **Tones measured from your voice** — `/tone-practice` tracks your pitch on your device and
  says which tone it heard. It learns your range first and only gives a verdict when it is sure.
- **Daily reminder that says something** — pick a reminder hour in onboarding; an hourly
  GitHub Actions cron calls `/api/push/daily`, which pushes today's plan item and due-card count,
  only on days you haven't practised, once per day, in your timezone.
- **OpenAI inference** uses one server-side project key. The tutor streams the answer while
  the rest of the lesson is generated. Speech playback uses the same key.

The PRD-defined v0.1 scope is still all here:

- Next.js App Router web foundation
- API routes for sessions, onboarding, chat, SRS, memory, progress, and TTS
- Storage adapter with Supabase persistence (fallback to in-memory when env is missing)
- Graph runtime with memory/profile/session context loading
- OpenAI Responses for text and Realtime for speech
- Supabase SQL migrations with RLS policy drafts
- UI pages for onboarding, chat, memory transparency, review, and progress

## Local run

Use Node.js 22 or newer. If you already have `.env.local`, add the variables you need to it.
For a new checkout, copy `.env.example` to `.env.local`. Configure Supabase and add
`OPENAI_API_KEY` for live inference. Keep the key out of Git and all `NEXT_PUBLIC_*` variables.

```bash
npm ci
npm run dev
```

Then open the local URL printed by Next.js.

## Environment

- Supabase:
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
  - `SUPABASE_SERVICE_ROLE_KEY`
  - `SUPABASE_DB_SCHEMA` (optional, defaults to `learn_chinese`)
  - `ALLOW_DEV_AUTH_FALLBACK` (defaults to `true` in development, always disabled in production)
  - `LANGGRAPH_POSTGRES_URL` (optional, for LangGraph checkpoint persistence in Postgres)
- OpenAI (server only)
  - `OPENAI_API_KEY` for the Responses and Realtime APIs
  - `OPENAI_SIMPLE_MODEL` defaults to `gpt-6-luna`
  - `OPENAI_COMPLEX_MODEL` defaults to `gpt-6.1-terra`
  - `OPENAI_TTS_VOICE` defaults to `marin`. Supported voices are in `lib/models.ts`.
- Chat usage limits
  - `SESSION_BUDGET_ENABLED` (defaults to `true`)
  - `SESSION_BUDGET_MAX_TOKENS` (defaults to `12000` estimated tokens per session)
  - `SESSION_BUDGET_WARNING_RATIO` (defaults to `0.8`)
  - `SESSION_BUDGET_ESTIMATED_USD_PER_1K_TOKENS` (defaults to `0.001`; an estimate, not billing data)
- Shared spend limit (see [Spend limit](#spend-limit))
  - `SPEND_MONTHLY_LIMIT_USD` per learner and UTC calendar month. **Required in preview and production**; `30` locally.
  - `SPEND_MAX_CONCURRENT` paid calls per learner at once (defaults to `4`)
  - `SPEND_STOP` set to `true` to refuse all new paid calls
- Reminders:
  - `CRON_SECRET` (bearer token expected by `/api/push/daily`; the hourly schedule lives in `.github/workflows/daily-reminders.yml` because Vercel Hobby crons are daily-only — set the same value as a GitHub Actions secret)

## Authentication setup

- Live app: [learnchinese.jonathantipper.com](https://learnchinese.jonathantipper.com).
- Login page: `/login`
- Providers supported: Supabase OAuth (`google`, `github`) and Supabase email/password.
- In Supabase dashboard, enable the providers you want under Authentication > Providers.
- Add your deployed URL and local URL (`http://localhost:3000`) to Supabase Authentication URL allow list.
- Allow `https://learnchinese.jonathantipper.com/login**` to cover the login callback and its OAuth `next` query. Email confirmations also return to the current app's `/login` page. Preserve other apps' redirect URLs when using a shared Supabase project.

## Database migrations

Migrations live in `supabase/migrations`. Apply them in order with the Supabase CLI
(`supabase db push`) or by pasting them into the SQL editor. Everything degrades gracefully
when a table lags the code (a `[store] … unavailable` warning is logged once), but these are
required for the v0.2 features to persist:

| Migration | Purpose |
|-----------|---------|
| `20260301000001_cleanup_malformed_srs_cards.sql` | Repairs (rather than deletes) pre-fix review cards |
| `20260711231000_agent_run_usage.sql` | `agent_runs.provider` / `tokens` for spend tracking |
| `20260712230000_learning_events.sql` | First-party retention events |
| `20260906000001_learning_plans.sql` | Persisted 7-day curriculum plans |
| `20260906000002_character_cards.sql` | Shared cache of generated character cards |
| `20260906000003_close_abandoned_sessions.sql` | One-off: closes historical sessions that were never ended |
| `20261223000000_lessons.sql` | Situation and daily lessons. Apply it **before** deploying: lessons return 503 without it |

## Lessons

- `server/lessons/library.ts`: ready-made situations, written by hand. They need no model call.
- `server/agents/lessonCoach.ts`: writes lessons, plays the other person and checks messages.
  Lessons use the complex model: about 13 seconds and 1 US cent each. Rehearsals and checks use the
  simple one. A lesson with explanations in Chinese or pinyin among the characters is rejected and
  written once more if there is time.
- `server/lessons/service.ts`: progress, sessions, review cards and plan completion.
- Pinyin comes from a dictionary with corrections in `server/lessons/line.ts`, not from the model.

| When this is unavailable | The learner gets |
|--------------------------|------------------|
| Writing today's lesson | The ready-made situation they have gone longest without |
| Live rehearsal | The prepared script, labelled as one, with sample answers to compare |
| Message checking | A sample answer to compare with |
| Generated speech | The device's own Chinese voice |
| Speech recognition | Typing characters or pinyin, with tone marks, tone numbers or neither |

Stroke data comes from [Make Me a Hanzi](https://github.com/skishore/makemeahanzi) through
`hanzi-writer-data`, under the Arphic Public License.

## Agent graph

`POST /api/chat` runs a LangGraph app (`server/agents/langgraphRuntime.ts`):

```
START → contextLoader → planner → tutorResponse ─┬→ learningPersist ─┬→ END
                                                 └→ memoryCurator ───┘
```

- `contextLoader`: profile, long-term memories, conversation history, weak areas, due cards
- `planner`: today's focus from the persisted plan (`server/agents/curriculumPlanner.ts`)
- `tutorResponse`: streams the answer through a per-run sink, then emits the structured payload
- `learningPersist`: SRS cards with cloze hints and topic tags, vocab items, grammar points
- `memoryCurator`: extracts durable learner facts (`server/agents/memoryCurator.ts`)

Session start closes abandoned sessions (`server/agents/sessionLifecycle.ts`); session end
computes the real duration, writes a model summary, and marks today's plan item complete.

SSE events from `/api/chat`: `delta` (answer text), `structured` (full lesson payload),
`final` (cards created, memories saved, model, budget), `error`.

## Implemented API surface

- `POST /api/onboarding/save` (also generates the first weekly plan)
- `POST /api/session/start` / `POST /api/session/end`
- `POST /api/chat` (SSE)
- `GET /api/lessons` (overview) / `POST /api/lessons` (`topicId`, or `request` for your own situation) / `POST /api/lessons/today`
- `GET|POST|DELETE /api/lessons/{id}` (`POST` takes an `action`: `step`, `rehearse`, `restart`, `write`, `finish` or `reflect`)
- `GET /strokes/{character}` (stroke order data, public)
- `GET /api/plan` (returns today's item; generates when missing or expired) / `POST /api/plan` (replan)
- `GET /api/characters` (studied entries) / `GET /api/characters/{entry}` (card, `?refresh=1` to regenerate)
- `GET /api/speaking/prompts` (today's speaking phrases, `?refresh=1` for new ones) / `POST /api/speech/score` (syllable-level scoring, records evidence when `sessionId` is given)
- `GET|POST /api/push/daily` (called hourly by GitHub Actions; `?dryRun=1` lists who would be nudged)
- `GET /api/srs/next` / `POST /api/srs/grade`
- `GET /api/memory/list` / `DELETE /api/memory/delete`
- `GET /api/progress/summary` / `GET /api/progress/continuity` / `GET /api/progress/weekly-recap`
- `POST /api/voice/tts`
- `GET /api/models`

## Current v0.1 behavior

- Chat supports memory commands:
  - `remember <key>: <value>`
  - `forget <key>`
- Chat UI includes one-tap actions, each handled by the model rather than canned text:
  - Examples, Quiz me, Simpler (explain like I'm five), Roleplay
  - Save to review
- Verify mode can be toggled in chat to append explicit uncertainty guidance.
- Home page shows an evening streak-safe nudge if no session was completed today.
- Chat route streams chunked SSE deltas + final structured payload.
- Chat and onboarding use the supported OpenAI models and defaults from `GET /api/models`.
- SRS cards are generated from structured tutor output with dedupe + shared scheduling logic.
- OpenAI generates the voice for chat, review, characters and tone practice. Recordings are turned into text by `gpt-transcribe` through `/api/speech/transcribe` ($0.0045 a minute, counted in the spend limit). They are not stored by the app.
- Review page includes:
  - rounds of ten due cards, practised by ear, voice, eye or hand, with cloze hints and character links
  - a round for past mistakes
  - speaking practice with plan-driven phrases and syllable-level pronunciation feedback

## Appearance

Dark mode is the default, including when the device prefers light mode. Use the theme
switch at the bottom of the desktop sidebar or in the mobile header to choose light
mode. The login and offline pages also have a switch. The choice is saved in this
browser and synchronised across tabs; if browser storage is blocked, the switch still
works for the current page.

The palette lives in `app/globals.css`. Keep new UI on the semantic colour tokens and
check both themes when adding custom colours. `lib/theme.ts` applies the saved theme
before the first paint and keeps browser chrome in sync. The installed app's launch
background uses the default dark colour in `public/manifest.json`.

## Quality checks

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## OpenAI setup and rollout

| Use | Default model | Implementation |
| --- | --- | --- |
| Fast tutor, routine conversation, memory extraction, summaries, speaking prompts, recaps | [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) | `server/llm/openai.ts` |
| Deep tutor, grammar explanations, curriculum planning, character cards | [GPT-6.1 Terra](https://developers.openai.com/api/docs/models/gpt-6.1-terra) | `server/llm/openai.ts` |
| Spoken examples and drills | [GPT-Realtime-2.1 mini](https://developers.openai.com/api/docs/models/gpt-realtime-2.1-mini) | `server/llm/speech.ts` |

Auto uses keywords and message length. Explicit grammar questions in English or Mandarin
take precedence over requests for examples or pinyin. Learner preferences apply to the tutor. Fast and
Deep can each use either supported text model. Custom selects one of those models for chat.
The catalogue is local and doesn't check project access. Unknown stored IDs and unsupported
environment defaults fall back to supported models. New unsupported selections return HTTP 400.
No database migration is needed. Previous usage records, plans and cached cards stay intact.

Luna uses `none` for reasoning effort. Terra uses `low`. On 23 December 2026, `high`
ran past a minute and failed for most Chat explanations, lessons and plans. `low` took 5 to 15 seconds.
The app omits temperature for Terra. Verify mode changes the prompt on both models.
The [output limit includes reasoning](https://developers.openai.com/api/docs/guides/reasoning).
The server adds 1,024 tokens for Terra to each task's output limit.
These are ceilings. Check latency, completion rate and cost per lesson before increasing effort.

The server sends the relevant learner context, including recent messages and selected memories,
to OpenAI. Text requests use `store: false`, with [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs)
for lessons, plans, memories, character cards and speaking prompts. The app still persists learning
data. Review the project's [data controls](https://developers.openai.com/api/docs/guides/your-data)
before enabling real learners.

For [speech playback](https://developers.openai.com/api/docs/guides/text-to-speech), the server opens
a [Realtime WebSocket](https://developers.openai.com/api/docs/guides/realtime-conversations) per request.
It checks the output transcript against the supplied phrase and returns a mono 24 kHz WAV. Long
phrases can hit the 30-second request timeout or 60-second audio limit. A transcript match cannot
verify pronunciation. Microphone audio isn't sent to OpenAI by this integration.

Without a key, ordinary chat, uncached character cards and voice playback return HTTP 503.
Explicit remember/forget commands and existing cards still work. Plans, summaries, speaking
prompts and recaps have local fallbacks. The app never retries through a second provider.

### Deployment checks

1. Set `OPENAI_API_KEY` in the target Vercel environment, then redeploy. Use a project with access
   to the selected text models and Realtime. Restart the dev server after local configuration changes.
2. Sign in with a test account. Confirm that Continue reaches Advanced without saving. Save a profile
   and check the generated plan. Run a Fast vocabulary question and a Deep grammar question. Confirm
   the answer streams, the lesson finishes, review cards appear and the session summary persists.
3. Request a new character card, refresh the speaking prompts and play 买 and 卖. Check the tones by
   ear, then inspect `agent_runs` for `openai:<model>` and compare with project usage. These checks
   incur API charges. The automated test suite uses synthetic responses.
4. Retire obsolete provider credentials after the rollback window. This version ignores them.

Per-model USD estimates use standard token prices, including [cache reads and default 30-minute
writes](https://developers.openai.com/api/docs/guides/prompt-caching). Output usage already
includes reasoning tokens. The chat guard
estimates the next turn before running it. A turn may overshoot, and separate requests such as
speech and planning sit outside the session limit, but not the shared spend limit below. Failed calls may still incur charges. Use
OpenAI project usage for billing reconciliation.

### Spend limit

Every paid call (chat and its strict retry, memory extraction, plans, session summaries, recaps,
character cards, speaking prompts and speech) goes through one meter in `server/llm/spend.ts`. The
two provider adapters require it, so a new caller cannot skip it. Before each call the meter reserves
the most the call can cost, atomically and per learner, in Postgres. Afterwards it settles once on the
usage OpenAI reports. If the outcome is unknown (a timeout, a disconnect or a server error), the full
reservation is charged. Reservations expire after 5 minutes: that frees the slot, not the cost.

| Code | HTTP | Meaning |
| --- | --- | --- |
| `SPEND_LIMIT` | 429 | The learner's allowance is used up until the 1st of next month, 00:00 UTC |
| `SPEND_CONCURRENCY` | 429 | Too many paid calls in progress |
| `SPEND_STOPPED` | 503 | The stop is on |
| `SPEND_UNAVAILABLE` | 503 | The limit is missing or invalid, or the meter cannot be reached |

Each has a `Retry-After` header. Where a local fallback exists (first plan, summaries, recaps and
speaking prompts), the learner gets that instead. Cached cards, saved plans and reviews keep working.

**Before enabling live traffic**, apply `20261222000000_shared_spend_limit.sql` and
`20261225000000_monthly_spend_limit.sql` from `supabase/migrations`, choose `SPEND_MONTHLY_LIMIT_USD` and record who owns it. The limit is per learner, so also set a
project budget in OpenAI.

To stop all new paid calls at once, without a deploy:

```sql
update learn_chinese.spend_controls set stopped = true, updated_at = now();
```

To check the meter:

```sql
select billing_day, purpose, status, count(*),
       sum(reserved_micros) / 1e6 as reserved_usd, sum(charged_micros) / 1e6 as charged_usd
from learn_chinese.spend_reservations
group by 1, 2, 3 order by 1 desc, 2;
```

A `reserved` row older than 5 minutes was never settled. The logs report `spend_denied` (with its code
and purpose), `spend_drift` (a charge above its reservation) and `spend_settlement_failed`.

## Notes

- API auth validates bearer tokens via Supabase Auth. Header-based fallback (`x-user-id`/demo user) is local to development and tests. Set `ALLOW_DEV_AUTH_FALLBACK=false` to disable it there.
- For local UI work without signing in, run with `NEXT_PUBLIC_DEV_AUTH_BYPASS=1` (ignored in production builds); the UI then uses the API's dev fallback demo user. The `.claude/launch.json` entry "Next.js Dev (auth bypass)" does this.
- Supabase storage is automatically used when required env vars are present.
- Deployed runs (`VERCEL_ENV=preview` or `production`, or `NODE_ENV=production`) require
  `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and a
  reachable `SUPABASE_DB_SCHEMA`. Without them every API request that needs a learner returns
  `503 SERVICE_UNAVAILABLE` before any write or model call, and the demo identity and process-memory
  store are never used. Local development and tests keep both. `GET /api/health` returns only
  `{ "ready": true | false }`. Failures are logged as `readiness_failed` with a coarse category.
- If you use a shared Supabase project, add `learn_chinese` (or your configured `SUPABASE_DB_SCHEMA`) to API Exposed Schemas in Supabase settings.
