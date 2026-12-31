# Forma

A creative chat studio for generating and editing images and video with the [fal Agent SDK](https://fal.ai/docs/documentation/agent/sdk/quickstart).

[Try the demo](https://shreyastk.github.io/forma-creative-agent/) · [Read the one-page write-up](docs/Product-write-up.pdf) · [Sample media credits](docs/ASSETS.md)

## V1 · Create and refine in one chat

“Keep the bottle and soften the light.” A creator should be able to ask for that change without uploading the product photo again. Forma keeps the reference, prompt and review decisions together.

| ![Amber perfume bottle](public/ideas/amber.webp) | ![Car on the coast](public/ideas/coast.webp) | ![Fashion portrait](public/ideas/portrait.webp) | ![Surreal meadow](public/ideas/orbit.webp) |
| --- | --- | --- | --- |
| Product shot | Coastal drive | Fashion editorial | Surreal landscape |

- **Create** from an editable example, a file or a public HTTPS link. Pick a model and aspect ratio or leave them on Auto.
- **Review** progress, answer questions and approve or decline requests through OpenUI cards. Stop a task or resume it after a refresh.
- **Refine** a previous result, compare two drafts or use **Animate** to turn a still into a video brief.
- **Reuse** saved prompts and settings as skills. Search past chats and browse images, videos, sound effects and 3D previews.

## Try it

In the [browser demo](https://shreyastk.github.io/forma-creative-agent/), choose **Product shot**, send the prompt, then select **Animate** and approve the sample clip. Try “Something bold” in a new chat to see a clarifying question.

**Verification status.** The demo uses bundled media and simulated fal responses. The live SDK check returned HTTP 403 because the test account had exhausted its credits. Live generation, editing and uploads remain unverified.

### Run locally

Run these commands from the project folder with Node.js 22.22 or later and npm.

```sh
npm ci
npm run demo
```

Open [Forma on port 4242](http://127.0.0.1:4242). Demo mode needs no API key and never spends credits.

<details>
<summary>Connect a live fal account</summary>

Live requests, including planning, can use credits. Stop the demo with Ctrl+C before switching modes.

1. Use a funded fal account with Agent access and an `AGENT` preset [API key](https://fal.ai/dashboard/keys).
2. Run `npm run connect`. It hides your input, checks the model list and saves a newly verified key as `FAL_KEY` in the ignored local `.env`. Keep credentials out of Git and browser code.
3. Run `npm run build`, then `npm start`. Open Forma and create the local owner account or sign in. Use `npm run dev` for development.

If uploads require separate permissions, set `FAL_UPLOAD_KEY` in `.env`. Files can be JPEG, PNG, WebP, MP4 or WebM up to 20 MiB. **Check chat costs** shows priced media requests and excludes language model usage.

</details>

## What I learned

The agent can be waiting for a decision while a task is still in progress. Showing a question in place of a spinner makes the next step clear. I prioritized that review flow and recovery over a custom plan editor. A retry reuses the original request key, while an edit starts a new response in the same conversation.

## V2 · In priority order

1. **Project budgets** to prevent a series of small edits from exceeding a spending limit.
2. **Private media sync** so work survives expired links and device changes.
3. **Pinned finals** so collaborators know which version to deliver.
4. **Shared skills** so teams can review changes to campaign settings.

<details>
<summary>Architecture, storage and checks</summary>

React renders the chat. Express validates commands with Zod and calls `@fal-ai/client@1.11.0-alpha.4` on the server. [The studio](src/studio.ts) saves requests before sending them. [The SDK adapter](server/agent.ts) tracks progress and maps results into the gallery.

The server is for one trusted computer. Guest history stays in the browser. Owner chats and skills are local JSON in `.data/`, with separate sample and live workspaces. Save originals before media links expire. Removing a chat does not cancel a running job or delete provider data.

- `npm test` runs the suite with simulated fal responses.
- `npm run build` checks TypeScript and builds the local app.
- `npm run build:demo` builds the static sample in `dist-sample/` for GitHub Pages.

</details>
